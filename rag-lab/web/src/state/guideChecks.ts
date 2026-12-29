// When does a workshop step count as done? Each check looks for the chat answers that show the step's
// effect (for example the same question at top-k 3 and at top-k 5), not for a button press.
// Benchmark traces never count: only questions asked from the chat (state/chatRuns.ts).
import type { AppState, QueryRun } from './store'
import { chatRuns } from './chatRuns'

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
/** More context than the default: more fragments, or longer ones. */
const wide = (r: QueryRun) => r.topK >= 5 || size(r) >= 800

export type CheckedStep = 'sources' | 'refund' | 'outdated' | 'personal' | 'size' | 'label' | 'diagnose' | 'fixes' | 'threshold'

export const CHECKS: Record<CheckedStep, Check> = {
  sources: (s) => ragRuns(s).some((r) => has(r, DRAFT)),
  refund: (s, q) => asked(s, q.refund).some((r) => r.topK === 1 && size(r) <= 250 && has(r, DRAFT)),
  outdated: (s, q) => {
    const first = ragRuns(s).find((r) => has(r, DRAFT))
    if (!first) return false
    const later = (question: string) => asked(s, question).some((r) => r.createdAt > first.createdAt && !has(r, DRAFT) && has(r, CURRENT))
    return later(q.guiding) && later(q.refund)
  },
  personal: (s, q) => {
    const runs = asked(s, q.phone)
    const withReg = runs.find((r) => has(r, REGISTER))
    return !!withReg && runs.some((r) => r.createdAt > withReg.createdAt && !has(r, REGISTER))
  },
  size: (s, q) => {
    const runs = asked(s, q.guiding).filter((r) => has(r, CURRENT) && !has(r, DRAFT))
    return runs.some((r) => r.topK <= 3 && size(r) < 800) && runs.some(wide)
  },
  label: (s) => ragRuns(s).some((r) => r.index!.labels !== 'none'),
  diagnose: (s, q) => asked(s, q.batch).some((r) => has(r, BATCH_DOC)),
  fixes: (s, q) => {
    const runs = asked(s, q.batch).filter((r) => has(r, BATCH_DOC))
    return runs.some((r) => r.topK >= 8) && runs.some((r) => size(r) >= 800)
  },
  threshold: (s) => ragRuns(s).some((r) => r.threshold !== null),
}
