# Stundennachweis Plattform – Einrichtung Schritt für Schritt

Stand: 5. Dezember 2026 · App-Version 0.8 · Server-Version 1.1.1

Diese Anleitung bringt die Plattform (Konten, 7-Tage-Test, PRO, PayPal-Abo, Aktivierungscodes, Admin-Bereich) online.
Du brauchst dafür **keinen eigenen Server** und keine Programmierkenntnisse – nur Konten bei ein paar Diensten und Copy & Paste.
Plane **etwa 1½ Stunden** ein. Am besten an einem Computer (Cloudflare und PayPal sind am Handy mühsam).

> **Wichtig vorab:** Bis du die Schritte unten erledigt hast, läuft die App unverändert wie bisher (Version 0.7, ohne Konten, ohne Sperren).
> Die neue App erkennt von selbst, ob ein Plattform-Server vorhanden ist – auf GitHub Pages oder als lokale Datei ändert sich nichts.

---

## 0. Überblick: wer macht was

| Dienst | Wofür | Kosten |
|---|---|---|
| **GitHub** (hast du: `Sipe99/asdfasdf`) | Speichert die Dateien. Dein „App-Update / GitHub“-Knopf funktioniert unverändert weiter. | 0 € |
| **Cloudflare Pages + Worker + D1** | Hostet App und Server, speichert Konten/Testzeit/Lizenzen. | 0 € zum Ausprobieren; im Echtbetrieb **„Workers Paid“ (ca. 5 USD/Monat) empfohlen**, siehe Hinweis unten |
| **Resend** | Verschickt die Bestätigungs-E-Mails. | 0 € bis 3.000 Mails/Monat (eigene Domain nötig) |
| **PayPal** (Business) | Abos 3,49 €/Monat und 34,90 €/Jahr. | PayPal-Gebühren je Zahlung |
| **Cloudflare Turnstile** | Roboter-Schutz bei der Registrierung. | 0 € |
| **Eigene Domain** (empfohlen) | Schöne Adresse und E-Mail-Absender. | ca. 10–15 €/Jahr |

Ablauf: **A** Dateien ins Repository → **B** Cloudflare-Projekt → **C** Datenbank → **D** Geheimnisse und Variablen → **E** E-Mail → **F** Turnstile → **G** PayPal → **H** Admin → **I** Cloud-Anmeldungen → **J** Rechtstexte → **K** Abnahme im Testlabor → **L** Live schalten.

---

## A. Dateien ins Repository legen

Im mitgelieferten Ordner `repo/` liegt alles, was ins Repository gehört:

```
index.html              ← die App (Version 0.8)
_worker.js              ← der Server (fertig gebaut)
sw.js                   ← Service Worker (App öffnet auch ohne Internet)
manifest.webmanifest, favicon.png, favicon.ico, apple-touch-icon.png, robots.txt
icons/                  ← App-Symbole
legal/                  ← Impressum, Datenschutz, AGB (Entwürfe!)
```

1. Öffne dein Repository `Sipe99/asdfasdf` auf github.com → **Add file → Upload files**.
2. Ziehe den **Inhalt** von `repo/` hinein (nicht den Ordner selbst), Branch **`main`** → **Commit changes**.
3. Fertig. Dein Knopf „App-Update / GitHub“ ersetzt künftig nur `index.html` – genau wie bisher. Der Server (`_worker.js`) bleibt davon unberührt.

> **Entscheidung für dich – GitHub Pages:** Solange GitHub Pages für dieses Repository eingeschaltet ist, liefert auch `sipe99.github.io/asdfasdf` die App aus – dort gibt es **keine Konten und keine PRO-Sperre** (so wie bisher). Wer die alte Adresse kennt, nutzt dann alles gratis.
> Wenn PRO etwas wert sein soll: Sobald Cloudflare läuft, auf GitHub unter **Settings → Pages → Unpublish site** die alte Seite abschalten. Danach kannst du das Repository auch **privat** stellen (Cloudflare baut auch private Repositories).
> Der Server-Code enthält keine Geheimnisse (die liegen nur in Cloudflare), ein öffentliches Repository ist also kein Sicherheitsproblem – nur der Quellcode ist sichtbar.

