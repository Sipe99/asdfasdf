# Stundennachweis Plattform – Architektur (Version 0.8)

Diese Seite beschreibt, **was gebaut wurde und warum**. Wie du es in Betrieb nimmst, steht in `EINRICHTUNG.md`; was getestet wurde (und was nicht), in `TESTBERICHT.md`.

## 1. Das Prinzip in einem Satz

Die App bleibt eine einzelne Datei (`index.html`), deine Arbeitszeitdaten bleiben **auf dem Gerät und in deiner Cloud (Dropbox usw.)**. Neu ist ein kleiner Server, der **nur** Konten, Testzeit, Lizenzen, Zahlungen und Codes verwaltet – und der Gerät und Browser nie vertrauen muss, weil er jede Berechtigung selbst entscheidet und signiert.

```
   iPhone / Browser (PWA)                         Cloudflare Pages (eine Adresse, z. B. app.deine-domain.at)
 ┌───────────────────────────┐   gleiche Adresse  ┌──────────────────────────────────────────────┐
 │ index.html  (App, v0.8)   │ ─────────────────▶ │ _worker.js                                   │
 │  · Stunden, Baustellen …  │   /api/…           │   · Konten, Sitzungen, Zwei-Faktor           │
 │  · Plattform-Modul        │ ◀───────────────── │   · Testphase (Serverzeit)                   │
 │  · sw.js (Offline-Hülle)  │   signiertes       │   · Lizenzen + Aktivierungscodes             │
 └──────┬────────────────────┘   Ticket           │   · PayPal-Abos + Webhooks                   │
        │                                          │   · Admin-Bereich (/admin) + Testlabor       │
        │ direkt, mit Tokens nur im Gerät          │   · KI-Proxy (/api/ai, nur mit PRO)          │
        ▼                                          └───────┬──────────────┬──────────┬────────────┘
   Dropbox / Google Drive / OneDrive                       │              │          │
   (Arbeitsdaten, wie bisher)                         D1-Datenbank     PayPal     Resend (E-Mail)
                                                      (SQLite)       REST+Webhook  Turnstile, Workers AI
```

## 2. Was wo gespeichert wird

| Daten | Gerät (Browser) | Deine Cloud (Dropbox …) | Server-Datenbank (D1) |
|---|---|---|---|
| Stunden, Baustellen, Kollegen, Fotos, Lohnzettel, Einstellungen | ✔ (lokaler Zwischenspeicher) | ✔ (wie bisher, Tokens nur im Gerät) | **nein** – bewusst nie |
| Konto: E-Mail, Name, Passwort-Hash (PBKDF2 + Pepper), Rolle, Status | – | – | ✔ |
| Testphase (Start/Ende), Lizenzen, Abos, Zahlungen, eingelöste Codes | Anzeige-Kopie + signiertes Ticket | – | ✔ (maßgeblich) |
| Dropbox-Status (verbunden ja/nein, seit wann, zuletzt gesehen, freiwillig freigegebene Kontonummer) | – | – | ✔ (nie Tokens, nie Dateien) |
| „Testphase schon verbraucht“ | – | – | ✔ als anonymisierter Merker (HMAC der normalisierten E-Mail) |
| Protokoll wichtiger Aktionen, Ratenbegrenzung | – | – | ✔ |

Ein Test (`s05_admin_testlab`, „Auf dem Server liegen keine Arbeitszeitdaten“) prüft das Datenbankschema automatisch: es enthält nur Konto-, Lizenz-, Zahlungs- und Protokolltabellen.

## 3. Server (Ordner `source/src`, Build: `node build.mjs` → `_worker.js`)

