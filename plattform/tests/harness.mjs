// Test-Werkzeuge: Nachbildung von Cloudflare D1 (über SQLite), PayPal, E-Mail-Dienst, Browser-Cookies und Uhr.
// Es wird der ECHTE Server-Code (dist/worker.test.mjs) ausgeführt – nur die Außenwelt ist nachgebaut.
import { DatabaseSync } from "node:sqlite";
import { webcrypto, createHash } from "node:crypto";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pagesAssets } from "./pages_assets.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export { assert };

/* ------------------------------------------------------------------ Uhr (Date.now und new Date() steuerbar) */
const RealDate = Date;
const clockState = { now: null };
class FakeDate extends RealDate {
  constructor(...a) { if (a.length === 0) super(clockState.now == null ? RealDate.now() : clockState.now); else super(...a); }
  static now() { return clockState.now == null ? RealDate.now() : clockState.now; }
}
globalThis.Date = FakeDate;
export const clock = {
  set(ms) { clockState.now = ms; },
  advance(ms) { clockState.now = (clockState.now == null ? RealDate.now() : clockState.now) + ms; },
  real() { clockState.now = null; },
  now() { return Date.now(); }
};

/* ------------------------------------------------------------------ D1 aus SQLite */
export class FakeD1 {
  constructor() {
    this.sqlite = new DatabaseSync(":memory:");
    this.sqlite.exec("PRAGMA foreign_keys = ON");
    this.stats = { queries: 0 };
  }
  prepare(sql) { return new FakeStmt(this, sql, []); }
  async exec(sql) { this.sqlite.exec(sql); return { count: 1, duration: 0 }; }
  async batch(stmts) {
    this.sqlite.exec("BEGIN");
    try {
      const out = [];
      for (const s of stmts) out.push(s._exec());
      this.sqlite.exec("COMMIT");
      return out;
    } catch (e) { try { this.sqlite.exec("ROLLBACK"); } catch (e2) { /* schon zurückgerollt */ } throw e; }
  }
  // Testhilfen (nicht Teil von D1)
  q(sql, ...a) { return this.sqlite.prepare(sql).all(...a).map((r) => ({ ...r })); }
  one(sql, ...a) { const r = this.sqlite.prepare(sql).get(...a); return r ? { ...r } : null; }
  x(sql, ...a) { return this.sqlite.prepare(sql).run(...a); }
}
class FakeStmt {
  constructor(db, sql, args) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) {
    if (args.length > 100) throw new Error("D1_ERROR: too many SQL variables (max 100)");
    for (const a of args) {
      if (a === undefined) throw new Error("D1_TYPE_ERROR: Type 'undefined' not supported for value 'undefined'");
      if (typeof a === "boolean") throw new Error("Test-Strenge: Boolean-Wert gebunden (bitte 0/1 verwenden)");
    }
    return new FakeStmt(this.db, this.sql, args);
  }
  _returnsRows() { return /^\s*(select|with|pragma)\b/i.test(this.sql) || /\breturning\b/i.test(this.sql); }
  _exec() {
    this.db.stats.queries++;
    const st = this.db.sqlite.prepare(this.sql);
    if (this._returnsRows()) {
      const rows = st.all(...this.args).map((r) => ({ ...r }));
      return { success: true, results: rows, meta: { changes: 0, rows_read: rows.length } };
    }
    const r = st.run(...this.args);
    return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
  async first(col) {
    const r = this._exec();
    const row = r.results[0];
    if (!row) return null;
    return col ? row[col] : row;
  }
  async all() { return this._exec(); }
  async run() { return this._exec(); }
  async raw() { return this._exec().results.map((r) => Object.values(r)); }
}

