/** The rate-limit countdown of a benchmark run: pure parts of RunBar's clock. */

export interface Clock {
  /** The wait this reading belongs to (its deadline), or null without a wait. */
  until: number | null
  /** When the clock was read (ms). */
  now: number
}

/** Whole seconds left until `until` at `now`; null without a wait. */
export function secondsLeft(until: number | null, now: number): number | null {
  return until === null ? null : Math.max(0, Math.ceil((until - now) / 1000))
}

/**
 * The clock to render with: the stored reading while the wait is the same one, a fresh reading as soon
 * as the deadline changes. Without this, the first frame of a new wait would count from the time the
 * bar was mounted (or the previous wait ended) and show too many seconds.
 */
export function clockFor(prev: Clock, until: number | null, now: () => number): Clock {
  return prev.until === until ? prev : { until, now: now() }
}
