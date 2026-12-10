// Browser-Tests: Urlaub (blau) und Krankenstand (rot) im Eintragsfenster – gleiche Farben wie im Kalender (ab 0.8)
//  - Kategorie-Chips „Urlaub“ und „Krankenstand“ sind immer farbig abgesetzt, gewählt: ganz in Blau bzw. Rot mit weißer Schrift
//  - Kopf des Eintragsfensters wird blau/rot getönt und zeigt ein Schild mit dem Namen (Urlaub / Krankenstand); bei anderen Kategorien bleibt alles wie bisher
//  - gilt für „Neuer Eintrag“ und für das Bearbeiten bestehender Einträge; hell und dunkel; kein Überlaufen der Schrift auf schmalen Handys (360–430 px)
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
process.exit(summary("Browser-Test Urlaub und Krankenstand im Eintragsfenster") ? 1 : 0);
