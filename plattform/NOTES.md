# Stundennachweis Plattform – Entwickler-Notizen (Stand 10.12.2026, App 0.8, Server 1.1.1)

Für alle, die hier weiterarbeiten (auch spätere Claude-Sitzungen). Nutzer-Doku: `docs/EINRICHTUNG.md`, Aufbau: `docs/ARCHITEKTUR.md`, Testergebnis: `docs/TESTBERICHT.md`.

**Lage im Repository:** Dieser Ordner heißt dort `plattform/`; alle Befehle unten werden **in diesem Ordner** ausgeführt. Was Cloudflare ausliefert, liegt eine Ebene höher (Wurzel des Repositorys: `index.html`, `_worker.js`, `sw.js`, …) und wird mit `sh tools/ins-repo.sh` aus den Quellen erzeugt und kopiert. Einstieg für neue Claude-Sitzungen: erst `../CLAUDE.md`, dann dieses Blatt.

## Stand und nächste Schritte (10. 12. 2026)
**10. 12. 2026 – Fitness & Gesundheit 2.0** eingebaut (Einzelheiten im eigenen Abschnitt unten). Voller Lauf `sh run_all.sh` am 10. 12. 2026: 17 Gruppen, 977 Prüfungen, 0 Fehler (davon neu: Browser-Test Fitness, 147 Prüfungen; Dauer des ganzen Laufs etwa 14½ Minuten). Danach auf `main` und `plattform-v08` hochgeladen. Nicht geprüft: echte iPhones und iPads (nur Chromium mit Handy- und Tablet-Größen), echte Cloud-Dienste.

**Sicherung und Abgleich repariert (10. 12. 2026; Manuel: „die Einträge von der alten Seite sind alle weg, die Sicherung funktioniert nicht richtig“).** Fünf Ursachen in der Sicherungs- und Abgleich-Logik, alle in `app/patches.txt` behoben (die Basis `index.v07.html` bleibt unverändert):
1. **„Daten hochladen“ (`uploadDataFile`) füllte nur den Arbeitsspeicher.** Nichts wurde gespeichert, nichts als „ungesichert“ markiert, nichts in die Cloud geladen; nach einem Neustart waren die Einträge weg. Jetzt prüft `importDataText` die Datei (nur echte Sicherungsdateien dieser App), fragt vor dem Ersetzen vorhandener Einträge zurück („Einträge ersetzen?“), speichert sofort im Gerätespeicher (`persistDataImmediate`, `cacheFlushNow`) und markiert den Stand als ungesichert, sodass der Cloud-Abgleich ihn hochlädt.
2. **„Daten herunterladen“ (`downloadDataFile`) setzte `hasUnsavedChanges=false`,** als wäre die Datei die Cloud. Jetzt merkt sich nur `lastFileBackupSeq`, dass eine Sicherungsdatei existiert.
3. **„Abmelden“ löscht den Gerätespeicher** (`clearSyncCredentials` → `cacheDrop`) und warnte nur bei `hasUnsavedChanges`. Jetzt prüft `localStateIsInCloud()`; sonst erscheint „Einträge nicht in der Cloud“ mit „Sicherungsdatei laden“ / „Trotzdem abmelden“ / „Abbrechen“.
4. **Erster Kontakt mit einer Cloud ohne bekannte Version** (`!dbxBase.rev`, z. B. neue Dropbox-App = anderer Ordner, frische Anmeldung): Das Gerät übernahm still den fremden Stand und überschrieb eigene Einträge. Jetzt fragt `remoteWouldLoseLocal` im Abgleich (`pull-guard-main`, `pull-guard-legacy`) und es erscheint „Zwei verschiedene Stände“; der nicht gewählte Stand bleibt als Konfliktdatei erhalten. Gleiche oder umfassendere Cloud-Stände werden weiter still übernommen. `dropbox-fresh-login` setzt die bekannte Version nach der Anmeldung zurück.
5. **Nach der Dropbox-Rückkehr (`?code=`) hing ein Konflikt-Fenster hinter dem Startbildschirm** (der Start wartete auf den Abgleich, bevor `#splash-screen` verschwand). `init-redirect-splash` blendet ihn vorher aus. Gefunden vom neuen Browser-Test.

