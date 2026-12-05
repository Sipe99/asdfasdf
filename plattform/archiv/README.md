# Archiv: alte Regressionstests (Version 0.5–0.7)

`regression-v05-v07.tar.gz` enthält die Testgruppen, mit denen die Funktionen der App bis Version 0.7 abgesichert wurden
(Diäten nach Kollektivvertrag, Uhr, Kollegen, KI-Assistent, GitHub-Update, Postleitzahlen-Suche, Cloud-Abgleich, Layout, Kontrast).
Beim Wechsel auf Version 0.8 liefen sie am 4. 12. 2026 gegen die neue App-Datei: **1 230 Prüfungen, 0 Fehler** (siehe `docs/TESTBERICHT.md`).

**Stand: Archiv, nicht sofort lauffähig.** Die Skripte (Python/Playwright und Node) stammen aus der Entwicklungsumgebung und haben feste Pfade:
- `SP = "…/scratchpad/"` (Arbeitsordner für Kopien und Bilder) und
- `SRC = "/mnt/user-data/outputs/zeiterfassung-prototyp.html"` (die zu prüfende App-Datei; für 0.8 war das `app/index.html`).
Außerdem brauchen sie `FIXED_NOW` und `PYTHONPATH=fakeclock` (feste Uhrzeit), siehe `run_v08_regress.sh` (Ablauf und Reihenfolge; dauerte etwa 11 Minuten).

**Nächster sinnvoller Auftrag:** die Gruppen portabel machen (Pfade aus Umgebungsvariablen bzw. relativ zum Ordner), nach `plattform/regression/`
entpacken und in `run_all.sh` einbinden. Bis dahin gilt: Ändert sich etwas an Diäten, Uhr, Kollegen, KI, Sync oder PLZ-Suche, die passende
Gruppe aus dem Archiv holen, die Pfade anpassen und laufen lassen.
