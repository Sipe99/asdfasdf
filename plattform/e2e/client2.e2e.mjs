// Browser-Tests, Teil 2: Zeit-Manipulation, Testphase nur einmal, Ablauf, PayPal, Codes, Konto, Kontowechsel, Admin, ohne Server, Offline.
// Aufruf: node --no-warnings e2e/client2.e2e.mjs ["Abschnitt"]
import * as L from "./client.lib.mjs";
import fs from "node:fs";
const { chromium, ORIGIN, check, summary, sleep, dev, post, get, PW, OUT, MOBILE, DESKTOP, dbg, sheetOpen, sheetText, waitSheet, closeSheet, openMenu, closeMenu, openCategory, menuAction,
  uiRegister, uiVerifyViaLink, uiLogin, relevantErrors, plantLocalWork, hasNote, uiLoginTotp, newContext, signupLogin, makeAdminCtx, lastToken, watch, mail, DAY, HOUR, routeExternal, newDevice, openIn, expireTrial, userRow, sqlOne, triggerRefresh, triggerTick } = L;

const only = process.argv[2] || "";
const browser = await chromium.launch();
const sections = [];
const section = (name, fn) => sections.push([name, fn]);
const pillText = async (page) => (await page.locator("#pf-pill").innerText()).trim();
const endsAtOf = async (ctx) => (await get(ctx, "/api/me")).json.entitlement.trial.endsAt;
const toastText = (page) => page.evaluate(() => (document.getElementById("toast") || { textContent: "" }).textContent || "");
const msgText = async (page) => (await page.locator("#pf-body [data-pf-msg]").first().innerText()).trim();
const submitForm = async (page, name) => { await page.click('form[data-pf-form="' + name + '"] button[type=submit]'); await sleep(900); };
async function openAccountSheet(page) {
  if (await sheetOpen(page)) await closeSheet(page);
  await openMenu(page); await openCategory(page, "konto"); await menuAction(page, "pfAccount");
  await waitSheet(page, /Passwort ändern/);
}
// Zwei-Faktor-Codes: jeder Code darf nur einmal gelten – der Helfer wählt immer den nächsten noch ungenutzten Zeitschritt
function makeTotp(secret) {
  let last = 0;
  return async function next() {
    for (;;) {
      const now = (await dev("ping")).now;
      if (now % 30000 > 28500) { await sleep(1800); continue; }
      const step = Math.floor(now / 30000);
      const pick = Math.max(last + 1, step - 1);
      if (pick > step + 1) { await sleep(30000 - (now % 30000) + 400); continue; }
      last = pick;
      return (await dev("totp", { secret, offset: pick - step })).code;
    }
  };
}
const askClick = async (page, value) => { await page.waitForSelector('.pf-dialog-ov.open button[data-value="' + value + '"]', { timeout: 6000 }); await page.click('.pf-dialog-ov.open button[data-value="' + value + '"]'); await sleep(500); };

/* ============================================================================================================ */
section("Zeit-Manipulation am Gerät", async () => {
  const email = mail("zeit");
  const ctx = await newDevice(browser, { clock: 0 });
  await signupLogin(ctx, email);
  const { page, log } = await openIn(ctx, "/");
  await sleep(700);
  const d0 = await dbg(page), t0 = Date.now(), r0 = d0.remaining;
  check(d0.mode === "trial" && d0.pro === true && r0 > 6.99 * DAY, "Ausgangslage: Testphase aktiv, ≈ 7 Tage (" + (r0 / DAY).toFixed(3) + ")");
  const apiOff = async () => { const h = (r) => r.abort("internetdisconnected"); await ctx.route("**/api/**", h); return h; };
  const apiOn = async (h) => ctx.unroute("**/api/**", h);
  const reload = async () => { await page.reload({ waitUntil: "load" }); await L.waitBoot(page); await sleep(500); };

  // 1) Gerät 10 Tage zurückgestellt, ohne Internet → Testzeit wird NICHT länger
  let h = await apiOff();
  await page.evaluate((o) => window.__setOff(o), -10 * DAY);
  await reload();
  let d = await dbg(page);
  check(d.mode === "trial" && d.remaining <= r0 + 1500, "Uhr 10 Tage zurück (offline): Restzeit wird nicht länger (" + (d.remaining / DAY).toFixed(4) + " ≤ " + (r0 / DAY).toFixed(4) + " Tage)");
  check(d.remaining >= r0 - (Date.now() - t0) - 3000, "… und auch nicht kürzer als die echt vergangene Zeit");
  // 2) Gerät 10 Tage vorgestellt, ohne Internet → PRO wird vorsichtshalber gesperrt („Online prüfen“), nichts wird freigeschaltet
  await page.evaluate((o) => window.__setOff(o), 10 * DAY);
  await reload();
  d = await dbg(page);
  check(d.mode === "stale" && d.pro === false, "Uhr 10 Tage vor (offline): PRO gesperrt bis zur Online-Prüfung (Modus " + d.mode + ")");
  check((await pillText(page)) === "Online prüfen", "Kopfzeile zeigt „Online prüfen“");
  await openMenu(page); await openCategory(page, "daten"); await menuAction(page, "exportPdf");
  check(!(await sheetOpen(page)) || /online|Internet/i.test(await sheetText(page)), "PDF-Export ist gesperrt, mit Hinweis auf die Online-Prüfung");
  await closeSheet(page);
  // 3) wieder online → Serverzeit gewinnt, Restzeit stimmt wieder
  await apiOn(h);
  await triggerRefresh(page);
  d = await dbg(page);
  check(d.mode === "trial" && d.pro === true && Math.abs(d.remaining - (r0 - (Date.now() - t0))) < 20000, "wieder online: Serverzeit stellt die Restzeit richtig (" + (d.remaining / DAY).toFixed(4) + " Tage)");
  // 4) 72-Stunden-Offline-Frist
  await page.evaluate((o) => window.__setOff(o), 0);
  await reload();
  h = await apiOff();
  await page.evaluate((o) => window.__setOff(o), 50 * HOUR);
  await triggerTick(page);
  d = await dbg(page);
  check(d.mode === "trial" && d.pro === true, "50 Stunden offline: PRO gilt noch (Frist 72 h)");
  await page.evaluate((o) => window.__setOff(o), 73 * HOUR);
  await triggerTick(page);
  d = await dbg(page);
  check(d.mode === "stale" && d.pro === false, "73 Stunden offline: PRO gesperrt, bis wieder online geprüft wurde");
  await apiOn(h);
  await page.evaluate((o) => window.__setOff(o), 0);
  await triggerRefresh(page);
  d = await dbg(page);
  check(d.mode === "trial" && d.pro === true, "danach wieder online: PRO läuft weiter");
  check(relevantErrors(log).length === 0, "keine Skript-Fehler im Browser" + (relevantErrors(log).length ? ": " + relevantErrors(log).slice(0, 3).join(" | ") : ""));
  const endA = await endsAtOf(ctx);

  // 5) Browserdaten löschen / anderer Browser / Neuinstallation: dieselbe Restzeit (liegt auf dem Server)
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await ctx.clearCookies();
  await page.goto(ORIGIN + "/", { waitUntil: "load" }); await L.waitBoot(page); await sleep(500);
  d = await dbg(page);
  check(d.user === null && d.mode === "anon", "Browserdaten + Cookies gelöscht: abgemeldet, kein PRO");
  await uiLogin(page, email); await sleep(600);
  d = await dbg(page);
  check(d.mode === "trial" && Math.abs(d.remaining - (endA - Date.now())) < 20000, "nach erneutem Anmelden: dieselbe Testzeit wie vorher – kein neuer Start");
  const ctxB = await newDevice(browser, { clock: 0 });
  const lb = await post(ctxB, "/api/auth/login", { email, password: PW });
  check(lb.status === 200 && (await endsAtOf(ctxB)) === endA, "anderes Gerät/anderer Browser: gleiches Testphasen-Ende (Server)");
  // 6) Gerät mit falscher Uhr (±30 Tage) bekommt weder mehr noch weniger
  for (const off of [30 * DAY, -30 * DAY]) {
    const c = await newDevice(browser, { clock: off });
    await post(c, "/api/auth/login", { email, password: PW });
    const { page: p2 } = await openIn(c, "/"); await sleep(600);
    const x = await dbg(p2);
    check(x.mode === "trial" && Math.abs(x.remaining - (endA - Date.now())) < 20000, "Gerät mit Uhr " + (off > 0 ? "+30" : "−30") + " Tagen: Restzeit stimmt mit dem Server überein");
    await c.close();
  }
  await ctxB.close(); await ctx.close();
});