*Nicht belegbar:* warum genau Manuels Einträge auf der neuen Seite fehlten. Wahrscheinlich: andere Adresse = anderer Browser-Speicher (die alte und die neue Seite teilen nichts), und die neue Dropbox-App (Schlüssel `pvbsdtezhgnu5nt`) schreibt in einen eigenen, leeren Ordner. Rettung der alten Einträge: auf der alten Seite Menü → Daten → „Daten herunterladen“, auf der neuen Menü → Daten → „Daten hochladen“; sonst die neueste Datei aus dem alten Dropbox-Ordner `…/saves/` (`stundennachweis-aktuell.json`) auf demselben Weg einlesen.
*Tests dazu:* `tests/sync-engine.cjs` (Abgleich-Engine ohne Browser gegen einen Dropbox-Nachbau; portable Fassung der alten Gruppe `test_sync.js`, Abschnitt 15 „erster Kontakt“ ist neu) und `e2e/backup.e2e.mjs` mit `e2e/dropbox.mock.mjs` (Browser, 56 Prüfungen; gegen den **alten** Stand 21 Fehler und 3 abgebrochene Abschnitte, der Fehler ist also nachgestellt). Beide stehen in `run_all.sh`. Voller Lauf `sh run_all.sh` auf dem zusammengeführten Stand (Sicherungs-Reparatur + Fitness 2.0, 10. 12. 2026, etwa 16 Minuten): 19 Gruppen, 1117 Prüfungen, 0 Fehler; danach auf `main` und `plattform-v08` hochgeladen. **Nicht** getestet: echtes Dropbox, echtes iPhone.

**Urlaub (blau), Krankenstand (rot) und Feiertag (gelb) überall gleich gekennzeichnet (10. 12. 2026).** Manuel in drei Schritten: „bei neuen Eintrag muss, sowie Krankenstand und Urlaub deutlicher hervorgehoben werden, dass das auch so gleich ist. So ähnlich wie Urlaub in Blau.“ → „In der Monatsübersicht sieht man das noch nicht. Du musst das gleich kennzeichnen, wie zum Beispiel einen Urlaubstag.“ → „und Feiertag gelb.“ Vorlage sind die Kalenderfarben (`.vacation-veil` blau 94,150,214 → 62,124,191; `.sick-veil` rot 184,74,62; neu `.holiday-veil` gelb 240,190,55 → 224,169,46). In `app/patches.txt` stehen dafür zehn Änderungen mit Namen `absence-*` (46 → 56). Die Klassen `abs-vac` / `abs-sick` / `abs-hol` und die Hilfen `isHolidayLabel()`, `absenceKind()`, `absRowCls()` (in `absence-chips`) tragen alles; die Farben stehen gesammelt in `absence-css`:
- **Eintragsfenster** (`absence-css`, `absence-chips`, `absence-select`): Die Chips „Urlaub“, „Krankenstand“, „Feiertag“ sind immer getönt (Punkt davor in der Farbe); gewählt sind sie voll blau bzw. rot mit weißer Schrift, Feiertag voll gelb mit dunkler Schrift (Weiß auf Gelb wäre nicht lesbar). Die Kopfkarte (Datum + Stunden) wird getönt, bekommt ein Schild mit dem Namen und eine gleichfarbige Stundenzahl; das gilt auch beim Bearbeiten bestehender Einträge. Andere Kategorien bleiben wie bisher.
- **Rückfrage „Bis wann …?“** (`absence-popup`): Sie fragte bei Krankenstand bisher „Bis wann hast du Urlaub?“ mit blauem Symbol (Text und Farbe waren fest eingebaut). Jetzt: Urlaub blau, Krankenstand „Bis wann bist du im Krankenstand?“ mit rotem Symbol und rotem Knopf; der Zustand wird bei jedem Öffnen neu gesetzt. Feiertag hat – wie bisher – keine Rückfrage.
- **Tageslisten** (`absence-month-rows`, `absence-week-rows`, `absence-start-rows`): Monat → „Tagesübersicht“, Woche → „Tage im Überblick“ und Start → „Letzte Einträge“ hinterlegen die Zeile in der Farbe (wie ein Tag im Kalender); Datum-Feld, Stunden, Punkt und Wochenbalken in derselben Farbe. In der Tagesübersicht steht statt „Keine Baustelle“ ein Schild („URLAUB“ …); hat der Tag doch eine Baustelle, bleibt sie sichtbar.
- **Raster** (`absence-veil-grid`, `absence-veil-cal`): Feiertage sind im Kalender und im Wochenraster (Monat, Start) gelb hinterlegt (`holiday-veil`). Die Punkte auf den Tagen sind blau/rot/gelb; bei Urlaub waren sie grün, weil die gespeicherte Kategoriefarbe grün ist – das wird nur per CSS überschrieben, gespeicherte Farben und Auswertungen bleiben.
- **Monat oben** (`absence-month-lines`): Die Zeile „Urlaub“ ist blau (vorher grün; `--cat-urlaub` ist im ganzen Monat zugleich die „gut“-Farbe, z. B. bei „Gearbeitet“).
- **Nebenfehler, schon im alten Stand:** Nach dem ersten Antippen von „Krankenstand“ werden die drei Spalten von `#cat-grid` gleich breit (bei 390 px je 100,66 px) und der Text berührte den Rand (360–393 px). Behoben mit `min-width:max-content` an den Chips Urlaub/Krankenstand (Messung bei 360 / 375 / 390 / 430 px, hell und dunkel).
- **Kontrast** (WCAG AA, mindestens 4,5 : 1): Weiß auf `#2F6BAE` und `#B84A3E`; `#3B2A00` auf `#F2BE3C` / `#E0A92E`; gelbe Zahlen `#7A5200` (hell) bzw. `#F2C66A` (dunkel). Dunkler Modus ist `body.dark` (nicht `prefers-color-scheme`).
- **Unverändert:** gespeicherte Kategoriefarben (Urlaub grün `#4C7A5D`, Krankenstand rot `#B84A3E`, Feiertag `#D9A441`), Balkendiagramme, Auswertungen und das PDF (Außenwirkung: nicht ohne Manuels Ja anfassen). Idee für später: die Urlaubsfarbe auch in Statistik und Export auf Blau vereinheitlichen (braucht Manuels Ja).
- **Aufgefallen, nicht geändert:** Feiertage zählen derzeit nicht aufs Monatssoll (`overtime = gearbeitet + Urlaub + Krank − Soll`; `soll` enthält alle Werktage inklusive Feiertage) – die Minusstunden sind dann um die Feiertagsstunden zu hoch. Manuel fragen, ob das so gewollt ist.

