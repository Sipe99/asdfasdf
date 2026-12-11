// Browser-Tests: Eintragsfenster verlassen – Rückfrage bei ungespeicherten Eingaben (ab v0.8.9)
//  - „Neuer Eintrag“ / „Eintrag bearbeiten“: Kreuz oder Antippen neben das Fenster schließt nur dann sofort, wenn nichts eingegeben/geändert wurde;
//    sonst kommt die Rückfrage „Noch nicht gespeichert“ mit Speichern / Weiter bearbeiten / Eingaben verwerfen
//  - jede Art von Eingabe zählt (Zeiten, Block, Baustelle, Kategorie, Notiz, Kollege, Datum, Foto, Datei), auch Text in einem Feld, das noch den Fokus hat (iPhone)
//  - auch in den Verwaltungsansichten (Kategorien …); Speichern aus der Rückfrage meldet Überschneidungen wie der normale Speichern-Knopf
//  - Urlaub eintragen und „Eintrag löschen“ schließen weiter ohne Rückfrage
//  - Darstellung: hell/dunkel, 360–430 px, Kontrast, große Knöpfe
// Läuft OHNE Plattform-Server gegen die gebaute App (app/index.html), kein Service Worker.
// Aufruf: node --no-warnings e2e/leave.e2e.mjs ["Abschnitt"]
import * as L from "./client.lib.mjs";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
const { chromium, check, summary, sleep, newContext, watch, relevantErrors, MOBILE } = L;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, "../app");
const PORT = Number(process.env.LEAVE_PORT || 8795);
const only = process.argv[2] || "";
const browser = await chromium.launch();
const sections = [];
const section = (name, fn) => sections.push([name, fn]);

const srv = await new Promise((resolve) => {
  const s = http.createServer((req, res) => {
    const p = new URL(req.url, "http://x").pathname;
    if (p === "/" || p === "/index.html") { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(fs.readFileSync(process.env.LEAVE_HTML || path.join(APP, "index.html"))); return; }
    res.writeHead(404, { "content-type": "text/html; charset=utf-8" }); res.end("<h1>404</h1>");
  }).listen(PORT, () => resolve(s));
});

// ---------- Hilfen ----------
async function boot(width, planted, dark) {
  const ctx = await newContext(browser, Object.assign({}, MOBILE, { viewport: { width: width || 390, height: 844 }, serviceWorkers: "block" }));
  await ctx.clock.setFixedTime(new Date(2026, 11, 10, 10, 0, 0));   // „heute“ ist immer Do 10.12.2026 (Standard-Arbeitszeit 07–12 und 13–17)
  await ctx.route((u) => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), (r) => r.abort("blockedbyclient"));
  const page = await ctx.newPage();
  const log = watch(page);
  await page.goto("http://localhost:" + PORT + "/", { waitUntil: "load" });
  await ready(page);
  if (planted) { await plant(page, planted); await page.reload({ waitUntil: "load" }); await ready(page); }
  if (dark) { await page.evaluate(() => document.body.classList.add("dark")); await sleep(300); }
  return { ctx, page, log };
}
async function ready(page) {
  await page.waitForFunction(() => typeof window.__pfDebug === "function", null, { timeout: 15000 });
  await page.waitForFunction(() => !document.getElementById("splash-screen") || document.getElementById("splash-screen").classList.contains("hidden"), null, { timeout: 15000 }).catch(() => {});
  await sleep(1200);
}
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
const openDay = async (page, d) => {
  await page.click('.tab[data-tab="kalender"]'); await sleep(700);
  await page.click('[data-open-day="' + d + '"]'); await page.waitForSelector("#sheet-body .entry-head", { timeout: 8000 }); await sleep(500);
};
const chipSel = (lab) => '#cat-grid .cat-chip[data-label="' + lab + '"]';
const sheetOpen = (page) => page.evaluate(() => document.getElementById("sheet-overlay").classList.contains("open"));
const leaveOpen = (page) => page.evaluate(() => document.getElementById("leave-overlay").classList.contains("open"));
const warnOpen = (page) => page.evaluate(() => document.getElementById("warning-overlay").classList.contains("open"));
const titleOf = (page) => page.evaluate(() => document.getElementById("sheet-title").textContent);
const selected = (page, lab) => page.evaluate((sel) => { const c = document.querySelector(sel); return !!c && c.classList.contains("selected"); }, chipSel(lab));
const backdrop = (page, w) => page.mouse.click((w || 390) / 2, 40);      // oben neben das Fenster tippen (auf die abgedunkelte Fläche)
const errs = (log) => relevantErrors(log).filter((e) => !/status of 404/.test(e));
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

