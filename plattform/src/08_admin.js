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
