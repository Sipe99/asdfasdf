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
