// Shared assistant-message extraction for the two OpenAI-compatible adapters (openrouter.ts, openai.ts).
// One parser guarantees both providers classify identical response shapes identically (decision D-77).
// Only fixed, key-free diagnostic codes leave this module: model text, reasoning fields and key material
// are never copied into errors, results, logs or the database.
import { AdapterError } from "@/lib/ai/errors";

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

/**
 * Returns the assistant's final text of a successful chat completion response (HTTP 200, no error object).
 *
 * - String content is returned as-is — the existing behaviour, including the empty string, which the
 *   orchestrator's validation and single-repair flow handles.
 * - Array content is supported only in the documented text-part shape `[{ type: "text", text: "..." }]`;
 *   the parts' text is concatenated (an empty array yields the empty string). Any other shape is a
 *   controlled `unsupported_content` failure.
 * - Null or missing content is classified by finish_reason: "length" means the token limit ended the
 *   generation before any text (`truncated_content`); anything else is `empty_content`. Reasoning
 *   fields (`reasoning`, `reasoning_content`) are never used as the answer.
 * - Any other non-string, non-array shape (number, boolean, object, ...) is not a recognized
 *   structure at all: `unsupported_content`.
 */
export function extractAssistantText(response: Record<string, unknown>): string {
  const choices = Array.isArray(response.choices) ? response.choices : [];
  const choice = asRecord(choices[0]);
  const message = asRecord(choice?.message);
  const content = message?.content;

  if (typeof content === "string") return content;

  if (Array.isArray(content)) {
    const texts: string[] = [];
    for (const part of content) {
      const record = asRecord(part);
      if (record === null || record.type !== "text" || typeof record.text !== "string") {
        throw new AdapterError("unsupported_content", false);
      }
      texts.push(record.text);
    }
    return texts.join("");
  }

  if (content === null || content === undefined) {
    const finishReason = typeof choice?.finish_reason === "string" ? choice.finish_reason : null;
    if (finishReason === "length") throw new AdapterError("truncated_content", false);
    throw new AdapterError("empty_content", false);
  }

  throw new AdapterError("unsupported_content", false);
}
