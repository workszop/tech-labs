import { describe, expect, it } from 'vitest'
import { PROVIDER_KEY, type Overrides, auth, callWith, expectError, jsonInit, newSession } from './helpers'

/** Production: a real model through the MODELS binding, no key of its own. */
const GATEWAY_ENV: Overrides = {
  PROVIDER: 'openai-compatible',
  PROVIDER_BASE_URL: 'https://openrouter.ai/api/v1',
  PROVIDER_API_KEY: '',
  CHAT_MODEL: 'openai/gpt-6-luna',
  EMBEDDING_MODEL: 'openai/text-embedding-3-small',
  EMBEDDING_DIMENSIONS: '3',
  CHAT_REASONING_EFFORT: 'low',
  ALLOWED_MODELS: 'openai/gpt-6-luna,openai/text-embedding-3-small',
}

function gateway(reply: (path: string) => Response) {
  const calls: { path: string; headers: Headers; body: Record<string, unknown>; signal: AbortSignal | null | undefined }[] = []
  const MODELS = {
    async fetch(input: unknown, init?: RequestInit) {
      const path = new URL(String(input)).pathname
      calls.push({ path, headers: new Headers(init?.headers), body: JSON.parse(init!.body as string), signal: init?.signal })
      return reply(path)
    },
  } as unknown as Fetcher
  return { MODELS, calls }
}

const agentBody = () => ({
  runId: crypto.randomUUID(),
  lang: 'en',
  customer: { id: 'CUST-1042', name: 'Emma Wilson' },
  enabledTools: ['check_warranty'],
  messages: [{ role: 'user', content: 'Hello' }],
})

describe('model calls through the MODELS binding', () => {
  it('embeddings and agent turns go through it without a key', async () => {
    const { token } = await newSession()
    const { MODELS, calls } = gateway((path) =>
      path === '/embeddings'
        ? Response.json({ data: [{ index: 0, embedding: [1, 0, 0] }], usage: { prompt_tokens: 2 } })
        : Response.json({ choices: [{ message: { content: 'Hi.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 9, completion_tokens: 2 } }),
    )
    const e = await callWith({ ...GATEWAY_ENV, MODELS }, '/api/embeddings', jsonInit('POST', { inputs: ['a'] }, auth(token)))
    expect(e.status).toBe(200)
    const a = await callWith({ ...GATEWAY_ENV, MODELS }, '/api/agent', jsonInit('POST', agentBody(), auth(token)))
    expect(await a.json()).toMatchObject({ kind: 'final', assistantMessage: { content: 'Hi.' }, quota: { requestsUsed: 2 } })
    expect(calls.map((c) => c.path)).toEqual(['/embeddings', '/chat/completions'])
    // The request format still follows PROVIDER_BASE_URL.
    expect(calls[1]!.body).toMatchObject({ model: 'openai/gpt-6-luna', reasoning: { effort: 'low' } })
    for (const c of calls) {
      expect(c.headers.has('Authorization')).toBe(false)
      expect(c.signal).toBeInstanceOf(AbortSignal)
    }
  })

  it('the binding wins over a key of its own, which is then never sent', async () => {
    const { token } = await newSession()
    const { MODELS, calls } = gateway(() => Response.json({ data: [{ index: 0, embedding: [1, 0, 0] }] }))
    await callWith({ ...GATEWAY_ENV, PROVIDER_API_KEY: PROVIDER_KEY, MODELS }, '/api/embeddings', jsonInit('POST', { inputs: ['a'] }, auth(token)))
    expect(calls).toHaveLength(1)
    expect(calls[0]!.headers.has('Authorization')).toBe(false)
  })

  it('PROVIDER=mock does not use it', async () => {
    const { token } = await newSession()
    const { MODELS, calls } = gateway(() => Response.json({}))
    const r = await callWith({ PROVIDER: 'mock', MODELS }, '/api/embeddings', jsonInit('POST', { inputs: ['a'] }, auth(token)))
    expect(r.status).toBe(200)
    expect(calls).toHaveLength(0)
  })

  it('a gateway without a key, or without the entrypoint, is an upstream error and costs nothing', async () => {
    const { token, code } = await newSession()
    const notConfigured = gateway(() => Response.json({ error: { code: 'provider_not_configured', message: 'internal detail' } }, { status: 503 }))
    const e = await expectError(await callWith({ ...GATEWAY_ENV, MODELS: notConfigured.MODELS }, '/api/agent', jsonInit('POST', agentBody(), auth(token))), 502, 'upstream_unavailable')
    expect(e.error.message).toBe('The AI provider is not configured on the server.')
    const missing = { fetch: () => Promise.reject(new Error('entrypoint not found')) } as unknown as Fetcher
    await expectError(await callWith({ ...GATEWAY_ENV, MODELS: missing }, '/api/agent', jsonInit('POST', agentBody(), auth(token))), 502, 'upstream_unavailable')
    const usage = await callWith({}, '/api/usage', { headers: auth(token) })
    expect(await usage.json()).toMatchObject({ tokensUsed: 0 })
    expect(code.id).toBeTruthy()
  })

  it('health: configured with the binding or with a key, not with neither', async () => {
    const { MODELS } = gateway(() => Response.json({}))
    const checks = async (o: Overrides) => ((await (await callWith({ ...GATEWAY_ENV, ...o }, '/api/health')).json()) as { checks: Record<string, boolean> }).checks.providerConfigured
    expect(await checks({ MODELS })).toBe(true)
    expect(await checks({ PROVIDER_API_KEY: PROVIDER_KEY })).toBe(true)
    expect(await checks({})).toBe(false)
  })
})
