/* Stundennachweis Plattform-Server – GENERIERT durch build.mjs aus src/*.js. Nicht von Hand ändern. */
// ===== 00_util.js =====
/* ============================================================================
   Stundennachweis · Plattform-Server (Cloudflare Pages „advanced mode“, eine Datei)
   Diese Datei wird NICHT von Hand bearbeitet: Sie entsteht aus den Quell-Modulen (src/*.js) durch build.mjs.
   Kein Arbeitszeit-Datensatz liegt je auf diesem Server – nur Konto, Testphase, Lizenz, PayPal-Status, Dropbox-Status.
   ============================================================================ */

const SERVER_VERSION = "1.1.1";
const SCHEMA_VERSION = 1;
const enc = new TextEncoder();
const dec = new TextDecoder();
const SEC = 1000, MIN = 60000, HOUR = 3600000, DAY = 86400000;

/* ---------------------------------------------------------------- Fehler / Antworten */
class HttpError extends Error {
  constructor(status, code, message, extra) { super(message || code); this.status = status; this.code = code; this.extra = extra || null; }
}
function fail(status, code, message, extra) { throw new HttpError(status, code, message, extra); }
function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: Object.assign({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }, headers || {})
  });
}

/* ---------------------------------------------------------------- Kodierung / Zufall / Hash */
function b64u(bytes) {
  const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64u(str) {
  let s = String(str).replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s), a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return a;
}
function toHex(bytes) { return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join(""); }
function randBytes(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return a; }
function randHex(n) { return toHex(randBytes(n || 16)); }
function randToken() { return b64u(randBytes(32)); }
async function sha256(data) { return new Uint8Array(await crypto.subtle.digest("SHA-256", typeof data === "string" ? enc.encode(data) : data)); }
async function sha256Hex(data) { return toHex(await sha256(data)); }
async function sha1Hex(data) { return toHex(await crypto.subtle.digest("SHA-1", typeof data === "string" ? enc.encode(data) : data)); }   // nur für die Passwort-Leak-Prüfung (die Schnittstelle verlangt SHA-1)
async function hmacBytes(key, data) {
  const k = await crypto.subtle.importKey("raw", typeof key === "string" ? enc.encode(key) : key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, typeof data === "string" ? enc.encode(data) : data));
}
async function hmacHex(key, data) { return toHex(await hmacBytes(key, data)); }
// Vergleich ohne Zeit-Unterschiede (Länge wird mit verglichen)
function safeEq(a, b) {
  a = String(a); b = String(b);
  let r = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) r |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return r === 0;
}

/* ---------------------------------------------------------------- Einstellungen aus der Umgebung */
function cfg(env) {
  const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
  const envName = String(env.ENVIRONMENT || "production").toLowerCase();
  const environment = envName === "staging" || envName === "test" ? envName : "production"; // alles Unbekannte gilt als PRODUKTION (sicherer Standard)
  return {
    environment,
    isProduction: environment === "production",
    appOrigin: String(env.APP_ORIGIN || "").trim().replace(/\/+$/, ""),
    extraOrigins: String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean),
    trialMs: num(env.TRIAL_HOURS, 168) * HOUR,                    // 7 × 24 Stunden
    offlineGraceMs: num(env.OFFLINE_GRACE_HOURS, 72) * HOUR,      // wie lange ein Lizenz-Ticket ohne Netz gilt
    paymentGraceMs: num(env.PAYMENT_GRACE_DAYS, 3) * DAY,         // Karenzzeit bei Zahlungsproblemen
    sessionMs: num(env.SESSION_DAYS, 30) * DAY,
    pbkdf2Iter: Math.max(1000, Math.floor(num(env.PBKDF2_ITER, 100000))),
    aiDailyLimit: Math.floor(num(env.AI_DAILY_LIMIT, 30)),
    requireAdmin2fa: String(env.REQUIRE_ADMIN_2FA == null ? "1" : env.REQUIRE_ADMIN_2FA) !== "0",
    hibp: String(env.HIBP_CHECK || "0") === "1",
    emailMode: String(env.EMAIL_MODE || (env.RESEND_API_KEY ? "resend" : "log")).toLowerCase(),
    // Sandbox und Live sind an die Umgebung gebunden: Produktion = nur LIVE, Staging/Test = nur SANDBOX (kein Vermischen möglich).
    paypalMode: environment === "production" ? "live" : "sandbox",
    adminEmails: String(env.ADMIN_EMAILS || "").split(",").map((s) => s.trim()).filter(Boolean),
    cspStrict: String(env.CSP_STRICT == null ? "1" : env.CSP_STRICT) !== "0"
  };
}
// Testlabor und Zeitverschiebung sind NUR in „staging“ und „test“ erlaubt – nie in Produktion.
function testLabAllowed(c) { return !c.cfg.isProduction && c.dbEnvironment === c.cfg.environment; }

/* ---------------------------------------------------------------- Prüfungen für Eingaben */
const DISPOSABLE = new Set(("mailinator.com guerrillamail.com guerrillamail.net guerrillamail.org sharklasers.com grr.la 10minutemail.com 10minutemail.net " +
  "tempmail.com temp-mail.org temp-mail.io throwaway.email trashmail.com trashmail.de yopmail.com yopmail.fr getnada.com nada.email dispostable.com " +
  "maildrop.cc mailnesia.com mytemp.email tempail.com fakeinbox.com spamgourmet.com mintemail.com mohmal.com emailondeck.com burnermail.io " +
  "moakt.com discard.email discardmail.com tmpmail.org tmpmail.net tempinbox.com inboxkitten.com mail.tm 1secmail.com 1secmail.net 1secmail.org " +
  "linshiyouxiang.net luxusmail.org wegwerfmail.de wegwerfmail.net wegwerfemail.de einrot.com trash-mail.com spambox.us spam4.me tempr.email " +
  "tempmailo.com emailfake.com fakemail.net minuteinbox.com crazymailing.com harakirimail.com byom.de").split(/\s+/));
function normalizeEmail(raw) {
  let e = String(raw || "").trim().toLowerCase();
  const at = e.lastIndexOf("@");
  if (at < 1) return e;
  let local = e.slice(0, at), domain = e.slice(at + 1);
  if (domain === "googlemail.com") domain = "gmail.com";
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);                       // Zusätze wie name+test@ zählen als dieselbe Adresse
  if (domain === "gmail.com") local = local.replace(/\./g, "");     // Gmail ignoriert Punkte
  return local + "@" + domain;
}
function validEmail(email) {
  const e = String(email || "").trim();
  if (e.length < 6 || e.length > 254) return false;
  if (/[\s<>()\[\],;:\\"]/.test(e)) return false;
  const m = /^([^@]{1,64})@([^@]+)$/.exec(e);
  if (!m) return false;
  const d = m[2];
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(d)) return false;
  if (/^\.|\.\.|\.$/.test(m[1])) return false;
  return true;
}
function emailDomain(email) { return String(email).toLowerCase().split("@").pop(); }
const COMMON_PASSWORDS = new Set("passwort password 1234567890 qwertzuiop qwertyuiop 0123456789 12345678910 passwort123 password123 test123456 iloveyou123 stundennachweis".split(" "));
function passwordProblem(pw, email) {
  pw = String(pw == null ? "" : pw);
  if (pw.length < 10) return "Das Passwort braucht mindestens 10 Zeichen.";
  if (pw.length > 200) return "Das Passwort ist zu lang (höchstens 200 Zeichen).";
  const low = pw.toLowerCase();
  if (COMMON_PASSWORDS.has(low)) return "Dieses Passwort ist zu bekannt. Bitte ein anderes wählen.";
  if (email && (low === String(email).toLowerCase() || low.indexOf(String(email).toLowerCase().split("@")[0]) === 0 && String(email).split("@")[0].length >= 6)) return "Das Passwort darf nicht aus der E-Mail-Adresse bestehen.";
  if (/^(.)\1+$/.test(pw)) return "Das Passwort ist zu einfach.";
  return "";
}
function cleanName(v) { return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80); }
function getIp(request) {
  return request.headers.get("cf-connecting-ip") || (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "0.0.0.0";
}
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch])); }
function fmtDateAT(ms) {
  try { return new Intl.DateTimeFormat("de-AT", { timeZone: "Europe/Vienna", dateStyle: "medium", timeStyle: "short" }).format(new Date(ms)); }
  catch (e) { return new Date(ms).toISOString(); }
}
function addMonths(ms, n) { const d = new Date(ms); d.setUTCMonth(d.getUTCMonth() + n); return d.getTime(); }
async function readJson(request, maxBytes) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > (maxBytes || 65536)) fail(413, "too_large", "Anfrage zu groß.");
  let txt = "";
  try { txt = await request.text(); } catch (e) { fail(400, "bad_request", "Anfrage konnte nicht gelesen werden."); }
  if (txt.length > (maxBytes || 65536)) fail(413, "too_large", "Anfrage zu groß.");
  if (!txt) return {};
  try {
    const v = JSON.parse(txt);
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch (e) { fail(400, "bad_json", "Ungültige Anfrage (kein JSON)."); }
}

// ===== 01_db.js =====
/* ---------------------------------------------------------------- Datenbank (Cloudflare D1 = SQLite) */
// Das Schema richtet sich beim ersten Aufruf selbst ein („CREATE IF NOT EXISTS“). Spätere Änderungen laufen über MIGRATIONS.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS users(
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    email_norm TEXT NOT NULL UNIQUE,
    name TEXT,
    pw_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    status TEXT NOT NULL DEFAULT 'pending',
    email_verified_at INTEGER,
    created_at INTEGER NOT NULL,
    last_login_at INTEGER,
    totp_secret_enc TEXT,
    totp_enabled INTEGER NOT NULL DEFAULT 0,
    totp_last_step INTEGER NOT NULL DEFAULT 0,
    trial_started_at INTEGER,
    trial_ends_at INTEGER,
    trial_denied INTEGER NOT NULL DEFAULT 0,
    dropbox_connected INTEGER NOT NULL DEFAULT 0,
    dropbox_since INTEGER,
    dropbox_last_seen INTEGER,
    dropbox_ref TEXT,
    terms_accepted_at INTEGER,
    is_test INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_users_created ON users(created_at)`,
  `CREATE TABLE IF NOT EXISTS sessions(
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    mfa_at INTEGER,
    ua TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS email_tokens(
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_tokens_user ON email_tokens(user_id, purpose)`,
  `CREATE TABLE IF NOT EXISTS trial_ledger(
    email_hash TEXT PRIMARY KEY,
    granted_at INTEGER NOT NULL,
    is_test INTEGER NOT NULL DEFAULT 0,
    first_user_id TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS subscriptions(
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    plan TEXT NOT NULL,
    status TEXT NOT NULL,
    paypal_status TEXT,
    mode TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    activated_at INTEGER,
    paid_until INTEGER,
    access_until INTEGER,
    cancelled_at INTEGER,
    last_payment_at INTEGER,
    last_failed_at INTEGER,
    failures INTEGER NOT NULL DEFAULT 0,
    is_test INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sub_user ON subscriptions(user_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_sub_one_live ON subscriptions(user_id) WHERE status IN ('approval_pending','active','payment_failed','suspended')`,
  `CREATE TABLE IF NOT EXISTS payments(
    id TEXT PRIMARY KEY,
    subscription_id TEXT,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL,
    status TEXT NOT NULL,
    paid_at INTEGER NOT NULL,
    mode TEXT NOT NULL,
    event_id TEXT,
    is_test INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pay_user ON payments(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_pay_paid ON payments(paid_at)`,
  `CREATE TABLE IF NOT EXISTS webhook_events(
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    received_at INTEGER NOT NULL,
    status TEXT NOT NULL,
    error TEXT,
    mode TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS codes(
    id TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL UNIQUE,
    hint TEXT NOT NULL,
    type TEXT NOT NULL,
    duration_days INTEGER,
    max_uses INTEGER NOT NULL DEFAULT 1,
    uses INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    created_by TEXT,
    expires_at INTEGER,
    revoked_at INTEGER,
    note TEXT,
    batch TEXT,
    is_test INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_codes_batch ON codes(batch)`,
  `CREATE TABLE IF NOT EXISTS code_redemptions(
    id TEXT PRIMARY KEY,
    code_id TEXT REFERENCES codes(id) ON DELETE SET NULL,
    code_hint TEXT NOT NULL,
    code_type TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    redeemed_at INTEGER NOT NULL,
    license_id TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_red_unique ON code_redemptions(code_id, user_id) WHERE code_id IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS idx_red_user ON code_redemptions(user_id)`,
  `CREATE TABLE IF NOT EXISTS licenses(
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    source TEXT NOT NULL,
    starts_at INTEGER NOT NULL,
    ends_at INTEGER,
    created_at INTEGER NOT NULL,
    created_by TEXT,
    revoked_at INTEGER,
    revoke_reason TEXT,
    note TEXT,
    code_hint TEXT,
    is_test INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_lic_user ON licenses(user_id)`,
  `CREATE TABLE IF NOT EXISTS audit_log(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at INTEGER NOT NULL,
    actor_id TEXT,
    actor_kind TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    detail TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log(at)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_target ON audit_log(target_id)`,
  `CREATE TABLE IF NOT EXISTS rate_limits(k TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ai_usage(
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(user_id, day)
  )`,
  `CREATE TABLE IF NOT EXISTS email_outbox(
    id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    kind TEXT NOT NULL,
    to_email TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    status TEXT NOT NULL
  )`
];
const SCHEMA_READY = new WeakSet();
const DB_ENV = new WeakMap();

function dbOf(c) {
  const db = c.env && c.env.DB;
  if (!db || typeof db.prepare !== "function") fail(503, "no_db", "Die Datenbank ist nicht verbunden (D1-Binding „DB“ fehlt).");
  return db;
}
async function ensureSchema(c) {
  const db = dbOf(c);
  if (!SCHEMA_READY.has(db)) {
    await db.batch(SCHEMA.map((s) => db.prepare(s)));
    const ins = "INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)";
    await db.batch([
      db.prepare(ins).bind("schema_version", String(SCHEMA_VERSION)),
      db.prepare(ins).bind("environment", c.cfg.environment),
      db.prepare(ins).bind("created_at", String(Date.now()))
    ]);
    SCHEMA_READY.add(db);
  }
  if (DB_ENV.get(db) !== c.cfg.environment) {
    // Nur ein passender Wert wird dauerhaft gemerkt. Ein unpassender wird bei jeder Anfrage neu gelesen: So wirkt die Korrektur
    // der Markierung (ein UPDATE in der D1-Konsole) sofort – ohne dass eine neue Bereitstellung nötig ist.
    const row = await db.prepare("SELECT value FROM settings WHERE key='environment'").first();
    DB_ENV.set(db, row ? row.value : c.cfg.environment);
  }
  c.dbEnvironment = DB_ENV.get(db);
  // Sicherungsnetz: Eine Datenbank gehört genau zu einer Umgebung. Stimmt das nicht, wird nichts ausgeführt.
  if (c.dbEnvironment !== c.cfg.environment) {
    fail(503, "environment_mismatch", "Die Datenbank gehört zu einer anderen Umgebung (" + c.dbEnvironment + ") als dieser Server (" + c.cfg.environment + "). Zur Sicherheit ist alles gesperrt.");
  }
}

/* ---- kleine Helfer */
function first(c, sql, ...args) { return dbOf(c).prepare(sql).bind(...args).first(); }
async function all(c, sql, ...args) { const r = await dbOf(c).prepare(sql).bind(...args).all(); return (r && r.results) || []; }
function run(c, sql, ...args) { return dbOf(c).prepare(sql).bind(...args).run(); }
function stmt(c, sql, ...args) { return dbOf(c).prepare(sql).bind(...args); }
function batch(c, stmts) { return dbOf(c).batch(stmts); }
function changes(r) { return (r && r.meta && Number(r.meta.changes)) || 0; }

async function getSetting(c, key, dflt) {
  const r = await first(c, "SELECT value FROM settings WHERE key=?", key);
  return r ? r.value : (dflt === undefined ? null : dflt);
}
async function setSetting(c, key, value) {
  await run(c, "INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", key, String(value));
}

/* ---- Zeit: echte Serverzeit. Nur Testkonten im Testlabor (Staging/Test) dürfen eine simulierte Zeit haben. */
function realNow() { return Date.now(); }
function userClock(c, user) {
  if (user && user.is_test && testLabAllowed(c) && c.testOffset) return Date.now() + c.testOffset;
  return Date.now();
}
async function loadTestOffset(c) {
  c.testOffset = 0;
  if (testLabAllowed(c)) {
    const v = Number(await getSetting(c, "test_offset_ms", "0"));
    c.testOffset = Number.isFinite(v) ? v : 0;
  }
}

/* ---- Protokoll (ohne Passwörter, Tokens, Codes oder IP-Adressen im Klartext) */
async function audit(c, kind, action, o) {
  o = o || {};
  let detail = null;
  if (o.detail !== undefined && o.detail !== null) {
    try { detail = JSON.stringify(o.detail).slice(0, 2000); } catch (e) { detail = null; }
  }
  try {
    await run(c, "INSERT INTO audit_log(at,actor_id,actor_kind,action,target_type,target_id,detail) VALUES(?,?,?,?,?,?,?)",
      Date.now(), o.actor || null, kind, action, o.targetType || null, o.target || null, detail);
  } catch (e) { console.error("audit failed", action, e && e.message); }
}
function auditStmt(c, kind, action, o) {
  o = o || {};
  let detail = null;
  try { detail = o.detail == null ? null : JSON.stringify(o.detail).slice(0, 2000); } catch (e) { detail = null; }
  return stmt(c, "INSERT INTO audit_log(at,actor_id,actor_kind,action,target_type,target_id,detail) VALUES(?,?,?,?,?,?,?)",
    Date.now(), o.actor || null, kind, action, o.targetType || null, o.target || null, detail);
}

/* ---- Begrenzung (feste Zeitfenster, in der Datenbank gezählt – wirkt über alle Server-Instanzen) */
async function rateLimit(c, name, keyPart, limit, windowMs) {
  const now = Date.now();
  const bucket = Math.floor(now / windowMs);
  const k = name + ":" + keyPart + ":" + bucket;
  const row = await first(c, "INSERT INTO rate_limits(k,count,expires_at) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET count=count+1 RETURNING count", k, (bucket + 2) * windowMs);
  if (Math.random() < 0.02) await run(c, "DELETE FROM rate_limits WHERE expires_at < ?", now);
  if (row && Number(row.count) > limit) {
    fail(429, "rate_limited", "Zu viele Versuche. Bitte warte einen Moment und versuche es dann erneut.", { retryAfterSec: Math.max(1, Math.ceil(((bucket + 1) * windowMs - now) / 1000)) });
  }
}

// ===== 02_auth_core.js =====
/* ---------------------------------------------------------------- Geheimnisse, Passwörter, Sitzungen, TOTP */
function pepper(c) {
  const p = c.env.PEPPER;
  if (!p || String(p).length < 16) fail(503, "not_configured", "Der Server ist noch nicht fertig eingerichtet (Geheimnis PEPPER fehlt oder ist zu kurz).");
  return String(p);
}
async function ipKey(c) {
  if (!c._ipKey) c._ipKey = (await hmacHex(pepper(c), "ip:" + c.ip)).slice(0, 20);
  return c._ipKey;
}
async function emailKey(c, emailNorm) { return (await hmacHex(pepper(c), "email:" + emailNorm)).slice(0, 24); }
async function trialKey(c, emailNorm) { return hmacHex(pepper(c), "trial:" + emailNorm); }

/* ---- Passwörter: PBKDF2-SHA256 über HMAC(Pepper, Passwort). Format ist versioniert, damit später Argon2id möglich ist. */
async function pbkdf2Bits(pre, salt, iter) {
  const key = await crypto.subtle.importKey("raw", pre, "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256));
}
async function hashPassword(c, pw) {
  const salt = randBytes(16), iter = c.cfg.pbkdf2Iter;
  const pre = await hmacBytes(pepper(c), "pw:" + pw);
  return "pbkdf2$sha256$" + iter + "$" + b64u(salt) + "$" + b64u(await pbkdf2Bits(pre, salt, iter));
}
async function verifyPassword(c, pw, stored) {
  const p = String(stored || "").split("$");
  if (p.length !== 5 || p[0] !== "pbkdf2" || p[1] !== "sha256") return { ok: false, needsRehash: false };
  const iter = Number(p[2]);
  if (!Number.isFinite(iter) || iter < 1000 || iter > 100000) return { ok: false, needsRehash: false };
  const pre = await hmacBytes(pepper(c), "pw:" + String(pw));
  const got = b64u(await pbkdf2Bits(pre, unb64u(p[3]), iter));
  const ok = safeEq(got, p[4]);
  return { ok, needsRehash: ok && iter !== c.cfg.pbkdf2Iter };
}
let DUMMY_HASH = null;
async function burnPasswordTime(c, pw) {          // verhindert, dass man an der Antwortzeit erkennt, ob es ein Konto gibt
  if (!DUMMY_HASH || DUMMY_HASH.iter !== c.cfg.pbkdf2Iter) DUMMY_HASH = { iter: c.cfg.pbkdf2Iter, hash: await hashPassword(c, "dummy-" + randHex(8)) };
  await verifyPassword(c, pw, DUMMY_HASH.hash);
}

/* ---- Cookies & Herkunftsprüfung */
function isHttps(c) { return c.url.protocol === "https:"; }
function cookieName(c) { return isHttps(c) ? "__Host-sn" : "sn"; }
function parseCookies(h) {
  const o = {};
  String(h || "").split(";").forEach((p) => { const i = p.indexOf("="); if (i > 0) { const k = p.slice(0, i).trim(); if (!(k in o)) o[k] = p.slice(i + 1).trim(); } });
  return o;
}
function sessionCookie(c, token, maxAgeSec) {
  return cookieName(c) + "=" + token + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + maxAgeSec + (isHttps(c) ? "; Secure" : "");
}
function allowedOrigins(c) {
  const l = [];
  if (c.cfg.appOrigin) l.push(c.cfg.appOrigin);
  c.cfg.extraOrigins.forEach((o) => l.push(o));
  if (!c.cfg.isProduction) l.push(c.url.origin);       // lokale Entwicklung / Staging-Vorschau
  return l;
}
// Schutz vor fremden Seiten, die im Namen eines angemeldeten Nutzers Anfragen abschicken (CSRF)
function checkOrigin(c) {
  const m = c.request.method;
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return;
  if (c.cfg.isProduction && !c.cfg.appOrigin) fail(503, "not_configured", "Der Server ist noch nicht fertig eingerichtet (APP_ORIGIN fehlt).");
  const origin = c.request.headers.get("origin");
  if (origin) {
    if (allowedOrigins(c).indexOf(origin.replace(/\/+$/, "")) < 0) fail(403, "bad_origin", "Anfrage von einer nicht erlaubten Herkunft.");
    return;
  }
  const site = c.request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return;
  fail(403, "bad_origin", "Anfrage ohne gültige Herkunft.");
}

/* ---- Sitzungen: das Cookie enthält eine Zufallszahl, in der Datenbank steht nur deren Hash */
async function createSession(c, user, mfa) {
  const token = randToken(), id = await sha256Hex(token), now = Date.now();
  const ua = String(c.request.headers.get("user-agent") || "").slice(0, 160);
  await run(c, "INSERT INTO sessions(id,user_id,created_at,last_seen_at,expires_at,mfa_at,ua) VALUES(?,?,?,?,?,?,?)",
    id, user.id, now, now, now + c.cfg.sessionMs, mfa ? now : null, ua);
  c.setCookies.push(sessionCookie(c, token, Math.floor(c.cfg.sessionMs / 1000)));
  return { id };
}
async function getSession(c) {
  if (c._session !== undefined) return c._session;
  const token = parseCookies(c.request.headers.get("cookie"))[cookieName(c)];
  if (!token || token.length < 20 || token.length > 100) return (c._session = null);
  const id = await sha256Hex(token);
  const row = await first(c, "SELECT s.id AS sid, s.expires_at AS s_expires, s.last_seen_at AS s_seen, s.mfa_at AS s_mfa, u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=?", id);
  const now = Date.now();
  if (!row || row.s_expires <= now) {
    if (row) await run(c, "DELETE FROM sessions WHERE id=?", id);
    return (c._session = null);
  }
  if (row.status !== "active") return (c._session = null);
  if (now - row.s_seen > 10 * MIN) {
    await run(c, "UPDATE sessions SET last_seen_at=?, expires_at=? WHERE id=?", now, now + c.cfg.sessionMs, id);
    c.setCookies.push(sessionCookie(c, token, Math.floor(c.cfg.sessionMs / 1000)));
  }
  const s = { sid: row.sid, mfaAt: row.s_mfa || null, user: row };
  delete s.user.sid; delete s.user.s_expires; delete s.user.s_seen; delete s.user.s_mfa;
  return (c._session = s);
}
async function requireUser(c) {
  const s = await getSession(c);
  if (!s) fail(401, "auth_required", "Bitte melde dich an.");
  c.session = s; c.user = s.user;
  return s.user;
}
const MFA_FRESH_MS = 12 * HOUR;
async function requireAdmin(c) {
  const user = await requireUser(c);
  if (user.role !== "admin") fail(403, "forbidden", "Dafür fehlt die Berechtigung.");
  if (c.cfg.requireAdmin2fa) {
    if (!user.totp_enabled) fail(403, "mfa_required", "Für den Admin-Bereich ist eine Zwei-Faktor-Anmeldung nötig. Bitte zuerst in den Kontoeinstellungen einrichten.", { enroll: true });
    if (!c.session.mfaAt || Date.now() - c.session.mfaAt > MFA_FRESH_MS) fail(403, "mfa_required", "Bitte melde dich mit dem Zwei-Faktor-Code erneut an.", { enroll: false });
  }
  return user;
}
function clearSessionCookie(c) { c.setCookies.push(cookieName(c) + "=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0" + (isHttps(c) ? "; Secure" : "")); }

/* ---- Einmal-Tokens für E-Mail-Bestätigung und Passwort-Zurücksetzen (nur der Hash wird gespeichert) */
async function createEmailToken(c, userId, purpose, ttlMs) {
  const token = randToken(), now = Date.now();
  await batch(c, [
    stmt(c, "UPDATE email_tokens SET used_at=? WHERE user_id=? AND purpose=? AND used_at IS NULL", now, userId, purpose),   // alte Links werden ungültig
    stmt(c, "INSERT INTO email_tokens(id,user_id,purpose,created_at,expires_at) VALUES(?,?,?,?,?)", await sha256Hex(token), userId, purpose, now, now + ttlMs)
  ]);
  return token;
}
// Verbraucht ein Token atomar: es kann nur einmal gelingen.
async function consumeEmailToken(c, token, purpose) {
  if (typeof token !== "string" || token.length < 20 || token.length > 100) return null;
  const id = await sha256Hex(token), now = Date.now();
  const r = await run(c, "UPDATE email_tokens SET used_at=? WHERE id=? AND purpose=? AND used_at IS NULL AND expires_at>?", now, id, purpose, now);
  if (!changes(r)) return null;
  const row = await first(c, "SELECT user_id FROM email_tokens WHERE id=?", id);
  return row ? row.user_id : null;
}

/* ---- TOTP (RFC 6238) für die Zwei-Faktor-Anmeldung */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function b32enc(bytes) {
  let bits = 0, val = 0, out = "";
  for (const b of bytes) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function b32dec(s) {
  s = String(s).toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, val = 0; const out = [];
  for (const ch of s) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return new Uint8Array(out);
}
async function hotp(secret, counter) {
  const msg = new Uint8Array(8); let n = counter;
  for (let i = 7; i >= 0; i--) { msg[i] = n & 255; n = Math.floor(n / 256); }
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const o = h[h.length - 1] & 15;
  const bin = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(bin % 1000000).padStart(6, "0");
}
// liefert den passenden Zeitschritt (> lastStep) oder 0
async function totpCheck(secret, code, lastStep, nowMs) {
  code = String(code || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return 0;
  const step = Math.floor(nowMs / 30000);
  for (let d = -1; d <= 1; d++) {
    const s = step + d;
    if (s > lastStep && safeEq(await hotp(secret, s), code)) return s;
  }
  return 0;
}
async function totpKey(c) {
  return crypto.subtle.importKey("raw", await hmacBytes(pepper(c), "totp-key"), "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function sealSecret(c, bytes) {
  const iv = randBytes(12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await totpKey(c), bytes));
  return "v1." + b64u(iv) + "." + b64u(ct);
}
async function openSecret(c, s) {
  const p = String(s || "").split(".");
  if (p.length !== 3 || p[0] !== "v1") fail(500, "bad_secret", "Gespeichertes Geheimnis ist ungültig.");
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(p[1]) }, await totpKey(c), unb64u(p[2])));
}

// ===== 03_email.js =====
/* ---------------------------------------------------------------- E-Mail (Resend; im Test „log“-Modus ohne echten Versand) */
function appLink(c, query) {
  let base = c.cfg.appOrigin;
  if (!base) {
    if (c.cfg.isProduction) fail(503, "not_configured", "Der Server ist noch nicht fertig eingerichtet (APP_ORIGIN fehlt).");
    base = c.url.origin;                      // nur außerhalb der Produktion: nie die Host-Angabe der Anfrage für Links verwenden
  }
  return base + "/" + (query ? "?" + query : "");
}
function mailLayout(title, intro, buttonText, link, outro) {
  const text = title + "\n\n" + intro + "\n\n" + (link ? link + "\n\n" : "") + outro + "\n\nStundennachweis";
  const html = '<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1b2430">' +
    '<h2 style="margin:0 0 12px;font-size:20px">' + esc(title) + "</h2>" +
    '<p style="line-height:1.5;margin:0 0 18px">' + esc(intro).replace(/\n/g, "<br>") + "</p>" +
    (link ? '<p style="margin:0 0 18px"><a href="' + esc(link) + '" style="background:#2563eb;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;display:inline-block;font-weight:600">' + esc(buttonText) + "</a></p>" +
      '<p style="font-size:12px;color:#5b6675;word-break:break-all;margin:0 0 18px">Falls der Knopf nicht geht, kopiere diesen Link in den Browser:<br>' + esc(link) + "</p>" : "") +
    '<p style="line-height:1.5;color:#5b6675;font-size:13px;margin:0">' + esc(outro).replace(/\n/g, "<br>") + "</p>" +
    '<p style="color:#8a94a3;font-size:12px;margin:18px 0 0">Stundennachweis</p></div>';
  return { text, html };
}
const MAIL = {
  verify(c, name, token) {
    const link = appLink(c, "verify=" + encodeURIComponent(token));
    const m = mailLayout("Bitte bestätige deine E-Mail-Adresse",
      (name ? "Hallo " + name + ",\n\n" : "Hallo,\n\n") + "mit der Bestätigung wird dein Konto aktiv und deine 7-tägige PRO-Testphase beginnt.", "E-Mail bestätigen", link,
      "Der Link ist 24 Stunden gültig. Wenn du dich nicht registriert hast, kannst du diese Nachricht einfach ignorieren.");
    return { subject: "Bitte bestätige deine E-Mail-Adresse – Stundennachweis", text: m.text, html: m.html };
  },
  reset(c, name, token) {
    const link = appLink(c, "reset=" + encodeURIComponent(token));
    const m = mailLayout("Neues Passwort festlegen", (name ? "Hallo " + name + ",\n\n" : "Hallo,\n\n") + "für dein Konto wurde ein neues Passwort angefordert.", "Passwort ändern", link,
      "Der Link ist 1 Stunde gültig und funktioniert nur einmal. Wenn du das nicht warst, ignoriere diese Nachricht – dein Passwort bleibt unverändert.");
    return { subject: "Passwort zurücksetzen – Stundennachweis", text: m.text, html: m.html };
  },
  exists(c, name) {
    const link = appLink(c, "");
    const m = mailLayout("Du hast bereits ein Konto", (name ? "Hallo " + name + ",\n\n" : "Hallo,\n\n") + "mit dieser E-Mail-Adresse wurde gerade eine Registrierung versucht, aber es gibt schon ein Konto. Melde dich einfach an oder setze – falls nötig – dein Passwort zurück.", "Zur Anmeldung", link,
      "Wenn du das nicht warst, kannst du diese Nachricht ignorieren.");
    return { subject: "Du hast bereits ein Konto – Stundennachweis", text: m.text, html: m.html };
  },
  passwordChanged(c, name) {
    const m = mailLayout("Dein Passwort wurde geändert", (name ? "Hallo " + name + ",\n\n" : "Hallo,\n\n") + "das Passwort deines Kontos wurde gerade geändert. Alle anderen Geräte wurden abgemeldet.", "", "",
      "Wenn du das nicht warst, setze dein Passwort sofort über „Passwort vergessen“ zurück.");
    return { subject: "Dein Passwort wurde geändert – Stundennachweis", text: m.text, html: m.html };
  },
  deleted(c, name) {
    const m = mailLayout("Dein Konto wurde gelöscht", (name ? "Hallo " + name + ",\n\n" : "Hallo,\n\n") + "dein Konto und alle dazu gespeicherten Daten wurden gelöscht. Ein laufendes PayPal-Abo wurde beendet.", "", "",
      "Deine Arbeitszeitdaten lagen nie bei uns, sondern nur auf deinen Geräten bzw. in deinem eigenen Dropbox-/Google-Konto.");
    return { subject: "Dein Konto wurde gelöscht – Stundennachweis", text: m.text, html: m.html };
  }
};
async function sendEmail(c, kind, to, mail) {
  const mode = c.cfg.emailMode;
  if (mode === "resend") {
    if (!c.env.RESEND_API_KEY || !c.env.EMAIL_FROM) fail(503, "email_not_configured", "Der E-Mail-Versand ist nicht eingerichtet (RESEND_API_KEY / EMAIL_FROM).");
    let res;
    try {
      res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: "Bearer " + c.env.RESEND_API_KEY, "content-type": "application/json" },
        body: JSON.stringify({ from: c.env.EMAIL_FROM, to: [to], subject: mail.subject, text: mail.text, html: mail.html })
      });
    } catch (e) { res = null; }
    if (!res || !res.ok) {
      await audit(c, "system", "email.failed", { detail: { kind, status: res ? res.status : "netzwerk" } });
      fail(502, "email_failed", "Die E-Mail konnte nicht gesendet werden. Bitte später erneut versuchen.");
    }
    return true;
  }
  if (mode === "log") {
    if (c.cfg.isProduction) fail(503, "email_not_configured", "In der Produktion muss der E-Mail-Versand eingerichtet sein (EMAIL_MODE=resend).");
    await run(c, "INSERT INTO email_outbox(id,created_at,kind,to_email,subject,body,status) VALUES(?,?,?,?,?,?,?)", randHex(8), Date.now(), kind, to, mail.subject, mail.text, "logged");
    return true;
  }
  fail(503, "email_not_configured", "Unbekannter E-Mail-Modus.");
}

// ===== 04_entitlement.js =====
/* ---------------------------------------------------------------- Berechtigung (PRO ja/nein) und signiertes Lizenz-Ticket */
// Es gibt genau EINE Stelle, die entscheidet, ob jemand PRO hat. Dropbox, Browserdaten und Geräteuhr spielen dabei keine Rolle.
function trialInfo(user, now) {
  const s = user.trial_started_at, e = user.trial_ends_at;
  if (!s || !e) return { state: user.trial_denied ? "denied" : "none", startedAt: null, endsAt: null, remainingMs: 0 };
  if (now < e) return { state: "active", startedAt: s, endsAt: e, remainingMs: e - now };
  return { state: "expired", startedAt: s, endsAt: e, remainingMs: 0 };
}
const SOURCE_RANK = { license: 3, subscription: 2, trial: 1 };
function computeEntitlement(user, subs, lics, now) {
  const trial = trialInfo(user, now);
  const cands = [];
  const licOut = [];
  (lics || []).forEach((l) => {
    const active = !l.revoked_at && l.starts_at <= now && (l.ends_at == null || l.ends_at > now);
    licOut.push({ id: l.id, type: l.type, source: l.source, startsAt: l.starts_at, endsAt: l.ends_at, revokedAt: l.revoked_at || null, active, codeHint: l.code_hint || null });
    if (active) cands.push({ source: "license", until: l.ends_at, detail: { licenseType: l.type } });
  });
  let subOut = null;
  (subs || []).forEach((s) => {
    if (s.status === "abandoned") return;
    if (!subOut) subOut = { id: s.id, plan: s.plan, status: s.status, paidUntil: s.paid_until || null, accessUntil: s.access_until || null, cancelledAt: s.cancelled_at || null, failures: s.failures || 0, mode: s.mode };
    if (s.access_until && s.access_until > now) cands.push({ source: "subscription", until: s.access_until, detail: { plan: s.plan, status: s.status } });
  });
  if (trial.state === "active") cands.push({ source: "trial", until: trial.endsAt, detail: {} });
  const val = (x) => (x.until == null ? Infinity : x.until);
  cands.sort((a, b) => (val(b) - val(a)) || (SOURCE_RANK[b.source] - SOURCE_RANK[a.source]));
  const best = cands[0] || null;
  return {
    pro: !!best,
    source: best ? best.source : "none",
    permanent: !!best && best.until == null,
    until: best ? best.until : null,
    detail: best ? best.detail : {},
    trial, subscription: subOut, licenses: licOut, now
  };
}
async function loadEntitlement(c, user) {
  const now = userClock(c, user);
  const subs = await all(c, "SELECT * FROM subscriptions WHERE user_id=? ORDER BY created_at DESC, id DESC", user.id);
  const lics = await all(c, "SELECT * FROM licenses WHERE user_id=? ORDER BY created_at DESC, id DESC", user.id);
  return computeEntitlement(user, subs, lics, now);
}
async function requirePro(c, user) {
  const ent = await loadEntitlement(c, user);
  if (!ent.pro) fail(402, "pro_required", "Diese Funktion gehört zu PRO. Deine Testphase ist abgelaufen oder es besteht kein aktives Abo bzw. keine Lizenz.");
  return ent;
}

/* ---- Ticket: ECDSA-P-256-Signatur über die Berechtigung. Die App prüft die Signatur mit dem öffentlichen Schlüssel. */
const KEY_CACHE = { str: "", priv: null };
function ticketJwk(c) {
  const s = c.env.TICKET_JWK;
  if (!s) fail(503, "not_configured", "Der Server ist noch nicht fertig eingerichtet (Geheimnis TICKET_JWK fehlt).");
  let j;
  try { j = typeof s === "string" ? JSON.parse(s) : s; } catch (e) { fail(503, "not_configured", "TICKET_JWK ist kein gültiges JSON."); }
  if (!j || j.kty !== "EC" || j.crv !== "P-256" || !j.d || !j.x || !j.y) fail(503, "not_configured", "TICKET_JWK ist kein gültiger privater P-256-Schlüssel.");
  return j;
}
function ticketPublicJwk(c) { const j = ticketJwk(c); return { kty: "EC", crv: "P-256", x: j.x, y: j.y }; }
async function ticketKey(c) {
  const j = ticketJwk(c), str = JSON.stringify(j);
  if (KEY_CACHE.str !== str) {
    KEY_CACHE.priv = await crypto.subtle.importKey("jwk", { kty: j.kty, crv: j.crv, x: j.x, y: j.y, d: j.d, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    KEY_CACHE.str = str;
  }
  return KEY_CACHE.priv;
}
async function makeTicket(c, user, ent) {
  const real = Date.now();
  const offset = user.is_test && testLabAllowed(c) ? (c.testOffset || 0) : 0;       // Ticketzeiten sind immer echte Zeit
  const untilReal = ent.until == null ? null : ent.until - offset;
  let exp = real + c.cfg.offlineGraceMs;
  if (ent.pro && untilReal != null) exp = Math.min(exp, untilReal);
  const payload = { v: 1, uid: user.id, pro: ent.pro ? 1 : 0, src: ent.source, until: untilReal, iat: real, exp, env: c.cfg.environment };
  const body = b64u(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, await ticketKey(c), enc.encode(body)));
  return body + "." + b64u(sig);
}
// Öffentliche Sicht auf die Berechtigung (für die App). Zeiten sind „echte“ Zeiten; bei Testkonten wird die Testzeit zurückgerechnet.
function publicEntitlement(c, user, ent) {
  const offset = user.is_test && testLabAllowed(c) ? (c.testOffset || 0) : 0;
  const r = (t) => (t == null ? null : t - offset);
  return {
    pro: ent.pro, source: ent.source, permanent: ent.permanent, until: r(ent.until), detail: ent.detail,
    trial: { state: ent.trial.state, startedAt: r(ent.trial.startedAt), endsAt: r(ent.trial.endsAt), remainingMs: ent.trial.remainingMs },
    subscription: ent.subscription ? Object.assign({}, ent.subscription, { paidUntil: r(ent.subscription.paidUntil), accessUntil: r(ent.subscription.accessUntil), cancelledAt: r(ent.subscription.cancelledAt) }) : null,
    licenses: ent.licenses.map((l) => Object.assign({}, l, { startsAt: r(l.startsAt), endsAt: r(l.endsAt) })),
    simulated: !!offset
  };
}

// ===== 05_routes_auth.js =====
/* ---------------------------------------------------------------- Konto: Registrierung, Anmeldung, Einstellungen, Export, Löschung */
const PLANS = {
  monthly: { id: "monthly", cents: 349, currency: "EUR", months: 1, label: "Monatlich" },
  yearly: { id: "yearly", cents: 3490, currency: "EUR", months: 12, label: "Jährlich" }
};
function userPublic(u) {
  return {
    id: u.id, email: u.email, name: u.name || "", role: u.role, status: u.status,
    createdAt: u.created_at, lastLoginAt: u.last_login_at || null, emailVerifiedAt: u.email_verified_at || null,
    totpEnabled: !!u.totp_enabled, isTest: !!u.is_test,
    dropbox: { connected: !!u.dropbox_connected, since: u.dropbox_since || null, lastSeen: u.dropbox_last_seen || null, shared: !!u.dropbox_ref }
  };
}
async function mePayload(c, user, mfa) {
  const ent = await loadEntitlement(c, user);
  return {
    ok: true, user: userPublic(user), entitlement: publicEntitlement(c, user, ent),
    ticket: await makeTicket(c, user, ent), serverTime: Date.now(), mfa: mfa === undefined ? !!(c.session && c.session.mfaAt) : !!mfa
  };
}
async function checkTurnstile(c, token) {
  const secret = c.env.TURNSTILE_SECRET;
  if (!secret) return;
  if (typeof token !== "string" || token.length < 10 || token.length > 4096) fail(400, "captcha_required", "Bitte bestätige, dass du kein Roboter bist.");
  let ok = false;
  try {
    const f = new URLSearchParams(); f.set("secret", secret); f.set("response", token); f.set("remoteip", c.ip);
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: f });
    const j = await r.json(); ok = !!(j && j.success);
  } catch (e) { ok = false; }
  if (!ok) fail(400, "captcha_failed", "Die Roboter-Prüfung ist fehlgeschlagen. Bitte erneut versuchen.");
}
async function pwnedPassword(pw) {                 // optional (HIBP_CHECK=1); bei Fehlern wird NICHT blockiert
  try {
    const h = (await sha1Hex(pw)).toUpperCase(), pre = h.slice(0, 5), suf = h.slice(5);      // k-Anonymität: nur die ersten 5 Zeichen verlassen den Server
    const r = await fetch("https://api.pwnedpasswords.com/range/" + pre, { headers: { "Add-Padding": "true" } });
    if (!r.ok) return false;
    const t = await r.text();
    return t.split("\n").some((l) => { const p = l.trim().split(":"); return p[0] === suf && Number(p[1]) > 0; });
  } catch (e) { return false; }
}

/* ---- Konto aktivieren: Status, Admin-Rolle und – genau einmal pro E-Mail – die 7-Tage-Testphase (Serverzeit, atomar) */
async function activateUser(c, user) {
  if (user.email_verified_at) return user;
  const now = Date.now();
  const isAdmin = c.cfg.adminEmails.some((e) => normalizeEmail(e) === user.email_norm);
  const role = isAdmin ? "admin" : user.role;
  const tkey = await trialKey(c, user.email_norm);
  const mine = "(SELECT first_user_id FROM trial_ledger WHERE email_hash=?)=id";
  await batch(c, [
    stmt(c, "INSERT OR IGNORE INTO trial_ledger(email_hash,granted_at,is_test,first_user_id) VALUES(?,?,?,?)", tkey, now, user.is_test ? 1 : 0, user.id),
    stmt(c, "UPDATE users SET status='active', email_verified_at=?, role=?, " +
      "trial_started_at=CASE WHEN " + mine + " THEN ? ELSE NULL END, " +
      "trial_ends_at=CASE WHEN " + mine + " THEN ? ELSE NULL END, " +
      "trial_denied=CASE WHEN " + mine + " THEN 0 ELSE 1 END " +
      "WHERE id=? AND email_verified_at IS NULL", now, role, tkey, now, tkey, now + c.cfg.trialMs, tkey, user.id)
  ]);
  const u = await first(c, "SELECT * FROM users WHERE id=?", user.id);
  await audit(c, "system", "account.verified", { target: user.id, targetType: "user", detail: { trial: u.trial_started_at ? "gestartet" : "schon genutzt", role: u.role } });
  return u;
}

async function hRegister(c) {
  const b = await readJson(c.request);
  const email = String(b.email || "").trim().toLowerCase();
  const name = cleanName(b.name);
  const pw = typeof b.password === "string" ? b.password : "";
  if (!validEmail(email)) fail(400, "bad_email", "Bitte gib eine gültige E-Mail-Adresse ein.");
  const norm = normalizeEmail(email);
  if (DISPOSABLE.has(emailDomain(norm))) fail(400, "disposable_email", "Wegwerf-E-Mail-Adressen sind nicht erlaubt. Bitte nimm deine normale Adresse.");
  const pwProblem = passwordProblem(pw, email);
  if (pwProblem) fail(400, "weak_password", pwProblem);
  if (b.acceptTerms !== true) fail(400, "terms_required", "Bitte bestätige Datenschutzerklärung und Nutzungsbedingungen.");
  await rateLimit(c, "reg:ip", await ipKey(c), 8, HOUR);
  await rateLimit(c, "reg:mail", await emailKey(c, norm), 4, HOUR);
  await checkTurnstile(c, b.turnstile);
  if (c.cfg.hibp && (await pwnedPassword(pw))) fail(400, "pwned_password", "Dieses Passwort ist durch Datenlecks bekannt. Bitte wähle ein anderes.");
  const now = Date.now();
  const hash = await hashPassword(c, pw);
  let existing = await first(c, "SELECT * FROM users WHERE email_norm=?", norm);
  if (!existing) {
    const id = randHex(16);
    const r = await run(c, "INSERT OR IGNORE INTO users(id,email,email_norm,name,pw_hash,role,status,created_at,terms_accepted_at) VALUES(?,?,?,?,?,'user','pending',?,?)", id, email, norm, name, hash, now, now);
    if (changes(r)) existing = { id, email, name, status: "pending", fresh: true };
    else existing = await first(c, "SELECT * FROM users WHERE email_norm=?", norm);
  }
  if (existing && !existing.fresh && existing.status !== "pending") {
    await sendEmail(c, "exists", existing.email, MAIL.exists(c, existing.name));       // ein bestehendes Konto wird NICHT preisgegeben
  } else if (existing) {
    if (!existing.fresh) await run(c, "UPDATE users SET pw_hash=?, name=?, email=?, terms_accepted_at=?, created_at=? WHERE id=? AND status='pending'", hash, name, email, now, now, existing.id);
    const token = await createEmailToken(c, existing.id, "verify", 24 * HOUR);
    await sendEmail(c, "verify", email, MAIL.verify(c, name, token));
    await audit(c, "user", "account.registered", { target: existing.id, targetType: "user" });
  }
  return json({ ok: true, message: "Fast geschafft: Wenn diese Adresse noch nicht registriert war, haben wir dir eine E-Mail zur Bestätigung geschickt." });
}
async function hResend(c) {
  const b = await readJson(c.request);
  const email = String(b.email || "").trim().toLowerCase();
  if (!validEmail(email)) fail(400, "bad_email", "Bitte gib eine gültige E-Mail-Adresse ein.");
  const norm = normalizeEmail(email);
  await rateLimit(c, "resend:ip", await ipKey(c), 8, HOUR);
  await rateLimit(c, "resend:mail", await emailKey(c, norm), 3, HOUR);
  const u = await first(c, "SELECT * FROM users WHERE email_norm=? AND status='pending'", norm);
  if (u) {
    const token = await createEmailToken(c, u.id, "verify", 24 * HOUR);
    await sendEmail(c, "verify", u.email, MAIL.verify(c, u.name, token));
  }
  return json({ ok: true, message: "Falls es ein unbestätigtes Konto mit dieser Adresse gibt, haben wir die E-Mail erneut geschickt." });
}
async function hVerify(c) {
  const b = await readJson(c.request);
  await rateLimit(c, "verify:ip", await ipKey(c), 30, HOUR);
  const uid = await consumeEmailToken(c, b.token, "verify");
  if (!uid) fail(400, "bad_token", "Dieser Link ist ungültig oder abgelaufen. Auf der Anmeldeseite kannst du einen neuen anfordern.");
  const user = await first(c, "SELECT * FROM users WHERE id=?", uid);
  if (!user) fail(400, "bad_token", "Dieser Link ist ungültig oder abgelaufen.");
  const u = await activateUser(c, user);                // KEINE automatische Anmeldung durch den Link
  const ent = await loadEntitlement(c, u);
  return json({ ok: true, email: u.email, trial: { state: ent.trial.state, endsAt: ent.trial.endsAt, remainingMs: ent.trial.remainingMs } });
}

async function hLogin(c) {
  const b = await readJson(c.request);
  const email = String(b.email || "").trim().toLowerCase();
  const pw = typeof b.password === "string" ? b.password : "";
  if (!email || !pw || pw.length > 200 || email.length > 254) fail(400, "bad_request", "Bitte E-Mail und Passwort eingeben.");
  const norm = normalizeEmail(email);
  await rateLimit(c, "login:ip", await ipKey(c), 40, 15 * MIN);
  await rateLimit(c, "login:mail", await emailKey(c, norm), 10, 15 * MIN);
  const user = await first(c, "SELECT * FROM users WHERE email_norm=?", norm);
  if (!user) { await burnPasswordTime(c, pw); fail(401, "bad_credentials", "E-Mail oder Passwort stimmt nicht."); }
  const v = await verifyPassword(c, pw, user.pw_hash);
  if (!v.ok) fail(401, "bad_credentials", "E-Mail oder Passwort stimmt nicht.");
  if (user.status === "pending" || !user.email_verified_at) fail(403, "not_verified", "Bitte bestätige zuerst deine E-Mail-Adresse (Link in der Mail).", { canResend: true });
  if (user.status !== "active") fail(403, "disabled", "Dieses Konto ist gesperrt. Bitte wende dich an den Support.");
  let mfa = false;
  if (user.totp_enabled) {
    if (!b.totp) fail(401, "totp_required", "Bitte gib den 6-stelligen Code aus deiner Authenticator-App ein.", { totp: true });
    const step = await totpCheck(await openSecret(c, user.totp_secret_enc), b.totp, user.totp_last_step, Date.now());
    if (!step) fail(401, "bad_totp", "Der Code stimmt nicht oder wurde schon verwendet.", { totp: true });
    const r = await run(c, "UPDATE users SET totp_last_step=? WHERE id=? AND totp_last_step<?", step, user.id, step);
    if (!changes(r)) fail(401, "bad_totp", "Der Code stimmt nicht oder wurde schon verwendet.", { totp: true });
    mfa = true;
  }
  if (v.needsRehash) await run(c, "UPDATE users SET pw_hash=? WHERE id=?", await hashPassword(c, pw), user.id);
  await run(c, "UPDATE users SET last_login_at=? WHERE id=?", Date.now(), user.id);
  const fresh = await first(c, "SELECT * FROM users WHERE id=?", user.id);
  await createSession(c, fresh, mfa);
  await audit(c, "user", "login", { actor: user.id, target: user.id, targetType: "user" });
  return json(await mePayload(c, fresh, mfa));
}
async function hLogout(c) {
  const s = await getSession(c);
  if (s) await run(c, "DELETE FROM sessions WHERE id=?", s.sid);
  clearSessionCookie(c);
  return json({ ok: true });
}
async function hForgot(c) {
  const b = await readJson(c.request);
  const email = String(b.email || "").trim().toLowerCase();
  if (!validEmail(email)) fail(400, "bad_email", "Bitte gib eine gültige E-Mail-Adresse ein.");
  const norm = normalizeEmail(email);
  await rateLimit(c, "forgot:ip", await ipKey(c), 8, HOUR);
  await rateLimit(c, "forgot:mail", await emailKey(c, norm), 3, HOUR);
  const u = await first(c, "SELECT * FROM users WHERE email_norm=?", norm);
  if (u && u.status !== "disabled") {
    const token = await createEmailToken(c, u.id, "reset", HOUR);
    await sendEmail(c, "reset", u.email, MAIL.reset(c, u.name, token));
    await audit(c, "user", "password.reset_requested", { target: u.id, targetType: "user" });
  }
  return json({ ok: true, message: "Falls ein Konto mit dieser Adresse existiert, haben wir dir einen Link zum Zurücksetzen geschickt." });
}
async function hReset(c) {
  const b = await readJson(c.request);
  const pw = typeof b.password === "string" ? b.password : "";
  await rateLimit(c, "reset:ip", await ipKey(c), 20, HOUR);
  const pre = passwordProblem(pw, "");
  if (pre) fail(400, "weak_password", pre);                          // geprüft, BEVOR der Link verbraucht wird
  const uid = await consumeEmailToken(c, b.token, "reset");
  if (!uid) fail(400, "bad_token", "Dieser Link ist ungültig oder abgelaufen. Bitte fordere einen neuen an.");
  let user = await first(c, "SELECT * FROM users WHERE id=?", uid);
  if (!user) fail(400, "bad_token", "Dieser Link ist ungültig oder abgelaufen.");
  if (passwordProblem(pw, user.email)) fail(400, "weak_password", passwordProblem(pw, user.email));
  await batch(c, [
    stmt(c, "UPDATE users SET pw_hash=? WHERE id=?", await hashPassword(c, pw), user.id),
    stmt(c, "DELETE FROM sessions WHERE user_id=?", user.id)
  ]);
  if (!user.email_verified_at) user = await activateUser(c, user);    // der Link kam per Mail → Adresse ist damit bestätigt
  await audit(c, "user", "password.reset", { target: user.id, targetType: "user" });
  try { await sendEmail(c, "pw_changed", user.email, MAIL.passwordChanged(c, user.name)); } catch (e) { /* Hinweis-Mail ist nicht kritisch */ }
  return json({ ok: true, message: "Passwort geändert. Bitte melde dich jetzt neu an." });
}

/* ---- eigenes Konto */
async function hMe(c) { const u = await requireUser(c); return json(await mePayload(c, u)); }
async function hMeUpdate(c) {
  const u = await requireUser(c);
  const b = await readJson(c.request);
  await run(c, "UPDATE users SET name=? WHERE id=?", cleanName(b.name), u.id);
  return json(await mePayload(c, await first(c, "SELECT * FROM users WHERE id=?", u.id)));
}
async function hMePassword(c) {
  const u = await requireUser(c);
  const b = await readJson(c.request);
  await rateLimit(c, "pwchange:user", u.id, 10, 15 * MIN);
  const v = await verifyPassword(c, String(b.current || ""), u.pw_hash);
  if (!v.ok) fail(403, "bad_credentials", "Das aktuelle Passwort stimmt nicht.");
  const next = typeof b.next === "string" ? b.next : "";
  const pr = passwordProblem(next, u.email);
  if (pr) fail(400, "weak_password", pr);
  await batch(c, [
    stmt(c, "UPDATE users SET pw_hash=? WHERE id=?", await hashPassword(c, next), u.id),
    stmt(c, "DELETE FROM sessions WHERE user_id=? AND id<>?", u.id, c.session.sid)
  ]);
  await audit(c, "user", "password.changed", { actor: u.id, target: u.id, targetType: "user" });
  try { await sendEmail(c, "pw_changed", u.email, MAIL.passwordChanged(c, u.name)); } catch (e) { /* nicht kritisch */ }
  return json({ ok: true });
}
async function hMeSessions(c) {
  const u = await requireUser(c);
  const rows = await all(c, "SELECT id,created_at,last_seen_at,expires_at,ua FROM sessions WHERE user_id=? AND expires_at>? ORDER BY last_seen_at DESC", u.id, Date.now());
  return json({ ok: true, sessions: rows.map((r) => ({ id: r.id.slice(0, 16), createdAt: r.created_at, lastSeenAt: r.last_seen_at, ua: r.ua || "", current: r.id === c.session.sid })) });
}
async function hMeSessionsRevoke(c) {
  const u = await requireUser(c);
  const b = await readJson(c.request);
  if (b.all === true) await run(c, "DELETE FROM sessions WHERE user_id=? AND id<>?", u.id, c.session.sid);
  else if (typeof b.id === "string" && b.id.length >= 8 && b.id.length <= 64) await run(c, "DELETE FROM sessions WHERE user_id=? AND substr(id,1,?)=? AND id<>?", u.id, b.id.length, b.id, c.session.sid);
  return json({ ok: true });
}
async function hMeDropbox(c) {
  const u = await requireUser(c);
  const b = await readJson(c.request);
  const connected = b.connected === true ? 1 : 0;
  const ref = connected && b.share === true && typeof b.accountId === "string" && b.accountId ? b.accountId.slice(0, 100) : null;
  const now = Date.now();
  await run(c, "UPDATE users SET dropbox_connected=?, dropbox_since=CASE WHEN ?=1 AND dropbox_connected=0 THEN ? WHEN ?=0 THEN NULL ELSE dropbox_since END, dropbox_last_seen=CASE WHEN ?=1 THEN ? ELSE dropbox_last_seen END, dropbox_ref=? WHERE id=?",
    connected, connected, now, connected, connected, now, ref, u.id);
  return json({ ok: true });
}
async function hMeExport(c) {
  const u = await requireUser(c);
  const ent = await loadEntitlement(c, u);
  const data = {
    exportedAt: new Date().toISOString(), hinweis: "Alle Daten, die der Server zu deinem Konto gespeichert hat. Arbeitszeitdaten liegen nie auf diesem Server.",
    konto: userPublic(u),
    testphase: { status: ent.trial.state, start: ent.trial.startedAt, ende: ent.trial.endsAt },
    berechtigung: { pro: ent.pro, quelle: ent.source, bis: ent.until },
    lizenzen: await all(c, "SELECT id,type,source,starts_at,ends_at,created_at,revoked_at,code_hint FROM licenses WHERE user_id=?", u.id),
    abos: await all(c, "SELECT id,plan,status,mode,created_at,activated_at,paid_until,access_until,cancelled_at,last_payment_at,failures FROM subscriptions WHERE user_id=?", u.id),
    zahlungen: await all(c, "SELECT id,subscription_id,amount_cents,currency,status,paid_at,mode FROM payments WHERE user_id=?", u.id),
    eingeloesteCodes: await all(c, "SELECT code_hint,code_type,redeemed_at FROM code_redemptions WHERE user_id=?", u.id),
    geraete: await all(c, "SELECT created_at,last_seen_at,expires_at,ua FROM sessions WHERE user_id=?", u.id),
    protokoll: await all(c, "SELECT at,action,detail FROM audit_log WHERE actor_id=? OR target_id=? ORDER BY at DESC LIMIT 500", u.id, u.id)
  };
  return new Response(JSON.stringify(data, null, 2), { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": 'attachment; filename="stundennachweis-konto-export.json"', "cache-control": "no-store" } });
}
// Löscht alle Daten eines Kontos. Zahlungsbelege bleiben ohne Personenbezug erhalten (gesetzliche Aufbewahrung).
async function deleteUserData(c, user, actorId) {
  const subs = await all(c, "SELECT * FROM subscriptions WHERE user_id=? AND status IN ('approval_pending','active','payment_failed','suspended')", user.id);
  for (const s of subs) await cancelSubscriptionRemote(c, s, "Konto gelöscht", true);       // schlägt das fehl, wird nicht gelöscht
  const id = user.id;
  await batch(c, [
    stmt(c, "UPDATE audit_log SET actor_id=NULL WHERE actor_id=?", id),
    stmt(c, "UPDATE audit_log SET target_id='gelöscht', detail=NULL WHERE target_id=?", id),
    stmt(c, "DELETE FROM email_outbox WHERE to_email=?", user.email),
    stmt(c, "UPDATE trial_ledger SET first_user_id=NULL WHERE first_user_id=?", id),
    stmt(c, "UPDATE payments SET user_id=NULL WHERE user_id=?", id),
    stmt(c, "DELETE FROM code_redemptions WHERE user_id=?", id),
    stmt(c, "DELETE FROM licenses WHERE user_id=?", id),
    stmt(c, "DELETE FROM subscriptions WHERE user_id=?", id),
    stmt(c, "DELETE FROM ai_usage WHERE user_id=?", id),
    stmt(c, "DELETE FROM email_tokens WHERE user_id=?", id),
    stmt(c, "DELETE FROM sessions WHERE user_id=?", id),
    stmt(c, "DELETE FROM users WHERE id=?", id),
    auditStmt(c, actorId && actorId !== id ? "admin" : "user", "account.deleted", { actor: actorId && actorId !== id ? actorId : null, detail: { testkonto: !!user.is_test } })
  ]);
}
async function hMeDelete(c) {
  const u = await requireUser(c);
  const b = await readJson(c.request);
  await rateLimit(c, "delete:user", u.id, 5, HOUR);
  if (b.confirm !== true) fail(400, "confirm_required", "Bitte bestätige das Löschen ausdrücklich.");
  const v = await verifyPassword(c, String(b.password || ""), u.pw_hash);
  if (!v.ok) fail(403, "bad_credentials", "Das Passwort stimmt nicht.");
  if (u.totp_enabled) {
    const step = await totpCheck(await openSecret(c, u.totp_secret_enc), b.totp, u.totp_last_step, Date.now());
    if (!step) fail(403, "bad_totp", "Der Zwei-Faktor-Code stimmt nicht.", { totp: true });
  }
  const mail = MAIL.deleted(c, u.name), to = u.email;
  await deleteUserData(c, u, u.id);
  clearSessionCookie(c);
  try { await sendEmail(c, "deleted", to, mail); } catch (e) { /* nicht kritisch */ }
  return json({ ok: true });
}

/* ---- Zwei-Faktor-Anmeldung */
async function hTotpSetup(c) {
  const u = await requireUser(c);
  if (u.totp_enabled) fail(409, "totp_exists", "Die Zwei-Faktor-Anmeldung ist schon aktiv. Zum Neu-Einrichten erst deaktivieren.");
  const secret = randBytes(20), b32 = b32enc(secret);
  await run(c, "UPDATE users SET totp_secret_enc=?, totp_enabled=0 WHERE id=?", await sealSecret(c, secret), u.id);
  const label = encodeURIComponent("Stundennachweis:" + u.email);
  return json({ ok: true, secret: b32, otpauth: "otpauth://totp/" + label + "?secret=" + b32 + "&issuer=Stundennachweis&algorithm=SHA1&digits=6&period=30" });
}
async function hTotpEnable(c) {
  const u = await requireUser(c);
  const b = await readJson(c.request);
  await rateLimit(c, "totp:user", u.id, 10, 15 * MIN);
  if (u.totp_enabled || !u.totp_secret_enc) fail(409, "totp_state", "Bitte zuerst die Einrichtung starten.");
  const step = await totpCheck(await openSecret(c, u.totp_secret_enc), b.code, 0, Date.now());
  if (!step) fail(400, "bad_totp", "Der Code stimmt nicht. Bitte prüfe die Uhrzeit deines Handys und versuche es erneut.");
  await batch(c, [
    stmt(c, "UPDATE users SET totp_enabled=1, totp_last_step=? WHERE id=?", step, u.id),
    stmt(c, "UPDATE sessions SET mfa_at=? WHERE id=?", Date.now(), c.session.sid)
  ]);
  await audit(c, "user", "totp.enabled", { actor: u.id, target: u.id, targetType: "user" });
  return json({ ok: true });
}
async function hTotpDisable(c) {
  const u = await requireUser(c);
  const b = await readJson(c.request);
  await rateLimit(c, "totp:user", u.id, 10, 15 * MIN);
  if (!u.totp_enabled) fail(409, "totp_state", "Die Zwei-Faktor-Anmeldung ist nicht aktiv.");
  const v = await verifyPassword(c, String(b.password || ""), u.pw_hash);
  if (!v.ok) fail(403, "bad_credentials", "Das Passwort stimmt nicht.");
  const step = await totpCheck(await openSecret(c, u.totp_secret_enc), b.code, u.totp_last_step, Date.now());
  if (!step) fail(403, "bad_totp", "Der Code stimmt nicht.");
  await run(c, "UPDATE users SET totp_enabled=0, totp_secret_enc=NULL, totp_last_step=0 WHERE id=?", u.id);
  await run(c, "UPDATE sessions SET mfa_at=NULL WHERE user_id=?", u.id);
  await audit(c, "user", "totp.disabled", { actor: u.id, target: u.id, targetType: "user" });
  return json({ ok: true });
}
async function hMfa(c) {                           // Zwei-Faktor-Code für eine bereits angemeldete Sitzung nachreichen (z. B. Admin nach 12 Stunden)
  const u = await requireUser(c);
  const b = await readJson(c.request);
  await rateLimit(c, "totp:user", u.id, 10, 15 * MIN);
  if (!u.totp_enabled) fail(409, "totp_state", "Die Zwei-Faktor-Anmeldung ist nicht aktiv.");
  const step = await totpCheck(await openSecret(c, u.totp_secret_enc), b.code, u.totp_last_step, Date.now());
  if (!step) fail(401, "bad_totp", "Der Code stimmt nicht oder wurde schon verwendet.");
  const r = await run(c, "UPDATE users SET totp_last_step=? WHERE id=? AND totp_last_step<?", step, u.id, step);
  if (!changes(r)) fail(401, "bad_totp", "Der Code stimmt nicht oder wurde schon verwendet.");
  await run(c, "UPDATE sessions SET mfa_at=? WHERE id=?", Date.now(), c.session.sid);
  return json({ ok: true });
}

// ===== 06_billing.js =====
/* ---------------------------------------------------------------- PayPal-Abos (Sandbox und Live sind an die Umgebung gebunden) */
class PaypalError extends Error {
  constructor(status, body) {
    const issue = body && (body.name || (body.details && body.details[0] && body.details[0].issue)) || "";
    super("PayPal " + status + (issue ? " " + issue : ""));
    this.status = status; this.body = body || null; this.issue = String(issue || "");
  }
}
function paypalBase(c) { return c.cfg.paypalMode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com"; }
const PP_TOKEN = { key: "", token: "", exp: 0 };
async function paypalToken(c) {
  const id = c.env.PAYPAL_CLIENT_ID, secret = c.env.PAYPAL_CLIENT_SECRET;
  if (!id || !secret) fail(503, "paypal_not_configured", "PayPal ist noch nicht eingerichtet (PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET).");
  const key = paypalBase(c) + "|" + id;
  if (PP_TOKEN.key === key && PP_TOKEN.exp > Date.now() + 60000) return PP_TOKEN.token;
  const res = await fetch(paypalBase(c) + "/v1/oauth2/token", {
    method: "POST",
    headers: { authorization: "Basic " + btoa(id + ":" + secret), "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: "grant_type=client_credentials"
  });
  let j = null; try { j = await res.json(); } catch (e) { j = null; }
  if (!res.ok || !j || !j.access_token) throw new PaypalError(res.status, j);
  PP_TOKEN.key = key; PP_TOKEN.token = j.access_token; PP_TOKEN.exp = Date.now() + (Number(j.expires_in) || 300) * 1000;
  return PP_TOKEN.token;
}
async function paypal(c, method, path, body, headers) {
  const token = await paypalToken(c);
  const res = await fetch(paypalBase(c) + path, {
    method, headers: Object.assign({ authorization: "Bearer " + token, "content-type": "application/json", accept: "application/json" }, headers || {}),
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let j = null; try { j = text ? JSON.parse(text) : null; } catch (e) { j = null; }
  if (!res.ok) throw new PaypalError(res.status, j);
  return j;
}
async function planId(c, plan) {
  const envKey = plan === "yearly" ? c.env.PAYPAL_PLAN_YEARLY : c.env.PAYPAL_PLAN_MONTHLY;
  if (envKey) return String(envKey);
  return await getSetting(c, "paypal_plan_" + plan, null);
}
async function webhookId(c) { return c.env.PAYPAL_WEBHOOK_ID ? String(c.env.PAYPAL_WEBHOOK_ID) : await getSetting(c, "paypal_webhook_id", null); }
async function paypalStatus(c) {
  const hasKeys = !!(c.env.PAYPAL_CLIENT_ID && c.env.PAYPAL_CLIENT_SECRET);
  const m = await planId(c, "monthly"), y = await planId(c, "yearly"), w = await webhookId(c);
  return { mode: c.cfg.paypalMode, keys: hasKeys, planMonthly: !!m, planYearly: !!y, webhook: !!w, ready: hasKeys && !!m && !!y && !!w };
}

/* ---- Zugriffsende aus dem Abo-Zustand ableiten */
function periodEnd(fromMs, plan) { return addMonths(fromMs, (PLANS[plan] || PLANS.monthly).months); }
function accessFor(status, paidUntil, now, cfg) {
  const p = Number(paidUntil) || 0;
  switch (status) {
    case "active": case "payment_failed": case "suspended": return p ? p + cfg.paymentGraceMs : 0;
    case "cancelled": case "expired": return p;
    case "refunded": return Math.min(p, now);
    default: return 0;
  }
}
function parseCents(v) { const n = Math.round(parseFloat(String(v)) * 100); return Number.isFinite(n) ? n : null; }
function parseTime(s) { const t = Date.parse(String(s || "")); return Number.isFinite(t) ? t : null; }

// Übernimmt den von PayPal gemeldeten Zustand in unsere Datenbank. paid_until wird NUR durch bestätigte Zahlungen verlängert.
async function applyPaypalSubscription(c, row, pp, hint) {
  hint = hint || {};
  const now = Date.now();
  const bi = pp.billing_info || {};
  const lastPay = bi.last_payment && bi.last_payment.time ? parseTime(bi.last_payment.time) : null;
  let paidUntil = row.paid_until || null;
  if (lastPay) paidUntil = Math.max(paidUntil || 0, periodEnd(lastPay, row.plan));
  let status = row.status;
  switch (String(pp.status || "")) {
    case "ACTIVE": status = hint.paymentFailed ? "payment_failed" : (row.status === "refunded" ? "refunded" : "active"); break;
    case "SUSPENDED": status = "suspended"; break;
    case "CANCELLED": status = row.status === "refunded" ? "refunded" : "cancelled"; break;
    case "EXPIRED": status = "expired"; break;
    default: break;                                                    // APPROVAL_PENDING / APPROVED: noch nicht freigeschaltet
  }
  if (status === "active" && !paidUntil) status = "approval_pending";   // ACTIVE ohne bestätigte Zahlung: warten auf die Zahlungsmeldung
  const access = accessFor(status, paidUntil, now, c.cfg);
  const failures = Number.isFinite(Number(bi.failed_payments_count)) ? Number(bi.failed_payments_count) : row.failures;
  await run(c, "UPDATE subscriptions SET status=?, paypal_status=?, paid_until=?, access_until=?, " +
    "activated_at=CASE WHEN activated_at IS NULL AND ?=1 THEN ? ELSE activated_at END, " +
    "cancelled_at=CASE WHEN ?='cancelled' AND cancelled_at IS NULL THEN ? ELSE cancelled_at END, " +
    "last_payment_at=CASE WHEN ? IS NOT NULL THEN MAX(COALESCE(last_payment_at,0),?) ELSE last_payment_at END, " +
    "failures=?, last_failed_at=CASE WHEN ?=1 THEN ? ELSE last_failed_at END WHERE id=?",
    status, String(pp.status || ""), paidUntil, access,
    access > 0 ? 1 : 0, now,
    status, now,
    lastPay, lastPay || 0,
    failures, hint.paymentFailed ? 1 : 0, now, row.id);
  return await first(c, "SELECT * FROM subscriptions WHERE id=?", row.id);
}

/* ---- Abo abschließen */
async function hSubscribe(c) {
  const u = await requireUser(c);
  const b = await readJson(c.request);
  const plan = PLANS[String(b.plan || "")];
  if (!plan) fail(400, "bad_plan", "Unbekannter Tarif.");
  await rateLimit(c, "subscribe:user", u.id, 10, HOUR);
  const st = await paypalStatus(c);
  if (!st.keys || !(await planId(c, plan.id))) fail(503, "paypal_not_configured", "Die Zahlung per PayPal ist noch nicht eingerichtet. Bitte später erneut versuchen.");
  const live = await first(c, "SELECT id FROM subscriptions WHERE user_id=? AND status IN ('active','payment_failed','suspended')", u.id);
  if (live) fail(409, "already_subscribed", "Du hast bereits ein laufendes Abo.");
  const origin = appLink(c, "").replace(/\/\?$/, "").replace(/\/$/, "");
  await run(c, "UPDATE subscriptions SET status='abandoned' WHERE user_id=? AND status='approval_pending'", u.id);
  let pp;
  try {
    pp = await paypal(c, "POST", "/v1/billing/subscriptions", {
      plan_id: await planId(c, plan.id), custom_id: u.id, quantity: "1",
      application_context: {
        brand_name: "Stundennachweis", locale: "de-DE", user_action: "SUBSCRIBE_NOW", shipping_preference: "NO_SHIPPING",
        payment_method: { payer_selected: "PAYPAL", payee_preferred: "IMMEDIATE_PAYMENT_REQUIRED" },
        return_url: origin + "/?paypal=return", cancel_url: origin + "/?paypal=cancel"
      }
    }, { "PayPal-Request-Id": "sub-" + u.id + "-" + randHex(6), Prefer: "return=representation" });
  } catch (e) {
    await audit(c, "system", "paypal.subscribe_failed", { target: u.id, targetType: "user", detail: { status: e.status, issue: e.issue } });
    fail(502, "paypal_error", "PayPal ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.");
  }
  const link = (pp.links || []).find((l) => l.rel === "approve" || l.rel === "payer-action");
  let host = "";
  try { host = new URL(link.href).hostname; } catch (e) { host = ""; }
  const okHost = c.cfg.paypalMode === "live" ? ["www.paypal.com"] : ["www.sandbox.paypal.com", "www.paypal.com"];
  if (!link || okHost.indexOf(host) < 0) fail(502, "paypal_error", "PayPal hat eine unerwartete Antwort geliefert.");
  await run(c, "INSERT INTO subscriptions(id,user_id,plan,status,paypal_status,mode,created_at,is_test) VALUES(?,?,?,'approval_pending',?,?,?,0)", String(pp.id), u.id, plan.id, String(pp.status || "APPROVAL_PENDING"), c.cfg.paypalMode, Date.now());
  await audit(c, "user", "billing.subscribe_started", { actor: u.id, target: String(pp.id), targetType: "subscription", detail: { plan: plan.id } });
  return json({ ok: true, approveUrl: link.href, subscriptionId: String(pp.id) });
}
// Nach der Rückkehr von PayPal: Zustand serverseitig bei PayPal prüfen. Der Browser kann hier nichts „melden“.
async function hConfirm(c) {
  const u = await requireUser(c);
  const b = await readJson(c.request);
  await rateLimit(c, "confirm:user", u.id, 30, 15 * MIN);
  const subId = String(b.subscriptionId || "");
  const row = subId ? await first(c, "SELECT * FROM subscriptions WHERE id=? AND user_id=?", subId, u.id) : await first(c, "SELECT * FROM subscriptions WHERE user_id=? AND status IN ('approval_pending','active','payment_failed','suspended') ORDER BY created_at DESC LIMIT 1", u.id);
  if (!row) fail(404, "no_subscription", "Zu diesem Abo gibt es keinen Eintrag in deinem Konto.");
  if (row.mode !== "simulated") {
    let pp;
    try { pp = await paypal(c, "GET", "/v1/billing/subscriptions/" + encodeURIComponent(row.id)); }
    catch (e) { fail(502, "paypal_error", "PayPal ist gerade nicht erreichbar. Bitte in einer Minute erneut prüfen."); }
    if (String(pp.custom_id || "") !== u.id) fail(403, "forbidden", "Dieses Abo gehört nicht zu deinem Konto.");
    const expected = await planId(c, row.plan);
    if (expected && pp.plan_id && String(pp.plan_id) !== expected) fail(409, "plan_mismatch", "Das Abo passt nicht zum gewählten Tarif.");
    await applyPaypalSubscription(c, row, pp, {});
  }
  const fresh = await first(c, "SELECT * FROM users WHERE id=?", u.id);
  return json(await mePayload(c, fresh));
}
async function cancelSubscriptionRemote(c, sub, reason, strict) {
  if (sub.mode === "simulated" || sub.status === "approval_pending") return;
  try {
    await paypal(c, "POST", "/v1/billing/subscriptions/" + encodeURIComponent(sub.id) + "/cancel", { reason: String(reason || "Gekündigt").slice(0, 120) });
  } catch (e) {
    if (e instanceof PaypalError && (e.issue === "SUBSCRIPTION_STATUS_INVALID" || e.status === 404)) return;       // war schon beendet
    await audit(c, "system", "paypal.cancel_failed", { target: sub.id, targetType: "subscription", detail: { status: e.status, issue: e.issue } });
    if (strict !== false) fail(502, "paypal_cancel_failed", "Das Abo konnte bei PayPal nicht beendet werden. Bitte versuche es später erneut oder kündige direkt in deinem PayPal-Konto.");
  }
}
async function hCancel(c) {
  const u = await requireUser(c);
  await rateLimit(c, "cancel:user", u.id, 10, HOUR);
  const row = await first(c, "SELECT * FROM subscriptions WHERE user_id=? AND status IN ('active','payment_failed','suspended','approval_pending') ORDER BY created_at DESC LIMIT 1", u.id);
  if (!row) fail(404, "no_subscription", "Es gibt kein laufendes Abo, das gekündigt werden könnte.");
  await cancelSubscriptionRemote(c, row, "Kündigung durch Nutzer", true);
  const now = Date.now();
  if (row.status === "approval_pending") await run(c, "UPDATE subscriptions SET status='abandoned' WHERE id=?", row.id);
  else await run(c, "UPDATE subscriptions SET status='cancelled', cancelled_at=?, access_until=? WHERE id=?", now, accessFor("cancelled", row.paid_until, now, c.cfg), row.id);
  await audit(c, "user", "billing.cancelled", { actor: u.id, target: row.id, targetType: "subscription" });
  return json(await mePayload(c, await first(c, "SELECT * FROM users WHERE id=?", u.id)));
}
// Gleicht das Abo des Nutzers aktiv mit PayPal ab (z. B. falls eine Webhook-Meldung verspätet ist)
async function hBillingRefresh(c) {
  const u = await requireUser(c);
  await rateLimit(c, "refresh:user", u.id, 30, 15 * MIN);
  const row = await first(c, "SELECT * FROM subscriptions WHERE user_id=? AND mode<>'simulated' AND status IN ('approval_pending','active','payment_failed','suspended') ORDER BY created_at DESC LIMIT 1", u.id);
  if (row) {
    try {
      const pp = await paypal(c, "GET", "/v1/billing/subscriptions/" + encodeURIComponent(row.id));
      if (String(pp.custom_id || "") === u.id) await applyPaypalSubscription(c, row, pp, {});
    } catch (e) { /* ohne PayPal-Antwort bleibt alles wie es ist */ }
  }
  return json(await mePayload(c, await first(c, "SELECT * FROM users WHERE id=?", u.id)));
}

/* ---- Webhooks von PayPal */
async function verifyWebhookSignature(c, raw) {
  const wid = await webhookId(c);
  if (!wid) return false;
  const h = (n) => c.request.headers.get(n) || "";
  const body = '{"auth_algo":' + JSON.stringify(h("paypal-auth-algo")) + ',"cert_url":' + JSON.stringify(h("paypal-cert-url")) +
    ',"transmission_id":' + JSON.stringify(h("paypal-transmission-id")) + ',"transmission_sig":' + JSON.stringify(h("paypal-transmission-sig")) +
    ',"transmission_time":' + JSON.stringify(h("paypal-transmission-time")) + ',"webhook_id":' + JSON.stringify(wid) + ',"webhook_event":' + raw + "}";
  if (!h("paypal-transmission-id") || !h("paypal-transmission-sig") || !h("paypal-cert-url")) return false;
  try {
    const token = await paypalToken(c);
    const res = await fetch(paypalBase(c) + "/v1/notifications/verify-webhook-signature", { method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body });
    const j = await res.json();
    return !!(res.ok && j && j.verification_status === "SUCCESS");
  } catch (e) { return false; }
}
async function hPaypalWebhook(c) {
  const raw = await c.request.text();
  if (raw.length > 262144) fail(413, "too_large", "Zu groß.");
  let ev = null;
  try { ev = JSON.parse(raw); } catch (e) { fail(400, "bad_json", "Kein JSON."); }
  if (!ev || typeof ev !== "object" || typeof ev.id !== "string" || typeof ev.event_type !== "string") fail(400, "bad_event", "Kein PayPal-Ereignis.");
  if (!(await verifyWebhookSignature(c, raw))) {
    await audit(c, "webhook", "paypal.webhook_rejected", { detail: { type: String(ev.event_type).slice(0, 60) } });
    fail(401, "bad_signature", "Signatur ungültig.");
  }
  const now = Date.now();
  const ins = await run(c, "INSERT OR IGNORE INTO webhook_events(id,type,received_at,status,mode) VALUES(?,?,?,'processing',?)", ev.id.slice(0, 100), ev.event_type.slice(0, 80), now, c.cfg.paypalMode);
  if (!changes(ins)) {
    const ex = await first(c, "SELECT status,received_at FROM webhook_events WHERE id=?", ev.id);
    if (ex && (ex.status === "done" || ex.status === "ignored" || (ex.status === "processing" && now - ex.received_at < 2 * MIN))) return json({ ok: true, duplicate: true });
    await run(c, "UPDATE webhook_events SET status='processing', received_at=? WHERE id=?", now, ev.id);       // fehlgeschlagene Verarbeitung erneut versuchen
  }
  try {
    const outcome = await processPaypalEvent(c, ev);
    await run(c, "UPDATE webhook_events SET status=?, error=NULL WHERE id=?", outcome === "ignored" ? "ignored" : "done", ev.id);
    return json({ ok: true });
  } catch (e) {
    await run(c, "UPDATE webhook_events SET status='error', error=? WHERE id=?", String(e && e.message || e).slice(0, 300), ev.id);
    console.error("webhook failed", ev.event_type, e && e.message);
    return json({ ok: false, error: "processing_failed" }, 500);                                              // PayPal wiederholt die Zustellung
  }
}
const SUB_EVENTS = ["BILLING.SUBSCRIPTION.ACTIVATED", "BILLING.SUBSCRIPTION.UPDATED", "BILLING.SUBSCRIPTION.RE-ACTIVATED", "BILLING.SUBSCRIPTION.CANCELLED", "BILLING.SUBSCRIPTION.SUSPENDED", "BILLING.SUBSCRIPTION.EXPIRED", "BILLING.SUBSCRIPTION.PAYMENT.FAILED"];
const ALL_EVENTS = SUB_EVENTS.concat(["PAYMENT.SALE.COMPLETED", "PAYMENT.SALE.REFUNDED", "PAYMENT.SALE.REVERSED", "PAYMENT.SALE.DENIED"]);
async function processPaypalEvent(c, ev) {
  const type = ev.event_type, res = ev.resource || {};
  if (SUB_EVENTS.indexOf(type) >= 0) {
    const subId = String(res.id || "");
    const row = subId ? await first(c, "SELECT * FROM subscriptions WHERE id=?", subId) : null;
    if (!row || row.status === "abandoned") {
      // Eine von uns erzeugte, aber nicht mehr zugeordnete Anmeldung (z. B. nach Kontolöschung) wird bei PayPal beendet – damit niemand unbemerkt zahlt.
      const ours = [await planId(c, "monthly"), await planId(c, "yearly")].filter(Boolean);
      if (res.plan_id && ours.indexOf(String(res.plan_id)) >= 0 && String(res.status || "") === "ACTIVE" && subId) {
        try { await paypal(c, "POST", "/v1/billing/subscriptions/" + encodeURIComponent(subId) + "/cancel", { reason: "Nicht zugeordnet" }); await audit(c, "webhook", "paypal.orphan_cancelled", { target: subId, targetType: "subscription" }); } catch (e) { /* wird protokolliert */ }
      }
      return "ignored";
    }
    if (row.mode !== c.cfg.paypalMode && row.mode !== "simulated") return "ignored";
    const pp = await paypal(c, "GET", "/v1/billing/subscriptions/" + encodeURIComponent(subId));      // maßgeblich ist, was PayPal selbst meldet
    await applyPaypalSubscription(c, row, pp, { paymentFailed: type === "BILLING.SUBSCRIPTION.PAYMENT.FAILED" });
    await audit(c, "webhook", "paypal." + type.replace("BILLING.SUBSCRIPTION.", "sub.").toLowerCase(), { target: subId, targetType: "subscription", detail: { event: ev.id } });
    return "done";
  }
  if (type === "PAYMENT.SALE.COMPLETED") {
    const subId = String(res.billing_agreement_id || "");
    const row = subId ? await first(c, "SELECT * FROM subscriptions WHERE id=?", subId) : null;
    if (!row) return "ignored";
    if (row.mode !== c.cfg.paypalMode && row.mode !== "simulated") return "ignored";
    const cents = parseCents(res.amount && res.amount.total);
    if (cents === null || !res.id) fail(400, "bad_event", "Zahlung unvollständig.");
    await recordPayment(c, row, { id: String(res.id), cents, currency: String((res.amount && res.amount.currency) || "EUR").slice(0, 3), paidAt: parseTime(res.create_time) || Date.now(), eventId: ev.id });
    return "done";
  }
  if (type === "PAYMENT.SALE.REFUNDED" || type === "PAYMENT.SALE.REVERSED" || type === "PAYMENT.SALE.DENIED") {
    const saleId = String(res.sale_id || res.id || "");
    const pay = saleId ? await first(c, "SELECT * FROM payments WHERE id=?", saleId) : null;
    if (!pay) return "ignored";
    const cents = type === "PAYMENT.SALE.REFUNDED" ? parseCents(res.amount && res.amount.total) : pay.amount_cents;
    if (cents !== null && cents < pay.amount_cents) { await audit(c, "webhook", "paypal.partial_refund", { target: saleId, targetType: "payment" }); return "done"; }
    await refundPayment(c, pay, type === "PAYMENT.SALE.REFUNDED" ? "refunded" : (type === "PAYMENT.SALE.REVERSED" ? "reversed" : "denied"));
    return "done";
  }
  return "ignored";
}
// Eine bestätigte Zahlung speichern (nur hier entsteht „Umsatz“) und den Zugang verlängern. Doppelte Meldungen ändern nichts.
async function recordPayment(c, sub, p) {
  const isSim = sub.mode === "simulated";
  const ins = await run(c, "INSERT OR IGNORE INTO payments(id,subscription_id,user_id,amount_cents,currency,status,paid_at,mode,event_id,is_test) VALUES(?,?,?,?,?,'completed',?,?,?,?)",
    p.id, sub.id, sub.user_id, p.cents, p.currency, p.paidAt, sub.mode, p.eventId || null, sub.is_test || isSim ? 1 : 0);
  if (!changes(ins)) return false;
  const fresh = await first(c, "SELECT * FROM subscriptions WHERE id=?", sub.id);
  const paidUntil = Math.max(fresh.paid_until || 0, periodEnd(p.paidAt, fresh.plan));
  const status = (fresh.status === "cancelled" || fresh.status === "expired" || fresh.status === "refunded") ? fresh.status : "active";
  await run(c, "UPDATE subscriptions SET status=?, paid_until=?, access_until=?, last_payment_at=MAX(COALESCE(last_payment_at,0),?), failures=0, activated_at=COALESCE(activated_at,?) WHERE id=?",
    status, paidUntil, accessFor(status, paidUntil, Date.now(), c.cfg), p.paidAt, p.paidAt, sub.id);
  await audit(c, "webhook", "billing.payment", { target: sub.user_id, targetType: "user", detail: { payment: p.id, cents: p.cents } });
  return true;
}
async function refundPayment(c, pay, newStatus) {
  await run(c, "UPDATE payments SET status=? WHERE id=?", newStatus, pay.id);
  const sub = pay.subscription_id ? await first(c, "SELECT * FROM subscriptions WHERE id=?", pay.subscription_id) : null;
  if (sub) {
    const now = Date.now();
    await run(c, "UPDATE subscriptions SET status='refunded', paid_until=?, access_until=? WHERE id=?", Math.min(sub.paid_until || now, now), now, sub.id);   // Rückzahlung beendet den Zugang sofort
  }
  await audit(c, "webhook", "billing." + newStatus, { target: pay.user_id || null, targetType: "user", detail: { payment: pay.id } });
}

/* ---- Einrichtung durch den Admin: Produkt, Tarife, Webhook (nur in der zur Umgebung passenden PayPal-Welt) */
async function hAdminPaypalSetup(c) {
  const admin = await requireAdmin(c);
  const st = await paypalStatus(c);
  if (!st.keys) fail(400, "paypal_not_configured", "Zuerst PAYPAL_CLIENT_ID und PAYPAL_CLIENT_SECRET in Cloudflare eintragen.");
  const out = { mode: c.cfg.paypalMode, created: [] };
  let product = await getSetting(c, "paypal_product", null);
  if (!product) {
    const p = await paypal(c, "POST", "/v1/catalogs/products", { name: "Stundennachweis PRO", description: "Stundennachweis PRO – Abo", type: "SERVICE", category: "SOFTWARE" }, { "PayPal-Request-Id": "prod-" + c.cfg.paypalMode + "-" + (await getSetting(c, "created_at", "0")) });
    product = p.id; await setSetting(c, "paypal_product", product); out.created.push("Produkt");
  }
  for (const key of ["monthly", "yearly"]) {
    if (await planId(c, key)) continue;
    const plan = PLANS[key];
    const p = await paypal(c, "POST", "/v1/billing/plans", {
      product_id: product, name: "Stundennachweis PRO " + plan.label, description: "Stundennachweis PRO " + plan.label.toLowerCase(), status: "ACTIVE",
      billing_cycles: [{ frequency: { interval_unit: key === "yearly" ? "YEAR" : "MONTH", interval_count: 1 }, tenure_type: "REGULAR", sequence: 1, total_cycles: 0,
        pricing_scheme: { fixed_price: { value: (plan.cents / 100).toFixed(2), currency_code: plan.currency } } }],
      payment_preferences: { auto_bill_outstanding: true, setup_fee_failure_action: "CANCEL", payment_failure_threshold: 3 }
    }, { "PayPal-Request-Id": "plan-" + key + "-" + c.cfg.paypalMode + "-" + (await getSetting(c, "created_at", "0")), Prefer: "return=representation" });
    await setSetting(c, "paypal_plan_" + key, p.id); out.created.push("Tarif " + plan.label);
  }
  if (!(await webhookId(c))) {
    if (!c.cfg.appOrigin) fail(400, "not_configured", "APP_ORIGIN fehlt – ohne Adresse kann kein Webhook angelegt werden.");
    const url = c.cfg.appOrigin + "/api/paypal/webhook";
    let w;
    try { w = await paypal(c, "POST", "/v1/notifications/webhooks", { url, event_types: ALL_EVENTS.map((name) => ({ name })) }); }
    catch (e) {
      if (e instanceof PaypalError && e.issue === "WEBHOOK_URL_ALREADY_EXISTS") {
        const l = await paypal(c, "GET", "/v1/notifications/webhooks");
        w = ((l && l.webhooks) || []).find((x) => x.url === url);
      } else throw e;
    }
    if (!w || !w.id) fail(502, "paypal_error", "Der Webhook konnte nicht angelegt werden.");
    await setSetting(c, "paypal_webhook_id", w.id); out.created.push("Webhook");
  }
  await audit(c, "admin", "paypal.setup", { actor: admin.id, detail: out });
  return json({ ok: true, status: await paypalStatus(c), created: out.created });
}

// ===== 07_codes.js =====
/* ---------------------------------------------------------------- Aktivierungscodes und Lizenzen (Code-Verwaltung und Lizenz-Verwaltung sind getrennt) */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";        // 32 Zeichen ohne I, O, 0, 1 → 12 Zeichen = 60 Bit
const CODE_TYPES = {
  LIFETIME: { label: "LIFETIME PRO", days: null },
  ONE_YEAR: { label: "ONE YEAR PRO", days: 365 },
  THIRTY_DAYS: { label: "30 DAYS PRO", days: 30 },
  FRIEND: { label: "FRIEND LICENSE", days: null },
  BETA: { label: "BETA TESTER", days: 90 }                     // Dauer beim Erzeugen frei einstellbar
};
function newCodePlain() {
  const b = randBytes(12);                                      // kryptografischer Zufall; 256 / 32 = 8 → kein Verteilungsfehler
  let s = "";
  for (let i = 0; i < 12; i++) s += CODE_ALPHABET[b[i] & 31];
  return "PRO-" + s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8, 12);
}
function canonicalCode(raw) {
  const s = String(raw == null ? "" : raw).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.length !== 15 || s.slice(0, 3) !== "PRO") return null;
  const body = s.slice(3);
  for (const ch of body) if (CODE_ALPHABET.indexOf(ch) < 0) return null;
  return "PRO-" + body.slice(0, 4) + "-" + body.slice(4, 8) + "-" + body.slice(8, 12);
}
async function codeHash(c, canon) { return hmacHex(pepper(c), "code:" + canon); }
function codeHint(canon) { return canon.slice(0, 8) + "-••••-••" + canon.slice(-2); }       // PRO-7KX9-••••-••ZT
async function peekLimit(c, name, key, limit, windowMs) {
  const bucket = Math.floor(Date.now() / windowMs);
  const r = await first(c, "SELECT count FROM rate_limits WHERE k=?", name + ":" + key + ":" + bucket);
  if (r && Number(r.count) >= limit) fail(429, "rate_limited", "Zu viele falsche Codes. Bitte warte eine Weile und versuche es dann erneut.");
}

/* ---- Codes erzeugen (Klartext wird genau EINMAL zurückgegeben, gespeichert wird nur der Hash) */
async function createCodes(c, admin, o) {
  const type = String(o.type || "");
  const def = CODE_TYPES[type];
  if (!def) fail(400, "bad_type", "Unbekannter Code-Typ.");
  const count = o.count === undefined || o.count === null || o.count === "" ? 1 : Math.floor(Number(o.count));
  if (!(count >= 1 && count <= 500)) fail(400, "bad_count", "Die Anzahl muss zwischen 1 und 500 liegen.");
  let days = def.days;
  if (type === "BETA") {
    if (o.permanent === true) days = null;
    else { days = Math.floor(Number(o.days || def.days)); if (!(days >= 1 && days <= 3650)) fail(400, "bad_days", "Die Dauer muss zwischen 1 und 3650 Tagen liegen."); }
  }
  const maxUses = o.maxUses === undefined || o.maxUses === null || o.maxUses === "" ? 1 : Math.floor(Number(o.maxUses));
  if (!(maxUses >= 1 && maxUses <= 1000)) fail(400, "bad_uses", "Die Zahl der Einlösungen muss zwischen 1 und 1000 liegen.");
  if (maxUses > 1 && count > 1) fail(400, "bad_uses", "Mehrfach nutzbare Codes bitte einzeln erzeugen.");
  let expiresAt = null;
  if (o.expiresAt != null && o.expiresAt !== "") { expiresAt = Number(o.expiresAt); if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) fail(400, "bad_expiry", "Das Ablaufdatum muss in der Zukunft liegen."); }
  const note = cleanName(o.note).slice(0, 80);
  const now = Date.now(), batchId = randHex(6), isTest = o.isTest ? 1 : 0;
  const rows = [], plains = [];
  for (let i = 0; i < count; i++) {
    const plain = newCodePlain();
    plains.push(plain);
    rows.push({ id: randHex(12), h: await codeHash(c, plain), hint: codeHint(plain) });
  }
  const payload = JSON.stringify(rows);
  const r = await run(c, "INSERT INTO codes(id,code_hash,hint,type,duration_days,max_uses,uses,created_at,created_by,expires_at,note,batch,is_test) " +
    "SELECT json_extract(value,'$.id'), json_extract(value,'$.h'), json_extract(value,'$.hint'), ?,?,?,0,?,?,?,?,?,? FROM json_each(?)",
    type, days, maxUses, now, admin ? admin.id : null, expiresAt, note || null, batchId, isTest, payload);
  if (changes(r) !== count) fail(500, "code_collision", "Beim Erzeugen ist ein Fehler aufgetreten. Bitte erneut versuchen.");
  await audit(c, isTest ? "testlab" : "admin", "codes.created", { actor: admin ? admin.id : null, detail: { type, count, batch: batchId, days } });
  return { batch: batchId, type, label: def.label, days, maxUses, expiresAt, codes: plains };
}
function codeRowOut(r, redeemers) {
  const now = Date.now();
  return {
    id: r.id, hint: r.hint, type: r.type, label: (CODE_TYPES[r.type] || {}).label || r.type, days: r.duration_days, maxUses: r.max_uses, uses: r.uses,
    createdAt: r.created_at, expiresAt: r.expires_at, revokedAt: r.revoked_at, note: r.note || "", batch: r.batch, isTest: !!r.is_test,
    status: r.revoked_at ? "revoked" : (r.expires_at && r.expires_at < now ? "expired" : (r.uses >= r.max_uses ? "used" : (r.uses > 0 ? "partly" : "unused"))),
    redeemedBy: redeemers || []
  };
}
async function listCodes(c, q) {
  q = q || {};
  const where = [], args = [];
  if (q.isTest !== undefined) { where.push("c.is_test=?"); args.push(q.isTest ? 1 : 0); }
  if (q.type && CODE_TYPES[q.type]) { where.push("c.type=?"); args.push(q.type); }
  if (q.batch) { where.push("c.batch=?"); args.push(String(q.batch).slice(0, 20)); }
  const now = Date.now();
  if (q.status === "unused") where.push("c.revoked_at IS NULL AND c.uses=0 AND (c.expires_at IS NULL OR c.expires_at>" + now + ")");
  else if (q.status === "used") where.push("c.uses>0");
  else if (q.status === "revoked") where.push("c.revoked_at IS NOT NULL");
  else if (q.status === "expired") where.push("c.revoked_at IS NULL AND c.expires_at IS NOT NULL AND c.expires_at<" + now);
  if (q.q) {
    const like = "%" + String(q.q).replace(/[%_\\]/g, "").slice(0, 60) + "%";
    where.push("(c.hint LIKE ? OR c.note LIKE ? OR EXISTS (SELECT 1 FROM code_redemptions r JOIN users u ON u.id=r.user_id WHERE r.code_id=c.id AND (u.email LIKE ? OR u.name LIKE ?)))");
    args.push(like, like, like, like);
  }
  const limit = Math.max(1, Math.min(5000, Math.floor(Number(q.limit || 100))));
  const offset = Math.max(0, Math.floor(Number(q.offset || 0)));
  const sqlWhere = where.length ? " WHERE " + where.join(" AND ") : "";
  const total = (await first(c, "SELECT COUNT(*) AS n FROM codes c" + sqlWhere, ...args)).n;
  const rows = await all(c, "SELECT c.* FROM codes c" + sqlWhere + " ORDER BY c.created_at DESC, c.id DESC LIMIT ? OFFSET ?", ...args, limit, offset);
  const ids = rows.map((r) => r.id);
  const by = {};
  if (ids.length) {
    const reds = await all(c, "SELECT r.code_id, r.user_id, r.redeemed_at, r.license_id, u.email, u.name, l.revoked_at AS lic_revoked, l.ends_at AS lic_ends FROM code_redemptions r " +
      "JOIN users u ON u.id=r.user_id LEFT JOIN licenses l ON l.id=r.license_id WHERE r.code_id IN (SELECT value FROM json_each(?)) ORDER BY r.redeemed_at", JSON.stringify(ids));
    reds.forEach((x) => { (by[x.code_id] = by[x.code_id] || []).push({ userId: x.user_id, email: x.email, name: x.name || "", at: x.redeemed_at, licenseId: x.license_id, licenseRevoked: !!x.lic_revoked }); });
  }
  return { total, codes: rows.map((r) => codeRowOut(r, by[r.id])) };
}
async function revokeCodes(c, admin, ids, opts) {
  opts = opts || {};
  ids = (Array.isArray(ids) ? ids : []).filter((x) => typeof x === "string").slice(0, 500);
  if (!ids.length) fail(400, "bad_request", "Keine Codes ausgewählt.");
  const now = Date.now(), js = JSON.stringify(ids);
  const st = [stmt(c, "UPDATE codes SET revoked_at=? WHERE revoked_at IS NULL AND id IN (SELECT value FROM json_each(?))", now, js)];
  if (opts.revokeLicenses) st.push(stmt(c, "UPDATE licenses SET revoked_at=?, revoke_reason='Code widerrufen' WHERE revoked_at IS NULL AND id IN (SELECT license_id FROM code_redemptions WHERE code_id IN (SELECT value FROM json_each(?)))", now, js));
  const r = await batch(c, st);
  await audit(c, "admin", "codes.revoked", { actor: admin.id, detail: { count: changes(r[0]), licenses: !!opts.revokeLicenses } });
  return changes(r[0]);
}
async function deleteCodes(c, admin, ids) {
  ids = (Array.isArray(ids) ? ids : []).filter((x) => typeof x === "string").slice(0, 500);
  if (!ids.length) fail(400, "bad_request", "Keine Codes ausgewählt.");
  const js = JSON.stringify(ids);
  // Lizenzen haben KEINE Verbindung zum Code: Sie bleiben unverändert bestehen. Nur der Verweis im Einlöse-Protokoll wird gelöst.
  const r = await batch(c, [
    stmt(c, "UPDATE code_redemptions SET code_id=NULL WHERE code_id IN (SELECT value FROM json_each(?))", js),
    stmt(c, "DELETE FROM codes WHERE id IN (SELECT value FROM json_each(?))", js)
  ]);
  await audit(c, "admin", "codes.deleted", { actor: admin.id, detail: { count: changes(r[1]) } });
  return changes(r[1]);
}

/* ---- Code einlösen */
async function redeemCode(c, user, raw) {
  await rateLimit(c, "code:ip", await ipKey(c), 30, 15 * MIN);
  await rateLimit(c, "code:user", user.id, 15, 15 * MIN);
  await peekLimit(c, "codefail:user", user.id, 8, HOUR);
  await peekLimit(c, "codefail:ip", await ipKey(c), 30, HOUR);
  const badCode = async (code, msg) => {
    await rateLimit(c, "codefail:user", user.id, 8, HOUR).catch(() => {});
    await rateLimit(c, "codefail:ip", await ipKey(c), 30, HOUR).catch(() => {});
    fail(code, "bad_code", msg);
  };
  const canon = canonicalCode(raw);
  if (!canon) return badCode(400, "Dieser Code ist ungültig. Bitte prüfe die Schreibweise (Beispiel: PRO-7KX9-MP42-Q8ZT).");
  const code = await first(c, "SELECT * FROM codes WHERE code_hash=?", await codeHash(c, canon));
  if (!code) return badCode(400, "Dieser Code ist ungültig oder existiert nicht.");
  const real = Date.now();
  if (code.revoked_at) fail(400, "code_revoked", "Dieser Code wurde zurückgezogen.");
  if (code.expires_at && code.expires_at < real) fail(400, "code_expired", "Dieser Code ist abgelaufen.");
  if (code.uses >= code.max_uses) fail(409, "code_used", "Dieser Code wurde bereits eingelöst.");
  if (await first(c, "SELECT 1 AS x FROM code_redemptions WHERE code_id=? AND user_id=?", code.id, user.id)) fail(409, "code_mine", "Du hast diesen Code bereits eingelöst.");
  const now = userClock(c, user);
  const lics = await all(c, "SELECT * FROM licenses WHERE user_id=? AND revoked_at IS NULL", user.id);
  if (lics.some((l) => l.ends_at == null && l.starts_at <= now)) fail(409, "already_permanent", "Du hast bereits eine dauerhafte Lizenz. Der Code bleibt unverbraucht.");
  let endsAt = null;
  if (code.duration_days != null) {
    const base = Math.max(now, ...lics.filter((l) => l.ends_at != null && l.ends_at > now).map((l) => l.ends_at));    // weitere Zeit-Codes hängen sich hinten an
    endsAt = base + code.duration_days * DAY;
  }
  const redId = randHex(12), licId = randHex(12);
  let res;
  try {
    res = await batch(c, [
      stmt(c, "INSERT INTO code_redemptions(id,code_id,code_hint,code_type,user_id,redeemed_at,license_id) " +
        "SELECT ?,id,hint,type,?,?,? FROM codes WHERE id=? AND revoked_at IS NULL AND uses<max_uses AND (expires_at IS NULL OR expires_at>?)", redId, user.id, now, licId, code.id, real),
      stmt(c, "INSERT INTO licenses(id,user_id,type,source,starts_at,ends_at,created_at,created_by,note,code_hint,is_test) " +
        "SELECT ?,?,?,'code',?,?,?,NULL,NULL,?,? WHERE EXISTS (SELECT 1 FROM code_redemptions WHERE id=?)", licId, user.id, code.type, now, endsAt, now, code.hint, user.is_test ? 1 : 0, redId),
      stmt(c, "UPDATE codes SET uses=uses+1 WHERE id=? AND EXISTS (SELECT 1 FROM code_redemptions WHERE id=?)", code.id, redId)
    ]);
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String(e && e.message))) fail(409, "code_mine", "Du hast diesen Code bereits eingelöst.");
    throw e;
  }
  if (!changes(res[0])) fail(409, "code_used", "Dieser Code wurde gerade eben schon verwendet oder zurückgezogen.");
  await audit(c, user.is_test ? "testlab" : "user", "code.redeemed", { actor: user.id, target: user.id, targetType: "user", detail: { hint: code.hint, type: code.type } });
  return { type: code.type, label: (CODE_TYPES[code.type] || {}).label || code.type, endsAt };
}
async function hRedeem(c) {
  const u = await requireUser(c);
  const b = await readJson(c.request);
  const r = await redeemCode(c, u, b.code);
  const out = await mePayload(c, await first(c, "SELECT * FROM users WHERE id=?", u.id));
  out.redeemed = r;
  return json(out);
}

/* ---- Lizenzverwaltung (unabhängig von Codes) */
async function grantLicense(c, admin, userId, o) {
  const user = await first(c, "SELECT * FROM users WHERE id=?", userId);
  if (!user) fail(404, "not_found", "Nutzer nicht gefunden.");
  const type = String(o.type || "ADMIN");
  let days = null;
  if (o.days != null && o.days !== "" && o.permanent !== true) { days = Math.floor(Number(o.days)); if (!(days >= 1 && days <= 36500)) fail(400, "bad_days", "Die Dauer muss zwischen 1 und 36500 Tagen liegen."); }
  const now = userClock(c, user);
  const id = randHex(12);
  await run(c, "INSERT INTO licenses(id,user_id,type,source,starts_at,ends_at,created_at,created_by,note,code_hint,is_test) VALUES(?,?,?,'admin',?,?,?,?,?,NULL,?)",
    id, userId, type.slice(0, 20), now, days == null ? null : now + days * DAY, now, admin ? admin.id : null, cleanName(o.note).slice(0, 80) || null, user.is_test ? 1 : 0);
  await audit(c, user.is_test ? "testlab" : "admin", "license.granted", { actor: admin ? admin.id : null, target: userId, targetType: "user", detail: { type, days } });
  return id;
}
async function revokeLicense(c, admin, licenseId, reason) {
  const r = await run(c, "UPDATE licenses SET revoked_at=?, revoke_reason=? WHERE id=? AND revoked_at IS NULL", Date.now(), cleanName(reason).slice(0, 80) || "Vom Admin widerrufen", licenseId);
  if (!changes(r)) fail(404, "not_found", "Lizenz nicht gefunden oder schon widerrufen.");
  const row = await first(c, "SELECT user_id FROM licenses WHERE id=?", licenseId);
  await audit(c, "admin", "license.revoked", { actor: admin ? admin.id : null, target: row && row.user_id, targetType: "user", detail: { license: licenseId } });
}

// ===== 08_admin.js =====
/* ---------------------------------------------------------------- Admin-Bereich (jede Anfrage wird serverseitig auf Rolle + Zwei-Faktor geprüft). Keine Arbeitszeitdaten! */
function dayKey(ms) { return new Date(ms).toISOString().slice(0, 10); }
const SQL_SUB_ACTIVE = "EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id=u.id AND s.access_until>@now)";
const SQL_LIC_ACTIVE = "EXISTS (SELECT 1 FROM licenses l WHERE l.user_id=u.id AND l.revoked_at IS NULL AND l.starts_at<=@now AND (l.ends_at IS NULL OR l.ends_at>@now))";
function nowSql(s, now) { return s.split("@now").join(String(Number(now))); }

async function hAdminOverview(c) {
  await requireAdmin(c);
  const now = Date.now(), d30 = now - 30 * DAY;
  const n = async (sql, ...a) => Number((await first(c, sql, ...a)).n);
  const real = "u.is_test=0";
  const out = {
    now,
    users: {
      total: await n("SELECT COUNT(*) n FROM users u WHERE " + real),
      verified: await n("SELECT COUNT(*) n FROM users u WHERE " + real + " AND u.email_verified_at IS NOT NULL"),
      pending: await n("SELECT COUNT(*) n FROM users u WHERE " + real + " AND u.status='pending'"),
      disabled: await n("SELECT COUNT(*) n FROM users u WHERE " + real + " AND u.status='disabled'"),
      last7: await n("SELECT COUNT(*) n FROM users u WHERE " + real + " AND u.created_at>?", now - 7 * DAY),
      last30: await n("SELECT COUNT(*) n FROM users u WHERE " + real + " AND u.created_at>?", d30)
    },
    trial: {
      active: await n("SELECT COUNT(*) n FROM users u WHERE " + real + " AND u.trial_ends_at>?", now),
      expired: await n("SELECT COUNT(*) n FROM users u WHERE " + real + " AND u.trial_ends_at<=?", now),
      denied: await n("SELECT COUNT(*) n FROM users u WHERE " + real + " AND u.trial_denied=1")
    },
    pro: {
      total: await n(nowSql("SELECT COUNT(*) n FROM users u WHERE " + real + " AND (u.trial_ends_at>@now OR " + SQL_SUB_ACTIVE + " OR " + SQL_LIC_ACTIVE + ")", now)),
      byLicense: await n(nowSql("SELECT COUNT(*) n FROM users u WHERE " + real + " AND " + SQL_LIC_ACTIVE, now)),
      bySubscription: await n(nowSql("SELECT COUNT(*) n FROM users u WHERE " + real + " AND " + SQL_SUB_ACTIVE, now)),
      activeSubscriptions: await n("SELECT COUNT(*) n FROM subscriptions WHERE is_test=0 AND status IN ('active','payment_failed','suspended') AND access_until>?", now),
      monthly: await n("SELECT COUNT(*) n FROM subscriptions WHERE is_test=0 AND plan='monthly' AND status IN ('active','payment_failed','suspended') AND access_until>?", now),
      yearly: await n("SELECT COUNT(*) n FROM subscriptions WHERE is_test=0 AND plan='yearly' AND status IN ('active','payment_failed','suspended') AND access_until>?", now)
    },
    billing: {
      cancellations30: await n("SELECT COUNT(*) n FROM subscriptions WHERE is_test=0 AND cancelled_at>?", d30),
      paymentFailedNow: await n("SELECT COUNT(*) n FROM subscriptions WHERE is_test=0 AND status IN ('payment_failed','suspended')"),
      paymentFailures30: await n("SELECT COUNT(*) n FROM subscriptions WHERE is_test=0 AND last_failed_at>?", d30),
      refunds30: await n("SELECT COUNT(*) n FROM payments WHERE is_test=0 AND status IN ('refunded','reversed') AND paid_at>?", d30)
    },
    codes: {
      total: await n("SELECT COUNT(*) n FROM codes WHERE is_test=0"),
      unused: await n("SELECT COUNT(*) n FROM codes WHERE is_test=0 AND revoked_at IS NULL AND uses=0"),
      used: await n("SELECT COUNT(*) n FROM codes WHERE is_test=0 AND uses>0"),
      revoked: await n("SELECT COUNT(*) n FROM codes WHERE is_test=0 AND revoked_at IS NOT NULL")
    },
    dropbox: {
      connected: await n("SELECT COUNT(*) n FROM users u WHERE " + real + " AND u.dropbox_connected=1"),
      active7: await n("SELECT COUNT(*) n FROM users u WHERE " + real + " AND u.dropbox_connected=1 AND u.dropbox_last_seen>?", now - 7 * DAY)
    },
    registrations: (await all(c, "SELECT strftime('%Y-%m-%d', created_at/1000, 'unixepoch') d, COUNT(*) n FROM users WHERE is_test=0 AND created_at>? GROUP BY d ORDER BY d", d30)).map((r) => ({ day: r.d, n: Number(r.n) })),
    revenue: (await all(c, "SELECT strftime('%Y-%m', paid_at/1000, 'unixepoch') m, currency, SUM(amount_cents) cents, COUNT(*) n FROM payments WHERE status='completed' AND is_test=0 AND mode=? GROUP BY m, currency ORDER BY m DESC LIMIT 12", c.cfg.paypalMode)).map((r) => ({ month: r.m, currency: r.currency, cents: Number(r.cents), payments: Number(r.n) })),
    revenueNote: "Summe der von PayPal bestätigten Zahlungen (brutto, vor PayPal-Gebühren); Rückzahlungen sind nicht enthalten.",
    mode: c.cfg.paypalMode
  };
  return json({ ok: true, overview: out });
}
async function hAdminStatus(c) {
  await requireAdmin(c);
  let dbOk = false, schema = null;
  try { await first(c, "SELECT 1 AS x"); dbOk = true; schema = await getSetting(c, "schema_version"); } catch (e) { dbOk = false; }
  const pp = await paypalStatus(c);
  const day = Date.now() - DAY;
  const wh = await all(c, "SELECT status, COUNT(*) n FROM webhook_events WHERE received_at>? GROUP BY status", day);
  const lastWh = await first(c, "SELECT MAX(received_at) t FROM webhook_events");
  const warnings = [];
  if (!c.env.PEPPER) warnings.push("Geheimnis PEPPER fehlt.");
  if (!c.env.TICKET_JWK) warnings.push("Geheimnis TICKET_JWK fehlt.");
  if (c.cfg.isProduction && c.cfg.emailMode !== "resend") warnings.push("E-Mail-Versand ist nicht eingerichtet (EMAIL_MODE=resend).");
  if (c.cfg.isProduction && !c.cfg.appOrigin) warnings.push("APP_ORIGIN fehlt.");
  if (!pp.ready) warnings.push("PayPal ist noch nicht vollständig eingerichtet (" + (!pp.keys ? "Zugangsdaten" : !pp.planMonthly || !pp.planYearly ? "Tarife" : "Webhook") + ").");
  if (c.cfg.isProduction && !c.env.TURNSTILE_SECRET) warnings.push("Roboter-Schutz (Turnstile) ist nicht aktiv – empfohlen.");
  if (!c.cfg.requireAdmin2fa) warnings.push("Zwei-Faktor für Admins ist abgeschaltet.");
  if (c.cfg.pbkdf2Iter < 100000) warnings.push("PBKDF2_ITER ist kleiner als 100000 (nur für Tests gedacht).");
  return json({ ok: true, status: {
    server: SERVER_VERSION, environment: c.cfg.environment, dbEnvironment: c.dbEnvironment, db: dbOk, schema: Number(schema) || null, time: Date.now(),
    paypal: pp, email: { mode: c.cfg.emailMode, from: !!c.env.EMAIL_FROM }, turnstile: !!c.env.TURNSTILE_SECRET, ai: KI.providerOf(c.env),
    secrets: { pepper: !!c.env.PEPPER, ticketKey: !!c.env.TICKET_JWK, resend: !!c.env.RESEND_API_KEY, paypal: !!(c.env.PAYPAL_CLIENT_ID && c.env.PAYPAL_CLIENT_SECRET) },
    webhooks24h: wh.reduce((o, r) => { o[r.status] = Number(r.n); return o; }, {}), lastWebhookAt: lastWh && lastWh.t ? Number(lastWh.t) : null,
    testLab: testLabAllowed(c), warnings
  } });
}

/* ---- Nutzer */
function adminUserOut(u, ent) {
  const sub = ent.subscription;
  const dbx = u.dropbox_connected ? (u.dropbox_last_seen && Date.now() - u.dropbox_last_seen < 7 * DAY ? "active" : "idle") : "none";
  return {
    id: u.id, email: u.email, name: u.name || "", role: u.role, status: u.status, createdAt: u.created_at, lastLoginAt: u.last_login_at || null, verifiedAt: u.email_verified_at || null,
    totpEnabled: !!u.totp_enabled, isTest: !!u.is_test,
    trial: { state: ent.trial.state, startedAt: ent.trial.startedAt, endsAt: ent.trial.endsAt, remainingMs: ent.trial.remainingMs },
    plan: ent.pro ? "PRO" : "FREE", proSource: ent.source, proUntil: ent.until, permanent: ent.permanent,
    paypal: sub ? { status: sub.status, plan: sub.plan, paidUntil: sub.paidUntil, failures: sub.failures } : null,
    dropbox: { state: dbx, connected: !!u.dropbox_connected, since: u.dropbox_since || null, lastSeen: u.dropbox_last_seen || null, sharedId: u.dropbox_ref || null },
    codes: u.reds_hints ? String(u.reds_hints).split(",") : []
  };
}
async function entitlementsFor(c, users) {
  const ids = JSON.stringify(users.map((u) => u.id));
  const subs = ids === "[]" ? [] : await all(c, "SELECT * FROM subscriptions WHERE user_id IN (SELECT value FROM json_each(?)) ORDER BY created_at DESC, id DESC", ids);
  const lics = ids === "[]" ? [] : await all(c, "SELECT * FROM licenses WHERE user_id IN (SELECT value FROM json_each(?))", ids);
  const sBy = {}, lBy = {};
  subs.forEach((s) => { (sBy[s.user_id] = sBy[s.user_id] || []).push(s); });
  lics.forEach((l) => { (lBy[l.user_id] = lBy[l.user_id] || []).push(l); });
  return users.map((u) => computeEntitlement(u, sBy[u.id] || [], lBy[u.id] || [], userClock(c, u)));
}
async function hAdminUsers(c) {
  await requireAdmin(c);
  const q = Object.fromEntries(c.url.searchParams);
  const now = Date.now(), where = [], args = [];
  if (q.test === "1") where.push("u.is_test=1"); else if (q.test !== "all") where.push("u.is_test=0");
  if (q.q) {
    const like = "%" + String(q.q).replace(/[%_\\]/g, "").slice(0, 80) + "%";
    where.push("(u.email LIKE ? OR u.name LIKE ? OR u.id LIKE ? OR EXISTS (SELECT 1 FROM code_redemptions r WHERE r.user_id=u.id AND r.code_hint LIKE ?))");
    args.push(like, like, like, like);
  }
  const F = {
    pending: "u.status='pending'", active: "u.status='active'", disabled: "u.status='disabled'", admin: "u.role='admin'",
    trial: "u.trial_ends_at>@now", trial_expired: "u.trial_ends_at<=@now AND NOT " + SQL_SUB_ACTIVE + " AND NOT " + SQL_LIC_ACTIVE,
    pro: "(" + SQL_SUB_ACTIVE + " OR " + SQL_LIC_ACTIVE + ")", free: "NOT (COALESCE(u.trial_ends_at,0)>@now OR " + SQL_SUB_ACTIVE + " OR " + SQL_LIC_ACTIVE + ")",
    subscribed: "EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id=u.id AND s.status='active' AND s.access_until>@now)",
    payment_failed: "EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id=u.id AND s.status IN ('payment_failed','suspended'))",
    cancelled: "EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id=u.id AND s.status='cancelled')",
    dropbox: "u.dropbox_connected=1", nodropbox: "u.dropbox_connected=0", hascode: "EXISTS (SELECT 1 FROM code_redemptions r WHERE r.user_id=u.id)"
  };
  if (q.filter && F[q.filter]) where.push(nowSql(F[q.filter], now));
  const limit = Math.max(1, Math.min(200, Math.floor(Number(q.limit || 50)))), offset = Math.max(0, Math.floor(Number(q.offset || 0)));
  const sw = where.length ? " WHERE " + where.join(" AND ") : "";
  const order = { last_login: "u.last_login_at DESC", created: "u.created_at DESC", email: "u.email ASC", trial_end: "u.trial_ends_at ASC" }[q.sort] || "u.created_at DESC";
  const total = Number((await first(c, "SELECT COUNT(*) n FROM users u" + sw, ...args)).n);
  const rows = await all(c, "SELECT u.*, (SELECT GROUP_CONCAT(r.code_hint) FROM code_redemptions r WHERE r.user_id=u.id) AS reds_hints FROM users u" + sw + " ORDER BY " + order + ", u.id LIMIT ? OFFSET ?", ...args, limit, offset);
  const ents = await entitlementsFor(c, rows);
  return json({ ok: true, total, users: rows.map((u, i) => adminUserOut(u, ents[i])) });
}
async function hAdminUser(c) {
  await requireAdmin(c);
  const id = String(c.url.searchParams.get("id") || "");
  const u = await first(c, "SELECT * FROM users WHERE id=?", id);
  if (!u) fail(404, "not_found", "Nutzer nicht gefunden.");
  const ent = await loadEntitlement(c, u);
  const out = adminUserOut(u, ent);
  out.licenses = ent.licenses;
  out.subscriptions = (await all(c, "SELECT id,plan,status,paypal_status,mode,created_at,activated_at,paid_until,access_until,cancelled_at,last_payment_at,failures FROM subscriptions WHERE user_id=? ORDER BY created_at DESC", id)).map((s) => ({ id: s.id, plan: s.plan, status: s.status, paypalStatus: s.paypal_status, mode: s.mode, createdAt: s.created_at, paidUntil: s.paid_until, accessUntil: s.access_until, cancelledAt: s.cancelled_at, lastPaymentAt: s.last_payment_at, failures: s.failures }));
  out.payments = (await all(c, "SELECT id,amount_cents,currency,status,paid_at,mode FROM payments WHERE user_id=? ORDER BY paid_at DESC LIMIT 50", id)).map((p) => ({ id: p.id, cents: p.amount_cents, currency: p.currency, status: p.status, paidAt: p.paid_at, mode: p.mode }));
  out.redemptions = (await all(c, "SELECT code_hint,code_type,redeemed_at,license_id FROM code_redemptions WHERE user_id=? ORDER BY redeemed_at DESC", id)).map((r) => ({ hint: r.code_hint, type: r.code_type, at: r.redeemed_at, licenseId: r.license_id }));
  out.sessions = Number((await first(c, "SELECT COUNT(*) n FROM sessions WHERE user_id=? AND expires_at>?", id, Date.now())).n);
  out.audit = (await all(c, "SELECT at,actor_kind,action,detail FROM audit_log WHERE target_id=? OR actor_id=? ORDER BY at DESC, id DESC LIMIT 40", id, id)).map((a) => ({ at: a.at, kind: a.actor_kind, action: a.action, detail: a.detail }));
  return json({ ok: true, user: out });
}
async function hAdminUserAction(c) {
  const admin = await requireAdmin(c);
  const b = await readJson(c.request);
  const u = await first(c, "SELECT * FROM users WHERE id=?", String(b.userId || ""));
  if (!u) fail(404, "not_found", "Nutzer nicht gefunden.");
  const act = String(b.action || "");
  const self = u.id === admin.id;
  if (u.role === "admin" && !self && ["disable", "delete", "revoke_sessions"].indexOf(act) >= 0) fail(403, "forbidden", "Andere Admins können hier nicht verändert werden.");
  await rateLimit(c, "adminact:user", admin.id, 120, HOUR);
  switch (act) {
    case "disable":
      if (self) fail(400, "bad_request", "Du kannst dich nicht selbst sperren.");
      await batch(c, [stmt(c, "UPDATE users SET status='disabled' WHERE id=? AND status='active'", u.id), stmt(c, "DELETE FROM sessions WHERE user_id=?", u.id)]);
      break;
    case "enable": await run(c, "UPDATE users SET status='active' WHERE id=? AND status='disabled' AND email_verified_at IS NOT NULL", u.id); break;
    case "revoke_sessions": await run(c, "DELETE FROM sessions WHERE user_id=?", u.id); break;
    case "verify": await activateUser(c, u); break;
    case "delete":
      if (self) fail(400, "bad_request", "Das eigene Konto bitte in den Kontoeinstellungen löschen.");
      await deleteUserData(c, u, admin.id); break;
    case "cancel_subscription": {
      const s = await first(c, "SELECT * FROM subscriptions WHERE user_id=? AND status IN ('active','payment_failed','suspended') ORDER BY created_at DESC LIMIT 1", u.id);
      if (!s) fail(404, "no_subscription", "Es gibt kein laufendes Abo.");
      await cancelSubscriptionRemote(c, s, "Vom Admin beendet", true);
      const now = Date.now();
      await run(c, "UPDATE subscriptions SET status='cancelled', cancelled_at=?, access_until=? WHERE id=?", now, accessFor("cancelled", s.paid_until, now, c.cfg), s.id);
      break;
    }
    case "grant_license": await grantLicense(c, admin, u.id, { type: b.type || "ADMIN", days: b.days, permanent: b.permanent === true, note: b.note }); break;
    default: fail(400, "bad_action", "Unbekannte Aktion.");
  }
  await audit(c, "admin", "user." + act, { actor: admin.id, target: act === "delete" ? null : u.id, targetType: "user" });
  return json({ ok: true });
}

/* ---- Codes und Lizenzen */
async function hAdminCodes(c) {
  await requireAdmin(c);
  const q = Object.fromEntries(c.url.searchParams);
  const r = await listCodes(c, { q: q.q, type: q.type, status: q.status, batch: q.batch, limit: q.limit, offset: q.offset, isTest: q.test === "1" ? 1 : 0 });
  return json({ ok: true, total: r.total, codes: r.codes, types: Object.keys(CODE_TYPES).map((k) => ({ id: k, label: CODE_TYPES[k].label, days: CODE_TYPES[k].days })) });
}
async function hAdminCodesCreate(c) {
  const admin = await requireAdmin(c);
  const b = await readJson(c.request);
  await rateLimit(c, "codecreate:user", admin.id, 30, HOUR);
  const r = await createCodes(c, admin, { type: b.type, count: b.count, note: b.note, days: b.days, permanent: b.permanent === true, maxUses: b.maxUses, expiresAt: b.expiresAt });
  return json(Object.assign({ ok: true }, r));
}
async function hAdminCodesRevoke(c) {
  const admin = await requireAdmin(c);
  const b = await readJson(c.request);
  return json({ ok: true, revoked: await revokeCodes(c, admin, b.ids, { revokeLicenses: b.revokeLicenses === true }) });
}
async function hAdminCodesDelete(c) {
  const admin = await requireAdmin(c);
  const b = await readJson(c.request);
  return json({ ok: true, deleted: await deleteCodes(c, admin, b.ids) });
}
async function hAdminLicenses(c) {
  await requireAdmin(c);
  const q = Object.fromEntries(c.url.searchParams);
  const now = Date.now(), where = ["l.is_test=" + (q.test === "1" ? 1 : 0)], args = [];
  if (q.status === "active") where.push(nowSql("l.revoked_at IS NULL AND l.starts_at<=@now AND (l.ends_at IS NULL OR l.ends_at>@now)", now));
  else if (q.status === "revoked") where.push("l.revoked_at IS NOT NULL");
  else if (q.status === "expired") where.push(nowSql("l.revoked_at IS NULL AND l.ends_at IS NOT NULL AND l.ends_at<=@now", now));
  if (q.q) { const like = "%" + String(q.q).replace(/[%_\\]/g, "").slice(0, 80) + "%"; where.push("(u.email LIKE ? OR u.name LIKE ? OR l.code_hint LIKE ? OR l.type LIKE ?)"); args.push(like, like, like, like); }
  const limit = Math.max(1, Math.min(500, Math.floor(Number(q.limit || 100)))), offset = Math.max(0, Math.floor(Number(q.offset || 0)));
  const sql = " FROM licenses l JOIN users u ON u.id=l.user_id WHERE " + where.join(" AND ");
  const total = Number((await first(c, "SELECT COUNT(*) n" + sql, ...args)).n);
  const rows = await all(c, "SELECT l.*, u.email, u.name" + sql + " ORDER BY l.created_at DESC, l.id DESC LIMIT ? OFFSET ?", ...args, limit, offset);
  return json({ ok: true, total, licenses: rows.map((l) => ({ id: l.id, userId: l.user_id, email: l.email, name: l.name || "", type: l.type, source: l.source, startsAt: l.starts_at, endsAt: l.ends_at, createdAt: l.created_at, revokedAt: l.revoked_at, reason: l.revoke_reason, note: l.note || "", codeHint: l.code_hint,
    active: !l.revoked_at && l.starts_at <= now && (l.ends_at == null || l.ends_at > now) })) });
}
async function hAdminLicenseGrant(c) {
  const admin = await requireAdmin(c);
  const b = await readJson(c.request);
  const id = await grantLicense(c, admin, String(b.userId || ""), { type: b.type || "ADMIN", days: b.days, permanent: b.permanent === true, note: b.note });
  return json({ ok: true, id });
}
async function hAdminLicenseRevoke(c) {
  const admin = await requireAdmin(c);
  const b = await readJson(c.request);
  await revokeLicense(c, admin, String(b.id || ""), b.reason);
  return json({ ok: true });
}
async function hAdminPayments(c) {
  await requireAdmin(c);
  const q = Object.fromEntries(c.url.searchParams);
  const limit = Math.max(1, Math.min(500, Math.floor(Number(q.limit || 100)))), offset = Math.max(0, Math.floor(Number(q.offset || 0)));
  const where = ["p.is_test=" + (q.test === "1" ? 1 : 0)], args = [];
  if (q.status) { where.push("p.status=?"); args.push(String(q.status).slice(0, 20)); }
  const total = Number((await first(c, "SELECT COUNT(*) n FROM payments p WHERE " + where.join(" AND "), ...args)).n);
  const rows = await all(c, "SELECT p.*, u.email FROM payments p LEFT JOIN users u ON u.id=p.user_id WHERE " + where.join(" AND ") + " ORDER BY p.paid_at DESC, p.id DESC LIMIT ? OFFSET ?", ...args, limit, offset);
  return json({ ok: true, total, payments: rows.map((p) => ({ id: p.id, subscriptionId: p.subscription_id, email: p.email || "(Konto gelöscht)", cents: p.amount_cents, currency: p.currency, status: p.status, paidAt: p.paid_at, mode: p.mode })) });
}
async function hAdminAudit(c) {
  await requireAdmin(c);
  const q = Object.fromEntries(c.url.searchParams);
  const limit = Math.max(1, Math.min(500, Math.floor(Number(q.limit || 100))));
  const where = [], args = [];
  if (q.q) { where.push("(action LIKE ? OR detail LIKE ?)"); const l = "%" + String(q.q).replace(/[%_\\]/g, "").slice(0, 60) + "%"; args.push(l, l); }
  if (q.kind) { where.push("actor_kind=?"); args.push(String(q.kind).slice(0, 20)); }
  const rows = await all(c, "SELECT a.*, u.email AS actor_email FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id" + (where.length ? " WHERE " + where.join(" AND ") : "") + " ORDER BY a.at DESC, a.id DESC LIMIT ?", ...args, limit);
  return json({ ok: true, entries: rows.map((a) => ({ id: a.id, at: a.at, kind: a.actor_kind, actor: a.actor_email || null, action: a.action, target: a.target_id, detail: a.detail })) });
}

// ===== 09_testlab.js =====
/* ---------------------------------------------------------------- TRIAL & SUBSCRIPTION TEST LAB
   Nur in den Umgebungen „staging“ und „test“ – in der Produktion ist alles hier gesperrt (Umgebungsvariable UND Datenbank-Kennung müssen passen).
   Es werden ausschließlich Testkonten (is_test=1) verändert; die simulierte Zeit wirkt nur auf diese Konten. Jede Aktion wird protokolliert. */
async function requireTestLab(c) {
  const admin = await requireAdmin(c);
  if (!testLabAllowed(c)) fail(403, "testlab_disabled", "Das Testlabor ist in dieser Umgebung gesperrt. Es gibt es nur in Staging/Test, nie in der Produktion.");
  return admin;
}
async function tlLog(c, admin, action, detail, target) { await audit(c, "testlab", "testlab." + action, { actor: admin.id, target: target || null, targetType: target ? "user" : null, detail }); }
async function tlUser(c, id) {
  const u = await first(c, "SELECT * FROM users WHERE id=?", String(id || ""));
  if (!u) fail(404, "not_found", "Testkonto nicht gefunden.");
  if (!u.is_test) fail(403, "not_test_user", "Das Testlabor darf nur Testkonten verändern.");
  return u;
}
function tlNow(c, u) { return userClock(c, u); }
function tlNum(v) { return (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) ? Number(v) : NaN; }      // null, "", true, [] … sind keine Zahlen

const TL_PRESETS = {
  new_trial: "Neu registriert, Testphase läuft (7 Tage)",
  trial_minutes: "Testphase mit wenigen Minuten Restzeit",
  trial_expired: "Testphase abgelaufen (FREE)",
  free: "FREE – Testphase nie bekommen (z. B. schon genutzt)",
  pro_license: "PRO per LIFETIME-Lizenz",
  pro_monthly: "PRO per Monats-Abo (simuliert, bezahlt)",
  pro_yearly: "PRO per Jahres-Abo (simuliert, bezahlt)",
  payment_failed: "Abo mit fehlgeschlagener Zahlung (Karenzzeit läuft)",
  cancelled_paid: "Abo gekündigt, bezahlter Zeitraum läuft noch"
};
const TL_LABELS = { new_trial: "Neu · Testphase läuft", trial_minutes: "Testphase fast vorbei", trial_expired: "Testphase abgelaufen", free: "FREE ohne Testphase", pro_license: "PRO per Lizenz", pro_monthly: "PRO Monatsabo", pro_yearly: "PRO Jahresabo", payment_failed: "Zahlung fehlgeschlagen", cancelled_paid: "Abo gekündigt (bezahlt)" };
async function tlCreateUser(c, admin, preset, o) {
  if (!TL_PRESETS[preset]) fail(400, "bad_preset", "Unbekannte Vorlage.");
  const id = randHex(16), now = Date.now(), simNow = now + (c.testOffset || 0);
  const label = cleanName(o.label) || TL_LABELS[preset];
  const email = "test-" + randHex(4) + "@testlab.invalid", password = "Test-" + randHex(6) + "-Pw1";
  const norm = normalizeEmail(email);
  const trialMs = c.cfg.trialMs;
  let start = null, end = null, denied = 0;
  if (preset === "new_trial") { start = simNow; end = simNow + trialMs; }
  else if (preset === "trial_minutes") { const m = Math.max(1, Math.min(10000, Math.floor(Number(o.minutes || 5)) || 5)); end = simNow + m * MIN; start = end - trialMs; }
  else if (preset === "trial_expired") { end = simNow - 1; start = end - trialMs; }
  else if (preset === "free") { denied = 1; }
  else { start = simNow - trialMs - DAY; end = simNow - DAY; }                       // Testphase schon genutzt
  const pwHash = await hashPassword(c, password);
  await batch(c, [
    stmt(c, "INSERT INTO users(id,email,email_norm,name,pw_hash,role,status,email_verified_at,created_at,trial_started_at,trial_ends_at,trial_denied,is_test,terms_accepted_at) VALUES(?,?,?,?,?,'user','active',?,?,?,?,?,1,?)",
      id, email, norm, label, pwHash, now, now, start, end, denied, now),
    stmt(c, "INSERT OR IGNORE INTO trial_ledger(email_hash,granted_at,is_test,first_user_id) VALUES(?,?,1,?)", await trialKey(c, norm), now, id)
  ]);
  const u = await first(c, "SELECT * FROM users WHERE id=?", id);
  if (preset === "pro_license") await grantLicense(c, admin, id, { type: "LIFETIME", permanent: true, note: "Testlabor" });
  if (preset === "pro_monthly" || preset === "pro_yearly") await tlSubscribe(c, u, preset === "pro_yearly" ? "yearly" : "monthly", ["start", "pay"]);
  if (preset === "payment_failed") await tlSubscribe(c, u, "monthly", ["start", "pay", "fail"]);
  if (preset === "cancelled_paid") await tlSubscribe(c, u, "monthly", ["start", "pay", "cancel"]);
  await tlLog(c, admin, "create_user", { preset, label }, id);
  return { id, email, password, label, preset };
}

/* ---- simulierte Abos (kein PayPal-Aufruf; Modus „simulated“, getrennt von Sandbox und Live) */
async function tlSubscribe(c, user, plan, steps) {
  let sub = await first(c, "SELECT * FROM subscriptions WHERE user_id=? AND status IN ('approval_pending','active','payment_failed','suspended') ORDER BY created_at DESC LIMIT 1", user.id);
  const now = tlNow(c, user);
  for (const step of steps) {
    if (step === "start") {
      if (sub) continue;
      const id = "SIM-" + randHex(6);
      await run(c, "INSERT INTO subscriptions(id,user_id,plan,status,paypal_status,mode,created_at,is_test) VALUES(?,?,?,'approval_pending','SIMULATED','simulated',?,1)", id, user.id, plan, now);
      sub = await first(c, "SELECT * FROM subscriptions WHERE id=?", id);
    } else if (step === "pay") {
      if (!sub) fail(409, "bad_state", "Erst ein Abo starten.");
      const cents = PLANS[sub.plan].cents;
      await recordPayment(c, sub, { id: "SIMPAY-" + randHex(6), cents, currency: "EUR", paidAt: now, eventId: null });
      sub = await first(c, "SELECT * FROM subscriptions WHERE id=?", sub.id);
    } else if (step === "fail") {
      if (!sub) fail(409, "bad_state", "Es gibt kein Abo.");
      await run(c, "UPDATE subscriptions SET status='payment_failed', failures=failures+1, last_failed_at=?, access_until=? WHERE id=?", now, accessFor("payment_failed", sub.paid_until, now, c.cfg), sub.id);
      sub = await first(c, "SELECT * FROM subscriptions WHERE id=?", sub.id);
    } else if (step === "cancel") {
      if (!sub) fail(409, "bad_state", "Es gibt kein Abo.");
      await run(c, "UPDATE subscriptions SET status='cancelled', cancelled_at=?, access_until=? WHERE id=?", now, accessFor("cancelled", sub.paid_until, now, c.cfg), sub.id);
      sub = null;
    } else if (step === "refund") {
      const pay = await first(c, "SELECT * FROM payments WHERE user_id=? AND status='completed' ORDER BY paid_at DESC LIMIT 1", user.id);
      if (!pay) fail(409, "bad_state", "Es gibt keine Zahlung zum Zurückerstatten.");
      await run(c, "UPDATE payments SET status='refunded' WHERE id=?", pay.id);
      await run(c, "UPDATE subscriptions SET status='refunded', paid_until=?, access_until=? WHERE id=?", now, now, pay.subscription_id);
      sub = null;
    } else if (step === "expire") {
      if (sub) { const end = Math.min(sub.paid_until || 0, now); await run(c, "UPDATE subscriptions SET status='expired', paid_until=?, access_until=? WHERE id=?", end, end, sub.id); }       // „jetzt ablaufen lassen“: bezahlter Zeitraum endet jetzt
      sub = null;
    }
  }
}
async function tlOffset(c, ms) {
  if (!Number.isFinite(ms) || Math.abs(ms) > 3650 * DAY) fail(400, "bad_offset", "Die Zeitverschiebung ist unplausibel (höchstens ±10 Jahre).");
  await setSetting(c, "test_offset_ms", String(Math.round(ms)));
  c.testOffset = Math.round(ms);
}
async function tlReset(c) {
  const users = await all(c, "SELECT * FROM users WHERE is_test=1");
  for (const u of users) await deleteUserData(c, u, null);
  await batch(c, [
    stmt(c, "DELETE FROM payments WHERE is_test=1"),
    stmt(c, "DELETE FROM code_redemptions WHERE code_id IN (SELECT id FROM codes WHERE is_test=1)"),
    stmt(c, "DELETE FROM codes WHERE is_test=1"),
    stmt(c, "DELETE FROM trial_ledger WHERE is_test=1"),
    stmt(c, "DELETE FROM email_outbox WHERE to_email LIKE '%@testlab.invalid'")
  ]);
  await tlOffset(c, 0);
  return users.length;
}

async function hTlState(c) {
  await requireTestLab(c);
  const now = Date.now();
  const rows = await all(c, "SELECT * FROM users WHERE is_test=1 ORDER BY created_at DESC LIMIT 100");
  const ents = await entitlementsFor(c, rows);
  const log = await all(c, "SELECT at,action,detail,target_id FROM audit_log WHERE actor_kind='testlab' ORDER BY at DESC, id DESC LIMIT 60");
  return json({ ok: true, allowed: true, environment: c.cfg.environment, realNow: now, offsetMs: c.testOffset || 0, simulatedNow: now + (c.testOffset || 0), presets: TL_PRESETS,
    users: rows.map((u, i) => Object.assign(adminUserOut(u, ents[i]), { simNowTrialLeftMs: ents[i].trial.remainingMs })),
    log: log.map((l) => ({ at: l.at, action: l.action, detail: l.detail, target: l.target_id })),
    codes: (await listCodes(c, { isTest: 1, limit: 50 })).codes });
}
async function hTlAction(c) {
  const admin = await requireTestLab(c);
  const b = await readJson(c.request);
  const act = String(b.action || "");
  await rateLimit(c, "testlab:user", admin.id, 300, HOUR);
  let out = {};
  switch (act) {
    case "create_user": out = await tlCreateUser(c, admin, String(b.preset || ""), b); break;
    case "set_trial_minutes": {
      const u = await tlUser(c, b.userId), m = Math.max(0, Math.min(100000, tlNum(b.minutes)));
      if (!Number.isFinite(m)) fail(400, "bad_request", "Minuten fehlen.");
      const end = tlNow(c, u) + Math.round(m * MIN);
      await run(c, "UPDATE users SET trial_ends_at=?, trial_started_at=COALESCE(trial_started_at,?), trial_denied=0 WHERE id=?", end, end - c.cfg.trialMs, u.id);
      await tlLog(c, admin, act, { minutes: m }, u.id); break;
    }
    case "expire_trial": {
      const u = await tlUser(c, b.userId);
      await run(c, "UPDATE users SET trial_ends_at=?, trial_started_at=COALESCE(trial_started_at,?) WHERE id=?", tlNow(c, u) - 1, tlNow(c, u) - c.cfg.trialMs, u.id);
      await tlLog(c, admin, act, {}, u.id); break;
    }
    case "advance_time": { await tlOffset(c, (c.testOffset || 0) + tlNum(b.ms)); await tlLog(c, admin, act, { ms: tlNum(b.ms), offset: c.testOffset }); break; }
    case "set_time_offset": { await tlOffset(c, tlNum(b.offsetMs)); await tlLog(c, admin, act, { offset: c.testOffset }); break; }
    case "reset_time": { await tlOffset(c, 0); await tlLog(c, admin, act, {}); break; }
    case "payment": {
      const u = await tlUser(c, b.userId);
      const step = String(b.step || "");
      const map = { subscribe: ["start"], pay: ["start", "pay"], renew: ["pay"], fail: ["fail"], cancel: ["cancel"], refund: ["refund"], expire: ["expire"] };
      if (!map[step]) fail(400, "bad_step", "Unbekannter Zahlungsschritt.");
      if (!PLANS[String(b.plan || "monthly")]) fail(400, "bad_plan", "Unbekannter Tarif.");
      await tlSubscribe(c, u, String(b.plan || "monthly"), map[step]);
      await tlLog(c, admin, act, { step, plan: b.plan || "monthly" }, u.id); break;
    }
    case "generate_code": {
      const r = await createCodes(c, admin, { type: b.type, count: Math.min(50, Number(b.count || 1)), days: b.days, permanent: b.permanent === true, note: "Testlabor", isTest: 1 });
      out = r; await tlLog(c, admin, act, { type: b.type, count: r.codes.length }); break;
    }
    case "redeem_code": {
      const u = await tlUser(c, b.userId);
      try { out = { redeemed: await redeemCode(c, u, b.code) }; }
      catch (e) { if (!(e instanceof HttpError)) throw e; out = { redeemError: { error: e.code, message: e.message } }; }
      await tlLog(c, admin, act, { ok: !!out.redeemed, error: out.redeemError && out.redeemError.error }, u.id); break;
    }
    case "revoke_code": { out = { revoked: await revokeCodes(c, admin, b.ids, { revokeLicenses: b.revokeLicenses === true }) }; await tlLog(c, admin, act, { ids: (b.ids || []).length }); break; }
    case "dropbox": {
      const u = await tlUser(c, b.userId), on = b.connected === true ? 1 : 0, now = Date.now();
      await run(c, "UPDATE users SET dropbox_connected=?, dropbox_since=CASE WHEN ?=1 THEN COALESCE(dropbox_since,?) ELSE NULL END, dropbox_last_seen=?, dropbox_ref=? WHERE id=?", on, on, now, on ? now : null, on && b.shared === true ? "dbid:test-" + randHex(4) : null, u.id);
      await tlLog(c, admin, act, { connected: !!on }, u.id); break;
    }
    case "reset_password": {
      const u = await tlUser(c, b.userId), pw = "Test-" + randHex(6) + "-Pw1";
      await batch(c, [stmt(c, "UPDATE users SET pw_hash=? WHERE id=?", await hashPassword(c, pw), u.id), stmt(c, "DELETE FROM sessions WHERE user_id=?", u.id)]);
      out = { email: u.email, password: pw }; await tlLog(c, admin, act, {}, u.id); break;
    }
    case "delete_user": { const u = await tlUser(c, b.userId); await deleteUserData(c, u, admin.id); await tlLog(c, admin, act, {}); break; }
    case "reset_all": { const n = await tlReset(c); out = { deleted: n }; await tlLog(c, admin, act, { users: n }); break; }
    default: fail(400, "bad_action", "Unbekannte Testlabor-Aktion.");
  }
  return json(Object.assign({ ok: true }, out));
}

// ===== 10_ai.js =====
/* ---------------------------------------------------------------- KI „Einfüllen“ als PRO-Funktion auf dem Server
   Der Auswertungs-Code stammt unverändert aus dem bestehenden KI-Worker (vendor/ki-worker.js) und wird vom Build hier eingesetzt.
   Neu ist nur die Zugangsprüfung: nur angemeldete Nutzer mit PRO (serverseitig geprüft) und mit Tageslimit. */
const KI = (function () {
var WORKER_VERSION = 3;
// Reihenfolge = Versuchsreihenfolge. Ist ein Modell abgeschaltet oder nicht verfügbar, wird automatisch das nächste probiert.
var DEFAULT_MODELS = ["gpt-6-luna", "gpt-6.1-terra", "gpt-4o-mini"];
// Gratis-Modelle von Cloudflare (Workers AI), die im kostenlosen Plan laufen. Reihenfolge = Versuchsreihenfolge.
var DEFAULT_CF_MODELS = ["@cf/google/gemma-4-26b-a4b-it", "@cf/zai-org/glm-4.7-flash", "@cf/nvidia/nemotron-3-120b-a12b", "@cf/meta/llama-3.3-70b-instruct-fp8-fast"];
var DEFAULT_ORIGIN = "https://sipe99.github.io";
// Zugangscode: Der Assistent in der App setzt hier beim Kopieren automatisch deinen persönlichen Code ein (leer = nur das Secret ACCESS_CODE gilt).
// Ein Secret ACCESS_CODE im Dashboard hat Vorrang.
var APP_ACCESS_CODE = "";
var MAX_TEXT = 12000;
var MAX_ENTRIES = 31;
var WEEKDAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
var workingModel = null;   // merkt sich im laufenden Worker das zuletzt funktionierende OpenAI-Modell
var workingCfModel = null; // … und das zuletzt funktionierende Gratis-Modell von Cloudflare

/* ---------------------------------------------------------------- Hilfsfunktionen */

function pad2(n) { return (n < 10 ? "0" : "") + n; }
function str(v, max) { return String(v == null ? "" : v).replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function cleanList(v, maxItems, maxLen) {
  if (!Array.isArray(v)) return [];
  var out = [], seen = {};
  v.forEach(function (x) {
    var s = str(x && typeof x === "object" && x.name != null ? x.name : x, maxLen);
    var k = s.toLowerCase();
    if (s && !seen[k]) { seen[k] = 1; out.push(s); }
  });
  return out.slice(0, maxItems);
}
function isRealDate(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return false;
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
function viennaToday() {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vienna", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
  catch (e) { return new Date().toISOString().slice(0, 10); }
}
function addDays(iso, n) {
  var p = iso.split("-");
  return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)).toISOString().slice(0, 10);
}
function weekdayOf(iso) {
  var p = iso.split("-");
  return WEEKDAYS[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()];
}
function normTime(v) {
  if (v == null) return "";
  var s = String(v).trim().toLowerCase().replace(/uhr/g, "").replace(/\s+/g, "");
  var m = /^(\d{1,2})[:.,h](\d{2})(?::\d{2})?$/.exec(s);
  if (!m) { m = /^(\d{1,2})$/.exec(s); if (m) m = [m[0], m[1], "00"]; }
  if (!m) return "";
  var h = +m[1], mi = +m[2];
  if (h > 24 || mi > 59 || (h === 24 && mi > 0)) return "";
  return pad2(h) + ":" + pad2(mi);
}
function safeEqual(a, b) {
  a = String(a); b = String(b);
  var diff = a.length ^ b.length, len = Math.max(a.length, b.length);
  for (var i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
function accessCodeOf(env) { return String((env && env.ACCESS_CODE) || APP_ACCESS_CODE || ""); }
function modelChain(env) {
  var list = [];
  var wish = str(env && env.OPENAI_MODEL, 80);
  if (wish) list.push(wish);
  if (workingModel && list.indexOf(workingModel) < 0) list.push(workingModel);
  DEFAULT_MODELS.forEach(function (m) { if (list.indexOf(m) < 0) list.push(m); });
  return list;
}
function cfModelChain(env) {
  var list = [];
  var wish = str(env && env.CF_MODEL, 100);
  if (wish) list.push(wish);
  if (workingCfModel && list.indexOf(workingCfModel) < 0) list.push(workingCfModel);
  DEFAULT_CF_MODELS.forEach(function (m) { if (list.indexOf(m) < 0) list.push(m); });
  return list;
}
// Welche KI beantwortet die Anfragen?
//   „cloudflare“ = Gratis-KI von Cloudflare (Binding „AI“) – hat Vorrang, sobald das Binding da ist
//   „openai“     = OpenAI (Secret OPENAI_API_KEY, kostenpflichtig)
//   „none“       = noch keine KI verbunden
// Mit der Variable KI_ANBIETER („openai“ oder „cloudflare“) lässt sich der Weg fest vorgeben.
function aiBound(env) { return !!(env && env.AI && typeof env.AI.run === "function"); }
function providerOf(env) {
  var want = str(env && env.KI_ANBIETER, 20).toLowerCase();
  var hasAi = aiBound(env), hasKey = !!(env && env.OPENAI_API_KEY);
  if (want === "openai") return hasKey ? "openai" : "none";
  if (want === "cloudflare") return hasAi ? "cloudflare" : "none";
  if (hasAi) return "cloudflare";
  if (hasKey) return "openai";
  return "none";
}
function chainFor(provider, env) { return provider === "cloudflare" ? cfModelChain(env) : modelChain(env); }

/* ---------------------------------------------------------------- CORS & Antworten */

function corsFor(request, env) {
  var allowed = String((env && env.ALLOWED_ORIGIN) || DEFAULT_ORIGIN).split(",").map(function (s) { return s.trim(); }).filter(Boolean);
  var origin = request.headers.get("Origin") || "";
  var allowAll = allowed.indexOf("*") >= 0;
  // Die lokal geöffnete App-Datei (file://) schickt die Herkunft „null“. Das ist nur erlaubt, wenn ein ACCESS_CODE gesetzt ist.
  var localOk = origin === "null" && !!accessCodeOf(env);
  var ok = allowAll || !origin || localOk || allowed.indexOf(origin) >= 0;
  var h = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Access-Code",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
  if (allowAll) h["Access-Control-Allow-Origin"] = "*";
  else if (origin && ok) h["Access-Control-Allow-Origin"] = origin;
  return { headers: h, ok: ok };
}
function json(obj, status, cors) {
  var h = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  Object.keys(cors.headers).forEach(function (k) { h[k] = cors.headers[k]; });
  return new Response(JSON.stringify(obj), { status: status, headers: h });
}

/* ---------------------------------------------------------------- Prompt */

function buildSystemPrompt(today, ctx) {
  var cal = [];
  for (var i = -21; i <= 7; i++) {
    var d = addDays(today, i);
    var tag = i === 0 ? " (heute)" : i === -1 ? " (gestern)" : i === -2 ? " (vorgestern)" : "";
    cal.push(d + " " + weekdayOf(d) + tag);
  }
  var lines = [];
  lines.push("Du bist der Auswertungsdienst einer Stundennachweis-App für Monteure und Handwerker in Österreich. Du wandelst gesprochene oder getippte deutsche Texte in Arbeitszeit-Einträge um. Der Text stammt oft aus der Spracherkennung: Satzzeichen fehlen, Wörter sind verhört, es wird Umgangssprache und österreichisches Deutsch gesprochen.");
  lines.push("");
  lines.push("HEUTE: " + weekdayOf(today) + ", " + today + ".");
  lines.push("KALENDER (Datum Wochentag):");
  lines.push(cal.join("\n"));
  lines.push("");
  lines.push("BEKANNTE DATEN DES NUTZERS (nur zum Abgleichen von Namen – nichts daraus erfinden):");
  lines.push("Baustellen: " + (ctx.sites.length ? ctx.sites.join(", ") : "(keine)"));
  lines.push("Kategorien: " + (ctx.categories.length ? ctx.categories.join(", ") : "(keine)"));
  lines.push("Kollegen: " + (ctx.colleagues.length ? ctx.colleagues.join(", ") : "(keine)"));
  var dh = WEEKDAYS.slice(1).concat(WEEKDAYS[0]).filter(function (w) { return ctx.defaultHours[w]; }).map(function (w) { return w + " " + ctx.defaultHours[w]; });
  if (dh.length) lines.push("Standardarbeitszeiten: " + dh.join("; "));
  lines.push("");
  lines.push("AUSGABE: Antworte ausschließlich mit EINEM JSON-Objekt (kein Markdown, kein Text davor oder danach) in genau diesem Aufbau:");
  lines.push('{"entries":[{"date":"YYYY-MM-DD","dateAssumed":false,"blocks":[{"start":"HH:MM","end":"HH:MM","site":"","category":""}],"site":"","category":"","note":"","colleagues":[],"breakMinutes":0,"breakAssumed":false,"uncertain":[],"questions":[]}],"warnings":[]}');
  lines.push("");
  lines.push("REGELN");
  lines.push("1. Ein Eintrag je Kalendertag; mehrere Tage im Text ergeben mehrere Einträge (höchstens " + MAX_ENTRIES + "), nach Datum aufsteigend. Bereiche wie „von Montag bis Mittwoch jeweils …“ in einzelne Tage auflösen; Samstag und Sonntag nur, wenn sie genannt sind. Wurde ein Tag nur in zwei Teilen beschrieben (z. B. vormittags/nachmittags), gehört alles in EINEN Eintrag.");
  lines.push("2. Datum: Benutze ausschließlich den Kalender oben. „heute“, „gestern“, „vorgestern“; ein Wochentag allein („Montag“) = der jüngste solche Tag bis einschließlich heute; „letzten Donnerstag“ / „letzte Woche Donnerstag“ = der Donnerstag der Vorwoche bzw. der letzte vor heute; „am 12.“ = der jüngste 12. bis heute; „12.11.“ usw. Ohne Datumsangabe gilt heute. Musstest du ein Datum erraten, setze dateAssumed=true und erkläre es in uncertain. Wähle kein Datum in der Zukunft, außer es wird ausdrücklich genannt.");
  lines.push("3. Zeiten im 24-Stunden-Format „HH:MM“. Arbeitstag-Logik: Beginn 4–11 → vormittags; Ende 1–10 → nachmittags (bis fünf = 17:00, ab eins = 13:00); „zwölf“ = 12:00. „halb acht“ = 07:30, „halb eins“ = 12:30, „Viertel nach sieben“ = 07:15, „Viertel vor fünf“ = 16:45, „dreiviertel fünf“ = 16:45, „sieben Uhr dreißig“ = 07:30, „Mittag“ = 12:00. Gib die genauen Minuten an, auch wenn sie nicht auf :00 oder :30 fallen (die App rundet selbst und markiert es).");
  lines.push("4. Pausen sind Lücken zwischen den Zeitblöcken. „Mittagspause zwölf bis halb eins“ → Block 1 endet 12:00, Block 2 beginnt 12:30, breakMinutes=30. Wird nur eine Dauer genannt („eine halbe Stunde Pause“), nicht aber die Lage, lege die Pause auf 12:00 (bei kurzen Tagen in die Mitte), setze breakAssumed=true und vermerke es in uncertain. Wird gar keine Pause erwähnt, erfinde keine: ein durchgehender Block und breakMinutes=0.");
  lines.push("5. blocks: je Arbeitsabschnitt ein Block (start < end, am selben Tag, ohne Überschneidung). Fehlen Zeiten ganz, ist blocks=[] und in questions steht eine kurze Rückfrage. „wie immer“, „normal“, „Standardzeiten“ → Standardarbeitszeiten dieses Wochentags von oben verwenden und in uncertain vermerken. Nur eine Stundenzahl ohne Uhrzeiten („acht Stunden gearbeitet“) → blocks=[] und Rückfrage nach Beginn und Ende. Urlaub, Krankenstand und Feiertag brauchen keine Zeiten (blocks=[]).");
  lines.push("6. site: Baustelle bzw. Ort des Tages. Passt er zu einer bekannten Baustelle (auch bei Schreib- oder Hörfehlern), gib exakt den Namen aus der Liste aus; sonst so, wie er genannt wurde. Wechselt die Baustelle innerhalb eines Tages, setze site je Block und lass site des Eintrags leer. Wird keine Baustelle genannt, bleibt site leer.");
  lines.push("7. category: die passende Kategorie aus der Liste (z. B. „montiert“ → Montage, „Urlaub“, „krank“ → Krankenstand, „Feiertag“), nur wenn sie eindeutig passt, sonst leer. Erfinde keine neuen Kategorien. Wechselt die Kategorie innerhalb des Tages (z. B. Anfahrt, dann Montage), setze category je Block.");
  lines.push("8. note: kurze, sachliche Beschreibung der Tätigkeit auf Deutsch („Lüftungsmodule montiert“), ohne Zeiten, Ort oder Namen zu wiederholen. Nichts dazuerfinden; leer, wenn nichts beschrieben wurde.");
  lines.push("9. colleagues: Namen der Kollegen, die laut Text mit dabei waren („mit Manfred und Kevin“, „zusammen mit …“, „Team: …“). Der Sprecher selbst („ich“, „wir“) ist kein Name. Passt ein Name zu einem Namen der Kollegenliste (Vorname, Kurzform, Hörfehler wie „Kewin“ statt „Kevin“), gib ihn EXAKT wie in der Liste aus. Unbekannte Personennamen gibst du unverändert so aus, wie sie genannt wurden. Nur Personen, keine Firmen. Nennt der Text die Kollegen einmal für mehrere Tage („Montag bis Mittwoch mit Manfred“), gelten sie für alle diese Tage.");
  lines.push("10. uncertain: kurze deutsche Hinweise auf alles, was du angenommen oder nicht sicher verstanden hast. questions: nur echte Rückfragen, wenn eine wichtige Angabe fehlt (z. B. das Arbeitsende). Beides leer lassen, wenn alles eindeutig ist.");
  lines.push("11. Erfinde nichts. Was nicht gesagt wurde, bleibt leer oder wird erfragt. Ist der Text kein Arbeitszeit-Bericht, gib entries=[] zurück und erkläre es kurz in warnings.");
  lines.push("");
  lines.push("BEISPIEL 1 (angenommen, heute ist Donnerstag, 2026-12-03)");
  lines.push('Eingabe: Montag mit Manfred und Kevin in Stockerau, Lüftungsmodule montiert, ab sieben, Mittagspause zwölf bis halb eins, bis fünf');
  lines.push('Ausgabe: {"entries":[{"date":"2026-11-30","dateAssumed":false,"blocks":[{"start":"07:00","end":"12:00"},{"start":"12:30","end":"17:00"}],"site":"Stockerau","category":"Montage","note":"Lüftungsmodule montiert","colleagues":["Manfred","Kevin"],"breakMinutes":30,"breakAssumed":false,"uncertain":[],"questions":[]}],"warnings":[]}');
  lines.push("");
  lines.push("BEISPIEL 2 (gleiches Datum)");
  lines.push('Eingabe: Dienstag und Mittwoch jeweils sieben bis halb vier mit Hubert in Haag Rohre verlegt, Donnerstag Urlaub');
  lines.push('Ausgabe: {"entries":[{"date":"2026-12-01","dateAssumed":false,"blocks":[{"start":"07:00","end":"15:30"}],"site":"Haag","category":"Montage","note":"Rohre verlegt","colleagues":["Hubert"],"breakMinutes":0,"breakAssumed":false,"uncertain":[],"questions":[]},{"date":"2026-12-02","dateAssumed":false,"blocks":[{"start":"07:00","end":"15:30"}],"site":"Haag","category":"Montage","note":"Rohre verlegt","colleagues":["Hubert"],"breakMinutes":0,"breakAssumed":false,"uncertain":[],"questions":[]},{"date":"2026-12-03","dateAssumed":false,"blocks":[],"site":"","category":"Urlaub","note":"","colleagues":[],"breakMinutes":0,"breakAssumed":false,"uncertain":[],"questions":[]}],"warnings":[]}');
  return lines.join("\n");
}

/* ---------------------------------------------------------------- Ergebnis prüfen */

function sanitizeEntry(e) {
  if (!e || typeof e !== "object") return null;
  var blocks = [], dropped = 0;
  (Array.isArray(e.blocks) ? e.blocks : []).forEach(function (b) {
    if (!b || typeof b !== "object") { dropped++; return; }
    var s = normTime(b.start), t = normTime(b.end);
    if (!s || !t) { dropped++; return; }
    var o = { start: s, end: t };
    var site = str(b.site, 60), cat = str(b.category, 60);
    if (site) o.site = site;
    if (cat) o.category = cat;
    blocks.push(o);
  });
  var br = Number(e.breakMinutes);
  var uncertain = cleanList(e.uncertain, 6, 220);
  if (dropped) uncertain.push("Ein Zeitblock war unlesbar und wurde ignoriert.");
  return {
    date: isRealDate(e.date) ? e.date : "",
    dateAssumed: e.dateAssumed === true,
    blocks: blocks.slice(0, 12),
    site: str(e.site, 60),
    category: str(e.category, 60),
    note: str(e.note, 600),
    colleagues: cleanList(e.colleagues, 12, 60),
    breakMinutes: isFinite(br) && br > 0 ? Math.min(480, Math.round(br)) : 0,
    breakAssumed: e.breakAssumed === true,
    uncertain: uncertain,
    questions: cleanList(e.questions, 4, 220)
  };
}
function sanitizeResult(parsed) {
  var list = [], warnings = [];
  if (parsed && Array.isArray(parsed.entries)) list = parsed.entries;
  else if (Array.isArray(parsed)) list = parsed;
  else if (parsed && typeof parsed === "object" && (parsed.date || parsed.blocks)) list = [parsed];
  if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.warnings)) warnings = cleanList(parsed.warnings, 6, 240);
  var entries = list.slice(0, 100).map(sanitizeEntry).filter(Boolean);
  if (entries.length > MAX_ENTRIES) { entries = entries.slice(0, MAX_ENTRIES); warnings.push("Es wurden nur die ersten " + MAX_ENTRIES + " Tage ausgewertet."); }
  return { entries: entries, warnings: warnings };
}
function extractJson(content) {
  if (typeof content !== "string") return null;
  var s = content.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();          // „Denk“-Abschnitte mancher Modelle entfernen
  try { return JSON.parse(s); } catch (e) { /* weiter */ }
  s = s.replace(/^```[a-zA-Z]*\s*/, "").replace(/\s*```$/, "");              // Markdown-Zaun um das JSON entfernen
  try { return JSON.parse(s); } catch (e1) { /* weiter */ }
  var b = s.lastIndexOf("}"), a = s.indexOf("{"), tries = 0;                 // JSON mitten im Text suchen (auch nach einleitendem Text mit Klammern)
  while (a >= 0 && b > a && tries < 20) {
    try { return JSON.parse(s.slice(a, b + 1)); } catch (e2) { /* nächste Klammer probieren */ }
    a = s.indexOf("{", a + 1); tries++;
  }
  return null;
}

/* ---------------------------------------------------------------- OpenAI */

function apiError(status, body, rawText) {
  var e = (body && body.error) || {};
  var err = new Error(e.message || rawText || ("OpenAI-Fehler " + status));
  err.status = status;
  err.code = e.code || "";
  err.type = e.type || "";
  err.param = e.param || "";
  return err;
}
function isModelProblem(err) {
  if (err.status === 404) return true;
  if (/model_not_found|model_deprecated|model_not_available|model_decommissioned/i.test(err.code || "")) return true;
  var msg = String(err.message || "");
  if (err.status === 403 && /model/i.test(msg)) return true;
  return /does not exist|has been deprecated|no longer available|decommissioned|not have access to (the )?model/i.test(msg);
}
async function callOpenAI(env, body) {
  var res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Authorization": "Bearer " + env.OPENAI_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  var raw = await res.text();
  var data = null;
  try { data = JSON.parse(raw); } catch (e) { data = null; }
  if (!res.ok) throw apiError(res.status, data, raw.slice(0, 300));
  return data;
}
// Probiert die Modelle der Reihe nach. Nicht unterstützte Zusatz-Parameter (z. B. reasoning_effort bei älteren Modellen)
// werden automatisch weggelassen, damit derselbe Worker mit alten und neuen Modellen funktioniert.
async function askModel(env, system, userText) {
  var models = modelChain(env);
  var lastModelErr = null;
  for (var mi = 0; mi < models.length; mi++) {
    var model = models[mi];
    var optional = { response_format: { type: "json_object" } };
    var effort = str(env.OPENAI_REASONING_EFFORT, 20) || "low";
    if (effort !== "off") optional.reasoning_effort = effort;
    var tokenParam = "max_completion_tokens";
    var parseTries = 0;
    for (var attempt = 0; attempt < 7; attempt++) {
      var body = { model: model, messages: [{ role: "system", content: system }, { role: "user", content: userText }] };
      body[tokenParam] = 6000;
      Object.keys(optional).forEach(function (k) { body[k] = optional[k]; });
      var data;
      try {
        data = await callOpenAI(env, body);
      } catch (err) {
        if (isModelProblem(err)) { lastModelErr = err; break; }            // nächstes Modell
        var p = err.param || "";
        if (err.status === 400 && p === "max_completion_tokens" && tokenParam === "max_completion_tokens") { tokenParam = "max_tokens"; continue; }
        if (err.status === 400 && p && optional[p] !== undefined) { delete optional[p]; continue; }
        if (err.status === 400) {
          var hit = Object.keys(optional).filter(function (k) { return String(err.message).indexOf(k) >= 0; })[0];
          if (hit) { delete optional[hit]; continue; }
        }
        throw err;
      }
      var choice = data && data.choices && data.choices[0];
      var content = choice && choice.message && choice.message.content;
      var parsed = extractJson(content);
      if (parsed) { workingModel = model; return { parsed: parsed, model: (data && data.model) || model }; }
      if (choice && choice.finish_reason === "length") { var tl = new Error("Antwort wurde abgeschnitten"); tl.code = "truncated"; throw tl; }
      parseTries++;
      if (parseTries >= 2) { var bad = new Error("Antwort war kein gültiges JSON"); bad.code = "bad_json"; throw bad; }
    }
  }
  throw lastModelErr || new Error("Kein Modell verfügbar");
}
/* ---------------------------------------------------------------- Gratis-KI von Cloudflare (Workers AI) */

// Fehler der Workers-AI-Anbindung kommen als Text mit vierstelligem Code, z. B. „3036: You have used up your daily free allocation …“.
function cfCode(err) {
  var m = /(?:^|[^0-9])(\d{4})\s*:/.exec(String((err && err.message) || ""));
  return m ? +m[1] : 0;
}
function cfKind(err) {
  var msg = String((err && err.message) || err || "");
  var code = cfCode(err);
  if (code === 3036 || /daily free allocation|used up your daily/i.test(msg)) return "limit";            // Tageslimit (10.000 Neurons) erreicht
  if (code === 3040 || /capacity temporarily exceeded/i.test(msg)) return "busy";                        // Cloudflare gerade ausgelastet
  if (code === 5035 || /requires a workers paid plan/i.test(msg)) return "paid_model";                   // Modell nur im bezahlten Plan
  if ([5007, 3042, 5028, 5018, 3041].indexOf(code) >= 0 || /no such model|model name is invalid|was deprecated|not allowed to access this model/i.test(msg)) return "model";
  if (code === 3006 || /request too large/i.test(msg)) return "too_large";
  if (code === 3007 || code === 3008 || /timeout|timed out|aborted/i.test(msg)) return "timeout";
  if (code === 3023 || /account blocked/i.test(msg)) return "blocked";
  if (code === 5006 || /bad input|invalid input|additional propert|unexpected (property|field)|required propert/i.test(msg)) return "input";
  return "other";
}
// Die Antwort kann je nach Modell im OpenAI-Format (choices[0].message.content) oder als „response“ kommen.
function cfText(res) {
  if (typeof res === "string") return { text: res, finish: "" };
  if (!res || typeof res !== "object") return { text: "", finish: "" };
  var ch = res.choices && res.choices[0];
  if (ch) {
    var c = (ch.message || {}).content;
    if (Array.isArray(c)) c = c.map(function (p) { return typeof p === "string" ? p : (p && (p.text || p.content)) || ""; }).join("");
    if (c && typeof c === "object") c = JSON.stringify(c);
    return { text: typeof c === "string" ? c : "", finish: String(ch.finish_reason || "") };
  }
  var r = res.response !== undefined ? res.response : (res.result && res.result.response !== undefined ? res.result.response : res.output_text);
  if (r && typeof r === "object") return { text: JSON.stringify(r), finish: "" };
  return { text: typeof r === "string" ? r : "", finish: "" };
}
// Probiert die Gratis-Modelle der Reihe nach. Nicht unterstützte Zusatz-Parameter werden automatisch weggelassen.
async function askCloudflare(env, system, userText) {
  var models = cfModelChain(env);
  var lastErr = null;
  for (var mi = 0; mi < models.length; mi++) {
    var model = models[mi];
    var optional = { chat_template_kwargs: { enable_thinking: false } };   // kein langes „Nachdenken“ – spart das Gratis-Kontingent
    var tokenParam = "max_completion_tokens";
    var parseTries = 0, strict = false;
    for (var attempt = 0; attempt < 6; attempt++) {
      var input = {
        messages: [{ role: "system", content: system }, { role: "user", content: userText + (strict ? "\n\n(Antworte ausschließlich mit dem JSON-Objekt, ohne Erklärung und ohne Markdown.)" : "") }],
        temperature: 0.1
      };
      input[tokenParam] = 6000;
      Object.keys(optional).forEach(function (k) { input[k] = optional[k]; });
      var res;
      try {
        res = await env.AI.run(model, input);
      } catch (err) {
        if (!err || typeof err !== "object") err = new Error(String(err));   // auch Text-Fehler sicher behandeln (Module laufen im Strict-Mode)
        var kind = cfKind(err);
        err.provider = "cloudflare"; err.cfKind = kind;
        if (kind === "paid_model" || kind === "model") { lastErr = err; break; }   // nächstes Modell
        if (kind === "input") {
          var emsg = String(err.message || "");
          var hit = Object.keys(optional).filter(function (k) { return emsg.indexOf(k) >= 0; })[0];
          if (hit) { delete optional[hit]; continue; }
          if (tokenParam === "max_completion_tokens") { tokenParam = "max_tokens"; continue; }
          if (Object.keys(optional).length) { optional = {}; continue; }
        }
        throw err;
      }
      var t = cfText(res);
      var parsed = extractJson(t.text);
      if (parsed) { workingCfModel = model; return { parsed: parsed, model: model }; }
      if (t.finish === "length") { var tl = new Error("Antwort wurde abgeschnitten"); tl.code = "truncated"; throw tl; }
      parseTries++;
      if (parseTries >= 2) { var bad = new Error("Antwort war kein gültiges JSON"); bad.code = "bad_json"; throw bad; }
      strict = true;
    }
  }
  throw lastErr || Object.assign(new Error("Kein Modell verfügbar"), { provider: "cloudflare", cfKind: "model" });
}
function askAi(env, provider, system, userText) {
  return provider === "cloudflare" ? askCloudflare(env, system, userText) : askModel(env, system, userText);
}
function friendlyCfError(err) {
  var k = err.cfKind || cfKind(err);
  var d = String((err && err.message) || "").slice(0, 200);
  if (k === "limit") return { status: 502, code: "cf_limit", error: "Das Gratis-Kontingent von Cloudflare ist für heute aufgebraucht (10.000 „Neurons“ pro Tag). Morgen geht es automatisch weiter – oder du wechselst in der App unter Menü → KI-Kopplung auf OpenAI." };
  if (k === "busy") return { status: 502, code: "cf_busy", error: "Die Cloudflare-KI ist gerade ausgelastet. Bitte in einer Minute noch einmal versuchen." };
  if (k === "timeout") return { status: 502, code: "cf_busy", error: "Die Cloudflare-KI hat zu lange gebraucht. Bitte noch einmal versuchen (ggf. mit kürzerem Text)." };
  if (k === "too_large") return { status: 502, code: "truncated", error: "Die Eingabe war zu umfangreich für eine Auswertung. Bitte in kleineren Teilen (z. B. wochenweise) auswerten." };
  if (k === "blocked") return { status: 502, code: "cf_blocked", error: "Cloudflare hat die KI für dein Konto gesperrt. Bitte dein Cloudflare-Konto prüfen oder in der App auf OpenAI wechseln.", details: d };
  if (k === "paid_model") return { status: 502, code: "cf_model", error: "Die Gratis-Modelle sind bei Cloudflare gerade nicht freigeschaltet (sie verlangen den bezahlten Workers-Plan). Bitte später noch einmal versuchen oder in der App auf OpenAI wechseln.", details: d };
  if (k === "model") return { status: 502, code: "cf_model", error: "Kein passendes Gratis-Modell erreichbar. Trage im Worker die Variable CF_MODEL mit einem aktuellen Modell aus dem Cloudflare-Katalog ein (Workers AI → Models).", details: d };
  return { status: 502, code: "cf_unavailable", error: "Die Cloudflare-KI ist gerade nicht erreichbar. Bitte später noch einmal versuchen.", details: d };
}

function friendlyError(err) {
  var msg = String((err && err.message) || err || "");
  var st = err && err.status;
  if (err && err.code === "truncated") return { status: 502, code: "truncated", error: "Die Eingabe war zu umfangreich für eine Auswertung. Bitte in kleineren Teilen (z. B. wochenweise) auswerten." };
  if (err && err.code === "bad_json") return { status: 502, code: "bad_json", error: "Die KI hat eine unlesbare Antwort geliefert. Bitte noch einmal auswerten." };
  if (err && err.provider === "cloudflare") return friendlyCfError(err);
  if (st === 401) return { status: 502, code: "openai_auth", error: "OpenAI hat den API-Schlüssel abgelehnt. Prüfe im Worker das Secret OPENAI_API_KEY (Einstellungen → Variables and Secrets)." };
  if (st === 429 && /quota|billing|credit|insufficient/i.test(msg + " " + (err.code || ""))) return { status: 502, code: "openai_quota", error: "Bei OpenAI ist kein Guthaben (mehr) für die API vorhanden. Unter platform.openai.com → Billing Guthaben aufladen. Ein ChatGPT-Abo ist davon getrennt." };
  if (st === 429) return { status: 502, code: "openai_rate", error: "OpenAI ist gerade ausgelastet (Anfragelimit). Bitte in einer Minute erneut versuchen." };
  if (st === 404 || (err && isModelProblem(err))) return { status: 502, code: "openai_model", error: "Kein passendes OpenAI-Modell verfügbar. Trage im Worker die Variable OPENAI_MODEL mit einem aktuellen Modellnamen ein (siehe platform.openai.com/docs/models).", details: msg.slice(0, 200) };
  if (st >= 500) return { status: 502, code: "openai_unavailable", error: "OpenAI ist gerade nicht erreichbar. Bitte später noch einmal versuchen." };
  if (st === 400) return { status: 502, code: "openai_rejected", error: "OpenAI hat die Anfrage abgelehnt: " + msg.slice(0, 200) };
  return { status: 500, code: "server", error: "Serverfehler im KI-Dienst.", details: msg.slice(0, 200) };
}


  return {
    providerOf: providerOf, askAi: askAi, buildSystemPrompt: buildSystemPrompt, sanitizeResult: sanitizeResult, friendlyError: friendlyError,
    cleanList: cleanList, str: str, isRealDate: isRealDate, viennaToday: viennaToday, WEEKDAYS: WEEKDAYS, MAX_TEXT: MAX_TEXT, chainFor: chainFor
  };
})();
function aiConfigured(c) { return KI.providerOf(c.env) !== "none"; }
async function hAi(c) {
  const u = await requireUser(c);
  await requirePro(c, u);                                     // harte Sperre: ohne PRO gibt es keine KI, egal was die App behauptet
  const provider = KI.providerOf(c.env);
  if (provider === "none") fail(503, "ai_not_configured", "Die KI ist auf diesem Server noch nicht eingerichtet (Binding „AI“ oder Secret OPENAI_API_KEY).");
  const b = await readJson(c.request, 100000);
  if (b.test === true) return json({ ok: true, test: true, provider, ready: true, model: KI.chainFor(provider, c.env)[0] });
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (!text) fail(400, "no_text", "Kein Text übermittelt.");
  if (text.length > KI.MAX_TEXT) fail(413, "too_long", "Der Text ist zu lang (höchstens " + KI.MAX_TEXT + " Zeichen). Bitte in Teilen auswerten.");
  const day = new Date().toISOString().slice(0, 10);
  const row = await first(c, "INSERT INTO ai_usage(user_id,day,count) VALUES(?,?,1) ON CONFLICT(user_id,day) DO UPDATE SET count=count+1 RETURNING count", u.id, day);
  if (Number(row.count) > c.cfg.aiDailyLimit) {
    await run(c, "UPDATE ai_usage SET count=count-1 WHERE user_id=? AND day=?", u.id, day);
    fail(429, "ai_limit", "Das Tageslimit für die KI ist erreicht (" + c.cfg.aiDailyLimit + " Auswertungen pro Tag). Morgen geht es weiter.");
  }
  const today = KI.isRealDate(b.today) ? b.today : KI.viennaToday();
  const ctxIn = b.context && typeof b.context === "object" ? b.context : {};
  const dh = {};
  if (ctxIn.defaultHours && typeof ctxIn.defaultHours === "object") KI.WEEKDAYS.forEach((w) => { const v = ctxIn.defaultHours[w]; if (typeof v === "string" && v.trim()) dh[w] = KI.str(v, 80); });
  const ctx = { sites: KI.cleanList(ctxIn.sites, 80, 60), categories: KI.cleanList(ctxIn.categories, 40, 40), colleagues: KI.cleanList(ctxIn.colleagues, 80, 60), defaultHours: dh };
  try {
    const r = await KI.askAi(c.env, provider, KI.buildSystemPrompt(today, ctx), text);
    const result = KI.sanitizeResult(r.parsed);
    return json({ ok: true, provider, model: r.model, entries: result.entries, warnings: result.warnings });
  } catch (err) {
    await run(c, "UPDATE ai_usage SET count=count-1 WHERE user_id=? AND day=? AND count>0", u.id, day);      // fehlgeschlagene Auswertung zählt nicht
    const f = KI.friendlyError(err);
    return json({ ok: false, error: f.code, message: f.error, details: f.details }, f.status);
  }
}

// ===== 90_router.js =====
/* ---------------------------------------------------------------- Verteilung der Anfragen, Sicherheits-Header, statische Dateien */
const ADMIN_HTML = "<!doctype html>\n<html lang=\"de\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\">\n<meta name=\"robots\" content=\"noindex, nofollow\">\n<meta name=\"color-scheme\" content=\"light dark\">\n<title>Stundennachweis – Admin</title>\n<style>\n:root{\n  --bg:#F5F3EE; --bg2:#EAE6DC; --text:#2B2F36; --soft:#5f646d; --line:rgba(43,47,54,.14);\n  --accent:#E8622C; --accent-d:#C94E1D; --accent-t:#fff;\n  --ok:#2E7D5B; --warn:#9A6A12; --bad:#B84A3E; --info:#3E5C76;\n  --ok-bg:rgba(46,125,91,.14); --warn-bg:rgba(217,164,65,.22); --bad-bg:rgba(184,74,62,.14); --info-bg:rgba(62,92,118,.14); --mute-bg:rgba(43,47,54,.08);\n  --glass:rgba(255,255,255,.58); --glass-strong:rgba(255,255,255,.78); --glass-border:rgba(255,255,255,.75);\n  --shadow:0 10px 36px rgba(43,47,54,.14), 0 2px 8px rgba(43,47,54,.07);\n  --gloss:linear-gradient(180deg,rgba(255,255,255,.65),rgba(255,255,255,0) 48%);\n  --blur:blur(24px) saturate(180%);\n  --blob1:rgba(232,98,44,.28); --blob2:rgba(62,92,118,.26); --blob3:rgba(76,122,93,.22);\n  --font:-apple-system,BlinkMacSystemFont,\"SF Pro Text\",\"SF Pro Display\",\"Segoe UI\",Roboto,Helvetica,Arial,sans-serif;\n  --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,\"Liberation Mono\",monospace;\n}\n@media (prefers-color-scheme: dark){\n  :root:not([data-theme=\"light\"]){\n    --bg:#20232A; --bg2:#262a31; --text:#F1EFE9; --soft:#A7ACB5; --line:rgba(255,255,255,.14);\n    --ok:#62C79A; --warn:#E3B55A; --bad:#EE8A7E; --info:#8FB3D1;\n    --ok-bg:rgba(98,199,154,.16); --warn-bg:rgba(227,181,90,.18); --bad-bg:rgba(238,138,126,.16); --info-bg:rgba(143,179,209,.16); --mute-bg:rgba(255,255,255,.08);\n    --glass:rgba(49,53,61,.55); --glass-strong:rgba(38,42,49,.78); --glass-border:rgba(255,255,255,.12);\n    --shadow:0 10px 36px rgba(0,0,0,.5), 0 2px 8px rgba(0,0,0,.3);\n    --gloss:linear-gradient(180deg,rgba(255,255,255,.08),rgba(255,255,255,0) 48%);\n    --blob1:rgba(232,98,44,.22); --blob2:rgba(62,92,118,.35); --blob3:rgba(76,122,93,.22);\n  }\n}\n:root[data-theme=\"dark\"]{\n  --bg:#20232A; --bg2:#262a31; --text:#F1EFE9; --soft:#A7ACB5; --line:rgba(255,255,255,.14);\n  --ok:#62C79A; --warn:#E3B55A; --bad:#EE8A7E; --info:#8FB3D1;\n  --ok-bg:rgba(98,199,154,.16); --warn-bg:rgba(227,181,90,.18); --bad-bg:rgba(238,138,126,.16); --info-bg:rgba(143,179,209,.16); --mute-bg:rgba(255,255,255,.08);\n  --glass:rgba(49,53,61,.55); --glass-strong:rgba(38,42,49,.78); --glass-border:rgba(255,255,255,.12);\n  --shadow:0 10px 36px rgba(0,0,0,.5), 0 2px 8px rgba(0,0,0,.3);\n  --gloss:linear-gradient(180deg,rgba(255,255,255,.08),rgba(255,255,255,0) 48%);\n  --blob1:rgba(232,98,44,.22); --blob2:rgba(62,92,118,.35); --blob3:rgba(76,122,93,.22);\n}\n*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}\nhtml{background:var(--bg)}\nbody{margin:0;min-height:100vh;font-family:var(--font);color:var(--text);background:var(--bg);font-size:15px;line-height:1.45;-webkit-text-size-adjust:100%}\nbody::before,body::after{content:\"\";position:fixed;z-index:0;border-radius:50%;filter:blur(70px);pointer-events:none}\nbody::before{width:46vw;height:46vw;left:-12vw;top:-14vw;background:var(--blob1)}\nbody::after{width:52vw;height:52vw;right:-16vw;bottom:-18vw;background:var(--blob2)}\n#blob3{position:fixed;z-index:0;width:34vw;height:34vw;left:38vw;top:46vh;border-radius:50%;filter:blur(80px);background:var(--blob3);pointer-events:none}\nbutton,input,select,textarea{font:inherit;color:inherit}\na{color:var(--accent-d)}\n.wrap{position:relative;z-index:1;max-width:1320px;margin:0 auto;padding:max(12px,env(safe-area-inset-top)) 16px 64px}\n.glass{position:relative;background:var(--glass);border:1px solid var(--glass-border);border-radius:22px;box-shadow:var(--shadow);-webkit-backdrop-filter:var(--blur);backdrop-filter:var(--blur)}\n.glass::before{content:\"\";position:absolute;inset:0;border-radius:inherit;background:var(--gloss);pointer-events:none}\n.glass>*{position:relative}\nheader.top{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 16px;margin-bottom:12px}\nheader.top h1{margin:0;font-size:19px;letter-spacing:.2px;font-weight:700}\nheader.top h1 small{display:block;font-size:12px;font-weight:500;color:var(--soft);letter-spacing:0}\n.logo{width:36px;height:36px;border-radius:11px;background:linear-gradient(145deg,var(--accent),var(--accent-d));display:grid;place-items:center;color:#fff;font-weight:800;box-shadow:0 4px 12px rgba(232,98,44,.4)}\n.grow{flex:1}\nnav.tabs{display:flex;gap:6px;overflow-x:auto;padding:6px;margin-bottom:16px;scrollbar-width:none}\nnav.tabs::-webkit-scrollbar{display:none}\nnav.tabs a{flex:0 0 auto;padding:9px 15px;border-radius:14px;text-decoration:none;color:var(--text);font-weight:600;font-size:14px;white-space:nowrap;border:1px solid transparent}\nnav.tabs a:hover{background:var(--mute-bg)}\nnav.tabs a[aria-current=\"page\"]{background:var(--accent);color:var(--accent-t);box-shadow:0 4px 14px rgba(232,98,44,.35)}\n.card{padding:18px;margin-bottom:16px}\n.card h2{margin:0 0 12px;font-size:16px;font-weight:700}\n.card h2 small{font-weight:500;color:var(--soft);font-size:12.5px;margin-left:6px}\n.card h3{margin:16px 0 8px;font-size:14px;font-weight:700;color:var(--soft);text-transform:uppercase;letter-spacing:.6px}\n.grid{display:grid;gap:14px}\n.kpis{grid-template-columns:repeat(auto-fit,minmax(210px,1fr))}\n.two{grid-template-columns:repeat(auto-fit,minmax(340px,1fr))}\n.kpi{padding:16px 18px}\n.kpi .l{font-size:12.5px;color:var(--soft);font-weight:600;text-transform:uppercase;letter-spacing:.5px}\n.kpi .v{font-size:30px;font-weight:700;margin:2px 0;font-variant-numeric:tabular-nums;letter-spacing:-.5px}\n.kpi .s{font-size:12.5px;color:var(--soft)}\n.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:9px 15px;border-radius:13px;border:1px solid var(--line);background:var(--glass-strong);cursor:pointer;font-weight:600;font-size:14px;min-height:38px;text-decoration:none;color:var(--text)}\n.btn:hover{filter:brightness(.97)}\n.btn:disabled{opacity:.5;cursor:not-allowed}\n.btn.primary{background:linear-gradient(180deg,var(--accent),var(--accent-d));color:var(--accent-t);border-color:transparent;box-shadow:0 4px 14px rgba(232,98,44,.35)}\n.btn.danger{background:var(--bad-bg);color:var(--bad);border-color:transparent}\n.btn.sm{padding:5px 10px;min-height:30px;font-size:13px;border-radius:10px}\n.btn:focus-visible,.inp:focus-visible,nav.tabs a:focus-visible,.chk:focus-visible{outline:3px solid rgba(62,92,118,.55);outline-offset:2px}\n.inp{width:100%;padding:9px 12px;border-radius:12px;border:1px solid var(--line);background:var(--glass-strong);min-height:38px}\nselect.inp{padding-right:28px}\ntextarea.inp{min-height:110px;font-family:var(--mono);font-size:13.5px;resize:vertical}\nlabel.f{display:block;font-size:12.5px;font-weight:600;color:var(--soft);margin:0 0 4px}\n.field{margin-bottom:12px}\n.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}\n.row>.grow{min-width:140px}\n.toolbar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px}\n.toolbar .inp{width:auto;min-width:150px}\n.toolbar .search{flex:1;min-width:200px}\n.chip{display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:700;background:var(--mute-bg);color:var(--soft);white-space:nowrap}\n.chip.ok{background:var(--ok-bg);color:var(--ok)} .chip.warn{background:var(--warn-bg);color:var(--warn)} .chip.bad{background:var(--bad-bg);color:var(--bad)} .chip.info{background:var(--info-bg);color:var(--info)}\n.chip.pro{background:linear-gradient(180deg,var(--accent),var(--accent-d));color:#fff}\n.mono{font-family:var(--mono);font-size:13px}\n.muted{color:var(--soft)} .small{font-size:12.5px}\n.tblwrap{overflow-x:auto;margin:0 -6px}\ntable.tbl{width:100%;border-collapse:collapse;font-size:14px}\n.tbl th{text-align:left;font-size:12px;text-transform:uppercase;letter-spacing:.5px;color:var(--soft);font-weight:700;padding:8px 10px;border-bottom:1px solid var(--line);white-space:nowrap}\n.tbl td{padding:10px;border-bottom:1px solid var(--line);vertical-align:top}\n.tbl tr:last-child td{border-bottom:0}\n.tbl tbody tr.click{cursor:pointer}\n.tbl tbody tr.click:hover{background:var(--mute-bg)}\n.tbl td.num,.tbl th.num{text-align:right;font-variant-numeric:tabular-nums}\n.empty{padding:26px;text-align:center;color:var(--soft)}\n.pager{display:flex;gap:10px;align-items:center;justify-content:flex-end;margin-top:12px;color:var(--soft);font-size:13px}\n.note{padding:12px 14px;border-radius:14px;background:var(--info-bg);color:var(--text);font-size:13.5px;margin-bottom:12px}\n.note.warn{background:var(--warn-bg)} .note.bad{background:var(--bad-bg)} .note.ok{background:var(--ok-bg)}\n.banner{padding:12px 16px;border-radius:16px;font-weight:700;margin-bottom:14px}\n.banner strong{display:block;font-size:15px;letter-spacing:.3px}\n.banner.test{background:var(--warn-bg);color:var(--warn)} .banner.prod{background:var(--bad-bg);color:var(--bad)}\n.kv{display:grid;grid-template-columns:minmax(120px,max-content) 1fr;gap:6px 16px;font-size:14px}\n.kv dt{color:var(--soft);font-weight:600} .kv dd{margin:0;word-break:break-word}\n.chart{display:flex;align-items:stretch;gap:3px;height:150px;padding-top:18px;box-sizing:content-box}\n.chart .bar{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;min-width:0}\n.chart .bar i{display:block;width:100%;background:linear-gradient(180deg,var(--accent),var(--accent-d));border-radius:4px 4px 0 0}\n.chart .bar .val{font-size:11px;color:var(--soft);line-height:1.2;margin-bottom:2px;min-height:13px}\n.axis{display:flex;justify-content:space-between;font-size:11.5px;color:var(--soft);margin-top:8px}\n.codebox{font-family:var(--mono);font-size:15px;letter-spacing:.5px}\n.overlay{position:fixed;inset:0;z-index:50;background:rgba(20,24,30,.45);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);display:flex;align-items:flex-start;justify-content:center;padding:max(20px,env(safe-area-inset-top)) 14px 24px;overflow:auto}\n.modal{width:100%;max-width:640px;padding:20px;margin:auto 0;background:var(--glass-strong)}\n.modal.wide{max-width:980px}\n.modal h2{margin:0 0 12px;font-size:18px}\n.modal .acts{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;margin-top:16px}\n#toasts{position:fixed;z-index:80;left:0;right:0;bottom:max(14px,env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;padding:0 12px}\n.toast{pointer-events:auto;padding:11px 16px;border-radius:14px;background:var(--text);color:var(--bg);font-weight:600;font-size:14px;box-shadow:var(--shadow);max-width:560px}\n.toast.bad{background:var(--bad);color:#fff} .toast.ok{background:var(--ok);color:#fff}\n.spin{display:inline-block;width:18px;height:18px;border-radius:50%;border:3px solid var(--line);border-top-color:var(--accent);animation:sp .8s linear infinite;vertical-align:-3px}\n@keyframes sp{to{transform:rotate(360deg)}}\n.chk{width:18px;height:18px;accent-color:var(--accent)}\n.sub{display:flex;gap:6px;margin-bottom:14px;flex-wrap:wrap}\n.sub a{padding:7px 14px;border-radius:12px;text-decoration:none;color:var(--text);font-weight:600;font-size:14px;background:var(--mute-bg)}\n.sub a[aria-current=\"page\"]{background:var(--text);color:var(--bg)}\n.presets{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px}\n.presets .btn{justify-content:flex-start;text-align:left;height:100%;white-space:normal}\n.logline{font-size:13px;padding:6px 0;border-bottom:1px solid var(--line)}\n@media (max-width:760px){\n  .wrap{padding-left:10px;padding-right:10px}\n  .kpi .v{font-size:26px}\n  .tbl.stack thead{display:none}\n  .tbl.stack,.tbl.stack tbody,.tbl.stack tr,.tbl.stack td{display:block;width:100%}\n  .tbl.stack tr{padding:10px 4px;border-bottom:1px solid var(--line)}\n  .tbl.stack td{border:0;padding:3px 6px;display:flex;justify-content:space-between;gap:12px;text-align:right}\n  .tbl.stack td::before{content:attr(data-label);font-weight:700;font-size:11.5px;text-transform:uppercase;letter-spacing:.4px;color:var(--soft);text-align:left;flex:0 0 38%}\n  .tbl.stack td.noLabel::before{display:none}\n  .tbl.stack td.noLabel{justify-content:flex-start;text-align:left}\n  .chart .bar .val:not(.top){display:none}\n  .chart{gap:2px}\n  .kv{grid-template-columns:1fr}\n  .overlay{padding:10px 8px}\n}\n@media (prefers-reduced-motion:reduce){.spin{animation-duration:2s}}\n</style>\n</head>\n<body>\n<div id=\"blob3\"></div>\n<div class=\"wrap\">\n  <header class=\"top glass\">\n    <div class=\"logo\" aria-hidden=\"true\">S</div>\n    <h1>Stundennachweis · Admin<small id=\"envline\">…</small></h1>\n    <span class=\"grow\"></span>\n    <span id=\"envchip\" class=\"chip\"></span>\n    <button class=\"btn sm\" id=\"themeBtn\" type=\"button\" title=\"Hell/Dunkel umschalten\">◐ Design</button>\n    <a class=\"btn sm\" href=\"/\">Zur App</a>\n    <button class=\"btn sm\" id=\"logoutBtn\" type=\"button\">Abmelden</button>\n  </header>\n  <nav class=\"tabs glass\" id=\"tabs\" aria-label=\"Bereiche\"></nav>\n  <main id=\"view\" aria-live=\"polite\"><div class=\"empty\"><span class=\"spin\"></span> Lade …</div></main>\n</div>\n<div id=\"toasts\" aria-live=\"assertive\"></div>\n<noscript><div style=\"padding:24px;position:relative;z-index:2\">Für den Admin-Bereich wird JavaScript benötigt.</div></noscript>\n<script>\n(function () {\n\"use strict\";\n\n/* ============================================================ Helfer */\nconst $ = (s, r) => (r || document).querySelector(s);\nconst DAY = 86400000, HOUR = 3600000, MIN = 60000;\nfunction h(tag, a, ...kids) {\n  const el = document.createElement(tag);\n  let value;\n  if (a) for (const k of Object.keys(a)) {\n    const v = a[k];\n    if (v == null || v === false) continue;\n    if (k === \"class\") el.className = v;\n    else if (k === \"text\") el.textContent = v;\n    else if (k === \"value\") value = v;\n    else if (k === \"checked\") el.checked = !!v;\n    else if (k === \"disabled\") el.disabled = !!v;\n    else if (k === \"data\") for (const d of Object.keys(v)) el.dataset[d] = v[d];\n    else if (k.slice(0, 2) === \"on\" && typeof v === \"function\") el.addEventListener(k.slice(2), v);\n    else el.setAttribute(k, v === true ? \"\" : String(v));\n  }\n  (function add(list) { for (const c of list) { if (c == null || c === false) continue; if (Array.isArray(c)) add(c); else el.appendChild(c && c.nodeType ? c : document.createTextNode(String(c))); } })(kids);\n  if (value !== undefined) el.value = value;\n  return el;\n}\nconst fmtDT = (ms) => ms ? new Date(ms).toLocaleString(\"de-AT\", { day: \"2-digit\", month: \"2-digit\", year: \"numeric\", hour: \"2-digit\", minute: \"2-digit\" }) : \"–\";\nconst fmtD = (ms) => ms ? new Date(ms).toLocaleDateString(\"de-AT\", { day: \"2-digit\", month: \"2-digit\", year: \"numeric\" }) : \"–\";\nconst money = (cents, cur) => (Number(cents || 0) / 100).toLocaleString(\"de-AT\", { style: \"currency\", currency: cur || \"EUR\" });\nfunction remain(ms) {\n  if (ms == null) return \"–\";\n  if (ms <= 0) return \"abgelaufen\";\n  const d = Math.floor(ms / DAY), hh = Math.floor((ms % DAY) / HOUR), mm = Math.floor((ms % HOUR) / MIN);\n  return d ? d + \" T \" + hh + \" Std\" : hh ? hh + \" Std \" + mm + \" Min\" : mm + \" Min\";\n}\nconst chip = (text, kind) => h(\"span\", { class: \"chip\" + (kind ? \" \" + kind : \"\") }, text);\nconst debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };\nfunction loading() { return h(\"div\", { class: \"empty\" }, h(\"span\", { class: \"spin\" }), \" Lade …\"); }\nasync function copyText(text) {\n  try { await navigator.clipboard.writeText(text); return true; }\n  catch (e) {\n    const ta = h(\"textarea\", { style: \"position:fixed;opacity:0;left:-1000px\" }); ta.value = text; document.body.appendChild(ta); ta.select();\n    let ok = false; try { ok = document.execCommand(\"copy\"); } catch (e2) { ok = false; } ta.remove(); return ok;\n  }\n}\nfunction download(name, text, mime) {\n  const blob = new Blob([text], { type: (mime || \"text/plain\") + \";charset=utf-8\" });\n  const url = URL.createObjectURL(blob);\n  const a = h(\"a\", { href: url, download: name }); document.body.appendChild(a); a.click(); a.remove();\n  setTimeout(() => URL.revokeObjectURL(url), 4000);\n}\nconst csvCell = (v) => { let s = String(v == null ? \"\" : v); if (/^[=+\\-@]/.test(s)) s = \"'\" + s; return '\"' + s.replace(/\"/g, '\"\"') + '\"'; };\nconst toCsv = (rows) => \"﻿\" + rows.map((r) => r.map(csvCell).join(\";\")).join(\"\\r\\n\") + \"\\r\\n\";\nfunction toast(msg, kind) {\n  const t = h(\"div\", { class: \"toast\" + (kind ? \" \" + kind : \"\"), role: \"status\" }, msg);\n  $(\"#toasts\").appendChild(t);\n  setTimeout(() => t.remove(), kind === \"bad\" ? 7000 : 3800);\n}\n\n/* ============================================================ Dialoge */\nfunction modal(title, body, o) {\n  o = o || {};\n  const prevFocus = document.activeElement;\n  const acts = h(\"div\", { class: \"acts\" });\n  const box = h(\"div\", { class: \"modal glass\" + (o.wide ? \" wide\" : \"\"), role: \"dialog\", \"aria-modal\": \"true\", \"aria-label\": title }, h(\"h2\", { text: title }), body, acts);\n  const ov = h(\"div\", { class: \"overlay\" }, box);\n  const ctl = {\n    el: box, close() { ov.remove(); document.removeEventListener(\"keydown\", onKey); if (prevFocus && prevFocus.focus) try { prevFocus.focus(); } catch (e) { /* egal */ } if (o.onClose) o.onClose(); },\n    setActions(list) { acts.textContent = \"\"; for (const a of list) acts.appendChild(h(\"button\", { class: \"btn\" + (a.kind ? \" \" + a.kind : \"\"), type: \"button\", disabled: a.disabled, onclick: () => a.onClick(ctl) }, a.label)); }\n  };\n  function onKey(e) { if (e.key === \"Escape\" && !o.sticky) ctl.close(); }\n  ov.addEventListener(\"mousedown\", (e) => { if (e.target === ov && !o.sticky) ctl.close(); });\n  document.addEventListener(\"keydown\", onKey);\n  ctl.setActions(o.actions || [{ label: \"Schließen\", onClick: (m) => m.close() }]);\n  document.body.appendChild(ov);\n  const f = box.querySelector(\"input,select,textarea,button.primary\"); if (f) f.focus();\n  return ctl;\n}\nfunction confirmBox(title, text, okLabel, danger, extra) {\n  return new Promise((resolve) => {\n    let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };\n    const m = modal(title, h(\"div\", null, h(\"p\", { text }), extra || null), {\n      onClose: () => fin(false),\n      actions: [{ label: \"Abbrechen\", onClick: (mm) => mm.close() }, { label: okLabel || \"OK\", kind: danger ? \"danger\" : \"primary\", onClick: (mm) => { fin(true); mm.close(); } }]\n    });\n    return m;\n  });\n}\n\n/* ============================================================ API */\nclass ApiError extends Error { constructor(status, code, message, data) { super(message); this.status = status; this.code = code; this.data = data || {}; } }\nlet mfaWait = null;\nfunction askMfa() {\n  if (mfaWait) return mfaWait;\n  mfaWait = new Promise((resolve, reject) => {\n    const inp = h(\"input\", { class: \"inp\", type: \"text\", inputmode: \"numeric\", autocomplete: \"one-time-code\", maxlength: \"10\", placeholder: \"6-stelliger Code\", \"aria-label\": \"Zwei-Faktor-Code\" });\n    const err = h(\"div\", { class: \"small\", style: \"color:var(--bad);min-height:20px;margin-top:6px\" });\n    const body = h(\"div\", null, h(\"p\", { text: \"Aus Sicherheitsgründen bitte kurz bestätigen: Code aus deiner Authenticator-App eingeben.\" }), inp, err);\n    const m = modal(\"Sicherheitsbestätigung\", body, { sticky: true, actions: [] });\n    const submit = async () => {\n      err.textContent = \"\";\n      try {\n        const r = await fetch(\"/api/auth/mfa\", { method: \"POST\", credentials: \"same-origin\", headers: { \"content-type\": \"application/json\" }, body: JSON.stringify({ code: inp.value.trim() }) });\n        const j = await r.json().catch(() => null);\n        if (r.ok && j && j.ok) { m.close(); mfaWait = null; resolve(true); return; }\n        err.textContent = (j && j.message) || \"Der Code stimmt nicht.\";\n        if (r.status === 401) { m.close(); mfaWait = null; sessionExpired(); reject(new ApiError(401, \"unauthorized\", \"Sitzung abgelaufen\")); }\n      } catch (e) { err.textContent = \"Keine Verbindung zum Server.\"; }\n    };\n    m.setActions([{ label: \"Bestätigen\", kind: \"primary\", onClick: submit }]);\n    inp.addEventListener(\"keydown\", (e) => { if (e.key === \"Enter\") submit(); });\n  });\n  return mfaWait;\n}\nfunction sessionExpired() {\n  if ($(\"#expired\")) return;\n  document.body.appendChild(h(\"div\", { class: \"overlay\", id: \"expired\" }, h(\"div\", { class: \"modal glass\" }, h(\"h2\", { text: \"Sitzung abgelaufen\" }), h(\"p\", { text: \"Bitte in der App neu anmelden (mit Zwei-Faktor-Code) und den Admin-Bereich danach erneut öffnen.\" }), h(\"div\", { class: \"acts\" }, h(\"a\", { class: \"btn primary\", href: \"/\" }, \"Zur App\")))));\n}\nasync function api(method, path, body, retried) {\n  let res;\n  try {\n    res = await fetch(path, { method, credentials: \"same-origin\", cache: \"no-store\", headers: body !== undefined ? { \"content-type\": \"application/json\" } : {}, body: body !== undefined ? JSON.stringify(body) : undefined });\n  } catch (e) { throw new ApiError(0, \"network\", \"Keine Verbindung zum Server.\"); }\n  let j = null; try { j = await res.json(); } catch (e) { j = null; }\n  if (res.ok && j && j.ok !== false) return j;\n  if (!retried && res.status === 403 && j && j.error === \"mfa_required\" && !j.enroll) { await askMfa(); return api(method, path, body, true); }\n  if (res.status === 401) sessionExpired();\n  throw new ApiError(res.status, (j && j.error) || \"error\", (j && j.message) || \"Das hat nicht geklappt (\" + res.status + \").\", j);\n}\nconst act = async (fn, okMsg) => { try { const r = await fn(); if (okMsg) toast(okMsg, \"ok\"); return r; } catch (e) { toast(e.message || \"Fehler\", \"bad\"); return null; } };\n\n/* ============================================================ gemeinsame Bausteine */\nfunction pager(total, limit, offset, go) {\n  const from = total ? offset + 1 : 0, to = Math.min(total, offset + limit);\n  return h(\"div\", { class: \"pager\" }, h(\"span\", { text: from + \"–\" + to + \" von \" + total }),\n    h(\"button\", { class: \"btn sm\", type: \"button\", disabled: offset <= 0, onclick: () => go(Math.max(0, offset - limit)) }, \"‹ Zurück\"),\n    h(\"button\", { class: \"btn sm\", type: \"button\", disabled: offset + limit >= total, onclick: () => go(offset + limit) }, \"Weiter ›\"));\n}\nfunction kpi(label, value, sub) { return h(\"div\", { class: \"kpi glass\" }, h(\"div\", { class: \"l\", text: label }), h(\"div\", { class: \"v\", text: String(value) }), h(\"div\", { class: \"s\", text: sub || \"\" })); }\nfunction table(heads, rows, o) {\n  o = o || {};\n  const t = h(\"table\", { class: \"tbl stack\" }, h(\"thead\", null, h(\"tr\", null, heads.map((x) => h(\"th\", { class: x.num ? \"num\" : \"\" }, x.label)))), h(\"tbody\", null, rows));\n  return h(\"div\", { class: \"tblwrap\" }, t);\n}\nfunction td(label, content, cls) { return h(\"td\", { \"data-label\": label, class: cls || \"\" }, content); }\nfunction statusChip(u) {\n  if (u.status === \"pending\") return chip(\"unbestätigt\", \"warn\");\n  if (u.status === \"disabled\") return chip(\"gesperrt\", \"bad\");\n  return chip(\"aktiv\", \"ok\");\n}\nfunction planChip(u) {\n  const src = { trial: \"Testphase\", subscription: \"Abo\", license: \"Lizenz\" }[u.proSource] || \"\";\n  return u.plan === \"PRO\" ? h(\"span\", null, h(\"span\", { class: \"chip pro\", text: \"PRO\" }), \" \", h(\"span\", { class: \"small muted\", text: src + (u.permanent ? \" · dauerhaft\" : u.proUntil ? \" · bis \" + fmtD(u.proUntil) : \"\") })) : chip(\"FREE\");\n}\nfunction paypalChip(p) {\n  if (!p) return h(\"span\", { class: \"muted\", text: \"–\" });\n  const m = { active: [\"aktiv\", \"ok\"], approval_pending: [\"wartet\", \"warn\"], payment_failed: [\"Zahlung fehlgeschlagen\", \"bad\"], suspended: [\"pausiert\", \"bad\"], cancelled: [\"gekündigt\", \"info\"], expired: [\"abgelaufen\", \"\"], refunded: [\"erstattet\", \"bad\"] }[p.status] || [p.status, \"\"];\n  return h(\"span\", null, chip(m[0], m[1]), \" \", h(\"span\", { class: \"small muted\", text: (p.plan === \"yearly\" ? \"jährlich\" : \"monatlich\") + (p.paidUntil ? \" · bis \" + fmtD(p.paidUntil) : \"\") }));\n}\nfunction dropboxChip(d) {\n  if (!d || !d.connected) return h(\"span\", { class: \"muted\", text: \"nicht verbunden\" });\n  return h(\"span\", null, chip(d.state === \"active\" ? \"verbunden\" : \"inaktiv\", d.state === \"active\" ? \"ok\" : \"warn\"), \" \", h(\"span\", { class: \"small muted\", text: \"seit \" + fmtD(d.since) }));\n}\nfunction trialCell(t) {\n  if (!t || t.state === \"none\") return h(\"span\", { class: \"muted\", text: \"nicht gestartet\" });\n  if (t.state === \"denied\") return h(\"span\", { class: \"muted\", text: \"nicht gewährt (schon genutzt)\" });\n  return h(\"div\", null, h(\"div\", { text: fmtDT(t.startedAt) + \" → \" + fmtDT(t.endsAt), class: \"small\" }), t.state === \"active\" ? chip(\"noch \" + remain(t.remainingMs), \"ok\") : chip(\"abgelaufen\", \"\"));\n}\n\n/* ============================================================ Übersicht */\nasync function viewOverview(root) {\n  const [ov, st] = await Promise.all([api(\"GET\", \"/api/admin/overview\"), api(\"GET\", \"/api/admin/status\")]);\n  const o = ov.overview, s = st.status;\n  const month = new Date(o.now).toISOString().slice(0, 7);\n  const cur = o.revenue.find((r) => r.month === month);\n  const days = []; const byDay = {}; o.registrations.forEach((r) => { byDay[r.day] = r.n; });\n  for (let i = 29; i >= 0; i--) { const d = new Date(o.now - i * DAY).toISOString().slice(0, 10); days.push({ d, n: byDay[d] || 0 }); }\n  const max = Math.max(1, ...days.map((x) => x.n)), total = days.reduce((a2, x) => a2 + x.n, 0);\n  const short = (iso) => iso.slice(8, 10) + \".\" + iso.slice(5, 7) + \".\";\n  const chart = h(\"div\", { role: \"img\", \"aria-label\": \"Registrierungen pro Tag in den letzten 30 Tagen, insgesamt \" + total },\n    h(\"div\", { class: \"chart\" }, days.map((x) => h(\"div\", { class: \"bar\", title: fmtD(Date.parse(x.d)) + \": \" + x.n }, h(\"span\", { class: \"val\" + (x.n === max && x.n > 0 ? \" top\" : \"\"), text: x.n ? String(x.n) : \"\" }), h(\"i\", { style: \"height:\" + Math.round((x.n / max) * 100) + \"%\" })))),\n    h(\"div\", { class: \"axis\" }, [0, 10, 20, 29].map((i) => h(\"span\", { text: short(days[i].d) }))));\n  const warnings = s.warnings.length ? h(\"div\", { class: \"note warn\" }, h(\"strong\", { text: \"Hinweise zur Einrichtung\" }), h(\"ul\", { style: \"margin:6px 0 0;padding-left:20px\" }, s.warnings.map((w) => h(\"li\", { text: w })))) : h(\"div\", { class: \"note ok\", text: \"Alle wichtigen Einstellungen sind in Ordnung.\" });\n  root.textContent = \"\";\n  root.append(\n    h(\"div\", { class: \"grid kpis\" },\n      kpi(\"Registrierte Nutzer\", o.users.total, \"bestätigt \" + o.users.verified + \" · unbestätigt \" + o.users.pending + (o.users.disabled ? \" · gesperrt \" + o.users.disabled : \"\")),\n      kpi(\"Neu registriert\", o.users.last7 + \" / \" + o.users.last30, \"letzte 7 / 30 Tage\"),\n      kpi(\"Aktive Testphasen\", o.trial.active, \"abgelaufen \" + o.trial.expired + (o.trial.denied ? \" · nicht gewährt \" + o.trial.denied : \"\")),\n      kpi(\"PRO aktiv (gesamt)\", o.pro.total, \"Abo \" + o.pro.bySubscription + \" · Lizenz \" + o.pro.byLicense + \" · plus laufende Testphasen\"),\n      kpi(\"Aktive Abos\", o.pro.activeSubscriptions, \"monatlich \" + o.pro.monthly + \" · jährlich \" + o.pro.yearly),\n      kpi(\"Einnahmen \" + month, money(cur ? cur.cents : 0), (cur ? cur.payments : 0) + \" bestätigte Zahlung(en), brutto\"),\n      kpi(\"Kündigungen (30 Tage)\", o.billing.cancellations30, \"Rückzahlungen (30 Tage): \" + o.billing.refunds30),\n      kpi(\"Zahlungsprobleme\", o.billing.paymentFailedNow, \"Ausfälle in 30 Tagen: \" + o.billing.paymentFailures30),\n      kpi(\"Aktivierungscodes\", o.codes.unused + \" offen\", \"eingelöst \" + o.codes.used + \" · widerrufen \" + o.codes.revoked + \" · gesamt \" + o.codes.total),\n      kpi(\"Dropbox verbunden\", o.dropbox.connected, \"in den letzten 7 Tagen aktiv: \" + o.dropbox.active7)),\n    h(\"div\", { class: \"grid two\", style: \"margin-top:16px\" },\n      h(\"section\", { class: \"card glass\" }, h(\"h2\", null, \"Registrierungen\", h(\"small\", { text: \"letzte 30 Tage · gesamt \" + total })), chart),\n      h(\"section\", { class: \"card glass\" }, h(\"h2\", null, \"Einnahmen pro Monat\", h(\"small\", { text: \"PayPal \" + (o.mode === \"live\" ? \"LIVE\" : \"Sandbox\") })),\n        o.revenue.length ? table([{ label: \"Monat\" }, { label: \"Zahlungen\", num: true }, { label: \"Summe\", num: true }], o.revenue.map((r) => h(\"tr\", null, td(\"Monat\", r.month), td(\"Zahlungen\", r.payments, \"num\"), td(\"Summe\", money(r.cents, r.currency), \"num\")))) : h(\"div\", { class: \"empty\", text: \"Noch keine bestätigten Zahlungen.\" }),\n        h(\"p\", { class: \"small muted\", text: o.revenueNote }))),\n    h(\"section\", { class: \"card glass\", style: \"margin-top:16px\" }, h(\"h2\", null, \"System\", h(\"small\", { text: \"Backend & Datenbank\" })),\n      h(\"div\", { class: \"row\", style: \"margin-bottom:12px\" },\n        chip(\"Datenbank \" + (s.db ? \"OK\" : \"FEHLER\"), s.db ? \"ok\" : \"bad\"), chip(\"Server \" + s.server, \"info\"), chip(\"Umgebung \" + s.environment.toUpperCase(), s.environment === \"production\" ? \"bad\" : \"warn\"),\n        chip(\"PayPal \" + (s.paypal.ready ? \"bereit\" : \"nicht fertig\"), s.paypal.ready ? \"ok\" : \"warn\"), chip(\"E-Mail \" + s.email.mode, s.email.mode === \"resend\" ? \"ok\" : \"warn\")),\n      warnings));\n}\n\n/* ============================================================ Nutzer */\nconst U = { q: \"\", filter: \"\", sort: \"created\", offset: 0, limit: 25 };\nconst FILTERS = [[\"\", \"Alle Nutzer\"], [\"pending\", \"Unbestätigt\"], [\"active\", \"Aktiv\"], [\"disabled\", \"Gesperrt\"], [\"admin\", \"Admins\"], [\"trial\", \"Testphase läuft\"], [\"trial_expired\", \"Testphase abgelaufen\"], [\"pro\", \"PRO (Abo/Lizenz)\"], [\"free\", \"FREE\"], [\"subscribed\", \"Abo aktiv\"], [\"payment_failed\", \"Zahlung fehlgeschlagen\"], [\"cancelled\", \"Abo gekündigt\"], [\"dropbox\", \"Dropbox verbunden\"], [\"nodropbox\", \"ohne Dropbox\"], [\"hascode\", \"Code eingelöst\"]];\nasync function viewUsers(root) {\n  root.textContent = \"\";\n  const list = h(\"div\", null, loading());\n  const search = h(\"input\", { class: \"inp search\", type: \"search\", placeholder: \"Suchen: E-Mail, Name, Kennung, Code …\", value: U.q, \"aria-label\": \"Suche\" });\n  const flt = h(\"select\", { class: \"inp\", \"aria-label\": \"Filter\" }, FILTERS.map((f) => h(\"option\", { value: f[0], text: f[1] })));\n  const srt = h(\"select\", { class: \"inp\", \"aria-label\": \"Sortierung\" }, [[\"created\", \"Neueste zuerst\"], [\"last_login\", \"Letzter Login\"], [\"email\", \"E-Mail A–Z\"], [\"trial_end\", \"Testende\"]].map((f) => h(\"option\", { value: f[0], text: f[1] })));\n  flt.value = U.filter; srt.value = U.sort;\n  async function load() {\n    list.textContent = \"\"; list.appendChild(loading());\n    try {\n      const qs = new URLSearchParams({ q: U.q, filter: U.filter, sort: U.sort, limit: String(U.limit), offset: String(U.offset) });\n      const r = await api(\"GET\", \"/api/admin/users?\" + qs);\n      list.textContent = \"\";\n      if (!r.users.length) { list.appendChild(h(\"div\", { class: \"empty\", text: \"Keine Nutzer gefunden.\" })); return; }\n      list.append(table([{ label: \"Nutzer\" }, { label: \"Registriert\" }, { label: \"Letzter Login\" }, { label: \"Status\" }, { label: \"Testphase\" }, { label: \"Plan\" }, { label: \"PayPal\" }, { label: \"Dropbox\" }, { label: \"Codes\" }],\n        r.users.map((u) => h(\"tr\", { class: \"click\", tabindex: \"0\", data: { id: u.id }, onclick: () => openUser(u.id, load), onkeydown: (e) => { if (e.key === \"Enter\") openUser(u.id, load); } },\n          td(\"Nutzer\", h(\"div\", null, h(\"strong\", { text: u.name || u.email }), u.role === \"admin\" ? [\" \", chip(\"Admin\", \"info\")] : null, h(\"div\", { class: \"small muted\", text: u.name ? u.email : \"\" })), \"noLabel\"),\n          td(\"Registriert\", fmtDT(u.createdAt)), td(\"Letzter Login\", fmtDT(u.lastLoginAt)), td(\"Status\", statusChip(u)), td(\"Testphase\", trialCell(u.trial)), td(\"Plan\", planChip(u)), td(\"PayPal\", paypalChip(u.paypal)), td(\"Dropbox\", dropboxChip(u.dropbox)),\n          td(\"Codes\", u.codes.length ? h(\"span\", { class: \"mono small\", text: u.codes.join(\", \") }) : h(\"span\", { class: \"muted\", text: \"–\" }))))));\n      list.appendChild(pager(r.total, U.limit, U.offset, (o) => { U.offset = o; load(); }));\n    } catch (e) { list.textContent = \"\"; list.appendChild(h(\"div\", { class: \"note bad\", text: e.message })); }\n  }\n  const reload = () => { U.offset = 0; load(); };\n  search.addEventListener(\"input\", debounce(() => { U.q = search.value.trim(); reload(); }, 300));\n  flt.addEventListener(\"change\", () => { U.filter = flt.value; reload(); });\n  srt.addEventListener(\"change\", () => { U.sort = srt.value; reload(); });\n  root.append(h(\"section\", { class: \"card glass\" }, h(\"h2\", null, \"Nutzer\", h(\"small\", { text: \"keine Arbeitszeitdaten – nur Konto, Testphase, Abo, Lizenz, Dropbox-Status\" })),\n    h(\"div\", { class: \"toolbar\" }, search, flt, srt, h(\"button\", { class: \"btn\", type: \"button\", onclick: load }, \"Aktualisieren\")), list));\n  await load();\n}\nasync function openUser(id, onChange) {\n  const body = h(\"div\", null, loading());\n  const m = modal(\"Nutzer\", body, { wide: true });\n  async function load() {\n    try {\n      const d = (await api(\"GET\", \"/api/admin/user?id=\" + encodeURIComponent(id))).user;\n      renderUser(d);\n    } catch (e) { body.textContent = \"\"; body.appendChild(h(\"div\", { class: \"note bad\", text: e.message })); }\n  }\n  function renderUser(d) {\n    body.textContent = \"\";\n    const isLive = d.subscriptions.some((s) => [\"active\", \"payment_failed\", \"suspended\", \"approval_pending\"].indexOf(s.status) >= 0);\n    const run = (fn, ok, closeAfter) => async () => { const r = await act(fn, ok); if (r !== null) { if (onChange) onChange(); if (closeAfter) m.close(); else load(); } };\n    const post = (action, extra) => api(\"POST\", \"/api/admin/user/action\", Object.assign({ userId: d.id, action }, extra || {}));\n    body.appendChild(h(\"div\", null,\n      h(\"div\", { class: \"row\", style: \"margin-bottom:12px\" }, statusChip(d), planChip(d), d.role === \"admin\" ? chip(\"Admin\", \"info\") : null, d.isTest ? chip(\"Testkonto\", \"warn\") : null),\n      h(\"dl\", { class: \"kv\" },\n        h(\"dt\", { text: \"E-Mail\" }), h(\"dd\", { text: d.email }), h(\"dt\", { text: \"Kennung\" }), h(\"dd\", { class: \"mono small\", text: d.id }),\n        h(\"dt\", { text: \"Registriert\" }), h(\"dd\", { text: fmtDT(d.createdAt) }), h(\"dt\", { text: \"E-Mail bestätigt\" }), h(\"dd\", { text: fmtDT(d.verifiedAt) }), h(\"dt\", { text: \"Letzter Login\" }), h(\"dd\", { text: fmtDT(d.lastLoginAt) }),\n        h(\"dt\", { text: \"Testphase\" }), h(\"dd\", null, trialCell(d.trial)), h(\"dt\", { text: \"Dropbox\" }), h(\"dd\", null, dropboxChip(d.dropbox), d.dropbox.sharedId ? h(\"div\", { class: \"small mono\", text: \"freigegebene ID: \" + d.dropbox.sharedId }) : null),\n        h(\"dt\", { text: \"Zwei-Faktor\" }), h(\"dd\", { text: d.totpEnabled ? \"aktiv\" : \"nicht eingerichtet\" }), h(\"dt\", { text: \"Aktive Sitzungen\" }), h(\"dd\", { text: String(d.sessions) })),\n      h(\"h3\", { text: \"Lizenzen\" }),\n      d.licenses.length ? table([{ label: \"Typ\" }, { label: \"Quelle\" }, { label: \"Beginn\" }, { label: \"Ende\" }, { label: \"Status\" }, { label: \"\" }], d.licenses.map((l) => h(\"tr\", null,\n        td(\"Typ\", l.type), td(\"Quelle\", l.source === \"code\" ? \"Code \" + (l.codeHint || \"\") : l.source), td(\"Beginn\", fmtD(l.startsAt)), td(\"Ende\", l.endsAt ? fmtD(l.endsAt) : \"dauerhaft\"),\n        td(\"Status\", l.revokedAt ? chip(\"widerrufen\", \"bad\") : l.active ? chip(\"aktiv\", \"ok\") : chip(\"abgelaufen\", \"\")),\n        td(\"\", l.active ? h(\"button\", { class: \"btn sm danger\", type: \"button\", onclick: async () => { if (await confirmBox(\"Lizenz widerrufen\", \"Der Nutzer verliert PRO aus dieser Lizenz sofort.\", \"Widerrufen\", true)) run(() => api(\"POST\", \"/api/admin/licenses/revoke\", { id: l.id, reason: \"Vom Admin widerrufen\" }), \"Lizenz widerrufen\")(); } }, \"Widerrufen\") : \"\", \"noLabel\")))) : h(\"p\", { class: \"muted\", text: \"Keine Lizenzen.\" }),\n      h(\"h3\", { text: \"Abos & Zahlungen\" }),\n      d.subscriptions.length ? table([{ label: \"Tarif\" }, { label: \"Status\" }, { label: \"Modus\" }, { label: \"Bezahlt bis\" }, { label: \"Zugang bis\" }], d.subscriptions.map((s) => h(\"tr\", null,\n        td(\"Tarif\", s.plan === \"yearly\" ? \"jährlich\" : \"monatlich\"), td(\"Status\", paypalChip({ status: s.status, plan: s.plan })), td(\"Modus\", s.mode), td(\"Bezahlt bis\", fmtDT(s.paidUntil)), td(\"Zugang bis\", fmtDT(s.accessUntil))))) : h(\"p\", { class: \"muted\", text: \"Kein Abo.\" }),\n      d.payments.length ? table([{ label: \"Datum\" }, { label: \"Betrag\", num: true }, { label: \"Status\" }, { label: \"Modus\" }], d.payments.map((p) => h(\"tr\", null, td(\"Datum\", fmtDT(p.paidAt)), td(\"Betrag\", money(p.cents, p.currency), \"num\"), td(\"Status\", chip(p.status === \"completed\" ? \"bestätigt\" : p.status, p.status === \"completed\" ? \"ok\" : \"bad\")), td(\"Modus\", p.mode)))) : null,\n      h(\"h3\", { text: \"Eingelöste Codes\" }),\n      d.redemptions.length ? table([{ label: \"Code\" }, { label: \"Typ\" }, { label: \"Eingelöst am\" }], d.redemptions.map((r) => h(\"tr\", null, td(\"Code\", h(\"span\", { class: \"mono\", text: r.hint })), td(\"Typ\", r.type), td(\"Eingelöst am\", fmtDT(r.at))))) : h(\"p\", { class: \"muted\", text: \"Keine Codes eingelöst.\" }),\n      h(\"h3\", { text: \"Verlauf\" }),\n      h(\"div\", null, d.audit.length ? d.audit.slice(0, 12).map((a) => h(\"div\", { class: \"logline\" }, h(\"span\", { class: \"muted\", text: fmtDT(a.at) + \" · \" }), a.action)) : h(\"p\", { class: \"muted\", text: \"Noch nichts protokolliert.\" })),\n      h(\"h3\", { text: \"Aktionen\" }),\n      h(\"div\", { class: \"row\" },\n        d.status === \"pending\" ? h(\"button\", { class: \"btn\", type: \"button\", onclick: run(() => post(\"verify\"), \"Konto bestätigt – Testphase gestartet\") }, \"Konto manuell bestätigen\") : null,\n        d.status === \"active\" && d.role !== \"admin\" ? h(\"button\", { class: \"btn\", type: \"button\", onclick: async () => { if (await confirmBox(\"Konto sperren\", \"Der Nutzer wird sofort abgemeldet und kann sich nicht mehr anmelden. Seine Daten bleiben erhalten.\", \"Sperren\", true)) run(() => post(\"disable\"), \"Konto gesperrt\")(); } }, \"Sperren\") : null,\n        d.status === \"disabled\" ? h(\"button\", { class: \"btn\", type: \"button\", onclick: run(() => post(\"enable\"), \"Konto entsperrt\") }, \"Entsperren\") : null,\n        d.role !== \"admin\" ? h(\"button\", { class: \"btn\", type: \"button\", onclick: run(() => post(\"revoke_sessions\"), \"Alle Sitzungen beendet\") }, \"Alle Geräte abmelden\") : null,\n        isLive && d.role !== \"admin\" ? h(\"button\", { class: \"btn\", type: \"button\", onclick: async () => { if (await confirmBox(\"Abo beenden\", \"Das Abo wird auch bei PayPal beendet. Der bezahlte Zeitraum bleibt nutzbar.\", \"Abo beenden\", true)) run(() => post(\"cancel_subscription\"), \"Abo beendet\")(); } }, \"Abo beenden\") : null,\n        h(\"button\", { class: \"btn\", type: \"button\", onclick: () => grantDialog(d, () => { if (onChange) onChange(); load(); }) }, \"Lizenz vergeben …\"),\n        d.role !== \"admin\" ? h(\"button\", { class: \"btn danger\", type: \"button\", onclick: () => deleteDialog(d, () => { if (onChange) onChange(); m.close(); }) }, \"Konto löschen …\") : null)));\n    m.el.querySelector(\"h2\").textContent = d.name || d.email;\n  }\n  await load();\n}\nfunction deleteDialog(d, done) {\n  const inp = h(\"input\", { class: \"inp\", type: \"text\", placeholder: d.email, \"aria-label\": \"E-Mail zur Bestätigung\" });\n  const m = modal(\"Konto endgültig löschen\", h(\"div\", null, h(\"p\", { text: \"Alle Kontodaten von \" + d.email + \" werden gelöscht, ein laufendes Abo wird bei PayPal beendet. Zahlungsbelege bleiben ohne Personenbezug erhalten. Das lässt sich nicht rückgängig machen.\" }), h(\"p\", { class: \"small muted\", text: \"Zur Bestätigung die E-Mail-Adresse eintippen:\" }), inp), {\n    actions: [{ label: \"Abbrechen\", onClick: (x) => x.close() }, { label: \"Endgültig löschen\", kind: \"danger\", onClick: async (x) => { if (inp.value.trim().toLowerCase() !== d.email.toLowerCase()) { toast(\"E-Mail stimmt nicht überein.\", \"bad\"); return; } const r = await act(() => api(\"POST\", \"/api/admin/user/action\", { userId: d.id, action: \"delete\" }), \"Konto gelöscht\"); if (r) { x.close(); done(); } } }]\n  });\n  return m;\n}\nfunction grantDialog(d, done) {\n  const type = h(\"input\", { class: \"inp\", type: \"text\", value: \"FRIEND\", maxlength: \"20\", \"aria-label\": \"Art der Lizenz\" });\n  const perm = h(\"input\", { class: \"chk\", type: \"checkbox\", checked: true, id: \"gperm\" });\n  const days = h(\"input\", { class: \"inp\", type: \"number\", min: \"1\", max: \"36500\", value: \"30\", disabled: true, \"aria-label\": \"Tage\" });\n  const note = h(\"input\", { class: \"inp\", type: \"text\", maxlength: \"80\", placeholder: \"Notiz (optional)\" });\n  perm.addEventListener(\"change\", () => { days.disabled = perm.checked; });\n  const body = h(\"div\", null,\n    h(\"p\", { text: \"Lizenz für \" + d.email + \". Lizenzen sind unabhängig von Codes und Abos und bleiben bestehen, bis sie ausläuft oder widerrufen wird.\" }),\n    h(\"div\", { class: \"field\" }, h(\"label\", { class: \"f\", text: \"Art (frei wählbar, z. B. FRIEND, BETA, PRESSE)\" }), type),\n    h(\"div\", { class: \"field row\" }, perm, h(\"label\", { for: \"gperm\", text: \"dauerhaft\" }), h(\"span\", { class: \"grow\" }), h(\"label\", { class: \"f\", style: \"margin:0\", text: \"oder Tage:\" }), h(\"div\", { style: \"width:110px\" }, days)),\n    h(\"div\", { class: \"field\" }, note));\n  modal(\"Lizenz vergeben\", body, { actions: [{ label: \"Abbrechen\", onClick: (x) => x.close() }, { label: \"Vergeben\", kind: \"primary\", onClick: async (x) => { const r = await act(() => api(\"POST\", \"/api/admin/licenses/grant\", { userId: d.id, type: type.value.trim() || \"ADMIN\", permanent: perm.checked, days: perm.checked ? undefined : Number(days.value), note: note.value.trim() }), \"Lizenz vergeben\"); if (r) { x.close(); done(); } } }] });\n}\n\n/* ============================================================ LICENSE & ACTIVATION MANAGER */\nconst C = { sub: \"codes\", q: \"\", type: \"\", status: \"\", batch: \"\", offset: 0, limit: 25, sel: new Set(), created: null, types: [] };\nconst L = { q: \"\", status: \"\", offset: 0, limit: 25 };\nfunction viewCodesRoot(root) {\n  root.textContent = \"\";\n  const subnav = h(\"div\", { class: \"sub\" },\n    h(\"a\", { href: \"#/codes\", \"aria-current\": C.sub === \"codes\" ? \"page\" : null, onclick: (e) => { e.preventDefault(); C.sub = \"codes\"; Promise.resolve(viewCodesRoot(root)).catch((err) => toast(err.message, \"bad\")); } }, \"Aktivierungscodes\"),\n    h(\"a\", { href: \"#/codes\", \"aria-current\": C.sub === \"licenses\" ? \"page\" : null, onclick: (e) => { e.preventDefault(); C.sub = \"licenses\"; Promise.resolve(viewCodesRoot(root)).catch((err) => toast(err.message, \"bad\")); } }, \"Lizenzen\"));\n  const holder = h(\"div\", null);\n  root.append(h(\"h2\", { style: \"margin:0 0 4px;font-size:20px\", text: \"LICENSE & ACTIVATION MANAGER\" }), h(\"p\", { class: \"muted\", style: \"margin:0 0 14px\", text: \"Codes und Lizenzen werden getrennt verwaltet: Wird ein eingelöster Code gelöscht, bleibt die Lizenz des Nutzers bestehen.\" }), subnav, holder);\n  return C.sub === \"codes\" ? viewCodes(holder) : viewLicenses(holder);\n}\nasync function viewCodes(root) {\n  const first = await api(\"GET\", \"/api/admin/codes?limit=1\");\n  C.types = first.types;\n  const typeSel = h(\"select\", { class: \"inp\", id: \"ctype\", \"aria-label\": \"Art des Codes\" }, C.types.map((t) => h(\"option\", { value: t.id, text: t.label + (t.days ? \" – \" + t.days + \" Tage\" : t.id === \"BETA\" ? \" – Dauer einstellbar\" : \" – dauerhaft\") })));\n  const count = h(\"input\", { class: \"inp\", type: \"number\", min: \"1\", max: \"500\", value: \"1\", \"aria-label\": \"Anzahl\" });\n  const uses = h(\"input\", { class: \"inp\", type: \"number\", min: \"1\", max: \"1000\", value: \"1\", \"aria-label\": \"Einlösungen pro Code\" });\n  const betaDays = h(\"input\", { class: \"inp\", type: \"number\", min: \"1\", max: \"3650\", value: \"90\", \"aria-label\": \"Tage\" });\n  const betaPerm = h(\"input\", { class: \"chk\", type: \"checkbox\", id: \"bperm\" });\n  const expires = h(\"input\", { class: \"inp\", type: \"date\", \"aria-label\": \"Code gültig bis\" });\n  const note = h(\"input\", { class: \"inp\", type: \"text\", maxlength: \"80\", placeholder: \"Notiz (z. B. Name oder Anlass)\" });\n  const betaBox = h(\"div\", { class: \"field row\" }, h(\"label\", { class: \"f\", style: \"margin:0\", text: \"Dauer in Tagen:\" }), h(\"div\", { style: \"width:110px\" }, betaDays), betaPerm, h(\"label\", { for: \"bperm\", text: \"dauerhaft\" }));\n  const createdBox = h(\"div\", null);\n  const listBox = h(\"div\", null);\n  const sync = () => { betaBox.style.display = typeSel.value === \"BETA\" ? \"\" : \"none\"; if (Number(uses.value) > 1) { count.value = \"1\"; count.disabled = true; } else count.disabled = false; betaDays.disabled = betaPerm.checked; };\n  [typeSel, uses, betaPerm].forEach((el) => el.addEventListener(\"change\", sync)); uses.addEventListener(\"input\", sync); sync();\n  const create = async () => {\n    const r = await act(() => api(\"POST\", \"/api/admin/codes/create\", { type: typeSel.value, count: Number(count.value), maxUses: Number(uses.value), days: typeSel.value === \"BETA\" ? Number(betaDays.value) : undefined, permanent: typeSel.value === \"BETA\" && betaPerm.checked, note: note.value.trim(), expiresAt: expires.value ? new Date(expires.value + \"T23:59:59\").getTime() : undefined }));\n    if (!r) return;\n    C.created = r; C.sel.clear(); C.batch = \"\"; C.offset = 0; showCreated(); loadList();\n    toast(r.codes.length + (r.codes.length === 1 ? \" Code erzeugt\" : \" Codes erzeugt\"), \"ok\");\n  };\n  function showCreated() {\n    createdBox.textContent = \"\";\n    const r = C.created; if (!r) return;\n    const ta = h(\"textarea\", { class: \"inp\", readonly: true, rows: String(Math.min(12, r.codes.length + 1)), \"aria-label\": \"Erzeugte Codes\" }); ta.value = r.codes.join(\"\\n\");\n    const head = [[\"Code\", \"Typ\", \"Dauer\", \"Einlösungen\", \"Gültig bis\", \"Notiz\", \"Charge\"]];\n    createdBox.append(h(\"div\", { class: \"note ok\" }, h(\"strong\", { text: r.codes.length + \" neue(r) Code(s) – \" + r.label + \" \" }), \"Der Klartext wird nur jetzt angezeigt, gespeichert wird ausschließlich ein Hash. Bitte jetzt kopieren oder exportieren.\"),\n      ta, h(\"div\", { class: \"row\", style: \"margin-top:10px\" },\n        h(\"button\", { class: \"btn primary\", type: \"button\", onclick: async () => toast((await copyText(r.codes.join(\"\\n\"))) ? \"Kopiert\" : \"Kopieren nicht möglich\", \"ok\") }, \"Alle kopieren\"),\n        h(\"button\", { class: \"btn\", type: \"button\", onclick: () => download(\"aktivierungscodes-\" + r.batch + \".txt\", r.codes.join(\"\\r\\n\") + \"\\r\\n\") }, \"Als Textdatei\"),\n        h(\"button\", { class: \"btn\", type: \"button\", onclick: () => download(\"aktivierungscodes-\" + r.batch + \".csv\", toCsv(head.concat(r.codes.map((c) => [c, r.label, r.days ? r.days + \" Tage\" : \"dauerhaft\", r.maxUses, r.expiresAt ? fmtD(r.expiresAt) : \"\", note.value.trim(), r.batch]))), \"text/csv\") }, \"Als CSV\"),\n        h(\"button\", { class: \"btn\", type: \"button\", onclick: () => { C.created = null; showCreated(); } }, \"Ausblenden\")));\n  }\n  const search = h(\"input\", { class: \"inp search\", type: \"search\", placeholder: \"Suchen: Code, Notiz, E-Mail des Einlösers …\", value: C.q, \"aria-label\": \"Suche\" });\n  const ftype = h(\"select\", { class: \"inp\", \"aria-label\": \"Typfilter\" }, h(\"option\", { value: \"\", text: \"Alle Typen\" }), C.types.map((t) => h(\"option\", { value: t.id, text: t.label })));\n  const fstat = h(\"select\", { class: \"inp\", \"aria-label\": \"Statusfilter\" }, [[\"\", \"Alle Status\"], [\"unused\", \"Unbenutzt\"], [\"used\", \"Eingelöst\"], [\"revoked\", \"Widerrufen\"], [\"expired\", \"Abgelaufen\"]].map((x) => h(\"option\", { value: x[0], text: x[1] })));\n  ftype.value = C.type; fstat.value = C.status;\n  async function loadList() {\n    listBox.textContent = \"\"; listBox.appendChild(loading());\n    try {\n      const qs = new URLSearchParams({ q: C.q, type: C.type, status: C.status, batch: C.batch, limit: String(C.limit), offset: String(C.offset) });\n      const r = await api(\"GET\", \"/api/admin/codes?\" + qs);\n      listBox.textContent = \"\";\n      const bar = h(\"div\", { class: \"row\", style: \"margin-bottom:10px\" }, h(\"span\", { class: \"muted\", text: C.sel.size + \" ausgewählt\" }), h(\"span\", { class: \"grow\" }),\n        h(\"button\", { class: \"btn sm\", type: \"button\", disabled: !C.sel.size, onclick: () => revokeDialog() }, \"Widerrufen …\"),\n        h(\"button\", { class: \"btn sm danger\", type: \"button\", disabled: !C.sel.size, onclick: () => deleteCodesDialog() }, \"Löschen …\"),\n        h(\"button\", { class: \"btn sm\", type: \"button\", onclick: exportList }, \"Liste als CSV\"),\n        h(\"button\", { class: \"btn sm\", type: \"button\", onclick: async () => toast((await copyText(r.codes.filter((c) => !C.sel.size || C.sel.has(c.id)).map((c) => c.hint).join(\"\\n\"))) ? \"Kennungen kopiert\" : \"Kopieren nicht möglich\", \"ok\") }, \"Kennungen kopieren\"));\n      if (C.batch) bar.prepend(h(\"span\", null, chip(\"Charge \" + C.batch, \"info\"), \" \", h(\"button\", { class: \"btn sm\", type: \"button\", onclick: () => { C.batch = \"\"; C.offset = 0; loadList(); } }, \"× Filter\")), \" \");\n      listBox.appendChild(bar);\n      if (!r.codes.length) { listBox.appendChild(h(\"div\", { class: \"empty\", text: \"Keine Codes gefunden.\" })); return; }\n      const all = h(\"input\", { class: \"chk\", type: \"checkbox\", \"aria-label\": \"Alle auf dieser Seite auswählen\", checked: r.codes.every((c) => C.sel.has(c.id)) });\n      all.addEventListener(\"change\", () => { r.codes.forEach((c) => all.checked ? C.sel.add(c.id) : C.sel.delete(c.id)); loadList(); });\n      const stMap = { unused: [\"unbenutzt\", \"info\"], used: [\"eingelöst\", \"ok\"], partly: [\"teilweise\", \"warn\"], revoked: [\"widerrufen\", \"bad\"], expired: [\"abgelaufen\", \"\"] };\n      listBox.appendChild(table([{ label: \"\" }, { label: \"Code\" }, { label: \"Typ\" }, { label: \"Dauer\" }, { label: \"Status\" }, { label: \"Nutzung\", num: true }, { label: \"Eingelöst von\" }, { label: \"Notiz\" }, { label: \"Erstellt\" }].map((x, i) => i === 0 ? { label: all } : x),\n        r.codes.map((c) => { const cb = h(\"input\", { class: \"chk\", type: \"checkbox\", checked: C.sel.has(c.id), \"aria-label\": \"Code \" + c.hint + \" auswählen\" }); cb.addEventListener(\"change\", () => { cb.checked ? C.sel.add(c.id) : C.sel.delete(c.id); loadList(); });\n          return h(\"tr\", null, td(\"\", cb, \"noLabel\"), td(\"Code\", h(\"span\", { class: \"mono\", text: c.hint })), td(\"Typ\", c.label), td(\"Dauer\", c.days ? c.days + \" Tage\" : \"dauerhaft\"), td(\"Status\", chip(stMap[c.status][0], stMap[c.status][1])),\n            td(\"Nutzung\", c.uses + \" / \" + c.maxUses, \"num\"),\n            td(\"Eingelöst von\", c.redeemedBy.length ? h(\"div\", null, c.redeemedBy.map((x) => h(\"div\", { class: \"small\" }, x.email, \" \", h(\"span\", { class: \"muted\", text: fmtD(x.at) }), x.licenseRevoked ? [\" \", chip(\"Lizenz widerrufen\", \"bad\")] : null))) : h(\"span\", { class: \"muted\", text: \"–\" })),\n            td(\"Notiz\", c.note || \"\"), td(\"Erstellt\", h(\"div\", null, fmtD(c.createdAt), h(\"div\", null, h(\"button\", { class: \"btn sm\", type: \"button\", title: \"Alle Codes dieser Charge zeigen\", onclick: () => { C.batch = c.batch; C.offset = 0; loadList(); } }, \"Charge \" + c.batch)))));\n        })));\n      listBox.appendChild(pager(r.total, C.limit, C.offset, (o) => { C.offset = o; loadList(); }));\n    } catch (e) { listBox.textContent = \"\"; listBox.appendChild(h(\"div\", { class: \"note bad\", text: e.message })); }\n  }\n  async function exportList() {\n    const qs = new URLSearchParams({ q: C.q, type: C.type, status: C.status, batch: C.batch, limit: \"5000\" });\n    const r = await act(() => api(\"GET\", \"/api/admin/codes?\" + qs)); if (!r) return;\n    const st = { unused: \"unbenutzt\", used: \"eingelöst\", partly: \"teilweise\", revoked: \"widerrufen\", expired: \"abgelaufen\" };\n    download(\"codes-liste.csv\", toCsv([[\"Code (Kennung)\", \"Typ\", \"Dauer\", \"Status\", \"Nutzung\", \"Eingelöst von\", \"Eingelöst am\", \"Notiz\", \"Erstellt\", \"Charge\"]].concat(r.codes.map((c) => [c.hint, c.label, c.days ? c.days + \" Tage\" : \"dauerhaft\", st[c.status], c.uses + \"/\" + c.maxUses, c.redeemedBy.map((x) => x.email).join(\", \"), c.redeemedBy.map((x) => fmtDT(x.at)).join(\", \"), c.note, fmtDT(c.createdAt), c.batch]))), \"text/csv\");\n  }\n  function revokeDialog() {\n    const lic = h(\"input\", { class: \"chk\", type: \"checkbox\", id: \"rlic\" });\n    modal(\"Codes widerrufen\", h(\"div\", null, h(\"p\", { text: C.sel.size + \" Code(s) können danach nicht mehr eingelöst werden.\" }), h(\"div\", { class: \"row\" }, lic, h(\"label\", { for: \"rlic\", text: \"Bereits ausgestellte Lizenzen dieser Codes ebenfalls widerrufen (Nutzer verlieren PRO)\" }))),\n      { actions: [{ label: \"Abbrechen\", onClick: (x) => x.close() }, { label: \"Widerrufen\", kind: \"danger\", onClick: async (x) => { const r = await act(() => api(\"POST\", \"/api/admin/codes/revoke\", { ids: [...C.sel], revokeLicenses: lic.checked })); if (r) { toast(r.revoked + \" Code(s) widerrufen\", \"ok\"); C.sel.clear(); x.close(); loadList(); } } }] });\n  }\n  function deleteCodesDialog() {\n    modal(\"Codes löschen\", h(\"div\", null, h(\"p\", { text: C.sel.size + \" Code(s) werden aus der Liste entfernt.\" }), h(\"div\", { class: \"note\", text: \"Eingelöste Codes: Die damit freigeschalteten Lizenzen bleiben bestehen. Möchtest du auch die Lizenzen entziehen, widerrufe die Codes mit der entsprechenden Option oder die Lizenz im Reiter „Lizenzen“.\" })),\n      { actions: [{ label: \"Abbrechen\", onClick: (x) => x.close() }, { label: \"Löschen\", kind: \"danger\", onClick: async (x) => { const r = await act(() => api(\"POST\", \"/api/admin/codes/delete\", { ids: [...C.sel] })); if (r) { toast(r.deleted + \" Code(s) gelöscht\", \"ok\"); C.sel.clear(); x.close(); loadList(); } } }] });\n  }\n  search.addEventListener(\"input\", debounce(() => { C.q = search.value.trim(); C.offset = 0; loadList(); }, 300));\n  ftype.addEventListener(\"change\", () => { C.type = ftype.value; C.offset = 0; loadList(); });\n  fstat.addEventListener(\"change\", () => { C.status = fstat.value; C.offset = 0; loadList(); });\n  root.append(\n    h(\"section\", { class: \"card glass\" }, h(\"h2\", null, \"Neue Codes erzeugen\", h(\"small\", { text: \"Beispiel: PRO-7KX9-MP42-Q8ZT\" })),\n      h(\"div\", { class: \"grid two\" },\n        h(\"div\", null, h(\"div\", { class: \"field\" }, h(\"label\", { class: \"f\", text: \"Art\" }), typeSel), betaBox, h(\"div\", { class: \"field\" }, h(\"label\", { class: \"f\", text: \"Notiz\" }), note)),\n        h(\"div\", null, h(\"div\", { class: \"row\" }, h(\"div\", { class: \"grow field\" }, h(\"label\", { class: \"f\", text: \"Anzahl (1–500)\" }), count), h(\"div\", { class: \"grow field\" }, h(\"label\", { class: \"f\", text: \"Einlösungen je Code\" }), uses)),\n          h(\"div\", { class: \"field\" }, h(\"label\", { class: \"f\", text: \"Code gültig bis (optional)\" }), expires))),\n      h(\"p\", { class: \"small muted\", text: \"Standard: jeder Code ist nur einmal einlösbar und an das Konto des Einlösers gebunden. Mehrfach nutzbare Codes nur einzeln erzeugen.\" }),\n      h(\"button\", { class: \"btn primary\", type: \"button\", onclick: create }, \"Codes erzeugen\"), createdBox),\n    h(\"section\", { class: \"card glass\" }, h(\"h2\", null, \"Alle Codes\", h(\"small\", { text: \"Klartext wird aus Sicherheitsgründen nicht gespeichert – hier steht nur die Kennung\" })),\n      h(\"div\", { class: \"toolbar\" }, search, ftype, fstat, h(\"button\", { class: \"btn\", type: \"button\", onclick: loadList }, \"Aktualisieren\")), listBox));\n  showCreated();\n  await loadList();\n}\nasync function viewLicenses(root) {\n  const search = h(\"input\", { class: \"inp search\", type: \"search\", placeholder: \"Suchen: E-Mail, Name, Typ, Code …\", value: L.q, \"aria-label\": \"Suche\" });\n  const fstat = h(\"select\", { class: \"inp\", \"aria-label\": \"Statusfilter\" }, [[\"\", \"Alle\"], [\"active\", \"Aktiv\"], [\"expired\", \"Abgelaufen\"], [\"revoked\", \"Widerrufen\"]].map((x) => h(\"option\", { value: x[0], text: x[1] })));\n  fstat.value = L.status;\n  const listBox = h(\"div\", null);\n  async function load() {\n    listBox.textContent = \"\"; listBox.appendChild(loading());\n    try {\n      const qs = new URLSearchParams({ q: L.q, status: L.status, limit: String(L.limit), offset: String(L.offset) });\n      const r = await api(\"GET\", \"/api/admin/licenses?\" + qs);\n      listBox.textContent = \"\";\n      if (!r.licenses.length) { listBox.appendChild(h(\"div\", { class: \"empty\", text: \"Keine Lizenzen gefunden.\" })); return; }\n      listBox.append(table([{ label: \"Nutzer\" }, { label: \"Art\" }, { label: \"Quelle\" }, { label: \"Beginn\" }, { label: \"Ende\" }, { label: \"Status\" }, { label: \"Notiz\" }, { label: \"\" }],\n        r.licenses.map((l) => h(\"tr\", null, td(\"Nutzer\", h(\"div\", null, l.email, h(\"div\", { class: \"small muted\", text: l.name })), \"noLabel\"), td(\"Art\", l.type), td(\"Quelle\", l.source === \"code\" ? h(\"span\", { class: \"mono small\", text: l.codeHint || \"Code\" }) : \"Admin\"),\n          td(\"Beginn\", fmtD(l.startsAt)), td(\"Ende\", l.endsAt ? fmtD(l.endsAt) : \"dauerhaft\"), td(\"Status\", l.revokedAt ? chip(\"widerrufen\", \"bad\") : l.active ? chip(\"aktiv\", \"ok\") : chip(\"abgelaufen\", \"\")), td(\"Notiz\", l.note || l.reason || \"\"),\n          td(\"\", l.active ? h(\"button\", { class: \"btn sm danger\", type: \"button\", onclick: async () => { if (await confirmBox(\"Lizenz widerrufen\", \"Der Nutzer \" + l.email + \" verliert PRO aus dieser Lizenz sofort.\", \"Widerrufen\", true)) { const x = await act(() => api(\"POST\", \"/api/admin/licenses/revoke\", { id: l.id, reason: \"Vom Admin widerrufen\" }), \"Lizenz widerrufen\"); if (x) load(); } } }, \"Widerrufen\") : \"\", \"noLabel\")))));\n      listBox.appendChild(pager(r.total, L.limit, L.offset, (o) => { L.offset = o; load(); }));\n    } catch (e) { listBox.textContent = \"\"; listBox.appendChild(h(\"div\", { class: \"note bad\", text: e.message })); }\n  }\n  search.addEventListener(\"input\", debounce(() => { L.q = search.value.trim(); L.offset = 0; load(); }, 300));\n  fstat.addEventListener(\"change\", () => { L.status = fstat.value; L.offset = 0; load(); });\n  const grant = () => {\n    const q = h(\"input\", { class: \"inp\", type: \"search\", placeholder: \"E-Mail oder Name des Nutzers suchen …\", \"aria-label\": \"Nutzer suchen\" }); const res = h(\"div\", null);\n    const m = modal(\"Lizenz vergeben\", h(\"div\", null, q, res), { actions: [{ label: \"Schließen\", onClick: (x) => x.close() }] });\n    q.addEventListener(\"input\", debounce(async () => {\n      if (q.value.trim().length < 2) { res.textContent = \"\"; return; }\n      const r = await act(() => api(\"GET\", \"/api/admin/users?limit=8&q=\" + encodeURIComponent(q.value.trim()))); if (!r) return;\n      res.textContent = \"\"; r.users.forEach((u) => res.appendChild(h(\"div\", { class: \"row\", style: \"padding:8px 0;border-bottom:1px solid var(--line)\" }, h(\"div\", { class: \"grow\" }, h(\"strong\", { text: u.name || u.email }), h(\"div\", { class: \"small muted\", text: u.email })), h(\"button\", { class: \"btn sm primary\", type: \"button\", onclick: () => { m.close(); grantDialog(u, load); } }, \"Auswählen\"))));\n      if (!r.users.length) res.appendChild(h(\"div\", { class: \"empty\", text: \"Niemand gefunden.\" }));\n    }, 300));\n  };\n  root.append(h(\"section\", { class: \"card glass\" }, h(\"h2\", null, \"Lizenzen\", h(\"small\", { text: \"unabhängig von Codes – bleibt bestehen, auch wenn der Code gelöscht wird\" })),\n    h(\"div\", { class: \"toolbar\" }, search, fstat, h(\"button\", { class: \"btn primary\", type: \"button\", onclick: grant }, \"Lizenz vergeben …\"), h(\"button\", { class: \"btn\", type: \"button\", onclick: load }, \"Aktualisieren\")), listBox));\n  await load();\n}\n\n/* ============================================================ Zahlungen */\nconst P = { status: \"\" };\nasync function viewPayments(root) {\n  const fstat = h(\"select\", { class: \"inp\", \"aria-label\": \"Statusfilter\" }, [[\"\", \"Alle\"], [\"completed\", \"Bestätigt\"], [\"refunded\", \"Erstattet\"], [\"reversed\", \"Rückgebucht\"]].map((x) => h(\"option\", { value: x[0], text: x[1] })));\n  fstat.value = P.status; const box = h(\"div\", null);\n  async function load() {\n    box.textContent = \"\"; box.appendChild(loading());\n    try {\n      const r = await api(\"GET\", \"/api/admin/payments?limit=200\" + (P.status ? \"&status=\" + encodeURIComponent(P.status) : \"\"));\n      box.textContent = \"\";\n      if (!r.payments.length) { box.appendChild(h(\"div\", { class: \"empty\", text: \"Keine Zahlungen.\" })); return; }\n      box.append(table([{ label: \"Datum\" }, { label: \"Nutzer\" }, { label: \"Betrag\", num: true }, { label: \"Status\" }, { label: \"Modus\" }, { label: \"Beleg\" }],\n        r.payments.map((p) => h(\"tr\", null, td(\"Datum\", fmtDT(p.paidAt)), td(\"Nutzer\", p.email), td(\"Betrag\", money(p.cents, p.currency), \"num\"), td(\"Status\", chip(p.status === \"completed\" ? \"bestätigt\" : p.status === \"refunded\" ? \"erstattet\" : p.status, p.status === \"completed\" ? \"ok\" : \"bad\")), td(\"Modus\", p.mode === \"live\" ? chip(\"LIVE\", \"ok\") : chip(p.mode, \"warn\")), td(\"Beleg\", h(\"span\", { class: \"mono small\", text: p.id }))))));\n      box.appendChild(h(\"div\", { class: \"pager\", text: r.total + \" Zahlung(en) insgesamt, die neuesten 200 werden angezeigt.\" }));\n    } catch (e) { box.textContent = \"\"; box.appendChild(h(\"div\", { class: \"note bad\", text: e.message })); }\n  }\n  fstat.addEventListener(\"change\", () => { P.status = fstat.value; load(); });\n  root.textContent = \"\";\n  root.append(h(\"section\", { class: \"card glass\" }, h(\"h2\", null, \"Zahlungen\", h(\"small\", { text: \"nur von PayPal per Webhook bestätigte Zahlungen\" })), h(\"div\", { class: \"toolbar\" }, fstat, h(\"button\", { class: \"btn\", type: \"button\", onclick: load }, \"Aktualisieren\")), box));\n  await load();\n}\n\n/* ============================================================ Protokoll */\nconst A = { q: \"\", kind: \"\" };\nasync function viewAudit(root) {\n  const search = h(\"input\", { class: \"inp search\", type: \"search\", placeholder: \"Suchen in Aktion und Details …\", value: A.q, \"aria-label\": \"Suche\" });\n  const kind = h(\"select\", { class: \"inp\", \"aria-label\": \"Art\" }, [[\"\", \"Alle\"], [\"admin\", \"Admin\"], [\"user\", \"Nutzer\"], [\"webhook\", \"PayPal\"], [\"system\", \"System\"], [\"testlab\", \"Testlabor\"]].map((x) => h(\"option\", { value: x[0], text: x[1] })));\n  kind.value = A.kind; const box = h(\"div\", null);\n  async function load() {\n    box.textContent = \"\"; box.appendChild(loading());\n    try {\n      const r = await api(\"GET\", \"/api/admin/audit?limit=200&q=\" + encodeURIComponent(A.q) + \"&kind=\" + encodeURIComponent(A.kind));\n      box.textContent = \"\";\n      if (!r.entries.length) { box.appendChild(h(\"div\", { class: \"empty\", text: \"Keine Einträge.\" })); return; }\n      box.append(table([{ label: \"Zeit\" }, { label: \"Art\" }, { label: \"Akteur\" }, { label: \"Aktion\" }, { label: \"Ziel\" }, { label: \"Details\" }],\n        r.entries.map((e) => h(\"tr\", null, td(\"Zeit\", fmtDT(e.at)), td(\"Art\", chip(e.kind, e.kind === \"admin\" ? \"info\" : e.kind === \"testlab\" ? \"warn\" : \"\")), td(\"Akteur\", e.actor || \"–\"), td(\"Aktion\", h(\"span\", { class: \"mono small\", text: e.action })), td(\"Ziel\", h(\"span\", { class: \"mono small\", text: e.target ? String(e.target).slice(0, 14) : \"–\" })), td(\"Details\", h(\"span\", { class: \"small muted\", title: e.detail || \"\", text: e.detail ? String(e.detail).slice(0, 110) : \"\" }))))));\n    } catch (e) { box.textContent = \"\"; box.appendChild(h(\"div\", { class: \"note bad\", text: e.message })); }\n  }\n  search.addEventListener(\"input\", debounce(() => { A.q = search.value.trim(); load(); }, 300)); kind.addEventListener(\"change\", () => { A.kind = kind.value; load(); });\n  root.textContent = \"\";\n  root.append(h(\"section\", { class: \"card glass\" }, h(\"h2\", null, \"Protokoll\", h(\"small\", { text: \"Anmeldungen, Admin-Aktionen, Zahlungen, Testlabor – ohne Passwörter und Codes im Klartext\" })), h(\"div\", { class: \"toolbar\" }, search, kind, h(\"button\", { class: \"btn\", type: \"button\", onclick: load }, \"Aktualisieren\")), box));\n  await load();\n}\n\n/* ============================================================ System */\nasync function viewSystem(root) {\n  const r = await api(\"GET\", \"/api/admin/status\"); const s = r.status;\n  const yn = (v, okText, badText) => chip(v ? okText || \"ja\" : badText || \"nein\", v ? \"ok\" : \"bad\");\n  async function setup() {\n    const x = await act(() => api(\"POST\", \"/api/admin/paypal/setup\"));\n    if (x) { toast(x.created.length ? \"Angelegt: \" + x.created.join(\", \") : \"PayPal war schon vollständig eingerichtet\", \"ok\"); viewSystem(root); }\n  }\n  root.textContent = \"\";\n  root.append(\n    h(\"section\", { class: \"card glass\" }, h(\"h2\", { text: \"Backend & Datenbank\" }),\n      h(\"dl\", { class: \"kv\" },\n        h(\"dt\", { text: \"Server\" }), h(\"dd\", { text: \"Version \" + s.server + \" · Zeit \" + fmtDT(s.time) }),\n        h(\"dt\", { text: \"Umgebung\" }), h(\"dd\", null, chip(s.environment.toUpperCase(), s.environment === \"production\" ? \"bad\" : \"warn\"), \" Datenbank-Kennung: \", chip(String(s.dbEnvironment).toUpperCase(), s.dbEnvironment === s.environment ? \"ok\" : \"bad\")),\n        h(\"dt\", { text: \"Datenbank\" }), h(\"dd\", null, yn(s.db, \"erreichbar\", \"Fehler\"), \" Schema-Version \" + (s.schema || \"?\")),\n        h(\"dt\", { text: \"E-Mail-Versand\" }), h(\"dd\", null, chip(s.email.mode, s.email.mode === \"resend\" ? \"ok\" : \"warn\"), \" Absender \" + (s.email.from ? \"gesetzt\" : \"fehlt\")),\n        h(\"dt\", { text: \"Roboter-Schutz\" }), h(\"dd\", null, yn(s.turnstile, \"Turnstile aktiv\", \"aus\")),\n        h(\"dt\", { text: \"KI-Anbieter\" }), h(\"dd\", { text: s.ai ? String(s.ai) : \"nicht eingerichtet\" })),\n      h(\"h3\", { text: \"Geheimnisse (Werte werden nie angezeigt)\" }),\n      h(\"div\", { class: \"row\" }, [[\"Pepper\", s.secrets.pepper], [\"Ticket-Schlüssel\", s.secrets.ticketKey], [\"Resend-Schlüssel\", s.secrets.resend], [\"PayPal-Zugang\", s.secrets.paypal]].map((x) => chip(x[0] + (x[1] ? \" ✓\" : \" fehlt\"), x[1] ? \"ok\" : \"bad\"))),\n      h(\"p\", { class: \"small muted\", text: \"Angezeigt wird nur, ob ein Geheimnis gesetzt ist.\" })),\n    h(\"section\", { class: \"card glass\" }, h(\"h2\", null, \"PayPal\", h(\"small\", { text: s.paypal.mode === \"live\" ? \"LIVE – echtes Geld\" : \"Sandbox – Testgeld\" })),\n      h(\"div\", { class: \"row\", style: \"margin-bottom:10px\" }, chip(s.paypal.mode === \"live\" ? \"LIVE\" : \"SANDBOX\", s.paypal.mode === \"live\" ? \"bad\" : \"warn\"), yn(s.paypal.keys, \"Zugangsdaten\", \"Zugangsdaten fehlen\"), yn(s.paypal.planMonthly && s.paypal.planYearly, \"Tarife\", \"Tarife fehlen\"), yn(s.paypal.webhook, \"Webhook\", \"Webhook fehlt\")),\n      h(\"p\", { class: \"small muted\", text: \"Monatlich 3,49 € und jährlich 34,90 €. PRO wird erst freigeschaltet, wenn PayPal die Zahlung serverseitig bestätigt. Sandbox und Live sind strikt getrennt: Diese Umgebung spricht nur mit \" + (s.paypal.mode === \"live\" ? \"dem Live-PayPal.\" : \"der PayPal-Sandbox.\") }),\n      h(\"button\", { class: \"btn primary\", type: \"button\", onclick: setup }, \"PayPal einrichten / prüfen\"),\n      h(\"h3\", { text: \"Webhook-Aktivität (24 Stunden)\" }),\n      h(\"div\", { class: \"row\" }, Object.keys(s.webhooks24h).length ? Object.keys(s.webhooks24h).map((k) => chip(k + \": \" + s.webhooks24h[k], k === \"error\" ? \"bad\" : k === \"done\" ? \"ok\" : \"\")) : chip(\"keine Meldungen\")), h(\"p\", { class: \"small muted\", text: \"Letzte Meldung: \" + fmtDT(s.lastWebhookAt) })),\n    h(\"section\", { class: \"card glass\" }, h(\"h2\", { text: \"Hinweise\" }), s.warnings.length ? h(\"ul\", { style: \"margin:0;padding-left:20px\" }, s.warnings.map((w) => h(\"li\", { text: w }))) : h(\"div\", { class: \"note ok\", text: \"Keine offenen Hinweise.\" })),\n    h(\"section\", { class: \"card glass\" }, h(\"h2\", { text: \"Datenschutz in Kürze\" }), h(\"p\", { class: \"small muted\", text: \"Auf dem Server liegen nur Konto-, Lizenz-, Zahlungs- und Protokolldaten. Arbeitszeitdaten, Fotos und Dokumente bleiben auf den Geräten der Nutzer bzw. in deren eigener Dropbox. Dropbox-Zugangsschlüssel werden nicht auf dem Server gespeichert; der Server kennt nur den Verbindungsstatus.\" })));\n}\n\n/* ============================================================ TRIAL & SUBSCRIPTION TEST LAB */\nconst T = { shown: {} };           // Zugangsdaten frisch erzeugter Testkonten (nur im Speicher dieser Seite)\nasync function viewTestlab(root) {\n  let st;\n  try { st = await api(\"GET\", \"/api/admin/testlab/state\"); }\n  catch (e) { root.textContent = \"\"; root.append(h(\"div\", { class: \"banner prod\", text: \"Das Testlabor ist in dieser Umgebung gesperrt.\" }), h(\"p\", { class: \"muted\", text: \"Das ist Absicht: Es gibt das Testlabor nur in Staging/Test – nie in der Produktion.\" })); return; }\n  const lab = (body, okMsg) => act(() => api(\"POST\", \"/api/admin/testlab/action\", body), okMsg);\n  const refresh = () => viewTestlab(root);\n  const sim = st.offsetMs;\n  const time = h(\"div\", { class: \"card glass\" }, h(\"h2\", null, \"Zeitsimulation\", h(\"small\", { text: \"wirkt nur auf Testkonten\" })),\n    h(\"dl\", { class: \"kv\" }, h(\"dt\", { text: \"Echte Zeit\" }), h(\"dd\", { text: fmtDT(st.realNow) }), h(\"dt\", { text: \"Simulierte Zeit\" }), h(\"dd\", null, h(\"strong\", { text: fmtDT(st.simulatedNow) }), \" \", sim ? chip((sim > 0 ? \"+\" : \"−\") + remain(Math.abs(sim)), \"warn\") : chip(\"keine Verschiebung\", \"ok\"))),\n    h(\"div\", { class: \"row\", style: \"margin-top:12px\" }, [[\"+1 Std\", HOUR], [\"+1 Tag\", DAY], [\"+7 Tage\", 7 * DAY], [\"+30 Tage\", 30 * DAY], [\"−1 Tag\", -DAY]].map((x) => h(\"button\", { class: \"btn sm\", type: \"button\", onclick: async () => { if (await lab({ action: \"advance_time\", ms: x[1] }, \"Zeit verschoben\")) refresh(); } }, x[0])),\n      h(\"button\", { class: \"btn sm danger\", type: \"button\", disabled: !sim, onclick: async () => { if (await lab({ action: \"reset_time\" }, \"Zurück auf echte Zeit\")) refresh(); } }, \"Zurück auf echte Zeit\")));\n  const minutes = h(\"input\", { class: \"inp\", type: \"number\", min: \"1\", max: \"10000\", value: \"5\", style: \"width:90px\", \"aria-label\": \"Minuten Restzeit\" });\n  const created = h(\"div\", null);\n  const showCreds = (u) => { T.shown[u.id] = u; created.textContent = \"\"; created.append(h(\"div\", { class: \"note ok\" }, h(\"strong\", { text: \"Testkonto erstellt: \" }), h(\"span\", { class: \"mono\", text: u.email }), \" Passwort: \", h(\"span\", { class: \"mono\", text: u.password }), \" \", h(\"button\", { class: \"btn sm\", type: \"button\", onclick: async () => toast((await copyText(u.email + \"\\n\" + u.password)) ? \"Zugangsdaten kopiert\" : \"Kopieren nicht möglich\", \"ok\") }, \"Kopieren\"), h(\"div\", { class: \"small\", text: \"Damit kann man sich in der App (auch auf dem Handy) anmelden. Das Passwort wird nur jetzt angezeigt.\" }))); };\n  const presets = h(\"div\", { class: \"presets\" }, Object.keys(st.presets).map((k) => h(\"button\", { class: \"btn\", type: \"button\", onclick: async () => { const r = await lab({ action: \"create_user\", preset: k, minutes: Number(minutes.value) || 5 }); if (r) { showCreds(r); toast(\"Testkonto erstellt\", \"ok\"); refreshList(); } } }, st.presets[k])));\n  const listBox = h(\"div\", null);\n  async function refreshList() { try { const s2 = await api(\"GET\", \"/api/admin/testlab/state\"); st = s2; renderList(); } catch (e) { /* bleibt */ } }\n  function renderList() {\n    listBox.textContent = \"\";\n    if (!st.users.length) { listBox.appendChild(h(\"div\", { class: \"empty\", text: \"Noch keine Testkonten. Oben eine Vorlage wählen.\" })); return; }\n    listBox.append(table([{ label: \"Testkonto\" }, { label: \"Plan\" }, { label: \"Testphase (simuliert)\" }, { label: \"Abo\" }, { label: \"Dropbox\" }, { label: \"\" }], st.users.map((u) => h(\"tr\", null,\n      td(\"Testkonto\", h(\"div\", null, h(\"strong\", { text: u.name }), h(\"div\", { class: \"small mono muted\", text: u.email }), T.shown[u.id] ? h(\"div\", { class: \"small mono\", text: \"Passwort: \" + T.shown[u.id].password }) : null), \"noLabel\"), td(\"Plan\", planChip(u)),\n      td(\"Testphase\", trialCell(u.trial)), td(\"Abo\", paypalChip(u.paypal)), td(\"Dropbox\", dropboxChip(u.dropbox)),\n      td(\"\", h(\"button\", { class: \"btn sm\", type: \"button\", onclick: () => labUserDialog(u) }, \"Steuern …\"), \"noLabel\")))));\n  }\n  function labUserDialog(u) {\n    const min = h(\"input\", { class: \"inp\", type: \"number\", min: \"0\", value: \"5\", style: \"width:90px\", \"aria-label\": \"Minuten\" });\n    const plan = h(\"select\", { class: \"inp\", style: \"width:auto\", \"aria-label\": \"Tarif\" }, h(\"option\", { value: \"monthly\", text: \"monatlich\" }), h(\"option\", { value: \"yearly\", text: \"jährlich\" }));\n    const code = h(\"input\", { class: \"inp\", type: \"text\", placeholder: \"PRO-XXXX-XXXX-XXXX\", \"aria-label\": \"Code\" });\n    const result = h(\"div\", { class: \"small\", style: \"margin-top:8px\" });\n    const doit = (body, ok) => async () => { const r = await lab(Object.assign({ userId: u.id }, body), ok); if (r) { await refreshList(); result.textContent = \"\"; if (r.redeemError) { result.className = \"note bad\"; result.textContent = \"Fehlgeschlagen: \" + r.redeemError.message + \" (\" + r.redeemError.error + \")\"; } else if (r.redeemed) { result.className = \"note ok\"; result.textContent = \"Code eingelöst.\"; } else if (r.password) { result.className = \"note ok\"; result.textContent = \"Neues Passwort: \" + r.password; T.shown[u.id] = Object.assign({}, u, { password: r.password }); } } };\n    const pay = (step, label) => h(\"button\", { class: \"btn sm\", type: \"button\", onclick: async () => { const r = await lab({ action: \"payment\", userId: u.id, step, plan: plan.value }, label); if (r) refreshList(); } }, label);\n    modal(\"Testkonto steuern: \" + u.name, h(\"div\", null,\n      h(\"p\", { class: \"small mono muted\", text: u.email }),\n      h(\"h3\", { text: \"Testphase\" }), h(\"div\", { class: \"row\" }, min, h(\"span\", { text: \"Minuten Restzeit\" }), h(\"button\", { class: \"btn sm\", type: \"button\", onclick: doit({ action: \"set_trial_minutes\", minutes: Number(min.value) }, \"Restzeit gesetzt\") }, \"Setzen\"), h(\"button\", { class: \"btn sm danger\", type: \"button\", onclick: doit({ action: \"expire_trial\" }, \"Testphase abgelaufen\") }, \"Jetzt ablaufen lassen\")),\n      h(\"h3\", { text: \"Abo (simuliert, kein PayPal)\" }), h(\"div\", { class: \"row\" }, plan, pay(\"subscribe\", \"Abo starten\"), pay(\"pay\", \"Zahlung erfolgreich\"), pay(\"renew\", \"Verlängerung\"), pay(\"fail\", \"Zahlung fehlgeschlagen\"), pay(\"cancel\", \"Kündigen\"), pay(\"refund\", \"Zurückerstatten\"), pay(\"expire\", \"Ablaufen lassen\")),\n      h(\"h3\", { text: \"Code einlösen\" }), h(\"div\", { class: \"row\" }, h(\"div\", { class: \"grow\" }, code), h(\"button\", { class: \"btn sm primary\", type: \"button\", onclick: async () => { await doit({ action: \"redeem_code\", code: code.value.trim() }, null)(); } }, \"Einlösen\")),\n      h(\"h3\", { text: \"Dropbox & Konto\" }), h(\"div\", { class: \"row\" }, h(\"button\", { class: \"btn sm\", type: \"button\", onclick: doit({ action: \"dropbox\", connected: true }, \"Dropbox verbunden\") }, \"Dropbox verbinden\"), h(\"button\", { class: \"btn sm\", type: \"button\", onclick: doit({ action: \"dropbox\", connected: true, shared: true }, \"Dropbox verbunden und freigegeben\") }, \"… und ID freigeben\"), h(\"button\", { class: \"btn sm\", type: \"button\", onclick: doit({ action: \"dropbox\", connected: false }, \"Dropbox getrennt\") }, \"Trennen\"), h(\"button\", { class: \"btn sm\", type: \"button\", onclick: doit({ action: \"reset_password\" }, \"Passwort zurückgesetzt\") }, \"Passwort zurücksetzen\"),\n        h(\"button\", { class: \"btn sm danger\", type: \"button\", onclick: async () => { if (await confirmBox(\"Testkonto löschen\", \"Das Testkonto wird gelöscht.\", \"Löschen\", true)) { const r = await lab({ action: \"delete_user\", userId: u.id }, \"Testkonto gelöscht\"); if (r) { refreshList(); } } } }, \"Löschen\")),\n      result), { wide: true });\n  }\n  const genType = h(\"select\", { class: \"inp\", style: \"width:auto\", \"aria-label\": \"Code-Art\" }, [[\"LIFETIME\", \"LIFETIME PRO\"], [\"ONE_YEAR\", \"ONE YEAR PRO\"], [\"THIRTY_DAYS\", \"30 DAYS PRO\"], [\"FRIEND\", \"FRIEND LICENSE\"], [\"BETA\", \"BETA TESTER\"]].map((x) => h(\"option\", { value: x[0], text: x[1] })));\n  const genCount = h(\"input\", { class: \"inp\", type: \"number\", min: \"1\", max: \"50\", value: \"3\", style: \"width:80px\", \"aria-label\": \"Anzahl\" });\n  const genOut = h(\"div\", null);\n  const codesBox = h(\"div\", null);\n  function renderCodes() {\n    codesBox.textContent = \"\";\n    if (!st.codes.length) { codesBox.appendChild(h(\"div\", { class: \"empty\", text: \"Keine Testcodes.\" })); return; }\n    codesBox.append(table([{ label: \"Code\" }, { label: \"Typ\" }, { label: \"Status\" }, { label: \"\" }], st.codes.map((c) => h(\"tr\", null, td(\"Code\", h(\"span\", { class: \"mono\", text: c.hint })), td(\"Typ\", c.label), td(\"Status\", chip(c.status, c.status === \"unused\" ? \"info\" : c.status === \"revoked\" ? \"bad\" : \"ok\")),\n      td(\"\", c.status !== \"revoked\" ? h(\"button\", { class: \"btn sm danger\", type: \"button\", onclick: async () => { if (await lab({ action: \"revoke_code\", ids: [c.id] }, \"Testcode widerrufen\")) { await refreshList(); renderCodes(); } } }, \"Widerrufen\") : \"\", \"noLabel\")))));\n  }\n  const log = h(\"div\", null, st.log.length ? st.log.map((l) => h(\"div\", { class: \"logline\" }, h(\"span\", { class: \"muted\", text: fmtDT(l.at) + \" · \" }), h(\"span\", { class: \"mono\", text: l.action }), l.detail ? h(\"span\", { class: \"muted small\", text: \" \" + String(l.detail).slice(0, 90) }) : null)) : h(\"div\", { class: \"muted\", text: \"Noch nichts protokolliert.\" }));\n  root.textContent = \"\";\n  root.append(\n    h(\"h2\", { style: \"margin:0 0 4px;font-size:20px\", text: \"TRIAL & SUBSCRIPTION TEST LAB\" }),\n    h(\"div\", { class: \"banner test\", role: \"note\" }, h(\"strong\", { text: \"TESTUMGEBUNG (\" + st.environment.toUpperCase() + \")\" }), h(\"span\", { style: \"font-weight:500\", text: \"Simulierte Zeit und Zahlungen wirken nur auf Testkonten. Echte Konten, die echte Serverzeit und die Produktion bleiben unberührt. PayPal wird hier nie aufgerufen.\" })),\n    time,\n    h(\"section\", { class: \"card glass\" }, h(\"h2\", null, \"Testkonto erstellen\", h(\"small\", { text: \"Vorlage wählen – das Konto ist sofort in diesem Zustand\" })), h(\"div\", { class: \"row\", style: \"margin-bottom:10px\" }, h(\"span\", { class: \"muted\", text: \"Für „wenige Minuten Restzeit“:\" }), minutes, h(\"span\", { class: \"muted\", text: \"Minuten\" })), presets, h(\"div\", { style: \"margin-top:12px\" }, created)),\n    h(\"section\", { class: \"card glass\" }, h(\"h2\", null, \"Testkonten\", h(\"small\", { text: \"mit Zugangsdaten anmelden, dann hier Zustände durchspielen\" })), listBox),\n    h(\"section\", { class: \"card glass\" }, h(\"h2\", { text: \"Testcodes\" }), h(\"div\", { class: \"row\", style: \"margin-bottom:10px\" }, genType, genCount, h(\"button\", { class: \"btn primary\", type: \"button\", onclick: async () => { const r = await lab({ action: \"generate_code\", type: genType.value, count: Number(genCount.value) || 1 }, \"Testcodes erzeugt\"); if (r) { genOut.textContent = \"\"; genOut.append(h(\"div\", { class: \"note ok\" }, h(\"strong\", { text: \"Neue Testcodes: \" }), h(\"span\", { class: \"mono\", text: r.codes.join(\"  \") }), \" \", h(\"button\", { class: \"btn sm\", type: \"button\", onclick: async () => toast((await copyText(r.codes.join(\"\\n\"))) ? \"Kopiert\" : \"Kopieren nicht möglich\", \"ok\") }, \"Kopieren\"))); await refreshList(); renderCodes(); } } }, \"Testcodes erzeugen\")), genOut, codesBox,\n      h(\"p\", { class: \"small muted\", text: \"Zum Prüfen von ungültigen, bereits eingelösten oder widerrufenen Codes: Testcode erzeugen, bei einem Testkonto einlösen („Steuern …“), dann widerrufen und erneut versuchen.\" })),\n    h(\"section\", { class: \"card glass\" }, h(\"h2\", { text: \"Protokoll des Testlabors\" }), log),\n    h(\"section\", { class: \"card glass\" }, h(\"h2\", { text: \"Aufräumen\" }), h(\"p\", { class: \"muted\", text: \"Löscht alle Testkonten, Testcodes und Testzahlungen und setzt die simulierte Zeit zurück. Echte Daten bleiben unberührt.\" }),\n      h(\"button\", { class: \"btn danger\", type: \"button\", onclick: async () => { if (await confirmBox(\"Alles zurücksetzen\", \"Alle Testkonten, Testcodes und Testzahlungen werden gelöscht.\", \"Alles zurücksetzen\", true)) { const r = await lab({ action: \"reset_all\" }); if (r) { T.shown = {}; toast(r.deleted + \" Testkonto/-konten gelöscht\", \"ok\"); refresh(); } } } }, \"Alle Testdaten zurücksetzen\")));\n  renderList(); renderCodes();\n}\n\n/* ============================================================ Rahmen: Navigation, Thema, Start */\nconst VIEWS = { overview: [\"Übersicht\", viewOverview], users: [\"Nutzer\", viewUsers], codes: [\"Lizenzen & Codes\", viewCodesRoot], payments: [\"Zahlungen\", viewPayments], audit: [\"Protokoll\", viewAudit], system: [\"System\", viewSystem], testlab: [\"Testlabor\", viewTestlab] };\nlet current = null, token = 0, hasLab = false;\nasync function show() {\n  let key = (location.hash.replace(/^#\\/?/, \"\") || \"overview\").split(\"/\")[0];\n  if (!VIEWS[key] || (key === \"testlab\" && !hasLab)) key = \"overview\";\n  current = key;\n  const nav = $(\"#tabs\"); nav.textContent = \"\";\n  for (const k of Object.keys(VIEWS)) { if (k === \"testlab\" && !hasLab) continue; nav.appendChild(h(\"a\", { href: \"#/\" + k, \"aria-current\": k === key ? \"page\" : null }, VIEWS[k][0])); }\n  if (hasLab) nav.appendChild(h(\"a\", { href: \"/entwickler\", title: \"Entwickler-Modus: Schlüssel erzeugen, Einrichtung prüfen (nur Testumgebung)\" }, \"Entwickler ↗\"));   // eigene Seite, nicht in der Produktion\n  const root = $(\"#view\"); const my = ++token;\n  root.textContent = \"\"; root.appendChild(loading());\n  const box = h(\"div\", null);\n  try { await VIEWS[key][1](box); }\n  catch (e) { box.textContent = \"\"; box.appendChild(h(\"div\", { class: \"note bad\", text: e.message || \"Fehler\" })); }\n  if (my === token) { root.textContent = \"\"; root.appendChild(box); }\n}\nfunction theme(t) { try { if (t) localStorage.setItem(\"adm-theme\", t); else t = localStorage.getItem(\"adm-theme\"); } catch (e) { /* kein Speicher */ } if (t === \"light\" || t === \"dark\") document.documentElement.setAttribute(\"data-theme\", t); }\nasync function start() {\n  theme();\n  $(\"#themeBtn\").addEventListener(\"click\", () => { const dark = document.documentElement.getAttribute(\"data-theme\") === \"dark\" || (!document.documentElement.getAttribute(\"data-theme\") && matchMedia(\"(prefers-color-scheme: dark)\").matches); theme(dark ? \"light\" : \"dark\"); });\n  $(\"#logoutBtn\").addEventListener(\"click\", async () => { try { await api(\"POST\", \"/api/auth/logout\", {}); } catch (e) { /* egal */ } location.href = \"/\"; });\n  try {\n    const cfg = await (await fetch(\"/api/config\", { cache: \"no-store\", credentials: \"same-origin\" })).json();\n    hasLab = !!cfg.testLab;\n    $(\"#envline\").textContent = \"Umgebung \" + String(cfg.environment).toUpperCase() + \" · Server \" + cfg.version;\n    const c = $(\"#envchip\"); c.textContent = cfg.environment === \"production\" ? \"PRODUKTION\" : \"TEST/STAGING\"; c.className = \"chip \" + (cfg.environment === \"production\" ? \"bad\" : \"warn\");\n  } catch (e) { $(\"#envline\").textContent = \"Server nicht erreichbar\"; }\n  window.addEventListener(\"hashchange\", show);\n  await show();\n}\nstart();\n})();\n</script>\n</body>\n</html>\n";
const DEV_HTML = "<!doctype html>\n<html lang=\"de\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\">\n<meta name=\"robots\" content=\"noindex, nofollow, noarchive\">\n<meta name=\"color-scheme\" content=\"light dark\">\n<title>Stundennachweis – Entwickler-Modus</title>\n<link rel=\"icon\" href=\"/favicon.png\">\n<style>\n:root{\n  --bg:#F5F3EE; --text:#2B2F36; --soft:#5f646d; --line:rgba(43,47,54,.16);\n  --accent:#E8622C; --accent-d:#C94E1D; --accent-t:#fff;\n  --ok:#2E7D5B; --warn:#8A5C0A; --bad:#B03F33; --info:#3E5C76;\n  --ok-bg:rgba(46,125,91,.14); --warn-bg:rgba(217,164,65,.24); --bad-bg:rgba(184,74,62,.14); --info-bg:rgba(62,92,118,.14); --mute-bg:rgba(43,47,54,.08);\n  --glass:rgba(255,255,255,.58); --glass-strong:rgba(255,255,255,.82); --glass-border:rgba(255,255,255,.75);\n  --shadow:0 10px 36px rgba(43,47,54,.14), 0 2px 8px rgba(43,47,54,.07);\n  --gloss:linear-gradient(180deg,rgba(255,255,255,.65),rgba(255,255,255,0) 48%);\n  --blob1:rgba(232,98,44,.28); --blob2:rgba(62,92,118,.26);\n  --font:-apple-system,BlinkMacSystemFont,\"SF Pro Text\",\"Segoe UI\",Roboto,Helvetica,Arial,sans-serif;\n  --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,\"Liberation Mono\",monospace;\n}\n@media (prefers-color-scheme: dark){\n  :root{\n    --bg:#20232A; --text:#F1EFE9; --soft:#A7ACB5; --line:rgba(255,255,255,.16);\n    --ok:#62C79A; --warn:#E3B55A; --bad:#EE8A7E; --info:#8FB3D1;\n    --ok-bg:rgba(98,199,154,.16); --warn-bg:rgba(227,181,90,.18); --bad-bg:rgba(238,138,126,.16); --info-bg:rgba(143,179,209,.16); --mute-bg:rgba(255,255,255,.08);\n    --glass:rgba(49,53,61,.55); --glass-strong:rgba(38,42,49,.82); --glass-border:rgba(255,255,255,.12);\n    --shadow:0 10px 36px rgba(0,0,0,.5), 0 2px 8px rgba(0,0,0,.3);\n    --gloss:linear-gradient(180deg,rgba(255,255,255,.08),rgba(255,255,255,0) 48%);\n    --blob1:rgba(232,98,44,.22); --blob2:rgba(62,92,118,.35);\n  }\n}\n*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}\n[hidden]{display:none!important}\nhtml{background:var(--bg)}\nbody{margin:0;min-height:100vh;font-family:var(--font);color:var(--text);background:var(--bg);font-size:15px;line-height:1.5;-webkit-text-size-adjust:100%}\nbody::before,body::after{content:\"\";position:fixed;z-index:0;border-radius:50%;filter:blur(70px);pointer-events:none}\nbody::before{width:46vw;height:46vw;left:-12vw;top:-14vw;background:var(--blob1)}\nbody::after{width:52vw;height:52vw;right:-16vw;bottom:-18vw;background:var(--blob2)}\nbutton,input,select,textarea{font:inherit;color:inherit}\na{color:var(--accent-d)}\n@media (prefers-color-scheme: dark){ a{color:#F0875A} }\n.wrap{position:relative;z-index:1;max-width:980px;margin:0 auto;padding:max(12px,env(safe-area-inset-top)) 16px 64px}\n.glass{position:relative;background:var(--glass);border:1px solid var(--glass-border);border-radius:22px;box-shadow:var(--shadow);-webkit-backdrop-filter:blur(24px) saturate(180%);backdrop-filter:blur(24px) saturate(180%)}\n.glass::before{content:\"\";position:absolute;inset:0;border-radius:inherit;background:var(--gloss);pointer-events:none}\n.glass>*{position:relative}\nheader.top{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 16px;margin-bottom:12px}\nheader.top h1{margin:0;font-size:19px;letter-spacing:.2px;font-weight:700}\nheader.top h1 small{display:block;font-size:12px;font-weight:500;color:var(--soft);letter-spacing:0;word-break:break-all}\n.logo{width:36px;height:36px;border-radius:11px;background:linear-gradient(145deg,var(--accent),var(--accent-d));display:grid;place-items:center;color:#fff;font-weight:800;box-shadow:0 4px 12px rgba(232,98,44,.4)}\n.grow{flex:1}\n.banner{padding:11px 16px;border-radius:16px;font-weight:600;margin-bottom:14px;background:var(--warn-bg);color:var(--warn);font-size:14px}\n.banner strong{letter-spacing:.3px}\n.card{padding:18px;margin-bottom:16px}\n.card h2{margin:0 0 6px;font-size:17px;font-weight:700}\n.card h2 small{font-weight:500;color:var(--soft);font-size:12.5px;margin-left:6px}\n.card h3{margin:16px 0 8px;font-size:13px;font-weight:700;color:var(--soft);text-transform:uppercase;letter-spacing:.6px}\n.card p{margin:6px 0 10px}\n.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:9px 15px;border-radius:13px;border:1px solid var(--line);background:var(--glass-strong);cursor:pointer;font-weight:600;font-size:14px;min-height:40px;text-decoration:none;color:var(--text)}\n.btn:hover{filter:brightness(.97)}\n.btn:disabled{opacity:.5;cursor:not-allowed}\n.btn.primary{background:linear-gradient(180deg,var(--accent),var(--accent-d));color:var(--accent-t);border-color:transparent;box-shadow:0 4px 14px rgba(232,98,44,.35)}\n.btn.sm{padding:5px 11px;min-height:32px;font-size:13px;border-radius:10px}\n.btn:focus-visible,.inp:focus-visible,a:focus-visible{outline:3px solid rgba(62,92,118,.6);outline-offset:2px}\n.inp{width:100%;padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:var(--glass-strong);min-height:42px}\nlabel.f{display:block;font-size:12.5px;font-weight:600;color:var(--soft);margin:0 0 4px}\n.field{margin-bottom:12px}\n.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}\n.muted{color:var(--soft)} .small{font-size:12.5px}\n.mono{font-family:var(--mono);font-size:13px}\n.chip{display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:700;background:var(--mute-bg);color:var(--soft);white-space:nowrap}\n.chip.ok{background:var(--ok-bg);color:var(--ok)} .chip.warn{background:var(--warn-bg);color:var(--warn)} .chip.bad{background:var(--bad-bg);color:var(--bad)} .chip.info{background:var(--info-bg);color:var(--info)}\n.note{padding:11px 14px;border-radius:14px;background:var(--info-bg);font-size:13.5px;margin:10px 0}\n.note.warn{background:var(--warn-bg)} .note.bad{background:var(--bad-bg)} .note.ok{background:var(--ok-bg)}\n.gate{max-width:440px;margin:6vh auto 0;padding:22px}\n.gate h2{font-size:20px}\n.checklist{list-style:none;margin:10px 0 0;padding:0}\n.checklist li{display:grid;grid-template-columns:28px 1fr auto;gap:4px 10px;align-items:start;padding:10px 0;border-bottom:1px solid var(--line)}\n.checklist li:last-child{border-bottom:0}\n.checklist .ic{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:14px;background:var(--mute-bg);color:var(--soft)}\n.checklist .ok .ic{background:var(--ok-bg);color:var(--ok)} .checklist .bad .ic{background:var(--bad-bg);color:var(--bad)} .checklist .warn .ic{background:var(--warn-bg);color:var(--warn)}\n.checklist b{display:block;font-size:14.5px}\n.checklist .d{display:block;color:var(--soft);font-size:13px;word-break:break-word}\n.checklist .h{display:block;font-size:13px;margin-top:2px}\n.valbox{font-family:var(--mono);font-size:13px;padding:10px 12px;border-radius:12px;border:1px dashed var(--line);background:var(--glass-strong);word-break:break-all;user-select:all;-webkit-user-select:all;margin:8px 0}\n.keyline{margin:8px 0;min-height:24px}\n.keyline:empty{display:none}\n.steps{counter-reset:s;list-style:none;margin:10px 0;padding:0}\n.steps li{counter-increment:s;position:relative;padding:6px 0 6px 38px;min-height:34px}\n.steps li::before{content:counter(s);position:absolute;left:0;top:5px;width:26px;height:26px;border-radius:50%;background:var(--accent);color:#fff;font-weight:800;font-size:14px;display:grid;place-items:center}\ncode,.cd{font-family:var(--mono);font-size:13px;background:var(--mute-bg);padding:1px 6px;border-radius:6px;word-break:break-all;text-transform:none;letter-spacing:0;font-weight:500}\n.vars{display:grid;gap:8px;margin:8px 0}\n.var{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:10px 12px;border:1px solid var(--line);border-radius:14px;background:var(--glass-strong)}\n.var .vn{font-family:var(--mono);font-size:13px;font-weight:700;white-space:nowrap}\n.var .vv{font-family:var(--mono);font-size:13px;word-break:break-all;flex:1 1 180px;min-width:0}\n.var .acts{display:flex;gap:6px;margin-left:auto}\n.sketch{display:block;width:100%;max-width:520px;height:auto;margin:10px auto}\n.sk-win{fill:var(--glass-strong);stroke:var(--line);stroke-width:2}\n.sk-fld{fill:none;stroke:var(--soft);stroke-width:1.5}\n.sk-btn{fill:var(--accent)}\n.sk-t{fill:var(--text);font-size:17px;font-family:var(--font)}\n.sk-s{fill:var(--soft);font-size:14px;font-family:var(--font)}\n.sk-b{fill:#fff;font-size:16px;font-weight:700;font-family:var(--font)}\n.sk-n{fill:var(--accent)}\n.sk-nt{fill:#fff;font-size:16px;font-weight:800;font-family:var(--font)}\n.sk-hint{fill:var(--accent-d);font-size:14px;font-weight:700;font-family:var(--font)}\n@media (prefers-color-scheme: dark){ .sk-hint{fill:#F0875A} }\n#toasts{position:fixed;z-index:80;left:0;right:0;bottom:max(14px,env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;padding:0 12px}\n.toast{pointer-events:auto;padding:11px 16px;border-radius:14px;background:var(--text);color:var(--bg);font-weight:600;font-size:14px;box-shadow:var(--shadow);max-width:560px}\n.spin{display:inline-block;width:16px;height:16px;border-radius:50%;border:3px solid var(--line);border-top-color:var(--accent);animation:sp .8s linear infinite;vertical-align:-3px}\n@keyframes sp{to{transform:rotate(360deg)}}\n@media (prefers-reduced-motion: reduce){ .spin{animation:none} }\n@media (max-width:600px){\n  .wrap{padding-left:10px;padding-right:10px}\n  .card{padding:14px}\n  .checklist li{grid-template-columns:28px 1fr}\n  .checklist li .chip{grid-column:2;justify-self:start}\n}\n</style>\n</head>\n<body>\n<div class=\"wrap\">\n  <header class=\"top glass\">\n    <div class=\"logo\" aria-hidden=\"true\">S</div>\n    <h1>Entwickler-Modus <small id=\"where\"></small></h1>\n    <span class=\"grow\"></span>\n    <a class=\"btn sm\" href=\"/\">App öffnen</a>\n    <button type=\"button\" class=\"btn sm\" id=\"logout\" hidden>Abmelden</button>\n  </header>\n  <div class=\"banner\" role=\"note\"><strong>TESTUMGEBUNG</strong> · Diese Seite gibt es nur hier. In der echten App (Produktion) ist sie nicht vorhanden.</div>\n\n  <!-- ===================== Anmeldung ===================== -->\n  <section id=\"gate\" class=\"glass gate\" aria-labelledby=\"gate-h\">\n    <h2 id=\"gate-h\">Anmelden</h2>\n    <p class=\"muted\">Zugang für den Entwickler-Modus. Benutzername und Passwort stehen in deiner Einrichtungs-Nachricht.</p>\n    <form id=\"login\" method=\"post\" action=\"/entwickler\" autocomplete=\"on\" novalidate>\n      <div class=\"field\"><label class=\"f\" for=\"u\">Benutzername</label>\n        <input class=\"inp\" id=\"u\" name=\"username\" type=\"text\" autocomplete=\"username\" autocapitalize=\"none\" autocorrect=\"off\" spellcheck=\"false\" required></div>\n      <div class=\"field\"><label class=\"f\" for=\"p\">Passwort</label>\n        <input class=\"inp\" id=\"p\" name=\"password\" type=\"password\" autocomplete=\"current-password\" autocapitalize=\"none\" autocorrect=\"off\" spellcheck=\"false\" required></div>\n      <div id=\"lerr\" class=\"note bad\" role=\"alert\" hidden></div>\n      <button type=\"submit\" class=\"btn primary\" id=\"lbtn\">Anmelden</button>\n    </form>\n    <p class=\"muted small\" style=\"margin-top:14px\">Groß-/Kleinschreibung, Bindestriche und Leerzeichen im Passwort sind egal.</p>\n  </section>\n\n  <!-- ===================== Entwickler-Bereich ===================== -->\n  <main id=\"app\" hidden>\n\n    <section class=\"card glass\" aria-labelledby=\"st-h\">\n      <div class=\"row\"><h2 id=\"st-h\" class=\"grow\">1 · Wie weit ist die Einrichtung?</h2><button type=\"button\" class=\"btn sm\" id=\"recheck\">Neu prüfen</button></div>\n      <div id=\"sum\" class=\"note\" aria-live=\"polite\"><span class=\"spin\" aria-hidden=\"true\"></span> Prüfe …</div>\n      <ul id=\"rows\" class=\"checklist\"></ul>\n      <p class=\"muted small\" id=\"stamp\"></p>\n    </section>\n\n    <section class=\"card glass\" aria-labelledby=\"k1-h\">\n      <h2 id=\"k1-h\">2 · Schlüssel erzeugen <small>entsteht nur in diesem Browser-Tab</small></h2>\n      <p class=\"muted\">Ein Klick erzeugt den Wert und legt ihn in die Zwischenablage. Dort fügst du ihn in Cloudflare ein (Anleitung unten). Nichts wird gesendet oder gespeichert; beim Abmelden oder Schließen des Tabs sind die Werte weg.</p>\n\n      <h3>PEPPER <span class=\"cd\">Secret „PEPPER“</span></h3>\n      <p>Sichert Passwörter, Aktivierungscodes und die Erkennung der Testphase zusätzlich ab.</p>\n      <div id=\"kv-pepper\" class=\"keyline\"></div>\n      <div class=\"row\">\n        <button type=\"button\" class=\"btn primary\" id=\"g-pepper\">Erzeugen &amp; kopieren</button>\n        <button type=\"button\" class=\"btn\" id=\"c-pepper\" disabled>Nochmal kopieren</button>\n        <button type=\"button\" class=\"btn\" id=\"s-pepper\" disabled>Anzeigen</button>\n      </div>\n      <div class=\"note warn\"><b>Nie mehr ändern, sobald echte Nutzer existieren!</b> Mit einem neuen PEPPER wären alle Passwörter, Codes und die Testphasen-Erkennung ungültig.</div>\n\n      <h3>TICKET_JWK <span class=\"cd\">Secret „TICKET_JWK“</span></h3>\n      <p>Privater Signatur-Schlüssel (ECDSA P-256). Damit bestätigt der Server der App, ob PRO gilt. Den öffentlichen Teil bekommt die App automatisch vom Server.</p>\n      <div id=\"kv-jwk\" class=\"keyline\"></div>\n      <div id=\"jwk-match\" class=\"keyline\" aria-live=\"polite\"></div>\n      <div class=\"row\">\n        <button type=\"button\" class=\"btn primary\" id=\"g-jwk\">Erzeugen &amp; kopieren</button>\n        <button type=\"button\" class=\"btn\" id=\"c-jwk\" disabled>Nochmal kopieren</button>\n        <button type=\"button\" class=\"btn\" id=\"s-jwk\" disabled>Anzeigen</button>\n      </div>\n      <div class=\"note\">Wird der Schlüssel später ersetzt, werden alle gespeicherten Lizenz-Bestätigungen ungültig; die App holt sich beim nächsten Online-Kontakt neue (Nutzer bleiben angemeldet).</div>\n      <div class=\"note warn\"><b>Staging und Produktion brauchen jeweils eigene Werte.</b> Für die echte App später hier noch einmal neue Werte erzeugen – nicht die von Staging wiederverwenden.</div>\n    </section>\n\n    <section class=\"card glass\" aria-labelledby=\"an-h\">\n      <h2 id=\"an-h\">3 · In Cloudflare eintragen <small>für jeden Schlüssel dasselbe</small></h2>\n      <svg class=\"sketch\" viewBox=\"0 0 520 300\" role=\"img\" aria-labelledby=\"sk-t sk-d\">\n        <title id=\"sk-t\">Skizze des Cloudflare-Fensters „Variables and secrets“</title>\n        <desc id=\"sk-d\">Vier Schritte: 1 Typ „Secret“ wählen, 2 Namen eintragen, 3 Wert mit Strg+V einfügen, 4 „Save“ klicken.</desc>\n        <rect class=\"sk-win\" x=\"8\" y=\"8\" width=\"504\" height=\"284\" rx=\"16\"/>\n        <text class=\"sk-t\" x=\"28\" y=\"40\" font-weight=\"700\">Variables and secrets · Add</text>\n        <text class=\"sk-s\" x=\"28\" y=\"72\">Type</text>\n        <rect class=\"sk-fld\" x=\"28\" y=\"80\" width=\"210\" height=\"34\" rx=\"9\"/>\n        <text class=\"sk-t\" x=\"42\" y=\"103\">Secret ▾</text>\n        <circle class=\"sk-n\" cx=\"268\" cy=\"97\" r=\"15\"/><text class=\"sk-nt\" x=\"268\" y=\"103\" text-anchor=\"middle\">1</text>\n        <text class=\"sk-hint\" x=\"292\" y=\"102\">Typ „Secret“ wählen</text>\n        <text class=\"sk-s\" x=\"28\" y=\"138\">Variable name</text>\n        <rect class=\"sk-fld\" x=\"28\" y=\"146\" width=\"210\" height=\"34\" rx=\"9\"/>\n        <text class=\"sk-t\" x=\"42\" y=\"169\" font-family=\"monospace\">PEPPER</text>\n        <circle class=\"sk-n\" cx=\"268\" cy=\"163\" r=\"15\"/><text class=\"sk-nt\" x=\"268\" y=\"169\" text-anchor=\"middle\">2</text>\n        <text class=\"sk-hint\" x=\"292\" y=\"168\">Name genau so tippen</text>\n        <text class=\"sk-s\" x=\"28\" y=\"204\">Value</text>\n        <rect class=\"sk-fld\" x=\"28\" y=\"212\" width=\"210\" height=\"34\" rx=\"9\"/>\n        <text class=\"sk-s\" x=\"42\" y=\"234\">Strg + V  (Mac: ⌘ V)</text>\n        <circle class=\"sk-n\" cx=\"268\" cy=\"229\" r=\"15\"/><text class=\"sk-nt\" x=\"268\" y=\"235\" text-anchor=\"middle\">3</text>\n        <text class=\"sk-hint\" x=\"292\" y=\"234\">Wert einfügen</text>\n        <rect class=\"sk-btn\" x=\"392\" y=\"252\" width=\"100\" height=\"30\" rx=\"9\"/>\n        <text class=\"sk-b\" x=\"442\" y=\"273\" text-anchor=\"middle\">Save</text>\n        <circle class=\"sk-n\" cx=\"368\" cy=\"267\" r=\"15\"/><text class=\"sk-nt\" x=\"368\" y=\"273\" text-anchor=\"middle\">4</text>\n      </svg>\n      <ol class=\"steps\">\n        <li>Cloudflare öffnen → <b>Workers &amp; Pages</b> → Projekt <b>stundennachweis</b> → <b>Settings</b> → <b>Variables and secrets</b>. Oben <b>Preview</b> wählen (= diese Testumgebung).</li>\n        <li><b>Add</b> klicken, Typ <b>Secret</b>, bei <b>Variable name</b> den Namen eintippen (<code>PEPPER</code> bzw. <code>TICKET_JWK</code>).</li>\n        <li>Ins Feld <b>Value</b> klicken und <b>Strg + V</b> drücken – der Wert steckt in der Zwischenablage, weil du oben „Erzeugen &amp; kopieren“ geklickt hast.</li>\n        <li><b>Save</b>. Dann dasselbe mit dem zweiten Schlüssel.</li>\n        <li>Danach neu bereitstellen: <b>Deployments</b> → beim neuesten Eintrag <b>… → Retry deployment</b>. Sobald das fertig ist, springt oben in der Prüfliste alles auf ✓ (die Seite prüft alle 15 Sekunden von selbst).</li>\n      </ol>\n      <h3>Einfache Variablen (Typ „Text“) für diese Umgebung</h3>\n      <div id=\"vars\" class=\"vars\" aria-label=\"Variablen für diese Umgebung\"></div>\n      <p class=\"muted small\">Weitere Einträge (<code>ADMIN_EMAILS</code> = deine eigene E-Mail-Adresse, <code>RESEND_API_KEY</code> usw.) stehen in der Einrichtungs-Anleitung, Schritte D bis G.</p>\n    </section>\n\n    <section class=\"card glass\" aria-labelledby=\"w-h\">\n      <h2 id=\"w-h\">4 · Weiter</h2>\n      <div class=\"row\">\n        <a class=\"btn\" href=\"/\">App öffnen</a>\n        <a class=\"btn\" href=\"/admin\">Admin-Bereich</a>\n        <a class=\"btn\" href=\"/api/config\" target=\"_blank\" rel=\"noopener\">Server-Status (JSON)</a>\n      </div>\n      <p class=\"muted small\" style=\"margin-top:12px\"><b>Sichtschutz, kein Tresor:</b> Die Anmeldung dieser Seite wird im Browser geprüft. Sie hält neugierige Besucher fern, schützt aber nichts Geheimes – denn hier liegt nichts Geheimes: Die Schlüssel entstehen erst bei dir im Browser. Der echte Schutz sind die Admin-Konten mit Zwei-Faktor-Anmeldung. Zugang vergessen oder weitergegeben? Einen neuen erzeugen: <code>node tools/dev-login.mjs</code>, dann neu bauen und hochladen (siehe Einrichtungs-Anleitung).</p>\n    </section>\n  </main>\n</div>\n<div id=\"toasts\" role=\"status\" aria-live=\"polite\"></div>\n<script>\n(function(){\n\"use strict\";\n/* Prüfwert des Zugangs (nur der Hash – das Passwort steht nirgends). Wird von build.mjs aus src/dev/login.json eingesetzt. */\nvar LOGIN = /*DEVLOGIN*/{\"user\":\"entwickler\",\"iter\":300000,\"salt\":\"judJjpTpMkP2R5zLIggRcw\",\"hash\":\"f9bB1JdxybQqxFlMeeUi5d6fal8Hp3OQM37avMxQSKU\",\"created\":\"2026-12-05\"}/*DEVLOGIN*/;\nvar SESSION_KEY = \"sn_dev_session\", IDLE_MS = 20 * 60 * 1000, POLL_MS = 15000;\nvar enc = new TextEncoder();\nvar state = { keys: { pepper: null, jwk: null }, shown: { pepper: false, jwk: false }, cfg: null, err: null, at: 0, fails: 0, lockUntil: 0, active: false, lastActive: Date.now(), lastSaved: 0, armed: { pepper: 0, jwk: 0 }, timers: [] };\n\nfunction $(id){ return document.getElementById(id); }\nfunction setHtml(el, html){ if(el._h !== html){ el.innerHTML = html; el._h = html; } }      // nur bei Änderung neu zeichnen\nfunction esc(s){ return String(s == null ? \"\" : s).replace(/[&<>\"']/g, function(ch){ return { \"&\":\"&amp;\", \"<\":\"&lt;\", \">\":\"&gt;\", '\"':\"&quot;\", \"'\":\"&#39;\" }[ch]; }); }\nfunction b64u(bytes){ var s = \"\"; for(var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s).replace(/\\+/g, \"-\").replace(/\\//g, \"_\").replace(/=+$/, \"\"); }\nfunction unb64u(str){ var s = String(str).replace(/-/g, \"+\").replace(/_/g, \"/\"); while(s.length % 4) s += \"=\"; var bin = atob(s), a = new Uint8Array(bin.length); for(var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }\nfunction norm(s){ return String(s || \"\").toUpperCase().replace(/[^A-Z0-9]/g, \"\"); }\nfunction same(a, b){ if(a.length !== b.length) return false; var r = 0; for(var i = 0; i < a.length; i++) r |= a[i] ^ b[i]; return r === 0; }\nfunction pad2(n){ return (n < 10 ? \"0\" : \"\") + n; }\nfunction clock(d){ return pad2(d.getHours()) + \":\" + pad2(d.getMinutes()) + \":\" + pad2(d.getSeconds()); }\nfunction toast(msg){\n  var t = document.createElement(\"div\"); t.className = \"toast\"; t.textContent = msg; $(\"toasts\").appendChild(t);\n  setTimeout(function(){ if(t.parentNode) t.parentNode.removeChild(t); }, 2600);\n}\nfunction hasCrypto(){ return !!(window.crypto && crypto.subtle && crypto.getRandomValues); }\n\n/* ---------------------------------------------------------------- Anmeldung (Sichtschutz) */\nasync function checkLogin(user, pass){\n  var key = await crypto.subtle.importKey(\"raw\", enc.encode(norm(pass)), \"PBKDF2\", false, [\"deriveBits\"]);\n  var bits = new Uint8Array(await crypto.subtle.deriveBits({ name: \"PBKDF2\", hash: \"SHA-256\", salt: unb64u(LOGIN.salt), iterations: LOGIN.iter }, key, 256));\n  var passOk = same(bits, unb64u(LOGIN.hash));\n  var userOk = String(user || \"\").trim().toLowerCase() === LOGIN.user;\n  return passOk && userOk;\n}\nfunction lerr(msg, kind){ var n = $(\"lerr\"); if(msg){ n.className = \"note \" + (kind == null ? \"bad\" : kind); n.textContent = msg; n.hidden = false; } else n.hidden = true; }\nasync function onLogin(ev){\n  ev.preventDefault();\n  if(!hasCrypto()){ lerr(\"Dieser Browser-Zugriff unterstützt die nötige Verschlüsselung nicht. Bitte die Seite über https (oder lokal) öffnen.\"); return; }\n  var wait = state.lockUntil - Date.now();\n  if(wait > 0){ lerr(\"Zu viele Versuche. Bitte \" + Math.ceil(wait / 1000) + \" Sekunden warten.\"); return; }\n  var btn = $(\"lbtn\"); btn.disabled = true; btn.textContent = \"Prüfe …\"; lerr(\"\");\n  var ok = false;\n  try{ ok = await checkLogin($(\"u\").value, $(\"p\").value); }catch(e){ ok = false; }\n  btn.disabled = false; btn.textContent = \"Anmelden\";\n  if(!ok){\n    state.fails++;\n    if(state.fails >= 5){ state.lockUntil = Date.now() + 30000; state.fails = 0; lerr(\"Zu viele Versuche. Bitte 30 Sekunden warten.\"); }\n    else lerr(\"Benutzername oder Passwort stimmt nicht.\");\n    $(\"p\").value = \"\"; $(\"p\").focus();\n    return;\n  }\n  state.fails = 0; $(\"p\").value = \"\";\n  enter();\n}\nfunction saveSession(force){\n  var now = Date.now();\n  if(!force && now - state.lastSaved < 5000) return;\n  state.lastSaved = now;\n  try{ sessionStorage.setItem(SESSION_KEY, String(now)); }catch(e){ /* Speicher gesperrt: dann eben ohne Wiederherstellung nach dem Neuladen */ }\n}\nfunction touch(){ state.lastActive = Date.now(); if(state.active) saveSession(false); }\nfunction enter(){\n  state.active = true; state.lastActive = Date.now(); saveSession(true);\n  $(\"gate\").hidden = true; $(\"app\").hidden = false; $(\"logout\").hidden = false;\n  renderKeys(); renderVars(); loadConfig();\n  if(!state.timers.length){\n    state.timers.push(setInterval(function(){ if(document.visibilityState === \"visible\") loadConfig(); }, POLL_MS));\n    state.timers.push(setInterval(function(){ if(Date.now() - state.lastActive > IDLE_MS) leave(\"Wegen Inaktivität abgemeldet.\"); }, 20000));\n  }\n  window.scrollTo(0, 0);\n}\nfunction leave(msg){\n  state.active = false;\n  state.timers.forEach(clearInterval); state.timers = [];\n  state.keys = { pepper: null, jwk: null }; state.shown = { pepper: false, jwk: false }; state.armed = { pepper: 0, jwk: 0 };\n  try{ sessionStorage.removeItem(SESSION_KEY); }catch(e){ /* egal */ }\n  renderKeys();                                              // leert die Anzeige: auch ein sichtbar gemachter Wert darf nicht im (verborgenen) Seiteninhalt bleiben\n  $(\"app\").hidden = true; $(\"gate\").hidden = false; $(\"logout\").hidden = true;\n  setHtml($(\"rows\"), \"\"); setHtml($(\"vars\"), \"\"); setHtml($(\"jwk-match\"), \"\");\n  lerr(msg || \"\", \"\");\n  $(\"u\").focus();\n}\n\n/* ---------------------------------------------------------------- Zwischenablage */\nasync function copyText(t){\n  try{ await navigator.clipboard.writeText(t); return true; }catch(e){ /* weiter mit dem Notbehelf */ }\n  try{\n    var ta = document.createElement(\"textarea\"); ta.value = t; ta.setAttribute(\"readonly\", \"\");\n    ta.style.cssText = \"position:fixed;left:-9999px;top:0;opacity:0\"; document.body.appendChild(ta);\n    ta.select(); ta.setSelectionRange(0, t.length);\n    var ok = document.execCommand(\"copy\"); document.body.removeChild(ta); return !!ok;\n  }catch(e2){ return false; }\n}\n\n/* ---------------------------------------------------------------- Schlüssel erzeugen */\nasync function fingerprint(v){\n  var h = new Uint8Array(await crypto.subtle.digest(\"SHA-256\", enc.encode(v)));\n  var s = \"\"; for(var i = 0; i < 4; i++) s += (h[i] < 16 ? \"0\" : \"\") + h[i].toString(16);\n  return (s.slice(0, 4) + \"-\" + s.slice(4)).toUpperCase();\n}\nasync function genPepper(){\n  var b = new Uint8Array(48); crypto.getRandomValues(b);\n  var v = b64u(b);\n  return { value: v, fp: await fingerprint(v), at: new Date() };\n}\nasync function genJwk(){\n  var kp = await crypto.subtle.generateKey({ name: \"ECDSA\", namedCurve: \"P-256\" }, true, [\"sign\", \"verify\"]);\n  var j = await crypto.subtle.exportKey(\"jwk\", kp.privateKey);\n  var o = { kty: j.kty, crv: j.crv, x: j.x, y: j.y, d: j.d };\n  var v = JSON.stringify(o);\n  return { value: v, fp: await fingerprint(v), at: new Date(), x: o.x, y: o.y };\n}\nvar GEN = { pepper: genPepper, jwk: genJwk };\nfunction renderKey(name){\n  var k = state.keys[name], line = $(\"kv-\" + name), show = $(\"s-\" + name), cp = $(\"c-\" + name), gen = $(\"g-\" + name);\n  if(!k){\n    setHtml(line, '<span class=\"muted\">Noch nicht erzeugt.</span>');\n    show.disabled = true; cp.disabled = true; show.textContent = \"Anzeigen\";\n  }else{\n    var head = '<span class=\"chip info\">Prüfsumme ' + esc(k.fp) + '</span> <span class=\"muted small\">erzeugt um ' + esc(clock(k.at)) + '</span>';\n    var body = state.shown[name] ? '<div class=\"valbox\" data-secret>' + esc(k.value) + '</div>' : '<div class=\"mono\" aria-label=\"Wert verborgen\">••••••••••••••••••••••••••••••••</div>';\n    setHtml(line, head + body);\n    show.disabled = false; cp.disabled = false;\n    show.textContent = state.shown[name] ? \"Verbergen\" : \"Anzeigen\";\n  }\n  gen.textContent = k ? \"Neu erzeugen & kopieren\" : \"Erzeugen & kopieren\";\n  if(name === \"jwk\") renderMatch();\n}\nfunction renderKeys(){ renderKey(\"pepper\"); renderKey(\"jwk\"); }\nfunction renderMatch(){\n  var n = $(\"jwk-match\"), k = state.keys.jwk, pub = state.cfg && state.cfg.ticketPublicKey;\n  if(!k || !state.cfg){ setHtml(n, \"\"); return; }\n  if(!pub) setHtml(n, '<span class=\"chip warn\">Server kennt noch keinen Schlüssel</span> <span class=\"muted small\">Erst als Secret eintragen und neu bereitstellen.</span>');\n  else if(pub.x === k.x && pub.y === k.y) setHtml(n, '<span class=\"chip ok\">✓ Der Server benutzt genau diesen Schlüssel</span>');\n  else setHtml(n, '<span class=\"chip warn\">Der Server benutzt einen anderen Schlüssel</span> <span class=\"muted small\">Entweder ist noch der alte Wert aktiv (neu bereitstellen) oder ein anderer Wert eingetragen.</span>');\n}\nasync function onGen(name){\n  var now = Date.now();\n  if(state.keys[name] && now > state.armed[name]){          // schon ein Wert da: erst nach zweitem Klick ersetzen (verhindert versehentliches Überschreiben)\n    state.armed[name] = now + 4000;\n    var b = $(\"g-\" + name); b.textContent = \"Wirklich ersetzen? Nochmal klicken\";\n    setTimeout(function(){ if(Date.now() >= state.armed[name]) renderKey(name); }, 4100);\n    return;\n  }\n  state.armed[name] = 0;\n  var btn = $(\"g-\" + name); btn.disabled = true;\n  try{\n    var k = await GEN[name]();\n    state.keys[name] = k; state.shown[name] = false;\n    renderKey(name);\n    var ok = await copyText(k.value);\n    toast(ok ? (name === \"pepper\" ? \"PEPPER erzeugt und kopiert – jetzt in Cloudflare einfügen\" : \"TICKET_JWK erzeugt und kopiert – jetzt in Cloudflare einfügen\") : \"Erzeugt – Kopieren hat nicht geklappt: „Anzeigen“ und von Hand kopieren\");\n    if(!ok){ state.shown[name] = true; renderKey(name); }\n  }catch(e){\n    toast(\"Fehler: \" + (e && e.message ? e.message : e));\n  }finally{ btn.disabled = false; }\n}\nasync function onCopy(name){\n  var k = state.keys[name]; if(!k) return;\n  var ok = await copyText(k.value);\n  toast(ok ? \"Kopiert ✓\" : \"Kopieren hat nicht geklappt – „Anzeigen“ und von Hand kopieren\");\n}\nfunction onShow(name){ state.shown[name] = !state.shown[name]; renderKey(name); }\n\n/* ---------------------------------------------------------------- Prüfliste (liest den öffentlichen Server-Status /api/config) */\nasync function loadConfig(){\n  var res, j = null;\n  try{\n    res = await fetch(\"/api/config\", { method: \"GET\", credentials: \"same-origin\", cache: \"no-store\", headers: { \"Accept\": \"application/json\" } });\n    try{ j = await res.json(); }catch(e){ j = null; }\n    if(res.ok && j && j.ok){ state.cfg = j; state.err = null; }\n    else{\n      state.cfg = null;\n      var code = j && j.error ? j.error : \"\";\n      var msgs = {\n        no_db: [\"Die Datenbank ist nicht verbunden.\", \"Cloudflare → Projekt → Settings → Bindings → Add → D1 database: Name „DB“, bei Preview die Staging-Datenbank (Schritt C). Danach neu bereitstellen.\"],\n        environment_mismatch: [\"Die Datenbank gehört zu einer anderen Umgebung als dieser Server.\", \"Zwei mögliche Ursachen. (1) Bei „Preview“ ist die Datenbank der Produktion verbunden: dann die Staging-Datenbank verbinden (Schritt C). (2) Die richtige, noch leere Staging-Datenbank wurde beim allerersten Aufruf als „production“ markiert, weil ENVIRONMENT=staging da noch nicht galt: in Cloudflare unter D1 → Datenbank → Console einmal ausführen: UPDATE settings SET value='staging' WHERE key='environment'; – danach „Neu prüfen“ klicken (nur bei leerer Test-Datenbank!).\"]\n      };\n      var m = msgs[code];\n      state.err = { status: res.status, code: code, msg: m ? m[0] : \"Der Server antwortet mit einem Fehler (\" + res.status + (code ? \", \" + code : \"\") + \").\",\n        hint: m ? m[1] : \"Kurz warten und „Neu prüfen“ klicken. Hilft das nicht: Cloudflare → Deployments → letzten Eintrag ansehen (Build-Fehler?).\" };\n    }\n  }catch(e){\n    state.cfg = null; state.err = { status: 0, code: \"net\", msg: \"Keine Verbindung zum Server.\", hint: \"Internetverbindung prüfen und „Neu prüfen“ klicken.\" };\n  }\n  state.at = Date.now();\n  renderStatus(); renderMatch(); renderVars();\n}\nfunction buildRows(){\n  var rows = [], cfg = state.cfg;\n  function R(st, title, detail, hint){ rows.push({ st: st, title: title, detail: detail, hint: hint || \"\" }); }\n  if(state.err){ R(\"bad\", \"Server und Datenbank\", state.err.msg, state.err.hint); return rows; }\n  if(!cfg) return rows;\n  var s = cfg.setup;\n  R(\"ok\", \"Server und Datenbank\", \"Läuft · Version \" + cfg.version + \" · Umgebung „\" + cfg.environment + \"“ · Datenbank verbunden\");\n  if(!s){ R(\"warn\", \"Einrichtungs-Details\", \"Dieser Server liefert keine Details (ältere Version oder Produktion).\"); return rows; }\n  R(s.pepper ? \"ok\" : \"bad\", \"PEPPER\", s.pepper ? \"ist gesetzt\" : \"fehlt\", s.pepper ? \"\" : \"Unten bei „Schlüssel erzeugen“ erzeugen und als Secret „PEPPER“ eintragen.\");\n  var jwkOk = s.ticketKey && cfg.ticketPublicKey;\n  R(jwkOk ? \"ok\" : \"bad\", \"TICKET_JWK\", jwkOk ? \"ist gesetzt und gültig\" : (s.ticketKey ? \"ist gesetzt, aber unbrauchbar (kein gültiger Schlüssel)\" : \"fehlt\"),\n    jwkOk ? \"\" : (s.ticketKey ? \"Neuen Schlüssel erzeugen und den Secret-Wert ersetzen.\" : \"Unten erzeugen und als Secret „TICKET_JWK“ eintragen.\"));\n  var here = location.origin;\n  if(!s.appOrigin) R(\"warn\", \"Adresse (APP_ORIGIN)\", \"nicht gesetzt\", \"Als Variable eintragen: \" + here + \" (siehe Tabelle unten). Sie steckt in den Links der E-Mails.\");\n  else if(s.appOrigin === here) R(\"ok\", \"Adresse (APP_ORIGIN)\", \"stimmt mit dieser Seite überein: \" + s.appOrigin);\n  else R(\"warn\", \"Adresse (APP_ORIGIN)\", \"gesetzt auf \" + s.appOrigin + \" – du bist aber auf \" + here, \"Wert auf \" + here + \" ändern, sonst zeigen E-Mail-Links auf die falsche Adresse.\");\n  if(s.emailMode === \"resend\") R(s.resendKey ? \"ok\" : \"bad\", \"E-Mail-Versand (Resend)\", s.resendKey ? \"eingerichtet\" + (s.emailFrom ? \" · Absender gesetzt\" : \" · EMAIL_FROM fehlt noch\") : \"Modus „resend“, aber RESEND_API_KEY fehlt\", s.resendKey && s.emailFrom ? \"\" : \"Siehe Einrichtungs-Anleitung, Schritt E.\");\n  else R(\"warn\", \"E-Mail-Versand\", \"Testmodus: E-Mails werden nicht verschickt, sondern nur in der Datenbank abgelegt\", \"Für die Abnahme Resend einrichten (Schritt E), sonst kommt keine Bestätigungs-Mail an.\");\n  R(s.adminEmails > 0 ? \"ok\" : \"bad\", \"Admin-Adresse (ADMIN_EMAILS)\", s.adminEmails > 0 ? s.adminEmails + (s.adminEmails === 1 ? \" Adresse hinterlegt\" : \" Adressen hinterlegt\") : \"fehlt\", s.adminEmails > 0 ? \"\" : \"Variable ADMIN_EMAILS = deine eigene E-Mail-Adresse. Ohne sie gibt es keinen Admin.\");\n  R(s.requireAdmin2fa ? \"ok\" : \"warn\", \"Zwei-Faktor für Admins\", s.requireAdmin2fa ? \"Pflicht (empfohlen)\" : \"abgeschaltet (nur für Tests gedacht)\");\n  R(cfg.turnstileSiteKey && s.turnstileSecret ? \"ok\" : \"info\", \"Roboter-Schutz (Turnstile)\", cfg.turnstileSiteKey && s.turnstileSecret ? \"aktiv\" : \"noch nicht eingerichtet (freiwillig, Schritt F)\");\n  if(cfg.paypalReady) R(\"ok\", \"PayPal (\" + (cfg.paypalMode === \"live\" ? \"Live\" : \"Sandbox\") + \")\", \"bereit: Tarife und Webhook sind angelegt\");\n  else if(s.paypalKeys) R(\"warn\", \"PayPal\", \"Zugangsdaten da, Tarife/Webhook noch nicht angelegt\", \"Admin-Bereich → PayPal → „Einrichten“ (Schritt G).\");\n  else R(\"info\", \"PayPal\", \"noch nicht eingerichtet (Schritt G)\");\n  R(cfg.aiEnabled ? \"ok\" : \"info\", \"KI Einfüllen\", cfg.aiEnabled ? \"aktiv\" : \"nicht aktiv (freiwillig, Bindung „AI“)\");\n  return rows;\n}\nvar ICON = { ok: \"✓\", bad: \"✗\", warn: \"!\", info: \"–\" }, CHIP = { ok: \"in Ordnung\", bad: \"fehlt\", warn: \"prüfen\", info: \"optional\" };\nfunction renderStatus(){\n  var rows = buildRows(), bad = 0, warn = 0, html = \"\";\n  rows.forEach(function(r){\n    if(r.st === \"bad\") bad++; if(r.st === \"warn\") warn++;\n    html += '<li class=\"' + r.st + '\"><span class=\"ic\" aria-hidden=\"true\">' + ICON[r.st] + '</span><div><b>' + esc(r.title) + '</b><span class=\"d\">' + esc(r.detail) + '</span>' + (r.hint ? '<span class=\"h\">→ ' + esc(r.hint) + '</span>' : \"\") + '</div><span class=\"chip ' + (r.st === \"info\" ? \"\" : r.st) + '\">' + CHIP[r.st] + '</span></li>';\n  });\n  setHtml($(\"rows\"), html);\n  var sum = $(\"sum\"), cls, txt;\n  if(state.err){ cls = \"bad\"; txt = \"Der Server ist nicht erreichbar oder nicht fertig verbunden.\"; }\n  else if(bad){ cls = \"bad\"; txt = bad === 1 ? \"Noch 1 Punkt offen.\" : \"Noch \" + bad + \" Punkte offen.\"; }\n  else if(warn){ cls = \"warn\"; txt = \"Alles Nötige ist da. \" + (warn === 1 ? \"1 Punkt\" : warn + \" Punkte\") + \" noch ansehen.\"; }\n  else{ cls = \"ok\"; txt = \"Alles in Ordnung.\"; }\n  if(sum.getAttribute(\"data-t\") !== txt || sum.querySelector(\".spin\")){ sum.className = \"note \" + cls; sum.textContent = txt; sum.setAttribute(\"data-t\", txt); }\n  $(\"stamp\").textContent = \"Zuletzt geprüft um \" + clock(new Date(state.at)) + \" · prüft alle 15 Sekunden von selbst.\";\n}\nfunction renderVars(){\n  var s = state.cfg && state.cfg.setup, env = state.cfg ? state.cfg.environment : \"staging\";\n  var list = [[\"ENVIRONMENT\", env === \"test\" ? \"test\" : \"staging\"], [\"APP_ORIGIN\", location.origin]];\n  var html = \"\";\n  list.forEach(function(v, i){\n    var cur = s && v[0] === \"APP_ORIGIN\" ? (s.appOrigin === v[1] ? ' <span class=\"chip ok\">eingetragen ✓</span>' : \"\") : (s && v[0] === \"ENVIRONMENT\" ? ' <span class=\"chip ok\">eingetragen ✓</span>' : \"\");\n    html += '<div class=\"var\"><span class=\"vn\">' + esc(v[0]) + '</span><span class=\"vv\">' + esc(v[1]) + '</span>' + cur.trim() + '<span class=\"acts\"><button type=\"button\" class=\"btn sm\" data-copy-name=\"' + esc(v[0]) + '\">Name kopieren</button><button type=\"button\" class=\"btn sm\" data-copy-val=\"' + i + '\">Wert kopieren</button></span></div>';\n  });\n  var t = $(\"vars\"); setHtml(t, html); t._list = list;\n}\nfunction onVarsClick(ev){\n  var b = ev.target.closest ? ev.target.closest(\"button\") : null; if(!b) return;\n  var list = $(\"vars\")._list || [];\n  var t = b.getAttribute(\"data-copy-name\"), v = b.getAttribute(\"data-copy-val\");\n  var text = t != null ? t : (v != null && list[+v] ? list[+v][1] : null);\n  if(text == null) return;\n  copyText(text).then(function(ok){ toast(ok ? \"Kopiert ✓\" : \"Kopieren hat nicht geklappt\"); });\n}\n\n/* ---------------------------------------------------------------- Start */\nfunction init(){\n  $(\"where\").textContent = location.origin;\n  $(\"login\").addEventListener(\"submit\", onLogin);\n  $(\"logout\").addEventListener(\"click\", function(){ leave(\"\"); });\n  $(\"recheck\").addEventListener(\"click\", function(){ var s = $(\"sum\"); s.className = \"note\"; s.removeAttribute(\"data-t\"); s.innerHTML = '<span class=\"spin\" aria-hidden=\"true\"></span> Prüfe …'; loadConfig(); });\n  [\"pepper\", \"jwk\"].forEach(function(n){\n    $(\"g-\" + n).addEventListener(\"click\", function(){ onGen(n); });\n    $(\"c-\" + n).addEventListener(\"click\", function(){ onCopy(n); });\n    $(\"s-\" + n).addEventListener(\"click\", function(){ onShow(n); });\n  });\n  $(\"vars\").addEventListener(\"click\", onVarsClick);\n  [\"pointerdown\", \"keydown\", \"wheel\", \"touchstart\", \"touchmove\"].forEach(function(e){ document.addEventListener(e, touch, { passive: true }); });   // bewusst OHNE „scroll“: das löst auch ein Layout-Sprung aus, nicht nur der Mensch\n  if(!hasCrypto()) lerr(\"Dieser Browser-Zugriff unterstützt die nötige Verschlüsselung nicht. Bitte die Seite über https (oder lokal) öffnen.\");\n  var ts = 0; try{ ts = Number(sessionStorage.getItem(SESSION_KEY)) || 0; }catch(e){ ts = 0; }\n  if(ts && Date.now() - ts < IDLE_MS && hasCrypto()) enter(); else $(\"u\").focus();\n}\ninit();\n})();\n</script>\n</body>\n</html>\n";                          // Entwickler-Seite (/entwickler) – nur außerhalb der Produktion
const ROUTES = {
  "GET /api/health": hHealth,
  "GET /api/config": hConfig,
  "POST /api/auth/register": hRegister,
  "POST /api/auth/resend": hResend,
  "POST /api/auth/verify": hVerify,
  "POST /api/auth/login": hLogin,
  "POST /api/auth/logout": hLogout,
  "POST /api/auth/forgot": hForgot,
  "POST /api/auth/reset": hReset,
  "POST /api/auth/mfa": hMfa,
  "GET /api/me": hMe,
  "POST /api/me/update": hMeUpdate,
  "POST /api/me/password": hMePassword,
  "GET /api/me/sessions": hMeSessions,
  "POST /api/me/sessions/revoke": hMeSessionsRevoke,
  "POST /api/me/dropbox": hMeDropbox,
  "GET /api/me/export": hMeExport,
  "POST /api/me/delete": hMeDelete,
  "POST /api/me/totp/setup": hTotpSetup,
  "POST /api/me/totp/enable": hTotpEnable,
  "POST /api/me/totp/disable": hTotpDisable,
  "POST /api/billing/subscribe": hSubscribe,
  "POST /api/billing/confirm": hConfirm,
  "POST /api/billing/cancel": hCancel,
  "POST /api/billing/refresh": hBillingRefresh,
  "POST /api/codes/redeem": hRedeem,
  "POST /api/paypal/webhook": hPaypalWebhook,
  "POST /api/ai": hAi,
  "GET /api/admin/overview": hAdminOverview,
  "GET /api/admin/status": hAdminStatus,
  "GET /api/admin/users": hAdminUsers,
  "GET /api/admin/user": hAdminUser,
  "POST /api/admin/user/action": hAdminUserAction,
  "GET /api/admin/codes": hAdminCodes,
  "POST /api/admin/codes/create": hAdminCodesCreate,
  "POST /api/admin/codes/revoke": hAdminCodesRevoke,
  "POST /api/admin/codes/delete": hAdminCodesDelete,
  "GET /api/admin/licenses": hAdminLicenses,
  "POST /api/admin/licenses/grant": hAdminLicenseGrant,
  "POST /api/admin/licenses/revoke": hAdminLicenseRevoke,
  "GET /api/admin/payments": hAdminPayments,
  "GET /api/admin/audit": hAdminAudit,
  "POST /api/admin/paypal/setup": hAdminPaypalSetup,
  "GET /api/admin/testlab/state": hTlState,
  "POST /api/admin/testlab/action": hTlAction
};
const NO_ORIGIN_CHECK = { "POST /api/paypal/webhook": 1 };         // kommt von PayPal ohne Cookie; geschützt durch die Signaturprüfung
const PATTERN_ROUTES = [];                                          // z. B. /api/admin/users/:id – wird von den Admin-Modulen gefüllt
function route(method, pattern, handler) {
  const names = [];
  const re = new RegExp("^" + pattern.replace(/:([a-z]+)/g, (m, n) => { names.push(n); return "([A-Za-z0-9_-]{1,64})"; }) + "$");
  PATTERN_ROUTES.push({ method, re, names, handler });
}
async function hHealth(c) {
  return json({ ok: true, version: SERVER_VERSION, environment: c.cfg.environment, time: Date.now() });
}
async function hConfig(c) {
  let pub = null;
  try { pub = ticketPublicJwk(c); await ticketKey(c); } catch (e) { pub = null; }       // „gültig“ heißt: lässt sich wirklich als Signatur-Schlüssel laden (nicht nur: sieht wie JSON aus)
  const pp = await paypalStatus(c);
  return json({
    ok: true, platform: true, version: SERVER_VERSION, environment: c.cfg.environment,
    configured: !!pub && !!c.env.PEPPER && (c.cfg.emailMode !== "log" || !c.cfg.isProduction),
    ticketPublicKey: pub, trialHours: Math.round(c.cfg.trialMs / HOUR), offlineGraceHours: Math.round(c.cfg.offlineGraceMs / HOUR),
    plans: PLANS, paypalReady: pp.ready, paypalMode: pp.mode, turnstileSiteKey: c.env.TURNSTILE_SITEKEY || null,
    testLab: testLabAllowed(c), aiEnabled: aiConfigured(c), serverTime: Date.now(),
    setup: c.cfg.isProduction ? undefined : setupFlags(c)
  });
}
/* Für die Prüfliste der Entwickler-Seite: NUR Ja/Nein-Angaben, Zähler und die eigene öffentliche Adresse – nie ein Geheimnis. In der Produktion fehlt der ganze Block. */
function setupFlags(c) {
  return {
    pepper: !!c.env.PEPPER, ticketKey: !!c.env.TICKET_JWK, appOrigin: c.cfg.appOrigin || null,
    emailMode: c.cfg.emailMode, emailFrom: !!c.env.EMAIL_FROM, resendKey: !!c.env.RESEND_API_KEY,
    adminEmails: c.cfg.adminEmails.length, requireAdmin2fa: c.cfg.requireAdmin2fa,
    turnstileSecret: !!c.env.TURNSTILE_SECRET, paypalKeys: !!(c.env.PAYPAL_CLIENT_ID && c.env.PAYPAL_CLIENT_SECRET)
  };
}

/* ---- Sicherheits-Header */
function b64std(bytes) { let s = ""; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); }
const CSP_CACHE = new Map();
async function inlineScriptHashes(html) {
  const out = [], re = /<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) if (m[1].trim()) out.push("'sha256-" + b64std(await sha256(enc.encode(m[1]))) + "'");
  return out;
}
/* Skripte bleiben streng (nur eigene Datei + Hash des Inline-Skripts, keine Inline-Ereignisse, kein eval). Die übrigen Richtlinien sind so weit geöffnet, wie die
   bestehende App es braucht: Google Fonts, Bilder/Rezepte/Webcams von https-Adressen, Cloud-Dienste und der optionale eigene KI-Worker (beliebige https-Adresse), YouTube-Videos. */
const cspKey = (c, key) => key + "|" + (c.env.TURNSTILE_SITEKEY ? "t" : "");
async function buildCsp(c, html, key) {
  const ck = cspKey(c, key);
  if (CSP_CACHE.has(ck)) return CSP_CACHE.get(ck);
  const hashes = await inlineScriptHashes(html);
  const ts = c.env.TURNSTILE_SITEKEY ? " https://challenges.cloudflare.com" : "";
  const csp = ["default-src 'self'", "script-src 'self' " + hashes.join(" ") + ts, "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "img-src 'self' data: blob: https:", "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' https:", "worker-src 'self' blob:", "manifest-src 'self' data:", "media-src 'self' blob: data: https:",
    "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com" + ts, "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join("; ");
  if (CSP_CACHE.size > 20) CSP_CACHE.clear();
  CSP_CACHE.set(ck, csp);
  return csp;
}
/* Admin- und Entwickler-Seite: eigene, strengere Richtlinie – sie sprechen nur mit dem eigenen Server (keine Schriften, Bilder, Frames oder Verbindungen nach außen). */
const buildAdminCsp = (html) => buildPageCsp(html, "admin");
async function buildPageCsp(html, tag) {
  const ck = tag + ":" + html.length;
  if (CSP_CACHE.has(ck)) return CSP_CACHE.get(ck);
  const hashes = await inlineScriptHashes(html);
  const csp = ["default-src 'self'", "script-src 'self' " + hashes.join(" "), "script-src-attr 'none'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self' data:",
    "connect-src 'self'", "worker-src 'none'", "manifest-src 'none'", "media-src 'none'", "frame-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join("; ");
  CSP_CACHE.set(ck, csp);
  return csp;
}
function baseHeaders(c, h) {
  h.set("x-content-type-options", "nosniff");
  h.set("referrer-policy", "strict-origin-when-cross-origin");
  h.set("permissions-policy", "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), bluetooth=()");
  h.set("x-frame-options", "DENY");
  h.set("cross-origin-opener-policy", "same-origin-allow-popups");
  if (isHttps(c)) h.set("strict-transport-security", "max-age=31536000; includeSubDomains");
}
function finalize(c, res) {
  const h = new Headers(res.headers);
  baseHeaders(c, h);
  for (const ck of c.setCookies) h.append("set-cookie", ck);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

/* ---- statische Dateien: nur eine feste Liste ist öffentlich (kein Quelltext, keine Tests, keine Server-Datei) */
const PUBLIC_PATHS = new Set(["/", "/index.html", "/sw.js", "/manifest.webmanifest", "/favicon.ico", "/favicon.png", "/apple-touch-icon.png", "/robots.txt"]);
// Weitere freigegebene Dateien: die Symbole (/icons/…) und die Rechtstexte (mit und ohne „.html“). Eine neue Seite hier ergänzen – alles andere liefert der Server nie aus.
const PUBLIC_FILE_RE = /^\/(?:icons\/[A-Za-z0-9_-]+\.(?:png|svg|ico|webp)|legal\/(?:datenschutz|agb|impressum)(?:\.html)?)$/;
function isPublicPath(p) { return PUBLIC_PATHS.has(p) || PUBLIC_FILE_RE.test(p); }
const NOT_FOUND = () => new Response("Nicht gefunden", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
/* Cloudflare Pages leitet „schöne Adressen“ um (/index.html → /, /seite.html → /seite). Solche Weiterleitungen folgt der Server selbst, damit die Seite unter der
   angefragten Adresse direkt (ohne Umweg, ohne Endlosschleife) ausgeliefert wird. Fremde Ziele oder Schleifen ergeben „nicht gefunden“. */
function assetHeaders() { return new Headers(); }   // keine Cookies, keine Kompression, keine Bedingungs-Kopfzeilen: der Server liest die Seite als Text und prüft den Zwischenspeicher selbst
async function assetFetch(c, path) {
  const seen = new Set();
  let url = c.url.origin + path, res = null;
  for (let hop = 0; hop < 3; hop++) {
    seen.add(url);
    res = await c.env.ASSETS.fetch(new Request(url, { method: "GET", headers: assetHeaders() }));
    const loc = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!loc) return res;
    let next; try { next = new URL(loc, url); } catch (e) { return NOT_FOUND(); }
    if (next.origin !== c.url.origin || seen.has(next.href)) return NOT_FOUND();
    url = next.href;
  }
  return NOT_FOUND();
}
/* Zwischenspeicher-Prüfung: Die Antwort trägt ein eigenes ETag. Bei der Startseite fließt die berechnete Sicherheitsrichtlinie mit ein – ändert sich sie (z. B. Turnstile an/aus),
   gilt der Zwischenspeicher des Browsers nicht mehr. Der Asset-Server bekommt keine Bedingungs-Kopfzeilen; die Prüfung (304) macht dieser Server selbst. */
function etagMatches(inm, etag) {
  if (!inm || !etag) return false;
  const norm = (v) => v.trim().replace(/^W\//, "");
  return inm.trim() === "*" || inm.split(",").some((v) => norm(v) === norm(etag));
}
async function serveStatic(c) {
  const p = c.url.pathname;
  if (!isPublicPath(p) || !c.env.ASSETS) return NOT_FOUND();
  let res = await assetFetch(c, p);
  if (res.status === 404 && p === "/") res = await assetFetch(c, "/index.html");        // Asset-Server ohne Startseiten-Zuordnung
  if (res.status !== 200) return res;
  const h = new Headers(res.headers);
  const isHtml = /text\/html/i.test(String(h.get("content-type") || ""));
  const ext = /\.([A-Za-z0-9]+)$/.exec(p);
  if (isHtml && ext && ext[1].toLowerCase() !== "html") return NOT_FOUND();   // Einzelseiten-Modus des Asset-Servers: eine fehlende Datei darf nicht als Startseite erscheinen
  let body = res.body;
  if (isHtml) {
    const assetTag = h.get("etag") || "";
    let csp = assetTag ? CSP_CACHE.get(cspKey(c, assetTag)) : null;       // bekannte Datei: Richtlinie liegt schon vor, der Inhalt wird nur durchgereicht (spart Rechenzeit)
    if (!csp) {
      const html = await res.text();
      h.delete("content-length"); h.delete("content-encoding");
      csp = await buildCsp(c, html, assetTag || (":" + html.length));
      body = html;
    }
    h.set(c.cfg.cspStrict ? "content-security-policy" : "content-security-policy-report-only", csp);
    h.set("cache-control", "no-cache");
    const tag = (h.get("etag") || "").replace(/^W\//, "").replace(/"/g, "");
    if (tag) h.set("etag", '"' + tag + "." + b64u((await sha256(enc.encode((c.cfg.cspStrict ? "S" : "R") + csp))).slice(0, 9)) + '"');
  } else if (p === "/sw.js") { h.set("cache-control", "no-cache"); h.set("service-worker-allowed", "/"); }
  if (etagMatches(c.request.headers.get("if-none-match"), h.get("etag"))) { h.delete("content-length"); return new Response(null, { status: 304, headers: h }); }
  return new Response(body, { status: 200, headers: h });
}
async function serveAdmin(c) {
  let s = null;
  try { s = await getSession(c); } catch (e) { s = null; }
  if (!s || s.user.role !== "admin") return new Response("Nicht gefunden", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  if (c.cfg.requireAdmin2fa && (!s.user.totp_enabled || !s.mfaAt || Date.now() - s.mfaAt > MFA_FRESH_MS)) {
    return new Response("Für den Admin-Bereich ist die Zwei-Faktor-Anmeldung nötig. Bitte in der App unter Konto → Sicherheit einrichten bzw. neu anmelden.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  const csp = await buildAdminCsp(ADMIN_HTML);
  return new Response(ADMIN_HTML, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": csp } });
}

/* Entwickler-Seite: gibt es nur in „staging“ und „test“. In der Produktion ist sie nicht vorhanden (404, wie jede unbekannte Adresse).
   Die Anmeldung der Seite ist ein reiner Sichtschutz im Browser; geheim ist darin nichts (die Schlüssel entstehen erst im Browser des Besuchers). */
async function serveDev(c) {
  if (c.cfg.isProduction) return NOT_FOUND();
  const csp = await buildPageCsp(DEV_HTML, "dev");
  return new Response(DEV_HTML, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": csp, "x-robots-tag": "noindex, nofollow, noarchive" } });
}

async function handleApi(c) {
  const key = c.request.method + " " + c.url.pathname;
  let handler = ROUTES[key], params = {};
  if (!handler) {
    for (const r of PATTERN_ROUTES) {
      if (r.method !== c.request.method) continue;
      const m = r.re.exec(c.url.pathname);
      if (m) { handler = r.handler; r.names.forEach((n, i) => { params[n] = m[i + 1]; }); break; }
    }
  }
  if (!handler) fail(404, "not_found", "Diese Funktion gibt es nicht.");
  c.params = params;
  if (!NO_ORIGIN_CHECK[key]) checkOrigin(c);
  await ensureSchema(c);
  await loadTestOffset(c);
  return handler(c);
}
async function handleFetch(request, env, ctx) {
  const c = { env, ctx, request, url: new URL(request.url), cfg: cfg(env), setCookies: [], ip: getIp(request), params: {} };
  try {
    const p = c.url.pathname;
    // Produktion: nur unter der eigenen Adresse erreichbar (z. B. nicht über *.pages.dev)
    if (c.cfg.isProduction && c.cfg.appOrigin && c.url.origin !== c.cfg.appOrigin && request.method === "GET" && p.indexOf("/api/") !== 0) {
      return Response.redirect(c.cfg.appOrigin + p + c.url.search, 308);
    }
    if (p.indexOf("/api/") === 0) return finalize(c, await handleApi(c));
    if (p === "/admin" || p === "/admin/") { return finalize(c, await serveAdmin(c)); }
    if (request.method !== "GET" && request.method !== "HEAD") return finalize(c, new Response("Methode nicht erlaubt", { status: 405 }));
    if (p === "/entwickler" || p === "/entwickler/") return finalize(c, await serveDev(c));
    return finalize(c, await serveStatic(c));
  } catch (e) {
    if (e instanceof HttpError) {
      const body = { ok: false, error: e.code, message: e.message };
      if (e.extra) Object.assign(body, e.extra);
      const headers = {};
      if (e.extra && e.extra.retryAfterSec) headers["retry-after"] = String(e.extra.retryAfterSec);
      return finalize(c, json(body, e.status, headers));
    }
    console.error("Fehler", c.request.method, c.url.pathname, e && e.stack || e);
    return finalize(c, json({ ok: false, error: "server_error", message: "Interner Fehler. Bitte später erneut versuchen." }, 500));
  }
}

export default { fetch: handleFetch };
