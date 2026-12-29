# Konfiguracja LifeControl++ 0.3

Wszystkie operacje opisane poniżej są opcjonalne. Domyślna konfiguracja nie wysyła powiadomień, kopii ani treści do AI i nie kontaktuje się z OCI lub przewoźnikiem. Publiczny kod nie zawiera danych kont.

Zapisuj sekrety w Cloudflare Workers, np. `npx wrangler secret put NAZWA`. Lokalnie stosuj ignorowany plik `.dev.vars`, na podstawie `.dev.vars.example`. Flagi można także ustawić jako zmienne środowiskowe. Nie wprowadzaj rzeczywistych wartości do repozytorium.

## 1. Powiadomienia i reguły

Włącz NOTIFICATIONS_ENABLED=1 dopiero po skonfigurowaniu co najmniej jednego kanału. Adresat jest ustalony przez administratora. Treść powiadomień jest ogólna: informuje o zdarzeniu, ale nie zawiera nazw dokumentów, danych przesyłek ani treści poczty.

| Kanał | Zmienne | Konfiguracja |
|---|---|---|
| Telegram | TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID | Własny bot utworzony przez BotFather, prywatny numeryczny identyfikator czatu, rozpoczęta rozmowa z botem |
| E-mail | BREVO_API_KEY, NOTIFY_EMAIL_FROM, NOTIFY_EMAIL_TO | Własny klucz Brevo, zweryfikowany nadawca, stały adres odbiorcy |
| Push | NTFY_TOPIC, NTFY_TOKEN | Chroniony temat ntfy.sh i token uprawniony do publikacji, subskrypcja tematu na telefonie w aplikacji ntfy |

W panelu **Automatyzacje** skonfiguruj regułę, wybierając warunek (alert, przesyłka gotowa, dostępność OCI, słowo w tytule rekordu) i działanie (zadanie lub kanał powiadomień). Zatwierdź zgodę dla kanałów zewnętrznych. Uruchom próbę ręcznie lub poczekaj na cron.

Maksymalnie 20 reguł, 3 dopasowane działania na uruchomienie, 6 prób wysyłki łącznie na dobę UTC. System przechowuje do 1000 identyfikatorów wykonanych dopasowań. Zdarzenie z takim samym identyfikatorem nie wyzwala ponownie działania, dopóki identyfikator nie zostanie wyparty. Niepewnego wyniku wysyłki nie ponawia automatycznie. Wysyłka nie oznacza potwierdzenia doręczenia do telefonu lub skrzynki.

