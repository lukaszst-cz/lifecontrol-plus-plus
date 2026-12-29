# LifeControl++

Prywatne centrum zarządzania codziennością, które stawiasz samodzielnie na Cloudflare Workers.

[Strona projektu](https://lukaszst-cz.github.io/lifecontrol-plus-plus/) · [Instalacja](#instalacja) · [MIT](LICENSE)

LifeControl++ 0.2.0 zawiera 20 modułów, 9 źródeł odczytu, prywatny panel, harmonogram, historię, alerty i raporty. Publiczny jest kod, nie dane osobiste.

## Możliwości

| Moduł | Obecna funkcja |
|---|---|
| Mail Intelligence | Odczyt tematów i nadawców z Gmail |
| Legal Monitor | Filtrowanie metadanych wiadomości urzędowych |
| Document Manager | Metadane plików Drive i dostępnych obiektów Notion |
| Smart Receipt | Wykrywanie faktur i paragonów po nazwach; opcjonalny ręczny odczyt obrazu przez AI |
| Finance Watch | Ręczny rejestr rachunków i kwot |
| Price Hunter | Ręczna lista i monitorowanie cen z dostarczonych API JSON |
| Life Planner | Nadchodzące wydarzenia i planowane wpisy |
| Smart Kitchen | Ręczny rejestr zapasów i terminów |
| School Assistant | Wydarzenia szkolne i wpisy |
| Auto Guardian | Ręczne terminy samochodowe |
| Home Guardian | Ręczne obowiązki domowe |
| Job Hunter | Wyszukiwanie ofert w metadanych poczty i wpisy |
| Digital Security | Opcjonalne sprawdzanie odpowiedzi DomOS++ i WebControl |
| Backup Guardian | Wykrywanie metadanych kopii, bez weryfikacji kompletności |
| Cloud Hunter | Ręczny rejestr zasobów i monitoring dostępności endpointów HTTPS |
| Business Intelligence | Lista repozytoriów GitHub i opcjonalny status WebControl |
| Medicine Assistant | Ręczny rejestr apteczki i terminów |
| Parcel Tracker | Metadane wiadomości o dostawach i wpisy |
| Personal Memory | Wyszukiwarka zgromadzonych metadanych |
| Task Controller | Zadania, priorytety, cykle, edycja, zamykanie i przywracanie wpisów |

### Nowości w 0.2.0

- Centrum alertów z terminami, przekroczeniami progów cenowych i błędami integracji.
- Raport bieżący, 31 dziennych zestawień i podsumowanie kwot wpisanych ręcznie.
- Historia synchronizacji (50 prób na źródło), archiwum ostatnich 150 odczytanych rekordów na źródło, dodatkowo ograniczone rozmiarem.
- Ręczne kopie JSON i CSV; import JSON z podglądem, walidacją i odrzucaniem duplikatów (250 wpisów na import, limit 1000 wpisów). Kopia dotyczy wpisów ręcznych, nie połączeń ani danych innych usług.
- Google OAuth z panelu, z wyborem zakresów i szyfrowaniem tokenu.
- Opcjonalna analiza tekstu i obrazu przez Workers AI. Wyniki wymagają ręcznej weryfikacji.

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

1. Cron uruchamia Workera co godzinę i rotuje dziewięć źródeł (każde średnio raz na dziewięć godzin).
2. Konektor czyta ograniczoną liczbę rekordów przez API usługi.
3. Durable Object przechowuje ostatni udany zestaw, ograniczoną historię synchronizacji, archiwum i raporty dzienne.
4. Reguły tekstowe przypisują rekordy do widoków tematycznych.
5. Operator może ręcznie synchronizować źródła, wyszukiwać wpisy, dodawać zadania oraz kończyć je.

Gmail: 8 najnowszych wiadomości z ostatnich 14 dni. Drive, Notion i GitHub: do 50 obiektów; Calendar: do 50 nadchodzących wydarzeń do 14 dni. Nie ma pobierania załączników ani treści poczty. Nieudana synchronizacja nie usuwa ostatniego poprawnego zestawu. Moduły oparte na wpisach ręcznych nie uruchamiają własnych crawlerów.

### OAuth Google z panelu

W Google Cloud Console skonfiguruj aplikację OAuth typu Web application i dokładny adres przekierowania `https://TWOJ-WORKER.workers.dev/oauth/google/callback`. Włącz odpowiednie API. Ustaw sekrety GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_OAUTH_REDIRECT_URI oraz losowy OAUTH_ENCRYPTION_KEY (minimum 32 znaki). Nie zmieniaj klucza po połączeniu bez ponownego logowania. W panelu wybierz źródła, otwórz link Google i potwierdź zgodę. Po powrocie odśwież panel. Przy aplikacji OAuth w trybie testowym tokeny mogą wygasać. Usunięcie lokalnego tokenu nie odwołuje uprawnień Google; odwołaj je również na koncie Google. Opcjonalny statyczny GOOGLE_REFRESH_TOKEN jest niezależny.

### Monitorowanie

Wyłącznie administrator konfiguruje publiczne adresy HTTPS w sekretach:

```json
[{"id":"product1","title":"Obserwowany produkt","url":"https://example.com/price.json","target":199}]
```

W PRICE_FEEDS_JSON użyj API, które faktycznie zwraca `{"price":189.99,"currency":"PLN"}`. Nie jest to scraper sklepów. HEALTH_TARGETS_JSON ma podobną strukturę bez pola target; zwracanie statusu 2xx oznacza dostępność HTTP, nie audyt bezpieczeństwa. Maksymalnie 8 adresów na źródło; przekierowania są wyłączone. Przykładowe adresy należy zastąpić własnymi.

### Opcjonalne Workers AI

Domyślnie wyłączone. Aby włączyć, dodaj do wrangler.jsonc `"ai":{"binding":"AI"}`, ustaw AI_ENABLED=1 i opcjonalnie OCR_ENABLED=1 oraz AI_MODEL. Domyślny tekstowy model to `@cf/zai-org/glm-4.7-flash`; obrazowy `@cf/meta/llama-3.2-11b-vision-instruct` może wymagać wcześniejszej akceptacji warunków licencji Meta w Cloudflare. Sprawdź dostępność modeli i aktualne limity. Maksymalnie 5 prób łącznie na dobę UTC, po wyraźnej zgodzie operatora; tekst do 6000 znaków, obraz PNG/JPEG do 1 MB. Bez automatycznego przetwarzania poczty, zapisywania wyników i wykonywania działań. Zobacz [Workers AI](https://developers.cloudflare.com/workers-ai/).

## Limity i koszty

Przy jednym operatorze i 24 wywołaniach harmonogramu na dobę projekt jest zaprojektowany pod darmowy plan Cloudflare. Zużycie zależy od innych Workerów na koncie, liczby ręcznych synchronizacji i rozmiaru danych. Aktualne limity sprawdź w [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) i [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/). AI nie jest włączone.

## Bezpieczeństwo i dalszy rozwój

Jeden właściciel, klucz Bearer, brak możliwości wysyłania wiadomości, płatności i zmian w zewnętrznych systemach. Przed przechowywaniem danych wrażliwych skonfiguruj Cloudflare Access, retencję i kopie zapasowe. Zobacz [SECURITY.md](SECURITY.md).

Na dalszym etapie: powiadomienia zewnętrzne, pełne kopie zasobów, bezpośrednia integracja OCI i przewoźników, automatyczny odczyt dokumentów oraz tryb wieloużytkownikowy. Obecne alerty są widoczne w panelu. OAuth i AI wymagają własnej konfiguracji oraz testu z rzeczywistym kontem przed produkcją.

## English

LifeControl++ is a self-hosted personal dashboard for Cloudflare Workers. Version 0.2 adds recurring tasks, alerts, daily reports, history, archive, manual JSON/CSV export and JSON import, configurable price and HTTPS monitors, Google OAuth, and opt-in Workers AI text/image analysis. It has twenty categorized views and nine sources. No email sending or automatic external actions. Clone, run `npm test`, deploy with Wrangler, and set your own strong `ADMIN_TOKEN`. Use dedicated read-only OAuth credentials and never commit secrets. MIT license.
