import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, loadPrefsFrom, getState, prefsJson, setSettings, setUi } from './store'
import { goTo, openGuide, PARTS, partMark, partMarkText, showRunDetails, toggleFolder } from './nav'
import { en } from '@/i18n/en'
import { pl } from '@/i18n/pl'

describe('stored preferences', () => {
  it('opens with the Students face when the stored prefs come from the old version', () => {
    const old = JSON.stringify({ settings: { lang: 'en', chunkSize: 300, showAllScores: true, showRetrievalDetails: false }, selection: ['proces-04'] })
    const p = loadPrefsFrom(old)
    expect(p.settings.view).toBe('students')
    expect(p.settings.chunkSize).toBe(300)
    expect(p.selection).toEqual(['proces-04'])
    // The two retrieval toggles of the removed settings dialog are dropped.
    expect('showAllScores' in p.settings).toBe(false)
    expect('showRetrievalDetails' in p.settings).toBe(false)
  })
  it('keeps a stored Tech face', () => {
    expect(loadPrefsFrom(JSON.stringify({ settings: { view: 'tech' }, selection: [] })).settings.view).toBe('tech')
  })
  it('falls back to defaults on broken JSON and on null', () => {
    expect(loadPrefsFrom('{oops').settings).toEqual(DEFAULT_SETTINGS)
    expect(loadPrefsFrom(null).selection).toEqual([])
  })
  it('rejects an unknown view value', () => {
    expect(loadPrefsFrom(JSON.stringify({ settings: { view: 'admin' } })).settings.view).toBe('students')
  })
  it('round-trips the guide position, its ticks and the runs-export tick', () => {
    const s = getState()
    const raw = prefsJson({ ...s, ui: { ...s.ui, guideStep: 4, guideDone: ['sources', 'outdated', 'split'], guideTries: ['size:0'], benchExported: true } }, true)
    expect(loadPrefsFrom(raw).guide).toEqual({ step: 4, done: ['sources', 'outdated', 'split'], tries: ['size:0'], benchExported: true })
  })
  it('opens the guide at step 1 with no ticks when the stored prefs come from a version without them', () => {
    const p = loadPrefsFrom(JSON.stringify({ settings: { chunkSize: 300 }, selection: ['proces-04'], selectionIsMembership: true }))
    expect(p.guide).toEqual({ step: 0, done: [], tries: [], benchExported: false })
    expect(loadPrefsFrom(null).guide).toEqual({ step: 0, done: [], tries: [], benchExported: false })
    expect(loadPrefsFrom('{oops').guide).toEqual({ step: 0, done: [], tries: [], benchExported: false })
  })
  it('drops a stored guide position or tick it does not know', () => {
    const bad = (guide: unknown) => loadPrefsFrom(JSON.stringify({ settings: {}, selection: [], guide })).guide
    expect(bad({ step: 99, done: ['sources', 'nope', 3], benchExported: 'yes' })).toEqual({ step: 0, done: ['sources'], tries: [], benchExported: false })
    expect(bad({ step: 2.5, done: 'sources' })).toEqual({ step: 0, done: [], tries: [], benchExported: false })
    expect(bad({ step: 9, done: ['map', 'map'] })).toEqual({ step: 9, done: ['map'], tries: [], benchExported: false })
    expect(bad({ step: 5, done: ['size'], tries: ['size:1', 'size:1', 'size:9', 'tests:0', 4] })).toEqual({ step: 5, done: ['size'], tries: ['size:1'], benchExported: false })
    expect(bad(null)).toEqual({ step: 0, done: [], tries: [], benchExported: false })
  })
})

describe('part marks', () => {
  it('lists the five parts in order', () => {
    expect(PARTS).toEqual(['case', 'data', 'vectors', 'generator', 'benchmark'])
  })
  it('counts ticked documents and stored fragments, and hides zero', () => {
    const s = getState()
    expect(partMark('data', { ...s, selection: ['a', 'b'] })).toEqual({ unit: 'documents', n: 2 })
    expect(partMark('data', { ...s, selection: [] })).toBeNull()
    expect(partMark('generator', s)).toBeNull()
  })
  it('gives each mark its unit and its text in both languages', () => {
    expect(partMarkText({ unit: 'documents', n: 4 }, pl.shell.partMarks)).toEqual({ short: '4 dokumenty', long: 'W bazie wiedzy: 4 dokumenty' })
    expect(partMarkText({ unit: 'fragments', n: 31 }, en.shell.partMarks).short).toBe('31 chunks')
    expect(partMarkText({ unit: 'passed', n: 17, total: 20, partial: false }, pl.shell.partMarks).short).toBe('17/20')
    expect(partMarkText({ unit: 'passed', n: 1, total: 4, partial: true }, en.shell.partMarks)).toEqual({ short: '1/4 partial', long: 'Latest benchmark run: 1 of 4 passed, partial run' })
  })
})

describe('full details of an answer', () => {
  it('opens the Retrieval tab of the Case part for that answer and leaves the view alone', () => {
    expect(getState().ui.caseTechTab).toBe('retrieval')
    const view = getState().settings.view
    showRunDetails('run-1')
    expect(getState().ui.part).toBe('case')
    expect(getState().ui.caseTechTab).toBe('retrieval')
    expect(getState().activeRunId).toBe('run-1')
    expect(getState().settings.view).toBe(view)
  })
})

describe('goTo keeps the place', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })
  it('scrolls to the top only when the part changes', () => {
    const scrollTo = vi.fn()
    vi.stubGlobal('document', { querySelector: () => ({ scrollTo }) })
    goTo('data')
    expect(scrollTo).toHaveBeenCalledTimes(1)
    goTo('data') // an action inside the part (preview, build) must not throw the user to the top
    expect(scrollTo).toHaveBeenCalledTimes(1)
    goTo('vectors')
    expect(scrollTo).toHaveBeenCalledTimes(2)
    expect(getState().ui.part).toBe('vectors')
  })
})

describe('the header guide button', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    setSettings({ view: 'students' })
    setUi({ part: 'case', caseTechTab: 'retrieval' })
  })
  it('Tech face: selects the Guide tab of the Case part and leaves the view alone', () => {
    setSettings({ view: 'tech' })
    setUi({ part: 'benchmark', caseTechTab: 'pipeline' })
    openGuide()
    expect(getState().ui).toMatchObject({ part: 'case', caseTechTab: 'guide' })
    expect(getState().settings.view).toBe('tech')
  })
  it('Students face: opens the Case part from its top, also when already there', () => {
    const scrollTo = vi.fn()
    vi.stubGlobal('document', { querySelector: () => ({ scrollTo }) })
    setUi({ part: 'case', caseTechTab: 'pipeline' })
    openGuide()
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(getState().ui.caseTechTab).toBe('pipeline')
    expect(getState().settings.view).toBe('students')
  })
})

describe('folders in the Data part', () => {
  it('keep their open state in the app state while the app is open', () => {
    setUi({ openFolders: [] })
    toggleFolder('complaints')
    toggleFolder('quality')
    expect(getState().ui.openFolders).toEqual(['complaints', 'quality'])
    toggleFolder('complaints')
    expect(getState().ui.openFolders).toEqual(['quality'])
  })
})
