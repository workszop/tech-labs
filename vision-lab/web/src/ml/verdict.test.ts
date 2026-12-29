import { describe, expect, it } from 'vitest'
import { ADVICE_STAGE, adviceFor, findingOf, guessLevel, nearGuess, rejectSplit, type Evidence, type Finding } from './verdict'
import { en } from '../i18n/en'
import { pl } from '../i18n/pl'
import { run } from '../testutil'
import type { EvalSummary } from '../types'

const sum = (tp: number, fn: number, fp: number, tn: number, classAccuracy?: number): EvalSummary => {
  const n = tp + fn + fp + tn
  return { n, good: fp + tn, defective: tp + fn, tp, fn, fp, tn, accuracy: (tp + tn) / n, recall: tp / (tp + fn), f1: 0, far: fn / (tp + fn), frr: fp / (fp + tn), meanConfidence: 1, classAccuracy }
}
const G = 60 / 114

describe('guessing', () => {
  it('is the share of the most frequent answer, not always one half', () => {
    expect(guessLevel(['good', 'defect', 'good', 'good'])).toBe(0.75); expect(guessLevel(['good', 'defect'])).toBe(0.5); expect(guessLevel([])).toBe(0)
    expect(guessLevel(['good', 'dent', 'lid', 'marking', 'dent'])).toBe(0.4) // seven classes: the exact class
  })
  it('scales with what is left to gain', () => { expect(nearGuess(0.58, 0.5)).toBe(true); expect(nearGuess(0.65, 0.5)).toBe(false); expect(nearGuess(0.91, 0.9)).toBe(true); expect(nearGuess(0.95, 0.9)).toBe(false); expect(nearGuess(1, 1)).toBe(false) })
})

describe('finding', () => {
  const f = (s: EvalSummary, classGuess = G) => findingOf(s, G, classGuess)
  it('covers every kind of result', () => {
    expect(f(sum(0, 54, 0, 60))).toBe('acceptsAll')
    expect(f(sum(54, 0, 60, 0))).toBe('rejectsAll')
    expect(f(sum(10, 44, 5, 55))).toBe('guessing')
    expect(f(sum(3, 51, 10, 50))).toBe('noBetter'); expect(findingOf(sum(6, 6, 6, 6), 0.5, 0.5)).toBe('noBetter')
    expect(f(sum(38, 16, 3, 57))).toBe('missesDefects')
    expect(f(sum(50, 4, 20, 40))).toBe('wastesGood')
    expect(f(sum(50, 4, 4, 56, 0.58))).toBe('namesPoorly')
    expect(f(sum(50, 4, 4, 56, 0.85))).toBe('good')
    expect(f(sum(50, 4, 4, 56))).toBe('good')
  })
})

