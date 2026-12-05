// Browser-Test der Entwickler-Seite /entwickler (nur Testumgebung): Anmeldung, Prüfliste, Schlüssel-Erzeugung, Zwischenablage, Abmelden/Inaktivität, Layout, Netzwerk.
// Voraussetzung: Test-Server läuft auf ORIGIN (Standard http://localhost:8787, ENVIRONMENT=staging). Im Test-Bau gilt der Test-Zugang (Passwort „TEST-ZUGANG-NUR-FUER-TESTS“).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium, ORIGIN, newContext, check, summary, sleep, watch } from "./lib.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = process.env.SHOTS || ((process.env.TMPDIR || "/tmp") + "/stundennachweis-shots");
fs.mkdirSync(SHOTS, { recursive: true });
const TESTPW = "TEST-ZUGANG-NUR-FUER-TESTS";
const PERM = { permissions: ["clipboard-read", "clipboard-write"] };
const browser = await chromium.launch();

const realCfg = await (await fetch(ORIGIN + "/api/config")).json();
const clone = (o) => JSON.parse(JSON.stringify(o));
async function open(ctx, opts) {
  opts = opts || {};
  const page = await ctx.newPage();
  const log = watch(page);
  const reqs = []; page.on("request", (r) => reqs.push(new URL(r.url()).origin + new URL(r.url()).pathname));
  if (opts.config) await page.route("**/api/config", (r) => opts.config === "abort" ? r.abort() : r.fulfill(typeof opts.config === "function" ? opts.config() : { status: opts.status || 200, contentType: "application/json", body: JSON.stringify(opts.config) }));
  await page.goto(ORIGIN + "/entwickler", { waitUntil: "load" });
  return { page, log, reqs };
}
async function login(page, user, pw) {
  await page.fill("#u", user); await page.fill("#p", pw); await page.click("#lbtn");
}
const rows = (page) => page.$$eval("#rows li", (lis) => lis.map((li) => ({ cls: li.className, title: li.querySelector("b").textContent, detail: li.querySelector(".d").textContent, hint: (li.querySelector(".h") || {}).textContent || "", chip: li.querySelector(".chip").textContent })));
const row = (rs, t) => rs.find((r) => r.title.indexOf(t) === 0) || {};
async function loggedIn(page) { await page.waitForSelector("#app:not([hidden])", { timeout: 8000 }); await page.waitForFunction(() => !document.querySelector("#sum .spin"), null, { timeout: 8000 }); }
const clip = (page) => page.evaluate(() => navigator.clipboard.readText().catch(() => null));

