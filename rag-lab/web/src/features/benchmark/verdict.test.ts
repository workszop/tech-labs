import { describe, expect, it } from 'vitest'
import type { AnswerScore, CaseKind, CaseResult, RetrievalScore } from '@/rag/benchmark'
import { caseVerdict, decidedByDocuments, failureCauses, rowWarningFlags, runSummary, verdictLines } from './verdict'
import { en } from '@/i18n/en'
import { pl } from '@/i18n/pl'

const retr = (pass: boolean, applicable = true): RetrievalScore => ({ applicable, expected: [], share: pass ? 1 : 0, pass, warnings: [] })
const ans = (pass: boolean | null): AnswerScore => ({ facts: [], forbidden: [], pass })
const done = (caseId: string, rPass: boolean, aPass: boolean | null, override: CaseResult['override'] = null): CaseResult => ({
  caseId, runId: 'r', status: 'done', retrieval: retr(rPass), answer: ans(aPass), answerText: 'x', override,
})
const other = (caseId: string, status: 'error' | 'skipped'): CaseResult => ({ caseId, runId: 'r', status, retrieval: null, answer: null, answerText: '', override: null })

const kinds: Record<string, CaseKind> = { o: 'ordinary', e: 'exception', m: 'missing', r: 'restricted' }
const kindOf = (id: string) => kinds[id]

describe('one case verdict', () => {
  it('passes and fails on the automatic check', () => {
    expect(caseVerdict(done('o', true, true))).toBe('pass')
    expect(caseVerdict(done('o', true, false))).toBe('fail')
    expect(caseVerdict(done('o', false, true))).toBe('fail')
  })
  it('waits for the student when the answer has nothing to check', () => {
    expect(caseVerdict(done('m', true, null))).toBe('waiting')
  })
  it('does not wait when retrieval already failed the case', () => {
    expect(caseVerdict(done('m', false, null))).toBe('fail')
  })
  it('an override decides', () => {
    expect(caseVerdict(done('m', true, null, 'pass'))).toBe('pass')
    expect(caseVerdict(done('o', true, true, 'fail'))).toBe('fail')
  })
  it('cases that did not finish have no verdict', () => {
    expect(caseVerdict(other('o', 'error'))).toBe('error')
    expect(caseVerdict(other('o', 'skipped'))).toBe('skipped')
  })
})

describe('run summary', () => {
  it('waiting cases are not failures: their kind is not named as failing', () => {
    const s = runSummary([done('o', true, true), done('e', true, true), done('m', true, null), done('r', true, true)], kindOf, 4, 4)
    expect(s.waiting).toBe(1)
    expect(s.failedKinds).toEqual([])
    expect(s.full).toBe(true)
    expect(s.goodEnough).toBe(false)
    expect(verdictLines(s)).toEqual([{ key: 'waiting', n: 1 }])
  })
  it('a full run with failures names the failing kinds, and the waiting count too', () => {
    const s = runSummary([done('o', true, false), done('e', true, true), done('m', true, null), done('r', false, true)], kindOf, 4, 4)
    expect(s.failedKinds).toEqual(['ordinary', 'restricted'])
    expect(verdictLines(s)).toEqual([{ key: 'notYet', kinds: ['ordinary', 'restricted'], passed: 1, total: 4 }, { key: 'waiting', n: 1 }])
  })
  it('a full run where every case passes is good enough', () => {
    const s = runSummary([done('o', true, true), done('e', true, true), done('m', true, null, 'pass'), done('r', true, true)], kindOf, 4, 4)
    expect(s.goodEnough).toBe(true)
    expect(verdictLines(s)).toEqual([{ key: 'goodEnough' }])
  })
  it('a partial run says partial, never good enough', () => {
    const s = runSummary([done('r', true, true)], kindOf, 1, 4)
    expect(s).toMatchObject({ passed: 1, done: 1, totalActive: 4, full: false, goodEnough: false })
    expect(verdictLines(s)).toEqual([{ key: 'partial', asked: 1, total: 4, errors: 0, skipped: 0 }])
  })
  it('a partial run also says how many of its cases wait for a verdict', () => {
    const s = runSummary([done('m', true, null), done('r', true, true)], kindOf, 2, 4)
    expect(verdictLines(s)).toEqual([{ key: 'partial', asked: 2, total: 4, errors: 0, skipped: 0 }, { key: 'waiting', n: 1 }])
  })
  it('a full plan cut short by an error is partial', () => {
    const s = runSummary([done('o', true, true), other('e', 'error'), other('m', 'skipped'), other('r', 'skipped')], kindOf, 4, 4)
    expect(s.full).toBe(false)
    expect(verdictLines(s)).toEqual([{ key: 'partial', asked: 4, total: 4, errors: 1, skipped: 2 }])
  })
  it('a run that asked every question but one errored says so, not that a question was left out', () => {
    const s = runSummary([done('o', true, true), other('e', 'error'), done('m', true, true), done('r', true, true)], kindOf, 4, 4)
    const [line] = verdictLines(s)
    expect(line).toEqual({ key: 'partial', asked: 4, total: 4, errors: 1, skipped: 0 })
    if (line.key !== 'partial') throw new Error('partial expected')
    expect(pl.lab.benchmark.partial(line)).toBe('Częściowy przebieg: 1 pytanie zakończyło się błędem, więc nie ma werdyktu.')
    expect(en.lab.benchmark.partial(line)).toBe('Partial run: 1 question ended in an error, so there is no verdict.')
  })
  it('names a subset run and the cases it skipped in both languages', () => {
    expect(pl.lab.benchmark.partial({ asked: 1, total: 4, errors: 0, skipped: 0 })).toBe('Częściowy przebieg: zadano 1 z 4 włączonych pytań, więc nie ma werdyktu.')
    expect(en.lab.benchmark.partial({ asked: 4, total: 4, errors: 1, skipped: 2 })).toBe('Partial run: 1 question ended in an error, 2 were not asked, so there is no verdict.')
    expect(pl.lab.benchmark.partial({ asked: 4, total: 4, errors: 0, skipped: 2 })).toBe('Częściowy przebieg: 2 pytania nie zostały zadane, więc nie ma werdyktu.')
  })
})

