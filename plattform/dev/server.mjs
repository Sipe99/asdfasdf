// Lokaler Entwicklungs-/Test-Server: führt den ECHTEN Worker-Code (dist/worker.test.mjs) mit nachgebauter Datenbank (SQLite im Speicher),
// nachgebautem PayPal und E-Mail-Dienst aus und liefert die App-Dateien aus. NUR für Tests/Entwicklung – nie für den Betrieb.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeWorld, clock, setupPaypal } from "../tests/harness.mjs";
import { pagesAssets } from "../tests/pages_assets.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const PORT = Number(process.env.PORT || 8787);
const APP_DIR = process.env.APP_DIR || path.join(ROOT, "app");
const ORIGIN = "http://localhost:" + PORT;

// Statische Dateien wie bei Cloudflare Pages (Weiterleitung /index.html → /, „schöne Adressen“, Einzelseiten-Modus) – siehe tests/pages_assets.mjs
const assets = pagesAssets((p) => {
  let rel; try { rel = decodeURIComponent(p); } catch (e) { return null; }
  const f = path.join(APP_DIR, rel);
  if (!f.startsWith(APP_DIR + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return null;
  const st = fs.statSync(f);
  return { body: fs.readFileSync(f), etag: '"' + st.mtimeMs + "-" + st.size + '"' };
});
const extraEnv = {};
if (process.env.ENVIRONMENT) extraEnv.ENVIRONMENT = process.env.ENVIRONMENT;
if (process.env.TRIAL_HOURS) extraEnv.TRIAL_HOURS = process.env.TRIAL_HOURS;
if (process.env.CSP_STRICT) extraEnv.CSP_STRICT = process.env.CSP_STRICT;
if (process.env.REQUIRE_ADMIN_2FA) extraEnv.REQUIRE_ADMIN_2FA = process.env.REQUIRE_ADMIN_2FA;
// Nachgebaute KI (Cloudflare-„AI“-Binding) für die Tests von „KI Einfüllen“; Text mit „BOOM“ löst einen Fehler aus
const aiCalls = [];
if (process.env.FAKE_AI === "1") {
  extraEnv.AI = {
    run: async (model, input) => {
      const u = (input.messages || []).filter((m) => m.role === "user").pop();
      const text = String((u && u.content) || "");
      aiCalls.push({ model, text, at: Date.now() });
      if (/BOOM/.test(text)) throw new Error("Simulierter KI-Fehler");
      return { response: JSON.stringify({ entries: [{ date: "2026-12-04", blocks: [{ start: "07:00", end: "15:00" }], site: "", category: "Montage", note: "KI-Testeintrag", colleagues: [], breakMinutes: 30, uncertain: [], questions: [] }], warnings: [] }) };
    }
  };
}
const world = await makeWorld({ origin: ORIGIN, env: Object.assign({ ASSETS: assets, ADMIN_EMAILS: "boss@example.com", PBKDF2_ITER: "20000", AI_DAILY_LIMIT: "30", TURNSTILE_SECRET: "", TURNSTILE_SITEKEY: "" }, extraEnv) });
if (process.env.PAYPAL_READY !== "0") setupPaypal(world);

function readBody(req) { return new Promise((resolve) => { const ch = []; req.on("data", (c) => ch.push(c)); req.on("end", () => resolve(Buffer.concat(ch))); }); }
function send(res, status, obj) { res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); }

async function dev(req, res, url, body) {
  const p = url.pathname.slice("/__dev/".length);
  const j = () => { try { return JSON.parse(body.toString("utf8") || "{}"); } catch (e) { return {}; } };
  if (p === "mails") { const to = url.searchParams.get("to"); return send(res, 200, world.mails.filter((m) => !to || m.to === to)); }
  if (p === "clock") { const b = j(); if (b.real) clock.real(); if (b.set != null) clock.set(Number(b.set)); if (b.advance != null) clock.advance(Number(b.advance)); return send(res, 200, { now: Date.now() }); }
  if (p === "paypal/approve") { const b = j(); world.paypal.approve(b.id, { at: Date.now() }); return send(res, 200, { ok: true }); }
  if (p === "paypal/sale") {
    const b = j(); const ev = world.paypal.makeEvent("PAYMENT.SALE.COMPLETED", { id: b.saleId || ("SALE-" + b.id), state: "completed", amount: { total: (Number(b.cents) / 100).toFixed(2), currency: "EUR" }, billing_agreement_id: b.id, create_time: new Date().toISOString() });
    const r = await world.worker.fetch(new Request(ORIGIN + "/api/paypal/webhook", { method: "POST", headers: ev.headers, body: ev.body }), world.env, { waitUntil() {} });
    return send(res, r.status, { status: r.status });
  }
  if (p === "paypal/event") {
    const b = j(); const ev = world.paypal.makeEvent(b.type, b.resource);
    const r = await world.worker.fetch(new Request(ORIGIN + "/api/paypal/webhook", { method: "POST", headers: ev.headers, body: ev.body }), world.env, { waitUntil() {} });
    return send(res, r.status, { status: r.status });
  }
  if (p === "sql") { const q = url.searchParams.get("q") || ""; if (!/^\s*select\b/i.test(q)) return send(res, 400, { error: "nur SELECT" }); return send(res, 200, world.db.q(q)); }
  if (p === "exec") { const b = j(); world.db.x(b.sql, ...(b.args || [])); return send(res, 200, { ok: true }); }
  if (p === "paypal/calls") return send(res, 200, world.paypal.calls);
  if (p === "totp") { const b = j(); const code = await world.t.hotp(world.t.b32dec(b.secret), Math.floor(Date.now() / 30000) + (b.offset || 0)); return send(res, 200, { code }); }
  if (p === "ai/calls") return send(res, 200, aiCalls);
  if (p === "ping") return send(res, 200, { ok: true, now: Date.now() });
  return send(res, 404, { error: "unbekannt" });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, ORIGIN);
    const body = await readBody(req);
    if (url.pathname.startsWith("/__dev/")) return await dev(req, res, url, body);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
    headers.set("cf-connecting-ip", String(req.headers["x-test-ip"] || "10.9.9.9"));
    const method = req.method || "GET";
    const r = await world.worker.fetch(new Request(url.href, { method, headers, body: method === "GET" || method === "HEAD" ? undefined : body, redirect: "manual" }), world.env, { waitUntil() {} });
    const out = {}; r.headers.forEach((v, k) => { if (k !== "set-cookie") out[k] = v; });
    const cookies = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
    if (cookies.length) out["set-cookie"] = cookies;
    res.writeHead(r.status, out);
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) { console.error("dev-server:", e && e.stack || e); try { res.writeHead(500, { "content-type": "text/plain" }); res.end("dev-server Fehler: " + (e && e.message)); } catch (e2) { /* egal */ } }
});
server.listen(PORT, () => console.log("Dev-Server bereit: " + ORIGIN + "  (App-Ordner: " + APP_DIR + ")"));
