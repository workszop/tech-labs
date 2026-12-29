import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Classifier } from './ml/classifier'
import type { Sample } from './types'
import { summarize } from './ml/metrics'
import { putTfModels, run, sample, tfModels } from './testutil'

// The machine-learning engine is replaced: these tests are about the order of events in the store.
const later = <T>(v: T, ms = 5) => new Promise<T>((r) => setTimeout(() => r(v), ms))
const ml = {
  onBackendFallback: vi.fn(), initBackend: async () => 'cpu', warmUp: async () => undefined, backendGeneration: () => 0, backendName: () => 'cpu',
  withRecovery: <T>(f: () => Promise<T>) => f(), copyWeights: async () => [],
  featuresFor: vi.fn(async (items: { id: string }[], _p?: unknown, _stop?: () => boolean) => later(new Map(items.map((s) => [s.id, new Float32Array(1)])))),
  augmentedFeatures: vi.fn(async () => []),
  train: vi.fn(async (_a: unknown, _b: unknown, _n: number, _c: unknown, onEpoch: (e: unknown) => void, stop: () => boolean) => {
    const acc: number[] = []
    for (let e = 1; e <= 10; e++) { await later(0, 1); acc.push(1); onEpoch({ epoch: e, acc: 1, valAcc: 1, loss: 0, valLoss: 0, seconds: 0 }); if (stop()) break }
    return { model: { dispose: vi.fn() }, history: { acc, valAcc: acc, loss: acc, valLoss: acc }, seconds: 1 }
  }),
  predict: vi.fn(async (c: Classifier, f: unknown[]) => { if ((c.model.dispose as ReturnType<typeof vi.fn>).mock.calls.length) throw new Error('disposed'); return later(f.map(() => [0.2, 0.8])) }),
  saveClassifier: vi.fn(async () => later(undefined)), loadClassifier: vi.fn(async (_slot: string, _run: string): Promise<Classifier | null> => null),
}
const net = { down: false }
vi.mock('./ml/load', () => ({ loadEngine: async () => { if (net.down) throw new Error('offline'); return ml } }))
const S = await import('./store')

const model = (id: string): Classifier => ({ model: { dispose: vi.fn() } as unknown as Classifier['model'], mode: 'basic', classes: ['good', 'defect'], runId: id, name: id, weights: [], generation: 0 })
const samples: Sample[] = [
  ...Array.from({ length: 30 }, (_, i) => sample(`d${i}`, i % 2 ? 'dent' : 'good')),
  ...Array.from({ length: 6 }, (_, i) => sample(`t${i}`, i % 2 ? 'dent' : 'good', undefined, { pool: 'test' })),
]
beforeEach(() => { net.down = false; vi.clearAllMocks(); vi.spyOn(console, 'error').mockImplementation(() => undefined); vi.spyOn(console, 'warn').mockImplementation(() => undefined); S.setState({ samples, runs: [], currentRunId: null, classifier: null, predictions: new Map(), training: null, progress: null, saveFailed: false, modelSaveFailed: false, restoreFailed: false, train: S.DEFAULT_TRAIN, experiment: null, experimentUndo: null, experimentEnded: null, line: S.DEFAULT_LINE }) })

