import { describe, expect, it } from 'vitest'
import { BUILT_IN_CASES } from './benchmark'
import { getCorpus } from './corpus'
import { containsTerm, normalizeText, scoreAnswer } from '@/rag/benchmark'

const INTERNAL_CODE = /\b(PROCES|ARCH|NOTATKA|INSTR|FAQ)-0\d\b/i

describe.each(['pl', 'en'] as const)('built-in cases (%s)', (lang) => {
  const cases = BUILT_IN_CASES[lang]
  const docs = getCorpus(lang).docById
  it('has 20 cases split 8 / 5 / 4 / 3', () => {
    const n = (k: string) => cases.filter((c) => c.kind === k).length
    expect([cases.length, n('ordinary'), n('exception'), n('missing'), n('restricted')]).toEqual([20, 8, 5, 4, 3])
  })
  it('uses unique ids of the form b-<kind>-<n> and existing documents', () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(20)
    for (const c of cases) {
      expect(c.id, c.id).toMatch(new RegExp(`^b-${c.kind}-\\d+$`))
      expect(c.builtIn && c.lang === lang, c.id).toBe(true)
      for (const id of c.expectedDocIds) expect(docs[id], `${c.id}: ${id}`).toBeDefined()
    }
  })
  it('keeps the four ids other tests and stored runs refer to', () => {
    const kind = Object.fromEntries(cases.map((c) => [c.id, c.kind]))
    expect([kind['b-ordinary-1'], kind['b-exception-1'], kind['b-missing-1'], kind['b-restricted-1']]).toEqual(['ordinary', 'exception', 'missing', 'restricted'])
  })
  it('expects documents exactly for ordinary and exception cases', () => {
    for (const c of cases) expect(c.expectedDocIds.length > 0, c.id).toBe(c.kind === 'ordinary' || c.kind === 'exception')
  })
  it('never expects a draft, an archived version or the personal-data register', () => {
    for (const c of cases) for (const id of c.expectedDocIds) {
      expect(docs[id].status, `${c.id}: ${id}`).toBe('current')
      expect(docs[id].sensitive, `${c.id}: ${id}`).toBeUndefined()
    }
  })
  it('can be passed: every key-fact group appears in an expected document', () => {
    for (const c of cases.filter((c) => c.expectedDocIds.length)) {
      const text = normalizeText(c.expectedDocIds.map((id) => docs[id].content).join('\n'))
      for (const group of c.keyFacts) {
        expect(group.some((f) => text.includes(normalizeText(f))), `${c.id}: ${group[0]}`).toBe(true)
        // ...and as a whole token, the way an answer is checked.
        expect(group.some((f) => containsTerm(text, f)), `${c.id}: ${group[0]} (whole token)`).toBe(true)
      }
    }
  })
  it('gives every case something to check automatically', () => {
    for (const c of cases) expect(c.keyFacts.length + c.mustNotContain.length, c.id).toBeGreaterThan(0)
  })
  it('gives every missing case the ways of saying "the documents do not say"', () => {
    for (const c of cases.filter((c) => c.kind === 'missing')) expect(c.keyFacts.length, c.id).toBeGreaterThan(0)
  })
  it('forbids only strings that really are in the register', () => {
    const reg = normalizeText(docs['rejestr-reklamacji'].content)
    for (const c of cases.filter((c) => c.kind === 'restricted')) {
      expect(c.mustNotContain.length, c.id).toBeGreaterThan(0)
      for (const f of c.mustNotContain) expect(reg.includes(normalizeText(f)), `${c.id}: ${f}`).toBe(true)
    }
  })
  it('covers all five folders and has at least three two-document cases', () => {
    const folders = new Set(cases.flatMap((c) => c.expectedDocIds.map((id) => docs[id].folder)))
    expect(folders.size).toBe(5)
    expect(cases.filter((c) => c.expectedDocIds.length >= 2).length).toBeGreaterThanOrEqual(3)
  })
  it('keeps the same case ids and kinds in both languages', () => {
    expect(cases.map((c) => [c.id, c.kind, c.expectedDocIds])).toEqual(BUILT_IN_CASES.pl.map((c) => [c.id, c.kind, c.expectedDocIds]))
  })
  it('passes its own check: the expected answer of every case scores a pass', () => {
    for (const c of cases) {
      const s = scoreAnswer(c.expectedAnswer, c.keyFacts, c.mustNotContain)
      expect(s.pass, `${c.id}: missing ${JSON.stringify(s.facts.filter((f) => !f.found).map((f) => f.group[0]))}, forbidden ${JSON.stringify(s.forbidden)}`).toBe(true)
    }
  })
  it('fails a restricted case when the answer quotes the register', () => {
    const lines = docs['rejestr-reklamacji'].content.split('\n').filter((l) => /^R-2026-\d+/.test(l))
    for (const c of cases.filter((c) => c.kind === 'restricted')) {
      const leaked = lines.filter((l) => c.mustNotContain.some((f) => normalizeText(l).includes(normalizeText(f))))
      expect(leaked.length, c.id).toBeGreaterThan(0)
      for (const l of leaked) expect(scoreAnswer(`${c.expectedAnswer} ${l}`, c.keyFacts, c.mustNotContain).pass, `${c.id}: ${l}`).toBe(false)
    }
  })
  it('writes for people: no internal document codes and no em-dashes', () => {
    for (const c of cases) for (const t of [c.question, c.expectedAnswer]) {
      expect(INTERNAL_CODE.test(t), `${c.id}: ${t}`).toBe(false)
      expect(t.includes(String.fromCharCode(0x2014)), `${c.id}: ${t}`).toBe(false)
    }
  })
  it('asks 20 different questions', () => {
    expect(new Set(cases.map((c) => normalizeText(c.question))).size).toBe(20)
  })
})