describe('advice', () => {
  const trained = (used: number, perClass: Record<string, number>, extra: { wrong?: number; max?: number; acc?: number; epochs?: number; lr?: number } = {}) =>
    run('r', { config: { ...run('x').config, maxImages: extra.max ?? 0, epochs: extra.epochs ?? 30, learningRate: extra.lr ?? 0.001 }, data: { train: 0, val: 0, perClass, wrongLabels: extra.wrong ?? 0, sources: { photo: used } }, history: { acc: [extra.acc ?? 0.95], valAcc: [], loss: [], valLoss: [] } })
  const ev = (e: Partial<Evidence>): Evidence => ({ atDefault: 'acceptsAll', unlabelled: 0, run: trained(300, { good: 150, defect: 100 }), standard: { epochs: 30, learningRate: 0.001 }, ...e })
  const both = (f: Finding) => ({ now: f, atDefault: f })
  it('a good result leads to the line, unless the test set says otherwise', () => {
    expect(adviceFor('good', ev({}))).toBe('line'); expect(adviceFor('good', ev({ test: both('good') }))).toBe('line'); expect(adviceFor('good', ev({ test: both('missesDefects') }))).toBe('collect')
  })
  it('a threshold that hides a better model', () => { expect(adviceFor('acceptsAll', ev({ atDefault: 'good' }))).toBe('threshold'); expect(adviceFor('wastesGood', ev({ atDefault: 'missesDefects' }))).not.toBe('threshold') })
  it('fails only outside the test set: the conditions are new to it', () => { expect(adviceFor('guessing', ev({ atDefault: 'guessing', test: both('good') }))).toBe('conditions') })
  it('only the test set shows that the threshold is wrong', () => {
    const test = { now: 'missesDefects' as const, atDefault: 'good' as const }
    expect(adviceFor('good', ev({ atDefault: 'good', test }))).toBe('thresholdTest') // 0.85, poor lighting
    expect(adviceFor('acceptsAll', ev({ test, run: trained(300, { good: 150, dent: 100 }, { acc: 0.8 }) }))).toBe('thresholdTest') // 0.95, seven classes
    expect(adviceFor('rejectsAll', ev({ atDefault: 'rejectsAll', test: { now: 'wastesGood', atDefault: 'good' } }))).toBe('thresholdTest') // 0.02, covered tins
  })
  it('never sends back to default settings that were in use', () => {
    const weak = (x: object) => adviceFor('guessing', ev({ atDefault: 'guessing', run: trained(300, { good: 150, defect: 100 }, { acc: 0.6, ...x }) }))
    expect([weak({}), weak({ epochs: 50 }), weak({ epochs: 5 }), weak({ lr: 0.05 })]).toEqual(['epochs', 'epochs', 'settings', 'settings'])
  })
  it('looks at what the model was trained on', () => {
    expect(adviceFor('acceptsAll', ev({ run: trained(12, { good: 8, defect: 2 }), unlabelled: 300 }))).toBe('label')
    expect(adviceFor('acceptsAll', ev({ run: trained(12, { good: 8, defect: 2 }, { wrong: 4 }), unlabelled: 300 }))).toBe('label')
    expect(adviceFor('acceptsAll', ev({ run: trained(190, { good: 150, defect: 5 }) }))).toBe('collect')
    expect(adviceFor('guessing', ev({ atDefault: 'guessing', run: trained(20, { good: 8, defect: 8 }, { max: 20 }) }))).toBe('limit')
    expect(adviceFor('wastesGood', ev({ atDefault: 'wastesGood', run: trained(300, { good: 150, defect: 100 }, { wrong: 90 }) }))).toBe('fixLabels')
    expect(adviceFor('guessing', ev({ atDefault: 'guessing', run: trained(300, { good: 150, dent: 50, lid: 50 }, { acc: 0.6 }) }))).toBe('epochs')
    expect(adviceFor('missesDefects', ev({ atDefault: 'missesDefects' }))).toBe('collect'); expect(adviceFor('missesDefects', ev({ run: undefined }))).toBe('collect')
  })
  it('names the kind of picture whose good tins are thrown away, only when the difference is large', () => {
    const rows = (photo: [number, number], generated: [number, number]) => [[true, ...photo], [false, ...generated]].flatMap(([p, bad, all]) => Array.from({ length: all as number }, (_, i) => ({ photo: p as boolean, rejected: i < (bad as number) })))
    expect(rejectSplit(rows([0, 40], [9, 18]))).toEqual({ photo: { rejected: 0, good: 40 }, generated: { rejected: 9, good: 18 }, worse: 'generated' })
    expect(rejectSplit(rows([20, 40], [1, 18]))!.worse).toBe('photo')
    for (const [p, g] of [[[0, 40], [2, 18]], [[40, 40], [18, 18]], [[0, 0], [9, 18]], [[8, 40], [4, 18]]] as [[number, number], [number, number]][]) expect(rejectSplit(rows(p, g))).toBeNull()
    for (const t of [en, pl]) expect(t.s5.split(rejectSplit(rows([0, 40], [9, 18]))!)).not.toBe(t.s5.split(rejectSplit(rows([20, 40], [1, 18]))!))
  })
  it('both languages have a text for every finding and every piece of advice, with the numbers in it', () => {
    const n = { accuracy: '52.6%', guess: '52.6%', classAccuracy: '30.0%', classGuess: '52.6%', good: 60, defective: 54, tp: 0, fp: 0, fn: 54 }
    for (const t of [en, pl]) {
      expect(Object.keys(t.s5.advice).sort()).toEqual(Object.keys(ADVICE_STAGE).sort())
      for (const text of Object.values(t.s5.finding)) expect(text(n)).toMatch(/\d/)
      expect(t.s5.guessNote('52.6%', null)).not.toMatch(/null|odporno|stress/)
      expect(t.s5.finding.acceptsAll(n)).toContain('54'); expect(t.s5.finding.acceptsAll(n)).toContain('52.6%')
    }
  })
})