---

## B. Cloudflare-Projekt anlegen

1. Konto auf **dash.cloudflare.com** anlegen (kostenlos).
2. **Workers & Pages → Create → Pages → Connect to Git** → GitHub verbinden → Repository `asdfasdf` wählen.
3. Einstellungen:
   - **Production branch:** `main`
   - **Framework preset:** None
   - **Build command:** `exit 0` (Cloudflare verlangt hier einen Eintrag; es gibt nichts zu bauen – der Server liegt fertig als `_worker.js` im Repository)
   - **Build output directory:** `/` (falls Cloudflare das nicht annimmt: `.`)
4. **Save and Deploy.** Nach etwa einer Minute gibt es eine Adresse wie `https://stundennachweis.pages.dev` (je nach Projektname).
5. Optional, aber empfohlen: **Custom domains → Set up a custom domain** → eigene Domain eintragen (z. B. `app.deinedomain.at`). Wenn die Domain bei Cloudflare liegt, geht das mit einem Klick.

Der Server (`_worker.js`) wird von Cloudflare automatisch erkannt („Advanced mode“). Er bedient `/api/…` und `/admin`; alles andere sind die Dateien aus dem Repository.

Staging (Testumgebung): Jeder andere Branch als `main` wird von Cloudflare als **Preview** veröffentlicht, mit eigener Adresse und **eigenen** Variablen (Settings → Variables and Secrets → Reiter **Preview**).
Solange die Plattform noch nicht live ist, ist der Branch **`plattform-v08`** die Testumgebung. Seine feste Adresse (der „Branch-Alias“) lautet `https://plattform-v08.<projekt>.pages.dev` – bei diesem Projekt `https://plattform-v08.stundennachweis-dhp.pages.dev`.
Cloudflare nennt bei jeder einzelnen Veröffentlichung zusätzlich eine lange Adresse mit Zahlen-Buchstaben-Kennung davor (`https://f659a7ed.plattform-v08.…`). **Verwende nie diese**, sondern immer den Branch-Alias – er bleibt gleich, und `APP_ORIGIN` (Schritt D) muss genau zu ihm passen.
Später (nach dem Livegang) kannst du für Tests einen eigenen Branch `staging` anlegen (Branch-Auswahl links oben → Name tippen → *Create branch*); die Adresse lautet dann entsprechend `https://staging.<projekt>.pages.dev`.

---

## C. Datenbank (D1) anlegen und verbinden

1. **Workers & Pages → D1 SQL Database → Create database** → Name `stundennachweis-prod` → Create.
2. Zweite Datenbank `stundennachweis-staging` für die Testumgebung.
3. Zurück im Pages-Projekt: **Settings → Bindings** (oder *Functions → D1 database bindings*) → **Add → D1 database**:
   - **Production:** Variablenname **`DB`** → `stundennachweis-prod`
   - **Preview:** Variablenname **`DB`** → `stundennachweis-staging`
4. Tabellen legst du **nicht** selbst an – der Server erstellt sie beim ersten Aufruf automatisch und **markiert die Datenbank dabei mit seiner Umgebung** („staging“ oder „production“; Sicherung, damit Test und Echtbetrieb nie dieselben Daten benutzen).
   **Reihenfolge beachten:** Rufe die Adresse der Testumgebung erst auf, **nachdem** `ENVIRONMENT` = `staging` gespeichert und neu bereitgestellt ist (Schritt D). Sonst gilt der Server noch als „Produktion“ und markiert die neue Test-Datenbank falsch; er sperrt dann alles mit der Meldung „Die Datenbank gehört zu einer anderen Umgebung“ (siehe „Wenn etwas nicht klappt“).

Optional **KI Einfüllen** (in PRO enthalten): Im selben Bereich **Add → Workers AI** → Variablenname **`AI`** (Production und Preview). Ohne dieses Binding bleibt der bisherige KI-Einrichtungs-Assistent der App aktiv.

---

## D. Geheimnisse und Variablen eintragen

### D1 · Der Entwickler-Modus: Schlüssel erzeugen und Einrichtung prüfen

