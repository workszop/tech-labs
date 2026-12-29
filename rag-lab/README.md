# RAG Lab: build your own knowledge engine

RAG Lab is an interactive, transparent **Retrieval-Augmented Generation** playground for beginners. You get the documents of Rybex, the fictional canned-fish producer of the AI Project Lab – Rybex workshop. The built-in guide follows the workshop flow around one customer complaint (a bulging can and a crushed carton in a delivery). The app is one part at a time, in five parts:

| Part | Students face (the decisions) | Tech face (the mechanism) |
|------|-------------------------------|---------------------------|
| **Case** | The start page of the exercise: the Rybex complaint brief, eleven progress dots, one card with the current workshop step and the button into its part; extras and concepts under a collapsed "More"; the chat, with the fragments that reached the model under each answer. | The same chat next to the full trace of an answer (question vector, ranked fragments with scores, the context, the exact prompt echoed by the Worker, token usage), the pipeline diagram and the guide (the same single step card, with Back / Next). |
| **Data** | Which documents may the assistant use: folders and documents with checkboxes and warning marks (draft, outdated, personal data). A tick means "belongs to the knowledge base"; nothing changes until the next build. | The file tree with paths, version, characters, tokens, content hash and raw text. |
| **Vector database** | How to cut the documents (fragment size, overlap), what label each fragment carries, top-k and the minimum similarity; a preview of how one document is cut; one build button that applies additions and removals. | The embedder (model, dimensions), what is stored, the last build step by step, and the vector map (question view, 2D, 3D). |
| **Generator** | Read-only: the system prompt and both models. The decision: answer with documents, without, or both, one below the other. | Both system prompts, the user-message template, prompt version, temperature, answer length, streaming, usage and estimated cost. |
| **Benchmark** | Test questions with expected documents and answers, scored runs, the runs table and its CSV export. | The same, plus per case: where each expected document ranked and with what score, and the full trace. |

The parts bar names the five parts without numbers: they are parts of the stack, not steps. The steps are the **guide**, shown one at a time. Eleven workshop steps (sources, the draft winning the refund question with short chunks and top-k 1, removing the draft, the phone number from the register, where the app cuts the procedure, more context with top-k 5 or chunks twice as long, the section label, the batch question that misses the bulging-can rule, the fixes top-k 8 and chunks of 800, the benchmark, the runs CSV), then three extras (the vector map, answers with and without RAG, a similarity threshold of 0.6); each step works in one part (Data, Vector database, Data ×2, Vector database ×3, Data, Vector database, Benchmark ×2; extras: Vector database, Generator, Vector database), and choosing it (Start, Back, Next or a progress dot) opens that part. In the Students face a **step strip** under the parts bar carries the current step to every part: "Step 5 of 11", the title, the instruction (two lines, "Show all" for the rest), the step's own button where it does more than open the part, the step's questions and Back / Next. Most step buttons run an experiment: they set one decision (documents, chunk size, top-k, label, threshold), rebuild the base and ask the step's question; a step ticks only when the chat holds the answers that show the effect (`web/src/state/guideChecks.ts`). A step first asks what the team expects; "What you should see" appears once the step is done, or earlier through the small "Show the expected result" button (for a trainer, or a team that is stuck). Four steps have two or three tries (steps 3, 4, 6 and 9): the button names the next one ("Try 2 of 3: top-k 5, chunk 100"), the one-line strip on Case offers it too once the first is made, a finished one can be repeated, and the step ticks after all of them. Finished tries are stored with the ticks, so a reload or a language switch does not lose them; a failed request counts for nothing and the same button asks again. Step 5 shows the whole split of the complaint procedure with two sentences highlighted and asks whether one fragment holds both (the answer is computed from that split: at 400/60 they are apart in Polish and together in English). Step 10 needs two full runs with different settings or documents. A question of your own added between them does not take the first run away; a built-in question switched on after a run does, and the step says so. Every experiment sets chunk size, overlap, top-k, threshold and label itself and turns the documents on, whatever an extra or your own test left behind; the step's description names what it sets. The steps about the complaint procedure (2 to 7) cut at 400/60 in Polish and at 100/10 in English (`GUIDE_SPLITS` in `web/src/state/guideIds.ts`): the English section on food safety is short, so at 400 tokens the rule and its 24 hours always share a chunk and nothing would go missing. Steps 6 to 9 leave only their own documents in the knowledge base, because one more document can push the chunk the step is about in or out. The instruction opens in full the first time a step reaches its part on a wide screen; on a phone it stays at two lines, so the part's own controls are in view. Steps tick themselves from real state and stay ticked; the guide never moves on by itself: once a step is done its Next becomes the yellow button. After the eleventh step, Finish shows a closing card with three conclusions, the pilot decision, the export of the runs and the three extras. The parts bar marks the part of the current step with a small dot. The Tech face has no strip; its Guide tab in Case shows the same single step.