console.log("\nEntwickler-Seite · Anmeldung");
{
  const ctx = await newContext(browser, Object.assign({ viewport: { width: 390, height: 844 } }, PERM));
  const { page, log, reqs } = await open(ctx);
  const t0 = await page.evaluate(() => ({ gate: !document.getElementById("gate").hidden, app: document.getElementById("app").hidden, out: document.getElementById("logout").hidden, title: document.title, txt: document.body.innerText }));
  check(t0.gate && t0.app && t0.out, "Beim Öffnen sieht man nur die Anmeldung (Entwickler-Bereich und „Abmelden“ sind verborgen)");
  check(/TESTUMGEBUNG/.test(t0.txt) && /Anmelden/.test(t0.txt), "Hinweis „Testumgebung“ und Anmeldung sichtbar");
  check(!/Schlüssel erzeugen|PEPPER/.test(await page.evaluate(() => Array.from(document.querySelectorAll("#gate")).map((n) => n.innerText).join(" "))), "In der Anmeldung steht nichts vom Entwickler-Bereich");
  await page.screenshot({ path: SHOTS + "/dev-login-mobile.png" });
  // falsche Eingaben
  await login(page, "entwickler", "FALSCHES-PASSWORT"); await page.waitForSelector("#lerr:not([hidden])");
  check(/stimmt nicht/.test(await page.textContent("#lerr")) && await page.evaluate(() => document.getElementById("app").hidden), "Falsches Passwort: Fehlermeldung, Bereich bleibt verborgen");
  check((await page.inputValue("#p")) === "", "Falsches Passwort: das Passwortfeld wird geleert");
  await login(page, "admin", TESTPW); await page.waitForFunction(() => /stimmt nicht/.test(document.getElementById("lerr").textContent) && !document.getElementById("lbtn").disabled);
  check(await page.evaluate(() => document.getElementById("app").hidden), "Richtiges Passwort, falscher Benutzername: kein Zutritt");
  await login(page, "", ""); await page.waitForFunction(() => !document.getElementById("lbtn").disabled && /stimmt nicht/.test(document.getElementById("lerr").textContent));
  check(await page.evaluate(() => document.getElementById("app").hidden), "Leere Eingabe: kein Zutritt");
  // Sperre nach 5 Fehlversuchen
  for (let i = 0; i < 5; i++) { await login(page, "entwickler", "NOPE-" + i); await page.waitForFunction(() => !document.getElementById("lbtn").disabled); }
  const lock = await page.textContent("#lerr");
  check(/Zu viele Versuche/.test(lock), "Nach 5 Fehlversuchen: „Zu viele Versuche“ (kurze Sperre)");
  await login(page, "entwickler", TESTPW); await sleep(300);
  check(await page.evaluate(() => document.getElementById("app").hidden) && /Zu viele Versuche/.test(await page.textContent("#lerr")), "Während der Sperre kommt auch das richtige Passwort nicht durch");
  const noPw = await page.evaluate(() => ({ url: location.href, hist: history.length, vals: Array.from(document.querySelectorAll("input")).map((i) => i.value) }));
  check(!/password|passwort|NOPE/i.test(noPw.url) && !/[?&]/.test(noPw.url.replace(ORIGIN, "")), "Das Passwort landet nie in der Adresszeile");
  check(log.errors.length === 0, "keine Skript-Fehler" + (log.errors.length ? ": " + log.errors.join(" | ") : ""));
  check((await log.collectCsp()).length === 0, "keine Verstöße gegen die Inhalts-Richtlinie");
  await ctx.close();
}
{
  // Anmeldung in verschiedenen Schreibweisen (Tastatur: Enter schickt ab)
  for (const [u, pw, label] of [["entwickler", TESTPW, "genau"], ["  Entwickler ", "test-zugang-nur-fuer-tests", "klein geschrieben, Benutzername mit Leerzeichen/Großbuchstaben"], ["ENTWICKLER", "test zugang nur fuer tests", "Leerzeichen statt Bindestriche"], ["entwickler", "TESTZUGANGNURFUERTESTS", "ohne Bindestriche"]]) {
    const ctx = await newContext(browser, PERM); const { page } = await open(ctx);
    await page.fill("#u", u); await page.fill("#p", pw); await page.keyboard.press("Enter");
    let ok = true; try { await loggedIn(page); } catch (e) { ok = false; }
    check(ok, "Anmeldung klappt (" + label + ")");
    await ctx.close();
  }
}

