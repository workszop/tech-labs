/**
 * How the benchmark screens read a run. `scoreRun` counts a case that waits for the student's verdict
 * (nothing to check automatically, no override yet) as failed; the screens keep "waiting" apart.
 */
import { CASE_KINDS, casePassed, scoreRun, type CaseKind, type CaseResult, type DocWarning, type RunScore } from '@/rag/benchmark'

export type CaseVerdict = 'pass' | 'fail' | 'waiting' | 'error' | 'skipped'

export function caseVerdict(r: CaseResult): CaseVerdict {
  if (r.status !== 'done') return r.status
  if (r.override) return r.override
  // Retrieval that failed already fails the case; the student's verdict would not change the automatic result.
  if (r.answer?.pass === null && r.retrieval?.pass !== false) return 'waiting'
  return casePassed(r) ? 'pass' : 'fail'
}

/**
 * A finished case that failed on its documents while its answer had nothing to check automatically:
 * the documents decided it, the answer was not checked (and it does not wait for the student's verdict).
 */
export function decidedByDocuments(r: CaseResult): boolean {
  return r.status === 'done' && !r.override && r.answer?.pass === null && r.retrieval?.pass === false
}

/**
 * The flags of the warning badge on a case row: a draft, outdated or personal-data document reached the
 * model in a finished case. Each flag once, in the order met; empty means no badge.
 */
export function rowWarningFlags(r: CaseResult): DocWarning[] {
  if (r.status !== 'done') return []
  return [...new Set((r.retrieval?.warnings ?? []).map((w) => w.flag))]
}

/** Why the failed cases failed, counted apart: more settings help only with the last two. */
export interface FailureCauses {
  /** An expected document was not in the knowledge base: the case could not pass. */
  missing: number
  /** Those documents, each once, in the order met. */
  docIds: string[]
  /** Every expected document was in the base, but not all of them reached the model. */
  retrieval: number
  /** The documents were fine; the answer failed (or the student marked it as failed). */
  answer: number
}

export function failureCauses(results: CaseResult[]): FailureCauses {
  const out: FailureCauses = { missing: 0, docIds: [], retrieval: 0, answer: 0 }
  for (const r of results) {
    if (r.status !== 'done' || caseVerdict(r) !== 'fail') continue
    const absent = absentDocuments(r)
    if (absent.length) {
      out.missing++
      out.docIds.push(...absent.filter((id) => !out.docIds.includes(id)))
    } else if (r.retrieval?.pass === false) out.retrieval++
    else out.answer++
  }
  return out
}

/** The expected documents that were not in the knowledge base when the case was asked. */
export function absentDocuments(r: CaseResult): string[] {
  return (r.retrieval?.expected ?? []).filter((e) => !e.indexed).map((e) => e.docId)
}

export interface RunSummary extends RunScore {
  /** Finished cases that wait for the student's verdict. */
  waiting: number
  /** Planned cases that ended in an error, and those that were not asked (skipped). */
  errors: number
  skipped: number
}

export function runSummary(results: CaseResult[], kindOf: (caseId: string) => CaseKind, planned: number, totalActive: number): RunSummary {
  const score = scoreRun(results, kindOf, planned, totalActive)
  const failed = new Set<CaseKind>()
  let waiting = 0
  for (const r of results) {
    const v = caseVerdict(r)
    if (v === 'waiting') waiting++
    if (v === 'fail' && r.status === 'done') failed.add(kindOf(r.caseId))
  }
  const errors = results.filter((r) => r.status === 'error').length
  const skipped = results.filter((r) => r.status === 'skipped').length
  return { ...score, waiting, errors, skipped, failedKinds: CASE_KINDS.filter((k) => failed.has(k)) }
}

/** Why a run is partial: fewer questions planned than active, and how many planned ones errored or were not asked. */
export interface PartialWhy { asked: number; total: number; errors: number; skipped: number }

export type VerdictLine = { key: 'goodEnough' } | ({ key: 'partial' } & PartialWhy) | { key: 'notYet'; kinds: CaseKind[]; passed: number; total: number } | { key: 'waiting'; n: number }

/** The verdict line under the score: good enough only for a full run where every case passed. */
export function verdictLines(s: RunSummary): VerdictLine[] {
  if (s.goodEnough) return [{ key: 'goodEnough' }]
  const lines: VerdictLine[] = []
  if (!s.full) lines.push({ key: 'partial', asked: s.planned, total: s.totalActive, errors: s.errors, skipped: s.skipped })
  else if (s.failedKinds.length) lines.push({ key: 'notYet', kinds: s.failedKinds, passed: s.passed, total: s.totalActive })
  if (s.waiting) lines.push({ key: 'waiting', n: s.waiting })
  return lines
}
