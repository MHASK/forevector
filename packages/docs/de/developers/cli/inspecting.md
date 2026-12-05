---
title: Dateien untersuchen
description: Dokumentbaum, Objekte, Seiten und Variablen über die CLI lesen.
---

# Dateien untersuchen

Die CLI liest `.fig`-Dateien, ohne den Editor zu öffnen. Läuft die Desktop-App, kann der Dateiname entfallen; die CLI verwendet dann RPC für das geöffnete Dokument.

::: tip Installation

```sh
npm install -g @onnich/cli
# oder
bun add -g @onnich/cli
```

:::

## Dokumentinformationen

```sh
onnich info design.fig
```

Zeigt Seiten, Objektanzahl, verwendete Schriften und Dateigröße.

## Dokumentbaum und Suche

```sh
onnich tree design.fig
onnich find design.fig --type TEXT
onnich find design.fig --name "Button"
```

## XPath-Abfragen

```sh
onnich query design.fig "//FRAME"
onnich query design.fig "//TEXT[@fontSize >= 24]"
onnich query design.fig "//*[@visible = false]"
```

Attributnamen wie `fontSize`, `layoutMode` und `strokeWeight` entsprechen der API und bleiben unverändert.

## Objekte, Seiten und Variablen

```sh
onnich node design.fig --id 1:23
onnich pages design.fig
onnich variables design.fig
```

## Geöffnetes Dokument

```sh
onnich documents list
onnich tree --document-id tab-123 --page-id 0:1
```

Für automatisierte Abläufe zuerst `onnich documents list --json` aufrufen und anschließend `--document-id` und `--page-id` ausdrücklich übergeben. Dokumente öffnen, speichern, wechseln und schließen, Rückgängig machen, Einstellungen ändern und beliebige Editor-Werkzeuge aufrufen: siehe [Controlling the App](/developers/cli/app-control).

## Qualitätsprüfung

```sh
onnich lint design.fig
onnich lint design.pen --preset strict
onnich lint design.fig --rule color-contrast
onnich lint design.fig --fix -o fixed.fig
```

Alle Befehle unterstützen `--json`; jede Meldung enthält ihre `fix`- und `suggestions`-Angaben als Daten. `--fix` wendet die sicheren Korrekturen an – Farben werden an die passende Farbvariable gebunden und die Geometrie auf ganze Pixel gerundet – und schreibt das Ergebnis in die mit `-o` angegebene `.fig`-Datei.
