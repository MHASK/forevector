---
title: Datenschutz
description: Was Onnich über das Netzwerk sendet, an wen und wann.
---

# Datenschutz

- Deine Designs, Dateinamen, Ebenennamen, Texte, Prompts und Schlüssel bleiben auf deinem Gerät, solange du sie nicht selbst auf einem Server speicherst, teilst oder synchronisierst.
- Onnich sendet keine Nutzungsstatistiken, keinen täglichen Ping, keine Fehlerberichte und kein Feedback.
- Die App spricht mit dem Team-Server, bei dem du angemeldet bist, mit den Personen, mit denen du eine Datei bearbeitest, und in der Desktop-App mit GitHub, um nach Updates zu suchen. Alles andere geschieht nur, wenn du die Funktion verwendest, die es braucht; sie sind unten aufgeführt.

## Keine Telemetrie

Onnichs Builds senden nichts darüber, wie du die App verwendest. Der Code, der einen Ping, Nutzungsereignisse oder Berichte senden könnte, wird beim Erstellen der App abgeschaltet, egal wie der Build konfiguriert ist ([`src/app/telemetry/config.ts`](https://github.com/MHASK/forevector/blob/main/src/app/telemetry/config.ts)).

**Hilfe → Problem melden…** öffnet in deinem Browser ein neues Issue auf GitHub, in dem Version und Plattform der App schon eingetragen sind. Gesendet wird erst, wenn du es dort selbst abschickst.

## Dein Team-Server

Wenn du dich bei einem Team-Server anmeldest, spricht die App mit diesem Server: um dich anzumelden, deine Projekte und Dateien aufzulisten, Dateien dort zu speichern und zu öffnen und die Personen zu verbinden, die eine Datei gemeinsam bearbeiten. Dateien, die du dort speicherst, werden in den Speicher hochgeladen, den dieser Server angibt. Was der Server aufbewahrt, entscheidet, wer ihn betreibt.

## Gemeinsam bearbeiten

In einem Live-Raum gehen Änderungen direkt zwischen den Personen darin hin und her. Der Raum findet seine Teilnehmenden über deinen Team-Server oder über einen Signalisierungsserver, den du in **Einstellungen → Allgemein** einträgst; ist keine direkte Verbindung möglich, überträgt ein TURN-Relay von derselben Stelle den Verkehr. Öffentliche Signalisierungsbroker und Relays werden nur verwendet, wenn du sie dort einschaltest. Ist nichts davon eingerichtet, verbindet sich der Raum gar nicht.

## Updates

Die Desktop-App sucht kurz nach dem Start nach einer neueren Version und wenn du **Hilfe → Nach Updates suchen…** wählst. Sie liest die `latest.json` der neuesten Version aus Onnichs Repository auf GitHub und lädt das Update von dort, wenn du es installierst. Die Suche beim Start schaltest du in **Einstellungen → Allgemein** aus.

## Funktionen, die das Netzwerk nutzen

Diese verbinden sich nur, wenn du sie verwendest, und nur mit dem genannten Dienst.

| Funktion | Wohin die Verbindung geht |
| --- | --- |
| Schriften | Google Fonts und Fontsource sowie, wenn eingeschaltet, Bunny Fonts und Fontshare, für eine Schrift, die ein Dokument verwendet und die nicht installiert ist, und in der Web-App für die Liste der angebotenen Familien; ausschalten in **Einstellungen → Schriften** |
| KI-Chat und Bildwerkzeuge | Der Anbieter, den du einrichtest, mit deinem eigenen Schlüssel, oder der KI-Dienst, den dein Team-Server angibt; die Liste der Modelle und ihre Grenzen kommen von models.dev |
| Symbole | Die Iconify-API, wenn du oder ein KI-Agent Symbole sucht oder einfügt, sowie jsDelivr und Google Fonts für Material Symbols |
| Symbole in importiertem HTML | jsDelivr für einen Symbolindex und die Iconify-API für die Kandidaten, mit denen ein Inline-SVG verglichen wird, nach Namen (das SVG wird nie gesendet), wenn du HTML importierst oder einfügst; ausschalten in **Einstellungen → Editor** oder mit `--no-icon-names` für `onnich import` |
| Von URL öffnen | Die Adresse, die du öffnest, und die Stylesheets, Schriften und Bilder, auf die ihre Seite verweist, abgerufen von deinem Gerät |
| Stockfotos | Unsplash oder Pexels, mit deinem eigenen Schlüssel, wenn du dort suchst oder eines ihrer Fotos platzierst |
| Cloud-Speicher | Der Speicheranbieter, den du einrichtest |

Onnich ist Open Source, daher lässt sich jeder dieser Punkte in [seinem Repository](https://github.com/MHASK/forevector) nachprüfen.
