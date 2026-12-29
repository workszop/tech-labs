# Service Agent Lab - Worker API gateway

The only server-side component of Service Agent Lab. The browser app (GitHub Pages) holds
the simulated company systems, executes the agent's tools and does chunking,
vector storage (IndexedDB) and cosine search of the knowledge base itself; this
Cloudflare Worker handles:

- access codes → bearer-token sessions
- the embeddings proxy to an OpenAI-compatible provider, in production through `rag-lab-api` (or an offline `mock` provider)
- one model turn of the service agent per `POST /api/agent`: system prompt, tool
  definitions, model, validation of the model's tool calls and per-run limits
- rate limits, quotas, usage and cost accounting (D1)
- admin operations (create / list / update / revoke codes)

The API contract is `../shared/api-types.ts`; the tool registry is
`../shared/tools.ts` and the agent system prompt `../shared/agent-prompt.ts`.
They are imported by relative path; wrangler/esbuild bundles them and `tsc`
includes them.

## Endpoints

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/health` | none | status, provider, models, boolean config checks (no secrets) |
| POST | `/api/activate` | none | `{code}` → `{token, session}` (throttled) |
| GET | `/api/session` | session | `SessionInfo` |
| POST | `/api/logout` | session | 204, revokes the session (idempotent) |
| GET | `/api/usage` | session | `UsageInfo` |
| POST | `/api/embeddings` | session | `{inputs}` → vectors, rate-limited + quota |
| POST | `/api/agent` | session | `AgentRequest` → `AgentResponse`: one model turn of an agent run, rate-limited + quota + run limits |
| POST | `/api/admin/codes` | admin | create 1..200 codes; plaintext returned once (201) |
| GET | `/api/admin/codes` | admin | list + totals |
| PATCH | `/api/admin/codes/:id` | admin | limits / expiry / label / status / resetUsage / revokeSessions |
| DELETE | `/api/admin/codes/:id` | admin | revoke code + all its sessions (row and usage kept) |

### `POST /api/agent`

The browser drives the agent loop and executes the tools against the simulated
company systems; each model turn is one request carrying the whole transcript.

Request (`AgentRequest`):

```json
{
  "runId": "8f3c2a9e-6b1d-4c2e-9a7f-0d5e4b3c2a10",
  "lang": "en",
  "customer": { "id": "CUST-1042", "name": "Emma Wilson" },
  "enabledTools": ["get_customer_orders", "check_warranty", "search_service_knowledge"],
  "messages": [
    { "role": "user", "content": "My Barista Pro 500 shows E04. Is it covered?" },
    { "role": "assistant", "content": "", "toolCalls": [{ "id": "call_1", "name": "get_customer_orders", "arguments": { "customer_id": "CUST-1042" } }] },
    { "role": "tool", "toolCallId": "call_1", "name": "get_customer_orders", "content": "{\"customer_id\":\"CUST-1042\",\"orders\":[...]}" }
  ]
}
```

- `runId`: a UUID, new for every customer message; all turns of one answer share it.
  A run belongs to the session that started it.
- `customer.id` must look like `CUST-1234`, `customer.name` 1 to 80 characters (line breaks and control characters are collapsed to single spaces before it goes into the system prompt).
- `enabledTools`: known tool names, no duplicates. Only these are sent to the model.
- `messages`: no system message; the first is a user message, every assistant
  tool call is answered by exactly one tool message before anything else, tool
  call ids are unique, and the last message is a user or tool message.
- A `model` other than the server's is `model_not_allowed`; `system`, `tools`
  or `temperature` in the body is `invalid_request`.

The Worker builds the system prompt (`buildAgentSystemPrompt`, date `SIM_TODAY`),
sends only the enabled tools, calls the model (at most 4,000
output tokens with a reasoning effort, else 700 at temperature 0.2) and checks every tool call in order.

Response (`AgentResponse`):

| Field | Meaning |
|---|---|
| `runId`, `step` | the run and the 1-based model turn within it |
| `model` | the server's chat model |
| `kind` | `tool_calls` or `final` |
| `assistantMessage` | append verbatim to the transcript (rejected calls appear with `arguments: {}`) |
| `toolCalls` | validated calls to execute: `name`, parsed `arguments`, `system`, `readOnly`, `requiresConfirmation` (true for `create_service_ticket`) |
| `rejected` | calls not to execute: `id`, `name`, `rawArguments`, `reason`, `message`; answer each with an error tool message and the run goes on |
| `forcedFinal` | true when this turn was sent without tools because a run limit was reached |
| `finishReason`, `usage`, `durationMs` | from the provider (usage estimated when it reports none) |
| `quota` | `UsageInfo` after this turn was accounted |
| `limits` | `maxSteps`, `maxToolCalls`, `maxRunTokens` and what the run has used so far |

Reject reasons (`rejected[].reason`):

| Reason | When |
|---|---|
| `unknown_tool` | the name is not in the tool registry (a nameless call gets the name `unknown`) |
| `tool_disabled` | a known tool that is not in `enabledTools` |
| `invalid_arguments` | arguments are not JSON or fail the tool's schema (an optional argument sent as `""` or `null` counts as omitted; a required one is an error) |
| `too_many_calls` | more than 5 valid calls in one turn, beyond the run's remaining tool calls, or any call on a forced-final turn |

Runs are tracked in `agent_runs` (counters only, owned by the session that
started them). Each step reserves its token estimate (input estimate + output limit)
atomically together with the step. The last allowed step (`maxSteps`), any
step after the run used `maxToolCalls`, and the step whose estimate would take
the run past `maxRunTokens` are sent without tools and return
`forcedFinal: true`, so the agent still writes an answer. Only a request after
that (the forced final answer was given, or `maxRunTokens` tokens reached) is
`run_limit_exceeded` (409); the forced final turn can take a run past
`maxRunTokens` by at most that one turn. A `runId` of another session is
`invalid_request`. A failed upstream call gives its step and its token
reservation back to the run (a run left without steps is removed).

With `PROVIDER=mock` the turn is answered by `mock-rule-based-agent`
(`src/providers/mock-agent.ts`), a deterministic rule-based stand-in that reads
the latest customer message and the tool results already in the transcript.
It quotes one or two whole sentences of the best current knowledge-base hit,
as plain text, and says so when it skipped a superseded one. By design a
current model-specific document or service bulletin wins over a higher-ranked
current general document; a superseded document is never quoted. Sentences are
split only at a real end (not inside 3.5, v2.1 or 14.11.2026, not after
abbreviations such as "np." or "e.g."); when the hit has no whole sentence to
quote, the answer names only the document title. It is a teaching
stand-in, not a language model.

Session auth = `Authorization: Bearer <token>`. Tokens are never accepted in
query strings (a request with `?token=`, `?access_token=`, `?code=`… is refused).

## Local development

```bash
cd agent-lab/worker
npm install
cp .dev.vars.example .dev.vars      # PROVIDER=mock, dev ADMIN_TOKEN, put a random CODE_PEPPER in
npm run db:migrate:local            # creates the local D1 in .wrangler/
npm run dev                         # http://localhost:8787
```

`.dev.vars` overrides the `vars` in `wrangler.jsonc`. Both ship with
`PROVIDER=mock`, so neither an API key nor `rag-lab-api` is needed; if `PROVIDER` is missing entirely the
code falls back to `openai-compatible`.

Create a code and try it:

```bash
export AGENT_LAB_API=http://localhost:8787 AGENT_LAB_ADMIN_TOKEN=dev-admin-token-change-me-0123456789
npm run admin -- create --count 3 --label "Local test"
curl -s localhost:8787/api/activate -H 'Content-Type: application/json' -d '{"code":"AGT-…"}'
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

