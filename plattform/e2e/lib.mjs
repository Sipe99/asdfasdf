import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
export const { chromium, devices } = require("playwright");
export const ORIGIN = process.env.ORIGIN || "http://localhost:8787";
export const PW = "Sehr-sicheres-Passwort-1";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ipCounter = 10 + Math.floor(Math.random() * 60000);   // jeder Testlauf nutzt andere Test-Adressen (Ratenbegrenzungen des Servers)
export async function newContext(browser, o) {
  o = o || {};
  const ip = "10.20." + (ipCounter >> 8) + "." + (ipCounter++ & 255);
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "x-test-ip": ip }, locale: "de-AT", timezoneId: "Europe/Vienna", deviceScaleFactor: 1 }, o));
  return ctx;
}
export async function dev(path, body, method) {
  const r = await fetch(ORIGIN + "/__dev/" + path, body === undefined ? {} : { method: method || "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.json();
}
export async function post(ctx, path, data) {
  const r = await ctx.request.post(ORIGIN + path, { data: data === undefined ? {} : data, headers: { origin: ORIGIN } });
  let j = null; try { j = await r.json(); } catch (e) { /* kein JSON */ }
  return { status: r.status(), json: j };
}
export async function get(ctx, path) {
  const r = await ctx.request.get(ORIGIN + path);
  let j = null; try { j = await r.json(); } catch (e) { /* kein JSON */ }
  return { status: r.status(), json: j };
}
export async function lastToken(email, key) {
  const mails = await dev("mails?to=" + encodeURIComponent(String(email).toLowerCase()), undefined, "GET");   // der Server schreibt Adressen klein
  for (let i = mails.length - 1; i >= 0; i--) { const m = new RegExp("[?&]" + key + "=([^&\\s\"<]+)").exec(mails[i].text); if (m) return decodeURIComponent(m[1]); }
  return null;
}
// registrieren → E-Mail-Link bestätigen → anmelden (alles über die Schnittstelle, wie die App es täte)
export async function signupLogin(ctx, email, password, name) {
  password = password || PW;
  const r = await post(ctx, "/api/auth/register", { email, password, name: name || "Test", acceptTerms: true });
  if (r.status !== 200) throw new Error("register " + r.status + " " + JSON.stringify(r.json));
  const token = await lastToken(email, "verify");
  const v = await post(ctx, "/api/auth/verify", { token });
  if (v.status !== 200) throw new Error("verify " + v.status + " " + JSON.stringify(v.json));
  const l = await post(ctx, "/api/auth/login", { email, password });
  if (l.status !== 200) throw new Error("login " + l.status + " " + JSON.stringify(l.json));
  return l.json;
}
export async function makeAdminCtx(browser, email) {
  email = email || "boss@example.com";
  const ctx = await newContext(browser);
  await signupLogin(ctx, email);
  const s = await post(ctx, "/api/me/totp/setup");
  const code = (await dev("totp", { secret: s.json.secret })).code;
  const en = await post(ctx, "/api/me/totp/enable", { code });
  if (en.status !== 200) throw new Error("2FA " + JSON.stringify(en.json));
  ctx.totpSecret = s.json.secret;
  return ctx;
}
// Fehler/Verstöße einer Seite einsammeln
export function watch(page) {
  const log = { errors: [], csp: [], failed: [] };
  page.on("pageerror", (e) => log.errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") log.errors.push("console: " + m.text()); });
  page.on("requestfailed", (r) => log.failed.push(r.url() + " " + (r.failure() && r.failure().errorText)));
  page.addInitScript(() => { window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + e.blockedURI + " " + (e.sample || ""))); });
  log.collectCsp = async () => { try { const v = await page.evaluate(() => window.__csp || []); log.csp = v; } catch (e) { /* Seite weg */ } return log.csp; };
  return log;
}
let failures = 0, passes = 0;
export function check(cond, msg) { if (cond) { passes++; console.log("  ✓ " + msg); } else { failures++; console.log("  ✗ " + msg); } }
export function summary(name) { console.log("\n" + name + ": " + passes + " bestanden, " + failures + " fehlgeschlagen"); return failures; }
