# Stundennachweis („Zeit-App“) – Merkzettel für Claude

Lies zuerst dieses Blatt, dann `plattform/NOTES.md` (Stand, Regeln, Entscheidungen, nächste Schritte). Nicht das ganze Repository durchsuchen: Die Karte steht unten.

## Worum es geht
- Einzeldatei-App für Arbeitsstunden, Baustellen, Diäten, Lohn und Kollegen (`index.html`; kein Framework, keine fremden Bibliotheken).
- Neu dazu kommt die „Plattform“: ein Server auf Cloudflare Pages (`_worker.js` + D1-Datenbank) mit Konten, 7-Tage-Testphase, PRO-Abo über PayPal, Aktivierungscodes und Admin-Bereich.
- Besitzer: Manuel. Bauarbeiter, kein Entwickler, diktiert meist per Sprache. Verhörer und Tippfehler sind möglich: bei Zweifel kurz nachfragen.

## So arbeitest du mit Manuel
- Antworten auf Deutsch, kurz. Bei Fehlerbehebungen immer sagen, was die Ursache war.
- Klick-Anleitungen (Cloudflare, GitHub, PayPal …): jeden Klick einzeln, immer mit Bild oder Skizze.
- Vor allem mit Außenwirkung zuerst fragen: live stellen (`main`), Hochladen ins öffentliche Repository (außer der Auftrag erlaubt es vorab), Geld, Abos, Konten, Löschen.
- Keine Passwörter, Schlüssel oder Tokens in Chat, Dateien oder Commits. Schlüssel entstehen im Browser (Seite `/entwickler`) und kommen nur in Cloudflare.
- Wenig Credits: kleine Schritte. Nur die zur Änderung passenden Tests laufen lassen; der ganze Lauf (`sh run_all.sh`, etwa 10 Minuten) kommt vor „live“. Am Ende `plattform/NOTES.md` aktualisieren.
- Ehrlich berichten: nur Tests nennen, die wirklich gelaufen sind. Nachbauten (PayPal, Resend, Turnstile, D1) nicht mit echten Diensten verwechseln.
- Auftragsvorlage von Manuel: „Arbeite an meinem Repository … Zweig plattform-v08. Aufgabe / Wo / Erfolg / Nicht ändern / Danach: auf die Test-Adresse hochladen, ja.“ Die letzte Zeile erlaubt vorab den Push auf `plattform-v08`. „Stelle live“ erlaubt den Merge nach `main` und gilt nur für diese eine Änderung.

## Zweige und Adressen
- `main` = echte Seite (heute GitHub Pages, App 0.7). **Nie ohne ausdrückliches „Stelle live“ ändern.** Der Update-Knopf in der App schreibt direkt auf `main`.
- `plattform-v08` = Test (Staging): Cloudflare-Pages-Projekt „stundennachweis“, Bereich Preview. Adresse: https://plattform-v08.stundennachweis-dhp.pages.dev, Datenbank: D1 „stundennachweis-staging“.
- Jeder Push auf `plattform-v08` löst einen Cloudflare-Bau aus (etwa 1 Minute). Prüfen: `gh api repos/Sipe99/asdfasdf/commits/<sha>/check-runs`.
- Der Server liefert nur freigegebene Dateien aus (`PUBLIC_PATHS` in `plattform/src/90_router.js`). Die Seite `/entwickler` gibt es nur bei `ENVIRONMENT` = staging oder test, sonst 404. In der App führt Menü → Konto & PRO → „Entwickler-Modus“ (Marke TEST) dorthin; der Eintrag erscheint nur, wenn `/api/config` staging oder test meldet.

## Karte des Repositorys
- Wurzel = was Cloudflare ausliefert, **erzeugt**: `index.html` (App), `_worker.js` (Server), `sw.js`, `manifest.webmanifest`, `robots.txt`, `icons/`, `legal/`. Nie von Hand ändern.
- `plattform/` = alle Quellen, Tests und Anleitungen: `src/` (Server), `app/` (Quellen der App: `client/`, `patches.txt`, `build_app.mjs`, Basis `index.v07.html`), `tests/` (Server-Tests), `e2e/` (Browser-Tests), `dev/` (lokaler Server), `docs/`, `setup/`, `tools/`, `vendor/`, `archiv/`.

## Befehle (alle im Ordner `plattform/`)
- Bauen: `node build.mjs && node --no-warnings app/build_app.mjs`
- Server-Tests (etwa 1 Minute): `node --no-warnings tests/run.mjs`
- Alle Tests (etwa 10 Minuten): `sh run_all.sh`; Ergebnis in `tests/ergebnis.txt`
- Einzelner Browser-Test: `PORT=8787 node --no-warnings dev/server.mjs &`, dann zum Beispiel `node --no-warnings e2e/dev.e2e.mjs`
- Auslieferungsdateien in die Wurzel kopieren: `sh tools/ins-repo.sh`; danach `git diff --stat` prüfen, committen, auf `plattform-v08` pushen.
- Voraussetzung: Node 22 (wegen `node:sqlite`) und Playwright mit Chromium. Sonst keine Abhängigkeiten.

## Wichtige Regeln (Einzelheiten: `plattform/NOTES.md`)
- `index.html` und `_worker.js` entstehen aus `plattform/app/client/*`, `plattform/app/patches.txt` und `plattform/src/*`. Ändern, bauen, kopieren. Schlägt ein Anker in `patches.txt` nicht an, bricht der Bau ab (Absicht).
- Die Seite `/entwickler` hat nur einen Sichtschutz im Browser: nie Geheimes hineinlegen, nie eine echte Berechtigung daran hängen.
- Die erste Anfrage an eine neue Datenbank stempelt deren Umgebung. `ENVIRONMENT` muss gelten, bevor die Adresse zum ersten Mal aufgerufen wird.
- Alte Regressionstests (Version 0.5–0.7) liegen nur als Archiv in `plattform/archiv/`. Wer Diäten, Uhr, Kollegen, KI, Sync oder PLZ-Suche ändert, holt die passende Gruppe daraus (Pfade anpassen).
