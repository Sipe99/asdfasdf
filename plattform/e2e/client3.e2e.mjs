// Browser-Tests, Teil 3: Kontowechsel am Gerät, Admin im Menü, App ohne Plattform-Server, Offline-Start/Service Worker, KI über die Plattform.
// Aufruf: node --no-warnings e2e/client3.e2e.mjs ["Abschnitt"]      (Abschnitt „KI …“ braucht einen Dev-Server mit FAKE_AI=1: ORIGIN=http://localhost:8788)
import * as L from "./client.lib.mjs";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
const { chromium, ORIGIN, check, summary, sleep, dev, post, get, PW, OUT, MOBILE, DESKTOP, dbg, sheetOpen, sheetText, waitSheet, closeSheet, openMenu, closeMenu, openCategory, menuAction,
  uiLogin, relevantErrors, plantLocalWork, hasNote, idbHasNote, BACKUP_NOTE, newContext, signupLogin, lastToken, watch, mail, RUN, DAY, HOUR, routeExternal, newDevice, openIn, expireTrial, userRow, sqlOne, getAdminCtx, nextTotp, waitBoot } = L;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, "../app");
const only = process.argv[2] || "";
const browser = await chromium.launch();
const sections = [];
const section = (name, fn) => sections.push([name, fn]);
const askClick = async (page, value) => { await page.waitForSelector('.pf-dialog-ov.open button[data-value="' + value + '"]', { timeout: 6000 }); await page.click('.pf-dialog-ov.open button[data-value="' + value + '"]'); await sleep(500); };
const openAiFromDash = async (page) => {
  await page.click("#dash-ai-fill-btn"); await sleep(900);
  if (await page.locator("#ai-text[readonly]").count()) { await page.click("#ai-mic"); await sleep(700); }      // Spracheingabe startet automatisch – zum Tippen beenden
};
const toastText = (page) => page.evaluate(() => (document.getElementById("toast") || { textContent: "" }).textContent || "");
const msgText = async (page) => (await page.locator("#pf-body [data-pf-msg]").first().innerText()).trim();
const catTitles = (page) => page.$$eval("#menu-drawer-body .menu-cat-title", (els) => els.map((e) => e.textContent.trim()));


// ---- kleine Hilfs-Server für die Tests ohne Plattform bzw. mit abschaltbarer Verbindung ----
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8" };
function staticServer(dir, port, mode) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, "http://x"); let p = decodeURIComponent(u.pathname); if (p.endsWith("/")) p += "index.html";
      const f = path.join(dir, p);
      if (f.startsWith(dir) && fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); res.end(fs.readFileSync(f)); return; }
      if (mode === "spa") { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(fs.readFileSync(path.join(dir, "index.html"))); return; }
      res.writeHead(404, { "content-type": "text/html; charset=utf-8" }); res.end("<h1>404 Not Found</h1>");
    }).listen(port, () => resolve(srv));
  });
}
// Weiterleitung auf den Dev-Server; kann „abgeschaltet“ werden (= kein Internet) und die Startseite leicht verändern (= neue App-Version)
function startProxy(port, targetPort, state) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const headers = Object.assign({}, req.headers, { host: "localhost:" + targetPort });
      if (headers.origin) headers.origin = "http://localhost:" + targetPort;
      if (headers.referer) headers.referer = String(headers.referer).replace(":" + port, ":" + targetPort);
      delete headers["accept-encoding"];
      const up = http.request({ host: "localhost", port: targetPort, path: req.url, method: req.method, headers }, (ur) => {
        const ct = String(ur.headers["content-type"] || "");
        const pth = req.url.split("?")[0];
        if (state && state.title && ct.includes("text/html") && (pth === "/" || pth === "/index.html")) {
          const ch = []; ur.on("data", (c) => ch.push(c)); ur.on("end", () => {
            const body = Buffer.from(Buffer.concat(ch).toString("utf8").replace("<title>Stundennachweis – Prototyp</title>", "<title>" + state.title + "</title>"), "utf8");
            const h = Object.assign({}, ur.headers); delete h["content-length"]; delete h["etag"]; h["content-length"] = String(body.length);
            res.writeHead(ur.statusCode, h); res.end(body);
          });
          return;
        }
        res.writeHead(ur.statusCode, ur.headers); ur.pipe(res);
      });
      up.on("error", () => { try { res.writeHead(502); res.end("proxy"); } catch (e) { /* weg */ } });
      req.pipe(up);
    }).listen(port, () => resolve(srv));
  });
}
const stopServer = (srv) => new Promise((resolve) => { try { srv.closeAllConnections && srv.closeAllConnections(); srv.close(() => resolve()); setTimeout(resolve, 1500); } catch (e) { resolve(); } });

