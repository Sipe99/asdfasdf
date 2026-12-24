// Browser-Tests: Fitness & Gesundheit 2.0 – Startseite, Training, Yoga, Bibliothek, Player (mit gesteuerter Uhr), Zählen nur
// abgeschlossener Einheiten, Speicherung (Gerätekopie + Zwischenspeicher der App), Assistent, Wochenplan, eigenes Programm, Export,
// Einstellungen, bisherige Teile (Webcams, Ernährung, Trainings-Log), Darstellung 320–1280 px hell/dunkel, Kontowechsel.
// Aufruf: node --no-warnings e2e/fitness.e2e.mjs ["Abschnitt"]
// Alles außer „Kontowechsel“ läuft mit einem eigenen Datei-Server für app/ (kein Plattform-Server nötig).
// „Kontowechsel“ braucht den Dev-Server (ORIGIN, Standard http://localhost:8787) – ohne ihn wird der Abschnitt sichtbar übersprungen.
import * as L from "./client.lib.mjs";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
const { chromium, ORIGIN, check, summary, sleep, watch, newContext, MOBILE, DESKTOP, OUT, relevantErrors, signupLogin, newDevice, openIn, uiLogin, closeSheet, openMenu,
  openCategory, menuAction, mail, PW, dbg, waitSheet, waitBoot } = L;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, "../app");
const FIT = path.join(APP, "fitness");
const PORT = 8797, BASE = "http://localhost:" + PORT + "/";
const only = process.argv[2] || "";
fs.mkdirSync(OUT, { recursive: true });

/* ── Daten des Moduls direkt laden (dieselben Quelldateien, die in die App gebaut werden) ───────────── */
function loadFitData() {
  const src = ["10_base.js", "30_exercises.js", "30_geraete.js", "31_exercises.js", "40_programs.js"].map((f) => fs.readFileSync(path.join(FIT, f), "utf8")).join("\n");
  return new Function(src + "\nreturn { PROGRAMS, PROG, EX, EXERCISES, SOURCES, SAFETY, compileSteps, totalSec, programSec, exDefaults, stepSec, programFromExercise };")();
}
const M = loadFitData();
const OPT_BEG = { level: "beg", pauseMul: 1, prep: 10 }, OPT_ADV = { level: "adv", pauseMul: 1, prep: 10 };
// Schritt, der zum Zeitpunkt „sec“ nach dem Start läuft (Zeitschritte; Sätze zählen hier nicht)
function stepAt(prog, sec) {
  const c = M.compileSteps(prog, OPT_BEG);
  let t = 0;
  for (let i = 0; i < c.steps.length; i++) {
    const st = c.steps[i], d = M.stepSec(st);
    if (st.k === "done") return { st, i, left: 0, name: "" };
    if (sec < t + d) return { st, i, left: t + d - sec, name: st.ei != null ? c.list[st.ei].e.name : "" };
    t += d;
  }
  return null;
}

/* ── eigener Datei-Server für app/ (wie GitHub Pages: /api/… gibt es nicht) ──────────────────────── */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".ico": "image/x-icon", ".css": "text/css" };
const server = await new Promise((resolve) => {
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
    const f = path.join(APP, p);
    if (f.startsWith(APP) && fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); res.end(fs.readFileSync(f)); return; }
    res.writeHead(404, { "content-type": "text/html; charset=utf-8" }); res.end("<h1>404 Not Found</h1>");
  }).listen(PORT, () => resolve(s));
});

const browser = await chromium.launch();
const sections = [];
const section = (name, fn) => sections.push([name, fn]);
// ohne Plattform-Server sind diese Meldungen gewollt/harmlos (wie im Test „Ohne Plattform“)
const quiet = (log) => relevantErrors(log).filter((e) => !/status of 404|\/api\/config|Unexpected token|is not valid JSON|ERR_FILE_NOT_FOUND|Failed to fetch|ERR_BLOCKED_BY_CLIENT|blockedbyclient/.test(e));
const allLogs = [];