console.log("\nEntwickler-Seite · Prüfliste");
{
  const ctx = await newContext(browser, Object.assign({ viewport: { width: 1280, height: 900 } }, PERM));
  const { page, reqs, log } = await open(ctx);
  await login(page, "entwickler", TESTPW); await loggedIn(page);
  const rs = await rows(page);
  const sum = await page.textContent("#sum");
  check(rs.length === 10, "Die Prüfliste hat 10 Zeilen (" + rs.length + ")");
  check(row(rs, "Server und Datenbank").cls === "ok" && /Version/.test(row(rs, "Server und Datenbank").detail) && /staging/.test(row(rs, "Server und Datenbank").detail), "Server und Datenbank: ✓ mit Version und Umgebung „staging“");
  check(row(rs, "PEPPER").cls === "ok" && row(rs, "TICKET_JWK").cls === "ok", "PEPPER und TICKET_JWK: ✓ (der Test-Server hat beide)");
  check(row(rs, "Adresse").cls === "ok", "APP_ORIGIN stimmt mit der Adresse der Seite überein: ✓");
  check(row(rs, "E-Mail").cls === "ok" && row(rs, "Admin-Adresse").cls === "ok" && /1 Adresse/.test(row(rs, "Admin-Adresse").detail), "E-Mail-Versand ✓, Admin-Adresse ✓ (nur die Anzahl, nie die Adresse selbst)");
  check(row(rs, "Zwei-Faktor").cls === "ok" && row(rs, "PayPal").cls === "ok" && row(rs, "Roboter").cls === "info" && row(rs, "KI").cls === "info", "Zwei-Faktor ✓, PayPal ✓; Turnstile und KI als „optional“");
  check(/Alles in Ordnung/.test(sum), "Zusammenfassung: „Alles in Ordnung.“ (" + sum + ")");
  const txt = await page.evaluate(() => document.body.innerText);
  check(!/boss@example\.com/.test(txt), "Die Admin-Adresse wird nirgends angezeigt");
  await page.evaluate(() => { document.querySelector("#rows li")._mark = 1; document.querySelector("#kv-jwk")._mark = 1; });
  await page.click("#recheck"); await page.waitForFunction(() => !document.querySelector("#sum .spin"));
  check(await page.evaluate(() => document.querySelector("#rows li")._mark === 1), "Neu prüfen ohne Änderung: die Liste wird nicht neu gezeichnet (kein Flackern, keine Layout-Sprünge)");
  await page.screenshot({ path: SHOTS + "/dev-app-desktop.png", fullPage: true });
  check(reqs.filter((u) => !u.startsWith(ORIGIN)).length === 0, "Die Seite spricht nur mit dem eigenen Server (" + Array.from(new Set(reqs.map((u) => u.replace(ORIGIN, "")))).join(", ") + ")");
  check(reqs.filter((u) => u.startsWith(ORIGIN + "/api/")).every((u) => u === ORIGIN + "/api/config"), "… und fragt nur /api/config ab (keine Kontodaten, kein Admin-Aufruf)");
  check(log.errors.length === 0 && (await log.collectCsp()).length === 0, "keine Skript-Fehler, keine Richtlinien-Verstöße");
  await ctx.close();
}
{
  // Zustände mit nachgebauter Server-Antwort
  const base = clone(realCfg);
  const fresh = clone(base); fresh.configured = false; fresh.ticketPublicKey = null; fresh.paypalReady = false; fresh.setup = { pepper: false, ticketKey: false, appOrigin: null, emailMode: "log", emailFrom: false, resendKey: false, adminEmails: 0, requireAdmin2fa: true, turnstileSecret: false, paypalKeys: false };
  let ctx = await newContext(browser, PERM); let o = await open(ctx, { config: fresh });
  await login(o.page, "entwickler", TESTPW); await loggedIn(o.page);
  let rs = await rows(o.page);
  check(row(rs, "PEPPER").cls === "bad" && row(rs, "TICKET_JWK").cls === "bad" && row(rs, "Admin-Adresse").cls === "bad", "Frischer Server: PEPPER, TICKET_JWK, Admin-Adresse = ✗ „fehlt“");
  check(/Schlüssel erzeugen/.test(row(rs, "PEPPER").hint) && /Secret/.test(row(rs, "TICKET_JWK").hint) && /ADMIN_EMAILS/.test(row(rs, "Admin-Adresse").hint), "… mit passendem Hinweis, was zu tun ist");
  check(row(rs, "Adresse").cls === "warn" && row(rs, "Adresse").hint.indexOf(ORIGIN) >= 0, "APP_ORIGIN fehlt: Hinweis nennt gleich die richtige Adresse (" + ORIGIN + ")");
  check(row(rs, "E-Mail").cls === "warn" && /Testmodus/.test(row(rs, "E-Mail").detail), "E-Mail-Modus „log“: Warnung „Testmodus“");
  check(/Noch \d+ Punkte offen/.test(await o.page.textContent("#sum")), "Zusammenfassung zählt die offenen Punkte: " + (await o.page.textContent("#sum")));
  await o.page.screenshot({ path: SHOTS + "/dev-status-fresh.png", fullPage: true });
  await ctx.close();

  const mism = clone(base); mism.setup.appOrigin = "https://woanders.example.pages.dev"; mism.setup.requireAdmin2fa = false; mism.setup.emailMode = "resend"; mism.setup.resendKey = false; mism.paypalReady = false; mism.setup.paypalKeys = true; mism.ticketPublicKey = null;
  ctx = await newContext(browser, PERM); o = await open(ctx, { config: mism });
  await login(o.page, "entwickler", TESTPW); await loggedIn(o.page); rs = await rows(o.page);
  check(row(rs, "Adresse").cls === "warn" && /woanders/.test(row(rs, "Adresse").detail), "APP_ORIGIN zeigt auf eine andere Adresse: Warnung nennt beide");
  check(row(rs, "Zwei-Faktor").cls === "warn", "Zwei-Faktor aus: Warnung");
  check(row(rs, "E-Mail").cls === "bad" && /RESEND_API_KEY/.test(row(rs, "E-Mail").detail), "Resend ohne API-Key: ✗");
  check(row(rs, "PayPal").cls === "warn" && /Admin-Bereich/.test(row(rs, "PayPal").hint), "PayPal-Zugang da, Tarife fehlen: Hinweis auf den Admin-Bereich");
  check(row(rs, "TICKET_JWK").cls === "bad" && /unbrauchbar/.test(row(rs, "TICKET_JWK").detail), "TICKET_JWK gesetzt, aber ohne gültigen öffentlichen Schlüssel: „unbrauchbar“");
  await ctx.close();

  const prod = clone(base); delete prod.setup;
  ctx = await newContext(browser, PERM); o = await open(ctx, { config: prod });
  await login(o.page, "entwickler", TESTPW); await loggedIn(o.page); rs = await rows(o.page);
  check(rs.length === 2 && row(rs, "Einrichtungs-Details").cls === "warn", "Antwort ohne „setup“-Block: nur Server-Zeile plus Hinweis (kein Absturz)");
  await ctx.close();

  for (const [status, body, expect, label, hintRe] of [[503, { ok: false, error: "no_db", message: "x" }, /Datenbank ist nicht verbunden/, "Datenbank fehlt (503 no_db)"], [503, { ok: false, error: "environment_mismatch", message: "x" }, /anderen Umgebung/, "falsche Datenbank (environment_mismatch; der Hinweis nennt beide Ursachen und den Reparatur-Befehl)", /Preview[\s\S]*Staging-Datenbank[\s\S]*UPDATE settings SET value='staging' WHERE key='environment'/], [500, { ok: false, error: "server_error" }, /Fehler \(500, server_error\)/, "allgemeiner Serverfehler"]]) {
    ctx = await newContext(browser, PERM); o = await open(ctx, { config: body, status });
    await login(o.page, "entwickler", TESTPW); await loggedIn(o.page); rs = await rows(o.page);
    check(rs.length === 1 && rs[0].cls === "bad" && expect.test(rs[0].detail) && rs[0].hint.length > 10 && (hintRe || /./).test(rs[0].hint), "Fehlerzustand: " + label + " → verständliche Meldung mit Hinweis");
    check(/nicht erreichbar oder nicht fertig verbunden/.test(await o.page.textContent("#sum")), "… und die Zusammenfassung sagt es: " + label);
    await ctx.close();
  }
  ctx = await newContext(browser, PERM); o = await open(ctx, { config: "abort" });
  await login(o.page, "entwickler", TESTPW); await loggedIn(o.page); rs = await rows(o.page);
  check(rs.length === 1 && rs[0].cls === "bad" && /Keine Verbindung/.test(rs[0].detail), "Kein Netz: „Keine Verbindung zum Server“");
  check(o.log.errors.filter((e) => !/Failed to load resource|net::ERR/.test(e)).length === 0, "… ohne Skript-Fehler");
  await ctx.close();
}
{
  // Die Prüfliste aktualisiert sich von selbst (alle 15 s) und über „Neu prüfen“
  const state = { cfg: clone(realCfg) }; state.cfg.setup.pepper = false;
  const ctx = await newContext(browser, PERM); const { page } = await open(ctx, { config: () => ({ status: 200, contentType: "application/json", body: JSON.stringify(state.cfg) }) });
  await login(page, "entwickler", TESTPW); await loggedIn(page);
  check(row(await rows(page), "PEPPER").cls === "bad", "Start: PEPPER fehlt");
  state.cfg = clone(realCfg);                                                         // „Der Nutzer hat PEPPER eingetragen und neu bereitgestellt“
  await page.click("#recheck"); await page.waitForFunction(() => !document.querySelector("#sum .spin"));
  check(row(await rows(page), "PEPPER").cls === "ok", "„Neu prüfen“ holt den neuen Stand");
  state.cfg = clone(realCfg); state.cfg.setup.adminEmails = 0;
  const t0 = Date.now();
  await page.waitForFunction(() => document.querySelector("#rows .bad"), null, { timeout: 20000 });
  check(row(await rows(page), "Admin-Adresse").cls === "bad", "Automatische Prüfung alle 15 Sekunden hat den neuen Stand geholt (nach " + Math.round((Date.now() - t0) / 1000) + " s)");
  await ctx.close();
}

