import { describe, expect, it } from 'vitest'
import { cutDiffers, initialSelection, isStale, migrateSelection, planBuild, previewShows } from './membership'
import { normalizeConfig } from '@/rag/chunker'
import { loadPrefsFrom } from './store'

const H = { a: 'h1', b: 'h2', c: 'h3' }
describe('planBuild', () => {
  it('adds ticked documents that are not indexed', () => {
    expect(planBuild(['a', 'b'], { a: 'h1' }, H, false)).toEqual({ add: ['b'], remove: [], resplit: [] })
  })
  it('removes indexed documents that are no longer ticked', () => {
    expect(planBuild(['a'], { a: 'h1', b: 'h2' }, H, false)).toEqual({ add: [], remove: ['b'], resplit: [] })
  })
  it('re-adds a document whose text changed', () => {
    expect(planBuild(['a'], { a: 'old' }, H, false).add).toEqual(['a'])
  })
  it('re-splits unchanged documents when the settings changed', () => {
    expect(planBuild(['a', 'b'], { a: 'h1' }, H, true)).toEqual({ add: ['b'], remove: [], resplit: ['a'] })
  })
  it('is not stale when ticks and database agree', () => {
    expect(isStale(planBuild(['a'], { a: 'h1' }, H, false))).toBe(false)
  })
  it('is stale when everything was unticked', () => {
    expect(isStale(planBuild([], { a: 'h1' }, H, false))).toBe(true)
  })
})
describe('migrateSelection', () => {
  it('ticks what the old version had already indexed', () => {
    expect(migrateSelection(['c'], ['a', 'b'])).toEqual(expect.arrayContaining(['a', 'b', 'c']))
    expect(migrateSelection([], [])).toEqual([])
  })
})

describe('initialSelection (the migration runs once per browser)', () => {
  const order = ['a', 'b', 'c']
  it('without the marker, ticks the indexed documents too', () => {
    expect(initialSelection(['c'], false, ['a', 'b'], order)).toEqual(['a', 'b', 'c'])
  })
  it('with the marker, an unticked indexed document stays unticked and is planned for removal', () => {
    const sel = initialSelection(['a'], true, ['a', 'b'], order)
    expect(sel).toEqual(['a'])
    expect(planBuild(sel, { a: 'h1', b: 'h2' }, H, false).remove).toEqual(['b'])
  })
  it('keeps corpus order and drops ids that are not in the corpus', () => {
    expect(initialSelection(['c', 'x', 'a'], true, [], order)).toEqual(['a', 'c'])
  })
})
describe('membership marker in the stored preferences', () => {
  it('is false for prefs saved by an older version and true when present', () => {
    expect(loadPrefsFrom(JSON.stringify({ settings: {}, selection: ['a'] })).selectionIsMembership).toBe(false)
    expect(loadPrefsFrom(JSON.stringify({ settings: {}, selection: ['a'], selectionIsMembership: true })).selectionIsMembership).toBe(true)
    expect(loadPrefsFrom(null).selectionIsMembership).toBe(false)
  })
})

describe('split preview (guide step "split")', () => {
  const preview = (docIds: string[], chunked: boolean) => ({
    selection: { docs: docIds.map((id) => ({ id })) },
    chunking: chunked ? { chunks: [] } : undefined,
  })
  it('counts only a finished preview that covers the document', () => {
    expect(previewShows(null, 'proces-04')).toBe(false)
    expect(previewShows(preview(['proces-04'], false), 'proces-04')).toBe(false)
    expect(previewShows(preview(['regal-01'], true), 'proces-04')).toBe(false)
    expect(previewShows(preview(['proces-04'], true), 'proces-04')).toBe(true)
  })
})

describe('cutDiffers', () => {
  const cut = { config: { chunkSize: 400, overlap: 60 }, labels: { section: false, meta: false } }
  const settings = { chunkSize: 400, overlap: 60, labelSection: false, labelMeta: false }
  it('is false while size, overlap and label match the cut on screen', () => {
    expect(cutDiffers(cut, settings)).toBe(false)
  })
  it('notices a changed size, overlap or label', () => {
    expect(cutDiffers(cut, { ...settings, chunkSize: 200 })).toBe(true)
    expect(cutDiffers(cut, { ...settings, overlap: 0 })).toBe(true)
    expect(cutDiffers(cut, { ...settings, labelSection: true })).toBe(true)
  })
  it('compares the normalised size and overlap, as the cut used them', () => {
    const normalised = { ...cut, config: normalizeConfig({ chunkSize: 400, overlap: 9999 }) }
    expect(cutDiffers(normalised, { ...settings, overlap: 9999 })).toBe(false)
  })
})
