// Browser-Tests: Sicherung und Cloud-Abgleich (ab 0.8)
//  - „Daten hochladen“ übernimmt die Einträge WIRKLICH (Zwischenspeicher sofort, „noch nicht in der Cloud“, Upload), fragt beim Ersetzen nach, weist falsche Dateien ab
//  - Neue/andere Dropbox: der Cloud-Stand darf Einträge dieses Geräts nie still überschreiben (auch nicht nach frischer Anmeldung)
//  - Abmelden: Warnung, solange Einträge nicht in der Cloud sind; „Sicherungsdatei laden“ ersetzt die Cloud-Sicherung nicht
// Läuft OHNE Plattform-Server (wie die echte Seite auf GitHub Pages) gegen die gebaute App (app/index.html) und einen Dropbox-NACHBAU (e2e/dropbox.mock.mjs, kein echter Dienst).
// Aufruf: node --no-warnings e2e/backup.e2e.mjs ["Abschnitt"]
import * as L from "./client.lib.mjs";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeDropbox } from "./dropbox.mock.mjs";
const { chromium, check, summary, sleep, newContext, watch, relevantErrors, MOBILE, openMenu, openCategory } = L;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, "../app");
const PORT = Number(process.env.BACKUP_PORT || 8792);
const URL0 = "http://localhost:" + PORT + "/";
const only = process.argv[2] || "";
const browser = await chromium.launch();
const sections = [];
const section = (name, fn) => sections.push([name, fn]);

// ---------- Hilfen ----------
const srv = await new Promise((resolve) => {
  const s = http.createServer((req, res) => {
    const p = new URL(req.url, "http://x").pathname;
    if (p === "/" || p === "/index.html") { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(fs.readFileSync(process.env.BACKUP_HTML || path.join(APP, "index.html"))); return; }
    res.writeHead(404, { "content-type": "text/html; charset=utf-8" }); res.end("<h1>404</h1>");   // kein Server, keine Plattform, kein Service Worker – wie GitHub Pages ohne diese Dateien
  }).listen(PORT, () => resolve(s));
});
const isDbx = (u) => /(^|\.)dropboxapi\.com$/.test(u.hostname);
const CRED = JSON.stringify({ syncMode: "dropbox", dropboxToken: "tok", dropboxRefreshToken: "ref" });

// Neues „Gerät“ (eigener Speicher). creds: Dropbox-Anmeldung vorbelegen; dbx: Dropbox-Nachbau; extra: weitere Vorbelegung (localStorage) vor dem Start
async function boot({ creds, dbx, ls, url } = {}) {
  const ctx = await newContext(browser, Object.assign({}, MOBILE, { serviceWorkers: "block", acceptDownloads: true }));
  await ctx.route((u) => isDbx(u), (r) => (dbx ? dbx.route(r) : r.abort("blockedbyclient")));
  await ctx.route((u) => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname) && !isDbx(u), (r) => r.abort("blockedbyclient"));
  const seed = Object.assign({}, creds ? { stundennachweis_sync_login: CRED } : {}, ls || {});
  if (Object.keys(seed).length) await ctx.addInitScript((s) => { try { if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); for (const k of Object.keys(s)) localStorage.setItem(k, s[k]); } } catch (e) { /* kein Speicher */ } }, seed);
  const page = await ctx.newPage();
  const log = watch(page);
  await page.goto(url || URL0, { waitUntil: "load" });
  await ready(page);
  return { ctx, page, log };
}
async function ready(page) {
  await page.waitForFunction(() => typeof window.__pfDebug === "function", null, { timeout: 15000 });
  await page.waitForFunction(() => !document.getElementById("splash-screen") || document.getElementById("splash-screen").classList.contains("hidden"), null, { timeout: 15000 }).catch(() => {});
  await sleep(1200);
}
async function reload(page) { await page.reload({ waitUntil: "load" }); await ready(page); }
const waitUntil = async (fn, ms) => { const end = Date.now() + (ms || 8000); for (;;) { let v = false; try { v = await fn(); } catch (e) { v = false; } if (v) return true; if (Date.now() > end) return false; await sleep(150); } };

const day = (i) => "2026-11-" + String(i + 1).padStart(2, "0");
const backup = (notes, extra) => Object.assign({
  entries: Object.fromEntries(notes.map((n, i) => [day(i + 1), { blocks: [{ start: "07:00", end: "15:00" }], category: "Montage", site: "Testbaustelle", note: n, photos: [], route: [] }])),
  savedAt: new Date().toISOString(),
}, extra || {});