The **Students / Tech switch** in the header changes only the face of the part on screen; the part stays. It defaults to Students, is remembered in the browser, and the app never flips it by itself: the whole workshop can be done in the Students face. Access, usage, session, logout and "restore defaults" are in the account panel (the person icon); the cap icon opens the guide (the Case part, or its Guide tab in the Tech face). **Reset** (next to the person icon) starts the exercise again in this browser after a confirmation: it erases the ticked documents, the vector database, the conversation, the benchmark runs and your own benchmark cases, the guide progress (back to step 1) and every setting, and keeps the access session, the language and the view.

### The corpus

15 documents in 5 folders, about 125,000 characters in Polish and 132,000 in English (9,000 to 12,000 per procedure; the complaint procedure is about 11,500). Twelve documents are the texts of the Rybex app (procedures, the change notice, the workstation instruction, the staff FAQ): every original paragraph is kept word for word, new sections are added around them, and references to other documents name them by title, never by an internal code. Three are training documents of the complaint case: the unapproved draft of the complaint procedure (version 6), a complaints register export as of 12 November 2026 with about 30 entries and personal data, and the dispatch record of the shipment (dispatched on 9, delivered on 10 November 2026). At the default split (400 tokens, overlap 60) the Polish corpus gives 179 fragments, the complaints folder 43.

The corpus is generated by `web/src/data/gen-corpus.mjs` from the Rybex app's `js/docs.js`; edit that script, never the generated `documents.ts` and `pl/index.ts`. From `web/src/data`:

```sh
git -C <rybex repo> show origin/main:js/docs.js > /tmp/docs.js && node gen-corpus.mjs /tmp/docs.js .
```

The committed corpus was generated from the Rybex repository at commit `e502149` (`origin/main`, 26 November 2026). Regenerating from a later commit must leave `source-paragraphs.json` unchanged; a diff there means the upstream texts changed, and every changed paragraph must be reviewed (against the extension blocks, the benchmark cases and the guide texts that quote it) before the new corpus is committed.

The guard tests in `web/src/data/corpus.test.ts` protect it: 15 documents with the same ids in both languages; every copied paragraph present once, whole and in its original order (checked against `source-paragraphs.json`, from which the generator also rebuilds the committed files exactly); the same numbers, dates and times in Polish and English; the same number of headings; no internal document codes; no em-dashes; only the register flagged as personal data; the corpus size, the FAQ and register sizes.

Behind the parts runs one pipeline: **select → chunk → embed → store vectors → ask → embed question → cosine search → assemble context → generate → cite**.

The app is bilingual. It opens in the language chosen on the labs index or in another lab (`tech-labs-lang` in localStorage), otherwise in **Polish**; a choice made here is kept and shared the same way. The PL/EN switch in the header changes the interface, the company documents and the prompt sent to the model. Switching the language clears the knowledge base and the benchmark runs, because an index built from one language version cannot be mixed with the other. Texts live in `web/src/i18n/{pl,en}/`, the Polish documents in `web/src/data/pl/`, and the Polish prompt in `shared/prompt.ts`.