*Test:* `e2e/absence.e2e.mjs` (eigener statischer Server auf Port 8793, Datum über `context.clock` fest auf Do 10. 12. 2026; 110 Prüfungen): Eintragsfenster (Chips, Kopf, Rückfrage mit Text, Symbol und Knopf, Eintragen über den Kalender, bestehende Einträge, Feiertag), Monat (Tagesübersicht, Wochenraster, Urlaub-Zeile), Woche, Start, Kalender, dunkles Design, Breiten 360 / 375 / 390 / 430 px, Kontrast; steht in `run_all.sh`. Voller Lauf `sh run_all.sh` auf diesem Stand (10. 12. 2026, etwa 17½ Minuten): 20 Gruppen, 1227 Prüfungen, 0 Fehler (davon dieser Browser-Test 110). **Nicht** getestet: echtes iPhone (Safari), nur Chromium mit Handy-Größen.

**Arbeitsweise seit 5. 12. 2026 (Manuels Ansage „Direkt auf die echte Seite“):** Änderungen gehen ohne Rückfrage direkt auf `main` und danach auf `plattform-v08` (Regeln: `../CLAUDE.md`). Auf `main` liegt GitHub Pages **ohne Server**: App 0.8 läuft dort wie 0.7 (keine Konten, keine Sperren, kein Entwickler-Modus). Konto, PRO, Admin und Entwickler-Modus gibt es nur auf der Cloudflare-Adresse; die Cloudflare-Produktion (Bau von `main`) hat noch keine Datenbank und antwortet auf `/api/…` mit 503 „no_db“.

**Vor dem ersten Hochladen von 0.8 auf `main` gefunden und behoben:** Der neue Service Worker setzte die Wurzel `/` voraus. Unter `/asdfasdf/` (GitHub Pages) hätte er die App-Hülle nicht abgelegt und beim Übernehmen den alten Speicher von 0.7 gelöscht; die App wäre ohne Internet nicht mehr gestartet. Ursache: feste Pfade in `app/sw.js`. Jetzt leitet er den Pfad aus `self.registration.scope` ab (bei Cloudflare unverändert `/`). Absicherung: Browser-Test „Offline-Start unter einem Unterpfad (GitHub Pages)“ in `e2e/client3.e2e.mjs` (12 Prüfungen; bildet GitHub Pages samt Update von 0.7 auf 0.8 nach; vor der Korrektur schlug er fehl).