/* ============================================================================================================ */
section("Testphase nur einmal pro E-Mail", async () => {
  const base = "einmal-" + L.RUN;
  const email = base + "@example.com";
  const ctx = await newDevice(browser, { clock: undefined });
  const { page, log } = await openIn(ctx, "/");
  await uiRegister(page, email, PW, "Einmal Nutzer");
  await uiVerifyViaLink(page, email);
  check(/Testphase läuft/.test(await sheetText(page)), "1. Registrierung: Testphase startet");
  await page.click('[data-pf="login"]'); await sleep(300);
  await page.fill('input[name="password"]', PW); await page.click('form[data-pf-form="login"] button[type=submit]');
  await page.waitForFunction(() => window.__pfDebug().user !== null, null, { timeout: 10000 }); await sleep(900);
  check((await dbg(page)).mode === "trial", "angemeldet mit PRO-Testphase");
  await closeSheet(page);
  // Konto löschen (Oberfläche)
  await openMenu(page); await openCategory(page, "konto"); await menuAction(page, "pfAccount");
  await waitSheet(page, /Konto & Sicherheit/);
  await page.click('[data-pf="delete"]'); await sleep(400);
  await page.fill('input[name="password"]', PW);
  await page.click('form[data-pf-form="delete"] button[type=submit]'); await sleep(500);
  check(/bestätige|Haken/i.test(await page.locator("[data-pf-msg]").innerText()), "Löschen ohne Haken wird abgelehnt");
  await page.check('input[name="confirm"]');
  await page.click('form[data-pf-form="delete"] button[type=submit]');
  await page.waitForFunction(() => window.__pfDebug().user === null, null, { timeout: 10000 }); await sleep(600);
  check(!(await userRow(email)), "Konto ist beim Server gelöscht");
  check((await post(ctx, "/api/auth/login", { email, password: PW })).status === 401, "Anmeldung mit dem gelöschten Konto nicht mehr möglich");
  // erneut registrieren: gleiche Adresse, Großbuchstaben, +Zusatz → keine zweite Testphase
  for (const variant of [email, email.toUpperCase().replace("@EXAMPLE.COM", "@example.com"), base + "+zwei@example.com"]) {
    const ctx2 = await newDevice(browser, { clock: undefined });
    const { page: p2 } = await openIn(ctx2, "/");
    await uiRegister(p2, variant, PW, "Zweiter Versuch");
    await uiVerifyViaLink(p2, variant);
    check(/Konto bestätigt/.test(await sheetText(p2)) && /schon einmal genutzt/.test(await sheetText(p2)), "Neu registriert als „" + variant + "“: keine neue Testphase (Hinweis in der App)");
    await p2.click('[data-pf="login"]'); await sleep(300);
    await p2.fill('input[name="password"]', PW); await p2.click('form[data-pf-form="login"] button[type=submit]');
    await p2.waitForFunction(() => window.__pfDebug().user !== null, null, { timeout: 10000 }); await sleep(900);
    const d = await dbg(p2);
    check(d.mode === "free" && d.pro === false, "… Modus „Free“, PRO gesperrt (" + d.mode + ")");
    await closeSheet(p2);
    check((await pillText(p2)) === "Free · PRO holen", "… Kopfzeile: „Free · PRO holen“");
    await openMenu(p2); await openCategory(p2, "daten"); await menuAction(p2, "exportExcel");
    check(await sheetOpen(p2), "… Excel-Export gesperrt, PRO-Seite erscheint");
    await ctx2.close();
    // das Konto wieder entfernen, damit die nächste Variante dieselbe Ausgangslage hat
    const row = await userRow(variant.toLowerCase().replace(/\+.*@/, "@"));
    if (row) await dev("exec", { sql: "delete from users where id=?", args: [row.id] });
  }
  const led = await sqlOne("select count(*) n from trial_ledger");
  check(led.n >= 1, "Server merkt sich die genutzte Testphase (nur als Kürzel, ohne Klartext-Adresse)");
  const ledTxt = JSON.stringify(await dev("sql?q=" + encodeURIComponent("select * from trial_ledger"), undefined, "GET"));
  check(!ledTxt.includes(base), "… die Adresse steht dort nicht im Klartext");
  // eine ganz andere Adresse bekommt ihre Testphase normal
  const other = mail("andere");
  const c3 = await newDevice(browser, { clock: undefined });
  const { page: p3 } = await openIn(c3, "/");
  await uiRegister(p3, other, PW, "Andere"); await uiVerifyViaLink(p3, other);
  check(/Testphase läuft/.test(await sheetText(p3)), "andere Adresse: Testphase startet normal");
  check(relevantErrors(log).length === 0, "keine Skript-Fehler im Browser");
  await c3.close(); await ctx.close();
});