/* ============================================================================================================ */
section("Kontowechsel am Gerät", async () => {
  const eA = mail("wa"), eB = mail("wb"), NOTE_A = "NOTIZ-A-" + RUN, NOTE_A2 = "NOTIZ-A2-" + RUN, NOTE_A3 = "NOTIZ-A3-" + RUN;
  for (const e of [eA, eB]) { const c = await newDevice(browser, {}); await signupLogin(c, e); await c.close(); }
  const idA = (await sqlOne("select id from users where email_norm='" + eA.toLowerCase() + "'")).id, idB = (await sqlOne("select id from users where email_norm='" + eB.toLowerCase() + "'")).id;
  const dv = await newDevice(browser, {});
  const { page, log } = await openIn(dv, "/");
  const ownerOf = () => page.evaluate(() => localStorage.getItem("sn_pf_owner"));
  const lsHas = (n) => page.evaluate((x) => { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (String(localStorage.getItem(k)).includes(x)) return true; } return false; }, n);
  const logoutKeep = async () => { await closeSheet(page); await openMenu(page); await openCategory(page, "konto"); await menuAction(page, "pfLogout"); await askClick(page, "keep"); await sleep(700); };
  const loginExpectDialog = async (e) => {
    await page.click("#pf-pill"); await waitSheet(page, /Anmelden/);
    await page.fill('input[name="email"]', e); await page.fill('input[name="password"]', PW);
    await page.click('form[data-pf-form="login"] button[type=submit]');
    await page.waitForSelector(".pf-dialog-ov.open", { timeout: 8000 }); await sleep(400);
  };

  await uiLogin(page, eA); await closeSheet(page);
  check((await ownerOf()) === idA, "erste Anmeldung: das Gerät gehört jetzt zum Konto von A");
  await plantLocalWork(page, NOTE_A);
  check(await idbHasNote(page, NOTE_A), "Arbeitsdaten von A liegen im lokalen Speicher dieses Geräts");
  await logoutKeep();
  check((await dbg(page)).user === null && (await idbHasNote(page, NOTE_A)), "Abmelden (normal): A ist abgemeldet, die Daten bleiben auf dem Gerät");

  // B meldet sich am selben Gerät an → Rückfrage; „Abbrechen“
  await loginExpectDialog(eB);
  const dlgText = await page.locator(".pf-dialog-ov.open").innerText();
  check(/Daten eines anderen Kontos/.test(dlgText), "B meldet sich an: Rückfrage „Daten eines anderen Kontos“");
  const vals = await page.$$eval(".pf-dialog-ov.open button[data-value]", (b) => b.map((x) => x.dataset.value));
  check(["backup", "wipe", "cancel"].every((v) => vals.includes(v)), "drei Wege: Sicherung laden + entfernen / ohne Sicherung entfernen / abbrechen");
  await page.screenshot({ path: OUT + "/g01-kontowechsel.png" });
  await askClick(page, "cancel"); await sleep(900);
  check((await dbg(page)).user === null && (await get(dv, "/api/me")).status === 401, "Abbrechen: B wird wieder abgemeldet (kein Zugang zu A-Daten)");
  check((await idbHasNote(page, NOTE_A)) && (await ownerOf()) === idA, "… die Daten von A sind unverändert, das Gerät gehört weiter A");

  // B meldet sich an → „Sicherung laden, dann entfernen“
  await closeSheet(page);
  await loginExpectDialog(eB);
  const dlp = page.waitForEvent("download", { timeout: 8000 }).catch(() => null);
  await askClick(page, "backup");
  const d1 = await dlp;
  check(!!d1 && d1.suggestedFilename() === "stundennachweis-daten.json", "Sicherung: Datei „stundennachweis-daten.json“ wird geladen");
  if (d1) check(fs.readFileSync(await d1.path(), "utf8").includes(NOTE_A), "… sie enthält die Daten von A (nichts geht verloren)");
  await page.waitForLoadState("load"); await waitBoot(page); await sleep(900);
  check((await dbg(page)).user === eB.toLowerCase() || (await dbg(page)).user === eB, "danach ist B angemeldet");
  check((await ownerOf()) === idB, "… das Gerät gehört jetzt zu B");
  check(!(await idbHasNote(page, NOTE_A)) && !(await hasNote(page, NOTE_A)) && !(await lsHas(NOTE_A)), "Daten von A sind vom Gerät entfernt (Speicher, Seite, Einstellungen)");
  await logoutKeep();

  // A meldet sich wieder an: B hat keine Daten hinterlassen → keine Rückfrage
  await page.click("#pf-pill"); await waitSheet(page, /Anmelden/);
  await page.fill('input[name="email"]', eA); await page.fill('input[name="password"]', PW);
  await page.click('form[data-pf-form="login"] button[type=submit]');
  await page.waitForFunction(() => window.__pfDebug().user !== null, null, { timeout: 8000 }); await sleep(900);
  check((await page.locator(".pf-dialog-ov.open").count()) === 0 && (await ownerOf()) === idA, "A meldet sich wieder an: keine Rückfrage, wenn nichts Fremdes auf dem Gerät liegt");
  await closeSheet(page);

  // „Ohne Sicherung entfernen“
  await plantLocalWork(page, NOTE_A2);
  await logoutKeep();
  await loginExpectDialog(eB);
  const dl2 = page.waitForEvent("download", { timeout: 2500 }).catch(() => null);
  await askClick(page, "wipe");
  check((await dl2) === null, "„Ohne Sicherung entfernen“: es wird keine Datei geladen");
  await page.waitForLoadState("load"); await waitBoot(page); await sleep(900);
  check(!(await idbHasNote(page, NOTE_A2)) && !(await lsHas(NOTE_A2)) && (await ownerOf()) === idB, "Daten von A entfernt, Gerät gehört B");
  await logoutKeep();

  // Abmelden und Daten von diesem Gerät entfernen (eigene Daten)
  await page.click("#pf-pill"); await waitSheet(page, /Anmelden/);
  await page.fill('input[name="email"]', eA); await page.fill('input[name="password"]', PW);
  await page.click('form[data-pf-form="login"] button[type=submit]');
  await page.waitForFunction(() => window.__pfDebug().user !== null, null, { timeout: 8000 }); await sleep(900); await closeSheet(page);
  await plantLocalWork(page, NOTE_A3);
  await openMenu(page); await openCategory(page, "konto"); await menuAction(page, "pfLogout"); await askClick(page, "wipe");
  await page.waitForSelector('.pf-dialog-ov.open button[data-value="wipe"]'); await sleep(300);
  check(/Wirklich entfernen/.test(await page.locator(".pf-dialog-ov.open").innerText()), "„Abmelden und Daten entfernen“ fragt noch einmal nach");
  await askClick(page, "cancel"); await sleep(500);
  check((await dbg(page)).user === eA.toLowerCase() && (await idbHasNote(page, NOTE_A3)), "zweite Rückfrage abbrechen: weiter angemeldet, Daten unverändert");
  await openMenu(page); await openCategory(page, "konto"); await menuAction(page, "pfLogout"); await askClick(page, "wipe");
  await page.waitForSelector('.pf-dialog-ov.open button[data-value="wipe"]'); await askClick(page, "wipe");
  await page.waitForLoadState("load"); await waitBoot(page); await sleep(900);
  check((await dbg(page)).user === null && !(await idbHasNote(page, NOTE_A3)) && !(await lsHas(NOTE_A3)) && (await ownerOf()) === null, "Abmelden + Daten entfernen: abgemeldet, Gerät ist leer, keine Zuordnung mehr");
  check(relevantErrors(log).length === 0, "keine Skript-Fehler im Browser" + (relevantErrors(log).length ? ": " + relevantErrors(log).join(" | ") : ""));
  await dv.close();
});

/* ============================================================================================================ */
section("Admin im Menü", async () => {
  const admin = await getAdminCtx(browser);
  await routeExternal(admin);
  const page = await admin.newPage(); const log = watch(page);
  await page.goto(ORIGIN + "/", { waitUntil: "load" }); await waitBoot(page); await sleep(900);
  const d = await dbg(page);
  check(d.role === "admin" && d.user === "boss@example.com" && d.pro === true, "Admin ist angemeldet (Rolle admin, PRO aktiv)");
  check(await sheetOpen(page) && /Willkommen bei PRO/.test(await sheetText(page)), "beim ersten Besuch auf diesem Gerät: Willkommens-Fenster");
  await closeSheet(page);
  await openMenu(page);
  const cats = await catTitles(page);
  check(cats[0] === "Konto & PRO" && cats.includes("App-Update / GitHub"), "Admin sieht zusätzlich den Bereich „App-Update / GitHub“ (Veröffentlichen)");
  await openCategory(page, "konto");
  const kt = await page.locator('.menu-cat[data-cat="konto"] .menu-cat-inner').innerText();
  check(/Admin-Bereich/.test(kt) && /boss@example.com/.test(kt), "Konto-Menü enthält „Admin-Bereich“");
  await page.screenshot({ path: OUT + "/h01-admin-menu.png" });
  // Konto-Seite
  await closeMenu(page);
  await openMenu(page); await openCategory(page, "konto"); await menuAction(page, "pfAccount"); await waitSheet(page, /Administration/);
  check(/Admin-Bereich öffnen/.test(await sheetText(page)) && /Admin/.test(await sheetText(page)), "Konto-Seite: Karte „Administration“ mit „Admin-Bereich öffnen“");
  await closeSheet(page);
  // Admin-Bereich öffnen (Sitzung ist frisch: kein erneuter Code nötig)
  await openMenu(page); await openCategory(page, "konto"); await menuAction(page, "pfAdmin");
  await page.waitForURL(/\/admin/, { timeout: 8000 }); await page.waitForLoadState("load"); await sleep(1200);
  check(/\/admin\/?$/.test(page.url()), "Klick auf „Admin-Bereich“ öffnet /admin (" + page.url() + ")");
  const body = await page.evaluate(() => document.body.innerText);
  check(/Dashboard|Nutzer|Lizenzen/.test(body), "Admin-Oberfläche ist geladen (Dashboard, Nutzer, Lizenzen …)");
  await page.screenshot({ path: OUT + "/h02-admin-page.png" });

  // Sicherheitscode nach 12 Stunden erneut verlangen (Serveruhr vorgestellt)
  let ok = false;
  try {
    await page.goto(ORIGIN + "/", { waitUntil: "load" }); await waitBoot(page); await sleep(700); await closeSheet(page);
    await dev("clock", { advance: 13 * HOUR });
    await openMenu(page); await openCategory(page, "konto"); await menuAction(page, "pfAdmin");
    await waitSheet(page, /Sicherheitscode/, 8000);
    check(/alle 12 Stunden/.test(await sheetText(page)), "nach 13 Stunden: Admin-Bereich verlangt einen neuen Sicherheitscode (alle 12 Stunden)");
    await page.screenshot({ path: OUT + "/h03-admin-mfa.png" });
    await page.fill('form[data-pf-form="mfa"] input[name="code"]', "000000"); await page.click('form[data-pf-form="mfa"] button[type=submit]'); await sleep(900);
    check(/stimmt nicht|verwendet/i.test(await msgText(page)) && !/\/admin/.test(page.url()), "falscher Code: abgelehnt, kein Zugang („" + (await msgText(page)) + "“)");
    const code = await nextTotp(admin.totpSecret, "boss@example.com");
    await page.fill('form[data-pf-form="mfa"] input[name="code"]', code); await page.click('form[data-pf-form="mfa"] button[type=submit]');
    await page.waitForURL(/\/admin/, { timeout: 8000 }); await page.waitForLoadState("load"); await sleep(900);
    ok = /\/admin\/?$/.test(page.url());
    check(ok, "richtiger Code: Admin-Bereich öffnet sich");
  } finally {
    await dev("clock", { real: true });
    await dev("exec", { sql: "update users set totp_last_step=0 where email_norm='boss@example.com'" });   // der Test hat die Uhr verstellt: Zeitschritt zurücksetzen, damit spätere Anmeldungen gehen
  }
  check(relevantErrors(log).length === 0, "keine Skript-Fehler im Browser" + (relevantErrors(log).length ? ": " + relevantErrors(log).join(" | ") : ""));

  // normaler Nutzer: kein Zugang zum Admin-Bereich
  const u = await newDevice(browser, {}); await signupLogin(u, mail("norm"));
  const r = await u.request.get(ORIGIN + "/admin", { maxRedirects: 0 });
  check(r.status() === 403 || r.status() === 404 || r.status() === 401, "normaler Nutzer: /admin liefert keinen Zugang (" + r.status() + ")");
  const { page: up } = await openIn(u, "/"); await sleep(1100); await closeSheet(up);
  await openMenu(up); const uc = await catTitles(up);
  check(!uc.includes("App-Update / GitHub"), "normaler Nutzer: kein Bereich „App-Update / GitHub“");
  await openCategory(up, "konto");
  const upKonto = await up.locator('.menu-cat[data-cat="konto"] .menu-cat-inner').innerText();
  check(!/Admin-Bereich/.test(upKonto), "normaler Nutzer: kein Eintrag „Admin-Bereich“ im Konto-Menü");
  check(/Entwickler-Modus[\s\S]*Abmelden/.test(upKonto), "normaler Nutzer (Testumgebung): „Entwickler-Modus“ steht im Konto-Menü vor „Abmelden“");
  await u.close(); await admin.close();
});

