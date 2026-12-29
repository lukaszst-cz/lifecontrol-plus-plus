# LifeControl++

Prywatne centrum zarządzania codziennością, które stawiasz samodzielnie na Cloudflare Workers.

[Strona projektu](https://lukaszst-cz.github.io/lifecontrol-plus-plus/) · [Instalacja](#instalacja) · [MIT](LICENSE)

LifeControl++ 0.1.0 to wczesna wersja z 20 modułami, wspólnym magazynem Durable Object, prywatnym panelem, harmonogramem i konektorami wyłącznie do odczytu. Publiczny jest kod, nie dane osobiste.

## Możliwości

| Moduł | Obecna funkcja |
|---|---|
| Mail Intelligence | Odczyt tematów i nadawców z Gmail |
| Legal Monitor | Filtrowanie metadanych wiadomości urzędowych |
| Document Manager | Metadane plików Drive i dostępnych obiektów Notion |
| Smart Receipt | Wykrywanie faktur i paragonów po nazwach, nie OCR |
| Finance Watch | Ręczny rejestr rachunków i kwot |
| Price Hunter | Ręczna lista obserwowanych cen |
| Life Planner | Nadchodzące wydarzenia i planowane wpisy |
| Smart Kitchen | Ręczny rejestr zapasów i terminów |
| School Assistant | Wydarzenia szkolne i wpisy |
| Auto Guardian | Ręczne terminy samochodowe |
| Home Guardian | Ręczne obowiązki domowe |
| Job Hunter | Wyszukiwanie ofert w metadanych poczty i wpisy |
| Digital Security | Opcjonalne sprawdzanie odpowiedzi DomOS++ i WebControl |
| Backup Guardian | Wykrywanie metadanych kopii, bez weryfikacji kompletności |
| Cloud Hunter | Ręczny rejestr zasobów i prób OCI |
| Business Intelligence | Lista repozytoriów GitHub i opcjonalny status WebControl |
| Medicine Assistant | Ręczny rejestr apteczki i terminów |
| Parcel Tracker | Metadane wiadomości o dostawach i wpisy |
| Personal Memory | Wyszukiwarka zgromadzonych metadanych |
| Task Controller | Zadania, terminy, zamykanie i przywracanie wpisów |

## Instalacja

Wymagania: własne konto Cloudflare, Node.js 22+ i Git.

```bash
git clone https://github.com/lukaszst-cz/lifecontrol-plus-plus.git
cd lifecontrol-plus-plus
npm install --save-dev wrangler@4
npm test
npx wrangler login
npx wrangler deploy
npx wrangler secret put ADMIN_TOKEN
```

Wygeneruj unikalny klucz, np. poleceniem `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` i zachowaj go w menedżerze haseł. Otwórz adres Workera zwrócony przez Wrangler. Do czasu ustawienia klucza API pozostaje zamknięte. Jeśli nazwa Workera jest już zajęta, zmień ją w `wrangler.jsonc` przed wdrożeniem.

### Integracje

Ustaw sekrety poleceniem `npx wrangler secret put NAZWA`. Lokalnie użyj `.dev.vars.example` jako wzoru i zapisz rzeczywiste wartości w ignorowanym `.dev.vars`.

| Źródło | Sekrety i uprawnienia |
|---|---|
| Google | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN; własny OAuth offline z Gmail readonly, Drive metadata readonly, Calendar readonly |
| Notion | NOTION_TOKEN; integracja z prawem odczytu udostępnionych stron |
| GitHub | GITHUB_TOKEN; token tylko do odczytu wybranych repozytoriów |
| DomOS++ | Opcjonalny service binding DOMOS wskazujący na Worker z /healthz |
| WebControl | Opcjonalny service binding WEBCONTROL oraz WEBCONTROL_API_TOKEN do /api/domos/summary |

W Google OAuth nadaj zakresy `https://www.googleapis.com/auth/gmail.readonly`, `https://www.googleapis.com/auth/drive.metadata.readonly` i `https://www.googleapis.com/auth/calendar.readonly` tylko wtedy, gdy chcesz używać tych źródeł. Utworzenie aplikacji OAuth, konfiguracja ekranu zgody i uzyskanie refresh tokenu odbywa się w Google Cloud Console. Nie udostępniaj tokenów w GitHub.

Service bindings są opcjonalne i domyślnie wyłączone, aby każdy mógł wdrożyć system. Dodaj do konfiguracji własne nazwy usług, np. `"services": [{"binding":"DOMOS","service":"twoj-domos"},{"binding":"WEBCONTROL","service":"twoj-monitor"}]`. Usługi muszą należeć do tego samego konta i mieć zgodne endpointy.

## Jak działa

1. Cron uruchamia Workera co godzinę i rotuje siedem źródeł.
2. Konektor czyta ograniczoną liczbę rekordów przez API usługi.
3. Durable Object przechowuje ostatni udany zestaw i stan synchronizacji.
4. Reguły tekstowe przypisują rekordy do widoków tematycznych.
5. Operator może ręcznie synchronizować źródła, wyszukiwać wpisy, dodawać zadania oraz kończyć je.

Gmail: 8 najnowszych wiadomości z ostatnich 14 dni. Drive, Notion i GitHub: do 50 obiektów; Calendar: do 50 nadchodzących wydarzeń do 14 dni. Nie ma pobierania załączników ani treści poczty. Nieudana synchronizacja nie usuwa ostatniego poprawnego zestawu. Moduły oparte na wpisach ręcznych nie uruchamiają własnych crawlerów.

## Limity i koszty

Przy jednym operatorze i 24 wywołaniach harmonogramu na dobę projekt jest zaprojektowany pod darmowy plan Cloudflare. Zużycie zależy od innych Workerów na koncie, liczby ręcznych synchronizacji i rozmiaru danych. Aktualne limity sprawdź w [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) i [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/). AI nie jest włączone.

## Bezpieczeństwo i dalszy rozwój

Jeden właściciel, klucz Bearer, brak możliwości wysyłania wiadomości, płatności i zmian w zewnętrznych systemach. Przed przechowywaniem danych wrażliwych skonfiguruj Cloudflare Access, retencję i kopie zapasowe. Zobacz [SECURITY.md](SECURITY.md).

Na dalszym etapie: OAuth z panelu, OCR, analiza treści przez AI, alerty, automatyczny monitoring cen/OCI, eksport i kopie własnego magazynu, tryb wieloużytkownikowy oraz integracje z innymi aplikacjami. Funkcje te nie są jeszcze gotowe.

## English

LifeControl++ is an early self-hosted personal dashboard for Cloudflare Workers. It has twenty categorized views, a SQLite-backed Durable Object, an hourly rotating scheduler, manual personal records and read-only Google, Notion and GitHub connectors. DomOS++ and WebControl bindings are optional. No AI, OCR, email sending or automatic external actions yet. Clone, run `npm test`, deploy with Wrangler, and set your own strong `ADMIN_TOKEN`. Use dedicated read-only OAuth credentials and never commit secrets. MIT license.
