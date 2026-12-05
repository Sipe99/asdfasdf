import { test, assert, makeWorld, makeAdmin, setupPaypal, subscribeAndPay, saleEvent, clock, verifyTicket, day, hour, minute } from "./harness.mjs";

const G8 = "Szenario 8 · PayPal-Zahlung und Kündigung";
const G9 = "Szenario 9 · Gefälschte und doppelte Webhooks";
const PW = "Sehr-sicheres-Passwort-1";
const T0 = Date.UTC(2026, 11, 7, 8, 0, 0);
const TRIAL = 168 * hour;

async function proUser(w, email, ip) {
  const c = w.client(ip); await c.signupLogin(email || "anna@example.com");
  return c;
}
const ent = async (c) => (await c.me()).json.entitlement;

/* ---------------------------------------------------------------- Szenario 8 */
test(G8, "Abo abschließen: erst nach serverseitiger Bestätigung durch PayPal wird PRO freigeschaltet", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour);                                           // Testphase vorbei → nur ein Abo kann PRO geben
  assert.equal((await ent(c)).pro, false);
  const s = await c.post("/api/billing/subscribe", { plan: "monthly" });
  assert.equal(s.status, 200); assert.match(s.json.approveUrl, /^https:\/\/www\.sandbox\.paypal\.com\//);
  assert.equal(w.lastPaypalHost, "api-m.sandbox.paypal.com", "Staging darf nur mit der SANDBOX sprechen");
  const row = w.db.one("SELECT * FROM subscriptions"); assert.equal(row.status, "approval_pending"); assert.equal(row.mode, "sandbox");
  assert.equal((await ent(c)).pro, false, "bloßes Starten schaltet nichts frei");
  const c1 = await c.post("/api/billing/confirm", { subscriptionId: s.json.subscriptionId });
  assert.equal(c1.json.entitlement.pro, false, "ohne Genehmigung bei PayPal bleibt PRO gesperrt");
  w.paypal.approve(s.json.subscriptionId);
  const c2 = await c.post("/api/billing/confirm", { subscriptionId: s.json.subscriptionId });
  assert.equal(c2.json.entitlement.pro, true); assert.equal(c2.json.entitlement.source, "subscription");
  assert.equal(w.db.one("SELECT status FROM subscriptions").status, "active");
  assert.equal(w.db.q("SELECT * FROM payments").length, 0, "Umsatz entsteht nur durch bestätigte Zahlungs-Meldungen, nicht durch die Rückkehr");
});
test(G8, "Die App kann nichts „melden“: fremde/erfundene Abo-Kennungen und Query-Parameter schalten nichts frei", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const a = await proUser(w, "a@example.com", "1.1.1.1"), b = await proUser(w, "b@example.com", "2.2.2.2");
  clock.set(T0 + TRIAL + hour);
  const sa = await a.post("/api/billing/subscribe", { plan: "yearly" });
  w.paypal.approve(sa.json.subscriptionId);
  assert.equal((await b.post("/api/billing/confirm", { subscriptionId: sa.json.subscriptionId })).status, 404, "fremdes Abo");
  assert.equal((await b.post("/api/billing/confirm", { subscriptionId: "I-ERFUNDEN" })).status, 404);
  assert.equal((await b.post("/api/billing/confirm", {})).status, 404);
  assert.equal((await ent(b)).pro, false);
  await b.get("/api/me?paypal=return&subscription_id=" + sa.json.subscriptionId + "&pro=1");
  assert.equal((await ent(b)).pro, false);
  // Abo gehört bei PayPal einem anderen Nutzer (custom_id) → Bestätigung verweigert
  w.db.x("UPDATE subscriptions SET user_id=? WHERE id=?", w.user("b@example.com").id, sa.json.subscriptionId);
  assert.equal((await b.post("/api/billing/confirm", { subscriptionId: sa.json.subscriptionId })).status, 403);
  assert.equal((await ent(b)).pro, false);
});
test(G8, "Zahlung per Webhook: Umsatz genau einmal, Zugang bis zum Ende des bezahlten Zeitraums (+ Karenz)", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour); const payAt = Date.now();
  const sub = await subscribeAndPay(w, c, "monthly", payAt);
  const ev = saleEvent(w, sub.id, "SALE-1", 349, { at: payAt });
  const r = await w.webhook(c, ev);
  assert.equal(r.status, 200);
  const pay = w.db.q("SELECT * FROM payments"); assert.equal(pay.length, 1);
  assert.equal(pay[0].amount_cents, 349); assert.equal(pay[0].currency, "EUR"); assert.equal(pay[0].status, "completed"); assert.equal(pay[0].mode, "sandbox");
  const row = w.db.one("SELECT * FROM subscriptions");
  const paidUntil = new Date(payAt); paidUntil.setUTCMonth(paidUntil.getUTCMonth() + 1);
  assert.equal(row.paid_until, paidUntil.getTime()); assert.equal(row.access_until, paidUntil.getTime() + 3 * day, "3 Tage Karenzzeit");
  clock.set(paidUntil.getTime() - 1); assert.equal((await ent(c)).pro, true);
  clock.set(paidUntil.getTime() + 3 * day - 1); assert.equal((await ent(c)).pro, true, "Karenzzeit");
  clock.set(paidUntil.getTime() + 3 * day); assert.equal((await ent(c)).pro, false, "danach FREE (Konto und Daten bleiben)");
});
test(G8, "Jahres-Abo: 34,90 € und 12 Monate Zugang", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour); const payAt = Date.now();
  const sub = await subscribeAndPay(w, c, "yearly", payAt);
  await w.webhook(c, saleEvent(w, sub.id, "SALE-Y", 3490, { at: payAt }));
  assert.equal(w.paypal.subs.get(sub.id).price, "34.90");
  assert.equal(w.db.one("SELECT amount_cents a FROM payments").a, 3490);
  const d = new Date(payAt); d.setUTCFullYear(d.getUTCFullYear() + 1);
  assert.equal(w.db.one("SELECT paid_until p FROM subscriptions").p, d.getTime());
});
test(G8, "Verlängerung: die nächste Zahlung schiebt das Ende weiter", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour); const t1 = Date.now();
  const sub = await subscribeAndPay(w, c, "monthly", t1);
  await w.webhook(c, saleEvent(w, sub.id, "SALE-1", 349, { at: t1 }));
  const t2 = t1 + 31 * day; clock.set(t2);
  w.paypal.payment(sub.id, t2);
  await w.webhook(c, saleEvent(w, sub.id, "SALE-2", 349, { at: t2 }));
  assert.equal(w.db.q("SELECT * FROM payments").length, 2);
  const d = new Date(t2); d.setUTCMonth(d.getUTCMonth() + 1);
  assert.equal(w.db.one("SELECT paid_until p FROM subscriptions").p, d.getTime());
  assert.equal((await ent(c)).pro, true);
});
test(G8, "Kündigung durch den Nutzer: PayPal wird beendet, Zugang bleibt bis Ende des bezahlten Zeitraums", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour); const t1 = Date.now();
  const sub = await subscribeAndPay(w, c, "monthly", t1);
  await w.webhook(c, saleEvent(w, sub.id, "SALE-1", 349, { at: t1 }));
  clock.set(t1 + 5 * day);
  const r = await c.post("/api/billing/cancel");
  assert.equal(r.status, 200); assert.equal(w.paypal.subs.get(sub.id).status, "CANCELLED", "bei PayPal wirklich beendet");
  const row = w.db.one("SELECT * FROM subscriptions"); assert.equal(row.status, "cancelled"); assert.equal(row.access_until, row.paid_until, "bei Kündigung keine Karenzzeit");
  assert.equal(r.json.entitlement.pro, true, "bezahlte Zeit läuft weiter");
  clock.set(row.paid_until); assert.equal((await ent(c)).pro, false);
  assert.equal((await c.post("/api/billing/cancel")).status, 404, "zweites Kündigen: nichts mehr zu kündigen");
});
test(G8, "Kündigung bei PayPal schlägt fehl → Status bleibt unverändert, Nutzer bekommt eine Fehlermeldung", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour); const t1 = Date.now();
  const sub = await subscribeAndPay(w, c, "monthly", t1);
  w.paypal.cancelFails = true;
  const r = await c.post("/api/billing/cancel");
  assert.equal(r.status, 502); assert.equal(r.json.error, "paypal_cancel_failed");
  assert.equal(w.db.one("SELECT status s FROM subscriptions").s, "active");
});
test(G8, "Kündigung direkt in PayPal (Webhook): Zugang bis Periodenende, dann PRO weg", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour); const t1 = Date.now();
  const sub = await subscribeAndPay(w, c, "monthly", t1);
  await w.webhook(c, saleEvent(w, sub.id, "SALE-1", 349, { at: t1 }));
  w.paypal.subs.get(sub.id).status = "CANCELLED";
  assert.equal((await w.webhook(c, w.paypal.makeEvent("BILLING.SUBSCRIPTION.CANCELLED", { id: sub.id, status: "CANCELLED", plan_id: "P-MONTHLY" }))).status, 200);
  const row = w.db.one("SELECT * FROM subscriptions"); assert.equal(row.status, "cancelled"); assert.equal(row.access_until, row.paid_until);
  assert.equal((await ent(c)).pro, true);
  clock.set(row.paid_until + 1); assert.equal((await ent(c)).pro, false);
});
test(G8, "Fehlgeschlagene Zahlung: Karenzzeit, dann PRO weg; spätere erfolgreiche Zahlung stellt alles wieder her", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour); const t1 = Date.now();
  const sub = await subscribeAndPay(w, c, "monthly", t1);
  await w.webhook(c, saleEvent(w, sub.id, "SALE-1", 349, { at: t1 }));
  const paidUntil = w.db.one("SELECT paid_until p FROM subscriptions").p;
  clock.set(paidUntil + hour);
  w.paypal.subs.get(sub.id).billing_info.failed_payments_count = 1;
  await w.webhook(c, w.paypal.makeEvent("BILLING.SUBSCRIPTION.PAYMENT.FAILED", { id: sub.id, status: "ACTIVE", plan_id: "P-MONTHLY" }));
  let row = w.db.one("SELECT * FROM subscriptions"); assert.equal(row.status, "payment_failed"); assert.equal(row.failures, 1);
  assert.equal((await ent(c)).pro, true, "in der Karenzzeit noch PRO");
  clock.set(paidUntil + 3 * day); assert.equal((await ent(c)).pro, false, "nach der Karenzzeit gesperrt");
  const t3 = Date.now(); w.paypal.payment(sub.id, t3); w.paypal.subs.get(sub.id).billing_info.failed_payments_count = 0;
  await w.webhook(c, saleEvent(w, sub.id, "SALE-3", 349, { at: t3 }));
  row = w.db.one("SELECT * FROM subscriptions"); assert.equal(row.status, "active"); assert.equal(row.failures, 0);
  assert.equal((await ent(c)).pro, true);
});
test(G8, "Rückzahlung beendet den Zugang sofort und zählt nicht mehr als Umsatz", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour); const t1 = Date.now();
  const sub = await subscribeAndPay(w, c, "monthly", t1);
  await w.webhook(c, saleEvent(w, sub.id, "SALE-1", 349, { at: t1 }));
  assert.equal((await ent(c)).pro, true);
  clock.advance(day);
  const part = w.paypal.makeEvent("PAYMENT.SALE.REFUNDED", { id: "REF-0", sale_id: "SALE-1", amount: { total: "1.00", currency: "EUR" } });
  await w.webhook(c, part); assert.equal((await ent(c)).pro, true, "Teilrückzahlung ändert nichts");
  await w.webhook(c, w.paypal.makeEvent("PAYMENT.SALE.REFUNDED", { id: "REF-1", sale_id: "SALE-1", amount: { total: "3.49", currency: "EUR" } }));
  assert.equal(w.db.one("SELECT status s FROM payments").s, "refunded"); assert.equal((await ent(c)).pro, false);
  assert.equal(w.db.one("SELECT COALESCE(SUM(amount_cents),0) s FROM payments WHERE status='completed'").s, 0);
});
test(G8, "Nur ein laufendes Abo je Nutzer; abgebrochene PayPal-Vorgänge blockieren nichts; PayPal-Ausfall legt nichts an", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour); const t1 = Date.now();
  w.paypal.failNext = /POST \/v1\/billing\/subscriptions$/;
  assert.equal((await c.post("/api/billing/subscribe", { plan: "monthly" })).status, 502);
  assert.equal(w.db.q("SELECT * FROM subscriptions").length, 0, "bei PayPal-Fehler darf kein Eintrag entstehen");
  const s1 = await c.post("/api/billing/subscribe", { plan: "monthly" }), s2 = await c.post("/api/billing/subscribe", { plan: "yearly" });
  assert.equal(s2.status, 200); assert.equal(w.db.q("SELECT * FROM subscriptions WHERE status='abandoned'").length, 1, "erster, nie genehmigter Versuch wird verworfen");
  w.paypal.approve(s2.json.subscriptionId, { at: t1 });
  await c.post("/api/billing/confirm", { subscriptionId: s2.json.subscriptionId });
  assert.equal((await c.post("/api/billing/subscribe", { plan: "monthly" })).json.error, "already_subscribed");
  assert.equal((await c.post("/api/billing/subscribe", { plan: "gratis" })).json.error, "bad_plan");
});
test(G8, "Konto löschen beendet das PayPal-Abo zuerst; scheitert das, bleibt das Konto bestehen; Belege bleiben anonym erhalten", async () => {
  const w = await makeWorld(); setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour); const t1 = Date.now();
  const sub = await subscribeAndPay(w, c, "monthly", t1);
  await w.webhook(c, saleEvent(w, sub.id, "SALE-1", 349, { at: t1 }));
  w.paypal.cancelFails = true;
  assert.equal((await c.post("/api/me/delete", { password: PW, confirm: true })).status, 502);
  assert.equal(w.users().length, 1, "Konto darf nicht gelöscht werden, solange das Abo läuft");
  w.paypal.cancelFails = false;
  assert.equal((await c.post("/api/me/delete", { password: PW, confirm: true })).status, 200);
  assert.equal(w.paypal.subs.get(sub.id).status, "CANCELLED");
  assert.equal(w.users().length, 0); assert.equal(w.db.q("SELECT * FROM subscriptions").length, 0);
  const p = w.db.q("SELECT * FROM payments"); assert.equal(p.length, 1); assert.equal(p[0].user_id, null, "Beleg bleibt, aber ohne Personenbezug");
});
test(G8, "Sandbox und Live sind getrennt: Produktion spricht nur mit dem LIVE-Server, Staging nur mit der Sandbox", async () => {
  const w = await makeWorld({ env: { ENVIRONMENT: "production" } }); setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour);
  const s = await c.post("/api/billing/subscribe", { plan: "monthly" });
  assert.equal(s.status, 200); assert.equal(w.lastPaypalHost, "api-m.paypal.com"); assert.equal(w.db.one("SELECT mode m FROM subscriptions").m, "live");
  assert.match(s.json.approveUrl, /^https:\/\/www\.paypal\.com\//);
  const w2 = await makeWorld({ env: { ENVIRONMENT: "staging", PAYPAL_MODE: "live" } }); setupPaypal(w2); const c2 = await proUser(w2);
  clock.set(Date.now()); const s2 = await c2.post("/api/billing/subscribe", { plan: "monthly" });
  assert.equal(w2.lastPaypalHost, "api-m.sandbox.paypal.com", "auch eine falsch gesetzte Variable PAYPAL_MODE darf Staging nicht in die Live-Welt bringen");
  assert.equal(w2.db.one("SELECT mode m FROM subscriptions").m, "sandbox");
});
test(G8, "Produktion lehnt PayPal-Zustimmungs-Adressen außerhalb von paypal.com ab (kein Umleiten auf Fremdseiten)", async () => {
  const w = await makeWorld({ env: { ENVIRONMENT: "production" } }); setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour);
  const orig = w.paypal.handle.bind(w.paypal);
  w.paypal.handle = async (url, init) => { const r = await orig(url, init); if (/\/v1\/billing\/subscriptions$/.test(new URL(url).pathname) && init.method === "POST") { const j = await r.json(); j.links[0].href = "https://evil.example/phish"; return new Response(JSON.stringify(j), { status: 201 }); } return r; };
  const s = await c.post("/api/billing/subscribe", { plan: "monthly" });
  assert.equal(s.status, 502); assert.equal(w.db.q("SELECT * FROM subscriptions").length, 0);
});