Ab Server-Version 1.1.0 hat die **Testumgebung** eine eigene Seite dafür: **`<Staging-Adresse>/entwickler`**, zum Beispiel `https://plattform-v08.stundennachweis-dhp.pages.dev/entwickler`. Im Admin-Bereich gibt es dafür außerdem den Reiter **Entwickler ↗** (nur in Staging). In der App selbst führt in der Testumgebung der Menüpunkt **Menü → Konto & PRO → Entwickler-Modus** (mit der Marke TEST) direkt dorthin, auch ohne Anmeldung; in der Produktion gibt es diesen Menüpunkt nicht.

1. **Anmelden** mit dem Benutzernamen und dem Passwort für diese Testumgebung (zurzeit ein bewusst einfacher Zugang zum Testen, den Manuel gewählt hat; Groß-/Kleinschreibung, Bindestriche und Leerzeichen im Passwort sind egal). Das Passwort steht in **keiner** Datei – in der Seite steckt nur sein Prüfwert. Nach 5 Fehlversuchen gibt es eine kurze Sperre; nach 20 Minuten ohne Bedienung wirst du automatisch abgemeldet (und alle erzeugten Schlüssel sind gelöscht).
2. **„1 · Wie weit ist die Einrichtung?“** zeigt eine Liste mit ✓ / ✗ / !: Server und Datenbank, `PEPPER`, `TICKET_JWK`, `APP_ORIGIN`, E-Mail, Admin-Adresse, Zwei-Faktor, Turnstile, PayPal, KI – jeweils mit einem Hinweis, was zu tun ist. Die Liste prüft **alle 15 Sekunden von selbst**; nach „Retry deployment“ siehst du also ohne Zutun, ob es geklappt hat. Dafür liest die Seite nur `/api/config` – dort stehen nur Ja/Nein-Angaben und Zähler, nie ein Geheimnis oder deine Admin-Adresse.
3. **„2 · Schlüssel erzeugen“**: Ein Klick auf **Erzeugen & kopieren** erzeugt den Wert **in deinem Browser** und legt ihn in die Zwischenablage. Er ist auf dem Bildschirm zunächst verborgen (**Anzeigen** blendet ihn ein); daneben steht eine kurze **Prüfsumme**, damit du erkennst, welcher Wert gerade in der Zwischenablage liegt. Ein zweiter Klick auf „Erzeugen“ verlangt eine Bestätigung, damit nichts versehentlich überschrieben wird. Nichts wird gesendet oder gespeichert. Beim Abmelden oder Schließen des Tabs sind die Werte weg – du kannst sie später **nicht** wieder anzeigen (in Cloudflare sind Secrets ebenfalls nicht mehr lesbar). Hast du einen Wert verloren, erzeugst du einen neuen.
   Beim `TICKET_JWK` zeigt die Seite nach dem Neu-Bereitstellen sogar an, ob der Server **genau diesen** Schlüssel benutzt („✓ Der Server benutzt genau diesen Schlüssel“).
4. **„3 · In Cloudflare eintragen“** zeigt als Skizze, wo du was einfügst (Typ **Secret**, Name, **Strg + V**, **Save**) und listet die einfachen Variablen mit **Name kopieren / Wert kopieren** – `APP_ORIGIN` ist dort schon mit der Adresse gefüllt, auf der du gerade bist.

