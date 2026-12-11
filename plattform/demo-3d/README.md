# 3D-Übungsdemo (Prototyp)

Eigenständige, isolierte Demo für eine realistische 3D-Darstellung von Kraftübungen.
**Sie ist nicht in die Stunden-App eingebunden** und verändert dort nichts: kein gemeinsamer Code,
keine gemeinsamen Daten, kein Eintrag im Build, im Service Worker oder auf dem Server.
Die Einbindung in den Fitnessbereich erfolgt erst nach ausdrücklicher Freigabe (Plan siehe unten).

## Starten

Die Seite braucht einen Webserver (ES-Module laden nicht über `file://`):

```sh
cd plattform/demo-3d
python3 -m http.server 8765
# Browser: http://127.0.0.1:8765/
```

Es gibt keinen Build-Schritt. Alle Dateien liegen fertig im Ordner.

## Was die Demo kann

| Bereich | Umfang |
|---|---|
| Übungen | Kniebeuge, Kreuzheben (Langhantel), Liegestütz, Bizepscurl (Kurzhanteln), Ausfallschritt im Wechsel rechts/links |
| Figur | Realistische Ganzkörperfigur mit 80 Knochen (jeder Finger mit 3 Gliedern, ein Zehengelenk je Fuß, Augen); wahlweise mit Sportkleidung oder barfuß mit freiem Oberkörper |
| Bewegung | Prozedural berechnet: Zweiknochen-IK für Arme und Beine, Fußabrollen (Ferse, Ballen, Zehen), Knie über der Fußspitze, Körperschwerpunkt über der Standfläche, Atmung, Lidschlag; Übergänge mit ruckfreien Kurven (minimaler Ruck) |
| Hände | Griffe aus Hautkontakt berechnet, um die echten Gelenkachsen der Fingerknochen: Die Finger schließen sich gekoppelt (Grundgelenk voraus, Mittel- und Endgelenk folgen) und jedes Glied hält an, sobald seine Haut den Griff berührt (Abstand unter 1 mm, ohne Eindringen). Der kleine Finger schließt etwas früher, der Daumen zuletzt; der Daumen umschließt die Stange. Liegestütz: Handfläche und Finger liegen flach auf dem Boden. Ausfallschritt: die Hand liegt an der Hüfte und wird mit der Haut mitgeführt. Beim Ablegen der Langhantel lösen sich die Finger kurz und greifen neu |
| Kamera | 360° drehen, zoomen, verschieben; Ansichten Standard / Vorne / Seite / Hinten; Zurücksetzen; der Ausschnitt wird aus dem gesamten Bewegungsraum berechnet, damit die Figur nie angeschnitten wird |
| Wiedergabe | Start, Pause, Fortsetzen, Zurücksetzen; Tempo 25/50/75/100 % (weich überblendet); Fortschrittsleiste zum Ziehen; jede Phase lässt sich anwählen und in Schleife wiederholen, ohne Sprung |
| Muskeln | Zuschaltbare Einfärbung von 12 Körperregionen; Stärke folgt der Bewegungsphase; Liste mit Haupt- und Hilfsmuskeln |
| Vergleich | Richtige Ausführung neben einem typischen Fehlerbild (3–5 je Übung) mit Markierung der Fehlerstelle und Erklärung |
| Darstellung | Hell/dunkel nach Systemeinstellung; Qualität Automatisch / Hoch / Mittel / Niedrig |
| Geräte | Desktop, Mac, Smartphone hoch und quer; Maus, Touch und Tastatur (Leertaste, Pfeiltasten) |

### Adressparameter (für Tests und direkte Links)

`ex=squat|deadlift|pushup|curl|lunge` · `fault=<Fehlerbild>` · `vergleich=1` · `muskeln=1` ·
`fig=athlete|athlete-bare` · `view=schraeg|vorn|seite|hinten` · `q=hoch|mittel|niedrig` ·
`t=<Sekunden>` · `play=0` · `speed=0.25|0.5|0.75|1`

## Aufbau

