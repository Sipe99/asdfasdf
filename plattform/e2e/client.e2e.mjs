// Browser-Tests der App-Seite gegen den Dev-Server (echter Server-Code, nachgebaute Datenbank/PayPal/E-Mail).
// Aufruf: node --no-warnings e2e/client.e2e.mjs ["Abschnitt"]
import * as L from "./client.lib.mjs";
const { chromium, ORIGIN, check, summary, sleep, dev, post, get, PW, OUT, MOBILE, DESKTOP, openPage, dbg, sheetOpen, sheetText, waitSheet, closeSheet, openMenu, closeMenu, openCategory, menuAction, overflowX, uiRegister, uiVerifyViaLink, uiLogin, relevantErrors, newContext, signupLogin, makeAdminCtx, lastToken, watch, RUN, mail } = L;

const only = process.argv[2] || "";
const browser = await chromium.launch();
const sections = [];
const section = (name, fn) => sections.push([name, fn]);

/* ============================================================================================================ */
section("Start ohne Konto", async () => {
  const { ctx, page, log } = await openPage(browser);
  const d = await dbg(page);
  check(d.active && d.platformUsable, "Plattform erkannt (Server antwortet mit Konfiguration)");
  check(d.mode === "anon" && d.pro === false, "ohne Konto: kein PRO (Modus anon)");
  check((await page.locator("#pf-pill").innerText()).trim() === "Anmelden", "Kopfzeile zeigt „Anmelden“");
  check((await page.title()) === "Stundennachweis – Prototyp", "Seitentitel unverändert");
  const mf = await page.evaluate(async () => {
    const l = document.querySelector("link[rel='manifest']"), href = l ? l.href : "";
    const r = await fetch(href), ct = r.headers.get("content-type") || "", j = r.ok ? await r.json() : null;
    const icons = [];
    for (const ic of (j && j.icons) || []) { const x = await fetch(new URL(ic.src, href)); icons.push({ src: ic.src, ok: x.ok, ct: x.headers.get("content-type") || "" }); }
    const at = document.querySelector("link[rel='apple-touch-icon']"); let atRes = null; if (at) { const x = await fetch(at.href); atRes = { href: at.href, ok: x.ok, ct: x.headers.get("content-type") || "" }; }
    return { href, status: r.status, ct, display: j && j.display, start: j && j.start_url, icons, at: atRes };
  });
  check(/\/manifest\.webmanifest$/.test(mf.href) && mf.status === 200 && /json/.test(mf.ct) && mf.display === "standalone" && mf.start === "/", "Installierbar: Manifest kommt vom Server (" + mf.href.replace(ORIGIN, "") + ", " + mf.ct + ", standalone)");
  check(mf.icons.length >= 3 && mf.icons.every((i) => i.ok && /image\/png/.test(i.ct)), "… alle " + mf.icons.length + " Symbole des Manifests sind erreichbar (PNG)");
  check(!!mf.at && mf.at.ok && /image\/png/.test(mf.at.ct), "Symbol für den iPhone-Home-Bildschirm (apple-touch-icon) ist erreichbar");
  await page.screenshot({ path: OUT + "/c01-home-anon.png" });

  await openMenu(page);
  const cats = await page.$$eval("#menu-drawer-body .menu-cat-title", (els) => els.map((e) => e.textContent.trim()));
  check(cats[0] === "Konto & PRO", "Menü beginnt mit „Konto & PRO“ (" + cats[0] + ")");
  check(!cats.includes("App-Update / GitHub"), "Update-/GitHub-Bereich ist für normale Nutzer ausgeblendet");
  check(["Profil", "Arbeit & Kollektivvertrag", "Daten", "Unterstützung", "Hilfe", "Rechtliches", "Über die App"].every((c) => cats.includes(c)), "alle bisherigen Menüpunkte sind noch da");
  await openCategory(page, "daten");
  const tags = await page.$$eval('#menu-drawer-body .menu-cat[data-cat="daten"] .pf-tag', (els) => els.length);
  check(tags >= 4, "PRO-Marken an Cloud-Sync, Sicherungen, PDF, Foto-PDF, Excel (" + tags + ")");
  await openCategory(page, "konto");
  const kontoText = await page.locator('.menu-cat[data-cat="konto"] .menu-cat-inner').innerText();
  check(/Nicht angemeldet/.test(kontoText) && /Anmelden \/ Registrieren/.test(kontoText) && /Aktivierungscode/.test(kontoText), "Konto-Bereich: Status, Anmelden/Registrieren, Aktivierungscode");
  await page.screenshot({ path: OUT + "/c01-menu-konto.png" });

  // PRO-Funktionen sind ohne Konto gesperrt – und zeigen die PRO-Seite statt zu exportieren
  await openCategory(page, "daten");
  await menuAction(page, "exportPdf");
  check(await sheetOpen(page), "PDF-Export ohne Konto: PRO-Hinweis statt Export");
  check(/7 Tage|PRO/.test(await sheetText(page)), "Hinweis nennt PRO und die Testphase");
  await page.screenshot({ path: OUT + "/c01-pro-anon.png" });
  await closeSheet(page);
  await openMenu(page); await openCategory(page, "daten");
  for (const [a, n] of [["exportExcel", "Excel-Export"], ["exportPhotoPdf", "Foto-PDF"], ["openCloudBackups", "Cloud-Sicherungen"], ["syncNowAction", "Cloud-Sync"]]) {
    await menuAction(page, a);
    check(await sheetOpen(page), n + " ohne Konto gesperrt");
    await closeSheet(page); await openMenu(page); await openCategory(page, "daten");
  }
  // kostenlose Funktionen bleiben frei
  const dl = page.waitForEvent("download", { timeout: 6000 }).catch(() => null);
  await menuAction(page, "exportCsv");
  const d1 = await dl;
  check(!!d1 && /\.csv$/.test(d1.suggestedFilename()) && !(await sheetOpen(page)), "CSV-Export (kostenlos) funktioniert ohne Konto");
  const dl2 = page.waitForEvent("download", { timeout: 6000 }).catch(() => null);
  await menuAction(page, "createBackup");
  const d2 = await dl2;
  check(!!d2 && !(await sheetOpen(page)), "Datensicherung als Datei (kostenlos) funktioniert ohne Konto");
  check((await post(ctx, "/api/ai", { text: "x" })).status === 401, "Server: KI ohne Anmeldung abgelehnt (401)");
  check(relevantErrors(log).length === 0, "keine Skript-Fehler im Browser" + (relevantErrors(log).length ? ": " + relevantErrors(log).join(" | ") : ""));
  check((await log.collectCsp()).length === 0, "keine Verstöße gegen die Sicherheitsrichtlinie (CSP)" + ((await log.collectCsp()).length ? ": " + (await log.collectCsp()).join(" | ") : ""));
  await ctx.close();
});

