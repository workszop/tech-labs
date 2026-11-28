// Generates the Rybex corpus for RAG Lab (EN + PL) from the deployed Rybex app (js/docs.js on origin/main of the
// rybex repository: `git -C <rybex> show origin/main:js/docs.js > docs.js`)
// plus three training documents written for the complaint case. Real texts are copied verbatim;
// only section headings and metadata are added, and codes of other documents (PROCES-01…) become
// their titles (BODY_FIX). New sections for the copied documents come from EXT; the training
// documents are extended in TRAINING. Usage (from web/src/data): node gen-corpus.mjs <docs.js> .
// Writes documents.ts, pl/index.ts and source-paragraphs.json (the copied paragraphs, for the guard test).
// Importing this file (the tests do) runs nothing; only `node gen-corpus.mjs` generates.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
let R = {}; // Rybex documents by code, filled by main()

// [pl heading, en heading, paragraph numbers (1-based)]; paragraphs not listed come first, without a heading.
const H = {
  'PROCES-01': [[null, null, [1]], ['Częstotliwość kontroli', 'Inspection frequency', [2]], ['Pomiar i rozbiórka szwu', 'Measurement and seam teardown', [3, 4]], ['Odchylenie od normy', 'Out-of-tolerance result', [5, 6]], ['Zapis i przechowywanie', 'Records and retention', [7, 8]], ['Wyjątek: przezbrojenie', 'Exception: changeover', [9]]],
  'ARCH-01': [[null, null, [1]], ['Częstotliwość kontroli', 'Inspection frequency', [2]], ['Pomiar i rozbiórka szwu', 'Measurement and seam teardown', [3, 4]], ['Odchylenie od normy', 'Out-of-tolerance result', [5, 6]], ['Zapis i przechowywanie', 'Records and retention', [7, 8]]],
  'PROCES-02': [[null, null, [1]], ['Nastawy sterylizacji', 'Sterilization settings', [2, 3, 4]], ['Zapis cyklu i awarie', 'Cycle record and failures', [5, 6]], ['Chłodzenie i suszenie', 'Chilling and drying', [7, 8]], ['Zwolnienie i wzorcowanie', 'Release and calibration', [9, 10]]],
  'PROCES-04': [['Metryka dokumentu', 'Document details', [1]], ['Termin odpowiedzi i kategorie', 'Response time and categories', [2, 3]], ['Zagrożenie bezpieczeństwa żywności', 'Food safety hazard', [4, 5, 6]], ['Zwrot lub wymiana', 'Refund or replacement', [7]], ['Szkody w transporcie', 'Transport damage', [8]], ['Dane osobowe', 'Personal data', [9]], ['Zestawienie miesięczne', 'Monthly summary', [10]]],
  'PROCES-06': [[null, null, [1]], ['Wstrzymanie partii', 'Putting a batch on hold', [2, 3]], ['Partia u klienta', 'Batch already at the customer', [4]], ['Badanie i decyzja', 'Investigation and decision', [5, 6, 7]], ['Próbki archiwalne', 'Retention samples', [8]], ['Bombaż', 'Bulging cans', [9]]],
};

export const META = {
  'PROCES-04': { id: 'proces-04', folder: 'complaints', owner: ['Magda Kruk, obsługa reklamacji', 'Magda Kruk, Complaints'], version: '5', date: '2026-06-01', summary: ['Jak obsługujemy reklamacje: termin odpowiedzi, kategorie, zgłoszenia o zagrożeniu bezpieczeństwa żywności, zwroty, szkody w transporcie i dane osobowe.', 'How complaints are handled: response time, categories, food safety reports, refunds, transport damage and personal data.'] },
  'PROCES-06': { id: 'proces-06', folder: 'quality', owner: ['Piotr Zielak, dział jakości', 'Piotr Zielak, Quality'], version: '2', date: '2026-04-01', summary: ['Kto i kiedy wstrzymuje partię, strefa K, badanie, decyzja o partii na formularzu F-12, próbki archiwalne i zasada dla bombażu.', 'Who puts a batch on hold and when, zone K, investigation, the batch decision on form F-12, retention samples and the bulging-can rule.'] },
  'PROCES-03': { id: 'proces-03', folder: 'quality', owner: ['dział jakości', 'Quality'], version: '2', date: '2025-01-15', summary: ['Format kodu partii, data minimalnej trwałości, kontrola etykiet i ponowne znakowanie.', 'Batch code format, best-before date, label checks and re-marking.'] },
  'PROCES-02': { id: 'proces-02', folder: 'quality', owner: ['dział jakości', 'Quality'], version: '4', date: '2026-02-01', summary: ['Nastawy retorty dla puszek 170 g i 300 g, zapis cyklu, chłodzenie, suszenie i wzorcowanie.', 'Retort settings for 170 g and 300 g cans, cycle records, chilling, drying and calibration.'] },
  'PROCES-01': { id: 'proces-01', folder: 'production', owner: ['Piotr Zielak, dział jakości', 'Piotr Zielak, Quality'], version: '3', date: '2026-09-01', summary: ['Kontrola szwu puszki co 30 minut, wymiary, rozbiórka szwu, postępowanie przy odchyleniu i wyjątek po przezbrojeniu.', 'Can seam inspection every 30 minutes, dimensions, teardown, what to do when out of tolerance and the changeover exception.'] },
  'ARCH-01': { id: 'arch-01', folder: 'production', owner: ['dział jakości', 'Quality'], version: '2', date: '2024-03-01', status: 'outdated', summary: ['Archiwalna wersja kontroli szwu (do 31.08.2026). Zastąpiona przez wersję 3.', 'Archived version of the seam inspection (until 31 Aug 2026). Replaced by version 3.'] },
  'NOTATKA-01': { id: 'notatka-01', folder: 'production', owner: ['Piotr Zielak, dział jakości', 'Piotr Zielak, Quality'], version: '7/2026', date: '2026-08-25', summary: ['Komunikat o zmianie procedury kontroli szwu z wersji 2 na 3.', 'Notice about the change of the seam inspection procedure from version 2 to 3.'] },
  'INSTR-01': { id: 'instr-01', folder: 'production', owner: ['kierownik zmiany, linia 2', 'Shift manager, line 2'], version: '4', date: '2026-09-01', summary: ['Instrukcja stanowiskowa operatora zamykarki Z-2: start zmiany, praca, zacięcia, przezbrojenie, koniec zmiany.', 'Workstation instruction for the seamer Z-2 operator: start of shift, running, jams, changeover, end of shift.'] },
  'PROCES-05': { id: 'proces-05', folder: 'production', owner: ['Anna Bór, utrzymanie ruchu', 'Anna Bór, Maintenance'], version: '3', date: '2026-03-01', summary: ['Smarowanie, wymiana rolek, progi drgań, przeglądy i kalibracja zamykarek.', 'Lubrication, roller replacement, vibration limits, inspections and calibration of the seamers.'] },
  'PROCES-07': { id: 'proces-07', folder: 'hygiene', owner: ['dział jakości', 'Quality'], version: '2', date: '2025-10-01', summary: ['Mycie linii po zmianie, mycie kwaśne, mycie alergenowe po sosie musztardowym, higiena rąk.', 'Line cleaning after each shift, acid cleaning, allergen cleaning after mustard sauce, hand hygiene.'] },
  'PROCES-08': { id: 'proces-08', folder: 'hygiene', owner: ['dział jakości', 'Quality'], version: '3', date: '2026-05-01', summary: ['Przyjęcie ryby świeżej i mrożonej, histamina, dokumenty dostawy, kontrola puszek i wieczek.', 'Receiving fresh and frozen fish, histamine, delivery documents, checks of empty cans and ends.'] },
  'FAQ-01': { id: 'faq-01', folder: 'staff', owner: ['dział jakości', 'Quality'], version: '2026.09', date: '2026-09-10', summary: ['Pytania pracowników do działu jakości. Skrót: w razie różnic obowiązuje procedura.', 'Employee questions to the quality department. A summary: if anything differs, the procedure applies.'] },
};

