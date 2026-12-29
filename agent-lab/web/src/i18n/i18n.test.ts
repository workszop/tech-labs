import { describe, expect, it } from 'vitest'
import { en } from './en'
import { pl } from './pl'

function shape(v: unknown): unknown {
  if (typeof v === 'function') return 'fn'
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, shape(x)]))
  return typeof v
}

describe('dictionaries', () => {
  it('Polish mirrors the English shape', () => {
    expect(shape(pl)).toEqual(shape(en))
  })
})

type Leaf = { path: string; en: (...a: unknown[]) => unknown; pl: (...a: unknown[]) => unknown }
function functions(a: unknown, b: unknown, path = ''): Leaf[] {
  if (typeof a === 'function') return [{ path, en: a as Leaf['en'], pl: b as Leaf['pl'] }]
  if (!a || typeof a !== 'object') return []
  return Object.entries(a).flatMap(([k, v]) => functions(v, (b as Record<string, unknown>)[k], path ? `${path}.${k}` : k))
}

/** An argument that prints as a marker, and whose fields print as their own markers (`u.cost` -> `<0.cost>`). */
function marker(i: number): unknown {
  return new Proxy({}, { get: (_t, key) => (key === Symbol.toPrimitive ? () => `<${i}>` : typeof key === 'string' && !(key in String.prototype) ? `<${i}.${key}>` : undefined) })
}
const used = (s: unknown) => [...new Set(String(s).match(/<\d+(?:\.\w+)?>/g) ?? [])].sort()

describe('placeholders', () => {
  const leaves = functions(en, pl)
  it('there are texts with values to check', () => expect(leaves.length).toBeGreaterThan(30))
  it.each(leaves.map((l) => [l.path, l] as const))('%s shows the same values in Polish and English', (_path, { en: e, pl: p }) => {
    const n = Math.max(e.length, p.length)
    const markers = Array.from({ length: n }, (_, i) => marker(i))
    expect(used(p(...markers))).toEqual(used(e(...markers)))
    // Counts above 1 are printed in both languages (1 and 0 may be words: "raz", "1 step").
    const numbers = Array.from({ length: n }, (_, i) => 1001 + i)
    const shown = (f: Leaf['en']) => [...new Set(String(f(...numbers)).match(/100\d/g) ?? [])].sort()
    expect(shown(p)).toEqual(shown(e))
  })
})
