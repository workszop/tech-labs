import { describe, expect, it } from 'vitest'
import { getCorpus } from '@/data/corpus'
import { docText } from '@/data/docText'
import { en } from '@/i18n/en'
import { pl } from '@/i18n/pl'
import { chunkText } from '@/rag/chunker'
import { getTokenCounter } from '@/rag/tokenizer'
import { CURRENT } from './guideChecks'
import { GUIDE_SPLITS } from './guideIds'
import { locatePassages, sentenceWith, SPLIT_PHRASES, splitPassages } from './splitPassages'

const full = (lang: 'pl' | 'en') => docText(getCorpus(lang).docById[CURRENT])

describe('the two passages of step "split"', () => {
  it('are one whole sentence each in both languages, and each phrase is in the document once', () => {
    for (const lang of ['pl', 'en'] as const) {
      const text = full(lang)
      for (const phrase of Object.values(SPLIT_PHRASES[lang])) expect(text.split(phrase).length, phrase).toBe(2)
      const p = splitPassages(text, lang)!
      expect(text.slice(p.rule.start, p.rule.end)).toMatch(lang === 'pl' ? /^Zgłoszenia dotyczące zapachu.*żywności\.$/ : /^Reports about smell.*hazard\.$/)
      expect(text.slice(p.paragraph.start, p.paragraph.end)).toMatch(lang === 'pl' ? /^W takim przypadku.*w ciągu 24 godzin\.$/ : /^In that case.*within 24 hours\.$/)
    }
  })
  it('are cut apart at the default split in Polish (fragments 8 and 9) and stay together in English', async () => {
    const count = await getTokenCounter()
    const at = (lang: 'pl' | 'en', chunkSize: number, overlap: number) => locatePassages(chunkText(full(lang), { chunkSize, overlap }, count), splitPassages(full(lang), lang)!)
    expect(at('pl', 400, 60)).toEqual({ same: false, rule: 8, paragraph: 9 })
    expect(at('pl', 800, 100)).toEqual({ same: true, rule: 5, paragraph: 5 })
    expect(at('en', 400, 60)).toEqual({ same: true, rule: 6, paragraph: 6 })
  }, 30000)
  it('are cut apart at the split the English steps set (fragments 16 and 17)', async () => {
    const { chunkSize, overlap } = GUIDE_SPLITS.en.base
    expect(locatePassages(chunkText(full('en'), { chunkSize, overlap }, await getTokenCounter()), splitPassages(full('en'), 'en')!)).toEqual({ same: false, rule: 16, paragraph: 17 })
  })
  it('names the fragment where a passage starts when none holds it whole', () => {
    const chunks = [{ start: 0, end: 10 }, { start: 10, end: 20 }, { start: 20, end: 30 }]
    expect(locatePassages(chunks, { rule: { start: 8, end: 12 }, paragraph: { start: 21, end: 25 } })).toEqual({ same: false, rule: 1, paragraph: 3 })
  })
  it('a phrase that is not in the text gives nothing', () => {
    expect(sentenceWith('Ala ma kota.', 'psa')).toBeNull()
    expect(sentenceWith('Ala ma kota. Ola ma psa. Koniec.', 'psa')).toEqual({ start: 13, end: 24 })
  })
  it('the explanation names both fragments', () => {
    expect(pl.shell.guide.splitQuestion.apart(8, 9)).toMatch(/fragmencie 8.*fragmencie 9.*fragment 9 nie mówi/)
    expect(en.shell.guide.splitQuestion.apart(8, 9)).toMatch(/chunk 8.*chunk 9.*Chunk 9 on its own/)
  })
})
