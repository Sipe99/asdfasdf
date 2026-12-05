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
