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
| Error mapping | Every failure becomes one of: `invalid_key`, `rate_limited`, `model_unavailable`, `timeout`, `provider_error`, `bad_request`, `network_error` |
| Usage extraction | `inputTokens`/`outputTokens` only when the provider reports them; otherwise `null` and the cost is labelled an estimate |
| Capability flags | `structuredOutput: verified | unknown | unsupported`, `maxContext`, `streaming`; unknown means "do not rely on it" |

Services and components never branch on provider names; they use the adapter registry
(`getAdapter(providerId)`), and only `lib/ai/adapters/*` contains provider-specific code.

## 2. Provider support plan

| Provider | MVP status | Phase | Notes |
|----------|------------|-------|-------|
| OpenRouter | First adapter | 5 | Model listing and free-model discovery come from its data; free status is shown only when the data proves it. Free models can be rate-limited or withdrawn: no promises, no silent fallback |
| One official provider (OpenAI or Anthropic, chosen in Phase 5 by owner key availability) | Second adapter | 5 | Proves the abstraction with a different message format |
| Remaining official providers (OpenAI, Anthropic, Google Gemini) | Incremental | after 5 | One adapter per release, each with contract tests and recorded fixtures |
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
