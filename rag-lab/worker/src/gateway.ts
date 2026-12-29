/**
 * Model calls for the other labs' Workers, with this Worker's provider key.
 *
 * Reachable only through a Cloudflare service binding that names this entrypoint
 * (`"service": "rag-lab-api", "entrypoint": "ModelGateway"`): the public URL always
 * runs the default export. The calling Worker keeps its own access codes, limits,
 * quotas and cost accounting; RAG Lab's are not involved.
 *
 * Errors of the gateway itself have the OpenAI shape (`error.code`), so a caller
 * handles them like errors of the provider. Neither content nor the key is logged.
 */
import { WorkerEntrypoint } from 'cloudflare:workers'
import { type FetchLike, isObject, readJson, toApiError } from '../../../packages/worker-core'
import { type Env, loadConfig } from './env'
import { LIMITS } from './limits'

const PATHS = ['/chat/completions', '/embeddings']
/** OpenRouter request fields that could bring in a model other than `model`. */
const OTHER_MODEL_FIELDS = ['models', 'preset']

function refuse(status: number, code: string, message: string): Response {
  console.warn(JSON.stringify({ level: 'warn', component: 'gateway', status, error: code }))
  return Response.json({ error: { code, message } }, { status })
}

export async function forwardModelCall(request: Request, env: Env, fetchImpl: FetchLike = (url, init) => fetch(url, init)): Promise<Response> {
  const path = new URL(request.url).pathname
  if (!PATHS.includes(path)) return refuse(404, 'not_found', 'Not found.')
  if (request.method !== 'POST') return refuse(405, 'method_not_allowed', 'Only POST is supported.')
  const cfg = loadConfig(env)
  if (cfg.provider === 'mock' || !cfg.providerApiKey) {
    return refuse(503, 'provider_not_configured', 'rag-lab-api has no real provider configured (PROVIDER, PROVIDER_API_KEY).')
  }
  let body: unknown
  try {
    body = await readJson(request, LIMITS.maxGatewayBodyBytes)
  } catch (err) {
    const e = toApiError(err, 'gateway')
    return refuse(e.status, e.code, e.message)
  }
  if (!isObject(body) || typeof body.model !== 'string' || !cfg.allowedModels.has(body.model) || OTHER_MODEL_FIELDS.some((f) => f in body)) {
    return refuse(400, 'model_not_allowed', 'The model is not on the ALLOWED_MODELS list of rag-lab-api.')
  }
  let res: Response
  try {
    res = await fetchImpl(cfg.providerBaseUrl + path, {
      method: 'POST',
      // Only these headers go upstream; whatever the caller sent (Authorization, cookies) stays here.
      headers: { Authorization: `Bearer ${cfg.providerApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      // Fires when the calling Worker aborts (needs `enable_request_signal`, see wrangler.jsonc).
      signal: request.signal,
    })
  } catch {
    return refuse(502, 'upstream_unreachable', 'Could not reach the AI provider.')
  }
  const headers = new Headers()
  for (const h of ['Content-Type', 'Retry-After']) {
    const v = res.headers.get(h)
    if (v) headers.set(h, v)
  }
  return new Response(res.body, { status: res.status, headers })
}

export class ModelGateway extends WorkerEntrypoint<Env> {
  override fetch(request: Request): Promise<Response> {
    return forwardModelCall(request, this.env)
  }
}