console.log("\nEntwickler-Seite · Schlüssel erzeugen");
{
  const ctx = await newContext(browser, Object.assign({ viewport: { width: 390, height: 900 } }, PERM));
  const { page, log } = await open(ctx);
  await login(page, "entwickler", TESTPW); await loggedIn(page);
  const t0 = await page.evaluate(() => ({ p: document.getElementById("kv-pepper").innerText, j: document.getElementById("kv-jwk").innerText, cp: document.getElementById("c-pepper").disabled, sp: document.getElementById("s-pepper").disabled, gp: document.getElementById("g-pepper").textContent }));
  check(/Noch nicht erzeugt/.test(t0.p) && /Noch nicht erzeugt/.test(t0.j) && t0.cp && t0.sp && /^Erzeugen/.test(t0.gp), "Zu Beginn: „Noch nicht erzeugt“, Kopieren/Anzeigen gesperrt");
  // PEPPER
  await page.click("#g-pepper"); await page.waitForFunction(() => /Prüfsumme/.test(document.getElementById("kv-pepper").innerText));
  const pep = await clip(page);
  check(typeof pep === "string" && /^[A-Za-z0-9_-]{64}$/.test(pep), "PEPPER: 48 Zufallsbytes als Base64url (64 Zeichen) liegen in der Zwischenablage");
  const body1 = await page.evaluate(() => document.body.innerText);
  check(pep && !body1.includes(pep), "Der Wert ist standardmäßig NICHT auf dem Bildschirm (verborgen)");
  const fp = await page.evaluate(() => (/Prüfsumme ([0-9A-F]{4}-[0-9A-F]{4})/.exec(document.getElementById("kv-pepper").innerText) || [])[1]);
  const wantFp = pep ? crypto.createHash("sha256").update(pep).digest("hex").slice(0, 8).toUpperCase() : "";
  check(fp === wantFp.slice(0, 4) + "-" + wantFp.slice(4), "Die angezeigte Prüfsumme gehört zum kopierten Wert (" + fp + ")");
  check(/PEPPER erzeugt und kopiert/.test(await page.textContent("#toasts")), "Rückmeldung „erzeugt und kopiert“");
  await page.click("#s-pepper");
  check((await page.textContent("#kv-pepper .valbox")) === pep && (await page.textContent("#s-pepper")) === "Verbergen", "„Anzeigen“ zeigt genau den kopierten Wert");
  await page.click("#s-pepper");
  check(!(await page.evaluate(() => document.body.innerText)).includes(pep), "„Verbergen“ blendet ihn wieder aus");
  // Ersetzen verlangt einen zweiten Klick
  await page.click("#g-pepper");
  check(/Wirklich ersetzen/.test(await page.textContent("#g-pepper")) && (await clip(page)) === pep, "Zweiter Klick auf „Erzeugen“: fragt „Wirklich ersetzen?“ und ändert noch nichts");
  await page.click("#g-pepper"); await page.waitForFunction((old) => navigator.clipboard.readText().then((t) => t !== old), pep);
  const pep2 = await clip(page);
  check(/^[A-Za-z0-9_-]{64}$/.test(pep2) && pep2 !== pep, "Nach dem zweiten Klick: neuer, anderer Wert in der Zwischenablage");
  await page.click("#s-pepper"); check((await page.textContent("#kv-pepper .valbox")) === pep2, "… und die Anzeige gehört zum neuen Wert"); await page.click("#s-pepper");
  // „Nochmal kopieren“
  await page.evaluate(() => navigator.clipboard.writeText("etwas anderes"));
  await page.click("#c-pepper"); await sleep(200);
  check((await clip(page)) === pep2, "„Nochmal kopieren“ legt den Wert erneut in die Zwischenablage");
  // TICKET_JWK
  await page.click("#g-jwk"); await page.waitForFunction(() => /Prüfsumme/.test(document.getElementById("kv-jwk").innerText));
  const jwkTxt = await clip(page); let jwk = null; try { jwk = JSON.parse(jwkTxt); } catch (e) { /* unten geprüft */ }
  check(!!jwk && Object.keys(jwk).sort().join(",") === "crv,d,kty,x,y" && jwk.kty === "EC" && jwk.crv === "P-256", "TICKET_JWK: gültiges JSON mit genau kty, crv, x, y, d (EC, P-256)");
  const rt = await page.evaluate(async (j) => {
    const priv = await crypto.subtle.importKey("jwk", j, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const pub = await crypto.subtle.importKey("jwk", { kty: j.kty, crv: j.crv, x: j.x, y: j.y, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const data = new TextEncoder().encode("probe"); const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, data);
    return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, sig, data);
  }, jwk);
  check(rt === true, "Der Schlüssel lässt sich laden, damit signieren und mit dem öffentlichen Teil prüfen");
  check(!(await page.evaluate(() => document.body.innerText)).includes(jwk.d), "Der geheime Teil „d“ steht nicht auf dem Bildschirm");
  check(/Noch nicht erzeugt/.test(await page.textContent("#kv-jwk")) === false && (await page.textContent("#jwk-match")).includes("benutzt einen anderen Schlüssel"), "Abgleich mit dem Server: Test-Server hat einen anderen Schlüssel → „benutzt einen anderen Schlüssel“");
  await page.screenshot({ path: SHOTS + "/dev-keys-mobile.png", fullPage: true });
  // Abgleich: Server kennt den Schlüssel / kennt keinen
  const matchWith = async (pub) => {
    const c2 = await newContext(browser, PERM);
    const cfgM = clone(realCfg); cfgM.ticketPublicKey = pub;
    const p = await c2.newPage(); await p.route("**/api/config", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(cfgM) }));
    await p.goto(ORIGIN + "/entwickler"); await login(p, "entwickler", TESTPW); await loggedIn(p);
    await p.click("#g-jwk"); await p.waitForFunction(() => /Prüfsumme/.test(document.getElementById("kv-jwk").innerText));
    const gen = JSON.parse(await clip(p));
    return { p, c2, gen };
  };
  let mm = await matchWith(null); check(/noch keinen Schlüssel/.test(await mm.p.textContent("#jwk-match")), "Server ohne Schlüssel: „kennt noch keinen Schlüssel“"); await mm.c2.close();
  // „passt“: Antwort so gestalten, dass der öffentliche Schlüssel genau dem erzeugten entspricht
  {
    const c3 = await newContext(browser, PERM); const p3 = await c3.newPage(); let pubNow = null;
    await p3.route("**/api/config", (r) => { const x = clone(realCfg); x.ticketPublicKey = pubNow; return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(x) }); });
    await p3.goto(ORIGIN + "/entwickler"); await login(p3, "entwickler", TESTPW); await loggedIn(p3);
    await p3.click("#g-jwk"); await p3.waitForFunction(() => /Prüfsumme/.test(document.getElementById("kv-jwk").innerText));
    const g = JSON.parse(await clip(p3)); pubNow = { kty: "EC", crv: "P-256", x: g.x, y: g.y };
    await p3.click("#recheck"); await p3.waitForFunction(() => /genau diesen Schlüssel/.test(document.getElementById("jwk-match").innerText), null, { timeout: 5000 });
    check(true, "Server benutzt den erzeugten Schlüssel: „✓ Der Server benutzt genau diesen Schlüssel“");
    await c3.close();
  }
  check(log.errors.length === 0 && (await log.collectCsp()).length === 0, "keine Skript-Fehler, keine Richtlinien-Verstöße");
  // Abmelden räumt auf – auch wenn die Werte gerade sichtbar sind
  await page.click("#s-pepper"); await page.click("#s-jwk");
  check((await page.evaluate(() => document.documentElement.innerHTML)).includes(pep2), "(Vorbereitung: beide Werte sind gerade sichtbar)");
  await page.click("#logout");
  const after = await page.evaluate(() => ({ gate: !document.getElementById("gate").hidden, app: document.getElementById("app").hidden, html: document.documentElement.innerHTML, ss: Object.keys(sessionStorage).length, ls: Object.keys(localStorage).length }));
  check(after.gate && after.app && !after.html.includes(pep2) && !after.html.includes(jwk.d) && after.ss === 0 && after.ls === 0, "Abmelden: Bereich weg, Schlüssel nicht mehr im Seiten-Inhalt, nichts im Browser-Speicher");
  await page.reload(); check(await page.evaluate(() => !document.getElementById("gate").hidden), "Nach dem Abmelden und Neuladen: wieder die Anmeldung");
  await ctx.close();
}
{
  // Die erzeugten Werte sind für den ECHTEN Server brauchbar: PEPPER + TICKET_JWK aus der Zwischenablage in eine frische Server-Welt → „configured“
  const ctx = await newContext(browser, PERM); const { page } = await open(ctx);
  await login(page, "entwickler", TESTPW); await loggedIn(page);
  await page.click("#g-pepper"); await page.waitForFunction(() => /Prüfsumme/.test(document.getElementById("kv-pepper").innerText)); const pep = await clip(page);
  await page.click("#g-jwk"); await page.waitForFunction(() => /Prüfsumme/.test(document.getElementById("kv-jwk").innerText)); const jwk = await clip(page);
  await ctx.close();
  const script = `
    import { makeWorld, assert } from ${JSON.stringify(path.join(HERE, "..", "tests", "harness.mjs"))};
    const v = JSON.parse(process.env.VALS);
    const w = await makeWorld({ env: { PEPPER: v.pepper, TICKET_JWK: v.jwk } });
    const c = w.client(); const cfg = (await c.get("/api/config")).json;
    assert.equal(cfg.configured, true); assert.equal(cfg.setup.pepper, true); assert.equal(cfg.setup.ticketKey, true);
    const j = JSON.parse(v.jwk); assert.equal(cfg.ticketPublicKey.x, j.x); assert.equal(cfg.ticketPublicKey.y, j.y);
    const s = await c.signupLogin("neu@example.com"); assert.equal(s.login.status, 200); assert.ok(s.login.json.ticket, "Ticket wird mit dem erzeugten Schlüssel signiert");
    const lg = await c.get("/api/me"); assert.equal(lg.status, 200);
    console.log("OK");`;
  const r = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", script], { encoding: "utf8", env: Object.assign({}, process.env, { VALS: JSON.stringify({ pepper: pep, jwk }) }) });
  check(r.status === 0 && /OK/.test(r.stdout), "Mit den erzeugten Werten arbeitet der Server: configured, Registrierung, Anmeldung, signiertes Ticket" + (r.status === 0 ? "" : " – " + (r.stderr || r.stdout).slice(0, 300)));
}