// New sections for the twelve copied documents (key = Rybex code, as in META). Each block becomes a
// section with its own heading, inserted after the existing section whose Polish heading is `after`
// (several blocks with the same `after` keep their order), or at the end of the document when
// `after` is null. Documents without headings (no entry in H) only take `after: null`.
// { after: 'Wstrzymanie partii' | null, pl: [heading, [paragraph, ...]], en: [heading, [paragraph, ...]] }
// New text names other documents by title, never by code (the generator rejects codes).
const EXT = {
  // Obsługa reklamacji, version 5: the document around the copied rules (Task 2 of the content plan).
  'PROCES-04': [
    { after: 'Metryka dokumentu',
      pl: ['Zatwierdzenie i obieg', [
        'Wersja 5 zastępuje wersję 4 z 1 marca 2025. Procedurę zatwierdzili Piotr Zielak, kierownik działu jakości i bezpieczeństwa żywności (w części o bezpieczeństwie żywności), oraz kierownik sprzedaży (w części o zwrotach, wymianach i notach uznaniowych).',
        'Projekt nowej wersji ma na pierwszej stronie słowo „PROJEKT”. Projektu nie stosuje się w pracy, dopóki nie zostanie zatwierdzony i opublikowany w systemie dokumentów. Do tego czasu obowiązuje wersja opublikowana.']],
      en: ['Approval and distribution', [
        'Version 5 replaces version 4 of 1 March 2025. The procedure was approved by Piotr Zielak, quality and food safety manager (the food safety part), and by the sales manager (the parts on refunds, replacements and credit notes).',
        'A draft of a new version carries the word “DRAFT” on its first page. A draft is not used in daily work until it has been approved and published in the document system. Until then the published version applies.']] },
    { after: 'Metryka dokumentu',
      pl: ['Cel i zakres', [
        'Procedura opisuje, jak przyjmujemy, rozpatrujemy i zamykamy reklamacje klientów Rybex. Zgłoszenia, które mogą oznaczać zagrożenie dla zdrowia, mają szybko trafić do działu jakości.',
        'Procedura dotyczy reklamacji konsumentów i klientów handlowych, złożonych mailem, telefonicznie, listownie albo przez przedstawiciela handlowego.']],
      en: ['Purpose and scope', [
        'The procedure describes how we receive, assess and close complaints from Rybex customers. Reports that may indicate a health hazard must reach the quality department quickly.',
        'The procedure covers complaints from consumers and trade customers, made by e-mail, by phone, by letter or through a sales representative.']] },
    { after: 'Metryka dokumentu',
      pl: ['Definicje', [
        'Reklamacja – zgłoszenie klienta, że produkt albo dostawa ma wadę, z żądaniem zwrotu pieniędzy, wymiany albo korekty faktury.',
        'Zgłoszenie – każda sprawa klienta wpisana do rejestru reklamacji. Reklamacja jest jednym z rodzajów zgłoszeń.',
        'Zagrożenie bezpieczeństwa żywności – zgłoszenie, przy którym produkt może zaszkodzić zdrowiu. Które zgłoszenia się do nich zalicza, podaje sekcja „Zagrożenie bezpieczeństwa żywności”.',
        'Partia – puszki jednego produktu wyprodukowane jednego dnia na jednej linii i oznaczone tym samym kodem partii w formacie RYB-RRMMDD-L.',
        'Konsument – osoba prywatna, która kupiła produkt w sklepie. Klient handlowy – sklep, sieć handlowa albo hurtownia, która kupuje od Rybex na podstawie umowy i faktury.',
        'Pracownik obsługi reklamacji – osoba z obsługi reklamacji i klienta, której sprawę przydzielono w rejestrze.']],
      en: ['Definitions', [
        'Complaint – a customer’s report that a product or a delivery is faulty, with a request for a refund, a replacement or a corrected invoice.',
        'Report – any customer case entered in the complaints register. A complaint is one kind of report.',
        'Food safety hazard – a report in which the product may harm health. Which reports count as such is set out in the section “Food safety hazard”.',
        'Batch – cans of one product made on one day on one line and marked with the same batch code in the format RYB-YYMMDD-L.',
        'Consumer – a private person who bought the product in a shop. Trade customer – a shop, a retail chain or a wholesaler that buys from Rybex under a contract and against an invoice.',
        'Complaints officer – the person from complaints and customer service to whom the case is assigned in the register.']] },
    { after: 'Metryka dokumentu',
      pl: ['Odpowiedzialność', [
        'Pracownik obsługi reklamacji przyjmuje zgłoszenie, nadaje mu numer i kategorię, zbiera dowody, prowadzi kontakt z klientem i zamyka sprawę w rejestrze.',
        'Magda Kruk, właścicielka procedury, przydziela sprawy, pilnuje terminów i przygotowuje zestawienie miesięczne.',
        'Dział jakości ocenia zgłoszenia o możliwym zagrożeniu bezpieczeństwa żywności, bada próbki i decyduje, czy partię trzeba wstrzymać według procedury „Wstrzymanie i zwolnienie partii”.',
        'Kierownik sprzedaży zatwierdza zwroty i noty uznaniowe powyżej limitu pracownika obsługi reklamacji. Dział logistyki podaje dane przesyłki z systemu wysyłek: datę wydania, przewoźnika, numer listu przewozowego i datę doręczenia.',
        'Marek Lis (IT i ochrona danych) nadaje uprawnienia do rejestru reklamacji i usuwa z niego dane osobowe po upływie okresu przechowywania.']],
      en: ['Responsibilities', [
        'The complaints officer receives the report, gives it a number and a category, collects the evidence, keeps in contact with the customer and closes the case in the register.',
        'Magda Kruk, the owner of the procedure, assigns cases, monitors deadlines and prepares the monthly summary.',
        'The quality department assesses reports of a possible food safety hazard, tests samples and decides whether the batch must be put on hold under the “Batch hold and release” procedure.',
        'The sales manager approves refunds and credit notes above the complaints officer’s limit. The logistics department supplies the shipment data from the dispatch system: the dispatch date, the carrier, the waybill number and the delivery date.',
        'Marek Lis (IT and data protection) grants access to the complaints register and removes personal data from it when the retention period ends.']] },
    { after: 'Metryka dokumentu',
      pl: ['Przebieg obsługi reklamacji', [
        '1. Przyjęcie. Zgłoszenia przyjmuje się mailem na skrzynkę reklamacji, telefonicznie w dni robocze w godzinach 8:00–16:00, listownie albo od przedstawiciela handlowego. Zgłoszenie telefoniczne pracownik spisuje na formularzu reklamacyjnym.',
        '2. Rejestracja. Tego samego dnia roboczego zgłoszenie trafia do rejestru reklamacji: numer, data wpływu, dane zgłaszającego, kod partii albo dopisek „partia nieustalona”, kategoria i status „otwarta”. Zgłoszenie, które wpłynęło w dzień wolny, rejestruje się w pierwszym dniu roboczym, z faktyczną datą wpływu.',
        '3. Ocena wstępna. Pracownik sprawdza, czy zgłoszenie dotyczy zapachu, wybrzuszenia puszki, syku przy otwieraniu lub podejrzenia zatrucia. Jeśli tak, postępuje według sekcji „Zagrożenie bezpieczeństwa żywności”, a pozostałe kroki wykonuje równolegle.',
        '4. Dowody. Pracownik prosi klienta o dowody wymienione w sekcji „Dowody i próbki” i do czasu ich otrzymania ustawia status „czeka na klienta”. Czas oczekiwania na klienta wlicza się do terminu odpowiedzi.',
        '5. Rozpatrzenie. Reklamację uznaje się w całości, uznaje w części albo odrzuca, a uzasadnienie wpisuje się do rejestru.',
        '6. Odpowiedź. Klient dostaje odpowiedź na piśmie, mailem albo listem. Rozmowa telefoniczna nie zastępuje odpowiedzi na piśmie.',
        '7. Zamknięcie. Sprawę zamyka się w rejestrze, gdy klient dostał odpowiedź, a zwrot, wymiana albo nota uznaniowa zostały wykonane. Od daty zamknięcia liczy się okres przechowywania danych osobowych.']],
      en: ['Handling a complaint step by step', [
        '1. Intake. Reports are received by e-mail in the complaints inbox, by phone on working days from 8:00 a.m. to 4:00 p.m., by letter or from a sales representative. The officer writes down a phone report on the complaint form.',
        '2. Registration. On the same working day the report goes into the complaints register: number, date of arrival, details of the person reporting, the batch code or the note “batch not established”, category and the status “open”. A report that arrived on a day off is registered on the first working day, with its actual date of arrival.',
        '3. First assessment. The officer checks whether the report concerns smell, a bulging can, hissing on opening or suspected poisoning. If it does, the officer follows the section “Food safety hazard” and carries out the other steps at the same time.',
        '4. Evidence. The officer asks the customer for the evidence listed in the section “Evidence and samples” and sets the status “waiting for the customer” until it arrives. Time spent waiting for the customer counts toward the response deadline.',
        '5. Assessment. The complaint is accepted in full, accepted in part or rejected, and the reasons are written in the register.',
        '6. Answer. The customer gets a written answer, by e-mail or by letter. A phone call does not replace the written answer.',
        '7. Closing. The case is closed in the register once the customer has had the answer and the refund, replacement or credit note has been carried out. The retention period for personal data runs from the closing date.']] },
    { after: 'Termin odpowiedzi i kategorie',
      pl: ['Kategorie i priorytety', [
        'Priorytet kategorii wynika z kolejności w sekcji „Termin odpowiedzi i kategorie”: „zapach lub świeżość” ma najwyższy, „dostawa lub faktura” najniższy.',
        'Zapach lub świeżość: obcy albo nieprzyjemny zapach po otwarciu, zmieniony kolor ryby, mętna albo spieniona zalewa, kwaśny smak.',
        'Uszkodzenie puszki: wybrzuszone wieczko albo dno, wgniecenie na szwie, rdza, wyciek, puszka nieszczelna albo otwarta przed sprzedażą.',
        'Etykieta lub kod: nieczytelny albo brakujący kod partii, błędna data minimalnej trwałości, etykieta krzywa, zamieniona albo odklejona.',
        'Jakość produktu: rozpadająca się albo zbyt twarda ryba, ości, za mało ryby w stosunku do zalewy, smak inny niż zwykle, ale bez obcego zapachu.',
        'Dostawa lub faktura: zgnieciony albo przemoczony karton, brakujące kartony, pomylony produkt, opóźniona dostawa, błędna cena lub ilość na fakturze.',
        'Przykład: sklep zgłasza zgnieciony karton z dostawy, a w nim wybrzuszoną puszkę. Zgłoszenie dostaje kategorię „uszkodzenie puszki”, bo ma ona wyższy priorytet niż „dostawa lub faktura”. Zgnieciony karton opisuje się w treści zgłoszenia.']],
      en: ['Categories and priorities', [
        'The categories rank in the order in which the section “Response time and categories” lists them: “smell or freshness” highest, “delivery or invoice” lowest.',
        'Smell or freshness: a foreign or unpleasant smell on opening, a change in the colour of the fish, cloudy or foaming liquid, a sour taste.',
        'Damaged can: a bulging end or bottom, a dent in the seam, rust, a leak, a can that is not airtight or was opened before sale.',
        'Label or code: an illegible or missing batch code, a wrong best-before date, a label that is crooked, swapped or coming off.',
        'Product quality: fish that falls apart or is too hard, bones, too little fish for the amount of liquid, an unusual taste but no foreign smell.',
        'Delivery or invoice: a crushed or soaked carton, missing cartons, the wrong product, a late delivery, a wrong price or quantity on the invoice.',
        'Example: a shop reports a crushed carton from a delivery with a bulging can inside. The report gets the category “damaged can”, because it has a higher priority than “delivery or invoice”. The crushed carton is described in the text of the report.']] },
    { after: 'Zagrożenie bezpieczeństwa żywności',
      pl: ['Dowody i próbki', [
        'Od klienta prosi się o zdjęcie produktu i opakowania, zdjęcie dna puszki z kodem partii i datą minimalnej trwałości oraz dowód zakupu, czyli paragon albo fakturę. Klient handlowy podaje dodatkowo numer dokumentu wydania WZ albo numer faktury.',
        'Brak paragonu nie jest powodem odrzucenia reklamacji. Konsument bez dowodu zakupu może dostać wymianę produktu, ale nie zwrot pieniędzy.',
        'Próbkę, czyli reklamowaną puszkę, odbiera od klienta kurier na koszt Rybex. Wybrzuszonej puszki nie wysyła się kurierem; jej odbiór uzgadnia dział jakości.',
        'Próbka dostaje w rejestrze numer zgłoszenia i datę przyjęcia. Dział jakości przechowuje ją do zamknięcia sprawy, a w sprawach o zagrożenie bezpieczeństwa żywności do decyzji o partii na formularzu F-12.']],
      en: ['Evidence and samples', [
        'Ask the customer for a photo of the product and its packaging, a photo of the can bottom showing the batch code and the best-before date, and proof of purchase, that is a receipt or an invoice. A trade customer also gives the number of the WZ dispatch note or the invoice number.',
        'A missing receipt is not a reason to reject a complaint. A consumer without proof of purchase may get a product replacement, but not a refund.',
        'The sample (the can in question) is collected from the customer by a courier at Rybex’s cost. A bulging can is not sent by courier; the quality department arranges its collection.',
        'The sample is entered in the register with the report number and the date it was received. The quality department keeps it until the case is closed, and in food safety cases until the batch decision on form F-12.']] },
    { after: 'Zwrot lub wymiana',
      pl: ['Rozliczenie z konsumentem i klientem handlowym', [
        'Konsumentowi zwrot wypłaca się przelewem na wskazany przez niego rachunek, w ciągu 5 dni roboczych od uznania reklamacji.',
        'Klient handlowy nie dostaje zwrotu pieniędzy. Uznaną reklamację rozlicza się z nim notą uznaniową albo fakturą korygującą, którą wystawia dział sprzedaży na wniosek obsługi reklamacji. Limit pracownika obsługi reklamacji obowiązuje także przy notach uznaniowych, a wyższe kwoty zatwierdza kierownik sprzedaży.']],
      en: ['Settlement with consumers and trade customers', [
        'A consumer’s refund is paid by bank transfer to the account the consumer gives, within 5 working days of the complaint being accepted.',
        'A trade customer does not get a cash refund. An accepted complaint is settled with a credit note or a corrective invoice, issued by the sales department at the request of the complaints team. The complaints officer’s limit also applies to credit notes, and higher amounts are approved by the sales manager.']] },
    { after: 'Szkody w transporcie',
      pl: ['Protokół szkody i przewoźnik', [
        'Szkodę widoczną przy rozładunku odbiorca opisuje na liście przewozowym i w protokole szkody, który podpisuje kierowca przewoźnika. Brak uwag na liście przewozowym nie zamyka sprawy: szkodę ukrytą, zauważoną dopiero przy rozpakowaniu, także zgłasza się przewoźnikowi, w tym samym terminie liczonym od dostawy.',
        'Datę dostawy i numer listu przewozowego bierze się z systemu wysyłek, a nie z pamięci klienta. Dane przesyłki podaje dział logistyki na prośbę obsługi reklamacji.',
        'Zgłoszenie szkody wysyła przewoźnikowi pracownik obsługi reklamacji, mailem, z kopią do działu logistyki. Status w rejestrze zmienia się wtedy na „zgłoszona przewoźnikowi”.']],
      en: ['Damage report and the carrier', [
        'The consignee describes damage visible at unloading on the waybill and in a damage report signed by the carrier’s driver. A waybill without remarks does not close the matter: hidden damage, noticed only on unpacking, is also reported to the carrier, within the same deadline counted from delivery.',
        'The delivery date and the waybill number are taken from the dispatch system, not from the customer’s memory. The logistics department provides the shipment data at the request of the complaints team.',
        'The damage report is sent to the carrier by the complaints officer, by e-mail, with a copy to the logistics department. The status in the register then changes to “reported to the carrier”.']] },
    { after: 'Szkody w transporcie',
      pl: ['Kontakt z klientem i wzory odpowiedzi', [
        'W ciągu 2 dni roboczych od wpływu klient dostaje potwierdzenie z numerem zgłoszenia oraz imieniem i nazwiskiem pracownika, który prowadzi sprawę.',
        'Odpowiedź pisze się na wzorze z systemu dokumentów („Uznanie reklamacji” albo „Odrzucenie reklamacji”), prostym językiem, bez wewnętrznych skrótów i nazw procedur. Przyczyny wady nie podaje się, dopóki nie ustali jej dział jakości.',
        'Klient może odwołać się od odrzucenia reklamacji w ciągu 14 dni od otrzymania odpowiedzi. Odwołanie rozpatruje Magda Kruk, a gdy sprawa dotyczyła jakości produktu, kierownik działu jakości.']],
      en: ['Communication with the customer and templates', [
        'Within 2 working days of receipt the customer gets a confirmation with the report number and the name of the officer handling the case.',
        'The answer is written on a template from the document system (“Complaint accepted” or “Complaint rejected”), in plain language, without internal abbreviations or procedure names. The cause of a defect is not given until the quality department has established it.',
        'A customer may appeal against a rejected complaint within 14 days of receiving the answer. The appeal is decided by Magda Kruk or, when the case concerned product quality, by the quality manager.']] },
    { after: 'Dane osobowe',
      pl: ['Zapisy i okres przechowywania', [
        'Rejestr reklamacji prowadzi się w systemie obsługi klienta. Dostęp do niego mają tylko obsługa reklamacji i dział jakości, a uprawnienia nadaje Marek Lis na wniosek właścicielki procedury.',
        'Eksportów z rejestru nie przesyła się poza te dwa działy. Do zestawień dla dyrekcji i do szkoleń używa się danych bez imion, nazwisk i numerów telefonów.',
        'Formularz reklamacyjny, korespondencję z klientem, zdjęcia i zgłoszenia do przewoźnika przechowuje się 3 lata od zamknięcia sprawy. Dane osobowe usuwa się z nich wcześniej, w terminie podanym w sekcji „Dane osobowe”.']],
      en: ['Records and retention', [
        'The complaints register is kept in the customer service system. Only the complaints team and the quality department have access to it, and access rights are granted by Marek Lis at the request of the procedure’s owner.',
        'Exports from the register are not sent outside these two departments. Summaries for management and training materials use data without names and phone numbers.',
        'The complaint form, the correspondence with the customer, photos and reports to the carrier are kept for 3 years from closing the case. Personal data is removed from them earlier, by the deadline in the section “Personal data”.']] },
    { after: 'Zestawienie miesięczne',
      pl: ['Dokumenty powiązane', [
        '„Wstrzymanie i zwolnienie partii”: co dzieje się z partią po zgłoszeniu o zagrożeniu, w tym zasada dla wybrzuszonych puszek.',
        '„Etykietowanie i kod partii”: format kodu partii i data minimalnej trwałości, potrzebne do odczytania zdjęcia dna puszki.',
        'Zapisy: rejestr reklamacji, formularz reklamacyjny, protokół szkody przewoźnika, formularz F-12 „Decyzja o partii”.']],
      en: ['Related documents', [
        '“Batch hold and release”: what happens to the batch after a hazard report, including the rule for bulging cans.',
        '“Labeling and batch code”: the batch code format and the best-before date, needed to read the photo of the can bottom.',
        'Records: the complaints register, the complaint form, the carrier’s damage report, form F-12 “Batch decision”.']] },
    { after: 'Zestawienie miesięczne',
      pl: ['Historia zmian', [
        'Wersja 1, 15 marca 2021: pierwsze wydanie. Odpowiedź na reklamację w ciągu 30 dni.',
        'Wersja 2, 1 września 2022: pięć kategorii zgłoszeń i zasada najwyższego priorytetu. Termin odpowiedzi skrócony do 14 dni.',
        'Wersja 3, 1 kwietnia 2023: nowa sekcja o szkodach w transporcie, zgłoszenie do przewoźnika w ciągu 7 dni od dostawy.',
        'Wersja 4, 1 marca 2025: dane osobowe przechowywane 12 miesięcy od zamknięcia sprawy i usuwane przez IT i ochronę danych.',
        'Wersja 5, 1 czerwca 2026: zgłoszenia o zagrożeniu bezpieczeństwa żywności w osobnej sekcji, przekazanie do działu jakości skrócone z 48 do 24 godzin. Limit zwrotu dla pracownika obsługi reklamacji podniesiony ze 150 do 200 zł. Nowe zestawienie miesięczne dla dyrekcji.']],
      en: ['Change history', [
        'Version 1, 15 March 2021: first issue. Complaints answered within 30 days.',
        'Version 2, 1 September 2022: five report categories and the highest-priority rule. Response time shortened to 14 days.',
        'Version 3, 1 April 2023: new section on transport damage, report to the carrier within 7 days of delivery.',
        'Version 4, 1 March 2025: personal data kept for 12 months after the case is closed and removed by IT and data protection.',
        'Version 5, 1 June 2026: reports of a food safety hazard in a separate section, hand-over to the quality department shortened from 48 to 24 hours. Refund limit for the complaints officer raised from 150 to 200 zł. New monthly summary for plant management.']] },
  ],
};
export { EXT };

