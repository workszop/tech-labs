import { describe, expect, it } from 'vitest'
import { classIndex, classesFor, imbalance, injectNoise, isUsable, isWrong, limitImages, splitByGroup } from './dataset'
import { CLASSES, type ClassId, type Label, type Sample } from '../types'

const sample = (id: string, truth: ClassId, label: Label | null = truth, group = id): Sample =>
  ({ id, source: 'synthetic', pool: 'dev', group, truth, label, selected: true, removed: false, meta: {}, addedAt: 0 })

describe('labels', () => {
  it('basic mode has two outputs, advanced seven', () => { expect(classesFor('basic')).toHaveLength(2); expect(classesFor('advanced')).toHaveLength(7) })
  it('a generic "defective" label is not specific enough for advanced mode', () => {
    expect(classIndex('defect', 'basic')).toBe(1); expect(classIndex('dent', 'basic')).toBe(1); expect(classIndex('defect', 'advanced')).toBeNull()
    expect(isUsable(sample('a', 'dent', 'defect'), 'advanced')).toBe(false)
  })
  it('wrong labels are judged at the granularity of the mode', () => {
    const s = sample('a', 'dent', 'lid')
    expect(isWrong(s, 'basic')).toBe(false); expect(isWrong(s, 'advanced')).toBe(true)
    expect(isWrong(sample('b', 'good', 'defect'), 'basic')).toBe(true)
  })
})

describe('splitByGroup', () => {
  const items = Array.from({ length: 60 }, (_, i) => sample(`s${i}`, i % 3 === 0 ? 'dent' : 'good', undefined, `g${Math.floor(i / 2)}`))
  const cls = (s: Sample) => classIndex(s.truth, 'basic')!
  it('never puts images of one tin on both sides', () => {
    const { train, val } = splitByGroup(items, 0.25, 3, cls)
    const tg = new Set(train.map((s) => s.group))
    expect(val.some((s) => tg.has(s.group))).toBe(false)
    expect(train.length + val.length).toBe(60)
    expect(val.length).toBeGreaterThan(8)
  })
  it('is reproducible for a seed', () => { expect(splitByGroup(items, 0.2, 5, cls).val.map((s) => s.id)).toEqual(splitByGroup(items, 0.2, 5, cls).val.map((s) => s.id)) })
  it('keeps at least one group of each class for training', () => {
    const tiny = [sample('a', 'good'), sample('b', 'dent')]
    expect(splitByGroup(tiny, 0.4, 1, cls).train).toHaveLength(2)
  })
})

describe('splitByGroup with mixed labels', () => {
  const cls = (s: Sample) => classIndex(s.label, 'basic')!
  it('a class seen only as the odd label of a group still reaches training', () => {
    const items = Array.from({ length: 5 }, (_, g) => [sample(`${g}a`, 'good', 'good', `g${g}`), sample(`${g}b`, 'good', 'good', `g${g}`), sample(`${g}c`, 'good', g === 2 ? 'defect' : 'good', `g${g}`)]).flat()
    for (let seed = 0; seed < 40; seed++) {
      const { train, val } = splitByGroup(items, 0.4, seed, cls)
      expect(train.some((s) => s.label === 'defect')).toBe(true)
      expect(val.length).toBeGreaterThan(0)
      expect(val.some((s) => train.some((x) => x.group === s.group))).toBe(false)
    }
  })
  it('a group counts as its most frequent class, whatever the order of its views', () => {
    const items = [sample('a1', 'good', 'defect', 'a'), sample('a2', 'good', 'good', 'a'), sample('a3', 'good', 'good', 'a'), sample('b', 'good'), sample('c', 'dent'), sample('d', 'dent')]
    const back = [...items.slice(0, 3).reverse(), ...items.slice(3)]
    const ids = (l: Sample[]) => splitByGroup(l, 0.4, 3, cls).val.map((s) => s.id).sort()
    expect(ids(items)).toEqual(ids(back))
  })
})

describe('limitImages / injectNoise / imbalance', () => {
  const items = [...Array.from({ length: 80 }, (_, i) => sample(`g${i}`, 'good')), ...Array.from({ length: 20 }, (_, i) => sample(`d${i}`, 'dent'))]
  it('keeps class proportions', () => {
    const out = limitImages(items, 20, 1, (s) => classIndex(s.label, 'basic')!)
    expect(out).toHaveLength(20); expect(out.filter((s) => s.label === 'dent')).toHaveLength(4)
  })
  it('never exceeds the limit and keeps every class when it can', () => {
    const many = CLASSES.flatMap((c, k) => Array.from({ length: k === 0 ? 200 : 3 + k }, (_, i) => sample(`${c}${i}`, c)))
    const cls = (s: Sample) => classIndex(s.label, 'advanced')!
    for (const max of [1, 3, 7, 8, 10, 20, 33, 60]) {
      const out = limitImages(many, max, 1, cls)
      expect(out).toHaveLength(max)
      if (max >= 7) expect(new Set(out.map(cls)).size).toBe(7)
    }
  })
  it('a limited set still splits without leaking a tin', () => {
    const pairs = Array.from({ length: 80 }, (_, i) => sample(`p${i}`, i % 4 < 2 ? 'good' : 'dent', undefined, `t${i >> 1}`))
    const cls = (s: Sample) => classIndex(s.label, 'basic')!
    const { train, val } = splitByGroup(limitImages(pairs, 31, 2, cls), 0.3, 2, cls)
    expect(val.some((s) => train.some((x) => x.group === s.group))).toBe(false)
  })
  it('advanced noise changes only labels that are used for training', () => {
    const mixed = [...Array.from({ length: 10 }, (_, i) => sample(`x${i}`, 'dent', 'defect')), ...Array.from({ length: 10 }, (_, i) => sample(`y${i}`, 'dent')), { ...sample('off', 'good'), selected: false }]
    const noisy = injectNoise(mixed, 1, 4, 'advanced')
    expect(noisy.filter((s) => s.id.startsWith('x')).every((s) => s.label === 'defect')).toBe(true)
    expect(noisy.filter((s) => s.id.startsWith('y')).every((s) => s.label === 'good')).toBe(true)
    expect(noisy.at(-1)!.label).toBe('good')
  })
  it('flips the requested share of labels', () => {
    const noisy = injectNoise(items, 0.3, 9, 'basic')
    expect(noisy.filter((s) => isWrong(s, 'basic'))).toHaveLength(30)
    expect(noisy.every((s, i) => s.truth === items[i].truth)).toBe(true)
  })
  it('imbalance is largest over smallest non-empty class', () => { expect(imbalance({ good: 80, dent: 20, lid: 0 })).toBe(4) })
})