async function device(opts, init) {
  const ctx = await newContext(browser, Object.assign({}, MOBILE, opts || {}));
  await ctx.route((u) => /^https?:$/.test(u.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), (r) => r.abort("blockedbyclient"));
  // Töne zählen (jeder Ton = ein Oszillator): prüft „Ton bei Übergängen“, ohne Lautsprecher
  await ctx.addInitScript(() => {
    const AC = window.AudioContext || window.webkitAudioContext;
    window.__tones = 0;
    if (AC) { const o = AC.prototype.createOscillator; AC.prototype.createOscillator = function () { window.__tones++; return o.call(this); }; }
  });
  if (init) await ctx.addInitScript(init.fn, init.arg);
  return ctx;
}
async function boot(ctx, clock) {
  const page = await ctx.newPage();
  const log = watch(page); allLogs.push(log);
  if (clock) await page.clock.install();
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForFunction(() => !document.getElementById("splash-screen") || document.getElementById("splash-screen").classList.contains("hidden"), null, { timeout: 15000 }).catch(() => {});
  await sleep(700);
  return { page, log };
}
async function reload(page) {
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(() => !document.getElementById("splash-screen") || document.getElementById("splash-screen").classList.contains("hidden"), null, { timeout: 15000 }).catch(() => {});
  await sleep(700);
}
async function openFitness(page) {
  await page.click('.tab[data-tab="fitness"]');
  await page.waitForSelector(".fx-root", { timeout: 8000 });
  if (!(await page.locator(".fx-root.fx-pg-hub").count())) { await page.evaluate(() => { const b = document.querySelector('.fx-root [data-a="back"]'); if (b) b.click(); }); }
  await page.waitForSelector(".fx-root.fx-pg-hub", { timeout: 8000 }); await sleep(250);
}
const tap = async (page, sel) => { await page.locator(sel).first().click({ timeout: 6000 }); await sleep(380); };
// Klick per Skript (für Abläufe mit angehaltener Test-Uhr: dort warten echte Klicks sonst auf Animationen)
const press = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) throw new Error("nicht gefunden: " + s); el.click(); }, sel);
const txt = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); return el ? el.textContent.replace(/\s+/g, " ").trim() : null; }, sel);
const topSheet = (page) => page.locator(".fx-sheet-ov.open").last();
async function waitTopSheet(page, re) {
  await page.waitForFunction((src) => { const l = document.querySelectorAll(".fx-sheet-ov.open"); const s = l[l.length - 1]; return !!s && new RegExp(src).test(s.textContent); }, re.source, { timeout: 6000 });
  await sleep(300);
}
async function closeTop(page) { const n = await page.locator(".fx-sheet-ov.open").count(); if (n) { await topSheet(page).locator(".fx-x").click(); await sleep(450); } }
async function closeAll(page) { for (let i = 0; i < 6 && (await page.locator(".fx-sheet-ov.open").count()); i++) await closeTop(page); }
const toast = (page) => page.evaluate(() => (document.getElementById("toast") || { textContent: "" }).textContent || "");
const mirror = (page) => page.evaluate(() => { try { return JSON.parse(localStorage.getItem("stundennachweis_fitness") || "null"); } catch (e) { return null; } });
const activeRec = (page) => page.evaluate(() => localStorage.getItem("stundennachweis_fitness_active"));
const idbState = (page) => page.evaluate(async () => {
  try {
    return await new Promise((resolve) => {
      const rq = indexedDB.open("stundennachweis-cache", 1);
      rq.onupgradeneeded = () => { try { rq.result.createObjectStore("kv"); } catch (e) { /* neu */ } };
      rq.onsuccess = () => { const db = rq.result; const g = db.transaction("kv", "readonly").objectStore("kv").get("state"); g.onsuccess = () => { db.close(); resolve(g.result ? g.result.json : null); }; g.onerror = () => { db.close(); resolve(null); }; };
      rq.onerror = () => resolve(null);
    });
  } catch (e) { return null; }
});
async function plantWork(page, note) {        // echte Arbeitsdaten im Zwischenspeicher → App läuft nicht mehr mit Beispieldaten
  await page.evaluate(async (data) => {
    await new Promise((resolve, reject) => {
      const rq = indexedDB.open("stundennachweis-cache", 1);
      rq.onupgradeneeded = () => { try { rq.result.createObjectStore("kv"); } catch (e) { /* gibt es schon */ } };
      rq.onsuccess = () => { const db = rq.result; const tx = db.transaction("kv", "readwrite");
        tx.objectStore("kv").put({ v: 1, ts: Date.now(), json: JSON.stringify(data), dirty: false, baseRev: null, baseModified: null, baseLegacy: false }, "state");
        tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error); };
      rq.onerror = () => reject(rq.error);
    });
  }, { entries: { "2026-12-01": { blocks: [{ start: "07:00", end: "15:00" }], category: "Montage", site: "Testbaustelle", note: note, photos: [], route: [] } }, savedAt: new Date().toISOString() });
  await reload(page);
}
const nowMs = (page) => page.evaluate(() => Date.now());
async function freezeClock(page) { await page.clock.pauseAt((await nowMs(page)) + 1000); }
// längere Wartezeit: in Sprüngen von höchstens 60 s (unter der 3-Minuten-Grenze, gilt also nicht als „Gerät schlief“), danach ein paar echte Bilder
async function wait(page, ms) { for (let left = ms - 400; left > 0; left -= 60000) await page.clock.fastForward(Math.min(60000, left)); await page.clock.runFor(Math.min(400, ms)); }
const ringTime = (page) => txt(page, "#fx-player .fx-ring-time");
const secOf = (t) => { const [m, s] = String(t || "").split(":").map(Number); return m * 60 + s; };
const phase = (page) => txt(page, "#fx-player .fx-pl-phase");
const plName = (page) => txt(page, "#fx-player .fx-pl-name");
const playLabel = (page) => page.evaluate(() => { const b = document.querySelector("#fx-player .fx-pl-play"); return b ? b.getAttribute("aria-label") : null; });
const pnote = (page) => txt(page, "#fx-player .fx-pl-pnote");
const playerOpen = (page) => page.evaluate(() => { const p = document.getElementById("fx-player"); return !!p && p.classList.contains("open"); });
const setHidden = (page, hidden) => page.evaluate((h) => {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
  document.dispatchEvent(new Event("visibilitychange"));
}, hidden);
// warten, bis Ein-/Ausblend-Animationen fertig sind (endlos laufende wie die Figuren nicht)
const settle = (page) => page.evaluate(() => Promise.race([
  Promise.all(document.getAnimations().filter((a) => { try { return a.playState === "running" && a.effect.getComputedTiming().endTime !== Infinity; } catch (e) { return false; } }).map((a) => a.finished.catch(() => {}))),
  new Promise((r) => setTimeout(r, 2500))
]));
const noOverflow = async (page) => { await settle(page); return noOverflow0(page); };
const noOverflow0 = (page) => page.evaluate(() => {
  const de = document.documentElement, r = document.querySelector(".fx-root"), pl = document.querySelector("#fx-player.open .fx-pl-in");
  const out = { doc: de.scrollWidth - de.clientWidth, root: r ? r.scrollWidth - r.clientWidth : 0, player: pl ? pl.scrollWidth - pl.clientWidth : 0, wide: [] };
  const vw = window.innerWidth;
  document.querySelectorAll(".fx-root *, #fx-player.open *, .fx-sheet-ov.open .fx-sheet *").forEach((el) => {
    const cs = getComputedStyle(el); if (cs.display === "none" || cs.visibility === "hidden" || cs.position === "fixed") return;
    // gewollt seitlich scrollbare Leisten innerhalb des Fitness-Bereichs nicht zählen; alles andere muss ganz sichtbar sein
    let p = el.parentElement, scroller = false;
    while (p && !p.matches(".fx-root, .fx-sheet, #fx-player")) { const s = getComputedStyle(p); if (/(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) { scroller = true; break; } p = p.parentElement; }
    if (scroller) return;
    const b = el.getBoundingClientRect(); if (b.width > 0 && (b.right > vw + 1 || b.left < -1)) out.wide.push((el.className && el.className.baseVal === undefined ? el.className : el.tagName) + " " + Math.round(b.left) + "–" + Math.round(b.right));
  });
  out.wide = out.wide.slice(0, 5);
  return out;
});
// Kontrast zweier Farben (WCAG)
function contrast(c1, c2) {
  const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  const a = lum(c1), b = lum(c2); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/* ============================================================================================================ */
section("Daten: Programme, Übungen, Quellen", async () => {
  const WANT = { "yoga-full": [20, 30, "Ganzkörper"], "yoga-lowback": [10, 15, "Unterer Rücken"], "yoga-bws": [8, 12, "BWS"], "yoga-neck": [8, 12, "Nacken & Schultern"],
    "yoga-hips": [10, 15, "Hüfte & Beine"], "yoga-morning": [5, 8, "Morgen"], "yoga-regen": [10, 15, "Regeneration nach der Arbeit"] };
  for (const [id, [a, b, label]] of Object.entries(WANT)) {
    const p = M.PROG[id]; const min = p ? M.programSec(p, OPT_BEG) / 60 : NaN;
    check(!!p && min >= a && min <= b, "Yoga „" + label + "“: " + min.toFixed(1) + " Min. (aus der echten Schrittfolge berechnet) – Auftrag " + a + "–" + b + " Min.");
  }
  check(M.PROGRAMS.filter((p) => p.kind === "yoga").length === 7, "genau 7 Yoga-Programme");
  const q = M.PROG["quick-10"]; const qm = q ? M.programSec(q, OPT_BEG) / 60 : 0;
  check(!!q && qm >= 9 && qm <= 11, "10-Minuten-Schnellprogramm: " + qm.toFixed(1) + " Min.");
  check(M.PROGRAMS.filter((p) => p.kind === "site").length >= 6, "Baustellen-Modus: " + M.PROGRAMS.filter((p) => p.kind === "site").length + " Programme");
  const bad = [];
  M.PROGRAMS.forEach((p) => {
    const b = M.programSec(p, OPT_BEG) / 60, a = M.programSec(p, OPT_ADV) / 60;
    if (p.range && (b < p.range[0] || b > p.range[1])) bad.push(p.id + " " + b.toFixed(1));
    if (p.rangeAdv && (a < p.rangeAdv[0] || a > p.rangeAdv[1])) bad.push(p.id + " (fortgeschr.) " + a.toFixed(1));
    if (!p.range) bad.push(p.id + " ohne Zielkorridor");
  });
  check(bad.length === 0, "alle " + M.PROGRAMS.length + " Programme liegen in ihrem Zeitkorridor (Einsteiger und Fortgeschrittene)" + (bad.length ? ": " + bad.join(", ") : ""));
  const missing = [];
  M.PROGRAMS.forEach((p) => p.items.forEach((it) => { if (!M.EX[it.ex]) missing.push(p.id + ":" + it.ex); if (it.adv && !M.EX[it.adv]) missing.push(p.id + ":" + it.adv); }));
  check(missing.length === 0, "jede Übung in jedem Programm gibt es in der Datenbank" + (missing.length ? ": " + missing.join(", ") : ""));
  const ids = M.EXERCISES.map((e) => e.id);
  check(new Set(ids).size === ids.length && M.EXERCISES.length >= 50, "Übungsdatenbank: " + M.EXERCISES.length + " Übungen, jede Kennung nur einmal");
  const incomplete = [];
  const str = ["name", "desc", "start", "form", "breath", "easier", "harder", "cue"];
  M.EXERCISES.forEach((e) => {
    const miss = str.filter((k) => typeof e[k] !== "string" || e[k].trim().length < 3);
    if (!Array.isArray(e.steps) || e.steps.length < 2) miss.push("steps");
    if (!Array.isArray(e.mistakes) || e.mistakes.length < 1) miss.push("mistakes");
    if (!Array.isArray(e.areas) || !e.areas.length) miss.push("areas");
    if (!Array.isArray(e.muscles) || !e.muscles.length || !Array.isArray(e.mt) || !e.mt.length) miss.push("muscles");
    if (!Array.isArray(e.src) || !e.src.length || e.src.some((k) => !M.SOURCES[k])) miss.push("src");
    if (![1, 2, 3].includes(e.level)) miss.push("level");
    if (!e.fig) miss.push("fig");
    if (miss.length) incomplete.push(e.id + "(" + miss.join(",") + ")");
  });
  check(incomplete.length === 0, "jede Übung hat alle Felder: Beschreibung, Ausgangsposition, Ablauf, Haltung, Atmung, Fehler, leichter/schwerer, Muskeln, Stufe, Quelle, Bild" + (incomplete.length ? ": " + incomplete.slice(0, 6).join(" ") : ""));
  const dose = M.EXERCISES.filter((e) => (e.type === "dehnung" && M.exDefaults(e, "beg").mode !== "time") || (e.type === "kraft" && !["reps", "hold"].includes(M.exDefaults(e, "beg").mode)));
  check(dose.length === 0, "Dehnungen laufen über Zeit, Kraftübungen über Sätze und Wiederholungen (bzw. Halten)" + (dose.length ? ": " + dose.map((e) => e.id).join(", ") : ""));
  const srcBad = Object.entries(M.SOURCES).filter(([, s]) => !/^https:\/\//.test(s.url) || !s.title || !s.org || !s.used);
  check(srcBad.length === 0 && Object.keys(M.SOURCES).length >= 8, Object.keys(M.SOURCES).length + " Quellen, alle mit Titel, Herausgeber, Verwendungszweck und https-Adresse");
  const orgs = Object.values(M.SOURCES).map((s) => s.org).join(" | ");
  check(/NHS/.test(orgs) && /NHS inform/i.test(orgs) && /VA\/DoD|Veterans/i.test(orgs), "Quellen enthalten NHS, NHS inform und VA/DoD");
  check(M.SAFETY.redNow.length >= 4 && /144|112/.test(M.SAFETY.callNow) && /1450/.test(M.SAFETY.callSoon), "Warnzeichen mit Notrufnummern (144/112) und Gesundheitsnummer 1450");
});

/* ============================================================================================================ */
section("Startseite, Navigation, bisherige Teile", async () => {
  const ctx = await device();
  const { page, log } = await boot(ctx);
  await openFitness(page);
  check((await txt(page, "#header-title")) === "Fitness", "Fitness-Bereich geöffnet (Kopfzeile „Fitness“)");
  const big = await page.$$eval(".fx-big", (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { p: e.dataset.p, top: r.top, bottom: r.bottom, h: r.height, w: r.width, t: e.textContent }; }));
  check(big.length === 3 && big.map((b) => b.p).join(",") === "webcams,training,yoga", "drei große Schaltflächen: Webcams, Training, Yoga");
  check(big.length === 3 && big[1].top >= big[0].bottom - 1 && big[2].top >= big[1].bottom - 1 && Math.abs(big[0].w - big[2].w) < 2, "… untereinander, gleich breit");
  check(big.every((b) => b.h >= 72), "… große Tippflächen (" + big.map((b) => Math.round(b.h)).join("/") + " px hoch)");
  await page.screenshot({ path: OUT + "/fx-01-start.png" });

  // Webcams: bisheriger Teil funktioniert weiter
  await tap(page, ".fx-big-cam");
  await sleep(900);
  const isOpen = (k) => page.evaluate((x) => { const e = document.querySelector('.fx-acc[data-key="' + x + '"]'); return e.classList.contains("open") && !e.classList.contains("moving") && e.querySelector(".fx-big").getAttribute("aria-expanded") === "true" && e.querySelector(".fx-acc-body").offsetHeight > 200; }, k);
  check(await isOpen("webcams") && await page.locator(".fx-root.fx-pg-hub").count() === 1 && (await txt(page, "#header-title")) === "Fitness", "Webcams: klappt auf derselben Seite nach unten auf");
  const arrow = await page.evaluate(() => [".fx-big-cam", ".fx-big-train"].map((s) => document.querySelector(s + " .fx-big-go svg").getBoundingClientRect() && getComputedStyle(document.querySelector(s + " .fx-big-go svg")).transform));
  check(arrow[0] !== "none" && arrow[1] === "none", "… Pfeil dreht sich nur beim offenen Bereich");
  const cams = await page.evaluate(() => { const g = document.getElementById("webcam-grid"); return g ? g.children.length : -1; });
  check(cams > 0, "Webcams: Kamerakarten werden wie bisher angezeigt (" + cams + ")");
  check(await page.locator("#webcam-refresh-btn").count() === 1 && await page.locator("#webcam-more-btn").count() === 1, "Webcams: Aktualisieren und Suche vorhanden");
  await tap(page, "#webcam-more-btn"); await page.fill("#wcs-input", "thurntaler"); await sleep(300);
  const camUrl = await page.evaluate(() => { const o = window.open; let u = ""; window.open = (x) => { u = x; return null; }; const b = document.querySelector('.wm-open[data-open="thurntaler"]'); if (b) b.click(); window.open = o; return u; });
  const TH = "https://www.webcamssillian.schultz.at/webcam/6er-Sesselbahn/";
  check(camUrl === TH, "Webcams: Thurntaler öffnet die Kamera „Bergstation 6er-Sesselbahn“ beim Betreiber");
  await tap(page, '.wm-row[data-wm="thurntaler"]');
  const thReq = page.waitForRequest((r) => r.url().startsWith(TH + "current/"), { timeout: 5000 }).catch(() => null);
  await tap(page, "#webcam-search-close"); await sleep(400);
  const r1 = await thReq;
  check(!!r1 && /current\/\d+\.jpg\?\d+$/.test(r1.url()), "Thurntaler: Live-Bild kommt vom Betreiber, mit Zeitstempel (nie aus dem Zwischenspeicher)");
  const th = await page.evaluate(() => { const c = document.querySelector('#webcam-grid .webcam-card[data-id="thurntaler"]'), i = c.querySelector("img"); const o = window.open; const u = []; window.open = (x) => { u.push(x); return null; }; c.querySelector(".webcam-label").click(); window.open = o;
    return { u, fit: getComputedStyle(i).objectFit, a: c.querySelector("a.webcam-credit").href }; });
  check(th.u.join() === TH && th.a === TH && th.fit === "contain", "… Antippen und Quellen-Link führen zum Betreiber, Bild wird nicht beschnitten");
  const thReq2 = page.waitForRequest((r) => r.url().startsWith(TH + "current/") && r.url() !== r1.url() && r.url().split("?")[1] !== r1.url().split("?")[1], { timeout: 5000 }).catch(() => null);
  await tap(page, "#webcam-refresh-btn");
  check(!!(await thReq2), "… „Aktualisieren“ holt ein neues Bild");

  // Training
  await tap(page, ".fx-big-train");
  await sleep(700);
  check(await isOpen("training") && await isOpen("webcams"), "Training: klappt darunter auf, Webcams bleiben offen");
  check(await page.evaluate(() => document.querySelector(".fx-acc-training").getBoundingClientRect().top >= document.querySelector(".fx-acc-webcams").getBoundingClientRect().bottom), "… Reihenfolge: erst Webcams bis zum Ende, dann Training");
  await tap(page, '.fx-acc-webcams .fx-acc-close'); await sleep(500);
  const shut = await page.evaluate(() => { const e = document.querySelector(".fx-acc-webcams"), r = e.querySelector(".fx-big").getBoundingClientRect(); return { open: e.classList.contains("open"), n: e.querySelector(".fx-acc-in").childElementCount, vis: r.top >= 0 && r.bottom <= innerHeight }; });
  check(!shut.open && shut.n === 0 && shut.vis, "„Webcams zuklappen“ schließt den Bereich, die Kopfzeile bleibt im Bild");
  const trIds = await page.$$eval(".fx-pg-training .fx-prog", (els) => els.map((e) => e.dataset.id));
  check(["site-before", "site-break", "site-standing", "site-after", "site-heavy", "site-freeday", "quick-10", "tr-back", "tr-lift"].every((id) => trIds.includes(id)), "Training: Baustellen-Modus, 10-Minuten-Programm und Kraftprogramme");
  check(await page.locator("#plan-switch .plan-tab").count() > 0 && await page.locator("#fit-add-workout").count() === 1, "Training: bisherige Studio-Pläne und Trainings-Log bleiben erhalten");
  await tap(page, "#fit-add-workout");
  check(await page.evaluate(() => document.getElementById("fit-workout-overlay").classList.contains("open")), "bisheriges „Training eintragen“ öffnet sich wie gewohnt");
  await page.evaluate(() => document.getElementById("fit-workout-overlay").classList.remove("open")); await sleep(300);
  // Bibliothek mit Suche, Filtern, Favoriten
  await tap(page, '.fx-seg-b[data-v="ex"]');
  const n0 = await page.locator("#fx-lib-list .fx-ex-row").count();
  check(n0 >= 40, "Übungs-Bibliothek: " + n0 + " Übungen im Training");
  await page.fill("#fx-q", "brücke"); await sleep(300);
  const found = await page.$$eval("#fx-lib-list .fx-ex-row", (els) => els.map((e) => e.dataset.id));
  check(found.includes("glute-bridge") && found.length < n0, "Suche „brücke“ findet die Gesäßbrücke (" + found.length + " Treffer)");
  await page.fill("#fx-q", "bruecke"); await sleep(300);
  const found2 = await page.$$eval("#fx-lib-list .fx-ex-row", (els) => els.map((e) => e.dataset.id));
  check(found2.join() === found.join(), "Suche ohne Umlaut („bruecke“) findet dasselbe");
  await page.fill("#fx-q", ""); await sleep(200);
  await page.selectOption("#fx-f-area", "nacken"); await sleep(250);
  const nArea = await page.locator("#fx-lib-list .fx-ex-row").count();
  check(nArea > 0 && nArea < n0, "Filter Bereich „Nacken & Schultern“: " + nArea + " Übungen");
  await page.selectOption("#fx-f-area", ""); await sleep(200);
  await tap(page, '.fx-chip[data-a="libType"][data-v="kraft"]');
  const kinds = await page.$$eval("#fx-lib-list .fx-ex-meta", (els) => els.map((e) => e.textContent.split(" · ")[0]));
  check(kinds.length > 0 && kinds.every((k) => k === "Kraft"), "Filter Art „Kraft“ zeigt nur Kraftübungen");
  await tap(page, '.fx-chip[data-a="libType"][data-v=""]');
  await page.locator('#fx-lib-list .fx-ex-row[data-id="bird-dog"] .fx-star').click(); await sleep(250);
  await tap(page, '.fx-chip[data-a="libFav"]');
  const favs = await page.$$eval("#fx-lib-list .fx-ex-row", (els) => els.map((e) => e.dataset.id));
  check(favs.length === 1 && favs[0] === "bird-dog", "Favorit setzen und Favoriten-Filter: nur „Vierfüßlerstand“ (bird-dog)");
  check(((await mirror(page)) || { favs: { ex: [] } }).favs.ex.includes("bird-dog"), "… Favorit ist gespeichert");
  await tap(page, '.fx-chip[data-a="libFav"]');
  // Übungsdetail
  await tap(page, '#fx-lib-list .fx-ex-row[data-id="bird-dog"]');
  await waitTopSheet(page, /Zielmuskeln/);
  const exText = await topSheet(page).textContent();             // textContent: Überschriften sind per CSS in Großbuchstaben
  check(["Zielmuskeln", "Ausgangsposition", "Ausführung", "Haltung", "Atmung", "Dosierung", "Häufige Fehler", "Leichter", "Schwerer", "Quellen"].every((w) => exText.includes(w)), "Übungsdetail: Muskeln, Ausgangsposition, Ablauf, Haltung, Atmung, Dosierung, Fehler, Varianten, Quellen");
  check(await topSheet(page).locator("svg").count() > 0 && /eigene Darstellung/.test(exText), "… mit Illustration (eigene Grafik, keine fremden Bildrechte)");
  await closeTop(page);
  await tap(page, '.fx-seg-b[data-v="prog"]');
  await tap(page, ".fx-big-train"); await sleep(500);

  // Yoga
  await tap(page, ".fx-big-yoga");
  const yIds = await page.$$eval(".fx-pg-yoga .fx-prog", (els) => els.map((e) => e.dataset.id));
  check(yIds.length === 7, "Yoga: 7 Programme");
  const lab = await page.$$eval(".fx-pg-yoga .fx-prog", (els) => els.map((e) => e.getAttribute("aria-label")));
  check(lab.every((l) => /ca\. \d+ Min\./.test(l)), "Yoga: jede Karte zeigt die berechnete Dauer");
  await tap(page, '.fx-prog[data-id="yoga-lowback"]');
  await waitTopSheet(page, /Starten/);
  const pText = await topSheet(page).innerText();
  check(/11 Übungen/.test(pText) && /ca\. 11 Min\./.test(pText), "Programm-Detail: Übungsliste und Dauer (11 Übungen, ca. 11 Min.)");
  await closeTop(page);
  await tap(page, ".fx-big-yoga"); await sleep(500);

  // Ernährung (bisheriger Teil)
  await tap(page, '.fx-tile[data-p="food"]');
  check(await page.locator("#fit-add-meal").count() === 1 && await page.locator("#recipe-search-input").count() === 1, "Ernährung & Rezepte: bisherige Funktionen vorhanden");
  await tap(page, "#fit-add-meal");
  check(await page.evaluate(() => document.getElementById("fit-meal-overlay").classList.contains("open")), "… „Neue Idee“ öffnet sich wie gewohnt");
  await page.evaluate(() => document.getElementById("fit-meal-overlay").classList.remove("open")); await sleep(300);
  await tap(page, '.fx-root [data-a="back"]');
  // Sicherheit, Quellen
  await tap(page, '.fx-foot [data-a="safety"]');
  await waitTopSheet(page, /Sofort Hilfe/);
  const sText = await topSheet(page).innerText();
  check(/Reithosen/.test(sText) && /144/.test(sText) && /1450/.test(sText) && /ersetzen keine/.test(sText), "Sicherheit: Warnzeichen, Notruf, Hinweis „kein Ersatz für Behandlung“");
  await closeTop(page);
  await tap(page, '.fx-foot [data-a="sources"]');
  await waitTopSheet(page, /Quellen/);
  const links = await topSheet(page).locator("a[href]").evaluateAll((as) => as.map((a) => a.href));
  check(links.length >= 8 && links.every((h) => h.startsWith("https://")), "Quellen: " + links.length + " Verweise, alle https");
  await closeTop(page);
  check(quiet(log).length === 0, "keine Skript-Fehler" + (quiet(log).length ? ": " + quiet(log).slice(0, 3).join(" | ") : ""));
  await ctx.close();
});

/* ============================================================================================================ */
section("Player: Uhrzeit-genauer Timer, Pause, Hintergrund", async () => {
  const ctx = await device();
  const { page, log } = await boot(ctx, true);
  await openFitness(page);
  await tap(page, ".fx-big-yoga");
  await tap(page, '.fx-seg-b[data-v="ex"]');
  await tap(page, '#fx-lib-list .fx-ex-row[data-id="shoulder-rolls"]');
  await waitTopSheet(page, /Einzeln üben/);
  const SEC = M.exDefaults(M.EX["shoulder-rolls"], "beg").sec;              // 30 s, ohne Seitenwechsel
  await freezeClock(page);
  const tones0 = await page.evaluate(() => window.__tones);
  await press(page, '.fx-sheet-ov.open [data-a="solo"]');
  await page.clock.runFor(100);
  check(await playerOpen(page), "Einzeln üben: Player öffnet im Vollbild");
  check(/Gleich geht/.test(await phase(page)) && (await ringTime(page)) === "0:10", "Vorbereitung 10 s, Countdown zeigt 0:10");
  await page.clock.runFor(9700);                                           // 9,8 s nach dem Start
  check(/Gleich geht/.test(await phase(page)) && (await ringTime(page)) === "0:01", "nach 9,8 s: noch Vorbereitung (0:01)");
  await page.clock.runFor(400);                                            // 10,2 s
  check(/Übung 1 von 1/.test(await phase(page)) && (await ringTime(page)) === "0:" + SEC, "nach 10,2 s: Übung läuft, " + SEC + " s Countdown");
  check((await page.evaluate(() => window.__tones)) > tones0, "Ton beim Übergang Vorbereitung → Übung");
  const ring0 = await page.evaluate(() => Number(document.querySelector("#fx-player .fx-ring-fg").getAttribute("stroke-dashoffset")));
  await page.clock.runFor(10000);
  const ring1 = await page.evaluate(() => Number(document.querySelector("#fx-player .fx-ring-fg").getAttribute("stroke-dashoffset")));
  check(ring1 > ring0 + 50 && (await ringTime(page)) === "0:" + (SEC - 10), "Fortschrittsring läuft mit, Restzeit stimmt (0:" + (SEC - 10) + ")");
  // Pause: Zeit steht, zählt nicht als Trainingszeit
  await press(page, '#fx-player [data-a="toggle"]');
  check((await playLabel(page)) === "Fortsetzen" && /Angehalten/.test(await pnote(page)), "Pause: angehalten, Knopf zeigt „Fortsetzen“");
  await wait(page, 60000);
  check((await ringTime(page)) === "0:" + (SEC - 10), "während der Pause (60 s) läuft keine Zeit ab");
  await press(page, '#fx-player [data-a="toggle"]');
  check((await playLabel(page)) === "Anhalten", "Fortsetzen");
  await wait(page, (SEC - 10) * 1000 - 400);
  check(/Übung 1 von 1/.test(await phase(page)) && (await ringTime(page)) === "0:01", "kurz vor dem Ende: 0:01");
  const tones1 = await page.evaluate(() => window.__tones);
  await page.clock.runFor(600);
  check(await page.locator("#fx-player .fx-sum-hero.ok").count() === 1, "Übung endet genau nach Ablauf der Zeit → „Geschafft!“");
  check((await page.evaluate(() => window.__tones)) >= tones1 + 4, "Abschluss-Ton");
  const m1 = await mirror(page);
  const s1 = m1 && m1.sessions.find((s) => s.progId === "ex:shoulder-rolls");
  check(!!s1 && s1.status === "done", "abgeschlossene Einheit gespeichert (Status „abgeschlossen“)");
  check(!!s1 && Math.abs(s1.activeSec - (10 + SEC)) <= 1, "aktive Zeit " + (s1 && s1.activeSec) + " s = Vorbereitung + Übung (die 60 s Pause zählen nicht)");
  check((await activeRec(page)) === null, "nach dem Abschluss keine „unterbrochene Einheit“ mehr gespeichert");
  // Bewertung + Notiz im Abschluss
  await press(page, '#fx-player [data-a="feel"][data-v="3"]');
  await page.fill("#fx-sum-note", "Schultern locker");
  await press(page, '#fx-player [data-a="closeDone"]');
  await page.clock.runFor(500);
  const s1b = ((await mirror(page)) || { sessions: [] }).sessions.find((s) => s.progId === "ex:shoulder-rolls");
  check(!!s1b && s1b.feel === 3 && s1b.note === "Schultern locker", "Bewertung und Notiz werden beim Schließen gespeichert");
  check(!(await playerOpen(page)), "„Fertig“ schließt den Player");

  // Längeres Programm: kurz im Hintergrund → läuft genau weiter; lange im Hintergrund → nach 3 Min. automatisch angehalten
  const P = M.PROG["yoga-morning"];
  await page.clock.resume();
  await tap(page, '.fx-seg-b[data-v="prog"]');
  await tap(page, '.fx-prog[data-id="yoga-morning"]');
  await waitTopSheet(page, /Starten/);
  await freezeClock(page);
  await press(page, '.fx-sheet-ov.open [data-a="start"]');
  await page.clock.runFor(12000);                                          // 12 s: erste Übung läuft seit 2 s
  let exp = stepAt(P, 12);
  const n12 = await plName(page), r12 = await ringTime(page);
  // Anzeige wird je Bild (16 ms) erneuert – genau auf der Sekundengrenze darf sie noch die vorige Sekunde zeigen
  check(n12 === exp.name && Math.abs(secOf(r12) - Math.ceil(exp.left)) <= 1, "Programm läuft: „" + exp.name + "“, noch " + Math.ceil(exp.left) + " s (Anzeige: " + r12 + ")");
  await setHidden(page, true);                                              // Bildschirm aus / andere App
  await page.clock.fastForward(60000);                                      // im Hintergrund kommen kaum Takte an
  await setHidden(page, false);
  await page.clock.runFor(200);
  exp = stepAt(P, 72.2);
  check((await plName(page)) === exp.name && (await playLabel(page)) === "Anhalten", "60 s im Hintergrund: läuft weiter, jetzt „" + exp.name + "“ (genau nach Uhrzeit)");
  check(Math.abs(secOf(await ringTime(page)) - Math.ceil(exp.left)) <= 1, "… Restzeit stimmt nach dem Zurückkommen (" + (await ringTime(page)) + ")");
  // Gerät schläft 10 Minuten (kein einziger Takt dazwischen); letzter Takt bei 72,2 s
  await page.clock.fastForward(600000);
  await page.clock.runFor(200);
  exp = stepAt(P, 72.2 + 180);
  check((await playLabel(page)) === "Fortsetzen" && /Hintergrund/.test(await pnote(page)), "10 Min. ohne Takt (Gerät schlief): automatisch angehalten – „App war länger im Hintergrund“");
  check((await plName(page)) === exp.name && (await ringTime(page)) === "0:" + String(Math.ceil(exp.left)).padStart(2, "0"), "… angehalten genau 3 Min. nach dem letzten Takt: „" + exp.name + "“, noch " + Math.ceil(exp.left) + " s");
  const rtA = await ringTime(page);
  await wait(page, 30000);
  check((await ringTime(page)) === rtA, "… und es läuft nichts von selbst weiter");
  // Weiter / Wiederholen / +15 s / Übung überspringen
  await press(page, '#fx-player [data-a="toggle"]');
  if (/^Pause/.test(await phase(page))) { await press(page, '#fx-player [data-a="skip"]'); await page.clock.runFor(200); }
  const nameB = await plName(page);
  await press(page, '#fx-player [data-a="repeat"]');
  await page.clock.runFor(200);
  check((await plName(page)) === nameB && /wiederholen|von vorn/i.test(await toast(page)), "Wiederholen: Übung beginnt von vorn");
  let ph = "";
  for (let i = 0; i < 4 && !/^Pause/.test(ph); i++) { await press(page, '#fx-player [data-a="skip"]'); await page.clock.runFor(200); ph = await phase(page); }
  check(/^Pause/.test(ph), "Weiter: springt in die Pause vor der nächsten Übung („" + ph + "“)");
  const restBefore = await ringTime(page);
  await press(page, '#fx-player [data-a="addRest"]');
  await page.clock.runFor(100);
  check(secOf(await ringTime(page)) - secOf(restBefore) >= 14, "+15 s verlängert die Pause (" + restBefore + " → " + (await ringTime(page)) + ")");
  check(/als Nächstes Übung \d+ von 8/.test(await phase(page)) && (await plName(page)).length > 2, "Pause zeigt die nächste Übung mit Bild und Namen („" + (await plName(page)) + "“)");
  const nextName = await plName(page);
  await press(page, '#fx-player [data-a="skip"]');
  await page.clock.runFor(200);
  check((await plName(page)) === nextName && /Übung \d+ von 8/.test(await phase(page)), "Pause überspringen → „" + nextName + "“ beginnt („" + (await phase(page)) + "“)");
  check(await page.locator("#fx-player .fx-pl-next").count() === 1, "während der Übung: Vorschau „Als Nächstes“");
  await press(page, '#fx-player [data-a="skipEx"]');
  await page.clock.runFor(200);
  check(/^Pause/.test(await phase(page)), "Übung überspringen → Übergang zur nächsten Übung");
  // Verkleinern → Mini-Player → wieder öffnen
  await press(page, '#fx-player [data-a="minimize"]');
  await page.clock.runFor(400);
  check(!(await playerOpen(page)) && await page.evaluate(() => document.getElementById("fx-mini").classList.contains("on")), "Verkleinern: Mini-Player über der Leiste, Einheit läuft weiter");
  await press(page, '#fx-mini [data-a="expand"]');
  await page.clock.runFor(200);
  check(await playerOpen(page), "Mini-Player antippen öffnet den Player wieder");
  // Abbrechen nur mit Rückfrage; „Weiter trainieren“ läuft weiter
  await press(page, '#fx-player [data-a="askEnd"]');
  check(await page.evaluate(() => document.querySelector("#fx-player .fx-pl-confirm").classList.contains("on")) && (await playLabel(page)) === "Fortsetzen", "X fragt nach („Einheit beenden?“) und hält solange an");
  await press(page, '#fx-player [data-a="keepGoing"]');
  check((await playLabel(page)) === "Anhalten" && !(await page.evaluate(() => document.querySelector("#fx-player .fx-pl-confirm").classList.contains("on"))), "„Weiter trainieren“: Rückfrage zu, Einheit läuft weiter");
  await press(page, '#fx-player [data-a="askEnd"]');
  await press(page, '#fx-player [data-a="endNow"]');
  await page.clock.runFor(300);
  const sumText = await txt(page, "#fx-player");
  check(/Einheit beendet/.test(sumText) && /zählen nicht in der Statistik|zählt nicht/.test(sumText), "Beenden: „Einheit beendet – zählt nicht in der Statistik“");
  const m2 = await mirror(page);
  const ab = m2.sessions.find((s) => s.progId === "yoga-morning");
  check(!ab || ab.status === "aborted", "abgebrochene Einheit ist nie „abgeschlossen“ (" + (ab ? "im Verlauf als abgebrochen" : "nicht gespeichert, zu kurz") + ")");
  check((await activeRec(page)) === null, "nach dem Abbrechen keine automatische Fortsetzung gespeichert");
  await wait(page, 60000);
  check(/Einheit beendet/.test(await txt(page, "#fx-player")), "nach dem Abbrechen läuft nichts von selbst weiter");
  await press(page, '#fx-player [data-a="closeDone"]');
  await page.clock.resume();
  await sleep(500);
  check(quiet(log).length === 0, "keine Skript-Fehler" + (quiet(log).length ? ": " + quiet(log).slice(0, 3).join(" | ") : ""));
  await ctx.close();
});

/* ============================================================================================================ */
section("Sätze und Wiederholungen", async () => {
  const ctx = await device();
  const { page, log } = await boot(ctx, true);
  await openFitness(page);
  await tap(page, ".fx-big-train");
  await tap(page, '.fx-prog[data-id="tr-back"]');
  await waitTopSheet(page, /Starten/);
  const c = M.compileSteps(M.PROG["tr-back"], OPT_BEG);
  await freezeClock(page);
  await press(page, '.fx-sheet-ov.open [data-a="start"]');
  await page.clock.runFor(200);
  await press(page, '#fx-player [data-a="skip"]');                       // „Los“ – Vorbereitung überspringen
  await page.clock.runFor(200);
  const first = c.steps[1];
  check(first.k === "set" && /Satz 1 von/.test(await phase(page)), "Kraftübung: „Satz 1 von " + first.sets + "“ mit Wiederholungszahl");
  check(await page.locator("#fx-player .fx-set-big b").textContent() === String(first.reps) && await page.locator("#fx-player .fx-set-done").isVisible(), "… " + first.reps + " Wiederholungen, Knopf „Satz fertig“ sichtbar");
  await wait(page, 2 * 60000);
  check(/Satz 1 von/.test(await phase(page)), "Satz läuft nie von selbst weiter (2 Min. gewartet)");
  check((await playLabel(page)) === "Anhalten", "… und wird in dieser Zeit nicht angehalten");
  await wait(page, 14 * 60000);
  check((await playLabel(page)) === "Fortsetzen" && /lange kein Satz/.test(await pnote(page)), "nach 15 Min. ohne Bestätigung automatisch angehalten");
  await press(page, "#fx-player .fx-set-done");
  await page.clock.runFor(200);
  const ph2 = await phase(page);
  check(!/Satz 1 von/.test(ph2) && (await playLabel(page)) === "Anhalten", "„Satz fertig“: setzt fort und geht weiter („" + ph2 + "“)");
  const m = await page.evaluate(() => JSON.parse(localStorage.getItem("stundennachweis_fitness_active") || "null"));
  check(!!m && m.ex[0].sets === 1 && m.ex[0].reps === first.reps, "bestätigter Satz ist mitgezählt (1 Satz, " + first.reps + " Wdh.)");
  await press(page, '#fx-player [data-a="askEnd"]');
  await press(page, '#fx-player [data-a="endNow"]');
  await page.clock.runFor(300);
  await press(page, '#fx-player [data-a="closeDone"]');
  await page.clock.resume();
  await sleep(400);
  check(quiet(log).length === 0, "keine Skript-Fehler" + (quiet(log).length ? ": " + quiet(log).slice(0, 3).join(" | ") : ""));
  await ctx.close();
});

/* ============================================================================================================ */
section("Fortschritt: nur Abgeschlossenes zählt, Speicherung, Fortsetzen nach Neuladen", async () => {
  const ctx = await device();
  const { page, log } = await boot(ctx, true);
  await plantWork(page, "FX-ARBEIT");                                     // echte Arbeitsdaten → die App speichert in ihren Zwischenspeicher
  await openFitness(page);
  check(/Noch keine Einheit/.test(await txt(page, ".fx-status")), "anfangs: „Noch keine Einheit“");
  // 1) abgeschlossene Einheit (Pause am Arbeitsplatz, 3 Übungen)
  const P = M.PROG["site-break"], secB = M.programSec(P, OPT_BEG);
  await tap(page, ".fx-big-train");
  await tap(page, '.fx-prog[data-id="site-break"]');
  await waitTopSheet(page, /Starten/);
  await freezeClock(page);
  await press(page, '.fx-sheet-ov.open [data-a="start"]');
  await wait(page, (secB + 2) * 1000);                                     // Sprünge ≤ 60 s: zählt als Vordergrund, endet regulär
  check(await page.locator("#fx-player .fx-sum-hero.ok").count() === 1, "„" + P.name + "“ bis zum Ende (" + Math.round(secB) + " s) → abgeschlossen");
  await press(page, '#fx-player [data-a="closeDone"]');
  await page.clock.resume();
  await sleep(600);
  // 2) abgebrochene Einheit
  await tap(page, '.fx-prog[data-id="site-standing"]');
  await waitTopSheet(page, /Starten/);
  await tap(page, '.fx-sheet-ov.open [data-a="start"]');
  await sleep(500);
  await tap(page, '#fx-player [data-a="askEnd"]');
  await tap(page, '#fx-player [data-a="endNow"]');
  await tap(page, '#fx-player [data-a="closeDone"]');
  check(/Diese Woche: 1 Einheit/.test(await txt(page, ".fx-status")), "Startseite: „Diese Woche: 1 Einheit“ – die abgebrochene zählt nicht");
  await tap(page, '.fx-tile[data-p="progress"]');
  const stats = await page.$$eval(".fx-stat", (els) => els.map((e) => Array.from(e.children).map((c) => c.textContent.trim()).join(" ")));
  check(stats.some((s) => /^Diese Woche 1 Einheit/.test(s)) && stats.some((s) => /^Dieser Monat 1 Einheit/.test(s)) && stats.some((s) => /^Gesamt 1 Einheit/.test(s)), "Fortschritt: Woche, Monat, gesamt je 1 Einheit");
  const nEx = M.compileSteps(P, OPT_BEG).list.length;
  check(stats.some((s) => /^Aktuelle Serie 1 Tag/.test(s)) && stats.some((s) => s.startsWith("Übungen gemacht " + nEx)), "Serie 1 Tag, " + nEx + " Übungen gemacht");
  check(await page.locator(".fx-cal-c.today.has").count() === 1 && await page.locator(".fx-bar-hit").count() === 8, "Kalender markiert heute, Diagramm zeigt 8 Wochen");
  const hist = await page.$$eval(".fx-hist-r", (els) => els.map((e) => e.textContent.replace(/\s+/g, " ")));
  check(hist.some((h) => /abgeschlossen/.test(h)), "Verlauf zeigt die abgeschlossene Einheit");
  await tap(page, '.fx-bar-hit >> nth=7');
  check(/Min\./.test(await txt(page, ".fx-tip")), "Diagramm: Wert beim Antippen sichtbar");
  await tap(page, '[data-a="toggleTable"]');
  check(await page.locator(".fx-table tbody tr").count() === 8, "Diagramm auch als Tabelle");
  await tap(page, '[data-a="toggleTable"]');
  // Export
  const dj = page.waitForEvent("download", { timeout: 8000 }).catch(() => null);
  await tap(page, '.fx-export [data-v="json"]');
  const fj = await dj;
  let ej = null; try { ej = JSON.parse(fs.readFileSync(await fj.path(), "utf8")); } catch (e) { /* leer */ }
  check(!!fj && /^fitness-daten-\d{4}-\d{2}-\d{2}\.json$/.test(fj.suggestedFilename()) && ej && ej.sessions.some((s) => s.progId === "site-break" && s.status === "done"), "Export JSON: Datei mit allen Einheiten");
  const dc = page.waitForEvent("download", { timeout: 8000 }).catch(() => null);
  await tap(page, '.fx-export [data-v="csv"]');
  const fc = await dc;
  const csv = fc ? fs.readFileSync(await fc.path(), "utf8") : "";
  check(/^﻿"Datum";"Beginn"/.test(csv) && /"abgeschlossen"/.test(csv), "Export CSV: Tabelle (Semikolon, Excel-tauglich)");
  // Speicherung: Gerätekopie und Zwischenspeicher der App
  await page.waitForTimeout(900);
  const idb = await idbState(page);
  let idbFit = null; try { idbFit = JSON.parse(idb).fitness; } catch (e) { /* leer */ }
  check(!!idbFit && idbFit.sessions.some((s) => s.progId === "site-break"), "Fitness-Daten liegen im gemeinsamen Speicher der App (wie alle App-Daten → Sicherung/Cloud)");
  check(JSON.parse(idb).entries && JSON.parse(idb).entries["2026-12-01"], "… die Arbeitszeit-Daten sind unverändert daneben");
  const before = (await mirror(page)).sessions.length;
  await reload(page);
  await openFitness(page);
  check(/Diese Woche: 1 Einheit/.test(await txt(page, ".fx-status")) && (await mirror(page)).sessions.length === before, "nach Neuladen: alles da, nichts doppelt (" + before + (before === 1 ? " Eintrag" : " Einträge") + ")");
  await page.evaluate(() => localStorage.removeItem("stundennachweis_fitness"));
  await reload(page);
  await openFitness(page);
  const m3 = await mirror(page);
  check(/Diese Woche: 1 Einheit/.test(await txt(page, ".fx-status")) && m3 && m3.sessions.length === before, "Gerätekopie gelöscht → aus dem Speicher der App wiederhergestellt, ohne Doppelte");
  // Unterbrochene Einheit: nach Neuladen „Fortsetzen?“, startet pausiert
  await tap(page, ".fx-big-yoga");
  await tap(page, '.fx-prog[data-id="yoga-neck"]');
  await waitTopSheet(page, /Starten/);
  await tap(page, '.fx-sheet-ov.open [data-a="start"]');
  await tap(page, '#fx-player [data-a="skip"]');
  await sleep(1500);
  const nm = await plName(page);
  await reload(page);
  await openFitness(page);
  check(/Unterbrochene Einheit/.test(await txt(page, ".fx-banner-warn")) && /öffnet pausiert/.test(await txt(page, ".fx-banner-warn")), "nach Neuladen: Hinweis „Unterbrochene Einheit … öffnet pausiert“");
  check(!(await playerOpen(page)), "… nichts startet von selbst");
  const pc = await page.evaluate(() => { const b = document.querySelector('.fx-banner-warn [data-a="resume"]'); const s = getComputedStyle(b); return [s.color, s.backgroundColor]; });
  check(contrast(pc[0], pc[1]) >= 4.5, "Kontrast Knopf „Fortsetzen“ (weiß auf Orange): " + contrast(pc[0], pc[1]).toFixed(2) + ":1");
  await tap(page, '.fx-banner-warn [data-a="resume"]');
  check((await playerOpen(page)) && (await playLabel(page)) === "Start" && /Unterbrochene Einheit/.test(await pnote(page)), "Fortsetzen: Player öffnet angehalten („Start“ drücken, wenn bereit)");
  check((await plName(page)) === nm, "… an derselben Stelle („" + nm + "“)");
  const rt = await ringTime(page); await sleep(1500);
  check((await ringTime(page)) === rt, "… Zeit läuft erst nach „Start“");
  await tap(page, '#fx-player [data-a="toggle"]');
  await sleep(1300);
  check((await ringTime(page)) !== rt, "nach „Start“ läuft die Zeit weiter");
  await tap(page, '#fx-player [data-a="askEnd"]');
  await tap(page, '#fx-player [data-a="endNow"]');
  await tap(page, '#fx-player [data-a="closeDone"]');
  check(/Diese Woche: 1 Einheit/.test(await txt(page, ".fx-status")), "weiterhin genau 1 gezählte Einheit");
  await page.screenshot({ path: OUT + "/fx-02-start-mit-daten.png" });
  check(quiet(log).length === 0, "keine Skript-Fehler" + (quiet(log).length ? ": " + quiet(log).slice(0, 3).join(" | ") : ""));
  await ctx.close();
});

/* ============================================================================================================ */
section("Assistent, Wochenplan, eigenes Programm, Einstellungen", async () => {
  const ctx = await device({ permissions: ["notifications"] });
  const { page, log } = await boot(ctx);
  await openFitness(page);
  // Assistent
  await tap(page, '.fx-mini-grid [data-a="assist"]');
  await waitTopSheet(page, /Vorschlag/);
  check(await topSheet(page).locator('.fx-rec [data-a="go"]').count() === 1, "Assistent: Vorschlag mit Start-Knopf");
  await topSheet(page).locator('[data-a="ans"][data-k="time"][data-v="5"]').click(); await sleep(250);
  const r5 = await topSheet(page).locator(".fx-rec .fx-prog").first().getAttribute("aria-label");
  const m5 = Number((r5.match(/ca\. (\d+) Min/) || [])[1]);
  check(m5 > 0 && m5 <= 6, "5 Minuten Zeit → Vorschlag passt hinein (" + r5 + ")");
  await topSheet(page).locator('[data-a="ans"][data-k="work"][data-v="hard"]').click(); await sleep(200);
  await topSheet(page).locator('[data-a="ans"][data-k="time"][data-v="10"]').click(); await sleep(250);
  const rh = await topSheet(page).locator(".fx-rec").innerText();
  check(/harten Baustellentag/.test(rh) && /sanft/i.test(rh), "harter Baustellentag → sanfte Entlastung, mit Begründung");
  await topSheet(page).locator('[data-a="ans"][data-k="pain"][data-v="strong"]').click(); await sleep(250);
  const rs = await topSheet(page).innerText();
  check(/Heute bitte kein Training/.test(rs) && await topSheet(page).locator('.fx-rec [data-a="go"]').count() === 0 && /144|112/.test(rs), "starke Beschwerden/Warnzeichen → keine Trainingsempfehlung, Notruf-Hinweis");
  await closeTop(page);
  // Wochenplan
  await tap(page, '.fx-tile[data-p="plan"]');
  const todayIdx = await page.evaluate(() => (new Date().getDay() + 6) % 7);
  await page.selectOption('select[data-day="' + todayIdx + '"]', "yoga-morning"); await sleep(500);
  check(/Wochenplan gespeichert/.test(await toast(page)) && /Morgenmobilisation/.test(await txt(page, ".fx-day.today")), "fester Wochentag: heute „Morgenmobilisation“ geplant");
  check(await page.locator('.fx-day.today [data-a="start"]').count() === 1, "… mit Start-Knopf für heute");
  await tap(page, '.fx-day.today [data-a="planDay"]');
  await waitTopSheet(page, /Verschieben auf/);
  const target = await topSheet(page).locator('[data-a="move"]').first().getAttribute("data-v");
  await topSheet(page).locator('[data-a="move"]').first().click(); await sleep(500);
  check(/Verschoben auf/.test(await txt(page, ".fx-day.today")), "Tag verschieben: heute „Verschoben auf …“");
  const sameWeek = await page.evaluate((t) => { const d = new Date(), m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)); const e = new Date(m); e.setDate(m.getDate() + 6); const [y, mo, da] = t.split("-").map(Number); const x = new Date(y, mo - 1, da); return x >= m && x <= e; }, target);
  if (!sameWeek) await tap(page, '[data-a="planWeek"][data-v="1"]');
  const moved = await page.$$eval(".fx-day", (els) => els.map((e) => e.textContent.replace(/\s+/g, " ")));
  check(moved.some((t) => /Morgenmobilisation/.test(t) && /verschoben vom/.test(t)), "… am Zieltag steht das Programm („verschoben vom …“)");
  if (!sameWeek) await tap(page, '[data-a="planWeek"][data-v="-1"]');
  await tap(page, '.fx-day.today [data-a="planDay"]');
  await waitTopSheet(page, /Programm nur für diesen Tag/);
  await topSheet(page).locator("#fx-day-prog").selectOption("site-before"); await sleep(400);
  check((await txt(page, ".fx-day.today")).includes(M.PROG["site-before"].name), "einzelnen Tag ändern (nur dieser Tag): „" + M.PROG["site-before"].name + "“");
  const skip = topSheet(page).locator('[data-a="skip"]');
  if (await skip.count()) { await skip.click(); await sleep(500); }
  check(/Ausgelassen/.test(await txt(page, ".fx-day.today")), "Tag auslassen: „Ausgelassen“ – kein Zwang");
  const g0 = Number(await txt(page, '.fx-goal-set .fx-stepper:first-child b'));
  await tap(page, '[data-a="goal"][data-k="sessions"][data-v="1"]');
  check(Number(await txt(page, '.fx-goal-set .fx-stepper:first-child b')) === g0 + 1, "eigenes Wochenziel einstellbar (" + g0 + " → " + (g0 + 1) + ")");
  // Wochenendplan mit eigenen Geräten: Freitag und Sonntag, andere Tage bleiben
  const daysBefore = (await mirror(page)).plan.days;
  await tap(page, '.fx-root [data-a="back"]');
  await tap(page, ".fx-big-train"); await sleep(600);
  const home = await page.$$eval('.fx-pg-training .fx-prog[data-id^="home-"]', (els) => els.map((e) => e.dataset.id));
  check(home.join() === "home-fri,home-sun", "Training: „Dein Wochenende“ mit Freitag und Sonntag steht ganz oben");
  await tap(page, '[data-a="homePlan"]');
  const hp = (await mirror(page)).plan;
  check(hp.days[4].prog === "home-fri" && hp.days[6].prog === "home-sun" && [0, 1, 2, 3, 5].every((i) => JSON.stringify(hp.days[i]) === JSON.stringify(daysBefore[i])), "… ein Tipp übernimmt Freitag und Sonntag, alle anderen Tage bleiben unverändert");
  check(hp.goal.sessions === hp.days.filter(Boolean).length && await page.locator('[data-a="homePlan"]').count() === 0, "… Wochenziel passt dazu, danach steht dort „Steht im Wochenplan“");
  await tap(page, '.fx-prog[data-id="home-sun"]');
  await waitTopSheet(page, /Du brauchst/);
  const hs = await topSheet(page).textContent();
  check(/Butterfly-Maschine, Kurzhanteln, Langhantel, Schrägbank/.test(hs) && /Kreuzheben/.test(hs) && !/Latzug/i.test(hs), "… Sonntag zeigt die benötigten Geräte");
  await topSheet(page).locator('[data-a="start"]').click(); await sleep(700);
  check(await page.locator(".fx-player svg").count() > 0, "… Sonntag lässt sich starten, Player öffnet sich");
  await page.reload(); await sleep(1500);
  await openFitness(page);
  check((await mirror(page)).plan.days[4].prog === "home-fri", "… nach Neuladen noch im Wochenplan");
  if (await page.locator('[data-a="discard"]').count()) await tap(page, '[data-a="discard"]');
  await tap(page, '.fx-tile[data-p="plan"]');
  await tap(page, '[data-a="planWizard"]');
  await waitTopSheet(page, /Vorschlag übernehmen/);
  await topSheet(page).locator('[data-a="apply"]').click(); await sleep(500);
  const mp = await mirror(page);
  check(mp && mp.plan.days.filter(Boolean).length === 3 && mp.plan.goal.sessions === 3, "Plan-Vorschlag: 3 Tage übernommen, Ziel 3 Einheiten");
  await tap(page, '.fx-root [data-a="back"]');
  // Eigenes Programm
  await tap(page, ".fx-big-train");
  await tap(page, '[data-a="newCustom"]');
  await waitTopSheet(page, /Eigenes Programm/);
  await topSheet(page).locator("#fx-ed-name").fill("Mein Rücken-Mix");
  await topSheet(page).locator('[data-a="add"]').click(); await sleep(400);
  await waitTopSheet(page, /Übung hinzufügen/);
  await topSheet(page).locator("#fx-pick-q").fill("brücke"); await sleep(250);
  await topSheet(page).locator('[data-a="pick"][data-id="glute-bridge"]').click(); await sleep(450);
  await topSheet(page).locator('[data-a="add"]').click(); await sleep(400);
  await topSheet(page).locator("#fx-pick-q").fill("katze"); await sleep(250);
  await topSheet(page).locator('[data-a="pick"][data-id="cat-cow"]').click(); await sleep(450);
  await topSheet(page).locator('[data-a="mv"][data-i="1"][data-v="-1"]').click(); await sleep(250);
  await topSheet(page).locator('[data-a="inc"][data-i="0"][data-k="sec"][data-v="5"]').click(); await sleep(250);
  await topSheet(page).locator("#fx-ed-trans").selectOption("20");
  await topSheet(page).locator('[data-a="save"]').click(); await sleep(600);
  const mc = await mirror(page);
  const cp = mc && mc.custom.find((c) => c.name === "Mein Rücken-Mix");
  check(!!cp && cp.items.map((i) => i.ex).join(",") === "cat-cow,glute-bridge" && cp.items[0].sec === 50 && cp.trans === 20, "eigenes Programm: Auswahl, Reihenfolge, Dauer (50 s) und Pause (20 s) gespeichert");
  check(await page.locator('.fx-prog[data-id="' + (cp ? cp.id : "x") + '"]').count() === 1, "… erscheint unter „Eigene Programme“");
  await tap(page, '.fx-prog[data-id="' + cp.id + '"]');
  await waitTopSheet(page, /Bearbeiten/);
  const cpText = await topSheet(page).innerText();
  check(cpText.indexOf("Katze-Kuh") >= 0 && cpText.indexOf("Katze-Kuh") < cpText.indexOf("Glute Bridge"), "Programm-Detail in der eigenen Reihenfolge");
  await topSheet(page).locator('[data-a="edit"]').click(); await sleep(500);
  await topSheet(page).locator('[data-a="del"]').click(); await sleep(300);
  check(await page.evaluate(() => document.getElementById("confirm-overlay").classList.contains("open")), "Löschen fragt vorher nach");
  await page.click("#confirm-ok"); await sleep(600);
  check(!(await mirror(page)).custom.some((c) => c.id === cp.id) && await page.locator('.fx-prog[data-id="' + cp.id + '"]').count() === 0, "… danach ist es weg");
  await closeAll(page);
  // Einstellungen
  await tap(page, '.fx-hub-set [data-a="settings"]');
  await waitTopSheet(page, /Fitness-Einstellungen/);
  await topSheet(page).locator('[data-a="tg"][data-k="sound"]').click(); await sleep(250);
  await topSheet(page).locator('[data-a="pause"][data-v="long"]').click(); await sleep(250);
  const st = (await mirror(page)).settings;
  check(st.sound === false && st.pause === "long", "Einstellungen: Töne aus, lange Pausen – gespeichert");
  const di = page.waitForEvent("download", { timeout: 8000 }).catch(() => null);
  await topSheet(page).locator('[data-a="ics"]').click();
  const fi = await di;
  const ics = fi ? fs.readFileSync(await fi.path(), "utf8") : "";
  check(/BEGIN:VCALENDAR/.test(ics) && /RRULE:FREQ=WEEKLY;BYDAY=/.test(ics) && ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75), "Erinnerung als Kalender-Termin (.ics, wöchentlich)");
  await topSheet(page).locator('[data-a="remOn"]').click(); await sleep(500);
  check((await mirror(page)).settings.remind.on === true && /Erinnerung aktiv/.test(await toast(page)), "Erinnerung einschalten");
  await closeAll(page);
  check(quiet(log).length === 0, "keine Skript-Fehler" + (quiet(log).length ? ": " + quiet(log).slice(0, 3).join(" | ") : ""));
  await ctx.close();
});

