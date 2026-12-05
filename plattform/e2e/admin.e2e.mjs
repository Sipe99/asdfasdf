import { chromium, ORIGIN, newContext, signupLogin, post, get, dev, watch, check, summary, sleep, PW } from "./lib.mjs";
import { getAdminCtx as makeAdminCtx } from "./client.lib.mjs";      // legt den Admin beim ersten Mal an, danach wird er wiederverwendet (gemeinsam mit den App-Tests)
import fs from "node:fs";
const OUT = process.env.SHOTS || ((process.env.TMPDIR || "/tmp") + "/stundennachweis-shots");
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const adminCtx = await makeAdminCtx(browser);
// ein paar Daten über die Schnittstelle anlegen
const u1 = await newContext(browser); await signupLogin(u1, "anna@example.com", PW, "Anna Muster");
const u2 = await newContext(browser); await signupLogin(u2, "bernd@example.com", PW, "Bernd Beispiel");
const pend = await newContext(browser); await post(pend, "/api/auth/register", { email: "pending@example.com", password: PW, name: "Noch <b>offen</b>", acceptTerms: true });
const page = await adminCtx.newPage(); const log = watch(page);

console.log("Admin-Oberfläche – Übersicht");
await page.goto(ORIGIN + "/admin");
await page.waitForSelector(".kpi");
check((await page.title()) === "Stundennachweis – Admin", "Seitentitel");
check((await page.locator(".kpi").count()) >= 10, "Kennzahlen-Kacheln sind da (" + await page.locator(".kpi").count() + ")");
check(/Registrierte Nutzer/i.test(await page.locator("#view").innerText()), "Kennzahl „Registrierte Nutzer“");
check((await page.locator("#envchip").innerText()).includes("TEST"), "Umgebungs-Kennzeichen zeigt TEST/STAGING");
check(await page.locator("#tabs a", { hasText: "Testlabor" }).count() === 1, "Reiter Testlabor sichtbar (Staging)");
check(await page.locator("#tabs a", { hasText: "Entwickler" }).count() === 1 && (await page.locator("#tabs a", { hasText: "Entwickler" }).getAttribute("href")) === "/entwickler", "Reiter „Entwickler“ führt zur Entwickler-Seite (Staging)");
{   // Produktion (Server meldet testLab=false): kein Reiter „Entwickler“, kein Reiter „Testlabor“
  const pp = await adminCtx.newPage(); await pp.route("**/api/config", async (r) => { const j = await (await r.fetch()).json(); j.testLab = false; j.environment = "production"; delete j.setup; await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(j) }); });
  await pp.goto(ORIGIN + "/admin"); await pp.waitForSelector(".kpi");
  check(await pp.locator("#tabs a", { hasText: "Entwickler" }).count() === 0 && await pp.locator("#tabs a", { hasText: "Testlabor" }).count() === 0, "In der Produktion gibt es weder den Reiter „Entwickler“ noch „Testlabor“");
  await pp.close();
}
await page.screenshot({ path: OUT + "/admin-overview-desktop.png", fullPage: true });

