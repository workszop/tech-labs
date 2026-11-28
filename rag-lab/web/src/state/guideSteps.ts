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

// ---------------------------------------------------------------- labels and the strip (pure rules for features/Guide.tsx)

/** Which word the Next button of step `i` shows: "Finish" on the last workshop step, "Summary" on the last extra. */
export type NextLabel = 'next' | 'finish' | 'closing'
export function nextLabel(i: number): NextLabel {
  if (i === LAST_WORKSHOP) return 'finish'
  if (i === GUIDE_CLOSING - 1) return 'closing'
  return 'next'
}

/** What the Students face's way-forward button says; features/Guide.tsx turns it into words. */
export type WayLabel =
  | { kind: 'start' }
  | { kind: 'continueWith'; step: number; part: Part }
  | { kind: 'openPart'; part: Part }
  | { kind: 'finish' }
  | { kind: 'closing' }

/**
 * The Students face's way forward from the Case part: into the current step's part ("Start" on a fresh
 * start, then "Continue with step N (part)", "Open <part>" for an extra); once the step is done, on to the
 * next step, with the same word Next uses when the next one is the closing card.
 * Not for the closing card itself (it has Back only).
 */
export function wayIn(i: number, done: boolean, doneCount: number): { target: number; next: boolean; label: WayLabel } {
  if (done) {
    const target = nextGuideStep(i)
    const part = guideStepPart(target)
    const label: WayLabel =
      target === GUIDE_CLOSING || !part ? { kind: nextLabel(i) === 'closing' ? 'closing' : 'finish' } : isExtra(target) ? { kind: 'openPart', part } : { kind: 'continueWith', step: target + 1, part }
    return { target, next: true, label }
  }
  const part = guideStepPart(i)!
  const label: WayLabel = isExtra(i) ? { kind: 'openPart', part } : i === 0 && doneCount === 0 ? { kind: 'start' } : { kind: 'continueWith', step: i + 1, part }
  return { target: i, next: false, label }
}

/** The width from which the strip may open itself (Tailwind's `sm`): below it the part's own controls come first. */
export const STRIP_AUTO_EXPAND_MIN_PX = 640

/**
 * Should the strip's text open or close now? It opens by itself the first time a step is shown on its own
 * part, but only from the `sm` width up (on a phone the open text would push the part's main control
 * below the fold; the participant can still open it). It closes when the step changes otherwise, and is
 * left as the participant set it in every other case. `seen` is whether this step was already shown on its part.
 */
export function stripExpansion(a: { step: number; stepChanged: boolean; part: Part; seen: boolean; width: number }): { expanded: boolean | null; markSeen: boolean } {
  const firstOnItsPart = guideStepPart(a.step) === a.part && !a.seen
  if (firstOnItsPart && a.width >= STRIP_AUTO_EXPAND_MIN_PX) return { expanded: true, markSeen: true }
  return { expanded: a.stepChanged ? false : null, markSeen: firstOnItsPart }
}