Plattform (App 0.8, Server 1.1.1) gebaut und mit dem vollen Lauf `sh run_all.sh` getestet (5. 12. 2026 abends: 16 Gruppen, 830 Prüfungen, 0 Fehler; die alten Regressionsgruppen aus `archiv/` liefen zuletzt am 4. 12. 2026 gegen 0.8, heute nicht erneut); auf `main` (echte Seite) und `plattform-v08` (Test-Adresse) hochgeladen. Die Einrichtung der Test-Umgebung (Staging) ist **nicht** abgeschlossen. Offen, in dieser Reihenfolge (Klickschritte: `docs/EINRICHTUNG.md`):
1. **Erledigt am 5. 12. 2026:** Datenbank-Markierung der Test-Datenbank korrigiert. In der D1-Konsole von `stundennachweis-staging` (Datenbank war leer) lief `UPDATE settings SET value='staging' WHERE key='environment' AND value='production';`. Seither melden `/api/health` und `/api/config` Server 1.1.1 und Umgebung `staging`. Am Nachmittag desselben Tages kamen dazu: Entwickler-Zugang auf Manuels Wunsch bewusst einfach gesetzt und Menüpunkt „Entwickler-Modus“ in der App (Server-Tests 135, Browser-Tests Entwickler-Seite 91, Menü 20, App Teil 1 44, Auslieferung 45, Sichtprüfung 80 grün). Der volle Lauf `sh run_all.sh` folgte am Abend (siehe oben).
2. Schlüssel `PEPPER` und `TICKET_JWK` als Secrets im Bereich **Preview** eintragen (erzeugt die Seite `/entwickler`; Manuel fügt sie selbst ein). Stand 5. 12. 2026 laut `/api/config` (`setup`): `PEPPER` ist gesetzt, `TICKET_JWK` fehlt noch.
3. `ADMIN_EMAILS` (seine E-Mail-Adresse) eintragen, neu bereitstellen, Prüfliste auf `/entwickler` abwarten.
4. Resend (E-Mail), Turnstile (Roboter-Schutz), PayPal-Sandbox einrichten.
5. Admin-Konto registrieren, Zwei-Faktor einrichten.
6. Weiterleitungs-Adresse für die Dropbox-Anmeldung eintragen.
7. Rechtstexte (`app/legal/`, derzeit Entwurf) ausfüllen.
8. Abnahme auf der Test-Adresse mit echten Diensten.
9. Adresse umstellen (vorher Manuel fragen): Production-Variablen/-Secrets in Cloudflare mit **neuen** Schlüsseln, eigene Produktions-Datenbank (D1), dann die Cloudflare-Adresse zur echten Adresse machen und GitHub Pages abschalten (Dropbox-Weiterleitung und das Symbol auf dem Home-Bildschirm müssen dann neu); danach Repository auf „privat“ stellen. Der Code liegt schon auf `main`; die Produktion antwortet bis dahin mit 503 „no_db“.
Nach jeder Aufgabe diesen Abschnitt aktualisieren.

## Fitness & Gesundheit 2.0 (seit 10. 12. 2026)
Der Fitness-Reiter der App ist neu gebaut (Auftrag „Master-Auftrag Fitness & Gesundheit 2.0“). Die Startseite hat drei große Knöpfe **Webcams · Training · Yoga**. Darunter liegen Wochenplan, Fortschritt, Einstellungen, Assistent, Baustellen-Modus, Ernährung (bisheriger Teil), Sicherheit und Quellen. Die bisherigen Teile laufen unverändert weiter: Webcams, Studio-Pläne, „Training eintragen“, Trainings-Log, Ernährung und Rezepte.
- **Quellen:** `app/fitness/`. Die Module `NN_*.js` werden in Zahlenreihenfolge über `@@FIT_MODULE@@` eingesetzt, `fitness.css` über `@@FIT_CSS@@`, `overlay.html` über `@@FIT_OVERLAY@@`. Die Anker dafür stehen in `app/patches.txt` (36 → 39 Änderungen). Alles läuft in einer abgeschlossenen Funktion (`FitnessApp`, in der App `__fit`). Startet sie nicht, zeigt die App den alten Fitness-Bereich (`renderFitnessLegacy`).

