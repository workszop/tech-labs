import { env } from 'cloudflare:test'
import { exports } from 'cloudflare:workers'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Env } from '../src/env'
import { forwardModelCall } from '../src/gateway'
import { LIMITS } from '../src/limits'
import { PROVIDER_KEY, api, jsonInit } from './helpers'

const REAL = {
  ...env,
  PROVIDER: 'openai-compatible',
  PROVIDER_BASE_URL: 'https://upstream.test/v1',
  ALLOWED_MODELS: 'openai/gpt-6-luna,openai/text-embedding-3-small',
} as Env
const CHAT = { model: 'openai/gpt-6-luna', messages: [{ role: 'user', content: 'private question' }] }

/** An upstream that records its calls. */
function upstream(reply: () => Response = () => Response.json({ ok: true })) {
  const calls: { url: string; init: RequestInit }[] = []
  return { calls, f: async (url: string, init?: RequestInit) => (calls.push({ url, init: init! }), reply()) }
}
const call = (path: string, init: RequestInit, f: (url: string, init?: RequestInit) => Promise<Response>, e: Env = REAL) =>
  forwardModelCall(new Request(`https://models.internal${path}`, init), e, f)
const errorCode = async (r: Response) => ((await r.json()) as { error: { code: string } }).error.code

afterEach(() => vi.restoreAllMocks())

describe('ModelGateway', () => {
  it('forwards both paths with its own key instead of the one that came in', async () => {
    const { calls, f } = upstream()
    for (const [path, body] of [['/chat/completions', CHAT], ['/embeddings', { model: 'openai/text-embedding-3-small', input: ['a'] }]] as const) {
      const r = await call(path, jsonInit('POST', body, { Authorization: 'Bearer from-caller', Cookie: 'a=b', 'X-Other': '1' }), f)
      expect([r.status, await r.json()]).toEqual([200, { ok: true }])
      const { url, init } = calls.at(-1)!
      expect(url).toBe(`https://upstream.test/v1${path}`)
      expect(init.headers).toEqual({ Authorization: `Bearer ${PROVIDER_KEY}`, 'Content-Type': 'application/json' })
      expect(JSON.parse(init.body as string)).toEqual(body)
    }
  })

  it('returns the status and body of the provider, but not its other headers', async () => {
    const { f } = upstream(() => Response.json({ error: { code: 'rate_limit' } }, { status: 429, headers: { 'Retry-After': '7', 'Set-Cookie': 'x=y' } }))
    const r = await call('/chat/completions', jsonInit('POST', CHAT), f)
    expect([r.status, r.headers.get('Retry-After'), r.headers.get('Set-Cookie')]).toEqual([429, '7', null])
    expect(await errorCode(r)).toBe('rate_limit')
  })

  it('refuses other paths, methods, models and too large bodies without calling the provider', async () => {
    const { calls, f } = upstream()
    for (const path of ['/models', '/', '/api/chat', '/chat/completions/', '/v1/chat/completions', '/credits']) {
      expect((await call(path, jsonInit('POST', CHAT), f)).status, path).toBe(404)
    }
    expect((await call('/chat/completions', { method: 'GET' }, f)).status).toBe(405)
    for (const body of [{ ...CHAT, model: 'openai/gpt-6-pro' }, { ...CHAT, model: undefined }, { ...CHAT, model: ['openai/gpt-6-luna'] }, { ...CHAT, models: ['openai/gpt-6-pro'] }, { ...CHAT, preset: 'p' }, []]) {
      const r = await call('/chat/completions', jsonInit('POST', body), f)
      expect([r.status, await errorCode(r)]).toEqual([400, 'model_not_allowed'])
    }
    expect((await call('/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' }, f)).status).toBe(400)
    const big = { ...CHAT, pad: 'x'.repeat(LIMITS.maxGatewayBodyBytes) }
    expect((await call('/chat/completions', jsonInit('POST', big), f)).status).toBe(413)
    expect(calls).toHaveLength(0)
  })

  it('says so when there is no key or the lab runs on the mock', async () => {
    const { calls, f } = upstream()
    for (const over of [{ PROVIDER_API_KEY: '' }, { PROVIDER: 'mock' }]) {
      const r = await call('/chat/completions', jsonInit('POST', CHAT), f, { ...REAL, ...over })
      expect([r.status, await errorCode(r)]).toEqual([503, 'provider_not_configured'])
    }
    expect(calls).toHaveLength(0)
  })

  it('passes an abort of the caller on to the provider call', async () => {
    const ctl = new AbortController()
    let upstreamSignal: AbortSignal | null | undefined
    const pending = call('/chat/completions', { ...jsonInit('POST', CHAT), signal: ctl.signal }, (_url, init) => {
      upstreamSignal = init?.signal
      return new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(new Error('aborted'))))
    })
    await vi.waitFor(() => expect(upstreamSignal).toBeDefined())
    expect(upstreamSignal!.aborted).toBe(false)
    ctl.abort()
    expect((await pending).status).toBe(502)
    expect(upstreamSignal!.aborted).toBe(true)
  })

  it('logs neither content nor the key', async () => {
    const lines: unknown[] = []
    for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation((...a) => void lines.push(...a))
    await call('/chat/completions', jsonInit('POST', CHAT), upstream().f)
    await call('/chat/completions', jsonInit('POST', { ...CHAT, model: 'other' }), upstream().f)
    await call('/chat/completions', jsonInit('POST', CHAT), () => Promise.reject(new Error(`failed with ${PROVIDER_KEY}`)))
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.join('\n')).not.toMatch(/private question|SUPERSECRET/)
  })

  it('is an entrypoint of its own; the public URL does not reach it', async () => {
    const entry = (exports as unknown as Record<string, Fetcher>).ModelGateway!
    // The test Worker runs on the mock, so its gateway answers "not configured".
    expect(await errorCode(await entry.fetch('https://models.internal/chat/completions', jsonInit('POST', CHAT)))).toBe('provider_not_configured')
    for (const path of ['/chat/completions', '/embeddings', '/api/chat/completions', '/ModelGateway/chat/completions', '/v1/embeddings']) {
      const r = await api(path, jsonInit('POST', CHAT))
      expect([path, r.status, await errorCode(r)]).toEqual([path, 404, 'not_found'])
    }
  })
})
