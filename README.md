# Flippy

Monitor najnowszych ogłoszeń iPhone z OLX. Aplikacja rozpoznaje model telefonu, filtruje ceny, zapisuje okazje w Cloud Firestore i wysyła powiadomienia przez Pushover.

## Wymagania

- Node.js 22 lub nowszy
- projekt Firebase z utworzoną bazą Cloud Firestore (Native mode)
- konto i aplikacja Pushover

## Konfiguracja lokalna

Skopiuj `.env.example` do `.env.local` i uzupełnij wartości z pliku konta serwisowego Firebase oraz panelu Pushover.

```bash
npm install
npm run dev
```

Nie commituj `.env.local` ani pliku JSON konta serwisowego.

## Publikacja na Vercel

1. Zaimportuj repozytorium jako projekt Next.js.
2. W `Settings → Environment Variables` dodaj wszystkie zmienne z `.env.example` dla środowiska Production.
3. Wartość `FIREBASE_PRIVATE_KEY` wklej w całości, razem z `BEGIN PRIVATE KEY` i `END PRIVATE KEY`. Obsługiwane są prawdziwe nowe linie oraz zapis `\n`.
4. Wdróż projekt ponownie po zapisaniu zmiennych.
5. Otwórz stronę produkcyjną. Przeglądarka uruchamia monitor co 30 sekund, gdy karta jest otwarta.

## Kontrola po wdrożeniu

- `GET /api/offers` powinien zwrócić `200` i tablicę ofert.
- `GET /api/deals` powinien zwrócić `200` i tablicę okazji.
- `POST /api/monitor` jest wywoływany przez stronę z tej samej domeny.

Pierwsze uruchomienie monitora inicjalizuje stan bez wysyłania starych ofert. Następne sprawdzenia zapisują w `processedOffers` wyłącznie oferty spełniające aktywne alerty cenowe.

## Wymagane zmienne

```env
FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=
PUSHOVER_APP_TOKEN=
PUSHOVER_USER_KEY=
IPHONE_ALERTS_JSON={"iPhone 13":1000}
```
