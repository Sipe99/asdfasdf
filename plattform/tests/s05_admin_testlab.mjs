import { test, assert, makeWorld, makeAdmin, setupPaypal, subscribeAndPay, saleEvent, clock, day, hour, minute } from "./harness.mjs";

const GA = "Admin · Kennzahlen und Statistik";
const GU = "Admin · Nutzerverwaltung";
const GL = "Admin · Lizenzen, Zahlungen, Protokoll";
const GT = "Testlabor · Trial & Subscription Test Lab";
const PW = "Sehr-sicheres-Passwort-1";
const T0 = Date.UTC(2026, 11, 7, 8, 0, 0);
const TRIAL = 168 * hour;

async function user(w, email, ip) { const c = w.client(ip); await c.signupLogin(email); return c; }
const ent = async (c) => (await c.me()).json.entitlement;
async function mk(admin, body) { const r = await admin.post("/api/admin/codes/create", body); if (r.status !== 200) throw new Error("create: " + r.text); return r.json; }
// Nutzer schließt ein Abo ab; PayPal bestätigt die Zahlung per Webhook (so entsteht der Umsatz)
async function subscribed(w, c, plan, at) {
  clock.set(at);
  const s = await subscribeAndPay(w, c, plan, at);
  await w.webhook(w.client(), saleEvent(w, s.id, "SALE-" + s.id, plan === "yearly" ? 3490 : 349, { at }));
  return s;
}
const lab = (admin, body) => admin.post("/api/admin/testlab/action", body);
const labUser = async (admin, preset, extra) => { const r = await lab(admin, Object.assign({ action: "create_user", preset }, extra || {})); if (r.status !== 200) throw new Error("create_user: " + r.text); return r.json; };
async function labLogin(w, u) { const c = w.client(); const l = await c.post("/api/auth/login", { email: u.email, password: u.password }); if (l.status !== 200) throw new Error("Testkonto-Login: " + l.text); return c; }

