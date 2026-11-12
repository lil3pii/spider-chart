# Deployment and Production Operations (Phase 10)

Status vocabulary: **verified** (proven by a command in this repo), **documented** (procedure written,
not executed here), **deferred** (explicitly out of scope for the MVP).

## 1. Runtime requirements

| Item | Requirement | Status |
|------|-------------|--------|
| Node.js | 22 LTS or newer (24 verified locally) | verified |
| PostgreSQL | 15+ (17 used in development), one database per environment | verified locally |
| Memory | 512 MB is enough for the app; PostgreSQL needs its usual allowance | documented |
| Reverse proxy | TLS termination in front of `next start` (or a platform equivalent) | documented |

## 2. Environment variables (names only; values never belong in the repository)

| Variable | Required | Purpose |
|----------|----------|---------|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `APP_BASE_URL` | yes | Public absolute URL; used for auth base URL, origin checks and email links |
| `BETTER_AUTH_SECRET` | yes | Session signing secret, 32+ characters |
| `APP_ENCRYPTION_KEY` | yes | Base64, exactly 32 bytes; encrypts stored provider keys. The server fails closed without it |
| `APP_ENCRYPTION_KEY_VERSION` | yes | Integer, identifies the active master key |
| `APP_ENCRYPTION_KEY_PREVIOUS`, `APP_ENCRYPTION_KEY_PREVIOUS_VERSION` | rotation only | Previous key for decrypting existing rows |
| `EMAIL_TRANSPORT` | yes | `outbox` (development) or a configured production transport — see limitation R-03 |
| `AI_REQUEST_TIMEOUT_MS`, `MODEL_CACHE_TTL_SECONDS`, `LOG_LEVEL` | optional | Defaults: 30000, 21600, info |

Generate secrets on any OS, e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
**Never reuse the development keys.**

## 3. Secure production settings (verified by code paths)

- **Cookies**: `useSecureCookies` follows `NODE_ENV === "production"` (auth config), so HTTPS cookies are
  `Secure; HttpOnly; SameSite=Lax`. The app must run behind HTTPS in production.
- **Origin checks**: every mutating `/api/v1` request passes the origin check (`lib/http/origin.ts`);
  `APP_BASE_URL` must be the exact public origin.
- **Encryption**: provider keys are AES-256-GCM with per-row AAD; the master key never enters the DB or
  the client bundle (`bundle:scan` fails the build otherwise).
- **Rate limits**: in-memory per instance (limitation L-07). **Before running more than one instance,
  move the limiter to a shared store (e.g. Redis)** — the current deployment assumption is a single Node
  process.

## 4. First deployment

```bash
npm ci                    # exact versions from the committed lockfile
npm run build             # production build (Turbopack)
npx prisma migrate deploy # apply committed migrations; never use db:reset in production
npm run start             # next start behind the TLS proxy
curl -fsS "$APP_BASE_URL/api/health"   # expect {"ok":true,"db":"up"}
```

`db:deploy`/`migrate deploy` is additive and non-destructive by design; migrations are committed under
`prisma/migrations/` and reproduced by the drift test (`tests/unit/migrations.test.ts`).

## 5. Backup and restore

- **Backup**: `pg_dump --format=custom "$DATABASE_URL" > spider-$(date +%F).dump` on a schedule; keep
  at least the last 14 daily copies off the host. The dump contains encrypted provider keys, whose
  decryption also requires `APP_ENCRYPTION_KEY` (store it in the secret manager, not next to the dump).
- **Restore rehearsal** (staging only, never against a live database): create an empty database, run
  `pg_restore --dbname "$STAGING_DATABASE_URL" dump`, then `npx prisma migrate status` and
  `curl /api/health`. Restoring over a database with user data is destructive and requires explicit approval.
- Retention: user data is deleted with the account (cascade); audit/usage rows follow their FK policies.

## 6. Logging and monitoring

