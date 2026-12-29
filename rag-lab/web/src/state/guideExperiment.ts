/**
 * One guide experiment without its screen: set the decisions, tick or untick documents and rebuild the base
 * (only what changed is embedded again). The caller (features/Guide.tsx) asks the step's question when this
 * says the knowledge base is ready for it.
 */
import { getCorpus } from '@/data/corpus'
import { benchmarkRunning, buildIndex, currentBuildPlan, toggleSelect } from './actions'
import { answerModePatch } from './answerMode'
import { chatBusy } from './chatRuns'
import { CURRENT, DRAFT, REGISTER, type GuideQuestions } from './guideChecks'
import { GUIDE_SPLITS, type GuideStepId } from './guideIds'
import { goTo } from './nav'
import { isStale } from './membership'
import { getState, setSettings, type AppState, type Settings } from './store'

export interface Experiment {
  settings?: Partial<Settings>
  add?: string[]
  remove?: string[]
  ask: string
}

/**
 * What every experiment starts from: the default split, top-k 3, no threshold, no label, answers with documents.
 * All of it is set each time: a threshold, a label or "without documents" left from an extra or from the team's
 * own test would change the answer the step describes, or keep the step from counting it.
 */
const DEFAULTS: Partial<Settings> = { chunkSize: 400, overlap: 60, topK: 3, threshold: null, labelSection: false, labelMeta: false, ...answerModePatch('with') }
const quality = () => getCorpus().documents.filter((d) => d.folder === 'quality').map((d) => d.id)
/** These documents and nothing else: where one more document in the base could push the fragment the step is about in or out. */
const only = (...ids: string[]) => ({ add: ids, remove: getCorpus().documents.map((d) => d.id).filter((id) => !ids.includes(id)) })
/** The defaults with the split of the complaint-procedure steps in the current language. */
const base = (): Partial<Settings> => ({ ...DEFAULTS, ...splits().base })
const splits = () => GUIDE_SPLITS[getState().settings.lang]

/** The experiment behind each step's button; `k` is the attempt, from 0. Each one names every document its answer needs, so it works on an empty base too. */
export const EXPERIMENTS: Partial<Record<GuideStepId, (q: GuideQuestions, k: number) => Experiment>> = {
  // Small fragments and one fragment in the context: the draft's paragraph with 300 zł wins.
  refund: (q) => ({ settings: { ...DEFAULTS, ...splits().one, topK: 1 }, add: [DRAFT, CURRENT], ask: q.refund }),
  // Untick the draft, rebuild, ask the guiding question, then the refund one.
  outdated: (q, k) => ({ settings: base(), add: [CURRENT], remove: [DRAFT], ask: k === 0 ? q.guiding : q.refund }),
  // First the phone question with the register in the base, then the same question without it.
  personal: (q, k) => ({ settings: base(), ...(k === 0 ? { add: [CURRENT, REGISTER] } : { add: [CURRENT], remove: [REGISTER] }), ask: q.phone }),
  // Top-k 3 (already answered when step "outdated" asked it), then top-k 5, then fragments twice as long at top-k 3.
  size: (q, k) => ({ settings: [base(), { ...base(), topK: 5 }, { ...DEFAULTS, ...splits().long }][k], ...only(CURRENT), ask: q.guiding }),
  // The section heading only: with version, date and status added the ranking changes again.
  label: (q) => ({ settings: { ...base(), labelSection: true }, ...only(CURRENT), ask: q.guiding }),
  // The Quality folder joins the base; the default settings, so the failure is the team's to diagnose.
  diagnose: (q) => ({ settings: DEFAULTS, ...only(CURRENT, ...quality()), ask: q.batch }),
  // Top-k 8, then fragments of 800, then the section label (which brings the change history instead of the rule).
  fixes: (q, k) => ({ settings: [{ ...DEFAULTS, topK: 8 }, { ...DEFAULTS, chunkSize: 800, overlap: 100 }, { ...DEFAULTS, labelSection: true }][k], ...only(CURRENT, ...quality()), ask: q.batch }),
  // Threshold 0.6: no fragment of the refund rule is similar enough, so nothing reaches the model.
  threshold: (q) => ({ settings: { ...DEFAULTS, threshold: 0.6 }, add: [CURRENT], remove: [DRAFT], ask: q.refund }),
}

/** Why an experiment cannot start now: it would rebuild the base under a benchmark, a build or an answer, or has no code to pay with. */
export type ExperimentBlock = 'no-code' | 'benchmark' | 'busy' | null
export function experimentBlock(s: AppState): ExperimentBlock {
  if (s.auth.status !== 'active') return 'no-code'
  if (benchmarkRunning(s)) return 'benchmark'
  return s.job?.status === 'running' || chatBusy(s.runs) ? 'busy' : null
}

/** A build has a moment before its job shows in the store (hashes, token counts): a second click must not slip in. */
let preparing = false

/** True when the base matches the experiment's decisions; false when it could not start, failed, or was cancelled or reset. */
export async function prepareExperiment(e: Omit<Experiment, 'ask'>): Promise<boolean> {
  if (preparing || experimentBlock(getState())) return false
  preparing = true
  try {
    if (e.settings) setSettings(e.settings)
    if (e.remove?.length) toggleSelect(e.remove, false)
    if (e.add?.length) toggleSelect(e.add, true)
    await buildIndex()
  } finally {
    preparing = false
  }
  // Judged by the base itself, not by the last job: an old cancelled build says nothing about this one.
  const s = getState()
  return s.index.chunks.length > 0 && !isStale(currentBuildPlan(s))
}

/** The benchmark's "add the missing documents": tick them, build, then back to the benchmark. A build that fails stays on screen. */
export async function addDocumentsForBenchmark(docIds: string[]): Promise<void> {
  if ((await prepareExperiment({ add: docIds })) && getState().ui.part === 'vectors') goTo('benchmark')
}
