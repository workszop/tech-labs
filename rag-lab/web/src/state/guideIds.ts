import type { Lang } from '@shared/api-types'

/**
 * The ids of the guide steps, with no imports but a type, so the store can check a stored guide position against them
 * (state/guideSteps.ts imports the store and re-exports these).
 */
export const WORKSHOP_IDS = ['sources', 'refund', 'outdated', 'personal', 'split', 'size', 'label', 'diagnose', 'fixes', 'tests', 'log'] as const
export const EXTRA_IDS = ['map', 'compare', 'threshold'] as const
export type GuideStepId = (typeof WORKSHOP_IDS)[number] | (typeof EXTRA_IDS)[number]
export const STEP_IDS: readonly GuideStepId[] = [...WORKSHOP_IDS, ...EXTRA_IDS]
/**
 * Steps made of several attempts: how many each needs before it is done. The attempts themselves are in
 * state/guideChecks.ts. A finished attempt is kept as "size:1" (`ui.guideTries`), so a reload, a cleared
 * chat or a language switch does not send the team back to the first one.
 */
export const STEP_TRIES: Partial<Record<GuideStepId, number>> = { outdated: 2, personal: 2, size: 3, fixes: 3 }
export const tryKey = (id: GuideStepId, k: number): string => `${id}:${k}`
export const TRY_KEYS: readonly string[] = STEP_IDS.flatMap((id) => Array.from({ length: STEP_TRIES[id] ?? 0 }, (_, k) => tryKey(id, k)))
/** A chunk size with its overlap, in tokens. */
export type Split = { chunkSize: number; overlap: number }
/**
 * The splits of the experiments about the complaint procedure. English says the same in about half the tokens, and its
 * section on food safety is short: at 400 tokens the rule and its 24 hours always share one fragment, so nothing goes
 * missing. The English steps therefore cut shorter. Measured with the real embeddings; scripts/guide-live-check.mjs repeats it.
 * `one` is the split at which the draft wins the refund question with a single fragment in the context.
 */
export const GUIDE_SPLITS: Record<Lang, { base: Split; one: Split; long: Split }> = {
  pl: { base: { chunkSize: 400, overlap: 60 }, one: { chunkSize: 200, overlap: 30 }, long: { chunkSize: 800, overlap: 100 } },
  en: { base: { chunkSize: 100, overlap: 10 }, one: { chunkSize: 100, overlap: 10 }, long: { chunkSize: 200, overlap: 30 } },
}
/** The closing card: what was done, the export of the runs, the extras. */
export const GUIDE_CLOSING = STEP_IDS.length