// Zwischenspeicher der App (IndexedDB) lesen / vorbelegen
const idbRecord = (page) => page.evaluate(async () => {
  try {
    return await new Promise((resolve) => {
      const rq = indexedDB.open("stundennachweis-cache", 1);
      rq.onupgradeneeded = () => { try { rq.result.createObjectStore("kv"); } catch (e) { /* neu */ } };
      rq.onsuccess = () => {
        const db = rq.result; const g = db.transaction("kv", "readonly").objectStore("kv").get("state");
        g.onsuccess = () => { db.close(); const r = g.result; if (!r) return resolve(null); let n = 0, notes = []; try { notes = Object.values(JSON.parse(r.json).entries || {}).map((e) => e && e.note).filter(Boolean); n = notes.length; } catch (e) { /* kaputt */ } resolve({ dirty: r.dirty, n, baseRev: r.baseRev, json: String(r.json), notes }); };
        g.onerror = () => { db.close(); resolve(null); };
      };
      rq.onerror = () => resolve(null);
    });
  } catch (e) { return null; }
});
const cacheHas = async (page, note) => { const r = await idbRecord(page); return !!(r && r.json.includes(note)); };
async function plantCache(page, data, rec) {
  await page.evaluate(async ({ data, rec }) => {
    await new Promise((resolve, reject) => {
      const rq = indexedDB.open("stundennachweis-cache", 1);
      rq.onupgradeneeded = () => { try { rq.result.createObjectStore("kv"); } catch (e) { /* neu */ } };
      rq.onsuccess = () => {
        const db = rq.result; const tx = db.transaction("kv", "readwrite");
        tx.objectStore("kv").put({ v: 1, ts: Date.now(), json: JSON.stringify(data), dirty: !!rec.dirty, baseRev: rec.baseRev || null, baseModified: null, baseLegacy: null }, "state");
        tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
      };
      rq.onerror = () => reject(rq.error);
    });
  }, { data, rec });
}
const toast = (page) => page.evaluate(() => { const t = document.getElementById("toast"); return t ? (t.classList.contains("show") ? t.textContent : "") : ""; });
const waitToast = (page, re, ms) => waitUntil(async () => re.test(await toast(page)), ms || 8000);
const choiceText = (page) => page.evaluate(() => { const b = document.querySelector(".warning-overlay.open .choice-actions"); return b ? b.parentElement.innerText : ""; });
const choiceOpen = async (page, ms) => waitUntil(async () => (await choiceText(page)) !== "", ms || 8000);
const clickChoice = async (page, label) => { await page.click('.warning-overlay.open .choice-actions button:has-text("' + label + '")'); await sleep(500); };
const confirmText = (page) => page.evaluate(() => { const o = document.getElementById("confirm-overlay"); return o && o.classList.contains("open") ? o.innerText : ""; });
const lsGet = (page, k) => page.evaluate((key) => localStorage.getItem(key), k);

// „Daten hochladen“ über das Menü, Datei aus dem Speicher
async function importVia(page, content) {
  await openMenu(page); await openCategory(page, "daten");
  const fcn = page.waitForEvent("filechooser", { timeout: 8000 });
  await page.click('#menu-drawer-body [data-action="restoreBackup"]');
  const fc = await fcn;
  await fc.setFiles({ name: "stundennachweis-daten.json", mimeType: "application/json", buffer: Buffer.from(typeof content === "string" ? content : JSON.stringify(content)) });
}
async function menuClick(page, action) { await openMenu(page); await openCategory(page, "daten"); await page.click('#menu-drawer-body [data-action="' + action + '"]'); }
const harmless = (e) => !/sw\.js|manifest|favicon|status of 404|Dropbox-Sync-Fehler|Dropbox nicht erreichbar|ERR_FAILED/.test(e);
const MAIN = "/saves/stundennachweis-aktuell.json";