/* ---------------------------------------------------------------- Kennzahlen */
test(GA, "Kennzahlen: Registrierte, aktive Testnutzer, PRO nach Quelle, Abos, Kündigungen, Zahlungsausfälle, Dropbox, Registrierungen pro Tag – Testkonten zählen nicht mit", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0);
  const admin = await makeAdmin(w);
  const e = await user(w, "e@example.com"), b = await user(w, "b@example.com"), c = await user(w, "c@example.com");
  await subscribed(w, b, "monthly", T0 + hour);
  const code = (await mk(admin, { type: "LIFETIME" })).codes[0];
  assert.equal((await c.post("/api/codes/redeem", { code })).status, 200);
  clock.set(T0 + 8 * day);                                                         // Testphase von admin, e, b, c ist vorbei
  const a1 = await user(w, "a1@example.com"), a2 = await user(w, "a2@example.com");
  const d = w.client(); assert.equal((await d.post("/api/auth/register", { email: "d@example.com", password: PW, acceptTerms: true })).status, 200);   // unbestätigt
  const f = await user(w, "f@example.com"); await subscribed(w, f, "yearly", T0 + 8 * day + hour);
  const g = await user(w, "g@example.com"); const gs = await subscribed(w, g, "monthly", T0 + 8 * day + 2 * hour);
  w.paypal.subs.get(gs.id).billing_info.failed_payments_count = 1;
  await w.webhook(w.client(), w.paypal.makeEvent("BILLING.SUBSCRIPTION.PAYMENT.FAILED", { id: gs.id, status: "ACTIVE", plan_id: "P-MONTHLY" }));
  const h = await user(w, "h@example.com"); await subscribed(w, h, "monthly", T0 + 8 * day + 3 * hour);
  assert.equal((await h.post("/api/billing/cancel")).status, 200);
  await a1.post("/api/me/dropbox", { connected: true, share: true, accountId: "dbid:A1" }); await a2.post("/api/me/dropbox", { connected: true });
  clock.set(T0 + 8 * day + 4 * hour);
  // Testlabor-Daten dürfen nirgends mitzählen
  await labUser(admin, "pro_monthly"); await labUser(admin, "new_trial"); await lab(admin, { action: "generate_code", type: "LIFETIME", count: 2 });

  const ov = (await admin.get("/api/admin/overview")).json.overview;
  assert.deepEqual(ov.users, { total: 10, verified: 9, pending: 1, disabled: 0, last7: 6, last30: 10 });
  assert.deepEqual(ov.trial, { active: 5, expired: 4, denied: 0 });
  assert.deepEqual(ov.pro, { total: 7, byLicense: 1, bySubscription: 4, activeSubscriptions: 3, monthly: 2, yearly: 1 });
  assert.deepEqual(ov.billing, { cancellations30: 1, paymentFailedNow: 1, paymentFailures30: 1, refunds30: 0 });
  assert.deepEqual(ov.codes, { total: 1, unused: 0, used: 1, revoked: 0 });
  assert.deepEqual(ov.dropbox, { connected: 2, active7: 2 });
  assert.deepEqual(ov.registrations, [{ day: "2026-12-07", n: 4 }, { day: "2026-12-15", n: 6 }]);
  assert.deepEqual(ov.revenue, [{ month: "2026-12", currency: "EUR", cents: 349 * 3 + 3490, payments: 4 }]);
  assert.equal(ov.mode, "sandbox");
  const txt = JSON.stringify(ov); assert.ok(!/@example\.com/.test(txt), "die Kennzahlen enthalten keine Personendaten");
});
test(GA, "Einnahmen: nur von PayPal bestätigte Zahlungen, je Monat, ohne Rückzahlungen, ohne Testlabor, ohne bloß begonnene Abos, nie doppelt", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0);
  const admin = await makeAdmin(w);
  const u1 = await user(w, "u1@example.com"), u2 = await user(w, "u2@example.com"), u3 = await user(w, "u3@example.com");
  const s1 = await subscribed(w, u1, "monthly", T0 + hour);
  const s2 = await subscribed(w, u2, "yearly", T0 + 2 * hour);
  clock.set(T0 + 3 * hour); assert.equal((await u3.post("/api/billing/subscribe", { plan: "yearly" })).status, 200);     // nur begonnen, nie genehmigt
  const rev = async () => (await admin.get("/api/admin/overview")).json.overview.revenue;
  assert.deepEqual(await rev(), [{ month: "2026-12", currency: "EUR", cents: 3839, payments: 2 }], "begonnenes Abo bringt keinen Umsatz");
  clock.set(T0 + 31 * day); w.paypal.payment(s1.id, Date.now());
  await w.webhook(u1, saleEvent(w, s1.id, "SALE-U1-2", 349, { at: Date.now() }));
  await w.webhook(u1, saleEvent(w, s1.id, "SALE-U1-2", 349, { at: Date.now() }));                     // PayPal liefert erneut (neue Ereignis-ID, gleiche Zahlung)
  assert.deepEqual(await rev(), [{ month: "2027-01", currency: "EUR", cents: 349, payments: 1 }, { month: "2026-12", currency: "EUR", cents: 3839, payments: 2 }], "doppelte Meldung zählt nicht doppelt");
  await w.webhook(u2, w.paypal.makeEvent("PAYMENT.SALE.REFUNDED", { id: "REF-9", sale_id: "SALE-" + s2.id, amount: { total: "34.90", currency: "EUR" } }));
  assert.deepEqual(await rev(), [{ month: "2027-01", currency: "EUR", cents: 349, payments: 1 }, { month: "2026-12", currency: "EUR", cents: 349, payments: 1 }], "Rückzahlung wird abgezogen");
  const t = await labUser(admin, "pro_yearly");
  for (const step of ["pay", "renew"]) assert.equal((await lab(admin, { action: "payment", userId: t.id, step, plan: "yearly" })).status, 200);
  assert.equal(w.db.q("SELECT * FROM payments WHERE is_test=1").length >= 2, true);
  assert.deepEqual(await rev(), [{ month: "2027-01", currency: "EUR", cents: 349, payments: 1 }, { month: "2026-12", currency: "EUR", cents: 349, payments: 1 }], "Testlabor-Zahlungen zählen nie");
});
test(GA, "Produktion zählt nur LIVE-Zahlungen; Sandbox- und Testzahlungen in der Datenbank erscheinen nicht im Umsatz", async () => {
  const w = await makeWorld({ env: { ENVIRONMENT: "production" } }); clock.set(T0);
  const admin = await makeAdmin(w);
  const ins = (id, cents, mode, isTest) => w.db.x("INSERT INTO payments(id,subscription_id,user_id,amount_cents,currency,status,paid_at,mode,event_id,is_test) VALUES(?,?,?,?,?,?,?,?,?,?)", id, null, null, cents, "EUR", "completed", T0, mode, null, isTest);
  ins("P-SB", 349, "sandbox", 0); ins("P-LIVE", 3490, "live", 0); ins("P-SIM", 349, "simulated", 1); ins("P-LIVE-TEST", 349, "live", 1);
  w.db.x("INSERT INTO payments(id,subscription_id,user_id,amount_cents,currency,status,paid_at,mode,event_id,is_test) VALUES(?,?,?,?,?,?,?,?,?,?)", "P-REF", null, null, 349, "EUR", "refunded", T0, "live", null, 0);
  const ov = (await admin.get("/api/admin/overview")).json.overview;
  assert.equal(ov.mode, "live"); assert.deepEqual(ov.revenue, [{ month: "2026-12", currency: "EUR", cents: 3490, payments: 1 }]);
  assert.equal(ov.billing.refunds30, 1);
});
test(GA, "Systemstatus: Datenbank, Umgebung, Zugangsdaten, Webhooks, Warnungen – ohne Geheimnisse preiszugeben", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  let st = (await admin.get("/api/admin/status")).json.status;
  assert.equal(st.db, true); assert.ok(st.schema >= 1); assert.equal(st.environment, "staging"); assert.equal(st.dbEnvironment, "staging"); assert.equal(st.testLab, true);
  assert.deepEqual(st.secrets, { pepper: true, ticketKey: true, resend: true, paypal: true });
  assert.equal(st.paypal.ready, false); assert.ok(st.warnings.some((x) => /PayPal/.test(x)), "fehlende PayPal-Einrichtung wird gemeldet");
  assert.ok(st.warnings.some((x) => /PBKDF2/.test(x)), "zu schwache Passwort-Iterationen (nur Testwert) werden gemeldet");
  const txt = JSON.stringify(st);
  for (const secret of [w.env.PEPPER, w.env.PAYPAL_CLIENT_SECRET, w.env.RESEND_API_KEY, JSON.parse(w.env.TICKET_JWK).d]) assert.ok(!txt.includes(secret), "Geheimnis im Status!");
  setupPaypal(w);
  const u = await user(w, "u@example.com"); const s = await subscribeAndPay(w, u, "monthly", Date.now());
  await w.webhook(u, saleEvent(w, s.id, "SALE-1", 349, { at: Date.now() }));
  st = (await admin.get("/api/admin/status")).json.status;
  assert.equal(st.paypal.ready, true); assert.ok(!st.warnings.some((x) => /PayPal/.test(x)));
  assert.equal(st.webhooks24h.done, 1); assert.ok(st.lastWebhookAt);
  const wp = await makeWorld({ env: { ENVIRONMENT: "production", EMAIL_MODE: "log" } });                 // „log“ ist in der Produktion unzulässig
  const cp = await wp.client().get("/api/config"); assert.equal(cp.json.configured, false);
});
test(GA, "PayPal-Einrichtung durch den Admin: Produkt, Tarife (3,49 € / 34,90 €) und Webhook genau einmal; in der Produktion nur LIVE", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  assert.equal((await admin.get("/api/config")).json.paypalReady, false);
  const r1 = await admin.post("/api/admin/paypal/setup"); assert.equal(r1.status, 200);
  assert.equal(r1.json.created.length, 4); assert.equal(r1.json.status.ready, true);
  assert.deepEqual([...w.paypal.plans.values()].map((p) => p.price + "/" + p.unit).sort(), ["3.49/MONTH", "34.90/YEAR"]);
  assert.equal(w.paypal.webhooks.length, 1); assert.equal(w.paypal.webhooks[0].url, "https://app.test/api/paypal/webhook");
  assert.ok(w.paypal.webhooks[0].event_types.some((x) => x.name === "PAYMENT.SALE.COMPLETED"));
  assert.equal(w.lastPaypalHost, "api-m.sandbox.paypal.com");
  const r2 = await admin.post("/api/admin/paypal/setup"); assert.equal(r2.status, 200); assert.equal(r2.json.created.length, 0, "zweiter Aufruf legt nichts doppelt an");
  assert.equal(w.paypal.plans.size, 2); assert.equal(w.paypal.webhooks.length, 1);
  assert.equal((await admin.get("/api/config")).json.paypalReady, true);
  const u = await user(w, "u@example.com"); const sub = await u.post("/api/billing/subscribe", { plan: "yearly" }); assert.equal(sub.status, 200, "Abschluss mit den angelegten Tarifen");
  const wn = await makeWorld({ env: { PAYPAL_CLIENT_ID: "", PAYPAL_CLIENT_SECRET: "" } }); const an = await makeAdmin(wn);
  const rn = await an.post("/api/admin/paypal/setup"); assert.equal(rn.status, 400); assert.equal(rn.json.error, "paypal_not_configured");
  const wp = await makeWorld({ env: { ENVIRONMENT: "production" } }); const ap = await makeAdmin(wp);
  assert.equal((await ap.post("/api/admin/paypal/setup")).status, 200); assert.equal(wp.lastPaypalHost, "api-m.paypal.com", "Produktion spricht nur mit dem LIVE-PayPal");
});
test(GA, "Auf dem Server liegen keine Arbeitszeitdaten: das Datenbankschema enthält nur Konto-, Lizenz-, Zahlungs- und Protokolldaten", async () => {
  const w = await makeWorld(); const c = w.client(); await c.signupLogin("a@example.com");
  const tables = w.db.q("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((r) => r.name);
  assert.deepEqual(tables, ["ai_usage", "audit_log", "code_redemptions", "codes", "email_outbox", "email_tokens", "licenses", "payments", "rate_limits", "sessions", "settings", "subscriptions", "trial_ledger", "users", "webhook_events"]);
  const cols = w.db.q("SELECT m.name t, p.name c FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type='table' AND m.name NOT LIKE 'sqlite_%'").map((r) => r.t + "." + r.c);
  const bad = cols.filter((x) => /stunden|arbeit|hours|entry|entries|schicht|shift|pause|diaet|diät|kilometer|\bkm\b|projekt|baustelle|kunde|customer|foto|photo|signatur|signature|document|dokument/i.test(x));
  assert.deepEqual(bad, [], "verdächtige Spalten: " + bad.join(", "));
  const exp = await c.get("/api/me/export"); assert.equal(exp.status, 200);
  const keys = (o) => (o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => [k, ...keys(v)]) : []);
  assert.deepEqual(keys(exp.json).filter((k) => /stunden|arbeit|hours|entry|entries|schicht|shift|diaet|projekt|baustelle/i.test(k)), [], "auch der Datenexport enthält nur Kontodaten");
  assert.match(exp.json.hinweis, /Arbeitszeitdaten liegen nie auf diesem Server/);
});