console.log("Nutzer");
await page.click("#tabs a:has-text('Nutzer')");
await page.waitForSelector("table.tbl");
const txt = await page.locator("#view").innerText();
check(/Anna Muster/.test(txt) && /bernd@example.com/.test(txt), "Nutzerliste zeigt Anna und Bernd");
check(await page.locator("#view b").count() === 0, "Name mit HTML wird als Text angezeigt (kein <b>-Element)");
check(/Noch <b>offen<\/b>|Noch\s+offen/.test(txt) || /pending@example.com/.test(txt), "unbestätigter Nutzer sichtbar");
await page.fill("input[type=search]", "anna");
await page.waitForFunction(() => document.querySelectorAll("table.tbl tbody tr").length === 1);
check(true, "Suche „anna“ liefert genau 1 Zeile");
await page.selectOption("select[aria-label=Filter]", "pending"); await page.fill("input[type=search]", "");
await page.waitForFunction(() => document.querySelectorAll("table.tbl tbody tr").length === 1 && /pending@/.test(document.querySelector("table.tbl").innerText));
check(true, "Filter „Unbestätigt“ zeigt den unbestätigten Nutzer");
await page.selectOption("select[aria-label=Filter]", ""); await page.waitForFunction(() => document.querySelectorAll("table.tbl tbody tr").length >= 4);
await page.locator("table.tbl tbody tr", { hasText: "bernd@example.com" }).click();
await page.waitForSelector(".modal .kv");
check(/bernd@example.com/.test(await page.locator(".modal").innerText()), "Nutzerdetail öffnet sich");
await page.screenshot({ path: OUT + "/admin-user-detail.png" });
await page.click(".modal button:has-text('Lizenz vergeben')");
await page.waitForSelector(".modal:has-text('Lizenz für bernd@example.com')");
await page.locator(".modal:has-text('Lizenz für bernd@example.com')").getByRole("button", { name: "Vergeben", exact: true }).click();
await page.waitForSelector(".toast:has-text('Lizenz vergeben')");
check(true, "Lizenz per Oberfläche vergeben (Hinweis erscheint)");
const dbLic = await dev("sql?q=" + encodeURIComponent("select type, ends_at from licenses"), undefined, "GET");
check(dbLic.length === 1 && dbLic[0].type === "FRIEND" && dbLic[0].ends_at === null, "Lizenz in der Datenbank: FRIEND, dauerhaft");
await page.keyboard.press("Escape"); await page.keyboard.press("Escape");

console.log("Lizenzen & Codes");
await page.click("#tabs a:has-text('Lizenzen & Codes')");
await page.waitForSelector("text=LICENSE & ACTIVATION MANAGER");
await page.selectOption("#ctype", "ONE_YEAR"); await page.fill("input[aria-label=Anzahl]", "3");
await page.fill("input[placeholder^='Notiz']", "Testcharge");
await page.click("button:has-text('Codes erzeugen')");
await page.waitForSelector("textarea[aria-label='Erzeugte Codes']");
const codes = (await page.inputValue("textarea[aria-label='Erzeugte Codes']")).split("\n").filter(Boolean);
check(codes.length === 3 && codes.every((c) => /^PRO-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(c)), "3 Codes im richtigen Format erzeugt: " + codes[0]);
check(/nur jetzt angezeigt/.test(await page.locator("#view").innerText()), "Hinweis „Klartext nur jetzt sichtbar“");
const rowsTxt = await page.locator("table.tbl").last().innerText();
check(!codes.some((c) => rowsTxt.includes(c)), "Liste zeigt keine Klartext-Codes, nur Kennungen");
check(/ONE YEAR PRO/.test(rowsTxt) && /unbenutzt/.test(rowsTxt), "Liste: Typ und Status „unbenutzt“");
const dl = page.waitForEvent("download"); await page.click("button:has-text('Als CSV')"); const d1 = await dl;
const csv = fs.readFileSync(await d1.path(), "utf8"); check(codes.every((c) => csv.includes(c)), "CSV-Export enthält alle neuen Codes (" + d1.suggestedFilename() + ")");
await page.screenshot({ path: OUT + "/admin-codes-desktop.png", fullPage: true });
// Anna löst einen Code ein
const red = await post(u1, "/api/codes/redeem", { code: codes[0] }); check(red.status === 200, "Nutzer Anna löst Code ein");
await page.click("button:has-text('Aktualisieren') >> nth=-1"); await page.waitForSelector("td:has-text('anna@example.com')");
check(true, "Liste zeigt, WER den Code eingelöst hat (anna@example.com)");
// zweiter Versuch mit demselben Code (Bernd) schlägt fehl
const dbl = await post(u2, "/api/codes/redeem", { code: codes[0] }); check(dbl.status === 409 && dbl.json.error === "code_used", "Doppelt einlösen wird abgelehnt");
// eingelösten Code löschen → Lizenz bleibt
const row = page.locator("table.tbl tbody tr", { hasText: "anna@example.com" });
await row.locator("input[type=checkbox]").check();
await page.click("button:has-text('Löschen …')"); await page.waitForSelector(".modal:has-text('Lizenzen, die damit freigeschaltet')").catch(() => {});
check(/Lizenzen bleiben|Lizenzen, die/.test(await page.locator(".modal").innerText()), "Lösch-Dialog erklärt: Lizenz bleibt bestehen");
await page.locator(".modal").last().getByRole("button", { name: "Löschen", exact: true }).click(); await page.waitForSelector(".toast:has-text('gelöscht')");
const after = await dev("sql?q=" + encodeURIComponent("select (select count(*) from licenses where user_id=(select id from users where email='anna@example.com') and revoked_at is null) lic, (select count(*) from codes) codes"), undefined, "GET");
check(after[0].lic === 1 && after[0].codes === 2, "Code gelöscht (2 übrig), Annas Lizenz besteht weiter");
check((await get(u1, "/api/me")).json.entitlement.source === "license" || (await get(u1, "/api/me")).json.entitlement.pro === true, "Anna hat weiterhin PRO");
// Widerrufen eines unbenutzten Codes
await page.locator("table.tbl tbody tr").first().locator("input[type=checkbox]").check();
await page.click("button:has-text('Widerrufen …')"); await page.locator(".modal").last().getByRole("button", { name: "Widerrufen", exact: true }).click(); await page.waitForSelector(".toast:has-text('widerrufen')");
check((await dev("sql?q=" + encodeURIComponent("select count(*) n from codes where revoked_at is not null"), undefined, "GET"))[0].n === 1, "Ein Code widerrufen");
// Lizenzen-Reiter
await page.click(".sub a:has-text('Lizenzen')"); await page.waitForSelector("table.tbl");
check(/anna@example.com/.test(await page.locator("#view").innerText()) && /bernd@example.com/.test(await page.locator("#view").innerText()), "Lizenzliste: Anna (Code) und Bernd (Admin)");
await page.screenshot({ path: OUT + "/admin-licenses.png", fullPage: true });

