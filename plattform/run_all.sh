#!/bin/sh
# Führt ALLE automatischen Tests nacheinander aus (frisch gestartete Test-Server) und schreibt eine Zusammenfassung nach tests/ergebnis.txt.
# Aufruf (im Ordner „platform“): sh run_all.sh        – Voraussetzung: Node 22 und Playwright mit Chromium (wie in dieser Arbeitsumgebung).
cd "$(dirname "$0")" || exit 1
OUT=tests/ergebnis.txt
LOG=${LOGDIR:-/tmp}/run_all
mkdir -p "$LOG"
: > "$OUT"
say() { echo "$@" | tee -a "$OUT"; }
FAILS=0
clr() {    # Anmelde-Zähler leeren (feste 15-Minuten-Fenster: Gruppen sollen sich nicht gegenseitig ausbremsen)
  for p in 8787 8788; do curl -s "http://localhost:$p/api/config" > /dev/null 2>&1; curl -s -X POST -H 'content-type: application/json' -d '{"sql":"delete from rate_limits"}' "http://localhost:$p/__dev/exec" > /dev/null 2>&1; done
}
summ() {   # Name, Logdatei
  line=$(grep -E "(bestanden, [0-9]+ fehlgeschlagen)" "$2" | tail -1)
  [ -z "$line" ] && line="KEINE ZUSAMMENFASSUNG (Abbruch?)" && FAILS=$((FAILS+1))
  case "$line" in *" 0 fehlgeschlagen"*) ;; *"KEINE"*) ;; *) FAILS=$((FAILS+1));; esac
  say "$1: $line"
}
say "Testlauf $(date '+%Y-%m-%d %H:%M:%S')"
node build.mjs > "$LOG/build.log" 2>&1 || { say "Server-Build FEHLGESCHLAGEN"; exit 1; }
node --no-warnings app/build_app.mjs > "$LOG/build_app.log" 2>&1 || { say "App-Build FEHLGESCHLAGEN"; exit 1; }
say "Build: $(tail -1 "$LOG/build.log") | $(tail -1 "$LOG/build_app.log")"
node --no-warnings tests/run.mjs > "$LOG/server.log" 2>&1;           summ "Server-Tests (Konten, Zahlungen, Codes, Sicherheit, Admin, Testlabor)" "$LOG/server.log"
node tests/sync-engine.cjs > "$LOG/sync.log" 2>&1;                    summ "Abgleich-Engine (Dropbox-Nachbau, ohne Browser: Speichern, Konflikte, erster Kontakt, Aufräumen)" "$LOG/sync.log"
pkill -f "dev/server.mjs" 2>/dev/null; sleep 1
(PORT=8787 nohup node --no-warnings dev/server.mjs > "$LOG/dev1.log" 2>&1 &)
(PORT=8788 FAKE_AI=1 nohup node --no-warnings dev/server.mjs > "$LOG/dev2.log" 2>&1 &)
sleep 3
rm -f ${SHOTS:-${TMPDIR:-/tmp}/stundennachweis-shots}/.admin-secret.json
node --no-warnings e2e/admin.e2e.mjs > "$LOG/admin.log" 2>&1;        summ "Browser: Admin-Bereich" "$LOG/admin.log"
clr; node --no-warnings e2e/client.e2e.mjs > "$LOG/client1.log" 2>&1;     summ "Browser: App Teil 1 (Start, Registrieren, Testphase)" "$LOG/client1.log"
clr; node --no-warnings e2e/client2.e2e.mjs > "$LOG/client2.log" 2>&1;    summ "Browser: App Teil 2 (Uhr, Testphase, PayPal, Codes, Konto)" "$LOG/client2.log"
clr; node --no-warnings e2e/client3.e2e.mjs "Kontowechsel" > "$LOG/client3a.log" 2>&1; summ "Browser: Kontowechsel am Gerät" "$LOG/client3a.log"
clr; node --no-warnings e2e/client3.e2e.mjs "Admin im" > "$LOG/client3b.log" 2>&1;     summ "Browser: Admin im Menü" "$LOG/client3b.log"
clr; node --no-warnings e2e/client3.e2e.mjs "Manipulierte" > "$LOG/client3f.log" 2>&1; summ "Browser: Manipulierte Sicherungsdatei / Browser-Speicher (Szenario 12)" "$LOG/client3f.log"
clr; node --no-warnings e2e/client3.e2e.mjs "Lizenz nach" > "$LOG/client3g.log" 2>&1; summ "Browser: Lizenz nach Gerätewechsel (Szenario 15)" "$LOG/client3g.log"
clr; node --no-warnings e2e/client3.e2e.mjs "Ohne Plattform" > "$LOG/client3c.log" 2>&1; summ "Browser: App ohne Plattform-Server" "$LOG/client3c.log"
node --no-warnings e2e/client3.e2e.mjs "Offline" > "$LOG/client3d.log" 2>&1;      summ "Browser: Offline-Start / Service Worker" "$LOG/client3d.log"
node --no-warnings e2e/backup.e2e.mjs > "$LOG/backup.log" 2>&1;            summ "Browser: Sicherung (Daten hochladen, neue Dropbox, Abmelden-Warnung)" "$LOG/backup.log"
node --no-warnings e2e/absence.e2e.mjs > "$LOG/absence.log" 2>&1;          summ "Browser: Urlaub (blau), Krankenstand (rot), Feiertag (gelb, zählt aufs Soll, Zuschlag-Hinweis): Eintragsfenster, Kalender, Monat, Woche, Start" "$LOG/absence.log"
node --no-warnings e2e/leave.e2e.mjs > "$LOG/leave.log" 2>&1;            summ "Browser: Eintragsfenster verlassen (Rückfrage bei ungespeicherten Eingaben: Kreuz, daneben tippen, Speichern, Verwerfen)" "$LOG/leave.log"
clr; ORIGIN=http://localhost:8788 node --no-warnings e2e/client3.e2e.mjs "KI" > "$LOG/client3e.log" 2>&1; summ "Browser: KI über die Plattform (Attrappen-KI)" "$LOG/client3e.log"
clr; node --no-warnings e2e/visual.mjs > "$LOG/visual.log" 2>&1;          summ "Browser: Sichtprüfung (Layout, Hell/Dunkel, 320–1280 px)" "$LOG/visual.log"
node --no-warnings e2e/delivery.e2e.mjs > "$LOG/delivery.log" 2>&1;  summ "Browser: Auslieferung der Dateien (Pages-Nachbau: keine Schleife, 304, nur freigegebene Dateien)" "$LOG/delivery.log"
node --no-warnings e2e/legal.e2e.mjs > "$LOG/legal.log" 2>&1;          summ "Browser: Rechtstexte (Entwurf, Handy, hell/dunkel, Kontrast)" "$LOG/legal.log"
node --no-warnings e2e/keygen.e2e.mjs > "$LOG/keygen.log" 2>&1;      summ "Browser: Schlüssel-Generator (setup/Schluessel-Generator.html)" "$LOG/keygen.log"
node --no-warnings e2e/dev.e2e.mjs > "$LOG/dev.log" 2>&1;            summ "Browser: Entwickler-Seite (/entwickler: Anmeldung, Prüfliste, Schlüssel, Abmeldung, Layout)" "$LOG/dev.log"
clr; node --no-warnings e2e/fitness.e2e.mjs > "$LOG/fitness.log" 2>&1; summ "Browser: Fitness & Gesundheit 2.0 (Daten, Timer, Speicherung, Plan, Darstellung, Kontowechsel)" "$LOG/fitness.log"
pkill -f "dev/server.mjs" 2>/dev/null
say "Fehlgeschlagene oder abgebrochene Testgruppen: $FAILS"
exit $FAILS
