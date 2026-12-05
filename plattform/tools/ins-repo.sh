#!/bin/sh
# Baut Server und App und kopiert die Auslieferungsdateien in die Wurzel des Repositorys (dort liegt, was Cloudflare ausliefert).
# Aufruf aus jedem Ordner:  sh plattform/tools/ins-repo.sh      Danach: prüfen (git status / git diff), committen, auf den Zweig pushen.
# Nicht kopiert werden Symbole und Favicons (ändern sich nie): bei Bedarf von Hand aus plattform/app/ nach oben kopieren.
set -e
P="$(cd "$(dirname "$0")/.." && pwd)"     # …/plattform
R="$(cd "$P/.." && pwd)"                  # Wurzel des Repositorys
cd "$P"
node build.mjs
node --no-warnings app/build_app.mjs
cp dist/_worker.js "$R/_worker.js"
cp app/index.html app/sw.js app/manifest.webmanifest app/robots.txt "$R/"
cp -r app/legal "$R/"
V=$(grep -o 'SERVER_VERSION = "[0-9.]*"' src/00_util.js | head -1 | sed 's/.*"\(.*\)"/\1/')
echo "Kopiert nach $R (Server $V)."
git -C "$R" status --short
