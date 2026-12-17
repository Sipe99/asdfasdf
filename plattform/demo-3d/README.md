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
| Figur | Realistische Ganzkörperfigur mit 80 Knochen (jeder Finger mit 3 Gliedern, ein Zehengelenk je Fuß, Augen). Standard: Figur „Stoffsimulation“ (Kleidung wird berechnet); wahlweise „Feste Kleidung“ (Kleidung fest im Modell, keine Stoffsimulation) |
| Kleidung | Oberteil Sportshirt / Tanktop / keins, Unterteil Trainingshose / Shorts / keins, Sportschuhe an / aus – jedes Teil einzeln, sofort sichtbar. Shirt, Tanktop, Hose und Shorts sind simulierter Stoff: Er hängt an Schultern bzw. Hüfte, fällt mit der Schwerkraft, wirft Falten, schwingt nach, liegt auf der Haut, das Oberteil liegt über der Hose, die Stange drückt den Stoff an den Körper. Die Schuhe sind eine feste Hülle, die mit Fuß und Zehengelenk mitgeht |
| Elastische Haut | Haut gibt unter Stange, Hanteln und Boden nach – höchstens so tief, wie das Gewebe an der Stelle nachgeben kann (Oberschenkel 16 mm, Schienbeinkante 4 mm, Bauch 25 mm) –, wölbt die Umgebung leicht auf und federt nach dem Lösen gedämpft zurück. Weichteile (Oberschenkel, Gesäß, Bauch, Brust, Waden, Oberarm) schwingen bei schnellen Bewegungen leicht nach (höchstens 6 mm). Das Skelett bleibt davon unberührt |
| Kollisionsprüfung | Je Bild: Haut gegen Langhantel, Kurzhanteln, Boden und den eigenen Körper, Stoff gegen Haut, Geräte, Boden und die untere Lage. Geräte werden zwischen zwei Bildern in Teilschritten verfolgt, dünne Formen (Stange, Griffe) auch gegen Hautdreiecke. Einstufung: Berührung (unter 0,5 mm), Druckkontakt (bis zur Weichteildicke, normal), Durchdringung (Fehler). Bei einer Durchdringung hält die Wiedergabe an, die Stelle wird markiert, die Meldung nennt Übung, Phase, Zeitpunkt, Tiefe und Ursache. Je Übung ein Testfall „Kollision erzwingen“ (absichtlich falsche Bewegung) |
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
`fig=athlete-bare|athlete` (Stoffsimulation | feste Kleidung) · `view=schraeg|vorn|seite|hinten` · `q=hoch|mittel|niedrig` ·
`t=<Sekunden>` · `play=0` · `speed=0.25|0.5|0.75|1` ·
`oben=shirt|tanktop|aus` · `unten=hose|shorts|aus` · `schuhe=aus` · `haut=0` (elastische Haut aus) · `pruefung=0` (Kollisionsprüfung aus) · `test=1` (Testfall „Kollision erzwingen“)

## Aufbau

