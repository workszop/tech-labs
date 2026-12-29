// The site-wide language choice must not throw away a conversation saved in the other language.
import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'

const OWN = 'agent-lab-prefs-v1'
const SITE = 'tech-labs-lang'
const mem = new Map<string, string>()
const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }
const item = { id: 'm1', kind: 'user', text: 'Gdzie jest moja paczka?', at: 1 }

/** One page load over the stored conversation. */
async function open(lang: 'pl' | 'en', items: unknown[]) {
  vi.resetModules()
  vi.stubGlobal('localStorage', storage)
  // The store reads localStorage only in a browser; initApp then needs no window events here.
  vi.stubGlobal('window', { addEventListener: () => undefined })
  const { DEFAULT_CUSTOMER_ID, getState } = await import('./store')
  const { loadConversation, saveConversation } = await import('@/sim/runs')
  await saveConversation({ conversationId: 'c1', customerId: DEFAULT_CUSTOMER_ID, lang, items: items as never, history: [] })
  const { initApp, persistenceIdle } = await import('./actions')
  await initApp()
  await persistenceIdle()
  return { state: getState(), stored: await loadConversation() }
}

beforeEach(() => mem.clear())

it('keeps a Polish conversation when English was chosen elsewhere on the site', async () => {
  mem.set(SITE, 'en')
  const { state, stored } = await open('pl', [item])
  expect(state.settings.lang).toBe('pl')
  expect(state.conversationId).toBe('c1')
  expect(stored).toMatchObject({ lang: 'pl', conversationId: 'c1' })
  expect(stored!.items).toHaveLength(1)
  expect(mem.get(SITE)).toBe('en')
})

it('follows the site choice when the saved conversation is empty', async () => {
  mem.set(SITE, 'en')
  expect((await open('pl', [])).state.settings.lang).toBe('en')
})

it('a language chosen in this lab still wins', async () => {
  mem.set(OWN, JSON.stringify({ settings: { lang: 'en' } }))
  expect((await open('pl', [item])).state.settings.lang).toBe('en')
})
