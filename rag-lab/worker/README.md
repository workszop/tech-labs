# RAG Lab — Worker API gateway

The only server-side component of RAG Lab. The browser app (GitHub Pages) does
chunking, vector storage (IndexedDB) and cosine search itself; this Cloudflare
Worker handles:

- access codes → bearer-token sessions
- the embeddings + chat proxy to an OpenAI-compatible provider (or an offline `mock` provider)
- rate limits, quotas, usage and cost accounting (D1)
- admin operations (create / list / update / revoke codes)

It also holds the provider key for the other labs: the named entrypoint `ModelGateway`
(`src/gateway.ts`) takes model calls from Workers that bind it as a service (`agent-lab-api`
does). It has no public URL, accepts only `POST /chat/completions` and `/embeddings` (at most
1 MB) for models in `ALLOWED_MODELS`, replaces any incoming `Authorization` with this Worker's
key and returns the provider's status and body. It applies no access codes, quotas or cost
accounting: the calling Worker does. Content is not logged. **Deploy this Worker before
`agent-lab-api`; rolling it back to a version without the entrypoint breaks Service Agent Lab's
model calls.** The compatibility flag `enable_request_signal` is needed so that a call the
other Worker aborts is also cancelled at the provider.

The API contract is `../shared/api-types.ts`. The chat prompt is always built
server-side with `../shared/prompt.ts` (`buildChatMessages`) and echoed back as
`PromptEcho`. Both are imported by relative path; wrangler/esbuild bundles them
and `tsc` includes them.

## Endpoints

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/health` | none | status, provider, models, boolean config checks (no secrets) |
| POST | `/api/activate` | none | `{code}` → `{token, session}` (throttled) |
| GET | `/api/session` | session | `SessionInfo` |
| POST | `/api/logout` | session | 204, revokes the session (idempotent) |
| GET | `/api/usage` | session | `UsageInfo` |
| POST | `/api/embeddings` | session | `{inputs}` → vectors, rate-limited + quota |
| POST | `/api/chat` | session | `stream` defaults to `true` (SSE: `prompt` → `delta`* → `done` or `error`); optional `lang` (`"pl"` \| `"en"`, default `"en"`) picks the prompt template language |
| POST | `/api/admin/codes` | admin | create 1..200 codes; plaintext returned once (201) |
| GET | `/api/admin/codes` | admin | list + totals |
| PATCH | `/api/admin/codes/:id` | admin | limits / expiry / label / status / resetUsage / revokeSessions |
| DELETE | `/api/admin/codes/:id` | admin | revoke code + all its sessions (row and usage kept) |

Session auth = `Authorization: Bearer <token>`. Tokens are never accepted in
query strings (a request with `?token=`, `?access_token=`, `?code=`… is refused).

## Local development

```bash
cd rag-lab/worker
npm install
cp .dev.vars.example .dev.vars      # PROVIDER=mock, dev ADMIN_TOKEN, put a random CODE_PEPPER in
npm run db:migrate:local            # creates the local D1 in .wrangler/
npm run dev                         # http://localhost:8787
```

`.dev.vars` overrides the production-safe `vars` in `wrangler.jsonc` (which
default to `PROVIDER=openai-compatible`). With `PROVIDER=mock` no API key is needed.

Create a code and try it:

```bash
export RAG_LAB_API=http://localhost:8787 RAG_LAB_ADMIN_TOKEN=dev-admin-token-change-me-0123456789
npm run admin -- create --count 3 --label "Local test"
curl -s localhost:8787/api/activate -H 'Content-Type: application/json' -d '{"code":"RAG-…"}'
```

Trigger the cleanup cron locally: `curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=17+3+*+*+*"`.

Tests (real D1 in miniflare via `@cloudflare/vitest-plugin`):

```bash
npm run typecheck
npm test
```

> `.npmrc` sets `legacy-peer-deps=true`: npm 10's resolver crashes
> (`Cannot read properties of null (reading 'edgesOut')`) on vitest 4's optional
> peer graph. It does not change what gets installed for this project.

## Deploy

```bash
npx wrangler login
npx wrangler d1 create rag-lab                 # paste the database_id into wrangler.jsonc
npm run db:migrate:remote
npx wrangler secret put CODE_PEPPER            # ≥ 16 chars, random, e.g. 32 bytes base64url — never change it later (all codes depend on it)
npx wrangler secret put ADMIN_TOKEN            # ≥ 24 chars, random
npx wrangler secret put PROVIDER_API_KEY       # your OpenAI / compatible key
# edit vars in wrangler.jsonc: ALLOWED_ORIGINS, models, prices, limits
npm run deploy
```

Generate secrets with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

### Configuration (vars)