describe('training', () => {
  it('stop during preparation ends it without a run', async () => {
    const p = S.runTraining(); S.stopTraining()
    expect(await p).toBeNull(); expect(ml.train).not.toHaveBeenCalled()
    expect(S.getState()).toMatchObject({ runs: [], training: null, progress: null })
  })
  it('stop during the epochs keeps the model trained so far', async () => {
    const p = S.runTraining()
    await vi.waitFor(() => expect(S.getState().training?.live.length).toBeGreaterThan(1), { interval: 1 }); S.stopTraining(); await p
    const [r] = S.getState().runs; expect(r.history.acc.length).toBeGreaterThan(1); expect(r.history.acc.length).toBeLessThan(10)
  })
  it('counts as running until the model is saved and tested, so a second one cannot start in between', async () => {
    let seen: unknown[] = []
    ml.saveClassifier.mockImplementationOnce(async () => { seen = [S.getState().training?.phase, await S.runTraining()]; return undefined })
    await S.runTraining()
    expect(seen).toEqual(['finish', null]); expect(S.getState().runs).toHaveLength(1); expect(S.getState().runs[0].test?.n).toBe(6); expect(S.getState().training).toBeNull()
  })
  it('a model that cannot be stored is still used and tested', async () => {
    ml.saveClassifier.mockRejectedValueOnce(new Error('quota'))
    expect(await S.runTraining()).toBeNull()
    expect(S.getState().runs[0].test).toBeDefined()
    // saving the rest of the state works and must not take the warning away
    S.setState({ ready: true }); await S.flushState(); S.setState({ ready: false })
    expect(S.getState()).toMatchObject({ modelSaveFailed: true, saveFailed: false })
    await S.runTraining(); expect(S.getState().modelSaveFailed).toBe(false)
  })
  it('names stay unique after a run was deleted', async () => {
    S.setState({ runs: [run('b', { name: '#2' })] }); await S.runTraining()
    expect(S.getState().runs.map((r) => r.name)).toEqual(['#2', '#3'])
  })
})

describe('evaluation', () => {
  it('overlapping calls run once', async () => {
    await S.activateClassifier(model('a')); S.setState({ predictions: new Map() }); ml.predict.mockClear()
    await Promise.all([S.evaluate(), S.evaluate(), S.evaluate()])
    expect(ml.predict).toHaveBeenCalledTimes(1); expect(S.getState().predictions.size).toBe(6)
  })
  it('a model replaced during evaluation: the new one is evaluated, the old one is freed', async () => {
    const a = model('a'), b = model('b'); S.setState({ runs: [run('a'), run('b')] })
    await Promise.all([S.activateClassifier(a), later(0, 12).then(() => S.activateClassifier(b))])
    expect(a.model.dispose).toHaveBeenCalledTimes(1); expect(b.model.dispose).not.toHaveBeenCalled()
    expect(S.getState().classifier).toBe(b); expect(S.getState().predictions.size).toBe(6); expect(S.getState().runs[1].test).toBeDefined()
  })
})

describe('runs and saved models', () => {
  it('deleting a run deletes its saved copies, old naming included; the run in use stays', async () => {
    await putTfModels(['rybex-vl-run-a', 'rybex-vl-run-run-a', 'rybex-vl-run-b', 'rybex-vl-current', 'other-app'])
    net.down = true // TensorFlow.js is not needed for this
    S.setState({ runs: [run('run-a', { saved: true }), run('run-b')], currentRunId: 'run-b' })
    await S.deleteRun('run-a'); await S.deleteRun('run-b')
    expect(S.getState().runs.map((r) => r.id)).toEqual(['run-b'])
    expect(await tfModels()).toEqual(['other-app', 'rybex-vl-current', 'rybex-vl-run-b'])
  })
  it('saving writes one copy and removes the one with the old name', async () => {
    await putTfModels(['rybex-vl-run-a', 'rybex-vl-run-run-a'])
    S.setState({ runs: [run('run-a')] }); await S.saveModel(model('run-a'), '#1')
    expect(ml.saveClassifier).toHaveBeenCalledWith(expect.anything(), 'run-a', '#1'); expect(await tfModels()).not.toContain('rybex-vl-run-run-a'); expect(await tfModels()).toContain('rybex-vl-run-a'); expect(S.getState().runs[0].saved).toBe(true)
  })
})

