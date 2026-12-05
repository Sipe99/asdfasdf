import { test, assert, makeWorld, clock, verifyTicket, day, hour, minute } from "./harness.mjs";

const G1 = "Szenario 1 · Registrierung und E-Mail-Bestätigung";
const G2 = "Szenario 2 · Start der 7-Tage-Testphase";
const G3 = "Szenario 3 · Exaktes Ende nach 7 Tagen";
const G4 = "Szenario 4 · Manipulation der lokalen Uhr";
const G5 = "Szenario 5 · Browserdaten löschen";
const G6 = "Szenario 6 · Geräte-/Browserwechsel";
const G7 = "Szenario 7 · Versuch einer erneuten Testphase";
const G13 = "Szenario 13 · Zugriff auf fremde Konten";

const PW = "Sehr-sicheres-Passwort-1";
const T0 = Date.UTC(2026, 11, 7, 8, 0, 0);

/* ---------------------------------------------------------------- Szenario 1 */
test(G1, "Registrierung sendet Bestätigungs-Mail, Konto bleibt bis zur Bestätigung gesperrt", async () => {
  const w = await makeWorld(); const c = w.client();
  const r = await c.post("/api/auth/register", { email: "anna@example.com", password: PW, name: "Anna", acceptTerms: true });
  assert.equal(r.status, 200); assert.equal(r.json.ok, true);
  const m = w.lastMail("anna@example.com");
  assert.ok(m, "Mail fehlt"); assert.match(m.text, /verify=/); assert.match(m.subject, /bestätige/i);
  assert.equal(w.user("anna@example.com").status, "pending");
  assert.equal(w.user("anna@example.com").trial_started_at, null, "Testphase darf vor der Bestätigung nicht laufen");
  const l = await c.post("/api/auth/login", { email: "anna@example.com", password: PW });
  assert.equal(l.status, 403); assert.equal(l.json.error, "not_verified");
  assert.equal(Object.keys(c.jar).length, 0, "ohne Bestätigung darf es keine Sitzung geben");
});
test(G1, "Bestätigungs-Link aktiviert das Konto, meldet aber nicht automatisch an", async () => {
  const w = await makeWorld(); const c = w.client();
  const s = await c.signup("anna@example.com");
  assert.equal(s.verify.status, 200); assert.equal(s.verify.json.email, "anna@example.com");
  assert.equal(Object.keys(c.jar).length, 0, "Verify darf keine Sitzung anlegen");
  assert.equal(w.user("anna@example.com").status, "active");
  const l = await c.post("/api/auth/login", { email: "anna@example.com", password: PW });
  assert.equal(l.status, 200); assert.equal(l.json.user.email, "anna@example.com");
  assert.ok(c.jar["__Host-sn"], "Sitzungs-Cookie (__Host-) erwartet");
});
test(G1, "Link ist nur einmal gültig; falsches/abgelaufenes Token wird abgelehnt", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client();
  await c.post("/api/auth/register", { email: "a@example.com", password: PW, acceptTerms: true });
  const token = w.tokenFromMail("a@example.com", "verify");
  assert.equal((await c.post("/api/auth/verify", { token: token + "x" })).status, 400);
  assert.equal((await c.post("/api/auth/verify", { token: "A".repeat(43) })).status, 400);
  assert.equal((await c.post("/api/auth/verify", { token })).status, 200);
  assert.equal((await c.post("/api/auth/verify", { token })).status, 400, "zweite Benutzung muss scheitern");
  await c.post("/api/auth/register", { email: "b@example.com", password: PW, acceptTerms: true });
  const t2 = w.tokenFromMail("b@example.com", "verify");
  clock.advance(24 * hour + minute);
  assert.equal((await c.post("/api/auth/verify", { token: t2 })).status, 400, "nach 24 h abgelaufen");
});
test(G1, "Eingaben werden geprüft (E-Mail, schwaches Passwort, Wegwerf-Adresse, Einwilligung)", async () => {
  const w = await makeWorld(); const c = w.client();
  assert.equal((await c.post("/api/auth/register", { email: "kaputt", password: PW, acceptTerms: true })).json.error, "bad_email");
  assert.equal((await c.post("/api/auth/register", { email: "x@example.com", password: "kurz", acceptTerms: true })).json.error, "weak_password");
  assert.equal((await c.post("/api/auth/register", { email: "x@example.com", password: "passwort123", acceptTerms: true })).json.error, "weak_password");
  assert.equal((await c.post("/api/auth/register", { email: "x@mailinator.com", password: PW, acceptTerms: true })).json.error, "disposable_email");
  assert.equal((await c.post("/api/auth/register", { email: "x@example.com", password: PW })).json.error, "terms_required");
  assert.equal(w.users().length, 0);
});
test(G1, "Bestehende Adressen werden nicht verraten (gleiche Antwort), Besitzer bekommt Hinweis-Mail", async () => {
  const w = await makeWorld(); const c = w.client();
  await c.signup("anna@example.com");
  const before = w.mails.length;
  const r1 = await c.post("/api/auth/register", { email: "anna@example.com", password: PW, acceptTerms: true });
  const r2 = await c.post("/api/auth/register", { email: "neu@example.com", password: PW, acceptTerms: true });
  assert.equal(r1.status, 200); assert.deepEqual(r1.json, r2.json, "Antworten müssen gleich sein");
  assert.equal(w.users().length, 2);
  assert.equal(w.mails.length, before + 2);
  assert.match(w.lastMail("anna@example.com").subject, /bereits ein Konto/);
  // Anmeldung: unbekannte Adresse und falsches Passwort sind nicht unterscheidbar
  const a = await c.post("/api/auth/login", { email: "gibtsnicht@example.com", password: PW });
  const b = await c.post("/api/auth/login", { email: "anna@example.com", password: PW + "x" });
  assert.equal(a.status, 401); assert.deepEqual(a.json, b.json);
  const f1 = await c.post("/api/auth/forgot", { email: "anna@example.com" });
  const f2 = await c.post("/api/auth/forgot", { email: "gibtsnicht@example.com" });
  assert.deepEqual(f1.json, f2.json);
});
test(G1, "Alias-Schreibweisen (+Zusatz, Gmail-Punkte, googlemail) sind dasselbe Konto", async () => {
  const w = await makeWorld(); const c = w.client();
  await c.signup("max.mustermann@gmail.com");
  for (const alias of ["maxmustermann@gmail.com", "max.mustermann+test@gmail.com", "m.a.x.mustermann@googlemail.com"]) {
    await c.post("/api/auth/register", { email: alias, password: PW, acceptTerms: true });
  }
  assert.equal(w.users().length, 1, "es darf nur ein Konto geben");
  const l = await c.post("/api/auth/login", { email: "Max.Mustermann+Test@Gmail.com", password: PW });
  assert.equal(l.status, 200, "Anmeldung mit Alias-Schreibweise geht auf dasselbe Konto");
});
test(G1, "Unbestätigte Registrierung kann nicht von einem Dritten „vorbelegt“ werden", async () => {
  const w = await makeWorld(); const attacker = w.client("1.1.1.1"), victim = w.client("2.2.2.2");
  await attacker.post("/api/auth/register", { email: "opfer@example.com", password: "Angreifer-Passwort-1", acceptTerms: true });
  await victim.post("/api/auth/register", { email: "opfer@example.com", password: PW, acceptTerms: true });
  const token = w.tokenFromMail("opfer@example.com", "verify");
  assert.equal((await victim.post("/api/auth/verify", { token })).status, 200);
  assert.equal((await attacker.post("/api/auth/login", { email: "opfer@example.com", password: "Angreifer-Passwort-1" })).status, 401, "altes Angreifer-Passwort darf nicht mehr gelten");
  assert.equal((await victim.post("/api/auth/login", { email: "opfer@example.com", password: PW })).status, 200);
});
test(G1, "Nur ADMIN_EMAILS werden Admin; alle anderen bleiben normale Nutzer", async () => {
  const w = await makeWorld(); const c = w.client();
  await c.signup("boss@example.com"); await c.signup("worker@example.com");
  assert.equal(w.user("boss@example.com").role, "admin"); assert.equal(w.user("worker@example.com").role, "user");
});
test(G1, "Begrenzung: zu viele Registrierungen von einer Adresse werden gebremst", async () => {
  const w = await makeWorld(); const c = w.client("9.9.9.9"); let last;
  for (let i = 0; i < 10; i++) last = await c.post("/api/auth/register", { email: "u" + i + "@example.com", password: PW, acceptTerms: true });
  assert.equal(last.status, 429); assert.equal(last.json.error, "rate_limited");
});
test(G1, "Passwort-Zurücksetzen: Link wirkt einmal, beendet alle Sitzungen, Testphase bleibt unverändert", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client(), d = w.client();
  await c.signupLogin("anna@example.com");
  const trialEnd = w.user("anna@example.com").trial_ends_at;
  await d.post("/api/auth/forgot", { email: "anna@example.com" });
  const token = w.tokenFromMail("anna@example.com", "reset");
  assert.equal((await d.post("/api/auth/reset", { token, password: "kurz" })).json.error, "weak_password");
  assert.equal((await d.post("/api/auth/reset", { token, password: "Neues-Passwort-2026" })).status, 200, "schwaches Passwort darf den Link nicht verbrauchen");
  assert.equal((await d.post("/api/auth/reset", { token, password: "Nochmal-Anderes-3" })).status, 400);
  assert.equal((await c.get("/api/me")).status, 401, "alte Sitzung muss beendet sein");
  assert.equal((await d.post("/api/auth/login", { email: "anna@example.com", password: PW })).status, 401);
  assert.equal((await d.post("/api/auth/login", { email: "anna@example.com", password: "Neues-Passwort-2026" })).status, 200);
  assert.equal(w.user("anna@example.com").trial_ends_at, trialEnd);
});
test(G1, "Passwort wird nur als versionierter PBKDF2-Hash gespeichert (kein Klartext, mit Salt, mit Pepper)", async () => {
  const w = await makeWorld(); const c = w.client();
  await c.signup("a@example.com"); await c.signup("b@example.com", PW);
  const rows = w.users();
  assert.match(rows[0].pw_hash, /^pbkdf2\$sha256\$\d+\$[\w-]+\$[\w-]+$/);
  assert.notEqual(rows[0].pw_hash, rows[1].pw_hash, "gleiche Passwörter müssen verschiedene Hashes ergeben (Salt)");
  assert.ok(!JSON.stringify(w.db.q("SELECT * FROM users")).includes(PW), "Klartext-Passwort in der Datenbank!");
  const w2 = await makeWorld({ env: { PEPPER: "ein-ganz-anderer-pepper-1234567890" } });
  const c2 = w2.client(); await c2.signup("a@example.com");
  w2.db.x("UPDATE users SET pw_hash=?", rows[0].pw_hash);
  assert.equal((await c2.post("/api/auth/login", { email: "a@example.com", password: PW })).status, 401, "ohne den Pepper ist ein gestohlener Hash wertlos");
});
test(G1, "Zwei-Faktor (TOTP): Einrichtung, Anmeldung mit Code, Wiederverwendung eines Codes wird abgelehnt", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client();
  await c.signupLogin("boss@example.com");
  const s = await c.post("/api/me/totp/setup");
  assert.equal(s.status, 200); assert.match(s.json.otpauth, /^otpauth:\/\/totp\//);
  const secret = w.t.b32dec(s.json.secret);
  const code = await w.t.hotp(secret, Math.floor(Date.now() / 30000));
  assert.equal((await c.post("/api/me/totp/enable", { code: "000000" })).status, 400);
  assert.equal((await c.post("/api/me/totp/enable", { code })).status, 200);
  const d = w.client();
  assert.equal((await d.post("/api/auth/login", { email: "boss@example.com", password: PW })).json.error, "totp_required");
  assert.equal((await d.post("/api/auth/login", { email: "boss@example.com", password: PW, totp: code })).json.error, "bad_totp", "derselbe Code darf nicht erneut gelten");
  clock.advance(30000);
  const code2 = await w.t.hotp(secret, Math.floor(Date.now() / 30000));
  assert.equal((await d.post("/api/auth/login", { email: "boss@example.com", password: PW, totp: code2 })).status, 200);
  assert.ok(!w.db.one("SELECT totp_secret_enc FROM users").totp_secret_enc.includes(s.json.secret), "TOTP-Geheimnis darf nicht im Klartext liegen");
});