The Worker is called `agent-lab-api` (`name` in `wrangler.jsonc`); its D1
database is `agent-lab`.

```bash
npx wrangler login
npx wrangler d1 create agent-lab                 # paste the database_id over REPLACE_WITH_D1_ID in wrangler.jsonc
npm run db:migrate:remote                        # applies migrations/0001_init.sql and 0002_agent_runs.sql
npx wrangler secret put CODE_PEPPER              # >= 16 chars, random, e.g. 32 bytes base64url - never change it later (all codes depend on it)
npx wrangler secret put ADMIN_TOKEN              # >= 24 chars, random
# edit vars in wrangler.jsonc: PROVIDER, ALLOWED_ORIGINS, models, prices, limits
npm run deploy                                   # after rag-lab-api, see below
```

**No provider key is needed.** The service binding `MODELS` sends the model calls to the
`ModelGateway` entrypoint of `rag-lab-api` (`../../rag-lab/worker/src/gateway.ts`), which adds its
key. So deploy `rag-lab-api` first, then this Worker; and rolling `rag-lab-api` back to a version
without the entrypoint breaks this Worker's model calls. With the binding a `PROVIDER_API_KEY` of
this Worker is ignored; without the binding (remove `services` in `wrangler.jsonc`) it is required.

Generate secrets with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

