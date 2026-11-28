import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_UI, getState, setSettings, setUi } from './store'
import {
  chooseGuideStep, EXTRA_IDS, GUIDE_CLOSING, guideStepPart, initialGuideStep, isExtra, nextGuideStep, prevGuideStep,
  nextLabel, showGuideStep, STEP_IDS, stepPart, STRIP_AUTO_EXPAND_MIN_PX, stripExpansion, wayIn, WORKSHOP_IDS,
} from './guideSteps'

describe('guide steps: order and parts', () => {
  it('seven workshop steps, then two extras', () => {
    expect(WORKSHOP_IDS).toEqual(['sources', 'outdated', 'split', 'size', 'label', 'tests', 'log'])
    expect(EXTRA_IDS).toEqual(['map', 'compare'])
    expect(STEP_IDS).toEqual([...WORKSHOP_IDS, ...EXTRA_IDS])
    expect(GUIDE_CLOSING).toBe(STEP_IDS.length)
  })
  it('maps every step to the part where its work happens', () => {
    expect(Object.fromEntries(STEP_IDS.map((id) => [id, stepPart(id)]))).toEqual({
      sources: 'data',
      outdated: 'data',
      split: 'vectors',
      size: 'vectors',
      label: 'vectors',
      tests: 'benchmark',
      log: 'benchmark',
      map: 'vectors',
      compare: 'generator',
    })
  })
  it('the closing card belongs to no part', () => {
    expect(guideStepPart(GUIDE_CLOSING)).toBeNull()
    expect(guideStepPart(2)).toBe('vectors')
    expect(isExtra(7)).toBe(true)
    expect(isExtra(6)).toBe(false)
    expect(isExtra(GUIDE_CLOSING)).toBe(false)
  })
})

describe('the step to open with', () => {
  it('is the first step on a fresh start', () => {
    expect(initialGuideStep([])).toBe(0)
  })
  it('is the first workshop step that is not done', () => {
    expect(initialGuideStep(['sources', 'outdated'])).toBe(2)
    // A later step done out of order does not skip an earlier one.
    expect(initialGuideStep(['sources', 'tests'])).toBe(1)
    // Extras do not count.
    expect(initialGuideStep(['map', 'compare'])).toBe(0)
  })
  it('is the last workshop step when all seven are done', () => {
    expect(initialGuideStep([...WORKSHOP_IDS])).toBe(6)
    expect(initialGuideStep([...STEP_IDS])).toBe(6)
  })
})

describe('Back and Next', () => {
  it('clamp at the first step', () => {
    expect(prevGuideStep(0)).toBe(0)
    expect(prevGuideStep(3)).toBe(2)
  })
  it('Next walks the workshop steps and goes from the last one to the closing card', () => {
    expect(nextGuideStep(0)).toBe(1)
    expect(nextGuideStep(5)).toBe(6)
    expect(nextGuideStep(6)).toBe(GUIDE_CLOSING)
    expect(nextGuideStep(GUIDE_CLOSING)).toBe(GUIDE_CLOSING)
    expect(prevGuideStep(GUIDE_CLOSING)).toBe(6)
  })
  it('never reach the extras from the workshop steps', () => {
    const seen = new Set<number>()
    let i = 0
    for (let n = 0; n < 20; n++) {
      seen.add(i)
      i = nextGuideStep(i)
    }
    for (let n = 0; n < 20; n++) {
      seen.add(i)
      i = prevGuideStep(i)
    }
    expect([...seen].some(isExtra)).toBe(false)
  })
  it('the extras lead back to the closing card', () => {
    expect(nextGuideStep(7)).toBe(8)
    expect(nextGuideStep(8)).toBe(GUIDE_CLOSING)
    expect(prevGuideStep(7)).toBe(GUIDE_CLOSING)
    expect(prevGuideStep(8)).toBe(7)
  })
})

describe('choosing a step', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    setSettings({ view: 'students' })
    setUi({ ...DEFAULT_UI })
  })
  it('opens the part of the step and sets the current step', () => {
    vi.stubGlobal('document', { querySelector: () => ({ scrollTo: () => {} }) })
    chooseGuideStep(2)
    expect(getState().ui).toMatchObject({ part: 'vectors', guideStep: 2 })
    chooseGuideStep(nextGuideStep(2))
    expect(getState().ui).toMatchObject({ part: 'vectors', guideStep: 3 })
    chooseGuideStep(5)
    expect(getState().ui).toMatchObject({ part: 'benchmark', guideStep: 5 })
    chooseGuideStep(8)
    expect(getState().ui).toMatchObject({ part: 'generator', guideStep: 8 })
  })
  it('the closing card keeps the part on screen', () => {
    setUi({ part: 'benchmark', guideStep: 6 })
    chooseGuideStep(GUIDE_CLOSING)
    expect(getState().ui).toMatchObject({ part: 'benchmark', guideStep: GUIDE_CLOSING })
  })
  it('never touches the view, in either face', () => {
    vi.stubGlobal('document', { querySelector: () => ({ scrollTo: () => {} }) })
    for (const view of ['students', 'tech'] as const) {
      setSettings({ view })
      const before = getState().settings
      chooseGuideStep(0)
      chooseGuideStep(4)
      showGuideStep(6)
      expect(getState().settings).toBe(before)
      expect(getState().settings.view).toBe(view)
    }
  })
  it('showing a step (the Tech face guide tab) changes the step only', () => {
    setUi({ part: 'case', caseTechTab: 'guide', guideStep: 0 })
    showGuideStep(3)
    expect(getState().ui).toMatchObject({ part: 'case', caseTechTab: 'guide', guideStep: 3 })
  })
  it('ignores an index out of range', () => {
    setUi({ guideStep: 2 })
    chooseGuideStep(42)
    chooseGuideStep(-1)
    expect(getState().ui.guideStep).toBe(2)
  })
})

