# worker-core

The code shared by the labs' Cloudflare Workers (`rag-lab/worker`, `agent-lab/worker`):
router, CORS, access codes, sessions, rate limits, quotas, `/api/embeddings`, admin
endpoints, cleanup cron, the admin CLI and the base of the OpenAI-compatible provider.

- Plain TypeScript imported by relative path. No package.json, no npm dependencies;
  Wrangler bundles it into each Worker.
- A lab passes a `LabProfile` (`src/lab.ts`: name, code prefix, HMAC label, limits,
  capabilities, provider) and its own model route to `createWorker` (`src/router.ts`).
- **Never change a deployed lab's `codeHashLabel`**: every stored access-code hash
  depends on it. `units.test.ts` of each Worker pins the hash of a fixed code.
- Model calls use `PROVIDER_API_KEY`, or the service binding `MODELS` (the `ModelGateway` of
  `rag-lab/worker`), which then replaces the key.
- The D1 schema stays in each lab's `migrations/`. This code expects the tables
  `access_codes`, `sessions`, `usage_events` and `rate_limits` from `0001_init.sql`.
- Tests run in both labs (`npm test` in each worker folder), against real D1. A change
  here needs both suites, and a deploy of both Workers to take effect.

`../shared` holds what the browser apps use too: the SSE parser and the token estimate.
