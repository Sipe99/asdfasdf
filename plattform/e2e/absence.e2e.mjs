// Browser-Tests: Urlaub (blau), Krankenstand (rot) und Feiertag (gelb) – überall dieselben Farben wie im Kalender (ab 0.8)
//  - Eintragsfenster: Kategorie-Chips „Urlaub“, „Krankenstand“, „Feiertag“ sind immer farbig abgesetzt, gewählt: ganz in Blau/Rot/Gelb; der Kopf wird getönt und zeigt ein Schild mit dem Namen;
//    bei anderen Kategorien bleibt alles wie bisher; gilt für „Neuer Eintrag“ und für das Bearbeiten bestehender Einträge
//  - Monat (Wochenraster, Tagesübersicht, Urlaub-Zeile), Woche, Start (Letzte Einträge, Monatsraster) und Kalender: Zeilen/Tage hinterlegt, Schild, Zahlen und Punkte in der passenden Farbe
//  - hell und dunkel; kein Überlaufen der Schrift auf schmalen Handys (360–430 px)
// Läuft OHNE Plattform-Server gegen die gebaute App (app/index.html), kein Service Worker.
// Aufruf: node --no-warnings e2e/absence.e2e.mjs ["Abschnitt"]
import * as L from "./client.lib.mjs";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
const { chromium, check, summary, sleep, newContext, watch, relevantErrors, MOBILE } = L;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, "../app");
const PORT = Number(process.env.ABSENCE_PORT || 8793);
const only = process.argv[2] || "";
const browser = await chromium.launch();
const sections = [];
const section = (name, fn) => sections.push([name, fn]);

const srv = await new Promise((resolve) => {
  const s = http.createServer((req, res) => {
    const p = new URL(req.url, "http://x").pathname;
    if (p === "/" || p === "/index.html") { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(fs.readFileSync(process.env.ABSENCE_HTML || path.join(APP, "index.html"))); return; }
    res.writeHead(404, { "content-type": "text/html; charset=utf-8" }); res.end("<h1>404</h1>");
  }).listen(PORT, () => resolve(s));
});

// ---------- Hilfen ----------
async function boot(width, planted) {
  const ctx = await newContext(browser, Object.assign({}, MOBILE, { viewport: { width: width || 390, height: 844 }, serviceWorkers: "block" }));
  await ctx.clock.setFixedTime(new Date(2026, 11, 10, 10, 0, 0));   // „heute“ ist immer Do 10.12.2026 – der Test hängt nicht vom echten Datum ab
  await ctx.route((u) => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), (r) => r.abort("blockedbyclient"));
  const page = await ctx.newPage();
  const log = watch(page);
  await page.goto("http://localhost:" + PORT + "/", { waitUntil: "load" });
  await ready(page);
  if (planted) {
    await plant(page, planted);
    await page.reload({ waitUntil: "load" });
    await ready(page);
  }
  return { ctx, page, log };
}
async function ready(page) {
  await page.waitForFunction(() => typeof window.__pfDebug === "function", null, { timeout: 15000 });
  await page.waitForFunction(() => !document.getElementById("splash-screen") || document.getElementById("splash-screen").classList.contains("hidden"), null, { timeout: 15000 }).catch(() => {});
  await sleep(1200);
}
// Einträge direkt in den lokalen Zwischenspeicher der App legen (wie e2e/client.lib.mjs → plantLocalWork)
async function plant(page, entries) {
  await page.evaluate(async (data) => {
    await new Promise((resolve, reject) => {
      const rq = indexedDB.open("stundennachweis-cache", 1);
      rq.onupgradeneeded = () => { try { rq.result.createObjectStore("kv"); } catch (e) { /* gibt es schon */ } };
      rq.onsuccess = () => {
        const db = rq.result; const tx = db.transaction("kv", "readwrite");
        tx.objectStore("kv").put({ v: 1, ts: Date.now(), json: JSON.stringify(data), dirty: false, baseRev: null, baseModified: null, baseLegacy: false }, "state");
        tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
      };
      rq.onerror = () => reject(rq.error);
    });
  }, { entries, savedAt: new Date().toISOString() });
}
const entry = (cat, s, e) => ({ blocks: [{ start: s, end: e }], category: cat, site: "", note: "", photos: [], route: [] });
const openNew = async (page) => { await page.click("#fab-add"); await page.waitForSelector("#cat-grid .cat-chip", { timeout: 8000 }); await sleep(500); };
const chipSel = (lab) => '#cat-grid .cat-chip[data-label="' + lab + '"]';
// Urlaub/Krankenstand antippen öffnet die Rückfrage „Bis wann …?“ – hier abbrechen (der Eintrag bleibt im Fenster gewählt)
async function pick(page, lab) {
  await page.click(chipSel(lab)); await sleep(350);
  const st = await page.evaluate(() => {
    const o = document.getElementById("vacation-range-overlay"), ok = document.getElementById("vacation-range-ok");
    return { open: o.classList.contains("open"), text: (o.querySelector(".warning-text") || {}).textContent || "", stroke: o.querySelector("svg").getAttribute("stroke"), okBg: ok.style.background };
  });
  if (st.open) { await page.click("#vacation-range-cancel"); await sleep(300); }
  return st;
}
// Zustand eines Chips und des Kopfes auslesen
const chipInfo = (page, lab) => page.evaluate((sel) => {
  const c = document.querySelector(sel); if (!c) return null; const s = getComputedStyle(c);
  return { cls: c.className, selected: c.classList.contains("selected"), border: s.borderTopColor, bg: s.backgroundImage, color: s.color, over: c.scrollWidth > c.clientWidth + 0.5, dot: getComputedStyle(c.querySelector(".dot")).backgroundColor };
}, chipSel(lab));
const headInfo = (page) => page.evaluate(() => {
  const h = document.querySelector("#sheet-body .entry-head"); if (!h) return null; const s = getComputedStyle(h); const b = h.querySelector(".entry-head-badge");
  return { cls: h.className, bg: s.backgroundImage, border: s.borderTopColor, badge: b ? b.textContent : "", badgeBg: b ? getComputedStyle(b).backgroundColor : "", hours: getComputedStyle(h.querySelector(".entry-head-hours-num")).color };
});
const errs = (log) => relevantErrors(log).filter((e) => !/status of 404/.test(e));   // 404: Dateien, die der Mini-Server bewusst nicht kennt (wie die echte Seite ohne Server)
const hasAbs = (cls) => /\babs-(vac|sick)\b/.test(cls);