| Modul | Aufgabe |
|---|---|
| `00_util.js` | Hilfsfunktionen, Zeit, Zufall (CSPRNG), Antworten, Fehlerformat |
| `01_db.js` | Schema (legt sich beim ersten Aufruf selbst an), Abfragehelfer, **Ratenbegrenzung** (feste 15-Minuten- bzw. 1-Stunden-Fenster), Protokoll |
| `02_auth_core.js` | Passwort-Hash (PBKDF2-SHA256, 100.000 Runden = Maximum bei Cloudflare, plus geheimer Pepper), Sitzungen (Cookie `__Host-sn`, HttpOnly, Secure, SameSite=Lax, 30 Tage gleitend), CSRF-Schutz über die Herkunft, TOTP (RFC 6238), **Ticket-Signatur (ECDSA P-256)** |
| `03_email.js` | E-Mail-Vorlagen (deutsch), Versand über Resend; Modus „log“ nur außerhalb der Produktion |
| `04_entitlement.js` | **Berechtigung**: aus Testphase, Lizenzen, Abo wird „PRO ja/nein, bis wann, Quelle“; erzeugt das Ticket; verlangt PRO für Serverfunktionen |
| `05_routes_auth.js` | Registrieren, Bestätigen, Anmelden, Zwei-Faktor, Passwort vergessen/ändern, Geräteliste, Datenexport, Konto löschen |
| `06_billing.js` | PayPal-Abos: anlegen, bestätigen, kündigen, Webhooks, Zahlungsausfall mit Karenz, Rückzahlung |
| `07_codes.js` | Aktivierungscodes und Lizenzen (Einlösen atomar, Brute-Force-Schutz) |
| `08_admin.js` / `src/admin/admin.html` | Admin-API und Oberfläche (Dashboard, Nutzer, Lizenz- und Code-Manager, Zahlungen, Protokoll, System) |
| `09_testlab.js` | „Trial & Subscription Test Lab“ (nur Staging/Test) |
| `10_ai.js` | KI-Proxy: dieselbe Auswertung wie der bisherige KI-Worker, aber nur mit PRO und mit Tageslimit |
| `src/dev/entwickler.html` | **Entwickler-Seite** `/entwickler` (nur Staging/Test): Anmeldung, Prüfliste der Einrichtung, Schlüssel-Erzeugung im Browser, Cloudflare-Anleitung (siehe Abschnitt 5a) |
| `90_router.js` | Verteilung, Sicherheits-Header, **Content-Security-Policy mit Hash des Inline-Skripts** (damit dein „App-Update“-Knopf ohne Neubau des Servers weiter funktioniert), Auslieferung nur freigegebener Dateien (genaue Liste in `PUBLIC_PATHS`/`PUBLIC_FILE_RE`; folgt den Weiterleitungen von Cloudflare Pages selbst, prüft den Browser-Zwischenspeicher über ein eigenes ETag) |

Alle Schnittstellen laufen auf **derselben Adresse** wie die App (`/api/*`) – keine Fremd-Herkunft, kein CORS-Gemisch.

### Datenmodell (D1)
`settings`, `users`, `sessions`, `email_tokens`, `trial_ledger`, `subscriptions`, `payments`, `webhook_events`, `codes`, `code_redemptions`, `licenses`, `audit_log`, `rate_limits`, `ai_usage`, `email_outbox` (letztere nur im Modus „log“ befüllt).
**Codes und Lizenzen sind getrennt:** Ein Code ist nur der „Gutschein“; die Lizenz entsteht beim Einlösen und bleibt bestehen, auch wenn der Code gelöscht wird (Test: „Gelöschter, eingelöster Code löscht die Lizenz NICHT“).

## 4. Berechtigung: wer entscheidet, ob PRO gilt?

1. **Nur der Server.** Er rechnet aus *Testphase*, *Lizenzen* und *Abo* die Berechtigung aus – mit seiner eigenen Uhr. Zeitangaben des Geräts (Header, Query, Body) werden ignoriert (Test Szenario 4).
2. Er gibt der App ein **Ticket**: `base64url(JSON).base64url(ECDSA-Signatur)` mit Nutzer, Umgebung, PRO ja/nein, Quelle, Ende und Ablaufzeit (**spätestens 72 Stunden**). Der öffentliche Schlüssel kommt über `/api/config`; der private Schlüssel (`TICKET_JWK`) liegt nur als Secret im Server.
3. Die App prüft die Signatur lokal und vergleicht mit einer **vertrauenswürdigen Uhr** (Serverzeit-Abgleich, nie rückwärts). Ohne gültiges Ticket gilt PRO nicht („unverifiziert“, „abgelaufen“, „veraltet“).
4. **Serverfunktionen** (KI-Proxy) prüfen PRO bei jedem Aufruf selbst und sind damit nicht umgehbar. **Lokale Funktionen** (PDF, Excel …) sind in der App gesperrt; das ist bei einer Datei, die im Browser des Nutzers läuft, naturgemäß „weich“ (siehe `TESTBERICHT.md`, Sicherheitsrisiken).

