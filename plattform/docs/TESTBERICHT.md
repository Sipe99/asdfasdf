# Testbericht – Stundennachweis Plattform

**Stand:** 5. Dezember 2026 · **App** 0.8 · **Server** 1.1.1 · **Testlauf:** 2026-12-05 13:33:02 (`sh run_all.sh`)

> **Ehrlichkeitsregel:** Dieser Bericht nennt nur Prüfungen, die im genannten Testlauf wirklich ausgeführt wurden. Alle Zahlen stammen aus den Protokollen (`testlogs/`, `source/tests/results.json`, `source/tests/ergebnis.txt`) und wurden von einem Skript eingelesen, nicht abgetippt.
> Wo nur ein **Nachbau** geprüft werden konnte (Cloudflare, PayPal, E-Mail-Dienst, Roboter-Schutz …), steht es dabei. Echte Dienste wurden **nicht** angesprochen – siehe Abschnitt 6.

## 1. Kurzfassung

| | bestanden | fehlgeschlagen |
|---|---:|---:|
| **Server-Tests** (echter Server-Code gegen Nachbauten der Außenwelt) | 134 | 0 |
| **Browser-Prüfungen** (Chromium, Handy- und Desktop-Größen) | 682 | 0 |
| **Alte Regressionssuiten** Version 0.5–0.7 gegen die App-Datei (Lauf vom 2026-12-04; Datei seither bytegleich: ja) | 1 230 | 0 |
| **Gesamt** | **2 046** | **0** |

**Alle automatischen Prüfungen dieses Laufs sind bestanden.** Es gibt keine übersprungenen oder als „nicht getestet“ markierten Server-Tests.

**Neu seit dem Bericht vom 4. Dezember (Server 1.1.1):** der **Entwickler-Modus** (`/entwickler`) – 17 neue Server-Tests und 91 neue Browser-Prüfungen, dazu zwei Ergänzungen im Admin-Test (Reiter „Entwickler“ ist für Admins in Staging sichtbar, in Produktion nicht vorhanden). Die übrigen Gruppen laufen unverändert weiter.

**Was das bedeutet:** Die Logik des Servers (Konten, Testphase auf Serverzeit, PRO-Freischaltung, PayPal-Ablauf, Codes, Admin, Testlabor) und das Verhalten der App im Browser stimmen mit der Aufgabenstellung überein – geprüft gegen Nachbauten.

**Was das NICHT bedeutet:** Es wurde **kein** echter Cloudflare-Server, **kein** echtes PayPal, **kein** echter E-Mail-Versand und **kein** Safari/iPhone getestet (Abschnitt 6). Vor dem Livegang ist die **Abnahme in Staging** mit den echten Diensten Pflicht (Anleitung `docs/EINRICHTUNG.md`, Schritt K).

## 2. Die 15 Szenarien aus der Aufgabenstellung

Zahl in „Server-Tests“ = geprüfte Fälle des Szenarios im Server. „Browser-Prüfungen“ = Einzelprüfungen im genannten Abschnitt der Browser-Tests; steht „ganzer Abschnitt“ dabei, kann der Abschnitt auch Nachbar-Szenarien enthalten, bei „nur …“ sind allein die passenden Einzelprüfungen gezählt.

| Nr. | Szenario | Server-Tests | Browser-Prüfungen | Ergebnis |
|---:|---|---:|---|:---:|
| 1 | Registrierung und E-Mail-Bestätigung | 12 | App Teil 1 · Registrieren, E-Mail bestätigen, Testphase (ganzer Abschnitt): 21 | ✅ |
| 2 | Start der 7-Tage-Testphase | 2 | App Teil 1 · nur Prüfungen zu Testphase und Restzeit: 10 | ✅ |
| 3 | Exaktes Ende nach 7 Tagen | 2 | App Teil 2 · Testphase abgelaufen (ganzer Abschnitt, inkl. Serveruhr +7 Tage +1 Minute): 27 | ✅ |
| 4 | Manipulation der lokalen Uhr | 2 | App Teil 2 · Zeit-Manipulation am Gerät (ganzer Abschnitt): 16 | ✅ |
| 5 | Browserdaten löschen | 1 | App Teil 2 · nur „Browserdaten + Cookies gelöscht“: 1<br>Lizenz nach Gerätewechsel · nur „Browserdaten gelöscht“: 1 | ✅ |
| 6 | Geräte-/Browserwechsel | 1 | App Teil 2 · nur „anderes Gerät/anderer Browser“: 1<br>App Teil 2 · Konto & Sicherheit: nur Prüfungen zu Geräten: 15<br>Lizenz nach Gerätewechsel (ganzer Abschnitt): 19 | ✅ |
| 7 | Versuch einer erneuten Testphase | 4 | App Teil 2 · Testphase nur einmal pro E-Mail (ganzer Abschnitt): 21 | ✅ |
| 8 | PayPal-Zahlung und Kündigung | 14 | App Teil 2 · PayPal-Abo, nachgebaut (ganzer Abschnitt): 24 | ✅ |
| 9 | Gefälschte und doppelte Webhooks | 8 | – (reiner Server-Vorgang: PayPal ruft den Server direkt auf) | ✅ |
| 10 | Aktivierung und Widerruf von Codes | 10 | App Teil 2 · Aktivierungscodes (ganzer Abschnitt): 20<br>Admin · Lizenzen & Codes (ganzer Abschnitt): 13 | ✅ |
| 11 | Doppelte Code-Einlösung | 5 | App Teil 2 · Aktivierungscodes: nur Wiederholung und Raten: 3 | ✅ |
| 12 | Manipulation von Dropbox-Dateien | 2 | Manipulierte Sicherungsdatei / Browser-Speicher (ganzer Abschnitt; läuft durch dieselbe Einlese-Funktion wie Dateien aus Dropbox, Google Drive und OneDrive): 17 | ✅ |
| 13 | Zugriff auf fremde Konten | 5 | Kontowechsel am Gerät: Daten eines anderen Kontos (ganzer Abschnitt): 19<br>App Teil 2 · PayPal-Abo: nur „fremde Abo-Nummer“: 1 | ✅ |
| 14 | Normaler Nutzer greift auf den Admin-Bereich zu | 7 | Admin im Menü: nur Prüfungen „normaler Nutzer“: 3<br>App Teil 1 + 2: normaler Nutzer sieht keinen Admin-Knopf / keinen Update-Bereich: 3 | ✅ |
| 15 | Lizenz-Wiederherstellung nach Gerätewechsel | 3 | Lizenz nach Gerätewechsel: Code-Lizenz und Abo auf neuem leerem Gerät (ganzer Abschnitt): 19 | ✅ |