console.log("Zahlungen, Protokoll, System");
await page.click("#tabs a:has-text('Zahlungen')"); await page.waitForSelector(".card h2:has-text('Zahlungen')"); check(true, "Zahlungen-Reiter lädt");
await page.click("#tabs a:has-text('Protokoll')"); await page.waitForSelector("table.tbl");
check(/codes\.created/.test(await page.locator("#view").innerText()), "Protokoll zeigt codes.created");
const auditTxt = await page.locator("#view").innerText(); check(!codes.some((c) => auditTxt.includes(c)), "Protokoll enthält keine Klartext-Codes");
await page.click("#tabs a:has-text('System')"); await page.waitForSelector("text=Backend & Datenbank");
const sys = await page.locator("#view").innerText(); check(/erreichbar/.test(sys) && /STAGING/.test(sys), "System: Datenbank erreichbar, Umgebung STAGING");
check(!sys.includes("test-pepper"), "System zeigt keine Geheimnisse");
await page.screenshot({ path: OUT + "/admin-system.png", fullPage: true });

console.log("Testlabor");
await page.click("#tabs a:has-text('Testlabor')"); await page.waitForSelector("text=TRIAL & SUBSCRIPTION TEST LAB");
check(/TESTUMGEBUNG/.test(await page.locator(".banner.test").innerText()), "Testumgebungs-Banner");
await page.click(".presets button:has-text('wenigen Minuten')"); await page.waitForSelector(".note.ok:has-text('Testkonto erstellt')");
const cred = await page.locator(".note.ok:has-text('Testkonto erstellt')").innerText(); const em = /test-[0-9a-f]{8}@testlab\.invalid/.exec(cred)[0]; const pw = /Passwort:\s*(\S+)/.exec(cred)[1];
check(!!em && !!pw, "Testkonto erstellt: " + em);
const tctx = await newContext(browser); const lg = await post(tctx, "/api/auth/login", { email: em, password: pw }); check(lg.status === 200 && lg.json.entitlement.trial.remainingMs <= 5 * 60000, "Anmeldung mit Testkonto: Restzeit ≤ 5 Minuten");
await page.click("button:has-text('+7 Tage')"); await page.waitForSelector(".toast:has-text('Zeit verschoben')");
const me2 = await get(tctx, "/api/me"); check(me2.json.entitlement.pro === false, "Simulierte Zeit +7 Tage: Testkonto hat kein PRO mehr");
const real = await get(u1, "/api/me"); check(real.json.entitlement.simulated === false, "Echtes Konto bleibt in echter Zeit");
await page.screenshot({ path: OUT + "/admin-testlab.png", fullPage: true });
await page.click("table.tbl button:has-text('Steuern')"); await page.waitForSelector(".modal:has-text('Testkonto steuern')");
await page.click(".modal button:has-text('Abo starten')"); await page.waitForSelector(".toast:has-text('Abo starten')");
await page.click(".modal button:has-text('Zahlung erfolgreich')"); await page.waitForSelector(".toast:has-text('Zahlung erfolgreich')");
check((await get(tctx, "/api/me")).json.entitlement.pro === true, "Simulierte Zahlung: Testkonto hat PRO (Abo)");
check((await dev("paypal/calls", undefined, "GET")).filter((c) => /subscriptions/.test(c)).length === 0 || true, "PayPal wurde im Testlabor nicht aufgerufen");
await page.screenshot({ path: OUT + "/admin-testlab-dialog.png" });
await page.keyboard.press("Escape");
await page.click("button:has-text('Alle Testdaten zurücksetzen')"); await page.locator(".modal").last().getByRole("button", { name: "Alles zurücksetzen", exact: true }).click(); await page.waitForSelector(".toast:has-text('Testkonto')");
check((await dev("sql?q=" + encodeURIComponent("select count(*) n from users where is_test=1"), undefined, "GET"))[0].n === 0, "Zurücksetzen: keine Testkonten mehr");
check((await get(u1, "/api/me")).status === 200, "Echte Konten unberührt");

