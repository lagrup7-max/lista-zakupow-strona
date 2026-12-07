# Lista zakupów

Wspólna lista zakupów z telefonu. Każdy domownik dopisuje i odhacza pozycje, wszyscy widzą to samo.

Adres aplikacji: https://lagrup7-max.github.io/lista-zakupow-strona/

## Jak dołączyć (raz na telefon)

1. Otwórz adres aplikacji w przeglądarce.
2. Dodaj stronę do ekranu głównego.
   - iPhone: Udostępnij, „Dodaj do ekranu początkowego".
   - Android: menu przeglądarki, „Dodaj do ekranu głównego" (albo „Zainstaluj aplikację").
3. Otwórz aplikację z ikony „Zakupy". Ikona ma osobną pamięć, więc klucz wpisujesz właśnie tutaj.
4. Wklej klucz dostępu od właściciela listy i kliknij „Połącz". Widzisz „Połączono jako <twój login>".

Klucz dostajesz od właściciela listy osobno (nie jest w tym repozytorium i nie wysyłaj go dalej).

## Jak używać

| Chcesz | Zrób |
|---|---|
| Dopisać pozycję | wpisz nazwę, „Dodaj" (albo Enter) |
| Odhaczyć kupione | kliknij pole przy pozycji, ponowne kliknięcie cofa |
| Usunąć pozycję | ✕ przy pozycji, potwierdź |
| Usunąć wszystko, co kupione | „Wyczyść kupione", potwierdź |
| Zobaczyć zmiany innych | same pojawiają się po ok. 30 s i po powrocie do aplikacji; „Odśwież" robi to od razu |

Przy każdej pozycji widać, kto ją dopisał i kiedy.

## Bez internetu (w sklepie bez zasięgu)

Aplikacja pokazuje ostatnią pobraną listę z napisem „Bez połączenia". To tylko podgląd: dopisywanie, odhaczanie i usuwanie są wyłączone do powrotu sieci. Gdy zasięg wróci, napis znika sam.

## Gdy coś nie działa

- „Klucz wygasł": poproś właściciela o nowy klucz i wklej go w aplikacji z ikony.
- Stopka pokazuje numer wersji. Po aktualizacji aplikacji zamknij ją całkiem i otwórz ponownie.
- „Nie udało się zapisać, bo ktoś zmieniał listę w tej samej chwili": kliknij jeszcze raz.

## Dla właściciela

- Lista leży w prywatnym repozytorium `pilotaz-lista-zakupow`, w pliku `dane/lista.json`. Klucz musi mieć w tym repozytorium uprawnienie „Contents: Read and write".
- W tym publicznym repozytorium nigdy nie ma kluczy ani danych listy.
- Testy: `node tests/krok1.mjs` ... `node tests/krok7.mjs`, `node tests/krok9.mjs` i `node tests/wersja.mjs` (potrzebny Playwright).
- Zasada bezpieczeństwa: na koncie `lagrup7-max` nie publikuj innych stron GitHub Pages z cudzym kodem. Wszystkie strony Pages tego konta mają wspólny adres `lagrup7-max.github.io`, więc obca strona mogłaby odczytać klucz zapisany w przeglądarce.
- Wydania mają znaczniki git (`v1.0` itd.). Powrót do poprzedniej wersji opisuje `docs/UTRZYMANIE.md` w repozytorium danych.