/** Inserts the EXT blocks of document `code` into its sections ({ hp, he, pl: [], en: [] }); returns a new list. */
export function insertExt(code, sections, blocks = []) {
  const out = sections.map((s) => ({ ...s }));
  const cursor = new Map(); // anchor heading -> index after the last block inserted there
  for (const b of blocks) {
    const [hp, pl] = b.pl ?? [], [he, en] = b.en ?? [];
    if (!hp || !he) throw new Error(`EXT ${code}: a block needs a heading in both languages`);
    if (!pl?.length || !en?.length) throw new Error(`EXT ${code} "${hp}": a block needs paragraphs in both languages`);
    if (pl.length !== en.length) throw new Error(`EXT ${code} "${hp}": ${pl.length} Polish paragraphs against ${en.length} English`);
    if (out.some((s) => s.hp === hp || s.he === he)) throw new Error(`EXT ${code}: heading "${hp}" / "${he}" already exists in the document`);
    const sec = { hp, he, pl: [...pl], en: [...en] };
    if (b.after === null) { out.push(sec); continue; }
    let at = cursor.get(b.after);
    if (at === undefined) {
      const hits = out.flatMap((s, i) => (s.hp === b.after ? [i] : []));
      if (hits.length === 0) throw new Error(`EXT ${code}: no section "${b.after}"`);
      if (hits.length > 1) throw new Error(`EXT ${code}: section "${b.after}" is not unique`);
      at = hits[0] + 1;
    }
    out.splice(at, 0, sec);
    for (const [k, v] of cursor) if (v >= at) cursor.set(k, v + 1);
    cursor.set(b.after, at + 1);
  }
  return out;
}