/* ---------------------------------------------------------------- Szenario 2 */
test(G2, "Testphase startet erst mit der Bestätigung und dauert genau 168 Stunden (Serverzeit)", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client();
  await c.post("/api/auth/register", { email: "anna@example.com", password: PW, acceptTerms: true });
  clock.advance(2 * hour);
  const token = w.tokenFromMail("anna@example.com", "verify");
  const v = await c.post("/api/auth/verify", { token });
  assert.equal(v.json.trial.state, "active");
  const u = w.user("anna@example.com");
  assert.equal(u.trial_started_at, T0 + 2 * hour); assert.equal(u.trial_ends_at, T0 + 2 * hour + 168 * hour);
  const me = await c.post("/api/auth/login", { email: "anna@example.com", password: PW });
  assert.equal(me.json.entitlement.pro, true); assert.equal(me.json.entitlement.source, "trial");
  assert.equal(me.json.entitlement.trial.remainingMs, 168 * hour);
  clock.advance(3 * day + 5 * hour);
  const me2 = await c.get("/api/me");
  assert.equal(me2.json.entitlement.trial.remainingMs, 168 * hour - (3 * day + 5 * hour));
});
test(G2, "Das Ticket ist von der Server-Signatur gedeckt und läuft spätestens nach 72 Stunden ab", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client();
  await c.signup("anna@example.com");
  const l = await c.post("/api/auth/login", { email: "anna@example.com", password: PW });
  const cfg = await c.get("/api/config");
  const p = await verifyTicket(l.json.ticket, cfg.json.ticketPublicKey);
  assert.ok(p, "Signatur ungültig"); assert.equal(p.pro, 1); assert.equal(p.src, "trial"); assert.equal(p.iat, T0); assert.equal(p.exp, T0 + 72 * hour);
  const fake = l.json.ticket.split(".")[0] + "." + "A".repeat(86);
  assert.equal(await verifyTicket(fake, cfg.json.ticketPublicKey), null, "gefälschte Signatur muss durchfallen");
  const body = JSON.parse(Buffer.from(l.json.ticket.split(".")[0], "base64url").toString());
  body.pro = 1; body.until = T0 + 999 * day;
  const forged = Buffer.from(JSON.stringify(body)).toString("base64url") + "." + l.json.ticket.split(".")[1];
  assert.equal(await verifyTicket(forged, cfg.json.ticketPublicKey), null, "verändertes Ticket muss durchfallen");
});