console.log("\nEntwickler-Seite · Variablen, Sitzung, Inaktivität");
{
  const ctx = await newContext(browser, PERM); const { page } = await open(ctx);
  await login(page, "entwickler", TESTPW); await loggedIn(page);
  const vars = await page.$$eval("#vars .var", (els) => els.map((el) => ({ n: el.querySelector(".vn").textContent, v: el.querySelector(".vv").textContent, chip: (el.querySelector(".chip") || {}).textContent || "" })));
  check(vars.length === 2 && vars[0].n === "ENVIRONMENT" && vars[0].v === "staging" && vars[1].n === "APP_ORIGIN" && vars[1].v === ORIGIN, "Variablen-Tabelle: ENVIRONMENT = staging, APP_ORIGIN = Adresse dieser Seite");
  check(/eingetragen/.test(vars[1].chip), "APP_ORIGIN ist auf dem Server schon so eingetragen: Markierung „eingetragen ✓“");
  await page.click('#vars [data-copy-val="1"]'); await sleep(200);
  check((await clip(page)) === ORIGIN, "„Wert“ kopiert die Adresse");
  await page.click('#vars [data-copy-name="APP_ORIGIN"]'); await sleep(200);
  check((await clip(page)) === "APP_ORIGIN", "„Name“ kopiert den Namen");
  // Sitzung überlebt Neuladen im selben Tab, nicht aber „Tab zu“
  await page.reload(); await loggedIn(page);
  check(true, "Neuladen im selben Tab: angemeldet geblieben");
  const ctx2 = await newContext(browser, PERM); const p2 = await ctx2.newPage(); await p2.goto(ORIGIN + "/entwickler");
  check(await p2.evaluate(() => !document.getElementById("gate").hidden), "Neuer Tab/Fenster: wieder Anmeldung (Sitzung gilt nur für den einen Tab)");
  await ctx2.close();
  // zu alte Sitzung (über 20 Minuten) wird nicht übernommen
  await page.evaluate(() => sessionStorage.setItem("sn_dev_session", String(Date.now() - 21 * 60 * 1000))); await page.reload();
  check(await page.evaluate(() => !document.getElementById("gate").hidden), "Sitzung älter als 20 Minuten: nach dem Neuladen wieder Anmeldung");
  // Inaktivität im geöffneten Tab (Uhr vorspulen)
  const p3 = await ctx.newPage(); await p3.clock.install(); await p3.goto(ORIGIN + "/entwickler");
  await login(p3, "entwickler", TESTPW); await p3.waitForSelector("#app:not([hidden])");
  await p3.click("#g-pepper"); await p3.waitForSelector("#kv-pepper .chip");        // (kein waitForFunction: das stört die vorgespulte Uhr)
  await p3.clock.fastForward(19 * 60 * 1000); await sleep(100);
  check(await p3.evaluate(() => document.getElementById("gate").hidden), "Nach 19 Minuten ohne Bedienung: noch angemeldet");
  await p3.clock.fastForward(2 * 60 * 1000); await sleep(200);
  const idle = await p3.evaluate(() => ({ gate: !document.getElementById("gate").hidden, msg: document.getElementById("lerr").textContent, html: document.getElementById("app").innerText }));
  check(idle.gate && /Inaktivität/.test(idle.msg) && !/Prüfsumme/.test(idle.html), "Nach 21 Minuten ohne Bedienung: automatisch abgemeldet, Schlüssel gelöscht, Hinweis „Inaktivität“" + (idle.gate && /Inaktivität/.test(idle.msg) && !/Prüfsumme/.test(idle.html) ? "" : " – " + JSON.stringify({ gate: idle.gate, msg: idle.msg, html: idle.html.slice(0, 80) })));
  await ctx.close();
}

