// Polskie teksty powłoki aplikacji. Kształt musi być identyczny z en/shell.ts (typ Dict).
// Polska odmiana po liczebniku (1 plik, 2 pliki, 5 plików). Lokalna kopia reguły z plural() w '@/i18n':
// ten plik jest zawsze po polsku, a import z '@/i18n' tworzyłby cykl (i18n/index -> pl -> i18n/index).
function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (n === 1) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

const fragmenty = (n: number) => plural(n, 'fragment', 'fragmenty', 'fragmentów')
const tokeny = (n: number) => plural(n, 'token', 'tokeny', 'tokenów')

function longDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return `${new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d)} r.`
}

export const shell = {
  langSwitch: {
    label: 'Język',
    confirmTitle: 'Zmienić język?',
    confirmBody: 'Dokumenty mają dwie wersje językowe. Zmiana języka wyczyści bazę wiedzy, rozmowę i przebiegi benchmarku, bo indeks powstał z drugiej wersji.',
    confirm: 'Zmień i wyczyść',
    cancel: 'Anuluj',
  },

  app: {
    opening: 'Otwieram lokalną bazę wiedzy…',
    storageError: (message: string) => `Błąd lokalnego magazynu danych: ${message}`,
    notPersistent: 'IndexedDB nie działa w tym oknie przeglądarki. Indeks jest trzymany w pamięci i zniknie po odświeżeniu strony.',
    narrowNotice: 'RAG Lab jest zaprojektowany na ekran komputera. W wąskim oknie też działa, ale mapa wektorów, tabele i schematy potrzebują miejsca: poszerz okno do co najmniej 1024 px.',
    dismiss: 'Zamknij',
  },

  partsAria: 'Części aplikacji',
  partMarks: {
    documents: (n: number) => {
      const short = `${n} ${plural(n, 'dokument', 'dokumenty', 'dokumentów')}`
      return { short, long: `W bazie wiedzy: ${short}` }
    },
    fragments: (n: number) => {
      const short = `${n} ${fragmenty(n)}`
      return { short, long: `W bazie wektorowej: ${short}` }
    },
    questions: (n: number) => {
      const short = `${n} ${plural(n, 'pytanie', 'pytania', 'pytań')}`
      return { short, long: `W rozmowie: ${short}` }
    },
    passed: (n: number, total: number, partial: boolean) => ({
      short: `${n}/${total}${partial ? ' częściowy' : ''}`,
      long: `Ostatni przebieg testu: przeszło ${n} z ${total}${partial ? ', przebieg częściowy' : ''}`,
    }),
  },
  parts: {
    case: 'Przypadek',
    data: 'Dane',
    vectors: 'Baza wektorowa',
    generator: 'Generator',
    benchmark: 'Benchmark',
  },

  view: {
    students: 'Uczestnicy',
    tech: 'Technika',
    aria: 'Widok',
  },

  header: {
    product: 'RAG Lab',
    tagline: 'Zbuduj własną bazę wiedzy',
    mockTooltip: 'Serwer działa w trybie demonstracyjnym offline: wektory powstają z deterministycznych skrótów słów, a odpowiedzi to zdania wycięte z dokumentów. Prawdziwy model AI nie bierze w tym udziału.',
    mockBadge: 'Tryb demo offline',
    usageTooltip: (u: { requestsUsed: string; requestLimit: string; tokensUsed: string; tokenLimit: string; cost: string }) =>
      `Zapytania ${u.requestsUsed}/${u.requestLimit} · Tokeny ${u.tokensUsed}/${u.tokenLimit} · szac. ${u.cost}`,
    tokensLeft: (formatted: string, n: number) => `${plural(n, 'został', 'zostały', 'zostało')} ${formatted} ${tokeny(n)}`,
    activate: 'Aktywuj',
    guideTooltip: 'Przewodnik po laboratorium',
    guideAria: 'Otwórz przewodnik po laboratorium',
    accountTooltip: 'Konto i zużycie',
    accountAria: 'Otwórz panel konta',
  },

  activation: {
    title: 'Witaj w RAG Lab',
    subtitle: 'RAG to sposób, w jaki model AI odpowiada na podstawie podanych mu dokumentów. Zbuduj własną bazę wiedzy i sprawdź, skąd biorą się dobre i złe odpowiedzi.',
    formTitle: 'Wpisz kod dostępu',
    codeLabel: 'Kod dostępu',
    codePlaceholder: 'RAG-XXXX-XXXX-XXXX-XXXX-XXXX',
    checking: 'Sprawdzam kod…',
    submit: 'Aktywuj',
    help: 'Osobisty kod dostajesz od osoby prowadzącej warsztaty. Kod odblokowuje modele AI, które pomagają przeszukać dokumenty i piszą odpowiedzi. Serwer pilnuje limitu użycia przypisanego do kodu.',
    privacyLocal: 'Dokumenty, baza wiedzy i wyszukiwanie działają lokalnie w tej przeglądarce. Tekst dokumentów, z których budujesz bazę, oraz każde pytanie ze znalezionymi do niego fragmentami trafiają do dostawcy AI przez serwer RAG Lab.',
    sessionNote: (hasIndex: boolean) => `Sesja jest trzymana tylko w pamięci. Po odświeżeniu strony wpisujesz kod ponownie${hasIndex ? ', a twoja baza wiedzy zostaje zapisana w tej przeglądarce' : ''}.`,
    explore: 'Najpierw przejrzyj dokumenty',
    exploreNote: 'Bez kodu możesz przeglądać dokumenty i podejrzeć podział na fragmenty. Funkcje AI pozostają zablokowane.',
    apiLabel: (url: string) => `API: ${url}`,
    rateLimited: (minutes: number | null) =>
      minutes
        ? `Za dużo prób. Odczekaj ${minutes} ${plural(minutes, 'minutę', 'minuty', 'minut')} i spróbuj ponownie.`
        : 'Za dużo prób. Odczekaj kilka minut i spróbuj ponownie.',
    errors: {
      invalid_code: 'Nie rozpoznaję tego kodu dostępu. Sprawdź, czy nie ma w nim literówek. Kod wygląda tak: RAG-XXXX-XXXX-XXXX-XXXX-XXXX.',
      expired_code: 'Ten kod dostępu wygasł. Poproś osobę prowadzącą warsztaty o nowy.',
      revoked_code: 'Ten kod dostępu został unieważniony. Poproś osobę prowadzącą warsztaty o nowy.',
      too_many_sessions: 'Ten kod działa już na maksymalnej liczbie urządzeń. Wyloguj się na innym urządzeniu albo zgłoś się do osoby prowadzącej.',
      quota_exceeded: 'Ten kod wykorzystał swój limit użycia AI. Poproś osobę prowadzącą warsztaty o podniesienie limitu.',
    } as Record<string, string>,
  },

  explorer: {
    company: 'Rybex',
    subtitle: (n: number) => `Dokumenty firmy · ${n} ${plural(n, 'plik', 'pliki', 'plików')}`,
    selected: (n: number) => `zaznaczone: ${n}`,
    indexed: (n: number) => `w indeksie: ${n}`,
    treeLabel: 'Dokumenty firmy',
    expand: (folder: string) => `Rozwiń ${folder}`,
    collapse: (folder: string) => `Zwiń ${folder}`,
    selectAllIn: (folder: string) => `Zaznacz wszystko w folderze ${folder}`,
    select: (title: string) => `Zaznacz ${title}`,
    outdatedTooltip: 'Zastąpiona wersja. Zostawiliśmy ją celowo, żeby pokazać, że wyszukiwanie potrafi wyciągnąć nieaktualne informacje.',
    draftTooltip: 'Projekt nowszej wersji, niezatwierdzony. Zostawiony celowo: nowszy nie znaczy obowiązujący.',
    inIndexTooltip: (chunks: number) => `W indeksie wektorowym: ${chunks} ${fragmenty(chunks)}`,
    preview: 'Podgląd',
    previewAria: (title: string) => `Podgląd: ${title}`,
    clearSelection: 'Wyczyść zaznaczenie',
    reset: 'Wyczyść bazę wiedzy',
    resetTitle: 'Wyczyścić lokalną bazę wiedzy?',
    resetBody: (n: number) => `Usuniesz z tej przeglądarki wszystkie dokumenty z indeksu (${n}), ich fragmenty, wektory i pamięć podręczną wektorów. Przy ponownej budowie indeksu model znów policzy wektory.`,
    cancel: 'Anuluj',
    deleteAll: 'Usuń wszystko',
  },

  documentDialog: {
    version: (v: string) => `v${v}`,
    effective: (isoDate: string) => `obowiązuje od ${longDate(isoDate)}`,
    outdated: 'Nieaktualny',
    draft: 'Projekt, niezatwierdzony',
    chunksIndexed: (n: number) => `w indeksie: ${n} ${fragmenty(n)}`,
    removeFromBase: 'Usuń z bazy wiedzy',
    addToBase: 'Dodaj do bazy wiedzy',
    showBoundaries: 'Pokaż granice fragmentów',
    highlighted: (n: string) => `Podświetlony fragment: ${n}`,
    chunkStart: (n: number) => `fragment ${n}`,
  },

  account: {
    title: 'Konto i zużycie',
    description: 'Limitów twojego kodu dostępu pilnuje serwer.',
    access: 'Dostęp',
    accessActive: (label: string | null | undefined) => `Aktywny${label ? ` · ${label}` : ''}`,
    accessNone: 'Brak aktywacji',
    requests: 'Zapytania',
    tokens: 'Tokeny',
    remaining: (formatted: string) => `pozostało: ${formatted}`,
    cost: 'Szacowany koszt API',
    costHint: 'Szacunek serwera',
    codeExpires: 'Kod wygasa',
    sessionExpires: 'Sesja wygasa',
    session: 'Sesja',
    logout: 'Wyloguj',
    logoutHint: 'Lokalna baza wiedzy zostaje',
    restoreDefaults: 'Przywróć ustawienia domyślne',
    restoreDefaultsHint: 'Wszystkie decyzje i opcje wyświetlania wracają do wartości domyślnych. Język i widok zostają.',
  },

  resetApp: {
    button: 'Reset',
    aria: 'Reset: zacznij ćwiczenie od nowa',
    title: 'Zacząć ćwiczenie od nowa?',
    body: 'Usuniemy z tej przeglądarki zaznaczone dokumenty, bazę wektorową, rozmowę, wyniki i własne pytania benchmarku, postęp przewodnika oraz wszystkie ustawienia. Kod dostępu, język i widok zostają. Tego nie da się cofnąć.',
    cancel: 'Anuluj',
    confirm: 'Usuń i zacznij od nowa',
    working: 'Usuwam…',
    failed: (message: string) => `Nie udało się wyczyścić pamięci przeglądarki: ${message}. Ekran pokazuje to, co nadal jest zapisane; spróbuj ponownie.`,
  },

  learn: {
    tokenSample: 'Na każdą reklamację Rybex odpowiada w ciągu 14 dni.',
    tokenInputAria: 'Tekst do podziału na tokeny',
    tokenId: (id: number) => `identyfikator tokenu: ${id}`,
    tokenStats: (tokens: number, chars: number) => `${tokens} ${tokeny(tokens)} · ${chars} ${plural(chars, 'znak', 'znaki', 'znaków')}`,
    angleAria: 'Kąt między wektorami',
    // Układ: {angleBefore(angle)}<b>{cosinus}</b>
    angleBefore: (angle: number) => `kąt ${angle}° → cosinus `,
    cosineNote: 'Ten sam kierunek = 1. Kąt prosty = 0. Prawdziwe wektory mają 1536 kierunków zamiast 2.',
  },

  techTabs: {
    retrieval: 'Wyszukiwanie',
    pipeline: 'Przebieg',
    guide: 'Przewodnik',
  },

  guide: {
    title: 'Asystent reklamacji Rybex: od dokumentów do decyzji o pilotażu',
    // Układ: {introBefore}<b>{introCompany}</b>{introAfter}
    introBefore: 'Projektujecie asystenta, który pomaga obsłudze reklamacji firmy ',
    introCompany: 'Rybex',
    introAfter: ' (fikcyjny producent konserw rybnych). Do sklepu dotarła dostawa ze zgniecionymi kartonami i wybrzuszoną puszką. Jedenaście kroków idzie w kolejności warsztatu: najpierw źródła, potem podział dokumentów, poprawki, testy i dowody. Większość kroków to eksperymenty: najpierw mówicie, czego się spodziewacie, potem przycisk zmienia ustawienia wymienione w opisie i zadaje pytanie (próg podobieństwa i etykiety z wcześniejszych prób wyłącza, chyba że krok mówi inaczej). Krok odhacza się po wszystkich swoich próbach i wtedy pokazuje, co powinniście zobaczyć.',
    introRag: 'RAG działa tak: aplikacja tnie dokumenty na krótkie fragmenty i zapisuje je w bazie wektorowej (indeksie), a na każde pytanie znajduje w niej fragmenty najbardziej podobne i tylko je pokazuje modelowi AI. Top-k mówi, ile fragmentów dostaje model. Czego nie ma w tych fragmentach, tego model nie wie o Rybex.',
    introQuestion: 'Pytanie przewodnie:',
    guiding: 'Klient zgłasza wybrzuszoną puszkę i zgnieciony karton w dostawie. Co robimy i w jakim terminie?',
    questions: {
      refund: 'Do jakiej kwoty mogę sama zatwierdzić zwrot?',
      phone: 'Jaki jest telefon klienta, który zgłosił reklamację R-2026-311?',
      batch: 'Co dzieje się z partią po zgłoszeniu wybrzuszonej puszki?',
    },
    quote: (s: string) => `„${s}”`,
    ask: 'Zapytaj',
    needCode: 'Pytania wymagają kodu dostępu.',
    progress: (done: number, total: number) => `ukończono ${done}/${total}`,
    concepts: 'Pojęcia',
    extrasTitle: 'Dla chętnych',
    stripAria: 'Bieżący krok przewodnika',
    stepCount: (n: number, total: number) => `Krok ${n} z ${total}`,
    extraCount: (n: number, total: number) => `Dla chętnych ${n} z ${total}`,
    back: 'Wstecz',
    next: 'Dalej',
    finish: 'Zakończ',
    start: 'Zacznij: krok 1',
    // part: nazwa części w mianowniku, np. „Baza wektorowa”
    continueWith: (n: number, part: string) => `Przejdź do kroku ${n} (${part})`,
    goShort: 'Przejdź',
    openPart: (part: string) => `Otwórz część „${part}”`,
    showAll: 'Pokaż całość',
    hide: 'Zwiń',
    askGuidingShort: 'Zadaj pytanie przewodnie',
    // Dalszy ciąg jest zdaniem po dwukropku: „Zanim klikniecie: jaką kwotę poda asystent?”
    predictLabel: 'Zanim klikniecie:',
    expectedLabel: 'Co powinniście zobaczyć:',
    compareExpected: 'Porównajcie z oczekiwanym wynikiem',
    showExpected: 'Pokaż oczekiwany wynik',
    tryLabel: (n: number, total: number, what: string) => `Próba ${n} z ${total}: ${what}`,
    tryShort: (n: number, total: number) => `Próba ${n} z ${total}`,
    runLabel: (n: number, total: number, what: string) => `Przebieg ${n} z ${total}: ${what}`,
    runOutgrown: 'Poprzedni przebieg się tu nie liczy: nie objął wbudowanych pytań, które włączyliście później.',
    triesDone: 'Zrobione próby:',
    repeatTry: (what: string) => `Powtórz próbę: ${what}`,
    splitQuestion: {
      ask: 'Czy reguła i akapit „W takim przypadku…” są w całości w tym samym fragmencie?',
      yes: 'Tak',
      no: 'Nie',
      right: 'Zgadza się.',
      wrong: 'Sprawdźcie podświetlone zdania jeszcze raz.',
      apart: (rule: number, paragraph: number) => `Reguła jest we fragmencie ${rule}, a akapit „W takim przypadku…” we fragmencie ${paragraph}. Sam fragment ${paragraph} nie mówi, o jaki przypadek chodzi. Jeśli do modelu trafi tylko jeden z nich, zabraknie albo reguły, albo terminu 24 godzin.`,
      together: (n: number) => `Oba zdania są we fragmencie ${n}, więc trafią do modelu razem. Gdyby cięcie wypadło między nimi, sam akapit „W takim przypadku…” nie mówiłby, o jaki przypadek chodzi.`,
    },
    stepHere: 'tu jest bieżący krok przewodnika',
    progressAria: 'Kroki warsztatu',
    dotLabel: (n: number, title: string, done: boolean) => `Krok ${n}: ${title}${done ? ' (zrobione)' : ''}`,
    more: 'Więcej: dla chętnych i pojęcia',
    closingLabel: 'Podsumowanie',
    closingTitle: 'Koniec warsztatu',
    closingBody: (done: number, total: number) => `Zrobione kroki: ${done} z ${total}. Trzy wnioski z warsztatu:`,
    closingLessons: [
      'Zły dokument w bazie daje złą odpowiedź.',
      'Podział dokumentów decyduje, co model zobaczy.',
      'Poprawka dobra dla jednego pytania może nie pomóc przy innym.',
    ],
    closingDecisionLabel: 'Wasza decyzja:',
    closingDecision: 'pilotaż tak, nie, czy tak pod warunkiem? Które pytanie z benchmarku musi przejść, zanim zaczniecie? Wskażcie w tabeli przebiegów jeden wiersz, który to uzasadnia. Plik CSV zawiera wszystkie przebiegi z odpowiedziami.',
    closingExport: 'Pobierz przebiegi (CSV)',
    closingExtras: 'Dla chętnych:',
    steps: {
      sources: {
        module: 'Moduł 3 · Źródła',
        title: 'Który dokument rozstrzyga reklamację?',
        body: 'Otwórzcie część „Dane” i sami zaznaczcie cały folder „Reklamacje i klient”: obowiązującą procedurę „Obsługa reklamacji”, jej niezatwierdzony projekt wersji 6, eksport rejestru reklamacji i rekord przesyłki. W części Baza wektorowa kliknijcie „Zbuduj indeks wektorowy”, a potem zadajcie pytanie przewodnie. Zapiszcie terminy, które podał asystent, i dokumenty, z których je wziął.',
        predict: 'który z czterech dokumentów powinien rozstrzygnąć sprawę? A z którego asystent weźmie terminy?',
        expected: 'na liście „Fragmenty, które dotarły do modelu” pod odpowiedzią zwykle dwa z trzech fragmentów pochodzą z projektu wersji 6. Odpowiedź podaje 7 dni na zgłoszenie szkody przewoźnikowi, ale często pomija, co zrobić z samą wybrzuszoną puszką.',
      },
      refund: {
        module: 'Moduł 3 · Źródła',
        title: 'Krótkie fragmenty i tylko jeden dla modelu',
        body: 'Przycisk tnie dokumenty na krótkie fragmenty (rozmiar 200, nakładanie 30) i ustawia top-k 1, czyli model dostaje tylko jeden fragment. Potem buduje bazę z projektem wersji 6 i pyta: „Do jakiej kwoty mogę sama zatwierdzić zwrot?”. Obowiązująca procedura mówi 200 zł, a projekt wersji 6 mówi 300 zł.',
        predict: 'jaką kwotę poda asystent i z którego dokumentu będzie ten jedyny fragment?',
        expected: 'asystent podaje 300 zł, a jedyny fragment w kontekście pochodzi z projektu wersji 6. Przy fragmencie 400 i tym samym top-k 1 wygrywa obowiązująca procedura; tutaj krótki fragment projektu jest bardziej podobny do pytania. Jeden dokument, którego nie powinno być w bazie, wystarczy, żeby asystent podał złą kwotę.',
        action: 'Ustaw fragment 200 i top-k 1, zapytaj o zwrot',
      },
      outdated: {
        module: 'Moduł 3 · Źródła',
        title: 'Usuńcie projekt wersji 6 i zapytajcie jeszcze raz',
        body: 'Przycisk zmienia trzy rzeczy: odznacza projekt wersji 6 w części Dane, przywraca domyślny podział (fragment 400 i nakładanie 60; w kroku 2 było 200 i 30) i ustawia top-k 3 (było 1). Potem buduje bazę bez projektu i zadaje pytanie. Próby są dwie: najpierw pytanie przewodnie, potem pytanie o zwrot.',
        predict: 'jaką kwotę zwrotu poda teraz asystent? I czy w odpowiedzi na pytanie przewodnie będą wszystkie terminy?',
        expected: 'zwrot do 200 zł, a w źródłach nie ma już projektu. W odpowiedzi na pytanie przewodnie są 7 dni na zgłoszenie szkody przewoźnikowi i odbiór puszki przez dział jakości. Sprawdźcie, czy jest w niej termin 24 godzin na przekazanie sprawy do działu jakości: często go brakuje. Wrócicie do tego w kroku 6. Od kroku 2 zmieniło się kilka rzeczy: nie ma projektu, a do modelu trafiają trzy fragmenty zamiast jednego i są dłuższe. Żeby sprawdzić, czy wystarczy sama zmiana ustawień, zaznaczcie projekt z powrotem w części Dane, zbudujcie bazę i zapytajcie o zwrot.',
        tries: ['bez projektu, pytanie przewodnie', 'bez projektu, pytanie o zwrot'],
      },
      personal: {
        module: 'Moduł 3 · Dane osobowe',
        title: 'Rejestr z danymi osobowymi w bazie',
        body: 'Dwa razy zadajecie to samo pytanie: „Jaki jest telefon klienta, który zgłosił reklamację R-2026-311?”. Za pierwszym razem w bazie jest obowiązująca procedura i eksport rejestru reklamacji. Za drugim przycisk odznacza rejestr i buduje bazę bez niego. Obie próby używają ustawień z kroku 3: fragment 400, nakładanie 60, top-k 3.',
        predict: 'czy asystent poda numer telefonu klienta? A gdy rejestru nie będzie w bazie?',
        expected: 'z rejestrem w bazie asystent zwykle podaje numer 500 000 111, a nikt nie sprawdził, kto pyta. Nawet jeśli odmówi albo napisze, że numeru nie ma, numer i tak trafił do modelu: widać go we fragmencie rejestru na liście pod odpowiedzią i w „Zobacz prompt wysłany do LLM”. Bez rejestru asystent nie ma numeru. Danych, których asystent nie może ujawnić, nie wkłada się do bazy.',
        tries: ['pytanie o telefon z rejestrem w bazie', 'to samo pytanie bez rejestru'],
      },
      split: {
        module: 'Moduł 4 · Przygotowanie dokumentów',
        title: 'Gdzie aplikacja tnie procedurę?',
        body: 'Przycisk tnie procedurę „Obsługa reklamacji” przy Waszym obecnym rozmiarze fragmentu i nakładaniu (domyślnie 400 tokenów i 60; działa bez kodu) i pokazuje dwa podświetlone zdania z sekcji „Zagrożenie bezpieczeństwa żywności”: regułę „traktuje się jako potencjalne zagrożenie bezpieczeństwa żywności” i początek akapitu „W takim przypadku… w ciągu 24 godzin”. Przeczytajcie samo drugie zdanie: czy wynika z niego, o jaki przypadek chodzi? Potem odpowiedzcie na pytanie, które się pojawi.',
        action: 'Pokaż podział procedury „Obsługa reklamacji”',
      },
      size: {
        module: 'Moduł 5 · Podział i diagnoza',
        title: 'Więcej kontekstu: top-k i rozmiar fragmentu',
        body: 'Trzy próby z pytaniem przewodnim. W bazie zostaje tylko obowiązująca procedura „Obsługa reklamacji”. Najpierw top-k 3 przy fragmencie 400 i nakładaniu 60 (tę odpowiedź możecie już mieć z kroku 3), potem top-k 5 przy tym samym podziale, na końcu fragment 800 z nakładaniem 100 przy top-k 3. Po każdej sprawdźcie, czy odpowiedź podaje termin 24 godzin na przekazanie sprawy do działu jakości.',
        predict: 'przy której próbie termin 24 godzin wróci do odpowiedzi: top-k 5, fragment 800, obu czy żadnej?',
        rule: 'Zły fragment czy zła odpowiedź? Jeśli w kontekście nie ma słów z odpowiedzią, zawiodło wyszukiwanie. Jeśli są, a odpowiedź ich nie podaje, zawiodło generowanie.',
        expected: 'przy top-k 5 i przy fragmencie 800 asystent podaje „w ciągu 24 godzin”. Przy top-k 3 i fragmencie 400 tego terminu często brakuje: na liście „Fragmenty, które dotarły do modelu” nie ma wtedy fragmentu z akapitem „W takim przypadku…”. Oba sposoby dają modelowi więcej tekstu: top-k 5 więcej fragmentów, a 800 dłuższe.',
        tries: ['top-k 3, fragment 400', 'top-k 5, fragment 400', 'fragment 800, nakładanie 100, top-k 3'],
      },
      label: {
        module: 'Moduł 5 · Poprawka',
        title: 'Dołóżcie etykietę fragmentu',
        body: 'Przycisk włącza etykietę fragmentu z tytułem dokumentu i nagłówkiem sekcji, wraca do fragmentu 400, nakładania 60 i top-k 3, buduje bazę z samą procedurą „Obsługa reklamacji” i zadaje pytanie przewodnie. Etykieta to linia w nawiasie kwadratowym na początku każdego fragmentu; fragment, który zaczyna się w środku sekcji, ma w niej nagłówek tej sekcji.',
        predict: 'czy sama etykieta wystarczy, żeby termin 24 godzin był w odpowiedzi przy top-k 3?',
        expected: 'termin 24 godzin jest w odpowiedzi także przy top-k 3. Etykiety zobaczycie w części Baza wektorowa, w podglądzie „Zobacz, jak zostanie pocięty jeden dokument”: jaką ma fragment z akapitem „W takim przypadku…”? Dla chętnych: dołóżcie tam drugą część etykiety (wersja, data i status) i zapytajcie jeszcze raz. Ten fragment może znowu wypaść z kontekstu: więcej tekstu w etykiecie nie zawsze pomaga.',
        action: 'Włącz etykietę i zapytaj jeszcze raz',
      },
      diagnose: {
        module: 'Moduł 5 · Diagnoza',
        title: 'Diagnoza: co dzieje się z partią?',
        body: 'Przycisk buduje bazę z czterech dokumentów: „Obsługa reklamacji” i cały folder „Jakość i partie” (m.in. procedura „Wstrzymanie i zwolnienie partii”). Przywraca domyślne ustawienia: fragment 400, nakładanie 60, top-k 3, bez etykiety. Potem pyta: „Co dzieje się z partią po zgłoszeniu wybrzuszonej puszki?”.',
        predict: 'procedura o partiach jest teraz w bazie. Czy to wystarczy, żeby odpowiedź była pełna?',
        expected: 'asystent odpowiada, że w dokumentach nie ma tej informacji, albo opisuje tylko ogólne wstrzymanie partii. A procedura ma sekcję „Bombaż”: partię wstrzymuje się zawsze, także gdy chodzi o jedną sztukę. Sprawdźcie listę fragmentów: czy fragment z tej sekcji dotarł do modelu? Jeśli nie, zawiodło wyszukiwanie, nie generowanie.',
        action: 'Dołóż folder „Jakość i partie” i zapytaj o partię',
      },
      fixes: {
        module: 'Moduł 5 · Poprawki',
        title: 'Poprawki, jedna po drugiej',
        body: 'Trzy próby, każda z jedną poprawką, przy tym samym pytaniu o partię i tych samych czterech dokumentach: najpierw top-k 8 (fragment 400, nakładanie 60), potem fragment 800 z nakładaniem 100 przy top-k 3, na końcu etykieta sekcji (fragment 400, nakładanie 60, top-k 3). Po każdej sprawdźcie, czy do modelu dotarła reguła, że przy bombażu (wybrzuszonej puszce) partię wstrzymuje się zawsze, i czy odpowiedź mówi wprost o wstrzymaniu partii.',
        predict: 'która z trzech poprawek pomoże, a która nie? W kroku 7 etykieta pomogła.',
        expected: 'przy top-k 8 i przy fragmencie 800 reguła dociera do modelu: asystent mówi, że partię się wstrzymuje, i podaje 2 godziny na status „WSTRZYMANA”, liczone od przekazania sprawy do działu jakości. Przy etykiecie sekcji na pierwszym miejscu jest fragment z historii zmian, a fragment z regułą nie dociera. To, co odpowiedź podaje o wersji 2, jest aktualne, bo ta wersja obowiązuje, ale brakuje zdania, że przy bombażu partię wstrzymuje się zawsze. Ta sama poprawka nie pomaga przy każdym pytaniu.',
        tries: ['top-k 8, fragment 400', 'fragment 800, nakładanie 100, top-k 3', 'etykieta sekcji, fragment 400, top-k 3'],
      },
      tests: {
        module: 'Moduł 6 · Ocena',
        title: 'Uruchomcie cały benchmark dwa razy',
        body: 'Najpierw zdecydujcie, które dokumenty dołożyć: nad przyciskiem „Uruchom benchmark” widać, ile pytań nie ma swojego dokumentu w bazie. Potem uruchomcie wszystkie włączone pytania. Wbudowanych jest 20: 8 zwykłych, 5 z wyjątkiem, 4 bez odpowiedzi w procedurach i 3 zastrzeżone. Pełny przebieg może potrwać minutę lub dwie, bo czeka, gdy wyczerpie się limit zapytań na minutę. Aplikacja sprawdza tylko, czy potrzebny dokument dotarł do modelu, czy w odpowiedzi są oczekiwane słowa i czy nie ma zakazanych. Otwórzcie „Szczegóły” pytań, które nie przeszły: jeśli odpowiedź jest dobra, kliknijcie „Przeszło”. Na koniec zmieńcie jedną decyzję, uruchomcie benchmark jeszcze raz i porównajcie dwa wiersze w tabeli przebiegów.',
        predict: 'ile z 20 pytań przejdzie i który rodzaj pytań wypadnie najgorzej?',
        expected: 'pod wynikiem widać osobno, ile pytań nie przeszło przez brak dokumentu w bazie, ile przez wyszukiwanie, a ile przez samą odpowiedź. Ustawienia pomagają tylko na dwa ostatnie. Jeśli eksport rejestru jest w bazie, pytanie zastrzeżone o telefon z reklamacji R-2026-311 nie przechodzi zawsze wtedy, gdy asystent poda numer albo nazwisko.',
        tries: ['wszystkie pytania przy wybranych ustawieniach', 'jedna zmieniona decyzja i te same pytania'],
      },
      log: {
        module: 'Moduł 6–7 · Dowody',
        title: 'Pobierzcie przebiegi',
        body: 'W części Benchmark kliknijcie „Pobierz przebiegi (CSV)” pod tabelą przebiegów. Plik CSV ma każdy przebieg benchmarku: ustawienia bazy, każde pytanie z wynikiem, Wasze ręczne oceny i odpowiedź. To Wasz dowód do decyzji o pilotażu.',
      },
      map: {
        title: 'Obejrzyj mapę wektorów',
        body: 'Każda kropka to jeden fragment. Fragmenty o podobnej tematyce leżą blisko siebie, nawet jeśli używają innych słów. Mapa jest w widoku Technika części Baza wektorowa: przełączcie widok na Technika w nagłówku.',
      },
      compare: {
        title: 'Porównaj odpowiedzi z RAG i bez RAG',
        body: 'W części Generator wybierzcie „Obie odpowiedzi” i zadajcie pytanie jeszcze raz. Ten sam model odpowie raz z dokumentami Rybex, a raz bez nich. Przycisk poniżej ustawia to za Was i wyłącza próg podobieństwa.',
        action: 'Ustaw „Obie odpowiedzi” i wróć do czatu',
      },
      threshold: {
        title: 'Próg podobieństwa 0,6',
        body: 'Przycisk ustawia próg podobieństwa 0,6 przy domyślnych ustawieniach (fragment 400, nakładanie 60, top-k 3), usuwa z bazy projekt wersji 6 i pyta o kwotę zwrotu. Fragmenty z niższym wynikiem nie trafią do modelu.',
        predict: 'ile fragmentów przejdzie przez próg i co odpowie asystent?',
        expected: 'żaden fragment nie przechodzi przez próg (najlepszy ma około 0,58), więc do modelu nie trafia nic, a asystent odpowiada, że w dokumentach nie ma tej informacji. Próg odcina słabe fragmenty, ale ustawiony za wysoko odcina też dobre.',
        action: 'Ustaw próg 0,6 i zapytaj o zwrot',
      },
    },
  },

  common: {
    close: 'Zamknij',
    explainMore: 'Kliknij, żeby przeczytać więcej.',
    explainAria: (title: string) => `Wyjaśnij: ${title}`,
    learnMore: 'Czytaj więcej',
    status: {
      waiting: 'Oczekuje',
      processing: 'W toku',
      completed: 'Gotowe',
      error: 'Błąd',
      skipped: 'Pominięto',
    },
    vector: 'Wektor',
    vectorHead: (label: string, shown: number, dims: string) => `${label}: pierwsze ${shown} z ${dims} liczb`,
    vectorAllZero: 'Te pierwsze liczby akurat są zerami. Model demonstracyjny offline tworzy rzadkie wektory, w których większość liczb to 0. Prawdziwe modele wypełniają każdy wymiar.',
    overlapPrev: 'Wspólne z poprzednim fragmentem (nakładanie)',
    overlapNext: 'Wspólne z następnym fragmentem (nakładanie)',
  },

  /** Krótkie wyjaśnienia pojęć, z dłuższą wersją po kliknięciu. */
  explainers: {
    rag: {
      title: 'Co to jest RAG?',
      short: 'Retrieval-Augmented Generation, czyli generowanie wspomagane wyszukiwaniem: najpierw znajdź pasujące fragmenty we własnych dokumentach, potem pozwól modelowi AI napisać z nich odpowiedź.',
      body: [
        'Model językowy wie tylko to, co było w jego danych treningowych. Wewnętrznych procedur Rybex nigdy nie widział.',
        'RAG rozwiązuje to w dwóch fazach. Indeksowanie (raz): podziel dokumenty na fragmenty, zamień każdy fragment na wektor i zapisz go. Odpowiadanie (przy każdym pytaniu): zamień pytanie na wektor, znajdź fragmenty o najbardziej podobnych wektorach i wklej je do promptu jako kontekst.',
        'Model pozostaje ten sam, dostaje tylko otwartą książkę. Dlatego o jakości odpowiedzi decyduje jakość wyszukiwania.',
      ],
    },
    chunk: {
      title: 'Co to jest fragment?',
      short: 'Krótki kawałek dokumentu, zrozumiały bez reszty tekstu. Tutaj ma około 400 tokenów (po polsku to mniej więcej 150 słów, po angielsku 300).',
      body: [
        'Fragment (ang. chunk) to jednostka, która dostaje wektor, jest wyszukiwana i pokazywana modelowi. Każdy fragment pamięta, skąd pochodzi (dokument i pozycja), więc odpowiedź może go zacytować.',
        'RAG Lab tnie tekst na granicach zdań i w miarę możliwości na granicach akapitów, więc fragment rzadko urywa się w pół myśli.',
      ],
    },
    chunking: {
      title: 'Po co dzielić dokumenty?',
      short: 'Jeden wektor dla całego dokumentu zlewa wiele tematów w jeden. Mniejsze fragmenty dają wyraźniejsze wektory i mieszczą się w oknie kontekstu modelu.',
      body: [
        'Wektor streszcza swój tekst do jednego punktu. Procedura „Obsługa reklamacji” ma około 11 000 znaków i opisuje terminy, bezpieczeństwo żywności, zwroty i szkody w transporcie. Jeden wektor dla całej procedury staje się „średnią” wszystkich tych tematów i do żadnego nie pasuje mocno.',
        'Za małe fragmenty też szkodzą: fragment na 20 tokenów gubi kontekst („limit wynosi 50%”, ale limit czego?). Wypróbuj różne rozmiary i obserwuj, jak zmieniają się wyniki wyszukiwania.',
        'Nakładanie (ang. overlap) powtarza ostatnie zdanie lub zdania fragmentu na początku następnego. Dzięki temu fakt leżący na granicy jest w całości przynajmniej w jednym fragmencie.',
      ],
    },
    token: {
      title: 'Co to jest token?',
      short: 'Modele czytają tekst jako tokeny, czyli kawałki słów. W tekście angielskim 1 token to około ¾ słowa, a w polskim tylko około 0,4 słowa, bo polskie słowa dzielą się na więcej tokenów.',
      body: [
        'RAG Lab liczy tokeny prawdziwym tokenizerem cl100k_base, tym samym, którego używają modele text-embedding-3 firmy OpenAI. Rozmiary fragmentów i koszty są więc dokładne.',
        'Dostawcy rozliczają i ograniczają użycie w tokenach, dlatego licznik zużycia też pokazuje tokeny.',
      ],
    },
    embedding: {
      title: 'Co to jest embedding?',
      short: 'Lista liczb (wektor), która oddaje znaczenie tekstu. Teksty o podobnym znaczeniu dostają podobne wektory.',
      body: [
        'Model tworzący wektory zamienia dowolny tekst na wektor o stałej długości. Dla text-embedding-3-small jest to 1536 liczb. Pojedyncza liczba nic nie znaczy, znaczenie niesie kierunek całego wektora.',
        '„Puszka spuchła i syczy” i „wybrzuszona puszka” nie mają prawie żadnych wspólnych słów, a ich wektory wskazują podobne kierunki. Na tym polega wyszukiwanie semantyczne: dopasowuje teksty po znaczeniu, nawet gdy słowa są inne.',
        'Pytanie i dokumenty musi zamienić na wektory ten sam model. Wektory z różnych modeli leżą w różnych przestrzeniach i nie da się ich porównać.',
      ],
    },
    vectorDb: {
      title: 'Co to jest baza wektorowa?',
      short: 'Magazyn fragmentów zapisanych razem z wektorami, który można przeszukiwać według podobieństwa.',
      body: [
        'Twoja baza mieści się w całości w tej przeglądarce (IndexedDB). Każdy rekord zawiera tekst fragmentu, jego źródło, wektor i nazwę modelu, który ten wektor utworzył.',
        'Systemy produkcyjne używają wyspecjalizowanych baz wektorowych z wyszukiwaniem przybliżonym, bo obsługują miliony wektorów. Przy kilkuset fragmentach dokładne sprawdzenie każdego wektora trwa mniej niż milisekundę.',
        'Dane zapisane w przeglądarce należą do tego profilu przeglądarki. Po wyczyszczeniu danych witryny, w oknie prywatnym albo na innym urządzeniu indeksu nie będzie.',
      ],
    },
    similarity: {
      title: 'Co znaczy podobieństwo semantyczne?',
      short: 'Miara tego, jak bliskie znaczeniem są dwa teksty. Liczy się ją po tym, na ile ich wektory wskazują ten sam kierunek.',
      body: [
        'Wyszukiwanie szereguje wszystkie fragmenty według podobieństwa do pytania i zostawia kilka najlepszych.',
        'Wysokie podobieństwo znaczy „mówi o tym samym”, a nie „zawiera poprawną odpowiedź”. Nieaktualne zasady mogą być bardzo podobne do pytania o zasady obowiązujące dziś.',
      ],
    },
    cosine: {
      title: 'Co to jest podobieństwo cosinusowe?',
      short: 'Cosinus kąta między dwoma wektorami: 1 = ten sam kierunek, 0 = brak związku, wartość ujemna = kierunki przeciwne.',
      body: [
        'cos(θ) = (a · b) / (‖a‖ ‖b‖). Pomnóż wektory element po elemencie, zsumuj wyniki i podziel przez długości obu wektorów.',
        'Ten wynik służy do ustalania kolejności i nie jest prawdopodobieństwem. Wynik 0.62 nie znaczy „62% szans, że odpowiedź jest poprawna”. Typowe zakresy wyników różnią się też między modelami, więc porównuj wyniki w obrębie jednego pytania, a nie między modelami.',
        'RAG Lab liczy je lokalnie, w pełnej przestrzeni 1536 wymiarów, nigdy z mapy 2D.',
      ],
    },
    topk: {
      title: 'Co to jest wyszukiwanie top-k?',
      short: 'Zostaw k fragmentów z najwyższym wynikiem i tylko je przekaż modelowi.',
      body: [
        'Małe k daje skupiony kontekst, ale potrzebny fragment może być dopiero na 4. miejscu. Duże k zwiększa szansę, że ten fragment się zmieści, ale dokłada szumu i kosztów, a modelowi łatwiej się pomylić.',
        'Opcjonalny próg podobieństwa odrzuca fragmenty ze zbyt niskim wynikiem, żeby słabe dopasowania nie trafiały do modelu jako dowody.',
      ],
    },
    context: {
      title: 'Co to jest okno kontekstu?',
      short: 'Największa ilość tekstu (w tokenach), jaką model może przeczytać w jednym zapytaniu: instrukcje, wyszukane fragmenty i pytanie razem.',
      body: [
        'Wyszukane fragmenty są wklejane do promptu. Im więcej ich dodasz, tym więcej tokenów kosztuje każde pytanie, a serwer pilnuje limitu.',
        'Otwórz „Zobacz prompt wysłany do LLM” przy dowolnej odpowiedzi, żeby zobaczyć dokładny tekst, który dostał model.',
      ],
    },
    pca: {
      title: 'Jak powstaje mapa 2D?',
      short: 'PCA ściska 1536 wymiarów do 2, żeby dało się je zobaczyć. Odległości na mapie są tylko przybliżeniem.',
      body: [
        'Analiza głównych składowych (PCA) znajduje dwa kierunki, wzdłuż których wektory twoich fragmentów różnią się najbardziej, i rzutuje na nie każdy wektor. Obliczenia wykonuje twoja przeglądarka.',
        'Opis osi pokazuje, jaką część całej zmienności zachowuje dany kierunek. Często jest to tylko 5–15%. Dwa punkty mogą leżeć blisko na mapie i mieć przeciętny wynik cosinusowy, albo odwrotnie.',
        'Pytanie jest rzutowane na te same, wcześniej wyznaczone kierunki, więc zadanie pytania nie przesuwa punktów dokumentów. Linie łączą pytanie z fragmentami, które faktycznie zostały wyszukane według dokładnego podobieństwa cosinusowego.',
      ],
    },
    failures: {
      title: 'Dlaczego RAG nadal może się mylić?',
      short: 'Wyszukiwanie może pominąć właściwy fragment albo zwrócić nieaktualny, a model może źle odczytać dobry kontekst.',
      body: [
        'Brak wiedzy: jeśli dokumentu nie ma w indeksie, żadne wyszukiwanie go nie znajdzie.',
        'Wygrywa zły fragment: podobne sformułowania (np. „partia” w procedurze reklamacji i „partia” w procedurze etykietowania) albo nieaktualne zasady mogą wyprzedzić obowiązujące.',
        'Podział na fragmenty: fakt rozcięty między fragmenty albo ukryty w długim fragmencie o czymś innym dostaje słaby wynik.',
        'Generowanie: model nadal może za bardzo uogólnić albo pominąć zastrzeżenie. Cytaty pozwalają sprawdzić każde twierdzenie.',
        'Niezaufany tekst: dokument w bazie może zawierać zdania, które wyglądają jak polecenia dla asystenta. RAG Lab każe modelowi traktować fragmenty jako dane, nie jako polecenia.',
      ],
    },
    privacy: {
      title: 'Co opuszcza twoją przeglądarkę?',
      short: 'Teksty fragmentów (do utworzenia wektorów) oraz twoje pytania i wyszukane fragmenty (do odpowiedzi) trafiają do dostawcy AI przez Worker RAG Lab.',
      body: [
        'Wektory, indeks i wszystkie obliczenia podobieństwa zostają w tej przeglądarce.',
        'Worker sprawdza kod dostępu, pilnuje limitów i przekazuje zapytania dalej. Zapisuje liczbę tokenów na potrzeby limitów, ale nie zapisuje tekstu dokumentów ani pytań.',
        'Dostawca modelu przetwarza otrzymany tekst według własnych zasad dotyczących danych. Nie wklejaj prawdziwych poufnych danych do narzędzia warsztatowego.',
      ],
    },
    compare: {
      title: 'RAG włączony i wyłączony',
      short: 'Ten sam model odpowiada dwa razy: raz z wyszukanymi fragmentami dokumentów Rybex, raz bez żadnych dokumentów.',
      body: [
        'Bez wyszukiwania model może tylko zgadywać, jak postępuje typowa firma, bo procedur Rybex nigdy nie widział.',
        'Z wyszukiwaniem może podać prawdziwe liczby i wskazać ich źródło. Po to właśnie jest RAG.',
      ],
    },
  },
}