/* ---------------------------------------------------------------- Szenario 3 */
test(G3, "PRO endet auf die Millisekunde genau nach 7 Tagen; Konto und Daten bleiben erhalten", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client();
  await c.signupLogin("anna@example.com");
  const end = w.user("anna@example.com").trial_ends_at;
  clock.set(end - 1);
  const a = await c.get("/api/me");
  assert.equal(a.json.entitlement.pro, true); assert.equal(a.json.entitlement.trial.remainingMs, 1);
  clock.set(end);
  const b = await c.get("/api/me");
  assert.equal(b.status, 200, "Nutzer bleibt angemeldet"); assert.equal(b.json.entitlement.pro, false);
  assert.equal(b.json.entitlement.trial.state, "expired"); assert.equal(b.json.entitlement.source, "none");
  const cfg = await c.get("/api/config");
  const p = await verifyTicket(b.json.ticket, cfg.json.ticketPublicKey);
  assert.equal(p.pro, 0, "abgelaufenes Ticket darf kein PRO enthalten");
  assert.equal(w.users().length, 1, "Konto darf nicht gelöscht werden");
  assert.equal(w.user("anna@example.com").status, "active");
});
test(G3, "Server-Funktionen (KI) sind nach Ablauf hart gesperrt (402), davor frei", async () => {
  const w = await makeWorld({ env: { OPENAI_API_KEY: "sk-test" } }); clock.set(T0); const c = w.client();
  await c.signupLogin("anna@example.com");
  const end = w.user("anna@example.com").trial_ends_at;
  const t = await c.post("/api/ai", { test: true });
  assert.equal(t.status, 200); assert.equal(t.json.ready, true);
  clock.set(end);
  const r = await c.post("/api/ai", { text: "Montag sieben bis fünf" });
  assert.equal(r.status, 402); assert.equal(r.json.error, "pro_required");
});

