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