describe('the model of the last visit', () => {
  it('asks for the model of the last run, not for whatever is stored', async () => {
    const saved = model('run-n')
    ml.loadClassifier.mockImplementation(async (slot, id) => (slot === 'run-n' && id === 'run-n' ? saved : null))
    S.setState({ runs: [run('run-n')], currentRunId: 'run-n' }); S.retryRestore()
    await vi.waitFor(() => expect(S.getState().classifier).toBe(saved))
    expect(ml.loadClassifier.mock.calls[0]).toEqual(['current', 'run-n'])
  })
  it('only the model of an older run is left: no model is loaded', async () => {
    ml.loadClassifier.mockImplementation(async () => null)
    S.setState({ runs: [run('run-n')], currentRunId: 'run-n' }); S.retryRestore()
    await vi.waitFor(() => expect(S.getState().currentRunId).toBeNull())
    expect(S.getState()).toMatchObject({ classifier: null, restoreFailed: false })
  })
  it('a failed download is reported and can be tried again', async () => {
    net.down = true; S.setState({ currentRunId: 'run-n' }); S.retryRestore()
    await vi.waitFor(() => expect(S.getState().restoreFailed).toBe(true))
    expect(S.getState()).toMatchObject({ currentRunId: 'run-n', classifier: null, restoring: false })
    net.down = false; ml.loadClassifier.mockImplementation(async () => model('run-n')); S.retryRestore()
    await vi.waitFor(() => expect(S.getState().classifier).not.toBeNull()); expect(S.getState().restoreFailed).toBe(false)
  })
})

describe('experiments', () => {
  it('settings of an experiment from before the update do not leak into the next one', () => {
    S.setState({ experiment: 'lighting', experimentUndo: null, train: { ...S.DEFAULT_TRAIN, maxImages: 60, epochs: 250 }, line: { ...S.DEFAULT_LINE, speed: 600 }, samples: samples.map((s, i) => (i < 5 ? { ...s, selected: false } : s)) })
    S.startExperiment('human')
    expect(S.getState().train).toEqual(S.DEFAULT_TRAIN); expect(S.getState().line).toEqual({ ...S.DEFAULT_LINE, human: true })
    expect(S.getState().samples.every((s) => s.selected)).toBe(true)
  })
  it('ending one takes back what it changed and keeps the work done meanwhile', () => {
    S.setState({ train: { ...S.DEFAULT_TRAIN, epochs: 45 } })
    S.startExperiment('noise')
    const { experimentUndo } = S.getState(), flipped = experimentUndo!.labels.map((l) => l.id)
    expect(flipped.length).toBeGreaterThan(0); expect(experimentUndo!.at).toBeGreaterThan(0)
    const own = S.getState().samples.find((s) => s.pool === 'dev' && !flipped.includes(s.id))!.id
    S.setLabel([own], null); S.endExperiment()
    expect(S.getState()).toMatchObject({ experiment: null, experimentUndo: null, evalSet: 'test', train: { epochs: 45 } })
    expect(S.getState().samples.map((s) => s.label)).toEqual(samples.map((s) => (s.id === own ? null : s.label)))
  })
  it('ending one without a record never touches the labels and keeps other settings', () => {
    const mine = samples.map((s, i) => (i < 4 ? { ...s, label: s.truth === 'good' ? 'dent' as const : 'good' as const } : s))
    S.setState({ experiment: 'noise', experimentUndo: null, samples: mine, train: { ...S.DEFAULT_TRAIN, learningRate: 0.003, epochs: 250 }, line: { ...S.DEFAULT_LINE, speed: 90 } }); S.endExperiment()
    expect(S.getState().samples.map((s) => s.label)).toEqual(mine.map((s) => s.label))
    expect(S.getState()).toMatchObject({ train: { ...S.DEFAULT_TRAIN, learningRate: 0.003 }, line: { speed: 90 }, experimentEnded: { recorded: false, reselected: false, labelsLeft: true } })
  })
  it('the warning about flipped labels goes with the next experiment, until they are corrected', () => {
    S.setState({ experiment: 'noise', experimentUndo: null, samples: samples.map((s, i) => (i ? s : { ...s, label: 'dent' as const })) })
    S.startExperiment('few'); expect(S.getState().experimentUndo!.labelsLeft).toBe(true)
    S.startExperiment('speed'); expect(S.getState().experimentUndo!.labelsLeft).toBe(true)
    S.restoreLabels(); S.endExperiment(); expect(S.getState().experimentEnded).toEqual({ recorded: true, reselected: false, labelsLeft: false })
  })
  it('ending one from before the update goes back to the standard', () => {
    S.setState({ experiment: 'speed', experimentUndo: null, line: { ...S.DEFAULT_LINE, speed: 600 } }); S.endExperiment()
    expect(S.getState()).toMatchObject({ experiment: null, line: S.DEFAULT_LINE })
  })
  it('packaging opens its own test, the next experiment goes back to the test set', () => {
    S.startExperiment('packaging'); expect(S.getState().evalSet).toBe('packaging')
    S.startExperiment('few'); expect(S.getState()).toMatchObject({ evalSet: 'test', experiment: 'few', line: S.DEFAULT_LINE })
  })
})