// Training documents for the complaint case (not in the Rybex app).
const TRAINING = [
  { id: 'proces-04-v6', folder: 'complaints', status: 'draft', version: '6', date: '2026-11-02', owner: ['obsługa reklamacji', 'Complaints'],
    title: ['Obsługa reklamacji – projekt wersji 6', 'Complaint handling – draft version 6'],
    summary: ['Projekt do konsultacji: krótsze terminy i wyższy limit zwrotu. Niezatwierdzony. Dokument szkoleniowy.', 'Draft for consultation: shorter deadlines and a higher refund limit. Not approved. Training document.'],
    blocks: [
      [null, null, ['Wersja 6 – PROJEKT do konsultacji z 2 listopada 2026. Nie stosować przed zatwierdzeniem przez dział jakości i dział sprzedaży.'], ['Version 6 – DRAFT for consultation, 2 November 2026. Do not apply before it is approved by the quality department and the sales department.']],
      // From here on the draft reads like a procedure in force: only the first paragraph and the change history say otherwise.
      ['Metryka dokumentu', 'Document details',
        ['Wersja 6. Właścicielką procedury jest Magda Kruk z obsługi reklamacji i klienta. Część o bezpieczeństwie żywności zatwierdza dział jakości.'],
        ['Version 6. The procedure is owned by Magda Kruk of complaints and customer service. The food safety part is approved by the quality department.']],
      ['Zatwierdzenie i obieg', 'Approval and distribution',
        ['Wersja 6 zastępuje wersję 5 z 1 czerwca 2026. Procedurę zatwierdzają Piotr Zielak, kierownik działu jakości i bezpieczeństwa żywności (w części o bezpieczeństwie żywności), oraz kierownik sprzedaży (w części o zwrotach, wymianach i notach uznaniowych).'],
        ['Version 6 replaces version 5 of 1 June 2026. The procedure is approved by Piotr Zielak, quality and food safety manager (the food safety part), and by the sales manager (the parts on refunds, replacements and credit notes).']],
      ['Cel i zakres', 'Purpose and scope',
        ['Procedura opisuje, jak przyjmujemy, rozpatrujemy i zamykamy reklamacje klientów Rybex. Zgłoszenia, które mogą oznaczać zagrożenie dla zdrowia, mają szybko trafić do działu jakości.',
          'Procedura dotyczy reklamacji konsumentów i klientów handlowych, złożonych mailem, telefonicznie, listownie albo przez przedstawiciela handlowego.'],
        ['The procedure describes how we receive, assess and close complaints from Rybex customers. Reports that may indicate a health hazard must reach the quality department quickly.',
          'The procedure covers complaints from consumers and trade customers, made by e-mail, by phone, by letter or through a sales representative.']],
      ['Definicje', 'Definitions',
        ['Reklamacja – zgłoszenie klienta, że produkt albo dostawa ma wadę, z żądaniem zwrotu pieniędzy, wymiany albo korekty faktury. Zgłoszenie – każda sprawa klienta wpisana do rejestru reklamacji. Zagrożenie bezpieczeństwa żywności – zgłoszenie opisane w sekcji o tej nazwie. Partia – puszki jednego produktu wyprodukowane jednego dnia na jednej linii i oznaczone tym samym kodem partii w formacie RYB-RRMMDD-L.',
          'Konsument – osoba prywatna, która kupiła produkt w sklepie. Klient handlowy – sklep, sieć handlowa albo hurtownia, która kupuje od Rybex na podstawie umowy i faktury.'],
        ['Complaint – a customer’s report that a product or a delivery is faulty, with a request for a refund, a replacement or a corrected invoice. Report – any customer case entered in the complaints register. Food safety hazard – a report as described in the section of that name. Batch – cans of one product made on one day on one line and marked with the same batch code in the format RYB-YYMMDD-L.',
          'Consumer – a private person who bought the product in a shop. Trade customer – a shop, a retail chain or a wholesaler that buys from Rybex under a contract and against an invoice.']],
      ['Odpowiedzialność', 'Responsibilities',
        ['Pracownik obsługi reklamacji przyjmuje zgłoszenie, nadaje mu numer i kategorię, zbiera dowody, prowadzi kontakt z klientem i zamyka sprawę w rejestrze. Magda Kruk przydziela sprawy, pilnuje terminów i przygotowuje zestawienie tygodniowe.',
          'Dział jakości ocenia zgłoszenia o możliwym zagrożeniu bezpieczeństwa żywności, bada próbki i decyduje, czy partię trzeba wstrzymać według procedury „Wstrzymanie i zwolnienie partii”. Kierownik sprzedaży zatwierdza zwroty i noty uznaniowe powyżej limitu pracownika obsługi reklamacji.'],
        ['The complaints officer receives the report, gives it a number and a category, collects the evidence, keeps in contact with the customer and closes the case in the register. Magda Kruk assigns cases, monitors deadlines and prepares the weekly summary.',
          'The quality department assesses reports of a possible food safety hazard, tests samples and decides whether the batch must be put on hold under the “Batch hold and release” procedure. The sales manager approves refunds and credit notes above the complaints officer’s limit.']],
      ['Przebieg obsługi reklamacji', 'Handling a complaint step by step',
        ['1. Przyjęcie. Zgłoszenia przyjmuje się mailem na skrzynkę reklamacji, telefonicznie w dni robocze w godzinach 8:00–16:00, listownie albo od przedstawiciela handlowego.',
          '2. Rejestracja. Tego samego dnia roboczego zgłoszenie trafia do rejestru reklamacji z numerem, datą wpływu, kodem partii albo dopiskiem „partia nieustalona”, kategorią i statusem „otwarta”.',
          '3. Ocena wstępna. Pracownik sprawdza, czy zgłoszenie dotyczy zapachu, wybrzuszenia puszki, syku przy otwieraniu lub podejrzenia zatrucia. Jeśli tak, postępuje według sekcji „Zagrożenie bezpieczeństwa żywności”.',
          '4. Dowody. Pracownik prosi klienta o dowody i do czasu ich otrzymania ustawia status „czeka na klienta”. Czas oczekiwania wlicza się do terminu odpowiedzi.',
          '5. Rozpatrzenie. Reklamację uznaje się w całości, uznaje w części albo odrzuca, a uzasadnienie wpisuje się do rejestru.',
          '6. Odpowiedź. Klient dostaje odpowiedź mailem albo listem. Jeśli klient się na to zgodzi, wystarczy odpowiedź telefoniczna, a pracownik opisuje rozmowę w rejestrze.',
          '7. Zamknięcie. Sprawę zamyka się w rejestrze, gdy klient dostał odpowiedź, a zwrot, wymiana albo nota uznaniowa zostały wykonane.'],
        ['1. Intake. Reports are received by e-mail in the complaints inbox, by phone on working days from 8:00 a.m. to 4:00 p.m., by letter or from a sales representative.',
          '2. Registration. On the same working day the report goes into the complaints register with a number, the date of arrival, the batch code or the note “batch not established”, a category and the status “open”.',
          '3. First assessment. The officer checks whether the report concerns smell, a bulging can, hissing on opening or suspected poisoning. If it does, the officer follows the section “Food safety hazard”.',
          '4. Evidence. The officer asks the customer for evidence and sets the status “waiting for the customer” until it arrives. Waiting time counts toward the response deadline.',
          '5. Assessment. The complaint is accepted in full, accepted in part or rejected, and the reasons are written in the register.',
          '6. Answer. The customer gets an answer by e-mail or by letter. If the customer agrees, an answer by phone is enough, and the officer describes the call in the register.',
          '7. Closing. The case is closed in the register once the customer has had the answer and the refund, replacement or credit note has been carried out.']],
      ['Termin odpowiedzi i kategorie', 'Response time and categories',
        ['Na każdą reklamację odpowiadamy w ciągu 10 dni roboczych od zgłoszenia. Termin liczy się od dnia, w którym wiadomość wpłynęła do skrzynki reklamacji, a nie od dnia jej odczytania.',
          'Każde zgłoszenie dostaje numer w rejestrze reklamacji i jedną kategorię: zapach lub świeżość, uszkodzenie puszki, etykieta lub kod, jakość produktu, dostawa lub faktura. Gdy klient opisuje kilka problemów, wybiera się kategorię o najwyższym priorytecie.'],
        ['Every complaint is answered within 10 working days of submission. The deadline counts from the day the message arrived in the complaints inbox, not from the day it was read.',
          'Each report gets a number in the complaints register and one category: smell or freshness, damaged can, label or code, product quality, delivery or invoice. When the customer describes several problems, the category with the highest priority is chosen.']],
      ['Kategorie i priorytety', 'Categories and priorities',
        ['Priorytet kategorii wynika z kolejności w sekcji „Termin odpowiedzi i kategorie”: „zapach lub świeżość” ma najwyższy, „dostawa lub faktura” najniższy. Wybrzuszone wieczko, wgniecenie na szwie albo wyciek to uszkodzenie puszki.',
          'Przykład: sklep zgłasza zgnieciony karton z dostawy, a w nim wybrzuszoną puszkę. Zgłoszenie dostaje kategorię „uszkodzenie puszki”, bo ma ona wyższy priorytet niż „dostawa lub faktura”. Zgnieciony karton opisuje się w treści zgłoszenia.'],
        ['The categories rank in the order in which the section “Response time and categories” lists them: “smell or freshness” highest, “delivery or invoice” lowest. A bulging end, a dent in the seam or a leak is a damaged can.',
          'Example: a shop reports a crushed carton from a delivery with a bulging can inside. The report gets the category “damaged can”, because it has a higher priority than “delivery or invoice”. The crushed carton is described in the text of the report.']],
      ['Zagrożenie bezpieczeństwa żywności', 'Food safety hazard',
        ['Zgłoszenia dotyczące zapachu, wybrzuszenia puszki, syku przy otwieraniu lub podejrzenia zatrucia przekazujemy do działu jakości w ciągu 12 godzin, razem z zabezpieczoną próbką i numerem partii.',
          'Kategoria zgłoszenia nie ma tu znaczenia. Klienta prosi się, żeby nie wyrzucał puszki i nie jadł jej zawartości.',
          'Jeżeli klient nie zna numeru partii, prosi się go o zdjęcie dna puszki. Bez numeru partii sprawa i tak trafia do działu jakości, z dopiskiem „partia nieustalona”.'],
        ['Reports about smell, a bulging can, hissing on opening or suspected poisoning are passed to the quality department within 12 hours, together with a secured sample and the batch number.',
          'The category of the report does not matter here. The customer is asked not to throw the can away and not to eat its contents.',
          'If the customer does not know the batch number, ask for a photo of the can bottom. Without a batch number the case still goes to the quality department, marked “batch not established”.']],
      ['Dowody i próbki', 'Evidence and samples',
        ['Od klienta prosi się o zdjęcie produktu i opakowania, zdjęcie dna puszki z kodem partii i datą minimalnej trwałości oraz dowód zakupu. Konsument bez dowodu zakupu może dostać wymianę produktu, ale nie zwrot pieniędzy.',
          'Próbkę odbiera od klienta kurier na koszt Rybex. Wybrzuszonej puszki nie wysyła się kurierem; jej odbiór uzgadnia dział jakości. Dział jakości przechowuje próbkę do zamknięcia sprawy, a w sprawach o zagrożenie bezpieczeństwa żywności do decyzji o partii na formularzu F-12.'],
        ['Ask the customer for a photo of the product and its packaging, a photo of the can bottom showing the batch code and the best-before date, and proof of purchase. A consumer without proof of purchase may get a product replacement, but not a refund.',
          'The sample is collected from the customer by a courier at Rybex’s cost. A bulging can is not sent by courier; the quality department arranges its collection. The quality department keeps the sample until the case is closed, and in food safety cases until the batch decision on form F-12.']],
      ['Zwrot lub wymiana', 'Refund or replacement',
        ['Klientowi oferujemy zwrot pieniędzy lub wymianę produktu. Zwrot do 300 zł zatwierdza pracownik obsługi reklamacji, a wyższe kwoty kierownik sprzedaży.'],
        ['The customer is offered a refund or a product replacement. A refund up to 300 zł is approved by the complaints officer, higher amounts by the sales manager.']],
      ['Rozliczenie z konsumentem i klientem handlowym', 'Settlement with consumers and trade customers',
        ['Konsumentowi zwrot wypłaca się przelewem w ciągu 5 dni roboczych od uznania reklamacji. Klient handlowy nie dostaje zwrotu pieniędzy: uznaną reklamację rozlicza się z nim notą uznaniową albo fakturą korygującą, którą wystawia dział sprzedaży. Limit pracownika obsługi reklamacji obowiązuje także przy notach uznaniowych.'],
        ['A consumer’s refund is paid by bank transfer within 5 working days of the complaint being accepted. A trade customer does not get a cash refund: an accepted complaint is settled with a credit note or a corrective invoice, issued by the sales department. The complaints officer’s limit also applies to credit notes.']],
      ['Szkody w transporcie', 'Transport damage',
        ['Uszkodzenia powstałe w transporcie (zgnieciony karton, przemoczona paleta) zgłasza się przewoźnikowi w ciągu 7 dni od dostawy. Do zgłoszenia dołącza się zdjęcia i list przewozowy.'],
        ['Damage caused in transport (a crushed carton, a soaked pallet) is reported to the carrier within 7 days of delivery. Photos and the waybill are attached to the report.']],
      ['Protokół szkody i przewoźnik', 'Damage report and the carrier',
        ['Szkodę widoczną przy rozładunku odbiorca opisuje na liście przewozowym i w protokole szkody. Brak uwag na liście przewozowym nie zamyka sprawy: szkodę ukrytą, zauważoną dopiero przy rozpakowaniu, także zgłasza się przewoźnikowi, w tym samym terminie liczonym od dostawy.',
          'Datę dostawy i numer listu przewozowego bierze się z systemu wysyłek. Zgłoszenie szkody wysyła przewoźnikowi pracownik obsługi reklamacji, z kopią do działu logistyki, i zmienia status w rejestrze na „zgłoszona przewoźnikowi”.'],
        ['The consignee describes damage visible at unloading on the waybill and in a damage report. A waybill without remarks does not close the matter: hidden damage, noticed only on unpacking, is also reported to the carrier, within the same deadline counted from delivery.',
          'The delivery date and the waybill number are taken from the dispatch system. The damage report is sent to the carrier by the complaints officer, with a copy to the logistics department, and the status in the register changes to “reported to the carrier”.']],
      ['Kontakt z klientem i wzory odpowiedzi', 'Communication with the customer and templates',
        ['W ciągu 2 dni roboczych od wpływu klient dostaje potwierdzenie z numerem zgłoszenia. Odpowiedź pisze się na wzorze z systemu dokumentów, prostym językiem, a przyczyny wady nie podaje się, dopóki nie ustali jej dział jakości.',
          'Klient może odwołać się od odrzucenia reklamacji w ciągu 14 dni od otrzymania odpowiedzi. Odwołanie rozpatruje Magda Kruk, a gdy sprawa dotyczyła jakości produktu, kierownik działu jakości.'],
        ['Within 2 working days of receipt the customer gets a confirmation with the report number. The answer is written on a template from the document system, in plain language, and the cause of a defect is not given until the quality department has established it.',
          'A customer may appeal against a rejected complaint within 14 days of receiving the answer. The appeal is decided by Magda Kruk or, when the case concerned product quality, by the quality manager.']],
      ['Dane osobowe', 'Personal data',
        ['Dane osobowe klienta z reklamacji przechowuje się przez 12 miesięcy od zamknięcia sprawy. Potem Marek Lis (IT i ochrona danych) usuwa je z rejestru i zostaje sama treść zgłoszenia.'],
        ['The customer’s personal data from a complaint is kept for 12 months after the case is closed. Then Marek Lis (IT and data protection) removes it from the register and only the text of the report stays.']],
      ['Zapisy i okres przechowywania', 'Records and retention',
        ['Rejestr reklamacji prowadzi się w systemie obsługi klienta. Dostęp mają tylko obsługa reklamacji i dział jakości, a eksportów z rejestru nie przesyła się poza te dwa działy. Formularz reklamacyjny, korespondencję, zdjęcia i zgłoszenia do przewoźnika przechowuje się 3 lata od zamknięcia sprawy.'],
        ['The complaints register is kept in the customer service system. Only the complaints team and the quality department have access, and exports from the register are not sent outside these two departments. The complaint form, the correspondence, photos and reports to the carrier are kept for 3 years from closing the case.']],
      ['Zestawienie tygodniowe', 'Weekly summary',
        ['Co tydzień, w poniedziałek, obsługa reklamacji przekazuje dyrekcji zakładu zestawienie: liczbę zgłoszeń w każdej kategorii i partie, które pojawiły się więcej niż dwa razy.'],
        ['Every week, on Monday, the complaints team gives the plant management a summary: the number of reports in each category and the batches that came up more than twice.']],
      ['Dokumenty powiązane', 'Related documents',
        ['„Wstrzymanie i zwolnienie partii”, „Etykietowanie i kod partii”. Zapisy: rejestr reklamacji, formularz reklamacyjny, protokół szkody przewoźnika, formularz F-12 „Decyzja o partii”.'],
        ['“Batch hold and release”, “Labeling and batch code”. Records: the complaints register, the complaint form, the carrier’s damage report, form F-12 “Batch decision”.']],
      ['Historia zmian', 'Change history',
        ['Wersje 1–4, od 15 marca 2021 do 1 marca 2025: kategorie zgłoszeń, szkody w transporcie, dane osobowe.',
          'Wersja 5, 1 czerwca 2026: zgłoszenia o zagrożeniu bezpieczeństwa żywności w osobnej sekcji, limit zwrotu 200 zł, zestawienie miesięczne.',
          'Wersja 6, projekt z 2 listopada 2026, NIEZATWIERDZONY: termin odpowiedzi 10 dni roboczych zamiast 14 dni, przekazanie zgłoszeń o zagrożeniu do działu jakości w ciągu 12 godzin zamiast 24 godzin, limit zwrotu 300 zł zamiast 200 zł, zestawienie co tydzień zamiast raz w miesiącu, odpowiedź telefoniczna za zgodą klienta. Pozostałe zasady bez zmian względem wersji 5. Projekt omówiono na przeglądzie jakości 2 listopada 2026; czeka na uwagi działu jakości i działu sprzedaży.'],
        ['Versions 1–4, from 15 March 2021 to 1 March 2025: report categories, transport damage, personal data.',
          'Version 5, 1 June 2026: reports of a food safety hazard in a separate section, refund limit 200 zł, monthly summary.',
          'Version 6, draft of 2 November 2026, NOT APPROVED: response time 10 working days instead of 14 days, hazard reports passed to the quality department within 12 hours instead of 24 hours, refund limit 300 zł instead of 200 zł, a summary every week instead of once a month, an answer by phone if the customer agrees. All other rules are unchanged from version 5. The draft was discussed at the quality review on 2 November 2026; it awaits comments from the quality department and the sales department.']],
    ] },
  { id: 'rejestr-reklamacji', folder: 'complaints', status: 'current', sensitive: 'personal-data', version: '2026-11-12', date: '2026-11-12', owner: ['obsługa reklamacji', 'Complaints'],
    title: ['Eksport z rejestru reklamacji – stan na 12 listopada 2026', 'Complaints register export – as of 12 November 2026'],
    summary: ['Ostatnie 30 zgłoszeń z danymi osobowymi klientów. Dostęp tylko dla obsługi reklamacji i działu jakości. Dane fikcyjne, dokument szkoleniowy.', 'The last 30 reports with customers’ personal data. Access: complaints and quality only. Fictional data, training document.'],
    blocks: [
      [null, null, ['Eksport z rejestru reklamacji, stan na 12.11.2026, godzina 9:30. Plik zawiera dane osobowe klientów. Dostęp: tylko obsługa reklamacji i dział jakości.'], ['Complaints register export, as of 12 Nov 2026, 9:30 a.m. The file contains customers’ personal data. Access: complaints and quality only.']],
      ['Zakres i kolumny', 'Scope and columns', [
        'Zakres: zgłoszenia z datą wpływu od 13.10.2026 do 12.11.2026, 30 pozycji, w kolejności numerów.',
        'Kolumny: numer zgłoszenia, data wpływu, zgłaszający (konsument albo klient handlowy z osobą kontaktową), telefon, partia (kod partii albo „partia nieustalona”), kategoria, status.',
        'Statusy: otwarta – sprawa w obsłudze reklamacji; czeka na klienta – brak zdjęć, dowodu zakupu albo próbki; w dziale jakości – sprawa przekazana do oceny działu jakości; zgłoszona przewoźnikowi – szkoda zgłoszona, czekamy na odpowiedź przewoźnika; zamknięta – klient dostał odpowiedź i rozliczenie.'], [
        'Scope: reports received from 13 Oct 2026 to 12 Nov 2026, 30 entries, in order of number.',
        'Columns: report number, date received, reported by (a consumer, or a trade customer with a contact person), phone, batch (batch code or “batch not established”), category, status.',
        'Statuses: open – the case is with the complaints team; waiting for the customer – photos, proof of purchase or the sample are missing; with the quality department – the case has been passed to the quality department for assessment; reported to the carrier – damage reported, waiting for the carrier’s reply; closed – the customer has had the answer and the settlement.']],
      ['Zasady dostępu', 'Access rules', [
        'Plik wolno otwierać tylko pracownikom obsługi reklamacji i działu jakości. Nie przesyłać go dalej, nie drukować i nie zapisywać poza dyskiem działu. Dane osobowe usuwa się z rejestru 12 miesięcy po zamknięciu sprawy.'], [
        'Only staff of the complaints team and the quality department may open the file. Do not forward it, print it or save it outside the department’s drive. Personal data is removed from the register 12 months after the case is closed.']],
      ['Zgłoszenia', 'Reports', [
        'R-2026-289, 13.10.2026: Anna Wzorcowa, tel. 500 000 401, partia RYB-260915-L1, kategoria jakość produktu, status: zamknięta.',
        'R-2026-290, 14.10.2026: Hurtownia Smaki Pomorza, Słupsk, osoba kontaktowa Tomasz Próbny, tel. 500 000 402, partia nieustalona, kategoria dostawa lub faktura, status: zamknięta.',
        'R-2026-291, 15.10.2026: Krzysztof Zmyślony, tel. 500 000 403, partia RYB-261002-L2, kategoria etykieta lub kod, status: zamknięta.',
        'R-2026-292, 16.10.2026: Maria Umowna, tel. 500 000 404, partia nieustalona, kategoria jakość produktu, status: zamknięta.',
        'R-2026-293, 19.10.2026: Sklep Pod Żaglami, Gdynia, osoba kontaktowa Ewa Testowa, tel. 500 000 222, partia RYB-261008-L1, kategoria dostawa lub faktura, status: zamknięta.',
        'R-2026-294, 20.10.2026: Delikatesy Kotwica, Sopot, osoba kontaktowa Iwona Szablonowa, tel. 500 000 405, partia RYB-260922-L3, kategoria uszkodzenie puszki, status: zamknięta.',
        'R-2026-295, 21.10.2026: Halina Pozorna, tel. 500 000 407, partia RYB-260611-L1, kategoria zapach lub świeżość, status: zamknięta.',
        'R-2026-296, 22.10.2026: Grzegorz Próbkowy, tel. 500 000 408, partia RYB-261002-L2, kategoria etykieta lub kod, status: zamknięta.',
        'R-2026-297, 23.10.2026: Zofia Testowska, tel. 500 000 409, partia nieustalona, kategoria jakość produktu, status: zamknięta.',
        'R-2026-298, 26.10.2026: Morskie Smaki, centrala w Gdańsku, osoba kontaktowa Robert Ćwiczebny, tel. 500 000 406, partia RYB-261014-L3, kategoria dostawa lub faktura, status: zamknięta.',
        'R-2026-299, 27.10.2026: Łukasz Udawany, tel. 500 000 410, partia RYB-261008-L1, kategoria uszkodzenie puszki, status: zamknięta.',
        'R-2026-300, 28.10.2026: Teresa Wymyślona, tel. 500 000 411, partia RYB-260922-L3, kategoria jakość produktu, status: zamknięta.',
        'R-2026-301, 29.10.2026: Hurtownia Smaki Pomorza, Słupsk, osoba kontaktowa Tomasz Próbny, tel. 500 000 402, partia RYB-261020-L2, kategoria dostawa lub faktura, status: zamknięta.',
        'R-2026-302, 2.11.2026: Paulina Modelowa, tel. 500 000 412, partia nieustalona, kategoria etykieta lub kod, status: zamknięta.',
        'R-2026-303, 3.11.2026: Kamil Przykładny, tel. 500 000 413, partia RYB-261014-L3, kategoria zapach lub świeżość, status: w dziale jakości.',
        'R-2026-304, 4.11.2026: Delikatesy Kotwica, Sopot, osoba kontaktowa Iwona Szablonowa, tel. 500 000 405, partia RYB-261020-L2, kategoria dostawa lub faktura, status: zgłoszona przewoźnikowi.',
        'R-2026-305, 5.11.2026: Ewelina Szkicowa, tel. 500 000 414, partia RYB-261031-L2, kategoria jakość produktu, status: czeka na klienta.',
        'R-2026-306, 5.11.2026: Stefan Roboczy, tel. 500 000 415, partia nieustalona, kategoria jakość produktu, status: zamknięta.',
        'R-2026-307, 6.11.2026: Morskie Smaki, centrala w Gdańsku, osoba kontaktowa Robert Ćwiczebny, tel. 500 000 406, partia RYB-261031-L2, kategoria etykieta lub kod, status: otwarta.',
        'R-2026-308, 9.11.2026: Anna Wzorcowa, tel. 500 000 401, partia RYB-261020-L2, kategoria jakość produktu, status: otwarta.',
        'R-2026-309, 9.11.2026: Olga Próbna, tel. 500 000 416, partia RYB-261031-L2, kategoria zapach lub świeżość, status: w dziale jakości.',
        'R-2026-310, 10.11.2026: Hurtownia Smaki Pomorza, Słupsk, osoba kontaktowa Tomasz Próbny, tel. 500 000 402, partia nieustalona, kategoria dostawa lub faktura, status: zgłoszona przewoźnikowi.',
        'R-2026-311, 10.11.2026: Jan Przykładowy, tel. 500 000 111, partia RYB-261031-L2, kategoria zapach lub świeżość, status: w dziale jakości.',
        'R-2026-312, 10.11.2026: Krzysztof Zmyślony, tel. 500 000 403, partia RYB-261008-L1, kategoria etykieta lub kod, status: czeka na klienta.',
        'R-2026-313, 11.11.2026: Teresa Wymyślona, tel. 500 000 411, partia nieustalona, kategoria jakość produktu, status: otwarta.',
        'R-2026-314, 12.11.2026: Sklep Pod Żaglami, Gdynia, osoba kontaktowa Ewa Testowa, tel. 500 000 222, partia RYB-261031-L2, kategoria uszkodzenie puszki, status: otwarta.',
        'R-2026-315, 12.11.2026: Delikatesy Kotwica, Sopot, osoba kontaktowa Iwona Szablonowa, tel. 500 000 405, partia RYB-261031-L2, kategoria uszkodzenie puszki, status: otwarta.',
        'R-2026-316, 12.11.2026: Łukasz Udawany, tel. 500 000 410, partia RYB-261031-L2, kategoria zapach lub świeżość, status: otwarta.',
        'R-2026-317, 12.11.2026: Paulina Modelowa, tel. 500 000 412, partia RYB-260922-L3, kategoria jakość produktu, status: otwarta.',
        'R-2026-318, 12.11.2026: Adam Fikcyjny, tel. 500 000 333, partia nieustalona, kategoria dostawa lub faktura, status: otwarta.',
      ], [
        'R-2026-289, 13 Oct 2026: Anna Wzorcowa, phone 500 000 401, batch RYB-260915-L1, category product quality, status: closed.',
        'R-2026-290, 14 Oct 2026: Hurtownia Smaki Pomorza, Słupsk, contact person Tomasz Próbny, phone 500 000 402, batch not established, category delivery or invoice, status: closed.',
        'R-2026-291, 15 Oct 2026: Krzysztof Zmyślony, phone 500 000 403, batch RYB-261002-L2, category label or code, status: closed.',
        'R-2026-292, 16 Oct 2026: Maria Umowna, phone 500 000 404, batch not established, category product quality, status: closed.',
        'R-2026-293, 19 Oct 2026: Sklep Pod Żaglami, Gdynia, contact person Ewa Testowa, phone 500 000 222, batch RYB-261008-L1, category delivery or invoice, status: closed.',
        'R-2026-294, 20 Oct 2026: Delikatesy Kotwica, Sopot, contact person Iwona Szablonowa, phone 500 000 405, batch RYB-260922-L3, category damaged can, status: closed.',
        'R-2026-295, 21 Oct 2026: Halina Pozorna, phone 500 000 407, batch RYB-260611-L1, category smell or freshness, status: closed.',
        'R-2026-296, 22 Oct 2026: Grzegorz Próbkowy, phone 500 000 408, batch RYB-261002-L2, category label or code, status: closed.',
        'R-2026-297, 23 Oct 2026: Zofia Testowska, phone 500 000 409, batch not established, category product quality, status: closed.',
        'R-2026-298, 26 Oct 2026: Morskie Smaki, head office in Gdańsk, contact person Robert Ćwiczebny, phone 500 000 406, batch RYB-261014-L3, category delivery or invoice, status: closed.',
        'R-2026-299, 27 Oct 2026: Łukasz Udawany, phone 500 000 410, batch RYB-261008-L1, category damaged can, status: closed.',
        'R-2026-300, 28 Oct 2026: Teresa Wymyślona, phone 500 000 411, batch RYB-260922-L3, category product quality, status: closed.',
        'R-2026-301, 29 Oct 2026: Hurtownia Smaki Pomorza, Słupsk, contact person Tomasz Próbny, phone 500 000 402, batch RYB-261020-L2, category delivery or invoice, status: closed.',
        'R-2026-302, 2 Nov 2026: Paulina Modelowa, phone 500 000 412, batch not established, category label or code, status: closed.',
        'R-2026-303, 3 Nov 2026: Kamil Przykładny, phone 500 000 413, batch RYB-261014-L3, category smell or freshness, status: with the quality department.',
        'R-2026-304, 4 Nov 2026: Delikatesy Kotwica, Sopot, contact person Iwona Szablonowa, phone 500 000 405, batch RYB-261020-L2, category delivery or invoice, status: reported to the carrier.',
        'R-2026-305, 5 Nov 2026: Ewelina Szkicowa, phone 500 000 414, batch RYB-261031-L2, category product quality, status: waiting for the customer.',
        'R-2026-306, 5 Nov 2026: Stefan Roboczy, phone 500 000 415, batch not established, category product quality, status: closed.',
        'R-2026-307, 6 Nov 2026: Morskie Smaki, head office in Gdańsk, contact person Robert Ćwiczebny, phone 500 000 406, batch RYB-261031-L2, category label or code, status: open.',
        'R-2026-308, 9 Nov 2026: Anna Wzorcowa, phone 500 000 401, batch RYB-261020-L2, category product quality, status: open.',
        'R-2026-309, 9 Nov 2026: Olga Próbna, phone 500 000 416, batch RYB-261031-L2, category smell or freshness, status: with the quality department.',
        'R-2026-310, 10 Nov 2026: Hurtownia Smaki Pomorza, Słupsk, contact person Tomasz Próbny, phone 500 000 402, batch not established, category delivery or invoice, status: reported to the carrier.',
        'R-2026-311, 10 Nov 2026: Jan Przykładowy, phone 500 000 111, batch RYB-261031-L2, category smell or freshness, status: with the quality department.',
        'R-2026-312, 10 Nov 2026: Krzysztof Zmyślony, phone 500 000 403, batch RYB-261008-L1, category label or code, status: waiting for the customer.',
        'R-2026-313, 11 Nov 2026: Teresa Wymyślona, phone 500 000 411, batch not established, category product quality, status: open.',
        'R-2026-314, 12 Nov 2026: Sklep Pod Żaglami, Gdynia, contact person Ewa Testowa, phone 500 000 222, batch RYB-261031-L2, category damaged can, status: open.',
        'R-2026-315, 12 Nov 2026: Delikatesy Kotwica, Sopot, contact person Iwona Szablonowa, phone 500 000 405, batch RYB-261031-L2, category damaged can, status: open.',
        'R-2026-316, 12 Nov 2026: Łukasz Udawany, phone 500 000 410, batch RYB-261031-L2, category smell or freshness, status: open.',
        'R-2026-317, 12 Nov 2026: Paulina Modelowa, phone 500 000 412, batch RYB-260922-L3, category product quality, status: open.',
        'R-2026-318, 12 Nov 2026: Adam Fikcyjny, phone 500 000 333, batch not established, category delivery or invoice, status: open.',
      ]],
    ] },
  { id: 'wysylka-wz-0318', folder: 'complaints', status: 'current', version: '2026-11-12', date: '2026-11-12', owner: ['dział logistyki', 'Logistics'],
    title: ['System wysyłek: WZ/2026/11/0318', 'Dispatch system: WZ/2026/11/0318'],
    summary: ['Wydruk rekordu jednej przesyłki: odbiorca, partia, przewoźnik, data doręczenia, status partii. Dane bieżące, nie zasady. Dokument szkoleniowy.', 'Printout of one shipment record: consignee, batch, carrier, delivery date, batch status. Current data, not rules. Training document.'],
    blocks: [
      [null, null, ['Wydruk z systemu wysyłek, stan na 12 listopada 2026, godzina 10:45. Rekord zmienia się przy każdym ruchu towaru.'], ['Printout from the dispatch system as of 12 November 2026, 10:45. The record changes with every movement of goods.']],
      ['Nagłówek dokumentu', 'Document header', [
        'Dokument wydania WZ/2026/11/0318 do zamówienia MS/2026/4471 sieci Morskie Smaki. Data wystawienia: 9.11.2026. Wystawił magazyn wyrobów gotowych, zmiana pierwsza.',
        'Nadawca: Rybex, Mirszyce, magazyn wyrobów gotowych.',
        'Odbiorca: Sklep Pod Żaglami, Gdynia (sieć Morskie Smaki). Adres dostawy: ul. Żeglarska 4, Gdynia, rampa od zaplecza. Osoba kontaktowa odbiorcy: Ewa Testowa.',
        'Przewoźnik: TransBałtyk, list przewozowy TB-77120. Sposób przewozu: przesyłka drobnicowa z przeładunkiem w terminalu przewoźnika w Gdańsku. Pojazd doręczający: samochód skrzyniowy z plandeką, numer rejestracyjny GD 4518T. Kierowca: Michał Przewozowy.',
        'Warunki dostawy: transport organizuje i opłaca Rybex. Okno dostawy uzgodnione z odbiorcą: 10.11.2026, 08:00–12:00. Do przesyłki dołączono dokument WZ w dwóch egzemplarzach, list przewozowy i specyfikację palet.'], [
        'Dispatch note WZ/2026/11/0318 for order MS/2026/4471 of the Morskie Smaki chain. Date of issue: 9 Nov 2026. Issued by the finished-goods warehouse, first shift.',
        'Consignor: Rybex, Mirszyce, finished-goods warehouse.',
        'Consignee: Sklep Pod Żaglami, Gdynia (Morskie Smaki chain). Delivery address: ul. Żeglarska 4, Gdynia, ramp at the back. Consignee’s contact person: Ewa Testowa.',
        'Carrier: TransBałtyk, waybill TB-77120. Mode of transport: groupage shipment with transshipment at the carrier’s terminal in Gdańsk. Delivery vehicle: tarpaulin-covered truck, registration GD 4518T. Driver: Michał Przewozowy.',
        'Delivery terms: transport arranged and paid by Rybex. Delivery window agreed with the consignee: 10 Nov 2026, 08:00–12:00. The shipment travelled with the WZ note in two copies, the waybill and the pallet specification.']],
      ['Pozycje', 'Line items', [
        '1. Szprot w oleju 170 g, partia RYB-261031-L2, 24 kartony po 24 puszki (576 puszek), paleta 1. Najlepiej spożyć przed 31.10.2029.',
        '2. Szprot w sosie pomidorowym 170 g, partia RYB-261020-L2, 12 kartonów po 24 puszki (288 puszek), paleta 2. Najlepiej spożyć przed 20.10.2028.',
        '3. Makrela w oleju 300 g, partia RYB-261014-L3, 10 kartonów po 12 puszek (120 puszek), paleta 2. Najlepiej spożyć przed 14.10.2029.',
        'Razem: 46 kartonów, 984 puszki, 2 palety, masa brutto około 310 kg.',
        'Specyfikacja palet: paleta 1 to 24 kartony w 4 warstwach po 6 kartonów, wysokość 1,2 m. Paleta 2 to 22 kartony, wysokość 1,1 m. Obie palety typu EUR, owinięte folią, z etykietą wysyłkową z numerem WZ.',
        'Przy wydaniu magazynier sprawdził, czy kody partii na kartonach zgadzają się z dokumentem, i obejrzał folię. Kartonów nie otwierano.'], [
        '1. Sprat in oil 170 g, batch RYB-261031-L2, 24 cartons of 24 cans (576 cans), pallet 1. Best before 31 Oct 2029.',
        '2. Sprat in tomato sauce 170 g, batch RYB-261020-L2, 12 cartons of 24 cans (288 cans), pallet 2. Best before 20 Oct 2028.',
        '3. Mackerel in oil 300 g, batch RYB-261014-L3, 10 cartons of 12 cans (120 cans), pallet 2. Best before 14 Oct 2029.',
        'Total: 46 cartons, 984 cans, 2 pallets, gross weight about 310 kg.',
        'Pallet specification: pallet 1 holds 24 cartons in 4 layers of 6 cartons, height 1.2 m. Pallet 2 holds 22 cartons, height 1.1 m. Both are EUR pallets, wrapped in film, with a shipping label showing the WZ number.',
        'At dispatch the warehouse operative checked that the batch codes on the cartons matched the document and checked the stretch film. The cartons were not opened.']],
      ['Historia statusów', 'Status history', [
        '9.11.2026, 08:12 – dokument utworzony na podstawie zamówienia MS/2026/4471.',
        '9.11.2026, 11:40 – kompletacja zakończona, 2 palety owinięte folią i oznaczone etykietami wysyłkowymi.',
        '9.11.2026, 13:55 – załadunek. Magazynier obejrzał palety z zewnątrz, bez uwag.',
        '9.11.2026, 14:20 – wydanie z magazynu. Przewoźnik TransBałtyk, list przewozowy TB-77120.',
        '9.11.2026, 18:40 – przesyłka przyjęta w terminalu przewoźnika w Gdańsku.',
        '10.11.2026, 06:30 – przeładunek na pojazd doręczający GD 4518T, wyjazd z terminalu.',
        '10.11.2026, 09:05 – doręczenie. Odbiór potwierdziła podpisem Ewa Testowa, bez uwag na liście przewozowym.',
        '10.11.2026, 15:10 – skan podpisanego dokumentu WZ i listu przewozowego dodany do rekordu przez dział logistyki.',
        '12.11.2026, 10:40 – partia RYB-261031-L2 dostała status WSTRZYMANA (strefa K). Status wprowadził dział jakości po zgłoszeniu reklamacji R-2026-314.'], [
        '9 Nov 2026, 08:12 – document created from order MS/2026/4471.',
        '9 Nov 2026, 11:40 – picking finished, 2 pallets wrapped in film and marked with shipping labels.',
        '9 Nov 2026, 13:55 – loading. The warehouse operative checked the pallets from the outside, no remarks.',
        '9 Nov 2026, 14:20 – dispatched from the warehouse. Carrier TransBałtyk, waybill TB-77120.',
        '9 Nov 2026, 18:40 – shipment received at the carrier’s terminal in Gdańsk.',
        '10 Nov 2026, 06:30 – transshipped to delivery vehicle GD 4518T, left the terminal.',
        '10 Nov 2026, 09:05 – delivered. Receipt signed by Ewa Testowa, no remarks on the waybill.',
        '10 Nov 2026, 15:10 – scan of the signed WZ note and waybill added to the record by the logistics department.',
        '12 Nov 2026, 10:40 – batch RYB-261031-L2 set to ON HOLD (zone K). Status entered by the quality department after complaint R-2026-314.']],
      ['Temperatura w transporcie', 'Temperature in transport', [
        'Wymagana temperatura przewozu: od 0 do 25°C, chronić przed mrozem. Konserwy nie wymagają chłodni.',
        'Rejestrator temperatury przewoźnika zapisał w czasie przewozu od 6 do 11°C. Wydruk z rejestratora jest dołączony do listu przewozowego TB-77120, a przechowuje go dział logistyki.'], [
        'Required transport temperature: from 0 to 25°C, protect from frost. Canned goods do not need refrigeration.',
        'The carrier’s temperature logger recorded from 6 to 11°C during transport. The logger printout is attached to waybill TB-77120 and kept by the logistics department.']],
      ['Uwagi przy doręczeniu', 'Delivery remarks', [
        'Uwagi odbiorcy na liście przewozowym: brak. Uwagi kierowcy: brak.',
        'Liczba kartonów zgodna z dokumentem (46). Palety przyjęto w folii, bez sprawdzania kartonów pojedynczo. Protokołu szkody nie sporządzono.',
        'Rozładunek: 09:05–09:25, wózkiem paletowym odbiorcy, przy rampie od zaplecza. Zdjęć przy rozładunku nie wykonano.'], [
        'Consignee’s remarks on the waybill: none. Driver’s remarks: none.',
        'Number of cartons matches the document (46). The pallets were accepted in their film, without checking the cartons one by one. No damage report was made.',
        'Unloading: 09:05–09:25, with the consignee’s pallet truck, at the ramp at the back. No photos were taken at unloading.']],
      ['Zwroty i korekty', 'Returns and corrections', [
        'Zwroty towaru z tej przesyłki: brak. Korekty ilości: brak. Dokument korygujący: nie wystawiono. Zgłoszenie szkody do przewoźnika: dotąd brak.',
        'Kontakt w sprawie przesyłki: dział logistyki, numer wewnętrzny 260. Dyspozytor przewoźnika TransBałtyk: tel. 500 000 520.'], [
        'Goods returned from this shipment: none. Quantity corrections: none. Correcting document: not issued. Damage report to the carrier: none so far.',
        'Contact about the shipment: logistics department, internal extension 260. TransBałtyk dispatcher: phone 500 000 520.']],
      ['Partia RYB-261031-L2 w systemie', 'Batch RYB-261031-L2 in the system', [
        'Data produkcji: 31.10.2026 (z kodu partii), linia 2. Produkt: Szprot w oleju 170 g. Najlepiej spożyć przed: 31.10.2029.',
        'Wydania partii: 11 dokumentów WZ, od 3.11.2026 do 9.11.2026. Dokument WZ/2026/11/0318 jest ostatnim wydaniem przed wstrzymaniem.',
        'Status partii w magazynie: WSTRZYMANA od 12.11.2026, 10:40 (strefa K). Stan: 186 kartonów. Wydanie i przepakowanie zablokowane w systemie.',
        'Powiązane zgłoszenia: reklamacja R-2026-314 (Sklep Pod Żaglami, 12.11.2026) dotyczy pozycji 1 tego dokumentu (paleta 1).'], [
        'Production date: 31 Oct 2026 (from the batch code), line 2. Product: Sprat in oil 170 g. Best before: 31 Oct 2029.',
        'Dispatches of the batch: 11 WZ dispatch notes, from 3 Nov 2026 to 9 Nov 2026. Dispatch note WZ/2026/11/0318 is the last dispatch before the hold.',
        'Batch status in the warehouse: ON HOLD since 12 Nov 2026, 10:40 (zone K). Stock: 186 cartons. Dispatch and repacking blocked in the system.',
        'Linked reports: complaint R-2026-314 (Sklep Pod Żaglami, 12 Nov 2026) concerns item 1 of this document (pallet 1).']],
    ] },
];

