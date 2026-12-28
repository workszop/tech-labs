import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Loads a fresh store, as a page load does, over the given localStorage content. */
async function load(saved: Record<string, string>, blocked = false) {
  const data = new Map(Object.entries(saved))
  const deny = () => {
    throw new Error('blocked')
  }
  vi.stubGlobal('window', {})
  vi.stubGlobal('localStorage', blocked ? { getItem: deny, setItem: deny } : { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) })
  return { data, store: await import('./store') }
}
const OWN = 'agent-lab-prefs-v1'
const SITE = 'tech-labs-lang'
const own = (lang: string) => JSON.stringify({ settings: { lang } })

beforeEach(() => vi.resetModules())
afterEach(() => vi.unstubAllGlobals())

describe('language at start', () => {
  it.each([
    ['nothing saved', {}, 'pl'],
    ['the site choice', { [SITE]: 'en' }, 'en'],
    ['the own choice wins over the site choice', { [OWN]: own('pl'), [SITE]: 'en' }, 'pl'],
    ['an unreadable own value falls back to the site choice', { [OWN]: '{', [SITE]: 'en' }, 'en'],
    ['an unknown site value', { [SITE]: 'de' }, 'pl'],
  ])('%s', async (_label, saved, lang) => {
    expect((await load(saved as Record<string, string>)).store.getState().settings.lang).toBe(lang)
  })

  it('a change in the lab is saved for the lab and for the site', async () => {
    const { data, store } = await load({})
    store.setSettings({ lang: 'en' })
    expect(JSON.parse(data.get(OWN)!).settings.lang).toBe('en')
    expect(data.get(SITE)).toBe('en')
  })

  it('blocked storage: Polish, and a change still works', async () => {
    const { store } = await load({}, true)
    expect(store.getState().settings.lang).toBe('pl')
    store.setSettings({ lang: 'en' })
    expect(store.getState().settings.lang).toBe('en')
  })
})
