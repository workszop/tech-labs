// Per-image feature cache (memory + IndexedDB): each picture passes through MobileNet once.
import { dbDeleteMany, dbEntries, dbPutMany } from '../db'
import { FEATURES } from './input'

const cache = new Map<string, Float32Array>()
let loaded: Promise<void> | null = null

// A picture can be replaced or the cache cleared while features are still being computed or read
// from disk. Every such event gets a number; a result that started earlier is not stored.
let clock = 0
let clearedAt = 0
const forgottenAt = new Map<string, number>()
export const cacheClock = () => clock
const stillValid = (id: string, startedAt: number) => startedAt >= clearedAt && startedAt >= (forgottenAt.get(id) ?? 0)

export function loadCache(): Promise<void> {
  return (loaded ??= (async () => {
    const startedAt = clock
    for (const [id, f] of await dbEntries<Float32Array>('features')) {
      if (f?.length === FEATURES && !cache.has(id) && stillValid(id, startedAt)) cache.set(id, f)
    }
  })().catch(() => undefined))
}
export const cachedFeatures = (id: string) => cache.get(id)
export function storeFeatures(items: [string, Float32Array][], startedAt: number) {
  const ok = items.filter(([id]) => stillValid(id, startedAt))
  ok.forEach(([id, f]) => cache.set(id, f))
  dbPutMany('features', ok).catch((e) => console.warn('feature cache not saved', e))
}
export function forgetFeatures(ids: string[]) {
  clock++
  for (const id of ids) { cache.delete(id); forgottenAt.set(id, clock) }
  dbDeleteMany('features', ids).catch((e) => console.warn('feature cache not cleaned', e))
}
export function clearFeatureCache() { clearedAt = ++clock; cache.clear(); forgottenAt.clear(); loaded = null }
