# Staubwerk

[![Jetzt spielen](docs/jetzt-spielen.svg)](https://floriandotorg.github.io/staubwerk/)

Auf Selene-1 landest du mit einem Besen und einem Auftrag. Befreie den ganzen Mond vom Staub. Jeder gefegte Quadratmeter schafft Bauplatz, und aus dem Staub stellst du Ziegel, Eisen, Glas und Sauerstoff her.

Staubwerk ist ein deutschsprachiges Aufbauspiel für den Desktop-Browser. Über sieben Zeitalter entwickelst du deine erste Kehrstation zu einer automatisierten Mondkolonie mit Förderbändern, Rohrnetzen, Forschung und Handel.

![Beispielkolonie auf Selene-1 mit Kehrdrohnen, Staubsieben und Förderbändern rund um das Landemodul](docs/staubwerk.png)

## Die erste Produktionslinie

1. Drücke **B** und fege mit gedrückter linker Maustaste eine Fläche neben dem Landemodul frei.
2. Baue unter **2** eine Kehrstation und unter **4** ein Staubsieb.
3. Ziehe unter **1** ein Förderband von der Kehrstation zum Sieb. Das erste und das letzte Bandfeld müssen gerade an das jeweilige Gebäude anschließen.
4. Stelle ein Lagerdepot direkt neben das Sieb. Es nimmt alle Produkte auf, damit sich am Ausgang nichts staut.

Die Missionen oben links führen dich weiter. Im Kodex findest du Rezepte und im Produktionsplaner den Bedarf an Maschinen und Rohstoffen.

| Taste | Aktion |
| --- | --- |
| WASD, Pfeiltasten oder rechte Maustaste ziehen | Karte verschieben |
| Mausrad | Zoomen |
| 1 bis 8 | Baukategorie wählen |
| R / Q / X | Drehen, Gebäude kopieren, abreißen |
| Esc oder Rechtsklick | Werkzeug ablegen oder Fenster schließen |
| Leertaste | Pause |
| F / I / C | Forschung, Lager, Kodex |
| H | Menü und vollständige Steuerung |
| Strg+S oder ⌘+S | Speichern |

## Spielstand

Das Spiel speichert alle drei Minuten automatisch in der IndexedDB des Browsers. Wähle im Hauptmenü **Kolonie fortsetzen**, um weiterzuspielen.

**Bleib beim selben Browserprofil und derselben Adresse.** Protokoll, Hostname und Port bestimmen den Speicherbereich. Eine Kolonie auf `localhost:5850` bleibt dort erhalten, wenn du das Spiel auf GitHub Pages öffnest. Sie wird nicht auf die neue Domain übertragen. Das Löschen der Websitedaten entfernt auch den Spielstand.

## Lokal starten

Für die Entwicklung brauchst du Node.js und pnpm. Die CI verwendet Node.js 24. Die pnpm-Version ist in [package.json](package.json) festgelegt.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Öffne [localhost:5850](http://localhost:5850/). Bei einem belegten Port bricht der Start ab, damit du nicht versehentlich in einem anderen Speicherbereich landest.

| Befehl | Ergebnis |
| --- | --- |
| `pnpm test` | Führt die Tests mit Vitest aus |
| `pnpm typecheck` | Prüft TypeScript ohne Ausgabe von Dateien |
| `pnpm build` | Prüft die Typen und erstellt die statische Website in `dist/` |
| `pnpm preview` | Startet eine lokale Vorschau des letzten Builds |

## Auf GitHub Pages veröffentlichen

1. Wähle im GitHub-Repository unter **Settings → Pages → Build and deployment → Source** die Option **GitHub Actions**.
2. Pushe die Projektdateien einschließlich `.github/workflows/`, `public/` und `pnpm-lock.yaml` auf den Standardbranch. Liegen die Dateien bereits dort, wähle **Actions → GitHub Pages → Run workflow** und den Standardbranch.
3. Öffne nach dem erfolgreichen Deployment [Staubwerk auf GitHub Pages](https://floriandotorg.github.io/staubwerk/).

[Tests und Build](.github/workflows/ci.yml) prüft Pull Requests und wird beim Push von [GitHub Pages](.github/workflows/pages.yml) aufgerufen. Nur erfolgreiche Builds des Standardbranches werden veröffentlicht. Der Workflow übernimmt den Branchnamen aus GitHub und verwendet das automatisch bereitgestellte Token. Ein persönlicher Token ist nicht erforderlich.

Die [relativen Asset-Pfade von Vite](https://vite.dev/guide/build.html#relative-base) funktionieren auch unter einem Repository-Unterpfad. Die Veröffentlichung umfasst nur den Inhalt von `dist/`. Weitere Hinweise stehen in der [Anleitung zu GitHub Pages mit Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Projektstruktur

| Pfad | Inhalt |
| --- | --- |
| [src/data](src/data) | Waren, Symbole, Gebäude, Rezepte und Forschung |
| [src/sim](src/sim) | Mondgenerierung, Produktion, Logistik und Kolonie |
| [src/render](src/render) | Karte, Gebäude und Items auf dem Canvas |
| [src/ui](src/ui) | Eingabe, Menüs und Spieloberfläche |
| [src/save.ts](src/save.ts) | Lokale Spielstände |
| [tests](tests) | Tests für Simulation, Spieldaten und Darstellung |

Die Musik [Sonnenaufgang am Kraterrand](public/sonnenaufgang.mp3) und die Schriften werden mit dem Spiel ausgeliefert. Für [Barlow](public/licenses/barlow.txt) und [Barlow Condensed](public/licenses/barlow-condensed.txt) gilt die SIL Open Font License 1.1.