/* ============================================================================================================ */
section("Neuer Eintrag ohne Eingaben: schließt sofort, keine Rückfrage (Kreuz und daneben tippen)", async () => {
  const { ctx, page, log } = await boot(390);
  await openNew(page);
  check((await sheetOpen(page)) && !(await leaveOpen(page)), "Neuer Eintrag ist offen, die Rückfrage ist nicht zu sehen");
  check((await titleOf(page)) === "Neuer Eintrag", "Fenster heißt „Neuer Eintrag“");
  await page.click("#sheet-close"); await sleep(500);
  check(!(await sheetOpen(page)) && !(await leaveOpen(page)), "Kreuz ohne Eingaben: Fenster schließt sofort, keine Rückfrage");
  await openNew(page);
  await backdrop(page); await sleep(500);
  check(!(await sheetOpen(page)) && !(await leaveOpen(page)), "daneben tippen ohne Eingaben: Fenster schließt sofort, keine Rückfrage");
  // Eingabe gemacht und wieder zurückgenommen = Stand wie beim Öffnen = nichts zu verlieren
  await openNew(page);
  await page.click(chipSel("Montage")); await sleep(250);
  await page.click(chipSel("Montage")); await sleep(250);      // nochmal antippen = abwählen
  await page.click("#sheet-close"); await sleep(500);
  check(!(await sheetOpen(page)) && !(await leaveOpen(page)), "Kategorie gewählt und wieder abgewählt: nichts verloren, schließt ohne Rückfrage");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Neuer Eintrag mit Eingaben: Kreuz → Rückfrage (Text, Knöpfe), Weiter bearbeiten behält alles", async () => {
  const { ctx, page, log } = await boot(390);
  await openNew(page);
  await page.click(chipSel("Montage")); await sleep(300);
  await page.click("#sheet-close"); await sleep(500);
  const d = await page.evaluate(() => {
    const ov = document.getElementById("leave-overlay"), box = ov.querySelector(".warning-box"), r = box.getBoundingClientRect();
    const btn = (id) => { const b = document.getElementById(id), rr = b.getBoundingClientRect(); return { label: b.textContent.trim(), h: Math.round(rr.height), w: Math.round(rr.width) }; };
    return { open: ov.classList.contains("open"), sheet: document.getElementById("sheet-overlay").classList.contains("open"), title: document.getElementById("leave-title").textContent, text: document.getElementById("leave-text").textContent,
      save: btn("leave-save"), stay: btn("leave-stay"), discard: btn("leave-discard"), role: ov.getAttribute("role"), inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight };
  });
  check(d.open, "Kreuz mit Eingaben: die Rückfrage erscheint");
  check(d.sheet, "das Eintragsfenster bleibt dahinter offen (nichts ist verloren)");
  check(d.title === "Noch nicht gespeichert", "Überschrift: „Noch nicht gespeichert“ (" + d.title + ")");
  check(/gehen deine Eingaben verloren/.test(d.text) && /Speichern/.test(d.text), "Text sagt, dass die Eingaben verloren gehen und nur Speichern sie übernimmt (" + d.text + ")");
  check(d.save.label === "Speichern" && d.stay.label === "Weiter bearbeiten" && d.discard.label === "Eingaben verwerfen", "drei Knöpfe: Speichern, Weiter bearbeiten, Eingaben verwerfen (" + [d.save.label, d.stay.label, d.discard.label].join(" / ") + ")");
  check(d.save.h >= 44 && d.stay.h >= 44 && d.discard.h >= 44, "alle Knöpfe mindestens 44 px hoch (" + [d.save.h, d.stay.h, d.discard.h].join(" / ") + ")");
  check(d.role === "alertdialog" && d.inView, "Rückfrage ist als Dialog ausgezeichnet und liegt ganz im Bild");
  await page.click("#leave-stay"); await sleep(450);
  check(!(await leaveOpen(page)) && (await sheetOpen(page)), "Weiter bearbeiten: Rückfrage weg, Eintragsfenster offen");
  check(await selected(page, "Montage"), "die Eingabe (Kategorie Montage) ist noch da");
  await backdrop(page); await sleep(450);
  check(await leaveOpen(page), "daneben tippen mit Eingaben: ebenfalls die Rückfrage");
  await page.mouse.click(195, 30); await sleep(450);          // neben die Rückfrage tippen = weiter bearbeiten (nie versehentlich verwerfen)
  check(!(await leaveOpen(page)) && (await sheetOpen(page)) && (await selected(page, "Montage")), "neben die Rückfrage tippen: Rückfrage zu, Fenster und Eingabe bleiben");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Eingaben verwerfen: alles zu, nichts gespeichert, nächster Eintrag beginnt leer", async () => {
  const { ctx, page, log } = await boot(390);
  await openNew(page);
  await page.click(chipSel("Montage")); await sleep(250);
  await page.fill("#note-input", "Das geht verloren"); await sleep(200);
  await backdrop(page); await sleep(450);
  check(await leaveOpen(page), "daneben tippen mit Notiz und Kategorie: Rückfrage");
  await page.click("#leave-discard"); await sleep(600);
  check(!(await sheetOpen(page)) && !(await leaveOpen(page)), "Eingaben verwerfen: Rückfrage und Fenster sind zu");
  const toast = await page.evaluate(() => { const t = document.getElementById("toast"); return { show: t.classList.contains("show"), text: t.textContent }; });
  check(toast.show && /verworfen/.test(toast.text), "kurzer Hinweis „Nicht gespeichert – Eingaben verworfen“ (" + toast.text + ")");
  await openNew(page);
  const again = await page.evaluate(() => ({ note: document.getElementById("note-input").value, title: document.getElementById("sheet-title").textContent }));
  check(again.note === "" && again.title === "Neuer Eintrag" && !(await selected(page, "Montage")), "neuer Eintrag ist wieder leer: keine Notiz, keine Kategorie (Rest vom verworfenen ist weg)");
  await page.click("#sheet-close"); await sleep(500);
  check(!(await sheetOpen(page)) && !(await leaveOpen(page)), "und ohne neue Eingaben schließt er wieder ohne Rückfrage");
  await page.click('.tab[data-tab="kalender"]'); await sleep(700);
  await page.click('[data-open-day="2026-12-10"]'); await page.waitForSelector("#sheet-body .entry-head", { timeout: 8000 }); await sleep(500);
  check((await titleOf(page)) === "Neuer Eintrag", "für den 10.12. gibt es keinen gespeicherten Eintrag (Fenster heißt weiter „Neuer Eintrag“)");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Speichern aus der Rückfrage übernimmt alles", async () => {
  const { ctx, page, log } = await boot(390);
  await openNew(page);
  await page.click(chipSel("Montage")); await sleep(250);
  await page.fill("#note-input", "Wand gestellt"); await sleep(200);
  await page.click("#sheet-close"); await sleep(450);
  check(await leaveOpen(page), "Kreuz mit Kategorie und Notiz: Rückfrage");
  await page.click("#leave-save"); await sleep(800);
  check(!(await sheetOpen(page)) && !(await leaveOpen(page)), "Speichern: Rückfrage und Fenster schließen");
  const toast = await page.evaluate(() => document.getElementById("toast").textContent);
  check(/Eintrag gespeichert/.test(toast), "Hinweis „Eintrag gespeichert“ (" + toast + ")");
  await openDay(page, "2026-12-10");
  const e = await page.evaluate(() => ({ title: document.getElementById("sheet-title").textContent, note: document.getElementById("note-input").value }));
  check(e.title === "Eintrag bearbeiten" && e.note === "Wand gestellt" && (await selected(page, "Montage")), "Eintrag ist da: Montage, Notiz „Wand gestellt“ (" + e.title + ")");
  await page.click("#sheet-close"); await sleep(500);
  check(!(await sheetOpen(page)) && !(await leaveOpen(page)), "gespeicherter Eintrag ohne Änderung: Kreuz schließt sofort, keine Rückfrage");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Jede Eingabe zählt: Zeiten, Block, Baustelle, Kategorie, Notiz, Kollege, Datum, Foto, Datei", async () => {
  const { ctx, page, log } = await boot(390);
  const acts = [
    ["Arbeitszeit geändert", async () => { await page.selectOption('#blocks-container select[data-i="0"][data-field="end"]', "11:00"); }],
    ["Block hinzugefügt", async () => { await page.click("#add-block"); }],
    ["Baustelle gewählt", async () => { await page.click("#site-grid .cat-chip"); }],
    ["Kategorie gewählt", async () => { await page.click(chipSel("Anfahrt")); }],
    ["Notiz getippt", async () => { await page.fill("#note-input", "Test"); }],
    ["Kollegenname getippt (noch ohne „+“)", async () => { await page.fill("#colleague-new-input", "Max"); }],
    ["Datum geändert", async () => { await page.fill("#date-input", "2026-12-09"); }],
    ["Foto hinzugefügt", async () => { await page.setInputFiles("#photo-gallery-input", { name: "a.png", mimeType: "image/png", buffer: PNG }); await sleep(900); }],
    ["Datei angehängt", async () => { await page.setInputFiles("#file-attach-input", { name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("hallo") }); await sleep(700); }]
  ];
  for (const [name, act] of acts) {
    await openNew(page);
    await act(); await sleep(300);
    await page.click("#sheet-close"); await sleep(450);
    check(await leaveOpen(page), name + ": beim Verlassen kommt die Rückfrage");
    await page.click("#leave-discard"); await sleep(500);
    check(!(await sheetOpen(page)) && !(await leaveOpen(page)), name + ": „Eingaben verwerfen“ schließt alles");
  }
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("iPhone-Fall: Text in einem Feld, das noch den Fokus hat (Tipp aufs Kreuz nimmt ihn nicht weg)", async () => {
  const { ctx, page, log } = await boot(390);
  await openNew(page);
  await page.fill('.block-meta-input[data-blocksite="0"]', "Haag"); await sleep(200);   // Feld behält den Fokus, „change“ kommt erst beim Verlassen des Feldes
  await page.evaluate(() => document.getElementById("sheet-close").click());           // wie ein Tipp aufs iPhone: nimmt dem Feld den Fokus nicht
  await sleep(450);
  check(await leaveOpen(page), "Text im Feld „Baustelle“ des ersten Blocks zählt, auch ohne dass das Feld verlassen wurde: Rückfrage");
  const active = await page.evaluate(() => document.activeElement && document.activeElement.tagName);
  check(active === "BODY", "die Tastatur ist zu (kein Feld mehr aktiv: " + active + ")");
  await page.click("#leave-save"); await sleep(800);
  check(!(await sheetOpen(page)), "Speichern schließt das Fenster");
  await openDay(page, "2026-12-10");
  const site0 = await page.evaluate(() => { const i = document.querySelector('.block-meta-input[data-blocksite="0"]'); return i ? i.value : null; });
  check(site0 === "Haag", "der noch nicht „verlassene“ Text wurde mit gespeichert: Baustelle des ersten Blocks = „Haag“ (" + site0 + ")");
  // Notiz-Feld: Spracheingabe schreibt direkt ins Feld – zählt ebenfalls
  await page.click("#sheet-close"); await sleep(450);
  await openDay(page, "2026-12-10");
  await page.fill("#note-input", "per Sprache"); await sleep(150);
  await page.evaluate(() => document.getElementById("sheet-close").click()); await sleep(450);
  check(await leaveOpen(page), "Notiz im Feld mit Fokus (z. B. per Sprache diktiert): Rückfrage");
  await page.click("#leave-stay"); await sleep(300);
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Bestehender Eintrag: ohne Änderung sofort zu, mit Änderung Rückfrage („Änderungen“), Löschen ohne Rückfrage", async () => {
  const { ctx, page, log } = await boot(390, { "2026-12-03": entry("Montage", "07:00", "15:30"), "2026-12-04": entry("Montage", "07:00", "12:00") });
  await openDay(page, "2026-12-03");
  check((await titleOf(page)) === "Eintrag bearbeiten", "Fenster heißt „Eintrag bearbeiten“");
  await page.click("#sheet-close"); await sleep(500);
  check(!(await sheetOpen(page)) && !(await leaveOpen(page)), "unverändert angesehen: Kreuz schließt sofort, keine Rückfrage");
  await openDay(page, "2026-12-03");
  await backdrop(page); await sleep(500);
  check(!(await sheetOpen(page)) && !(await leaveOpen(page)), "unverändert angesehen: daneben tippen schließt sofort, keine Rückfrage");
  await openDay(page, "2026-12-03");
  await page.click(chipSel("Anfahrt")); await sleep(300);
  await page.click("#sheet-close"); await sleep(450);
  const t = await page.evaluate(() => ({ title: document.getElementById("leave-title").textContent, text: document.getElementById("leave-text").textContent }));
  check(await leaveOpen(page), "geändert (Kategorie Anfahrt): Rückfrage");
  check(t.title === "Änderungen nicht gespeichert" && /gehen deine Änderungen verloren/.test(t.text) && /übernommen/.test(t.text), "Text spricht von „Änderungen“, nicht von neuen Eingaben (" + t.title + " / " + t.text + ")");
  await page.click("#leave-stay"); await sleep(400);
  check((await sheetOpen(page)) && (await selected(page, "Anfahrt")), "Weiter bearbeiten: Fenster offen, Änderung noch da");
  await page.click("#sheet-close"); await sleep(450);
  await page.click("#leave-save"); await sleep(800);
  check(!(await sheetOpen(page)) && !(await leaveOpen(page)), "Speichern schließt alles");
  await openDay(page, "2026-12-03");
  check(await selected(page, "Anfahrt"), "Änderung wurde gespeichert: Kategorie Anfahrt");
  await page.click("#sheet-close"); await sleep(500);
  await openDay(page, "2026-12-04");
  await page.click(chipSel("Werkstatt")); await sleep(300);
  await page.click("#delete-entry"); await sleep(800);
  check(!(await sheetOpen(page)) && !(await leaveOpen(page)), "Eintrag löschen schließt ohne Rückfrage (auch mit ungespeicherter Änderung)");
  await openDay(page, "2026-12-04");
  check((await titleOf(page)) === "Neuer Eintrag", "der gelöschte Eintrag ist weg (Fenster heißt wieder „Neuer Eintrag“)");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("In der Verwaltungsansicht (Kategorien & Farben) wird nicht still geschlossen", async () => {
  const { ctx, page, log } = await boot(390);
  await openNew(page);
  await page.click("#cat-settings-btn"); await sleep(450);
  check((await titleOf(page)) === "Kategorien & Farben", "Kategorien-Ansicht ist offen");
  await page.click("#sheet-close"); await sleep(450);
  check(!(await sheetOpen(page)) && !(await leaveOpen(page)), "ohne Eingaben schließt das Kreuz auch hier sofort");
  await openNew(page);
  await page.click(chipSel("Montage")); await sleep(250);
  await page.click("#cat-settings-btn"); await sleep(450);
  await page.click("#sheet-close"); await sleep(450);
  check(await leaveOpen(page), "mit Eingaben im Eintrag: Kreuz in der Kategorien-Ansicht fragt nach");
  check((await titleOf(page)) === "Kategorien & Farben", "dahinter bleibt die Kategorien-Ansicht");
  await page.click("#leave-stay"); await sleep(400);
  check((await sheetOpen(page)) && !!(await page.$("#cat-mgr-back")), "Weiter bearbeiten: noch in der Kategorien-Ansicht");
  await page.click("#sheet-close"); await sleep(450);
  await page.click("#leave-save"); await sleep(900);
  check(!(await sheetOpen(page)) && !(await leaveOpen(page)), "Speichern aus der Kategorien-Ansicht: alles schließt");
  await openDay(page, "2026-12-10");
  check((await titleOf(page)) === "Eintrag bearbeiten" && (await selected(page, "Montage")), "der Eintrag wurde mit Montage gespeichert");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Überschneidende Zeiten: Speichern aus der Rückfrage meldet den Fehler wie der normale Speichern-Knopf", async () => {
  const { ctx, page, log } = await boot(390);
  await openNew(page);
  await page.selectOption('#blocks-container select[data-i="1"][data-field="start"]', "10:00"); await sleep(450);   // zweiter Block beginnt vor dem Ende des ersten
  check(await warnOpen(page), "Überschneidung wird sofort gemeldet (wie bisher)");
  await page.click("#warning-ok"); await sleep(350);
  await page.click("#sheet-close"); await sleep(450);
  check(await leaveOpen(page), "Kreuz mit geänderten Zeiten: Rückfrage");
  await page.click("#leave-save"); await sleep(600);
  const w = await page.evaluate(() => ({ open: document.getElementById("warning-overlay").classList.contains("open"), text: document.getElementById("warning-text").textContent }));
  check(w.open && /Speichern nicht möglich/.test(w.text), "Hinweis „Speichern nicht möglich …“ erscheint (" + w.text.slice(0, 40) + "…)");
  check(!(await leaveOpen(page)) && (await sheetOpen(page)), "Rückfrage ist zu, das Eintragsfenster bleibt offen");
  const z = await page.evaluate(() => { const a = document.getElementById("warning-overlay"), b = document.getElementById("leave-overlay"); return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_PRECEDING); });
  check(z, "der Hinweis liegt in der Reihenfolge über der Rückfrage (kein Verdecken)");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Urlaub eintragen schließt wie bisher ohne Rückfrage", async () => {
  const { ctx, page, log } = await boot(390);
  await openNew(page);
  await page.click(chipSel("Urlaub")); await sleep(400);
  await page.fill("#vacation-range-end", "2026-12-11");
  await page.click("#vacation-range-ok"); await sleep(1100);
  check(!(await sheetOpen(page)) && !(await leaveOpen(page)), "nach „Übernehmen“ (Urlaub bis Fr 11.12.) ist das Fenster zu, die Rückfrage kommt nicht");
  await openDay(page, "2026-12-10");
  check(await selected(page, "Urlaub"), "der Urlaub ist eingetragen");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Verwaltungsansicht aus den Einstellungen (nicht aus dem Eintrag): Kreuz führt wie bisher zurück ins Menü, ohne Rückfrage", async () => {
  const { ctx, page, log } = await boot(390);
  // ein verworfener Eintrag davor darf nichts zurücklassen
  await openNew(page);
  await page.click(chipSel("Montage")); await sleep(250);
  await page.click("#sheet-close"); await sleep(450);
  await page.click("#leave-discard"); await sleep(500);
  await L.openMenu(page); await L.openCategory(page, "arbeit"); await L.menuAction(page, "tradeManager"); await sleep(600);
  check((await sheetOpen(page)) && (await titleOf(page)) === "Gewerbe & Sollstunden", "Verwaltungsansicht „Gewerbe & Sollstunden“ aus den Einstellungen ist offen");
  await page.click("#sheet-close"); await sleep(800);
  const st = await page.evaluate(() => ({ menu: document.getElementById("menu-overlay").classList.contains("open"), sheet: document.getElementById("sheet-overlay").classList.contains("open"), leave: document.getElementById("leave-overlay").classList.contains("open") }));
  check(st.menu && !st.sheet && !st.leave, "Kreuz: zurück in die Einstellungen, Fenster zu, keine Rückfrage (" + JSON.stringify(st) + ")");
  check(errs(log).length === 0, "keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
  await ctx.close();
});

section("Darstellung: hell und dunkel, 360 / 390 / 430 px – Überschrift, Text, Knöpfe lesbar, nichts läuft über", async () => {
  // misst den Kontrast eines Elements aus einem Bildschirmfoto (Hintergrund = Ecke, Schrift = stärkster Abstand dazu)
  const contrast = async (page, sel) => {
    const buf = await page.locator(sel).screenshot({ type: "png" });
    return page.evaluate(async (b64) => {
      const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      const x = c.getContext("2d"); x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      const lum = (i) => 0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]);
      const bg = lum(4 * (3 * c.width + 3)); let far = bg;
      for (let i = 0; i < d.length; i += 4) { const l = lum(i); if (Math.abs(l - bg) > Math.abs(far - bg)) far = l; }
      return (Math.max(bg, far) + 0.05) / (Math.min(bg, far) + 0.05);
    }, buf.toString("base64"));
  };
  for (const [width, dark] of [[360, false], [390, false], [430, false], [360, true], [390, true], [430, true]]) {
    const tag = width + " px " + (dark ? "dunkel" : "hell");
    const { ctx, page, log } = await boot(width, null, dark);
    await openNew(page);
    await page.click(chipSel("Montage")); await sleep(250);
    await page.click("#sheet-close"); await sleep(600);
    const m = await page.evaluate(() => {
      const ov = document.getElementById("leave-overlay"), box = ov.querySelector(".warning-box"), r = box.getBoundingClientRect();
      const ids = ["leave-title", "leave-text", "leave-save", "leave-stay", "leave-discard"];
      const over = ids.filter((id) => { const e = document.getElementById(id); return e.scrollWidth > e.clientWidth + 1; });
      const dis = document.getElementById("leave-discard");
      return { open: ov.classList.contains("open"), left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth, over, discardColor: getComputedStyle(dis).color, boxOver: box.scrollWidth - box.clientWidth,
        heights: ids.slice(2).map((id) => Math.round(document.getElementById(id).getBoundingClientRect().height)) };
    });
    check(m.open, tag + ": Rückfrage ist zu sehen");
    check(m.left >= 12 && m.right <= m.vw - 12, tag + ": liegt mit Rand im Bild (" + m.left + " … " + m.right + " von " + m.vw + ")");
    check(m.over.length === 0 && m.boxOver <= 1, tag + ": nichts läuft über (" + (m.over.join(",") || "ok") + ")");
    check(m.heights.every((h) => h >= 44), tag + ": Knöpfe mindestens 44 px hoch (" + m.heights.join(" / ") + ")");
    check(m.discardColor === (dark ? "rgb(240, 149, 138)" : "rgb(158, 47, 35)"), tag + ": „Eingaben verwerfen“ in " + (dark ? "hellem" : "dunklem") + " Rot (" + m.discardColor + ")");
    const cText = await contrast(page, "#leave-text"), cTitle = await contrast(page, "#leave-title"), cDis = await contrast(page, "#leave-discard"), cStay = await contrast(page, "#leave-stay");
    check(cText >= 4.5 && cTitle >= 4.5, tag + ": Überschrift und Text haben Kontrast ≥ 4,5 : 1 (" + cTitle.toFixed(1) + " / " + cText.toFixed(1) + ")");
    check(cDis >= 4.5, tag + ": „Eingaben verwerfen“ hat Kontrast ≥ 4,5 : 1 (" + cDis.toFixed(1) + ")");
    check(cStay >= 4.5, tag + ": „Weiter bearbeiten“ hat Kontrast ≥ 4,5 : 1 (" + cStay.toFixed(1) + ")");
    if (width === 390) await page.screenshot({ path: path.join(L.OUT, "leave-" + (dark ? "dunkel" : "hell") + ".png") });
    check(errs(log).length === 0, tag + ": keine Skript-Fehler in der Konsole: " + errs(log).join(" | "));
    await ctx.close();
  }
});

for (const [name, fn] of sections) {
  if (only && !name.toLowerCase().includes(only.toLowerCase())) continue;
  console.log("\n" + name);
  try { await fn(); } catch (e) { check(false, "ABBRUCH im Abschnitt „" + name + "“: " + (e && e.message)); console.log(e && e.stack ? e.stack.split("\n").slice(0, 5).join("\n") : e); }
}
await browser.close();
srv.close();
process.exit(summary("Browser-Test Eintragsfenster verlassen (Rückfrage bei ungespeicherten Eingaben)") ? 1 : 0);
