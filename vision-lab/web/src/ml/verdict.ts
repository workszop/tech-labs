// What a test result means and what to do about it. No text and no TensorFlow here: every branch is unit-tested.
import type { EvalSummary, Run, TrainConfig } from '../types'

/** What always giving the same answer would score: the share of the most frequent one. */
export function guessLevel(answers: string[]): number {
  const n = new Map<string, number>()
  for (const a of answers) n.set(a, (n.get(a) ?? 0) + 1)
  return answers.length ? Math.max(...n.values()) / answers.length : 0
}
/** At most a fifth of the way from guessing to a perfect score. */
export const nearGuess = (accuracy: number, guess: number) => guess < 1 && (accuracy - guess) / (1 - guess) < 0.2

export type Finding = 'acceptsAll' | 'rejectsAll' | 'noBetter' | 'guessing' | 'missesDefects' | 'wastesGood' | 'namesPoorly' | 'good'
/** 0 = fine, 1 = works with a clear weakness, 2 = useless. */
export const SEVERITY: Record<Finding, 0 | 1 | 2> = { acceptsAll: 2, rejectsAll: 2, noBetter: 2, guessing: 2, missesDefects: 1, wastesGood: 1, namesPoorly: 1, good: 0 }
const TOLERATED = 0.2

export function findingOf(s: EvalSummary, guess: number, classGuess: number): Finding {
  if (s.tp + s.fp === 0) return 'acceptsAll'
  if (s.tn + s.fn === 0) return 'rejectsAll'
  if (s.accuracy <= guess) return 'noBetter'
  if (nearGuess(s.accuracy, guess)) return 'guessing'
  if (Math.max(s.far, s.frr) > TOLERATED) return s.far >= s.frr ? 'missesDefects' : 'wastesGood'
  if (s.classAccuracy !== undefined && nearGuess(s.classAccuracy, classGuess)) return 'namesPoorly'
  return 'good'
}

const SPLIT_GAP = 0.2, SPLIT_MIN = 3
/** Good tins thrown away, by the kind of picture. null when photos and generated images fare about the same. */
export function rejectSplit(rows: { photo: boolean; rejected: boolean }[]) {
  const of = (photo: boolean) => { const l = rows.filter((r) => r.photo === photo); return { rejected: l.filter((r) => r.rejected).length, good: l.length } }
  const photo = of(true), generated = of(false)
  if (!photo.good || !generated.good) return null
  const gap = generated.rejected / generated.good - photo.rejected / photo.good
  return Math.abs(gap) >= SPLIT_GAP && Math.max(photo.rejected, generated.rejected) >= SPLIT_MIN ? { photo, generated, worse: gap > 0 ? 'generated' as const : 'photo' as const } : null
}

export type Advice = 'line' | 'threshold' | 'thresholdTest' | 'conditions' | 'fixLabels' | 'limit' | 'label' | 'collect' | 'epochs' | 'settings'
/** The stage each piece of advice leads to; the threshold is on the same page as the verdict. */
export const ADVICE_STAGE = { line: 6, threshold: null, thresholdTest: null, conditions: 2, fixLabels: 3, limit: 4, label: 3, collect: 2, epochs: 4, settings: 4 } as const satisfies Record<Advice, number | null>

export interface Evidence {
  /** The same images judged at the default threshold. */
  atDefault: Finding
  /** The findings for the test set, now and at the default threshold, when another set is shown. */
  test?: { now: Finding; atDefault: Finding }
  /** The training run of the model; imported models have none. */
  run?: Pick<Run, 'config' | 'data' | 'history'>
  /** Selected pictures that still wait for a label. */
  unlabelled: number
  /** The settings a new lab starts with. */
  standard: Pick<TrainConfig, 'epochs' | 'learningRate'>
}
const ENOUGH_IMAGES = 100, ENOUGH_OF_A_KIND = 15

/** The most likely cause first. */
export function adviceFor(finding: Finding, { atDefault, test, run, unlabelled, standard }: Evidence): Advice {
  if (finding === 'good' && (test?.now ?? 'good') === 'good') return 'line'
  if (SEVERITY[atDefault] < SEVERITY[finding]) return 'threshold'
  if (test && SEVERITY[test.atDefault] < SEVERITY[test.now]) return 'thresholdTest'
  if (test?.now === 'good') return 'conditions'
  if (!run) return 'collect'
  const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)
  const used = sum(run.data.sources), good = run.data.perClass.good ?? 0, defective = sum(run.data.perClass) - good
  if (used < ENOUGH_IMAGES && run.config.maxImages > 0 && used >= run.config.maxImages) return 'limit'
  // correcting a handful of labels would still leave a handful of examples
  if (used < ENOUGH_IMAGES && unlabelled > 0) return 'label'
  if (run.data.wrongLabels > used * 0.1) return 'fixLabels'
  if (used < ENOUGH_IMAGES || Math.min(good, defective) < ENOUGH_OF_A_KIND) return unlabelled > 0 ? 'label' : 'collect'
  if ((run.history.acc.at(-1) ?? 1) >= 0.85) return 'collect'
  return run.config.epochs < standard.epochs || run.config.learningRate !== standard.learningRate ? 'settings' : 'epochs'
}