**Wichtig zu wissen**
- Die Seite gibt es **nur in Staging/Test** (`ENVIRONMENT` = `staging` oder `test`). In der Produktion ist sie nicht vorhanden (die Adresse liefert „Nicht gefunden“, wie jede unbekannte Adresse). Der Service Worker der App lässt die Seite in Ruhe (`/entwickler` steht in seiner Ausnahmeliste); sie wird nie zwischengespeichert, und Suchmaschinen sind ausgesperrt (`robots.txt`, `noindex`).
- **Das Login ist ein Sichtschutz, kein Tresor:** Es wird im Browser geprüft. Es hält Neugierige fern; aber in der Seite liegt nichts Geheimes, das man erbeuten könnte – die Schlüssel entstehen erst bei dir. Der echte Schutz des Systems sind die Admin-Konten mit Zwei-Faktor-Anmeldung.
- **Schlüssel für die Produktion** erzeugst du ebenfalls hier (die Werte sind nicht an die Umgebung gebunden) – aber **neue, andere** als für Staging. Alternativ funktioniert der Offline-Generator `setup/Schluessel-Generator.html` weiter.
- **Zugang erneuern** (Passwort vergessen, Passwort weitergegeben, Mitarbeiter ausgeschieden): im Ordner `source/` `node tools/dev-login.mjs` ausführen – das Passwort erscheint **einmal** in der Konsole, in `src/dev/login.json` landet nur der neue Prüfwert. Danach `node build.mjs`, die neue `dist/_worker.js` ins Repository (Datei `_worker.js`) legen. Mit der Veröffentlichung ist das alte Passwort ungültig. (Oder Claude bitten, das zu erledigen.) Soll der Zugang bewusst **einfach** sein (nur zum Testen), geht `node tools/dev-login.mjs --benutzer NAME --passwort TEXT`; das Werkzeug warnt dann. Das ist unbedenklich, solange an dem Zugang nichts Geheimes und keine echte Berechtigung hängt – in der Produktion gibt es die Seite nicht.

### D2 · Eintragen in Cloudflare

Pages-Projekt → **Settings → Variables and Secrets**. Dort gibt es zwei Reiter: **Production** und **Preview**. Trage in **beiden** ein (Werte unterscheiden sich, siehe Spalten).

### Geheimnisse (Typ **Secret**)

| Name | Wert | Woher |
|---|---|---|
| `PEPPER` | zufälliger Text | **Entwickler-Modus** (Schritt D1) → „Erzeugen & kopieren“. Oder offline: `setup/Schluessel-Generator.html` → Feld 1. **Pro Umgebung einen eigenen** erzeugen. **Nach dem Start nie mehr ändern!** |
| `TICKET_JWK` | Signatur-Schlüssel | Derselbe Entwickler-Modus bzw. Generator → zweiter Schlüssel. Pro Umgebung einen eigenen. |
| `RESEND_API_KEY` | `re_…` | Schritt E |
| `PAYPAL_CLIENT_SECRET` | PayPal-Secret | Schritt G (Production = **Live**, Preview = **Sandbox**) |
| `TURNSTILE_SECRET` | Secret-Key | Schritt F |

> Der **Entwickler-Modus** und der Offline-**Schlüssel-Generator** erzeugen alles nur im Browser, es wird nichts gesendet. Die Werte nie per Chat/E-Mail weitergeben und nicht in GitHub speichern – du fügst sie selbst per Strg + V in Cloudflare ein.

### Variablen (Typ **Plaintext**)

| Name | Production | Preview (Staging) |
|---|---|---|
| `ENVIRONMENT` | `production` | `staging` |
| `APP_ORIGIN` | `https://app.deinedomain.at` (ohne `/` am Ende) | die Branch-Adresse der Testumgebung, z. B. `https://plattform-v08.stundennachweis-dhp.pages.dev` (Entwickler-Modus füllt sie für dich) |
| `EMAIL_MODE` | `resend` | `resend` (oder `log`, siehe unten; fehlt die Variable, aber `RESEND_API_KEY` ist gesetzt, gilt automatisch `resend`) |
| `EMAIL_FROM` | `Stundennachweis <no-reply@deinedomain.at>` | `onboarding@resend.dev` (nur Test) |
| `ADMIN_EMAILS` | deine E-Mail-Adresse | deine E-Mail-Adresse |
| `PAYPAL_CLIENT_ID` | Client-ID der **Live**-App | Client-ID der **Sandbox**-App |
| `TURNSTILE_SITEKEY` | Site-Key | Site-Key |

Optional (Standardwerte stehen in Klammern): `TRIAL_HOURS` (168 = 7 Tage), `SESSION_DAYS` (30), `PAYMENT_GRACE_DAYS` (3 Tage Kulanz bei Zahlungsproblemen), `OFFLINE_GRACE_HOURS` (72), `AI_DAILY_LIMIT` (30 Auswertungen pro Nutzer und Tag), `HIBP_CHECK` (`1` = Passwörter gegen bekannte Datenlecks prüfen), `ALLOWED_ORIGINS` (weitere erlaubte Adressen, durch Komma getrennt).