/* ---------------------------------------------------------------- Szenario 4 */
test(G4, "Die Server-Berechtigung ignoriert jede Zeitangabe des Geräts (Header, Query, Body)", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client();
  await c.signupLogin("anna@example.com");
  const end = w.user("anna@example.com").trial_ends_at;
  clock.set(end + 5 * day);                                    // Testphase ist vorbei
  const evil = { date: new Date(T0).toUTCString(), "x-client-time": String(T0), "x-now": String(T0), "x-forwarded-date": String(T0) };
  for (const r of [await c.get("/api/me?now=" + T0 + "&time=" + T0 + "&clientTime=" + T0, evil), await c.post("/api/me/update", { now: T0, clientTime: T0, trial_ends_at: end + 99 * day }, evil)]) {
    assert.equal(r.status, 200);
  }
  assert.equal((await c.get("/api/me", evil)).json.entitlement.pro, false, "Gerätezeit darf PRO nicht zurückholen");
  assert.equal(w.user("anna@example.com").trial_ends_at, end, "Testende darf sich nicht verschieben lassen");
  const l = await c.post("/api/auth/login", { email: "anna@example.com", password: PW, now: T0, clientTime: T0, trial_ends_at: end + 99 * day }, evil);
  assert.equal(l.json.entitlement.pro, false);
  const p = await verifyTicket(l.json.ticket, (await c.get("/api/config")).json.ticketPublicKey);
  assert.equal(p.iat, end + 5 * day, "Ticketzeit kommt allein vom Server");
});
test(G4, "Zeit zurückstellen bringt keine neue Testphase: Ende steht in der Datenbank fest", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client();
  await c.signupLogin("anna@example.com");
  const before = w.db.one("SELECT trial_started_at s, trial_ends_at e FROM users");
  clock.set(T0 - 30 * day); await c.get("/api/me"); clock.set(T0 + 100 * day);
  await c.post("/api/auth/login", { email: "anna@example.com", password: PW });
  assert.deepEqual(w.db.one("SELECT trial_started_at s, trial_ends_at e FROM users"), before);
});