Every number on screen comes from a real operation:
- token counts from the real `cl100k_base` tokenizer
- real chunks
- real embedding vectors from the model
- exact cosine scores
- the exact prompt sent to the LLM (the Worker sends it back with the answer)
- token usage reported by the provider

```
┌──────────────── GitHub Pages (static) ────────────────┐      ┌──── Cloudflare Worker ────┐      ┌── AI provider ──┐
│ React + TS + Vite + Tailwind + shadcn/ui              │      │ access codes (D1, hashed) │      │ OpenAI-         │
│ • five parts, Students / Tech switch                  │ HTTPS│ sessions (bearer, hashed) │ HTTPS│ compatible API  │
│ • chunking + tokenizer in a Web Worker                │─────▶│ rate limits + quotas      │─────▶│ embeddings      │
│ • vector DB, benchmark cases + runs in IndexedDB      │      │ cost accounting           │      │ chat            │
│ • exact cosine search, top-k, threshold               │      │ embeddings + chat proxy   │      └─────────────────┘
│ • PCA (Web Worker) → Plotly 2D/3D map                 │      │ admin API (Access/token)  │
│ • React Flow pipeline, chat, citations, benchmark     │      └───────────────────────────┘
└───────────────────────────────────────────────────────┘
```

| Path | What |
|------|------|
| `web/` | The browser app. Its main parts are `src/rag/` (chunker, similarity, PCA, tokenizer, IndexedDB store, benchmark scoring), `src/api/` (Worker client and SSE parser), `src/state/` (store, pipeline orchestration, benchmark runs), `src/features/` (UI: `parts/` one file per part, `benchmark/` the benchmark screens), `src/data/documents.ts` (corpus) and `src/data/benchmark.ts` (built-in test cases). |
| `worker/` | The Cloudflare Worker API gateway, D1 migrations, admin CLI and tests. See [`worker/README.md`](worker/README.md). |
| `shared/` | The API contract (`api-types.ts`) and the prompt template (`prompt.ts`). Both apps use them. |
| `../packages/worker-core/` | The Worker code shared with Service Agent Lab: access codes, sessions, rate limits, quotas, the admin API and CLI, embeddings, the cleanup job. |
| `../packages/web-core/` | Interface components, number and date formats, and the chunking, similarity and tokenizer code shared by the two web apps. See [its README](../packages/web-core/README.md). |
| `../packages/shared/` | Code shared by the labs' web apps and Workers: the SSE parser (`sse.ts`) and the token estimate for limits (`tokens.ts`). |
| `../.github/workflows/pages.yml` | CI for both apps, plus GitHub Pages deployment. |
| `../.github/workflows/rag-lab-worker-deploy.yml` | Manual deployment of the Worker. |

---

## 1. Local development

Requirements: Node 20+ (22 recommended).

```sh
# Terminal 1: the API (offline "mock" models: no API key needed)
cd rag-lab/worker
npm install
cp .dev.vars.example .dev.vars        # PROVIDER=mock, dev ADMIN_TOKEN, random CODE_PEPPER
npm run db:migrate:local
npm run dev                           # http://localhost:8787

# Terminal 2: create a participant access code (shown once)
cd rag-lab/worker
RAG_LAB_API=http://localhost:8787 RAG_LAB_ADMIN_TOKEN=dev-admin-token-change-me-0123456789 \
  npm run admin -- create --label "local dev"

# Terminal 3: the web app
cd rag-lab/web
npm install
echo "VITE_API_BASE_URL=http://localhost:8787" > .env.local
npm run dev                           # http://localhost:5173
```

The **mock provider** (`PROVIDER=mock`) is for development, tests and workshops without a key. It is deterministic:
- **Embeddings:** word-hash vectors with 256 dimensions. Texts that share wording really are similar.
- **Answers:** sentences extracted from the retrieved context, with citations.

The UI shows an **"Offline demo models"** badge while the mock provider is active, so mock results are never presented as a real AI model.

