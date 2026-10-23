// Tolerant JSON extraction from model text. Models often wrap JSON in Markdown fences or add a sentence around it.
// Extraction only finds a candidate; the Zod contract decides whether it is acceptable.
export type Extracted = { ok: true; value: unknown } | { ok: false; reason: string };

export function extractJson(text: string): Extracted {
  const trimmed = text.trim();
  if (trimmed.length === 0) return { ok: false, reason: "The reply was empty" };

  const fenced = /^```(?:json)?\s*\n?([\s\S]*?)\n?```\s*$/i.exec(trimmed);
  const body = fenced ? (fenced[1] as string).trim() : trimmed;

  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end <= start) return { ok: false, reason: "The reply did not contain a JSON object" };

  try {
    return { ok: true, value: JSON.parse(body.slice(start, end + 1)) as unknown };
  } catch {
    return { ok: false, reason: "The reply was not valid JSON" };
  }
}