/* ============================================================================================================ */
section("Testphase abgelaufen", async () => {
  const email = mail("ablauf");
  const ctx = await newDevice(browser, {});
  const { page, log } = await openIn(ctx, "/");
  await uiRegister(page, email, PW, "Ablauf"); await uiVerifyViaLink(page, email);
  await plantLocalWork(page, "ABLAUF-DATEN");
  await uiLogin(page, email); await sleep(900); await closeSheet(page);
  check((await dbg(page)).mode === "trial", "Ausgangslage: Testphase läuft");
  check(await hasNote(page, "ABLAUF-DATEN"), "eigene Arbeitsdaten sind sichtbar");
  const before = await page.evaluate(() => Object.keys(localStorage).filter((k) => !/^sn_pf_/.test(k)).sort().join("|"));
  // Testphase endet (Serverseite) → die App erfährt es beim nächsten Abgleich
  await expireTrial(email);
  await triggerRefresh(page); await sleep(1500);
  let d = await dbg(page);
  check(d.mode === "expired" && d.pro === false, "nach Ablauf: Modus „expired“, PRO gesperrt");
  check(await sheetOpen(page) && /Testphase ist zu Ende/.test(await sheetText(page)), "Hinweis „Deine Testphase ist zu Ende“ erscheint von selbst");
  check(/unverändert/.test(await sheetText(page)), "… mit dem Satz, dass alle Daten unverändert da sind");
  check(/34,90/.test(await sheetText(page)) && /3,49/.test(await sheetText(page)), "… und der Upgrade-Seite mit beiden PayPal-Tarifen");
  const sub = page.locator('[data-pf="subscribe"]');
  check((await sub.count()) === 1 && (await sub.isEnabled()), "Abo-Knopf ist aktiv (PayPal bereit)");
  await page.screenshot({ path: OUT + "/c03-expired.png" });
  await closeSheet(page);
  check((await pillText(page)) === "Free · PRO holen", "Kopfzeile: „Free · PRO holen“");
  check(await hasNote(page, "ABLAUF-DATEN"), "Daten bleiben nach Ablauf erhalten (sichtbar)");
  check(await L.idbHasNote(page, "ABLAUF-DATEN"), "… und im lokalen Speicher");
  const after = await page.evaluate(() => Object.keys(localStorage).filter((k) => !/^sn_pf_/.test(k)).sort().join("|"));
  check(before === after, "keine App-Daten wurden gelöscht (lokale Schlüssel unverändert)");
  const me = await get(ctx, "/api/me");
  check(me.status === 200 && me.json.user.email === email, "weiterhin angemeldet (Konto bleibt)");
  // Funktionen: PRO gesperrt, kostenlose bleiben
  await openMenu(page); await openCategory(page, "daten");
  for (const [a, n] of [["exportPdf", "PDF-Export"], ["exportExcel", "Excel-Export"], ["exportPhotoPdf", "Foto-PDF"], ["openCloudBackups", "Cloud-Sicherungen"], ["syncNowAction", "Cloud-Sync"]]) {
    await menuAction(page, a);
    check(await sheetOpen(page) && /PRO/.test(await sheetText(page)), n + " nach Ablauf gesperrt (PRO-Seite)");
    await closeSheet(page); await openMenu(page); await openCategory(page, "daten");
  }
  const dl = page.waitForEvent("download", { timeout: 6000 }).catch(() => null);
  await menuAction(page, "exportCsv");
  check(!!(await dl), "CSV-Export bleibt kostenlos");
  const dl2 = page.waitForEvent("download", { timeout: 6000 }).catch(() => null);
  await menuAction(page, "createBackup");
  check(!!(await dl2), "Datensicherung als Datei bleibt kostenlos");
  await closeMenu(page);
  const ai = await post(ctx, "/api/ai", { text: "heute 7 bis 15 Uhr" });
  check(ai.status === 402 && ai.json.error === "pro_required", "Server: KI-Auswertung nach Ablauf gesperrt (402)");
  // Cloud-Anzeige in der Kopfzeile: ohne PRO führt sie zur PRO-Seite (Daten in der Cloud bleiben unangetastet)
  await page.click("#header-sync-status"); await sleep(800);
  check(await sheetOpen(page) && /PRO/.test(await sheetText(page)) && /Cloud-Sync ist in PRO/.test(await page.locator("#toast").innerText().catch(() => "")), "Tipp auf die Cloud-Anzeige: Hinweis „Cloud-Sync ist in PRO enthalten“ + PRO-Seite");
  await closeSheet(page);
  // nach Neuladen kommt der Hinweis nicht noch einmal von selbst
  await page.reload({ waitUntil: "load" }); await L.waitBoot(page); await sleep(1500);
  check(!(await sheetOpen(page)), "Ablauf-Hinweis wird nur einmal gezeigt (nicht nach jedem Neuladen)");
  check((await dbg(page)).mode === "expired", "nach Neuladen weiterhin „abgelaufen“ (kein Zurückspringen)");
  check(relevantErrors(log).length === 0, "keine Skript-Fehler im Browser" + (relevantErrors(log).length ? ": " + relevantErrors(log).slice(0, 3).join(" | ") : ""));
  await ctx.close();

  // Ablauf über die SERVERUHR (kein Eingriff in die Datenbank): 7 Tage + 1 Minute später
  const email2 = mail("serveruhr");
  const c2 = await newDevice(browser, {});
  await signupLogin(c2, email2);
  const { page: p2 } = await openIn(c2, "/"); await sleep(800);
  check((await dbg(p2)).mode === "trial", "Serveruhr-Test: Testphase läuft");
  try {
    await dev("clock", { advance: 7 * DAY + 60000 });
    await triggerRefresh(p2); await sleep(1200);
    d = await dbg(p2);
    check(d.mode === "expired" && d.pro === false, "7 Tage + 1 Minute Serverzeit später: abgelaufen, PRO gesperrt");
    const ai2 = await post(c2, "/api/ai", { text: "x" });
    check(ai2.status === 402, "… und serverseitig gesperrt");
  } finally { await dev("clock", { real: true }); }
  d = await dbg(p2);
  await c2.close();
});

