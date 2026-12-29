import { describe, expect, it } from 'vitest'
import { applyExperiment, undoExperiment, type Setup } from './experiments'
import { CLASSES } from '../types'
import { DEFAULT_LINE, DEFAULT_TRAIN } from '../store'
import { sample } from '../testutil'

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
    let s = s0, undo = null as Parameters<typeof undoExperiment>[1]
    for (const id of ['few', 'imbalance', 'noise', 'lighting', 'packaging', 'speed', 'human', 'epochs', 'threshold'] as const) {
      const r = applyExperiment(id, undoExperiment(s, undo), 'basic', 5)!
      s = r.setup; undo = r.undo
      if (id === 'speed') { expect(s.train).toEqual(s0.train); expect(s.line).toEqual({ ...DEFAULT_LINE, speed: 600 }) }
    }
    expect(undoExperiment(s, undo)).toEqual(s0)
  })
  it('keeps the choices and the mistakes of the student', () => {
    const r = applyExperiment('lighting', setup(), 'basic', 1)!, back = undoExperiment(r.setup, r.undo)
    expect(back.samples.find((s) => s.id === 'unselected')!.selected).toBe(false)
    expect(back.samples.find((s) => s.id === 'mine')!.label).toBe('good')
  })
  it('a label corrected during the experiment stays corrected', () => {
    const r = applyExperiment('noise', setup(), 'basic', 1)!, id = r.undo.labels[0].id
    const fixed = { ...r.setup, samples: r.setup.samples.map((s) => (s.id === id ? { ...s, label: 'marking' as const } : s)) }
    expect(undoExperiment(fixed, r.undo).samples.find((s) => s.id === id)!.label).toBe('marking')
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
