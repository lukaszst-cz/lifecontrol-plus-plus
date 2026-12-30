# LifeControl++ 0.4.0: lokalne centrum organizacji

Wersja 0.4 dodaje dwanaście modułów do wcześniejszych dwudziestu. Działają bez konfiguracji Gmaila, Notion, Slacka, AI, przewoźników ani innych dostawców. Sam Worker i jego prywatny Durable Object pozostają jedyną wymaganą infrastrukturą. Aplikacja jest nadal jednoosobowa: nie ma oddzielnych kont członków rodziny.

## 12 nowych modułów

| Moduł | Dane i działanie |
|---|---|
| Life Advisor | Lista otwartych wpisów według priorytetu, czasu do terminu i kategorii. Wynik oparty na regułach, nie na AI. |
| Subscription Guardian | Usługodawca, umowa, okres rozliczeń, kwota i termin wypowiedzenia. Szacunkowa suma miesięczna z opłat tygodniowych, miesięcznych i rocznych. |
| Deadline Guardian | Numer sprawy, instytucja, etap, data wysłania, ręcznie podany termin. Nie ustala terminów prawnych. |
| Family Manager | Osoba, rodzaj obowiązku, miejsce, termin; grupowanie otwartych spraw według osoby. |
| Decision Assistant | Warianty w tej samej grupie porównania, koszty, zalety, wady i oceny 1–5. Wynik: 2 × korzyść minus ocena kosztu i ryzyka. |
| Life Journal | Data wydarzenia, notatka i wynik decyzji. Oś czasu obejmuje również utworzenie, edycję i ukończenie wpisów. |
| Goal Manager | Cel, postęp procentowy, następny etap, kryterium ukończenia; powiązane zadania. |
| Smart Archive | Numer i data dokumentu, lokalizacja, tagi oraz wyszukiwanie i relacje. Nie przechowuje binarnych plików. |
| Project Guardian | Projekt, etap, postęp i powiązane zadania. Ręczny postęp ma pierwszeństwo, w pozostałych przypadkach podsumowanie jest liczone z ukończonych relacji. |
| Weekly Planner | Siedem kolejnych dni z terminami, planowany czas, zaległe terminy i następne kroki. |
| Warranty Guardian | Zakup, sprzedawca, dowód zakupu oraz wpisane przez użytkownika daty zwrotu i gwarancji. |
| Habit Tracker | Dzienny zapis wykonania, siedem dni historii w panelu, seria i liczba wykonanych dni. Można cofnąć oznaczenie i zapisać dzień w zakresie ostatniego roku w panelu lub przez API. |

## Obsługa panelu

1. Zaloguj się kluczem ADMIN_TOKEN. Po wdrożeniu ustaw dostęp tylko dla siebie.
2. Wybierz moduł, dodaj wpis i uzupełnij dodatkowe pola. Własne daty wpisuj zgodnie z dokumentami. Przypomnienia mają charakter organizacyjny.
3. Tagi oddziel przecinkami. Aby powiązać dwa wpisy, wyszukaj istniejący wpis w sekcji powiązań i dodaj go. Relacje są jednostronne, ale widok szczegółów pokazuje również wpisy odnoszące się do tego rekordu.
4. Globalna wyszukiwarka obejmuje tytuł, notatkę, pole formularza, tag, kategorię i tytuł powiązanego aktualnego rekordu. Opcjonalnie szuka również w archiwum pobranych metadanych. Nie wysyła zapytania do dostawców zewnętrznych.
5. Kalendarz oferuje dzień, tydzień od poniedziałku i miesiąc. Dodatkowe daty zwrotów, gwarancji, wypowiedzeń oraz wydarzeń są widoczne niezależnie od głównego terminu. Godziny w formularzu i tekstowe wyświetlenie czasu korzystają ze strefy urządzenia; grupowanie dni kalendarza korzysta ze strefy ustawionej w aplikacji (domyślnie Europe/Warsaw).
6. W ustawieniach wybierz motyw, ułóż kolejność widżetów, ukryj niewykorzystywane widżety i przypnij do 12 modułów. Menu integracji jest domyślnie ukryte. Możesz je przywrócić w ustawieniach.
7. Centrum raportów przedstawia rzeczywiste statystyki zapisanych rekordów, nawyków, opłat i ukończonych wpisów. Nie wylicza wartości inwestycji ani nie pobiera historii bankowej.

## Własne formularze

Kreator pozwala dodać do 12 własnych modułów z maksymalnie 10 polami każdy. Obsługiwane typy: tekst, liczba, data, tak/nie oraz lista wyboru. Pole może być wymagane. Własny moduł pojawia się w katalogu, formularzu dodawania wpisu i wyszukiwarce.

Można zmieniać etykietę lub dodawać pola. Aby chronić istniejące rekordy, nie można usuwać pól, zmieniać ich typu ani usuwać wcześniej zdefiniowanych opcji wyboru. Dodatkowy moduł nie oznacza osobnego Workera.

## Kreator automatyzacji bez programowania

W Automatyzacjach wybierz warunek **Tag lokalnego wpisu**, następnie wpisz tag (co najmniej 3 znaki) i działanie **Utwórz zadanie**. Reguła zadziała podczas godzinowego harmonogramu lub ręcznego uruchomienia. Nie wymaga żadnego klucza zewnętrznego. Działa również warunek alertu, np. zbliżającego się terminu zapisanej gwarancji. Reguły mają deduplikację i ograniczenie liczby działań, opisane w CONFIGURATION.md.

## PWA, prywatność i kopie

Instalacja na ekranie głównym jest dostępna po otwarciu aplikacji z HTTPS w kompatybilnej przeglądarce. Na Androidzie użyj przycisku instalacji aplikacji albo menu przeglądarki. Na iOS użyj Safari i polecenia Dodaj do ekranu początkowego. Manifest i ikony są częścią Workera. Service worker przechowuje wyłącznie publiczną powłokę, nie prywatne odpowiedzi API ani klucz logowania. Bez internetu można otworzyć powłokę, ale odczyt i zapis prywatnych danych wymagają połączenia.

Eksport JSON zawiera wpisy lokalne wraz z tagami, powiązaniami, wartościami pól, nawykami i definicjami własnych formularzy. Import w porcjach do 250 rekordów sprawdza duplikaty oraz zgodność schematu, przekłada powiązania między wpisami importowanymi w tej samej partii i zgłasza nierozwiązane relacje; brakujące relacje są pomijane. Eksport CSV jest do analizy w arkuszu, nie do pełnego odtworzenia. Eksport JSON nie obejmuje tokenów, historii automatyzacji, preferencji pulpitu ani całego magazynu. Opcjonalne szyfrowane kopie zewnętrzne zawierają także ustawienia i oś czasu.

Limity: 1000 wpisów lokalnych, do 12 tagów i 8 powiązań na wpis, 12 własnych modułów, 300 ostatnich zdarzeń zapisu/edycji/ukończenia, 366 dat wykonania nawyku. Dzienny plan bez dodatkowych integracji nie wymaga wywołań AI. Ostateczne zużycie limitów Cloudflare należy sprawdzić po wdrożeniu.
