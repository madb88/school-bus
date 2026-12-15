# autobusszkolny.pl

Aplikacja **autobusszkolny.pl** — Dojazdy do szkoły (Next.js).

## Stack

- Next.js (App Router) + TypeScript
- Tailwind CSS
- shadcn/ui

Wersja aplikacji (`package.json` → pole `version`) jest pokazywana w stopce. Przy większych zmianach user-facing podbij semver (np. `0.2.0` → `0.3.0`).

## Uruchomienie lokalne

```bash
npm install
npm run dev -- --port 43123
```

Otwórz [http://127.0.0.1:43123](http://127.0.0.1:43123).

## Skrypty

| Komenda                 | Opis                                              |
| ----------------------- | ------------------------------------------------- |
| `npm run dev`           | Serwer deweloperski                               |
| `npm run build`         | Build produkcyjny                                 |
| `npm run start`         | Start po buildzie                                 |
| `npm run lint`          | ESLint                                            |
| `npm test`              | Testy jednostkowe (Vitest)                        |
| `npm run test:e2e`      | Smoke e2e (Playwright HTTP/SSR; wymaga `build`)   |
| `npm run scrape:dowozy` | Pobiera rozkład ze strony szkoły do JSON          |
| `npm run fetch:mzk`     | Pobiera rozkład MZK (GTFS) jako alternatywy kursów |

Aplikacja bierze rozkład **tylko z API** (`DOWOZY_API_BASE_URL`), per szkoła: `GET /health`, `GET /api/v1/cities`, `GET /api/v1/schools?cityId=`, `GET /api/v1/schools/{id}/schedule`, `GET /api/v1/schools/{id}/places`, `GET /api/v1/mzk/schedule?schoolId=`, `GET /api/v1/mzk/meta?schoolId=`. Backend sam wybiera źródło (`scraper` vs `dashboard`). Next cache’uje odpowiedzi (Data Cache, ~2 min). Bez base URL albo przy niedostępnym API UI pokazuje brak rozkładu — **bez fallbacku** na `data/*.json`.

Skrypty `scrape:dowozy` / `fetch:mzk` i katalog `data/` mogą nadal służyć pipeline’owi backendu / Actions; front Next ich nie czyta. CI na PR uruchamia lint, Vitest, build i smoke e2e (Playwright, HTTP/SSR — bez Chromium). Na Railway build odpala Vitest przed `next build`; healthcheck to `GET /api/health` (`railway.toml`).

Lokalnie e2e:

```bash
npm run build
npm run test:e2e
```

### Tymczasowa korekta rozkładu

Gdy aktualizacja godzin trafi do rodziców wcześniej niż na stronę szkoły, **nie edytuj** `data/dowozy-schedule.json` (scraper nadpisze go przy kolejnym pobraniu). Użyj niezależnej warstwy:

1. Skopiuj pełną treść `data/dowozy-schedule.json`.
2. Wklej ją do pola `schedule` w `data/dowozy-overrides.json`.
3. Wprowadź potrzebne zmiany godzin/kursów w `schedule`.
4. Ustaw:

```json
{
  "active": true,
  "reason": "Aktualizacja przekazana rodzicom — strona jeszcze nieaktualna",
  "createdAt": "2026-09-27T14:30:00+02:00",
  "expiresAt": "2026-09-29T22:00:00+02:00",
  "schedule": { "...": "pełny Schedule" }
}
```

5. Commit + deploy.
6. Gdy oficjalna strona zostanie zaktualizowana, ustaw `"active": false` (albo wyczyść override) i zdeployuj ponownie.

`expiresAt` (ISO 8601 z offsetem, np. `+02:00`) to zabezpieczenie — po tej dacie aplikacja wraca do scrapu, ale plik override nie jest usuwany automatycznie. Scraper i GitHub Actions **nie zmieniają** `dowozy-overrides.json`.

Źródło MZK: [mzk.zgora.pl/dla-deweloperow](https://www.mzk.zgora.pl/dla-deweloperow) (GTFS).

Trasa MZK (wsiadanie / wysiadanie) ustawia się na stronie `/mzk` i jest używana w trybie **Szkolny + MZK** na rozkładzie.

## Feedback (Resend + Turnstile)

Formularz „Opinia” (przycisk w prawym dolnym rogu) wysyła wiadomość na e-mail przez [Resend](https://resend.com). Adres docelowy nie jest ujawniany w HTML.

1. Skopiuj `.env.example` → `.env.local` i uzupełnij wartości.
2. Utwórz API key w Resend (`RESEND_API_KEY`). Na start `FEEDBACK_FROM_EMAIL` może być `Feedback <onboarding@resend.dev>` (wysyłka tylko na adres konta Resend). Na produkcję zweryfikuj własną domenę.
3. Utwórz widget [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) i ustaw `NEXT_PUBLIC_TURNSTILE_SITE_KEY` oraz `TURNSTILE_SECRET_KEY`.
4. (Opcjonalnie) dodaj `UPSTASH_REDIS_REST_URL` i `UPSTASH_REDIS_REST_TOKEN`, żeby limit opinii działał trwale między restartami i instancjami **oraz** (razem z punktem poniżej) transfer ustawień kodem QR. Bez Redis limit opinii działa w pamięci procesu.
5. Do transferu QR dodaj też `SETTINGS_TRANSFER_SECRET` (np. `openssl rand -base64 32`) — szyfruje payload w Redis (AES-256-GCM). Bez tej zmiennej transfer zwraca 503.
6. (Opcjonalnie) ustaw `NEXT_PUBLIC_SITE_URL` na kanoniczny adres produkcji (SEO / sitemap).
7. Te same zmienne dodaj w Variables serwisu na Railway.

## Transfer ustawień (QR)

Na stronie **Plan lekcji** przycisk „Przenieś na inne urządzenie” tworzy kod (TTL 15 min) w Upstash Redis. Payload jest szyfrowany kluczem `SETTINGS_TRANSFER_SECRET` przed zapisem. Drugie urządzenie skanuje QR albo otwiera `/przywroc` i wpisuje kod — najpierw widać **podgląd** (bez zużycia kodu), a dopiero „Przywróć” przenosi plan lekcji, trasę MZK i okno dopasowania do `localStorage` i kasuje kod.
