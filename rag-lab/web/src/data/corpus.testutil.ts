// Numbers stated in a text, written in one canonical form, so that a Polish text and its English
// translation can be compared fact by fact. Used by corpus.test.ts; tested there too.
//   dates   28.10.2026 | 28 października 2026 | 28 Oct 2026 | October 28, 2026  -> 28/10/2026
//           26 sierpnia | 26 August -> 26/8;   październik 2026 | October 2026 -> 10/2026
//   times   14:20 | 14.20 (pl) -> 14:20;   godzinie 15 (pl) | 3 p.m. | 3pm (en) -> 15:00
//   numbers 18 000 (pl) | 18,000 (en) -> 18000;   2,9 (pl) | 2.9 (en) -> 2.9
//           phone numbers 500 000 111 (both) -> 500000111
// Each language uses only its own conventions, so "12 300" in English stays two numbers.
//
// Rules for whoever writes or edits document text (gen-corpus.mjs), so that the guard holds:
//   - every number in one language appears in the other;
//   - dates always with day, month and year: 28.10.2026 or 28 października 2026 (pl), 28 October 2026 or
//     28 Oct 2026 (en); no comma inside a date, no date without a year;
//   - times with a colon: 7:30 (pl), 7:30 a.m. (en); never 7.30;
//   - thousands: a space in Polish (1 200 zł), a comma in English (PLN 1,200); decimals 0,5 (pl) / 0.5 (en);
//   - hour ranges with minutes on both sides: 8:00–16:00 (pl), 8:00 a.m. to 4:00 p.m. (en);
//   - no section numbers like 4.10, and no durations like "4 godziny 30 minut" / "4 hours 30 minutes":
//     write "4,5 godziny" / "4.5 hours" or "270 minut" / "270 minutes".
// When the guard raises a false alarm on a legitimate pair, reword the text; change this helper only when
// rewording is impossible, with a test for the new case in corpus.test.ts.
export type Lang = 'pl' | 'en'

const PL_MONTHS: string[][] = [
  ['styczeń', 'stycznia', 'styczniu'], ['luty', 'lutego', 'lutym'], ['marzec', 'marca', 'marcu'],
  ['kwiecień', 'kwietnia', 'kwietniu'], ['maj', 'maja', 'maju'], ['czerwiec', 'czerwca', 'czerwcu'],
  ['lipiec', 'lipca', 'lipcu'], ['sierpień', 'sierpnia', 'sierpniu'], ['wrzesień', 'września', 'wrześniu'],
  ['październik', 'października', 'październiku'], ['listopad', 'listopada', 'listopadzie'], ['grudzień', 'grudnia', 'grudniu'],
]
const EN_MONTHS: string[][] = [
  ['January', 'Jan'], ['February', 'Feb'], ['March', 'Mar'], ['April', 'Apr'], ['May'], ['June', 'Jun'],
  ['July', 'Jul'], ['August', 'Aug'], ['September', 'Sept', 'Sep'], ['October', 'Oct'], ['November', 'Nov'], ['December', 'Dec'],
]
const monthTable = (lang: Lang) => {
  const m = new Map<string, number>()
  ;(lang === 'pl' ? PL_MONTHS : EN_MONTHS).forEach((names, i) => names.forEach((n) => m.set(n, i + 1)))
  return m
}
const MONTHS = { pl: monthTable('pl'), en: monthTable('en') }
const monthAlt = (lang: Lang) => [...MONTHS[lang].keys()].sort((a, b) => b.length - a.length).join('|')
const NOT_LETTER = '(?![\\p{L}])'

export function canonicalNumbers(text: string, lang: Lang): string {
  const months = MONTHS[lang]
  const month = (name: string) => months.get(name)!
  const alt = monthAlt(lang)
  // Case-sensitive: Polish month names are lower case, English ones capitalised ("May", not "may").
  const flags = 'gu'
  let t = text
  // Phone numbers: three groups of three digits, written the same way in both languages.
  t = t.replace(/\b(\d{3}) (\d{3}) (\d{3})\b/g, '$1$2$3')
  // Dates.
  if (lang === 'pl') t = t.replace(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/g, (_, d: string, m: string, y: string) => `${+d}/${+m}/${y}`)
  t = t.replace(new RegExp(`\\b(\\d{1,2}) (${alt})\\.?${NOT_LETTER}(?: (\\d{4})\\b)?`, flags), (_, d: string, m: string, y?: string) => `${+d}/${month(m)}${y ? '/' + y : ''}`)
  if (lang === 'en') t = t.replace(new RegExp(`(?<![\\p{L}])(${alt})\\.? (\\d{1,2})\\b(?:, (\\d{4})\\b)?`, flags), (_, m: string, d: string, y?: string) => `${+d}/${month(m)}${y ? '/' + y : ''}`)
  t = t.replace(new RegExp(`(?<![\\p{L}])(${alt})${NOT_LETTER} (\\d{4})\\b`, flags), (_, m: string, y: string) => `${month(m)}/${y}`)
  // Times.
  const hm = (h: string | number, m: string | number = 0) => `${String(+h).padStart(2, '0')}:${String(+m).padStart(2, '0')}`
  if (lang === 'pl') {
    t = t.replace(/\b([01]?\d|2[0-3])[.:]([0-5]\d)\b(?![.,]\d)/g, (_, h: string, m: string) => hm(h, m))
    t = t.replace(/(godzin(?:ie|y|a)?|godz\.) (\d{1,2})\b(?![.,:/]\d)/g, (_, w: string, h: string) => `${w} ${hm(h)}`)
  } else {
    t = t.replace(/\b(\d{1,2})(?::([0-5]\d))? ?([ap])\.?m\b\.?/gi, (_, h: string, m: string | undefined, ap: string) => hm((+h % 12) + (ap.toLowerCase() === 'p' ? 12 : 0), m ?? 0))
    t = t.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, (_, h: string, m: string) => hm(h, m))
  }
  // Thousands and decimals, each language with its own separators.
  if (lang === 'pl') {
    t = t.replace(/\b\d{1,3}(?:[  ]\d{3})+\b(?![.,]\d)/g, (n) => n.replace(/[  ]/g, ''))
    t = t.replace(/(\d),(\d)/g, '$1.$2')
  } else {
    t = t.replace(/\b\d{1,3}(?:,\d{3})+\b(?!\.\d)/g, (n) => n.replace(/,/g, ''))
  }
  return t
}

/** The numbers of a text as sorted canonical tokens (28/10/2026, 15:00, 18000, 2.9, ...). */
export function numbersIn(text: string, lang: Lang): string[] {
  return (canonicalNumbers(text, lang).match(/\d+(?:[./:]\d+)*/g) ?? []).sort()
}
