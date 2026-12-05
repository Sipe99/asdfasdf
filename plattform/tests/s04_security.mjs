import { test, assert, makeWorld, makeAdmin, setupPaypal, clock, day, hour, minute } from "./harness.mjs";
import crypto from "node:crypto";

const G12 = "Szenario 12 · Manipulation von Dropbox-Dateien/-Status";
const G14 = "Szenario 14 · Normaler Nutzer greift auf den Admin-Bereich zu";
const GS = "Sicherheit · Allgemein";
const PW = "Sehr-sicheres-Passwort-1";
const T0 = Date.UTC(2026, 11, 7, 8, 0, 0);
const TRIAL = 168 * hour;
const ADMIN_ROUTES = [["GET", "/api/admin/overview"], ["GET", "/api/admin/status"], ["GET", "/api/admin/users"], ["GET", "/api/admin/user?id=x"], ["POST", "/api/admin/user/action", { userId: "x", action: "delete" }],
  ["GET", "/api/admin/codes"], ["POST", "/api/admin/codes/create", { type: "LIFETIME" }], ["POST", "/api/admin/codes/revoke", { ids: ["x"] }], ["POST", "/api/admin/codes/delete", { ids: ["x"] }],
  ["GET", "/api/admin/licenses"], ["POST", "/api/admin/licenses/grant", { userId: "x", permanent: true }], ["POST", "/api/admin/licenses/revoke", { id: "x" }], ["GET", "/api/admin/payments"], ["GET", "/api/admin/audit"],
  ["POST", "/api/admin/paypal/setup", {}], ["GET", "/api/admin/testlab/state"], ["POST", "/api/admin/testlab/action", { action: "reset_all" }]];

/* ---------------------------------------------------------------- Szenario 12 */
test(G12, "Dropbox-Angaben können PRO weder freischalten noch die Testphase verlängern; zusätzliche Felder werden ignoriert", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client(); await c.signupLogin("a@example.com");
  const end = w.user("a@example.com").trial_ends_at;
  clock.set(end + day);
  const evil = { connected: true, share: true, accountId: "dbid:AAAA", pro: true, license: "LIFETIME", plan: "PRO", trial_ends_at: end + 999 * day, role: "admin", entitlement: { pro: true }, source: "dropbox", accessToken: "SECRET-ACCESS-TOKEN-123", refreshToken: "SECRET-REFRESH-TOKEN-456" };
  assert.equal((await c.post("/api/me/dropbox", evil)).status, 200);
  const me = (await c.me()).json;
  assert.equal(me.entitlement.pro, false, "Dropbox darf nie über PRO entscheiden"); assert.equal(me.user.role, "user");
  assert.equal(w.user("a@example.com").trial_ends_at, end);
  assert.equal(me.user.dropbox.connected, true);
  const dump = JSON.stringify(w.db.q("SELECT * FROM users")) + JSON.stringify(w.db.q("SELECT * FROM audit_log"));
  assert.ok(!dump.includes("SECRET-ACCESS-TOKEN") && !dump.includes("SECRET-REFRESH-TOKEN"), "Dropbox-Tokens dürfen nie auf dem Server landen");
  const cols = w.db.q("SELECT m.name t, p.name c FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type='table'").filter((r) => /dropbox|google/i.test(r.c)).map((r) => r.c);
  assert.deepEqual(cols.sort(), ["dropbox_connected", "dropbox_last_seen", "dropbox_ref", "dropbox_since"], "nur Status-Felder, keine Tokens");
});
test(G12, "Admin sieht Dropbox-Status (verbunden, seit wann, zuletzt aktiv); die Kennung nur, wenn der Nutzer sie freigibt", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w); const a = w.client(), b = w.client(); await a.signupLogin("a@example.com"); await b.signupLogin("b@example.com");
  await a.post("/api/me/dropbox", { connected: true, share: true, accountId: "dbid:SHARED" }); await b.post("/api/me/dropbox", { connected: true, accountId: "dbid:PRIVATE" });
  const list = (await admin.get("/api/admin/users?q=example.com&limit=50")).json.users;
  const ua = list.find((u) => u.email === "a@example.com"), ub = list.find((u) => u.email === "b@example.com");
  assert.equal(ua.dropbox.connected, true); assert.equal(ua.dropbox.sharedId, "dbid:SHARED"); assert.equal(ua.dropbox.since, T0); assert.equal(ua.dropbox.state, "active");
  assert.equal(ub.dropbox.sharedId, null, "ohne Freigabe keine Kennung"); assert.ok(!JSON.stringify(list).includes("dbid:PRIVATE"));
  clock.set(T0 + 10 * day); assert.equal((await admin.get("/api/admin/users?q=a@example.com")).json.users[0].dropbox.state, "idle", "länger nicht gesehen");
  await a.post("/api/me/dropbox", { connected: false });
  const after = (await admin.get("/api/admin/users?q=a@example.com")).json.users[0].dropbox; assert.equal(after.connected, false); assert.equal(after.since, null); assert.equal(after.sharedId, null);
});

