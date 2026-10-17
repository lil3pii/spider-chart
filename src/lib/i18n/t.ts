import en from "@/messages/en.json";

export type MessageKey = keyof typeof en;

/** Looks up a default-language UI string. All user-facing text goes through this function (REQ-UI-04). */
export function t(key: MessageKey, params: Record<string, string | number> = {}): string {
  return en[key].replace(/\{(\w+)\}/g, (_match, name: string) => String(params[name] ?? `{${name}}`));
}