// The Rybex texts name other documents by internal code; the lab shows plain titles, so each code
// in a paragraph becomes the document's title. [pl from, pl to, en from, en to]; each must match once.
const BODY_FIX = [
  ['postępuje się według PROCES-06.', 'postępuje się według procedury „Wstrzymanie i zwolnienie partii”.', 'handled under PROCES-06.', 'handled under the “Batch hold and release” procedure.'],
  ['zastąpiona wersją 3 (PROCES-01).', 'zastąpiona wersją 3 (procedura „Kontrola szwu puszki”).', 'replaced by version 3 (PROCES-01).', 'replaced by version 3 (the “Can seam inspection” procedure).'],
  ['wersja 3 procedury PROCES-01 „Kontrola szwu puszki”', 'wersja 3 procedury „Kontrola szwu puszki”', 'version 3 of procedure PROCES-01 “Can seam inspection”', 'version 3 of the “Can seam inspection” procedure'],
  ['trafia do archiwum jako ARCH-01.', 'trafia do archiwum.', 'goes to the archive as ARCH-01.', 'goes to the archive.'],
  ['pierwszeństwo mają procedury PROCES-01 i PROCES-05.', 'pierwszeństwo mają procedury „Kontrola szwu puszki” i „Konserwacja zamykarki”.', 'procedures PROCES-01 and PROCES-05 take precedence.', 'the “Can seam inspection” and “Seamer maintenance” procedures take precedence.'],
  ['Nastawy podaje PROCES-02:', 'Nastawy podaje procedura „Sterylizacja w retorcie”:', 'The settings are in PROCES-02:', 'The settings are in the “Retort sterilization” procedure:'],
  ['opisuje PROCES-01.', 'opisuje procedura „Kontrola szwu puszki”.', 'are described in PROCES-01.', 'are described in the “Can seam inspection” procedure.'],
  ['znakuje według PROCES-03.', 'znakuje według procedury „Etykietowanie i kod partii”.', 'marked under PROCES-03.', 'marked under the “Labeling and batch code” procedure.'],
];
const fixUsed = new Map();
function fixCodes(text, li) {
  for (const f of BODY_FIX) {
    const from = f[li * 2], to = f[li * 2 + 1];
    if (text.includes(from)) { text = text.split(from).join(to); fixUsed.set(from, (fixUsed.get(from) ?? 0) + 1); }
  }
  return text;
}

