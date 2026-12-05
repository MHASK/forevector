---
title: Prywatność
description: Co Onnich wysyła przez sieć, do kogo i kiedy.
---

# Prywatność

- Twoje projekty, nazwy plików, nazwy warstw, teksty, prompty i klucze zostają na Twoim urządzeniu, chyba że sam zapiszesz je na serwerze, udostępnisz albo zsynchronizujesz.
- Onnich nie wysyła statystyk użycia, codziennego pingu, raportów o błędach ani opinii.
- Aplikacja łączy się z serwerem zespołu, na którym się logujesz, z osobami, z którymi edytujesz plik, a w aplikacji desktopowej z GitHubem, aby sprawdzać aktualizacje. Wszystko inne dzieje się tylko wtedy, gdy używasz funkcji, która tego potrzebuje; są wymienione poniżej.

## Brak telemetrii

Kompilacje Onnicha nie wysyłają nic o tym, jak używasz aplikacji. Kod, który mógłby wysyłać ping, zdarzenia użycia lub raporty, jest wyłączany podczas budowania aplikacji, niezależnie od konfiguracji kompilacji ([`src/app/telemetry/config.ts`](https://github.com/MHASK/forevector/blob/main/src/app/telemetry/config.ts)).

**Pomoc → Zgłoś problem…** otwiera w przeglądarce nowe zgłoszenie na GitHubie z wypełnioną wersją i platformą aplikacji. Nic nie zostaje wysłane, dopóki sam go tam nie wyślesz.

## Twój serwer zespołu

Gdy logujesz się na serwerze zespołu, aplikacja łączy się z tym serwerem: aby Cię zalogować, wyświetlić Twoje projekty i pliki, zapisywać i otwierać tam pliki oraz połączyć osoby, które razem edytują plik. Pliki, które tam zapisujesz, są wysyłane do magazynu wskazanego przez ten serwer. To, co serwer przechowuje, zależy od tego, kto nim zarządza.

## Wspólna edycja

W pokoju na żywo zmiany przechodzą bezpośrednio między osobami w nim obecnymi. Pokój znajduje uczestników przez Twój serwer zespołu albo przez serwer sygnalizacyjny wpisany w **Ustawienia → Ogólne**; gdy bezpośrednie połączenie nie jest możliwe, ruch przenosi przekaźnik TURN z tego samego miejsca. Publiczne brokery sygnalizacyjne i przekaźniki są używane tylko wtedy, gdy je tam włączysz. Jeśli nic z tego nie jest skonfigurowane, pokój w ogóle się nie łączy.

## Aktualizacje

Aplikacja desktopowa sprawdza dostępność nowszej wersji krótko po uruchomieniu oraz gdy wybierzesz **Pomoc → Sprawdź aktualizacje…**. Odczytuje `latest.json` najnowszej wersji z repozytorium Onnicha na GitHubie i stamtąd pobiera aktualizację, jeśli ją zainstalujesz. Sprawdzanie przy uruchomieniu wyłączysz w **Ustawienia → Ogólne**.

## Funkcje korzystające z sieci

Łączą się tylko wtedy, gdy ich używasz, i tylko z podaną usługą.

| Funkcja | Z czym się łączy |
| --- | --- |
| Czcionki | Google Fonts i Fontsource, a po włączeniu także Bunny Fonts i Fontshare, po czcionkę używaną przez dokument, której nie ma na urządzeniu, a w aplikacji webowej po listę oferowanych rodzin; wyłączysz je w **Ustawienia → Czcionki** |
| Czat AI i narzędzia do obrazów | Skonfigurowany przez Ciebie dostawca, z Twoim własnym kluczem, albo usługa AI wskazana przez Twój serwer zespołu; lista modeli i ich limity pochodzą z models.dev |
| Ikony | Iconify API, gdy Ty lub agent AI wyszukujecie albo wstawiacie ikony, oraz jsDelivr i Google Fonts dla Material Symbols |
| Ikony w importowanym HTML | jsDelivr po indeks ikon i Iconify API po ikony, z którymi porównywany jest wbudowany SVG, według nazwy (SVG nigdy nie jest wysyłany), gdy importujesz lub wklejasz HTML; wyłączysz to w **Ustawienia → Edytor** albo opcją `--no-icon-names` dla `onnich import` |
| Otwórz z adresu URL | Otwierany adres oraz arkusze stylów, czcionki i obrazy, do których odwołuje się jego strona, pobierane z Twojego urządzenia |
| Zdjęcia stockowe | Unsplash lub Pexels, z Twoim własnym kluczem, gdy w nich wyszukujesz lub wstawiasz jedno z ich zdjęć |
| Przechowywanie w chmurze | Skonfigurowany przez Ciebie dostawca przechowywania |

Onnich jest open source, więc każdy z tych punktów można sprawdzić w [jej repozytorium](https://github.com/MHASK/forevector).
