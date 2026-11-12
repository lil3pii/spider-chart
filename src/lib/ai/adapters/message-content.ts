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
 * - finish_reason "length" (token-limit termination) is checked BEFORE any content is accepted and
 *   always throws `truncated_content`, whatever the content shape. Such a reply can never enter the
 *   successful AI response path (decision D-78).
 * - Null or missing content (with any other finish_reason) is `empty_content`. Reasoning fields
 *   (`reasoning`, `reasoning_content`) are never used as the answer.
 * - Any other non-string, non-array shape (number, boolean, object, ...) is not a recognized
 *   structure at all: `unsupported_content`.
 */
export function extractAssistantText(response: Record<string, unknown>): string {
  const choices = Array.isArray(response.choices) ? response.choices : [];
  const choice = asRecord(choices[0]);
  const message = asRecord(choice?.message);
  const content = message?.content;
  const finishReason = typeof choice?.finish_reason === "string" ? choice.finish_reason : null;

  // A token-limit termination never enters the successful AI response path, whatever the content
  // shape: non-empty string, empty string, text-part array, null or missing (decision D-78).
  if (finishReason === "length") throw new AdapterError("truncated_content", false);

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

  if (content === null || content === undefined) throw new AdapterError("empty_content", false);

  throw new AdapterError("unsupported_content", false);
}
