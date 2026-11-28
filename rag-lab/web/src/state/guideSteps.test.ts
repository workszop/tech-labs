import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_UI, getState, setSettings, setUi } from './store'
import {
  chooseGuideStep, EXTRA_IDS, GUIDE_CLOSING, guideStepPart, initialGuideStep, isExtra, nextGuideStep, prevGuideStep,
  showGuideStep, STEP_IDS, stepPart, WORKSHOP_IDS,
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