**Apply migrations before deploying.** Migration `0002_agent_runs.sql` creates
`agent_runs` and rebuilds `usage_events` so that its `operation` column accepts
`agent`. A Worker version that writes `agent` usage events fails every
`POST /api/agent` on a database without that migration, so always run
`npm run db:migrate:remote` first (the GitHub workflow
`.github/workflows/agent-lab-worker-deploy.yml` does it in that order).

### Configuration (vars)

| Var | Default | Meaning |
|---|---|---|
| `PROVIDER` | `openai-compatible` | `mock` (offline, deterministic) or `openai-compatible` |
| `PROVIDER_BASE_URL` | `https://openrouter.ai/api/v1` (code fallback: `https://api.openai.com/v1`) | any OpenAI-compatible endpoint. With `MODELS` it only decides the request format; the gateway calls the `PROVIDER_BASE_URL` of `rag-lab-api`, so keep both equal |
| `EMBEDDING_MODEL` / `CHAT_MODEL` | `openai/text-embedding-3-small` / `openai/gpt-6-luna` | must be in `ALLOWED_MODELS` here (else requests fail with `model_not_allowed`) and in that of `rag-lab-api` |
| `CHAT_REASONING_EFFORT` | `low` | `none`, `minimal`, `low`, `medium` or `high`; empty = not sent, for models that do not reason. It also decides the output limit and whether `temperature` is sent |
| `EMBEDDING_DIMENSIONS` | `1536` | vectors are validated against it (mock: always 256) |
| `EMBED_TIMEOUT_MS` / `CHAT_TIMEOUT_MS` | 20000 / 60000 | → `upstream_timeout` (`CHAT_TIMEOUT_MS` is per agent turn) |
| `*_PRICE_PER_MTOK` | 0.02 / 0.10 / 0.50 | USD per 1M tokens (embedding, chat input, chat output) |
| `ALLOWED_ORIGINS` | `https://tech-labs.warsztaty-ai.com,https://workszop.github.io` | comma list, exact match |
| `SESSION_TTL_MINUTES` | 240 | absolute session lifetime (never beyond code expiry) |
| `SESSION_IDLE_TIMEOUT_MINUTES` | 0 (off) | idle timeout using sliding `last_activity_at` |
| `RATE_LIMIT_PER_MINUTE` | 90 | per session, embeddings + agent turns. Indexing the knowledge base takes about 7 embedding requests per language and every agent step is one request, so a learner who switches language and then runs a scenario needs well over 30 |
| `AGENT_MAX_STEPS` / `AGENT_MAX_TOOL_CALLS` / `AGENT_MAX_RUN_TOKENS` | 8 / 12 / 80000 | per agent run; published in `capabilities.agent`; reaching any of them gives one last turn without tools |
| `ACTIVATION_MAX_ATTEMPTS` / `ACTIVATION_WINDOW_SECONDS` | 100 / 900 | per client IP (failed + in-flight attempts) |
| `ACTIVATION_GLOBAL_FAILURES_PER_MINUTE` | 600 | all IPs together; keep it well above the per-IP limit, or one address can block everyone |
| `ACTIVATION_MIN_RESPONSE_MS` | 250 | failed activations are padded to this duration |
| `DEFAULT_REQUEST_LIMIT` / `DEFAULT_TOKEN_LIMIT` / `DEFAULT_MAX_SESSIONS` | 600 / 1500000 / 3 | for new codes. With a real model one agent run costs about 15,000-25,000 tokens and indexing the knowledge base about 25,000-35,000 per language, so the defaults cover both languages plus about 60 runs (see `../README.md`, section 6) |
| `CLEANUP_RETENTION_DAYS` | 7 | cron deletes sessions expired/revoked longer ago, and agent runs older than that |
| `ACCESS_TEAM_DOMAIN` / `ACCESS_AUD` | empty | enable Cloudflare Access JWT verification for admin |

Secrets: `CODE_PEPPER`, `ADMIN_TOKEN`; `PROVIDER_API_KEY` only for `openai-compatible` without the `MODELS` binding.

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

