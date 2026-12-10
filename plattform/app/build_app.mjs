// Baut app/index.html (Version 0.8) aus der unveränderten Basis app/index.v07.html + dem Plattform-Modul (app/client/*) + Patch-Liste (app/patches.txt).
// Jeder Anker muss GENAU einmal in der Basis vorkommen – sonst bricht der Build ab (so bleibt die bestehende App sicher unangetastet).
import fs from "node:fs";
import path from "node:path";
const here = import.meta.dirname;
const rd = (p) => fs.readFileSync(path.join(here, p), "utf8");

let html = rd("index.v07.html");
const baseLen = html.length;

const subst = {
  "@@CSS@@": rd("client/platform.css").replace(/\s+$/, ""),
  "@@OVERLAY@@": rd("client/overlay.html").replace(/\s+$/, ""),
  "@@HELPERS@@": rd("client/helpers.js").replace(/\s+$/, ""),
  "@@MODULE@@": ["10_core.js", "20_ui.js", "30_auth.js", "40_pro.js", "50_account.js", "60_integration.js"].map((f) => rd("client/" + f).replace(/\s+$/, "")).join("\n\n"),
  // Fitness & Gesundheit 2.0 (app/fitness/*): eigene Quelldateien, alle *.js in Namensreihenfolge
  "@@FIT_CSS@@": rd("fitness/fitness.css").replace(/\s+$/, ""),
  "@@FIT_OVERLAY@@": rd("fitness/overlay.html").replace(/\s+$/, ""),
  "@@FIT_MODULE@@": fitModuleFiles().map((f) => rd("fitness/" + f).replace(/\s+$/, "")).join("\n\n")
};
function fitModuleFiles() {
  return fs.readdirSync(path.join(here, "fitness")).filter((f) => /^\d\d_[\w-]+\.js$/.test(f)).sort();
}

// Patch-Datei lesen
const patches = [];
let cur = null, mode = "";
for (const line of rd("patches.txt").split("\n")) {
  if (line.startsWith("@@ NAME ")) { cur = { name: line.slice(8).trim(), anchor: [], replace: [] }; mode = ""; continue; }
  if (line === "@@ ANCHOR") { mode = "anchor"; continue; }
  if (line === "@@ REPLACE") { mode = "replace"; continue; }
  if (line === "@@ END") { if (cur) patches.push(cur); cur = null; mode = ""; continue; }
  if (cur && mode) cur[mode].push(line);
}
const problems = [];
for (const p of patches) {
  const anchor = p.anchor.join("\n");
  let rep = p.replace.join("\n");
  for (const k of Object.keys(subst)) if (rep.includes(k)) rep = rep.split(k).join(subst[k]);
  const parts = html.split(anchor);
  if (parts.length !== 2) { problems.push(`Patch „${p.name}“: Anker ${parts.length - 1}× gefunden (erwartet 1)`); continue; }
  html = parts.join(rep);
}
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }

fs.writeFileSync(path.join(here, "index.html"), html);
console.log("App gebaut:", patches.length, "Änderungen,", baseLen, "→", html.length, "Zeichen");