**FREE** (bleibt immer frei): Stunden erfassen, Baustellen/Kategorien, alle Ansichten, Diäten- und Lohnberechnung, Kollegen, CSV-Export, Sicherung als Datei, lokaler Betrieb.
**PRO:** Cloud-Sync (Dropbox/Google/OneDrive), Cloud-Sicherungen, KI-Einfüllen, PDF-Export, Foto-PDF, Excel-Export, Lohnzettel-Ablage.

### Testphase
- Startet **bei der E-Mail-Bestätigung** (nicht bei der Registrierung), dauert **168 Stunden** nach Serverzeit.
- **Einmal pro normalisierter Adresse** (`trial_ledger`: Punkte bei Gmail, `+Zusatz`, `googlemail.com` zählen als dieselbe Adresse). Konto löschen und neu registrieren gibt keine neue Testphase.
- Nach Ablauf: Anmeldung und Daten bleiben, PRO ist gesperrt, die PRO-Seite bietet PayPal und Codes an.

### Abos (PayPal)
- Zwei Tarife (3,49 €/Monat, 34,90 €/Jahr), vom Admin-Bereich aus **einmalig** bei PayPal angelegt (Produkt, Tarife, Webhook).
- PRO erst nach **serverseitiger Bestätigung**: die App meldet nur „zurück von PayPal“; der Server fragt PayPal selbst. Webhooks werden über die PayPal-Prüfschnittstelle verifiziert; doppelte Ereignisse zählen einmal.
- Kündigung: Zugang bis Ende des bezahlten Zeitraums. Zahlungsausfall: 3 Tage Karenz. Rückzahlung beendet den Zugang sofort.
- **Sandbox und Live sind getrennt** (`ENVIRONMENT`): Produktion spricht nur mit Live, Staging nur mit der Sandbox; unbekannter Wert gilt als Produktion.

### Lizenz- und Aktivierungsmanager
Typen: LIFETIME PRO, ONE YEAR PRO, 30 DAYS PRO, FRIEND LICENSE, BETA TESTER (frei einstellbar). Codes `PRO-XXXX-XXXX-XXXX` aus CSPRNG, gespeichert nur als HMAC-Hash; Klartext sieht der Admin **einmal** beim Erzeugen. Einmal- und Mehrfachcodes, Widerruf, Ablaufdatum, Suche; Einlösen ist atomar (kein doppeltes Einlösen, auch nicht gleichzeitig).

## 5. Admin-Bereich und Testlabor
- `/admin` wird **nur** für angemeldete Admins mit Zwei-Faktor ausgeliefert (alle 12 Stunden neuer Code); für alle anderen existiert die Seite nicht (404). Admin wird man ausschließlich über die Variable `ADMIN_EMAILS` + bestätigte Adresse.
- Dashboard (Kennzahlen, Registrierungen pro Tag, Umsatz **nur aus von PayPal bestätigten Zahlungen**), Nutzerliste mit Suche/Filter, Nutzerdetail, Aktionen (Lizenz vergeben, bestätigen, abmelden, Abo beenden, Konto löschen – alle protokolliert).
- **Testlabor** (nur Staging/Test, in der Produktion für alle gesperrt – auch doppelt abgesichert über die Datenbank-Kennung): Testkonten per Vorlage, Testphase verkürzen/ablaufen lassen, simulierte Zeit (wirkt nur auf Testkonten), Zahlungen simulieren, Codes testen, Dropbox simulieren, alles zurücksetzen.

