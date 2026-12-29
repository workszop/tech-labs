// A lab stored before five photos got their corrected reference: start-up from a real (fake-indexeddb) database.
import 'fake-indexeddb/auto'
import { expect, it, vi } from 'vitest'
import type { Classifier } from './ml/classifier'
import type { Sample } from './types'
import { dbAll, dbGet, dbPut, dbPutMany } from './db'
import { CORRECTED, REFERENCE, oldCount, oldManual, oldTest } from './data/reference'
import { summarize } from './ml/metrics'
import { run, sample } from './testutil'

const model = { model: { dispose: vi.fn() } as unknown as Classifier['model'], mode: 'basic', classes: ['good', 'defect'], runId: 'b', name: 'b', weights: [], generation: 0 } as Classifier
vi.mock('./ml/load', () => ({ loadEngine: async () => ({
  onBackendFallback: () => undefined, initBackend: async () => 'cpu', loadClassifier: async () => model,
  featuresFor: async (items: { id: string }[]) => new Map(items.map((s) => [s.id, new Float32Array(1)])), predict: async (_c: unknown, f: unknown[]) => f.map(() => [0.2, 0.8]),
}) }))

it('corrects the reference, keeps the work, and marks results judged with the old one', async () => {
  const photo = (id: string, extra: Partial<Sample> = {}) => sample(id, 'good', 'good', { source: 'photo', url: 'x', ...extra })
  const stored = [
    photo('red-test_016', { pool: 'test' }), photo('red-test_040', { pool: 'test' }), photo('red-test_001', { pool: 'test' }),
    photo('red-train_007'), photo('red-val_011', { label: null }), photo('red-val_045', { label: 'defect', selected: false }), photo('red-train_003', { removed: true }),
  ]
  const t = summarize([0.9, 0.1], [true, false], 0.5), manual = { total: 12, correct: 11, falseAccept: 0, falseReject: 1, defective: 6, good: 6, avgMs: 900, ids: ['red-test_016'] }
  await dbPut('kv', 'seedVersion', 1); await dbPutMany('samples', stored.map((s) => [s.id, s]))
  await dbPut('kv', 'state', { lang: 'pl', stage: 2, seeded: true, runs: [run('a', { test: t }), run('b', { test: t })], currentRunId: 'b', manual, train: { epochs: 45 } })
  vi.stubGlobal('location', { search: '' })
  const S = await import('./store'); await S.init()
  const now = () => S.getState(), get = (id: string) => now().samples.find((s) => s.id === id)!
  for (const id of CORRECTED) expect(get(id).truth).toBe('dent')
  expect(now().samples.map((s) => s.id).sort()).toEqual(stored.map((s) => s.id).sort()) // not seeded again
  expect([get('red-test_016').label, get('red-test_001').label]).toEqual(['dent', 'good'])
  // labels and choices of the student stay, whatever the notes say now
  expect(['red-train_007', 'red-val_011', 'red-val_045'].map((id) => get(id).label)).toEqual(['good', null, 'defect'])
  expect([get('red-val_045').selected, get('red-train_003').removed, get('red-train_003').truth]).toEqual([false, true, 'good'])
  expect(now()).toMatchObject({ corrected: true, train: { epochs: 45 }, manual }); expect(oldManual(now().manual!)).toBe(true)
  // the model in use is judged again; the other run keeps its number, marked as old
  await vi.waitFor(() => expect(now().runs[1].reference).toBe(REFERENCE))
  expect(now().runs[1].test).toMatchObject({ n: 3, good: 1, defective: 2 }); expect(now().runs.map(oldTest)).toEqual([true, false]); expect(now().runs[0].test).toEqual(t)
  expect(now().runs.map(oldCount)).toEqual([true, true]) // wrong answers cannot be counted again
  // stored, so that the next start has nothing to correct
  await S.flushState()
  expect((await dbAll<Sample>('samples')).filter((s) => s.truth === 'dent').map((s) => s.id).sort()).toEqual([...CORRECTED].sort())
  expect(await dbGet('kv', 'state')).toMatchObject({ corrected: true })
  S.setState({ corrected: false }); await S.flushState(); await S.init(); expect(now().corrected).toBe(false)
  vi.unstubAllGlobals()
})
