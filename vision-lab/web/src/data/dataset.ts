// Dataset logic without any browser or TensorFlow dependency (unit-tested).
import { CLASSES, type Label, type Mode, type Sample } from '../types'
import { rng, shuffled } from '../rng'

export const classesFor = (mode: Mode): Label[] => (mode === 'basic' ? ['good', 'defect'] : [...CLASSES])

/** Output index of a label in the given mode, or null when the label is not specific enough. */
export function classIndex(label: Label | null, mode: Mode): number | null {
  if (label === null) return null
  if (mode === 'basic') return label === 'good' ? 0 : 1
  if (label === 'defect') return null
  return CLASSES.indexOf(label)
}

export const isActive = (s: Sample) => s.pool === 'dev' && !s.removed
/** Goes into training or validation: selected, not removed, labelled precisely enough for the mode. */
export const isUsable = (s: Sample, mode: Mode) => isActive(s) && s.selected && classIndex(s.label, mode) !== null

/** The label disagrees with the reference (at the granularity of the mode). */
export function isWrong(s: Sample, mode: Mode): boolean {
  if (s.label === null || s.truth === null) return false
  return mode === 'basic' ? (s.label === 'good') !== (s.truth === 'good') : s.label !== 'defect' && s.label !== s.truth
}

/** The most frequent class of a group (views of one tin can carry different labels); ties go to the lower index. */
function groupClass<T>(members: T[], classOf: (s: T) => number): number {
  const n = new Map<number, number>()
  for (const m of members) n.set(classOf(m), (n.get(classOf(m)) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]
}

/**
 * Splits into training and validation by *group* (one physical tin or one synthetic scene),
 * stratified by class, so two pictures of the same tin never land on both sides.
 * Every class that has images keeps at least one group in training.
 */
export function splitByGroup<T extends { group: string }>(items: T[], valSplit: number, seed: number, classOf: (s: T) => number): { train: T[]; val: T[] } {
  const groups = new Map<string, T[]>()
  for (const s of items) { const g = groups.get(s.group); if (g) g.push(s); else groups.set(s.group, [s]) }
  const byClass = new Map<number, string[]>()
  for (const [id, members] of groups) { const c = groupClass(members, classOf); const l = byClass.get(c); if (l) l.push(id); else byClass.set(c, [id]) }
  const r = rng(seed), valGroups = new Set<string>()
  for (const c of [...byClass.keys()].sort((a, b) => a - b)) {
    const ids = shuffled(byClass.get(c)!.sort(), r)
    let n = Math.round(ids.length * valSplit)
    if (valSplit > 0 && n === 0 && ids.length >= 2) n = 1
    if (n >= ids.length) n = ids.length - 1
    ids.slice(0, Math.max(0, n)).forEach((id) => valGroups.add(id))
  }
  // a class that exists only as the minority label inside mixed groups may have gone to validation entirely
  const inTrain = new Set(items.filter((s) => !valGroups.has(s.group)).map(classOf))
  for (const s of items) if (!inTrain.has(classOf(s))) { valGroups.delete(s.group); groups.get(s.group)!.forEach((m) => inTrain.add(classOf(m))) }
  const train: T[] = [], val: T[] = []
  for (const s of items) (valGroups.has(s.group) ? val : train).push(s)
  return { train, val }
}

/**
 * At most `max` items, keeping the class proportions (and one item of every class when `max` allows it).
 * It may keep only some views of a tin. That is safe: the validation split runs afterwards and keeps
 * whatever is left of a tin on one side.
 */
export function limitImages<T>(items: T[], max: number, seed: number, classOf: (s: T) => number): T[] {
  if (max <= 0 || items.length <= max) return items
  const byClass = new Map<number, T[]>()
  for (const s of items) { const c = classOf(s); const l = byClass.get(c); if (l) l.push(s); else byClass.set(c, [s]) }
  const r = rng(seed)
  const parts = [...byClass.keys()].sort((a, b) => a - b).map((c) => {
    const l = shuffled(byClass.get(c)!, r)
    return { l, n: Math.max(1, Math.round((l.length / items.length) * max)) }
  })
  // rounding and the "at least one" rule can exceed the limit: take the surplus from the largest classes
  for (let extra = parts.reduce((a, p) => a + p.n, 0) - max; extra > 0; extra--) parts.reduce((a, b) => (b.n > a.n ? b : a)).n--
  return parts.flatMap((p) => p.l.slice(0, p.n))
}

/** Flips the labels of a random share of the images used for training: good becomes defective and the other way round. */
export function injectNoise(samples: Sample[], fraction: number, seed: number, mode: Mode): Sample[] {
  const r = rng(seed)
  const candidates = shuffled(samples.filter((s) => isUsable(s, mode) && s.truth !== null && !isWrong(s, mode)), r)
  const flip = new Set(candidates.slice(0, Math.round(candidates.length * fraction)).map((s) => s.id))
  const defects = CLASSES.slice(1)
  return samples.map((s) => {
    if (!flip.has(s.id)) return s
    const label: Label = s.label === 'good' ? (mode === 'basic' ? 'defect' : r.pick(defects)) : 'good'
    return { ...s, label, flipped: true }
  })
}

/** The student's own answers, the only ones worth comparing with the notes of the quality team. */
export const isOwn = (s: Sample) => s.label !== null && s.by === 'own' && !s.flipped

export function countBy<T>(items: T[], key: (s: T) => string | null): Record<string, number> {
  const out: Record<string, number> = {}
  for (const s of items) { const k = key(s); if (k !== null) out[k] = (out[k] ?? 0) + 1 }
  return out
}

/** Largest class divided by the smallest class among the classes that have images. */
export function imbalance(counts: Record<string, number>): number {
  const v = Object.values(counts).filter((n) => n > 0)
  return v.length < 2 ? 1 : Math.max(...v) / Math.min(...v)
}