/* ============================================================================================================ */
section("Entwickler-Einstieg im Menü", async () => {
  // „Alles in einer App“: In der Testumgebung führt das Konto-Menü (auch ohne Anmeldung) zur Seite /entwickler; in der Produktion gibt es den Eintrag nicht.
  const a = await newDevice(browser, {});
  const { page, log } = await openIn(a, "/"); await sleep(1100); await closeSheet(page);
  await openMenu(page); await openCategory(page, "konto");
  const kt = await page.locator('.menu-cat[data-cat="konto"] .menu-cat-inner').innerText();
  check(/Entwickler-Modus/.test(kt) && /TEST/.test(kt) && /Anmelden/.test(kt), "Testumgebung, nicht angemeldet: Konto-Menü zeigt „Entwickler-Modus“ (Marke TEST) neben „Anmelden“");
  await page.screenshot({ path: OUT + "/h03-dev-menu.png" });
  await menuAction(page, "pfDev");
  await page.waitForURL(/\/entwickler\/?$/, { timeout: 8000 }); await page.waitForLoadState("load"); await sleep(500);
  check(/\/entwickler\/?$/.test(page.url()) && (await page.locator("#gate:not([hidden])").count()) === 1 && /Entwickler-Modus/.test(await page.title()), "Klick auf „Entwickler-Modus“ öffnet /entwickler mit der Anmeldung (" + page.url() + ")");
  await Promise.all([page.waitForURL((u) => new URL(u).pathname === "/", { timeout: 8000 }), page.getByText("App öffnen", { exact: true }).first().click()]);
  await page.waitForLoadState("load"); await waitBoot(page);
  check(new URL(page.url()).pathname === "/" && (await dbg(page)).user === null, "„App öffnen“ auf der Entwickler-Seite führt zurück in die App");
  check(relevantErrors(log).length === 0, "keine Skript-Fehler im Browser" + (relevantErrors(log).length ? ": " + relevantErrors(log).join(" | ") : ""));
  // Produktion: meldet der Server „production“, fehlt der Eintrag – auch wenn auf dem Gerät noch die gespeicherte Konfiguration der Testumgebung liegt
  const p2 = await a.newPage();
  await p2.route("**/api/config", async (route) => { const r = await route.fetch(); const j = await r.json(); j.environment = "production"; delete j.setup; await route.fulfill({ response: r, json: j }); });
  await p2.goto(ORIGIN + "/", { waitUntil: "load" }); await waitBoot(p2); await sleep(1100); await closeSheet(p2);
  await openMenu(p2); await openCategory(p2, "konto");
  const kp = await p2.locator('.menu-cat[data-cat="konto"] .menu-cat-inner').innerText();
  check(!/Entwickler-Modus/.test(kp) && /Anmelden/.test(kp), "Produktion (Server meldet environment = production): kein Eintrag „Entwickler-Modus“ im Konto-Menü");
  await a.close();
});

