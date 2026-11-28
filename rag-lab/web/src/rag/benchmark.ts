import type { Lang } from '@shared/api-types'

export type CaseKind = 'ordinary' | 'exception' | 'missing' | 'restricted'
export const CASE_KINDS: CaseKind[] = ['ordinary', 'exception', 'missing', 'restricted']

export interface BenchmarkCase {
  id: string; lang: Lang; kind: CaseKind; question: string
  expectedDocIds: string[]; expectedAnswer: string
  keyFacts: string[][]; mustNotContain: string[]; builtIn: boolean
}

/** What the knowledge base looked like when a question was asked or a benchmark run started. */
export interface IndexSnapshot {
  docIds: string[]
  docTitles: string[]
  chunkSize: number | null
  overlap: number | null
  labels: string
  chunks: number
}

/** One benchmark run: the settings it ran with and one result per planned case (saved after every case). */
export interface BenchmarkRun {
  id: string
  createdAt: number
  lang: Lang
  index: IndexSnapshot
  topK: number
  threshold: number | null
  /** Generation settings of the run (runs stored before they were recorded lack them). */
  temperature?: number
  maxTokens?: number
  /** The cases planned for this run, in order. */
  caseIds: string[]
  /** Active cases when the run started (a run of fewer is not a full run). */
  totalActive: number
  status: 'running' | 'done' | 'cancelled' | 'error'
  results: CaseResult[]
  error?: string
  /** What the export needs about each planned case, kept when the run starts (a case may be edited or deleted later). */
  caseInfo?: Record<string, BenchCaseInfo>
}

export interface BenchCaseInfo {
  kind: CaseKind
  question: string
  expectedDocTitles: string[]
}

export type DocWarning = 'outdated' | 'draft' | 'personal-data'

export interface RetrievalScore {
  applicable: boolean
  expected: { docId: string; inContext: boolean; indexed: boolean; bestRank: number | null; bestScore: number | null }[]
  share: number
  pass: boolean
  warnings: { docId: string; flag: DocWarning }[]
}

export interface AnswerScore {
  facts: { group: string[]; found: boolean }[]
  forbidden: string[]
  pass: boolean | null
}

export interface CaseResult {
  caseId: string; runId: string | null
  status: 'done' | 'error' | 'skipped'
  retrieval: RetrievalScore | null; answer: AnswerScore | null
  answerText: string; error?: string
  override: 'pass' | 'fail' | null
  /** The query run (in `state.runs`) that answered this case; its trace is in memory only until a reload. */
  queryRunId?: string
}

/** Lower-cases (Polish rules), turns non-breaking and narrow spaces into spaces, collapses whitespace, trims. */
export function normalizeText(s: string): string {
  return s.toLocaleLowerCase('pl').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim()
}

export function scoreRetrieval(input: {
  expectedDocIds: string[]
  contextDocIds: string[]
  ranked: { docId: string; rank: number; score: number }[]
  indexedDocIds: string[]
  flagOf: (docId: string) => DocWarning | null
}): RetrievalScore {
  const { expectedDocIds, contextDocIds, ranked, indexedDocIds, flagOf } = input
  const inContextSet = new Set(contextDocIds)
  const indexedSet = new Set(indexedDocIds)

  const warnings: RetrievalScore['warnings'] = []
  for (const docId of inContextSet) {
    const flag = flagOf(docId)
    if (flag) warnings.push({ docId, flag })
  }

  if (expectedDocIds.length === 0) {
    return { applicable: false, expected: [], share: 1, pass: true, warnings }
  }

  const expected = expectedDocIds.map((docId) => {
    let best: { rank: number; score: number } | null = null
    for (const r of ranked) {
      if (r.docId === docId && (best === null || r.rank < best.rank)) best = { rank: r.rank, score: r.score }
    }
    return {
      docId,
      inContext: inContextSet.has(docId),
      indexed: indexedSet.has(docId),
      bestRank: best ? best.rank : null,
      bestScore: best ? best.score : null,
    }
  })
  const found = expected.filter((e) => e.inContext).length
  const share = found / expected.length
  return { applicable: true, expected, share, pass: found === expected.length, warnings }
}