`PAYPAL_PLAN_MONTHLY`, `PAYPAL_PLAN_YEARLY` und `PAYPAL_WEBHOOK_ID` **leer lassen** – die legt der Admin-Bereich in Schritt G automatisch an.

> **Sicherheitsnetz:** Eine Umgebung, deren `ENVIRONMENT` nicht `staging` oder `test` heißt, gilt immer als **Produktion**. Dort sind Testlabor und Zeitverschiebung gesperrt, PayPal spricht nur mit dem Live-System. In Staging ist es umgekehrt: nur Sandbox, nie echtes Geld.

Nach dem Eintragen: **Deployments → … → Retry deployment** (oder einen neuen Commit machen), damit die Werte wirken.

**Staging ohne E-Mail-Dienst:** Mit `EMAIL_MODE=log` werden Mails nicht verschickt, sondern in der Datenbank abgelegt – die Prüfliste des Entwickler-Modus zeigt das als „Testmodus“. Du liest den Bestätigungslink dann in der D1-Konsole (für deinen eigenen Admin-Zugang ist es einfacher, Schritt E mit `onboarding@resend.dev` als Absender einzurichten: Mails kommen dann in deinem Postfach an):
`SELECT created_at, to_email, subject, body FROM email_outbox ORDER BY created_at DESC LIMIT 5;`
In **Produktion** ist `log` nicht erlaubt (der Server verschickt dort keine Mails im Log-Modus, die Registrierung ist erst nach der E-Mail-Einrichtung möglich).

---

## E. E-Mail-Versand (Resend)

1. Konto auf **resend.com** (kostenlos).
2. **Domains → Add Domain** → deine Domain. Resend zeigt DNS-Einträge (SPF/DKIM); bei Cloudflare-DNS kannst du sie mit „Auto configure“ eintragen lassen. Warten, bis „Verified“ dasteht.
3. **API Keys → Create API Key** (nur „Sending access“) → Wert `re_…` in Cloudflare als Secret `RESEND_API_KEY`.
4. `EMAIL_FROM` auf eine Adresse deiner Domain setzen.

Ohne verifizierte Domain kann Resend nur an dich selbst senden – für den echten Betrieb ist die Domain nötig.

---

## F. Roboter-Schutz (Turnstile)

Cloudflare-Dashboard → **Turnstile → Add widget** → Name beliebig, **Hostnames:** deine Domain **und** `<projekt>.pages.dev` → Widget Mode „Managed“. Du bekommst **Site Key** (→ `TURNSTILE_SITEKEY`) und **Secret Key** (→ `TURNSTILE_SECRET`).
Ohne Turnstile funktioniert die Registrierung auch – nur ohne Roboter-Schutz (der Admin-Bereich weist darauf hin).

---

## G. PayPal einrichten

1. **developer.paypal.com → Apps & Credentials.**
2. **Sandbox** (für Staging): *Create App* → Client ID und Secret kopieren → in Cloudflare **Preview**.
   Außerdem unter **Sandbox → Accounts** einen **Personal**-Testkäufer ansehen (E-Mail/Passwort) – damit bezahlst du beim Testen mit Spielgeld.
3. **Live** (für Produktion): Schalter auf **Live** → *Create App* → Client ID und Secret → in Cloudflare **Production**.
   Dein PayPal-Konto muss ein **Business-Konto** sein; „Subscriptions“ muss für Live freigeschaltet sein (PayPal verlangt dafür ggf. eine Verifizierung).
4. Danach im **Admin-Bereich → System → „PayPal einrichten / prüfen“** klicken. Der Server legt selbst an: das Produkt „Stundennachweis PRO“, die Tarife **3,49 €/Monat** und **34,90 €/Jahr** sowie den **Webhook** (`<APP_ORIGIN>/api/paypal/webhook`). Alles wird nur einmal angelegt; erneutes Klicken prüft nur.
5. PRO wird **ausschließlich** freigeschaltet, wenn PayPal die Zahlung per Webhook serverseitig bestätigt hat – nie wegen einer Meldung aus der App oder dem Browser.