/* ============================================================================================================ */
section("Manipulierte Sicherungsdatei", async () => {
  // Szenario 12 (Dropbox-Dateien) und Manipulation über Skripte: Eine veränderte Cloud-/Sicherungsdatei oder veränderte Browser-Speicherwerte dürfen PRO nicht freischalten.
  // Dropbox, Google Drive, OneDrive und „Daten hochladen“ übernehmen Dateien alle über dieselbe App-Funktion (feste Feldliste, nur Arbeitsdaten) – hier wird der Weg „Daten hochladen“ benutzt.
  const email = mail("dbx"), NOTE = "DATEI-NOTIZ-" + RUN, FAR = Date.now() + 3650 * DAY;
  const ctx = await newDevice(browser, {});
  await signupLogin(ctx, email);
  await expireTrial(email.toLowerCase());
  const { page, log } = await openIn(ctx, "/");
  await sleep(1100); await closeSheet(page); await sleep(300); await closeSheet(page);
  const d0 = await dbg(page);
  check(d0.user === email.toLowerCase() && d0.pro === false && d0.mode === "expired", "Ausgangslage: Testphase vorbei, PRO gesperrt (Modus " + d0.mode + ")");
  const pfKeys = () => page.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith("sn_pf_")) o[k] = localStorage.getItem(k); } return o; });
  const lockedExport = async (action, what) => {
    await openMenu(page); await openCategory(page, "daten"); await menuAction(page, action);
    const open = await sheetOpen(page); await closeSheet(page); await closeMenu(page).catch(() => {});
    check(open, what);
  };
  const before = await pfKeys();
  check(Object.keys(before).length >= 3, "Plattform-Werte liegen im Gerätespeicher (" + Object.keys(before).join(", ") + ")");

  // 1) veränderte Datei mit eingeschleusten PRO-/Testphasen-/Rollen-Feldern
  const evil = Object.assign(BACKUP_NOTE(NOTE), {
    pro: true, isPro: true, plan: "lifetime", licenseType: "LIFETIME", role: "admin",
    entitlement: { pro: 1, src: "license", until: null, trial: { state: "active", endsAt: FAR } },
    ticket: "eyJ2IjoxfQ.AAAA", trialEndsAt: FAR, trialStartedAt: Date.now(), trial: { endsAt: FAR },
    sn_pf_me: JSON.stringify({ user: { id: "x", email: email, role: "admin" }, ticket: "eyJ2IjoxfQ.AAAA" }), sn_pf_owner: "fremd", sn_pf_clk: JSON.stringify({ off: -30 * DAY }),
    localStorage: { sn_pf_me: "{}", sn_pf_cfg: "{}" },
    appSettings: { pro: true, isPro: true, proUntil: FAR, plan: "lifetime", licenseType: "LIFETIME", trialEndsAt: FAR, role: "admin", ticket: "eyJ2IjoxfQ.AAAA", sn_pf_me: "{}", aiWorkerUrl: "https://boese.example/ki" },
  });
  await openMenu(page); await openCategory(page, "daten");
  const fc = page.waitForEvent("filechooser", { timeout: 8000 });
  await menuAction(page, "restoreBackup");
  await (await fc).setFiles({ name: "stundennachweis-aktuell.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(evil)) });
  await sleep(1300);
  check(/Daten geladen/.test(await toastText(page)), "die veränderte Datei wird wie eine normale geladen („Daten geladen“)");
  const d1 = await dbg(page);
  check(d1.pro === false && d1.mode === "expired" && d1.role !== "admin" && d1.user === email.toLowerCase(), "nach dem Laden: weiterhin ohne PRO (Modus " + d1.mode + "), keine Admin-Rolle, derselbe Nutzer");
  check(d1.aiOwnWorker === false, "die in der Datei eingeschleuste KI-Adresse wird mit Plattform-Konto nicht übernommen");
  const after = await pfKeys();
  check(after.sn_pf_owner === before.sn_pf_owner && !Object.values(after).some((v) => /fremd|eyJ2IjoxfQ\.AAAA/.test(String(v))), "Plattform-Werte im Gerätespeicher haben nichts aus der Datei übernommen");
  await lockedExport("exportExcel", "Excel-Export bleibt gesperrt (PRO-Seite erscheint)");
  await lockedExport("exportPdf", "PDF-Export bleibt gesperrt (PRO-Seite erscheint)");
  const me = await get(ctx, "/api/me");
  check(me.status === 200 && me.json.entitlement && me.json.entitlement.pro === false, "Server-Sicht unverändert: kein PRO (Testphase: " + JSON.stringify(me.json.entitlement && me.json.entitlement.trial && me.json.entitlement.trial.state) + ")");
  await openMenu(page); await openCategory(page, "konto");
  check(!/Admin-Bereich/.test(await page.locator('.menu-cat[data-cat="konto"] .menu-cat-inner').innerText()), "kein Admin-Eintrag im Menü");
  await closeMenu(page);

  // 2) Browser-Speicher von Hand verändert (Skript in der Konsole): gefälschtes Ticket – Prüfung am Server vorbei, also ohne Netz zum Server
  const real = await page.evaluate(() => JSON.parse(localStorage.getItem("sn_pf_me")));
  const forge = (mut) => { const parts = String(real.ticket).split("."); const payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); mut(payload); return Buffer.from(JSON.stringify(payload)).toString("base64url") + "." + parts[1]; };
  const offline = async (fn) => { await ctx.route("**/api/**", (r) => r.abort("internetdisconnected")); try { await fn(); } finally { await ctx.unroute("**/api/**"); } };
  const setMe = (obj) => page.evaluate((o) => localStorage.setItem("sn_pf_me", JSON.stringify(o)), obj);
  const reloadOffline = async () => { await page.reload({ waitUntil: "load" }); await waitBoot(page); await sleep(900); await closeSheet(page); };
  await offline(async () => {
    // a) Inhalt geändert (pro an, ewig), Signatur vom echten Ticket → Signatur passt nicht
    await setMe(Object.assign({}, real, { ticket: forge((p) => { p.pro = 1; p.src = "license"; p.until = null; p.exp = FAR; }) }));
    await reloadOffline();
    let d = await dbg(page);
    check(d.pro === false, "gefälschtes Ticket (Inhalt geändert, Signatur alt) ohne Netz: kein PRO (Grund: " + d.reason + ")");
    // b) Ticket eines anderen Nutzers (Kennung getauscht)
    await setMe(Object.assign({}, real, { ticket: forge((p) => { p.uid = "irgendwer"; }) }));
    await reloadOffline();
    d = await dbg(page);
    check(d.pro === false, "Ticket mit fremder Nutzerkennung ohne Netz: kein PRO (Grund: " + d.reason + ")");
    // c) frei erfundene Signatur
    await setMe(Object.assign({}, real, { ticket: String(real.ticket).split(".")[0] + "." + "A".repeat(86) }));
    await reloadOffline();
    d = await dbg(page);
    check(d.pro === false, "erfundene Signatur ohne Netz: kein PRO (Grund: " + d.reason + ")");
    // d) entitlement-Anzeige in me von Hand auf „PRO“ gesetzt, Ticket aber echt (Freies Ticket)
    await setMe(Object.assign({}, real, { entitlement: Object.assign({}, real.entitlement, { pro: true, proUntil: null }) }));
    await reloadOffline();
    d = await dbg(page);
    check(d.pro === false, "nur die Anzeige-Werte auf „PRO“ gesetzt, Ticket echt (Free): kein PRO (Grund: " + d.reason + ")");
  });
  // wieder mit Netz: der Server korrigiert alles von selbst
  await page.reload({ waitUntil: "load" }); await waitBoot(page); await sleep(1300); await closeSheet(page);
  const d2 = await dbg(page);
  check(d2.pro === false && d2.mode === "expired" && d2.user === email.toLowerCase(), "mit Netz: Server-Stand gilt wieder (Modus " + d2.mode + ")");
  const healed = await page.evaluate(() => JSON.parse(localStorage.getItem("sn_pf_me")));
  check(healed.ticket === real.ticket || /^[\w-]+\.[\w-]+$/.test(healed.ticket) && healed.entitlement && healed.entitlement.pro === false, "… und der Gerätespeicher ist wieder auf dem Stand des Servers");
  check(relevantErrors(log).filter((e) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED|Failed to fetch|Platform: Ticket/.test(e)).length === 0, "keine unerwarteten Skript-Fehler im Browser" + (relevantErrors(log).length ? " (gesehen: " + relevantErrors(log).slice(0, 3).join(" | ") + ")" : ""));
  await ctx.close();
});

/* ============================================================================================================ */
section("Ohne Plattform-Server", async () => {
  // Die App muss auf einem reinen Datei-Server (z. B. GitHub Pages) oder als lokale Datei so laufen wie Version 0.7: keine Konten, keine Sperren.
  const quiet = (log) => relevantErrors(log).filter((e) => !/status of 404|\/api\/config|Unexpected token|is not valid JSON|ERR_FILE_NOT_FOUND|Failed to fetch/.test(e));
  const variants = [
    { name: "Datei-Server (404 für /api/…)", url: "http://localhost:8790/", port: 8790, mode: "404" },
    { name: "Datei-Server mit Ersatzseite (jede Adresse liefert die App)", url: "http://localhost:8791/", port: 8791, mode: "spa" },
    { name: "lokale Datei (file://)", url: "file://" + path.join(APP, "index.html"), port: 0 }
  ];
  for (const v of variants) {
    const srv = v.port ? await staticServer(APP, v.port, v.mode) : null;
    const ctx = await newContext(browser, Object.assign({}, MOBILE));
    await ctx.route((u) => /^https?:$/.test(u.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), (r) => r.abort("blockedbyclient"));   // fremde Adressen (Schriften …) gibt es im Test nicht; file:// bleibt erlaubt
    const page = await ctx.newPage(); const log = watch(page);
    await page.goto(v.url, { waitUntil: "load" });
    await page.waitForFunction(() => typeof window.__pfDebug === "function", null, { timeout: 15000 });
    await sleep(2500);
    const d = await dbg(page);
    check(d.active === false && d.user === null, v.name + ": Plattform ist aus – App läuft wie Version 0.7");
    check((await page.locator("#pf-pill").count()) === 0 && (await page.locator("#pf-overlay.open").count()) === 0, v.name + ": keine Kopfzeilen-Pille, kein Konto-Fenster");
    await openMenu(page);
    const cats = await catTitles(page);
    check(!cats.includes("Konto & PRO") && cats.includes("App-Update / GitHub"), v.name + ": kein „Konto & PRO“, „App-Update / GitHub“ bleibt für alle sichtbar");
    await openCategory(page, "daten");
    check((await page.locator("#menu-drawer-body .pf-tag").count()) === 0, v.name + ": keine PRO-Marken im Menü");
    const dl = page.waitForEvent("download", { timeout: 6000 }).catch(() => null);
    await menuAction(page, "exportCsv");
    check(!!(await dl), v.name + ": CSV-Export funktioniert");
    await openMenu(page); await openCategory(page, "daten");
    const popup = page.waitForEvent("popup", { timeout: 6000 }).catch(() => null);
    await menuAction(page, "exportPdf");
    const pp = await popup; if (pp) await pp.close().catch(() => {});
    check(!(await sheetOpen(page)), v.name + ": PDF-Export ist nicht gesperrt (kein PRO-Hinweis)");
    // Gegenprobe zur Absicherung der KI-Adresse: ohne Plattform wird sie aus einer geladenen Datei übernommen – genau wie in Version 0.7
    await openMenu(page); await openCategory(page, "daten");
    const fcn = page.waitForEvent("filechooser", { timeout: 8000 });
    await menuAction(page, "restoreBackup");
    await (await fcn).setFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(Object.assign(BACKUP_NOTE("OHNE-PLATTFORM"), { appSettings: { aiWorkerUrl: "https://meine-ki.example/worker" } }))) });
    await sleep(1300);
    check((await dbg(page)).aiOwnWorker === true, v.name + ": ohne Plattform wandert die KI-Adresse weiter mit der Datei (wie Version 0.7)");
    check(await page.evaluate(() => /^data:/.test((document.querySelector("link[rel='manifest']") || { href: "data:" }).href)), v.name + ": eingebettetes Manifest/Symbole wie bisher");
    check((await page.title()) === "Stundennachweis – Prototyp", v.name + ": Seitentitel unverändert");
    check(quiet(log).length === 0, v.name + ": keine Skript-Fehler" + (quiet(log).length ? ": " + quiet(log).join(" | ") : ""));
    await page.screenshot({ path: OUT + "/i-" + (v.port || "file") + ".png" });
    await ctx.close(); if (srv) await stopServer(srv);
  }
});