/* ---------------------------------------------------------------- Szenario 5 */
test(G5, "Nach Löschen aller Browserdaten (Cookies weg) gibt es keine neue Testphase", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client();
  await c.signupLogin("anna@example.com");
  const end = w.user("anna@example.com").trial_ends_at;
  clock.set(T0 + 5 * day);
  c.jar = {};                                                  // „Website-Daten löschen“
  assert.equal((await c.get("/api/me")).status, 401);
  const l = await c.post("/api/auth/login", { email: "anna@example.com", password: PW });
  assert.equal(l.status, 200); assert.equal(l.json.entitlement.trial.endsAt, end); assert.equal(l.json.entitlement.trial.remainingMs, end - Date.now());
});

/* ---------------------------------------------------------------- Szenario 6 */
test(G6, "Zweites Gerät/anderer Browser sieht dieselbe Berechtigung und dieselbe Restzeit", async () => {
  const w = await makeWorld(); clock.set(T0); const a = w.client("1.2.3.4"), b = w.client("5.6.7.8");
  await a.signupLogin("anna@example.com");
  clock.set(T0 + 2 * day);
  const l = await b.post("/api/auth/login", { email: "anna@example.com", password: PW });
  const m = await a.get("/api/me");
  assert.deepEqual(l.json.entitlement, m.json.entitlement);
  const s = await a.get("/api/me/sessions");
  assert.equal(s.json.sessions.length, 2); assert.equal(s.json.sessions.filter((x) => x.current).length, 1);
  await a.post("/api/me/sessions/revoke", { all: true });
  assert.equal((await b.get("/api/me")).status, 401, "anderes Gerät wurde abgemeldet");
  assert.equal((await a.get("/api/me")).status, 200, "eigene Sitzung bleibt");
});

