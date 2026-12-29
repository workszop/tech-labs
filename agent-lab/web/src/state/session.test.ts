import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionInfo } from '@shared/api-types'
import { __setApiBaseForTests, __setTokenForTests } from '@/api/client'
import { kbDb } from '@/kb/db'
import { simDb } from '@/sim/db'
import { ensureKbIndex, initApp, logout, persistenceIdle, refreshCompanyData, resetEverything, sendMessage } from './actions'
import { getState, setState } from './store'

// The real API client over a stubbed fetch: the order of its auth listener and its rejection matters here.

const QUOTA = { requestsUsed: 1, requestLimit: 100, tokensUsed: 1, tokenLimit: 1000, estimatedCostUsd: 0, codeExpiresAt: null }
const SESSION = {
  sessionRef: 'abc', label: null, expiresAt: '2026-12-01T00:00:00Z', usage: QUOTA,
  capabilities: { provider: 'mock', embeddingModel: 'mock-embed', chatModel: 'mock-rule-based-agent', agent: { maxSteps: 8, maxToolCalls: 12, maxParallelToolCalls: 5, maxRunTokens: 40000, maxMessageChars: 1000 } },
} as unknown as SessionInfo
const expired = () => new Response(JSON.stringify({ error: { code: 'session_expired', message: 'Your session has ended.' } }), { status: 401 })

/** A request that ends only when it is aborted. */
const hanging = (_url: unknown, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))))

await initApp()

beforeEach(async () => {
  await resetEverything()
  await kbDb.meta.clear()
  __setApiBaseForTests('http://worker.test')
  __setTokenForTests('token')
  setState({ auth: { status: 'active', session: SESSION, notice: null }, settings: { lang: 'en' } })
})
afterEach(() => vi.unstubAllGlobals())

describe('a session that ends', () => {
  it('during a run: the notice says the session ended, not that the user stopped the agent', async () => {
    vi.stubGlobal('fetch', async () => expired())
    await sendMessage('Hello')
    const s = getState()
    expect(s.auth.status).toBe('locked')
    expect(s.conversation.at(-1)).toMatchObject({ kind: 'notice', outcome: 'error', messageKey: 'auth_lost' })
    expect(s.runs.at(-1)).toMatchObject({ outcome: 'error' })
  })

  it('during indexing: the index status does not stay "indexing"', async () => {
    vi.stubGlobal('fetch', async () => expired())
    await ensureKbIndex()
    expect(getState().auth.status).toBe('locked')
    expect(getState().kbIndex.status).toBe('idle')
  })

  it('logging out during indexing clears the status and stops the request', async () => {
    let signal: AbortSignal | null | undefined
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      if (url.endsWith('/api/logout')) return Promise.resolve(new Response('{}'))
      signal = init?.signal
      return hanging(url, init)
    })
    const indexing = ensureKbIndex()
    await vi.waitFor(() => expect(getState().kbIndex.status).toBe('indexing'))
    await vi.waitFor(() => expect(signal).toBeDefined())
    await logout()
    await indexing
    expect(signal!.aborted).toBe(true)
    expect(getState().kbIndex.status).toBe('idle')
  })
})

describe('company data of an earlier app version', () => {
  const makeOld = () => simDb.products.update('PRD-COFFEE-1', { priceEur: 1 })
  const ticket = { id: 'TCK-2026-0001', customerId: 'CUST-1042', productId: 'PRD-COFFEE-1', issueDescription: 'x', priority: 'low', status: 'open', createdDate: '2026-11-24', createdBy: 'agent' } as const

  it('is updated without asking when the learner has done nothing yet', async () => {
    await persistenceIdle()
    await makeOld()
    await initApp()
    expect(getState().seedOutdated).toBe(false)
    expect((await simDb.products.get('PRD-COFFEE-1'))!.priceEur).not.toBe(1)
  })

  it('is kept until the learner agrees; the update keeps the tickets', async () => {
    await persistenceIdle()
    await makeOld()
    await simDb.tickets.add(ticket)
    await initApp()
    expect(getState().seedOutdated).toBe(true)
    expect((await simDb.products.get('PRD-COFFEE-1'))!.priceEur).toBe(1)
    await refreshCompanyData()
    expect(getState().seedOutdated).toBe(false)
    expect((await simDb.products.get('PRD-COFFEE-1'))!.priceEur).not.toBe(1)
    expect(await simDb.tickets.toArray()).toEqual([ticket])
  })
})
