// Calls route handlers directly with a session cookie. Test-only shapes are intentionally loose about `data`.
// `never` accepts handlers whose route context type differs (no params, or { id }); the call site casts once.
type Handler = (request: Request, context: never) => Promise<Response>;
type Module = Partial<Record<"GET" | "POST" | "PUT" | "PATCH" | "DELETE", Handler>>;

export type Json = Record<string, unknown>;
export type ApiResponse = { status: number; headers: Headers; body: { status: boolean; data: Json & { items: Json[]; total: number }; error: { type: string; detail?: string; errors?: { field: string; code: string }[] } | null } | null };

async function resolve(pathname: string): Promise<{ route: Module; id?: string }> {
  const parts = pathname.replace("/api/v1/", "").split("/");
  if (parts[0] === "providers") {
    if (parts[1] === "models") return { route: await import("@/app/api/v1/providers/models/route") };
    if (parts[1] === "default") return { route: await import("@/app/api/v1/providers/default/route") };
    if (parts.length === 2) return { route: await import("@/app/api/v1/providers/connections/route") };
    if (parts[3] === "test") return { route: await import("@/app/api/v1/providers/connections/[id]/test/route"), id: parts[2] as string };
    return { route: await import("@/app/api/v1/providers/connections/[id]/route"), id: parts[2] as string };
  }
  if (parts[0] === "usage") {
    if (parts[1] === "summary") return { route: await import("@/app/api/v1/usage/summary/route") };
    return { route: await import("@/app/api/v1/usage/records/route") };
  }
  if (parts[0] === "ai-turns") return { route: await import("@/app/api/v1/ai-turns/[id]/confirm/route"), id: parts[1] as string };
  if (parts[0] === "scores") {
    const id = parts[1] as string;
    if (parts[2] === "reject") return { route: await import("@/app/api/v1/scores/[id]/reject/route"), id };
    if (parts[2] === "flag") return { route: await import("@/app/api/v1/scores/[id]/flag/route"), id };
    if (parts[2] === "trace") return { route: await import("@/app/api/v1/scores/[id]/trace/route"), id };
    return { route: await import("@/app/api/v1/scores/[id]/route"), id };
  }
  if (parts[0] === "profile") return { route: await import("@/app/api/v1/profile/route") };
  if (parts[0] === "settings") return { route: await import("@/app/api/v1/settings/route") };
  if (parts[0] === "chat") return { route: await import("@/app/api/v1/chat/messages/route") };
  if (parts[0] === "conversations") {
    if (parts.length === 1) return { route: await import("@/app/api/v1/conversations/route") };
    if (parts[2] === "messages") return { route: await import("@/app/api/v1/conversations/[id]/messages/route"), id: parts[1] as string };
    return { route: await import("@/app/api/v1/conversations/[id]/route"), id: parts[1] as string };
  }
  if (parts[0] === "memory") {
    if (parts.length === 1) return { route: await import("@/app/api/v1/memory/route") };
    return { route: await import("@/app/api/v1/memory/[id]/route"), id: parts[1] as string };
  }
  if (parts[0] === "activities") return { route: await import("@/app/api/v1/activities/route") };
  if (parts[0] === "tasks") {
    if (parts.length === 1) return { route: await import("@/app/api/v1/tasks/route") };
    return { route: await import("@/app/api/v1/tasks/[id]/route"), id: parts[1] as string };
  }
  if (parts[0] === "chart") return { route: await import("@/app/api/v1/chart/radar/route") };
  if (parts[0] === "notes") return { route: await import("@/app/api/v1/notes/[id]/route"), id: parts[1] as string };
  if (parts[0] === "fields" && parts.length === 1) return { route: await import("@/app/api/v1/fields/route") };
  if (parts[0] === "fields" && parts[1] === "reorder") return { route: await import("@/app/api/v1/fields/reorder/route") };
  const id = parts[1] as string;
  if (parts[2] === "entries") return { route: await import("@/app/api/v1/fields/[id]/entries/route"), id };
  if (parts[2] === "trend") return { route: await import("@/app/api/v1/fields/[id]/trend/route"), id };
  if (parts[2] === "notes") return { route: await import("@/app/api/v1/fields/[id]/notes/route"), id };
  return { route: await import("@/app/api/v1/fields/[id]/route"), id };
}

export async function call(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, cookie: string, body?: unknown, headers: Record<string, string> = {}): Promise<ApiResponse> {
  const url = new URL(`http://localhost:3000/api/v1${path}`);
  const request = new Request(url, {
    method,
    headers: { cookie, origin: "http://localhost:3000", ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const { route, id } = await resolve(url.pathname);
  const handler = route[method];
  if (!handler) throw new Error(`no ${method} handler for ${path}`);
  const invoke = handler as unknown as (request: Request, context?: { params: Promise<{ id: string }> }) => Promise<Response>;
  const response = await invoke(request, id ? { params: Promise.resolve({ id }) } : undefined);
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text ? (JSON.parse(text) as ApiResponse["body"]) : null };
}

export async function createField(cookie: string, name: string, extra: Json = {}): Promise<string> {
  const res = await call("POST", "/fields", cookie, { name, ...extra });
  if (res.status !== 201) throw new Error(`createField ${name} failed: ${res.status}`);
  return res.body?.data.id as string;
}

export const newKey = () => crypto.randomUUID();
export function logActivity(cookie: string, body: unknown, key = newKey()) {
  return call("POST", "/activities", cookie, body, { "idempotency-key": key });
}