/* ------------------------------------------------------------------ Nachbau von PayPal */
export class FakePayPal {
  constructor() { this.reset(); }
  reset() {
    this.subs = new Map(); this.plans = new Map(); this.webhooks = []; this.product = null; this.calls = []; this.failNext = null; this.nextId = 1;
    this.cancelFails = false; this.tokenFails = false;
  }
  _id(p) { return p + "-" + String(this.nextId++).padStart(6, "0"); }
  // vom Nutzer „genehmigen“ und die erste Zahlung buchen
  approve(id, o) {
    const s = this.subs.get(id); if (!s) throw new Error("unbekannte Subscription " + id);
    o = o || {};
    s.status = "ACTIVE";
    s.billing_info = { next_billing_time: new RealDate((o.at || Date.now()) + 30 * 86400000).toISOString(), failed_payments_count: 0, last_payment: { amount: { currency_code: "EUR", value: s.price }, time: new RealDate(o.at || Date.now()).toISOString() } };
  }
  payment(id, at) { const s = this.subs.get(id); s.billing_info.last_payment = { amount: { currency_code: "EUR", value: s.price }, time: new RealDate(at || Date.now()).toISOString() }; }
  // Webhook-Ereignis bauen; mit gültiger oder gefälschter Signatur
  makeEvent(type, resource, o) {
    o = o || {};
    const id = o.id || ("WH-" + this._id("EV"));
    const body = JSON.stringify({ id, event_type: type, resource_type: "x", create_time: new RealDate().toISOString(), resource });
    const wid = this.webhooks[0] ? this.webhooks[0].id : "WEBHOOK-ID";
    const sig = o.badSig ? "forged-signature" : "fake-sig-" + FakePayPal.sigOf(wid, body);
    return { id, body, headers: { "content-type": "application/json", "paypal-auth-algo": "SHA256withRSA", "paypal-cert-url": "https://api.sandbox.paypal.com/v1/notifications/certs/CERT-1", "paypal-transmission-id": "TR-" + id, "paypal-transmission-sig": sig, "paypal-transmission-time": new RealDate().toISOString() } };
  }
  static sigOf(wid, body) { let h = 0; const s = wid + "|" + body; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return String(h); }
  async handle(url, init) {
    const u = new URL(url); const method = (init && init.method) || "GET";
    const body = init && init.body ? (typeof init.body === "string" ? init.body : String(init.body)) : "";
    const p = u.pathname;
    this.calls.push(method + " " + p);
    const resp = (status, obj) => new Response(obj === null ? null : JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
    if (this.failNext && this.failNext.test(method + " " + p)) { this.failNext = null; return resp(500, { name: "INTERNAL_SERVER_ERROR" }); }
    if (p === "/v1/oauth2/token") { if (this.tokenFails) return resp(401, { error: "invalid_client" }); return resp(200, { access_token: "TOKEN-" + this.nextId, expires_in: 32000 }); }
    const auth = (init && init.headers && (init.headers.authorization || init.headers.Authorization)) || "";
    if (!/^Bearer TOKEN-/.test(auth)) return resp(401, { name: "AUTHENTICATION_FAILURE" });
    if (method === "POST" && p === "/v1/catalogs/products") { this.product = { id: this._id("PROD") }; return resp(201, this.product); }
    if (method === "POST" && p === "/v1/billing/plans") {
      const j = JSON.parse(body); const id = this._id("P");
      this.plans.set(id, { id, price: j.billing_cycles[0].pricing_scheme.fixed_price.value, unit: j.billing_cycles[0].frequency.interval_unit });
      return resp(201, { id });
    }
    if (method === "POST" && p === "/v1/billing/subscriptions") {
      const j = JSON.parse(body); const plan = this.plans.get(j.plan_id);
      if (!plan) return resp(422, { name: "INVALID_RESOURCE_ID" });
      const id = this._id("I");
      this.subs.set(id, { id, plan_id: j.plan_id, custom_id: j.custom_id, status: "APPROVAL_PENDING", price: plan.price, billing_info: {} });
      const world = u.host.includes("sandbox") ? "www.sandbox.paypal.com" : "www.paypal.com";
      return resp(201, { id, status: "APPROVAL_PENDING", links: [{ rel: "approve", href: "https://" + world + "/webapps/billing/subscriptions?ba_token=BA-" + id }] });
    }
    let m = /^\/v1\/billing\/subscriptions\/([^/]+)$/.exec(p);
    if (m && method === "GET") { const s = this.subs.get(decodeURIComponent(m[1])); return s ? resp(200, s) : resp(404, { name: "RESOURCE_NOT_FOUND" }); }
    m = /^\/v1\/billing\/subscriptions\/([^/]+)\/cancel$/.exec(p);
    if (m && method === "POST") {
      if (this.cancelFails) return resp(500, { name: "INTERNAL_SERVER_ERROR" });
      const s = this.subs.get(decodeURIComponent(m[1])); if (!s) return resp(404, { name: "RESOURCE_NOT_FOUND" });
      if (s.status === "CANCELLED") return resp(422, { name: "UNPROCESSABLE_ENTITY", details: [{ issue: "SUBSCRIPTION_STATUS_INVALID" }] });
      s.status = "CANCELLED"; return new Response(null, { status: 204 });
    }
    if (method === "POST" && p === "/v1/notifications/webhooks") { const j = JSON.parse(body); const w = { id: this._id("WH"), url: j.url, event_types: j.event_types }; this.webhooks.push(w); return resp(201, w); }
    if (method === "GET" && p === "/v1/notifications/webhooks") return resp(200, { webhooks: this.webhooks });
    if (method === "POST" && p === "/v1/notifications/verify-webhook-signature") {
      const raw = body; const idx = raw.indexOf('"webhook_event":');
      const head = JSON.parse(raw.slice(0, idx) + '"x":0}');
      const event = raw.slice(idx + '"webhook_event":'.length, raw.length - 1);
      const ok = head.transmission_sig === "fake-sig-" + FakePayPal.sigOf(head.webhook_id, event) && this.webhooks.some((w) => w.id === head.webhook_id);
      return resp(200, { verification_status: ok ? "SUCCESS" : "FAILURE" });
    }
    return resp(404, { name: "NOT_FOUND", message: method + " " + p });
  }
}

/* ------------------------------------------------------------------ Welt: Umgebung + nachgebaute Außenwelt */
let _jwk = null;
async function ticketJwk() {
  if (_jwk) return _jwk;
  const kp = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  _jwk = await webcrypto.subtle.exportKey("jwk", kp.privateKey);
  return _jwk;
}
const WORKER_URL = pathToFileURL(path.join(HERE, "..", "dist", "worker.test.mjs")).href;
let _mod = null;
export async function loadWorker() { if (!_mod) _mod = await import(WORKER_URL); return _mod; }

export async function makeWorld(opts) {
  opts = opts || {};
  const mod = await loadWorker();
  const db = new FakeD1();
  const paypal = new FakePayPal();
  const mails = [];
  const world = { db, paypal, mails, mod, worker: mod.default, t: mod.__t, turnstileOk: new Set(["ok-token"]), pwned: new Set(), resendFails: false, fetchLog: [] };
  const origin = opts.origin || "https://app.test";
  const assets = opts.assets || {
    "/index.html": '<!doctype html><html><head><title>t</title></head><body><script>window.__x=1;</script><script src="/x.js"></script></body></html>',
    "/sw.js": "self.addEventListener('fetch',()=>{});",
    "/manifest.webmanifest": "{}",
    "/legal/agb.html": "<!doctype html><title>AGB</title><p>Nutzungsbedingungen</p>", "/legal/datenschutz.html": "<!doctype html><title>Datenschutz</title><p>Datenschutz</p>", "/legal/impressum.html": "<!doctype html><title>Impressum</title><p>Impressum</p>",
    "/icons/icon-192.png": "PNG192", "/favicon.png": "PNGFAV", "/apple-touch-icon.png": "PNGAPPLE", "/robots.txt": "User-agent: *\nDisallow: /admin\n",
    "/_worker.js": "SECRET-WORKER-SOURCE", "/src/00_util.js": "SERVER SOURCE", "/tests/x.js": "TESTS", "/.git/config": "GIT"
  };
  const etagOf = (body) => '"' + createHash("sha1").update(String(body)).digest("hex").slice(0, 12) + '"';
  const assetServer = pagesAssets((p) => (Object.prototype.hasOwnProperty.call(assets, p) ? { body: assets[p], etag: etagOf(assets[p]) } : null));
  const env = Object.assign({
    DB: db, PEPPER: "test-pepper-0123456789abcdef-test", TICKET_JWK: JSON.stringify(await ticketJwk()), ENVIRONMENT: "staging",
    APP_ORIGIN: origin, ADMIN_EMAILS: "boss@example.com", EMAIL_MODE: "resend", RESEND_API_KEY: "re_test", EMAIL_FROM: "Stundennachweis <no-reply@app.test>",
    PAYPAL_CLIENT_ID: "cid", PAYPAL_CLIENT_SECRET: "csecret", PBKDF2_ITER: "1000", AI_DAILY_LIMIT: "3",
    ASSETS: assetServer
  }, opts.env || {});
  world.env = env; world.origin = origin; world.assets = assets; world.assetServer = assetServer;
  // globaler fetch → nachgebaute Dienste
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = new URL(typeof url === "string" ? url : url.url);
    world.fetchLog.push((init && init.method || "GET") + " " + u.host + u.pathname);
    if (u.host.endsWith("paypal.com") && u.host.startsWith("api-m")) {
      const sandbox = u.host.includes("sandbox");
      world.lastPaypalHost = u.host;
      if (opts.paypalWrongWorld) return new Response("{}", { status: 500 });
      return paypal.handle(u.href, init);
    }
    if (u.host === "api.resend.com") {
      if (world.resendFails) return new Response("{}", { status: 500 });
      const j = JSON.parse(init.body); mails.push({ to: j.to[0], subject: j.subject, text: j.text, html: j.html, from: j.from, at: Date.now() });
      return new Response(JSON.stringify({ id: "m" + mails.length }), { status: 200 });
    }
    if (u.host === "challenges.cloudflare.com") {
      const resp = init.body.get("response");
      return new Response(JSON.stringify({ success: world.turnstileOk.has(resp) }), { status: 200 });
    }
    if (u.host === "api.pwnedpasswords.com") return new Response([...world.pwned].join("\r\n"), { status: 200 });
    if (opts.allowRealFetch && realFetch) return realFetch(url, init);
    throw new Error("Test: unerlaubter Netzwerkzugriff auf " + u.host);
  };
  world.restore = () => { globalThis.fetch = realFetch; };
  world.client = (ip) => new Client(world, ip || ("10.0.0." + (1 + Math.floor(Math.random() * 250))));
  world.lastMail = (to) => { for (let i = mails.length - 1; i >= 0; i--) if (!to || mails[i].to === to) return mails[i]; return null; };
  world.tokenFromMail = (to, key) => { const m = world.lastMail(to); if (!m) return null; const r = new RegExp("[?&]" + key + "=([^&\\s\"<]+)").exec(m.text); return r ? decodeURIComponent(r[1]) : null; };
  world.webhook = async (client, ev) => client.raw("POST", "/api/paypal/webhook", ev.body, ev.headers, true);
  world.users = () => db.q("SELECT * FROM users");
  world.user = (email) => db.one("SELECT * FROM users WHERE email=?", email.toLowerCase());
  return world;
}