## 3. Alle Testgruppen mit Zahlen

### 3.1 Server-Tests (134 Stück)

Der **echte** Server-Code läuft in Node; nachgebaut sind nur D1 (SQLite), PayPal, E-Mail-Dienst, Roboter-Schutz, Passwort-Leak-Liste, der statische Datei-Server von Cloudflare Pages und die Uhr (damit „nach 7 Tagen“ auf die Millisekunde prüfbar ist).

| Gruppe | bestanden | fehlgeschlagen | |
|---|---:|---:|:---:|
| Szenario 1 · Registrierung und E-Mail-Bestätigung | 12 | 0 | ✅ |
| Szenario 2 · Start der 7-Tage-Testphase | 2 | 0 | ✅ |
| Szenario 3 · Exaktes Ende nach 7 Tagen | 2 | 0 | ✅ |
| Szenario 4 · Manipulation der lokalen Uhr | 2 | 0 | ✅ |
| Szenario 5 · Browserdaten löschen | 1 | 0 | ✅ |
| Szenario 6 · Geräte-/Browserwechsel | 1 | 0 | ✅ |
| Szenario 7 · Versuch einer erneuten Testphase | 4 | 0 | ✅ |
| Szenario 13 · Zugriff auf fremde Konten | 5 | 0 | ✅ |
| Szenario 8 · PayPal-Zahlung und Kündigung | 14 | 0 | ✅ |
| Szenario 9 · Gefälschte und doppelte Webhooks | 8 | 0 | ✅ |
| Szenario 10 · Code-Aktivierung und Widerruf | 10 | 0 | ✅ |
| Szenario 11 · Doppelte Code-Einlösung | 5 | 0 | ✅ |
| Szenario 15 · Lizenz-Wiederherstellung nach Gerätewechsel | 3 | 0 | ✅ |
| Szenario 12 · Manipulation von Dropbox-Dateien/-Status | 2 | 0 | ✅ |
| Szenario 14 · Normaler Nutzer greift auf den Admin-Bereich zu | 7 | 0 | ✅ |
| Sicherheit · Allgemein | 11 | 0 | ✅ |
| Sicherheit · Auslieferung der Dateien (wie Cloudflare Pages) | 4 | 0 | ✅ |
| Admin · Kennzahlen und Statistik | 6 | 0 | ✅ |
| Admin · Nutzerverwaltung | 4 | 0 | ✅ |
| Admin · Lizenzen, Zahlungen, Protokoll | 3 | 0 | ✅ |
| Testlabor · Trial & Subscription Test Lab | 11 | 0 | ✅ |
| Entwickler-Modus · Seite /entwickler | 8 | 0 | ✅ |
| Entwickler-Modus · Einrichtungs-Angaben in /api/config | 6 | 0 | ✅ |
| Entwickler-Modus · Zugang (Login-Prüfwert) | 3 | 0 | ✅ |

### 3.2 Browser-Tests

Chromium (Playwright) gegen einen lokalen Server mit demselben Server-Code. Getestet wird, was Nutzerinnen und Nutzer tun: tippen, ausfüllen, Fenster, Menüs, Wechsel von Hell/Dunkel, Breiten von 320 bis 1280 Pixel.