| Datei | Inhalt |
|---|---|
| `10_base.js` | Helfer, Quellen (`SOURCES`, nur https: NHS, NHS inform, VA/DoD …), Sicherheitstexte (`SAFETY`: Warnzeichen, Notruf 144/112, Gesundheitsnummer 1450), Symbole |
| `20_figure.js` | eigene Übungs-Figuren: SVG aus Gelenkwinkeln berechnet, keine fremden Bilder |
| `30_exercises.js`, `31_exercises.js` | Übungsdatenbank: 61 Übungen, jede mit allen Feldern (prüft der Test). Suche mit Synonymen (`EX_SYN`) und `searchNorm` (ä = ae, Groß/klein egal) |
| `40_programs.js` | 20 Programme: 7 Yoga, 6 Baustelle, 10-Minuten-Programm, 6 Kraft (Rücken, Gesäß und Hüfte, Rumpf, Heben, Ganzkörper, Haltung). Dazu `compileSteps()`: Die angezeigte Dauer wird **daraus berechnet**, nie von Hand eingetragen |
| `50_store.js` | Zustand, Abgleich nach `id` und `updatedAt` mit Löschmarken, Auswertung. Nur abgeschlossene Einheiten zählen |
| `60_engine.js` | Ablauf einer Einheit ohne Oberfläche. Die Zeit kommt immer aus `Date.now()`, nie aus Mitzählen |
| `70_recommend.js` | Assistent: feste Regeln, lokal, mit Begründung |
| `80_ui.js`, `82_sheets.js`, `90_player.js` | Seiten, Blätter (fahren von unten ein), Vollbild-Player und Mini-Player |
| `99_api.js` | Schnittstelle zur App: `render`, `collect`, `apply`, `hasLocalData` |

- **Speicherung:** Es gibt einen Datenblock `fitness` in `collectAllData()`. Er liegt wie alle App-Daten im Zwischenspeicher (IndexedDB `stundennachweis-cache`), in der Sicherungsdatei und in der Cloud. Dazu kommen eine Gerätekopie (`localStorage` `stundennachweis_fitness`) und die laufende Einheit (`stundennachweis_fitness_active`). Es gibt keinen eigenen Server-Teil und keine eigene Benutzerverwaltung. Beim Kontowechsel zählt `hasLocalWork()` (`app/client/30_auth.js`) die Fitness-Daten mit. „Löschen“ entfernt sie, weil ihre Schlüssel mit `stundennachweis_` beginnen.
- **Regeln, die der Test absichert:**
  - Kommt länger als 3 Minuten kein Takt (Bildschirm gesperrt, App im Hintergrund), hält die Einheit genau am Ende dieser 3 Minuten an (`BG_LIMIT_MS`).
  - Ein Satz läuft nie von selbst weiter. Nach 15 Minuten ohne „Satz fertig“ hält die Einheit an (`MANUAL_LIMIT_MS`).
  - Nach dem Neuladen öffnet eine Einheit immer angehalten.
  - Abgebrochene Einheiten zählen nie.
  - Keine Inline-Handler (CSP); Klicks laufen über `data-a`.
  - Schichten: Player 45, eigene Blätter ab 46, Rückfrage der App 60, Meldung 90.
- **Grenzen:**
  - Erinnerungen kommen nur, solange die App offen ist (Mitteilung oder Hinweis). Dauerhaft geht es über die Kalenderdatei (`.ics`).
  - Die Sprachansage hängt von der Gerätestimme ab.
  - Vibration gibt es nicht auf dem iPhone.
- **Test:** `node --no-warnings e2e/fitness.e2e.mjs ["Abschnitt"]` startet einen eigenen kleinen Server auf Port 8797. Der Abschnitt „Kontowechsel“ braucht den Dev-Server auf 8787, sonst wird er übersprungen. Der Test läuft in `run_all.sh` mit.

