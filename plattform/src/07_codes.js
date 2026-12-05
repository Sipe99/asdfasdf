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