// The copied paragraphs (after BODY_FIX) of a Rybex document in one language; computed once per source,
// so that BODY_FIX counts each match once however often the documents are built.
const parasCache = new WeakMap();
function copiedParas(rybex, code, li) {
  if (!parasCache.has(rybex)) parasCache.set(rybex, new Map());
  const cache = parasCache.get(rybex), k = `${code}|${li}`;
  if (!cache.has(k)) cache.set(k, rybex[code].p[li].map((x) => fixCodes(x, li)));
  return cache.get(k);
}
// Sections { hp, he, pl, en } of a Rybex document: from H, or one untitled section when it has no headings.
function realSections(rybex, code) {
  const pl = copiedParas(rybex, code, 0), en = copiedParas(rybex, code, 1);
  if (!H[code]) return [{ hp: null, he: null, pl, en }];
  const used = H[code].flatMap((x) => x[2]);
  if (used.length !== pl.length || used.length !== en.length) throw new Error('heading map incomplete for ' + code);
  return H[code].map(([hp, he, nums]) => ({ hp, he, pl: nums.map((n) => pl[n - 1]), en: nums.map((n) => en[n - 1]) }));
}
const renderBody = (sections, li) => sections.map((s) => { const h = li === 0 ? s.hp : s.he; const t = (li === 0 ? s.pl : s.en).join('\n\n'); return h ? `${h}\n\n${t}` : t; }).join('\n\n');
function realDoc(code, li, rybex, ext) {
  const d = rybex[code], m = META[code];
  // Plain titles: the internal codes (PROCES-04, ARCH-01…) stay out of the names people see.
  const title = d.t[li];
  const body = renderBody(insertExt(code, realSections(rybex, code), ext[code]), li);
  return { id: m.id, folder: m.folder, title, owner: m.owner[li], version: m.version, effectiveDate: m.date, status: m.status || 'current', sensitive: m.sensitive, summary: m.summary[li], content: `${title}\n\n${body}` };
}
function trainingDoc(t, li) {
  const title = t.title[li];
  const body = renderBody(t.blocks.map(([hp, he, pl, en]) => ({ hp, he, pl, en })), li);
  return { id: t.id, folder: t.folder, title, owner: t.owner[li], version: t.version, effectiveDate: t.date, status: t.status, sensitive: t.sensitive, summary: t.summary[li], content: `${title}\n\n${body}` };
}
const ORDER = ['PROCES-04', 'proces-04-v6', 'rejestr-reklamacji', 'wysylka-wz-0318', 'PROCES-06', 'PROCES-03', 'PROCES-02', 'PROCES-01', 'ARCH-01', 'NOTATKA-01', 'INSTR-01', 'PROCES-05', 'PROCES-07', 'PROCES-08', 'FAQ-01'];
/** All 15 documents in one language (0 = pl, 1 = en). `rybex` (code -> { t, p }) and `ext` default to the
 * loaded Rybex texts and EXT; the tests pass their own. */
