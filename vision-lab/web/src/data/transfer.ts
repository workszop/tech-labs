// Files that leave and enter the lab: the dataset (JSON) and the results of the training runs (JSON, CSV).
import { BACKGROUNDS, CLASSES, DESIGNS, LIGHTINGS, STRESS_KINDS, type Label, type LabelBy, type ManualResult, type Mode, type Run, type Sample, type SampleMeta, type Source } from '../types'
import { oldCount, oldTest } from './reference'

const KIND = 'rybex-vision-dataset'
interface Decision { label: Label | null; by?: LabelBy; flipped?: boolean; selected: boolean; removed: boolean }
type Embedded = Omit<Sample, 'blob' | 'url'> & { data: string }

/** `known`: pictures every copy of the lab has. For them the file stores only the student's decisions. */
export function datasetFile(mode: Mode, known: Sample[], images: Embedded[]): string {
  const photos = known.map((s) => ({ id: s.id, label: s.label, by: s.by, flipped: s.flipped, selected: s.selected, removed: s.removed }))
  return JSON.stringify({ kind: KIND, version: 2, mode, photos, images })
}

type Obj = Record<string, unknown>
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)
const isId = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 200
const oneOf = <T extends string>(list: readonly T[], x: unknown): x is T => list.includes(x as T)
const LABELS: readonly Label[] = [...CLASSES, 'defect']
const isLabel = (x: unknown): x is Label | null => x === null || oneOf(LABELS, x)
const decision = (p: Obj): Decision => ({ label: p.label as Label | null, by: oneOf<LabelBy>(['own', 'notes'], p.by) ? p.by : undefined, flipped: p.flipped === true || undefined, selected: p.selected !== false, removed: p.removed === true })

function cleanMeta(m: unknown): SampleMeta {
  if (!isObj(m)) return {}
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined)
  return {
    lighting: oneOf(LIGHTINGS, m.lighting) ? m.lighting : undefined, background: oneOf(BACKGROUNDS, m.background) ? m.background : undefined,
    design: oneOf([...DESIGNS, 'photo_red'] as const, m.design) ? m.design : undefined,
    elevation: num(m.elevation), yaw: num(m.yaw), severity: num(m.severity), lowQuality: m.lowQuality === true || undefined,
  }
}

export interface ParsedDataset { decisions: Map<string, Decision>; images: { sample: Sample; data: string }[]; skipped: number }

/**
 * Reads a dataset file (versions 1 and 2). Entries that do not fit are skipped and counted.
 * Nothing can enter or replace the held-out sets: training on them would make the test meaningless.
 */
export function parseDataset(text: string, existing: Sample[]): ParsedDataset {
  const j: unknown = JSON.parse(text)
  if (!isObj(j) || j.kind !== KIND) throw new Error('not a dataset file')
  const held = existing.filter((s) => s.pool !== 'dev'), heldIds = new Set(held.map((s) => s.id)), heldGroups = new Set(held.map((s) => s.group))
  const dev = new Set(existing.filter((s) => s.pool === 'dev').map((s) => s.id))
  const out: ParsedDataset = { decisions: new Map(), images: [], skipped: 0 }
  for (const p of Array.isArray(j.photos) ? j.photos : []) {
    if (isObj(p) && isId(p.id) && isLabel(p.label) && dev.has(p.id)) out.decisions.set(p.id, decision(p)); else out.skipped++
  }
  const seen = new Set<string>()
  for (const im of Array.isArray(j.images) ? j.images : []) {
    const ok = isObj(im) && isId(im.id) && isId(im.group) && im.pool === 'dev' && !seen.has(im.id) && !heldIds.has(im.id) && !heldGroups.has(im.group)
      && isLabel(im.label) && (im.truth === null || oneOf(CLASSES, im.truth)) && oneOf<Source>(['photo', 'synthetic', 'upload', 'line'], im.source)
      && typeof im.data === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(im.data)
    if (!ok) { out.skipped++; continue }
    seen.add(im.id as string)
    out.images.push({
      data: im.data as string,
      sample: { id: im.id as string, source: im.source as Source, pool: 'dev', group: im.group as string, truth: im.truth as Sample['truth'], ...decision(im), meta: cleanMeta(im.meta), addedAt: typeof im.addedAt === 'number' ? im.addedAt : 0 },
    })
  }
  return out
}

/** One CSV cell (RFC 4180). Text a spreadsheet would run as a formula gets a leading apostrophe. */
export function csvCell(v: string | number | boolean | undefined): string {
  if (typeof v !== 'string') return v === undefined || Number.isNaN(v) ? '' : String(v)
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function runsCsv(runs: Run[]): string {
  const f = (n?: number) => (n === undefined || !Number.isFinite(n) ? undefined : Number(n.toFixed(4)))
  const cols: [string, (r: Run) => string | number | boolean | undefined][] = [
    ['name', (r) => r.name], ['experiment', (r) => r.experiment], ['mode', (r) => r.mode], ['train_images', (r) => r.data.train], ['val_images', (r) => r.data.val],
    ['wrong_labels', (r) => r.data.wrongLabels], ['wrong_labels_reference', (r) => (oldCount(r) ? 'before correction' : 'current')], ['epochs', (r) => r.history.acc.length], ['learning_rate', (r) => r.config.learningRate], ['batch_size', (r) => r.config.batchSize],
    ['augmentation', (r) => r.config.augment], ['balance_classes', (r) => r.config.balance], ['train_acc', (r) => f(r.history.acc.at(-1))], ['val_acc', (r) => f(r.history.valAcc.at(-1))],
    ['seconds', (r) => Number(r.seconds.toFixed(1))], ['threshold', (r) => r.threshold], ['test_reference', (r) => (!r.test ? undefined : oldTest(r) ? 'before correction' : 'current')], ['test_accuracy', (r) => f(r.test?.accuracy)], ['test_precision', (r) => f(r.test?.precision)],
    ['test_recall', (r) => f(r.test?.recall)], ['test_f1', (r) => f(r.test?.f1)], ['false_acceptance_rate', (r) => f(r.test?.far)], ['false_rejection_rate', (r) => f(r.test?.frr)],
    ...STRESS_KINDS.map((k): [string, (r: Run) => number | undefined] => [`stress_${k}_accuracy`, (r) => f(r.stress?.[k]?.accuracy)]),
  ]
  return [cols.map((c) => c[0]), ...runs.map((r) => cols.map((c) => c[1](r)))].map((row) => row.map(csvCell).join(',')).join('\r\n')
}
export const runsJson = (runs: Run[], manualInspection: ManualResult | null) =>
  JSON.stringify({ kind: 'rybex-vision-experiments', exportedAt: new Date().toISOString(), manualInspection, runs }, null, 2)
