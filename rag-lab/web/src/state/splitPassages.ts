/**
 * Step "split": the two passages of the complaint procedure that belong together, the rule (which reports are a
 * food safety hazard) and the paragraph "In that case…" with the 24 hours. Where a cut falls depends on the
 * settings and on the language, so everything the step says is read from the fragments of the preview on screen.
 */
import type { Lang } from '@shared/api-types'

export interface Span {
  start: number
  end: number
}

/** A phrase of each passage; the passage is the whole sentence around it. */
export const SPLIT_PHRASES: Record<Lang, { rule: string; paragraph: string }> = {
  pl: { rule: 'traktuje się jako potencjalne zagrożenie bezpieczeństwa żywności', paragraph: 'W takim przypadku należy' },
  en: { rule: 'treated as a potential food safety hazard', paragraph: 'In that case secure a sample' },
}

/** The sentence that contains `phrase` (up to its full stop); null when the phrase is not in the text. */
export function sentenceWith(text: string, phrase: string): Span | null {
  const at = text.indexOf(phrase)
  if (at < 0) return null
  const before = text.lastIndexOf('. ', at)
  const start = Math.max(text.lastIndexOf('\n', at) + 1, before < 0 ? 0 : before + 2)
  const stop = text.indexOf('.', at + phrase.length)
  return { start, end: stop < 0 ? text.length : stop + 1 }
}

export function splitPassages(full: string, lang: Lang): { rule: Span; paragraph: Span } | null {
  const rule = sentenceWith(full, SPLIT_PHRASES[lang].rule)
  const paragraph = sentenceWith(full, SPLIT_PHRASES[lang].paragraph)
  return rule && paragraph ? { rule, paragraph } : null
}

/** Are both passages whole in one fragment, and in which fragment (counted from 1) is each? */
export function locatePassages(chunks: Span[], p: { rule: Span; paragraph: Span }): { same: boolean; rule: number; paragraph: number } {
  const holds = (c: Span, s: Span) => c.start <= s.start && c.end >= s.end
  const both = chunks.findIndex((c) => holds(c, p.rule) && holds(c, p.paragraph))
  if (both >= 0) return { same: true, rule: both + 1, paragraph: both + 1 }
  // A sentence longer than a small fragment is whole in none: then the fragment where it starts.
  const where = (s: Span) => {
    const whole = chunks.findIndex((c) => holds(c, s))
    return (whole >= 0 ? whole : chunks.findIndex((c) => c.start <= s.start && c.end > s.start)) + 1
  }
  return { same: false, rule: where(p.rule), paragraph: where(p.paragraph) }
}