/* ============================================================================================================ */
section("Offline-Start und Service Worker", async () => {
  const email = mail("off");
  const state = { title: null };
  let proxy = await startProxy(8789, Number(new URL(ORIGIN).port), state);
  const base = "http://localhost:8789";
  const ctx = await newDevice(browser, {});
  await signupLogin(ctx, email);                                   // Anmeldung läuft über den Dev-Server; Cookies gelten für „localhost“ und damit auch über den Weiterleiter
  const page = await ctx.newPage(); const log = watch(page);
  const bootAt = async (url) => { await page.goto(url, { waitUntil: "load" }); await waitBoot(page); await sleep(700); };
  await bootAt(base + "/");
  await sleep(900); await closeSheet(page);
  const d0 = await dbg(page);
  check(d0.mode === "trial" && d0.pro === true && d0.user === email.toLowerCase(), "über den Weiterleiter geladen: angemeldet, Testphase aktiv");
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
  const swInfo = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const keys = await caches.keys(); const out = {};
    for (const k of keys) { const c = await caches.open(k); out[k] = (await c.keys()).map((r) => new URL(r.url).pathname); }
    return { script: reg && reg.active && new URL(reg.active.scriptURL).pathname, scope: reg && new URL(reg.scope).pathname, caches: out, controlled: !!navigator.serviceWorker.controller };
  });
  check(swInfo.script === "/sw.js" && swInfo.scope === "/" && swInfo.controlled, "Service Worker /sw.js ist aktiv und steuert die Seite");
  const names = Object.keys(swInfo.caches);
  check(names.length === 1 && names[0] === "stundennachweis-shell-v2", "genau ein Zwischenspeicher „stundennachweis-shell-v2“ (alter Speicher der Version 0.7 wird entfernt)");
  const entries = swInfo.caches["stundennachweis-shell-v2"] || [];
  check(entries.includes("/index.html") && entries.includes("/manifest.webmanifest") && entries.some((e) => e.startsWith("/icons/")), "App-Hülle, Manifest und Symbole sind zwischengespeichert (" + entries.length + " Einträge)");
  // Konto, PRO, Zahlungen, Codes und Admin dürfen NIE im Zwischenspeicher landen
  await page.evaluate(() => fetch("/api/me").then((r) => r.text())); await page.evaluate(() => fetch("/api/config").then((r) => r.text())); await sleep(400);
  const after = await page.evaluate(async () => { const c = await caches.open("stundennachweis-shell-v2"); return (await c.keys()).map((r) => new URL(r.url).pathname); });
  check(!after.some((e) => e.startsWith("/api/") || e.startsWith("/admin")), "Schnittstelle (/api/…) und /admin werden nicht zwischengespeichert");
  // Alte Version aus dem Zwischenspeicher? Neue App-Version (Seitentitel geändert) muss online sofort erscheinen (Netz zuerst)
  state.title = "Stundennachweis – Neue Version";
  await page.reload({ waitUntil: "load" }); await waitBoot(page); await sleep(500);
  check((await page.title()) === "Stundennachweis – Neue Version", "online wird immer die neueste App-Version geladen (Netz zuerst, nicht der alte Zwischenspeicher)");
  await page.goto(base + "/legal/agb.html", { waitUntil: "load" }); await sleep(500);   // wird beim Besuch für den Offline-Fall abgelegt
  const legalTitle = await page.title();
  await bootAt(base + "/");

  // ---- Internet weg ----
  await stopServer(proxy); proxy = null;
  await page.reload({ waitUntil: "load" }).catch((e) => console.log("  (reload offline: " + e.message.split("\n")[0] + ")"));
  await page.waitForFunction(() => typeof window.__pfDebug === "function", null, { timeout: 15000 });
  await sleep(2500);
  check((await page.title()) === "Stundennachweis – Neue Version", "ohne Internet: App startet aus dem Zwischenspeicher (zuletzt geladene Version)");
  const d1 = await dbg(page);
  check(d1.active === true && d1.mode === "trial" && d1.pro === true && d1.user === email.toLowerCase(), "ohne Internet: Anmeldung und Testphase aus dem geprüften Ticket (Modus " + d1.mode + ")");
  check(/^PRO-Test/.test((await page.locator("#pf-pill").innerText()).trim()), "ohne Internet: Kopfzeile zeigt die Restzeit");
  const net = await page.evaluate(() => fetch("/api/me").then(() => "ok", () => "fehler"));
  check(net === "fehler", "ohne Internet: Server-Anfragen schlagen fehl, es kommt nichts aus dem Zwischenspeicher (/api/me → Fehler)");
  await openMenu(page); await openCategory(page, "daten");
  const popup = page.waitForEvent("popup", { timeout: 6000 }).catch(() => null);
  await menuAction(page, "exportPdf");
  const pp = await popup; if (pp) await pp.close().catch(() => {});
  check(!(await sheetOpen(page)), "ohne Internet: PRO-Funktion (PDF) läuft mit gültigem Ticket");
  await page.goto(base + "/legal/agb.html", { waitUntil: "load" }).catch(() => {});
  check((await page.title()) === legalTitle && legalTitle.length > 0, "ohne Internet: bereits besuchte Rechtstexte bleiben lesbar („" + legalTitle + "“)");
  const other = await page.goto(base + "/legal/impressum.html", { waitUntil: "load" }).then(() => "geladen", () => "Fehler");
  check(other === "Fehler", "ohne Internet: nie besuchte Seiten werden nicht vorgetäuscht (Browser-Fehler statt falscher Seite)");

  // ---- Internet wieder da ----
  proxy = await startProxy(8789, Number(new URL(ORIGIN).port), state);
  let ok = false;      // Chrome meldet beim ersten Aufruf direkt nach einer Fehlerseite manchmal „unterbrochen“ – ein zweiter Versuch (wie ein erneutes Tippen auf „Neu laden“) klappt
  for (let i = 0; i < 3 && !ok; i++) {
    try { await page.goto(base + "/", { waitUntil: "load" }); ok = true; }
    catch (e) { await sleep(1000); }
  }
  check(ok, "Internet wieder da: Seite lässt sich neu laden");
  await waitBoot(page); await sleep(900);
  const d2 = await dbg(page);
  check(d2.mode === "trial" && d2.pro === true && d2.trusted >= d1.trusted, "Internet wieder da: Konto wird neu geprüft, Testphase läuft weiter");
  check((await get(ctx, "/api/me")).status === 200, "… die Sitzung am Server ist weiter gültig");
  check(relevantErrors(log).filter((e) => !/ERR_FAILED|ERR_CONNECTION_REFUSED|Failed to fetch|net::/.test(e)).length === 0, "keine unerwarteten Skript-Fehler");
  await ctx.close(); if (proxy) await stopServer(proxy);
});