- The app logs error names and trace ids only; secret values are never logged (`scan-secrets`, tests).
- Health endpoint: `GET /api/health` reports DB connectivity — use it for liveness/readiness probes.
- Suggested external monitoring: process uptime, p95 latency of `/`, 5xx rate, and `pg` connection count.

## 7. Deployment checklist

1. Secrets generated; `.env.local` never shipped; `npm run secrets:scan && npm run bundle:scan` pass.
2. `npm run verify` green locally against a disposable database.
3. `prisma migrate deploy` executed on the target database; `migrate status` reports up to date.
4. HTTPS + `APP_BASE_URL` match; cookies show `Secure; HttpOnly; SameSite=Lax`.
5. One real AI round trip with a user-provided key (see docs/SECURITY.md R-03 for the email transport
   decision before enabling password recovery in production).
6. Backup job scheduled and one restore rehearsed on staging.

## 8. Known deployment limitations

- Single-instance assumption for the in-memory rate limiter (L-07) and auth rate limits (R-06).
- Production email transport is not configured yet (R-03); password recovery stays disabled in
  production until it is.
- No CDN/caching layer is configured; the app is fully dynamic (`force-dynamic`) by design at this scale.
## 9. Email delivery in production (R-03 resolved, D-75)

Production uses a real SMTP relay through nodemailer, configured only by environment variables:
`EMAIL_TRANSPORT=smtp` with `SMTP_HOST`, `SMTP_PORT` (default 587), `SMTP_USER`/`SMTP_PASS`,
`SMTP_SECURE=true|false` and `EMAIL_FROM`. The transport never logs or forwards provider text;
failures surface as a fixed message (no addresses or credentials).

**Tested:** `tests/integration/smtp-transport.test.ts` starts a real SMTP server on localhost
(smtp-server), performs the full AUTH handshake, delivers a reset-style message and asserts the
recipient, subject and body; a second case proves bad credentials fail without leaking them (2/2 pass).
Password recovery stays disabled until `EMAIL_TRANSPORT=smtp` is configured on the deployment.

## 10. Backup rehearsal executed (2026-11-12)

| Step | Result |
|------|--------|
| Source | disposable development database `spider_chart_itest` |
| Dump | `pg_dump -Fc` → 172 KB (`.local/backup/spider-itest.dump`) |
| Restore | `pg_restore` into a fresh `spider_chart_restore` database, exit 0 |
| Row counts | identical before/after: users=1, fields=2, activities=1, scores=1, verification=1 |
| Schema | 52 indexes and 18 CHECK constraints present in the restored database |
| Migrations | `prisma migrate status` against the restored database: "Database schema is up to date!" |
| Spot check | the recorded score row survives with its exact value (Gym 8.888…, confirmed) |

The rehearsal used only disposable databases; the restore database can be removed with
`dropdb -U spider spider_chart_restore` once its inspection is done. Regression evidence: a
non-test user's data (3 fields, 1 activity, 1 score) was identical before and after a full
`npm run verify` run; the test suite only deletes `itest-` prefixed accounts by design.

## 11. Content Security Policy (Phase 10)

`next.config.ts` now sends a CSP for every path: `default-src 'self'; base-uri 'self';
form-action 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data: blob:;
font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline';
connect-src 'self'; manifest-src 'self'; worker-src 'self' blob:`. The E2E suite passes with the
policy enforced. **Known limitation:** `'unsafe-inline'` for scripts remains because the app
intentionally runs without Next middleware (D-29) and Next's bootstrap inline scripts need a nonce
that only middleware can inject; a nonce-based policy is the Phase 10+ follow-up (T12).
### 9.1 External delivery is not part of transport verification

The SMTP test proves the application talks correct SMTP to any relay. It does **not** verify that a
specific provider accepts the connection and that messages reach real inboxes — that depends on the
relay's TLS/auth mode, SPF/DKIM/DMARC records for the sending domain, and provider rate limits. After
configuring `EMAIL_TRANSPORT=smtp` on the deployment, send one real password-recovery email to a
controlled mailbox and confirm both arrival and link validity before enabling recovery for users.