/* ============================================================================================================ */
section("Darstellung: 320–1280 px, hell/dunkel", async () => {
  const sizes = [[320, 640], [375, 667], [390, 844], [430, 932], [820, 1180], [1280, 900]];      // Handys, Tablet (App-Spalte), Desktop-Ansicht
  const problems = [];
  let shots = 0; const btnSmall = [];
  for (const [w, h] of sizes) {
    for (const dark of [false, true]) {
      const ctx = await device(Object.assign({}, w >= 1000 ? DESKTOP : MOBILE, { viewport: { width: w, height: h } }));
      const { page, log } = await boot(ctx);
      await page.evaluate(([d, desk]) => { document.body.classList.toggle("dark", d); if (desk) document.body.classList.add("desktop-view"); }, [dark, w >= 1000]);
      await openFitness(page);
      const tag = w + (dark ? "-dunkel" : "-hell");
      const look = async (name) => { const o = await noOverflow(page); if (o.doc > 1 || o.root > 1 || o.player > 1 || o.wide.length) problems.push(tag + " " + name + ": " + JSON.stringify(o)); };
      await look("Start");
      if (w === 390 || w === 320) { await page.screenshot({ path: OUT + "/fx-v-" + tag + "-start.png" }); shots++; }
      for (const p of ["webcams", "training", "yoga", "plan", "progress"]) {
        const acc = p === "webcams" || p === "training" || p === "yoga";
        await press(page, acc ? '.fx-big[data-p="' + p + '"]' : '.fx-root [data-a="go"][data-p="' + p + '"]'); await sleep(acc ? 800 : 350);
        await look(p);
        if (acc && w === 390) { await page.screenshot({ path: OUT + "/fx-v-" + tag + "-" + p + ".png" }); shots++; }
        await press(page, acc ? '.fx-big[data-p="' + p + '"]' : '.fx-root [data-a="back"]'); await sleep(acc ? 650 : 300);
      }
      // Player und Programm-Blatt
      await page.evaluate(() => document.querySelector('.fx-big[data-p="yoga"]').click()); await sleep(800);
      await tap(page, '.fx-prog[data-id="yoga-hips"]');
      await waitTopSheet(page, /Starten/);
      await look("Programm-Blatt");
      await topSheet(page).locator('[data-a="start"]').click(); await sleep(700);
      await look("Player (Vorbereitung)");
      await press(page, '#fx-player [data-a="skip"]'); await sleep(500);
      await look("Player (Übung)");
      const ctl = await page.$$eval("#fx-player .fx-pl-cb, #fx-player .fx-pl-play, #fx-player .fx-pl-ib", (els) => els.map((e) => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height); }));
      if (ctl.some((v) => v < 44)) btnSmall.push(tag + ": " + ctl.map(Math.round).join("/"));
      const vis = await page.evaluate(() => { const r = document.querySelector("#fx-player .fx-ring"); const b = r && r.getBoundingClientRect(); const c = document.querySelector("#fx-player .fx-pl-ctl").getBoundingClientRect();
        const x = document.querySelector('#fx-player [data-a="askEnd"]').getBoundingClientRect(), mn = document.querySelector('#fx-player [data-a="minimize"]').getBoundingClientRect();
        const pr = document.getElementById("fx-player").getBoundingClientRect(), dv = document.querySelector(".device").getBoundingClientRect();
        return { ring: !!b && b.top >= 0 && b.bottom <= c.top + 2, ctl: c.bottom <= window.innerHeight + 1, top: x.top >= 0 && mn.top >= 0 && x.right <= window.innerWidth + 1 && mn.right <= window.innerWidth + 1,
          col: Math.abs(pr.left - dv.left) < 2 && Math.abs(pr.right - dv.right) < 2 }; });
      if (!vis.ring || !vis.ctl || !vis.top || !vis.col) problems.push(tag + " Player: nicht ganz sichtbar oder nicht in der App-Spalte " + JSON.stringify(vis));
      if (w === 390 || w === 320 || w === 820) { await page.screenshot({ path: OUT + "/fx-v-" + tag + "-player.png" }); shots++; }
      await press(page, '#fx-player [data-a="askEnd"]'); await sleep(200);
      await look("Player (Rückfrage)");
      await press(page, '#fx-player [data-a="endNow"]'); await sleep(400);
      await look("Abschluss");
      await press(page, '#fx-player [data-a="closeDone"]'); await sleep(400);
      if (quiet(log).length) problems.push(tag + " Fehler: " + quiet(log).slice(0, 2).join(" | "));
      await ctx.close();
    }
  }
  check(problems.length === 0, "kein seitliches Überlaufen, nichts abgeschnitten, Player in der App-Spalte – 6 Breiten × hell/dunkel (Start, Training, Yoga, Plan, Fortschritt, Programm, Player, Abschluss)" + (problems.length ? ": " + problems.slice(0, 4).join(" || ") : ""));
  check(btnSmall.length === 0, "Player-Knöpfe überall mindestens 44 px" + (btnSmall.length ? ": " + btnSmall.join(" | ") : ""));
  check(shots >= 8, "Bildschirmfotos in " + OUT);
});