```
index.html            Seite (Bühne, Steuerleiste, Seitenleiste); lädt three.js über eine Import-Map
styles.css            Gestaltung, hell/dunkel, Smartphone hoch/quer
src/main.js           Steuerung: Zustand, Laden, Bildschleife, Vergleich, Qualität, Tastatur, Adressparameter
src/ui.js             Oberfläche (nur DOM, meldet Bedienung an main.js)
src/physui.js         Bedienung der Körperphysik: Kleidung, Haut, Prüfung, Kontaktliste, Kollisionsmeldung (nur DOM)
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
src/exercises/*.js    Je Übung: Phasen, Fehlerbilder, Bewegungsberechnung, Muskelanteile, Testfall für die Kollisionsprüfung
src/physics/world.js  Physik eines Darstellers: verbindet die Teile unten, läuft in Animationszeit
src/physics/body.js   Hautoberfläche auf dem Prozessor (gleiches Skinning wie beim Zeichnen), Körperregionen, Weichteildicke
src/physics/softskin.js  Elastische Haut: Kontaktschicht (XPBD) und Nachschwingen der Weichteile; Ergebnis als Datentextur an den Shader
src/physics/colliders.js Geräte als Kapseln/Zylinder mit Lage vorher/nachher (Teilschritte), Boden
src/physics/monitor.js   Kollisionsprüfung: Einstufung, Bahnprüfung, Körper gegen Körper, Meldungstexte
src/physics/garments.js  Schnittmuster: Kleidung aus der Hautoberfläche zuschneiden, Passform, Sitz am Körper
src/physics/cloth.js  Stoffsimulation (XPBD): Kanten, Biegung, Sitz, Haut, fremde Körperteile, Geräte, Boden, Lagen, Eigenkollision
src/physics/shoes.js  Sportschuhe (feste Hülle aus der Fußhaut)
src/physics/geom.js   Geometrie: Punkte zusammenführen, Nachbarschaften, Hash-Gitter, nächster Punkt auf Dreieck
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
| Eigener Code | 431 KB (gepackt 134 KB), davon Körperphysik 178 KB |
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

Der Test startet Chromium ohne Grafikkarte (SwiftShader) und prüft 108 Punkte, unter anderem:

- Für jede Übung und jedes Fehlerbild: Gelenkgrenzen eingehalten, keine Gelenkgeschwindigkeit über 4,5 m/s (kein Ruck), nahtloser Übergang am Schleifenende, Standfüße und aufgestützte Hände bewegen sich nicht (kein Rutschen).
- Haut dringt nicht in den Boden ein; die Hantelstange dringt nicht in den Körper ein.
- Hände, gemessen an den Hautpunkten der gezeichneten Figur: Langhantel- und Kurzhantelgriff ohne Eindringen, jede Fingerkuppe liegt am Griff an (gemessen 0,7–1,1 mm Luft); beim Ablegen löst sich der Griff und schließt wieder, ohne die Stange zu durchdringen; Liegestütz: alle Fingerkuppen liegen auf dem Boden; Ausfallschritt: die Handfläche liegt an der Hüfte.
- Kamera: die ganze Bewegung bleibt in allen vier Ansichten im Bild (Desktop und Smartphone).
- Tempo, Springen, Phasenschleife und Tempowechsel ohne Sprung.
- Alle Bedienelemente: Übung, Start, Pause, Tempo, Phase, Zurücksetzen, Muskeln, Vergleich, Ansicht, Kamera mit der Maus, Figur (feste Kleidung sperrt die Kleiderwahl, Rückweg zur Stoffsimulation), Qualität.
- Keine Fehler in der Konsole; Smartphone hoch und quer ohne seitliches Verschieben, Tippflächen groß genug, dunkles Design.
- **Kleidung, Haut und Kollisionen** (Abschnitt 4, einzeln mit `ONLY=4`):
  - Kleidung über die Knöpfe einzeln an- und ausziehen; ausgezogen ist das Hautnetz vollständig (geschlossen bis auf den Halsansatz zum Kopf, alle Dreiecke gezeichnet, nichts unter der Kleidung ausgeschnitten).
  - Schwerkraft: im Liegestütz hängt das Shirt vom Bauch weg (gemessen 28 mm) und liegt auf dem Rücken (3 mm). Bewegung und Trägheit: Der Stoff geht mit (Kreuzheben, 1,2 s) und weicht von derselben Pose ohne Vorgeschichte ab (im Mittel 5 mm). Falten werden als Hinweis gezählt.
  - Elastische Haut: Nachschwingen begrenzt (höchstens 6 mm); Skelett mit und ohne Haut identisch.
  - Alle fünf Übungen in beiden Kleidungen (Shirt + Hose, Tanktop + Shorts) Bild für Bild: keine Kollisionsfehler; Kreuzheben: Die Stange drückt über den Stoff die Oberschenkelhaut ein (Druckkontakt, kein Fehler), die Haut federt zurück, sobald die Stange am Boden liegt.
  - Saum von Sportshirt und Tanktop beim Kreuzheben ohne Zacken (kein Saumpunkt mehr als 1,5 Kantenlängen neben seinen Nachbarn, in höchstens 6 % der Bilder).
  - Haut sichtbar durch den Stoff (Strahl je bedecktem Hautpunkt, verdeckte Stellen ausgenommen): außerhalb von Achsel, Hüftbeuge/Schritt und Stangenkontakt höchstens 2,5 mm. Die Werte in diesen Zonen werden ausgegeben (siehe Grenzen).
  - Testfall je Übung wird erkannt (Meldung mit Übung und Phase); beim Abspielen hält die Meldung die Wiedergabe an, „Weiter“ spielt weiter; ein künstlich 12 mm unter die Haut gesetzter Stoffpunkt wird als Durchdringung gemeldet; die Figur mit fester Kleidung meldet keine Fehlalarme.
  - Rechenzeit der Physik je Qualitätsstufe (Hinweis).

## Grenzen (ehrlich)

- **Animation ist berechnet, nicht per Motion-Capture aufgenommen.** Sie folgt biomechanischen Regeln und ist geprüft, wirkt aber gleichmäßiger als eine echte Person.
- **Muskeln sind eingefärbte Körperregionen**, kein anatomisches Muskelmodell. Die Stärke ist eine Schätzung je Phase, keine Messung.
- Haut und Gelenke verformen sich mit linearem Skinning: an Knie, Ellbogen und Schulter entstehen in Extremstellungen leichte Volumenverluste. Kein Muskelspiel unter der Haut. Die elastische Haut ist eine Schicht darüber (Dellen, Nachschwingen), kein Muskel- oder Fettgewebemodell.
- Kein Subsurface-Scattering der Haut; Haare sind modelliert und texturiert, keine einzelnen Strähnen.
- Zehen: das Modell hat ein Zehengelenk je Fuß, nicht je Zehe. Die Zehen beugen sich gemeinsam.
- Bodenkontakt: An stark gebeugten Stellen tauchen Haut oder Schuhsohle wenige Millimeter in den Boden ein: Schuhsohle an der Zehenbeuge bis 7 mm (Liegestütz) bzw. 4 mm (hinterer Fuß beim Ausfallschritt). In Wirklichkeit geben Haut und Sohle dort nach; im Modell verformen sie sich nicht.
- **Hände:** Haut und Polster sind starr. Die Finger halten an, sobald die Haut den Griff berührt, statt sich anzudrücken. Deshalb beugt sich der kleine Finger an der Stange im Grundgelenk kaum (etwa 6°), weil sein dickes Polster zuerst anliegt. Die Griffe werden einmal je Hand und Griffart berechnet (rund 10–35 ms) und dann als Tabelle abgespielt, nicht in jedem Bild neu. Beim Ausfallschritt mit der barfüßigen Figur verformt sich die Haut in der Hüftbeuge stärker: Im tiefsten Schritt heben sich dort einzelne Finger bis etwa 12 mm ab oder sinken bis 3 mm ein (bekleidete Figur: Finger 0,7–1,1 mm über der Fläche). Das Lösen und Neugreifen beim Ablegen ist eine feste Bewegung, keine Physik.
- Die Fehlerbilder zeigen je einen typischen Fehler, nicht alle Varianten. Hinweis in der Demo: Körper sind verschieden, Abweichungen sind nicht automatisch falsch.
- Automatisch geprüft wurde nur in Chromium ohne Grafikkarte. **Auf einem echten iPhone, Mac und Windows-Gerät ist die Demo noch nicht getestet.** Safari und Firefox wurden nicht automatisch geprüft.
- Qualität „Automatisch“ wählt die Startstufe nach Gerät und senkt Auflösung und Schatten, wenn die Bildrate unter 40 Bilder/s fällt. Die Texturgröße bleibt dabei unverändert (nur bei Handauswahl).

### Grenzen der Körperphysik (gemessen, Stand der automatischen Prüfung)

- **Achsel beim Kreuzheben (Sportshirt):** Hängt der Arm bei vorgebeugtem Rumpf senkrecht, sinkt die Haut des Oberarms durch das lineare Skinning in den Rumpf ein. Der Ärmel bleibt auf seiner eigenen Haut und liegt damit teilweise im Rumpf; an der hinteren Achselfalte ist dann ein kleiner Hautstreifen zwischen Ärmel und Rumpfteil zu sehen (bis etwa 14–19 mm vor dem Stoff, aus der Nähe von seitlich-hinten erkennbar). Eine Erweiterung der Schutzschicht hat das seltener gemacht, aber nicht beseitigt.
- **Hüftbeuge und Schritt:** Wo Stoff zwischen zwei Körperteilen eingeklemmt ist (Schritt beim Ausfallschritt, Unterbauch über der Hüftbeuge beim Kreuzheben), kann Haut bis etwa 9 mm vor dem Stoff liegen. Die Stellen zeigen nach unten und sind nur von unten zu sehen.
- **Hüftseite beim tiefen Vorbeugen (Kreuzheben, Anfang und Ende):** Shirt-Saum und Hosenbund werden in der Hüftbeuge zusammengeschoben. Seit der Saum frei hängt und doppelt so schwer ist, bildet er kaum noch Zacken; an der Hüftseite bleiben aber kleine Knicke, ein sich einrollender Saum und vereinzelt dunkle Schlitze, wo die gefaltete Hose durch das Shirt scheint. Aus der Nähe von der Seite oder von hinten zu sehen.
- **Stangenkontakt:** Die Haut unter dem Stoff wird an dünnen Geräten 2,5 mm tiefer eingedrückt als der Stoff dick ist (Zugabe für die geraden Kanten des Stoffnetzes um die runde Stange); das Nachschwingen nach außen wird an Geräten gebremst. Beides ist bewusst gesetzt, damit an der Stange keine Haut durch den Stoff scheint.
- **Halsausschnitt:** Hals und obere Brust gehören bei dieser Figur zum Kopfnetz, aus dem kein Stoff entsteht. Das Sportshirt hat deshalb vorne einen runden U-Ausschnitt statt eines engen Rundhalses.
- Der Stoff ist ein Dreiecksnetz mit etwa 2 cm Punktabstand: feine Falten unter 2 cm entstehen nicht; keine Nähte, keine Stoffdicke an den Säumen.
- **Schuhe sind fest**, keine Stoffsimulation. Die Fußhaut im Schuh wird ausgeblendet, solange der Schuh sichtbar und deckend ist. An der Zehenbeuge knickt die Sohle leicht.
- Die Physik läuft in Animationszeit: Bei Pause steht auch der Stoff (kein Ausschwingen im Standbild); nach einem Sprung in der Zeit beginnt der Stoff in Ruhelage und fällt in 8–14 Schritten in seine Lage.
- Die Kollisionsprüfung prüft die animierte Haut gegen Geräte, Boden und Körper. Gelenknahe Falten (Kniekehle, Ellbeuge, Achsel) sind von der Körper-gegen-Körper-Prüfung ausgenommen, weil sich die Haut dort beim Beugen normal berührt.

## Körperphysik: Technik, Leistung und Geräte

**Technik.** Stoff und elastische Haut sind eigene Umsetzungen der XPBD-Verfahren (Macklin et al.) in JavaScript mit typisierten Feldern auf dem Prozessor; gezeichnet wird weiter mit WebGL 2. Breeze (Niklas Niehus) rechnet den Stoff mit dem WebGPU-Renderer von three.js auf der Grafikkarte. Für diese Demo wurde das bewusst nicht übernommen:
- WebGPU gibt es in Safari erst ab iOS 26 / Safari 26. Ältere iPhones und iOS-Versionen hätten keine Stoffsimulation.
- Die Figur nutzt angepasste WebGL-Shader (Muskelfarben, Hautverschiebung, Ausblenden im Schuh). Ein Wechsel des Renderers hätte die bestehende Darstellung neu bauen müssen.
- Bei rund 3 400 Stoffpunkten ist der Prozessor schnell genug (siehe unten). Teuer ist die Kollision mit dem bewegten Körper, nicht der Stoff selbst.

**Saum.** Der untere Rand von Sportshirt und Tanktop ist wie ein doppelt gelegter Saum doppelt so schwer und hängt frei, statt an seine Sitzlage auf der Haut gebunden zu sein. Gebunden zog die Sitzlage den Saum beim tiefen Vorbeugen in Zacken: In der Hüftbeuge verschiebt sich die Haut so stark, dass sich die Sitzlagen benachbarter Saumpunkte kreuzen. Gemessen beim Kreuzheben (Sportshirt): Bilder mit einer Zacke am Saum von 115 auf 5 von 169, umgeklappte Dreiecke am Saum um zwei Drittel weniger.

Übernommen als Idee (kein Code): aus Breeze die Kleidung aus der Körperoberfläche zu erzeugen und am Körper zu befestigen, Biegung über zwei Nachbardreiecke, Reibung an Kontakten, Stoffmaterial mit Glanz („Sheen“). Aus Ten Minute Physics (Matthias Müller) XPBD-Stoff, Eigenkollision über ein Hash-Gitter und die weiche Kopplung der Hautpunkte.

**Mengen.** Haut: 8 325 Punkte, 16 592 Dreiecke. Stoff: Sportshirt 1 935 Punkte, Trainingshose 1 418 Punkte (zusammen 3 353); Tanktop 1 311, Shorts 786 (zusammen 2 097). Kollisionskörper: Kreuzheben 8 (Stange, 2 Hülsen, 2 Verschlüsse, 2 Scheiben, Boden), Bizepscurl 7 (je Hantel Griff und 2 Köpfe, Boden), sonst nur der Boden. Teilschritte je Bild: Stoff 6 / 4 / 3 (Hoch / Mittel / Niedrig; Eigenkollision des Stoffs nur bei Hoch und Mittel), Haut 3.

**Rechenzeit** (automatische Prüfung, Chromium ohne Grafikkarte auf dem Prüfrechner, einem geteilten Cloud-Prozessor; Physik ohne Zeichnen, Kreuzheben, drei Prüfläufe): Stoff 14–19 ms (Hoch), 13–18 ms (Mittel), 9–12 ms (Niedrig) je Bild; elastische Haut 1–2 ms; Kollisionsprüfung 2,5–3,5 ms. Zusammen 18–24 ms (Hoch) bis 14–17 ms (Niedrig); auf dem Prüfrechner begrenzt die Physik allein die Bildrate damit auf etwa 40–70 Bilder/s. Mit Tanktop und Shorts braucht der Stoff je nach Übung im Mittel 8–12 ms (Spitzen bis 16 ms), mit Sportshirt und Trainingshose 14–20 ms (Spitzen bis 29 ms). Die Werte schwanken zwischen Prüfläufen um bis zu 30 %. Auf einem echten Gerät ist die Rechenzeit nicht gemessen.

**Speicher** (Chromium, direkt gezählt): Die Physikdaten belegen etwa 5,9 MB: Hautoberfläche 1,9 MB, elastische Haut 1,4 MB, Kollisionsprüfung 0,3 MB, Stoff 2,2 MB mit Sportshirt und Trainingshose (1,6 MB mit Tanktop und Shorts, 0,35 MB ohne Kleidung). Die ganze Seite braucht etwa 16–18 MB JavaScript-Speicher plus etwa 9 MB Datenfelder; der Stoff fügt 2 Netze auf der Grafikkarte hinzu. Die Figur mit fester Kleidung braucht für die Physik etwa 1 MB.

**Rückfall und Stufen.** Ohne WebGL 2 erscheint ein Hinweis statt der Figur (kein Absturz). Scheitert die Stoffsimulation (Fehler beim Aufbau oder Rechnen), zeigt die Demo die Figur mit fester Kleidung und nennt den Grund. Bei Qualität „Automatisch“ sinkt die Stufe, wenn die Bildrate unter 40 Bilder/s fällt; reicht auch „Niedrig“ nicht (unter 24 Bilder/s), wird die Stoffsimulation abgeschaltet und die Figur mit fester Kleidung gezeigt. Ein Knopf schaltet sie trotzdem wieder ein.

**iPhone.** Nur in Chromium nachgestellt (Bildschirm und Bedienung eines iPhone 13, Grafik ohne Grafikkarte über SwiftShader, auch mit vierfach gedrosseltem Prozessor). Die Seite lädt, wählt automatisch eine niedrigere Stufe und schaltet in dieser Nachstellung auf die feste Kleidung um, weil das Zeichnen ohne Grafikkarte zu langsam ist. Ein Absturz trat nicht auf. **Auf einem echten iPhone ist die Demo nicht getestet.** Die Rechenzeit für Stoff und Haut läuft dort auf dem Prozessor des iPhones; ob die volle Stoffsimulation flüssig läuft, muss ein Test auf dem Gerät zeigen.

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