```
index.html            Seite (Bühne, Steuerleiste, Seitenleiste); lädt three.js über eine Import-Map
styles.css            Gestaltung, hell/dunkel, Smartphone hoch/quer
src/main.js           Steuerung: Zustand, Laden, Bildschleife, Vergleich, Qualität, Tastatur, Adressparameter
src/ui.js             Oberfläche (nur DOM, meldet Bedienung an main.js)
src/stage.js          Renderer, Licht, Boden, Schatten, Qualitätsstufen, Bildaufteilung für den Vergleich
src/camera.js         Kamera mit Ansichten, automatischem Ausschnitt und ruckfreier Fahrt
src/animator.js       Zeitachse: Tempo, Schleife, Springen, Phasenschleife
src/loader.js         Laden der Figur mit Fortschrittsanzeige (Bytes)
src/figure.js         Figur, Materialien, Texturen, Unterteilung der Oberfläche
src/rig.js            Skelett-Zugriff, Ruhelage, Gelenkgrenzen
src/pose.js           Pose-Löser: Becken, Wirbelsäule, IK, Füße, Hände, Finger, Kopf, Augen
src/hand.js           Hände: Gelenkachsen, Hautkontakt mit Griff, Boden und Körper, Schließbewegung
src/subdivide.js      Glättung der Oberfläche (für Qualität Hoch/Mittel)
src/muscles.js        Muskelregionen auf der Haut (Gewichte je Eckpunkt + Shader)
src/markers.js        Markierungen der Fehlerstellen
src/equipment.js      Langhantel und Kurzhanteln
src/exercises/*.js    Je Übung: Phasen, Fehlerbilder, Bewegungsberechnung, Muskelanteile
vendor/three/         three.js r187 (gebündelt) + Lizenz
vendor/three-cdn/     Zusatzmodule vom CDN – nur für die Vorschau als claude.ai-Artefakt
assets/               Figuren (GLB), Texturen (WebP, 1024 und 2048 px), manifest.json, Lizenz
tools/                Erzeugen von assets/ und vendor/, Fassung für die Artefakt-Vorschau (nur zum Bauen)
test/                 Automatische Prüfung und Bildschirmfotos (wird nicht ausgeliefert)
```

three.js wird über die Namen `three` und `three-addons` eingebunden (Import-Map in `index.html`).
So lässt sich die Quelle austauschen, ohne den Code zu ändern.

Jede Übung ist ein eigenes Modul mit derselben Schnittstelle (`info`, `phases`, `faults`, `pose`, `muscles`).
Eine neue Übung braucht nur eine neue Datei in `src/exercises/` und einen Eintrag in `index.js`.

## Datenmenge

| Teil | Größe |
|---|---|
| three.js (gebündelt) | 817 KB (gepackt 208 KB) |
| Eigener Code | 204 KB (gepackt 64 KB) |
| Figur mit Kleidung, Texturen 1024 px (Mittel/Niedrig) | 1,0 MB |
| Figur mit Kleidung, Texturen 2048 px (Hoch) | 3,0 MB |
| Figur barfuß, Texturen 1024 / 2048 px | 0,9 / 2,5 MB |

Geladen wird nur die gewählte Figur in der gewählten Texturgröße.

## Prüfung

```sh
cd plattform/demo-3d
python3 -m http.server 8765 &
node test/demo.test.mjs
```

Der Test startet Chromium ohne Grafikkarte (SwiftShader) und prüft 72 Punkte, unter anderem:

- Für jede Übung und jedes Fehlerbild: Gelenkgrenzen eingehalten, keine Gelenkgeschwindigkeit über 4,5 m/s (kein Ruck), nahtloser Übergang am Schleifenende, Standfüße und aufgestützte Hände bewegen sich nicht (kein Rutschen).
- Haut dringt nicht in den Boden ein; die Hantelstange dringt nicht in den Körper ein.
- Hände, gemessen an den Hautpunkten der gezeichneten Figur: Langhantel- und Kurzhantelgriff ohne Eindringen, jede Fingerkuppe liegt am Griff an (gemessen 0,7–1,1 mm Luft); beim Ablegen löst sich der Griff und schließt wieder, ohne die Stange zu durchdringen; Liegestütz: alle Fingerkuppen liegen auf dem Boden; Ausfallschritt: die Handfläche liegt an der Hüfte.
- Kamera: die ganze Bewegung bleibt in allen vier Ansichten im Bild (Desktop und Smartphone).
- Tempo, Springen, Phasenschleife und Tempowechsel ohne Sprung.
- Alle Bedienelemente: Übung, Start, Pause, Tempo, Phase, Zurücksetzen, Muskeln, Vergleich, Ansicht, Kamera mit der Maus, Figur, Qualität.
- Keine Fehler in der Konsole; Smartphone hoch und quer ohne seitliches Verschieben, Tippflächen groß genug, dunkles Design.

## Grenzen (ehrlich)

