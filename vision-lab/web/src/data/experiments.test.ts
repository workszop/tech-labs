import { REFERENCE } from './reference'
import { describe, expect, it } from 'vitest'
import { EXPERIMENT_IDS, applyExperiment, baselineOf, nextStep, undoExperiment, type Setup } from './experiments'
import { CLASSES } from '../types'
import { DEFAULT_LINE, DEFAULT_TRAIN } from '../store'
import { run, sample } from '../testutil'
import { summarize } from '../ml/metrics'

const setup = (): Setup => ({
  train: { ...DEFAULT_TRAIN, epochs: 45 }, line: DEFAULT_LINE,
  samples: [
    ...Array.from({ length: 20 }, (_, i) => sample(`red-${i}`, i < 10 ? 'good' : 'dent', undefined, { source: 'photo', meta: { lighting: 'normal' } })),
    ...CLASSES.flatMap((c) => [0, 1, 2].map((i) => sample(`syn-${c}-${i}`, c, c, { meta: { lighting: i ? 'normal' : 'dim' } }))),
    sample('unselected', 'good', 'good', { selected: false }), sample('mine', 'dent', 'good'),
  ],
})

describe('experiments', () => {
  it('the next experiment starts from the state before the previous one', () => {
    const s0 = setup()
    let s = s0, undo = null as Parameters<typeof undoExperiment>[2], last = null as Parameters<typeof undoExperiment>[0]
    for (const id of ['few', 'imbalance', 'noise', 'lighting', 'packaging', 'speed', 'human', 'epochs', 'threshold'] as const) {
      const r = applyExperiment(id, undoExperiment(last, s, undo), 'basic', 5)!
      s = r.setup; undo = r.undo; last = id
      if (id === 'speed') { expect(s.train).toEqual(s0.train); expect(s.line).toEqual({ ...DEFAULT_LINE, speed: 600 }) }
    }
    expect(undoExperiment(last, s, undo)).toEqual(s0)
  })
  it('keeps the choices and the mistakes of the student', () => {
    const r = applyExperiment('lighting', setup(), 'basic', 1)!, back = undoExperiment('lighting', r.setup, r.undo)
    expect(back.samples.find((s) => s.id === 'unselected')!.selected).toBe(false)
    expect(back.samples.find((s) => s.id === 'mine')!.label).toBe('good')
  })
  it('a label corrected during the experiment stays corrected', () => {
    const r = applyExperiment('noise', setup(), 'basic', 1)!, id = r.undo.labels[0].id
    const fixed = { ...r.setup, samples: r.setup.samples.map((s) => (s.id === id ? { ...s, label: 'marking' as const } : s)) }
    expect(undoExperiment('noise', fixed, r.undo).samples.find((s) => s.id === id)!.label).toBe('marking')
  })
  it('a setting changed during the experiment stays, the others go back', () => {
    const s0 = setup(), speed = applyExperiment('speed', s0, 'basic', 1)!, epochs = applyExperiment('epochs', s0, 'basic', 1)!
    expect(undoExperiment('speed', { ...speed.setup, line: { ...speed.setup.line, speed: 200 } }, speed.undo).line.speed).toBe(200)
    expect(undoExperiment('speed', speed.setup, speed.undo).line).toEqual(s0.line)
    expect(undoExperiment('epochs', { ...epochs.setup, train: { ...epochs.setup.train, epochs: 100 } }, epochs.undo).train).toEqual({ ...s0.train, epochs: 100 })
  })
  it('imbalance keeps six defects of six kinds, not the first photos', () => {
    const kept = applyExperiment('imbalance', setup(), 'basic', 1)!.setup.samples.filter((s) => s.selected && s.truth !== 'good')
    expect(kept).toHaveLength(6); expect(new Set(kept.map((s) => s.truth)).size).toBe(6)
  })
  it('label noise without labels is refused instead of doing nothing', () => {
    const s = setup()
    expect(applyExperiment('noise', { ...s, samples: s.samples.map((x) => ({ ...x, label: null })) }, 'basic', 1)).toBeNull()
  })
})

describe('the next step of an experiment', () => {
  const at = { trained: false, model: true, labelled: true }
  it('data and training experiments: label, train, then look at the effect', () => {
    for (const id of ['few', 'imbalance', 'noise', 'lighting'] as const) {
      expect(nextStep(id, 4, { ...at, labelled: false })).toEqual({ step: 'label', go: 3 })
      expect(nextStep(id, 3, at)).toEqual({ step: 'train', go: 4 }); expect(nextStep(id, 4, at)).toEqual({ step: 'train', go: null })
      expect(nextStep(id, 4, { ...at, trained: true })).toEqual({ step: 'observe', go: 5 }); expect(nextStep(id, 5, { ...at, trained: true })).toEqual({ step: 'observe', go: null })
    }
    expect(nextStep('epochs', 4, { ...at, trained: true })).toEqual({ step: 'observe', go: null })
  })
  it('the others need a model, not a new training, and may lead through two stages', () => {
    expect(nextStep('speed', 6, { ...at, model: false })).toEqual({ step: 'train', go: 4 })
    expect([2, 5, 6].map((s) => nextStep('packaging', s as 2, at).go)).toEqual([5, 6, null])
    expect([4, 6, 7].map((s) => nextStep('human', s as 4, at).go)).toEqual([6, 7, null])
  })
  it('every experiment has a way on from every stage', () => { for (const id of EXPERIMENT_IDS) for (const s of [2, 3, 4, 5, 6, 7] as const) expect(nextStep(id, s, at).go).not.toBe(s) })
  it('wrong labels are judged by accuracy: one kind of mistake alone can fall', () => { expect(baselineOf('noise', [], 'basic')!.metric).toBe('accuracy') })
  it('compares with the last normal model of the same mode', () => {
    const t = summarize([0.9, 0.1], [true, false], 0.5), reference = REFERENCE
    const runs = [run('a', { test: t, reference }), run('b', { test: t, reference }), run('c', { test: t, reference, experiment: 'few' }), run('d', { test: t, reference, mode: 'advanced' })]
    expect(baselineOf('few', runs, 'basic')).toEqual({ metric: 'accuracy', name: 'b', value: 1 })
    expect(baselineOf('lighting', runs, 'basic')!.value).toBeUndefined(); expect(baselineOf('few', [], 'basic')!.value).toBeUndefined(); expect(baselineOf('speed', runs, 'basic')).toBeNull()
  })
  it('a model tested before the reference was corrected is no baseline, except for the lighting set, which holds no photos', () => {
    const t = summarize([0.9, 0.1], [true, false], 0.5), now = run('a', { test: t, stress: { lighting: t }, reference: REFERENCE }), old = run('b', { test: t, stress: { lighting: t } })
    expect(baselineOf('few', [now, old], 'basic')).toMatchObject({ name: 'a', value: 1 })
    expect(baselineOf('few', [old], 'basic')).toEqual({ metric: 'accuracy', name: 'b', value: undefined, old: true })
    expect(baselineOf('lighting', [now, old], 'basic')).toEqual({ metric: 'lighting', name: 'b', value: 1 })
  })
})