/* ============================================================================================================ */
section("PayPal-Abo (nachgebaut)", async () => {
  const email = mail("paypal");
  const ctx = await newDevice(browser, {}, { paypal: true });
  await signupLogin(ctx, email); await expireTrial(email);
  const { page, log } = await openIn(ctx, "/"); await sleep(1500);
  check((await dbg(page)).mode === "expired", "Ausgangslage: Testphase vorbei, PRO gesperrt");
  if (!(await sheetOpen(page))) { await page.click("#pf-pill"); await waitSheet(page, /PRO/); }
  check((await page.locator('[data-plan="yearly"].on').count()) === 1, "Jahres-Tarif ist vorausgewählt");
  await page.click('[data-plan="monthly"]'); await sleep(200);
  check((await page.locator('[data-plan="monthly"].on').count()) === 1, "Monats-Tarif lässt sich wählen");
  await page.click('[data-plan="yearly"]');
  await Promise.all([page.waitForURL(/paypal\.com/, { timeout: 10000 }), page.click('[data-pf="subscribe"]')]);
  check(/paypal\.com/.test(page.url()), "Weiterleitung zu PayPal (Test-Seite)");
  const row = await sqlOne("select id, plan, status from subscriptions where user_id=(select id from users where email_norm='" + email + "')");
  check(row && row.plan === "yearly" && row.status === "approval_pending", "Server: Abo „wartet auf PayPal“ – noch nicht freigeschaltet");
  const calls = await dev("paypal/calls", undefined, "GET");
  check(calls.includes("POST /v1/billing/subscriptions"), "PayPal wurde angefragt (Abo angelegt, Freigabe-Adresse geliefert)");
  // Rückkehr OHNE bestätigte Zahlung
  await page.goto(ORIGIN + "/?paypal=return&subscription_id=" + encodeURIComponent(row.id) + "&ba_token=BA-" + row.id, { waitUntil: "load" });
  await L.waitBoot(page); await sleep(2500);
  check(!/subscription_id|ba_token|paypal=/.test(page.url()), "Rückkehr-Adresse ist aus der Adresszeile bereinigt");
  let d = await dbg(page);
  check(d.pro === false && d.mode !== "pro", "Rückkehr ohne bestätigte Zahlung: PRO bleibt gesperrt");
  check(/bestätigen|noch nicht/i.test(await sheetText(page)), "Hinweis „wir bestätigen die Zahlung“");
  // jetzt bestätigt PayPal (Abo aktiv + erste Zahlung) – die offene Seite fragt weiter nach und schaltet frei
  await dev("paypal/approve", { id: row.id });
  await dev("paypal/sale", { id: row.id, cents: 3490 });
  await page.waitForFunction(() => window.__pfDebug().pro === true, null, { timeout: 20000 });
  d = await dbg(page);
  check(d.mode === "pro" && d.ticket && d.ticket.src === "subscription", "nach Bestätigung durch PayPal: PRO frei (Quelle: Abo)");
  await waitSheet(page, /PRO ist freigeschaltet/);
  check(true, "Erfolgsmeldung „PRO ist freigeschaltet“");
  await page.click('[data-pf="close"]'); await sleep(600);
  check(/Dein Abo/.test(await sheetText(page)) && /Jährlich/.test(await sheetText(page)) && /Aktiv/.test(await sheetText(page)), "PRO-Seite zeigt das Abo: Jährlich · Aktiv");
  await page.screenshot({ path: OUT + "/c04-sub-active.png" });
  await closeSheet(page);
  check((await pillText(page)) === "PRO", "Kopfzeile: „PRO“");
  const dbrow = await sqlOne("select status, paid_until, access_until from subscriptions where id='" + row.id + "'");
  check(dbrow.status === "active" && dbrow.access_until > Date.now() + 300 * DAY, "Server: Abo aktiv, Zugang ≈ 1 Jahr");
  // Kündigen
  await openMenu(page); await openCategory(page, "konto"); await menuAction(page, "pfPro"); await waitSheet(page, /Dein Abo/);
  await page.click('[data-pf="cancelsub"]'); await sleep(500);
  await page.locator(".pf-dialog-ov button", { hasText: "Abo kündigen" }).first().click(); await sleep(1500);
  check(/gekündigt/i.test(await sheetText(page)), "Kündigung in der App: Hinweis „Abo gekündigt“");
  d = await dbg(page);
  check(d.pro === true, "nach Kündigung bleibt PRO bis zum Ende des bezahlten Zeitraums");
  const c2 = await sqlOne("select status from subscriptions where id='" + row.id + "'");
  check(c2.status === "cancelled", "Server: Status „gekündigt“");
  await closeSheet(page);
  // Abbruch bei PayPal
  const e2 = mail("pp-abbruch");
  const ctx2 = await newDevice(browser, {}, { paypal: true });
  await signupLogin(ctx2, e2); await expireTrial(e2);
  const { page: p2 } = await openIn(ctx2, "/?paypal=cancel"); await sleep(1500);
  check(!/paypal=/.test(p2.url()), "Abbruch-Adresse bereinigt");
  check(/abgebrochen/i.test(await p2.locator("#toast").innerText().catch(() => "")), "Abbruch bei PayPal: freundlicher Hinweis („Zahlung abgebrochen – es wurde nichts berechnet“)");
  check((await dbg(p2)).pro === false, "nach Abbruch: PRO bleibt gesperrt, nichts berechnet");
  // fremde Abo-Nummer einsetzen → nicht freischaltbar
  await p2.goto(ORIGIN + "/?paypal=return&subscription_id=" + encodeURIComponent(row.id), { waitUntil: "load" }); await L.waitBoot(p2); await sleep(3500);
  check((await dbg(p2)).pro === false, "fremde Abo-Nummer in der Rückkehr-Adresse schaltet nichts frei");
  check(/Kein Abo gefunden|nicht|Zahlung/i.test(await sheetText(p2)), "… mit verständlichem Hinweis (" + (await sheetText(p2)).replace(/\s+/g, " ").slice(0, 60) + "…)");
  // Rückkehr ohne Anmeldung
  const ctx3 = await newDevice(browser, {}, { paypal: true });
  const { page: p3 } = await openIn(ctx3, "/?paypal=return&subscription_id=I-FREMD"); await sleep(1200);
  check(/Anmelden|anmelden/.test(await sheetText(p3)) && (await dbg(p3)).pro === false, "Rückkehr ohne Anmeldung: Aufforderung zur Anmeldung, PRO gesperrt");
  check(relevantErrors(log).length === 0, "keine Skript-Fehler im Browser" + (relevantErrors(log).length ? ": " + relevantErrors(log).slice(0, 3).join(" | ") : ""));
  for (const c of [ctx, ctx2, ctx3]) await c.close();
});