/* ============================================================================================================ */
section("1) Daten hochladen: die Einträge bleiben (ohne Cloud)", async () => {
  const d = await boot();
  const before = await idbRecord(d.page);
  check(!before || before.n === 0, "frisches Gerät: noch keine eigenen Einträge im Zwischenspeicher");
  check(await d.page.evaluate(() => document.body.innerText.includes("Beispieldaten zum Ausprobieren")), "frisches Gerät zeigt die Beispieldaten (so wie bei dir auf der neuen Seite)");
  await importVia(d.page, backup(["ALPHA-1", "ALPHA-2", "ALPHA-3"]));
  check(await waitToast(d.page, /Daten geladen: 3 Tage/), "Meldung: „Daten geladen: 3 Tage mit Einträgen“");
  // WICHTIG: sofort (ohne Wartezeit) im Zwischenspeicher – früher blieb das im Arbeitsspeicher und ging beim Schließen der App verloren
  const rec = await idbRecord(d.page);
  check(!!rec && rec.n === 3 && rec.json.includes("ALPHA-2"), "die 3 Tage liegen sofort im Zwischenspeicher dieses Geräts");
  check(!!rec && rec.dirty === true, "als „noch nicht in der Cloud“ vorgemerkt (früher fälschlich „alles gesichert“)");
  check(!(await page_has(d.page, "menu-overlay", "open")), "das Menü ist zu (die Rückfragen liegen sonst dahinter)");
  await reload(d.page);                                                      // App schließen und neu öffnen
  const rec2 = await idbRecord(d.page);
  check(!!rec2 && rec2.n === 3 && rec2.json.includes("ALPHA-3"), "nach dem Neustart sind alle 3 Tage noch da");
  check(!(await d.page.evaluate(() => document.body.innerText.includes("Beispieldaten zum Ausprobieren"))), "und es erscheinen nicht wieder die Beispieldaten");
  check(relevantErrors(d.log).filter(harmless).length === 0, "keine Skript-Fehler im Browser");
  await d.ctx.close();
});
async function page_has(page, id, cls) { return page.evaluate(([i, c]) => { const e = document.getElementById(i); return !!e && e.classList.contains(c); }, [id, cls]); }

section("2) Vorhandene Einträge ersetzen: erst fragen", async () => {
  const d = await boot();
  await importVia(d.page, backup(["ERSTE-1", "ERSTE-2"]));
  await waitToast(d.page, /Daten geladen/);
  await sleep(700);
  await importVia(d.page, backup(["ZWEITE-1", "ZWEITE-2", "ZWEITE-3", "ZWEITE-4"]));
  check(await choiceOpen(d.page), "Rückfrage erscheint (und ist bedienbar, das Menü liegt nicht davor)");
  const t = await choiceText(d.page);
  check(/Einträge ersetzen/.test(t) && /4/.test(t) && /2/.test(t), "Text nennt beide Zahlen (Datei 4 Tage, Gerät 2 Tage)");
  await clickChoice(d.page, "Abbrechen");
  await sleep(500);
  check((await cacheHas(d.page, "ERSTE-2")) && !(await cacheHas(d.page, "ZWEITE-1")), "„Abbrechen“: die Einträge auf dem Gerät bleiben unverändert");
  await importVia(d.page, backup(["ZWEITE-1", "ZWEITE-2", "ZWEITE-3", "ZWEITE-4"]));
  await choiceOpen(d.page);
  await clickChoice(d.page, "Datei laden");
  check(await waitToast(d.page, /Daten geladen: 4 Tage/), "„Datei laden“: Meldung mit 4 Tagen");
  const rec = await idbRecord(d.page);
  check(!!rec && rec.n === 4 && rec.json.includes("ZWEITE-4") && !rec.json.includes("ERSTE-1"), "Gerät hat jetzt genau die Einträge aus der Datei" + (rec && rec.n !== 4 ? " (gefunden: " + JSON.stringify(rec.notes) + ")" : ""));
  await d.ctx.close();
});

section("3) Falsche Dateien werden abgewiesen, nichts geht kaputt", async () => {
  const d = await boot();
  await importVia(d.page, backup(["BLEIBT-1", "BLEIBT-2"]));
  await waitToast(d.page, /Daten geladen/); await sleep(600);
  await importVia(d.page, "das ist kein JSON {{{");
  check(await waitToast(d.page, /nicht gelesen/), "kaputte Datei: „Datei konnte nicht gelesen werden“");
  await sleep(500);
  await importVia(d.page, JSON.stringify({ irgendwas: 1 }));
  check(await waitToast(d.page, /keine Sicherungsdatei/), "JSON ohne Einträge: „keine Sicherungsdatei dieser App“");
  await sleep(500);
  await importVia(d.page, "[1,2,3]");
  check(await waitToast(d.page, /keine Sicherungsdatei/), "JSON-Liste statt Sicherung: abgewiesen");
  check((await choiceText(d.page)) === "", "keine Rückfrage bei falschen Dateien");
  const rec = await idbRecord(d.page);
  check(!!rec && rec.n === 2 && rec.json.includes("BLEIBT-2"), "die vorhandenen Einträge sind unverändert");
  await d.ctx.close();
});

