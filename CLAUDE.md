# Stundennachweis („Zeit-App“) – Merkzettel für Claude

Lies zuerst dieses Blatt, dann `plattform/NOTES.md` (Stand, Regeln, Entscheidungen, nächste Schritte). Nicht das ganze Repository durchsuchen: Die Karte steht unten.

## Worum es geht
- Einzeldatei-App für Arbeitsstunden, Baustellen, Diäten, Lohn und Kollegen, dazu ein Fitness-Bereich (Training, Yoga, Webcams; seit 10.12.2026 „Fitness & Gesundheit 2.0“) (`index.html`; kein Framework, keine fremden Bibliotheken).
- Neu dazu kommt die „Plattform“: ein Server auf Cloudflare Pages (`_worker.js` + D1-Datenbank) mit Konten, 7-Tage-Testphase, PRO-Abo über PayPal, Aktivierungscodes und Admin-Bereich.
- Besitzer: Manuel. Bauarbeiter, kein Entwickler, diktiert meist per Sprache. Verhörer und Tippfehler sind möglich: bei Zweifel kurz nachfragen.

## So arbeitest du mit Manuel
- Antworten auf Deutsch, kurz. Bei Fehlerbehebungen immer sagen, was die Ursache war.
- Klick-Anleitungen (Cloudflare, GitHub, PayPal …): jeden Klick einzeln, immer mit Bild oder Skizze.
- Vor allem mit Außenwirkung zuerst fragen: Geld, Abos, Konten, Löschen, Schlüssel und Zugangsdaten sowie das Umstellen der Adresse (GitHub Pages abschalten, Repository auf „privat“). Hochladen auf `main` braucht seit 5.12.2026 **keine** Rückfrage mehr (Dauer-Ansage, siehe „Zweige und Adressen“).
- Keine Passwörter, Schlüssel oder Tokens in Chat, Dateien oder Commits. Schlüssel entstehen im Browser (Seite `/entwickler`) und kommen nur in Cloudflare.
- Wenig Credits: kleine Schritte. Nur die zur Änderung passenden Tests laufen lassen; der ganze Lauf (`sh run_all.sh`, etwa 15 Minuten) kommt vor „live“. Am Ende `plattform/NOTES.md` aktualisieren.
- Ehrlich berichten: nur Tests nennen, die wirklich gelaufen sind. Nachbauten (PayPal, Resend, Turnstile, D1) nicht mit echten Diensten verwechseln.
- Auftragsvorlage von Manuel: „Arbeite an meinem Repository … Zweig plattform-v08. Aufgabe / Wo / Erfolg / Nicht ändern / Danach: auf die Test-Adresse hochladen, ja.“ Die letzte Zeile erlaubt den Push auf `plattform-v08`; auf `main` darf seit 5.12.2026 ohnehin ohne Rückfrage hochgeladen werden („Stelle live“ ist nicht mehr nötig).

## Zweige und Adressen
- `main` = echte Seite (GitHub Pages, **ohne Server**; deshalb gibt es dort kein Konto, keinen Admin und keinen Entwickler-Modus – die kommen erst mit der Cloudflare-Adresse). **Dauer-Ansage von Manuel am 5.12.2026: „Direkt auf die echte Seite“.** Änderungen an der App gehen ohne Rückfrage direkt auf `main`. Dabei gilt: nur Vorspulen (nie `--force`); vorher die passenden Tests, bei Änderungen an App, Server oder Service Worker der volle Lauf `sh run_all.sh`; danach `plattform-v08` auf denselben Stand bringen; am Ende ehrlich berichten, was geprüft wurde. Rückgängig machen: neuer Commit mit dem alten Stand (`git revert`), nie die Geschichte umschreiben. Der Update-Knopf in der App schreibt ebenfalls direkt auf `main`.
- `plattform-v08` = Test (Staging): Cloudflare-Pages-Projekt „stundennachweis“, Bereich Preview. Adresse: https://plattform-v08.stundennachweis-dhp.pages.dev, Datenbank: D1 „stundennachweis-staging“.
- Jeder Push auf `plattform-v08` löst einen Cloudflare-Bau (Preview) aus, jeder Push auf `main` den der Produktion (etwa 1 Minute). Die Produktion hat noch keine Datenbank und keine Schlüssel und antwortet auf `/api/…` mit 503 „no_db“ – das ist gewollt, bis sie eingerichtet ist. Prüfen: `gh api repos/Sipe99/asdfasdf/commits/<sha>/check-runs`.
- Der Server liefert nur freigegebene Dateien aus (`PUBLIC_PATHS` in `plattform/src/90_router.js`). Die Seite `/entwickler` gibt es nur bei `ENVIRONMENT` = staging oder test, sonst 404. In der App führt Menü → Konto & PRO → „Entwickler-Modus“ (Marke TEST) dorthin; der Eintrag erscheint nur, wenn `/api/config` staging oder test meldet.