/* ---------------------------------------------------------------- Szenario 7 */
test(G7, "Konto löschen und mit derselben Adresse neu registrieren: keine neue Testphase", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client();
  await c.signupLogin("anna@example.com");
  clock.set(T0 + 6 * day);
  const del = await c.post("/api/me/delete", { password: PW, confirm: true });
  assert.equal(del.status, 200); assert.equal(w.users().length, 0);
  const d = w.client(); const s = await d.signupLogin("anna@example.com");
  assert.equal(s.login.status, 200);
  assert.equal(s.login.json.entitlement.pro, false); assert.equal(s.login.json.entitlement.trial.state, "denied");
  assert.equal(w.user("anna@example.com").trial_started_at, null);
});
test(G7, "Auch mit Alias-Schreibweise (Punkte, +Zusatz, googlemail) gibt es keine zweite Testphase", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client();
  await c.signupLogin("max.muster@gmail.com", PW);
  await c.post("/api/me/delete", { password: PW, confirm: true });
  for (const alias of ["maxmuster+neu@gmail.com", "m.a.x.m.u.s.t.e.r@googlemail.com"]) {
    const d = w.client(); const s = await d.signupLogin(alias);
    assert.equal(s.login.json.entitlement.pro, false, alias + " bekam eine zweite Testphase");
    await d.post("/api/me/delete", { password: PW, confirm: true });
  }
});
test(G7, "Verifizierte Konten bekommen keinen neuen Bestätigungs-Link; „erneut senden“ ändert nichts", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client();
  await c.signupLogin("anna@example.com");
  const n = w.mails.length;
  assert.equal((await c.post("/api/auth/resend", { email: "anna@example.com" })).status, 200);
  assert.equal(w.mails.length, n, "es darf keine Verify-Mail geben");
  const before = w.db.one("SELECT trial_started_at s, trial_ends_at e FROM users");
  clock.advance(3 * day);
  await c.post("/api/auth/register", { email: "anna@example.com", password: PW, acceptTerms: true });
  assert.deepEqual(w.db.one("SELECT trial_started_at s, trial_ends_at e FROM users"), before);
});
test(G7, "Zwei Konten parallel: nur das erste bekommt die Testphase (Atomarität der Vergabe)", async () => {
  const w = await makeWorld(); clock.set(T0); const c = w.client();
  await c.post("/api/auth/register", { email: "x@example.com", password: PW, acceptTerms: true });
  const token = w.tokenFromMail("x@example.com", "verify");
  const uid = w.user("x@example.com").id;
  // zweites Konto mit derselben normalisierten Adresse ist per Eindeutigkeit ausgeschlossen:
  assert.throws(() => w.db.x("INSERT INTO users(id,email,email_norm,pw_hash,created_at) VALUES('zz','X@example.com','x@example.com','h',1)"), /UNIQUE/);
  const results = await Promise.all([c.post("/api/auth/verify", { token }), c.post("/api/auth/verify", { token })]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400], "genau eine Bestätigung darf gelingen");
  assert.equal(w.db.q("SELECT * FROM trial_ledger").length, 1);
  assert.equal(w.db.one("SELECT first_user_id f FROM trial_ledger").f, uid);
});