/* ------------------------------------------------------------------ Browser-Nachbau */
export class Client {
  constructor(world, ip) { this.w = world; this.jar = {}; this.ip = ip; this.origin = world.origin; this.ua = "TestBrowser/1.0"; }
  _cookieHeader() { return Object.entries(this.jar).map(([k, v]) => k + "=" + v).join("; "); }
  _absorb(res) {
    const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const sc of list) {
      const [pair, ...attrs] = sc.split(";"); const i = pair.indexOf("="); const k = pair.slice(0, i).trim(), v = pair.slice(i + 1).trim();
      const maxAge = attrs.map((a) => a.trim()).find((a) => /^max-age=/i.test(a));
      if (maxAge && Number(maxAge.split("=")[1]) <= 0) delete this.jar[k]; else this.jar[k] = v;
    }
  }
  async raw(method, p, body, headers, noOrigin) {
    const h = Object.assign({ "cf-connecting-ip": this.ip, "user-agent": this.ua }, headers || {});
    if (!noOrigin && method !== "GET") h.origin = this.origin;
    const ck = this._cookieHeader(); if (ck) h.cookie = ck;
    const req = new Request(this.w.origin + p, { method, headers: h, body: body === undefined ? undefined : body });
    const res = await this.w.worker.fetch(req, this.w.env, { waitUntil() {} });
    this._absorb(res);
    let j = null; const ct = res.headers.get("content-type") || "";
    const text = await res.text();
    if (/json/.test(ct)) { try { j = JSON.parse(text); } catch (e) { j = null; } }
    return { status: res.status, json: j, text, headers: res.headers };
  }
  async req(method, p, obj, headers) {
    const h = Object.assign({ "content-type": "application/json" }, headers || {});
    return this.raw(method, p, obj === undefined ? undefined : JSON.stringify(obj), h);
  }
  get(p, h) { return this.req("GET", p, undefined, h); }
  // wie die App: ist die Sitzung abgelaufen (z. B. nach vielen Wochen), neu anmelden und weitermachen
  async me() { let r = await this.get("/api/me"); if (r.status === 401 && this.email) { await this.post("/api/auth/login", { email: this.email, password: this.password }); r = await this.get("/api/me"); } return r; }
  post(p, o, h) { return this.req("POST", p, o === undefined ? {} : o, h); }
  // Komfort: registrieren → Link in der Mail klicken → anmelden
  async signup(email, password, extra) {
    password = password || "Sehr-sicheres-Passwort-1";
    this.email = email; this.password = password;
    const r = await this.post("/api/auth/register", Object.assign({ email, password, name: "Test", acceptTerms: true }, extra || {}));
    if (r.status !== 200) return { reg: r };
    const token = this.w.tokenFromMail(email, "verify");
    const v = token ? await this.post("/api/auth/verify", { token }) : null;
    return { reg: r, token, verify: v };
  }
  async signupLogin(email, password) {
    password = password || "Sehr-sicheres-Passwort-1";
    const s = await this.signup(email, password);
    const l = await this.post("/api/auth/login", { email, password });
    return Object.assign(s, { login: l });
  }
}

