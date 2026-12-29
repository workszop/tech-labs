/**
 * The ids of the guide steps, with no imports, so the store can check a stored guide position against them
 * (state/guideSteps.ts imports the store and re-exports these).
 */
export const WORKSHOP_IDS = ['sources', 'refund', 'outdated', 'personal', 'split', 'size', 'label', 'diagnose', 'fixes', 'tests', 'log'] as const
export const EXTRA_IDS = ['map', 'compare', 'threshold'] as const
export type GuideStepId = (typeof WORKSHOP_IDS)[number] | (typeof EXTRA_IDS)[number]
export const STEP_IDS: readonly GuideStepId[] = [...WORKSHOP_IDS, ...EXTRA_IDS]
/** The closing card: what was done, the export of the runs, the extras. */
export const GUIDE_CLOSING = STEP_IDS.length
