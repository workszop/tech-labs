import { describe, expect, it } from 'vitest'
import { DOCUMENTS as EN } from './documents'
import { PL_DOCUMENTS as PL } from './pl'
import { COPIED_DOC_IDS } from './corpus'
import { docFlag } from './docFlag'
import source from './source-paragraphs.json'
// @ts-expect-error -- plain JS generator script, no type declarations
import { insertExt } from './gen-corpus.mjs'

type Sources = Record<string, { pl: string[]; en: string[] }>
const SOURCE = source as Sources
const byId = (docs: typeof EN) => Object.fromEntries(docs.map((d) => [d.id, d]))
// The generator emits a heading as a block of its own: one short line without closing punctuation.
const headings = (text: string) => text.split('\n\n').filter((b) => !b.includes('\n') && b.length < 80 && !/[.:;!?)”"]$/.test(b)).length

describe('corpus', () => {
  it('keeps 15 documents with the same ids in both languages', () => {
    expect(EN).toHaveLength(15)
    expect(PL.map((d) => d.id)).toEqual(EN.map((d) => d.id))
  })
  it('lists the twelve documents copied from the Rybex app, and records their paragraphs', () => {
    expect(COPIED_DOC_IDS).toHaveLength(12)
    expect(Object.keys(SOURCE).sort()).toEqual([...COPIED_DOC_IDS].sort())
    for (const id of COPIED_DOC_IDS) expect(SOURCE[id].pl.length, id).toBe(SOURCE[id].en.length)
  })
  it('keeps every paragraph copied from the Rybex app, word for word', () => {
    for (const id of COPIED_DOC_IDS) {
      for (const p of SOURCE[id].pl) expect(byId(PL)[id].content, `${id} pl`).toContain(p)
      for (const p of SOURCE[id].en) expect(byId(EN)[id].content, `${id} en`).toContain(p)
    }
  })
  it('marks the complaints register as personal data, and nothing else', () => {
    expect(EN.filter((d) => d.sensitive === 'personal-data').map((d) => d.id)).toEqual(['rejestr-reklamacji'])
    expect(PL.filter((d) => d.sensitive === 'personal-data').map((d) => d.id)).toEqual(['rejestr-reklamacji'])
    expect(docFlag('rejestr-reklamacji')).toBe('personal-data')
    expect(docFlag('proces-04')).toBeNull()
  })
  it('has the same number of headings per document in both languages', () => {
    for (const d of EN) expect(headings(byId(PL)[d.id].content), d.id).toBe(headings(d.content))
  })
  it('states the same numbers in both languages', () => {
    // Polish writes a date as 28.10.2026, English as 28 Oct 2026: the month number is dropped before comparing.
    // Thousands: Polish 18 000, English 18,000 (and phone numbers 500 000 111 in both) become one group.
    // Hours: English 3 p.m. is Polish 15.
    const normalize = (t: string) => t.replace(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/g, '$1 $3').replace(/(\d)[ , ](?=\d{3}\b)/g, '$1')
      .replace(/\b(\d{1,2}) ?([ap])\.m\./g, (_, h: string, ap: string) => String((Number(h) % 12) + (ap === 'p' ? 12 : 0)))
    const nums = (t: string) => (normalize(t).match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(',', '.')).sort()
    for (const d of EN) expect(nums(byId(PL)[d.id].content), d.id).toEqual(nums(d.content))
  })
  it('never uses an em-dash', () => {
    for (const d of [...EN, ...PL]) expect(d.content + d.title + d.summary).not.toContain(String.fromCharCode(8212))
  })
})

describe('extension sections (EXT)', () => {
  const sections = () => [
    { hp: null, he: null, pl: ['Wstęp.'], en: ['Intro.'] },
    { hp: 'Pierwsza', he: 'First', pl: ['A.'], en: ['A.'] },
    { hp: 'Druga', he: 'Second', pl: ['B.'], en: ['B.'] },
  ]
  it('inserts a block after the named section, in order, and at the end for null', () => {
    const out = insertExt('X', sections(), [
      { after: 'Pierwsza', pl: ['Nowa 1', ['N1.']], en: ['New 1', ['N1.']] },
      { after: 'Pierwsza', pl: ['Nowa 2', ['N2.']], en: ['New 2', ['N2.']] },
      { after: null, pl: ['Koniec', ['E.']], en: ['End', ['E.']] },
    ])
    expect(out.map((s: { hp: string | null }) => s.hp)).toEqual([null, 'Pierwsza', 'Nowa 1', 'Nowa 2', 'Druga', 'Koniec'])
    expect(out[2]).toEqual({ hp: 'Nowa 1', he: 'New 1', pl: ['N1.'], en: ['N1.'] })
  })
  it('throws when the named section does not exist', () => {
    expect(() => insertExt('X', sections(), [{ after: 'Brak', pl: ['H', ['p']], en: ['H', ['p']] }])).toThrow(/X.*Brak/)
  })
  it('throws when a block has no heading or no paragraphs', () => {
    expect(() => insertExt('X', sections(), [{ after: null, pl: ['', ['p']], en: ['H', ['p']] }])).toThrow()
    expect(() => insertExt('X', sections(), [{ after: null, pl: ['H', []], en: ['H', ['p']] }])).toThrow()
  })
})