describe('why the failed cases failed', () => {
  const withDocs = (r: CaseResult, docs: [id: string, indexed: boolean, inContext: boolean][]): CaseResult => ({
    ...r, retrieval: { ...r.retrieval!, expected: docs.map(([docId, indexed, inContext]) => ({ docId, indexed, inContext, bestRank: null, bestScore: null })) },
  })
  it('counts a missing document, the retrieval and the answer apart', () => {
    expect(failureCauses([
      withDocs(done('a', false, false), [['proces-07', false, false]]),
      // One document reached the model, the other is not in the base: it could not pass.
      withDocs(done('b', false, true), [['proces-04', true, true], ['proces-07', false, false], ['proces-08', false, false]]),
      withDocs(done('c', false, false), [['proces-06', true, false]]),
      withDocs(done('d', true, false), [['proces-04', true, true]]),
      done('e', true, false),
      done('f', true, true, 'fail'),
      // Not failures: passed, passed by hand, waiting, errored.
      done('g', true, true), withDocs(done('h', false, false, 'pass'), [['proces-01', false, false]]), done('i', true, null), other('j', 'error'),
    ])).toEqual({ missing: 2, docIds: ['proces-07', 'proces-08'], retrieval: 1, answer: 3 })
  })
  it('says it in both languages with the documents by title', () => {
    expect(pl.lab.benchmark.whyMissing(5, ['A', 'B'])).toMatch(/^5 pytań: brak dokumentu\. Nie mogło przejść.*„A”, „B”.*Dołóżcie je/)
    expect(en.lab.benchmark.whyMissing(1, ['A'])).toMatch(/^1 question: missing document\. It could not pass.*“A”.*Add it/)
  })
})

describe('documents decided the case', () => {
  it('when retrieval failed and the answer had nothing to check', () => {
    expect(decidedByDocuments(done('m', false, null))).toBe(true)
  })
  it('not when the answer was checked, retrieval passed, an override exists or the case did not finish', () => {
    expect(decidedByDocuments(done('o', false, false))).toBe(false)
    expect(decidedByDocuments(done('m', true, null))).toBe(false)
    expect(decidedByDocuments(done('m', false, null, 'pass'))).toBe(false)
    expect(decidedByDocuments(other('m', 'error'))).toBe(false)
  })
})

describe('the warning badge on a case row', () => {
  const withWarnings = (warnings: RetrievalScore['warnings'], status: CaseResult['status'] = 'done'): CaseResult => ({
    ...done('o', true, true), status, retrieval: { ...retr(true), warnings },
  })
  it('a row gets the badge when a flagged document reached the model, with each flag once, in the order met', () => {
    expect(rowWarningFlags(withWarnings([{ docId: 'proces-04-v6', flag: 'draft' }]))).toEqual(['draft'])
    expect(rowWarningFlags(withWarnings([
      { docId: 'a', flag: 'personal-data' }, { docId: 'b', flag: 'outdated' }, { docId: 'c', flag: 'personal-data' },
    ]))).toEqual(['personal-data', 'outdated'])
  })
  it('no badge without flags, for a case that did not finish, or without a retrieval score', () => {
    expect(rowWarningFlags(withWarnings([]))).toEqual([])
    expect(rowWarningFlags(withWarnings([{ docId: 'a', flag: 'draft' }], 'error'))).toEqual([])
    expect(rowWarningFlags(other('o', 'skipped'))).toEqual([])
    expect(rowWarningFlags({ ...done('o', true, true), retrieval: null })).toEqual([])
  })
})