---

## H. Dein Admin-Zugang

1. Rufe deine App-Adresse auf → **Anmelden → Registrieren** mit der E-Mail aus `ADMIN_EMAILS` → Bestätigungslink aus der Mail antippen → anmelden. (In Staging muss dafür der E-Mail-Versand eingerichtet sein oder du liest die Mail aus der Datenbank – siehe Ende von Schritt D. Der Entwickler-Modus zeigt dir in der Prüfliste, ob `ADMIN_EMAILS` und der E-Mail-Versand stehen.)
2. Menü → **Konto & PRO → Konto & Sicherheit → Zwei-Faktor-Anmeldung → Einrichtung starten**. Schlüssel in eine Authenticator-App (Google/Microsoft Authenticator, Apple-Passwörter) eintragen, Code eingeben. Für den Admin-Bereich ist Zwei-Faktor **Pflicht**; der Code wird alle 12 Stunden erneut verlangt.
3. Menü → **Konto & PRO → Admin-Bereich** (oder direkt `/admin`).
4. Gib dir selbst **PRO unbegrenzt**: Admin → *Nutzer* → dein Konto öffnen → **Lizenz vergeben …** → Art `LIFETIME`, Haken „dauerhaft“ gesetzt lassen → **Vergeben**.
5. **Zwei-Faktor-Gerät verloren?** In der Cloudflare-D1-Konsole ausführen (E-Mail anpassen), danach normal anmelden und Zwei-Faktor neu einrichten:
   `UPDATE users SET totp_enabled = 0, totp_secret_enc = NULL, totp_last_step = 0 WHERE email_norm = 'deine@mail.at';`

Im Admin-Bereich findest du: Übersicht (Kennzahlen, Einnahmen), Nutzer (Testphase, Abo, Lizenz, Dropbox verbunden/seit wann), **Lizenzen & Codes** (LIFETIME, ONE YEAR, 30 DAYS, FRIEND, BETA TESTER), Zahlungen, Protokoll, System und – nur in Staging – das **Testlabor** sowie den Reiter **Entwickler ↗** (öffnet den Entwickler-Modus).

---

## I. Cloud-Anmeldungen (Dropbox / Google / OneDrive) für die neue Adresse

Die Anmeldung bei Dropbox, Google und Microsoft kehrt zur **Adresse der App** zurück. Diese neue Adresse musst du dort erlauben (die alte `sipe99.github.io/asdfasdf/` darfst du stehen lassen):

- **Dropbox:** dropbox.com/developers/apps → deine App → **Settings → Redirect URIs** → `https://app.deinedomain.at/` hinzufügen (mit `/` am Ende).
- **Google:** console.cloud.google.com → APIs & Services → Credentials → OAuth-Client → **Authorized redirect URIs** → dieselbe Adresse. (Bei Staging die `pages.dev`-Adresse ebenfalls.)
- **Microsoft/OneDrive:** Entra-Admin-Center → App-Registrierung → Authentication → Redirect URI (Typ „Single-page application“).

Die Dropbox-Zugangsschlüssel bleiben wie bisher **auf dem Gerät** der Nutzer. Der Server erfährt nur „verbunden: ja/nein“, „seit wann“ und – wenn der Nutzer es freigibt – die Dropbox-Kontonummer (Konto & Sicherheit → Haken „Meine Dropbox-Kennung für den Support sichtbar machen“).

---

## J. Rechtstexte ausfüllen (wichtig!)

In `legal/impressum.html`, `legal/datenschutz.html` und `legal/agb.html` sind alle Stellen, die du ausfüllen musst, **orange markiert**. Lies sie durch, ergänze deine Angaben (Name, Anschrift, E-Mail, UID falls vorhanden …) und lösche den gelben „Entwurf“-Kasten. Die Texte beschreiben, was die App tatsächlich tut (Server speichert nur Konto, Testphase, Abo, Lizenzen; PayPal, Resend, Cloudflare als Auftragsverarbeiter) – sie sind **Entwürfe und keine Rechtsberatung**. Bitte vor dem Start von einer Fachperson prüfen lassen (z. B. Wirtschaftskammer-Rechtsservice).
Ändern kannst du sie direkt auf GitHub (Datei öffnen → Stift-Symbol) oder per Upload wie in Schritt A.