| Var | Default | Meaning |
|---|---|---|
| `PROVIDER` | `openai-compatible` | or `mock` (offline, deterministic) |
| `PROVIDER_BASE_URL` | `https://api.openai.com/v1` | any OpenAI-compatible endpoint |
| `EMBEDDING_MODEL` / `CHAT_MODEL` | `text-embedding-3-small` / `gpt-4o-mini` | must be in `ALLOWED_MODELS` (else requests fail with `model_not_allowed`) |
| `EMBEDDING_DIMENSIONS` | `1536` | vectors are validated against it (mock: always 256) |
| `EMBED_TIMEOUT_MS` / `CHAT_TIMEOUT_MS` | 20000 / 60000 | → `upstream_timeout` |
| `*_PRICE_PER_MTOK` | 0.02 / 0.15 / 0.60 | USD per 1M tokens (embedding, chat input, chat output) |
| `ALLOWED_ORIGINS` | `https://tech-labs.warsztaty-ai.com,https://workszop.github.io` | comma list, exact match |
| `SESSION_TTL_MINUTES` | 240 | absolute session lifetime (never beyond code expiry) |
| `SESSION_IDLE_TIMEOUT_MINUTES` | 0 (off) | idle timeout using sliding `last_activity_at` |
| `RATE_LIMIT_PER_MINUTE` | 30 | per session, embeddings + chat |
| `ACTIVATION_MAX_ATTEMPTS` / `ACTIVATION_WINDOW_SECONDS` | 100 / 900 | per client IP (failed + in-flight attempts) |
| `ACTIVATION_GLOBAL_FAILURES_PER_MINUTE` | 600 | all IPs together; keep it well above the per-IP limit, or one address can block everyone |
| `ACTIVATION_MIN_RESPONSE_MS` | 250 | failed activations are padded to this duration |
| `DEFAULT_REQUEST_LIMIT` / `DEFAULT_TOKEN_LIMIT` / `DEFAULT_MAX_SESSIONS` | 300 / 300000 / 3 | for new codes |
| `CLEANUP_RETENTION_DAYS` | 7 | cron deletes sessions expired/revoked longer ago |
| `ACCESS_TEAM_DOMAIN` / `ACCESS_AUD` | empty | enable Cloudflare Access JWT verification for admin |

Secrets: `CODE_PEPPER`, `ADMIN_TOKEN`, `PROVIDER_API_KEY`.

Optional: uncomment the `ratelimits` block in `wrangler.jsonc` to add a Workers
Rate Limiting binding (`RATE_LIMITER`) as an extra per-session limiter; the D1
limiter works on its own.

## Cloudflare Access for `/api/admin/*` (recommended in production)

1. Zero Trust → Access → Applications → *Add* → Self-hosted.
   Domain: your worker host, path `api/admin/*` (workers.dev hosts are supported; or use a custom domain).
2. Policy: *Allow* your admin e-mails. For the CLI add a second policy *Service Auth* with a
   service token (Access → Service credentials → Service tokens).
3. Copy the application's **AUD tag** and set the vars
   `ACCESS_TEAM_DOMAIN=<team>.cloudflareaccess.com`, `ACCESS_AUD=<aud tag>`, deploy.
4. The Worker then verifies `Cf-Access-Jwt-Assertion` (RS256 against
   `https://<team>/cdn-cgi/access/certs`, checks `aud`, `iss`, `exp`/`nbf`, caches keys 10 min).
   `Authorization: Bearer <ADMIN_TOKEN>` is still accepted as an alternative; with Access in
   front of `/api/admin/*`, every request has to pass Access first anyway. Delete the
   `ADMIN_TOKEN` secret to turn the bearer path off completely.
5. CLI through Access: `export CF_ACCESS_CLIENT_ID=… CF_ACCESS_CLIENT_SECRET=…`.

## Admin CLI

`scripts/admin.mjs` (Node ≥ 20, no deps). Reads `RAG_LAB_API` (default
`http://localhost:8787`) and `RAG_LAB_ADMIN_TOKEN`, optionally
`CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET`.

```bash
npm run admin -- create --count 10 --label "Workshop Nov" --expires 2026-12-31 \
  --requests 300 --tokens 300000 --max-sessions 3 --csv codes.csv
npm run admin -- list
npm run admin -- update <id> --requests 500 --tokens 500000 --expires none
npm run admin -- update <id> --disable            # or --enable
npm run admin -- update <id> --reset-usage --revoke-sessions
npm run admin -- revoke <id>
```

Every command accepts `--json`. A bare date for `--expires` means the end of that
day (UTC). Plaintext codes are printed once; `--csv` writes them to a file with mode 600.

## Limits

| Limit | Value | Over the limit |
|---|---|---|
| Body size: embeddings / chat / activate / admin | 512 KB / 128 KB / 4 KB / 32 KB | `payload_too_large` 413 |
| Inputs per embeddings call | 64 | 413 |
| Estimated tokens per embedding input | 2000 | 413 |
| Context chunks per chat | 10 | 413 |
| Question length | 1000 chars (after trim) | 413 |
| Estimated chat input tokens (system + context + question) | 12000 | 413 |
| `maxTokens` (output) | min 64, max 1024, default 500 | **clamped** (rounded) |
| `temperature` | min 0, max 1, default 0.2 | **clamped** |
| Chunk metadata (`chunkId`, `documentTitle`, `folder`) | 300 chars each | 413 |
| Requests per session per minute | `RATE_LIMIT_PER_MINUTE` (30) | `rate_limited` 429 + `retryAfterSeconds` |
| Activation attempts per IP | 100 / 15 min (failed + in-flight) | 429 |
| Failed activations, global | 60 / min | 429 |

