import * as tf from '@tensorflow/tfjs'
import { beforeAll, describe, expect, it } from 'vitest'
import { artifactsOf, fromModel } from './session'
import { slotFor, slotsOf, runIdOf, toPrediction } from './classifier'
import { buildHead, predict, train } from './train'
import { FEATURES } from './input'
import { CLASSES } from '../types'
import { DEFAULT_TRAIN } from '../store'

beforeAll(async () => { await tf.setBackend('cpu'); await tf.ready() })
const dense = (input: number, units: number) => tf.sequential({ layers: [tf.layers.dense({ inputShape: [input], units })] })
const head = (n: number) => { const m = buildHead(n, 0.001, 1); m.optimizer.dispose(); return m }
/** The model is refused and takes its weights with it. */
const refused = async (make: () => tf.LayersModel, why: RegExp) => { const before = tf.memory().numTensors; await expect(fromModel(make())).rejects.toThrow(why); expect(tf.memory().numTensors).toBe(before) }

describe('reading a model', () => {
  it('seven classes without metadata: classes are known and predictions are numbers', async () => {
    const c = await fromModel(head(7))
    expect(c.mode).toBe('advanced'); expect(c.classes).toEqual([...CLASSES])
    const [p] = await predict(c, [new Float32Array(FEATURES).fill(0.3)])
    expect(p).toHaveLength(7); expect(p.every(Number.isFinite)).toBe(true); expect(Number.isFinite(toPrediction('a', p).score)).toBe(true)
  })
  it('keeps the metadata of a model saved by the lab', async () => {
    const m = head(2); m.setUserDefinedMetadata({ mode: 'basic', classes: ['good', 'defect'], runId: 'run-abc', name: '#3' })
    expect(await fromModel(m)).toMatchObject({ mode: 'basic', runId: 'run-abc', name: '#3' })
  })
  it('refuses other shapes, another class order and broken weights, and frees the model', async () => {
    await refused(() => dense(10, 2), /1024/); await refused(() => dense(FEATURES, 5), /2 or 7/)
    await refused(() => { const m = head(2); m.setUserDefinedMetadata({ classes: ['defect', 'good'] }); return m }, /order/)
    await refused(() => { const m = head(2), w = m.getWeights().map((x) => tf.fill(x.shape, NaN)); m.setWeights(w); tf.dispose(w); return m }, /numbers/)
  })
})

describe('writing a model', () => {
  it('uses the copy of the weights, also when the ones on the graphics card are gone', async () => {
    const c = await fromModel(head(2), 'run-w'), x = [new Float32Array(FEATURES).fill(0.4)], [before] = await predict(c, x)
    const zeros = c.model.getWeights().map((w) => tf.zeros(w.shape)); c.model.setWeights(zeros); tf.dispose(zeros)
    const back = await fromModel(await tf.loadLayersModel(tf.io.fromMemory(artifactsOf(c, '#1'))))
    expect(back).toMatchObject({ runId: 'run-w', name: '#1', mode: 'basic' })
    ;(await predict(back, x))[0].forEach((p, i) => expect(p).toBeCloseTo(before[i], 5))
  })
  it('a model saved without a run id takes the one it is expected to have', async () => {
    expect((await fromModel(head(2), 'run-old')).runId).toBe('run-old')
  })
})

describe('training', () => {
  const x = Array.from({ length: 12 }, (_, i) => new Float32Array(FEATURES).fill(i % 2)), y = x.map((_, i) => i % 2)
  const cfg = { ...DEFAULT_TRAIN, epochs: 3 }
  it('stops early with the epochs done so far and leaves no tensors behind', async () => {
    const before = tf.memory().numTensors
    let n = 0
    const r = await train({ x, y }, { x: [], y: [] }, 2, { ...cfg, epochs: 50 }, () => { n++ }, () => n >= 2)
    expect(r.history.acc).toHaveLength(2)
    r.model.dispose(); expect(tf.memory().numTensors).toBe(before)
  })
  it('frees the model when training fails', async () => {
    const before = tf.memory().numTensors
    const boom = () => train({ x, y }, { x: [], y: [] }, 2, cfg, () => { throw new Error('boom') }, () => false)
    await expect(boom()).rejects.toThrow('boom')
    expect(tf.memory().numTensors).toBe(before)
  })
})

describe('slots of saved models', () => {
  it('new copies have one prefix, copies from earlier versions are still found', () => {
    expect(slotFor('run-x')).toBe('run-x'); expect(slotFor('import-x')).toBe('run-import-x')
    expect(slotsOf('run-x')).toEqual(['run-x', 'run-run-x'])
    for (const slot of ['run-x', 'run-run-x']) expect(runIdOf(slot)).toBe('run-x')
    expect(runIdOf('run-import-x')).toBe('import-x')
  })
})