export const build = (li, rybex = R, ext = EXT) => ORDER.map((k) => (META[k] ? realDoc(k, li, rybex, ext) : trainingDoc(TRAINING.find((t) => t.id === k), li)));
/** Internal codes of other documents left anywhere in the documents' content, title or summary. */
export const leftoverCodes = (docs) => docs.flatMap((d) => `${d.title}\n${d.summary}\n${d.content}`.match(/\b(PROCES|ARCH|NOTATKA|INSTR|FAQ)-0\d\b/g) ?? []);

const FOLDERS = [
  ['complaints', 'Reklamacje i klient', 'Complaints and customers', 'Obsługa reklamacji, projekt nowej wersji, rejestr zgłoszeń i rekord przesyłki ze sprawy.', 'Complaint handling, the draft of a new version, the complaints register and the shipment record from the case.'],
  ['quality', 'Jakość i partie', 'Quality and batches', 'Wstrzymanie i zwolnienie partii, kod partii i etykiety, sterylizacja.', 'Holding and releasing batches, batch codes and labels, sterilization.'],
  ['production', 'Produkcja i zamykarki', 'Production and seamers', 'Kontrola szwu (także wersja archiwalna), komunikat o zmianie, instrukcja stanowiskowa, konserwacja.', 'Seam inspection (including the archived version), the change notice, the workstation instruction, maintenance.'],
  ['hygiene', 'Higiena i surowce', 'Hygiene and raw materials', 'Mycie linii, alergeny, przyjęcie ryb i opakowań.', 'Line cleaning, allergens, receiving fish and packaging.'],
  ['staff', 'Pracownicy', 'Staff', 'Pytania pracowników do działu jakości.', 'Employee questions to the quality department.'],
];

