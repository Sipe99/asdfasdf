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
