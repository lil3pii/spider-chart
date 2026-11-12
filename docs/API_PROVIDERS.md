# AI Providers

Implements Master Prompt §4. The TypeScript contract lives in `src/contracts/providers.ts`
(`AIProviderAdapter`). Provider-specific endpoints, auth headers, parameters and limits are **not**
recorded here from memory: each adapter is written in Phase 5 against the provider's current official
documentation, and the findings are added to this file with the verification date.

## 1. Adapter responsibilities

| Operation | Contract |
|-----------|----------|
| `validateConnection(apiKey)` | Cheap authenticated call; returns `ok` or a typed error; never echoes the key |
| `listModels(apiKey)` | Returns normalized model descriptors fetched from the provider when it offers a listing |
| `sendChat(request)` | Sends messages, optional structured-output request, timeout and abort signal; returns normalized text/JSON, usage when reported, duration |
| Error mapping | Every failure becomes one of: `invalid_key`, `rate_limited`, `model_unavailable`, `timeout`, `provider_error`, `bad_request`, `network_error`, `empty_content`, `unsupported_content`, `truncated_content` |
| Usage extraction | `inputTokens`/`outputTokens` only when the provider reports them; otherwise `null` and the cost is labelled an estimate |
| Capability flags | `structuredOutput: verified | unknown | unsupported`, `maxContext`, `streaming`; unknown means "do not rely on it" |

Services and components never branch on provider names; they use the adapter registry
(`getAdapter(providerId)`), and only `lib/ai/adapters/*` contains provider-specific code.

## 2. Provider support plan

| Provider | MVP status | Phase | Notes |
|----------|------------|-------|-------|
| OpenRouter | First adapter | 5 | Model listing and free-model discovery come from its data; free status is shown only when the data proves it. Free models can be rate-limited or withdrawn: no promises, no silent fallback |
| OpenAI | Second adapter | 10 | Official adapter (`lib/ai/adapters/openai.ts`, D-72): `GET /models` validates a key and lists models; `POST /chat/completions` sends messages with `max_completion_tokens` and `response_format` when requested. The API exposes no pricing or free tier, so `isFree` stays unknown and costs are estimated from the price table (D-71). Live opt-in test: `tests/integration/openai-live.test.ts` (requires a key AND `OPENROUTER_LIVE_TESTS=1`, D-78) |
| Remaining official providers (Anthropic, Google Gemini) | Incremental | after 10 | One adapter per release, each with contract tests and recorded fixtures |
| OpenAI-compatible custom base URL | Deferred | — | Needs SSRF controls (see SECURITY.md T6) |

## 3. Model registry rules (REQ-MOD-01, REQ-MOD-02)

- Table `ModelCatalog` stores provider, `modelId`, display name, enabled flag, capabilities, structured-output verification, `fetchedAt`, `isFree` (nullable = unknown).
- Fetch from the official listing when available; otherwise a documented static list with a source note. Cache with a TTL (default 6 h); a page load never triggers an upstream call when the cache is fresh.
- `structuredOutput = verified` is set only after a real round trip that returned a valid `AiTurnResultV1` for that model; it is never assumed from documentation.
- If the selected model fails with `model_unavailable`, the user sees a clear message. A fallback model is used only if the user enabled an explicit fallback setting and named the fallback model.

## 4. Fixed internal response format

Every adapter output is normalized by the orchestrator into `AiTurnResultV1`
(`src/contracts/ai-turn.ts`). Validation, ownership checks for field ids, and the single repair attempt
happen in the orchestrator, **after** the adapter, so behavior is identical for every provider.

## 5. Switching providers or keys (Master Prompt §12)

Switching changes only the outgoing connection. Before the switch the UI shows the required notice and
asks how much context the new provider may receive: current conversation only, memory summary, or
broader relevant context. The choice is stored per switch and applied by the context builder.

## 6. OpenRouter (implemented in Phase 5)

Verified against the official OpenRouter API reference on 2026-10-19. Code: `src/lib/ai/adapters/openrouter.ts`.

| Operation | Request | Notes |
|-----------|---------|-------|
| `validateConnection` | `GET https://openrouter.ai/api/v1/key` with `Authorization: Bearer <key>` | Only the HTTP status is used; the response body (which describes the key) is discarded |
| `listModels` | `GET https://openrouter.ai/api/v1/models` **without** a key | The list is public; the key is deliberately not sent. Pricing arrives as strings in USD per token; `isFree` is true only when both prompt and completion price parse to 0, false when any is above 0, null when missing |
| `sendChat` | `POST https://openrouter.ai/api/v1/chat/completions` with `model`, `messages`, `stream:false`, optional `max_tokens`, optional `response_format:{type:"json_object"}` | Text from `choices[0].message.content`; `usage.prompt_tokens`, `usage.completion_tokens` and `usage.cost` are read when present, otherwise `null` (never zero) |

HTTP status to closed error code (raw provider text is never forwarded, a canary test proves it):

| Status | Code | Retryable |
|--------|------|-----------|
| 401, 403 | `invalid_key` | no |
| 404 | `model_unavailable` | no |
| 408 | `timeout` | yes |
| 429 | `rate_limited` (keeps `Retry-After`) | yes |
| 400, 413, 422 | `bad_request` | no |
| 402 (insufficient credits) | `provider_error` | no |
| 5xx and others | `provider_error` | 5xx only |
| network failure | `network_error` | yes |
| own timeout | `timeout` | yes |
| `error` object inside a 200, unparseable body | `provider_error` | no |
| `message.content` null or missing | `empty_content`; `truncated_content` when finish_reason=length (D-77) | no |
| `message.content` not a string and not a text-part array | `unsupported_content` | no |

Assumptions that are **not** verified and are checked by the opt-in live test (`tests/integration/openrouter-live.test.ts`; double-gated with the explicit `OPENROUTER_LIVE_TESTS=1` flag, D-78, so plain test/verify runs stay network-free even when `.env.local` holds a real key):
the model list is returned in one response (no pagination handling is implemented), JSON mode is accepted by the models a user picks,
and free models behave as documented. `structuredOutput` is never set to `verified` by the adapter; only a real round trip in Phase 6 may do that.

Status of REQ-PRV-01: **partially met**. OpenRouter is done; the second official adapter (OpenAI or Anthropic, chosen by which key the owner has) is still open.

## 7. Model registry behavior (implemented)

- Catalog in `ModelCatalog`, per provider, shared by all users of that provider. Cache TTL `MODEL_CACHE_TTL_SECONDS` (default 21600).
- A page load never calls the provider while the cache is fresh; `refresh=true` does, and is limited to 6 per minute per user.
- A refresh replaces the catalog in one transaction and keeps any `verified` / `unsupported` verdict a model already had.
- If a refresh fails and an older catalog exists, the old one is served; with no catalog the typed error is returned (`provider-error`, `rate-limited` or `provider-timeout`).
- A default model must exist in the catalog. There is no fallback to another model anywhere.