/* ============================================================================================================ */
section("Registrieren, E-Mail bestätigen, Testphase", async () => {
  const email = mail("neu");
  const { ctx, page, log } = await openPage(browser);
  await uiRegister(page, email, PW, "Neu Nutzer");
  await page.screenshot({ path: OUT + "/c02-registered.png" });
  const st = await get(ctx, "/api/me");
  check(st.status === 401, "nach der Registrierung noch nicht angemeldet");
  const pend = await dev("sql?q=" + encodeURIComponent("select trial_started_at, status from users where email_norm='" + email + "'"), undefined, "GET");
  check(pend.length === 1 && pend[0].trial_started_at == null, "Testphase startet NICHT bei der Registrierung");
  // Anmeldung vor Bestätigung wird abgelehnt
  await page.click('[data-pf="tologin"]'); await sleep(300);
  await page.fill('input[name="email"]', email); await page.fill('input[name="password"]', PW);
  await page.click('form[data-pf-form="login"] button[type=submit]'); await sleep(900);
  check(/bestätig/i.test(await sheetText(page)), "Anmeldung vor der Bestätigung: Hinweis auf die E-Mail");
  check((await dbg(page)).user === null, "… und kein Zugang");
  // Link aus der E-Mail
  await uiVerifyViaLink(page, email);
  check(/Testphase läuft/.test(await sheetText(page)), "Bestätigungsseite: „Deine Testphase läuft!“");
  check(!/[?&]verify=/.test(page.url()), "Bestätigungs-Code ist aus der Adresszeile entfernt");
  await page.screenshot({ path: OUT + "/c02-verified.png" });
  const v = await dev("sql?q=" + encodeURIComponent("select trial_started_at from users where email_norm='" + email + "'"), undefined, "GET");
  check(v[0].trial_started_at > 0, "Testphase startet bei der Bestätigung (Serverzeit)");
  // Anmelden
  await page.click('[data-pf="login"]'); await sleep(400);
  check((await page.inputValue('input[name="email"]')) === email, "E-Mail ist im Anmeldefeld vorausgefüllt");
  await page.fill('input[name="password"]', "falsches-Passwort-123"); await page.click('form[data-pf-form="login"] button[type=submit]'); await sleep(800);
  check(/falsch|ungültig|nicht/i.test(await page.locator("[data-pf-msg]").innerText()) && (await dbg(page)).user === null, "falsches Passwort: verständliche Fehlermeldung, kein Zugang");
  await page.fill('input[name="password"]', PW); await page.click('form[data-pf-form="login"] button[type=submit]');
  await page.waitForFunction(() => window.__pfDebug().user !== null, null, { timeout: 10000 }); await sleep(1200);
  const d = await dbg(page);
  check(d.mode === "trial" && d.pro === true, "angemeldet: Testphase aktiv, PRO an");
  const days = d.remaining / 86400000;
  check(days > 6.99 && days <= 7.0001, "Restzeit ≈ 7 Tage laut Server (" + days.toFixed(4) + ")");
  check(!!d.ticket && d.ticket.pro === 1 && d.ticket.src === "trial", "signiertes Ticket geprüft (Quelle: Testphase)");
  check(/Testphase läuft|Willkommen|kostenlos/i.test(await sheetText(page)), "nach der ersten Anmeldung begrüßt die PRO-Seite mit der laufenden Testphase");
  await page.screenshot({ path: OUT + "/c02-welcome.png" });
  await closeSheet(page);
  const pill = (await page.locator("#pf-pill").innerText()).trim();
  check(/^PRO/.test(pill) && /6 T 2\d Std|7 T 0 Std/.test(pill), "Kopfzeile zeigt die Restzeit („" + pill + "“)");
  await page.screenshot({ path: OUT + "/c02-home-trial.png" });
  // PRO-Seite mit Restzeit
  await page.click("#pf-pill"); await waitSheet(page, /Testphase|Tage/);
  check(/6 Tage|7 Tage/.test(await sheetText(page)) && /34,90/.test(await sheetText(page)) && /3,49/.test(await sheetText(page)), "PRO-Seite: Restzeit und beide Tarife (3,49 € / 34,90 €)");
  await page.screenshot({ path: OUT + "/c02-pro-trial.png" });
  await closeSheet(page);
  // PRO-Funktionen frei
  await openMenu(page); await openCategory(page, "daten");
  const popup = page.waitForEvent("popup", { timeout: 6000 }).catch(() => null);
  await menuAction(page, "exportPdf");
  const pp = await popup;
  check(!(await sheetOpen(page)), "PDF-Export mit PRO: kein Sperr-Hinweis");
  if (pp) await pp.close().catch(() => {});
  // Konto-Menü
  await openMenu(page); await openCategory(page, "konto");
  const kt = await page.locator('.menu-cat[data-cat="konto"] .menu-cat-inner').innerText();
  check(kt.includes(email) && /PRO-Testphase · noch 6 T/.test(kt) && /Abmelden/.test(kt), "Konto-Menü: E-Mail, Status mit Restzeit, Abmelden");
  check(!/Admin-Bereich/.test(kt), "normaler Nutzer sieht keinen Admin-Bereich");
  // ein zweiter Besuch (neuer Seitenaufruf) bleibt angemeldet
  await page.goto(ORIGIN + "/", { waitUntil: "load" }); await L.waitBoot(page); await sleep(800);
  const d2 = await dbg(page);
  check(d2.user === email && d2.pro === true, "nach Neuladen weiterhin angemeldet mit PRO");
  check(relevantErrors(log).length === 0, "keine Skript-Fehler im Browser" + (relevantErrors(log).length ? ": " + relevantErrors(log).join(" | ") : ""));
  check((await log.collectCsp()).length === 0, "keine CSP-Verstöße");
  await ctx.close();
});

/* ============================================================================================================ */
for (const [name, fn] of sections) {
  if (only && !name.toLowerCase().includes(only.toLowerCase())) continue;
  console.log("\n" + name);
  try { await fn(); } catch (e) { check(false, "ABBRUCH im Abschnitt „" + name + "“: " + (e && e.message)); console.log(e && e.stack ? e.stack.split("\n").slice(0, 4).join("\n") : e); }
}
await browser.close();
process.exit(summary("Client-E2E") ? 1 : 0);
