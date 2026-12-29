import { afterEach, describe, expect, it, vi } from 'vitest'
import { readSharedLang, startLang, writeSharedLang } from './lang'

const store = (init: Record<string, string> = {}) => { const m = new Map(Object.entries(init)); vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }); return m }
afterEach(() => vi.unstubAllGlobals())

describe('start language', () => {
  it('address, then own choice, then the choice made on the site, then Polish', () => {
    store({ 'tech-labs-lang': 'en' })
    expect(startLang('?lang=pl', 'en')).toBe('pl'); expect(startLang('', 'pl')).toBe('pl'); expect(startLang('', undefined)).toBe('en'); expect(startLang('?lang=de', undefined)).toBe('en')
    store({ 'tech-labs-lang': 'de' }); expect(startLang('', undefined)).toBe('pl')
  })
  it('a change is shared', () => { const m = store(); writeSharedLang('en'); expect(m.get('tech-labs-lang')).toBe('en') })
  it('blocked storage is no error', () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } })
    expect(readSharedLang()).toBeNull(); expect(startLang('', undefined)).toBe('pl'); expect(() => writeSharedLang('en')).not.toThrow()
  })
})
