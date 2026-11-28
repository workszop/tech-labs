import { describe, expect, it } from 'vitest'
import { clockFor, secondsLeft } from './countdown'

describe('the rate-limit countdown', () => {
  it('counts whole seconds up, never below zero, and nothing without a wait', () => {
    expect(secondsLeft(10_000, 0)).toBe(10)
    expect(secondsLeft(10_000, 9_001)).toBe(1)
    expect(secondsLeft(10_000, 12_000)).toBe(0)
    expect(secondsLeft(null, 5)).toBeNull()
  })
  it('the first frame of a new wait reads the clock again, not the time the bar was mounted', () => {
    const mounted = { until: null, now: 0 } // the bar mounted at 0 s
    // The run starts waiting 50 s later, for 30 s.
    const clock = clockFor(mounted, 80_000, () => 50_000)
    expect(clock).toEqual({ until: 80_000, now: 50_000 })
    expect(secondsLeft(clock.until, clock.now)).toBe(30)
    // The old reading would have shown 80 s.
    expect(secondsLeft(80_000, mounted.now)).toBe(80)
  })
  it('keeps the reading while the wait stays the same one', () => {
    const c = { until: 80_000, now: 51_000 }
    expect(clockFor(c, 80_000, () => 99_999)).toBe(c)
  })
})