describe('the Next word and the way forward', () => {
  const LAST = WORKSHOP_IDS.length - 1
  it('Next says Finish on the last workshop step and Summary on the last extra', () => {
    expect(nextLabel(0)).toBe('next')
    expect(nextLabel(LAST)).toBe('finish')
    expect(nextLabel(WORKSHOP_IDS.length)).toBe('next') // the first extra goes to the second
    expect(nextLabel(GUIDE_CLOSING - 1)).toBe('closing')
  })
  it('a fresh start says Start; later an undone step says Continue with step N in its part', () => {
    expect(wayIn(0, false, 0)).toEqual({ target: 0, next: false, label: { kind: 'start' } })
    expect(wayIn(0, false, 2)).toEqual({ target: 0, next: false, label: { kind: 'continueWith', step: 1, part: 'data' } })
    expect(wayIn(2, false, 2)).toEqual({ target: 2, next: false, label: { kind: 'continueWith', step: 3, part: 'vectors' } })
  })
  it('an undone extra opens its part', () => {
    expect(wayIn(GUIDE_CLOSING - 1, false, 7)).toEqual({ target: GUIDE_CLOSING - 1, next: false, label: { kind: 'openPart', part: 'generator' } })
  })
  it('a done step goes on to the next one', () => {
    expect(wayIn(1, true, 2)).toEqual({ target: 2, next: true, label: { kind: 'continueWith', step: 3, part: 'vectors' } })
    expect(wayIn(WORKSHOP_IDS.length, true, 7)).toEqual({ target: WORKSHOP_IDS.length + 1, next: true, label: { kind: 'openPart', part: 'generator' } })
  })
  it('leaving for the closing card uses the word Next uses there', () => {
    expect(wayIn(LAST, true, 7)).toMatchObject({ target: GUIDE_CLOSING, next: true, label: { kind: 'finish' } })
    expect(wayIn(GUIDE_CLOSING - 1, true, 7)).toMatchObject({ target: GUIDE_CLOSING, next: true, label: { kind: 'closing' } })
    expect(wayIn(GUIDE_CLOSING - 1, true, 7).label.kind).toBe(nextLabel(GUIDE_CLOSING - 1))
  })
})

describe('the strip opening by itself', () => {
  const wide = STRIP_AUTO_EXPAND_MIN_PX
  it('opens the first time a step is shown on its own part, from the sm width up', () => {
    expect(stripExpansion({ step: 2, stepChanged: true, part: 'vectors', seen: false, width: 1280 })).toEqual({ expanded: true, markSeen: true })
    expect(stripExpansion({ step: 2, stepChanged: false, part: 'vectors', seen: false, width: wide })).toEqual({ expanded: true, markSeen: true })
  })
  it('stays closed on a phone, also on the first arrival (the part comes first)', () => {
    expect(stripExpansion({ step: 2, stepChanged: true, part: 'vectors', seen: false, width: 390 })).toEqual({ expanded: false, markSeen: true })
    expect(stripExpansion({ step: 2, stepChanged: false, part: 'vectors', seen: false, width: wide - 1 })).toEqual({ expanded: null, markSeen: true })
  })
  it('does not open again for a step already shown on its part', () => {
    expect(stripExpansion({ step: 2, stepChanged: false, part: 'vectors', seen: true, width: 1280 })).toEqual({ expanded: null, markSeen: false })
  })
  it('closes when the step changes on another part, and leaves it alone otherwise', () => {
    expect(stripExpansion({ step: 2, stepChanged: true, part: 'data', seen: false, width: 1280 })).toEqual({ expanded: false, markSeen: false })
    expect(stripExpansion({ step: 2, stepChanged: false, part: 'data', seen: false, width: 1280 })).toEqual({ expanded: null, markSeen: false })
  })
  it('the closing card has no part of its own and never opens by itself', () => {
    expect(stripExpansion({ step: GUIDE_CLOSING, stepChanged: true, part: 'benchmark', seen: false, width: 1280 })).toEqual({ expanded: false, markSeen: false })
  })
})