Dokumentacja: [Telegram](https://core.telegram.org/bots/api#sendmessage), [Brevo](https://developers.brevo.com/reference/send-transac-email), [ntfy](https://docs.ntfy.sh/publish/). Push jest dostarczany przez ntfy, nie przez natywne przeglądarkowe Web Push.

## 2. Przesyłki

Ustaw PARCELS_ENABLED=1, dodaj w panelu numer przesyłki InPost lub DHL i potwierdź przekazanie numeru przewoźnikowi. DHL wymaga dodatkowego DHL_API_KEY uzyskanego w portalu DHL. Nie dodawaj cudzych numerów bez uprawnienia. Limit 8 obserwacji, zapytania przez [InPost ShipX Tracking](https://dokumentacja-inpost.atlassian.net/wiki/spaces/PL/pages/11731050/1.7.3%2BTracking%2Bprzesy%2Bki) lub [DHL Shipment Tracking](https://developer.dhl.com/api-reference/shipment-tracking). Z odpowiedzi zapisywany jest status, bez adresu, danych odbiorcy lub szczegółowej trasy. Alert gotowości do odbioru obsługuje status InPost. Możesz usunąć obserwację. Ta wersja nie integruje jeszcze DPD ani Poczty Polskiej.

## 3. Oracle Cloud

Użyj oddzielnego użytkownika API i klucza RSA z minimalnymi uprawnieniami do CreateComputeCapacityReport w wybranym compartmencie. Nie nadawaj praw do uruchamiania instancji, rezerwacji, usuwania ani modyfikowania IAM. Z regionem musisz mieć aktywną subskrypcję. Raport nie tworzy ani nie rezerwuje serwera.

- OCI_ENABLED=1
- OCI_TENANCY, OCI_USER, OCI_FINGERPRINT: dane klucza API.
- OCI_PRIVATE_KEY: klucz PEM PKCS#8 (BEGIN PRIVATE KEY), przechowywany jako sekret. W razie potrzeby konwertuj RSA PKCS#1 lokalnie poleceniem `openssl pkcs8 -topk8 -nocrypt -in private.pem -out pkcs8.pem`. Zabezpiecz oba pliki.
- OCI_TARGETS_JSON: maksymalnie sześć konfiguracji. Użyj dokładnej nazwy availability domain i OCID compartmentu z OCI; nie zgaduj.

```json
[{"region":"eu-frankfurt-1","ad":"EXAMPLE:EU-FRANKFURT-1-AD-1","compartment":"ocid1.compartment.oc1..EXAMPLE","shape":"VM.Standard.A1.Flex","ocpus":2,"memory":12}]
```

Obsługiwane typy: VM.Standard.A1.Flex (1–4 OCPU, 1–24 GB) i VM.Standard.E2.1.Micro. Wynik AVAILABLE z dodatnią dostępną liczbą jest sygnałem do weryfikacji w Oracle, nie gwarancją uzyskania instancji ani darmowego przydziału. OCI jest sprawdzane co godzinę po włączeniu. Opcjonalnie dodaj drugi wpis cron `0,30,45 * * * *` obok `15 * * * *` w wrangler.jsonc, aby sprawdzać OCI co 15 minut; zwiększa to liczbę wywołań o 72 na dobę. Nie zmieniaj planu Oracle ani Cloudflare bez świadomej decyzji.

Dokumentacja: [podpis API](https://docs.oracle.com/en-us/iaas/Content/API/Concepts/signingrequests.htm), [Capacity Report](https://docs.oracle.com/en-us/iaas/tools/python/latest/api/core/models/oci.core.models.CreateComputeCapacityReportDetails.html).

## 4. Szyfrowane kopie

Ustaw BACKUPS_ENABLED=1 oraz BACKUP_KEY (losowy sekret minimum 32 znaki; zalecane 64 losowe znaki hex). Zachowaj klucz w niezależnym menedżerze haseł. Kopia zawiera wpisy lokalne, aktualne odczyty, archiwum, reguły, obserwowane przesyłki, raporty i wyniki analiz, nie zawiera kluczy ani tokenów. Plik jest szyfrowany AES-GCM przed wysłaniem. Limit jawnego JSON to 3 MB.

- Drive: BACKUP_DRIVE_REFRESH_TOKEN, osobny refresh token OAuth z zakresem `https://www.googleapis.com/auth/drive.file`; GOOGLE_CLIENT_ID oraz GOOGLE_CLIENT_SECRET. Opcjonalny BACKUP_DRIVE_FOLDER_ID musi wskazywać folder dostępny dla tej aplikacji.
- Notion: BACKUP_NOTION_TOKEN i BACKUP_NOTION_PAGE_ID. Utwórz oddzielną integrację z prawem Insert content i udostępnij wyłącznie dedykowaną stronę kopii.

Cron wykonuje próbę kopii do Drive o 02:15 UTC i Notion o 03:15 UTC. Ręczna próba jest dostępna w Automatyzacjach. Jedna próba na cel na dobę, bez automatycznych ponowień i usuwania starszych plików. Wynik uploaded oznacza potwierdzenie API, nie test przywrócenia. Operator kontroluje wykorzystanie pamięci w obu usługach.

Odszyfruj pobrany plik lokalnie (ustaw BACKUP_KEY jako zmienną środowiskową, nie wpisuj go w historii poleceń):

```bash
node decrypt-backup.mjs lifecontrol-YYYY-MM-DD.encrypted.json recovered.json
```

Skrypt nie nadpisze istniejącego pliku. Z odzyskanego JSON można importować tablicę records (maks. 250 wpisów na import); w razie większej kopii podziel ją na mniejsze pliki. Pozostałe dane są zachowane jako archiwum do odczytu, ta wersja nie przywraca automatycznie całego magazynu ani tokenów.

Dokumentacja: [Drive upload](https://developers.google.com/workspace/drive/api/guides/manage-uploads), [Notion file upload](https://developers.notion.com/guides/data-apis/uploading-small-files).

## 5. Automatyczna analiza poczty i dokumentów

Domyślnie wyłączona. Operator musi rozumieć, że ta funkcja przesyła ograniczoną treść pasujących dokumentów do Workers AI. Nie włączaj jej dla danych wrażliwych bez sprawdzenia warunków dostawcy.

1. Skonfiguruj binding AI zgodnie z README oraz AI_ENABLED=1.
2. Uzyskaj osobny GOOGLE_CONTENT_REFRESH_TOKEN z zakresem Gmail readonly i/lub Drive readonly, w zależności od wybranych źródeł. Token metadanych i token kopii zapisują się oddzielnie.
3. Ustaw AUTO_AI_KEYWORDS jako ograniczoną listę tytułów, np. `newsletter,oferta pracy`, i dopiero potem AUTO_AI_ENABLED=1.
4. System analizuje jeden pasujący tekst przy uruchomieniu, najwyżej 2 próby automatyczne na dobę, w ramach wspólnego limitu 5 prób AI. Cron: 04:15 i 16:15 UTC. Odczytywane są fragmenty plain text wiadomości Gmail oraz Google Docs, do 5500 znaków. Nie pobiera załączników, PDF ani obrazów automatycznie.
5. Podsumowania (do 50) pozostają w prywatnym panelu do ręcznego sprawdzenia; system nie wykonuje poleceń z dokumentów, nie wysyła odpowiedzi ani nie modyfikuje źródła.

## 6. DomOS++, Aktywnik++ i WebControl

Opcjonalne service bindings na tym samym koncie Cloudflare, np.:

```json
{"services":[{"binding":"DOMOS","service":"twoj-domos"},{"binding":"AKTYWNIK","service":"twoj-aktywnik"},{"binding":"WEBCONTROL","service":"twoj-webcontrol"}]}
```

DomOS++ i Aktywnik++ wymagają `GET /healthz` zwracającego `{"ok":true,"version":"..."}`. WebControl wymaga istniejącego kompatybilnego `GET /api/domos/summary` oraz WEBCONTROL_API_TOKEN. Jeżeli własne DomOS lub Aktywnik rozwija się o eksport metadanych, można dodatkowo implementować `GET /api/lifecontrol/summary`, autoryzowany dedykowanym DOMOS_SUMMARY_TOKEN lub AKTYWNIK_SUMMARY_TOKEN. Nie udostępniaj tego endpointu bez autoryzacji.

```json
{"records":[{"id":"local-id","title":"Przegląd zapasu","category":"kitchen","detail":"Opcjonalna notatka","due":"2027-01-15T10:00:00Z","done":false}]}
```

Limit 20 wpisów na aplikację. Dozwolone kategorie: kitchen, medicine, car, home, finance, school, planner, tasks. Bez kompatybilnego endpointu podłącz wyłącznie healthz. Kod LifeControl nie zmienia tych aplikacji, nie współdzieli ich baz i nie gwarantuje zgodności istniejących wdrożeń.

## 7. Zużycie Cloudflare

Panel Zużycie pokazuje lokalne liczniki prób wywołań przez adaptery, wejść do prywatnego DO, harmonogramu, AI, powiadomień i kopii. Nie obejmują całego ruchu, wszystkich wewnętrznych wywołań, CPU, rozmiaru magazynu ani neuronów.

Opcjonalnie skonfiguruj CF_ACCOUNT_ID i CF_ANALYTICS_TOKEN z uprawnieniem Analytics Read wyłącznie do wybranego konta. Panel może wtedy pobrać agregaty Workers Analytics GraphQL dla aktualnej doby UTC (cron 18:15 UTC lub ręcznie). Porównanie z 100 000 żądań/dobę to orientacyjny wskaźnik, nie rozliczenie. Oficjalne limity sprawdzaj w [Workers](https://developers.cloudflare.com/workers/platform/limits/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) i [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/). Inne usługi mają własne limity i cenniki. Nie ma gwarancji bezpłatności przy aktywowaniu wszystkich integracji.

## Status testów

Testy lokalne i CI korzystają z kontrolowanych atrap API, nie wysyłają powiadomień, nie tworzą instancji OCI i nie wgrywają danych na zewnętrzne konta. Przed produkcją przeprowadź osobną próbę każdego skonfigurowanego kanału oraz test odzyskania kopii.
