/**
 * The workshop guide as one step at a time: the order of the steps, the part each one works in, and
 * moving between them. No React here; the step definitions (`done`, `run`, icons) live in
 * features/Guide.tsx, the texts in the dictionaries (`shell.guide.steps[id]`).
 *
 * `ui.guideStep` is an index into STEP_IDS (the seven workshop steps, then the two extras) or
 * GUIDE_CLOSING, the short closing card after the last workshop step.
 */
import { goTo } from './nav'
import { getState, setUi, type Part } from './store'

export const WORKSHOP_IDS = ['sources', 'outdated', 'split', 'size', 'label', 'tests', 'log'] as const
export const EXTRA_IDS = ['map', 'compare'] as const
export type GuideStepId = (typeof WORKSHOP_IDS)[number] | (typeof EXTRA_IDS)[number]
export const STEP_IDS: readonly GuideStepId[] = [...WORKSHOP_IDS, ...EXTRA_IDS]
/** The closing card: what was done, the export of the runs, the two extras. */
export const GUIDE_CLOSING = STEP_IDS.length

const LAST_WORKSHOP = WORKSHOP_IDS.length - 1
const FIRST_EXTRA = WORKSHOP_IDS.length

/** Where the work of each step happens: choosing the step opens this part. */
const STEP_PART: Record<GuideStepId, Part> = {
  sources: 'data',
  outdated: 'data',
  split: 'vectors',
  size: 'vectors',
  label: 'vectors',
  tests: 'benchmark',
  log: 'benchmark',
  map: 'vectors',
  compare: 'generator',
}

export function stepPart(id: GuideStepId): Part {
  return STEP_PART[id]
}

/** The part of the step at index `i`; null for the closing card. */
export function guideStepPart(i: number): Part | null {
  const id = STEP_IDS[i]
  return id ? STEP_PART[id] : null
}

export function isExtra(i: number): boolean {
  return i >= FIRST_EXTRA && i < GUIDE_CLOSING
}

/** The step to open with: the first workshop step not done yet; the last one when all seven are done. */
export function initialGuideStep(doneIds: readonly string[]): number {
  const i = WORKSHOP_IDS.findIndex((id) => !doneIds.includes(id))
  return i === -1 ? LAST_WORKSHOP : i
}

/**
 * Next: through the workshop steps, from the last one to the closing card. The extras are reached only
 * from the closing card or the "More" section; from an extra, Next goes to the other one, then back to the closing card.
 */
export function nextGuideStep(i: number): number {
  if (i < LAST_WORKSHOP) return i + 1
  if (i === LAST_WORKSHOP || i === GUIDE_CLOSING) return GUIDE_CLOSING
  return i + 1 // an extra: the next extra, or GUIDE_CLOSING after the last one
}

/** Back: the previous workshop step (clamped at the first); from the closing card the last step; from the first extra the closing card. */
export function prevGuideStep(i: number): number {
  if (i <= 0) return 0
  if (i <= LAST_WORKSHOP) return i - 1
  if (i === GUIDE_CLOSING) return LAST_WORKSHOP
  return i === FIRST_EXTRA ? GUIDE_CLOSING : i - 1
}

const valid = (i: number) => Number.isInteger(i) && i >= 0 && i <= GUIDE_CLOSING

/** Make step `i` the current one without leaving the screen (the Tech face's Guide tab). */
export function showGuideStep(i: number): void {
  if (!valid(i) || getState().ui.guideStep === i) return
  setUi({ guideStep: i })
}

/** Make step `i` the current one and open its part (the closing card keeps the part on screen). The view never changes. */
export function chooseGuideStep(i: number): void {
  if (!valid(i)) return
  showGuideStep(i)
  const part = guideStepPart(i)
  if (part) goTo(part)
}
