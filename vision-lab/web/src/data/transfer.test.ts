import { describe, expect, it } from 'vitest'
import { csvCell, datasetFile, parseDataset, runsCsv } from './transfer'
import { run, sample } from '../testutil'
import { summarize } from '../ml/metrics'

const DATA = 'data:image/jpeg;base64,AAAA'
const existing = [sample('red-1', 'good', null, { source: 'photo' }), sample('syn-dev-1', 'dent', null), sample('syn-test-1', 'dent', 'dent', { pool: 'test', group: 'gt' })]
const file = (photos: unknown[], images: unknown[], extra = {}) => JSON.stringify({ kind: 'rybex-vision-dataset', version: 1, photos, images, ...extra })
const image = (extra = {}) => ({ id: 'u1', source: 'upload', pool: 'dev', group: 'u1', truth: null, label: 'good', selected: true, removed: false, meta: {}, addedAt: 5, data: DATA, ...extra })

describe('dataset file', () => {
  it('round trip: decisions for known pictures, bytes only for the student\'s own', () => {
    const { blob: _b, url: _u, ...own } = sample('u1', null, 'defect', { source: 'upload' })
    const text = datasetFile('basic', [{ ...existing[0], label: 'defect' }, { ...existing[1], removed: true }], [{ ...own, data: DATA }])
    const p = parseDataset(text, existing)
    expect(p.skipped).toBe(0)
    expect(p.decisions.get('red-1')).toEqual({ label: 'defect', selected: true, removed: false })
    expect(parseDataset(datasetFile('basic', [sample('red-1', 'dent', 'good', { by: 'own', flipped: true })], []), [sample('red-1', 'dent')]).decisions.get('red-1')).toMatchObject({ by: 'own', flipped: true })
    expect(p.decisions.get('syn-dev-1')!.removed).toBe(true)
    expect(p.images.map((i) => i.sample.id)).toEqual(['u1'])
  })
  it('reads version 1, which embedded the starter images too', () => {
    expect(parseDataset(file([], [image({ id: 'syn-dev-1', group: 'syn-dev-1', source: 'synthetic', truth: 'dent' })]), existing).images).toHaveLength(1)
  })
  it('never lets a file into the held-out sets', () => {
    const p = parseDataset(file([{ id: 'syn-test-1', label: 'good' }], [image({ pool: 'test' }), image({ id: 'syn-test-1' }), image({ id: 'x', group: 'gt' })]), existing)
    expect(p.images).toHaveLength(0); expect(p.decisions.size).toBe(0); expect(p.skipped).toBe(4)
  })
  it('skips entries that do not fit', () => {
    const bad = [null, 7, {}, image({ data: 'https://example.com/a.jpg' }), image({ data: 'data:text/html;base64,AAAA' }), image({ data: 'data:image/svg+xml;base64,AAAA' }), image({ label: 'cat' }), image({ truth: 'defect' }), image({ source: 'web' }), image({ id: '' })]
    const p = parseDataset(file([{ id: 'red-1', label: 'cat' }, { id: 'nobody', label: null }], [...bad, image(), image()]), existing)
    expect(p.images).toHaveLength(1); expect(p.skipped).toBe(bad.length + 1 + 2)
  })
  it('keeps only known metadata', () => {
    const m = parseDataset(file([], [image({ meta: { lighting: 'dim', design: 'x', yaw: 'a', evil: 1 } })]), existing).images[0].sample.meta
    expect(JSON.parse(JSON.stringify(m))).toEqual({ lighting: 'dim' })
  })
  it('refuses other files', () => { for (const t of ['[]', 'null', '{"kind":"x"}', 'nonsense']) expect(() => parseDataset(t, existing)).toThrow() })
})

describe('CSV', () => {
  it('quotes and neutralizes text cells, leaves numbers alone', () => {
    expect(csvCell('a,b')).toBe('"a,b"'); expect(csvCell('say "x"')).toBe('"say ""x"""'); expect(csvCell('a\nb')).toBe('"a\nb"')
    for (const c of ['=1+1', '+1', '-1', '@x']) expect(csvCell(c)).toBe(`'${c}`)
    expect(csvCell('=A1,B1')).toBe('"\'=A1,B1"')
    expect(csvCell(-1.5)).toBe('-1.5'); expect(csvCell(NaN)).toBe(''); expect(csvCell(undefined)).toBe('')
  })
  it('a model that rejected nothing has an empty precision, not 0', () => {
    const [head, row] = runsCsv([run('a', { test: summarize([0.1, 0.2], [true, false], 0.5) })]).split('\r\n').map((l) => l.split(','))
    expect(row[head.indexOf('test_precision')]).toBe(''); expect(row[head.indexOf('test_recall')]).toBe('0')
  })
  it('every row has the columns of the header, whatever a run is called', () => {
    const [head, row] = runsCsv([run('a', { name: '=HYPERLINK("x")' })]).split('\r\n')
    expect(row.startsWith('"\'=HYPERLINK(""x"")"')).toBe(true)
    expect(row.split(',').length).toBe(head.split(',').length)
    expect(head).toContain('balance_classes')
  })
})