## Ordner
| Ordner/Datei | Inhalt |
|---|---|
| `src/*.js`, `src/admin/admin.html`, `src/dev/entwickler.html` | Server-Module; `node build.mjs` setzt sie zu `dist/_worker.js` zusammen (eine Datei, kein `import`) |
| `src/dev/login.json`, `tools/dev-login.mjs` | Zugang zur Entwickler-Seite: nur der **Prüfwert** (PBKDF2); `node tools/dev-login.mjs` erzeugt ein neues Passwort (einmalige Ausgabe) + neuen Prüfwert; mit `--benutzer NAME --passwort TEXT` ein bewusst einfacher Zugang (so gesetzt seit 5. 12. 2026, Manuels Wunsch; die Werte nennt Claude ihm im Chat, sie stehen in keiner Datei). Danach `node build.mjs` und `_worker.js` ins Repository |
| `app/index.v07.html` | **unveränderte** Basis (Version 0.7) |
| `app/fitness/*` | Fitness & Gesundheit 2.0 (eigene Module, CSS, Overlay; siehe Abschnitt oben) |
| `app/client/*`, `app/patches.txt`, `app/build_app.mjs` | Plattform-Modul + 56 exakt verankerte Änderungen; `node --no-warnings app/build_app.mjs` erzeugt `app/index.html` (**nie von Hand bearbeiten**) |
| `app/sw.js`, `app/manifest.webmanifest`, `app/icons`, `app/legal` | Service Worker, Installierbarkeit, Rechtstexte (Entwurf) |
| `tests/` | Server-Tests: `harness.mjs` (Nachbau von D1 über `node:sqlite`, PayPal, Resend, Turnstile, steuerbare Uhr) + `s01…s06_*.mjs`; dazu `sync-engine.cjs` (Abgleich-Engine der App, aus dem gebauten `app/index.html` herausgeschnitten und in Node gegen einen Dropbox-Nachbau gefahren; `node tests/sync-engine.cjs`) |
| `e2e/` | Browser-Tests (Playwright/Chromium) gegen `dev/server.mjs`; `backup.e2e.mjs` (Port 8792) und `absence.e2e.mjs` (Port 8793) laufen stattdessen gegen einen eigenen statischen Server (ohne Plattform); `backup` nutzt zusätzlich `dropbox.mock.mjs` (Nachbau der Dropbox-Schnittstellen) |
| `dev/server.mjs` | Lokaler Server mit demselben Server-Code, SQLite-Datenbank und Nachbauten (`PORT`, `FAKE_AI=1`, `/__dev/*` nur hier) |
| `setup/Schluessel-Generator.html` | erzeugt `PEPPER` und `TICKET_JWK` im Browser (Offline-Alternative zum Entwickler-Modus `/entwickler`) |
| `run_all.sh` | **alle** Tests nacheinander; Ergebnis in `tests/ergebnis.txt` |
| `tools/ins-repo.sh` | baut alles und kopiert `_worker.js`, `index.html`, `sw.js`, `manifest.webmanifest`, `robots.txt`, `legal/` in die Wurzel des Repositorys |
| `vendor/` | KI-Worker (Cloudflare Workers AI) und seine Konfiguration |
| `archiv/` | alte Regressionssuiten (Archiv, siehe oben) |

## Wichtige Regeln
- `app/index.html` und `dist/_worker.js` sind **erzeugte** Dateien. Änderungen immer in `app/client/*`, `app/patches.txt` bzw. `src/*` machen und neu bauen. Schlägt ein Anker in `patches.txt` nicht an, bricht der Bau ab (Absicht).
- Der „App-Update / GitHub“-Knopf (in `index.v07.html`) ersetzt nur `index.html` auf `Sipe99/asdfasdf`, Branch `main`. Dafür muss die Datei weiter `<!doctype html>`, `const APP_VERSION = "…"`, `id="splash-screen"`, „Stundennachweis“, `</html>` am Ende enthalten und darf keine Geheimnis-Muster enthalten (`ghCheckSource`).
- Die Content-Security-Policy wird zur Laufzeit aus dem SHA-256 der Inline-Skripte von `index.html` berechnet – ein App-Update braucht **keinen** neuen Server.
- Plattform-Modul: nach außen nur `window.__pfDebug()` (für Tests). Ohne Plattform-Server (`/api/config` ist kein Plattform-JSON, GitHub Pages, `file://`) ist es komplett aus; bei `file://` wird gar nicht erst gefragt.
- **Unterpfad:** Die echte Seite liegt auf GitHub Pages unter `/asdfasdf/` ohne Server. `app/sw.js` rechnet deshalb alle Pfade relativ zu `self.registration.scope` (`BASE`, `rel()`, `full()`), nie mit festem `/`. Die Zeile `const BYPASS = (p) => …;` muss einzeilig bleiben (`tests/s06_entwickler.mjs` liest sie aus). Feste Wurzel-Pfade im Client sind nur für Funktionen in Ordnung, die es ohne Plattform-Server gar nicht gibt (`/api/…`, `/legal/…`, `/entwickler`, `/admin`).
- Es gibt **keine Abhängigkeiten** außer Node 22 (`node:sqlite`) und Playwright/Chromium für die Browser-Tests (in der Arbeitsumgebung vorhanden; Bash dort hat meist kein Netz für npm/pip).
- Statische Dateien kommen über `env.ASSETS` (Cloudflare-Pages-Asset-Server). Der leitet `/index.html` → `/` und `/seite.html` → `/seite` um und liefert für Unbekanntes die Startseite (Einzelseiten-Modus). `serveStatic` (`src/90_router.js`) folgt diesen Weiterleitungen **selbst** (sonst Endlosschleife!), gibt dem Asset-Server keine Cookies/Bedingungs-Kopfzeilen mit und macht die 304-Prüfung mit eigenem ETag (Datei + Sicherheitsrichtlinie). `tests/pages_assets.mjs` bildet das nach (Harness **und** Dev-Server). Neue öffentliche Dateien/Seiten in `PUBLIC_PATHS` bzw. `PUBLIC_FILE_RE` ergänzen.
- Zeitfenster der Ratenbegrenzung sind **fest** (15 Minuten / 1 Stunde, an der Uhr ausgerichtet). Tests, die eine Sperre erwarten, müssen sie gezielt auslösen (siehe `client2.e2e.mjs`, „Konto löschen“) und vorher `rate_limits` leeren.
- Test-Admin im Dev-Server: `boss@example.com` (siehe `e2e/client.lib.mjs`, `getAdminCtx`); sein TOTP-Geheimnis liegt in `shots/.admin-secret.json` und wird bei frischem Dev-Server neu angelegt.

