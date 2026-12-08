# Dni kursowania kursu (`Course.days`)

Ta zmiana sprawia, że rozkład dla wybranego dnia nie pokazuje kursów, które w ten dzień nie
jeżdżą. Do tej pory dni kursowania dało się odczytać tylko z tekstu notatki kursu, a UI rozumiało
jedną formułkę: „od poniedziałku do czwartku/piątku”.

PR: madb88/school-bus#40 (zastępuje #39). Backend: patkmc/school-bus-backend#16.

## Dlaczego

- **Nowa szkoła ZE5 Zielona Góra** ma Kurs III z dopiskiem „nie kursuje w środy”. Stara reguła tego
  nie rozumiała, więc kurs był widoczny także w środy.
- **Szkoły z panelu** mają dni kursu jako dane, ale do UI trafiał tylko tekst, np. „poniedziałek,
  wtorek i czwartek”. Takiego tekstu też nie rozumiała żadna reguła, więc kurs był widoczny w
  każdy dzień.
- **Każda nowa formułka** („tylko we wtorki”, „nie jeździ w piątki”) wymagałaby zmiany kodu w dwóch
  repozytoriach: w UI i w backendzie (powiadomienia push).

Dlatego dni kursowania są teraz polem w danych. Notatkę interpretuje tylko backend, w jednym
miejscu.

## Co się zmieniło

### Typ `Course` (`src/lib/dowozy/types.ts`)

Nowe pole opcjonalne `days?: number[]`: dni tygodnia, w które kurs jedzie, numerowane jak w JS
(`0` = niedziela, `1` = poniedziałek … `6` = sobota), posortowane. **Brak pola oznacza, że kurs
jedzie codziennie.** `note` zostaje i służy tylko do wyświetlania.

Backend wypełnia `days`:
- dla szkół scrapowanych: z notatki, po każdym scrape'ie;
- dla szkół z panelu: z dni przejazdu;
- ręcznie przez admina w nadpisaniu rozkładu, jeśli notatki nie da się zinterpretować.

### Filtr dnia (`src/lib/dowozy/schedule-dates.ts`, `filter-schedule.ts`)

Filtr dnia w `filter-schedule.ts` korzysta z nowej funkcji `courseRunsOnWeekday(course, weekday)`:

1. jeśli kurs ma `days`, decyduje `days`;
2. w przeciwnym razie odczytuje dni z notatki (`courseAllowedOnWeekday`).

Krok 2 to ścieżka zapasowa, potrzebna dla:
- lokalnego snapshotu `data/dowozy-schedule.json` ze scrapera w tym repo;
- danych z backendu sprzed wdrożenia;
- sytuacji, gdy UI trafi na produkcję przed backendem.

`courseAllowedOnWeekday` rozumie teraz:
- „od poniedziałku do czwartku” / „od poniedziałku do piątku” (tak jak wcześniej);
- „nie kursuje w środy”: wszystkie dni szkolne poza wymienionymi (listy i zakresy dni, twarda
  spacja w tekście).

Rozpoznawane są też nazwy dni w liczbie mnogiej: `poniedziałki`, `wtorki`, `czwartki`, `piątki`.

## Wdrożenie

- Migracji danych nie ma. UI i backend można wdrażać w dowolnej kolejności, bo bez `days` UI czyta
  notatkę.
- Dla Szkoły Olimpijczyków wynik się nie zmienia: jej jedyna notatka, „od poniedziałku do
  czwartku”, daje te same dni co wcześniej.

## Nowa szkoła z nietypowym zapisem dni

Po stronie UI nic nie trzeba zmieniać. Wystarczy jedno z dwóch:
- dopisać regułę w interpreterze notatek w backendzie (`course_days_from_note` w
  `app/push/schedule_dates.py`);
- ustawić `days` kursu w nadpisaniu rozkładu przez admina.

Gdy wszystkie źródła będą wysyłać `days`, interpretację notatek w UI (`courseAllowedOnWeekday`)
będzie można usunąć osobnym PR.

## Testy

- `schedule-dates.test.ts`: `courseRunsOnWeekday` z `days` i bez nich, reguła „nie kursuje”, nazwy dni w
  liczbie mnogiej.
- `filter-schedule.test.ts`: kurs z `days: [1, 2, 4, 5]` znika w środę i jest widoczny w piątek.
