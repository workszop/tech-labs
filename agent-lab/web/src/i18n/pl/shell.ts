// Polskie teksty powłoki aplikacji. Kształt musi być identyczny z en/shell.ts (typ Dict).
import { pluralPl } from '../plural'

const tokeny = (n: number) => pluralPl(n, 'token', 'tokeny', 'tokenów')

export const shell = {
  langSwitch: {
    label: 'Język',
    confirmTitle: 'Przełączyć na angielski?',
    confirmBody: 'Agent prowadzi całą rozmowę w jednym języku, więc obecna rozmowa się zakończy i zacznie się nowa. 20 ostatnich przebiegów znajdziesz na liście „Przebieg” w panelu agenta.',
    confirm: 'Zmień język',
    cancel: 'Anuluj',
  },

  modelNotice: {
    demoTitle: 'To wersja demo.',
    demo: 'Zamiast modelu AI odpowiada program z gotowymi regułami. Naprawdę działają tu narzędzia, odmowy dostępu i prośby o zgodę. Prawdziwy model sam wybierałby narzędzia i swobodniej odpowiadał, ale mógłby też się pomylić.',
    real: 'Odpowiada tu prawdziwy model AI. Może się mylić, a na to samo pytanie za każdym razem odpowiedzieć inaczej.',
  },

  banners: {
    seedTitle: 'Jest nowsza wersja przykładowych danych firmy',
    seedBody: 'Ta przeglądarka ma jeszcze dane z wcześniejszej wersji. Aktualizacja je zastąpi i zacznie nową rozmowę. Zgłoszenia, przebiegi i przełączniki narzędzi zostaną.',
    seedAction: 'Zaktualizuj dane',
    seedFailed: 'Nie udało się zaktualizować danych, bo przeglądarka nie mogła zmienić zapisanych danych. Spróbuj ponownie albo wczytaj stronę jeszcze raz.',
    otherTabTitle: 'Laboratorium jest otwarte w drugiej karcie',
    otherTabBody: 'Obie karty zapisują dane w tym samym miejscu, więc jedna może nadpisać rozmowę i ustawienia drugiej. Pracuj tylko w jednej karcie.',
    dismiss: 'Ukryj ten komunikat',
  },

  common: {
    close: 'Zamknij',
  },

  app: {
    sections: 'Sekcje',
    tabSystems: 'Systemy',
    tabWorkspace: 'Agent',
    tabChat: 'Czat',
  },

  header: {
    product: 'Service Agent Lab',
    tagline: 'Zobacz, jak agent AI obsługuje klienta',
    mockTooltip: 'Serwer działa w trybie demonstracyjnym offline: odpowiedzi pochodzą z gotowego zamiennika, a nie z prawdziwego modelu AI.',
    mockBadge: 'Tryb demo offline',
    usageTooltip: (u: { requestsUsed: string; requestLimit: string; tokensUsed: string; tokenLimit: string; cost: string }) =>
      `Zapytania ${u.requestsUsed}/${u.requestLimit} · Tokeny ${u.tokensUsed}/${u.tokenLimit} · szac. ${u.cost}`,
    tokensLeft: (formatted: string, n: number) => `${pluralPl(n, 'został', 'zostały', 'zostało')} ${formatted} ${tokeny(n)}`,
    activate: 'Aktywuj',
    simDate: 'Data symulacji',
    simDateTooltip: 'Systemy firmy żyją w tym dniu: gwarancje, dostawy i obiecane terminy są liczone względem tej daty, a nie Twojego zegara.',
    kb: {
      label: 'Baza wiedzy',
      idle: 'Niezaindeksowana',
      checking: 'Sprawdzanie…',
      indexing: (done: number, total: number) => `Indeksowanie ${done}/${total}`,
      ready: 'Gotowa',
      error: 'Błąd',
      retry: 'Spróbuj ponownie',
      tooltip: 'Zanim agent przeszuka dokumenty serwisowe, ich fragmenty są zamieniane na wektory (embeddingi) przez serwer i zapisywane w tej przeglądarce.',
    },
    mockBadgeShort: 'Demo offline',
    status: {
      button: 'Stan laboratorium',
      title: 'Stan laboratorium',
      ok: 'Wszystko gotowe.',
      warn: 'Jeszcze nie wszystko gotowe, szczegóły poniżej.',
      danger: 'Coś wymaga uwagi, szczegóły poniżej.',
      model: 'Model AI',
      quota: 'Limit AI',
    },
    logout: 'Wyloguj',
  },

  reset: {
    button: 'Reset',
    menuLabel: 'Opcje resetu',
    newConversation: 'Nowa rozmowa',
    newConversationHint: 'Czyści czat. Dane firmy, przebiegi i przełączniki narzędzi zostają.',
    resetScenario: 'Zresetuj ten scenariusz',
    resetScenarioHint: 'Nowa rozmowa jako ten sam klient, na świeżych danych firmy. Przebiegi i przełączniki zostają.',
    resetAll: 'Zresetuj wszystko',
    resetAllHint: 'Świeże dane firmy, bez przebiegów, wszystkie narzędzia znów włączone.',
    confirmNewTitle: 'Zacząć nową rozmowę?',
    confirmScenarioTitle: 'Zresetować ten scenariusz?',
    confirmResetTitle: 'Zresetować wszystko?',
    failed: 'Resetowanie się nie powiodło, bo przeglądarka nie mogła zmienić zapisanych danych. Spróbuj ponownie albo wczytaj stronę jeszcze raz.',
    removed: 'Zostanie usunięte',
    kept: 'Zostaje',
    items: {
      conversation: (n: number) => `Obecna rozmowa (${n} ${pluralPl(n, 'wiadomość', 'wiadomości', 'wiadomości')}); agent zacznie bez jej historii`,
      companyData: (tickets: number) =>
        `Zmiany w danych firmy: wszystko wraca do stanu początkowego${tickets ? `, ${pluralPl(tickets, 'znika', 'znikają', 'znika')} ${tickets} ${pluralPl(tickets, 'zgłoszenie utworzone', 'zgłoszenia utworzone', 'zgłoszeń utworzonych')} przez agenta` : ' (agent nie utworzył żadnych zgłoszeń)'}`,
      runs: (n: number) => `Historia przebiegów (${n} ${pluralPl(n, 'przebieg', 'przebiegi', 'przebiegów')}): ślady, powtórki i porównania`,
      switches: (off: number) => (off ? `Twoje przełączniki narzędzi (wyłączone: ${off}); wszystkie narzędzia zostaną znów włączone` : 'Przełączniki narzędzi: wszystkie już są włączone'),
      customer: (name: string) => `Zalogowany klient: czat znów zaloguje się jako ${name}`,
    },
    keep: {
      customer: (name: string) => `Zalogowany klient (${name})`,
      companyData: 'Dane firmy razem ze zgłoszeniami',
      runs: (n: number) => `Historia przebiegów (${n} ${pluralPl(n, 'przebieg', 'przebiegi', 'przebiegów')})`,
      switches: 'Twoje przełączniki narzędzi',
      kb: 'Indeks bazy wiedzy, Twoja sesja i język',
    },
    confirmNew: 'Zacznij nową rozmowę',
    confirmScenario: 'Zresetuj scenariusz',
    confirmReset: 'Zresetuj wszystko',
    cancel: 'Anuluj',
  },

  activation: {
    title: 'Witaj w Service Agent Lab',
    subtitle: 'Zobacz krok po kroku, jak agent AI obsługuje zgłoszenie klienta.',
    formTitle: 'Wpisz kod dostępu',
    codeLabel: 'Kod dostępu',
    codePlaceholder: 'AGT-XXXX-XXXX-XXXX-XXXX-XXXX',
    checking: 'Sprawdzam kod…',
    submit: 'Aktywuj',
    help: 'Osobisty kod dostajesz od osoby prowadzącej warsztaty. Kod uruchamia agenta. Serwer pilnuje limitu użycia przypisanego do kodu.',
    privacy: {
      mock: 'Dane firmy w tym laboratorium są fikcyjne. To wersja demo: rozmowa i wyniki narzędzi agenta trafiają na serwer Service Agent Lab, gdzie zamiast modelu AI odpowiada program z gotowymi regułami.',
      'openai-compatible': 'Dane firmy w tym laboratorium są fikcyjne. Rozmowa i wyniki narzędzi agenta trafiają do dostawcy AI przez serwer Service Agent Lab.',
      unknown: 'Dane firmy w tym laboratorium są fikcyjne. Rozmowa i wyniki narzędzi agenta trafiają na serwer Service Agent Lab, a gdy laboratorium działa na prawdziwym modelu AI, także do dostawcy AI.',
    },
    sessionNote: 'Sesja jest trzymana tylko w pamięci. Po odświeżeniu strony wpisujesz kod ponownie.',
    explore: 'Najpierw się rozejrzyj',
    exploreNote: 'Bez kodu możesz obejrzeć układ ekranu. Sam agent pozostaje zablokowany.',
    apiLabel: (url: string) => `API: ${url}`,
    rateLimited: (minutes: number | null) =>
      minutes
        ? `Za dużo prób. Odczekaj ${minutes} ${pluralPl(minutes, 'minutę', 'minuty', 'minut')} i spróbuj ponownie.`
        : 'Za dużo prób. Odczekaj kilka minut i spróbuj ponownie.',
    errors: {
      invalid_code: 'Nie rozpoznaję tego kodu dostępu. Sprawdź, czy nie ma w nim literówek. Kod wygląda tak: AGT-XXXX-XXXX-XXXX-XXXX-XXXX.',
      expired_code: 'Ten kod dostępu wygasł. Poproś osobę prowadzącą warsztaty o nowy.',
      revoked_code: 'Ten kod dostępu został unieważniony. Poproś osobę prowadzącą warsztaty o nowy.',
      quota_exceeded: 'Ten kod wykorzystał swój limit użycia AI. Poproś osobę prowadzącą warsztaty o podniesienie limitu.',
    } as Record<string, string>,
  },

  actions: {
    sessionExpired: 'Sesja wygasła. Wpisz kod dostępu jeszcze raz.',
    loggedOut: 'Jesteś wylogowany.',
  },

  errors: {
    byCode: {
      invalid_request: 'Serwer odrzucił zapytanie jako nieprawidłowe.',
      invalid_code: 'Ten kod dostępu jest nieprawidłowy. Sprawdź, czy nie ma w nim literówki, i spróbuj ponownie.',
      expired_code: 'Ten kod dostępu stracił ważność.',
      revoked_code: 'Administrator unieważnił lub wyłączył ten kod dostępu.',
      unauthorized: 'Brak ważnej sesji. Najpierw aktywuj kod dostępu.',
      session_expired: 'Sesja się zakończyła. Wpisz kod dostępu jeszcze raz.',
      quota_exceeded: 'Limit zapytań albo tokenów tego kodu dostępu został wyczerpany.',
      rate_limited: 'Za dużo zapytań w krótkim czasie. Odczekaj chwilę i spróbuj ponownie.',
      payload_too_large: 'Zapytanie jest większe, niż pozwala serwer.',
      origin_not_allowed: 'Ta strona nie ma pozwolenia na korzystanie z API Service Agent Lab.',
      model_not_allowed: 'Model wybiera serwer, przeglądarka nie może go zmienić.',
      upstream_unavailable: 'Dostawca modelu AI teraz nie odpowiada. Spróbuj ponownie za chwilę.',
      upstream_timeout: 'Model AI zbyt długo nie odpowiadał. Spróbuj ponownie.',
      upstream_bad_response: 'Model AI przysłał nieoczekiwaną odpowiedź. Spróbuj ponownie.',
      run_limit_exceeded: 'Agent wykorzystał limit kroków albo tokenów dla tego pytania. Zadaj pytanie jeszcze raz w nowej wiadomości.',
      not_found: 'Nie znaleziono.',
      internal: 'Nieoczekiwany błąd serwera.',
      network: 'Nie udało się połączyć z serwerem Service Agent Lab. Sprawdź połączenie z internetem i spróbuj ponownie.',
      not_configured: 'Serwer tego laboratorium nie jest jeszcze skonfigurowany, więc nie da się go teraz aktywować. Spróbuj później albo zapytaj osobę prowadzącą.',
      aborted: 'Anulowano.',
    },
    activateFirst: 'Najpierw aktywuj Service Agent Lab kodem dostępu.',
    requestFailed: (status: number) => `Zapytanie się nie powiodło (HTTP ${status}).`,
    embeddingMalformed: 'Odpowiedź z wektorami miała nieprawidłowy kształt (zła liczba wektorów albo wymiarów).',
    agentMalformed: 'Serwer przysłał odpowiedź agenta w nieprawidłowym kształcie.',
  },

  /** Dlaczego nie można wysłać wiadomości. */
  storage: {
    unavailable: 'Ta przeglądarka nie pozwala laboratorium zapisać symulowanych danych firmy (okno prywatne albo zablokowane dane witryn). Agent nie może tu działać.',
    hint: 'Otwórz laboratorium w zwykłym oknie przeglądarki albo zezwól tej stronie na przechowywanie danych i wczytaj ją ponownie.',
  },

  runErrors: {
    notReady: 'Aplikacja jeszcze się wczytuje. Spróbuj za chwilę.',
    notRepeatable: 'Tego przebiegu nie da się powtórzyć: jeszcze się nie zakończył albo nie jest już zapisany.',
    busy: 'Agent nadal pracuje nad poprzednią wiadomością.',
    tooLong: (max: number) => `Wiadomość jest za długa (najwyżej ${max} znaków).`,
  },

  /** Komunikaty w czacie, gdy przebieg agenta skończył się bez zwykłej odpowiedzi (klucz: RunNoticeKey). */
  runNotices: {
    cancelled: 'Zatrzymano agenta. Dla tej wiadomości nic więcej nie zostało zrobione.',
    auth_lost: 'Sesja skończyła się w trakcie pracy agenta, więc zatrzymał się on przed udzieleniem odpowiedzi. Wpisz kod dostępu i wyślij wiadomość jeszcze raz.',
    reload: 'Strona została odświeżona w trakcie pracy agenta. Przebieg przerwano i nic więcej nie zostało zrobione.',
    max_steps: 'Agent wykorzystał limit kroków i zatrzymał się, zanim zdążył odpowiedzieć.',
    run_timeout: 'Agent pracował zbyt długo i został zatrzymany. Spróbuj ponownie, na przykład z krótszym pytaniem.',
    model_timeout: 'Model AI nie odpowiedział na czas, więc agent się zatrzymał.',
    tool_loop: 'Agent w kółko powtarzał to samo wywołanie narzędzia i został zatrzymany.',
    forced_final: 'Agent wykorzystał limit kroków albo wywołań narzędzi. Odpowiedź może być niepełna.',
    run_limit_exceeded: 'Agent wykorzystał limit kroków albo tokenów dla tego pytania.',
    quota_exceeded: 'Limit użycia AI dla tego kodu dostępu został wyczerpany.',
    output_limit: 'Model doszedł do limitu długości jednej odpowiedzi, więc jest ona ucięta albo jej brakuje. Spróbuj ponownie, na przykład z krótszym pytaniem.',
    empty_answer: 'Model zwrócił pustą odpowiedź. Wyślij wiadomość jeszcze raz.',
    error: 'Agent nie mógł dokończyć pracy z powodu błędu.',
  },
}
