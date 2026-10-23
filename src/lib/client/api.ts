// Browser-side helper for the enveloped API (docs/API_CONTRACTS.md). Never throws.
export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; detail: string; fieldErrors: { field: string; message: string; code?: string }[] };

type Envelope = { status: boolean; data?: unknown; error?: { detail?: string; errors?: { field: string; message: string; code?: string }[] } | null };

export async function callApi<T>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const response = await fetch(url, init);
    if (response.status === 204) return { ok: true, data: undefined as T };
    const body = (await response.json()) as Envelope;
    if (body.status === true) return { ok: true, data: body.data as T };
    return { ok: false, detail: body.error?.detail ?? "", fieldErrors: body.error?.errors ?? [] };
  } catch {
    return { ok: false, detail: "", fieldErrors: [] };
  }
}

export function jsonInit(method: string, body: unknown): RequestInit {
  return { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}