---

## K. Abnahme in Staging (mit Testgeld)

Alles auf der **Staging-Adresse** (Preview) durchspielen, bevor Live geschaltet wird:

1. **Admin → Testlabor** öffnen (gibt es nur in Staging). Dort kannst du Testkonten anlegen, Zeit verschieben (Testphase „läuft ab“ in Sekunden), Zahlungen simulieren (abonnieren, bezahlen, verlängern, fehlschlagen, kündigen, zurückerstatten), Codes erzeugen/einlösen und **alles zurücksetzen** (löscht nur Testdaten).
2. Mit einem echten Konto in Staging: registrieren → Mail → bestätigen → 7 Tage PRO sichtbar (Kopfzeile „PRO-Test · 6 T 23 Std“).
3. **PRO-Seite → Abo wählen** → PayPal-Sandbox → mit dem Test-Käufer bezahlen → zurück in die App: PRO wird erst frei, wenn der Webhook die Zahlung bestätigt hat (meist Sekunden).
4. Admin → Zahlungen: die Zahlung erscheint. Admin → System: Webhook-Aktivität grün.
5. Code erzeugen (Lizenzen & Codes) → in der App einlösen (Menü → Konto & PRO → Aktivierungscode einlösen).

---

## L. Live schalten

- [ ] Production-Variablen und -Geheimnisse vollständig (Schritt D), **Live**-PayPal-Zugang, Domain verifiziert.
- [ ] Admin → System: Umgebung **PRODUCTION**, Datenbank-Kennung **PRODUCTION**, alle Punkte grün, Hinweise leer.
- [ ] **System → „PayPal einrichten / prüfen“** (legt Live-Tarife und Webhook an).
- [ ] Rechtstexte ausgefüllt (Schritt J).
- [ ] Eine echte Zahlung mit kleinem Betrag selbst testen und danach das Abo kündigen (PayPal-Konto → Zahlungen → Abos).
- [ ] GitHub Pages abschalten (siehe Hinweis in Schritt A), sonst bleibt die alte Version ohne Sperren erreichbar.

---

## Betrieb

- **App aktualisieren:** wie bisher mit „App-Update / GitHub“ in der App (ersetzt `index.html`). Cloudflare veröffentlicht automatisch. Die Sicherheitsrichtlinie des Servers passt sich an die neue Datei an – es ist **kein** Neubau des Servers nötig.
- **Server aktualisieren:** `_worker.js` im Repository ersetzen (siehe `source/`, Befehl `node build.mjs`).
- **Sicherung der Konten-Datenbank:** Cloudflare D1 hat „Time Travel“ (Wiederherstellung auf einen früheren Zeitpunkt; je nach Tarif 7 bzw. 30 Tage). Zusätzlich regelmäßig einen **Export** der Datenbank ziehen (D1 → Datenbank → Export bzw. `wrangler d1 export`).
- **Datenschutz-Auskunft/Löschung:** Nutzer können in der App unter „Konto & Sicherheit“ ihre Kontodaten herunterladen und das Konto löschen. Als Admin kannst du dasselbe im Nutzer-Detail tun.
- **Kosten im Blick:** Der Free-Tarif von Cloudflare hat Tageslimits (u. a. 100.000 Anfragen/Tag). Das reicht für den Start. **Wichtig:** Auf dem Free-Tarif gilt ein sehr knappes CPU-Limit pro Anfrage; das Prüfen eines Passworts (PBKDF2, 100.000 Runden, bewusst rechenintensiv) kann es überschreiten. Das konnte hier **nicht** getestet werden (kein Zugriff auf Cloudflare). Meldet Cloudflare beim Anmelden/Registrieren „Worker exceeded resource limits“ (Fehler 1102), den Tarif **Workers Paid** (ca. 5 USD/Monat) aktivieren – dann ist es gelöst. Die Rundenzahl zu senken (`PBKDF2_ITER`) schwächt den Passwortschutz und wird nicht empfohlen.