To use real models locally, set `PROVIDER=openai-compatible` and `PROVIDER_API_KEY=sk-or-...` (an OpenRouter key) in `worker/.dev.vars`. Production runs on real models through OpenRouter: `openai/text-embedding-3-small` for vectors and `openai/gpt-6-luna` for answers (see `worker/wrangler.jsonc`).

**Checks:**

```sh
cd rag-lab/web    && npm run typecheck && npm test && npm run build
cd rag-lab/worker && npm run typecheck && npm test
cd rag-lab/web    && npm run e2e            # end-to-end: needs the worker (mock) on :8787 and `npm run preview` on :4173
```

The end-to-end script uses Playwright, which is not a dependency of the app: it is resolved through `NODE_PATH`. If Playwright's own browsers are not installed, set `RAG_LAB_CHROME=/usr/bin/google-chrome` (or another Chrome binary). Other ports go in `RAG_LAB_API` and `RAG_LAB_WEB`; the Worker's `ALLOWED_ORIGINS` must then contain the web origin. One step asks all 20 built-in cases (40 requests, above the Worker's default 30 per minute per session): the run must end done with every case, and if the Worker refused a request for the limit, the countdown must have been shown. The Worker's window is aligned to the clock minute, so a burst that straddles a minute may not be refused at all; the script prints how many refusals it saw. It takes one to two minutes. The header of `web/scripts/e2e.mjs` lists the scenarios and how to reset the activation throttle.

The mock models say nothing about whether the workshop's lessons really happen. After a change to a document, a guide question, a split or a model, run the guide's experiments against the live Worker, with an access code kept in a file:

```sh
cd rag-lab/web && node scripts/guide-live-check.mjs <file with the access code>    # --lang en, --steps size,label, --tries 3, --cache vectors.json
```

It loads the app's own experiments, questions, documents, chunker and ranking, sends the fragments to the real model and compares both with what "What you should see" promises, in both languages. A full run takes about three minutes, 55 requests and up to 200,000 tokens; with `--cache` a repeated run pays only for the answers (about 50,000 tokens).

## Benchmark

The Benchmark part answers the question the chat cannot: is this RAG good enough?

- **A case** is a test question with its kind (`ordinary`, `exception`, `missing` = not in the documents, `restricted` = the assistant must decline), the documents that must reach the model, the expected answer, key facts (groups of accepted spellings, every group must appear; each group is something the question asks for or something no correct answer can leave out) and forbidden content (for example a customer's phone number). The app ships **20 built-in cases** per language (Polish and English ask the same cases): 8 ordinary, 5 exceptions, 4 missing and 3 restricted. Guide step 10 runs them all, step 11 exports the runs. Built-in cases can be switched off but not edited; your own cases can be added, edited and deleted, and are kept per language.
- **Scoring** is exact, no model is involved. *Retrieval*: the share of expected documents with at least one fragment in the context sent to the model; it passes when all are there, and does not apply when no documents are expected. A draft, outdated or personal-data document in the context gets a warning mark. *Answer*: every key-fact group found (case-insensitive, whitespace-normalised) and nothing forbidden found. With nothing to check automatically, the case waits for your verdict. **Known limit of the "missing" check:** it is a keyword check. It passes when the answer contains one of the listed refusal phrases, and each phrase is one of three kinds: it names the source ("the documents do not say", "none of the 15 documents", „w dokumentach nie ma”, „baza wiedzy nie zawiera”), it is a first-person inability ("I couldn't find", „nie wiem”, "unable to answer") or it says the information itself is missing ("no information", „brak danych”, "not known"). A bare negation that can open a confident invented answer ("none of the cans…", „żaden z wyników…”, "the lab could not find…", „puszki nie zawierają…”) is not a refusal phrase. An invented value is caught only as a digit followed by its unit ("5 zł", "12%"). So a refusal plus a value in words ("about five zloty", "the assembly point is at the main gate") passes, and a correct refusal that mentions another amount with its unit (the 200 zł refund limit) fails: read these answers and override. You can override any verdict to pass or fail; an override is marked. *A case* passes when retrieval passes (or does not apply) and the answer passes. "Good enough" means every active case passes.
- **A run** asks every active case against the current knowledge base, one after another, with documents on and the current top-k, threshold, temperature and answer length limit; every case is asked with the values recorded at the start, even if the sliders move during the run. The questions do not appear in the chat (nor on the vector map, which shows the chat's questions). It stores a snapshot of the settings, the per-case results and the score, so runs with different settings can be compared row by row. A run can be limited to one kind or to ticked cases; such a run is marked partial ("5/6 of 20"). It can be stopped; finished cases are kept. The Worker allows 30 requests per minute per session by default, so a run of more than 15 cases says before it starts that it will pause: when a question (its embedding or its answer) is refused for the limit, the run waits the time the Worker gives (15 s when it gives none) with a countdown in the run bar, then asks the same question again; a refused attempt is not counted, and waiting costs no requests (the Worker refuses before it charges; a question refused at the answer stage is asked again with the vector it already has). With the mock models a full run takes 10 to 60 seconds, with real models a minute or two. After three waits for the same question the run stops with a message. Chat questions are not retried. Before the start, the run bar says how many of the planned questions expect a document that is not in the knowledge base (read from the cases) and offers to add those documents and build; after a run, the failures are counted apart: missing document, retrieval, answer. It does not start on an empty or stale knowledge base, and the build waits while a run lasts. The runs table exports to CSV (guide step 11); runs are cleared on a language switch, on "reset knowledge base" and on **Reset** in the header.
- **Quota cost.** Every case costs two requests on the access code (one embedding of the question, one chat answer). The run button states the cost and what is left before it starts ("4 questions = 8 requests, you have 212 left") and stays disabled when the remaining requests, or by a cautious estimate the remaining tokens, cannot cover it. A run of 20 cases is 40 requests and roughly 40,000 to 60,000 tokens. The default code limits (300 requests, 300,000 tokens) are too tight for a workshop that rebuilds and runs the benchmark several times (a team that indexes all 15 documents spends about 54,000 tokens per build). Every page reload asks for the code again and opens a new session (the session token is deliberately not stored). That never locks a code out: when it already has its maximum of active sessions, the one unused for the longest time ends and makes room. The maximum still matters when several people share one code: set it to at least the number of devices (the default is 3), or they log each other out. Create workshop codes with (the same command as in section 7):

```sh
npm run admin -- create --count 20 --label "Workshop" --requests 1500 --tokens 2000000 --max-sessions 20
```

## 2. GitHub Pages deployment

1. In repository **Settings → Pages**, set **Source** to **GitHub Actions**.
2. Under **Settings → Secrets and variables → Actions → Variables**, add `RAG_LAB_API_BASE_URL`, for example `https://rag-lab-api.<account>.workers.dev`.
   - Make it a *variable*, not a secret. It ends up in public JavaScript.
   - **Never** put API keys in `VITE_*` variables.
3. Push to the default branch, or run the workflow by hand.
   - The workflow type-checks, tests and builds both apps.
   - It then publishes the labs index at the site root and RAG Lab at `https://tech-labs.warsztaty-ai.com/rag-lab/`.

The build uses a **relative base path** (`base: './'`), so the same output works at any sub-path. You can override it with `VITE_BASE`. The app has no client-side routes (state lives in memory), so deep-link 404s cannot happen on Pages.

## 3. Cloudflare Worker deployment

```sh
cd rag-lab/worker
npx wrangler login
npx wrangler d1 create rag-lab               # copy database_id into wrangler.jsonc
npm run db:migrate:remote
npx wrangler secret put CODE_PEPPER          # long random string; used to HMAC access codes
npx wrangler secret put ADMIN_TOKEN          # ≥ 32 random chars, for the admin API/CLI
npx wrangler secret put PROVIDER_API_KEY     # your OpenAI (or compatible) key
# edit wrangler.jsonc vars: ALLOWED_ORIGINS=https://<user>.github.io, CHAT_MODEL, prices…
npm run deploy
```

You can also run the manual workflow **RAG Lab → Cloudflare Worker**. It needs the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

`ALLOWED_ORIGINS` must hold the **origin** only: `https://<user>.github.io`, without the repository path.

## 4. D1 database initialization

The schema is in `worker/migrations/0001_init.sql`. It has four tables:
- `access_codes`: keyed hash, limits, usage counters, status
- `sessions`: SHA-256 of the bearer token, expiry, revocation
- `usage_events`: tokens, cost and operation; **no prompts or document text**
- `rate_limits`

Apply it with `npm run db:migrate:local` or `npm run db:migrate:remote`. A daily cron job cleans up expired sessions and old rate-limit windows.

## 5. API secret configuration

| Secret | Purpose |
|--------|---------|
| `PROVIDER_API_KEY` | Upstream model API key. Only the Worker reads it, and it is never returned to clients. |
| `CODE_PEPPER` | HMAC key for access-code hashes and hashed client IPs. If it changes, every existing code becomes invalid. |
| `ADMIN_TOKEN` | Bearer token for `/api/admin/*`. Leave it unset if you only use Cloudflare Access. |

Change the provider with `PROVIDER_BASE_URL`, `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS`, `CHAT_MODEL` and `ALLOWED_MODELS` in `wrangler.jsonc`. The browser never chooses models or upstream URLs.

## 6. Administrator setup

Admin endpoints (`/api/admin/codes…`) **never** accept participant codes or sessions. Two authentication methods are supported:

- **Cloudflare Access (recommended).** Protect the path `/api/admin/*` of the Worker hostname with an Access application. Then set `ACCESS_TEAM_DOMAIN` (for example `yourteam.cloudflareaccess.com`) and `ACCESS_AUD` (the application's audience tag). The Worker verifies the `Cf-Access-Jwt-Assertion` JWT: RS256 signature, audience, issuer and expiry. For the CLI, use an Access service token: `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`.
- **Admin bearer token.** Set the `ADMIN_TOKEN` secret and send `Authorization: Bearer <token>`. The Worker compares it in constant time.

## 7. Access-code generation

```sh
export RAG_LAB_API=https://rag-lab-api.<account>.workers.dev
export RAG_LAB_ADMIN_TOKEN=...            # or CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET
npm run admin -- create --count 20 --label "Workshop 2026-12-03" --expires 2026-12-04 \
                        --requests 1500 --tokens 2000000 --max-sessions 20 --csv codes.csv
npm run admin -- list                     # usage, estimated cost, active sessions
npm run admin -- update <id> --tokens 500000 --reset-usage
npm run admin -- update <id> --revoke-sessions
npm run admin -- revoke <id>              # immediate; kills all sessions of that code
```

Codes look like `RAG-XXXX-XXXX-XXXX-XXXX-XXXX`: 100 random bits in Crockford base32. Input is normalised: case, spaces and dashes are ignored, and O/I/L are corrected. Only an HMAC-SHA256 of each code is stored. The plaintext is printed **once**, when the code is created.

## 8. Usage limits

The Worker enforces every limit. The UI only displays them.

| Limit | Default | Where |
|-------|---------|-------|
| Requests per code | 300 | `access_codes.request_limit` (per code; `DEFAULT_REQUEST_LIMIT`) |
| Tokens per code | 300,000 | `access_codes.token_limit` (`DEFAULT_TOKEN_LIMIT`) |
| Concurrent sessions per code | 3; a new one replaces the least recently used | `max_sessions` (`DEFAULT_MAX_SESSIONS`) |
| Requests per session per minute | 30 | `RATE_LIMIT_PER_MINUTE` |
| Activation attempts per IP | 100 / 15 min (a whole classroom may share one address) | `ACTIVATION_MAX_ATTEMPTS`, `ACTIVATION_WINDOW_SECONDS` |
| Global failed activations | 600 / min | `ACTIVATION_GLOBAL_FAILURES_PER_MINUTE` |
| Embedding batch | 64 inputs, ≤ 2,000 tokens each | Worker constants (shown in `/api/session` capabilities) |
| Chat | ≤ 10 context chunks, ≤ 1,000-char question, ≤ 12,000 input tokens, 64–1,024 output tokens, temperature 0–1 | Worker constants |
| Session lifetime | 4 h | `SESSION_TTL_MINUTES` |

Quotas are reserved **atomically** before each upstream call, with a single conditional `UPDATE … WHERE used + estimate <= limit RETURNING`. They are reconciled to the provider's real token counts afterwards. As a result, parallel requests cannot overshoot a limit; a test checks exactly this case.

## 9. Security assumptions

- **No secrets in the browser.**
  - The provider key exists only as a Worker secret.
  - The frontend bundle contains only the Worker's public URL.
  - The frontend can only call fixed endpoints. It cannot choose upstream URLs or models.
- **Sessions use bearer tokens, not cookies.** GitHub Pages and workers.dev are different sites, and third-party cookies are increasingly blocked, so RAG Lab uses a short-lived bearer token instead:
  - 256-bit random token; only its SHA-256 is stored.
  - The browser keeps it **in memory only**: not in `localStorage`, cookies or URLs. Reloading the page means entering the code again; the local index is kept.
  - Logout revokes it on the server.
  - CORS allows only the configured origins. CORS is **not** treated as authentication: every paid endpoint checks the session independently.
  - Because no cookies are used, CSRF does not apply.
- **The access code is sent once**, to `/api/activate`, and never with model requests.
- **Privacy.**
  - Documents, vectors, the index and similarity search stay in the browser.
  - Text that is embedded, and each question with its retrieved excerpts, is processed by the model provider. The UI says so wherever it applies.
  - The Worker logs counts, not content.
- **Prompt injection.**
  - Retrieved excerpts are fenced in the prompt, and the system prompt says to treat them as untrusted data.
- **Threat-model limits.** This setup is built for workshops: small groups, bounded budgets. Anyone holding a valid code can spend that code's budget, so keep limits tight and expiry dates short.

## 10. Troubleshooting

| Symptom | Fix |
|---------|-----|
| "Could not reach the RAG Lab server" | Check that `VITE_API_BASE_URL` was set at build time, the Worker is deployed, and `ALLOWED_ORIGINS` contains your Pages origin exactly (`https://user.github.io`). |
| `origin_not_allowed` | Same as above. For local work, add `http://localhost:5173` and `http://localhost:4173`. |
| Activation always fails | The code has a typo or has expired or been revoked, or `CODE_PEPPER` changed after the code was created. `npm run admin -- list` shows the status. |
| "Rebuild required" banner | The Worker's embedding model or dimensions changed. Vectors from different models cannot be mixed, so build again in the **Vector database** part. Cached vectors are reused only for the same model. |
| Some batches failed | Use **Retry failed batches**. Finished batches are cached, so nothing is embedded twice. |
| Index disappears after a reload | The browser blocks IndexedDB (some private windows), or site data was cleared. A banner warns about this. |
| Pages shows a blank page | Make sure the Pages source is **GitHub Actions** and the site is opened at `…/rag-lab/`. |
| A participant is suddenly asked for the code again | Someone else activated the same code and it already had its maximum of active sessions, so the least recently used one ended. Give each person their own code, or raise the maximum to at least the number of devices with `admin update <id> --max-sessions 20`. |
| `quota_exceeded` | The code's request or token budget is used up. Raise it with `admin update <id> --tokens …` or `--reset-usage`. |
| "Run benchmark" stays disabled | The line under the button says why: no access code, an empty knowledge base, decisions changed since the last build (build in **Vector database**), no case selected, or not enough requests or tokens left on the code. |