## Karte des Repositorys
- Wurzel = was Cloudflare ausliefert, **erzeugt**: `index.html` (App), `_worker.js` (Server), `sw.js`, `manifest.webmanifest`, `robots.txt`, `icons/`, `legal/`. Nie von Hand ändern.
- `plattform/` = alle Quellen, Tests und Anleitungen: `src/` (Server), `app/` (Quellen der App: `client/`, `fitness/`, `patches.txt`, `build_app.mjs`, Basis `index.v07.html`), `tests/` (Server-Tests), `e2e/` (Browser-Tests), `dev/` (lokaler Server), `docs/`, `setup/`, `tools/`, `vendor/`, `archiv/`.

## Befehle (alle im Ordner `plattform/`)
- Bauen: `node build.mjs && node --no-warnings app/build_app.mjs`
- Server-Tests (etwa 1 Minute): `node --no-warnings tests/run.mjs`
- Alle Tests (etwa 15 Minuten): `sh run_all.sh`; Ergebnis in `tests/ergebnis.txt`
- Einzelner Browser-Test: `PORT=8787 node --no-warnings dev/server.mjs &`, dann zum Beispiel `node --no-warnings e2e/dev.e2e.mjs`
- Auslieferungsdateien in die Wurzel kopieren: `sh tools/ins-repo.sh`; danach `git diff --stat` prüfen, committen, auf `main` **und** `plattform-v08` pushen: `git push origin HEAD:main HEAD:plattform-v08`.
- Voraussetzung: Node 22 (wegen `node:sqlite`) und Playwright mit Chromium. Sonst keine Abhängigkeiten.

## Wichtige Regeln (Einzelheiten: `plattform/NOTES.md`)
- `index.html` und `_worker.js` entstehen aus `plattform/app/client/*`, `plattform/app/fitness/*`, `plattform/app/patches.txt` und `plattform/src/*`. Ändern, bauen, kopieren. Schlägt ein Anker in `patches.txt` nicht an, bricht der Bau ab (Absicht).
- Die Seite `/entwickler` hat nur einen Sichtschutz im Browser: nie Geheimes hineinlegen, nie eine echte Berechtigung daran hängen.
- Die echte Seite liegt unter dem Unterpfad `/asdfasdf/` und hat keinen Server. `sw.js` und die App dürfen dort keine festen Pfade ab der Wurzel `/` voraussetzen (`sw.js` leitet den Pfad aus `self.registration.scope` ab). Prüfung: Browser-Test „Offline-Start unter einem Unterpfad (GitHub Pages)“ in `plattform/e2e/client3.e2e.mjs` (Aufruf mit „Unterpfad“); er bildet auch das Update von 0.7 auf 0.8 nach.
- Die erste Anfrage an eine neue Datenbank stempelt deren Umgebung. `ENVIRONMENT` muss gelten, bevor die Adresse zum ersten Mal aufgerufen wird.
- Alte Regressionstests (Version 0.5–0.7) liegen nur als Archiv in `plattform/archiv/`. Wer Diäten, Uhr, Kollegen, KI, Sync oder PLZ-Suche ändert, holt die passende Gruppe daraus (Pfade anpassen).
