import type { Lang } from '@shared/api-types'

/**
 * Words per cl100k_base token, measured on the 15 documents of each language (Polish 17,648 words in 47,263
 * tokens, English 22,194 in 29,167); wordsPerToken.test.ts measures it again.
 */
export const WORDS_PER_TOKEN: Record<Lang, number> = { pl: 0.37, en: 0.76 }

/** About how many words fit in `tokens`, rounded to tens: 400 tokens are about 150 Polish or 300 English words. */
export function approxWords(tokens: number, lang: Lang): number {
  return Math.round((tokens * WORDS_PER_TOKEN[lang]) / 10) * 10
}