/* ============================================================================================================ */
section("Kontowechsel", async () => {
  let up = false;
  try { up = (await fetch(ORIGIN + "/api/config")).ok; } catch (e) { up = false; }
  if (!up) { console.log("  – übersprungen: kein Dev-Server unter " + ORIGIN + " (läuft in run_all.sh mit)"); return; }
  // Gerät mit Fitness-Daten von Konto A: Konto B meldet sich an → dieselbe Rückfrage wie bei Arbeitszeit-Daten; „entfernen“ löscht auch Fitness
  const eA = mail("fxa"), eB = mail("fxb"), MARK = "FX-NOTIZ-A-" + Date.now().toString(36);
  for (const e of [eA, eB]) { const c = await newDevice(browser, {}); await signupLogin(c, e); await c.close(); }
  const dv = await newDevice(browser, {});
  const { page, log } = await openIn(dv, "/");
  await uiLogin(page, eA); await closeSheet(page);
  await page.evaluate((mark) => {
    const d = { schema: 1, sessions: [{ id: "fxtest1", progId: "site-break", name: "Pause am Arbeitsplatz", kind: "site", start: new Date().toISOString(), end: new Date().toISOString(), date: new Date().toISOString().slice(0, 10), status: "done", level: "beg", activeSec: 180, planSec: 180, exercises: [], note: mark, feel: 0, updatedAt: new Date().toISOString() }],
      tomb: {}, favs: { ex: [], prog: [], updatedAt: "" }, custom: [], updatedAt: new Date().toISOString() };
    localStorage.setItem("stundennachweis_fitness", JSON.stringify(d));
  }, MARK);
  await page.reload({ waitUntil: "load" }); await waitBoot(page); await sleep(700); await closeSheet(page);
  await openMenu(page); await openCategory(page, "konto"); await menuAction(page, "pfLogout");
  await page.waitForSelector('.pf-dialog-ov.open button[data-value="keep"]', { timeout: 6000 }); await page.click('.pf-dialog-ov.open button[data-value="keep"]'); await sleep(900);
  check(await page.evaluate((m) => (localStorage.getItem("stundennachweis_fitness") || "").includes(m), MARK), "A abgemeldet (Daten behalten): Fitness-Daten von A liegen noch auf dem Gerät");
  await page.click("#pf-pill"); await waitSheet(page, /Anmelden/);
  await page.fill('input[name="email"]', eB); await page.fill('input[name="password"]', PW);
  await page.click('form[data-pf-form="login"] button[type=submit]');
  const dlg = await page.waitForSelector(".pf-dialog-ov.open", { timeout: 8000 }).catch(() => null);
  const dlgText = dlg ? await dlg.innerText() : "";
  check(/Daten eines anderen Kontos/.test(dlgText), "B meldet sich an: Rückfrage „Daten eines anderen Kontos“ – auch wenn nur Fitness-Daten da sind");
  if (dlg) {
    const loaded = page.waitForEvent("load", { timeout: 15000 }).catch(() => null);
    await page.click('.pf-dialog-ov.open button[data-value="wipe"]');
    await loaded; await waitBoot(page); await sleep(900);
    check(!(await page.evaluate((m) => (localStorage.getItem("stundennachweis_fitness") || "").includes(m) || document.body.innerHTML.includes(m), MARK)), "„ohne Sicherung entfernen“: Fitness-Daten von A sind weg – keine Vermischung der Konten");
    check(((await dbg(page)) || {}).user === eB.toLowerCase(), "… B ist angemeldet");
  }
  check(relevantErrors(log).filter((e) => !/Failed to load resource|Platform: Ticket/.test(e)).length === 0, "keine unerwarteten Skript-Fehler");
  await dv.close();
});

/* ============================================================================================================ */
for (const [name, fn] of sections) {
  if (only && !name.startsWith(only)) continue;
  console.log("\n== " + name);
  const t0 = Date.now();
  try { await fn(); } catch (e) { check(false, name + ": Ablauf abgebrochen – " + String(e && e.message || e).split("\n")[0]); }
  console.log("  (" + Math.round((Date.now() - t0) / 1000) + " s)");
}
await browser.close();
server.close();
const fails = summary("Fitness & Gesundheit 2.0");
process.exit(fails ? 1 : 0);
