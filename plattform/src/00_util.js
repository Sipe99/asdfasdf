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
