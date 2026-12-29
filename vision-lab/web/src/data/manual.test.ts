import { describe, expect, it } from 'vitest'
import { manualSet } from './manual'
import { rng } from '../rng'
import { sample } from '../testutil'

const photos = (n: number) => Array.from({ length: n }, (_, i) => sample(`p${i}`, i % 2 ? 'dent' : 'good', undefined, { pool: 'test', source: 'photo' }))
const others = [sample('dev', 'good', null, { source: 'photo' }), sample('syn', 'dent', 'dent', { pool: 'test' })]

describe('the tins of the manual inspection', () => {
  it('6 good and 6 defective held-out photos', () => {
    const set = manualSet([...photos(40), ...others], [], rng(1))
    expect(new Set(set.map((s) => s.id)).size).toBe(12); expect(set.filter((s) => s.truth === 'good')).toHaveLength(6); expect(set.every((s) => s.id.startsWith('p'))).toBe(true)
  })
  it('the next attempt shows other tins', () => {
    for (let k = 0; k < 20; k++) {
      const a = manualSet(photos(40), [], rng(k + 1)).map((s) => s.id), b = manualSet(photos(40), a, rng(k + 100)).map((s) => s.id)
      expect(b.filter((id) => a.includes(id))).toEqual([])
    }
  })
  it('too few photos for a new set: fills up with known ones', () => {
    const a = manualSet(photos(16), [], rng(1)).map((s) => s.id), b = manualSet(photos(16), a, rng(2)).map((s) => s.id)
    expect(new Set(b).size).toBe(12); expect(b.filter((id) => !a.includes(id))).toHaveLength(4)
  })
})
