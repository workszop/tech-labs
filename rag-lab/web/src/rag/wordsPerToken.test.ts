import { describe, expect, it } from 'vitest'
import { getCorpus } from '@/data/corpus'
import { docText } from '@/data/docText'
import { getTokenCounter } from './tokenizer'
import { approxWords, WORDS_PER_TOKEN } from './wordsPerToken'

describe('words per token', () => {
  it('matches the corpus of each language, counted with the real tokenizer', async () => {
    const count = await getTokenCounter()
    for (const lang of ['pl', 'en'] as const) {
      const texts = getCorpus(lang).documents.map(docText)
      const words = texts.reduce((n, t) => n + t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length, 0)
      const tokens = texts.reduce((n, t) => n + count(t), 0)
      expect(Math.abs(words / tokens - WORDS_PER_TOKEN[lang]), `${lang}: ${words / tokens}`).toBeLessThan(0.01)
    }
  }, 30000)
  it('says about 150 Polish and 300 English words for 400 tokens', () => {
    expect(approxWords(400, 'pl')).toBe(150)
    expect(approxWords(400, 'en')).toBe(300)
  })
})