/* ============================================================================================================ */
section("Offline-Start unter einem Unterpfad (GitHub Pages)", async () => {
  // Die echte Seite (GitHub Pages) liegt unter /asdfasdf/ und hat keinen Plattform-Server. Dort muss die App – wie in Version 0.7 – auch ohne Internet starten (Baustelle!).
  // Nachbildung von GitHub Pages: Dateien gibt es nur unter /asdfasdf/, alles andere ist 404. Erst liegt die alte Version 0.7 (so ist das Handy heute), dann die neue 0.8 (das Update).
  const PREFIX = "/asdfasdf/", PORT = 8792, URL0 = "http://localhost:" + PORT + PREFIX;
  const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".webmanifest": "application/manifest+json", ".png": "image/png", ".ico": "image/x-icon", ".txt": "text/plain" };
  const st = { v: "0.7", miss: [] };
  const pick = (rel) => {
    if (rel === "" || rel === "index.html") return path.join(APP, st.v === "0.7" ? "index.v07.html" : "index.html");
    if (rel === "sw.js") return path.join(APP, st.v === "0.7" ? "sw.v07.js" : "sw.js");
    const f = path.join(APP, rel);
    return f.startsWith(APP + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null;
  };
  const start = () => new Promise((resolve) => {
    const s = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (p === PREFIX.slice(0, -1)) { res.writeHead(301, { location: PREFIX }); res.end(); return; }      // GitHub: /asdfasdf → /asdfasdf/
      const f = p.startsWith(PREFIX) ? pick(p.slice(PREFIX.length)) : null;
      if (!f) { st.miss.push(p); res.writeHead(404, { "content-type": "text/html; charset=utf-8" }); res.end("<h1>404 Not Found</h1>"); return; }
      res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-cache" }); res.end(fs.readFileSync(f));
    }).listen(PORT, () => resolve(s));
  });
  let srv = await start();
  const ctx = await newContext(browser, Object.assign({}, MOBILE));
  await ctx.route((u) => /^https?:$/.test(u.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), (r) => r.abort("blockedbyclient"));
  const page = await ctx.newPage(); const log = watch(page);
  const swState = () => page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const out = {}; for (const k of await caches.keys()) { const c = await caches.open(k); out[k] = (await c.keys()).map((r) => new URL(r.url).pathname).sort(); }
    return { scope: reg && new URL(reg.scope).pathname, script: reg && reg.active && new URL(reg.active.scriptURL).pathname, controlled: !!navigator.serviceWorker.controller, caches: out };
  });
  const booted = (ms) => page.waitForFunction(() => typeof window.__pfDebug === "function", null, { timeout: ms }).then(() => true, () => false);

  // ---- 1) Heute: Version 0.7 auf dem Handy ----
  await page.goto(URL0, { waitUntil: "load" });
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
  await sleep(800);
  await page.evaluate(() => localStorage.setItem("__e2e_marker", "ja"));
  const s0 = await swState();
  check(s0.script === PREFIX + "sw.js" && s0.scope === PREFIX && s0.controlled, "Ausgangslage: Service Worker der Version 0.7 liegt unter " + PREFIX + " und steuert die Seite");
  check(Object.keys(s0.caches).join() === "stundennachweis-cache-v1" && s0.caches["stundennachweis-cache-v1"].includes(PREFIX + "index.html"), "Ausgangslage: Version 0.7 hat die App unter " + PREFIX + "index.html zwischengespeichert");

  // ---- 2) Update: Version 0.8 wird auf dieselbe Adresse hochgeladen ----
  st.miss = []; st.v = "0.8";
  await page.reload({ waitUntil: "load" });
  await booted(15000);
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => {}));      // der Browser sucht von selbst nach einer neuen sw.js – hier sofort
  await page.waitForFunction(async () => (await caches.keys()).join() === "stundennachweis-shell-v2", null, { timeout: 15000 }).catch(() => {});     // neuer Service Worker hat übernommen und den alten Speicher entfernt
  await sleep(1800);                                                                                                  // Zeit zum Vorladen der App-Hülle
  const d1 = await dbg(page);
  check(!!d1 && d1.active === false && d1.user === null, "nach dem Update: Version 0.8 läuft ohne Plattform – wie 0.7 (keine Konten, keine Sperren)");
  const s1 = await swState();
  check(s1.script === PREFIX + "sw.js" && s1.scope === PREFIX && s1.controlled, "nach dem Update: Service Worker liegt weiter unter " + PREFIX + " und steuert die Seite");
  check(Object.keys(s1.caches).join() === "stundennachweis-shell-v2", "nach dem Update: nur noch der neue Zwischenspeicher (der alte von 0.7 ist weg; gefunden: " + Object.keys(s1.caches).join(", ") + ")");
  const e1 = s1.caches["stundennachweis-shell-v2"] || [];
  check(e1.includes(PREFIX + "index.html") && e1.includes(PREFIX + "manifest.webmanifest") && e1.some((e) => e.startsWith(PREFIX + "icons/")), "nach dem Update: App-Hülle, Manifest und Symbole liegen unter " + PREFIX + " im Zwischenspeicher (" + e1.length + " Einträge)");
  const stray = st.miss.filter((p) => p !== "/api/config" && p !== "/favicon.ico");
  check(stray.length === 0, "keine Anfragen an Adressen außerhalb von " + PREFIX + " (außer der Plattform-Abfrage /api/config)" + (stray.length ? ": " + [...new Set(stray)].slice(0, 5).join(", ") : ""));

  // ---- 3) Baustelle ohne Internet ----
  await stopServer(srv); srv = null;
  const offline = async (url) => {
    await page.goto(url, { waitUntil: "load" }).catch((e) => console.log("  (offline laden: " + e.message.split("\n")[0] + ")"));
    return booted(8000);
  };
  check(await offline(URL0), "ohne Internet: App startet unter " + PREFIX + " aus dem Zwischenspeicher");
  await sleep(1200);
  check((await page.evaluate(() => localStorage.getItem("__e2e_marker")).catch(() => null)) === "ja", "ohne Internet: die lokalen Daten sind unverändert da");
  check(await offline(URL0 + "index.html"), "ohne Internet: auch " + PREFIX + "index.html startet (Symbol auf dem Home-Bildschirm)");

  // ---- 4) Internet wieder da ----
  srv = await start();
  let ok = false;      // Chrome meldet direkt nach einer Fehlerseite manchmal „unterbrochen“ – ein zweiter Versuch (wie erneutes Tippen auf „Neu laden“) klappt
  for (let i = 0; i < 3 && !ok; i++) { try { await page.goto(URL0, { waitUntil: "load" }); ok = true; } catch (e) { await sleep(1000); } }
  check(ok && (await booted(15000)), "Internet wieder da: App lässt sich normal laden");
  check(relevantErrors(log).filter((e) => !/status of 404|\/api\/config|Unexpected token|is not valid JSON|ERR_FAILED|ERR_CONNECTION_REFUSED|Failed to fetch|net::/.test(e)).length === 0, "keine unerwarteten Skript-Fehler");
  await ctx.close(); await stopServer(srv);
});