Wrong *types* (e.g. `temperature: "hot"`) are `invalid_request`; out-of-range
numbers are clamped and the `PromptEcho` shows the values actually used.
A body with `model` different from the server's model is `model_not_allowed`;
any other client fields (`messages`, `system`, …) are ignored — the client can
never choose provider URLs, models or the system prompt.

## Quotas and accounting

- Before calling upstream, one conditional `UPDATE … RETURNING` reserves
  `requests_used + 1` and `tokens_used + estimate` only if the code is active,
  not revoked/expired, and both budgets have room. D1 executes statements
  serially, so parallel requests cannot overshoot (tested: 10 parallel requests
  against a limit of 3 → exactly 3 succeed).
  - estimate: embeddings = Σ of the shared estimate (`packages/shared/tokens.ts`: ASCII characters / 4, every other character 2.5 tokens, so Polish is not undercounted); chat = estimated input tokens + `maxTokens`.
- Afterwards a single D1 batch replaces the estimate with the provider-reported
  usage (or the estimate if none is reported), adds the cost, and inserts a
  `usage_events` row (`ok` / `error` / `aborted`; token counts only — never prompt or document text).
- **Upstream failure:** the token reservation is refunded; **the request stays
  counted** (it used a request slot; this also caps retry storms against a failing provider).
  If a stream fails, is cut off or the client disconnects mid-answer, the tokens
  already streamed are charged (estimated) since the provider really produced them.
  A **timed-out or abandoned** call is charged its input estimate (usage event
  `aborted`): the provider has usually billed the input, and aborting every
  request must not bypass the code's token limit.

## Security notes

- **Access codes**: `RAG-XXXX-XXXX-XXXX-XXXX-XXXX`, 20 Crockford base32 symbols from
  `crypto.getRandomValues` = 100 bits. Input is normalised (trim, uppercase, drop
  spaces/dashes, O→0, I/L→1, optional `RAG` prefix). Only
  `HMAC-SHA256(CODE_PEPPER, normalised)` is stored. Unknown and malformed codes
  get an identical `invalid_code` response, padded to a minimum duration.
- **Sessions**: 32 random bytes, base64url; only `SHA-256(token)` is stored as the
  session id. Cross-site (github.io ↔ workers.dev) → bearer tokens, no cookies,
  so no CSRF surface. Tokens live in browser memory only. `max_sessions` is
  enforced in the same D1 batch (a transaction) that creates the session: an
  activation beyond the limit revokes the code's least recently used session
  instead of failing, so a reload never locks a participant out. A code shared by
  more devices than its session limit makes them log each other out: set
  `--max-sessions` to at least the number of devices.
- **Brute force**: per-IP counter keyed by `HMAC(pepper, CF-Connecting-IP)` (raw IPs
  are never stored), incremented atomically *before* checking the code; successes
  give their slot back. Plus a global failed-attempts ceiling.
  *Classroom note:* participants behind one NAT share the IP budget, so it allows
  100 typos or simultaneous activations per 15 min; guessing a 100-bit code stays hopeless.
- **CORS is not auth**: exact-origin allowlist, `Vary: Origin`, no credentials.
  Browser requests from other origins get 403 `origin_not_allowed`; requests
  without `Origin` (curl, CLI) pass CORS but still need auth.
- **Admin** auth is separate (Access JWT or `ADMIN_TOKEN`, constant-time compare;
  disabled if `ADMIN_TOKEN` is shorter than 24 chars). Session tokens are never
  accepted on admin routes.
- **Provider**: URL, key and models come from server config only. Upstream error
  bodies are never forwarded; logs contain only operation, status and the
  upstream error type. All errors are `ApiErrorBody`; unexpected ones are
  `internal` without details.
- **Data minimisation**: no prompts, questions, documents or IPs are stored.
  The cron (`17 3 * * *` UTC) deletes old sessions and rate-limit windows.

## Layout

Everything the labs' Workers have in common (router, CORS, activation, sessions,
quotas, embeddings, admin, cleanup) lives in
[`packages/worker-core`](../../packages/worker-core/README.md); this folder holds
only what is specific to this lab.

```
src/index.ts            assembles the Worker: profile, own route, cleanup
src/lab.ts              lab profile: name, code prefix, HMAC label (never change it)
src/env.ts              own vars and defaults on top of the shared config
src/limits.ts           hard limits + Capabilities
src/routes/chat.ts      POST /api/chat
src/providers/          chat calls: openai-compatible, mock
migrations/0001_init.sql
scripts/admin.mjs       admin CLI (shared code, this lab's variables)
test/*.test.ts          Vitest (workers pool, real D1)
```