- **Entwickler-Seite `/entwickler`** (`src/dev/entwickler.html`): nur bei `ENVIRONMENT` staging/test, sonst 404; kommt ohne Datenbank/Geheimnisse aus (muss vor der Einrichtung laufen). Das Login ist ein reiner **Sichtschutz im Browser** (Prüfwert eingebettet, nichts Geheimes in der Seite) – nie Geheimes in diese Seite legen und nie eine „echte“ Berechtigung daran hängen. Der Prüfwert wird von `build.mjs` zwischen `/*DEVLOGIN*/`-Markierungen eingesetzt; die **Testfassung** (`worker.test.mjs`) hat einen eigenen Test-Zugang (Passwort `TEST-ZUGANG-NUR-FUER-TESTS`), die echte (`_worker.js`) den echten – `tests/s06_entwickler.mjs` prüft, dass sie nicht verwechselt werden. Der Build bricht ab, wenn `src/dev/login.json` fehlt oder ungültig ist (Benutzername: 3–32 Zeichen aus a–z, 0–9, `.`, `-`, `_`). **Einstieg in der App:** Menü → Konto & PRO → „Entwickler-Modus“ (Marke TEST), auch ohne Anmeldung; der Eintrag erscheint nur, wenn `/api/config` `environment` = staging/test meldet (`devEnv()` und `openDev` in `app/client/60_integration.js`, Aktion `pfDev` in `app/patches.txt`); in der Produktion fehlt er (Browser-Test „Entwickler-Einstieg im Menü“ in `e2e/client3.e2e.mjs`).
- `/api/config` enthält außerhalb der Produktion den Block `setup` (nur Ja/Nein, Zähler, eigene `APP_ORIGIN`); neue Felder dort **nie** mit geheimen Werten füllen (Test „kein einziges Geheimnis“).
- Auf der Entwickler-Seite zählt **Scrollen nicht als Bedienung** (Layout-Sprünge lösen auch `scroll` aus und hielten den Tab sonst ewig „aktiv“); die Prüfliste zeichnet nur bei Änderungen neu (`setHtml`). Zeitgesteuerte Browser-Tests dort nicht mit `waitForFunction` zusammen mit `page.clock` mischen.

- **Datenbank-Kennung:** Die erste Anfrage stempelt `settings.environment` mit der Umgebung des Servers (`INSERT OR IGNORE`). `ENVIRONMENT` muss also gelten, **bevor** die Adresse zum ersten Mal aufgerufen wird; sonst steht die neue Test-Datenbank fälschlich auf „production“ (`503 environment_mismatch`, so geschehen am 5. 12. 2026). Reparatur nur bei leerer Test-Datenbank: `UPDATE settings SET value='staging' WHERE key='environment';` – steht in der Anleitung und im Hinweistext der Entwickler-Seite.

## Tests ausführen
```
node build.mjs && node --no-warnings app/build_app.mjs
node --no-warnings tests/run.mjs            # Server-Tests (schnell, etwa 1 Minute)
sh run_all.sh                               # alles (Server, Browser, Sichtprüfung, Rechtstexte, Schlüssel-Generator, Entwickler-Seite, Fitness), etwa 15 Minuten
PORT=8787 node --no-warnings dev/server.mjs # eigener Dev-Server; Browser-Tests einzeln: node --no-warnings e2e/client2.e2e.mjs "Konto"
```
Die alten Regressionssuiten (Version 0.5–0.7: Diäten, Uhr, Sync, Cloud-Update, KI-Assistent, Layout, Kontrast) liegen nur als **Archiv** vor (`archiv/regression-v05-v07.tar.gz`, siehe `archiv/README.md`): feste Pfade, noch nicht portabel; ihre Ergebnisse gegen 0.8 stehen im Testbericht. **Ausnahme seit 10. 12. 2026:** die Sync-Gruppe läuft portabel als `tests/sync-engine.cjs` (Teil von `sh run_all.sh`); wer an Abgleich, Sicherung, Abmelden oder Dropbox-Anmeldung arbeitet, startet sie einzeln mit `node tests/sync-engine.cjs` (Sekunden) und `node --no-warnings e2e/backup.e2e.mjs` (etwa 1,5 Minuten). Der Berichts-Generator und die Paketierung (`make_report.mjs`, `package.sh`) liegen **nicht** im Repository (der Testbericht in `docs/` ist ein Schnappschuss vom 5. 12. 2026).

