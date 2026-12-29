// A saved conversation goes on only with the model that answered in it.
import 'fake-indexeddb/auto'
import { expect, it, vi } from 'vitest'
import type { SessionInfo } from '@shared/api-types'

const item = { id: 'm1', kind: 'user', text: 'Gdzie jest moja paczka?', at: 1 }
const REAL = 'openai/gpt-6-luna'

async function openWith(model: string | undefined) {
  vi.resetModules()
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined })
  vi.stubGlobal('window', { addEventListener: () => undefined })
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
  const { DEFAULT_CUSTOMER_ID, getState } = await import('./store')
  const { loadConversation, saveConversation } = await import('@/sim/runs')
  await saveConversation({ conversationId: 'c1', customerId: DEFAULT_CUSTOMER_ID, lang: 'pl', items: [item] as never, history: [{ role: 'user', content: item.text }], model })
  const { activateSession, initApp, persistenceIdle } = await import('./actions')
  await initApp()
  expect(getState().conversation).toHaveLength(1)
  void activateSession({ capabilities: { provider: 'openai-compatible', embeddingModel: 'e', chatModel: REAL }, usage: null } as unknown as SessionInfo).catch(() => undefined)
  await persistenceIdle()
  return { state: getState(), stored: await loadConversation() }
}

it.each([undefined, 'mock-rule-based-agent'])('starts a new conversation when the saved one was answered by %s', async (model) => {
  const { state, stored } = await openWith(model)
  expect(state.conversation).toEqual([])
  expect(state.history).toEqual([])
  expect(stored).toMatchObject({ items: [], model: REAL })
})

it('continues a conversation of the same model', async () => {
  const { state } = await openWith(REAL)
  expect(state.conversationId).toBe('c1')
  expect(state.history).toHaveLength(1)
})

it('keeps the model when the code is entered before the saved state is read', async () => {
  vi.resetModules()
  const { getState } = await import('./store')
  const { loadConversation } = await import('@/sim/runs')
  const { activateSession, initApp, persistenceIdle } = await import('./actions')
  const reading = initApp()
  void activateSession({ capabilities: { provider: 'openai-compatible', embeddingModel: 'e', chatModel: REAL }, usage: null } as unknown as SessionInfo).catch(() => undefined)
  await reading
  await persistenceIdle()
  expect(getState().conversationModel).toBe(REAL)
  expect(await loadConversation()).toMatchObject({ model: REAL })
})
