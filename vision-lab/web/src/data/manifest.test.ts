import { readdirSync, readFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { isStarterScene, photoSamples, starterScenes } from './seed'
import { CLASSES, STRESS_KINDS } from '../types'

const DIR = 'public/data/red/'
const text = readFileSync('public/data/manifest.json', 'utf8')
const items = (JSON.parse(text) as { sets: { red: { id: string; split: string; type: string }[] } }).sets.red
const photos = () => { vi.stubGlobal('fetch', async () => new Response(text)); return photoSamples().finally(() => vi.unstubAllGlobals()) }

describe('photo manifest', () => {
  it('lists exactly the files that exist, once each', () => {
    expect(new Set(items.map((x) => x.id)).size).toBe(items.length)
    expect(readdirSync(DIR).sort()).toEqual(items.map((x) => `${x.id}.webp`).sort())
    for (const x of items) expect(statSync(`${DIR}${x.id}.webp`).size).toBeGreaterThan(1000)
  })
  it('uses only known splits and types, and every type occurs in every split', () => {
    for (const split of ['train', 'val', 'test']) expect(new Set(items.filter((x) => x.split === split).map((x) => x.type))).toEqual(new Set(['ok', 'dent', 'label', 'code']))
    expect(items.every((x) => ['train', 'val', 'test'].includes(x.split) && x.id.startsWith(x.split))).toBe(true)
  })
  it('no picture occurs twice under different names', () => {
    expect(new Set(items.map((x) => createHash('sha256').update(readFileSync(`${DIR}${x.id}.webp`)).digest('hex'))).size).toBe(items.length)
  })
  it('a missing list is an error, not an empty lab', async () => {
    vi.stubGlobal('fetch', async () => new Response('not found', { status: 404 }))
    await expect(photoSamples()).rejects.toThrow('404'); vi.unstubAllGlobals()
  })
})

describe('no leakage in the starting dataset', () => {
  it('no tin or scene is in more than one of: training pool, test set, stress sets', async () => {
    const all = [...(await photos()), ...starterScenes()]
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length)
    const poolOf = new Map<string, string>()
    for (const s of all) { expect(poolOf.get(s.group) ?? s.pool).toBe(s.pool); poolOf.set(s.group, s.pool) }
  })
  it('no synthetic tin of the held-out sets is also in the training pool', () => {
    const scenes = starterScenes(), dev = new Set(scenes.filter((s) => s.pool === 'dev').map((s) => s.tin.seed))
    expect(scenes.filter((s) => s.pool !== 'dev' && dev.has(s.tin.seed))).toEqual([])
  })
  it('held-out photos carry a reference label, training photos start unlabelled', async () => {
    for (const s of await photos()) expect(s.label).toBe(s.pool === 'dev' ? null : s.truth)
  })
  it('the test set and every stress set cover all seven classes; unseen packaging is really unseen', () => {
    const scenes = starterScenes(), classes = (l: typeof scenes) => new Set(l.map((s) => s.tin.defect)).size
    expect(classes(scenes.filter((s) => s.pool === 'test'))).toBe(CLASSES.length)
    for (const k of STRESS_KINDS) expect(classes(scenes.filter((s) => s.stress === k))).toBe(CLASSES.length)
    const known = new Set(scenes.filter((s) => s.pool === 'dev').map((s) => s.tin.design))
    expect(scenes.filter((s) => s.stress === 'packaging').some((s) => known.has(s.tin.design))).toBe(false)
  })
  it('the starter scenes are the same on every start', () => { expect(starterScenes()).toEqual(starterScenes()) })
  it('starter scenes are recognised by id, generated ones are not', () => {
    const s = (id: string) => ({ id, source: 'synthetic' }) as Parameters<typeof isStarterScene>[0]
    expect(starterScenes().every((x) => isStarterScene(s(x.id)))).toBe(true); expect(isStarterScene(s('gen-1'))).toBe(false)
  })
})
