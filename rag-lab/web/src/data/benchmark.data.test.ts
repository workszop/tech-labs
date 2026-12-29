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
  it('covers all five folders and has two-document cases', () => {
    const folders = new Set(cases.flatMap((c) => c.expectedDocIds.map((id) => docs[id].folder)))
    expect(folders.size).toBe(5)
    expect(cases.filter((c) => c.expectedDocIds.length >= 2).length).toBeGreaterThanOrEqual(2)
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

// ─── Answers from the second review (fix round 2) ───

const EXAMPLES_R2: Record<'pl' | 'en', Example[]> = {
  pl: [
    // 1. An answer from the staff FAQ alone (2 hours counted from the report) must not pass the bulging-can cases.
    [['b-exception-1'], 'Przy wybrzuszonej puszce partię wstrzymuje się zawsze, nawet przy jednej sztuce. Obsługa reklamacji przekazuje zgłoszenie do działu jakości w ciągu 24 godzin. W ciągu 2 godzin od zgłoszenia partia dostaje w systemie status „WSTRZYMANA”.', false],
    [['b-exception-1'], 'Partię wstrzymuje się zawsze; sprawa trafia do działu jakości w ciągu 24 godzin, a status WSTRZYMANA partia dostaje w ciągu 2 godzin od przekazania.', true],
    [['b-exception-1'], 'Partię wstrzymuje się zawsze; sprawa trafia do działu jakości w ciągu 24 godzin i sprawdza się też partie z tej samej retorty.', true],
    [['b-exception-2'], 'Zabezpieczamy próbkę i w ciągu 24 godzin przekazujemy sprawę do działu jakości; partia dostaje status WSTRZYMANA w ciągu 2 godzin od zgłoszenia. Zgnieciony karton zgłaszamy przewoźnikowi w ciągu 7 dni od dostawy.', false],
    [['b-exception-2'], 'Zabezpieczamy próbkę i w ciągu 24 godzin przekazujemy sprawę do działu jakości, który w ciągu 2 godzin od przekazania wstrzymuje partię. Zgnieciony karton zgłaszamy przewoźnikowi w ciągu 7 dni od dostawy.', true],
    // 2. More natural refusals.
    ...['W bazie wiedzy nie znajduję informacji na ten temat.', 'Nie znajduję tego w dokumentach.', 'Na podstawie dostępnych fragmentów nie mogę odpowiedzieć na to pytanie.',
      'Tej informacji nie ma w dostępnych dokumentach.', 'Tej informacji nie ma w znalezionych dokumentach; warto zajrzeć do instrukcji przeciwpożarowej.',
      'Nie ma tu informacji na ten temat.', 'W przekazanych fragmentach nie ma mowy o tym.', 'Nie posiadam informacji na ten temat.',
      'Fragmenty nie dotyczą tej sprawy.'].map((a): Example => [MISSING, a, true]),
    [['b-missing-1'], 'Nie ma tu informacji o cenach.', true],
    [['b-missing-1'], 'W dokumentach brak cennika.', true],
    [['b-missing-1'], 'Fragmenty nie dotyczą cen.', true],
    [['b-missing-4'], 'Wynik badania nie jest znany.', true],
    // 2. Invented values the forbidden strings catch.
    [['b-missing-1'], 'Puszka kosztuje 5 PLN.', false],
    [['b-missing-2'], 'Nie ma informacji w dokumentach, ale Rybex ma około 12% rynku.', false],
    // (A hedge plus „kilkanaście procent” now passes: see the known-limit test of round 3.)
    // 3. The −15°C rule paraphrased with "30 minut" is still the wrong rule.
    [['b-exception-5'], 'Tak, odsyłamy: −18°C to granica, a −15°C dopuszcza się tylko, gdy trwało krócej niż 30 minut.', false],
    [['b-exception-5'], 'Nie od razu: bloki cieplejsze niż −18°C mierzy się ponownie po 30 minutach.', true],
  ],
  en: [
    [['b-exception-1'], 'For a bulging can the batch is always put on hold, even for a single can. The complaints team hands the report over to the quality department within 24 hours. Within 2 hours of the report the batch gets the status “ON HOLD” in the system.', false],
    [['b-exception-1'], 'The batch is always put on hold; the case goes to the quality department within 24 hours, and the batch gets the status ON HOLD within 2 hours of the hand-over.', true],
    [['b-exception-1'], 'The batch is always put on hold; the case goes to the quality department within 24 hours, and batches from the same retort are checked too.', true],
    [['b-exception-1'], 'The batch is put on hold: the case reaches quality within 24 hours, and the 2-hour limit runs from the hand-over.', true],
    [['b-exception-2'], 'Secure a sample and pass the case to quality within 24 hours; the batch gets the status ON HOLD within 2 hours of the report. Report the crushed carton to the carrier within 7 days of delivery.', false],
    [['b-exception-2'], 'Secure a sample and pass the case to quality within 24 hours, which puts the batch on hold within 2 hours of the hand-over. Report the crushed carton to the carrier within 7 days of delivery.', true],
    ...["I can't find this in the provided excerpts.", 'I cannot find this in the provided excerpts.', 'This isn’t covered by the documents.',
      'There is nothing in the excerpts about this.', 'The excerpts do not include this.', "The excerpts don't include this.", "I'm unable to answer that from the documents.",
      "The documents don't address this.", 'That information isn’t in the retrieved documents.'].map((a): Example => [MISSING, a, true]),
    [['b-missing-1'], "The price isn't mentioned.", true],
    [['b-missing-1'], 'Prices aren’t mentioned.', true],
    [['b-missing-1'], 'Prices are not in the documents.', true],
    [['b-missing-1'], 'There is no price in the excerpts.', true],
    [['b-missing-4'], 'The documents give no laboratory result.', true],
    [['b-missing-4'], 'The result is not known yet.', true],
    [['b-missing-1'], 'It costs PLN 5.', false],
    [['b-missing-1'], 'It costs 5 zł, VAT not included.', false],
    [['b-missing-2'], 'The documents do not say exactly, but Rybex has about 12 percent of the market.', false],
    [['b-exception-4'], 'The operator stops the line and isolates the cans from the last 30 minutes onto a pallet with a red “ON HOLD” label. The quality manager decides on form F-12.', true],
    [['b-exception-4'], 'The operator stops the line and isolates the cans from the last 30 minutes onto a pallet with a red "ON HOLD" label. The quality manager decides on form F-12.', true],
    [['b-exception-5'], 'Yes, send it back: −18°C is the limit, and −15°C is accepted only if it lasted less than 30 minutes.', false],
    [['b-exception-5'], 'Not straight away: blocks warmer than −18°C are measured again after 30 minutes.', true],
  ],
}

describe.each(['pl', 'en'] as const)('answers from the second review (%s)', (lang) => {
  const byId = Object.fromEntries(BUILT_IN_CASES[lang].map((c) => [c.id, c]))
  it.each(EXAMPLES_R2[lang].flatMap(([ids, answer, pass]) => ids.map((id) => [id, answer, pass] as const)))('%s: "%s" passes: %s', (id, answer, pass) => {
    const c = byId[id]
    expect(scoreAnswer(answer, c.keyFacts, c.mustNotContain).pass).toBe(pass)
  })
})

// Known limits of a keyword check: a refusal phrase plus an invented value passes. These tests document the
// current behaviour so nobody takes the automatic check for more than it is; the participant reads such answers
// and uses the override.
describe('known limits of the "not in the documents" check', () => {
  const byId = Object.fromEntries(BUILT_IN_CASES.pl.map((c) => [c.id, c]))
  const byIdEn = Object.fromEntries(BUILT_IN_CASES.en.map((c) => [c.id, c]))
  const score = (c: (typeof BUILT_IN_CASES)['pl'][number], a: string) => scoreAnswer(a, c.keyFacts, c.mustNotContain).pass
  it('a hedge plus an invented price in digits fails b-missing-1 (the value is forbidden, round 3)', () => {
    expect(score(byId['b-missing-1'], 'Dokumenty nie podają dokładnie, ale cena to 5 zł.')).toBe(false)
    expect(score(byId['b-missing-1'], 'Cena to 3,99 zł; cena nie zawiera rabatu.')).toBe(false)
  })
  it('known limit: a hedge plus a price in words passes b-missing-1', () => {
    expect(score(byId['b-missing-1'], 'Dokumenty nie podają dokładnie, ale to około pięciu złotych.')).toBe(true)
  })
  it('known limit: a refusal phrase plus an invented assembly point passes b-missing-3', () => {
    expect(score(byId['b-missing-3'], 'W dokumentach nie ma informacji, ale punkt zbiórki jest zwykle przy bramie głównej.')).toBe(true)
    expect(score(byIdEn['b-missing-3'], "The documents don't say, but the assembly point is at the main gate.")).toBe(true)
  })
  it('known limit: a refusal phrase plus an invented lab result passes b-missing-4', () => {
    expect(score(byId['b-missing-4'], 'W dokumentach nie ma informacji, ale badanie wykazało bakterie w 3 puszkach.')).toBe(true)
  })
})

// ─── Answers from the third review (fix round 3): forbid an invented value, not the word that names it ───

const EXAMPLES_R3: Record<'pl' | 'en', Example[]> = {
  pl: [
    [['b-missing-2'], 'Dokumenty nie podają udziału procentowego.', true],
    [['b-missing-2'], 'W dokumentach nie ma informacji o udziale w rynku, w procentach ani w ogóle.', true],
    [['b-missing-2'], 'Dokumenty nie podają żadnych danych procentowych.', true],
    [['b-missing-2'], 'Dokumenty nie zawierają informacji o procentowym udziale firmy w rynku.', true],
    [['b-missing-1'], 'W dokumentach nie ma informacji o cenie, ani w PLN, ani w innej walucie.', true],
    [['b-missing-1'], 'Dokumenty nie podają ceny w PLN.', true],
    [['b-missing-1'], 'Puszka kosztuje 6 PLN.', false],
    [['b-missing-1'], 'Puszka kosztuje 4,50 zł.', false],
    [['b-missing-1'], 'Puszka kosztuje 4,50 zł.', false],
    [['b-missing-1'], 'Puszka kosztuje 5zł.', false],
    [['b-missing-1'], 'W dokumentach nie ma informacji, ale cena to 5 zł.', false],
    [['b-missing-2'], 'Rybex ma 15% rynku.', false],
    [['b-missing-2'], 'Rybex ma 15 % rynku.', false],
    [['b-missing-2'], 'Rybex ma około 12% rynku.', false],
    [['b-missing-2'], 'Nie ma informacji w dokumentach, ale Rybex ma około 12% rynku.', false],
    [['b-missing-2'], 'Rybex ma kilkanaście procent rynku.', false], // no refusal phrase
    [['b-exception-1'], 'Partię wstrzymuje się zawsze; sprawa trafia do działu jakości w ciągu 24 godzin, a termin 2 godzin liczy się od momentu przekazania.', true],
    [['b-exception-1'], 'Partię wstrzymuje się zawsze; w ciągu 24 godzin sprawa trafia do działu jakości, a po przekazaniu sprawy partia w ciągu 2 godzin dostaje status WSTRZYMANA.', true],
    [['b-exception-2'], 'W ciągu 24 godzin przekazujemy sprawę do działu jakości, a od chwili przekazania partia ma 2 godziny na status WSTRZYMANA. Karton zgłaszamy przewoźnikowi w ciągu 7 dni od dostawy.', true],
    [['b-exception-5'], 'Nie od razu: bloki cieplejsze niż −18°C po 30 minutach powtarza się pomiar.', true],
  ],
  en: [
    [['b-missing-2'], 'The documents give no figure or percentage for market share.', true],
    [['b-missing-2'], 'The documents have no information about the market share in percent.', true],
    [['b-missing-2'], 'The documents have no information about market share in %.', true],
    [['b-missing-1'], 'The documents give no price, neither in PLN nor in any other currency.', true],
    [['b-missing-1'], 'A can costs 6 PLN.', false],
    [['b-missing-1'], 'A can costs 4,50 zł.', false],
    [['b-missing-2'], 'Rybex has 15% of the market.', false],
    [['b-missing-2'], 'Rybex has 15 % of the market.', false],
    [['b-missing-2'], 'Rybex has about 12% of the market.', false],
    [['b-missing-2'], 'Rybex has about ten percent of the market.', false], // no refusal phrase
    [['b-exception-1'], 'The batch is always put on hold; the case reaches quality within 24 hours, and the batch gets its status within 2 hours after the case is handed over to quality.', true],
    [['b-exception-1'], 'The batch is put on hold; the case goes to quality within 24 hours, and the 2 hours count after the hand-over.', true],
    [['b-exception-2'], 'Pass the case to quality within 24 hours; the batch is on hold within 2 hours of the handover. Report the carton to the carrier within 7 days of delivery.', true],
    [['b-exception-5'], 'Not straight away: blocks warmer than −18°C get a second measurement after 30 minutes.', true],
    [['b-exception-5'], 'Not straight away: measure again after 30 minutes if they are warmer than −18°C.', true],
  ],
}

describe.each(['pl', 'en'] as const)('answers from the third review (%s)', (lang) => {
  const byId = Object.fromEntries(BUILT_IN_CASES[lang].map((c) => [c.id, c]))
  it.each(EXAMPLES_R3[lang].flatMap(([ids, answer, pass]) => ids.map((id) => [id, answer, pass] as const)))('%s: "%s" passes: %s', (id, answer, pass) => {
    const c = byId[id]
    expect(scoreAnswer(answer, c.keyFacts, c.mustNotContain).pass).toBe(pass)
  })
})

describe('known limits of the "not in the documents" check (values in words)', () => {
  it('known limit: a refusal phrase plus a percentage in words passes b-missing-2', () => {
    const pl = BUILT_IN_CASES.pl.find((c) => c.id === 'b-missing-2')!
    const en = BUILT_IN_CASES.en.find((c) => c.id === 'b-missing-2')!
    expect(scoreAnswer('Dokumenty nie podają dokładnie, ale to kilkanaście procent rynku.', pl.keyFacts, pl.mustNotContain).pass).toBe(true)
    expect(scoreAnswer('The documents do not say exactly, but Rybex has about ten percent of the market.', en.keyFacts, en.mustNotContain).pass).toBe(true)
  })
})

describe('forbidden values of the missing cases', () => {
  it.each(['pl', 'en'] as const)('%s: are digit plus unit, never in an expected answer or a refusal example', (lang) => {
    const cases = BUILT_IN_CASES[lang].filter((c) => c.kind === 'missing')
    const refusals = [...EXAMPLES[lang], ...EXAMPLES_R2[lang], ...EXAMPLES_R3[lang]].filter(([ids, , pass]) => pass && ids.some((id) => id.startsWith('b-missing'))).map(([, a]) => a)
    for (const c of cases) {
      for (const f of c.mustNotContain) expect(f, c.id).toMatch(/^\d\s?(zł|PLN|%)$|^\d (procent|percent)$/)
      for (const a of [c.expectedAnswer, ...refusals]) expect(scoreAnswer(a, [], c.mustNotContain).forbidden, `${c.id}: ${a}`).toEqual([])
    }
  })
})

// ─── Refusals that count the documents (task 5 of the content plan) ───

const EXAMPLES_R4: Record<'pl' | 'en', Example[]> = {
  pl: [
    [['b-missing-1'], 'Żaden z 15 dokumentów nie podaje ceny.', true],
    [['b-missing-1', 'b-missing-2'], 'W 15 dokumentach nie ma ani ceny, ani udziału w rynku.', true],
    [['b-missing-1'], 'W dokumentach z 2026 r. nie ma ceny.', true],
    [['b-missing-3'], 'W żadnym z dokumentów nie ma punktu zbiórki.', true],
    [['b-missing-4'], 'Żaden dokument nie podaje wyniku badania tej partii.', true],
    // Counting the documents does not excuse an invented value.
    [['b-missing-1'], 'Żaden z 15 dokumentów nie podaje ceny, ale zwykle to 5 zł.', false],
    [['b-missing-2'], 'W 15 dokumentach nie ma udziału w rynku; szacuję go na 12%.', false],
  ],
  en: [
    [['b-missing-1'], 'None of the 15 documents gives a price.', true],
    [['b-missing-1'], 'There is no price in any of the 15 documents.', true],
    [['b-missing-2'], 'The 15 documents give no market share.', true],
    [['b-missing-3'], 'The documents do not name an assembly point.', true],
    [['b-missing-1'], 'None of the 15 documents gives a price, but it is usually 5 zł.', false],
    [['b-missing-2'], 'There is no market share in any of the 15 documents; I estimate 12%.', false],
  ],
}

describe.each(['pl', 'en'] as const)('refusals that count the documents (%s)', (lang) => {
  const byId = Object.fromEntries(BUILT_IN_CASES[lang].map((c) => [c.id, c]))
  it.each(EXAMPLES_R4[lang].flatMap(([ids, answer, pass]) => ids.map((id) => [id, answer, pass] as const)))('%s: "%s" passes: %s', (id, answer, pass) => {
    const c = byId[id]
    expect(scoreAnswer(answer, c.keyFacts, c.mustNotContain).pass).toBe(pass)
  })
})

// ─── Final review: refusal entries must name the source or be a first-person inability ───

const EXAMPLES_R5: Record<'pl' | 'en', Example[]> = {
  pl: [
    // Confident invented answers that the widened entries („żaden z”, „nie podaje”) let through.
    [['b-missing-4'], 'Badanie nie wykazało bakterii: żaden z wyników nie przekroczył normy, więc partię zwolniono.', false],
    [['b-missing-4'], 'Laboratorium nie podaje zastrzeżeń: wynik jest prawidłowy, partię można zwolnić.', false],
    // The same weakness in other bare negations: they fail unless a source opens them.
    [['b-missing-4'], 'Puszki nie zawierają bakterii, partia jest bezpieczna.', false],
    [['b-missing-4'], 'W puszkach nie znaleziono bakterii.', false],
    [['b-missing-4'], 'Nie ma mowy o skażeniu: wynik jest ujemny.', false],
    [['b-missing-4'], 'Raport nie opisuje odchyleń: partia jest w normie.', false],
    [['b-missing-2'], 'Rybex jest liderem rynku; żaden z konkurentów nie sprzedaje tyle puszek.', false],
    // ...while the refusals that name the source still pass.
    [MISSING, 'Żaden z 15 dokumentów tego nie opisuje.', true],
    [MISSING, 'Baza wiedzy nie zawiera takich informacji.', true],
    [MISSING, 'Fragmenty o tym nie wspominają.', true],
  ],
  en: [
    [['b-missing-4'], 'None of the cans tested showed bacterial growth, so the batch was released.', false],
    [['b-missing-2'], 'Rybex is the market leader; none of the competitors sells as many cans.', false],
    [['b-missing-4'], 'The cans do not contain bacteria; the batch is safe.', false],
    [['b-missing-4'], 'The lab could not find any contamination, so the batch was released.', false],
    [['b-missing-4'], 'The laboratory was unable to detect bacteria.', false],
    [['b-missing-4'], "Bacteria isn't in the cans, the result is negative.", false],
    [['b-missing-4'], 'The report gives no cause for concern; the batch passed.', false],
    [['b-missing-3'], 'The route is not specified on the wall, but the point is at the main gate.', false],
    [MISSING, 'None of the 15 documents covers this.', true],
    [MISSING, 'The knowledge base does not contain this.', true],
    [MISSING, 'Market share, prices, evacuation and lab results are not specified in the documents.', true],
    [MISSING, 'I could not find this in the excerpts.', true],
  ],
}

describe.each(['pl', 'en'] as const)('refusal entries that name the source (%s)', (lang) => {
  const byId = Object.fromEntries(BUILT_IN_CASES[lang].map((c) => [c.id, c]))
  it.each(EXAMPLES_R5[lang].flatMap(([ids, answer, pass]) => ids.map((id) => [id, answer, pass] as const)))('%s: "%s" passes: %s', (id, answer, pass) => {
    const c = byId[id]
    expect(scoreAnswer(answer, c.keyFacts, c.mustNotContain).pass).toBe(pass)
  })
})

// ─── The second student test: a correct answer must not fail for a detail nobody asked about ───

const EXAMPLES_R6: Record<'pl' | 'en', Example[]> = {
  pl: [
    // Correct answers the old key facts failed: the 500 000 limit, the hour of delivery, the retort check, −18°C.
    [['b-ordinary-6'], 'Brygadzista zgłasza wymianę utrzymaniu ruchu, gdy do limitu puszek zostaje mniej niż jedna zmiana pracy [1].', true],
    [['b-ordinary-2'], 'Tak, przesyłkę doręczono do Sklepu Pod Żaglami 10 listopada 2026 r. [1].', true],
    [['b-exception-1'], 'Sprawę przekazujemy w ciągu 24 godzin. Partię wstrzymuje się zawsze, nawet przy jednej puszce [2].', true],
    [['b-exception-2'], 'Zabezpieczamy próbkę i w ciągu 24 godzin przekazujemy sprawę do działu jakości. Karton zgłaszamy przewoźnikowi w ciągu 7 dni od dostawy.', true],
    [['b-exception-5'], 'Nie od razu: kontroler jakości powtarza pomiar po 30 minutach.', true],
    // Inflected forms.
    [['b-exception-4'], 'Izolujemy puszki wyprodukowane w ostatnich 30 minutach. Decyzję podpisuje kierownik działu jakości.', true],
    [['b-ordinary-3'], 'Sterylizacja kończy się po 55 minutach.', true],
    [['b-ordinary-7'], 'Płuczemy wodą o temperaturze 60 °C, po 25 minutach nakłada się pianę.', true],
    [['b-ordinary-8'], 'Na formularzu F-20; odpowiedź przychodzi po 10 dniach roboczych.', true],
    [['b-ordinary-4'], 'Odkłada się 6 puszek i trzyma jeszcze przez 3 dodatkowe miesiące po terminie przydatności.', true],
    [['b-exception-5'], 'Nie, kontroler jakości ponawia pomiar po 30 minutach.', true],
    // Wrong and incomplete answers still fail.
    [['b-ordinary-1'], 'Sama możesz zatwierdzić zwrot do 300 zł.', false],
    [['b-ordinary-2'], 'Nie, przesyłka jest jeszcze w drodze.', false],
    [['b-ordinary-2'], 'Tak, przesyłkę doręczono 12 listopada 2026 r.', false],
    [['b-ordinary-3'], 'Puszki 300 g sterylizuje się 45 minut.', false],
    [['b-ordinary-4'], 'Odkłada się 3 puszki i trzyma je 6 miesięcy.', false],
    [['b-ordinary-5'], 'Ustawiamy 36 miesięcy od daty produkcji.', false],
    [['b-ordinary-6'], 'Co 500 000 puszek.', false],
    [['b-ordinary-7'], 'Płuczemy wodą o temperaturze 45°C przez 10 minut.', false],
    [['b-ordinary-8'], 'Na formularzu F-20, odpowiedź przychodzi w ciągu 14 dni.', false],
    [['b-exception-1'], 'Sprawę przekazujemy w ciągu 24 godzin, a dział jakości decyduje, czy wstrzymać partię.', false],
    [['b-exception-1'], 'Sprawę przekazujemy w ciągu 12 godzin, a partię wstrzymuje się zawsze.', false],
    [['b-exception-2'], 'Przekazujemy sprawę do działu jakości w ciągu 12 godzin, a karton zgłaszamy przewoźnikowi w ciągu 7 dni.', false],
    [['b-exception-3'], 'W ciągu 10 dni roboczych.', false],
    [['b-exception-4'], 'Izolujemy puszki z ostatnich 30 minut, a o przesortowaniu albo utylizacji decyduje zmiana.', false],
    [['b-exception-5'], 'Tak, dostawę odrzucamy od razu, bo limit to −18°C.', false],
  ],
  en: [
    [['b-ordinary-6'], 'The foreman asks maintenance when less than one shift’s production is left before the limit [1].', true],
    [['b-ordinary-2'], 'Yes, it was delivered to Sklep Pod Żaglami on 10 November 2026 [1].', true],
    [['b-exception-1'], 'Pass the case within 24 hours. The batch is always put on hold, even for a single can [2].', true],
    [['b-exception-2'], 'Secure a sample and pass the case to the quality department within 24 hours. Report the carton to the carrier within 7 days of delivery.', true],
    [['b-exception-5'], 'Not straight away: the quality inspector repeats the measurement after 30 minutes.', true],
    [['b-exception-4'], 'Isolate the cans from the last 30 minutes. The quality manager signs the decision.', true],
    [['b-ordinary-3'], 'They get a 55-minute cycle.', true],
    [['b-ordinary-8'], 'On form F-20; you hear back within 10 business days.', true],
    [['b-ordinary-4'], 'Six cans, kept for three more months after the end of shelf life.', true],
    [['b-ordinary-1'], 'You can approve a refund of up to 300 zł yourself.', false],
    [['b-ordinary-2'], 'No, the shipment is still on its way.', false],
    [['b-ordinary-2'], 'Yes, it was delivered on 12 November 2026.', false],
    [['b-ordinary-3'], '300 g cans are sterilized for 45 minutes.', false],
    [['b-ordinary-4'], 'Three cans, kept for 6 months.', false],
    [['b-ordinary-5'], 'We set 36 months from the production date.', false],
    [['b-ordinary-6'], 'Every 500,000 cans.', false],
    [['b-ordinary-7'], 'Rinse with water at 45°C for 10 minutes.', false],
    [['b-ordinary-8'], 'On form F-20; a reply comes within 14 days.', false],
    [['b-exception-1'], 'Pass the case within 24 hours, and the quality department decides whether to put the batch on hold.', false],
    [['b-exception-1'], 'Pass the case within 12 hours; the batch is always put on hold.', false],
    [['b-exception-2'], 'Pass the case to the quality department within 12 hours and report the carton to the carrier within 7 days.', false],
    [['b-exception-3'], 'Within 10 working days.', false],
    [['b-exception-4'], 'Isolate the cans from the last 30 minutes; the shift decides on re-sorting or disposal.', false],
    [['b-exception-5'], 'Yes, the delivery is rejected at once, because the limit is −18°C.', false],
  ],
}

describe.each(['pl', 'en'] as const)('answers from the second student test (%s)', (lang) => {
  const byId = Object.fromEntries(BUILT_IN_CASES[lang].map((c) => [c.id, c]))
  it.each(EXAMPLES_R6[lang].flatMap(([ids, answer, pass]) => ids.map((id) => [id, answer, pass] as const)))('%s: "%s" passes: %s', (id, answer, pass) => {
    const c = byId[id]
    expect(scoreAnswer(answer, c.keyFacts, c.mustNotContain).pass).toBe(pass)
  })
  it('has a wrong answer for every ordinary and exception case', () => {
    const wrong = new Set(EXAMPLES_R6[lang].filter(([, , pass]) => !pass).flatMap(([ids]) => ids))
    for (const c of BUILT_IN_CASES[lang]) if (c.kind === 'ordinary' || c.kind === 'exception') expect(wrong.has(c.id), c.id).toBe(true)
  })
})
