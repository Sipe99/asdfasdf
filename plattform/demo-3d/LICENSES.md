# Lizenzen der 3D-Übungsdemo

## Ausgelieferte fremde Teile

| Teil | Dateien | Herkunft | Lizenz |
|---|---|---|---|
| three.js r187 (mit GLTFLoader, OrbitControls, RoomEnvironment, SkeletonUtils) | `vendor/three/three.bundle.min.js` | https://threejs.org · npm `three` 0.187.0 | MIT, Copyright © 2010–2026 three.js authors – Volltext: `vendor/three/LICENSE` |
| Microsoft Rocketbox Avatar Library: „Sports_Male_04“ (Figur mit Kleidung) und „Sports_Male_01“ (Figur barfuß) | `assets/athlete.glb`, `assets/athlete-bare.glb`, `assets/tex/*.webp` | https://github.com/microsoft/Microsoft-Rocketbox | MIT, Copyright © 2020 Microsoft – Volltext: `assets/LICENSE-Rocketbox.md` |

In der Vorschau als claude.ai-Artefakt wird three.js nicht mitgeliefert, sondern vom CDN jsDelivr
geladen (npm-Paket three@0.187.0, dieselbe MIT-Lizenz; `vendor/three-cdn/addons.js`).

Änderungen an den Rocketbox-Figuren: nach glTF (GLB; für die Artefakt-Vorschau zusätzlich glTF-JSON) umgewandelt, Texturen von TGA nach WebP
umgewandelt und auf 2048 und 1024 px verkleinert, Rauheitskarte aus der Glanzkarte abgeleitet.
Die MIT-Lizenz erlaubt Nutzung, Veränderung und Weitergabe, auch kommerziell, wenn der
Lizenzhinweis mitgeliefert wird. Der Hinweis steht in den beiden Lizenzdateien und auf der Seite
selbst („Über diese Demo“ → „Technik, Quellen und Lizenzen“).

## Nur zum Erzeugen verwendet (nicht ausgeliefert)

| Werkzeug | Zweck | Lizenz |
|---|---|---|
| FBX2glTF (npm `fbx2gltf` 0.9.7p1) | FBX → GLB | BSD-3-Clause, Copyright © Facebook, Inc.; enthält Code des Autodesk FBX SDK. Nur das Werkzeug steht unter diesen Bedingungen, die erzeugten Dateien nicht |
| esbuild 0.28.2 | Bündeln von three.js | MIT |
| Pillow 13 (Python) | Texturen umwandeln | MIT-CMU (HPND) |
| Playwright + Chromium | automatische Prüfung | Apache-2.0 / BSD |

## Eigener Code

Animation, Pose-Löser, Hände, Kamera, Muskel-Einfärbung, Hanteln, Oberfläche und Tests (`src/`, `styles.css`,
`index.html`, `tools/`, `test/`) wurden für diese Demo neu geschrieben und gehören zum Projekt wie
die übrige App. Es wurden keine Animationen, Modelle oder Texturen aus anderen Quellen verwendet.

Die Handsteuerung (`src/hand.js`) ist eine eigene Umsetzung allgemein bekannter Verfahren für prozedurale
Hand-Rigs (Gelenkketten, Kontaktsuche je Fingerglied, gekoppeltes Schließen). Anregung war das Projekt
„procedural-arm-rig“ (github.com/apekshik/procedural-arm-rig). Es hat keine Lizenzdatei. Deshalb wurde
daraus kein Code übernommen, nur die Beschreibung der Verfahren gelesen.
