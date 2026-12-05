// Gemeinsame Hilfen für die Browser-Tests der App-Seite (Konten, Testzeit, PRO, PayPal, Codes)
import { chromium, ORIGIN, newContext, makeAdminCtx, signupLogin, post, get, dev, watch, check, summary, sleep, lastToken, PW } from "./lib.mjs";
import fs from "node:fs";
export { chromium, ORIGIN, newContext, makeAdminCtx, signupLogin, post, get, dev, watch, check, summary, sleep, lastToken, PW };
export const OUT = process.env.SHOTS || ((process.env.TMPDIR || "/tmp") + "/stundennachweis-shots");
fs.mkdirSync(OUT, { recursive: true });

export const RUN = Date.now().toString(36);
export const mail = (name) => name + "-" + RUN + "@example.com";
export const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
export const DESKTOP = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 };

// Bekannte, harmlose Browser-Meldungen: abgemeldet liefert /api/me 401 (so ist es gewollt), fremde Dienste sind im Test nicht erreichbar.
export function relevantErrors(log) {
  return log.errors.filter((e) => !/status of 4(00|01|03|09|29)\b|401 \(Unauthorized\)|Failed to load resource: net::ERR_(NAME_NOT_RESOLVED|INTERNET_DISCONNECTED|CONNECTION_REFUSED|FAILED|TUNNEL)|fonts\.g(oogleapis|static)|ERR_BLOCKED_BY_CLIENT/.test(e));
}
export async function openPage(browser, opts, url) {
  const ctx = await newContext(browser, Object.assign({}, MOBILE, opts || {}));
  const page = await ctx.newPage();
  const log = watch(page);
  // fremde Adressen (Schriften, Karten, Dropbox …) gibt es im Test nicht: schnell und sauber abweisen statt auf Zeitüberschreitung zu warten
  await ctx.route((u) => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), (r) => r.abort("blockedbyclient"));
  await page.goto(ORIGIN + (url || "/"), { waitUntil: "load" });
  await waitBoot(page);
  return { ctx, page, log };
}
export async function waitBoot(page) {
  await page.waitForFunction(() => window.__pfDebug && window.__pfDebug().platformUsable === true, null, { timeout: 15000 });
  await page.waitForFunction(() => !document.getElementById("splash-screen") || document.getElementById("splash-screen").classList.contains("hidden"), null, { timeout: 15000 }).catch(() => {});
  await sleep(250);
}
export const dbg = (page) => page.evaluate(() => (window.__pfDebug ? window.__pfDebug() : null));
export const sheetOpen = (page) => page.evaluate(() => { const o = document.getElementById("pf-overlay"); return !!o && o.classList.contains("open"); });
export const sheetText = (page) => page.evaluate(() => (document.getElementById("pf-sheet") || { innerText: "" }).innerText);
export async function waitSheet(page, re, ms) {
  await page.waitForFunction((src) => { const o = document.getElementById("pf-overlay"); return o && o.classList.contains("open") && new RegExp(src, "i").test(document.getElementById("pf-sheet").innerText); }, re.source, { timeout: ms || 8000 });
}
export async function closeSheet(page) { if (await sheetOpen(page)) { await page.click("#pf-close"); await sleep(450); } }
export async function openMenu(page) {
  const open = await page.evaluate(() => document.getElementById("menu-overlay").classList.contains("open"));
  if (!open) { await page.click("#hamburger-btn"); await page.waitForSelector("#menu-overlay.open"); }
  await sleep(200);
}
export async function closeMenu(page) { await page.click("#menu-close").catch(() => {}); await sleep(350); }
export async function openCategory(page, id) {
  const open = await page.evaluate((i) => { const c = document.querySelector('.menu-cat[data-cat="' + i + '"]'); return !!c && c.classList.contains("open"); }, id);
  if (!open) { await page.click('.menu-cat-head[data-cattoggle="' + id + '"]'); await sleep(450); }
}
export async function menuAction(page, action) { await page.click('#menu-drawer-body [data-action="' + action + '"]'); await sleep(450); }
export const overflowX = (page) => page.evaluate(() => { const s = document.getElementById("pf-sheet"); const b = document.getElementById("pf-body"); return { sheet: s ? s.scrollWidth - s.clientWidth : 0, body: b ? b.scrollWidth - b.clientWidth : 0, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });

// Konto über die Oberfläche anlegen: registrieren → Link aus der (Test-)Mail → bestätigen → anmelden
export async function uiRegister(page, email, pw, name) {
  pw = pw || PW;
  await page.click("#pf-pill"); await waitSheet(page, /Anmelden/);
  await page.click('[data-pf-tab="register"]'); await sleep(300);
  if (name) await page.fill('input[name="name"]', name);
  await page.fill('input[name="email"]', email); await page.fill('input[name="password"]', pw);
  await page.check('input[name="terms"]');
  await page.click('form[data-pf-form="register"] button[type=submit]');
  await waitSheet(page, /Fast geschafft/);
}
export async function uiVerifyViaLink(page, email) {
  const token = await lastToken(email, "verify");
  await page.goto(ORIGIN + "/?verify=" + encodeURIComponent(token), { waitUntil: "load" });
  await waitBoot(page);
  await waitSheet(page, /E-Mail bestätigt/);
  return token;
}
export async function uiLogin(page, email, pw) {
  pw = pw || PW;
  if (!(await sheetOpen(page)) || !/Anmelden/.test(await sheetText(page))) { await page.click("#pf-pill"); await waitSheet(page, /Anmelden/); }
  const onLoginTab = await page.locator('form[data-pf-form="login"]').count();
  if (!onLoginTab) { await page.click('[data-pf-tab="login"]'); await sleep(300); }
  await page.fill('input[name="email"]', email); await page.fill('input[name="password"]', pw);
  await page.click('form[data-pf-form="login"] button[type=submit]');
  await page.waitForFunction(() => window.__pfDebug().user !== null, null, { timeout: 10000 });
  await sleep(900);
}

// ---- zusätzliche Hilfen (Zeit-Manipulation, Kontexte mit eigenen Routen, Testphase künstlich beenden) ----
export const DAY = 86400000, HOUR = 3600000;
// fremde Adressen abweisen (schnell und sauber); PayPal optional durch eine Test-Seite ersetzen
export async function routeExternal(ctx, opts) {
  opts = opts || {};
  await ctx.route((u) => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), (r) => {
    const u = new URL(r.request().url());
    if (opts.paypal && /(^|\.)paypal\.com$/.test(u.hostname)) return r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: "<!doctype html><title>PayPal (Test)</title><body>PayPal Test-Seite</body>" });
    return r.abort("blockedbyclient");
  });
}
// Gerät mit „verstellter“ Uhr: überschreibt Date (nicht performance.now) – wie wenn jemand die Uhrzeit am Telefon ändert
export function clockScript(off0) {
  return "(() => { const R = Date; let off = Number(" + JSON.stringify(off0 || 0) + ");" +
    "try { const s = sessionStorage.getItem('__off'); if (s !== null && isFinite(Number(s))) off = Number(s); } catch (e) {}" +
    "function F(...a) { if (!new.target) return new R(R.now() + off).toString(); return a.length ? new R(...a) : new R(R.now() + off); }" +
    "F.prototype = R.prototype; F.now = () => R.now() + off; F.UTC = R.UTC; F.parse = R.parse; window.Date = F;" +
    "window.__setOff = (ms) => { off = ms; try { sessionStorage.setItem('__off', String(ms)); } catch (e) {} }; window.__getOff = () => off; })();";
}
export async function newDevice(browser, opts, route) {
  const ctx = await newContext(browser, Object.assign({}, MOBILE, (opts && opts.ctx) || {}));
  await routeExternal(ctx, route);
  if (opts && opts.clock !== undefined) await ctx.addInitScript(clockScript(opts.clock));
  return ctx;
}
export async function openIn(ctx, url) {
  const page = await ctx.newPage();
  const log = watch(page);
  await page.goto(ORIGIN + (url || "/"), { waitUntil: "load" });
  await waitBoot(page);
  return { page, log };
}
// Testphase eines Nutzers künstlich beenden (nur dieser Nutzer; die Serveruhr bleibt unberührt)
export async function expireTrial(emailNorm) {
  await dev("exec", { sql: "update users set trial_started_at=?, trial_ends_at=? where email_norm=?", args: [Date.now() - 9 * DAY, Date.now() - 2 * DAY, emailNorm] });
}
export async function userRow(emailNorm) {
  const r = await dev("sql?q=" + encodeURIComponent("select * from users where email_norm='" + String(emailNorm).replace(/'/g, "''") + "'"), undefined, "GET");
  return r[0] || null;
}
export async function sqlOne(q) { const r = await dev("sql?q=" + encodeURIComponent(q), undefined, "GET"); return r[0] || null; }
export async function triggerRefresh(page) { await page.evaluate(() => { window.dispatchEvent(new Event("online")); }); await sleep(900); }
export async function triggerTick(page) { await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); }); await sleep(400); }