/* ---------------------------------------------------------------- Szenario 14 */
test(G14, "Normale Nutzer und anonyme Besucher kommen an keine einzige Admin-Funktion", async () => {
  const w = await makeWorld(); const admin = await makeAdmin(w); const u = w.client(); await u.signupLogin("u@example.com"); const anon = w.client();
  for (const [m, p, b] of ADMIN_ROUTES) {
    const ru = await u.req(m, p, b), ra = await anon.req(m, p, b);
    assert.equal(ru.status, 403, "Nutzer: " + m + " " + p + " → " + ru.status); assert.equal(ru.json.error, "forbidden");
    assert.equal(ra.status, 401, "anonym: " + m + " " + p + " → " + ra.status);
  }
  assert.equal(w.db.q("SELECT * FROM users").length, 2);
});
test(G14, "Die Admin-Seite /admin ist für Nicht-Admins nicht vorhanden (404) – auch nicht mit Tricks", async () => {
  const w = await makeWorld(); const admin = await makeAdmin(w); const u = w.client(); await u.signupLogin("u@example.com"); const anon = w.client();
  for (const p of ["/admin", "/admin/", "/ADMIN", "/admin/index.html", "/admin.html", "/admin?x=1"]) {
    assert.equal((await u.get(p)).status === 200 && (await u.get(p)).text.includes("Admin"), false, p);
  }
  assert.equal((await u.get("/admin")).status, 404); assert.equal((await anon.get("/admin")).status, 404);
  const ok = await admin.get("/admin"); assert.equal(ok.status, 200); assert.match(ok.headers.get("content-security-policy"), /default-src 'self'/);
});
test(G14, "Admin ohne Zwei-Faktor wird abgewiesen, bis er ihn einrichtet; veraltete 2FA-Prüfung (12 h) verlangt neuen Code", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client(); await c.signupLogin("boss@example.com");
  assert.equal(w.user("boss@example.com").role, "admin");
  const r = await c.get("/api/admin/overview"); assert.equal(r.status, 403); assert.equal(r.json.error, "mfa_required"); assert.equal(r.json.enroll, true);
  assert.equal((await c.get("/admin")).status, 403);
  const s = await c.post("/api/me/totp/setup"); const secret = w.t.b32dec(s.json.secret);
  await c.post("/api/me/totp/enable", { code: await w.t.hotp(secret, Math.floor(Date.now() / 30000)) });
  assert.equal((await c.get("/api/admin/overview")).status, 200);
  clock.advance(13 * hour);
  const stale = await c.get("/api/admin/overview"); assert.equal(stale.status, 403); assert.equal(stale.json.error, "mfa_required"); assert.equal(stale.json.enroll, false);
  assert.equal((await c.post("/api/auth/mfa", { code: "123456" })).status, 401);
  assert.equal((await c.post("/api/auth/mfa", { code: await w.t.hotp(secret, Math.floor(Date.now() / 30000)) })).status, 200);
  assert.equal((await c.get("/api/admin/overview")).status, 200);
});
test(G14, "Admin-Rechte lassen sich nicht selbst vergeben oder erschleichen", async () => {
  const w = await makeWorld(); const u = w.client(); await u.signupLogin("u@example.com");
  await u.post("/api/me/update", { name: "x", role: "admin", isAdmin: true });
  assert.equal(w.user("u@example.com").role, "user");
  await u.post("/api/auth/register", { email: "n@example.com", password: PW, acceptTerms: true, role: "admin", is_admin: 1 });
  assert.equal(w.user("n@example.com").role, "user");
  // Angreifer registriert die Admin-Adresse zuerst (unbestätigt) – Rolle gibt es nur nach Bestätigung durch den Postfach-Besitzer
  const att = w.client("6.6.6.6"); await att.post("/api/auth/register", { email: "boss@example.com", password: "Angreifer-Passwort-1", acceptTerms: true });
  assert.equal(w.user("boss@example.com").role, "user"); assert.equal(w.user("boss@example.com").status, "pending");
  assert.equal((await att.post("/api/auth/login", { email: "boss@example.com", password: "Angreifer-Passwort-1" })).status, 403);
  const boss = w.client("7.7.7.7"); await boss.signupLogin("boss@example.com");
  assert.equal(w.user("boss@example.com").role, "admin"); assert.equal((await att.post("/api/auth/login", { email: "boss@example.com", password: "Angreifer-Passwort-1" })).status, 401);
});
test(G14, "Admin kann sich nicht selbst sperren/löschen und fremde Admins nicht anfassen; gesperrte Nutzer fliegen sofort raus", async () => {
  const w = await makeWorld(); const a1 = await makeAdmin(w, "boss@example.com"); w.env.ADMIN_EMAILS = "boss@example.com,boss2@example.com"; const a2 = await makeAdmin(w, "boss2@example.com");
  const id1 = w.user("boss@example.com").id, id2 = w.user("boss2@example.com").id;
  for (const act of ["disable", "delete"]) assert.equal((await a1.post("/api/admin/user/action", { userId: id1, action: act })).status, 400, "selbst: " + act);
  for (const act of ["disable", "delete", "revoke_sessions"]) assert.equal((await a1.post("/api/admin/user/action", { userId: id2, action: act })).status, 403, "anderer Admin: " + act);
  const u = w.client(); await u.signupLogin("u@example.com"); const uid = w.user("u@example.com").id;
  assert.equal((await a1.post("/api/admin/user/action", { userId: uid, action: "disable" })).status, 200);
  assert.equal((await u.get("/api/me")).status, 401, "bestehende Sitzung beendet");
  assert.equal((await u.post("/api/auth/login", { email: "u@example.com", password: PW })).status, 403);
  await a1.post("/api/admin/user/action", { userId: uid, action: "enable" });
  assert.equal((await u.post("/api/auth/login", { email: "u@example.com", password: PW })).status, 200);
});
test(G14, "Testlabor ist in der PRODUKTION für alle gesperrt – auch für Admins; Umgebungs-Kennung der Datenbank wird geprüft", async () => {
  const wp = await makeWorld({ env: { ENVIRONMENT: "production" } }); const admin = await makeAdmin(wp);
  const st = await admin.get("/api/admin/testlab/state"); assert.equal(st.status, 403); assert.equal(st.json.error, "testlab_disabled");
  for (const body of [{ action: "create_user", preset: "new_trial" }, { action: "advance_time", ms: 86400000 }, { action: "reset_all" }]) {
    const r = await admin.post("/api/admin/testlab/action", body); assert.equal(r.status, 403, body.action); assert.equal(r.json.error, "testlab_disabled");
  }
  assert.equal(wp.db.q("SELECT * FROM users WHERE is_test=1").length, 0);
  assert.equal(wp.db.one("SELECT value v FROM settings WHERE key='test_offset_ms'"), null);
  assert.equal((await admin.get("/api/config")).json.testLab, false);
  // Datenbank sagt „production“, Server läuft aber als „staging“ (falsche Bindung) → alles gesperrt
  const ws = await makeWorld({ env: { ENVIRONMENT: "staging" } }); const c = ws.client(); await c.signup("x@example.com");
  ws.db.x("UPDATE settings SET value='production' WHERE key='environment'");
  const w2 = Object.assign({}, ws, { env: Object.assign({}, ws.env, { DB: ws.db }) });
  const mod = await import("../dist/worker.test.mjs?fresh=1");                       // frischer Modul-Zustand ohne Zwischenspeicher
  const res = await mod.default.fetch(new Request("https://app.test/api/config"), Object.assign({}, ws.env), {});
  assert.equal(res.status, 503); assert.equal((await res.json()).error, "environment_mismatch");
});
test(G14, "Rolle und Zwei-Faktor werden bei JEDER Admin-Anfrage serverseitig geprüft (nicht nur beim Anmelden)", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  assert.equal((await admin.get("/api/admin/overview")).status, 200);
  w.db.x("UPDATE users SET role='user' WHERE email='boss@example.com'");             // Rolle wird entzogen, Sitzung besteht noch
  admin.autoRefresh = false;
  assert.equal((await admin.get("/api/admin/overview")).status, 403);
  w.db.x("UPDATE users SET role='admin', totp_enabled=0 WHERE email='boss@example.com'");   // 2FA entfernt
  assert.equal((await admin.get("/api/admin/overview")).status, 403);
});