`scripts/admin.mjs` (Node ≥ 20, no deps). Reads `AGENT_LAB_API` (default
`http://localhost:8787`) and `AGENT_LAB_ADMIN_TOKEN`, optionally
`CF_ACCESS_CLIENT_ID` / `CF_ACCESS_CLIENT_SECRET`.

```bash
npm run admin -- create --count 10 --label "Workshop Nov" --expires 2026-12-31 \
  --requests 600 --tokens 1500000 --max-sessions 3 --csv codes.csv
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
| Body size: embeddings / agent / activate / admin | 512 KB / 256 KB / 4 KB / 32 KB | `payload_too_large` 413 |
| Inputs per embeddings call | 64 | 413 |
| Estimated tokens per embedding input | 2000 | 413 |
| Agent transcript | 60 messages; user message 1000 chars; tool result 16000 chars | 413 |
| Estimated agent input tokens (system + tools + transcript) | 24000 | 413 |
| Agent run | 8 steps, 12 tool calls (5 per step), 80000 tokens | `forcedFinal` (one last turn without tools), then `run_limit_exceeded` 409 |
| Requests per session per minute | `RATE_LIMIT_PER_MINUTE` (90) | `rate_limited` 429 + `retryAfterSeconds` |
| Activation attempts per IP | 100 / 15 min (failed + in-flight) | 429 |
| Failed activations, global | 60 / min | 429 |

A body with `model` different from the server's model is `model_not_allowed`;
`system`, `tools` or `temperature` in an agent request is `invalid_request`.
The client can never choose provider URLs, models, tools or the system prompt.

## Quotas and accounting

- Before calling upstream, one conditional `UPDATE … RETURNING` reserves
  `requests_used + 1` and `tokens_used + estimate` only if the code is active,
  not revoked/expired, and both budgets have room. D1 executes statements
  serially, so parallel requests cannot overshoot the code's budgets (tested: 10
  parallel requests against a limit of 3 → exactly 3 succeed). Within a run,
  parallel requests cannot exceed the step limit; the run's token budget can be
  exceeded by at most one (forced final) turn, and its tool-call budget by at
  most the calls of one step per parallel request.
  - estimate: embeddings = Σ of the shared estimate (`packages/shared/tokens.ts`: ASCII characters / 4, every other character 2.5 tokens, so Polish is not undercounted); agent turn = estimated input tokens + the output limit (4,000 or 700).
- Afterwards a single D1 batch replaces the estimate with the provider-reported
  usage (or the estimate if none is reported), adds the cost, and inserts a
  `usage_events` row (`ok` / `error` / `aborted`; operation `embeddings` or
  `agent`; token counts only - never prompt or document text).
- **Upstream failure:** the token reservation is refunded; **the request stays
  counted** (it used a request slot; this also caps retry storms against a failing provider).
  A **timed-out or abandoned** call (agent turn or embeddings) is charged its input estimate instead
  (usage event `aborted`): the provider has usually billed the input, and
  aborting every request must not bypass the code's token limit.
  A failed agent turn also gives its step back to the run.

## Security notes

- **Access codes**: `AGT-XXXX-XXXX-XXXX-XXXX-XXXX`, 20 Crockford base32 symbols from
  `crypto.getRandomValues` = 100 bits. Input is normalised (trim, uppercase, drop
  spaces/dashes, O→0, I/L→1, optional `AGT` prefix). Only
  `HMAC-SHA256(CODE_PEPPER, normalised)` is stored. Unknown and malformed codes
  get an identical `invalid_code` response, padded to a minimum duration.
- **Sessions**: 32 random bytes, base64url; only `SHA-256(token)` is stored as the
  session id. Cross-site (github.io ↔ workers.dev) → bearer tokens, no cookies,
  so no CSRF surface. Tokens live in browser memory only; the web app sends a
  best-effort `keepalive` logout on page unload. `max_sessions` is enforced in
  the same D1 batch (a transaction) that creates the session: an activation
  beyond the limit revokes the code's least recently used session instead of
  failing, so a reload never locks a learner out. A code shared by more people
  than its session limit makes them log each other out.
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
  The cron (`17 3 * * *` UTC) deletes old sessions, agent runs and rate-limit windows.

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
src/routes/agent.ts     POST /api/agent
src/agent-runs.ts       per-run step / tool-call / token counters
src/providers/          the tool-calling turn: openai-compatible, mock, mock-agent (rule-based agent)
migrations/*.sql
scripts/admin.mjs       admin CLI (shared code, this lab's variables)
test/*.test.ts          Vitest (workers pool, real D1)
```