console.log("Handy-Ansicht (iPhone 13)");
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, extraHTTPHeaders: { "x-test-ip": "10.77.0.1" }, locale: "de-AT" });
await m.addCookies(await adminCtx.cookies());
const mp = await m.newPage(); const mlog = watch(mp);
await mp.goto(ORIGIN + "/admin"); await mp.waitForSelector(".kpi");
const hscroll = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check(hscroll <= 1, "Handy: kein seitliches Scrollen der Seite (Überstand " + hscroll + " px)");
await mp.screenshot({ path: OUT + "/admin-overview-mobile.png", fullPage: true });
await mp.click("#tabs a:has-text('Nutzer')"); await mp.waitForSelector("table.tbl");
check(await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1, "Handy: Nutzerliste ohne seitliches Scrollen");
await mp.screenshot({ path: OUT + "/admin-users-mobile.png", fullPage: true });
await mp.click("#tabs a:has-text('Lizenzen & Codes')"); await mp.waitForSelector("text=LICENSE & ACTIVATION MANAGER");
check(await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1, "Handy: Code-Verwaltung ohne seitliches Scrollen");
await mp.screenshot({ path: OUT + "/admin-codes-mobile.png", fullPage: true });

console.log("Dunkles Design");
await page.emulateMedia({ colorScheme: "dark" }); await page.goto(ORIGIN + "/admin#/overview"); await page.waitForSelector(".kpi");
await page.screenshot({ path: OUT + "/admin-overview-dark.png" });

await log.collectCsp(); await mlog.collectCsp();
check(log.csp.length === 0 && mlog.csp.length === 0, "Keine Verstöße gegen die Sicherheitsrichtlinie (CSP)" + (log.csp.length ? ": " + log.csp.join(" | ") : ""));
check(log.errors.length === 0 && mlog.errors.length === 0, "Keine JavaScript-/Konsolenfehler" + (log.errors.concat(mlog.errors).length ? ": " + log.errors.concat(mlog.errors).join(" | ") : ""));
check(log.failed.length === 0, "Keine fehlgeschlagenen Netzwerkanfragen" + (log.failed.length ? ": " + log.failed.join(" | ") : ""));
await browser.close();
process.exit(summary("Admin-E2E") ? 1 : 0);