describe('a state saved by an earlier version', () => {
  const none = { ...summarize([0.1, 0.2], [true, false], 0.5), precision: 0 }, some = summarize([0.9, 0.2], [true, false], 0.5)
  it('gets the assumptions about people and keeps the costs the student typed in', () => {
    const { humanFarPct: _a, humanFrrPct: _b, ...old } = { ...S.DEFAULT_BUSINESS, complaintCost: 90 }
    expect(S.fromStorage({ business: old as typeof S.DEFAULT_BUSINESS }).business).toEqual({ ...S.DEFAULT_BUSINESS, complaintCost: 90 })
    expect(S.fromStorage({ business: { ...S.DEFAULT_BUSINESS, humanFarPct: 0 } }).business!.humanFarPct).toBe(0)
  })
  it('a precision of 0 from a model that rejected nothing becomes missing; tested models keep the tick of stage 5', () => {
    const s = S.fromStorage({ runs: [run('a', { test: none, stress: { glare: none } }), run('b', { test: some })] })
    expect(s.runs![0].test!.precision).toBeUndefined(); expect(s.runs![0].stress!.glare!.precision).toBeUndefined(); expect(s.runs![1].test).toEqual(some)
    expect(s.seen).toEqual([5]); expect(S.fromStorage(undefined)).toMatchObject({ seen: [], runs: [], business: S.DEFAULT_BUSINESS })
  })
})

it('reset without TensorFlow.js: deletes everything, or says that it did not', async () => {
  const reload = vi.fn(); vi.stubGlobal('location', { reload, search: '' })
  const { dbGet, dbPut } = await import('./db')
  net.down = true; await putTfModels(['rybex-vl-current', 'rybex-vl-run-a', 'other-app']); await dbPut('kv', 'state', { mine: true })
  const del = vi.spyOn(indexedDB, 'deleteDatabase').mockImplementationOnce(() => { throw new Error('refused') })
  await expect(S.resetLab()).rejects.toThrow('refused'); expect(reload).not.toHaveBeenCalled()
  S.setState({ ready: true }); await S.flushState(); S.setState({ ready: false }) // the lab goes on and still saves
  expect(await dbGet('kv', 'state')).not.toEqual({ mine: true })
  del.mockRestore()
})

it('a failed start never overwrites the saved work', async () => {
  const { dbGet, dbPut } = await import('./db')
  await S.flushState(); await dbPut('kv', 'state', { mine: true })
  S.setState({ ready: true, error: 'x' }); await S.flushState()
  expect(await dbGet('kv', 'state')).toEqual({ mine: true })
})

it('reset: models of this lab and all work are gone, and nothing is written afterwards', async () => {
  const reload = vi.fn(); vi.stubGlobal('location', { reload, search: '' })
  net.down = true; S.setState({ ready: true, error: null }); await S.resetLab()
  expect(reload).toHaveBeenCalledTimes(1); expect(await tfModels()).toEqual(['other-app'])
  S.setState({ stage: 2 }); await S.flushState()
  expect((await indexedDB.databases()).map((d) => d.name)).not.toContain('rybex-vision-lab')
  vi.unstubAllGlobals()
})
