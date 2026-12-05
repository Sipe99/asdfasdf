// Auslieferung der Dateien im echten Browser – gegen den Dev-Server, dessen Asset-Server sich wie Cloudflare Pages verhält
// (/index.html → 308 → /, „schöne Adressen“, Einzelseiten-Modus; siehe tests/pages_assets.mjs). Geprüft wird, was ein Browser tatsächlich erlebt:
//  · keine Weiterleitung / keine Schleife   · 304 bei Neuladen und die Sicherheitsrichtlinie bleibt erhalten   · nur freigegebene Dateien, nie die Startseite als „Datei“
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ORIGIN = process.env.ORIGIN || "http://localhost:8787";
let pass = 0, fail = 0;
const check = (ok, name) => { if (ok) { pass++; console.log("  ✓ " + name); } else { fail++; console.log("  ✗ " + name); } };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "de-AT", serviceWorkers: "block" });   // ohne Service Worker: gemessen wird der Server, nicht der Zwischenspeicher der App
const page = await ctx.newPage();
const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
const nav = [];   // alle Dokument-Anfragen mit Status und Weiterleitungs-Herkunft
page.on("response", (r) => { if (r.request().resourceType() === "document") nav.push({ url: r.url(), status: r.status(), redirected: !!r.request().redirectedFrom() }); });
const raw = (p, opt) => ctx.request.get(ORIGIN + p, Object.assign({ maxRedirects: 0, failOnStatusCode: false }, opt || {}));

