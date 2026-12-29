import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { cacheClock, cachedFeatures, clearFeatureCache, forgetFeatures, loadCache, storeFeatures } from './cache'
import { dbDeleteMany, dbEntries, dbPutMany, dbWipe } from '../db'
import { FEATURES } from './input'

const f = (v: number) => new Float32Array(FEATURES).fill(v)
beforeEach(async () => { clearFeatureCache(); await dbWipe() })

describe('feature cache', () => {
  it('keys and values belong together while other writes are going on', async () => {
    await dbPutMany('features', Array.from({ length: 40 }, (_, i) => [`k${String(i).padStart(2, '0')}`, f(i)]))
    const reads = Array.from({ length: 20 }, async (_, i) => { const e = dbEntries<Float32Array>('features'); await dbDeleteMany('features', [`k${String(i).padStart(2, '0')}`]); return e })
    for (const entries of await Promise.all(reads)) for (const [k, v] of entries) expect(v[0]).toBe(Number(k.slice(1)))
  })
  it('loads what was stored and ignores vectors of another size', async () => {
    await dbPutMany('features', [['a', f(1)], ['old', new Float32Array(3)]])
    await loadCache()
    expect(cachedFeatures('a')![0]).toBe(1); expect(cachedFeatures('old')).toBeUndefined()
  })
  it('a picture replaced while its features were computed does not get the old ones', async () => {
    const t = cacheClock(); forgetFeatures(['a']); storeFeatures([['a', f(1)], ['b', f(2)]], t)
    expect(cachedFeatures('a')).toBeUndefined(); expect(cachedFeatures('b')).toBeDefined()
    storeFeatures([['a', f(3)]], cacheClock()); expect(cachedFeatures('a')![0]).toBe(3)
  })
  it('clearing wins over a load and a computation that are still running', async () => {
    await dbPutMany('features', [['a', f(1)]])
    const loading = loadCache(), t = cacheClock(); clearFeatureCache(); storeFeatures([['b', f(2)]], t); await loading
    expect(cachedFeatures('a')).toBeUndefined(); expect(cachedFeatures('b')).toBeUndefined()
  })
})
