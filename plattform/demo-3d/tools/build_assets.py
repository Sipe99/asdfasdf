#!/usr/bin/env python3
"""Erzeugt die Dateien in assets/ aus der Microsoft-Rocketbox-Bibliothek (MIT-Lizenz).

Aufruf:
  python3 tools/build_assets.py <Rocketbox-Ordner> <FBX2glTF-Programm>

  <Rocketbox-Ordner>  Klon von https://github.com/microsoft/Microsoft-Rocketbox (es reichen die beiden Avatar-Ordner)
  <FBX2glTF-Programm> z. B. node_modules/fbx2gltf/bin/Linux/FBX2glTF (npm-Paket fbx2gltf 0.9.7, BSD-Lizenz)

Was passiert:
  1. FBX -> GLB (nur Geometrie, Skelett mit 80 Knochen, Hautgewichte; keine Texturen im GLB)
  2. Texturen (TGA 2048 px) -> WebP in 2048 und 1024 px
       *_color   -> Farbe (sRGB)
       *_normal  -> Normalen (linear, hohe Qualität)
       *_specular-> Rauheit (roughness = Glanz umgedreht, Werte aus der Glanzkarte abgeleitet)
  3. assets/manifest.json mit den Dateigrößen (für die Fortschrittsanzeige beim Laden)
Benötigt Python 3 mit Pillow (WebP-Unterstützung).
"""
import os
import subprocess
import sys

from PIL import Image, ImageOps

AVATARS = {
    # Ausgabename: (Ordner in Assets/Avatars/Professions, Texturkürzel)
    "athlete": ("Sports_Male_04", "m026"),      # Tanktop, Shorts, Turnschuhe
    "athlete-bare": ("Sports_Male_01", "m021"),  # Oberkörper frei, barfuß (für die Muskelansicht)
}


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    rb, fbx2gltf = sys.argv[1], sys.argv[2]
    here = os.path.dirname(os.path.abspath(__file__))
    out = os.path.normpath(os.path.join(here, "..", "assets"))
    os.makedirs(os.path.join(out, "tex"), exist_ok=True)
    for name, (folder, code) in AVATARS.items():
        base = os.path.join(rb, "Assets", "Avatars", "Professions", folder)
        fbx = os.path.join(base, "Export", folder + ".fbx")
        subprocess.run([fbx2gltf, "-b", "-i", fbx, "-o", os.path.join(out, name), "--compute-normals", "missing"], check=True)
        for part in ("body", "head"):
            for kind in ("color", "normal", "specular"):
                src = os.path.join(base, "Textures", "%s_%s_%s.tga" % (code, part, kind))
                im = Image.open(src).convert("RGB")
                if kind == "specular":
                    # Glanzkarte (hell = glänzend) -> Rauheit (hell = matt). Haut ~0.5, Stoff ~0.85
                    g = ImageOps.grayscale(im)
                    im = g.point(lambda v: max(60, min(245, int(235 - v * 1.25)))).convert("RGB")
                    kind_out = "rough"
                else:
                    kind_out = kind
                for size in (2048, 1024):
                    dst = os.path.join(out, "tex", "%s_%s_%s_%d.webp" % (code, part, kind_out, size // 1024))
                    img = im if im.size[0] == size else im.resize((size, size), Image.LANCZOS)
                    q = 92 if kind == "normal" else 88
                    img.save(dst, "WEBP", quality=q, method=6)
                    print("  ", os.path.relpath(dst, out), os.path.getsize(dst) // 1024, "KB")
    write_manifest(out)
    print("fertig:", out)


def write_manifest(out):
    """assets/manifest.json: erwartete Dateigrößen für die Ladeanzeige (Bytes), auch ohne Content-Length vom Server."""
    import json
    sizes = {}
    for root, _dirs, files in os.walk(out):
        for f in files:
            if f.endswith((".glb", ".webp")):
                full = os.path.join(root, f)
                sizes["assets/" + os.path.relpath(full, out).replace(os.sep, "/")] = os.path.getsize(full)
    with open(os.path.join(out, "manifest.json"), "w") as fh:
        fh.write("{\n" + ",\n".join('"%s": %d' % (k, sizes[k]) for k in sorted(sizes)) + "\n}\n")


if __name__ == "__main__":
    main()