// ---- weitere Hilfen: Admin (einmal je Serverstart), lokale Arbeitsdaten, Anmeldung mit Zwei-Faktor ----
import path from "node:path";
const ADMIN_FILE = path.join(OUT, ".admin-secret.json");
// nächster noch nicht verwendeter Zwei-Faktor-Code (der Server lässt jeden Zeitschritt nur einmal zu); liest den letzten benutzten Schritt aus der Datenbank
export async function nextTotp(secret, emailNorm) {
  for (;;) {
    const now = (await dev("ping")).now;
    if (now % 30000 > 28500) { await sleep(1800); continue; }
    const step = Math.floor(now / 30000);
    const row = await sqlOne("select totp_last_step as s from users where email_norm='" + String(emailNorm).replace(/'/g, "''") + "'");
    const last = row ? Number(row.s) || 0 : 0;
    const pick = Math.max(last + 1, step - 1);
    if (pick > step + 1) { await sleep(30000 - (now % 30000) + 400); continue; }
    return (await dev("totp", { secret, offset: pick - step })).code;
  }
}
export async function getAdminCtx(browser, email) {
  email = email || "boss@example.com";
  let saved = null; try { saved = JSON.parse(fs.readFileSync(ADMIN_FILE, "utf8")); } catch (e) { saved = null; }
  const ctx = await newContext(browser);
  await fetch(ORIGIN + "/api/config").catch(() => {});        // legt bei einem frisch gestarteten Test-Server zuerst die Datenbank-Tabellen an
  await dev("exec", { sql: "delete from rate_limits" });      // viele Testläufe hintereinander: die Anmelde-Begrenzung des Servers nicht mit den Tests verwechseln
  if (saved && saved.email === email) {
    const code = await nextTotp(saved.secret, email);
    const l = await post(ctx, "/api/auth/login", { email, password: PW, totp: code });
    if (l.status === 200) { ctx.totpSecret = saved.secret; return ctx; }
    console.log("  (Admin-Anmeldung fehlgeschlagen: " + l.status + " " + JSON.stringify(l.json) + ")");
  }
  const mine = await sqlOne("select id from users where email_norm='" + email + "'");
  if (mine) throw new Error("Der Admin " + email + " existiert schon, das gespeicherte Geheimnis passt aber nicht – bitte den Dev-Server neu starten.");
  await signupLogin(ctx, email);
  const s = await post(ctx, "/api/me/totp/setup");
  const code = (await dev("totp", { secret: s.json.secret })).code;
  const en = await post(ctx, "/api/me/totp/enable", { code });
  if (en.status !== 200) throw new Error("2FA " + JSON.stringify(en.json));
  ctx.totpSecret = s.json.secret;
  fs.writeFileSync(ADMIN_FILE, JSON.stringify({ email, secret: s.json.secret }));
  return ctx;
}
export const BACKUP_NOTE = (n) => ({ entries: { "2026-12-01": { blocks: [{ start: "07:00", end: "15:00" }], category: "Montage", site: "Testbaustelle", note: n, photos: [], route: [] } }, savedAt: new Date().toISOString() });
// Arbeitsdaten dieses Geräts anlegen: direkt in den lokalen Zwischenspeicher der App (IndexedDB), danach neu laden
export async function plantLocalWork(page, note) {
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
  }, BACKUP_NOTE(note));
  await page.reload({ waitUntil: "load" }); await waitBoot(page); await sleep(700);
}
export const hasNote = (page, note) => page.evaluate((n) => document.body.innerText.includes(n) || document.body.innerHTML.includes(n), note);
export const idbHasNote = (page, note) => page.evaluate(async (n) => {
  try {
    return await new Promise((resolve) => {
      const rq = indexedDB.open("stundennachweis-cache", 1);
      rq.onupgradeneeded = () => { try { rq.result.createObjectStore("kv"); } catch (e) { /* neu angelegt */ } };
      rq.onsuccess = () => { const db = rq.result; const g = db.transaction("kv", "readonly").objectStore("kv").get("state"); g.onsuccess = () => { db.close(); resolve(!!(g.result && String(g.result.json).includes(n))); }; g.onerror = () => { db.close(); resolve(false); }; };
      rq.onerror = () => resolve(false);
    });
  } catch (e) { return false; }
}, note);
export async function uiLoginTotp(page, email, pw, secret, offset) {
  pw = pw || PW;
  if (!(await sheetOpen(page)) || !/Anmelden/.test(await sheetText(page))) { await page.click("#pf-pill"); await waitSheet(page, /Anmelden/); }
  if (!(await page.locator('form[data-pf-form="login"]').count())) { await page.click('[data-pf-tab="login"]'); await sleep(300); }
  await page.fill('input[name="email"]', email); await page.fill('input[name="password"]', pw);
  await page.click('form[data-pf-form="login"] button[type=submit]'); await sleep(900);
  if (await page.locator('[data-pf-totp]:not([hidden])').count()) {
    const code = (await dev("totp", { secret, offset: offset || 0 })).code;
    await page.fill('input[name="totp"]', code);
    await page.click('form[data-pf-form="login"] button[type=submit]');
  }
  await page.waitForFunction(() => window.__pfDebug().user !== null, null, { timeout: 10000 });
  await sleep(900);
}