/* ---------------------------------------------------------------- Szenario 13 */
test(G13, "Ein Nutzer sieht und ändert nur seine eigenen Daten (kein Zugriff über fremde Kennungen)", async () => {
  const w = await makeWorld(); const a = w.client(), b = w.client();
  await a.signupLogin("a@example.com"); await b.signupLogin("b@example.com");
  const ua = w.user("a@example.com"), ub = w.user("b@example.com");
  const me = await a.get("/api/me?id=" + ub.id + "&user=" + ub.id, { "x-user-id": ub.id });
  assert.equal(me.json.user.id, ua.id);
  await a.post("/api/me/update", { id: ub.id, userId: ub.id, name: "Gehackt" });
  assert.notEqual(w.user("b@example.com").name, "Gehackt"); assert.equal(w.user("a@example.com").name, "Gehackt");
  const sess = await b.get("/api/me/sessions");
  await a.post("/api/me/sessions/revoke", { id: sess.json.sessions[0].id });
  assert.equal((await b.get("/api/me")).status, 200, "fremde Sitzung darf nicht beendet werden");
  const ex = await a.get("/api/me/export");
  assert.ok(!ex.text.includes("b@example.com"), "Export enthält fremde Daten");
  await a.post("/api/me/dropbox", { connected: true, userId: ub.id });
  assert.equal(w.user("b@example.com").dropbox_connected, 0);
});
test(G13, "Erfundene oder fremde Sitzungs-Cookies bringen nichts", async () => {
  const w = await makeWorld(); const a = w.client(), e = w.client();
  await a.signupLogin("a@example.com");
  e.jar["__Host-sn"] = "A".repeat(43);
  assert.equal((await e.get("/api/me")).status, 401);
  e.jar["__Host-sn"] = "x".repeat(300);
  assert.equal((await e.get("/api/me")).status, 401);
  const stolenHash = w.db.one("SELECT id FROM sessions").id;          // der in der DB gespeicherte Wert ist nur ein Hash
  e.jar["__Host-sn"] = stolenHash;
  assert.equal((await e.get("/api/me")).status, 401, "der Hash aus der Datenbank darf nicht als Cookie funktionieren");
});
test(G13, "Fremde Aufrufe von anderen Webseiten (CSRF) werden abgelehnt", async () => {
  const w = await makeWorld(); const a = w.client();
  await a.signupLogin("a@example.com");
  const evil = { origin: "https://evil.example" };
  const r = await a.raw("POST", "/api/me/update", JSON.stringify({ name: "x" }), Object.assign({ "content-type": "application/json" }, evil), true);
  assert.equal(r.status, 403); assert.equal(r.json.error, "bad_origin");
  const r2 = await a.raw("POST", "/api/me/update", JSON.stringify({ name: "x" }), { "content-type": "application/json" }, true);
  assert.equal(r2.status, 403, "ohne Herkunft ebenfalls ablehnen");
  const r3 = await a.raw("POST", "/api/me/update", JSON.stringify({ name: "ok" }), { "content-type": "application/json", "sec-fetch-site": "same-origin" }, true);
  assert.equal(r3.status, 200);
});
test(G13, "Konto löschen entfernt alle zugehörigen Daten und lässt andere Konten unberührt", async () => {
  const w = await makeWorld(); const a = w.client(), b = w.client();
  await a.signupLogin("a@example.com"); await b.signupLogin("b@example.com");
  const ub = w.user("b@example.com");
  assert.equal((await a.post("/api/me/delete", { password: "falsch-falsch-1", confirm: true })).status, 403);
  assert.equal((await a.post("/api/me/delete", { password: PW })).status, 400, "ohne ausdrückliche Bestätigung nicht löschen");
  assert.equal((await a.post("/api/me/delete", { password: PW, confirm: true })).status, 200);
  assert.equal(w.users().length, 1); assert.equal(w.users()[0].id, ub.id);
  for (const t of ["sessions", "email_tokens", "licenses", "subscriptions", "code_redemptions", "ai_usage"]) {
    assert.equal(w.db.q("SELECT * FROM " + t + " WHERE user_id<>?", ub.id).length, 0, t + " enthält noch Daten des gelöschten Kontos");
  }
  assert.equal((await b.get("/api/me")).status, 200);
});
test(G13, "Datenexport enthält die eigenen Daten, aber keine Geheimnisse (Passwort-Hash, TOTP-Geheimnis, Tokens)", async () => {
  const w = await makeWorld(); const a = w.client();
  await a.signupLogin("a@example.com");
  const ex = await a.get("/api/me/export");
  assert.equal(ex.status, 200); assert.match(ex.headers.get("content-disposition"), /attachment/);
  assert.ok(ex.text.includes("a@example.com"));
  assert.ok(!/pbkdf2|pw_hash|totp_secret|token/i.test(ex.text), "Geheimnis im Export");
});