section("4) Daten hochladen mit Dropbox: die Datei landet auch in der Cloud", async () => {
  const dbx = makeDropbox();
  const d = await boot({ creds: true, dbx });
  await importVia(d.page, backup(["BRAVO-1", "BRAVO-2", "BRAVO-3"]));
  await waitToast(d.page, /Daten geladen/);
  check(await waitUntil(() => { const j = dbx.json(MAIN); return !!j && JSON.stringify(j).includes("BRAVO-3"); }, 10000), "Dropbox-Hauptdatei enthält die geladenen Einträge");
  check((await choiceText(d.page)) === "", "leere Dropbox: keine Rückfrage nötig");
  check(await waitUntil(async () => { const r = await idbRecord(d.page); return !!r && r.dirty === false && !!r.baseRev; }, 8000), "danach gilt der Stand als gesichert (Version von Dropbox gemerkt)");
  await d.ctx.close();
});

section("5) Neue/andere Dropbox: der Cloud-Stand überschreibt Einträge dieses Geräts nie still", async () => {
  // Gerät mit „sauberem“ Stand OHNE bekannte Dropbox-Version (z. B. nach neuer Dropbox-App) trifft auf eine Dropbox mit anderem Inhalt
  const cases = [
    ["Meinen Stand behalten", async (d, dbx) => {
      check(await waitUntil(() => dbx.names().some((n) => /konflikt.*dropbox/.test(n)), 10000), "Cloud-Stand als Konflikt-Kopie in Dropbox aufgehoben");
      const copy = [...dbx.files.values()].find((f) => /konflikt.*dropbox/.test(f.name));
      check(!!copy && copy.content.includes("CLOUD-1"), "Kopie enthält den Cloud-Stand");
      check(await waitUntil(() => JSON.stringify(dbx.json(MAIN) || {}).includes("LOKAL-2"), 10000), "Dropbox-Hauptdatei hat jetzt MEINE Einträge");
      check(await cacheHas(d.page, "LOKAL-1"), "Einträge auf dem Gerät unverändert");
    }],
    ["Dropbox-Stand laden", async (d, dbx) => {
      check(await waitUntil(() => dbx.names().some((n) => /konflikt.*lokal/.test(n)), 10000), "mein Stand als Konflikt-Kopie in Dropbox aufgehoben");
      const copy = [...dbx.files.values()].find((f) => /konflikt.*lokal/.test(f.name));
      check(!!copy && copy.content.includes("LOKAL-2"), "Kopie enthält MEINE Einträge (zurückholbar)");
      check(await waitUntil(() => cacheHas(d.page, "CLOUD-1"), 8000), "Gerät zeigt jetzt den Cloud-Stand");
    }],
    ["Später entscheiden", async (d, dbx) => {
      await sleep(900);
      check(JSON.stringify(dbx.json(MAIN)).includes("CLOUD-1") && !dbx.names().some((n) => /konflikt/.test(n)), "Dropbox unverändert");
      check(await cacheHas(d.page, "LOKAL-2"), "Einträge auf dem Gerät unverändert");
    }],
  ];
  for (const [label, verify] of cases) {
    const dbx = makeDropbox();
    dbx.put(MAIN, JSON.stringify(backup(["CLOUD-1", "CLOUD-2"])));                  // gleicher Tag wie lokal, anderer Inhalt
    const d = await boot({ dbx });                                                  // erst OHNE Cloud-Anmeldung starten
    await plantCache(d.page, backup(["LOKAL-1", "LOKAL-2"]), { dirty: false, baseRev: null });   // „sauber“, aber keine bekannte Dropbox-Version
    await reload(d.page);
    await d.page.evaluate((c) => localStorage.setItem("stundennachweis_sync_login", c), CRED);
    await reload(d.page);                                                           // jetzt mit Dropbox-Anmeldung
    check(await choiceOpen(d.page, 12000), "[" + label + "] Rückfrage „Zwei verschiedene Stände“ erscheint statt still zu überschreiben");
    check(/Zwei verschiedene Stände/.test(await choiceText(d.page)), "[" + label + "] Titel stimmt");
    await clickChoice(d.page, label);
    await verify(d, dbx);
    await d.ctx.close();
  }
  // gleicher oder größerer Cloud-Stand: nichts geht verloren → keine Rückfrage
  for (const [label, remote, expectNote] of [["gleicher Stand", backup(["GLEICH-1"]), "GLEICH-1"], ["Cloud hat alles und mehr", backup(["GLEICH-1", "EXTRA-2"]), "EXTRA-2"]]) {
    const dbx = makeDropbox();
    dbx.put(MAIN, JSON.stringify(remote));
    const d = await boot({ dbx });
    await plantCache(d.page, backup(["GLEICH-1"]), { dirty: false, baseRev: null });
    await reload(d.page);
    await d.page.evaluate((c) => localStorage.setItem("stundennachweis_sync_login", c), CRED);
    await reload(d.page);
    await sleep(2500);
    check((await choiceText(d.page)) === "" && !dbx.names().some((n) => /konflikt/.test(n)), "[" + label + "] keine Rückfrage, keine Konflikt-Kopie");
    check(await waitUntil(() => cacheHas(d.page, expectNote), 8000), "[" + label + "] Gerät hat danach den vollständigen Stand");
    await d.ctx.close();
  }
  // Zwei Geräte, bekannte Basis: ein anderes Gerät hat gespeichert → wird wie bisher still übernommen (kein Rückschritt im normalen Betrieb)
  {
    const dbx = makeDropbox();
    dbx.put(MAIN, JSON.stringify(backup(["V1-ALT"])));
    const d = await boot({ creds: true, dbx });
    check(await waitUntil(() => cacheHas(d.page, "V1-ALT"), 10000), "[zwei Geräte] leeres Gerät übernimmt den Cloud-Stand ohne Rückfrage");
    await sleep(600);
    dbx.put(MAIN, JSON.stringify(backup(["V2-NEU"])));                              // anderes Gerät hat gespeichert
    await openMenu(d.page); await openCategory(d.page, "daten");
    await d.page.click('#menu-drawer-body [data-action="syncNowAction"]');
    check(await waitUntil(() => cacheHas(d.page, "V2-NEU"), 10000), "[zwei Geräte] neuer Stand vom anderen Gerät wird still übernommen");
    check((await choiceText(d.page)) === "", "[zwei Geräte] ohne Rückfrage");
    await d.ctx.close();
  }
});