## 5a. Entwickler-Modus (`/entwickler`, ab Server 1.1.0)
- **Zweck:** Die Einrichtung (Geheimnisse, Variablen, Datenbank) wird auf einer Seite der eigenen Website erledigt statt mit externen Hilfsdateien: Anmeldung, Prüfliste („was fehlt noch?“), Erzeugen von `PEPPER` und `TICKET_JWK`, Anleitung mit Skizze.
- **Nur außerhalb der Produktion:** `serveDev` liefert die Seite nur bei `ENVIRONMENT` = `staging`/`test`; sonst 404 wie jede unbekannte Adresse (ein unbekannter Umgebungsname gilt als Produktion). Die Seite ist in den Server eingebettet (`__DEV_HTML__`), braucht **keine Datenbank und keine Geheimnisse** – sie muss ja schon laufen, bevor die Einrichtung fertig ist.
- **Anmeldung = Sichtschutz, kein Tresor:** PBKDF2-SHA256 (300.000 Runden; Standard: 20 Zeichen Zufallspasswort ≈ 100 Bit, auf Wunsch mit `--benutzer`/`--passwort` ein bewusst einfacher Zugang für reine Testumgebungen) wird **im Browser** gegen den eingebetteten Prüfwert geprüft (`src/dev/login.json` → `build.mjs` setzt ihn zwischen die Markierungen `/*DEVLOGIN*/…/*DEVLOGIN*/`). Eine serverseitige Anmeldung ist hier nicht möglich, weil sie PEPPER und eine Datenbank voraussetzen würde – genau das, was die Seite erst einrichten hilft. Deshalb steht in der Seite **nichts Geheimes**: Schlüssel entstehen erst im Browser des Besuchers, nichts wird gesendet oder gespeichert. Der echte Schutz bleibt: Admin-Konten + Zwei-Faktor. Das Passwort selbst steht in keiner Datei (`tools/dev-login.mjs` gibt es einmal aus und speichert nur den Prüfwert). Die Testfassung des Servers (`dist/worker.test.mjs`) bekommt einen bekannten Test-Zugang; die echte Fassung (`dist/_worker.js`) den echten Prüfwert – ein Test prüft, dass beide nie verwechselt werden.
- **Prüfliste:** liest den öffentlichen `/api/config`. Außerhalb der Produktion enthält die Antwort zusätzlich `setup` – nur Ja/Nein-Angaben, Zähler (Anzahl Admin-Adressen) und die eigene `APP_ORIGIN`, nie einen geheimen Wert (Test „kein einziges Geheimnis“). In der Produktion fehlt der Block ganz. `ticketPublicKey` ist nur noch gesetzt, wenn der Schlüssel sich wirklich als Signatur-Schlüssel laden lässt (nicht nur „sieht wie JSON aus“).
- **Strenge Richtlinie** wie beim Admin-Bereich (`buildPageCsp`): nur eigene Quellen, `connect-src 'self'`, Skript nur mit passendem Hash, keine Inline-Ereignisse. `/entwickler` steht in der Ausnahmeliste des Service Workers und in `robots.txt`; die Antwort trägt `noindex` und `no-store`.
- **Datenbank-Kennung und die erste Anfrage:** Die erste Anfrage, die eine Datenbank erreicht, legt die Tabellen an und schreibt die Umgebung des Servers einmalig in `settings.environment` (`INSERT OR IGNORE`). Danach verweigert der Server jede Anfrage mit `503 environment_mismatch`, wenn Server und Kennung nicht zusammenpassen. Ein passender Wert wird pro Instanz gemerkt, ein unpassender bei jeder Anfrage neu gelesen (ab 1.1.1) – so wirkt die Korrektur sofort. Lehre aus der Staging-Einrichtung (5. 12. 2026): Wurde die Test-Adresse aufgerufen, **bevor** `ENVIRONMENT` = `staging` wirkte, galt der Server als Produktion und stempelte die neue Test-Datenbank als „production“. Der Schutz hat korrekt gesperrt; behoben wurde es bei der leeren Test-Datenbank mit einem einzigen `UPDATE` (Anleitung, „Wenn etwas nicht klappt“). Die Entwickler-Seite nennt dafür den Befehl.
- **Aufräumen:** Erzeugte Werte liegen nur im Arbeitsspeicher des Tabs, sind standardmäßig verborgen und verschwinden beim Abmelden, nach 20 Minuten ohne Bedienung und beim Schließen des Tabs (nichts in `localStorage`/`sessionStorage` außer einem Zeitstempel der Sitzung).

