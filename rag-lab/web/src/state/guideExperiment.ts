/**
 * One guide experiment without its screen: set the decisions, tick or untick documents and rebuild the base
 * (only what changed is embedded again). The caller (features/Guide.tsx) asks the step's question when this
 * says the knowledge base is ready for it.
 */
import { benchmarkRunning, buildIndex, currentBuildPlan, toggleSelect } from './actions'
import { chatBusy } from './chatRuns'
import { isStale } from './membership'
import { getState, setSettings, type AppState, type Settings } from './store'

export interface Experiment {
  settings?: Partial<Settings>
  add?: string[]
  remove?: string[]
  ask: string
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
export async function prepareExperiment(e: Experiment): Promise<boolean> {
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