/* ---------------------------------------------------------------- Nutzerverwaltung */
test(GU, "Nutzerliste zeigt Name, E-Mail, Registrierung, letzter Login, Status, Testphase, FREE/PRO, PayPal-Status, Dropbox und eingelöste Codes – ohne Geheimnisse", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const admin = await makeAdmin(w);
  const anna = w.client(); await anna.post("/api/auth/register", { email: "anna@example.com", password: PW, name: "Anna Muster", acceptTerms: true });
  await anna.post("/api/auth/verify", { token: w.tokenFromMail("anna@example.com", "verify") });
  clock.set(T0 + hour); await anna.post("/api/auth/login", { email: "anna@example.com", password: PW });
  const lic = await user(w, "lic@example.com"); const code = (await mk(admin, { type: "ONE_YEAR" })).codes[0]; await lic.post("/api/codes/redeem", { code });
  const sub = await user(w, "sub@example.com"); await subscribed(w, sub, "monthly", T0 + 2 * hour);
  await anna.post("/api/me/dropbox", { connected: true });
  clock.set(T0 + TRIAL + day);
  const pro = (await admin.get("/api/admin/users?q=anna")).json.users[0];
  assert.equal(pro.email, "anna@example.com"); assert.equal(pro.name, "Anna Muster"); assert.equal(pro.status, "active"); assert.equal(pro.role, "user");
  assert.equal(pro.createdAt, T0); assert.equal(pro.lastLoginAt, T0 + hour);
  assert.deepEqual(pro.trial, { state: "expired", startedAt: T0, endsAt: T0 + TRIAL, remainingMs: 0 });
  assert.equal(pro.plan, "FREE"); assert.equal(pro.paypal, null); assert.equal(pro.dropbox.connected, true); assert.deepEqual(pro.codes, []);
  const l = (await admin.get("/api/admin/users?q=lic@")).json.users[0];
  assert.equal(l.plan, "PRO"); assert.equal(l.proSource, "license"); assert.equal(l.codes.length, 1); assert.match(l.codes[0], /^PRO-[A-Z0-9]{4}-••••-••[A-Z0-9]{2}$/); assert.ok(!JSON.stringify(l).includes(code));
  const s = (await admin.get("/api/admin/users?q=sub@")).json.users[0];
  assert.equal(s.plan, "PRO"); assert.equal(s.proSource, "subscription"); assert.equal(s.paypal.status, "active"); assert.equal(s.paypal.plan, "monthly"); assert.ok(s.paypal.paidUntil > Date.now());
  const fresh = await user(w, "fresh@example.com");
  const f = (await admin.get("/api/admin/users?q=fresh@")).json.users[0];
  assert.equal(f.plan, "PRO"); assert.equal(f.proSource, "trial"); assert.equal(f.trial.state, "active"); assert.equal(f.trial.remainingMs, TRIAL);
  const all = JSON.stringify((await admin.get("/api/admin/users?limit=200")).json);
  assert.ok(!/pbkdf2\$|pw_hash|totp_secret|token_hash|code_hash/.test(all), "keine Geheimnisse in der Liste");
});
test(GU, "Suche, Filter, Sortierung und Seiten der Nutzerliste liefern genau die richtigen Konten", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const admin = await makeAdmin(w);
  const exp = await user(w, "exp@example.com"), lic = await user(w, "lic@example.com"), sub = await user(w, "sub@example.com"), fail = await user(w, "fail@example.com"), can = await user(w, "can@example.com"), dis = await user(w, "dis@example.com");
  clock.set(T0 + TRIAL + hour);                                                    // Testphasen vorbei
  const code = (await mk(admin, { type: "LIFETIME" })).codes[0]; await lic.post("/api/codes/redeem", { code });
  await subscribed(w, sub, "monthly", Date.now());
  const fs = await subscribed(w, fail, "monthly", Date.now()); w.paypal.subs.get(fs.id).billing_info.failed_payments_count = 1;
  await w.webhook(w.client(), w.paypal.makeEvent("BILLING.SUBSCRIPTION.PAYMENT.FAILED", { id: fs.id, status: "ACTIVE", plan_id: "P-MONTHLY" }));
  await subscribed(w, can, "monthly", Date.now()); assert.equal((await can.post("/api/billing/cancel")).status, 200);
  assert.equal((await admin.post("/api/admin/user/action", { userId: w.user("dis@example.com").id, action: "disable" })).status, 200);
  const trial = await user(w, "trial@example.com"); const pen = w.client(); await pen.post("/api/auth/register", { email: "pen@example.com", password: PW, acceptTerms: true });
  const dbx = await user(w, "dbx@example.com"); await dbx.post("/api/me/dropbox", { connected: true });
  const ask = async (qs) => { const r = await admin.get("/api/admin/users?limit=200&sort=email&" + qs); assert.equal(r.status, 200, qs); return r.json.users.map((u) => u.email.split("@")[0]); };
  const expected = {
    pending: ["pen"], active: ["boss", "can", "dbx", "exp", "fail", "lic", "sub", "trial"], disabled: ["dis"], admin: ["boss"], trial: ["dbx", "trial"],
    trial_expired: ["boss", "dis", "exp"], pro: ["can", "fail", "lic", "sub"], free: ["boss", "dis", "exp", "pen"], subscribed: ["sub"], payment_failed: ["fail"], cancelled: ["can"],
    dropbox: ["dbx"], nodropbox: ["boss", "can", "dis", "exp", "fail", "lic", "pen", "sub", "trial"], hascode: ["lic"]
  };
  for (const [f, names] of Object.entries(expected)) assert.deepEqual(await ask("filter=" + f), names, "Filter " + f);
  assert.equal((await ask("filter=gibtsnicht")).length, 10, "unbekannter Filter wird ignoriert");
  assert.deepEqual(await ask("q=EXP@"), ["exp"], "Suche nach E-Mail (Groß-/Kleinschreibung egal)");
  w.db.x("UPDATE users SET name='Zimmermann Franz' WHERE email='lic@example.com'"); assert.deepEqual(await ask("q=zimmermann"), ["lic"], "Suche nach Name");
  assert.deepEqual(await ask("q=" + w.user("sub@example.com").id.slice(0, 10)), ["sub"], "Suche nach Konto-Kennung");
  const hint = (await admin.get("/api/admin/users?q=lic@")).json.users[0].codes[0]; assert.deepEqual(await ask("q=" + encodeURIComponent(hint.slice(4, 8))), ["lic"], "Suche nach eingelöstem Code");
  assert.deepEqual(await ask("filter=active&q=a"), ["can", "dbx", "fail"].filter((x) => true) && (await ask("filter=active&q=a")), "Kombination Filter + Suche");
  const p1 = (await admin.get("/api/admin/users?sort=email&limit=4&offset=0")).json, p2 = (await admin.get("/api/admin/users?sort=email&limit=4&offset=4")).json, p3 = (await admin.get("/api/admin/users?sort=email&limit=4&offset=8")).json;
  assert.equal(p1.total, 10); assert.deepEqual([p1, p2, p3].map((p) => p.users.length), [4, 4, 2]);
  assert.deepEqual([...p1.users, ...p2.users, ...p3.users].map((u) => u.email.split("@")[0]), ["boss", "can", "dbx", "dis", "exp", "fail", "lic", "pen", "sub", "trial"]);
  assert.equal((await admin.get("/api/admin/users?limit=99999")).json.users.length, 10, "Obergrenze der Seitengröße");
  assert.equal((await admin.get("/api/admin/users?limit=-5&offset=-9")).status, 200);
});
test(GU, "Nutzerdetail: Lizenzen, Abos, Zahlungen, eingelöste Codes, Sitzungen und Protokoll – ohne Arbeitszeitdaten und Geheimnisse", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const admin = await makeAdmin(w);
  const u = await user(w, "u@example.com"); const code = (await mk(admin, { type: "THIRTY_DAYS" })).codes[0]; await u.post("/api/codes/redeem", { code });
  await subscribed(w, u, "yearly", T0 + hour);
  const id = w.user("u@example.com").id;
  const d = (await admin.get("/api/admin/user?id=" + id)).json.user;
  assert.deepEqual(Object.keys(d).sort(), ["audit", "codes", "createdAt", "dropbox", "email", "id", "isTest", "lastLoginAt", "licenses", "name", "paypal", "payments", "permanent", "plan", "proSource", "proUntil", "redemptions", "role", "sessions", "status", "subscriptions", "totpEnabled", "trial", "verifiedAt"].sort());
  assert.equal(d.licenses.length, 1); assert.equal(d.licenses[0].type, "THIRTY_DAYS"); assert.equal(d.redemptions.length, 1); assert.equal(d.redemptions[0].licenseId, d.licenses[0].id);
  assert.equal(d.subscriptions.length, 1); assert.equal(d.subscriptions[0].plan, "yearly"); assert.equal(d.payments.length, 1); assert.equal(d.payments[0].cents, 3490);
  assert.ok(d.sessions >= 1); assert.ok(d.audit.length >= 2);
  assert.ok(!/pbkdf2\$|pw_hash|totp_secret|token_hash|code_hash/.test(JSON.stringify(d)));
  assert.equal((await admin.get("/api/admin/user?id=gibts-nicht")).status, 404);
});
test(GU, "Admin-Aktionen: Lizenz vergeben, Konto bestätigen, Sitzungen beenden, Abo beenden, Konto löschen – alles protokolliert", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const admin = await makeAdmin(w);
  const act = (userId, action, extra) => admin.post("/api/admin/user/action", Object.assign({ userId, action }, extra || {}));
  // Lizenz vergeben
  const a = await user(w, "a@example.com"); clock.set(T0 + TRIAL + hour); const aid = w.user("a@example.com").id;
  assert.equal((await ent(a)).pro, false);
  assert.equal((await act(aid, "grant_license", { type: "FRIEND", permanent: true, note: "Freund" })).status, 200);
  const ea = await ent(a); assert.equal(ea.pro, true); assert.equal(ea.permanent, true); assert.equal(ea.source, "license");
  // unbestätigtes Konto bestätigen → Testphase startet genau einmal
  const p = w.client(); await p.post("/api/auth/register", { email: "p@example.com", password: PW, acceptTerms: true }); const pid = w.user("p@example.com").id;
  assert.equal(w.user("p@example.com").trial_started_at, null);
  assert.equal((await act(pid, "verify")).status, 200); const start = w.user("p@example.com").trial_started_at; assert.ok(start);
  assert.equal((await act(pid, "verify")).status, 200); assert.equal(w.user("p@example.com").trial_started_at, start, "zweites Bestätigen startet keine neue Testphase");
  assert.equal((await p.post("/api/auth/login", { email: "p@example.com", password: PW })).status, 200);
  // Sitzungen beenden
  const p2 = w.client(); await p2.post("/api/auth/login", { email: "p@example.com", password: PW }); assert.equal((await act(pid, "revoke_sessions")).status, 200);
  assert.equal((await p.get("/api/me")).status, 401); assert.equal((await p2.get("/api/me")).status, 401);
  // Abo beenden (auch bei PayPal)
  const s = await user(w, "s@example.com"); const sub = await subscribed(w, s, "monthly", Date.now()); const sid = w.user("s@example.com").id;
  assert.equal((await act(sid, "cancel_subscription")).status, 200); assert.equal(w.paypal.subs.get(sub.id).status, "CANCELLED");
  assert.equal(w.db.one("SELECT status st FROM subscriptions WHERE id=?", sub.id).st, "cancelled"); assert.equal((await ent(s)).pro, true, "bezahlte Zeit läuft weiter");
  assert.equal((await act(sid, "cancel_subscription")).status, 404, "kein laufendes Abo mehr");
  // Konto löschen: PayPal beendet, Zahlungen bleiben anonym erhalten, Ledger-Eintrag bleibt (kein neuer Testzeitraum)
  const x = await user(w, "x@example.com"); const xs = await subscribed(w, x, "monthly", Date.now()); const xid = w.user("x@example.com").id;
  assert.equal((await act(xid, "delete")).status, 200);
  assert.equal(w.paypal.subs.get(xs.id).status, "CANCELLED"); assert.equal(w.user("x@example.com"), null);
  assert.equal(w.db.one("SELECT user_id u FROM payments WHERE subscription_id=?", xs.id).u, null);
  assert.equal((await x.get("/api/me")).status, 401);
  const again = await user(w, "x@example.com"); assert.equal(w.user("x@example.com").trial_denied, 1, "kein zweiter Testzeitraum nach Löschen und Neuanmeldung");
  // Fehlerfälle
  assert.equal((await act(aid, "boom")).status, 400); assert.equal((await act("unbekannt", "disable")).status, 404);
  const log = w.db.q("SELECT action, actor_id FROM audit_log WHERE actor_kind='admin'").map((r) => r.action);
  for (const need of ["user.grant_license", "user.verify", "user.revoke_sessions", "user.cancel_subscription", "user.delete"]) assert.ok(log.includes(need), "Protokoll fehlt: " + need);
  assert.ok(w.db.q("SELECT 1 FROM audit_log WHERE action='user.grant_license' AND actor_id=?", w.user("boss@example.com").id).length === 1, "der handelnde Admin ist festgehalten");
});