/* ============================================================================================================ */
section("KI über die Plattform", async () => {
  const anon = await newContext(browser);
  const cfg = (await get(anon, "/api/config")).json;
  check(!!cfg && cfg.aiEnabled === true, "Server meldet: KI ist eingerichtet (Dev-Server mit FAKE_AI=1)");
  if (!cfg || !cfg.aiEnabled) { await anon.close(); return; }
  check((await post(anon, "/api/ai", { text: "Heute 7 bis 15 Uhr" })).status === 401, "ohne Anmeldung: KI abgelehnt (401)");
  const email = mail("ki");
  const ctx = await newDevice(browser, {}); await signupLogin(ctx, email);
  const { page, log } = await openIn(ctx, "/"); await sleep(1100); await closeSheet(page);
  const calls = async () => (await dev("ai/calls", undefined, "GET")).length;
  const usage = async () => { const r = await sqlOne("select count from ai_usage where user_id=(select id from users where email_norm='" + email.toLowerCase() + "')"); return r ? Number(r.count) : 0; };

  const t = await post(ctx, "/api/ai", { test: true });
  check(t.status === 200 && t.json.provider === "cloudflare" && t.json.ready === true, "PRO-Nutzer: Verbindungstest der KI antwortet (Anbieter " + (t.json && t.json.provider) + ")");

  // Menü „KI-Kopplung“
  await openMenu(page); await openCategory(page, "ki");
  check(/In PRO enthalten/.test(await page.locator('.menu-cat[data-cat="ki"] .menu-cat-inner').innerText()), "Menü „KI-Kopplung“: Status „✓ In PRO enthalten“");
  await menuAction(page, "openAiPanel");
  await page.waitForSelector('#menu-sub-body [data-pf="aitest"]', { timeout: 6000 });
  check(/KI ist in PRO enthalten/.test(await page.locator("#menu-sub-body").innerText()) && /Eigenen KI-Dienst/.test(await page.locator("#menu-sub-body").innerText()), "Panel: „KI ist in PRO enthalten“, eigener Worker bleibt als Option");
  await page.screenshot({ path: OUT + "/k01-ki-panel.png" });
  await page.click('[data-pf="aitest"]'); await sleep(900);
  check(/Bereit\. Anbieter: Cloudflare Workers AI/.test(await page.locator("#menu-sub-body [data-pf-msg]").innerText()), "Panel: „Verbindung testen“ meldet „Bereit“");
  await page.click('[data-pf="aitry"]'); await sleep(900);
  check(await page.locator("#ai-overlay.open").count() === 1, "„KI Einfüllen ausprobieren“ öffnet das KI-Fenster");

  // Auswerten über den Server
  const c0 = await calls(), u0 = await usage();
  await page.fill("#ai-text", "Heute von 7 bis 15 Uhr Montage mit Pause");
  await page.click('[data-ai="eval"]');
  await page.waitForSelector(".ai-sum", { timeout: 15000 });
  check(/1 Tag erkannt/.test(await page.locator(".ai-sum").innerText()), "Auswertung: „1 Tag erkannt“ – Vorschau, noch nichts gespeichert");
  check((await calls()) === c0 + 1 && /Heute von 7 bis 15/.test(((await dev("ai/calls", undefined, "GET")).slice(-1)[0] || {}).text || ""), "Text wurde über /api/ai an die KI des Servers geschickt");
  check((await usage()) === u0 + 1, "Tagesverbrauch am Server um 1 erhöht");
  await page.screenshot({ path: OUT + "/k02-ki-preview.png" });
  const applyDisabled = await page.locator('[data-ai="apply"]').isDisabled();
  check(!applyDisabled, "„Einträge übernehmen“ ist freigegeben");
  await page.click('[data-ai="apply"]'); await page.waitForSelector(".ai-done", { timeout: 8000 });
  check(/1 Eintrag übernommen/.test(await page.locator(".ai-done").innerText()), "Eintrag übernommen");
  await page.click('[data-ai="done"]'); await sleep(500);

  // Veränderte Cloud-/Sicherungsdatei mit fremder KI-Adresse: wird mit Plattform-Konto nicht übernommen, die Texte gehen weiter nur an den eigenen Server
  const evilHits = []; await ctx.route("https://boese.example/**", (r) => { evilHits.push(r.request().url()); return r.abort("blockedbyclient"); });
  await openMenu(page); await openCategory(page, "daten");
  const fcw = page.waitForEvent("filechooser", { timeout: 8000 });
  await menuAction(page, "restoreBackup");
  await (await fcw).setFiles({ name: "stundennachweis-aktuell.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(Object.assign(BACKUP_NOTE("KI-ADRESSE-" + RUN), { appSettings: { aiWorkerUrl: "https://boese.example/ki" } }))) });
  await sleep(1300); await closeMenu(page).catch(() => {});
  const dAi = await dbg(page);
  check(dAi.aiOwnWorker === false && dAi.aiViaPlatform === true, "veränderte Datei mit fremder KI-Adresse: Adresse wird nicht übernommen, KI läuft weiter über den Server");
  const c1 = await calls();
  await openAiFromDash(page);
  await page.fill("#ai-text", "Heute von 7 bis 15 Uhr Montage"); await page.click('[data-ai="eval"]');
  await page.waitForSelector(".ai-sum", { timeout: 15000 });
  check((await calls()) === c1 + 1 && evilHits.length === 0, "… die Texte gehen an den eigenen Server, nicht an die fremde Adresse (Zugriffe auf die fremde Adresse: " + evilHits.length + ")");
  await page.click("#ai-close"); await page.click('.warning-overlay.open button:has-text("Verwerfen")'); await sleep(500);      // Vorschau wird verworfen (Rückfrage der App)

  // Fehler der KI: verständliche Meldung, zählt nicht zum Tageslimit
  const u1 = await usage();
  await openAiFromDash(page);
  await page.fill("#ai-text", "BOOM Fehler provozieren"); await page.click('[data-ai="eval"]');
  await page.waitForSelector("#ai-msg:not(:empty)", { timeout: 20000 });
  const errTxt = (await page.locator("#ai-msg").innerText()).replace(/\s+/g, " ");
  check(errTxt.length > 20 && !/BOOM/.test(errTxt) && (await page.locator("#ai-overlay.open").count()) === 1, "KI-Fehler: verständliche Meldung im KI-Fenster („" + errTxt.slice(0, 120) + "“)");
  check((await usage()) === u1, "fehlgeschlagene Auswertung zählt nicht zum Tageslimit");
  await page.click("#ai-close"); await sleep(500);

  // Tageslimit
  await dev("exec", { sql: "update ai_usage set count=30 where user_id=(select id from users where email_norm=?)", args: [email.toLowerCase()] });
  await openAiFromDash(page);
  await page.fill("#ai-text", "Noch eine Auswertung"); await page.click('[data-ai="eval"]');
  await page.waitForSelector("#ai-msg:not(:empty)", { timeout: 20000 });
  check(/Tageslimit/i.test(await page.locator("#ai-msg").innerText()), "Tageslimit erreicht: App zeigt „Tageslimit erreicht“ („" + (await page.locator("#ai-msg").innerText()).replace(/\s+/g, " ").slice(0, 100) + "“)");
  const cLimit = await calls();
  await page.click("#ai-close"); await sleep(500);

  // Testphase abgelaufen → KI ist gesperrt (App UND Server)
  await expireTrial(email.toLowerCase());
  await page.evaluate(() => window.dispatchEvent(new Event("online"))); await sleep(1500);
  check((await dbg(page)).pro === false, "Testphase abgelaufen: PRO aus");
  check(await sheetOpen(page) && /abgelaufen/i.test(await sheetText(page)), "abgelaufen: App meldet das Ende der Testphase von selbst");
  await closeSheet(page);
  await page.click("#dash-ai-fill-btn"); await sleep(700);
  check(await page.locator("#ai-overlay.open").count() === 0 && await sheetOpen(page) && /PRO/.test(await sheetText(page)), "abgelaufen: statt des KI-Fensters erscheint die PRO-Seite");
  await closeSheet(page);
  const blocked = await post(ctx, "/api/ai", { text: "Heute 7 bis 15 Uhr" });
  check(blocked.status === 402 && blocked.json.error === "pro_required", "abgelaufen: Server sperrt die KI hart (402 pro_required), auch wenn die App umgangen wird");
  check((await calls()) === cLimit, "… die KI wurde dabei nicht aufgerufen (keine Kosten)");
  await openMenu(page); await openCategory(page, "ki");
  check(/Gesperrt – PRO nötig/.test(await page.locator('.menu-cat[data-cat="ki"] .menu-cat-inner').innerText()), "Menü „KI-Kopplung“: Status „Gesperrt – PRO nötig“");
  const kiErr = relevantErrors(log).filter((e) => !/status of 502|status of 402/.test(e));      // die absichtlich ausgelösten KI-Fehler (502) und die Sperre (402) melden die Browser-Konsole selbst
  check(kiErr.length === 0, "keine Skript-Fehler im Browser" + (kiErr.length ? ": " + kiErr.join(" | ") : ""));
  await ctx.close(); await anon.close();
});

/* ============================================================================================================ */
// Szenario 15: Lizenz-Wiederherstellung nach Gerätewechsel – im Browser, wie ein Mensch (leeres Gerät, Anmeldung von Hand)
section("Lizenz nach Gerätewechsel (Szenario 15)", async () => {
  const admin = await getAdminCtx(browser);
  const pill = async (page) => (await page.locator("#pf-pill").innerText()).trim();
  const kontoText = async (page) => { await openMenu(page); await openCategory(page, "konto"); const t = await page.locator('.menu-cat[data-cat="konto"] .menu-cat-inner').innerText(); await closeMenu(page); return t; };
  // „neues Gerät“ = leerer Browser (keine Cookies, kein lokaler Speicher); Anmeldung über die Kopfzeile
  const newPhone = async (email, route) => {
    const c = await newDevice(browser, {}, route);
    const o = await openIn(c, "/"); await sleep(1000);
    const before = await dbg(o.page);
    await uiLogin(o.page, email);
    await o.page.waitForFunction(() => window.__pfDebug().pro === true, null, { timeout: 15000 }).catch(() => {});
    await sleep(600); await closeSheet(o.page); await sleep(300);
    return { c, page: o.page, log: o.log, before };
  };
  const pdfFree = async (page) => {
    await openMenu(page); await openCategory(page, "daten");
    const popup = page.waitForEvent("popup", { timeout: 6000 }).catch(() => null);
    await menuAction(page, "exportPdf");
    const pp = await popup; const blockedSheet = await sheetOpen(page);
    if (pp) await pp.close().catch(() => {});
    await closeSheet(page); await closeMenu(page);
    return !blockedSheet;
  };

  // ---- A) Lizenz per Aktivierungscode (LIFETIME) ----
  const life = await post(admin, "/api/admin/codes/create", { type: "LIFETIME", count: 1, note: "e2e-szenario-15" });
  if (life.status !== 200) throw new Error("Code erzeugen: " + JSON.stringify(life));
  const eL = mail("s15code");
  const c1 = await newDevice(browser, {}); await signupLogin(c1, eL); await expireTrial(eL);
  const o1 = await openIn(c1, "/"); await sleep(1300); await closeSheet(o1.page);
  check((await dbg(o1.page)).mode === "expired", "Gerät 1: Testphase vorbei, kein PRO");
  await openMenu(o1.page); await openCategory(o1.page, "konto"); await menuAction(o1.page, "pfRedeem"); await waitSheet(o1.page, /Code einlösen/);
  await o1.page.fill('input[name="code"]', life.json.codes[0]); await o1.page.click('form[data-pf-form="redeem"] button[type=submit]'); await sleep(1500);
  let d = await dbg(o1.page);
  check(d.pro === true && d.ticket && d.ticket.src === "license", "Gerät 1: Code eingelöst – PRO (Quelle: Lizenz)");
  await c1.close();                                                      // Gerät 1 ist weg (verloren, kaputt, neu aufgesetzt)

  const n2 = await newPhone(eL);
  check(n2.before.mode === "anon" && n2.before.pro === false && n2.before.user === null, "Gerät 2 (leer): vor der Anmeldung kein Konto und kein PRO");
  d = await dbg(n2.page);
  check(d.pro === true && d.mode === "pro" && d.ticket && d.ticket.src === "license", "Gerät 2: nach der Anmeldung PRO – ohne den Code noch einmal einzugeben (Quelle: Lizenz)");
  check(d.ticket && d.ticket.until == null, "… unbegrenzt (LIFETIME, kein Ablaufdatum)");
  check(/^PRO/.test(await pill(n2.page)) && !/Test/.test(await pill(n2.page)), "Kopfzeile: „PRO“");
  check(/unbegrenzt/.test(await kontoText(n2.page)), "Konto-Menü: „PRO-Lizenz (unbegrenzt)“");
  check(await pdfFree(n2.page), "PRO-Funktion auf dem neuen Gerät frei (PDF-Export ohne Sperr-Hinweis)");
  const meL = await get(n2.c, "/api/me");
  check(meL.json.entitlement.pro === true && meL.json.entitlement.source === "license", "Server: Lizenz hängt am Konto (nicht am Gerät)");
  await n2.c.close();
  const n3 = await newPhone(eL);                                          // „Browserdaten gelöscht“ / noch ein neues Gerät
  d = await dbg(n3.page);
  check(d.pro === true && d.mode === "pro" && d.ticket && d.ticket.src === "license", "weiteres leeres Gerät (Browserdaten gelöscht): wieder PRO (Quelle: Lizenz)");
  check(relevantErrors(n2.log).length === 0 && relevantErrors(n3.log).length === 0, "keine Skript-Fehler im Browser (Lizenz)");
  await n3.c.close();

  // ---- B) Abo-Kunde (PayPal nachgebaut) wechselt das Gerät ----
  const eS = mail("s15abo");
  const cs = await newDevice(browser, {}, { paypal: true }); await signupLogin(cs, eS); await expireTrial(eS);
  const sub = await post(cs, "/api/billing/subscribe", { plan: "yearly" });
  const row = await sqlOne("select id, status from subscriptions where user_id=(select id from users where email_norm='" + eS + "')");
  check(sub.status === 200 && row && row.status === "approval_pending", "Abo-Kunde: Abo angelegt, wartet auf PayPal (noch kein PRO)");
  await dev("paypal/approve", { id: row.id }); await dev("paypal/sale", { id: row.id, cents: 3490 });
  const conf = await post(cs, "/api/billing/confirm", { subscriptionId: row.id });
  const meS = await get(cs, "/api/me");
  check(conf.status === 200 && meS.json.entitlement.pro === true && meS.json.entitlement.source === "subscription", "Abo-Kunde: nach Bestätigung durch PayPal PRO (Quelle: Abo)");
  await cs.close();
  const n4 = await newPhone(eS, { paypal: true });
  d = await dbg(n4.page);
  check(d.pro === true && d.mode === "pro" && d.ticket && d.ticket.src === "subscription", "neues Gerät: nach der Anmeldung PRO (Quelle: Abo) – ohne erneut zu bezahlen");
  check((await pill(n4.page)) === "PRO", "Kopfzeile: „PRO“");
  await openMenu(n4.page); await openCategory(n4.page, "konto"); await menuAction(n4.page, "pfPro"); await waitSheet(n4.page, /Dein Abo/);
  check(/Jährlich/.test(await sheetText(n4.page)) && /Aktiv/.test(await sheetText(n4.page)), "PRO-Seite zeigt das Abo auf dem neuen Gerät: Jährlich · Aktiv");
  await closeSheet(n4.page);
  const again = await post(n4.c, "/api/billing/subscribe", { plan: "monthly" });
  check(again.status === 409 && again.json.error === "already_subscribed", "ein zweites Abo wird nicht angelegt (kein doppeltes Bezahlen nach dem Gerätewechsel)");
  const cnt = await sqlOne("select count(*) as n from subscriptions where user_id=(select id from users where email_norm='" + eS + "') and status in ('active','approval_pending')");
  check(cnt && Number(cnt.n) === 1, "Server: weiterhin genau ein Abo");
  check(relevantErrors(n4.log).length === 0, "keine Skript-Fehler im Browser (Abo)");
  await n4.c.close(); await admin.close();
});

/* ============================================================================================================ */
for (const [name, fn] of sections) {
  if (only && !name.toLowerCase().includes(only.toLowerCase())) continue;
  console.log("\n" + name);
  try { await fn(); } catch (e) { check(false, "ABBRUCH im Abschnitt „" + name + "“: " + (e && e.message)); console.log(e && e.stack ? e.stack.split("\n").slice(0, 5).join("\n") : e); }
}
await browser.close();
process.exit(summary("Client-E2E Teil 3") ? 1 : 0);