| Gruppe | bestanden | fehlgeschlagen | |
|---|---:|---:|:---:|
| Admin-Bereich (Übersicht, Nutzer, Lizenzen & Codes, Zahlungen/Protokoll/System, Testlabor, Handy, Dunkel) | 48 | 0 | ✅ |
| App Teil 1: Start ohne Konto, Registrieren, E-Mail bestätigen, Testphase | 44 | 0 | ✅ |
| App Teil 2: Uhr-Manipulation, Testphase einmal pro E-Mail, Ablauf, PayPal-Abo (nachgebaut), Codes, Konto & Sicherheit | 169 | 0 | ✅ |
| Kontowechsel am Gerät | 19 | 0 | ✅ |
| Admin im Menü | 14 | 0 | ✅ |
| Manipulierte Sicherungsdatei / Browser-Speicher (Szenario 12) | 17 | 0 | ✅ |
| Lizenz und Abo nach Gerätewechsel (Szenario 15): neues leeres Gerät, Browserdaten gelöscht | 19 | 0 | ✅ |
| App ohne Plattform-Server (GitHub Pages, file://) | 30 | 0 | ✅ |
| Offline-Start und Service Worker | 17 | 0 | ✅ |
| KI über die Plattform (Attrappen-KI) | 24 | 0 | ✅ |
| Sichtprüfung: Layout 320–1280 px, hell/dunkel | 80 | 0 | ✅ |
| Auslieferung der Dateien (Pages-Nachbau: keine Schleife, 304, nur freigegebene Dateien) | 45 | 0 | ✅ |
| Rechtstexte (Handy, hell/dunkel, Kontrast) | 54 | 0 | ✅ |
| Schlüssel-Generator | 11 | 0 | ✅ |
| Entwickler-Seite `/entwickler` (Anmeldung, Prüfliste, Schlüssel-Erzeugung, Abmeldung, Inaktivität, Layout) | 91 | 0 | ✅ |

### 3.3 Alte Regressionssuiten (Version 0.5–0.7) gegen die neue App-Datei

Ziel: „Bestehende Funktionen, Designs, Berechnungen, Dropbox-Anbindung und das vorhandene One-Click-Update-System müssen erhalten bleiben.“ Die bisherigen Testgruppen (Diäten nach Kollektivvertrag, Uhr, Kollegen, KI, Cloud-Abgleich, GitHub-Update, Layout …) laufen unverändert gegen die **ausgelieferte** Datei `zeiterfassung-prototyp.html` (Version 0.8; Lauf am 2026-12-04, 15:58–16:16 Uhr, im Anschluss an den damaligen Gesamtlauf). Die App-Datei (`index.html`, SHA-256 `8727ddce7177d5dc…`) ist seit diesem Lauf **bytegleich** geblieben (Vergleich mit der Prüfsumme aus dem Paket vom 4. Dezember); die alten Suiten wurden deshalb **nicht erneut ausgeführt** – ihre Ergebnisse gelten für genau diese Datei. Beim Öffnen als lokale Datei ist die Plattform automatisch aus – die App verhält sich dann wie 0.7.

| Gruppe | Skript | bestanden | fehlgeschlagen | |
|---|---|---:|---:|:---:|
| Cloud-Dateiliste (1.234 alte Sicherungen seitenweise lesen), Kollegen-Feld im Abgleich | `sync` | 70 | 0 | ✅ |
| Arbeitskollegen (Menü, Verwaltung, Suche) | `col` | 58 | 0 | ✅ |
| KI Einfüllen (Fenster, Auswertung, Fehlermeldungen) | `ai` | 140 | 0 | ✅ |
| App-Update / GitHub (Panel, Prüfungen, Layout 320–430 px) | `gh` | 127 | 0 | ✅ |
| Zeit-Uhr (Auswahl, Griffe, Raster; Maus/Touch, hell/dunkel) | `clock` | 84 | 0 | ✅ |
| Zeit-Uhr, Sonderfälle (12-Std-Block, Fokus, Raster) | `clock_extra` | 22 | 0 | ✅ |
| Zeit-Uhr, Ende-zu-Ende (ziehen, speichern, wieder öffnen) | `clock_e2e` | 6 | 0 | ✅ |
| Zeit-Uhr, Listenzeilen bei 320 px | `clock_layouts` | 1 | 0 | ✅ |
| Postleitzahl-Suche (Baustellen-Adresse) | `plz` | 167 | 0 | ✅ |
| Diäten nach Kollektivvertrag (Regel nach Stunden) | `diet` | 80 | 0 | ✅ |
| Update-Szenario alte→neue Version, Menü, 320×568 hell/dunkel | `regress` | 81 | 0 | ✅ |
| KI-Einrichtungs-Assistent (Cloudflare-/OpenAI-Weg) | `wizard` | 265 | 0 | ✅ |
| KI-Worker-Dateien (Status, CORS, Zugriffsschutz, Version 3) | `worker` | 129 | 0 | ✅ |

Zusätzlich liefen vier **Ablaufprotokolle** ohne Zählung (`ui`, `ui_short`, `ui_wp`: Dropbox-Anzeige, Aufräumen, Wochenplan; `contrast`: Farbkontraste der Zeitblöcke – „alle ≥ 3:1: ja“). Alle 17 Läufe endeten mit Exit-Code 0. Die in den Protokollen sichtbaren Konsolenmeldungen „Dropbox-Sync-Fehler“ sind die dort **absichtlich** nachgestellten Fehlerfälle (Speicher voll, nicht erreichbar).

## 4. Was damit belegt ist (Klartext)

- **Konten:** Registrierung, Bestätigung per Link (einmalig, läuft ab), Anmeldung, Passwort-Zurücksetzen (beendet alle Sitzungen), Zwei-Faktor (TOTP, ohne Wiederverwendung eines Codes), Konto löschen, Datenexport ohne Geheimnisse; Passwort nur als gesalzener, „gepfefferter“ PBKDF2-Hash; Alias-Schreibweisen (Punkte, +Zusatz) sind dasselbe Konto.
- **Testphase:** startet mit der Bestätigung, dauert genau 168 Stunden **nach Serverzeit**, endet auf die Millisekunde; Gerätezeit, Browserdaten, Cookies, zweiter Browser, Neuinstallation, Konto löschen + neu registrieren, Alias-Adressen und parallele Registrierungen ändern daran nichts.
- **PRO nur nach serverseitiger Bestätigung:** Weder App, Browser-Speicher, Sicherungsdatei, Query-Parameter noch erfundene Tickets schalten PRO frei; das Ticket ist ECDSA-signiert und läuft spätestens nach 72 Stunden ab (Offline-Kulanz).
- **PayPal (nachgebaut):** Monats- (3,49 €) und Jahres-Abo (34,90 €), Zahlung, Verlängerung, Kündigung (durch Nutzer und direkt bei PayPal), fehlgeschlagene Zahlung mit Kulanzzeit, Rückzahlung, Abo + Konto löschen; Sandbox und Live strikt getrennt; Webhooks nur mit gültiger Signatur, doppelte/parallele Zustellung zählt einmal.
- **Codes und Lizenzen:** fünf Arten (LIFETIME, ONE YEAR, 30 DAYS, FRIEND, BETA TESTER), Zufallscodes (kryptografisch, nur als Hash gespeichert, Klartext einmalig sichtbar), Einmal- und Mehrfach-Codes, Wettlauf und Doppelklick ergeben genau eine Lizenz, Code löschen löscht die Lizenz nicht, Widerruf wirkt sofort, Brute-Force-Sperre. Lizenz und Abo hängen am **Konto, nicht am Gerät**: ein neues leeres Gerät, gelöschte Browserdaten oder ein neues Passwort ändern nichts, ein zweites Abo wird nicht angelegt.
- **Admin:** nur Admin + Zwei-Faktor (alle 12 Stunden erneut), bei **jeder** Anfrage serverseitig geprüft; normale Nutzer und Besucher kommen an keine Admin-Funktion; Kennzahlen, Nutzerverwaltung, Lizenz-/Code-Manager, Zahlungen, Protokoll, System.
- **Testlabor (Trial & Subscription Test Lab):** nur Staging, in Produktion für alle gesperrt; wirkt nur auf Testkonten; simulierte Zeit, Zahlungen, Codes, Dropbox-Status; „alles zurücksetzen“ löscht nur Testdaten.
- **Entwickler-Modus (`/entwickler`):** eigene Seite, nur in Staging/Test erreichbar (in Produktion antwortet der Server mit „nicht gefunden“ – auch bei unbekannten Umgebungsnamen); Anmeldung mit erzeugtem Zugang (Sichtschutz im Browser, siehe Abschnitt 7); Prüfliste der Einrichtung mit Ja/Nein und Anzahlen (nie Geheimnisse, nie die Admin-Adresse); Schlüssel-Erzeugung im Browser (PEPPER, TICKET_JWK) mit Kopieren in die Zwischenablage, Prüfsumme, Abgleich mit dem Server; automatische Abmeldung nach 20 Minuten ohne Bedienung (dabei werden angezeigte Schlüssel gelöscht); strenge Inhalts-Richtlinie, Verbindungen nur zum eigenen Server. Die in der Seite erzeugten Schlüssel wurden im Test von einem Server-Nachbau tatsächlich verwendet (Konfiguration, Registrierung, Anmeldung, signiertes Ticket).
- **Datenhaltung:** Auf dem Server liegen nur Konto-, Lizenz-, Zahlungs- und Protokolldaten – das Datenbankschema enthält **keine** Arbeitszeitdaten (eigener Test). Dropbox-/Cloud-Zugangsschlüssel liegen nie auf dem Server (Test: Dump der Datenbank).
- **Auslieferung:** nur eine feste Liste von Dateien; Sicherheitsrichtlinie (CSP) mit Hash des Inline-Skripts, ohne `unsafe-eval`; Cookie `__Host-`, HttpOnly, Secure, SameSite; Anfragen von fremden Seiten (CSRF) abgelehnt; keine Stack-Traces nach außen.
- **App:** läuft ohne Plattform-Server (GitHub Pages, lokale Datei) unverändert wie 0.7; Handy-Layouts 320–430 px, hell/dunkel; öffnet offline (Service Worker), `/api` und `/admin` nie zwischengespeichert; installierbar (Manifest, Symbole).

## 5. Fehlgeschlagen

**Im Testlauf vom 2026-12-05 13:33:02: keine fehlgeschlagene Prüfung.**

**Nachtrag vom Abend desselben Tages** (nach der Service-Worker-Korrektur, vor dem Hochladen auf `main`): voller Lauf `sh run_all.sh` ab 17:28 Uhr, 16 Gruppen, **830 Prüfungen, 0 Fehler**. Neu darin: der Abschnitt „Offline-Start unter einem Unterpfad (GitHub Pages)“ (12 Prüfungen; die Gruppe „Offline-Start und Service Worker“ zählt jetzt 29 statt 17). Die alten Regressionsgruppen aus Abschnitt 3.3 liefen dabei **nicht** erneut.

**Während der Entwicklung gefunden und behoben** (jeweils durch einen Test sichtbar geworden und danach abgesichert):

| Nr. | Gefunden durch | Fehler | Wirkung | Behoben |
|---:|---|---|---|---|
| 1 | Server-Test „Passwort-Leaks“ | Die Prüfung gegen bekannte Passwort-Leaks (HIBP) rechnete mit der falschen Hash-Art (SHA-256 statt SHA-1). | Ein geleaktes Passwort wäre nie erkannt worden. | SHA-1 mit k-Anonymität (nur die ersten 5 Zeichen verlassen den Server). |
| 2 | Server-Tests Testlabor | „Abo jetzt ablaufen lassen“ ließ den bezahlten Zeitraum in der Zukunft stehen; leere/`null`-Eingaben wurden als Zahl 0 behandelt. | Falsche Zustände im Testlabor, ungenaue Eingabeprüfung. | Zeitraum wird auf „jetzt“ gekürzt; strenge Zahlenprüfung. |
| 3 | Browser-Tests PayPal | Die Bestätigungsseite nach der PayPal-Rückkehr fragte nie nach (Fenster galt beim Start nicht als „offen“); im angemeldeten Browser erschien fälschlich „Melde dich an“. | Nutzer hätten nach dem Bezahlen kein PRO gesehen. | Reihenfolge beim Start korrigiert (zuerst Sitzung, dann Adresse); ein offenes Abo wird nach der Anmeldung einmal still bestätigt. |
| 4 | Sichtprüfung 320–430 px | Die Status-Pille verdrängte Cloud-Anzeige und Menü-Taste aus der Kopfzeile; Plattform-Fenster verschoben die App-Hülle; Zwei-Faktor-Schlüssel brach nicht um. | Bedienung am Handy gestört. | Pille in eigener Zeile; Fenster verschieben nichts mehr; Schlüssel bricht um. |
| 5 | Browser-Test Offline | Der Service Worker legte Antworten ab, die über eine Weiterleitung kamen – Browser liefern solche nicht für Seitenaufrufe aus. | Offline-Start wäre fehlgeschlagen. | Es wird immer eine saubere Kopie abgelegt. |
| 6 | Alte Regressionssuiten (Konsole) | Beim Öffnen als lokale Datei (`file://`) fragte die App `/api/config` an und erzeugte einen Konsolenfehler. | Kein Funktionsverlust, aber unsauber. | Bei `file://` wird gar nicht erst gefragt. |
| 7 | Browser-Test Rechtstexte | Auf dem Handy war die Tabelle der Datenschutzerklärung 688 px breit, Überschriften liefen bei 320 px über. | Seitliches Scrollen. | Tabelle wird auf dem Handy zu Karten; Überschriften brechen um. |
| 8 | Aufrüstung der Auslieferung („Pages-Nachbau“) | **Bei echtem Cloudflare Pages hätte die Startseite eine Weiterleitungsschleife ausgelöst:** Der Server holte `/index.html` vom Datei-Server von Pages, der dorthin mit „→ /“ umleitet; die Umleitung wäre an den Browser weitergereicht worden. Die bisherigen Nachbauten konnten das nicht zeigen. | App wäre unter der Cloudflare-Adresse nie geladen worden. | Der Server holt „/“ selbst und folgt Weiterleitungen intern (begrenzt, nur zur eigenen Adresse); Nachbau des Pages-Verhaltens in allen Tests; 4 Server-Tests + 45 Browser-Prüfungen. Dabei zusätzlich: Dateien nur noch aus fester Liste, keine Cookies an den Datei-Server, eigenes ETag (304) inkl. Sicherheitsrichtlinie. |
| 9 | Risiko-Durchsicht | Eine veränderte Cloud-/Sicherungsdatei konnte die KI-Adresse umbiegen (Altlast aus 0.7) – Texte der Nutzer wären an einen fremden Server gegangen. | Datenabfluss bei Zugriff auf die Cloud-Datei. | Mit aktivem Plattform-Konto wird die Adresse nie aus Dateien übernommen (Browser-Tests in drei Abschnitten, inkl. Gegenprobe ohne Plattform = wie 0.7). |
| 10 | Tests selbst | Einige Tests waren anfangs zu schwach oder falsch (fester Zeitfenster-Test der Anmeldesperre, Erwartung beim Schlüssel-Generator, ein altes Testgerüst kannte das neue Hook-Objekt nicht). | Kein Produktfehler; Prüfungen hätten Fehler übersehen oder falsch gemeldet. | Tests deterministisch gemacht bzw. korrigiert. |
| 11 | Browser-Test Entwickler-Seite (automatische Abmeldung) | Nach der Abmeldung blieb ein gerade angezeigter Schlüssel im verborgenen Seiteninhalt stehen. | Nicht sichtbar, aber noch im Seiteninhalt des Tabs. | Beim Abmelden wird alles geleert (Schlüssel, Prüfliste, Variablen); der Test prüft, dass der Wert weder im Seiteninhalt noch im Browser-Speicher steht. |
| 12 | Browser-Test Entwickler-Seite (Inaktivität; in 8 von 12 Wiederholungen fehlgeschlagen) | Das Neuzeichnen der Prüfliste (alle 15 Sekunden) löste Scroll-Ereignisse aus, die als „Bedienung“ zählten – die Abmeldung nach 20 Minuten wäre hinausgezögert worden. | Die Seite hätte sich bei offenem Tab ohne Bedienung nicht zuverlässig abgemeldet. | Scrollen zählt nicht mehr als Bedienung; die Liste wird nur bei echten Änderungen neu gezeichnet. Danach 12 von 12 Wiederholungen und drei Läufe der Entwickler-Seiten-Tests in Folge ohne Fehler. |
| 13 | Sichtprüfung Entwickler-Seite am Handy | Die Variablen-Tabelle brach Namen mitten im Wort um, eine Überschrift erschien in Großbuchstaben, eine leere Zeile blieb stehen. | Schlechte Lesbarkeit am Handy. | Karten statt Tabelle; Überschrift und leere Zeile korrigiert. |
| 14 | Server-Tests selbst (Entwickler-Modus) | Erwartung „Server-Fehler 500“ bei fehlender Datenbank war falsch (richtig: 503 `no_db`); die Prüfliste hat 10, nicht 11 Zeilen. | Kein Produktfehler – falsche Test-Erwartung. | Tests korrigiert; die Seite zeigt für „Datenbank fehlt“ und „falsche Datenbank“ je eine eigene, verständliche Meldung. |
| 15 | **Live-Prüfung auf dem echten Staging (Cloudflare)** | Die Test-Datenbank wurde beim allerersten Aufruf der Test-Adresse als „production“ markiert, weil `ENVIRONMENT` = `staging` da noch nicht galt (Variablen wirken erst nach der nächsten Bereitstellung). Der Server sperrte danach zu Recht alles (`503 environment_mismatch`); der Hinweis der Entwickler-Seite nannte aber nur die andere mögliche Ursache. | Staging blieb gesperrt; es waren keine Daten entstanden (0 Konten, 0 Protokoll-Einträge). | Server 1.1.1 liest eine unpassende Markierung bei jeder Anfrage neu: Die Korrektur per UPDATE wirkt sofort, ohne neue Bereitstellung (Server-Test „Falsche Datenbank-Markierung …“); der Hinweistext nennt jetzt beide Ursachen samt Reparatur-Befehl (geprüft im Browser-Test); Anleitung: Reihenfolge-Hinweis in Schritt C und neue Zeile in „Wenn etwas nicht klappt“. Markierung der Test-Datenbank: Die Korrektur (`UPDATE settings SET value='staging' WHERE key='environment' AND value='production';`) ist von Manuel freigegeben. Ihre Ausführung in der D1-Konsole stand zum Zeitpunkt dieses Berichts noch aus (die Chrome-Erweiterung war nicht verbunden, Manuel führt sie selbst aus). Prüfung danach: Entwickler-Seite → „Neu prüfen“. |
| 16 | **Prüfung vor dem Hochladen auf die echte Seite** (Nachbau von GitHub Pages unter `/asdfasdf/`, mit Update von 0.7 auf 0.8) | Der neue Service Worker setzte die Wurzel `/` voraus: Unter `/asdfasdf/` ging sein Vorladen ins Leere, und beim Übernehmen löschte er den alten Speicher von 0.7. | Die App wäre auf der echten Seite ohne Internet nicht mehr gestartet (Baustelle ohne Empfang). | `sw.js` leitet den Pfad aus `self.registration.scope` ab (bei Cloudflare unverändert `/`). Neuer Browser-Test „Offline-Start unter einem Unterpfad (GitHub Pages)“; vor der Korrektur schlug er fehl, danach grün. |

## 5a. Zusätzliche Prüfungen außerhalb des Testlaufs

Diese Prüfungen gehören **nicht** zu `sh run_all.sh`, weil sie das echte Passwort des Entwickler-Zugangs brauchen, das nirgends gespeichert ist. Die Protokolle liegen in `testlogs/`.

| Prüfung | Ergebnis | Protokoll |
|---|---|---|
| **Echte gebaute Server-Datei** (`_worker.js`, die auch hochgeladen wird) mit dem **echten Entwickler-Zugang**, lokal in Chromium: falsches Passwort wird abgewiesen, richtiges Passwort öffnet den Bereich (Prüfzeit etwa 150 ms), Prüfliste lädt, Schlüssel-Erzeugung legt einen gültigen Wert in die Zwischenablage, keine Skript- und Richtlinien-Fehler, Abmelden | 6 bestanden, 0 fehlgeschlagen (5. Dezember 2026, mit der Server-Datei 1.1.1; Prüfsumme beginnt mit `aa884f50`) | `real-build-check.log` |

Das Passwort steht in keinem Protokoll. Das Prüfskript liegt nicht im Paket, weil es die Passwort-Datei des Entwicklers einliest.

### Beobachtungen auf dem echten Staging (Cloudflare, 5. Dezember 2026)

| Beobachtung | Ergebnis |
|---|---|
| Cloudflare-Bau von Commit `1b1d4aa` (Server 1.1.0) und `af9ee7d` (Server 1.1.1) auf dem Branch `plattform-v08` | beide erfolgreich (GitHub-Prüfung „Cloudflare Pages“: success) |
| Entwickler-Seite `/entwickler` auf der Test-Adresse (Server 1.1.0) | erreichbar, Anmeldebildschirm sichtbar; Sicherheits-Kopfzeilen und `robots.txt` (`Disallow: /entwickler`) wie vorgesehen |
| `/api/config` der Test-Adresse (Server 1.1.0) | `503 environment_mismatch`: Die Test-Datenbank war als „production“ markiert (Befund 15). Der Schutz hat korrekt gesperrt. |
| Anmeldung auf der echten Seite mit dem echten Passwort | nicht durchgeführt – das Passwort tippt Manuel selbst ein; lokal mit derselben Server-Datei geprüft (siehe oben) |
| Server 1.1.1 auf der Test-Adresse nach der Korrektur der Markierung | **noch offen** zum Zeitpunkt dieses Berichts (Manuel führt den UPDATE-Befehl in der D1-Konsole aus; danach „Neu prüfen“ auf der Entwickler-Seite) |
## 6. Nicht getestet

Diese Punkte konnten in der Entwicklungsumgebung **nicht** geprüft werden (kein Internet für Befehle, keine Zugangsdaten, nur Chromium). Sie gehören in die Abnahme in Staging bzw. in Tests auf deinem iPhone:

| Bereich | Warum nicht | Was zu tun ist |
|---|---|---|
| **Echtes Cloudflare** (Pages, Worker, D1): Laufzeit-Limits, CPU-Zeit (besonders Passwort-Hash auf dem Free-Tarif), Kaltstart, echtes Verhalten des Datei-Servers | Nur Nachbau (SQLite, Pages-Verhalten nach Dokumentation nachgebildet) | Staging aufsetzen (Schritt B–D), `/api/health` und Registrierung prüfen; bei Fehler 1102 „Workers Paid“ |
| **Entwickler-Seite auf dem echten Cloudflare** und in **Safari/iPhone** (Kopieren in die Zwischenablage, Schriften, Anmeldezeit) | Die Tests laufen mit Chromium gegen einen lokalen Server mit demselben Code; die Anmeldung wurde zusätzlich mit der echten Server-Datei und dem echten Zugang lokal geprüft (siehe Abschnitt 5a) | Seite auf Staging öffnen (`/entwickler`), anmelden, Prüfliste ansehen; am iPhone „Erzeugen & kopieren“ ausprobieren |
| **Echtes PayPal** (Sandbox und Live): Abo anlegen, Zustimmungsseite, echte Webhook-Signaturen, Rückzahlung, Kündigung | Keine Zugangsdaten, kein Internet | Schritt G und K: Sandbox-Käufer, danach eine kleine Live-Zahlung |
| **Echte E-Mails** (Resend): Domain-Prüfung, SPF/DKIM, Spam-Ordner, Zustellzeit | Nur Nachbau | Schritt E; Registrierung mit zwei verschiedenen Mail-Anbietern ausprobieren |
| **Roboter-Schutz (Turnstile)** und echte **Passwort-Leak-Abfrage (HIBP)** | Nur Nachbau | Schritt F; `HIBP_CHECK=1` setzen und bekanntes Passwort probieren |
| **Safari / iPhone (WebKit)**, Firefox, Android-Browser | Nur Chromium installiert | Am iPhone: Registrieren, Anmelden bleibt nach App-Neustart, „Zum Home-Bildschirm“, Offline-Start, PayPal-Rückkehr, Zwei-Faktor |
| **Echte Dropbox-/Google-/OneDrive-Anbindung** | Bestehende Anbindung, unverändert; gegen Attrappen getestet | Mit echtem Konto auf der neuen Adresse anmelden (Schritt I) |
| **Echte Authenticator-App** | Zwei-Faktor wurde gegen eine eigene Berechnung nach RFC 6238 geprüft | In Staging mit der eigenen App einrichten |
| **Cloudflare-KI (Workers AI)** | Nur Attrappe | Binding `AI` setzen, in Staging eine Auswertung probieren |
| **Last, Dauerbetrieb, Wiederherstellung** (D1 „Time Travel“, Export) | Nicht Teil dieser Tests | Nach dem Start beobachten; Export-Routine einrichten |
| **Rechtliche Prüfung** der Texte (Impressum, Datenschutz, AGB, Widerrufsrecht, Umsatzsteuer/OSS) | Keine Rechtsberatung möglich; Texte sind Entwürfe | Durch Fachperson prüfen lassen (Schritt J) |
| **Barrierefreiheit** (Screenreader) | Nur Farbkontraste geprüft | Stichprobe mit VoiceOver |
| **Unabhängiger Sicherheitstest** (Penetrationstest) | Nicht möglich | Bei Bedarf extern beauftragen |

## 7. Sicherheitsrisiken (offen oder bewusst in Kauf genommen)

| Risiko | Einschätzung | Gegenmaßnahme / Hinweis |
|---|---|---|
| **PRO-Sperren in der App sind „weich“.** Funktionen, die im Browser laufen (PDF, Excel, Cloud-Abgleich, Foto-PDF …), kann ein technisch versierter Nutzer mit Entwicklerwerkzeugen freischalten. | Mittel für den Umsatz, kein Datenrisiko. Nicht vermeidbar, solange die Arbeitszeitdaten bewusst **nicht** auf einem zentralen Server liegen (Vorgabe der Aufgabenstellung). | **Hart durchgesetzt** wird alles, was über den Server läuft (KI mit Tageslimit, Lizenzstatus, Zahlungen). Lokale Sperren sind getestet gegen Datei-, Speicher- und Ticket-Manipulation; wer die App-Datei selbst ändert, umgeht sie. |
| **Cloud-Zugangsschlüssel (Dropbox/Google/OneDrive) liegen im Browser des Geräts** – nicht verschlüsselt auf dem Server. | Abweichung vom Wortlaut „OAuth-Tokens sicher speichern und niemals im Frontend offenlegen“. Bewusst: Ein Server-Tresen hätte Zugriff auf alle Dropbox-Dateien aller Nutzer – ein größeres Risiko und gegen „keine zusätzliche zentrale Speicherung“. | Schutz durch strenge Sicherheitsrichtlinie (kein fremdes Inline-Skript, kein `eval`); `connect-src https:` bleibt offen, weil die bestehende App beliebige Cloud-/KI-Adressen braucht. Entscheidung liegt bei dir. |
| **Ohne Plattform-Konto** (GitHub Pages, lokale Datei) kann eine veränderte Cloud-Datei weiterhin die KI-Adresse setzen (Verhalten wie 0.7). | Niedrig (setzt Zugriff auf die Cloud des Nutzers voraus). Mit Plattform-Konto abgesichert (Abschnitt 5, Nr. 9). | GitHub Pages abschalten (Schritt A/L), dann gilt immer die abgesicherte Variante. |
| **Passwort-Hash PBKDF2 (100.000 Runden)** statt Argon2id. | Niedrig bis mittel; Argon2id ist in Cloudflare Workers ohne Zusatzpaket nicht verfügbar. | Mit geheimem „Pfeffer“ (`PEPPER`), versioniertes Format (Umstellung später möglich), Passwort-Leak-Prüfung optional, Anmeldebremse je Konto und je Adresse. |
| **Anmeldebremse mit festen Zeitfenstern** (15 Minuten / 1 Stunde). | Niedrig: An der Fenstergrenze sind kurzzeitig bis zu doppelt so viele Versuche möglich. | Mehrere Bremsen übereinander (je E-Mail, je Adresse, je Funktion); gleitende Fenster wären eine spätere Verbesserung. |
| **Zwei-Faktor-Schlüssel nur als Text** (kein QR-Code). | Niedrig; Bedienkomfort. | Schlüssel + `otpauth://`-Link; QR-Code braucht eine kleine Zusatzbibliothek. |
| **Admin-Zugang hängt am E-Mail-Postfach** (`ADMIN_EMAILS` + Zwei-Faktor). | Mittel, wenn das Postfach übernommen wird. | Postfach selbst mit Zwei-Faktor schützen; Notfall-Rücksetzung des Zwei-Faktors nur über die Cloudflare-Konsole. |
| **Entwickler-Seite: Die Anmeldung ist nur ein Sichtschutz im Browser, kein Tresor.** Der Prüfwert des Passworts steht in der Seite selbst. | Niedrig: In der Seite steht kein Geheimnis (Schlüssel entstehen erst im Browser und werden nirgends gespeichert); der Prüfwert ist ein PBKDF2-Hash (300 000 Runden) eines zufälligen 20-stelligen Passworts und offline praktisch nicht zu erraten (Stand dieses Testlaufs; seit dem 5. 12. 2026 auf Wunsch ein bewusst einfacher Zugang – ohne Folgen, weil in der Seite nichts Geheimes liegt). In Produktion gibt es die Seite nicht (404). | Zugang nur für dich; echte Sicherheit bleibt Admin-Konto + Zwei-Faktor. Neuer Zugang jederzeit mit `node tools/dev-login.mjs` und neu bauen. |
| **Erzeugte Schlüssel liegen kurz in der Zwischenablage** (Windows-Zwischenablage-Verlauf, Geräte-Synchronisierung). | Niedrig bis mittel, solange der Verlauf aktiv ist. | Nach dem Einfügen etwas anderes kopieren; Verlauf (Windows-Taste + V) bei Bedarf löschen. Schlüssel nie in Chats, Mails oder Screenshots weitergeben. |
| **Die Test-Adresse (Preview) ist öffentlich erreichbar** (Cloudflare-Voreinstellung, im Dashboard unter „Preview access“ sichtbar). | Niedrig: dort liegen nur Testdaten; `/admin` braucht Admin-Konto + Zwei-Faktor, `/entwickler` braucht den Zugang. | Optional: „Restrict previews“ (Cloudflare Access) einschalten, dann sehen nur eingeladene Personen die Test-Adresse. Keine echten Kundendaten in Staging eingeben. |
| **Schriften von Google Fonts** werden von Google-Servern geladen. | Datenschutz (IP-Adresse an Google). | Schriften selbst hosten (offene Aufgabe). |
| **Echte Dienste ungetestet** (Abschnitt 6). | Das größte Restrisiko. | Staging-Abnahme vor dem Livegang. |

## 8. Noch offene Aufgaben

**Für dich (ohne sie kann die Plattform nicht live gehen):** Cloudflare-Konto, Pages-Projekt, D1-Datenbanken, Geheimnisse/Variablen (`docs/EINRICHTUNG.md`, Schritt B–D); Resend und Domain (E); Turnstile (F); PayPal Sandbox + Live (G); eigenen Admin anlegen (H); Redirect-Adressen bei Dropbox/Google/Microsoft (I); Rechtstexte ausfüllen und prüfen lassen (J); Abnahme in Staging (K); GitHub Pages abschalten und Live schalten (L).

**Für später (Verbesserungen, nichts davon blockiert den Start):**
- Schriften selbst hosten; `connect-src`/`img-src` der Sicherheitsrichtlinie enger fassen, sobald die Zielserver feststehen.
- Zwei-Faktor mit QR-Code.
- Rückfrage statt stillem Ignorieren, wenn eine Datei eine andere KI-Adresse enthält.
- Anmeldebremse mit gleitendem Fenster.
- Tests auf echtem iPhone/Safari und gegen die echten Dienste (Staging) ergänzen und in diesen Bericht übernehmen.

## 9. Tests selbst wiederholen

```
cd source
node build.mjs && node --no-warnings app/build_app.mjs     # Server und App bauen
node --no-warnings tests/run.mjs                           # Server-Tests
sh run_all.sh                                              # alles (braucht Node 22 und Playwright mit Chromium); Ergebnis in tests/ergebnis.txt
```
Die alten Regressionssuiten (Version 0.5–0.7) gehören nicht zu diesem Paket; ihre Ergebnisse stehen in Abschnitt 3.3 und im Ordner `testlogs/regression/`.
