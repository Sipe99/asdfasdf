/* ---------------------------------------------------------------- PayPal-Abos (Sandbox und Live sind an die Umgebung gebunden) */
class PaypalError extends Error {
  constructor(status, body) {
    const issue = body && (body.name || (body.details && body.details[0] && body.details[0].issue)) || "";
    super("PayPal " + status + (issue ? " " + issue : ""));
    this.status = status; this.body = body || null; this.issue = String(issue || "");
  }
}
function paypalBase(c) { return c.cfg.paypalMode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com"; }
const PP_TOKEN = { key: "", token: "", exp: 0 };
async function paypalToken(c) {
  const id = c.env.PAYPAL_CLIENT_ID, secret = c.env.PAYPAL_CLIENT_SECRET;
  if (!id || !secret) fail(503, "paypal_not_configured", "PayPal ist noch nicht eingerichtet (PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET).");
  const key = paypalBase(c) + "|" + id;
  if (PP_TOKEN.key === key && PP_TOKEN.exp > Date.now() + 60000) return PP_TOKEN.token;
  const res = await fetch(paypalBase(c) + "/v1/oauth2/token", {
    method: "POST",
    headers: { authorization: "Basic " + btoa(id + ":" + secret), "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: "grant_type=client_credentials"
  });
  let j = null; try { j = await res.json(); } catch (e) { j = null; }
  if (!res.ok || !j || !j.access_token) throw new PaypalError(res.status, j);
  PP_TOKEN.key = key; PP_TOKEN.token = j.access_token; PP_TOKEN.exp = Date.now() + (Number(j.expires_in) || 300) * 1000;
  return PP_TOKEN.token;
}
async function paypal(c, method, path, body, headers) {
  const token = await paypalToken(c);
  const res = await fetch(paypalBase(c) + path, {
    method, headers: Object.assign({ authorization: "Bearer " + token, "content-type": "application/json", accept: "application/json" }, headers || {}),
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let j = null; try { j = text ? JSON.parse(text) : null; } catch (e) { j = null; }
  if (!res.ok) throw new PaypalError(res.status, j);
  return j;
}
async function planId(c, plan) {
  const envKey = plan === "yearly" ? c.env.PAYPAL_PLAN_YEARLY : c.env.PAYPAL_PLAN_MONTHLY;
  if (envKey) return String(envKey);
  return await getSetting(c, "paypal_plan_" + plan, null);
}
async function webhookId(c) { return c.env.PAYPAL_WEBHOOK_ID ? String(c.env.PAYPAL_WEBHOOK_ID) : await getSetting(c, "paypal_webhook_id", null); }
async function paypalStatus(c) {
  const hasKeys = !!(c.env.PAYPAL_CLIENT_ID && c.env.PAYPAL_CLIENT_SECRET);
  const m = await planId(c, "monthly"), y = await planId(c, "yearly"), w = await webhookId(c);
  return { mode: c.cfg.paypalMode, keys: hasKeys, planMonthly: !!m, planYearly: !!y, webhook: !!w, ready: hasKeys && !!m && !!y && !!w };
}

/* ---- Zugriffsende aus dem Abo-Zustand ableiten */
function periodEnd(fromMs, plan) { return addMonths(fromMs, (PLANS[plan] || PLANS.monthly).months); }
function accessFor(status, paidUntil, now, cfg) {
  const p = Number(paidUntil) || 0;
  switch (status) {
    case "active": case "payment_failed": case "suspended": return p ? p + cfg.paymentGraceMs : 0;
    case "cancelled": case "expired": return p;
    case "refunded": return Math.min(p, now);
    default: return 0;
  }
}
function parseCents(v) { const n = Math.round(parseFloat(String(v)) * 100); return Number.isFinite(n) ? n : null; }
function parseTime(s) { const t = Date.parse(String(s || "")); return Number.isFinite(t) ? t : null; }

// Übernimmt den von PayPal gemeldeten Zustand in unsere Datenbank. paid_until wird NUR durch bestätigte Zahlungen verlängert.
async function applyPaypalSubscription(c, row, pp, hint) {
  hint = hint || {};
  const now = Date.now();
  const bi = pp.billing_info || {};
  const lastPay = bi.last_payment && bi.last_payment.time ? parseTime(bi.last_payment.time) : null;
  let paidUntil = row.paid_until || null;
  if (lastPay) paidUntil = Math.max(paidUntil || 0, periodEnd(lastPay, row.plan));
  let status = row.status;
  switch (String(pp.status || "")) {
    case "ACTIVE": status = hint.paymentFailed ? "payment_failed" : (row.status === "refunded" ? "refunded" : "active"); break;
    case "SUSPENDED": status = "suspended"; break;
    case "CANCELLED": status = row.status === "refunded" ? "refunded" : "cancelled"; break;
    case "EXPIRED": status = "expired"; break;
    default: break;                                                    // APPROVAL_PENDING / APPROVED: noch nicht freigeschaltet
  }
  if (status === "active" && !paidUntil) status = "approval_pending";   // ACTIVE ohne bestätigte Zahlung: warten auf die Zahlungsmeldung
  const access = accessFor(status, paidUntil, now, c.cfg);
  const failures = Number.isFinite(Number(bi.failed_payments_count)) ? Number(bi.failed_payments_count) : row.failures;
  await run(c, "UPDATE subscriptions SET status=?, paypal_status=?, paid_until=?, access_until=?, " +
    "activated_at=CASE WHEN activated_at IS NULL AND ?=1 THEN ? ELSE activated_at END, " +
    "cancelled_at=CASE WHEN ?='cancelled' AND cancelled_at IS NULL THEN ? ELSE cancelled_at END, " +
    "last_payment_at=CASE WHEN ? IS NOT NULL THEN MAX(COALESCE(last_payment_at,0),?) ELSE last_payment_at END, " +
    "failures=?, last_failed_at=CASE WHEN ?=1 THEN ? ELSE last_failed_at END WHERE id=?",
    status, String(pp.status || ""), paidUntil, access,
    access > 0 ? 1 : 0, now,
    status, now,
    lastPay, lastPay || 0,
    failures, hint.paymentFailed ? 1 : 0, now, row.id);
  return await first(c, "SELECT * FROM subscriptions WHERE id=?", row.id);
}

/* ---- Abo abschließen */
async function hSubscribe(c) {
  const u = await requireUser(c);
  const b = await readJson(c.request);
  const plan = PLANS[String(b.plan || "")];
  if (!plan) fail(400, "bad_plan", "Unbekannter Tarif.");
  await rateLimit(c, "subscribe:user", u.id, 10, HOUR);
  const st = await paypalStatus(c);
  if (!st.keys || !(await planId(c, plan.id))) fail(503, "paypal_not_configured", "Die Zahlung per PayPal ist noch nicht eingerichtet. Bitte später erneut versuchen.");
  const live = await first(c, "SELECT id FROM subscriptions WHERE user_id=? AND status IN ('active','payment_failed','suspended')", u.id);
  if (live) fail(409, "already_subscribed", "Du hast bereits ein laufendes Abo.");
  const origin = appLink(c, "").replace(/\/\?$/, "").replace(/\/$/, "");
  await run(c, "UPDATE subscriptions SET status='abandoned' WHERE user_id=? AND status='approval_pending'", u.id);
  let pp;
  try {
    pp = await paypal(c, "POST", "/v1/billing/subscriptions", {
      plan_id: await planId(c, plan.id), custom_id: u.id, quantity: "1",
      application_context: {
        brand_name: "Stundennachweis", locale: "de-DE", user_action: "SUBSCRIBE_NOW", shipping_preference: "NO_SHIPPING",
        payment_method: { payer_selected: "PAYPAL", payee_preferred: "IMMEDIATE_PAYMENT_REQUIRED" },
        return_url: origin + "/?paypal=return", cancel_url: origin + "/?paypal=cancel"
      }
    }, { "PayPal-Request-Id": "sub-" + u.id + "-" + randHex(6), Prefer: "return=representation" });
  } catch (e) {
    await audit(c, "system", "paypal.subscribe_failed", { target: u.id, targetType: "user", detail: { status: e.status, issue: e.issue } });
    fail(502, "paypal_error", "PayPal ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.");
  }
  const link = (pp.links || []).find((l) => l.rel === "approve" || l.rel === "payer-action");
  let host = "";
  try { host = new URL(link.href).hostname; } catch (e) { host = ""; }
  const okHost = c.cfg.paypalMode === "live" ? ["www.paypal.com"] : ["www.sandbox.paypal.com", "www.paypal.com"];
  if (!link || okHost.indexOf(host) < 0) fail(502, "paypal_error", "PayPal hat eine unerwartete Antwort geliefert.");
  await run(c, "INSERT INTO subscriptions(id,user_id,plan,status,paypal_status,mode,created_at,is_test) VALUES(?,?,?,'approval_pending',?,?,?,0)", String(pp.id), u.id, plan.id, String(pp.status || "APPROVAL_PENDING"), c.cfg.paypalMode, Date.now());
  await audit(c, "user", "billing.subscribe_started", { actor: u.id, target: String(pp.id), targetType: "subscription", detail: { plan: plan.id } });
  return json({ ok: true, approveUrl: link.href, subscriptionId: String(pp.id) });
}
// Nach der Rückkehr von PayPal: Zustand serverseitig bei PayPal prüfen. Der Browser kann hier nichts „melden“.
async function hConfirm(c) {
  const u = await requireUser(c);
  const b = await readJson(c.request);
  await rateLimit(c, "confirm:user", u.id, 30, 15 * MIN);
  const subId = String(b.subscriptionId || "");
  const row = subId ? await first(c, "SELECT * FROM subscriptions WHERE id=? AND user_id=?", subId, u.id) : await first(c, "SELECT * FROM subscriptions WHERE user_id=? AND status IN ('approval_pending','active','payment_failed','suspended') ORDER BY created_at DESC LIMIT 1", u.id);
  if (!row) fail(404, "no_subscription", "Zu diesem Abo gibt es keinen Eintrag in deinem Konto.");
  if (row.mode !== "simulated") {
    let pp;
    try { pp = await paypal(c, "GET", "/v1/billing/subscriptions/" + encodeURIComponent(row.id)); }
    catch (e) { fail(502, "paypal_error", "PayPal ist gerade nicht erreichbar. Bitte in einer Minute erneut prüfen."); }
    if (String(pp.custom_id || "") !== u.id) fail(403, "forbidden", "Dieses Abo gehört nicht zu deinem Konto.");
    const expected = await planId(c, row.plan);
    if (expected && pp.plan_id && String(pp.plan_id) !== expected) fail(409, "plan_mismatch", "Das Abo passt nicht zum gewählten Tarif.");
    await applyPaypalSubscription(c, row, pp, {});
  }
  const fresh = await first(c, "SELECT * FROM users WHERE id=?", u.id);
  return json(await mePayload(c, fresh));
}
async function cancelSubscriptionRemote(c, sub, reason, strict) {
  if (sub.mode === "simulated" || sub.status === "approval_pending") return;
  try {
    await paypal(c, "POST", "/v1/billing/subscriptions/" + encodeURIComponent(sub.id) + "/cancel", { reason: String(reason || "Gekündigt").slice(0, 120) });
  } catch (e) {
    if (e instanceof PaypalError && (e.issue === "SUBSCRIPTION_STATUS_INVALID" || e.status === 404)) return;       // war schon beendet
    await audit(c, "system", "paypal.cancel_failed", { target: sub.id, targetType: "subscription", detail: { status: e.status, issue: e.issue } });
    if (strict !== false) fail(502, "paypal_cancel_failed", "Das Abo konnte bei PayPal nicht beendet werden. Bitte versuche es später erneut oder kündige direkt in deinem PayPal-Konto.");
  }
}
async function hCancel(c) {
  const u = await requireUser(c);
  await rateLimit(c, "cancel:user", u.id, 10, HOUR);
  const row = await first(c, "SELECT * FROM subscriptions WHERE user_id=? AND status IN ('active','payment_failed','suspended','approval_pending') ORDER BY created_at DESC LIMIT 1", u.id);
  if (!row) fail(404, "no_subscription", "Es gibt kein laufendes Abo, das gekündigt werden könnte.");
  await cancelSubscriptionRemote(c, row, "Kündigung durch Nutzer", true);
  const now = Date.now();
  if (row.status === "approval_pending") await run(c, "UPDATE subscriptions SET status='abandoned' WHERE id=?", row.id);
  else await run(c, "UPDATE subscriptions SET status='cancelled', cancelled_at=?, access_until=? WHERE id=?", now, accessFor("cancelled", row.paid_until, now, c.cfg), row.id);
  await audit(c, "user", "billing.cancelled", { actor: u.id, target: row.id, targetType: "subscription" });
  return json(await mePayload(c, await first(c, "SELECT * FROM users WHERE id=?", u.id)));
}
// Gleicht das Abo des Nutzers aktiv mit PayPal ab (z. B. falls eine Webhook-Meldung verspätet ist)
async function hBillingRefresh(c) {
  const u = await requireUser(c);
  await rateLimit(c, "refresh:user", u.id, 30, 15 * MIN);
  const row = await first(c, "SELECT * FROM subscriptions WHERE user_id=? AND mode<>'simulated' AND status IN ('approval_pending','active','payment_failed','suspended') ORDER BY created_at DESC LIMIT 1", u.id);
  if (row) {
    try {
      const pp = await paypal(c, "GET", "/v1/billing/subscriptions/" + encodeURIComponent(row.id));
      if (String(pp.custom_id || "") === u.id) await applyPaypalSubscription(c, row, pp, {});
    } catch (e) { /* ohne PayPal-Antwort bleibt alles wie es ist */ }
  }
  return json(await mePayload(c, await first(c, "SELECT * FROM users WHERE id=?", u.id)));
}

/* ---- Webhooks von PayPal */
async function verifyWebhookSignature(c, raw) {
  const wid = await webhookId(c);
  if (!wid) return false;
  const h = (n) => c.request.headers.get(n) || "";
  const body = '{"auth_algo":' + JSON.stringify(h("paypal-auth-algo")) + ',"cert_url":' + JSON.stringify(h("paypal-cert-url")) +
    ',"transmission_id":' + JSON.stringify(h("paypal-transmission-id")) + ',"transmission_sig":' + JSON.stringify(h("paypal-transmission-sig")) +
    ',"transmission_time":' + JSON.stringify(h("paypal-transmission-time")) + ',"webhook_id":' + JSON.stringify(wid) + ',"webhook_event":' + raw + "}";
  if (!h("paypal-transmission-id") || !h("paypal-transmission-sig") || !h("paypal-cert-url")) return false;
  try {
    const token = await paypalToken(c);
    const res = await fetch(paypalBase(c) + "/v1/notifications/verify-webhook-signature", { method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body });
    const j = await res.json();
    return !!(res.ok && j && j.verification_status === "SUCCESS");
  } catch (e) { return false; }
}
async function hPaypalWebhook(c) {
  const raw = await c.request.text();
  if (raw.length > 262144) fail(413, "too_large", "Zu groß.");
  let ev = null;
  try { ev = JSON.parse(raw); } catch (e) { fail(400, "bad_json", "Kein JSON."); }
  if (!ev || typeof ev !== "object" || typeof ev.id !== "string" || typeof ev.event_type !== "string") fail(400, "bad_event", "Kein PayPal-Ereignis.");
  if (!(await verifyWebhookSignature(c, raw))) {
    await audit(c, "webhook", "paypal.webhook_rejected", { detail: { type: String(ev.event_type).slice(0, 60) } });
    fail(401, "bad_signature", "Signatur ungültig.");
  }
  const now = Date.now();
  const ins = await run(c, "INSERT OR IGNORE INTO webhook_events(id,type,received_at,status,mode) VALUES(?,?,?,'processing',?)", ev.id.slice(0, 100), ev.event_type.slice(0, 80), now, c.cfg.paypalMode);
  if (!changes(ins)) {
    const ex = await first(c, "SELECT status,received_at FROM webhook_events WHERE id=?", ev.id);
    if (ex && (ex.status === "done" || ex.status === "ignored" || (ex.status === "processing" && now - ex.received_at < 2 * MIN))) return json({ ok: true, duplicate: true });
    await run(c, "UPDATE webhook_events SET status='processing', received_at=? WHERE id=?", now, ev.id);       // fehlgeschlagene Verarbeitung erneut versuchen
  }
  try {
    const outcome = await processPaypalEvent(c, ev);
    await run(c, "UPDATE webhook_events SET status=?, error=NULL WHERE id=?", outcome === "ignored" ? "ignored" : "done", ev.id);
    return json({ ok: true });
  } catch (e) {
    await run(c, "UPDATE webhook_events SET status='error', error=? WHERE id=?", String(e && e.message || e).slice(0, 300), ev.id);
    console.error("webhook failed", ev.event_type, e && e.message);
    return json({ ok: false, error: "processing_failed" }, 500);                                              // PayPal wiederholt die Zustellung
  }
}
const SUB_EVENTS = ["BILLING.SUBSCRIPTION.ACTIVATED", "BILLING.SUBSCRIPTION.UPDATED", "BILLING.SUBSCRIPTION.RE-ACTIVATED", "BILLING.SUBSCRIPTION.CANCELLED", "BILLING.SUBSCRIPTION.SUSPENDED", "BILLING.SUBSCRIPTION.EXPIRED", "BILLING.SUBSCRIPTION.PAYMENT.FAILED"];
const ALL_EVENTS = SUB_EVENTS.concat(["PAYMENT.SALE.COMPLETED", "PAYMENT.SALE.REFUNDED", "PAYMENT.SALE.REVERSED", "PAYMENT.SALE.DENIED"]);
async function processPaypalEvent(c, ev) {
  const type = ev.event_type, res = ev.resource || {};
  if (SUB_EVENTS.indexOf(type) >= 0) {
    const subId = String(res.id || "");
    const row = subId ? await first(c, "SELECT * FROM subscriptions WHERE id=?", subId) : null;
    if (!row || row.status === "abandoned") {
      // Eine von uns erzeugte, aber nicht mehr zugeordnete Anmeldung (z. B. nach Kontolöschung) wird bei PayPal beendet – damit niemand unbemerkt zahlt.
      const ours = [await planId(c, "monthly"), await planId(c, "yearly")].filter(Boolean);
      if (res.plan_id && ours.indexOf(String(res.plan_id)) >= 0 && String(res.status || "") === "ACTIVE" && subId) {
        try { await paypal(c, "POST", "/v1/billing/subscriptions/" + encodeURIComponent(subId) + "/cancel", { reason: "Nicht zugeordnet" }); await audit(c, "webhook", "paypal.orphan_cancelled", { target: subId, targetType: "subscription" }); } catch (e) { /* wird protokolliert */ }
      }
      return "ignored";
    }
    if (row.mode !== c.cfg.paypalMode && row.mode !== "simulated") return "ignored";
    const pp = await paypal(c, "GET", "/v1/billing/subscriptions/" + encodeURIComponent(subId));      // maßgeblich ist, was PayPal selbst meldet
    await applyPaypalSubscription(c, row, pp, { paymentFailed: type === "BILLING.SUBSCRIPTION.PAYMENT.FAILED" });
    await audit(c, "webhook", "paypal." + type.replace("BILLING.SUBSCRIPTION.", "sub.").toLowerCase(), { target: subId, targetType: "subscription", detail: { event: ev.id } });
    return "done";
  }
  if (type === "PAYMENT.SALE.COMPLETED") {
    const subId = String(res.billing_agreement_id || "");
    const row = subId ? await first(c, "SELECT * FROM subscriptions WHERE id=?", subId) : null;
    if (!row) return "ignored";
    if (row.mode !== c.cfg.paypalMode && row.mode !== "simulated") return "ignored";
    const cents = parseCents(res.amount && res.amount.total);
    if (cents === null || !res.id) fail(400, "bad_event", "Zahlung unvollständig.");
    await recordPayment(c, row, { id: String(res.id), cents, currency: String((res.amount && res.amount.currency) || "EUR").slice(0, 3), paidAt: parseTime(res.create_time) || Date.now(), eventId: ev.id });
    return "done";
  }
  if (type === "PAYMENT.SALE.REFUNDED" || type === "PAYMENT.SALE.REVERSED" || type === "PAYMENT.SALE.DENIED") {
    const saleId = String(res.sale_id || res.id || "");
    const pay = saleId ? await first(c, "SELECT * FROM payments WHERE id=?", saleId) : null;
    if (!pay) return "ignored";
    const cents = type === "PAYMENT.SALE.REFUNDED" ? parseCents(res.amount && res.amount.total) : pay.amount_cents;
    if (cents !== null && cents < pay.amount_cents) { await audit(c, "webhook", "paypal.partial_refund", { target: saleId, targetType: "payment" }); return "done"; }
    await refundPayment(c, pay, type === "PAYMENT.SALE.REFUNDED" ? "refunded" : (type === "PAYMENT.SALE.REVERSED" ? "reversed" : "denied"));
    return "done";
  }
  return "ignored";
}
// Eine bestätigte Zahlung speichern (nur hier entsteht „Umsatz“) und den Zugang verlängern. Doppelte Meldungen ändern nichts.
async function recordPayment(c, sub, p) {
  const isSim = sub.mode === "simulated";
  const ins = await run(c, "INSERT OR IGNORE INTO payments(id,subscription_id,user_id,amount_cents,currency,status,paid_at,mode,event_id,is_test) VALUES(?,?,?,?,?,'completed',?,?,?,?)",
    p.id, sub.id, sub.user_id, p.cents, p.currency, p.paidAt, sub.mode, p.eventId || null, sub.is_test || isSim ? 1 : 0);
  if (!changes(ins)) return false;
  const fresh = await first(c, "SELECT * FROM subscriptions WHERE id=?", sub.id);
  const paidUntil = Math.max(fresh.paid_until || 0, periodEnd(p.paidAt, fresh.plan));
  const status = (fresh.status === "cancelled" || fresh.status === "expired" || fresh.status === "refunded") ? fresh.status : "active";
  await run(c, "UPDATE subscriptions SET status=?, paid_until=?, access_until=?, last_payment_at=MAX(COALESCE(last_payment_at,0),?), failures=0, activated_at=COALESCE(activated_at,?) WHERE id=?",
    status, paidUntil, accessFor(status, paidUntil, Date.now(), c.cfg), p.paidAt, p.paidAt, sub.id);
  await audit(c, "webhook", "billing.payment", { target: sub.user_id, targetType: "user", detail: { payment: p.id, cents: p.cents } });
  return true;
}
async function refundPayment(c, pay, newStatus) {
  await run(c, "UPDATE payments SET status=? WHERE id=?", newStatus, pay.id);
  const sub = pay.subscription_id ? await first(c, "SELECT * FROM subscriptions WHERE id=?", pay.subscription_id) : null;
  if (sub) {
    const now = Date.now();
    await run(c, "UPDATE subscriptions SET status='refunded', paid_until=?, access_until=? WHERE id=?", Math.min(sub.paid_until || now, now), now, sub.id);   // Rückzahlung beendet den Zugang sofort
  }
  await audit(c, "webhook", "billing." + newStatus, { target: pay.user_id || null, targetType: "user", detail: { payment: pay.id } });
}

/* ---- Einrichtung durch den Admin: Produkt, Tarife, Webhook (nur in der zur Umgebung passenden PayPal-Welt) */
async function hAdminPaypalSetup(c) {
  const admin = await requireAdmin(c);
  const st = await paypalStatus(c);
  if (!st.keys) fail(400, "paypal_not_configured", "Zuerst PAYPAL_CLIENT_ID und PAYPAL_CLIENT_SECRET in Cloudflare eintragen.");
  const out = { mode: c.cfg.paypalMode, created: [] };
  let product = await getSetting(c, "paypal_product", null);
  if (!product) {
    const p = await paypal(c, "POST", "/v1/catalogs/products", { name: "Stundennachweis PRO", description: "Stundennachweis PRO – Abo", type: "SERVICE", category: "SOFTWARE" }, { "PayPal-Request-Id": "prod-" + c.cfg.paypalMode + "-" + (await getSetting(c, "created_at", "0")) });
    product = p.id; await setSetting(c, "paypal_product", product); out.created.push("Produkt");
  }
  for (const key of ["monthly", "yearly"]) {
    if (await planId(c, key)) continue;
    const plan = PLANS[key];
    const p = await paypal(c, "POST", "/v1/billing/plans", {
      product_id: product, name: "Stundennachweis PRO " + plan.label, description: "Stundennachweis PRO " + plan.label.toLowerCase(), status: "ACTIVE",
      billing_cycles: [{ frequency: { interval_unit: key === "yearly" ? "YEAR" : "MONTH", interval_count: 1 }, tenure_type: "REGULAR", sequence: 1, total_cycles: 0,
        pricing_scheme: { fixed_price: { value: (plan.cents / 100).toFixed(2), currency_code: plan.currency } } }],
      payment_preferences: { auto_bill_outstanding: true, setup_fee_failure_action: "CANCEL", payment_failure_threshold: 3 }
    }, { "PayPal-Request-Id": "plan-" + key + "-" + c.cfg.paypalMode + "-" + (await getSetting(c, "created_at", "0")), Prefer: "return=representation" });
    await setSetting(c, "paypal_plan_" + key, p.id); out.created.push("Tarif " + plan.label);
  }
  if (!(await webhookId(c))) {
    if (!c.cfg.appOrigin) fail(400, "not_configured", "APP_ORIGIN fehlt – ohne Adresse kann kein Webhook angelegt werden.");
    const url = c.cfg.appOrigin + "/api/paypal/webhook";
    let w;
    try { w = await paypal(c, "POST", "/v1/notifications/webhooks", { url, event_types: ALL_EVENTS.map((name) => ({ name })) }); }
    catch (e) {
      if (e instanceof PaypalError && e.issue === "WEBHOOK_URL_ALREADY_EXISTS") {
        const l = await paypal(c, "GET", "/v1/notifications/webhooks");
        w = ((l && l.webhooks) || []).find((x) => x.url === url);
      } else throw e;
    }
    if (!w || !w.id) fail(502, "paypal_error", "Der Webhook konnte nicht angelegt werden.");
    await setSetting(c, "paypal_webhook_id", w.id); out.created.push("Webhook");
  }
  await audit(c, "admin", "paypal.setup", { actor: admin.id, detail: out });
  return json({ ok: true, status: await paypalStatus(c), created: out.created });
}