/* ============================================================================================================ */
section("Neuer Eintrag: Chips Urlaub und Krankenstand sind farbig abgesetzt", async () => {
  const { ctx, page, log } = await boot(390);
  await openNew(page);
  const urlaub = await chipInfo(page, "Urlaub"), krank = await chipInfo(page, "Krankenstand"), montage = await chipInfo(page, "Montage");
  check(urlaub && /\babs-vac\b/.test(urlaub.cls), "Urlaub trägt die Blau-Kennung (abs-vac)");
  check(krank && /\babs-sick\b/.test(krank.cls), "Krankenstand trägt die Rot-Kennung (abs-sick)");
  check(montage && !hasAbs(montage.cls), "Montage (Arbeitskategorie) bleibt unverändert, ohne Kennung");
  check(urlaub && urlaub.border.includes("94, 150, 214"), "Urlaub-Rand ist blau, auch ungewählt (" + (urlaub && urlaub.border) + ")");
  check(krank && krank.border.includes("184, 74, 62"), "Krankenstand-Rand ist rot, auch ungewählt (" + (krank && krank.border) + ")");
  check(urlaub && urlaub.dot.includes("94, 150, 214") && krank && krank.dot.includes("184, 74, 62"), "die Punkte vor dem Namen sind blau bzw. rot (nicht mehr Grün) – wie im Kalender");
  check(montage && !montage.border.includes("94, 150, 214") && !montage.border.includes("184, 74, 62"), "Montage hat weder blauen noch roten Rand");
  const head = await headInfo(page);
  check(head && !hasAbs(head.cls) && head.badge === "", "Kopf ohne gewählte Kategorie: neutral, kein Schild");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Neuer Eintrag: Urlaub wählen → blau, Krankenstand wählen → rot, abwählen → wieder neutral", async () => {
  const { ctx, page, log } = await boot(390);
  await openNew(page);
  const popup = await pick(page, "Urlaub");
  check(popup.open, "Urlaub antippen öffnet wie bisher die Rückfrage nach dem Ende (Verhalten unverändert)");
  check(popup.text === "Bis wann hast du Urlaub?" && popup.stroke === "#3E7CBF" && popup.okBg.includes("47, 107, 174"), "Urlaub: Frage „Bis wann hast du Urlaub?“, blaues Symbol, blauer Knopf (" + popup.text + ")");
  let u = await chipInfo(page, "Urlaub"), h = await headInfo(page);
  check(u.selected, "Urlaub-Chip ist gewählt");
  check(u.bg.includes("79, 143, 208") && u.bg.includes("47, 107, 174"), "Urlaub gewählt: Fläche ganz in Blau (" + u.bg.slice(0, 80) + ")");
  check(u.color === "rgb(255, 255, 255)", "Schrift im gewählten Urlaub-Chip ist weiß (" + u.color + ")");
  check(/\babs-vac\b/.test(h.cls) && !/\babs-sick\b/.test(h.cls), "Kopf des Fensters ist blau getönt (abs-vac)");
  check(h.badge === "Urlaub", "Schild im Kopf nennt „Urlaub“ (" + h.badge + ")");
  check(h.bg.includes("94, 150, 214") && h.bg.includes("62, 124, 191"), "Kopf-Farbverlauf entspricht dem Kalender (blau: 94,150,214 → 62,124,191)");
  check(h.hours === "rgb(47, 107, 174)", "Stundenzahl im Kopf ist blau (" + h.hours + ")");
  const popup2 = await pick(page, "Krankenstand");
  check(popup2.open, "Krankenstand antippen öffnet wie bisher die Rückfrage nach dem Ende (Verhalten unverändert)");
  check(popup2.text === "Bis wann bist du im Krankenstand?" && popup2.stroke === "#B84A3E" && popup2.okBg.includes("166, 63, 52"), "Krankenstand: Frage „Bis wann bist du im Krankenstand?“ (nicht mehr „Urlaub“), rotes Symbol, roter Knopf (" + popup2.text + ")");
  u = await chipInfo(page, "Urlaub"); let k = await chipInfo(page, "Krankenstand"); h = await headInfo(page);
  check(!u.selected && /\babs-vac\b/.test(u.cls), "Urlaub ist nicht mehr gewählt, bleibt aber blau abgesetzt");
  check(k.selected && k.bg.includes("196, 87, 74") && k.bg.includes("166, 63, 52") && k.color === "rgb(255, 255, 255)", "Krankenstand gewählt: ganz in Rot mit weißer Schrift");
  check(/\babs-sick\b/.test(h.cls) && !/\babs-vac\b/.test(h.cls) && h.badge === "Krankenstand", "Kopf wechselt auf Rot, Schild „Krankenstand“ (" + h.cls + " / " + h.badge + ")");
  check(h.bg.includes("184, 74, 62") && h.hours === "rgb(184, 74, 62)", "Kopf und Stundenzahl entsprechen dem Rot im Kalender");
  await page.click(chipSel("Krankenstand")); await sleep(350);       // nochmal antippen = abwählen (kein Popup)
  k = await chipInfo(page, "Krankenstand"); h = await headInfo(page);
  check(!k.selected, "nochmal antippen wählt Krankenstand wieder ab");
  check(!hasAbs(h.cls) && h.badge === "", "Kopf ist wieder neutral, Schild weg");
  const popup3 = await pick(page, "Urlaub");
  check(popup3.text === "Bis wann hast du Urlaub?" && popup3.stroke === "#3E7CBF" && popup3.okBg.includes("47, 107, 174"), "danach wieder Urlaub: Frage und Farben sind wieder blau (kein Rest von Rot)");
  await pick(page, "Montage");
  h = await headInfo(page); const m = await chipInfo(page, "Montage");
  check(m.selected && !hasAbs(h.cls) && h.badge === "", "Arbeitskategorie Montage: Kopf bleibt neutral (orange wie bisher)");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Bestehende Einträge bearbeiten: Urlaub blau, Krankenstand rot, Montage neutral", async () => {
  const { ctx, page, log } = await boot(390, { "2026-12-01": entry("Urlaub", "07:00", "15:00"), "2026-12-02": entry("Krankenstand", "07:00", "15:00"), "2026-12-03": entry("Montage", "07:00", "15:30") });
  const openDay = async (d) => {
    await page.click('.tab[data-tab="kalender"]'); await sleep(700);
    await page.click('[data-open-day="' + d + '"]'); await page.waitForSelector("#sheet-body .entry-head", { timeout: 8000 }); await sleep(500);
  };
  const closeIt = async () => { await page.click("#sheet-close").catch(() => {}); await sleep(500); };
  const cal = await (async () => { await page.click('.tab[data-tab="kalender"]'); await sleep(700); return page.evaluate(() => ({ vac: !!document.querySelector('[data-open-day="2026-12-01"].vacation-veil'), sick: !!document.querySelector('[data-open-day="2026-12-02"].sick-veil') })); })();
  check(cal.vac && cal.sick, "Kalender zeigt wie bisher Urlaub blau (vacation-veil) und Krankenstand rot (sick-veil) – Vorlage für die Farben");
  await openDay("2026-12-01");
  let h = await headInfo(page), c = await chipInfo(page, "Urlaub");
  check((await page.evaluate(() => document.getElementById("sheet-title").textContent)) === "Eintrag bearbeiten", "Fenster heißt „Eintrag bearbeiten“");
  check(/\babs-vac\b/.test(h.cls) && h.badge === "Urlaub" && c.selected, "Urlaub-Eintrag: blauer Kopf, Schild „Urlaub“, Chip gewählt");
  await closeIt();
  await openDay("2026-12-02");
  h = await headInfo(page); c = await chipInfo(page, "Krankenstand");
  check(/\babs-sick\b/.test(h.cls) && h.badge === "Krankenstand" && c.selected, "Krankenstand-Eintrag: roter Kopf, Schild „Krankenstand“, Chip gewählt");
  await closeIt();
  await openDay("2026-12-03");
  h = await headInfo(page); c = await chipInfo(page, "Montage");
  check(!hasAbs(h.cls) && h.badge === "" && c.selected, "Montage-Eintrag: Kopf neutral, kein Schild");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Urlaub und Krankenstand eintragen funktioniert wie bisher (Rückfrage, Übernehmen, Kalender)", async () => {
  const { ctx, page, log } = await boot(390);
  const openCell = async (d) => { await page.click('.tab[data-tab="kalender"]'); await sleep(700); await page.click('[data-open-day="' + d + '"]'); await page.waitForSelector("#cat-grid .cat-chip", { timeout: 8000 }); await sleep(400); };
  const cls = (days) => page.evaluate((ds) => ds.map((d) => { const c = document.querySelector('[data-open-day="' + d + '"]'); return c ? c.className : ""; }), days);
  const sheetOpen = () => page.evaluate(() => document.getElementById("sheet-overlay").classList.contains("open"));
  await openCell("2026-12-01");                                      // Di 1.12. (leerer Tag → „Neuer Eintrag“)
  await page.click(chipSel("Urlaub")); await sleep(350);
  await page.fill("#vacation-range-end", "2026-12-02");              // bis Mi 2.12.
  await page.click("#vacation-range-ok"); await sleep(1100);
  check(!(await sheetOpen()), "Urlaub: nach „Übernehmen“ schließt das Fenster wie bisher");
  let c = await cls(["2026-12-01", "2026-12-02", "2026-12-03"]);
  check(/vacation-veil/.test(c[0]) && /vacation-veil/.test(c[1]) && !/vacation-veil|sick-veil/.test(c[2]), "Kalender: 1. und 2.12. blau hinterlegt, 3.12. nicht");
  await openCell("2026-12-03");                                      // Do 3.12.
  await page.click(chipSel("Krankenstand")); await sleep(350);
  await page.fill("#vacation-range-end", "2026-12-04");              // bis Fr 4.12.
  await page.click("#vacation-range-ok"); await sleep(1100);
  check(!(await sheetOpen()), "Krankenstand: nach „Übernehmen“ schließt das Fenster wie bisher");
  c = await cls(["2026-12-03", "2026-12-04"]);
  check(/sick-veil/.test(c[0]) && /sick-veil/.test(c[1]), "Kalender: 3. und 4.12. rot hinterlegt (Krankenstand)");
  await page.click('[data-open-day="2026-12-03"]'); await page.waitForSelector("#sheet-body .entry-head", { timeout: 8000 }); await sleep(500);
  const h = await headInfo(page), k = await chipInfo(page, "Krankenstand");
  check(/\babs-sick\b/.test(h.cls) && h.badge === "Krankenstand" && k.selected, "der neu angelegte Krankenstand-Eintrag öffnet mit rotem Kopf und gewähltem Chip");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Feiertag ist gelb: Eintragsfenster (Chip, Kopf, Schild), keine Rückfrage wie bei Urlaub", async () => {
  const { ctx, page, log } = await boot(390, { "2026-12-08": entry("Feiertag", "07:00", "14:48") });
  await openNew(page);
  let f = await chipInfo(page, "Feiertag");
  check(f && /\babs-hol\b/.test(f.cls), "Feiertag trägt die Gelb-Kennung (abs-hol)");
  check(f.border.includes("224, 169, 46") && f.dot.includes("224, 169, 46"), "Feiertag-Rand und -Punkt sind gelb, auch ungewählt (" + f.border + ")");
  const pop = await pick(page, "Feiertag");
  check(!pop.open, "Feiertag antippen öffnet – wie bisher – keine Rückfrage „Bis wann?“");
  f = await chipInfo(page, "Feiertag"); let h = await headInfo(page);
  check(f.selected && f.bg.includes("245, 194, 66") && f.bg.includes("224, 169, 46"), "Feiertag gewählt: Fläche ganz in Gelb (" + f.bg.slice(0, 80) + ")");
  check(f.color === "rgb(59, 42, 0)" && f.dot === "rgb(59, 42, 0)", "gewählt: dunkle Schrift und dunkler Punkt auf Gelb (lesbar)");
  check(/\babs-hol\b/.test(h.cls) && !/\babs-(vac|sick)\b/.test(h.cls) && h.badge === "Feiertag", "Kopf wird gelb getönt, Schild „Feiertag“ (" + h.cls + " / " + h.badge + ")");
  check(h.bg.includes("240, 190, 55") && h.badgeBg === "rgb(242, 190, 60)" && h.hours === "rgb(122, 82, 0)", "Kopf-Verlauf, Schild und Stundenzahl in Gelb bzw. dunklem Gelbbraun");
  await pick(page, "Urlaub");
  h = await headInfo(page);
  check(/\babs-vac\b/.test(h.cls) && !/\babs-hol\b/.test(h.cls) && h.badge === "Urlaub", "Wechsel auf Urlaub: Kopf blau, kein Gelb mehr");
  await pick(page, "Feiertag");
  await pick(page, "Montage");
  h = await headInfo(page);
  check(!hasAbs(h.cls) && !/\babs-hol\b/.test(h.cls) && h.badge === "", "Wechsel auf Montage: Kopf wieder neutral, Schild weg");
  for (const lab of ["Anfahrt", "Werkstatt", "Planung"]) { const i = await chipInfo(page, lab); check(i && !/\babs-/.test(i.cls), lab + " bleibt unverändert, ohne Kennung"); }
  await page.click("#sheet-close").catch(() => {}); await sleep(500);
  await page.click('.tab[data-tab="kalender"]'); await sleep(700);
  await page.click('[data-open-day="2026-12-08"]'); await page.waitForSelector("#sheet-body .entry-head", { timeout: 8000 }); await sleep(500);
  h = await headInfo(page); f = await chipInfo(page, "Feiertag");
  check(/\babs-hol\b/.test(h.cls) && h.badge === "Feiertag" && f.selected, "bestehender Feiertag-Eintrag: gelber Kopf, Schild „Feiertag“, Chip gewählt");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

// Hilfen für die Listen und Raster
const rowInfo = (page, d) => page.evaluate((dt) => {
  const r = document.querySelector('.dayov-row[data-open-day="' + dt + '"]'); if (!r) return null;
  const s = getComputedStyle(r), pill = r.querySelector(".dayov-abs"), hrs = r.querySelector(".dayov-hours"), dot = r.querySelector(".dayov-times .dot"), bdg = r.querySelector(".week-day-badge");
  return { cls: r.className, bg: s.backgroundImage, border: s.borderTopColor, text: r.innerText, pill: pill ? pill.textContent : "", pillBg: pill ? getComputedStyle(pill).backgroundColor : "", pillColor: pill ? getComputedStyle(pill).color : "",
           hours: getComputedStyle(hrs).color, dot: dot ? getComputedStyle(dot).backgroundColor : "", badgeBorder: getComputedStyle(bdg).borderTopColor, over: r.scrollWidth > r.clientWidth + 1 };
}, d);
const gridCell = (page, d) => page.evaluate((dt) => {
  const c = document.querySelector('.mini-day[data-open-day="' + dt + '"], .cal-cell[data-open-day="' + dt + '"]'); if (!c) return null;
  const dot = c.querySelector(".mdot, .dot"), b = getComputedStyle(c, "::before");
  return { cls: c.className, dot: dot ? getComputedStyle(dot).backgroundColor : "", veil: b.backgroundImage, veilBorder: b.borderTopColor };
}, d);
const goTab = async (page, id, wait) => { await page.click('.tab[data-tab="' + id + '"]'); await page.waitForSelector(wait, { timeout: 10000 }); await sleep(700); };
const MONAT_DATA = () => ({ "2026-12-01": entry("Urlaub", "07:00", "14:48"), "2026-12-02": entry("Krankenstand", "07:00", "14:48"), "2026-12-03": entry("Feiertag", "07:00", "14:48"), "2026-12-04": Object.assign(entry("Montage", "07:00", "17:00"), { site: "Haag" }) });

section("Monat: Tagesübersicht – Urlaub blau, Krankenstand rot, Feiertag gelb hinterlegt, mit Schild", async () => {
  const { ctx, page, log } = await boot(390, MONAT_DATA());
  await goTab(page, "monat", ".dayov-row");
  const u = await rowInfo(page, "2026-12-01"), k = await rowInfo(page, "2026-12-02"), f = await rowInfo(page, "2026-12-03"), m = await rowInfo(page, "2026-12-04");
  check(u && /\babs-vac\b/.test(u.cls) && u.pill === "Urlaub", "Urlaub-Zeile trägt die Blau-Kennung und das Schild „Urlaub“");
  check(u.bg.includes("94, 150, 214") && u.border.includes("94, 150, 214") && u.badgeBorder.includes("94, 150, 214"), "Urlaub-Zeile und Datum-Feld sind blau hinterlegt wie ein Urlaubstag im Kalender");
  check(u.hours === "rgb(47, 107, 174)" && u.dot === "rgb(94, 150, 214)" && u.pillBg === "rgb(47, 107, 174)" && u.pillColor === "rgb(255, 255, 255)", "Stunden blau, Punkt blau (nicht mehr Grün), Schild weiß auf Blau");
  check(!/Keine Baustelle/.test(u.text), "bei Urlaub steht nicht mehr „Keine Baustelle“, sondern das Schild");
  check(k && /\babs-sick\b/.test(k.cls) && k.pill === "Krankenstand" && k.bg.includes("184, 74, 62") && k.border.includes("184, 74, 62"), "Krankenstand-Zeile: rot hinterlegt, Schild „Krankenstand“");
  check(k.hours === "rgb(184, 74, 62)" && k.dot === "rgb(184, 74, 62)" && k.pillBg === "rgb(184, 74, 62)" && k.pillColor === "rgb(255, 255, 255)", "Krankenstand: Stunden, Punkt und Schild in Rot");
  check(f && /\babs-hol\b/.test(f.cls) && f.pill === "Feiertag" && f.bg.includes("240, 190, 55") && f.border.includes("224, 169, 46") && f.badgeBorder.includes("224, 169, 46"), "Feiertag-Zeile: gelb hinterlegt, Schild „Feiertag“");
  check(f.hours === "rgb(122, 82, 0)" && f.dot === "rgb(224, 169, 46)" && f.pillBg === "rgb(242, 190, 60)" && f.pillColor === "rgb(59, 42, 0)", "Feiertag: Stunden dunkelgelb, Punkt gelb, Schild gelb mit dunkler Schrift");
  check(m && !/\babs-/.test(m.cls) && m.pill === "" && m.bg === "none" && /Haag/.test(m.text), "Montage-Zeile bleibt wie bisher: kein Schild, keine Färbung, Baustelle sichtbar");
  const hero = await page.evaluate(() => { const l = document.querySelector(".month-vacation-line .mvl-label.c-vac"), v = document.querySelector(".month-vacation-line .mvl-val.c-vac"); return l && v ? { l: getComputedStyle(l).color, v: getComputedStyle(v).color } : null; });
  check(hero && hero.l === "rgb(47, 107, 174)" && hero.v === "rgb(47, 107, 174)", "Urlaub-Zeile oben im Monat ist blau (vorher Grün)");
  await page.click('.dayov-row[data-open-day="2026-12-01"]'); await page.waitForSelector("#sheet-body .entry-head", { timeout: 8000 }); await sleep(500);
  const h = await headInfo(page);
  check(/\babs-vac\b/.test(h.cls) && h.badge === "Urlaub", "Antippen der Zeile öffnet wie bisher den Eintrag (blauer Kopf)");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Monat: Wochenraster – Urlaub blau, Krankenstand rot, Feiertag gelb (Tag und Punkt)", async () => {
  const { ctx, page } = await boot(390, MONAT_DATA());
  await goTab(page, "monat", ".mini-cal-week");
  const u = await gridCell(page, "2026-12-01"), k = await gridCell(page, "2026-12-02"), f = await gridCell(page, "2026-12-03"), m = await gridCell(page, "2026-12-04");
  check(/\bvacation-veil\b/.test(u.cls) && u.veil.includes("94, 150, 214") && u.dot === "rgb(94, 150, 214)", "Urlaubstag: blau hinterlegt, Punkt blau (vorher grün)");
  check(/\bsick-veil\b/.test(k.cls) && k.veil.includes("184, 74, 62") && k.dot === "rgb(184, 74, 62)", "Krankenstand: rot hinterlegt, Punkt rot");
  check(/\bholiday-veil\b/.test(f.cls) && f.veil.includes("240, 190, 55") && f.veilBorder.includes("224, 169, 46") && f.dot === "rgb(224, 169, 46)", "Feiertag: gelb hinterlegt, Punkt gelb (neu)");
  check(!/veil/.test(m.cls) && m.veil === "none", "Arbeitstag Montage: ohne Hinterlegung wie bisher");
  await ctx.close();
});

section("Woche und Start: Zeilen/Karten hinterlegt (Urlaub blau, Krankenstand rot, Feiertag gelb), Montage bleibt neutral", async () => {
  const { ctx, page, log } = await boot(390, { "2026-12-07": entry("Urlaub", "07:00", "14:48"), "2026-12-08": entry("Krankenstand", "07:00", "14:48"), "2026-12-09": entry("Feiertag", "07:00", "14:48"), "2026-12-10": Object.assign(entry("Montage", "07:00", "17:00"), { site: "Haag" }) });
  await goTab(page, "woche", ".week-row-wrap");
  const rows = await page.evaluate(() => [...document.querySelectorAll(".week-row-wrap")].map((w) => { const t = w.querySelector("[data-toggle-day]"); return { d: t.dataset.toggleDay, cls: w.className, bar: getComputedStyle(w.querySelector(".week-bar-fill")).backgroundColor, hours: getComputedStyle(w.querySelector(".week-hours")).color, bg: getComputedStyle(w).backgroundImage }; }));
  const R = (d) => rows.find((r) => r.d === d);
  check(rows.length === 7, "Woche zeigt sieben Tage");
  check(/\babs-vac\b/.test(R("2026-12-07").cls) && R("2026-12-07").bar === "rgb(94, 150, 214)" && R("2026-12-07").bg.includes("94, 150, 214") && R("2026-12-07").hours === "rgb(47, 107, 174)", "Woche, Mo 7.12. Urlaub: blau hinterlegt, Balken und Stunden blau");
  check(/\babs-sick\b/.test(R("2026-12-08").cls) && R("2026-12-08").bar === "rgb(184, 74, 62)" && R("2026-12-08").bg.includes("184, 74, 62"), "Woche, Di 8.12. Krankenstand: rot hinterlegt, Balken rot");
  check(/\babs-hol\b/.test(R("2026-12-09").cls) && R("2026-12-09").bar === "rgb(224, 169, 46)" && R("2026-12-09").bg.includes("240, 190, 55") && R("2026-12-09").hours === "rgb(122, 82, 0)", "Woche, Mi 9.12. Feiertag: gelb hinterlegt, Balken gelb, Stunden dunkelgelb");
  check(!/\babs-/.test(R("2026-12-10").cls) && R("2026-12-10").bg === "none" && R("2026-12-10").bar !== "rgb(94, 150, 214)", "Woche, Do 10.12. Montage: unverändert");
  check(!/\babs-/.test(R("2026-12-11").cls), "Woche, leere Tage: unverändert");
  await goTab(page, "dashboard", ".card[data-open-day]");
  const cards = await page.evaluate(() => [...document.querySelectorAll(".card[data-open-day]")].map((c) => ({ d: c.dataset.openDay, cls: c.className, bg: getComputedStyle(c).backgroundImage, hours: getComputedStyle(c.querySelector(".week-hours")).color })));
  const C = (d) => cards.find((c) => c.d === d);
  check(C("2026-12-07") && /\babs-vac\b/.test(C("2026-12-07").cls) && C("2026-12-07").bg.includes("94, 150, 214") && C("2026-12-07").hours === "rgb(47, 107, 174)", "Start → Letzte Einträge: Urlaub blau");
  check(C("2026-12-08") && /\babs-sick\b/.test(C("2026-12-08").cls) && C("2026-12-08").bg.includes("184, 74, 62"), "Start → Letzte Einträge: Krankenstand rot");
  check(C("2026-12-09") && /\babs-hol\b/.test(C("2026-12-09").cls) && C("2026-12-09").bg.includes("240, 190, 55"), "Start → Letzte Einträge: Feiertag gelb");
  check(C("2026-12-10") && !/\babs-/.test(C("2026-12-10").cls) && C("2026-12-10").bg === "none", "Start → Letzte Einträge: Montage unverändert");
  const g = await gridCell(page, "2026-12-09");
  check(g && /\bholiday-veil\b/.test(g.cls) && g.veil.includes("240, 190, 55"), "Start → Monatsraster: Feiertag gelb hinterlegt");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Kalender: Feiertag gelb hinterlegt, Punkte passend (Urlaub blau, Krankenstand rot)", async () => {
  const { ctx, page } = await boot(390, MONAT_DATA());
  await goTab(page, "kalender", ".cal-cell");
  const u = await gridCell(page, "2026-12-01"), k = await gridCell(page, "2026-12-02"), f = await gridCell(page, "2026-12-03"), m = await gridCell(page, "2026-12-04");
  check(/\bvacation-veil\b/.test(u.cls) && u.dot === "rgb(94, 150, 214)", "Kalender: Urlaub blau, Punkt blau");
  check(/\bsick-veil\b/.test(k.cls) && k.dot === "rgb(184, 74, 62)", "Kalender: Krankenstand rot, Punkt rot");
  check(/\bholiday-veil\b/.test(f.cls) && f.veil.includes("240, 190, 55") && f.veilBorder.includes("224, 169, 46") && f.dot === "rgb(224, 169, 46)", "Kalender: Feiertag gelb hinterlegt, Punkt gelb (neu)");
  check(!/veil/.test(m.cls), "Kalender: Montage ohne Hinterlegung wie bisher");
  await ctx.close();
});

section("Monat dunkel: Farben bleiben gut lesbar; schmale Handys ohne Überlauf (360, 390, 430 px)", async () => {
  for (const w of [360, 390, 430]) {
    for (const dark of [false, true]) {
      const { ctx, page } = await boot(w, MONAT_DATA());
      if (dark) await page.evaluate(() => document.body.classList.add("dark"));
      await goTab(page, "monat", ".dayov-row");
      const u = await rowInfo(page, "2026-12-01"), k = await rowInfo(page, "2026-12-02"), f = await rowInfo(page, "2026-12-03");
      const fit = await page.evaluate(() => {
        const rows = [...document.querySelectorAll(".dayov-row")];
        const pills = [...document.querySelectorAll(".dayov-abs")].every((p) => { const r = p.closest(".dayov-row").getBoundingClientRect(), b = p.getBoundingClientRect(); return b.right <= r.right + 0.5 && b.left >= r.left - 0.5; });
        return { rows: rows.every((r) => r.scrollWidth <= r.clientWidth + 1), pills, page: document.documentElement.scrollWidth <= window.innerWidth + 1 };
      });
      check(fit.rows && fit.pills && fit.page, w + " px " + (dark ? "dunkel" : "hell  ") + ": Zeilen und Schilder passen, Seite läuft nicht seitlich über");
      if (dark && w === 390) {
        check(u.hours === "rgb(141, 187, 238)" && k.hours === "rgb(238, 139, 128)" && f.hours === "rgb(242, 198, 106)", "dunkel: Stunden in hellem Blau, Rot und Gelb");
        check(u.pillBg === "rgb(47, 107, 174)" && k.pillBg === "rgb(184, 74, 62)" && f.pillBg === "rgb(242, 190, 60)", "dunkel: Schilder bleiben Blau, Rot, Gelb");
        const hero = await page.evaluate(() => getComputedStyle(document.querySelector(".month-vacation-line .mvl-label.c-vac")).color);
        check(hero === "rgb(141, 187, 238)", "dunkel: Urlaub-Zeile oben in hellem Blau (" + hero + ")");
      }
      await ctx.close();
    }
  }
  // Kontrast (WCAG AA, kleine Schrift ≥ 4,5 : 1) für die neuen Gelbtöne
  const lum = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const pairs = [["#3B2A00", "#F2BE3C", "Schild Feiertag"], ["#3B2A00", "#E0A92E", "gewählter Feiertag-Chip (dunkles Ende)"], ["#7A5200", "#F9E6B3", "gelbe Zahl auf dem hellsten Gelbton"]];
  check(pairs.every(([a, b]) => ratio(a, b) >= 4.5), "Kontrast der Gelbtöne ≥ 4,5 : 1 (" + pairs.map(([a, b, n]) => n + " " + ratio(a, b).toFixed(1)).join(" / ") + ")");
});

section("Schmale Handys: nichts läuft über (360, 375, 390, 430 px), hell und dunkel", async () => {
  for (const w of [360, 375, 390, 430]) {
    for (const dark of [false, true]) {
      const { ctx, page } = await boot(w);
      if (dark) await page.evaluate(() => document.body.classList.add("dark"));
      await openNew(page);
      const over = [];
      for (const lab of ["", "Urlaub", "Krankenstand"]) {
        if (lab) await pick(page, lab);
        for (const n of ["Urlaub", "Krankenstand"]) { const i = await chipInfo(page, n); if (i && i.over) over.push((lab || "ohne") + ":" + n); }
      }
      const badgeFits = await page.evaluate(() => { const h = document.querySelector("#sheet-body .entry-head"); return h.scrollWidth <= h.clientWidth + 0.5; });
      check(over.length === 0 && badgeFits, w + " px " + (dark ? "dunkel" : "hell  ") + ": Schrift in den Chips und im Kopf passt" + (over.length ? " – Überlauf: " + over.join(", ") : ""));
      await ctx.close();
    }
  }
});

section("Dunkles Design: Blau und Rot bleiben gut lesbar", async () => {
  const { ctx, page } = await boot(390);
  await page.evaluate(() => document.body.classList.add("dark"));
  await openNew(page);
  await pick(page, "Urlaub");
  let u = await chipInfo(page, "Urlaub"), h = await headInfo(page);
  check(u.selected && u.bg.includes("47, 107, 174") && u.color === "rgb(255, 255, 255)", "dunkel: Urlaub gewählt = blaue Fläche, weiße Schrift");
  check(/\babs-vac\b/.test(h.cls) && h.badge === "Urlaub" && h.badgeBg === "rgb(47, 107, 174)" && h.hours === "rgb(141, 187, 238)", "dunkel: Kopf blau mit Schild (weiß auf Blau), Stundenzahl in hellem Blau");
  await pick(page, "Krankenstand");
  const k = await chipInfo(page, "Krankenstand"); h = await headInfo(page);
  check(k.selected && k.bg.includes("166, 63, 52") && k.color === "rgb(255, 255, 255)", "dunkel: Krankenstand gewählt = rote Fläche, weiße Schrift");
  check(/\babs-sick\b/.test(h.cls) && h.badge === "Krankenstand" && h.badgeBg === "rgb(184, 74, 62)" && h.hours === "rgb(238, 139, 128)", "dunkel: Kopf rot mit Schild, Stundenzahl in hellem Rot");
  // Kontrast Weiß auf den dunkleren Enden der Verläufe: mindestens 4,5 : 1 (WCAG AA für kleine Schrift)
  const lum = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const contrast = (hex) => 1.05 / (lum(hex) + 0.05);
  check(contrast("#2F6BAE") >= 4.5 && contrast("#A63F34") >= 4.5 && contrast("#B84A3E") >= 4.5, "Weiß auf den Blau-/Rot-Tönen (Chip, Schild) hat Kontrast ≥ 4,5 : 1 (" + ["#2F6BAE", "#A63F34", "#B84A3E"].map((x) => contrast(x).toFixed(1)).join(" / ") + ")");
  await ctx.close();
});

/* ============================================================================================================ */
for (const [name, fn] of sections) {
  if (only && !name.toLowerCase().includes(only.toLowerCase())) continue;
  console.log("\n" + name);
  try { await fn(); } catch (e) { check(false, "ABBRUCH im Abschnitt „" + name + "“: " + (e && e.message)); console.log(e && e.stack ? e.stack.split("\n").slice(0, 5).join("\n") : e); }
}
await browser.close();
srv.close();
process.exit(summary("Browser-Test Urlaub (blau), Krankenstand (rot), Feiertag (gelb)") ? 1 : 0);
