import { describe, expect, it } from 'vitest'
import { DOCUMENTS as EN, FOLDERS as EN_FOLDERS, SUGGESTED_QUESTIONS as EN_QUESTIONS, type CompanyDocument } from './documents'
import { PL_DOCUMENTS as PL, PL_FOLDERS, PL_QUESTIONS } from './pl'
import { COPIED_DOC_IDS } from './corpus'
import { docFlag } from './docFlag'
import { numbersIn } from './corpus.testutil'
import source from './source-paragraphs.json'
// @ts-expect-error -- plain JS generator script, no type declarations
import { insertExt, build, leftoverCodes, META, EXT } from './gen-corpus.mjs'

type Sources = Record<string, { pl: string[]; en: string[] }>
type Section = { hp: string | null; he: string | null; pl: string[]; en: string[] }
const SOURCE = source as Sources
const CODE = /\b(PROCES|ARCH|NOTATKA|INSTR|FAQ)-0\d\b/
const byId = (docs: CompanyDocument[]) => Object.fromEntries(docs.map((d) => [d.id, d]))
// The generator emits a heading as a block of its own: one short line without closing punctuation.
const headings = (text: string) => text.split('\n\n').filter((b) => !b.includes('\n') && b.length < 80 && !/[.:;!?)”"]$/.test(b)).length

/** Why the copied paragraphs are not intact in `content`: each must be one whole block, exactly once, in source order. */
function copiedParagraphProblems(content: string, paras: string[]): string[] {
  const blocks = content.split('\n\n')
  const problems: string[] = []
  let last = -1
  paras.forEach((p, n) => {
    const at = blocks.flatMap((b, i) => (b === p ? [i] : []))
    if (at.length !== 1) problems.push(`paragraph ${n + 1} found as a whole block ${at.length} times: ${p.slice(0, 60)}`)
    else if (at[0] <= last) problems.push(`paragraph ${n + 1} out of source order: ${p.slice(0, 60)}`)
    else last = at[0]
  })
  return problems
}

describe('corpus', () => {
  it('keeps 15 documents with the same ids in both languages', () => {
    expect(EN).toHaveLength(15)
    expect(PL.map((d) => d.id)).toEqual(EN.map((d) => d.id))
  })
  it('lists the twelve documents copied from the Rybex app, and records their paragraphs', () => {
    expect(COPIED_DOC_IDS).toHaveLength(12)
    expect([...COPIED_DOC_IDS].sort()).toEqual(Object.values(META as Record<string, { id: string }>).map((m) => m.id).sort())
    expect(Object.keys(SOURCE).sort()).toEqual([...COPIED_DOC_IDS].sort())
    for (const id of COPIED_DOC_IDS) expect(SOURCE[id].pl.length, id).toBe(SOURCE[id].en.length)
  })
  it('keeps every paragraph copied from the Rybex app word for word, as a whole paragraph, once, in source order', () => {
    for (const id of COPIED_DOC_IDS) {
      expect(copiedParagraphProblems(byId(PL)[id].content, SOURCE[id].pl), `${id} pl`).toEqual([])
      expect(copiedParagraphProblems(byId(EN)[id].content, SOURCE[id].en), `${id} en`).toEqual([])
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
    for (const d of EN) {
      const pl = byId(PL)[d.id]
      expect(numbersIn(pl.content, 'pl'), `${d.id} content`).toEqual(numbersIn(d.content, 'en'))
      expect(numbersIn(pl.title, 'pl'), `${d.id} title`).toEqual(numbersIn(d.title, 'en'))
    }
  })
  it('names no document by its internal code, in content, title or summary', () => {
    for (const d of [...EN, ...PL]) for (const f of [d.content, d.title, d.summary]) expect(f, d.id).not.toMatch(CODE)
    expect(leftoverCodes([...EN, ...PL])).toEqual([])
  })
  // Realistic length (design 7a): long enough that chunking decisions matter.
  const SIZE: Record<string, [number, number]> = {
    'proces-04': [8000, 12000], 'proces-04-v6': [6000, 9000], 'wysylka-wz-0318': [4000, 6000],
    'proces-06': [8000, 12000], 'proces-03': [8000, 12000], 'proces-02': [8000, 12000],
    'proces-01': [8000, 12000], 'arch-01': [6000, 9000], 'notatka-01': [4000, 6000], 'instr-01': [4000, 6000], 'proces-05': [8000, 12000],
    'proces-07': [8000, 12000], 'proces-08': [8000, 12000],
  }
  it.each(Object.entries(SIZE))('%s is in its size range in both languages', (id, [min, max]) => {
    for (const docs of [EN, PL]) {
      const n = byId(docs)[id].content.length
      expect(n, id).toBeGreaterThanOrEqual(min)
      expect(n, id).toBeLessThanOrEqual(max)
    }
  })
  // A question paragraph of the FAQ: a question mark followed by its answer in the same paragraph.
  const faqQuestions = (content: string) => content.split('\n\n').filter((b) => /\?\s+\S/.test(b)).length
  it('holds about 25 questions in the FAQ, the same number in both languages', () => {
    const [en, pl] = [EN, PL].map((docs) => faqQuestions(byId(docs)['faq-01'].content))
    expect(pl).toBe(en)
    expect(en).toBeGreaterThanOrEqual(23)
    expect(en).toBeLessThanOrEqual(27)
  })
  it('totals about 130,000 characters per language', () => {
    for (const docs of [EN, PL]) {
      const total = docs.reduce((n, d) => n + d.content.length, 0)
      expect(total).toBeGreaterThanOrEqual(110_000)
      expect(total).toBeLessThanOrEqual(150_000)
    }
  })
  it('lists about 30 complaints in the register', () => {
    for (const docs of [EN, PL]) {
      const n = (byId(docs)['rejestr-reklamacji'].content.match(/R-2026-\d{3}/g) ?? []).length
      expect(n).toBeGreaterThanOrEqual(28)
      expect(n).toBeLessThanOrEqual(32)
    }
  })
  it('never uses an em-dash, in documents, folders or suggested questions', () => {
    const texts = [
      ...[...EN, ...PL].flatMap((d) => [d.content, d.title, d.summary, d.owner]),
      ...[...EN_FOLDERS, ...PL_FOLDERS].flatMap((f) => [f.name, f.description]),
      ...[...EN_QUESTIONS, ...PL_QUESTIONS].flatMap((q) => [q.question, q.hint]),
    ]
    expect(texts.length).toBeGreaterThan(100)
    for (const t of texts) expect(t).not.toContain(String.fromCharCode(8212))
  })
})

describe('guards fail when they should', () => {
  const paras = ['Pierwszy akapit.', 'Drugi akapit.', 'Trzeci akapit.']
  const ok = `Tytuł\n\n${paras[0]}\n\nNagłówek\n\n${paras[1]}\n\n${paras[2]}`
  it('accepts the paragraphs intact', () => expect(copiedParagraphProblems(ok, paras)).toEqual([]))
  it('catches a paragraph with appended or prepended text', () => {
    expect(copiedParagraphProblems(ok.replace(paras[1], paras[1] + ' Dopisek.'), paras)).toHaveLength(1)
    expect(copiedParagraphProblems(ok.replace(paras[1], 'Wstęp. ' + paras[1]), paras)).toHaveLength(1)
  })
  it('catches paragraphs glued together, duplicated or moved out of order', () => {
    expect(copiedParagraphProblems(ok.replace(`${paras[1]}\n\n${paras[2]}`, `${paras[1]}\n${paras[2]}`), paras)).toHaveLength(2)
    expect(copiedParagraphProblems(`${ok}\n\n${paras[0]}`, paras)).toHaveLength(1)
    expect(copiedParagraphProblems(`Tytuł\n\n${paras[1]}\n\n${paras[0]}\n\n${paras[2]}`, paras)).toHaveLength(1)
  })
})

describe('numbersIn (normalisation for the numbers test)', () => {
  const same = (pl: string, en: string) => expect(numbersIn(pl, 'pl')).toEqual(numbersIn(en, 'en'))
  const differ = (pl: string, en: string) => expect(numbersIn(pl, 'pl')).not.toEqual(numbersIn(en, 'en'))
  it('reads dates with the month, in every form the corpus uses', () => {
    same('28.10.2026: zgłoszenie', '28 Oct 2026: report')
    same('obowiązuje od 1 czerwca 2026', 'in force from 1 June 2026')
    same('od 26 do 29 sierpnia', 'from 26 to 29 August')
    same('październik 2026', 'October 2026')
    same('2 listopada 2026', 'November 2, 2026')
    expect(numbersIn('28.10.2026', 'pl')).toEqual(['28/10/2026'])
  })
  it('detects a wrong month, day or year', () => {
    differ('28.11.2026', '28 Oct 2026')
    differ('1 lipca 2026', '1 June 2026')
    differ('29 sierpnia', '28 August')
    differ('październik 2025', 'October 2026')
  })
  it('reads times: 15:00, 15.00 and godzinie 15 equal 3 p.m.', () => {
    same('o 15:00', 'at 3 p.m.')
    same('o 15.00', 'at 3 pm')
    same('Po godzinie 15 dyżur', 'After 3 p.m. the duty')
    same('godzina 10:45', '10:45')
    same('o 12:30', 'at 12:30 p.m.')
    differ('o 15:00', 'at 3 a.m.')
    differ('o 14:20', 'at 14:25')
  })
  it('joins thousands only with each language’s own separator', () => {
    same('około 18 000 puszek', 'about 18,000 cans')
    same('co 500 000 puszek', 'every 500,000 cans')
    same('tel. 500 000 111', 'phone 500 000 111')
    same('1 300 puszek', '1,300 cans')
    expect(numbersIn('12 300 g cans', 'en')).toEqual(['12', '300'])
    expect(numbersIn('lines 1, 300 cans', 'en')).toEqual(['1', '300'])
    differ('1 300 puszek', '1 300 cans')
    differ('12 300 puszek', '12,000 cans')
  })
  it('reads decimals and keeps unrelated numbers apart', () => {
    same('2,9–3,1 mm', '2.9–3.1 mm')
    same('0,5%', '0.5%')
    same('Komunikat 7/2026', 'Notice 7/2026')
    differ('1,05–1,15 mm', '1.05–1.20 mm')
  })
})

describe('extension sections (EXT)', () => {
  const sections = (): Section[] => [
    { hp: null, he: null, pl: ['Wstęp.'], en: ['Intro.'] },
    { hp: 'Pierwsza', he: 'First', pl: ['A.'], en: ['A.'] },
    { hp: 'Druga', he: 'Second', pl: ['B.'], en: ['B.'] },
  ]
  const block = (after: string | null, hp: string, he: string) => ({ after, pl: [hp, ['P.']], en: [he, ['P.']] })
  it('inserts a block after the named section, in order, and at the end for null', () => {
    const out = insertExt('X', sections(), [
      { after: 'Pierwsza', pl: ['Nowa 1', ['N1.']], en: ['New 1', ['N1.']] },
      { after: 'Pierwsza', pl: ['Nowa 2', ['N2.']], en: ['New 2', ['N2.']] },
      { after: null, pl: ['Koniec', ['E.']], en: ['End', ['E.']] },
    ])
    expect(out.map((s: Section) => s.hp)).toEqual([null, 'Pierwsza', 'Nowa 1', 'Nowa 2', 'Druga', 'Koniec'])
    expect(out[2]).toEqual({ hp: 'Nowa 1', he: 'New 1', pl: ['N1.'], en: ['N1.'] })
  })
  it('throws when the named section does not exist', () => {
    expect(() => insertExt('X', sections(), [block('Brak', 'H', 'H')])).toThrow(/X.*Brak/)
  })
  it('throws when the named section is not unique', () => {
    const dup = [...sections(), { hp: 'Pierwsza', he: 'First again', pl: ['C.'], en: ['C.'] }]
    expect(() => insertExt('X', dup, [block('Pierwsza', 'Nowa', 'New')])).toThrow(/not unique/)
  })
  it('throws when a new heading repeats an existing one, in either language', () => {
    expect(() => insertExt('X', sections(), [block(null, 'Druga', 'Other')])).toThrow(/already exists/)
    expect(() => insertExt('X', sections(), [block(null, 'Inna', 'Second')])).toThrow(/already exists/)
    expect(() => insertExt('X', sections(), [block(null, 'Nowa', 'New'), block('Pierwsza', 'Nowa', 'New 2')])).toThrow(/already exists/)
  })
  it('throws when a block has no heading, no paragraphs, or unequal paragraphs', () => {
    expect(() => insertExt('X', sections(), [{ after: null, pl: ['', ['p']], en: ['H', ['p']] }])).toThrow()
    expect(() => insertExt('X', sections(), [{ after: null, pl: ['H', []], en: ['H', ['p']] }])).toThrow()
    expect(() => insertExt('X', sections(), [{ after: null, pl: ['H', ['p', 'q']], en: ['H', ['p']] }])).toThrow()
  })
})

describe('generator build, with the Rybex source replaced by source-paragraphs.json', () => {
  // The recorded paragraphs are already code-free, so BODY_FIX leaves them as they are.
  const meta = META as Record<string, { id: string }>
  const rybex = Object.fromEntries(Object.entries(meta).map(([code, m]) => [code, { t: [byId(PL)[m.id].title, byId(EN)[m.id].title], p: [SOURCE[m.id].pl, SOURCE[m.id].en] }]))
  // EXT as committed, with the two test blocks in place of whatever those two documents carry.
  const ext = {
    ...(EXT as Record<string, unknown>),
    'PROCES-06': [{ after: 'Wstrzymanie partii', pl: ['Nowa sekcja', ['Nowy akapit.']], en: ['New section', ['New paragraph.']] }],
    'FAQ-01': [{ after: null, pl: ['Na koniec', ['Ostatni akapit.']], en: ['At the end', ['Last paragraph.']] }],
  }
  it('reproduces the committed documents exactly from the recorded paragraphs and EXT', () => {
    expect(build(0, rybex, EXT)).toEqual(PL)
    expect(build(1, rybex, EXT)).toEqual(EN)
  })
  it('without EXT, each copied document is its copied paragraphs under their headings', () => {
    for (const [li, docs, lang] of [[0, PL, 'pl'], [1, EN, 'en']] as const) {
      const out = byId(build(li, rybex, {}))
      for (const id of COPIED_DOC_IDS) expect(copiedParagraphProblems(out[id].content, SOURCE[id][lang]), id).toEqual([])
      expect(out['proces-04'].content.length).toBeLessThan(byId(docs)['proces-04'].content.length)
    }
  })
  it('places EXT blocks in the right documents and sections, and changes nothing else', () => {
    for (const [li, docs, lang] of [[0, PL, 'pl'], [1, EN, 'en']] as const) {
      const out = byId(build(li, rybex, ext))
      for (const d of docs) if (d.id !== 'proces-06' && d.id !== 'faq-01') expect(out[d.id], d.id).toEqual(d)
      for (const id of COPIED_DOC_IDS) expect(copiedParagraphProblems(out[id].content, SOURCE[id][lang]), id).toEqual([])
      const p06 = out['proces-06'].content.split('\n\n'), faq = out['faq-01'].content.split('\n\n')
      const [h, hold, next] = li === 0 ? ['Nowa sekcja', 'Wstrzymanie partii', 'Partia u klienta'] : ['New section', 'Putting a batch on hold', 'Batch already at the customer']
      expect(p06.indexOf(h)).toBe(p06.indexOf(hold) + 3) // heading, two copied paragraphs, then the new section
      expect(p06[p06.indexOf(h) + 1]).toBe(li === 0 ? 'Nowy akapit.' : 'New paragraph.')
      expect(p06[p06.indexOf(h) + 2]).toBe(next)
      expect(faq.slice(-2)).toEqual(li === 0 ? ['Na koniec', 'Ostatni akapit.'] : ['At the end', 'Last paragraph.'])
    }
  })
  it('lets the code check catch an EXT block that names a document by code', () => {
    const bad = { 'PROCES-06': [{ after: null, pl: ['Zła', ['Zob. PROCES-01.']], en: ['Bad', ['See PROCES-01.']] }] }
    expect(leftoverCodes([...build(0, rybex, bad), ...build(1, rybex, bad)])).toEqual(['PROCES-01', 'PROCES-01'])
  })
})