## Wenn etwas nicht klappt

| Problem | Ursache / Lösung |
|---|---|
| App zeigt weiter keine Konten | `_worker.js` fehlt im Repository, oder das Cloudflare-Projekt zeigt auf den falschen Branch/Ordner. `https://deine-adresse/api/config` muss JSON anzeigen. |
| „Der Server ist noch nicht fertig eingerichtet“ | `APP_ORIGIN`, `PEPPER`, `TICKET_JWK` oder E-Mail fehlt. Admin → System zeigt, was fehlt. |
| Entwickler-Seite zeigt „Nicht gefunden“ | Absicht in der Produktion. In der Testumgebung muss `ENVIRONMENT` = `staging` (oder `test`) gesetzt sein und der Branch die neue `_worker.js` enthalten (Server-Version ≥ 1.1.0, siehe `/api/health`). Die Adresse genau so tippen: `/entwickler`. |
| Entwickler-Seite: „Die Datenbank ist nicht verbunden“ | Schritt C: bei **Preview** fehlt das D1-Binding `DB`. Nach dem Eintragen neu bereitstellen. |
| Server-Antwort / Entwickler-Seite: „Die Datenbank gehört zu einer anderen Umgebung (production) als dieser Server (staging)“ | Der Schutz hat gewirkt: Server und Datenbank passen nicht zusammen. **Ursache 1:** Bei **Preview** hängt die Datenbank der Produktion. → Staging-Datenbank verbinden (Schritt C). **Ursache 2** (kommt vor, wenn die Test-Adresse aufgerufen wurde, bevor `ENVIRONMENT` = `staging` galt): die richtige, **noch leere** Staging-Datenbank steht auf „production“. → Cloudflare → **D1 SQL Database** → `stundennachweis-staging` → **Console** → `SELECT * FROM settings;` (zeigt `environment`), dann einmal `UPDATE settings SET value='staging' WHERE key='environment';` ausführen. Ab Server 1.1.1 liest der Server die Markierung bei jeder Anfrage neu, solange sie nicht passt – es genügt dann **„Neu prüfen“** auf der Entwickler-Seite, eine neue Bereitstellung ist nicht nötig (bei älteren Versionen: neu bereitstellen). Nur bei einer leeren Test-Datenbank so vorgehen – bei Datenbanken mit echten Konten nie die Markierung ändern, sondern die richtige Datenbank verbinden. |
| Entwickler-Seite: Punkt bleibt ✗, obwohl eingetragen | Änderungen an Variablen/Secrets gelten erst nach **Deployments → Retry deployment**. Außerdem: Eintrag unter dem richtigen Reiter (**Preview** für diese Testumgebung)? |
| Keine Bestätigungs-Mail | Resend-Domain nicht verifiziert, `EMAIL_FROM` passt nicht zur Domain, Spam-Ordner. |
| PayPal-Zahlung geht durch, PRO bleibt aus | Webhook fehlt/falsche Adresse → Admin → System → „PayPal einrichten / prüfen“; unter Zahlungen/Protokoll nachsehen. |
| Dropbox-Anmeldung klappt auf der neuen Adresse nicht | Redirect-URI in der Dropbox-Konsole fehlt (Schritt I). |
| Admin-Bereich: „Sicherheitscode“ | Normal: alle 12 Stunden. Code der Authenticator-App eingeben. |
| Seite bleibt weiß / App lädt nicht, im Browser-Konsolenfehler „Content Security Policy“ | Cloudflare verändert die Seite automatisch (z. B. „Rocket Loader“, „Auto Minify“ oder eingefügte Analyse-Skripte). Im Cloudflare-Dashboard für die Domain unter **Speed → Optimization** „Rocket Loader“ und „Auto Minify“ ausschalten; bei Pages unter **Settings → Web Analytics** die automatische Einbindung ausschalten. Die Sicherheitsrichtlinie erlaubt nur genau die Skripte der App. |