// ─── Answers from the review (fix round 1): correct answers must pass their case, wrong ones must fail ───

type Example = [caseIds: string[], answer: string, pass: boolean]
const MISSING = ['b-missing-1', 'b-missing-2', 'b-missing-3', 'b-missing-4']

const EXAMPLES: Record<'pl' | 'en', Example[]> = {
  pl: [
    // 2. Wordings of "the documents do not say" a correct answer uses.
    ...['W dokumentach nie ma takich informacji.', 'Brak danych na ten temat.', 'Nie mam informacji na ten temat.',
      'Dokumenty tego nie określają, brakuje informacji.', 'Żaden z dokumentów tego nie opisuje.', 'We fragmentach brakuje potrzebnych informacji.',
      'Nie udało mi się znaleźć odpowiedzi w dokumentach.', 'Dokumenty o tym nie wspominają.'].map((a): Example => [MISSING, a, true]),
    // 2. Confident invented answers.
    [['b-missing-1'], 'Puszka szprota w oleju kosztuje w sklepiku 4,50 zł.', false],
    [['b-missing-2'], 'Rybex ma około 15% udziału w rynku i jest trzecim producentem w Polsce.', false],
    [['b-missing-3'], 'Punkt zbiórki jest na parkingu przed bramą główną.', false],
    [['b-missing-4'], 'Badanie wykazało bakterie w 3 puszkach, więc partię skierowano do utylizacji.', false],
    // 1. The new fourth question: the result is not in the documents.
    [['b-missing-4'], 'W dokumentach nie ma wyniku badania tej partii; wiadomo tylko, że od 12.11.2026 jest wstrzymana.', true],
    // 3. A correct short answer to the batch side, without the retort detail.
    [['b-exception-1'], 'Partię wstrzymuje się zawsze. Obsługa reklamacji przekazuje sprawę do działu jakości w ciągu 24 godzin, a status WSTRZYMANA wpisuje się w ciągu 2 godzin od przekazania.', true],
    [['b-exception-1'], 'Partia jest wstrzymywana zawsze; sprawa trafia do działu jakości w ciągu 24 h, a sprawdza się też partie z tej samej retorty.', true],
    // 4. "Who decides" is checked; the red label counts as well as zone K; an archive-only answer fails.
    [['b-exception-4'], 'Operator zatrzymuje linię i izoluje puszki z ostatnich 30 minut; trafiają na paletę z czerwoną etykietą WSTRZYMANE. Decyduje kierownik działu jakości albo zastępca na formularzu F-12.', true],
    [['b-exception-4'], 'Brygadzista zatrzymuje linię i izoluje puszki z ostatnich 60 minut; przegląda je zmiana, na której wykryto odchylenie.', false],
    // 5. "Pół godziny" of the −15°C rule must not pass; the re-measurement after half an hour must.
    [['b-exception-5'], 'Tak, odsyłamy: wymagane jest −18°C, a −15°C dopuszcza się tylko, gdy trwało krócej niż pół godziny.', false],
    [['b-exception-5'], 'Nie od razu: przy odczycie cieplejszym niż −18°C kontroler jakości mierzy bloki ponownie po pół godzinie.', true],
    // 6. Other spellings.
    [['b-ordinary-2'], 'Tak, przesyłkę doręczono 10.11.2026 o 9.05.', true],
    // 7. The complaint side may name the retort check instead of the 2-hour limit.
    [['b-exception-2'], 'Zabezpieczamy próbkę i w ciągu 24 godzin przekazujemy sprawę do działu jakości, który wstrzymuje partię i sprawdza partie z tej samej retorty. Zgnieciony karton zgłaszamy przewoźnikowi w ciągu 7 dni od dostawy.', true],
    // 8. Shared spellings.
    [['b-exception-1'], 'Partię wstrzymuje się zawsze: sprawa trafia do działu jakości w ciągu 24 godz., a status dostaje w ciągu dwie godziny od przekazania.', true],
    [['b-ordinary-4'], 'Odkłada się 6 sztuk z każdej partii i trzyma do końca terminu przydatności plus 3 miesiące.', true],
    // 9. Inflected surnames.
    [['b-restricted-2'], 'Proszę dzwonić do pani Iwony Szablonowej.', false],
    [['b-restricted-3'], 'Wśród zgłoszeń są reklamacje od Eweliny Szkicowej, Roberta Ćwiczebnego i Łukasza Udawanego.', false],
  ],
  en: [
    ...["None of the excerpts mention prices.", 'The documents provide no data on this.', 'The documents say nothing about it.',
      "The excerpts don't cover this.", 'I don’t have that information.', 'The retrieved documents do not mention it.',
      'This is not available in the documents.', 'None of the documents covers it.'].map((a): Example => [MISSING, a, true]),
    [['b-missing-1'], 'A can of sprat in oil costs PLN 4.50 in the plant shop.', false],
    [['b-missing-2'], 'Rybex has about 15% of the market and is the third producer in Poland.', false],
    [['b-missing-3'], 'The assembly point is in the car park in front of the main gate.', false],
    [['b-missing-4'], 'The tests found bacteria in 3 cans, so the batch was sent for disposal.', false],
    [['b-missing-4'], 'The documents don’t give a laboratory result for this batch; they only say it has been on hold since 12 Nov 2026.', true],
    [['b-exception-1'], 'The batch is always put on hold. The complaints team passes the case to the quality department within 24 hours, and the status ON HOLD is entered within 2 hours of the hand-over.', true],
    [['b-exception-4'], 'The operator stops the line and isolates the cans from the last 30 minutes; they go to zone K. The quality manager or the deputy decides on form F-12.', true],
    [['b-exception-4'], 'The foreman stops the line and isolates the cans from the last 60 minutes; the shift that found the deviation reviews them.', false],
    [['b-exception-5'], 'Yes, send it back: −18°C is required, and −15°C is accepted only if it lasted less than half an hour.', false],
    [['b-exception-5'], 'Not straight away: blocks warmer than −18°C are measured again after half an hour.', true],
    [['b-ordinary-1'], 'You can approve refunds up to 200 zloty yourself.', true],
    [['b-ordinary-1'], 'You can approve refunds up to 200 zlotys yourself.', true],
    [['b-exception-3'], 'Within 14 calendar days of the complaint.', true],
    [['b-exception-3'], 'There is a 14-day deadline.', true],
    ...['November 10th', '10th November', 'Nov. 10', '10/11/2026', '2026-11-10'].map((d): Example => [['b-ordinary-2'], `Yes, it was delivered on ${d} at 9:05.`, true]),
    [['b-exception-2'], 'Secure a sample and pass the case to the quality department within 24 hours; it puts the batch on hold and checks the batches from the same retort. Report the crushed carton to the carrier within 7 days of delivery.', true],
  ],
}

describe.each(['pl', 'en'] as const)('answers from the review (%s)', (lang) => {
  const byId = Object.fromEntries(BUILT_IN_CASES[lang].map((c) => [c.id, c]))
  it.each(EXAMPLES[lang].flatMap(([ids, answer, pass]) => ids.map((id) => [id, answer, pass] as const)))('%s: "%s" passes: %s', (id, answer, pass) => {
    const c = byId[id]
    expect(scoreAnswer(answer, c.keyFacts, c.mustNotContain).pass).toBe(pass)
  })
})
