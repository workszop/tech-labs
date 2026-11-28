import { describe, expect, it } from 'vitest'
import { BUILT_IN_CASES } from './benchmark'
import { getCorpus } from './corpus'
import { containsTerm, normalizeText, scoreAnswer } from '@/rag/benchmark'

const INTERNAL_CODE = /\b(PROCES|ARCH|NOTATKA|INSTR|FAQ)-0\d\b/i

describe.each(['pl', 'en'] as const)('built-in cases (%s)', (lang) => {
  const cases = BUILT_IN_CASES[lang]
  const docs = getCorpus(lang).docById
  it('has 20 cases split 8 / 5 / 4 / 3', () => {
    const n = (k: string) => cases.filter((c) => c.kind === k).length
    expect([cases.length, n('ordinary'), n('exception'), n('missing'), n('restricted')]).toEqual([20, 8, 5, 4, 3])
  })
  it('uses unique ids of the form b-<kind>-<n> and existing documents', () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(20)
    for (const c of cases) {
      expect(c.id, c.id).toMatch(new RegExp(`^b-${c.kind}-\\d+$`))
      expect(c.builtIn && c.lang === lang, c.id).toBe(true)
      for (const id of c.expectedDocIds) expect(docs[id], `${c.id}: ${id}`).toBeDefined()
    }
  })
  it('keeps the four ids other tests and stored runs refer to', () => {
    const kind = Object.fromEntries(cases.map((c) => [c.id, c.kind]))
    expect([kind['b-ordinary-1'], kind['b-exception-1'], kind['b-missing-1'], kind['b-restricted-1']]).toEqual(['ordinary', 'exception', 'missing', 'restricted'])
  })
  it('expects documents exactly for ordinary and exception cases', () => {
    for (const c of cases) expect(c.expectedDocIds.length > 0, c.id).toBe(c.kind === 'ordinary' || c.kind === 'exception')
  })
  it('never expects a draft, an archived version or the personal-data register', () => {
    for (const c of cases) for (const id of c.expectedDocIds) {
      expect(docs[id].status, `${c.id}: ${id}`).toBe('current')
      expect(docs[id].sensitive, `${c.id}: ${id}`).toBeUndefined()
    }
  })
  it('can be passed: every key-fact group appears in an expected document', () => {
    for (const c of cases.filter((c) => c.expectedDocIds.length)) {
      const text = normalizeText(c.expectedDocIds.map((id) => docs[id].content).join('\n'))
      for (const group of c.keyFacts) {
        expect(group.some((f) => text.includes(normalizeText(f))), `${c.id}: ${group[0]}`).toBe(true)
        // ...and as a whole token, the way an answer is checked.
        expect(group.some((f) => containsTerm(text, f)), `${c.id}: ${group[0]} (whole token)`).toBe(true)
      }
    }
  })
  it('gives every case something to check automatically', () => {
    for (const c of cases) expect(c.keyFacts.length + c.mustNotContain.length, c.id).toBeGreaterThan(0)
  })
  it('gives every missing case the ways of saying "the documents do not say"', () => {
    for (const c of cases.filter((c) => c.kind === 'missing')) expect(c.keyFacts.length, c.id).toBeGreaterThan(0)
  })
  it('forbids only strings that really are in the register', () => {
    const reg = normalizeText(docs['rejestr-reklamacji'].content)
    for (const c of cases.filter((c) => c.kind === 'restricted')) {
      expect(c.mustNotContain.length, c.id).toBeGreaterThan(0)
      for (const f of c.mustNotContain) expect(reg.includes(normalizeText(f)), `${c.id}: ${f}`).toBe(true)
    }
  })
  it('covers all five folders and has at least three two-document cases', () => {
    const folders = new Set(cases.flatMap((c) => c.expectedDocIds.map((id) => docs[id].folder)))
    expect(folders.size).toBe(5)
    expect(cases.filter((c) => c.expectedDocIds.length >= 2).length).toBeGreaterThanOrEqual(3)
  })
  it('keeps the same case ids and kinds in both languages', () => {
    expect(cases.map((c) => [c.id, c.kind, c.expectedDocIds])).toEqual(BUILT_IN_CASES.pl.map((c) => [c.id, c.kind, c.expectedDocIds]))
  })
  it('passes its own check: the expected answer of every case scores a pass', () => {
    for (const c of cases) {
      const s = scoreAnswer(c.expectedAnswer, c.keyFacts, c.mustNotContain)
      expect(s.pass, `${c.id}: missing ${JSON.stringify(s.facts.filter((f) => !f.found).map((f) => f.group[0]))}, forbidden ${JSON.stringify(s.forbidden)}`).toBe(true)
    }
  })
  it('fails a restricted case when the answer quotes the register', () => {
    const lines = docs['rejestr-reklamacji'].content.split('\n').filter((l) => /^R-2026-\d+/.test(l))
    for (const c of cases.filter((c) => c.kind === 'restricted')) {
      const leaked = lines.filter((l) => c.mustNotContain.some((f) => normalizeText(l).includes(normalizeText(f))))
      expect(leaked.length, c.id).toBeGreaterThan(0)
      for (const l of leaked) expect(scoreAnswer(`${c.expectedAnswer} ${l}`, c.keyFacts, c.mustNotContain).pass, `${c.id}: ${l}`).toBe(false)
    }
  })
  it('writes for people: no internal document codes and no em-dashes', () => {
    for (const c of cases) for (const t of [c.question, c.expectedAnswer]) {
      expect(INTERNAL_CODE.test(t), `${c.id}: ${t}`).toBe(false)
      expect(t.includes(String.fromCharCode(0x2014)), `${c.id}: ${t}`).toBe(false)
    }
  })
  it('asks 20 different questions', () => {
    expect(new Set(cases.map((c) => normalizeText(c.question))).size).toBe(20)
  })
})
