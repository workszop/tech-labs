// The guided experiments of stage 8. Each one changes exactly one thing. What it changed is recorded,
// so that starting the next experiment first takes it back and experiments never pile up.
import { rng, shuffled } from '../rng'
import { DESIGNS, type Label, type LineSettings, type Mode, type Sample, type TrainConfig } from '../types'
import { injectNoise, isActive } from './dataset'

export const EXPERIMENT_IDS = ['few', 'imbalance', 'noise', 'lighting', 'packaging', 'epochs', 'threshold', 'speed', 'human'] as const
export type ExperimentId = (typeof EXPERIMENT_IDS)[number]

export interface Setup { samples: Sample[]; train: TrainConfig; line: LineSettings }
export interface ExperimentUndo { deselected: string[]; labels: { id: string; from: Label | null; to: Label | null }[]; train: Partial<TrainConfig>; line: Partial<LineSettings> }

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
    if (old.label !== x.label) undo.labels.push({ id: x.id, from: old.label, to: x.label })
  })
  if (id === 'noise' && !undo.labels.length) return null
  return { setup: { samples, train: { ...s.train, ...TRAIN[id] }, line: { ...s.line, ...LINE[id] } }, undo }
}

/** Takes back what the experiment changed. Labels the student has corrected since then stay corrected. */
export function undoExperiment(s: Setup, undo: ExperimentUndo | null): Setup {
  if (!undo) return s
  const off = new Set(undo.deselected), labels = new Map(undo.labels.map((l) => [l.id, l]))
  return {
    train: { ...s.train, ...undo.train }, line: { ...s.line, ...undo.line },
    samples: s.samples.map((x) => {
      const l = labels.get(x.id), relabel = !!l && x.label === l.to, reselect = off.has(x.id) && !x.selected
      return relabel || reselect ? { ...x, label: relabel ? l!.from : x.label, selected: reselect || x.selected } : x
    }),
  }
}
