// The quality team's reference for the photos, and what was corrected in it.
import type { ManualResult, Run, Sample } from '../types'

/** 2 = five dented tins that used to be recorded as good are dents. Results on photos carry the version they were judged with. */
export const REFERENCE = 2
export const CORRECTED: ReadonlySet<string> = new Set(['red-test_016', 'red-test_040', 'red-train_007', 'red-val_011', 'red-val_045'])

/**
 * Pictures stored by an earlier version get the corrected reference. Labels of training pictures stay, copied ones too:
 * the lab did not record where they came from, and the label audit now shows them as disagreements.
 */
export function correctReference(samples: Sample[]): Sample[] {
  if (!samples.some((s) => CORRECTED.has(s.id) && s.truth === 'good')) return samples
  return samples.map((s) => (CORRECTED.has(s.id) && s.truth === 'good' ? { ...s, truth: 'dent', label: s.pool === 'dev' ? s.label : 'dent' } : s))
}
/** Tested before the correction, so against other answers: not comparable with newer results. The stress sets hold no photos. */
export const oldTest = (r: Pick<Run, 'test' | 'reference'>) => !!r.test && r.reference !== REFERENCE
/** Its wrong answers were counted against the old notes. Testing the model again does not change that. */
export const oldCount = (r: Pick<Run, 'data'>) => r.data.reference !== REFERENCE
/** A manual inspection in which rejecting a dented tin may have counted as a mistake. */
export const oldManual = (m: ManualResult) => m.reference !== REFERENCE && (!m.ids || m.ids.some((id) => CORRECTED.has(id)))
