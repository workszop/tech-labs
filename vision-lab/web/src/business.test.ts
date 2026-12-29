import { en } from './i18n/en'
import { pl } from './i18n/pl'
import { describe, expect, it } from 'vitest'
import { cheaperOf, humanOf, lineIsMeasured, RATES_MANUAL, RATES_NONE, ratesFromLine, ratesFromScores, scenario } from './business'
import type { BusinessConfig, LineStats } from './types'

const cfg: BusinessConfig = { dailyVolume: 10000, productValue: 5, falseRejectCost: 6, complaintCost: 95, manualCost: 0.5, defectPct: 2, humanFarPct: 10, humanFrrPct: 5, source: 'test' }
const perfect = { far: 0, frr: 0 }

describe('scenario', () => {
  it('without inspection every defect escapes', () => {
    const s = scenario(cfg, RATES_NONE, perfect)
    expect(s.escaped).toBe(200); expect(s.complaints).toBe(200 * 100); expect(s.total).toBe(20000)
  })
  it('manual inspection pays for every tin and inherits human errors', () => {
    const s = scenario(cfg, RATES_MANUAL, { far: 0.1, frr: 0.05 })
    expect(s.manual).toBe(10000); expect(s.manualCost).toBe(5000)
    expect(s.escaped).toBeCloseTo(20); expect(s.falseRejects).toBeCloseTo(490)
    expect(s.escapedModel).toBe(0); expect(s.falseRejectsHuman).toBeCloseTo(490)
  })
  it('the mistakes of a person come from the assumptions', () => {
    expect(humanOf(cfg)).toEqual({ far: 0.1, frr: 0.05 })
    const good = scenario({ ...cfg, humanFarPct: 0, humanFrrPct: 0 }, RATES_MANUAL, humanOf({ ...cfg, humanFarPct: 0, humanFrrPct: 0 }))
    expect(scenario(cfg, RATES_MANUAL, humanOf(cfg)).total).toBeGreaterThan(good.total); expect(good.total).toBe(5000)
  })
  it('AI + person splits the errors between the model and the person', () => {
    const rates = { def: { reject: 0.7, accept: 0.1, review: 0.2 }, good: { reject: 0.05, accept: 0.85, review: 0.1 }, n: 100 }
    const s = scenario(cfg, rates, { far: 0.1, frr: 0.05 })
    expect(s.escapedModel).toBeCloseTo(20); expect(s.escapedHuman).toBeCloseTo(4); expect(s.escaped).toBeCloseTo(24)
    expect(s.falseRejectsModel).toBeCloseTo(490); expect(s.falseRejectsHuman).toBeCloseTo(49); expect(s.falseRejects).toBeCloseTo(539)
    expect(s.manual).toBeCloseTo(200 * 0.2 + 9800 * 0.1)
  })
})
describe('rates', () => {
  it('from scores: review band only with a human station', () => {
    const scores = [0.9, 0.55, 0.1, 0.45], bad = [true, true, false, false]
    expect(ratesFromScores(scores, bad, 0.5, 0.1, false).def.review).toBe(0)
    const r = ratesFromScores(scores, bad, 0.5, 0.1, true)
    expect(r.def).toEqual({ reject: 0.5, accept: 0, review: 0.5 }); expect(r.good).toEqual({ reject: 0, accept: 0.5, review: 0.5 })
  })
  it('from the line: uninspected tins count as accepted', () => {
    const s: LineStats = { inspected: 20, tn: 12, tp: 3, fn: 1, fp: 2, reviewGood: 0, reviewDefective: 0, uninspected: 2, uninspectedDefective: 1, inferenceMsSum: 0, inferenceCount: 0, startedAt: 0, activeMs: 0 }
    const r = ratesFromLine(s)
    expect(r.n).toBe(20); expect(r.def.accept).toBeCloseTo(2 / 5); expect(r.good.reject).toBeCloseTo(2 / 15)
  })
})
describe('nothing measured yet', () => {
  const zero: LineStats = { inspected: 0, tn: 0, tp: 0, fn: 0, fp: 0, reviewGood: 0, reviewDefective: 0, uninspected: 0, uninspectedDefective: 0, inferenceMsSum: 0, inferenceCount: 0, startedAt: 0, activeMs: 0 }
  it('empty input gives zeros, never NaN', () => {
    for (const r of [ratesFromLine(zero), ratesFromScores([], [], 0.5, 0.1, true)]) {
      expect(r.n).toBe(0)
      for (const v of Object.values(scenario({ ...cfg, dailyVolume: 0, defectPct: 0 }, r, perfect))) expect(v).toBe(0)
    }
  })
  it('a line session without defects (or without good tins) does not count as measured', () => {
    expect(lineIsMeasured(zero)).toBe(false)
    expect(lineIsMeasured({ ...zero, inspected: 50, tn: 50 })).toBe(false)
    expect(lineIsMeasured({ ...zero, inspected: 40, tp: 40 })).toBe(false)
    expect(lineIsMeasured({ ...zero, inspected: 29, tn: 28, tp: 1 })).toBe(false)
    expect(lineIsMeasured({ ...zero, inspected: 30, tn: 29, fn: 1 })).toBe(true)
  })
})

describe('which is cheaper', () => {
  it('follows the amounts on screen, a tie included', () => { expect([cheaperOf(10, 20), cheaperOf(61684, 50200), cheaperOf(100.4, 99.6)]).toEqual(['ai', 'manual', 'same']) })
  it('both languages say it, and what a zero of the speed experiment means', () => {
    for (const t of [en, pl]) {
      expect(new Set(Object.values(t.s7.cheaper)).size).toBe(3); expect(new Set(Object.values(t.s7.tryIt)).size).toBe(3)
      expect(t.s8.speedResult(0, 400, 23)).toMatch(/23 ms/); expect(t.s8.speedResult(11, 400, 46)).toMatch(/11 (z|of) 400/)
    }
  })
})
