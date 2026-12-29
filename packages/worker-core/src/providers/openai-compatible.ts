/**
 * OpenAI-compatible provider: `/embeddings` and the plumbing for `/chat/completions`
 * (deadline, sanitized errors, usage). Each lab's subclass adds its chat calls.
 *
 * Upstream error bodies are NEVER forwarded to the client (they can echo
 * request data or account details). Only a sanitized summary is logged:
 * operation, HTTP status, and the upstream error `type`/`code` if short.
 */
import type { CoreConfig } from '../env'
import { ApiError } from '../http'
import type { EmbedResult, EmbeddingProvider, FetchLike, TokenUsage } from './types'

export interface OpenAICompatibleOptions {
  baseUrl: string
  apiKey: string
  /** `fetch` reaches a gateway that adds the key: none is needed or sent here. */
  keyless?: boolean
  embeddingModel: string
  chatModel: string
  embeddingDimensions: number
  embedTimeoutMs: number
  chatTimeoutMs: number
  /** Keeps a reasoning model from spending the whole output budget on reasoning; empty = not sent. */
  reasoningEffort?: string
  fetch?: FetchLike
}

/** The request field for a reasoning effort: OpenRouter takes `reasoning: { effort }`, the OpenAI API itself `reasoning_effort`. */
export function reasoningField(baseUrl: string, effort: string | undefined): Record<string, unknown> {
  if (!effort) return {}
  let host = ''
  try {
    host = new URL(baseUrl).hostname
  } catch {
    // Not a URL: the request itself will fail with a clear error.
  }
  return host === 'openrouter.ai' || host.endsWith('.openrouter.ai') ? { reasoning: { effort } } : { reasoning_effort: effort }
}

export interface Deadline {
  signal: AbortSignal
  timedOut: () => boolean
  clear: () => void
}

/** Combines the caller's signal (client disconnect) with a timeout. */
export function deadline(ms: number, outer?: AbortSignal): Deadline {
  const ctl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctl.abort(new Error('timeout'))
  }, ms)
  const onAbort = () => ctl.abort(outer?.reason)
  if (outer) {
    if (outer.aborted) ctl.abort(outer.reason)
    else outer.addEventListener('abort', onAbort, { once: true })
  }
  return {
    signal: ctl.signal,
    timedOut: () => timedOut,
    clear: () => {
      clearTimeout(timer)
      outer?.removeEventListener('abort', onAbort)
    },
  }
}

export function logUpstream(op: string, info: Record<string, unknown>): void {
  console.warn(JSON.stringify({ level: 'warn', component: 'provider', provider: 'openai-compatible', op, ...info }))
}

async function summarizeErrorBody(res: Response): Promise<string | undefined> {
  try {
    const text = (await res.text()).slice(0, 4096)
    const j = JSON.parse(text) as { error?: { type?: unknown; code?: unknown } }
    const t = j?.error?.code ?? j?.error?.type
    return typeof t === 'string' && /^[\w.-]{1,64}$/.test(t) ? t : undefined
  } catch {
    return undefined
  }
}

export async function upstreamHttpError(op: string, res: Response): Promise<ApiError> {
  const kind = await summarizeErrorBody(res)
  logUpstream(op, { status: res.status, upstreamError: kind })
  if (res.status === 429) {
    return new ApiError('upstream_unavailable', 'The AI provider is rate limiting requests right now. Please try again in a moment.')
  }
  if (res.status === 401 || res.status === 403) {
    return new ApiError('upstream_unavailable', 'The AI provider rejected the server credentials. Please tell the workshop organiser.')
  }
  if (kind === 'provider_not_configured') return new ApiError('upstream_unavailable', 'The AI provider is not configured on the server.')
  if (res.status >= 500) return new ApiError('upstream_unavailable', 'The AI provider is unavailable. Please try again later.')
  return new ApiError('upstream_unavailable', `The AI provider could not process the request (HTTP ${res.status}).`)
}

export function transportError(op: string, err: unknown, d: Deadline): ApiError {
  if (err instanceof ApiError) return err
  if (d.timedOut()) {
    logUpstream(op, { error: 'timeout' })
    return new ApiError('upstream_timeout', 'The AI provider took too long to answer.')
  }
  if (d.signal.aborted) {
    return new ApiError('upstream_unavailable', 'The request was cancelled.')
  }
  logUpstream(op, { error: err instanceof Error ? err.name : 'network' })
  return new ApiError('upstream_unavailable', 'Could not reach the AI provider.')
}

export function badResponse(op: string, why: string): ApiError {
  logUpstream(op, { error: 'bad_response', why })
  return new ApiError('upstream_bad_response', 'The AI provider returned an unexpected response.')
}