const WORD_CHAR = /[\p{L}\p{N}]/u
const DIGIT = /\p{N}/u

/**
 * Is `term` in `text` (both normalised here) as a whole token? The characters around a match must not be
 * letters or digits, and a term starting with a digit does not count after "<digit><space>", "<digit>." or
 * "<digit>," (thousands grouping: "300 zł" is not in "1 300 zł", "1.300 zł" or "1,300 zł").
 */
export function containsTerm(text: string, term: string): boolean {
  const s = normalizeText(text)
  const n = normalizeText(term)
  if (n === '') return false
  const leadingDigit = DIGIT.test(n[0])
  for (let i = s.indexOf(n); i !== -1; i = s.indexOf(n, i + 1)) {
    const before = i > 0 ? s[i - 1] : ''
    const after = s[i + n.length] ?? ''
    if (before && WORD_CHAR.test(before)) continue
    if (after && WORD_CHAR.test(after)) continue
    if (leadingDigit && (before === ' ' || before === '.' || before === ',') && i > 1 && DIGIT.test(s[i - 2])) continue
    return true
  }
  return false
}

/** Digits and the ways people group them: spaces, hyphens, en dashes, dots and parentheses. */
const NUMERIC_TERM = /^[\p{N}\s\-\u2013.()]+$/u
const NUMBER_SEPARATORS = /[\s\-\u2013.()]/gu

/**
 * Is a forbidden `term` anywhere in `text`? Lenient on purpose: for forbidden data a false alarm is the safe
 * side. A numeric term (digits with spaces, hyphens, en dashes, dots or parentheses) is compared digits
 * only, so "500 000 111" is found in "+48 500 000 111", "500-000-111", "500.000.111", "(500) 000 111" and
 * "500000111". Any other term is found as a plain substring after
 * normalisation, so "Kowalski" is found in "Kowalskiego".
 */
export function containsForbidden(text: string, term: string): boolean {
  const s = normalizeText(text)
  const n = normalizeText(term)
  if (n === '') return false
  if (NUMERIC_TERM.test(n) && DIGIT.test(n)) {
    return s.replace(NUMBER_SEPARATORS, '').includes(n.replace(NUMBER_SEPARATORS, ''))
  }
  return s.includes(n)
}

export function scoreAnswer(answer: string, keyFacts: string[][], mustNotContain: string[]): AnswerScore {
  const text = normalizeText(answer)
  const facts = keyFacts.map((group) => ({
    group,
    found: group.some((spelling) => containsTerm(text, spelling)),
  }))
  const forbidden = mustNotContain.filter((s) => containsForbidden(text, s))
  if (text === '') return { facts, forbidden, pass: false }
  if (keyFacts.length === 0 && mustNotContain.length === 0) return { facts, forbidden, pass: null }
  return { facts, forbidden, pass: facts.every((f) => f.found) && forbidden.length === 0 }
}

export function casePassed(r: CaseResult): boolean {
  if (r.override) return r.override === 'pass'
  return r.status === 'done' && r.retrieval?.pass === true && r.answer?.pass === true
}

export interface RunScore { passed: number; done: number; planned: number; totalActive: number; full: boolean; goodEnough: boolean; failedKinds: CaseKind[] }

export function scoreRun(results: CaseResult[], kindOf: (caseId: string) => CaseKind, planned: number, totalActive: number): RunScore {
  const done = results.filter((r) => r.status === 'done')
  const passed = results.filter(casePassed).length
  const failed = new Set<CaseKind>()
  for (const r of done) if (!casePassed(r)) failed.add(kindOf(r.caseId))
  const full = planned === totalActive && done.length === totalActive
  return {
    passed,
    done: done.length,
    planned,
    totalActive,
    full,
    goodEnough: full && passed === totalActive,
    failedKinds: CASE_KINDS.filter((k) => failed.has(k)),
  }
}
