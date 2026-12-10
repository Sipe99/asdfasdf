#!/usr/bin/env python3
"""Stellt die Fassung für die Vorschau als claude.ai-Artefakt in einem eigenen Ordner zusammen.

Unterschiede zur normalen Fassung (die Quelldateien bleiben unverändert):
  - three.js kommt vom CDN (jsDelivr, three@0.187.0) statt aus vendor/three/ (Import-Map in index.html)
  - die Figuren liegen als glTF-JSON mit eingebettetem Puffer vor (assets/*.gltf.json), weil die
    Artefakt-Ablage keine .glb-Dateien ausliefert; die Seite setzt daraus im Speicher wieder ein GLB zusammen
  - assets/manifest.json mit den Größen dieser Dateien (Fortschrittsanzeige)

Aufruf:  python3 tools/make_artifact.py <leerer-oder-neuer-Zielordner>
"""
import base64
import glob
import json
import os
import shutil
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, ".."))
CDN = "https://cdn.jsdelivr.net/npm/three@0.187.0/build/"
REPLACE = [
    ('<script type="importmap">{"imports":{"three":"./vendor/three/three.bundle.min.js","three-addons":"./vendor/three/three.bundle.min.js"}}</script>',
     '<script type="importmap">{"imports":{"three":"' + CDN + 'three.module.js","three-addons":"./vendor/three-cdn/addons.js"}}</script>'),
    ('<link rel="modulepreload" href="vendor/three/three.bundle.min.js">',
     '<link rel="modulepreload" href="' + CDN + 'three.core.js">\n<link rel="modulepreload" href="' + CDN + 'three.module.js">'),
    ('<meta name="color-scheme" content="light dark">',
     '<meta name="color-scheme" content="light dark">\n<meta name="demo3d-model" content="gltf-json">'),
]


def glb_to_gltf_json(src, dst):
    data = open(src, "rb").read()
    magic, version, length = struct.unpack("<4sII", data[:12])
    if magic != b"glTF" or version != 2 or length != len(data):
        sys.exit("kein gültiges GLB: " + src)
    jlen, jtype = struct.unpack("<I4s", data[12:20])
    doc = json.loads(data[20:20 + jlen])
    off = 20 + jlen
    blen, btype = struct.unpack("<I4s", data[off:off + 8])
    if jtype != b"JSON" or btype != b"BIN\x00" or len(doc["buffers"]) != 1:
        sys.exit("unerwarteter GLB-Aufbau: " + src)
    binary = data[off + 8:off + 8 + doc["buffers"][0]["byteLength"]]
    doc["buffers"][0]["uri"] = "data:application/octet-stream;base64," + base64.b64encode(binary).decode("ascii")
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(doc, f, separators=(",", ":"))


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(1)
    out = os.path.abspath(sys.argv[1])
    if os.path.exists(out) and os.listdir(out):
        sys.exit("Zielordner ist nicht leer: " + out)
    page = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
    for a, b in REPLACE:
        if page.count(a) != 1:
            sys.exit("Stelle in index.html nicht gefunden: " + a)
        page = page.replace(a, b)
    os.makedirs(os.path.join(out, "assets", "tex"))
    with open(os.path.join(out, "index.html"), "w", encoding="utf-8") as f:
        f.write(page)
    files = ["styles.css", "vendor/three-cdn/addons.js", "assets/LICENSE-Rocketbox.md"]
    files += [os.path.relpath(p, ROOT) for p in sorted(glob.glob(os.path.join(ROOT, "src", "**", "*.js"), recursive=True))]
    files += [os.path.relpath(p, ROOT) for p in sorted(glob.glob(os.path.join(ROOT, "assets", "tex", "*.webp")))]
    for rel in files:
        os.makedirs(os.path.dirname(os.path.join(out, rel)), exist_ok=True)
        shutil.copyfile(os.path.join(ROOT, rel), os.path.join(out, rel))
    for name in ("athlete", "athlete-bare"):
        glb_to_gltf_json(os.path.join(ROOT, "assets", name + ".glb"), os.path.join(out, "assets", name + ".gltf.json"))
    manifest = {}
    for p in sorted(glob.glob(os.path.join(out, "assets", "*.gltf.json")) + glob.glob(os.path.join(out, "assets", "tex", "*.webp"))):
        manifest[os.path.relpath(p, out).replace(os.sep, "/")] = os.path.getsize(p)
    with open(os.path.join(out, "assets", "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=0)
    n = sum(len(fs) for _, _, fs in os.walk(out))
    print("Artefakt-Fassung:", out, "–", n, "Dateien")


if __name__ == "__main__":
    main()