/* ============================================================================================================ */
section("Aktivierungscodes", async () => {
  const admin = await L.getAdminCtx(browser);
  const mk = async (body) => { const r = await post(admin, "/api/admin/codes/create", body); if (r.status !== 200) throw new Error("Code erzeugen: " + JSON.stringify(r)); return r.json; };
  const b30 = await mk({ type: "THIRTY_DAYS", count: 3, note: "e2e" });
  const life = await mk({ type: "LIFETIME", count: 1, note: "e2e" });
  const codes = b30.codes;
  check(codes.length === 3 && /^PRO-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(codes[0]), "Admin hat Codes erzeugt: " + codes[0]);
  const mkUser = async (name) => { const e = mail(name); const c = await newDevice(browser, {}); await signupLogin(c, e); await expireTrial(e); const o = await openIn(c, "/"); await sleep(1300); await closeSheet(o.page); return { e, c, page: o.page, log: o.log }; };
  const u1 = await mkUser("code1");
  check((await dbg(u1.page)).mode === "expired", "Nutzer 1: Testphase vorbei, PRO gesperrt");
  await openMenu(u1.page); await openCategory(u1.page, "konto"); await menuAction(u1.page, "pfRedeem"); await waitSheet(u1.page, /Code einlösen/);
  // zu kurz
  await u1.page.fill('input[name="code"]', "pro-7kx9"); await u1.page.click('form[data-pf-form="redeem"] button[type=submit]'); await sleep(600);
  check(/vollständigen Code/.test(await u1.page.locator("[data-pf-msg]").innerText()), "zu kurzer Code: Hinweis, nichts wird gesendet");
  // falsch
  await u1.page.fill('input[name="code"]', "PRO-AAAA-BBBB-CCCC"); await u1.page.click('form[data-pf-form="redeem"] button[type=submit]'); await sleep(900);
  check(/ungültig|nicht|gefunden/i.test(await u1.page.locator("[data-pf-msg]").innerText()) && (await dbg(u1.page)).pro === false, "falscher Code: verständliche Fehlermeldung, kein PRO");
  // richtig, mit Kleinbuchstaben und Leerzeichen getippt → wird automatisch formatiert
  const typed = codes[0].toLowerCase().replace(/-/g, " ");
  await u1.page.fill('input[name="code"]', ""); await u1.page.type('input[name="code"]', typed, { delay: 15 });
  check((await u1.page.inputValue('input[name="code"]')) === codes[0], "Code wird beim Tippen automatisch formatiert (PRO-XXXX-XXXX-XXXX)");
  await u1.page.click('form[data-pf-form="redeem"] button[type=submit]'); await sleep(1500);
  let d = await dbg(u1.page);
  check(d.pro === true && d.mode === "pro" && d.ticket.src === "license", "richtiger Code: PRO frei (Quelle: Lizenz)");
  check(/30 DAYS PRO/.test(await sheetText(u1.page)) || /Code eingelöst/.test(await sheetText(u1.page)), "Bestätigung mit Lizenzname");
  await u1.page.screenshot({ path: OUT + "/c05-code-redeemed.png" });
  await closeSheet(u1.page);
  check(/^PRO/.test(await pillText(u1.page)) && !/Test/.test(await pillText(u1.page)), "Kopfzeile: „PRO“ (keine Testphase)");
  await openMenu(u1.page); await openCategory(u1.page, "konto");
  check(/PRO-Lizenz bis/.test(await u1.page.locator('.menu-cat[data-cat="konto"] .menu-cat-inner').innerText()), "Konto-Menü: „PRO-Lizenz bis …“");
  await closeMenu(u1.page);
  // Einmalig: derselbe Code bei Nutzer 2
  const u2 = await mkUser("code2");
  const dbl = await post(u2.c, "/api/codes/redeem", { code: codes[0] });
  check(dbl.status === 409 && dbl.json.error === "code_used", "derselbe Code ein zweites Mal: abgelehnt (einmalig)");
  await openMenu(u2.page); await openCategory(u2.page, "konto"); await menuAction(u2.page, "pfRedeem"); await waitSheet(u2.page, /Code einlösen/);
  await u2.page.fill('input[name="code"]', codes[0]); await u2.page.click('form[data-pf-form="redeem"] button[type=submit]'); await sleep(1000);
  check(/eingelöst|verwendet/i.test(await u2.page.locator("[data-pf-msg]").innerText()) && (await dbg(u2.page)).pro === false, "… auch in der App mit klarer Meldung, kein PRO");
  // Code löschen → Lizenz von Nutzer 1 bleibt
  const list = await get(admin, "/api/admin/codes");
  const used = (list.json.codes || []).find((c) => c.usedBy && c.usedBy.some && c.usedBy.some((u) => /code1/.test(JSON.stringify(u)))) || (list.json.codes || []).find((c) => c.uses > 0);
  check(!!used, "Admin sieht den eingelösten Code (ohne Klartext)");
  const del = await post(admin, "/api/admin/codes/delete", { ids: [used.id] });
  check(del.status === 200, "Admin löscht den eingelösten Code");
  const m1 = await get(u1.c, "/api/me");
  check(m1.json.entitlement.pro === true && m1.json.entitlement.source === "license", "Lizenz von Nutzer 1 bleibt trotz gelöschtem Code bestehen");
  // widerrufener Code
  const list2 = await get(admin, "/api/admin/codes");
  const target = (list2.json.codes || []).find((c) => String(c.hint || "").startsWith(codes[1].slice(0, 8)) && String(c.hint || "").endsWith(codes[1].slice(-2)));
  check(!!target && target.uses === 0, "Admin findet den unbenutzten Code über seine Kennung (" + (target && target.hint) + ")");
  await post(admin, "/api/admin/codes/revoke", { ids: [target.id] });
  const rev = await post(u2.c, "/api/codes/redeem", { code: codes[1] });
  check(rev.status >= 400 && rev.json && rev.json.ok === false, "widerrufener Code lässt sich nicht einlösen (" + rev.status + " " + (rev.json && rev.json.error) + ")");
  // Lifetime
  const r3 = await post(u2.c, "/api/codes/redeem", { code: life.codes[0] });
  await u2.page.reload({ waitUntil: "load" }); await L.waitBoot(u2.page); await sleep(800);
  d = await dbg(u2.page);
  check(r3.status === 200 && d.pro === true && d.ticket.until == null, "LIFETIME-Code: unbegrenzt PRO (ohne Ablaufdatum)");
  await openMenu(u2.page); await openCategory(u2.page, "konto");
  check(/unbegrenzt/.test(await u2.page.locator('.menu-cat[data-cat="konto"] .menu-cat-inner').innerText()), "Konto-Menü: „PRO-Lizenz (unbegrenzt)“");
  // Ratenbegrenzung gegen Raten
  let limited = false;
  const u3 = await mkUser("code3");
  for (let i = 0; i < 30 && !limited; i++) { const r = await post(u3.c, "/api/codes/redeem", { code: "PRO-ZZZZ-" + String(1000 + i) + "-AAAA".slice(0, 0) + "XXXX" }); if (r.status === 429) limited = true; }
  check(limited, "wiederholtes Raten von Codes wird begrenzt (429)");
  check(relevantErrors(u1.log).length === 0 && relevantErrors(u2.log).length === 0, "keine Skript-Fehler im Browser");
  for (const u of [u1, u2, u3]) await u.c.close();
  await admin.close();
});

