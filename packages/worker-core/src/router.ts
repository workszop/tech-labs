/**
 * The Worker shared by the labs: routing, CORS, error handling and the routes every
 * lab has (activation, session, usage, embeddings, admin, health). A lab adds its
 * profile and its own model route.
 */
import type { RequestContext } from './context'
import { corsDecision, deniedError, preflight, withCors } from './cors'
import type { CoreConfig, CoreEnv } from './env'
import { ApiError, errorResponse, toApiError } from './http'
import type { LabProfile } from './lab'
import type { FetchLike } from './providers/types'
import { handleCreateCodes, handleListCodes, handleRevokeCode, handleUpdateCode } from './routes/admin'
import { handleActivate } from './routes/activate'
import { handleEmbeddings } from './routes/embeddings'
import { handleHealth } from './routes/health'
import { handleLogout, handleSession, handleUsage } from './routes/session'
import { type ExtraCleanup, runCleanup } from './scheduled'

export type Handler<C = RequestContext> = (c: C) => Promise<Response>

export interface Route<C = RequestContext> {
  method: string
  pattern: RegExp
  keys: string[]
  handler: Handler<C>
}

export function route<C>(method: string, path: string, handler: Handler<C>): Route<C> {
  const keys: string[] = []
  const pattern = new RegExp(
    '^' + path.replace(/:([a-zA-Z]+)/g, (_, k: string) => (keys.push(k), '([A-Za-z0-9_-]{1,64})')) + '/?$',
  )
  return { method, pattern, keys, handler }
}

const SHARED_ROUTES: Route[] = [
  route('GET', '/api/health', handleHealth),
  route('POST', '/api/activate', handleActivate),
  route('GET', '/api/session', handleSession),
  route('POST', '/api/logout', handleLogout),
  route('GET', '/api/usage', handleUsage),
  route('POST', '/api/embeddings', handleEmbeddings),
  route('POST', '/api/admin/codes', handleCreateCodes),
  route('GET', '/api/admin/codes', handleListCodes),
  route('PATCH', '/api/admin/codes/:id', handleUpdateCode),
  route('DELETE', '/api/admin/codes/:id', handleRevokeCode),
]

/** Query parameters that must never carry credentials. */
const FORBIDDEN_QUERY = ['token', 'access_token', 'session', 'code', 'key', 'api_key']

export interface LabWorker<E extends CoreEnv, C extends CoreConfig> {
  lab: LabProfile<C>
  loadConfig: (env: E) => C
  /** The lab's own routes, next to the shared ones. */
  routes: Route<RequestContext<E, C>>[]
  cleanup?: ExtraCleanup
}

export function createWorker<E extends CoreEnv, C extends CoreConfig>({ lab, loadConfig, routes, cleanup }: LabWorker<E, C>) {
  const allRoutes: Route<RequestContext<E, C>>[] = [...SHARED_ROUTES, ...routes]

  async function handleRequest(request: Request, env: E, ctx: ExecutionContext, opts: { fetch?: FetchLike } = {}): Promise<Response> {
    const now = Date.now()
    let cfg
    try {
      cfg = loadConfig(env)
    } catch (err) {
      return errorResponse(toApiError(err, 'config'))
    }
    const cors = corsDecision(request, cfg)

    if (request.method === 'OPTIONS') {
      if (cors.kind === 'denied') return withCors(errorResponse(deniedError(lab.name)), cors)
      return preflight(cors)
    }

    let res: Response
    try {
      if (cors.kind === 'denied') throw deniedError(lab.name)
      const url = new URL(request.url)
      for (const k of FORBIDDEN_QUERY) {
        if (url.searchParams.has(k)) throw new ApiError('invalid_request', 'Credentials must be sent in the Authorization header, never in the URL.')
      }
      let matched: { r: Route<RequestContext<E, C>>; params: Record<string, string> } | null = null
      let pathMatched = false
      for (const r of allRoutes) {
        const m = r.pattern.exec(url.pathname)
        if (!m) continue
        pathMatched = true
        if (r.method !== request.method && !(r.method === 'GET' && request.method === 'HEAD')) continue
        const params: Record<string, string> = {}
        r.keys.forEach((k, i) => (params[k] = m[i + 1]!))
        matched = { r, params }
        break
      }
      if (!matched) throw new ApiError('not_found', pathMatched ? 'Method not supported for this endpoint.' : 'Not found.')
      const handled = matched.r.handler({ lab, request, env, cfg, ctx, url, params: matched.params, now, fetch: opts.fetch })
      // A client that disconnects ends the invocation; waitUntil lets the usage still be settled.
      ctx.waitUntil(handled.catch(() => {}))
      res = await handled
    } catch (err) {
      res = errorResponse(toApiError(err, 'router'))
    }
    return withCors(res, cors)
  }

  const worker = {
    fetch: (request, env, ctx) => handleRequest(request, env, ctx),
    async scheduled(_controller, env, ctx) {
      ctx.waitUntil(runCleanup(env, loadConfig(env), cleanup))
    },
  } satisfies ExportedHandler<E>

  return { worker, handleRequest }
}
