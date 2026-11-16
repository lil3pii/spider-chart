// Provider connections and API keys (REQ-KEY-01..06). Keys are encrypted before they touch the database, decrypted only
// inside this module for one provider call, and never appear in a response, log line or error message.
import { randomUUID } from "node:crypto";
import type { Paginated } from "@/contracts/common";
import type { Connection, connectionSchema, ProviderId } from "@/contracts/providers";
import type { Prisma, ProviderConnection as ConnectionRow } from "@/generated/prisma/client";
import { getAdapter, getAdapterForConnection, isProviderSupported } from "@/lib/ai/adapters/registry";
import { AdapterError, isConnectionErrorCode } from "@/lib/ai/errors";
import { CryptoError, connectionAad, decryptSecret, encryptSecret, getKeyring, keyLast4, maskKey } from "@/lib/crypto/keys";
import { validateCustomProviderBaseUrl } from "@/lib/security/url-guard";
import { getDb } from "@/lib/db/client";
import { isUniqueViolation } from "@/lib/db/errors";
import { HttpError } from "@/lib/http/errors";

export const MAX_CONNECTIONS_PER_USER = 10;

export function toConnectionDto(row: ConnectionRow): Connection {
  return {
    id: row.id,
    provider: row.provider,
    label: row.label,
    keyMask: maskKey(row.keyLast4),
    status: row.status,
    lastError: row.lastError,
    lastValidatedAt: row.lastValidatedAt ? row.lastValidatedAt.toISOString() : null,
    isDefault: row.isDefault,
    defaultModelId: row.defaultModelId,
    baseUrl: row.baseUrl,
    contextBreadth: row.contextBreadth,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function requireConnection(userId: string, id: string): Promise<ConnectionRow> {
  const row = await getDb().providerConnection.findFirst({ where: { id, userId } });
  if (!row) throw new HttpError("not-found", "Connection not found");
  return row;
}

function decryptKey(row: ConnectionRow): string {
  try {
    return decryptSecret(row.encryptedKey, connectionAad(row.userId, row.id));
  } catch (error) {
    if (error instanceof CryptoError) throw new HttpError("conflict", "The stored key cannot be read. Replace the key.");
    throw error;
  }
}

const labelTaken = () => new HttpError("conflict", "A connection with this label already exists");

export async function listConnections(userId: string, query: { page: number; limit: number }): Promise<Paginated<typeof connectionSchema>> {
  const where = { userId };
  const [rows, total] = await Promise.all([
    getDb().providerConnection.findMany({ where, orderBy: { createdAt: "asc" }, skip: (query.page - 1) * query.limit, take: query.limit }),
    getDb().providerConnection.count({ where }),
  ]);
  return { items: rows.map(toConnectionDto), total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) };
}

function normalizeKey(raw: string): string {
  const apiKey = raw.trim();
  if (/\s/.test(apiKey)) throw new HttpError("validation-error", "The API key must not contain spaces", [{ field: "apiKey", message: "Paste the key without spaces or line breaks", code: "INVALID_FORMAT" }]);
  return apiKey;
}

export async function createConnection(userId: string, input: { provider: ProviderId; label: string; apiKey: string; baseUrl?: string }): Promise<Connection> {
  if (!isProviderSupported(input.provider)) {
    throw new HttpError("validation-error", "This provider is not available yet", [{ field: "provider", message: "Not available yet", code: "PROVIDER_NOT_SUPPORTED" }]);
  }
  // Custom providers point at a user-supplied OpenAI-compatible API: validated (HTTPS, public host)
  // before anything is stored. Built-in providers must not carry a base URL (no SSRF surface).
  let baseUrl: string | null = null;
  if (input.provider === "custom") baseUrl = normalizeCustomBaseUrl(input.baseUrl);
  else assertNoBaseUrl(input.baseUrl);
  const apiKey = normalizeKey(input.apiKey);
  const db = getDb();
  if ((await db.providerConnection.count({ where: { userId } })) >= MAX_CONNECTIONS_PER_USER) {
    throw new HttpError("conflict", `At most ${MAX_CONNECTIONS_PER_USER} connections are allowed`);
  }

  // The id is chosen first because it is part of the encryption's associated data.
  const id = randomUUID();
  try {
    const row = await db.providerConnection.create({
      data: {
        id,
        userId,
        provider: input.provider,
        label: input.label,
        baseUrl: input.provider === "custom" ? baseUrl : null,
        encryptedKey: encryptSecret(apiKey, connectionAad(userId, id)),
        keyVersion: getKeyring().currentVersion,
        keyLast4: keyLast4(apiKey),
      },
    });
    return toConnectionDto(row);
  } catch (error) {
    if (isUniqueViolation(error)) throw labelTaken();
    throw error;
  }
}

function normalizeCustomBaseUrl(raw: string | undefined): string {
  if (raw === undefined || raw.trim() === "") {
    throw new HttpError("validation-error", "A custom provider needs a base URL", [{ field: "baseUrl", message: "A custom provider needs a base URL", code: "BASE_URL_REQUIRED" }]);
  }
  try {
    return validateCustomProviderBaseUrl(raw);
  } catch (error) {
    throw new HttpError("validation-error", error instanceof Error ? error.message : "Invalid base URL", [{ field: "baseUrl", message: error instanceof Error ? error.message : "Invalid base URL", code: "INVALID_BASE_URL" }]);
  }
}

function assertNoBaseUrl(baseUrl: string | undefined): void {
  if (baseUrl !== undefined) {
    throw new HttpError("validation-error", "baseUrl is only valid for custom providers", [{ field: "baseUrl", message: "baseUrl is only valid for custom providers", code: "BASE_URL_NOT_ALLOWED" }]);
  }
}

export async function updateConnection(userId: string, id: string, input: { label?: string | undefined; apiKey?: string | undefined; baseUrl?: string | undefined }): Promise<Connection> {
  const current = await requireConnection(userId, id);
  const data: Prisma.ProviderConnectionUpdateInput = {};
  if (input.label !== undefined) data.label = input.label;
  if (input.baseUrl !== undefined) {
    if (current.provider !== "custom") {
      throw new HttpError("validation-error", "baseUrl is only valid for custom providers", [{ field: "baseUrl", message: "baseUrl is only valid for custom providers", code: "BASE_URL_NOT_ALLOWED" }]);
    }
    try {
      data.baseUrl = validateCustomProviderBaseUrl(input.baseUrl);
    } catch (error) {
      throw new HttpError("validation-error", error instanceof Error ? error.message : "Invalid base URL", [{ field: "baseUrl", message: error instanceof Error ? error.message : "Invalid base URL", code: "INVALID_BASE_URL" }]);
    }
  }
  if (input.apiKey !== undefined) {
    const apiKey = normalizeKey(input.apiKey);
    data.encryptedKey = encryptSecret(apiKey, connectionAad(userId, current.id));
    data.keyVersion = getKeyring().currentVersion;
    data.keyLast4 = keyLast4(apiKey);
    // A new key is unproven until it is tested.
    data.status = "untested";
    data.lastError = null;
    data.lastValidatedAt = null;
  }
  try {
    return toConnectionDto(await getDb().providerConnection.update({ where: { id }, data }));
  } catch (error) {
    if (isUniqueViolation(error)) throw labelTaken();
    throw error;
  }
}

/** Real deletion: the row, and with it the ciphertext, is removed (REQ-KEY-05). Usage history is kept without the link. */
export async function deleteConnection(userId: string, id: string): Promise<void> {
  await requireConnection(userId, id);
  await getDb().providerConnection.deleteMany({ where: { id, userId } });
}

const statusFor = (code: AdapterError["code"]) => (code === "invalid_key" ? "invalid" : code === "rate_limited" ? "rate_limited" : "error");

export async function testConnection(userId: string, id: string) {
  const row = await requireConnection(userId, id);
  const apiKey = decryptKey(row);
  const started = performance.now();
  let errorCode: AdapterError["code"] | null = null;
  try {
    await getAdapterForConnection(row).validateConnection(apiKey);
  } catch (error) {
    if (!(error instanceof AdapterError)) throw error;
    errorCode = error.code;
  }
  // D-77: the sendChat-only parsing codes can never come from validateConnection; the guard keeps the
  // connection contract and the DB enum exact instead of widening them.
  const connectionErrorCode = errorCode !== null && isConnectionErrorCode(errorCode) ? errorCode : null;
  const status = connectionErrorCode === null ? "valid" : statusFor(connectionErrorCode);
  await getDb().providerConnection.update({
    where: { id },
    data: { status, lastError: connectionErrorCode, lastValidatedAt: connectionErrorCode === null ? new Date() : row.lastValidatedAt },
  });
  return { ok: connectionErrorCode === null, status, errorCode: connectionErrorCode, durationMs: Math.round(performance.now() - started) } as const;
}

export async function setDefault(
  userId: string,
  input: { connectionId: string; modelId: string; contextBreadth: ConnectionRow["contextBreadth"]; acknowledgedSwitchNotice: boolean },
): Promise<Connection> {
  const db = getDb();
  const row = await requireConnection(userId, input.connectionId);
  if (row.provider !== "custom" && !isProviderSupported(row.provider)) throw new HttpError("conflict", "This provider is not available yet");
  if (row.provider === "custom" && !row.baseUrl) throw new HttpError("conflict", "This custom provider has no base URL configured");
  if (row.status === "invalid") throw new HttpError("conflict", "The provider rejected this key. Replace it before using it.");

  if (row.provider === "custom") {
    // A custom provider has no model catalog: the model id is entered manually and validated for shape only.
    const manualModelId = input.modelId.trim();
    if (manualModelId === "" || manualModelId.length > 200) {
      throw new HttpError("validation-error", "Enter the model id exactly as the provider documents it", [{ field: "modelId", message: "Invalid model id", code: "INVALID_MODEL_ID" }]);
    }
    input = { ...input, modelId: manualModelId };
  } else {
    const model = await db.modelCatalog.findUnique({ where: { provider_modelId: { provider: row.provider, modelId: input.modelId } } });
    if (!model || !model.enabled) {
      throw new HttpError("validation-error", "The model was not found. Refresh the model list.", [{ field: "modelId", message: "Unknown model", code: "MODEL_NOT_FOUND" }]);
    }
  }

  const existing = await db.providerConnection.findFirst({ where: { userId, isDefault: true } });
  const isSwitch = existing !== null && existing.id !== row.id;
  if (isSwitch && !input.acknowledgedSwitchNotice) {
    throw new HttpError("validation-error", "Confirm that you understand what changes when switching provider", [
      { field: "acknowledgedSwitchNotice", message: "Required when switching to another connection", code: "SWITCH_NOTICE_REQUIRED" },
    ]);
  }

  const updated = await db.$transaction(async (tx) => {
    await tx.providerConnection.updateMany({ where: { userId, isDefault: true, id: { not: row.id } }, data: { isDefault: false } });
    const next = await tx.providerConnection.update({
      where: { id: row.id },
      data: { isDefault: true, defaultModelId: input.modelId, contextBreadth: input.contextBreadth },
    });
    await tx.auditEvent.create({
      data: { actorId: userId, action: "provider.default_changed", entityType: "ProviderConnection", entityId: row.id, metadata: { provider: row.provider, switched: isSwitch, contextBreadth: input.contextBreadth } },
    });
    return next;
  });
  return toConnectionDto(updated);
}

/** Server-only: the plaintext key for one provider call (Phase 6 chat). Never pass the result to a client or a logger. */
export async function getDecryptedKey(userId: string, connectionId: string) {
  const row = await requireConnection(userId, connectionId);
  return { apiKey: decryptKey(row), provider: row.provider, defaultModelId: row.defaultModelId };
}