/* ============================================================================================================ */
/* ============================================================================================================ */
section("Konto & Sicherheit", async () => {
  const email = mail("konto"), NEWPW = "Noch-sicherer-Satz-42", NEWPW2 = "Dritter-Satz-fuer-Test-77";
  const A = await newDevice(browser, {});
  await signupLogin(A, email, undefined, "Konto Tester");
  const { page, log } = await openIn(A, "/");
  await sleep(700);
  const B = await newDevice(browser, {});
  check((await post(B, "/api/auth/login", { email, password: PW })).status === 200, "zweites Gerät ist mit demselben Konto angemeldet");

  // ---- Konto-Seite und Name
  await openAccountSheet(page);
  const txt = await sheetText(page);
  check(txt.includes(email) && /Passwort ändern/i.test(txt) && /Zwei-Faktor-Anmeldung: aus/i.test(txt) && /Geräte & Anmeldungen/i.test(txt) && /Kontodaten herunterladen/i.test(txt) && /Konto endgültig löschen/i.test(txt), "Konto-Seite: E-Mail, Passwort, Zwei-Faktor, Geräte, Datenexport, Konto löschen");
  check(!/Admin-Bereich öffnen/.test(txt), "normaler Nutzer: kein Admin-Knopf");
  check(/Deine Arbeitszeit-Daten liegen nie auf unserem Server/.test(txt), "Datenschutz-Hinweis: Arbeitszeit-Daten liegen nicht auf dem Server");
  await page.screenshot({ path: OUT + "/f01-account.png" });
  await page.fill('form[data-pf-form="name"] input[name="name"]', "Konto Neu");
  await submitForm(page, "name");
  check(/Name gespeichert/.test(await msgText(page)), "Name speichern: Bestätigung in der App");
  check((await get(A, "/api/me")).json.user.name === "Konto Neu", "… und auf dem Server gespeichert");

  // ---- Passwort ändern
  await page.click('[data-pf="password"]'); await waitSheet(page, /Aktuelles Passwort/);
  const pwForm = async (cur, n1, n2) => { await page.fill('input[name="current"]', cur); await page.fill('input[name="next"]', n1); await page.fill('input[name="next2"]', n2); await submitForm(page, "password"); return msgText(page); };
  let m = await pwForm("falsches-Passwort-1", NEWPW, NEWPW);
  check(/stimmt nicht/i.test(m), "falsches aktuelles Passwort: abgelehnt („" + m + "“)");
  m = await pwForm(PW, "kurz", "kurz");
  check(/mindestens 10/i.test(m), "zu kurzes neues Passwort: abgelehnt („" + m + "“)");
  m = await pwForm(PW, NEWPW, "Anderes-Passwort-123");
  check(/nicht gleich/i.test(m), "Wiederholung stimmt nicht überein: abgelehnt („" + m + "“)");
  check((await get(B, "/api/me")).status === 200, "nach den Fehlversuchen ist das andere Gerät noch angemeldet");
  m = await pwForm(PW, NEWPW, NEWPW);
  check(/Passwort geändert/.test(m), "Passwort ändern: Bestätigung („" + m + "“)");
  check((await get(B, "/api/me")).status === 401, "das andere Gerät wurde abgemeldet (Sitzung ungültig)");
  check((await get(A, "/api/me")).status === 200 && (await dbg(page)).user === email, "dieses Gerät bleibt angemeldet");
  const C = await newDevice(browser, {});
  check((await post(C, "/api/auth/login", { email, password: PW })).status >= 400, "altes Passwort funktioniert nicht mehr");
  check((await post(C, "/api/auth/login", { email, password: NEWPW })).status === 200, "neues Passwort funktioniert");
  const mails = await dev("mails?to=" + encodeURIComponent(email.toLowerCase()), undefined, "GET");
  check(mails.some((x) => /Passwort wurde geändert/.test(x.subject)), "Hinweis-E-Mail „Dein Passwort wurde geändert“ wurde versendet");

  // ---- Geräte & Anmeldungen
  await page.click("#pf-back"); await sleep(400);
  await page.click('[data-pf="sessions"]'); await waitSheet(page, /dieses Gerät/);
  await sleep(500);
  check((await page.locator(".pf-li").count()) === 2 && (await page.locator(".pf-badge", { hasText: "dieses Gerät" }).count()) === 1, "Geräteliste: 2 Geräte, eines als „dieses Gerät“ markiert");
  check(await page.locator('[data-pf="others"]').isVisible(), "„Auf allen anderen Geräten abmelden“ ist sichtbar");
  const D = await newDevice(browser, {});
  await post(D, "/api/auth/login", { email, password: NEWPW });
  await page.click("#pf-back"); await sleep(300); await page.click('[data-pf="sessions"]'); await sleep(800);
  check((await page.locator(".pf-li").count()) === 3, "ein weiteres Gerät erscheint in der Liste (3)");
  await page.screenshot({ path: OUT + "/f02-sessions.png" });
  const revokeBtns = page.locator("[data-revoke]");
  check((await revokeBtns.count()) === 2 && (await page.locator(".pf-li", { hasText: "dieses Gerät" }).locator("[data-revoke]").count()) === 0, "das eigene Gerät hat keinen „Abmelden“-Knopf");
  await revokeBtns.first().click(); await sleep(900);
  check(/Gerät abgemeldet/.test(await msgText(page)) && (await page.locator(".pf-li").count()) === 2, "ein Gerät einzeln abmelden: Liste schrumpft auf 2");
  const stC = (await get(C, "/api/me")).status, stD = (await get(D, "/api/me")).status;
  check((stC === 401) !== (stD === 401), "genau eines der beiden anderen Geräte ist danach abgemeldet (" + stC + "/" + stD + ")");
  await page.click('[data-pf="others"]'); await sleep(1000);
  check(/Alle anderen Geräte wurden abgemeldet/.test(await msgText(page)) && (await page.locator(".pf-li").count()) === 1, "„Auf allen anderen Geräten abmelden“: nur noch dieses Gerät");
  check((await get(C, "/api/me")).status === 401 && (await get(D, "/api/me")).status === 401 && (await get(A, "/api/me")).status === 200, "andere Geräte 401, dieses Gerät bleibt angemeldet");

  // ---- Zwei-Faktor einrichten (über die Oberfläche)
  await page.click("#pf-back"); await sleep(300);
  await page.click('[data-pf="totp"]'); await waitSheet(page, /Einrichtung starten/);
  await page.click('[data-pf="start"]'); await waitSheet(page, /Schlüssel zum Eintippen/);
  const secret = (await page.locator("[data-pf-secret]").innerText()).replace(/\s+/g, "");
  check(/^[A-Z2-7]{16,}$/.test(secret), "Schlüssel wird angezeigt (Base32, " + secret.length + " Zeichen)");
  check(((await page.locator('a[href^="otpauth://totp/"]').getAttribute("href")) || "").includes("secret=" + secret), "Knopf „In Authenticator-App öffnen“ enthält den otpauth-Link");
  await page.screenshot({ path: OUT + "/f03-totp-setup.png" });
  await page.fill('form[data-pf-form="on"] input[name="code"]', "000000"); await submitForm(page, "on");
  check(/stimmt nicht/i.test(await msgText(page)) && (await get(A, "/api/me")).json.user.totpEnabled === false, "falscher Code beim Einrichten: abgelehnt, Zwei-Faktor bleibt aus");
  const totp = makeTotp(secret);
  await page.fill('form[data-pf-form="on"] input[name="code"]', await totp()); await submitForm(page, "on");
  check(/Zwei-Faktor-Anmeldung ist jetzt aktiv/.test(await toastText(page)) && (await get(A, "/api/me")).json.user.totpEnabled === true, "richtiger Code: Zwei-Faktor ist aktiv");
  check(/Zwei-Faktor-Anmeldung: an/i.test(await sheetText(page)), "Konto-Seite zeigt „Zwei-Faktor-Anmeldung: an“");

  // ---- Abmelden und mit Zwei-Faktor wieder anmelden
  await closeSheet(page); await openMenu(page); await openCategory(page, "konto"); await menuAction(page, "pfLogout");
  await askClick(page, "keep"); await sleep(800);
  check((await dbg(page)).user === null && (await get(A, "/api/me")).status === 401, "Abmelden: Konto ist weg, Sitzung beendet");
  check(/Abgemeldet/.test(await toastText(page)), "Hinweis „Abgemeldet“");
  await page.click("#pf-pill"); await waitSheet(page, /Anmelden/);
  await page.fill('input[name="email"]', email); await page.fill('input[name="password"]', NEWPW);
  await submitForm(page, "login");
  check(await page.locator('[data-pf-totp]:not([hidden])').count() === 1 && /Code/i.test(await msgText(page)), "Anmeldung: Feld für den Zwei-Faktor-Code erscheint („" + (await msgText(page)) + "“)");
  check((await dbg(page)).user === null, "… noch ohne Zugang");
  await page.fill('input[name="totp"]', "000000"); await submitForm(page, "login");
  check(/stimmt nicht|verwendet/i.test(await msgText(page)) && (await dbg(page)).user === null, "falscher Zwei-Faktor-Code: abgelehnt („" + (await msgText(page)) + "“)");
  await page.fill('input[name="totp"]', await totp()); await submitForm(page, "login");
  await page.waitForFunction(() => window.__pfDebug().user !== null, null, { timeout: 8000 }); await sleep(700);
  check((await dbg(page)).user === email, "mit richtigem Code angemeldet");

  // ---- Datenexport
  await openAccountSheet(page);
  const dl = page.waitForEvent("download", { timeout: 8000 }).catch(() => null);
  await page.click('[data-pf="export"]');
  const d1 = await dl;
  check(!!d1 && d1.suggestedFilename() === "stundennachweis-konto-export.json", "Export: Datei „stundennachweis-konto-export.json“ wird geladen");
  if (d1) {
    const raw = fs.readFileSync(await d1.path(), "utf8");
    let j = null; try { j = JSON.parse(raw); } catch (e) { j = null; }
    check(!!j && j.konto && j.konto.email === email && j.testphase && j.berechtigung && Array.isArray(j.geraete), "Export enthält Konto, Testphase, Berechtigung und Geräte");
    check(!/pw_hash|totp_secret|\$pbkdf2|pbkdf2|tokenhash|token_hash|"password"/i.test(raw) && !raw.includes(secret) && !raw.includes(NEWPW), "Export enthält weder Passwort(-Hash) noch Zwei-Faktor-Schlüssel");
    check(/nie auf diesem Server/.test(raw), "Export weist darauf hin, dass Arbeitszeitdaten nie auf dem Server liegen");
  }

  // ---- Zwei-Faktor ausschalten
  await page.click('[data-pf="totp"]'); await waitSheet(page, /Aktiv\./);
  await page.fill('form[data-pf-form="off"] input[name="password"]', "falsch-falsch-1234"); await page.fill('form[data-pf-form="off"] input[name="code"]', await totp()); await submitForm(page, "off");
  check((await get(A, "/api/me")).json.user.totpEnabled === true, "Ausschalten mit falschem Passwort: bleibt aktiv („" + (await msgText(page)) + "“)");
  await page.fill('form[data-pf-form="off"] input[name="password"]', NEWPW); await page.fill('form[data-pf-form="off"] input[name="code"]', await totp()); await submitForm(page, "off");
  check((await get(A, "/api/me")).json.user.totpEnabled === false && /ausgeschaltet/.test(await toastText(page)), "Ausschalten mit Passwort + Code: Zwei-Faktor ist aus");

  // ---- Passwort vergessen → Link aus der E-Mail → neues Passwort
  await closeSheet(page); await openMenu(page); await openCategory(page, "konto"); await menuAction(page, "pfLogout"); await askClick(page, "keep"); await sleep(600);
  await page.click("#pf-pill"); await waitSheet(page, /Anmelden/);
  await page.click('[data-pf="forgot"]'); await waitSheet(page, /Passwort vergessen/);
  await page.fill('form[data-pf-form="forgot"] input[name="email"]', "niemand-" + email); await submitForm(page, "forgot");
  const neutral = await msgText(page);
  check(/Falls ein Konto mit dieser Adresse existiert/.test(neutral), "unbekannte Adresse: neutrale Antwort, verrät nicht, ob es ein Konto gibt");
  check((await dev("mails?to=" + encodeURIComponent(("niemand-" + email).toLowerCase()), undefined, "GET")).length === 0, "… und es wird keine E-Mail verschickt");
  await page.fill('form[data-pf-form="forgot"] input[name="email"]', email); await submitForm(page, "forgot");
  check((await msgText(page)) === neutral, "bekannte Adresse: gleiche Antwort wie bei unbekannter");
  const tok = await lastToken(email, "reset");
  check(!!tok, "E-Mail mit Link zum Zurücksetzen wurde verschickt");
  await page.goto(ORIGIN + "/?reset=" + encodeURIComponent(tok), { waitUntil: "load" }); await L.waitBoot(page);
  await waitSheet(page, /Neues Passwort/);
  check(!/[?&]reset=/.test(page.url()), "Reset-Code ist aus der Adresszeile entfernt");
  const rs = async (a, b) => { await page.fill('form[data-pf-form="reset"] input[name="password"]', a); await page.fill('form[data-pf-form="reset"] input[name="password2"]', b); await submitForm(page, "reset"); return msgText(page); };
  check(/mindestens 10/.test(await rs("kurz", "kurz")), "Zurücksetzen: zu kurzes Passwort abgelehnt");
  check(/nicht gleich/.test(await rs(NEWPW2, "Etwas-Anderes-123")), "Zurücksetzen: ungleiche Wiederholung abgelehnt");
  await rs(NEWPW2, NEWPW2);
  await waitSheet(page, /Anmelden/); await sleep(300);
  check(/Passwort geändert/.test(await msgText(page)), "Zurücksetzen: Erfolgsmeldung auf der Anmeldeseite");
  check((await get(A, "/api/me")).status === 401, "beim Zurücksetzen werden alle Sitzungen beendet");
  check((await post(C, "/api/auth/login", { email, password: NEWPW })).status >= 400 && (await post(C, "/api/auth/login", { email, password: NEWPW2 })).status === 200, "nur das neue Passwort gilt");
  // der Link funktioniert nur einmal
  await page.goto(ORIGIN + "/?reset=" + encodeURIComponent(tok), { waitUntil: "load" }); await L.waitBoot(page); await waitSheet(page, /Neues Passwort/);
  check(/ungültig|abgelaufen/i.test(await rs("Wieder-ein-neuer-Satz-1", "Wieder-ein-neuer-Satz-1")), "der Reset-Link ist nur einmal verwendbar („" + (await msgText(page)) + "“)");
  await page.fill('form[data-pf-form="reset"] input[name="password"]', ""); await closeSheet(page);

  // ---- Konto löschen (über die Oberfläche)
  // Ratenbegrenzung gezielt auslösen (der Server zählt in festen 15-Minuten-Fenstern; auf zufällig angesammelte Zähler darf sich der Test nicht verlassen):
  // zuerst Zähler leeren, dann falsche Anmeldungen für dieselbe Adresse senden, bis der Server mit 429 antwortet – danach muss die App die Sperre verständlich anzeigen.
  await dev("exec", { sql: "delete from rate_limits" });
  let lockedAfter = 0;
  for (let i = 1; i <= 12 && !lockedAfter; i++) { const r = await post(C, "/api/auth/login", { email, password: "falsch-falsch-" + i + "-xyz" }); if (r.status === 429) lockedAfter = i; }
  check(lockedAfter >= 2 && lockedAfter <= 11, "Server: falsche Anmeldungen für dieselbe Adresse werden nach höchstens 10 Versuchen gesperrt (429 beim " + lockedAfter + ". Versuch)");
  await page.click("#pf-pill"); await waitSheet(page, /Anmelden/);
  await page.fill('input[name="email"]', email); await page.fill('input[name="password"]', NEWPW2); await submitForm(page, "login");
  check(/Zu viele Versuche/.test(await msgText(page)) && (await dbg(page)).user === null, "zu viele Anmeldeversuche in kurzer Zeit: verständliche Sperr-Meldung, kein Zugang („" + (await msgText(page)) + "“)");
  await dev("exec", { sql: "delete from rate_limits" });
  await submitForm(page, "login");
  await page.waitForFunction(() => window.__pfDebug().user !== null, null, { timeout: 8000 }); await sleep(900);
  await openAccountSheet(page);
  await page.click('[data-pf="delete"]'); await waitSheet(page, /Das kann nicht rückgängig/);
  await page.screenshot({ path: OUT + "/f04-delete.png" });
  await page.fill('form[data-pf-form="delete"] input[name="password"]', "falsch-falsch-1234"); await page.check('form[data-pf-form="delete"] input[name="confirm"]'); await submitForm(page, "delete");
  check((await userRow(email.toLowerCase())) !== null, "Löschen mit falschem Passwort: Konto bleibt bestehen („" + (await msgText(page)) + "“)");
  await page.fill('form[data-pf-form="delete"] input[name="password"]', NEWPW2); await page.uncheck('form[data-pf-form="delete"] input[name="confirm"]'); await submitForm(page, "delete");
  check(/Haken/.test(await msgText(page)) && (await userRow(email.toLowerCase())) !== null, "Löschen ohne Bestätigungs-Haken: abgelehnt");
  await page.check('form[data-pf-form="delete"] input[name="confirm"]'); await submitForm(page, "delete"); await sleep(600);
  check((await userRow(email.toLowerCase())) === null, "Konto gelöscht: Datensatz ist weg");
  check((await dbg(page)).user === null && /Konto wurde gelöscht/.test(await toastText(page)), "App zeigt „Dein Konto wurde gelöscht“ und ist abgemeldet");
  check((await post(C, "/api/auth/login", { email, password: NEWPW2 })).status >= 400, "Anmeldung mit dem gelöschten Konto nicht mehr möglich");
  check((await dev("mails?to=" + encodeURIComponent(email.toLowerCase()), undefined, "GET")).some((x) => /Konto wurde gelöscht/.test(x.subject)), "Bestätigungs-E-Mail „Dein Konto wurde gelöscht“ wurde versendet");
  check(relevantErrors(log).length === 0, "keine Skript-Fehler im Browser" + (relevantErrors(log).length ? ": " + relevantErrors(log).join(" | ") : ""));
  for (const x of [A, B, C, D]) await x.close();
});

/* ============================================================================================================ */
for (const [name, fn] of sections) {
  if (only && !name.toLowerCase().includes(only.toLowerCase())) continue;
  console.log("\n" + name);
  try { await fn(); } catch (e) { check(false, "ABBRUCH im Abschnitt „" + name + "“: " + (e && e.message)); console.log(e && e.stack ? e.stack.split("\n").slice(0, 5).join("\n") : e); }
}
await browser.close();
process.exit(summary("Client-E2E Teil 2") ? 1 : 0);
