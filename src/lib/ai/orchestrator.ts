// Runs one chat turn against a provider adapter and enforces the fixed response contract (Master Prompt section 5).
// One request normally; if the output fails validation, exactly ONE repair request is made. Every provider call is
// reported through `onCall` so the caller can record usage; extra requests are therefore never hidden (REQ-AIC-03).
import { aiTurnResultV1Schema, type AiTurnResultV1 } from "@/contracts/ai-turn";
import type { AIProviderAdapter, AdapterChatResult, ChatMessage } from "@/contracts/providers";
import { AdapterError } from "./errors";
import { extractJson } from "./json";

export type CallRecord = {
  operation: "conversation" | "repair";
  success: boolean;
  errorCode: string | null;
  result: AdapterChatResult | null;
  durationMs: number;
};

export type TurnOutcome = {
  status: "valid" | "repaired" | "invalid";
  turn: AiTurnResultV1 | null;
  /** Validation problems of the last attempt (paths and rule messages, never model content). */
  issues: string[];
  repairCount: 0 | 1;
};

export type TurnDeps = { adapter: AIProviderAdapter; apiKey: string; modelId: string; timeoutMs: number; maxOutputTokens?: number };

type Checked = { ok: true; turn: AiTurnResultV1 } | { ok: false; issues: string[] };

export function checkReply(text: string): Checked {
  const extracted = extractJson(text);
  if (!extracted.ok) return { ok: false, issues: [extracted.reason] };
  const parsed = aiTurnResultV1Schema.safeParse(extracted.value);
  if (parsed.success) return { ok: true, turn: parsed.data };
  return { ok: false, issues: parsed.error.issues.slice(0, 10).map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`) };
}

export function repairInstruction(issues: readonly string[]): string {
  return [
    "Your previous reply was rejected by the validator:",
    ...issues.map((issue) => `- ${issue}`),
    "Return the corrected JSON object only, following the same schema. Do not add any commentary.",
  ].join("\n");
}

async function call(deps: TurnDeps, operation: CallRecord["operation"], messages: ChatMessage[], onCall: (record: CallRecord) => void) {
  const started = performance.now();
  try {
    const result = await deps.adapter.sendChat({
      apiKey: deps.apiKey,
      modelId: deps.modelId,
      messages,
      responseFormat: "json",
      timeoutMs: deps.timeoutMs,
      maxOutputTokens: deps.maxOutputTokens ?? 2500,
    });
    onCall({ operation, success: true, errorCode: null, result, durationMs: result.durationMs });
    return result;
  } catch (error) {
    onCall({ operation, success: false, errorCode: error instanceof AdapterError ? error.code : "provider_error", result: null, durationMs: Math.round(performance.now() - started) });
    throw error;
  }
}

/** Throws the adapter's AdapterError if the FIRST call fails; a failing repair call just ends in `invalid`. */
export async function runTurn(deps: TurnDeps, messages: ChatMessage[], onCall: (record: CallRecord) => void): Promise<TurnOutcome> {
  const first = await call(deps, "conversation", messages, onCall);
  const checked = checkReply(first.text);
  if (checked.ok) return { status: "valid", turn: checked.turn, issues: [], repairCount: 0 };

  const repairMessages: ChatMessage[] = [
    ...messages,
    { role: "assistant", content: first.text.slice(0, 6000) },
    { role: "user", content: repairInstruction(checked.issues) },
  ];
  try {
    const second = await call(deps, "repair", repairMessages, onCall);
    const again = checkReply(second.text);
    if (again.ok) return { status: "repaired", turn: again.turn, issues: [], repairCount: 1 };
    return { status: "invalid", turn: null, issues: again.issues, repairCount: 1 };
  } catch (error) {
    if (error instanceof AdapterError) return { status: "invalid", turn: null, issues: checked.issues, repairCount: 1 };
    throw error;
  }
}