- **Animation ist berechnet, nicht per Motion-Capture aufgenommen.** Sie folgt biomechanischen Regeln und ist geprüft, wirkt aber gleichmäßiger als eine echte Person.
- **Muskeln sind eingefärbte Körperregionen**, kein anatomisches Muskelmodell. Die Stärke ist eine Schätzung je Phase, keine Messung.
- Haut und Gelenke verformen sich mit linearem Skinning: an Knie, Ellbogen und Schulter entstehen in Extremstellungen leichte Volumenverluste. Kein Muskelspiel unter der Haut, keine Kleidungssimulation.
- Kein Subsurface-Scattering der Haut; Haare sind modelliert und texturiert, keine einzelnen Strähnen.
- Zehen: das Modell hat ein Zehengelenk je Fuß, nicht je Zehe. Die Zehen beugen sich gemeinsam.
- Bodenkontakt: An stark gebeugten Stellen tauchen Haut oder Schuhsohle wenige Millimeter in den Boden ein: Schuhsohle an der Zehenbeuge bis 7 mm (Liegestütz) bzw. 4 mm (hinterer Fuß beim Ausfallschritt). In Wirklichkeit geben Haut und Sohle dort nach; im Modell verformen sie sich nicht.
- **Hände:** Haut und Polster sind starr. Die Finger halten an, sobald die Haut den Griff berührt, statt sich anzudrücken. Deshalb beugt sich der kleine Finger an der Stange im Grundgelenk kaum (etwa 6°), weil sein dickes Polster zuerst anliegt. Die Griffe werden einmal je Hand und Griffart berechnet (rund 10–35 ms) und dann als Tabelle abgespielt, nicht in jedem Bild neu. Beim Ausfallschritt mit der barfüßigen Figur verformt sich die Haut in der Hüftbeuge stärker: Im tiefsten Schritt heben sich dort einzelne Finger bis etwa 12 mm ab oder sinken bis 3 mm ein (bekleidete Figur: Finger 0,7–1,1 mm über der Fläche). Das Lösen und Neugreifen beim Ablegen ist eine feste Bewegung, keine Physik.
- Die Fehlerbilder zeigen je einen typischen Fehler, nicht alle Varianten. Hinweis in der Demo: Körper sind verschieden, Abweichungen sind nicht automatisch falsch.
- Automatisch geprüft wurde nur in Chromium ohne Grafikkarte. **Auf einem echten iPhone, Mac und Windows-Gerät ist die Demo noch nicht getestet.** Safari und Firefox wurden nicht automatisch geprüft.
- Qualität „Automatisch“ wählt die Startstufe nach Gerät und senkt Auflösung und Schatten, wenn die Bildrate unter 40 Bilder/s fällt. Die Texturgröße bleibt dabei unverändert (nur bei Handauswahl).

## Einbindung in die Stunden-App (Plan, noch nicht umgesetzt)

Die App zeigt Übungen heute als 2D-Figuren (SVG, `plattform/app/fitness/20_figure.js`). 3D gibt es in der App noch nicht.
Vorschlag für die Einbindung nach Freigabe:

1. **Nur bei Bedarf laden:** Code und three.js zu einem Modul bündeln und erst beim Öffnen der 3D-Ansicht nachladen. Die App selbst wird dadurch nicht größer oder langsamer.
2. **Server:** die 3D-Dateien in der Liste der öffentlichen Dateien freigeben (`PUBLIC_FILE_RE` in `plattform/src/90_router.js`). Heute liefert der Server nur eine feste Liste aus.
3. **Sicherheitsregeln (CSP):** Die Import-Map ist ein Inline-Skript. Sie entfällt durch das Bündeln, sonst wäre ein Hash nötig. Texturen laden von der eigenen Adresse, daher keine neuen Freigaben.
4. **Offline:** die 3D-Dateien in den Service Worker aufnehmen (`CACHEABLE` in `app/sw.js`), wahlweise erst nach dem ersten Öffnen.
5. **Rückfall:** ohne WebGL oder bei „Daten sparen“ bleibt die 2D-Figur.
6. **Zuordnung:** 3D nur für die fünf Übungen dieser Demo, alle anderen Übungen weiter in 2D. Weitere Übungen sind je ein neues Modul.
7. **Tests:** die Prüfungen aus `test/demo.test.mjs` in die vorhandenen e2e-Tests übernehmen; vorher Test auf echten Geräten.

## Vorschau als claude.ai-Artefakt

`python3 tools/make_artifact.py <neuer-Ordner>` stellt eine Fassung für die Vorschau zusammen.
Sie unterscheidet sich nur beim Laden: three.js kommt vom CDN jsDelivr (three@0.187.0), und die
Figuren liegen als glTF-JSON vor, weil die Artefakt-Ablage keine `.glb`-Dateien ausliefert. Die Seite
setzt daraus im Speicher wieder dasselbe GLB zusammen. Prüfen wie oben, zusätzlich mit
`PORT=… ARTIFACT=1 THREE_DIR=<node_modules/three> node test/demo.test.mjs`. Dabei werden die
CDN-Adressen aus einer lokalen Kopie des npm-Pakets beantwortet.

## Neu erzeugen (nur bei Änderungen an Figur oder three.js)

- Figuren und Texturen: `python3 tools/build_assets.py <Rocketbox-Ordner> <FBX2glTF-Programm>` (Python 3 mit Pillow)
- three.js-Bündel: `node tools/vendor-three.mjs <node_modules-Ordner>` (three 0.187.0, esbuild 0.28.2)

Lizenzen aller fremden Teile: siehe [LICENSES.md](LICENSES.md).
