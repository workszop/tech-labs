// The guided experiments of stage 8. Each one changes exactly one thing. What it changed is recorded,
// so that starting the next experiment first takes it back and experiments never pile up.
import { rng, shuffled } from '../rng'
import { DESIGNS, type Label, type LineSettings, type Mode, type Run, type Sample, type TrainConfig } from '../types'
import type { StageId } from '../store'
import { injectNoise, isActive } from './dataset'
import { oldTest } from './reference'

export const EXPERIMENT_IDS = ['few', 'imbalance', 'noise', 'lighting', 'packaging', 'epochs', 'threshold', 'speed', 'human'] as const
export type ExperimentId = (typeof EXPERIMENT_IDS)[number]

export interface Setup { samples: Sample[]; train: TrainConfig; line: LineSettings }
export interface ExperimentUndo { deselected: string[]; labels: { id: string; from: Label | null; to: Label | null; /** It had been flipped before. */ flipped?: boolean }[]; train: Partial<TrainConfig>; line: Partial<LineSettings>; /** When it started. */ at?: number; /** An older experiment, without a record, may have left flipped labels. */ labelsLeft?: boolean }

const TRAIN: Partial<Record<ExperimentId, Partial<TrainConfig>>> = { few: { maxImages: 20 }, epochs: { epochs: 250, maxImages: 60 } }
const LINE: Partial<Record<ExperimentId, Partial<LineSettings>>> = { packaging: { designs: [...DESIGNS] }, speed: { speed: 600 }, human: { human: true } }

/** `n` defective images that cover as many defect types and sources as possible. */
function variedDefects(samples: Sample[], n: number, seed: number): Set<string> {
  const kinds = new Map<string, Sample[]>()
  const pool = samples.filter((s) => isActive(s) && s.selected && s.truth !== null && s.truth !== 'good' && !s.meta.lowQuality)
  // labelled pictures first: only they can be trained on
  for (const s of shuffled(pool, rng(seed)).sort((a, b) => Number(b.label !== null) - Number(a.label !== null))) {
    const l = kinds.get(s.truth!); if (l) l.push(s); else kinds.set(s.truth!, [s])
  }
  const out = new Set<string>(), lists = [...kinds.values()]
  while (out.size < n && lists.some((l) => l.length)) for (const l of lists) { const s = l.shift(); if (s && out.size < n) out.add(s.id) }
  return out
}

const pickOld = <T extends object>(all: T, changed: Partial<T> = {}): Partial<T> => Object.fromEntries(Object.keys(changed).map((k) => [k, all[k as keyof T]])) as Partial<T>

/** null = there is nothing to change yet (the label experiment before any labelling). */
export function applyExperiment(id: ExperimentId, s: Setup, mode: Mode, seed: number): { setup: Setup; undo: ExperimentUndo } | null {
  let samples = s.samples
  const keep = (f: (x: Sample) => boolean) => samples.map((x) => (isActive(x) && x.selected && !f(x) ? { ...x, selected: false } : x))
  if (id === 'noise') samples = injectNoise(samples, 0.3, seed, mode)
  if (id === 'lighting') samples = keep((x) => x.meta.lighting === 'normal')
  if (id === 'imbalance') { const few = variedDefects(samples, 6, 11); samples = keep((x) => x.truth === 'good' || few.has(x.id)) }
  const undo: ExperimentUndo = { deselected: [], labels: [], train: pickOld(s.train, TRAIN[id]), line: pickOld(s.line, LINE[id]) }
  samples.forEach((x, i) => {
    const old = s.samples[i]
    if (old.selected && !x.selected) undo.deselected.push(x.id)
    if (old.label !== x.label) undo.labels.push({ id: x.id, from: old.label, to: x.label, ...(old.flipped && { flipped: true }) })
  })
  if (id === 'noise' && !undo.labels.length) return null
  return { setup: { samples, train: { ...s.train, ...TRAIN[id] }, line: { ...s.line, ...LINE[id] } }, undo }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
/** The old values of the settings that still are as the experiment set them. What the student has changed since then is theirs. */
const untouched = <T extends object>(now: T, old: Partial<T>, set: Partial<T> = {}): Partial<T> => Object.fromEntries(Object.entries(old).filter(([k]) => same(now[k as keyof T], set[k as keyof T]))) as Partial<T>

/** For experiments started before the lab recorded them: every setting that has a value some experiment sets goes back to the standard. */
export function dropExperimentValues<T extends TrainConfig | LineSettings>(now: T, standard: T): T {
  const sets = [...Object.values(TRAIN), ...Object.values(LINE)] as Partial<T>[]
  const back = Object.keys(now).filter((k) => sets.some((e) => k in e && same(e[k as keyof T], now[k as keyof T])))
  return { ...now, ...Object.fromEntries(back.map((k) => [k, standard[k as keyof T]])) }
}

/** Takes back what the experiment changed. Labels and settings the student has changed since then stay. */
export function undoExperiment(id: ExperimentId | null, s: Setup, undo: ExperimentUndo | null): Setup {
  if (!undo || !id) return s
  const off = new Set(undo.deselected), labels = new Map(undo.labels.map((l) => [l.id, l]))
  return {
    train: { ...s.train, ...untouched(s.train, undo.train, TRAIN[id]) }, line: { ...s.line, ...untouched(s.line, undo.line, LINE[id]) },
    samples: s.samples.map((x) => {
      const l = labels.get(x.id), relabel = !!l && x.label === l.to, reselect = off.has(x.id) && !x.selected
      return relabel || reselect ? { ...x, ...(relabel && { label: l!.from, flipped: l!.flipped }), selected: reselect || x.selected } : x
    }),
  }
}

/** The stages where the effect shows, in order of visit. */
const ROUTE: Record<ExperimentId, StageId[]> = { few: [5], imbalance: [5], noise: [5], lighting: [5], packaging: [5, 6], epochs: [4], threshold: [5, 7], speed: [6], human: [6, 7] }
const RETRAIN: readonly ExperimentId[] = ['few', 'imbalance', 'noise', 'lighting', 'epochs']

/** What the student does now, and the stage to go to (null = already there). `trained`: a model was trained in this experiment. */
export function nextStep(id: ExperimentId, stage: StageId, s: { trained: boolean; model: boolean; labelled: boolean }): { step: 'label' | 'train' | 'observe'; go: StageId | null } {
  if (RETRAIN.includes(id) ? !s.trained : !s.model) return s.labelled ? { step: 'train', go: stage === 4 ? null : 4 } : { step: 'label', go: stage === 3 ? null : 3 }
  const route = ROUTE[id]
  return { step: 'observe', go: route[route.indexOf(stage) + 1] ?? null }
}

const COMPARE = { few: 'accuracy', imbalance: 'recall', noise: 'accuracy', lighting: 'lighting' } as const
/** The number of the last normal model to compare with. null = this experiment is not about comparing two models. */
export function baselineOf(id: ExperimentId, runs: Run[], mode: Mode) {
  if (!(id in COMPARE)) return null
  const metric = COMPARE[id as keyof typeof COMPARE], normal = runs.filter((x) => !x.experiment && x.mode === mode && x.test)
  const r = (metric === 'lighting' ? normal : normal.filter((x) => !oldTest(x))).at(-1)
  // only models tested before the reference was corrected: there is one, but it cannot be compared with
  if (!r && normal.length) return { metric, name: normal.at(-1)!.name, value: undefined, old: true }
  return { metric, name: r?.name ?? '', value: metric === 'lighting' ? r?.stress?.lighting?.accuracy : r?.test?.[metric] }
}