section("6) Frisch bei Dropbox angemeldet (z. B. neue Dropbox-App): alte Versionsmerkmale gelten nicht mehr", async () => {
  const dbx = makeDropbox();
  dbx.put(MAIN, JSON.stringify(backup(["CLOUD-9"])));
  const d = await boot({ dbx });
  // Gerät mit „sauberem“ Stand, der sich auf den ALTEN Dropbox-Ordner bezieht (Version „altealte“ gibt es im neuen Ordner nicht)
  await plantCache(d.page, backup(["LOKAL-9"]), { dirty: false, baseRev: "altealtealte" });
  // Rückkehr von der Dropbox-Anmeldeseite (?code=…): die App tauscht den Code gegen Schlüssel und gleicht sofort ab
  await d.page.evaluate((u) => { localStorage.setItem("stundennachweis_dbx_verifier", "testverifier"); localStorage.setItem("stundennachweis_dbx_verifier_uri", u); }, URL0);
  await d.page.goto(URL0 + "?code=testcode", { waitUntil: "load" });
  await ready(d.page);
  check(await choiceOpen(d.page, 12000), "nach der frischen Anmeldung wird gefragt, statt den Cloud-Stand still überzubügeln");
  await clickChoice(d.page, "Später entscheiden");
  check(await cacheHas(d.page, "LOKAL-9"), "Einträge auf dem Gerät bleiben erhalten");
  check(!!(await lsGet(d.page, "stundennachweis_sync_login")), "Dropbox-Anmeldung ist gespeichert");
  await d.ctx.close();
});