/* ------------------------------------------------------------------ Ticket prüfen wie die App (nur mit öffentlichem Schlüssel) */
export async function verifyTicket(ticket, publicJwk) {
  const [body, sig] = ticket.split(".");
  const key = await webcrypto.subtle.importKey("jwk", publicJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const ok = await webcrypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, unb64(sig), new TextEncoder().encode(body));
  if (!ok) return null;
  return JSON.parse(new TextDecoder().decode(unb64(body)));
}
function unb64(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return new Uint8Array(Buffer.from(s, "base64")); }
export function b64uJson(o) { return Buffer.from(JSON.stringify(o)).toString("base64url"); }

/* ------------------------------------------------------------------ kleiner Testläufer */
const TESTS = [];
const NOT_TESTED = [];
export function test(group, name, fn, o) { TESTS.push({ group, name, fn, o: o || {} }); }
export function notTested(group, name, reason) { NOT_TESTED.push({ group, name, reason }); }
export async function runAll(filter) {
  const results = []; let pass = 0, failN = 0;
  for (const t of TESTS) {
    if (filter && !(t.group + " " + t.name).toLowerCase().includes(filter.toLowerCase())) continue;
    const t0 = RealDate.now();
    clock.real();
    let status = "pass", error = null;
    try { await t.fn(); } catch (e) { status = "fail"; error = String(e && e.stack || e).split("\n").slice(0, 6).join("\n"); }
    clock.real();
    results.push({ group: t.group, name: t.name, status, error, ms: RealDate.now() - t0 });
    if (status === "pass") pass++; else failN++;
    console.log((status === "pass" ? "  ✓ " : "  ✗ ") + t.group + " – " + t.name + (error ? "\n      " + error.split("\n").join("\n      ") : ""));
  }
  console.log("\n" + pass + " bestanden, " + failN + " fehlgeschlagen, " + NOT_TESTED.length + " nicht getestet");
  return { results, pass, fail: failN, notTested: NOT_TESTED };
}
export const day = 86400000, hour = 3600000, minute = 60000;

