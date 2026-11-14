// What is stored in AiTurn.result (validated on read). Shared by the chat pipeline and the confirmation step.
import { z } from "zod";
import { aiWarningSchema, missingInformationSchema } from "@/contracts/ai-turn";
import { idSchema } from "@/contracts/common";
import { proposalPreviewSchema } from "@/contracts/chat";

export const storedTurnSchema = z.object({
  v: z.literal(1),
  proposals: z.array(proposalPreviewSchema),
  missingInformation: z.array(missingInformationSchema),
  warnings: z.array(aiWarningSchema),
  replyMessageId: idSchema.nullable(),
  /** The validated model output after id filtering (kept for audit; not re-parsed). */
  turn: z.unknown(),
  promptVersion: z.string(),
  contextChars: z.number(),
  contextTruncated: z.boolean(),
});

export type StoredTurn = z.infer<typeof storedTurnSchema>;

/** Activity descriptions the model gave, by activity key (from the stored model output). */
export function activityDescriptions(stored: StoredTurn): Map<string, string> {
  const out = new Map<string, string>();
  const turn = stored.turn;
  const list = typeof turn === "object" && turn !== null ? (turn as { detectedActivities?: unknown }).detectedActivities : undefined;
  if (Array.isArray(list)) {
    for (const item of list) {
      if (typeof item === "object" && item !== null) {
        const { key, description } = item as { key?: unknown; description?: unknown };
        if (typeof key === "string" && typeof description === "string") out.set(key, description);
      }
    }
  }
  return out;
}

/** Note drafts the model proposed (from the stored model output); shown as suggestions only. */
export function noteSuggestions(stored: StoredTurn): { fieldId: string | null; body: string }[] {
  const turn = stored.turn;
  const list = typeof turn === "object" && turn !== null ? (turn as { notesSuggestions?: unknown }).notesSuggestions : undefined;
  if (!Array.isArray(list)) return [];
  const out: { fieldId: string | null; body: string }[] = [];
  for (const item of list) {
    if (typeof item === "object" && item !== null) {
      const { fieldId, body } = item as { fieldId?: unknown; body?: unknown };
      if ((fieldId === null || typeof fieldId === "string") && typeof body === "string" && body.trim().length > 0) out.push({ fieldId, body });
    }
  }
  return out.slice(0, 10);
}
