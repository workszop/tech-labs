// The tins of the manual inspection in stage 1.
import { shuffled, type Rng } from '../rng'
import type { Sample } from '../types'

const PER_KIND = 6
/** 6 good and 6 defective held-out photos in random order. Those of the previous attempt come back only when there are too few others. */
export function manualSet(samples: Sample[], previous: readonly string[], r: Rng): Sample[] {
  const seen = new Set(previous), photos = samples.filter((s) => s.pool === 'test' && s.source === 'photo')
  const take = (good: boolean) => shuffled(photos.filter((s) => (s.truth === 'good') === good), r).sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id))).slice(0, PER_KIND)
  return shuffled([...take(true), ...take(false)], r)
}