## Bewusste Entscheidungen
- **Sicherungsdatei ≠ Cloud.** „Daten herunterladen“ erzeugt nur eine Datei und ändert den Cloud-Stand der App nicht (`lastFileBackupSeq` statt `hasUnsavedChanges=false`); „Daten hochladen“ ist ein Import ins Gerät **und** gilt danach als ungesicherte Änderung (wird bei aktivem Sync hochgeladen). Nie wieder still „gesichert“ melden, was nur im Arbeitsspeicher oder in einer Datei liegt.
- **Erster Kontakt mit einer Cloud ohne bekannte Version fragt nach**, statt still zu übernehmen, sobald das Gerät eigene Einträge hat, die der Cloud-Stand nicht enthält (`remoteWouldLoseLocal`: nur die Teile prüfen, die die Cloud-Datei überhaupt enthält; Kollegen nach Namen). Ein frisches Gerät ohne Einträge (`localIsPristine()`) übernimmt weiter still. Der nicht gewählte Stand bleibt immer als Konfliktdatei erhalten.
- **Abmelden darf nie still Einträge vernichten.** Solange der Stand nicht nachweislich in der Cloud liegt und keine Sicherungsdatei zum aktuellen Stand geladen wurde, kommt die Warnung mit dem Angebot „Sicherungsdatei laden“.
- Testphase startet mit der E-Mail-Bestätigung, 168 h, einmal je normalisierter Adresse (`trial_ledger`, nur HMAC-Prüfwert).
- Passwörter: PBKDF2-SHA256 100.000 Runden (Maximum bei Cloudflare) + Pepper; Argon2id wäre besser, ist in Workers ohne Paket nicht verfügbar. Format ist versioniert (spätere Umstellung möglich).
- PRO-Sperren in der App sind „weich“ (Datei läuft im Browser des Nutzers); hart durchgesetzt wird nur, was über den Server läuft (KI-Proxy).
- Dropbox-/Cloud-Tokens bleiben auf dem Gerät (bestehende Architektur, datensparsam). Der Server kennt nur Status (verbunden/seit/zuletzt gesehen/freiwillige Kennung).
- FREE bleibt: Stunden, Baustellen, Kategorien, Ansichten, Diäten, Lohn, Kollegen, CSV, Sicherung als Datei. PRO: Cloud-Sync, Cloud-Sicherungen, KI, PDF, Foto-PDF, Excel, Lohnzettel-Ablage.

## Offen / Ideen (nach dem ersten Echtbetrieb)
- Abnahme in Staging mit echten Diensten (Cloudflare, PayPal-Sandbox, Resend, Turnstile) – bisher nur Nachbauten getestet. Dasselbe gilt für Dropbox: Sicherung und Abgleich sind nur gegen den Nachbau `e2e/dropbox.mock.mjs` und die Engine-Tests geprüft, nicht gegen das echte Dropbox und nicht auf einem echten iPhone.
- Alte Einträge von der alten Seite (andere Adresse = anderer Browser-Speicher, anderer Dropbox-Ordner) gelangen nur über Sicherungsdatei oder über denselben Dropbox-Ordner auf die neue Seite. Idee: beim ersten Start der neuen Seite einen Hinweis „Einträge von der alten Seite holen“ anzeigen.
- Schriften (Google Fonts) selbst hosten (Datenschutz); `connect-src`/`img-src` der CSP enger fassen, sobald die Zielserver der Cloud-Anbindungen festliegen.
- Zwei-Faktor mit QR-Code (braucht eine kleine QR-Bibliothek; derzeit Schlüssel + `otpauth://`-Link).
- KI-Worker-Adresse: mit aktivem Plattform-Konto wird sie **nie** aus Dateien übernommen (`importSettings`, getestet); ohne Plattform bleibt es wie in 0.7 (Adresse wandert mit der Datei – eine veränderte Cloud-Datei könnte sie dort umsetzen). Ideal wäre eine Rückfrage statt stillem Ignorieren.
- Ratenbegrenzung mit gleitendem statt festem Fenster.