console.log("\nAuslieferung der Dateien (Pages-Nachbau)");
// 1) Startseite
let res = await page.goto(ORIGIN + "/", { waitUntil: "load" });
check(res.status() === 200 && page.url() === ORIGIN + "/" && !res.request().redirectedFrom(), "„/“ lädt direkt (200, keine Weiterleitung)");
check(/Stundennachweis/.test(await page.title()), "Startseite ist die App (Titel „" + (await page.title()) + "“)");
const csp1 = res.headers()["content-security-policy"] || "";
check(/script-src 'self' 'sha256-/.test(csp1) && !/unsafe-eval/.test(csp1), "Sicherheitsrichtlinie vorhanden: Skripte nur eigene Datei + Hash, kein eval");
const etag1 = res.headers()["etag"] || "";
check(/^"[^"]+\.[A-Za-z0-9_-]{12}"$/.test(etag1), "Antwort trägt ein eigenes ETag (" + etag1 + ")");
check(res.headers()["cache-control"] === "no-cache", "Startseite: Cache-Control no-cache (immer prüfen)");

// 2) /index.html: gleiche App, ohne Umweg
res = await page.goto(ORIGIN + "/index.html", { waitUntil: "load" });
check(res.status() === 200 && page.url() === ORIGIN + "/index.html" && !res.request().redirectedFrom(), "„/index.html“ lädt direkt (200) – keine Weiterleitungsschleife");
check(/Stundennachweis/.test(await page.title()), "„/index.html“ zeigt ebenfalls die App");
const loops = nav.filter((n) => n.status >= 300 && n.status < 400);
check(loops.length === 0, "kein Dokument-Aufruf wurde weitergeleitet" + (loops.length ? ": " + JSON.stringify(loops) : ""));

// 3) Neuladen: der Browser fragt mit If-None-Match nach → 304, die Sicherheitsrichtlinie bleibt wirksam
// Probe: ein fremdes Inline-Skript einschleusen – die Richtlinie muss es melden (securitypolicyviolation) und blockieren. (eval im Test-Aufruf zählt nicht: Playwright umgeht die Richtlinie.)
const probe = () => page.evaluate(() => new Promise((resolve) => {
  document.addEventListener("securitypolicyviolation", (e) => resolve("blockiert:" + e.effectiveDirective), { once: true });
  const s = document.createElement("script"); s.textContent = "window.__fremd = 1"; document.head.appendChild(s);
  setTimeout(() => resolve(window.__fremd ? "ausgeführt" : "keine Meldung"), 600);
}));
await page.goto(ORIGIN + "/", { waitUntil: "load" });
check(errors.length === 0, "keine Skript-Fehler auf der Startseite" + (errors.length ? ": " + errors.join(" | ").slice(0, 300) : ""));
const first = await probe(); check(/^blockiert:script-src/.test(first), "frisch geladen: fremdes Inline-Skript wird blockiert (" + first + ")");
const seen = []; page.on("request", (r) => { if (r.resourceType() === "document") seen.push(r); });
await page.reload({ waitUntil: "load" });
const dreq = seen[seen.length - 1]; const hdr = dreq ? await dreq.allHeaders() : {};
check(!!hdr["if-none-match"], "Neuladen schickt If-None-Match (" + (hdr["if-none-match"] || "–") + ")");
const perf = await page.evaluate(() => { const e = performance.getEntriesByType("navigation")[0]; return { size: e.transferSize, type: e.type }; });
check(perf.type === "reload" && perf.size > 0 && perf.size < 20000, "Neuladen überträgt nur Kopfzeilen (" + perf.size + " Bytes statt der ganzen App) – der Server antwortet 304");
check(/Stundennachweis/.test(await page.title()), "Seite nach 304 vollständig (Titel „" + (await page.title()) + "“)");
const after = await probe(); check(/^blockiert:script-src/.test(after), "nach der 304-Antwort gilt die Sicherheitsrichtlinie weiter (" + after + ")");

// 4) Rechtstexte: mit und ohne .html, ohne Weiterleitung
for (const [p, re] of [["/legal/agb.html", /Allgemeine Geschäftsbedingungen|Nutzungsbedingungen|AGB/], ["/legal/agb", /Allgemeine Geschäftsbedingungen|Nutzungsbedingungen|AGB/], ["/legal/datenschutz", /Datenschutz/], ["/legal/impressum.html", /Impressum/]]) {
  const r = await page.goto(ORIGIN + p, { waitUntil: "load" });
  check(r.status() === 200 && page.url() === ORIGIN + p && re.test(await page.title() + " " + (await page.textContent("body")).slice(0, 400)), p + ": 200, direkt, richtiger Inhalt");
}
const unknownLegal = await raw("/legal/gibt-es-nicht"); check(unknownLegal.status() === 404, "/legal/gibt-es-nicht → 404 (nicht die Startseite)");

// 5) Dateien: richtiger Typ, echter Inhalt – nie die Startseite als Ersatz
const FILES = [["/manifest.webmanifest", /json/, (b) => /"name"/.test(b.toString())], ["/icons/icon-192.png", /image\/png/, (b) => b.slice(1, 4).toString() === "PNG"], ["/icons/icon-512.png", /image\/png/, (b) => b.slice(1, 4).toString() === "PNG"],
  ["/icons/icon-maskable-512.png", /image\/png/, (b) => b.slice(1, 4).toString() === "PNG"], ["/apple-touch-icon.png", /image\/png/, (b) => b.slice(1, 4).toString() === "PNG"], ["/favicon.png", /image\/png/, (b) => b.slice(1, 4).toString() === "PNG"],
  ["/favicon.ico", /icon|octet/, (b) => b.length > 100], ["/robots.txt", /text\/plain/, (b) => /User-agent/i.test(b.toString())], ["/sw.js", /javascript/, (b) => /addEventListener\("fetch"/.test(b.toString())]];
for (const [p, type, content] of FILES) {
  const r = await raw(p); const body = await r.body();
  check(r.status() === 200 && type.test(r.headers()["content-type"] || "") && content(body), p + ": 200, Typ " + (r.headers()["content-type"] || "?") + ", echter Inhalt");
}
const sw = await raw("/sw.js"); check(sw.headers()["service-worker-allowed"] === "/" && sw.headers()["cache-control"] === "no-cache", "/sw.js: Service-Worker-Allowed und no-cache gesetzt");
const missingIcon = await raw("/icons/fehlt.png"); check(missingIcon.status() === 404, "/icons/fehlt.png → 404 (kein HTML als Bild)");

// 6) Nicht freigegeben: Quelltext-Dateien, die im App-Ordner liegen, kommen nie heraus
for (const p of ["/index.v07.html", "/patches.txt", "/build_app.mjs", "/client/10_core.js", "/sw.v07.js", "/assets-src/", "/legal/", "/icons/", "/icons", "/legal", "/_worker.js", "/.git/config", "/%2e%2e/package.json"]) {
  const r = await raw(p); check(r.status() === 404, p + " → 404 (ist " + r.status() + ")");
}
// 7) Weder Cookies noch Sitzungen landen im Zwischenspeicher-Pfad: Antworten der Startseite setzen keine Cookies
const home = await raw("/"); check(!home.headersArray().some((h) => /^set-cookie$/i.test(h.name)), "die Startseite setzt keine Cookies");
check(home.headers()["x-frame-options"] === "DENY" && /nosniff/.test(home.headers()["x-content-type-options"] || ""), "Sicherheits-Kopfzeilen (X-Frame-Options, nosniff) sind gesetzt");

await browser.close();
console.log("\nAuslieferung der Dateien: " + pass + " bestanden, " + fail + " fehlgeschlagen");
process.exit(fail ? 1 : 0);