/* ------------------------------------------------------------------ Hilfen für Tests mit Admin und PayPal */
export async function makeAdmin(w, email) {
  email = email || "boss@example.com";
  const c = w.client("172.16.0." + (1 + Math.floor(Math.random() * 200)));
  await c.signupLogin(email);
  const s = await c.post("/api/me/totp/setup");
  const secret = w.t.b32dec(s.json.secret);
  const code = await w.t.hotp(secret, Math.floor(Date.now() / 30000));
  const en = await c.post("/api/me/totp/enable", { code });
  if (en.status !== 200) throw new Error("Admin-2FA konnte nicht aktiviert werden: " + en.text);
  c.secret = secret; c.email = email; c.autoRefresh = true;
  c.nextCode = async () => { const step = Math.floor(Date.now() / 30000) + 1; return w.t.hotp(secret, step); };
  // Nach langen Zeitsprüngen (Sitzung/2FA-Frische abgelaufen) meldet sich der Admin wie im echten Leben erneut an
  c.refresh = async () => {
    c.autoRefresh = false;
    try {
      for (const d of [0, 1, -1]) {
        const code = await w.t.hotp(secret, Math.floor(Date.now() / 30000) + d);
        const l = await c.post("/api/auth/login", { email, password: "Sehr-sicheres-Passwort-1", totp: code });
        if (l.status === 200) return true;
      }
      return false;
    } finally { c.autoRefresh = true; }
  };
  const origReq = c.req.bind(c);
  c.req = async (m, p, o, h) => {
    let r = await origReq(m, p, o, h);
    if (c.autoRefresh && (r.status === 401 || (r.status === 403 && r.json && r.json.error === "mfa_required"))) { if (await c.refresh()) r = await origReq(m, p, o, h); }
    return r;
  };
  return c;
}
export function setupPaypal(w) {
  w.paypal.product = { id: "PROD-1" };
  w.paypal.plans.set("P-MONTHLY", { id: "P-MONTHLY", price: "3.49", unit: "MONTH" });
  w.paypal.plans.set("P-YEARLY", { id: "P-YEARLY", price: "34.90", unit: "YEAR" });
  w.paypal.webhooks.push({ id: "WH-1", url: w.origin + "/api/paypal/webhook" });
  w.env.PAYPAL_PLAN_MONTHLY = "P-MONTHLY"; w.env.PAYPAL_PLAN_YEARLY = "P-YEARLY"; w.env.PAYPAL_WEBHOOK_ID = "WH-1";
}
// Nutzer abonniert, genehmigt bei PayPal und kehrt zurück (inkl. Rückkehr-Bestätigung)
export async function subscribeAndPay(w, client, plan, at) {
  const s = await client.post("/api/billing/subscribe", { plan: plan || "monthly" });
  if (s.status !== 200) throw new Error("subscribe: " + s.text);
  w.paypal.approve(s.json.subscriptionId, { at: at || Date.now() });
  const conf = await client.post("/api/billing/confirm", { subscriptionId: s.json.subscriptionId });
  return { id: s.json.subscriptionId, subscribe: s, confirm: conf };
}
export function saleEvent(w, subId, saleId, cents, o) {
  return w.paypal.makeEvent("PAYMENT.SALE.COMPLETED", { id: saleId, state: "completed", amount: { total: (cents / 100).toFixed(2), currency: "EUR" }, billing_agreement_id: subId, create_time: new RealDate((o && o.at) || Date.now()).toISOString() }, o);
}