/* ---------------------------------------------------------------- Allgemeine Sicherheit */
test(GS, "Nur freigegebene Dateien werden ausgeliefert (kein Server-Quelltext, keine Tests, kein .git)", async () => {
  const w = await makeWorld(); const c = w.client();
  for (const p of ["/_worker.js", "/src/00_util.js", "/tests/x.js", "/.git/config", "/../etc/passwd", "/%2e%2e/secret", "/wrangler.toml", "/package.json"]) assert.equal((await c.get(p)).status, 404, p);
  for (const p of ["/", "/index.html", "/sw.js", "/manifest.webmanifest"]) assert.equal((await c.get(p)).status, 200, p);
  assert.equal((await c.raw("POST", "/index.html", "x", {}, false)).status, 405);
});
test(GS, "Strenge Content-Security-Policy mit Hash des Inline-Skripts (kein unsafe-inline für Skripte) und Sicherheits-Header", async () => {
  const w = await makeWorld(); const c = w.client(); const r = await c.get("/");
  const csp = r.headers.get("content-security-policy"); assert.ok(csp, "CSP fehlt");
  const hash = "'sha256-" + crypto.createHash("sha256").update("window.__x=1;").digest("base64") + "'";
  const scriptSrc = csp.split(";").map((s) => s.trim()).find((s) => s.startsWith("script-src "));
  assert.ok(scriptSrc.includes(hash), "Hash des Inline-Skripts fehlt: " + scriptSrc); assert.ok(!/unsafe-inline|unsafe-eval|\*/.test(scriptSrc));
  for (const d of ["script-src-attr 'none'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'", "default-src 'self'"]) assert.ok(csp.includes(d), d);
  const dir = (n) => (csp.split(";").map((v) => v.trim()).find((v) => v.startsWith(n + " ")) || "");
  assert.ok(dir("style-src").includes("https://fonts.googleapis.com") && dir("font-src").includes("https://fonts.gstatic.com"), "Google Fonts müssen laden dürfen (bestehende App)");
  assert.ok(/\bhttps:/.test(dir("img-src")) && /\bhttps:/.test(dir("connect-src")), "Bilder und Cloud-/KI-Verbindungen der bestehenden App dürfen nicht blockiert werden");
  assert.ok(dir("frame-src").includes("https://www.youtube.com") && dir("manifest-src").includes("data:"), "YouTube-Rezeptvideos und eingebettetes Manifest");
  assert.ok(!/unsafe-eval|\*/.test(csp), "kein eval, keine Platzhalter-Quellen");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff"); assert.equal(r.headers.get("x-frame-options"), "DENY");
  assert.match(r.headers.get("strict-transport-security"), /max-age=\d{7,}/); assert.equal(r.headers.get("referrer-policy"), "strict-origin-when-cross-origin"); assert.ok(r.headers.get("permissions-policy"));
  assert.equal(r.headers.get("cache-control"), "no-cache");
  const api = await c.get("/api/health"); assert.equal(api.headers.get("x-content-type-options"), "nosniff"); assert.equal(api.headers.get("cache-control"), "no-store");
  const w2 = await makeWorld({ env: { CSP_STRICT: "0" } }); const r2 = await w2.client().get("/");
  assert.ok(r2.headers.get("content-security-policy-report-only") && !r2.headers.get("content-security-policy"), "Beobachtungsmodus für den Einstieg");
});
test(GS, "Sitzungs-Cookie: HttpOnly, Secure, SameSite=Lax, __Host-Präfix, kein Domain-Attribut", async () => {
  const w = await makeWorld(); const c = w.client(); await c.signup("a@example.com");
  const r = await c.post("/api/auth/login", { email: "a@example.com", password: PW });
  const sc = r.headers.getSetCookie()[0];
  assert.match(sc, /^__Host-sn=[A-Za-z0-9_-]{43};/); for (const f of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/"]) assert.ok(sc.includes(f), f); assert.ok(!/Domain=/i.test(sc));
  assert.ok(!r.text.includes(c.jar["__Host-sn"]), "Das Sitzungs-Token darf nie im Antworttext stehen");
  const out = await c.post("/api/auth/logout"); assert.match(out.headers.getSetCookie()[0], /Max-Age=0/); assert.equal((await c.get("/api/me")).status, 401);
});
test(GS, "Produktion: unter fremder Adresse (z. B. pages.dev) wird auf die eigene Adresse umgeleitet; fremde Herkunft für API abgelehnt", async () => {
  const w = await makeWorld({ env: { ENVIRONMENT: "production" } });
  const res = await w.worker.fetch(new Request("https://projekt.pages.dev/index.html?x=1"), w.env, {});
  assert.equal(res.status, 308); assert.equal(res.headers.get("location"), "https://app.test/index.html?x=1");
  const r = await w.worker.fetch(new Request("https://projekt.pages.dev/api/auth/login", { method: "POST", headers: { origin: "https://projekt.pages.dev", "content-type": "application/json" }, body: "{}" }), w.env, {});
  assert.equal(r.status, 403);
});
test(GS, "Sicherer Standard: Unbekannte/fehlende ENVIRONMENT-Angabe gilt als PRODUKTION (Testlabor aus, nur LIVE-PayPal)", async () => {
  const w = await makeWorld(); const t = w.t;
  for (const v of [undefined, "", "prod", "Production", "dev", "live", "stagin"]) { const c = t.cfg({ ENVIRONMENT: v }); assert.equal(c.isProduction, true, String(v)); assert.equal(c.paypalMode, "live"); }
  for (const v of ["staging", "test", "STAGING"]) { const c = t.cfg({ ENVIRONMENT: v }); assert.equal(c.isProduction, false); assert.equal(c.paypalMode, "sandbox"); }
});
test(GS, "Fehlende Geheimnisse führen zu klaren 503-Meldungen statt zu Abstürzen oder unsicherem Verhalten", async () => {
  const w = await makeWorld({ env: { PEPPER: "" } }); const c = w.client();
  const r = await c.post("/api/auth/register", { email: "a@example.com", password: PW, acceptTerms: true }); assert.equal(r.status, 503); assert.equal(r.json.error, "not_configured");
  assert.equal(w.users().length, 0);
  const w2 = await makeWorld({ env: { TICKET_JWK: "" } }); const c2 = w2.client(); await c2.signup("a@example.com");
  assert.equal((await c2.post("/api/auth/login", { email: "a@example.com", password: PW })).status, 503);
  assert.equal((await c2.get("/api/config")).json.configured, false);
  const w3 = await makeWorld({ env: { ENVIRONMENT: "production", EMAIL_MODE: "log", RESEND_API_KEY: "" } }); const r3 = await w3.client().post("/api/auth/register", { email: "a@example.com", password: PW, acceptTerms: true });
  assert.equal(r3.status, 503); assert.equal(r3.json.error, "email_not_configured");
  const w4 = await makeWorld({ env: { DB: undefined } }); assert.equal((await w4.client().get("/api/health")).status, 503);
});
test(GS, "Interne Fehler zeigen keine Stack-Traces und keine Geheimnisse", async () => {
  const w = await makeWorld(); const c = w.client(); await c.signup("a@example.com");
  const orig = w.env.DB.prepare.bind(w.env.DB);
  w.env.DB.prepare = (sql) => { if (/FROM users WHERE email_norm/.test(sql)) throw new Error("kaputt: " + w.env.PEPPER + " /home/secret/path.js:12"); return orig(sql); };
  const r = await c.post("/api/auth/login", { email: "a@example.com", password: PW });
  assert.equal(r.status, 500); assert.equal(r.json.error, "server_error"); assert.ok(!/kaputt|PEPPER|test-pepper|\.js:|at /.test(r.text));
});
test(GS, "Roboter-Schutz (Turnstile) und Passwort-Leaks (HIBP) greifen, wenn aktiviert", async () => {
  const w = await makeWorld({ env: { TURNSTILE_SECRET: "ts-secret", TURNSTILE_SITEKEY: "site" } }); const c = w.client(); w.turnstileOk.add("ok-token-0123456789");
  assert.equal((await c.post("/api/auth/register", { email: "a@example.com", password: PW, acceptTerms: true })).json.error, "captcha_required");
  assert.equal((await c.post("/api/auth/register", { email: "a@example.com", password: PW, acceptTerms: true, turnstile: "kurz" })).json.error, "captcha_required");
  assert.equal((await c.post("/api/auth/register", { email: "a@example.com", password: PW, acceptTerms: true, turnstile: "falsch-falsch-falsch" })).json.error, "captcha_failed");
  assert.equal((await c.post("/api/auth/register", { email: "a@example.com", password: PW, acceptTerms: true, turnstile: "ok-token-0123456789" })).status, 200);
  assert.equal((await c.get("/api/config")).json.turnstileSiteKey, "site");
  const csp = (await c.get("/")).headers.get("content-security-policy"); assert.match(csp, /challenges\.cloudflare\.com/);
  const crypto2 = await import("node:crypto");
  const w2 = await makeWorld({ env: { HIBP_CHECK: "1" } }); const sha = crypto2.createHash("sha1").update("Bekanntes-Leak-Passwort-9").digest("hex").toUpperCase();
  w2.pwned.add(sha.slice(5) + ":42"); const c2 = w2.client();
  assert.equal((await c2.post("/api/auth/register", { email: "a@example.com", password: "Bekanntes-Leak-Passwort-9", acceptTerms: true })).json.error, "pwned_password");
  assert.equal((await c2.post("/api/auth/register", { email: "a@example.com", password: PW, acceptTerms: true })).status, 200);
});
test(GS, "Eingaben mit Schadcode: Name wird bereinigt, Mails sind maskiert, Zeilenumbrüche in Adressen abgelehnt, SQL-Zeichen bleiben wirkungslos", async () => {
  const w = await makeWorld(); const c = w.client();
  await c.post("/api/auth/register", { email: "a@example.com", password: PW, acceptTerms: true, name: '<img src=x onerror=alert(1)><script>alert(2)</script>Anna' });
  const stored = w.user("a@example.com").name; assert.ok(!/[<>]/.test(stored), stored);
  assert.ok(!/<img|<script/.test(w.lastMail("a@example.com").html), "HTML-Mail enthält ungefilterte Tags");
  assert.equal((await c.post("/api/auth/register", { email: "a@example.com\nBcc: x@evil.example", password: PW, acceptTerms: true })).json.error, "bad_email");
  assert.equal((await c.post("/api/auth/register", { email: "\"a b\"@example.com", password: PW, acceptTerms: true })).json.error, "bad_email");
  const admin = await makeAdmin(w);
  for (const q of ["' OR 1=1 --", "%", "_", "\\", "'; DROP TABLE users; --"]) { const r = await admin.get("/api/admin/users?q=" + encodeURIComponent(q) + "&filter=" + encodeURIComponent("pro'; DROP TABLE users; --")); assert.equal(r.status, 200); }
  assert.ok(w.db.q("SELECT * FROM users").length >= 2, "Tabelle users muss unversehrt sein");
  assert.equal((await c.raw("POST", "/api/auth/login", "x".repeat(70000), { "content-type": "application/json" })).status, 413);
  assert.equal((await c.raw("POST", "/api/auth/login", "[1,2,3]", { "content-type": "application/json" })).status, 400);
});
test(GS, "Anmelde-Versuche werden gebremst (je E-Mail und je Adresse), auch mit richtigem Passwort während der Sperre", async () => {
  const w = await makeWorld(); const c = w.client("5.5.5.5"); await c.signup("a@example.com");
  let last; for (let i = 0; i < 12; i++) last = await c.post("/api/auth/login", { email: "a@example.com", password: "falsch-falsch-" + i });
  assert.equal(last.status, 429); assert.ok(last.headers.get("retry-after"));
  assert.equal((await c.post("/api/auth/login", { email: "a@example.com", password: PW })).status, 429, "während der Sperre gilt auch das richtige Passwort nicht");
  const other = w.client("5.5.5.6"); assert.equal((await other.post("/api/auth/login", { email: "a@example.com", password: PW })).status, 429, "Sperre gilt für das Konto, nicht nur für die Adresse");
  clock.advance(16 * minute);
  assert.equal((await other.post("/api/auth/login", { email: "a@example.com", password: PW })).status, 200);
});
test(GS, "Passwortänderung beendet alle anderen Geräte, bei Änderung kommt eine Hinweis-Mail", async () => {
  const w = await makeWorld(); const a = w.client("1.1.1.1"), b = w.client("2.2.2.2"); await a.signupLogin("a@example.com"); await b.post("/api/auth/login", { email: "a@example.com", password: PW });
  assert.equal((await a.post("/api/me/password", { current: "falsch", next: "Neues-Passwort-2027-x" })).status, 403);
  assert.equal((await a.post("/api/me/password", { current: PW, next: "zu kurz" })).status, 400);
  assert.equal((await a.post("/api/me/password", { current: PW, next: "Neues-Passwort-2027-x" })).status, 200);
  assert.equal((await b.get("/api/me")).status, 401); assert.equal((await a.get("/api/me")).status, 200);
  assert.match(w.lastMail("a@example.com").subject, /Passwort wurde geändert/);
});

/* ---------------------------------------------------------------- Auslieferung der Dateien wie bei Cloudflare Pages */
const GP = "Sicherheit · Auslieferung der Dateien (wie Cloudflare Pages)";
test(GP, "Startseite: „/“ und „/index.html“ kommen direkt mit 200 – obwohl der Asset-Server „/index.html“ nach „/“ umleitet (keine Weiterleitungsschleife)", async () => {
  const w = await makeWorld(); const c = w.client();
  const direct = await w.assetServer.fetch(new Request(w.origin + "/index.html"));
  assert.equal(direct.status, 308); assert.equal(direct.headers.get("location"), "/", "Der Nachbau muss sich wie Cloudflare Pages verhalten, sonst beweist dieser Test nichts");
  for (const p of ["/", "/index.html", "/index.html?x=1", "/?x=1"]) {
    const r = await c.get(p);
    assert.equal(r.status, 200, p); assert.equal(r.headers.get("location"), null, p + " darf nicht weiterleiten");
    assert.ok(r.text.includes("window.__x=1;"), p + " liefert die App"); assert.ok(r.headers.get("content-security-policy"), p + " braucht die Sicherheitsrichtlinie");
    assert.match(r.headers.get("content-type"), /text\/html/);
  }
  assert.equal((await c.raw("HEAD", "/", undefined, {})).status, 200);
});
test(GP, "Rechtstexte und Symbole: mit und ohne „.html“ erreichbar (Weiterleitungen des Asset-Servers werden intern verfolgt); alles andere bleibt 404 – auch im Einzelseiten-Modus", async () => {
  const w = await makeWorld(); const c = w.client();
  assert.equal((await w.assetServer.fetch(new Request(w.origin + "/legal/agb.html"))).status, 308, "Nachbau: Pages leitet /seite.html nach /seite um");
  for (const p of ["/legal/agb.html", "/legal/agb", "/legal/datenschutz.html", "/legal/datenschutz", "/legal/impressum.html", "/legal/impressum"]) {
    const r = await c.get(p); assert.equal(r.status, 200, p); assert.match(r.headers.get("content-type"), /text\/html/, p); assert.ok(r.headers.get("content-security-policy"), p); assert.equal(r.headers.get("location"), null, p);
  }
  assert.ok((await c.get("/legal/agb.html")).text.includes("Nutzungsbedingungen"));
  const img = await c.get("/icons/icon-192.png"); assert.equal(img.status, 200); assert.equal(img.headers.get("content-type"), "image/png");
  assert.equal((await c.get("/favicon.png")).status, 200); assert.match((await c.get("/robots.txt")).headers.get("content-type"), /text\/plain/);
  // Der Asset-Server liefert für Unbekanntes die Startseite (Einzelseiten-Modus) – das darf nie als „Datei“ erscheinen
  assert.equal((await w.assetServer.fetch(new Request(w.origin + "/icons/fehlt.png"))).status, 200, "Nachbau: Einzelseiten-Modus liefert die Startseite");
  for (const p of ["/icons/fehlt.png", "/favicon.ico", "/icons/", "/icons/x/y.png", "/icons/..%2f..%2fsecret.png", "/legal/", "/legal/foo", "/legal/foo.html", "/legal/agb/", "/legal/agb.html/x", "/legal/%2e%2e/_worker.js", "/legal/..%2f_worker.js", "/icons/%2e%2e/src/00_util.js", "/legal/agb.htm", "/legal/AGB", "/Legal/agb.html", "//legal/agb.html"])
    assert.equal((await c.get(p)).status, 404, p + " muss 404 sein");
});
test(GP, "Zwischenspeicher: eigenes ETag, 304 bei unveränderter Datei – neue Datei oder geänderte Sicherheitsrichtlinie (Turnstile, CSP-Modus) ergibt wieder 200; keine Cookies an den Asset-Server", async () => {
  const w = await makeWorld(); const c = w.client();
  const r1 = await c.get("/"); const e1 = r1.headers.get("etag"); assert.match(e1, /^"[0-9a-f]{12}\.[A-Za-z0-9_-]{12}"$/);
  const r2 = await c.get("/", { "if-none-match": e1 }); assert.equal(r2.status, 304); assert.equal(r2.text, ""); assert.equal(r2.headers.get("etag"), e1); assert.ok(r2.headers.get("content-security-policy"), "auch die 304-Antwort trägt die Richtlinie");
  assert.equal((await c.get("/", { "if-none-match": 'W/' + e1 })).status, 304, "schwaches Gegenstück (nach Kompression) zählt als gleich");
  assert.equal((await c.get("/", { "if-none-match": '"anderes", ' + e1 })).status, 304); assert.equal((await c.get("/", { "if-none-match": "*" })).status, 304);
  assert.equal((await c.get("/", { "if-none-match": '"anderes"' })).status, 200); assert.equal((await c.get("/index.html", { "if-none-match": e1 })).status, 304, "gleiche Datei unter /index.html");
  w.assets["/index.html"] = w.assets["/index.html"].replace("window.__x=1;", "window.__x=2;");
  const r3 = await c.get("/", { "if-none-match": e1 }); assert.equal(r3.status, 200, "neue App-Datei → Browser muss sie laden"); assert.notEqual(r3.headers.get("etag"), e1);
  assert.ok(r3.headers.get("content-security-policy").includes("'sha256-" + crypto.createHash("sha256").update("window.__x=2;").digest("base64") + "'"), "neuer Hash für das geänderte Inline-Skript");
  // gleiche Datei, aber andere Richtlinie → anderes ETag, sonst behielte der Browser die alte Richtlinie
  for (const env of [{ TURNSTILE_SITEKEY: "site" }, { CSP_STRICT: "0" }]) {
    const w2 = await makeWorld({ env }); const c2 = w2.client(); const a = await c2.get("/"); assert.notEqual(a.headers.get("etag"), e1, JSON.stringify(env));
    assert.equal((await c2.get("/", { "if-none-match": e1 })).status, 200, JSON.stringify(env));
  }
  const sw = await c.get("/sw.js"); assert.equal(sw.status, 200); assert.equal(sw.headers.get("cache-control"), "no-cache"); assert.equal(sw.headers.get("service-worker-allowed"), "/");
  assert.equal((await c.get("/sw.js", { "if-none-match": sw.headers.get("etag") })).status, 304);
  c.jar["__Host-sn"] = "geheimes-sitzungs-token";
  await c.get("/"); await c.get("/legal/agb.html", { "accept-encoding": "br, gzip", authorization: "Bearer x" });
  assert.ok(w.assetServer.calls.length >= 8);
  for (const call of w.assetServer.calls) for (const bad of ["cookie", "authorization", "accept-encoding", "if-none-match", "if-modified-since"]) assert.equal(call.headers[bad], undefined, bad + " darf nicht an den Asset-Server gehen: " + call.url);
});
test(GP, "Fehlverhalten des Asset-Servers (Weiterleitungsschleife, fremdes Ziel, kaputte Adresse, fehlende Zuordnung der Startseite) führt zu 404 bzw. sauberer Auslieferung – nie zu einer Endlosschleife", async () => {
  const loop = { n: 0, fetch: async (req) => { loop.n++; return new Response(null, { status: 308, headers: { location: new URL(req.url).pathname === "/" ? "/index.html" : "/" } }); } };
  const w = await makeWorld({ env: { ASSETS: loop } }); const c = w.client();
  assert.equal((await c.get("/")).status, 404); assert.equal((await c.get("/index.html")).status, 404); assert.ok(loop.n <= 10, "höchstens wenige Versuche, war " + loop.n);
  for (const loc of ["https://evil.example/", "http://[", "//evil.example/x"]) {
    const w2 = await makeWorld({ env: { ASSETS: { fetch: async () => new Response(null, { status: 308, headers: { location: loc } }) } } });
    assert.equal((await w2.client().get("/legal/agb.html")).status, 404, loc);
  }
  const noMap = { fetch: async (req) => { const p = new URL(req.url).pathname; return p === "/index.html" ? new Response("<!doctype html><title>ok</title>", { status: 200, headers: { "content-type": "text/html; charset=utf-8", etag: '"a"' } }) : new Response("nf", { status: 404 }); } };
  const w3 = await makeWorld({ env: { ASSETS: noMap } }); const r3 = await w3.client().get("/"); assert.equal(r3.status, 200); assert.ok(r3.text.includes("<title>ok</title>"));
  const w4 = await makeWorld({ env: { ASSETS: undefined } }); assert.equal((await w4.client().get("/")).status, 404);
});