export function parseUsage(u: unknown): TokenUsage | null {
  if (!u || typeof u !== 'object') return null
  const o = u as Record<string, unknown>
  const inT = o.prompt_tokens
  const outT = o.completion_tokens ?? 0
  if (typeof inT !== 'number' || typeof outT !== 'number' || !Number.isFinite(inT) || !Number.isFinite(outT)) return null
  return { inputTokens: Math.max(0, Math.round(inT)), outputTokens: Math.max(0, Math.round(outT)) }
}

export class OpenAICompatibleBase implements EmbeddingProvider {
  readonly name = 'openai-compatible' as const
  readonly embeddingModel: string
  readonly chatModel: string
  readonly embeddingDimensions: number
  protected readonly opts: OpenAICompatibleOptions
  protected readonly fetchImpl: FetchLike

  constructor(opts: OpenAICompatibleOptions) {
    this.opts = opts
    this.embeddingModel = opts.embeddingModel
    this.chatModel = opts.chatModel
    this.embeddingDimensions = opts.embeddingDimensions
    this.fetchImpl = opts.fetch ?? ((input, init) => fetch(input, init))
  }

  protected headers(): Record<string, string> {
    return { ...(this.opts.keyless ? {} : { Authorization: `Bearer ${this.opts.apiKey}` }), 'Content-Type': 'application/json' }
  }

  protected requireKey(op: string): void {
    if (!this.opts.apiKey && !this.opts.keyless) {
      logUpstream(op, { error: 'missing_api_key' })
      throw new ApiError('upstream_unavailable', 'The AI provider is not configured on the server.')
    }
  }

  /** One JSON request to the provider with a deadline; every failure is a sanitized ApiError. */
  protected async postJson(op: string, path: string, payload: unknown, timeoutMs: number, signal?: AbortSignal): Promise<unknown> {
    this.requireKey(op)
    const d = deadline(timeoutMs, signal)
    try {
      const res = await this.fetchImpl(this.opts.baseUrl + path, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
        signal: d.signal,
      })
      if (!res.ok) throw await upstreamHttpError(op, res)
      return await res.json().catch((err) => {
        // The deadline or a disconnect can also cut the body off; only broken JSON is a bad response.
        if (d.signal.aborted) throw err
        throw badResponse(op, 'invalid json')
      })
    } catch (err) {
      throw transportError(op, err, d)
    } finally {
      d.clear()
    }
  }

  async embed(inputs: string[], signal?: AbortSignal): Promise<EmbedResult> {
    const op = 'embeddings'
    const body = await this.postJson(op, '/embeddings', { model: this.embeddingModel, input: inputs, encoding_format: 'float' }, this.opts.embedTimeoutMs, signal)
    const data = (body as { data?: unknown })?.data
    if (!Array.isArray(data) || data.length !== inputs.length) throw badResponse(op, 'data length mismatch')
    const out: (number[] | undefined)[] = new Array(inputs.length)
    for (const item of data as Array<{ index?: unknown; embedding?: unknown }>) {
      const idx = item?.index
      const vec = item?.embedding
      if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx >= inputs.length || out[idx]) {
        throw badResponse(op, 'bad index')
      }
      if (!Array.isArray(vec) || vec.length !== this.embeddingDimensions) throw badResponse(op, 'bad dimensions')
      for (const x of vec) if (typeof x !== 'number' || !Number.isFinite(x)) throw badResponse(op, 'non-numeric vector')
      out[idx] = vec as number[]
    }
    const usage = (body as { usage?: { prompt_tokens?: unknown } }).usage
    const inputTokens = typeof usage?.prompt_tokens === 'number' ? Math.round(usage.prompt_tokens) : null
    return {
      model: this.embeddingModel,
      embeddings: out as number[][],
      inputTokens,
    }
  }
}

/** The provider options that come straight from the configuration. */
export function providerOptions(cfg: CoreConfig, fetchImpl?: FetchLike): OpenAICompatibleOptions {
  return {
    baseUrl: cfg.providerBaseUrl,
    apiKey: cfg.modelGateway ? '' : cfg.providerApiKey,
    keyless: !!cfg.modelGateway,
    embeddingModel: cfg.embeddingModel,
    chatModel: cfg.chatModel,
    embeddingDimensions: cfg.embeddingDimensions,
    embedTimeoutMs: cfg.embedTimeoutMs,
    chatTimeoutMs: cfg.chatTimeoutMs,
    reasoningEffort: cfg.chatReasoningEffort,
    fetch: fetchImpl ?? cfg.modelGateway,
  }
}

/** Models come only from server config and must be on the ALLOWED_MODELS allowlist (a misconfiguration fails closed). */
export function assertModelsAllowed(cfg: CoreConfig): void {
  for (const m of [cfg.embeddingModel, cfg.chatModel]) {
    if (!cfg.allowedModels.has(m)) {
      console.error(JSON.stringify({ level: 'error', component: 'config', error: 'model_not_in_allowlist', model: m }))
      throw new ApiError('model_not_allowed', 'The server is configured with a model that is not on the allowlist.')
    }
  }
}