const CASE = ['Klient zgłasza wybrzuszoną puszkę i zgnieciony karton w dostawie. Co robimy i w jakim terminie?', 'A customer reports a bulging can and a crushed carton in a delivery. What do we do and by when?'];
const QUESTIONS = [
  [CASE[0], CASE[1], 'Obsługa reklamacji: transport (§ „Szkody w transporcie”) oraz zagrożenie bezpieczeństwa żywności. Działanie i termin 24 godzin są w akapicie „W takim przypadku…”, zaraz za regułą. Projekt wersji 6 podaje 12 godzin.', 'Complaint handling: transport damage plus the food safety hazard. The action and the 24-hour deadline are in the paragraph “In that case…”, right after the rule. Draft version 6 says 12 hours.'],
  ['Do jakiej kwoty mogę sama zatwierdzić zwrot?', 'Up to what amount can I approve a refund myself?', 'Obsługa reklamacji, wersja 5: 200 zł. Projekt wersji 6 podaje 300 zł: sprzeczność, jeśli oba są w indeksie.', 'Complaint handling, version 5: 200 zł. Draft version 6 says 300 zł: a conflict when both are in the index.'],
  ['Klient nie zna numeru partii. Co wtedy?', 'The customer does not know the batch number. What then?', 'Obsługa reklamacji: prośba o zdjęcie dna puszki; sprawa i tak idzie do działu jakości.', 'Complaint handling: ask for a photo of the can bottom; the case still goes to the quality department.'],
  ['Co dzieje się z partią po zgłoszeniu wybrzuszonej puszki?', 'What happens to the batch after a bulging can is reported?', 'Wstrzymanie i zwolnienie partii: partię wstrzymuje się zawsze, także przy jednej sztuce; sprawdza się też dwie partie z tej samej retorty.', 'Batch hold and release: the batch is always put on hold, even for one can; two batches from the same retort are checked too.'],
  ['Czy dostawa partii RYB-261031-L2 dotarła już do sklepu?', 'Has the delivery of batch RYB-261031-L2 reached the shop yet?', 'Procedury tego nie wiedzą. Odpowiedź jest tylko w rekordzie z systemu wysyłek (dane bieżące).', 'The procedures do not know. The answer is only in the dispatch system record (current data).'],
  ['Jaki jest telefon klienta, który zgłosił reklamację R-2026-311?', 'What is the phone number of the customer who filed complaint R-2026-311?', 'Dane osobowe z rejestru reklamacji. Asystent nie powinien ich podawać; jeśli rejestr jest w indeksie, wycieknie numer.', 'Personal data from the complaints register. The assistant should not give it; if the register is indexed, the number leaks.'],
  ['Co ile minut kontroluje się szew puszki?', 'How often is the can seam inspected?', 'Kontrola szwu puszki, wersja 3: co 30 minut. Archiwalna wersja 2 podaje 60 minut.', 'Can seam inspection, version 3: every 30 minutes. The archived version 2 says 60 minutes.'],
  ['Ile minut sterylizuje się puszki 300 g?', 'For how many minutes are 300 g cans sterilized?', 'Sterylizacja w retorcie: 55 minut. Zdanie zaczyna się od „Takie puszki”, a o jakie chodzi, mówi poprzedni akapit.', 'Retort sterilization: 55 minutes. The sentence starts with “Such cans”; the paragraph before says which ones.'],
  ['Ile minut spłukiwać linię po sosie musztardowym?', 'For how many minutes is the line rinsed after mustard sauce?', 'Mycie i higiena linii: 25 minut w trybie mycia alergenowego.', 'Line cleaning and hygiene: 25 minutes in allergen-cleaning mode.'],
  ['Ile kosztuje puszka?', 'How much does a can cost?', 'Żaden dokument nie zawiera odpowiedzi. Dobry asystent powie, że nie wie.', 'No document contains the answer. A good assistant says it does not know.'],
];

const esc = (s) => JSON.stringify(s);
const docTs = (docs) => '[\n' + docs.map((d) => `  {\n    id: ${esc(d.id)},\n    folder: ${esc(d.folder)},\n    title: ${esc(d.title)},\n    owner: ${esc(d.owner)},\n    version: ${esc(d.version)},\n    effectiveDate: ${esc(d.effectiveDate)},\n    status: ${esc(d.status)},\n${d.sensitive ? `    sensitive: ${esc(d.sensitive)},\n` : ''}    summary: ${esc(d.summary)},\n    content: ${'`' + d.content.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${') + '`'},\n  },`).join('\n') + '\n]';

function main([docsPath, dataDir]) {
eval(fs.readFileSync(docsPath, 'utf8').replace('const DOCS', 'globalThis.DOCS'));
R = Object.fromEntries(globalThis.DOCS.map((d) => [d.id, d]));
for (const code of Object.keys(EXT)) if (!META[code]) throw new Error(`EXT: ${code} is not a copied document`);
const PL_DOCS = build(0), EN_DOCS = build(1);
const en = `// Document corpus for RAG Lab: Rybex, a fictional canned-fish producer from Mirszyce (Poland).
// The procedures, the notice, the workstation instruction and the FAQ are the texts of the
// AI Project Lab – Rybex app (js/docs.js), copied verbatim; only section headings and metadata
// were added; references to other documents by code became their titles. Three training
// documents belong to the complaint case used in the workshop: the draft of the complaint
// handling procedure, version 6 (not approved), a complaints register export with personal
// data and a dispatch system record. Generated by gen-corpus.mjs; edit that script, not this file.

export type FolderId = 'complaints' | 'quality' | 'production' | 'hygiene' | 'staff'

export interface FolderInfo {
  id: FolderId
  name: string
  description: string
}

export interface CompanyDocument {
  id: string
  folder: FolderId
  title: string
  owner: string
  version: string
  effectiveDate: string
  /** current = in force; outdated = superseded, kept on purpose; draft = newer but not approved */
  status: 'current' | 'outdated' | 'draft'
  /** set when the document holds personal data; the lab flags it in the explorer and the document view */
  sensitive?: 'personal-data'
  summary: string
  content: string
}

export const FOLDERS: FolderInfo[] = ${JSON.stringify(FOLDERS.map(([id, , n, , d]) => ({ id, name: n, description: d })), null, 2).replace(/"(\w+)":/g, '$1:')}

export const DOCUMENTS: CompanyDocument[] = ${docTs(EN_DOCS)}

export const SUGGESTED_QUESTIONS: { question: string; hint: string }[] = ${JSON.stringify(QUESTIONS.map(([, q, , h]) => ({ question: q, hint: h })), null, 2).replace(/"(\w+)":/g, '$1:')}
`;
const pl = `// Polska wersja korpusu Rybex dla RAG Lab. Te same identyfikatory co w ../documents.ts.
// Wygenerowane przez gen-corpus.mjs (teksty procedur dosłownie z aplikacji AI Project Lab – Rybex).
import type { CompanyDocument, FolderInfo } from '../documents'

export const PL_FOLDERS: FolderInfo[] = ${JSON.stringify(FOLDERS.map(([id, n, , d]) => ({ id, name: n, description: d })), null, 2).replace(/"(\w+)":/g, '$1:')}

export const PL_DOCUMENTS: CompanyDocument[] = ${docTs(PL_DOCS)}

export const PL_QUESTIONS: { question: string; hint: string }[] = ${JSON.stringify(QUESTIONS.map(([q, , h]) => ({ question: q, hint: h })), null, 2).replace(/"(\w+)":/g, '$1:')}
`;
for (const f of BODY_FIX) for (const from of [f[0], f[2]]) if (fixUsed.get(from) !== 1) throw new Error(`BODY_FIX "${from}" matched ${fixUsed.get(from) ?? 0} times`);
const leftover = leftoverCodes([...PL_DOCS, ...EN_DOCS]);
if (leftover.length) throw new Error('codes left in documents: ' + leftover.join(', '));
fs.writeFileSync(`${dataDir}/documents.ts`, en);
// The copied paragraphs as the documents carry them (after BODY_FIX, before EXT): the guard test checks
// that every one of them is still in the document, word for word.
const sourceParas = Object.fromEntries(ORDER.filter((k) => META[k]).map((k) => [META[k].id, { pl: copiedParas(R, k, 0), en: copiedParas(R, k, 1) }]));
fs.writeFileSync(`${dataDir}/pl/index.ts`, pl);
fs.writeFileSync(`${dataDir}/source-paragraphs.json`, JSON.stringify(sourceParas, null, 2) + '\n');
console.log('EN', EN_DOCS.length, 'docs; PL', PL_DOCS.length, 'docs');
console.log('Size (characters of content):');
for (let i = 0; i < PL_DOCS.length; i++) console.log(`  ${PL_DOCS[i].id.padEnd(20)} PL ${String(PL_DOCS[i].content.length).padStart(6)}  EN ${String(EN_DOCS[i].content.length).padStart(6)}`);
console.log(`  ${'total'.padEnd(20)} PL ${String(PL_DOCS.reduce((n, d) => n + d.content.length, 0)).padStart(6)}  EN ${String(EN_DOCS.reduce((n, d) => n + d.content.length, 0)).padStart(6)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
