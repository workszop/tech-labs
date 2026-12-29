// When does a workshop step count as done? Each check looks for the chat answers that show the step's
// effect (for example the same question at top-k 3 and at top-k 5), not for a button press.
// A step with several attempts is done when every attempt is; a finished attempt stays finished.
// Benchmark traces never count: only questions asked from the chat (state/chatRuns.ts).
import type { AppState, QueryRun } from './store'
import { fullRunSettings } from './benchmark'
import { chatRuns } from './chatRuns'
import { GUIDE_SPLITS, tryKey, type GuideStepId } from './guideIds'

export const DRAFT = 'proces-04-v6' // the unapproved draft that competes with the procedure in force
export const CURRENT = 'proces-04'
export const REGISTER = 'rejestr-reklamacji'
export const BATCH_DOC = 'proces-06'

export interface GuideQuestions {
  guiding: string
  refund: string
  phone: string
  batch: string
}

type Check = (s: AppState, q: GuideQuestions) => boolean

export const ragRuns = (s: AppState): QueryRun[] =>
  chatRuns(s.runs)
    .filter((r) => r.ragEnabled && r.generate.status === 'completed' && !!r.index)
    .sort((a, b) => a.createdAt - b.createdAt)

const has = (r: QueryRun, doc: string) => r.index!.docIds.includes(doc)
const size = (r: QueryRun) => r.index!.chunkSize ?? 400
const asked = (s: AppState, question: string) => ragRuns(s).filter((r) => r.question === question)

/** Long fragments of the size step, in the current language. */
const long = (s: AppState) => GUIDE_SPLITS[s.settings.lang].long.chunkSize

const labelled = (r: QueryRun) => r.index!.labels !== 'none'

/**
 * An attempt shows one change against the defaults, so an answer made under another step's change does not count
 * for it: a label (step "label") or a threshold (the extra) is not the plain "top-k 3".
 */
const plain = (r: QueryRun) => r.threshold === null && !labelled(r)
/** The question on the procedure in force, without the draft. */
const clean = (s: AppState, question: string) => asked(s, question).filter((r) => has(r, CURRENT) && !has(r, DRAFT) && plain(r))
const phone = (s: AppState, q: GuideQuestions) => asked(s, q.phone).filter((r) => r.threshold === null)
const batch = (s: AppState, q: GuideQuestions) => asked(s, q.batch).filter((r) => has(r, BATCH_DOC) && r.threshold === null)

/** The attempts of each step that has several, in the order the guide offers them. */
export const TRY_CHECKS: Partial<Record<GuideStepId, Check[]>> = {
  outdated: [(s, q) => clean(s, q.guiding).length > 0, (s, q) => clean(s, q.refund).length > 0],
  personal: [(s, q) => phone(s, q).some((r) => has(r, REGISTER)), (s, q) => phone(s, q).some((r) => !has(r, REGISTER))],
  size: [
    (s, q) => clean(s, q.guiding).some((r) => r.topK <= 3 && size(r) < long(s)),
    (s, q) => clean(s, q.guiding).some((r) => r.topK >= 5 && size(r) < long(s)),
    (s, q) => clean(s, q.guiding).some((r) => size(r) >= long(s)),
  ],
  fixes: [
    (s, q) => batch(s, q).some((r) => r.topK >= 8 && size(r) < 800 && !labelled(r)),
    (s, q) => batch(s, q).some((r) => size(r) >= 800 && !labelled(r)),
    (s, q) => batch(s, q).some(labelled),
  ],
  // Two full runs with different settings: there is something to compare. Read from the runs only (they are stored).
  tests: [(s) => fullRunSettings(s.bench.runs, s).length > 0, (s) => fullRunSettings(s.bench.runs, s).length > 1],
}

/** Which attempts of a step are finished, now or earlier; empty for a step without attempts. */
export function triesDone(s: AppState, q: GuideQuestions, id: GuideStepId): boolean[] {
  return (TRY_CHECKS[id] ?? []).map((check, k) => s.ui.guideTries.includes(tryKey(id, k)) || check(s, q))
}
const allTries = (id: GuideStepId): Check => (s, q) => triesDone(s, q, id).every(Boolean)

export type CheckedStep = 'sources' | 'refund' | 'outdated' | 'personal' | 'size' | 'label' | 'diagnose' | 'fixes' | 'tests' | 'threshold'

export const CHECKS: Record<CheckedStep, Check> = {
  sources: (s) => ragRuns(s).some((r) => has(r, DRAFT)),
  refund: (s, q) => asked(s, q.refund).some((r) => r.topK === 1 && size(r) <= 250 && has(r, DRAFT)),
  outdated: allTries('outdated'),
  personal: allTries('personal'),
  size: allTries('size'),
  label: (s) => ragRuns(s).some(labelled),
  diagnose: (s, q) => asked(s, q.batch).some((r) => has(r, BATCH_DOC)),
  fixes: allTries('fixes'),
  tests: allTries('tests'),
  threshold: (s) => ragRuns(s).some((r) => r.threshold !== null),
}