/* ---------------------------------------------------------------- Szenario 9 */
async function activeSub(w) {
  setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour); const t1 = Date.now();
  const sub = await subscribeAndPay(w, c, "monthly", t1);
  return { c, sub, t1 };
}
test(G9, "Ohne oder mit falscher Signatur wird jede Meldung abgelehnt (401) und ändert nichts", async () => {
  const w = await makeWorld(); const { c, sub, t1 } = await activeSub(w);
  const noHeaders = await c.raw("POST", "/api/paypal/webhook", saleEvent(w, sub.id, "SALE-X", 349).body, { "content-type": "application/json" }, true);
  assert.equal(noHeaders.status, 401);
  const forged = await w.webhook(c, saleEvent(w, sub.id, "SALE-X", 349, { badSig: true }));
  assert.equal(forged.status, 401);
  const ev = saleEvent(w, sub.id, "SALE-Y", 349);                                   // gültig signiert …
  const tampered = await c.raw("POST", "/api/paypal/webhook", ev.body.replace("3.49", "349.00"), ev.headers, true);   // … aber nachträglich verändert
  assert.equal(tampered.status, 401);
  assert.equal(w.db.q("SELECT * FROM payments").length, 0); assert.equal(w.db.q("SELECT * FROM webhook_events").length, 0);
  assert.ok(w.db.q("SELECT * FROM audit_log WHERE action='paypal.webhook_rejected'").length >= 3, "abgelehnte Meldungen werden protokolliert");
});
test(G9, "Signatur für einen anderen Webhook (andere Webhook-ID) wird abgelehnt", async () => {
  const w = await makeWorld(); const { c, sub } = await activeSub(w);
  const ev = saleEvent(w, sub.id, "SALE-Z", 349);
  w.paypal.webhooks[0].id = "WH-ANDERER";                                           // Server prüft gegen PAYPAL_WEBHOOK_ID=WH-1
  w.env.PAYPAL_WEBHOOK_ID = "WH-1";
  assert.equal((await w.webhook(c, ev)).status, 401);
  assert.equal(w.db.q("SELECT * FROM payments").length, 0);
});
test(G9, "Doppelte Zustellung: gleiche Ereignis-Kennung und gleiche Zahlungs-Kennung zählen nur einmal", async () => {
  const w = await makeWorld(); const { c, sub, t1 } = await activeSub(w);
  const ev = saleEvent(w, sub.id, "SALE-D", 349, { at: t1 });
  assert.equal((await w.webhook(c, ev)).status, 200);
  const before = w.db.one("SELECT paid_until p FROM subscriptions").p;
  const again = await w.webhook(c, ev); assert.equal(again.status, 200); assert.equal(again.json.duplicate, true);
  clock.advance(10 * day);
  const evNewId = saleEvent(w, sub.id, "SALE-D", 349, { at: t1 });                  // andere Ereignis-ID, gleiche Zahlung
  assert.equal((await w.webhook(c, evNewId)).status, 200);
  assert.equal(w.db.q("SELECT * FROM payments").length, 1, "Zahlung darf nicht doppelt gezählt werden");
  assert.equal(w.db.one("SELECT paid_until p FROM subscriptions").p, before, "Zugang darf durch Duplikate nicht länger werden");
  assert.equal(w.db.one("SELECT COALESCE(SUM(amount_cents),0) s FROM payments").s, 349);
});
test(G9, "Meldungen zu unbekannten Abos werden ignoriert; bei PayPal angelegte, aber nicht zugeordnete Abos werden beendet", async () => {
  const w = await makeWorld(); const { c } = await activeSub(w);
  const r = await w.webhook(c, saleEvent(w, "I-FREMD", "SALE-F", 349)); assert.equal(r.status, 200);
  assert.equal(w.db.q("SELECT * FROM payments WHERE id='SALE-F'").length, 0);
  w.paypal.subs.set("I-VERWAIST", { id: "I-VERWAIST", plan_id: "P-MONTHLY", custom_id: "geloeschter-nutzer", status: "ACTIVE", billing_info: {}, price: "3.49" });
  await w.webhook(c, w.paypal.makeEvent("BILLING.SUBSCRIPTION.ACTIVATED", { id: "I-VERWAIST", status: "ACTIVE", plan_id: "P-MONTHLY", custom_id: "geloeschter-nutzer" }));
  assert.equal(w.paypal.subs.get("I-VERWAIST").status, "CANCELLED", "verwaistes Abo muss bei PayPal beendet werden");
  w.paypal.subs.set("I-ANDERES-PRODUKT", { id: "I-ANDERES-PRODUKT", plan_id: "P-ANDERER-PLAN", custom_id: "x", status: "ACTIVE", billing_info: {}, price: "9.99" });
  await w.webhook(c, w.paypal.makeEvent("BILLING.SUBSCRIPTION.ACTIVATED", { id: "I-ANDERES-PRODUKT", status: "ACTIVE", plan_id: "P-ANDERER-PLAN" }));
  assert.equal(w.paypal.subs.get("I-ANDERES-PRODUKT").status, "ACTIVE", "fremde Produkte desselben PayPal-Kontos dürfen nie angefasst werden");
});
test(G9, "Verarbeitungsfehler führen zu 500 (PayPal wiederholt) und die Wiederholung gelingt später", async () => {
  const w = await makeWorld(); const { c, sub, t1 } = await activeSub(w);
  w.paypal.subs.get(sub.id).status = "CANCELLED";
  const ev = w.paypal.makeEvent("BILLING.SUBSCRIPTION.CANCELLED", { id: sub.id, status: "CANCELLED", plan_id: "P-MONTHLY" });
  w.paypal.failNext = /GET \/v1\/billing\/subscriptions\//;
  assert.equal((await w.webhook(c, ev)).status, 500);
  assert.equal(w.db.one("SELECT status s FROM webhook_events").s, "error");
  assert.equal((await w.webhook(c, ev)).status, 200, "Wiederholung mit gleicher Ereignis-ID");
  assert.equal(w.db.one("SELECT status s FROM webhook_events").s, "done"); assert.equal(w.db.one("SELECT status s FROM subscriptions").s, "cancelled");
});
test(G9, "Ereignisse parallel zugestellt (Wettlauf): Zahlung wird trotzdem nur einmal gebucht", async () => {
  const w = await makeWorld(); const { c, sub, t1 } = await activeSub(w);
  const evs = [0, 1, 2, 3].map(() => saleEvent(w, sub.id, "SALE-RACE", 349, { at: t1 }));
  const rs = await Promise.all(evs.map((e) => w.webhook(w.client(), e)));
  assert.ok(rs.every((r) => r.status === 200));
  assert.equal(w.db.q("SELECT * FROM payments").length, 1);
});
test(G9, "Kaputte oder zu große Webhook-Anfragen werden abgewiesen, ohne Cookie/Origin-Zwang für echte Meldungen", async () => {
  const w = await makeWorld(); const { c, sub } = await activeSub(w);
  assert.equal((await c.raw("POST", "/api/paypal/webhook", "kein json", { "content-type": "application/json" }, true)).status, 400);
  assert.equal((await c.raw("POST", "/api/paypal/webhook", JSON.stringify({ foo: 1 }), {}, true)).status, 400);
  assert.equal((await c.raw("POST", "/api/paypal/webhook", "x".repeat(300000), {}, true)).status, 413);
  const anon = w.client("8.8.8.8");
  assert.equal((await w.webhook(anon, saleEvent(w, sub.id, "SALE-OK", 349))).status, 200, "echte Meldung braucht weder Cookie noch Origin");
});
test(G9, "Sandbox-Meldung in einer LIVE-Umgebung wird verworfen (Welten bleiben getrennt)", async () => {
  const w = await makeWorld({ env: { ENVIRONMENT: "production" } }); setupPaypal(w); clock.set(T0); const c = await proUser(w);
  clock.set(T0 + TRIAL + hour);
  const s = await c.post("/api/billing/subscribe", { plan: "monthly" });
  assert.equal(s.status, 200);
  w.paypal.approve(s.json.subscriptionId);
  w.db.x("UPDATE subscriptions SET mode='sandbox'");                                 // Zeile stammt aus der Sandbox-Welt
  assert.equal((await w.webhook(c, saleEvent(w, s.json.subscriptionId, "SALE-SB", 349))).status, 200);
  assert.equal(w.db.q("SELECT * FROM payments").length, 0, "Sandbox-Zahlung darf in LIVE nicht zählen");
});