console.log("\nEntwickler-Seite · Layout");
for (const [w, h, scheme] of [[320, 700, "light"], [390, 844, "light"], [390, 844, "dark"], [768, 900, "light"], [1280, 900, "dark"]]) {
  const ctx = await newContext(browser, Object.assign({ viewport: { width: w, height: h }, colorScheme: scheme }, PERM));
  const { page } = await open(ctx);
  const g = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await login(page, "entwickler", TESTPW); await loggedIn(page);
  await page.click("#g-pepper"); await page.waitForFunction(() => /Prüfsumme/.test(document.getElementById("kv-pepper").innerText));
  await page.click("#s-pepper"); await page.click("#g-jwk"); await page.waitForFunction(() => /Prüfsumme/.test(document.getElementById("kv-jwk").innerText)); await page.click("#s-jwk");
  const ov = await page.evaluate(() => ({ x: document.documentElement.scrollWidth - document.documentElement.clientWidth, wide: Array.from(document.querySelectorAll("#app *")).filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && getComputedStyle(e).position !== "fixed").map((e) => e.tagName + "." + e.className).slice(0, 5) }));
  check(g <= 0 && ov.x <= 0, w + " px " + scheme + ": kein waagrechtes Scrollen" + (ov.wide.length ? " (" + ov.wide.join(", ") + ")" : ""));
  const small = await page.evaluate(() => Array.from(document.querySelectorAll("#app button, #app a")).filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 30; }).map((b) => b.textContent.trim()));
  check(small.length === 0, w + " px: alle Knöpfe mindestens 30 px hoch" + (small.length ? " – zu klein: " + small.join(", ") : ""));
  await page.screenshot({ path: SHOTS + "/dev-" + w + "-" + scheme + ".png", fullPage: true });
  await ctx.close();
}
await browser.close();
process.exit(summary("Entwickler-Seite") ? 1 : 0);