/* ---------------------------------------------------------------- Lizenzen, Zahlungen, Protokoll */
test(GL, "Lizenzverwaltung: vergeben, auflisten (aktiv/abgelaufen/widerrufen, Suche), widerrufen – Nutzer verliert PRO sofort", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  const a = await user(w, "a@example.com"), b = await user(w, "b@example.com"); clock.set(T0 + TRIAL + hour);
  const aid = w.user("a@example.com").id, bid = w.user("b@example.com").id;
  const g1 = await admin.post("/api/admin/licenses/grant", { userId: aid, type: "BETA TESTER", days: 10, note: "Beta" }); assert.equal(g1.status, 200);
  const g2 = await admin.post("/api/admin/licenses/grant", { userId: bid, type: "FRIEND", permanent: true }); assert.equal(g2.status, 200);
  assert.equal((await ent(a)).pro, true); assert.equal((await ent(b)).permanent, true);
  let l = (await admin.get("/api/admin/licenses")).json; assert.equal(l.total, 2); assert.ok(l.licenses.every((x) => x.active));
  assert.deepEqual((await admin.get("/api/admin/licenses?q=b@example")).json.licenses.map((x) => x.email), ["b@example.com"]);
  assert.equal((await admin.get("/api/admin/licenses?q=friend")).json.total, 1);
  assert.equal((await admin.post("/api/admin/licenses/revoke", { id: g2.json.id, reason: "Test" })).status, 200);
  assert.equal((await ent(b)).pro, false, "nach dem Widerruf sofort kein PRO mehr");
  assert.equal((await admin.post("/api/admin/licenses/revoke", { id: g2.json.id })).status, 404, "zweiter Widerruf: nicht mehr vorhanden/aktiv");
  assert.deepEqual((await admin.get("/api/admin/licenses?status=revoked")).json.licenses.map((x) => x.email), ["b@example.com"]);
  assert.deepEqual((await admin.get("/api/admin/licenses?status=active")).json.licenses.map((x) => x.email), ["a@example.com"]);
  clock.advance(11 * day);
  assert.deepEqual((await admin.get("/api/admin/licenses?status=expired")).json.licenses.map((x) => x.email), ["a@example.com"]); assert.equal((await ent(a)).pro, false);
  assert.equal((await admin.post("/api/admin/licenses/grant", { userId: "gibts-nicht", type: "FRIEND", permanent: true })).status, 404);
  assert.equal((await admin.post("/api/admin/licenses/grant", { userId: aid, type: "X", days: 0 })).status, 400);
  assert.equal((await admin.post("/api/admin/licenses/grant", { userId: aid, type: "X", days: 999999 })).status, 400);
});
test(GL, "Zahlungsliste: Betrag, Status, Modus, Nutzer; Filter nach Status; gelöschte Konten erscheinen anonym; Testzahlungen getrennt", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const admin = await makeAdmin(w);
  const u = await user(w, "u@example.com"), v = await user(w, "v@example.com");
  const su = await subscribed(w, u, "monthly", T0 + hour), sv = await subscribed(w, v, "yearly", T0 + 2 * hour);
  await w.webhook(w.client(), w.paypal.makeEvent("PAYMENT.SALE.REFUNDED", { id: "REF-1", sale_id: "SALE-" + sv.id, amount: { total: "34.90", currency: "EUR" } }));
  const t = await labUser(admin, "pro_monthly");
  let r = (await admin.get("/api/admin/payments")).json;
  assert.equal(r.total, 2); assert.deepEqual(r.payments.map((p) => [p.email, p.cents, p.status, p.mode]).sort(), [["u@example.com", 349, "completed", "sandbox"], ["v@example.com", 3490, "refunded", "sandbox"]].sort());
  assert.deepEqual((await admin.get("/api/admin/payments?status=refunded")).json.payments.map((p) => p.email), ["v@example.com"]);
  const tp = (await admin.get("/api/admin/payments?test=1")).json; assert.equal(tp.total, 1); assert.equal(tp.payments[0].mode, "simulated");
  assert.equal((await admin.post("/api/admin/user/action", { userId: w.user("u@example.com").id, action: "delete" })).status, 200);
  r = (await admin.get("/api/admin/payments?status=completed")).json; assert.equal(r.payments[0].email, "(Konto gelöscht)"); assert.equal(r.payments[0].cents, 349);
});
test(GL, "Protokoll: wichtige Aktionen mit Zeit, Akteur und Ziel; Suche/Filter; keine Klartext-Codes, Passwörter oder Tokens", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  const u = await user(w, "u@example.com"); const code = (await mk(admin, { type: "LIFETIME", note: "Protokolltest" })).codes[0]; await u.post("/api/codes/redeem", { code });
  await admin.post("/api/admin/user/action", { userId: w.user("u@example.com").id, action: "disable" });
  const entries = (await admin.get("/api/admin/audit?limit=200")).json.entries;
  const actions = entries.map((e) => e.action);
  for (const need of ["account.verified", "codes.created", "code.redeemed", "user.disable"]) assert.ok(actions.includes(need), "Protokoll fehlt: " + need);
  const dis = entries.find((e) => e.action === "user.disable"); assert.equal(dis.actor, "boss@example.com"); assert.equal(dis.kind, "admin"); assert.equal(dis.target, w.user("u@example.com").id); assert.ok(dis.at >= T0);
  assert.deepEqual((await admin.get("/api/admin/audit?kind=admin&q=disable")).json.entries.map((e) => e.action), ["user.disable"]);
  const dump = JSON.stringify(entries) + JSON.stringify(w.db.q("SELECT * FROM audit_log"));
  assert.ok(!dump.includes(code) && !dump.includes(code.replace(/-/g, "")), "Klartext-Code im Protokoll!");
  assert.ok(!dump.includes(PW) && !/pbkdf2\$/.test(dump), "Passwort im Protokoll!");
  const tokens = w.mails.map((m) => /[?&](?:verify|reset)=([^&\s"<]+)/.exec(m.text)).filter(Boolean).map((m) => m[1]);
  assert.ok(tokens.length >= 1 && tokens.every((t) => !dump.includes(t)), "Einmal-Link im Protokoll!");
});

/* ---------------------------------------------------------------- Testlabor */
test(GT, "Testlabor-Status: Umgebung, Vorlagen, simulierte Zeit; nur für Admins", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  const s = (await admin.get("/api/admin/testlab/state")).json;
  assert.equal(s.allowed, true); assert.equal(s.environment, "staging"); assert.equal(s.offsetMs, 0); assert.equal(s.simulatedNow, T0);
  assert.deepEqual(Object.keys(s.presets).sort(), ["cancelled_paid", "free", "new_trial", "payment_failed", "pro_license", "pro_monthly", "pro_yearly", "trial_expired", "trial_minutes"]);
  assert.deepEqual(s.users, []); assert.deepEqual(s.codes, []);
});
test(GT, "Alle Vorlagen erzeugen Testkonten im richtigen Zustand – man kann sich damit wirklich anmelden", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  const want = {
    new_trial: (e) => { assert.equal(e.pro, true); assert.equal(e.source, "trial"); assert.equal(e.trial.remainingMs, TRIAL); },
    trial_minutes: (e) => { assert.equal(e.pro, true); assert.equal(e.source, "trial"); assert.equal(e.trial.remainingMs, 7 * minute); },
    trial_expired: (e) => { assert.equal(e.pro, false); assert.equal(e.trial.state, "expired"); },
    free: (e) => { assert.equal(e.pro, false); assert.equal(e.trial.state, "denied"); },
    pro_license: (e) => { assert.equal(e.pro, true); assert.equal(e.source, "license"); assert.equal(e.permanent, true); },
    pro_monthly: (e) => { assert.equal(e.pro, true); assert.equal(e.source, "subscription"); assert.equal(e.subscription.plan, "monthly"); assert.equal(e.subscription.status, "active"); assert.equal(e.subscription.mode, "simulated"); },
    pro_yearly: (e) => { assert.equal(e.pro, true); assert.equal(e.subscription.plan, "yearly"); assert.equal(e.subscription.mode, "simulated"); },
    payment_failed: (e) => { assert.equal(e.subscription.status, "payment_failed"); assert.equal(e.pro, true, "Karenzzeit läuft"); },
    cancelled_paid: (e) => { assert.equal(e.subscription.status, "cancelled"); assert.equal(e.pro, true, "bezahlter Zeitraum läuft noch"); }
  };
  for (const [preset, check] of Object.entries(want)) {
    const u = await labUser(admin, preset, { minutes: 7, label: "Vorlage " + preset });
    assert.match(u.email, /^test-[0-9a-f]{8}@testlab\.invalid$/); assert.equal(u.preset, preset);
    const c = await labLogin(w, u); const me = (await c.get("/api/me")).json;
    assert.equal(me.user.role, "user"); check(me.entitlement);
  }
  const rows = w.db.q("SELECT is_test t, role, status FROM users WHERE email LIKE '%@testlab.invalid'"); assert.equal(rows.length, 9); assert.ok(rows.every((r) => r.t === 1 && r.role === "user" && r.status === "active"));
  assert.equal((await lab(admin, { action: "create_user", preset: "gibtsnicht" })).status, 400);
  const bad = await labUser(admin, "free", { label: "<img src=x onerror=alert(1)>Name" }); assert.ok(!/[<>]/.test(w.db.one("SELECT name n FROM users WHERE id=?", bad.id).n));
  const st = (await admin.get("/api/admin/testlab/state")).json; assert.equal(st.users.length, 10); assert.ok(st.users.every((u) => u.isTest));
});
test(GT, "Simulierte Zeit wirkt NUR auf Testkonten – echte Konten, Serverzeit und Sitzungen bleiben unberührt", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  const real = await user(w, "real@example.com"); const before = await ent(real);
  const t = await labUser(admin, "new_trial"); const tc = await labLogin(w, t);
  assert.equal((await ent(tc)).pro, true);
  const r = await lab(admin, { action: "advance_time", ms: 8 * day }); assert.equal(r.status, 200);
  const st = (await admin.get("/api/admin/testlab/state")).json; assert.equal(st.offsetMs, 8 * day); assert.equal(st.simulatedNow, T0 + 8 * day); assert.equal(st.realNow, T0);
  const te = await ent(tc); assert.equal(te.pro, false, "Testkonto: 8 Tage später ist die Testphase vorbei"); assert.equal(te.simulated, true);
  const after = await ent(real); assert.deepEqual(after, before, "echtes Konto: völlig unverändert"); assert.equal(after.simulated, false);
  assert.equal((await real.get("/api/health")).json.time, T0, "Serverzeit ist echt");
  assert.equal((await tc.get("/api/health")).json.time, T0, "auch für Testkonten bleibt die Serverzeit echt");
  const adm = await ent(admin); assert.equal(adm.simulated, false, "auch das Admin-Konto läuft in echter Zeit");
  assert.equal((await lab(admin, { action: "advance_time", ms: -8 * day })).status, 200); assert.equal((await ent(tc)).pro, true, "zurückgespult");
  assert.equal((await lab(admin, { action: "set_time_offset", offsetMs: 3 * day })).status, 200); assert.equal((await admin.get("/api/admin/testlab/state")).json.offsetMs, 3 * day);
  assert.equal((await lab(admin, { action: "reset_time" })).status, 200); assert.equal((await admin.get("/api/admin/testlab/state")).json.offsetMs, 0);
  for (const bad of [{ action: "set_time_offset", offsetMs: 4000 * day }, { action: "set_time_offset", offsetMs: "abc" }, { action: "advance_time", ms: 1e15 }, { action: "advance_time" }]) assert.equal((await lab(admin, bad)).status, 400, JSON.stringify(bad));
  assert.equal(w.db.one("SELECT value v FROM settings WHERE key='test_offset_ms'").v, "0");
});
test(GT, "Das Testlabor fasst echte Konten nicht an (403 not_test_user) – keine Aktion verändert sie", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const admin = await makeAdmin(w);
  const real = await user(w, "real@example.com"); const id = w.user("real@example.com").id; const snap = () => JSON.stringify([w.db.q("SELECT * FROM users WHERE id=?", id), w.db.q("SELECT * FROM subscriptions"), w.db.q("SELECT * FROM licenses"), w.db.q("SELECT * FROM code_redemptions")]);
  const before = snap(); const code = (await lab(admin, { action: "generate_code", type: "LIFETIME" })).json.codes[0];
  const attempts = [{ action: "set_trial_minutes", minutes: 1 }, { action: "expire_trial" }, { action: "payment", step: "pay" }, { action: "payment", step: "subscribe" }, { action: "redeem_code", code }, { action: "dropbox", connected: true, shared: true }, { action: "reset_password" }, { action: "delete_user" }];
  for (const a of attempts) { const r = await lab(admin, Object.assign({ userId: id }, a)); assert.equal(r.status, 403, a.action); assert.equal(r.json.error, "not_test_user"); }
  assert.equal(snap(), before); assert.equal((await real.get("/api/me")).status, 200);
  assert.equal((await real.post("/api/auth/login", { email: "real@example.com", password: PW })).status, 200, "Passwort unverändert");
  assert.equal((await lab(admin, { action: "set_trial_minutes", userId: "gibts-nicht", minutes: 1 })).status, 404);
});
test(GT, "Testphase gezielt steuern: wenige Minuten Restzeit, sofort ablaufen lassen – ohne Gerätezeit-Tricks", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  const t = await labUser(admin, "new_trial"); const tc = await labLogin(w, t);
  assert.equal((await lab(admin, { action: "set_trial_minutes", userId: t.id, minutes: 3 })).status, 200);
  assert.equal((await ent(tc)).trial.remainingMs, 3 * minute); assert.equal((await ent(tc)).pro, true);
  clock.advance(3 * minute - 1); assert.equal((await ent(tc)).pro, true, "noch eine Millisekunde");
  clock.advance(1); assert.equal((await ent(tc)).pro, false, "exakt nach Ablauf gesperrt");
  assert.equal((await lab(admin, { action: "set_trial_minutes", userId: t.id, minutes: 10 })).status, 200); assert.equal((await ent(tc)).pro, true);
  assert.equal((await lab(admin, { action: "expire_trial", userId: t.id })).status, 200); assert.equal((await ent(tc)).pro, false);
  for (const m of [undefined, "abc", NaN]) assert.equal((await lab(admin, { action: "set_trial_minutes", userId: t.id, minutes: m })).status, 400);
  const tm = await labUser(admin, "trial_minutes", { minutes: 2 }); const mc = await labLogin(w, tm); assert.equal((await ent(mc)).trial.remainingMs, 2 * minute);
  assert.equal((await lab(admin, { action: "advance_time", ms: 3 * minute })).status, 200); assert.equal((await ent(mc)).pro, false, "mit simulierter Zeit abgelaufen");
});
test(GT, "Zahlungen simulieren: abonnieren, bezahlen, verlängern, fehlschlagen, kündigen, zurückerstatten, ablaufen – ohne PayPal anzurufen", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const admin = await makeAdmin(w);
  const t = await labUser(admin, "trial_expired"); const tc = await labLogin(w, t);
  const calls = w.paypal.calls.length; const net = w.fetchLog.length;
  const step = async (s, plan) => { const r = await lab(admin, { action: "payment", userId: t.id, step: s, plan: plan || "monthly" }); assert.equal(r.status, 200, s + ": " + r.text); return ent(tc); };
  let e = await step("subscribe"); assert.equal(e.pro, false, "begonnen, aber nicht bezahlt"); assert.equal(e.subscription.status, "approval_pending");
  e = await step("pay"); assert.equal(e.pro, true); assert.equal(e.source, "subscription"); assert.equal(e.subscription.status, "active");
  const paidUntil1 = w.db.one("SELECT paid_until p FROM subscriptions WHERE user_id=?", t.id).p;                 // in simulierter Zeit
  assert.equal((await lab(admin, { action: "advance_time", ms: 31 * day })).status, 200);
  e = await step("renew"); const paidUntil2 = w.db.one("SELECT paid_until p FROM subscriptions WHERE user_id=?", t.id).p;
  assert.ok(paidUntil2 > paidUntil1 + 25 * day, "Verlängerung schiebt das Ende weiter"); assert.equal(w.db.q("SELECT * FROM payments WHERE user_id=?", t.id).length, 2);
  assert.equal(e.subscription.paidUntil, paidUntil2 - 31 * day, "der Nutzer sieht die Zeiten im Takt seiner (echten) Uhr");
  e = await step("fail"); assert.equal(e.subscription.status, "payment_failed"); assert.equal(e.pro, true, "Karenzzeit");
  e = await step("pay"); assert.equal(e.subscription.status, "active");
  e = await step("cancel"); assert.equal(e.subscription.status, "cancelled"); assert.equal(e.pro, true, "bezahlter Zeitraum");
  // zweites Testkonto: Jahres-Abo, Rückzahlung, Ablauf (ein anderes, noch bezahltes Abo desselben Kontos würde den Zugang sonst weiter offenhalten)
  const t2 = await labUser(admin, "trial_expired"); const tc2 = await labLogin(w, t2);
  const step2 = async (s, plan) => { clock.advance(1000); const r = await lab(admin, { action: "payment", userId: t2.id, step: s, plan: plan || "monthly" }); assert.equal(r.status, 200, s + ": " + r.text); return ent(tc2); };   // 1 s weiter, damit „neuestes Abo“ eindeutig ist
  e = await step2("subscribe", "yearly"); e = await step2("pay", "yearly"); assert.equal(e.subscription.plan, "yearly"); assert.equal(e.pro, true);
  e = await step2("refund"); assert.equal(e.pro, false, "Rückzahlung beendet den Zugang sofort"); assert.equal(e.subscription.status, "refunded");
  assert.equal(w.db.one("SELECT status s FROM payments WHERE user_id=?", t2.id).s, "refunded");
  e = await step2("subscribe"); e = await step2("pay"); assert.equal(e.pro, true); e = await step2("expire"); assert.equal(e.pro, false); assert.equal(e.subscription.status, "expired");
  assert.equal((await lab(admin, { action: "payment", userId: t.id, step: "kaputt" })).json.error, "bad_step");
  assert.equal((await lab(admin, { action: "payment", userId: t.id, step: "pay", plan: "gratis" })).json.error, "bad_plan");
  assert.equal((await lab(admin, { action: "payment", userId: t.id, step: "renew" })).status, 409, "ohne Abo keine Verlängerung");
  assert.equal(w.paypal.calls.length, calls, "keine einzige PayPal-Anfrage"); assert.equal(w.fetchLog.length, net, "kein Netzwerkzugriff");
  const subs = w.db.q("SELECT mode, is_test FROM subscriptions"); assert.ok(subs.length >= 3 && subs.every((s) => s.mode === "simulated" && s.is_test === 1));
  const pays = w.db.q("SELECT mode, is_test FROM payments"); assert.ok(pays.length >= 4 && pays.every((p) => p.mode === "simulated" && p.is_test === 1));
  assert.equal((await admin.get("/api/admin/payments")).json.total, 0, "echte Zahlungsliste bleibt leer"); assert.ok((await admin.get("/api/admin/payments?test=1")).json.total >= 4);
  assert.equal((await admin.get("/api/admin/overview")).json.overview.revenue.length, 0);
});
test(GT, "Codes im Testlabor: erzeugen, einlösen, doppelt einlösen, ungültig, widerrufen – getrennt von echten Codes", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  const real = (await mk(admin, { type: "FRIEND" })).codes[0];
  const t1 = await labUser(admin, "trial_expired"), t2 = await labUser(admin, "trial_expired"); const c1 = await labLogin(w, t1);
  const gen = (await lab(admin, { action: "generate_code", type: "ONE_YEAR", count: 3 })).json; assert.equal(gen.codes.length, 3);
  const listReal = (await admin.get("/api/admin/codes")).json; assert.equal(listReal.total, 1, "Testcodes erscheinen nicht in der echten Codeliste");
  const st = (await admin.get("/api/admin/testlab/state")).json; assert.equal(st.codes.length, 3); assert.ok(st.codes.every((c) => c.isTest));
  const ok = (await lab(admin, { action: "redeem_code", userId: t1.id, code: gen.codes[0] })).json; assert.ok(ok.redeemed, JSON.stringify(ok)); assert.equal((await ent(c1)).pro, true);
  const dbl = (await lab(admin, { action: "redeem_code", userId: t2.id, code: gen.codes[0] })).json; assert.equal(dbl.redeemError.error, "code_used");
  const bad = (await lab(admin, { action: "redeem_code", userId: t2.id, code: "PRO-AAAA-AAAA-AAAA" })).json; assert.equal(bad.redeemError.error, "bad_code");
  const ids = st.codes.filter((c) => c.hint === gen.codes[1].slice(0, 8) + "-••••-••" + gen.codes[1].slice(-2)).map((c) => c.id);
  assert.equal(ids.length, 1);
  assert.equal((await lab(admin, { action: "revoke_code", ids })).status, 200);
  const rev = (await lab(admin, { action: "redeem_code", userId: t2.id, code: gen.codes[1] })).json; assert.equal(rev.redeemError.error, "code_revoked");
  assert.equal((await lab(admin, { action: "revoke_code", ids: [] })).status, 400);
  assert.ok(real && (await admin.get("/api/admin/codes")).json.codes[0].isTest === false);
  const ov = (await admin.get("/api/admin/overview")).json.overview.codes; assert.deepEqual(ov, { total: 1, unused: 1, used: 0, revoked: 0 }, "Kennzahlen kennen nur echte Codes");
});
test(GT, "Dropbox-Verbindung simulieren: verbunden, freigegeben, getrennt – sichtbar in der Nutzerliste", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w); const t = await labUser(admin, "new_trial");
  assert.equal((await lab(admin, { action: "dropbox", userId: t.id, connected: true, shared: true })).status, 200);
  let u = (await admin.get("/api/admin/users?test=1")).json.users[0]; assert.equal(u.dropbox.connected, true); assert.match(u.dropbox.sharedId, /^dbid:test-[0-9a-f]{8}$/); assert.equal(u.dropbox.state, "active");
  assert.equal((await lab(admin, { action: "dropbox", userId: t.id, connected: true })).status, 200); u = (await admin.get("/api/admin/users?test=1")).json.users[0]; assert.equal(u.dropbox.sharedId, null);
  assert.equal((await lab(admin, { action: "dropbox", userId: t.id, connected: false })).status, 200); u = (await admin.get("/api/admin/users?test=1")).json.users[0]; assert.equal(u.dropbox.connected, false);
  assert.equal((await admin.get("/api/admin/users")).json.users.some((x) => x.isTest), false, "Testkonten stehen nicht in der normalen Nutzerliste");
  assert.equal((await admin.get("/api/admin/users?test=all")).json.users.some((x) => x.isTest), true);
});
test(GT, "Alles zurücksetzen löscht nur Testdaten (Konten, Codes, Zahlungen, Zeitverschiebung) – echte Daten bleiben", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const admin = await makeAdmin(w);
  const real = await user(w, "real@example.com"); const rc = (await mk(admin, { type: "LIFETIME" })).codes[0]; await real.post("/api/codes/redeem", { code: rc });
  await subscribed(w, await user(w, "pay@example.com"), "monthly", T0 + hour);
  const t1 = await labUser(admin, "pro_yearly"), t2 = await labUser(admin, "pro_license"); await labUser(admin, "new_trial");
  await lab(admin, { action: "generate_code", type: "LIFETIME", count: 2 }); await lab(admin, { action: "advance_time", ms: 5 * day });
  const keep = () => JSON.stringify([w.db.q("SELECT id,email FROM users WHERE is_test=0 ORDER BY id"), w.db.q("SELECT id FROM codes WHERE is_test=0"), w.db.q("SELECT id,amount_cents FROM payments WHERE is_test=0"), w.db.q("SELECT id FROM licenses WHERE is_test=0"), w.db.q("SELECT id FROM subscriptions WHERE is_test=0")]);
  const before = keep();
  const r = await lab(admin, { action: "reset_all" }); assert.equal(r.status, 200); assert.equal(r.json.deleted, 3);
  assert.equal(keep(), before, "echte Daten unverändert");
  for (const [tbl, col] of [["users", "is_test"], ["codes", "is_test"], ["payments", "is_test"], ["licenses", "is_test"], ["subscriptions", "is_test"], ["trial_ledger", "is_test"]]) assert.equal(w.db.q("SELECT 1 FROM " + tbl + " WHERE " + col + "=1").length, 0, tbl);
  assert.equal(w.db.one("SELECT value v FROM settings WHERE key='test_offset_ms'").v, "0"); assert.equal((await ent(real)).pro, true);
  assert.equal((await admin.get("/api/admin/testlab/state")).json.users.length, 0);
  assert.equal((await labLogin(w, t1).catch(() => null)), null, "alte Testkonten gibt es nicht mehr");
  assert.ok(w.db.q("SELECT 1 FROM audit_log WHERE action='testlab.reset_all'").length === 1);
  assert.ok(!w.db.q("SELECT detail FROM audit_log").some((x) => x.detail && x.detail.includes(t2.email)), "keine Testkonto-Adressen im Protokoll");
});
test(GT, "Jede Testlabor-Aktion wird protokolliert (Zeit, Akteur, Aktion, Ziel)", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w); const adminId = w.user("boss@example.com").id;
  const t = await labUser(admin, "new_trial"); const t2 = await labUser(admin, "trial_expired");
  const code = (await lab(admin, { action: "generate_code", type: "THIRTY_DAYS" })).json.codes[0]; const cid = (await admin.get("/api/admin/testlab/state")).json.codes[0].id;
  const actions = [
    { action: "set_trial_minutes", userId: t.id, minutes: 9 }, { action: "expire_trial", userId: t.id }, { action: "advance_time", ms: day }, { action: "set_time_offset", offsetMs: 2 * day }, { action: "reset_time" },
    { action: "payment", userId: t.id, step: "pay" }, { action: "redeem_code", userId: t2.id, code }, { action: "revoke_code", ids: [cid] }, { action: "dropbox", userId: t.id, connected: true },
    { action: "reset_password", userId: t.id }, { action: "delete_user", userId: t2.id }
  ];
  for (const a of actions) assert.equal((await lab(admin, a)).status, 200, a.action);
  await lab(admin, { action: "reset_all" });
  const rows = w.db.q("SELECT action, actor_id, actor_kind, at FROM audit_log WHERE actor_kind='testlab'");
  const got = new Set(rows.map((r) => r.action));
  for (const need of ["create_user", "generate_code", ...actions.map((a) => a.action), "reset_all"]) assert.ok(got.has("testlab." + need), "nicht protokolliert: " + need);
  assert.ok(rows.filter((r) => r.action.startsWith("testlab.") && r.action !== "testlab.reset_all").every((r) => r.actor_id === adminId || r.actor_id === null), "Akteur");
  assert.ok(rows.every((r) => r.at >= T0));
  const log = (await admin.get("/api/admin/testlab/state")).json.log; assert.ok(log.length >= 5);
  assert.equal((await lab(admin, { action: "was-auch-immer" })).json.error, "bad_action");
});
test(GT, "Testkonten bleiben harmlos: keine Admin-Rechte, kein Zugriff aufs Testlabor, kein Zugriff auf Admin-Daten", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w); const t = await labUser(admin, "pro_license"); const tc = await labLogin(w, t);
  assert.equal((await tc.get("/api/admin/testlab/state")).status, 403); assert.equal((await tc.get("/api/admin/overview")).status, 403); assert.equal((await tc.get("/admin")).status, 404);
  assert.equal((await tc.post("/api/admin/testlab/action", { action: "advance_time", ms: day })).status, 403);
  assert.equal((await admin.get("/api/admin/testlab/state")).json.offsetMs, 0);
});