section("7) Abmelden: Warnung, solange Einträge nicht in der Cloud sind", async () => {
  const dbx = makeDropbox(); dbx.offline = true;                                   // Dropbox nicht erreichbar → Einträge bleiben „nicht in der Cloud“
  const d = await boot({ creds: true, dbx });
  await importVia(d.page, backup(["CHARLIE-1", "CHARLIE-2", "CHARLIE-3"]));
  await waitToast(d.page, /Daten geladen/); await sleep(1500);
  await menuClick(d.page, "logoutSync");
  check(await choiceOpen(d.page, 5000), "Warnung erscheint");
  const t = await choiceText(d.page);
  check(/nicht in der Cloud/i.test(t) && /3/.test(t) && /Sicherungsdatei/.test(t), "Text: 3 Tage nicht in der Cloud, Sicherungsdatei empfohlen");
  await clickChoice(d.page, "Abbrechen");
  check(!!(await lsGet(d.page, "stundennachweis_sync_login")) && (await cacheHas(d.page, "CHARLIE-2")), "„Abbrechen“: noch angemeldet, Einträge unverändert");
  // Sicherungsdatei laden
  await menuClick(d.page, "logoutSync");
  await choiceOpen(d.page, 5000);
  const dl = d.page.waitForEvent("download", { timeout: 8000 });
  await clickChoice(d.page, "Sicherungsdatei laden");
  const file = await dl;
  const tmp = path.join(process.env.TMPDIR || "/tmp", "backup-test-" + Date.now() + ".json");
  await file.saveAs(tmp);
  const saved = JSON.parse(fs.readFileSync(tmp, "utf8")); fs.unlinkSync(tmp);
  check(Object.values(saved.entries || {}).filter((e) => e && e.note).length === 3 && JSON.stringify(saved).includes("CHARLIE-3"), "heruntergeladene Datei enthält alle 3 Tage");
  check(!!(await lsGet(d.page, "stundennachweis_sync_login")), "nach dem Herunterladen noch angemeldet");
  // Die Datei ersetzt die Cloud NICHT: beim nächsten Abmelden steht weiterhin „NICHT in der Cloud“ (früher wurde der Stand fälschlich als gesichert markiert)
  await sleep(700);
  await menuClick(d.page, "logoutSync");
  await sleep(900);
  check(/NICHT in der Cloud/.test(await confirmText(d.page)), "Datei-Sicherung vorhanden → normale Rückfrage, die weiterhin sagt: „NICHT in der Cloud“");
  await d.page.click("#confirm-cancel").catch(() => {});
  await sleep(500);
  await d.ctx.close();

  const dbx2 = makeDropbox(); dbx2.offline = true;
  const e = await boot({ creds: true, dbx: dbx2 });
  await importVia(e.page, backup(["DELTA-1", "DELTA-2"]));
  await waitToast(e.page, /Daten geladen/); await sleep(1500);
  await menuClick(e.page, "logoutSync");
  await choiceOpen(e.page, 5000);
  await clickChoice(e.page, "Trotzdem abmelden");
  check(await waitUntil(async () => !(await lsGet(e.page, "stundennachweis_sync_login")), 6000), "„Trotzdem abmelden“: Anmeldung vergessen");
  check(await waitUntil(async () => !(await cacheHas(e.page, "DELTA-1")), 6000), "und der Zwischenspeicher dieses Geräts ist geleert (wie bisher gewollt)");
  await e.ctx.close();
  // Nichts zu verlieren: keine Warnung
  const dbx3 = makeDropbox();
  dbx3.put(MAIN, JSON.stringify(backup(["ECHO-1"])));
  const f = await boot({ creds: true, dbx: dbx3 });
  await waitUntil(() => cacheHas(f.page, "ECHO-1"), 10000); await sleep(1500);
  await menuClick(f.page, "logoutSync");
  await sleep(900);
  check((await choiceText(f.page)) === "" && /Wirklich abmelden/.test(await confirmText(f.page)), "Stand liegt in der Cloud: nur die einfache Rückfrage, keine Warnung");
  await f.ctx.close();
});

/* ============================================================================================================ */
for (const [name, fn] of sections) {
  if (only && !name.toLowerCase().includes(only.toLowerCase())) continue;
  console.log("\n" + name);
  try { await fn(); } catch (e) { check(false, "ABBRUCH im Abschnitt „" + name + "“: " + (e && e.message)); console.log(e && e.stack ? e.stack.split("\n").slice(0, 5).join("\n") : e); }
}
await browser.close();
srv.close();
process.exit(summary("Browser-Test Sicherung") ? 1 : 0);