## 6. Die App (v0.8) und der „One-Click-Update“
- `index.html` entsteht aus der **unveränderten** v0.7-Datei durch `app/build_app.mjs`: 36 exakt verankerte Änderungen plus die Module in `app/client/*`. Schlägt ein Anker nicht an, bricht der Bau ab – es wird nie „irgendwo“ eingefügt. Damit sind bestehende Funktionen, Berechnungen und Design nachweislich dieselben.
- Das Plattform-Modul ist eine einzige abgeschlossene Funktion; nach außen ist nur `window.__pfDebug()` sichtbar (für Tests). **Ohne Plattform-Server** (GitHub Pages, lokale Datei) schaltet sich alles selbst ab und die App verhält sich exakt wie 0.7.
- `sw.js` (Service Worker): legt die App-Hülle ab, startet offline, geht aber bei `/api/*`, `/admin`, `/entwickler` und `/sw.js` **immer** am Zwischenspeicher vorbei. Alle Pfade rechnet er relativ zu seinem Geltungsbereich (`self.registration.scope`): bei Cloudflare ist das `/`, auf GitHub Pages `/asdfasdf/`.
- Der „App-Update / GitHub“-Knopf ersetzt weiterhin nur `index.html` in `Sipe99/asdfasdf` (Branch `main`). Der Server (`_worker.js`) wird nur bei Server-Änderungen ersetzt; die Sicherheitsrichtlinie passt sich dank Hash-Berechnung zur Laufzeit automatisch an die neue `index.html` an.

## 7. Sicherheitsmaßnahmen (Auswahl)
Passwörter nur als PBKDF2-Hash mit Pepper · Sitzungen serverseitig widerrufbar (Geräteliste, „überall abmelden“) · Herkunftsprüfung gegen Fremdaufrufe (CSRF) · Content-Security-Policy ohne `unsafe-inline` für Skripte · Ratenbegrenzung für Anmeldung, Registrierung, Passwort-Reset, Codes, Zwei-Faktor · TOTP mit Replay-Schutz · neutrale Antworten (verraten nicht, ob eine Adresse existiert) · Wegwerf-Adressen und geleakte Passwörter (HIBP, optional) abgelehnt · Roboter-Schutz (Turnstile, optional) · keine Stack-Traces und keine Geheimnisse in Fehlern · Produktion leitet fremde Adressen (z. B. `*.pages.dev`) auf die eigene um · sicherer Standard: fehlende/unbekannte Umgebung = Produktion.

## 8. DSGVO-Bausteine
Datenexport (Konto-Daten als JSON, ohne Hashes/Geheimnisse) · Konto löschen (entfernt alle Konto-Daten, beendet zuerst das PayPal-Abo; Zahlungsbelege bleiben anonym für die Buchhaltung) · Datensparsamkeit (keine Arbeitszeitdaten auf dem Server) · Rechtstexte als **Entwurf** im Ordner `legal/` (Impressum, Datenschutz, AGB/Widerruf) – **bitte vor dem Live-Gang prüfen lassen**.

## 9. Bau und Auslieferung
- `node build.mjs` → `dist/_worker.js` (+ Testvariante). Diese Datei wird mit ins Repository gelegt (Cloudflare Pages „advanced mode“, ohne Build-Schritt).
- `node --no-warnings app/build_app.mjs` → `app/index.html`.
- Alle Tests: `sh run_all.sh` (Ergebnis in `tests/ergebnis.txt`).
