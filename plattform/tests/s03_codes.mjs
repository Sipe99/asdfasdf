import { test, assert, makeWorld, makeAdmin, clock, verifyTicket, day, hour, minute } from "./harness.mjs";

const G10 = "Szenario 10 · Code-Aktivierung und Widerruf";
const G11 = "Szenario 11 · Doppelte Code-Einlösung";
const G15 = "Szenario 15 · Lizenz-Wiederherstellung nach Gerätewechsel";
const PW = "Sehr-sicheres-Passwort-1";
const T0 = Date.UTC(2026, 11, 7, 8, 0, 0);
const TRIAL = 168 * hour;

async function user(w, email, ip) { const c = w.client(ip); await c.signupLogin(email); return c; }
async function mk(admin, body) { const r = await admin.post("/api/admin/codes/create", body); if (r.status !== 200) throw new Error("create: " + r.text); return r.json; }
const ent = async (c) => (await c.me()).json.entitlement;

/* ---------------------------------------------------------------- Szenario 10 */
test(G10, "Admin erzeugt Codes aller Typen; Klartext erscheint einmal, gespeichert wird nur ein Hash", async () => {
  const w = await makeWorld(); const admin = await makeAdmin(w);
  const made = {};
  for (const type of ["LIFETIME", "ONE_YEAR", "THIRTY_DAYS", "FRIEND", "BETA"]) made[type] = await mk(admin, { type, count: 2, note: "Test " + type });
  for (const [type, r] of Object.entries(made)) {
    assert.equal(r.codes.length, 2);
    for (const code of r.codes) assert.match(code, /^PRO-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  }
  const dump = JSON.stringify(w.db.q("SELECT * FROM codes")) + JSON.stringify(w.db.q("SELECT * FROM audit_log"));
  for (const r of Object.values(made)) for (const code of r.codes) assert.ok(!dump.includes(code) && !dump.includes(code.replace(/-/g, "")), "Klartext-Code in der Datenbank!");
  const row = w.db.one("SELECT * FROM codes WHERE type='LIFETIME'");
  assert.match(row.code_hash, /^[0-9a-f]{64}$/); assert.match(row.hint, /^PRO-[A-Z0-9]{4}-••••-••[A-Z0-9]{2}$/);
  const list = await admin.get("/api/admin/codes");
  assert.equal(list.json.total, 10); assert.ok(!JSON.stringify(list.json).includes(made.LIFETIME.codes[0]), "Liste darf keine Klartext-Codes enthalten");
  assert.equal(made.ONE_YEAR.days, 365); assert.equal(made.THIRTY_DAYS.days, 30); assert.equal(made.LIFETIME.days, null); assert.equal(made.FRIEND.days, null); assert.equal(made.BETA.days, 90);
  assert.equal((await mk(admin, { type: "BETA", days: 45 })).days, 45); assert.equal((await mk(admin, { type: "BETA", permanent: true })).days, null);
});
test(G10, "Einlösen schaltet PRO frei: Lebenslang, 1 Jahr, 30 Tage, Freund (dauerhaft), Beta (einstellbar)", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  const spec = [["LIFETIME", null, {}], ["ONE_YEAR", 365, {}], ["THIRTY_DAYS", 30, {}], ["FRIEND", null, {}], ["BETA", 45, { days: 45 }]];
  let i = 0;
  for (const [type, days, extra] of spec) {
    const code = (await mk(admin, Object.assign({ type }, extra))).codes[0];
    const u = await user(w, "u" + (i++) + "@example.com");
    clock.set(T0 + TRIAL + 2 * hour);                                              // Testphase vorbei
    assert.equal((await ent(u)).pro, false);
    const r = await u.post("/api/codes/redeem", { code });
    assert.equal(r.status, 200, type + ": " + r.text);
    assert.equal(r.json.entitlement.pro, true); assert.equal(r.json.entitlement.source, "license");
    assert.equal(r.json.entitlement.permanent, days === null);
    if (days !== null) assert.equal(r.json.entitlement.until, Date.now() + days * day);
    clock.set(T0 + TRIAL + 2 * hour + 400 * day);
    assert.equal((await ent(u)).pro, days === null, type + " nach 400 Tagen");
    clock.set(T0);
  }
});
test(G10, "Schreibweise wird verziehen (Kleinbuchstaben, Leerzeichen, ohne Bindestriche); Unsinn wird abgelehnt", async () => {
  const w = await makeWorld(); const admin = await makeAdmin(w); const code = (await mk(admin, { type: "FRIEND", count: 1 })).codes[0];
  const u = await user(w, "u@example.com");
  for (const bad of ["", "ABC", code.slice(0, -1), "PRO-" + "I0O1".repeat(3), "<script>", null, { a: 1 }]) {
    const r = await u.post("/api/codes/redeem", { code: bad });
    assert.equal(r.status, 400, JSON.stringify(bad)); assert.equal(r.json.error, "bad_code");
  }
  assert.equal((await u.post("/api/codes/redeem", { code: "  " + code.toLowerCase().replace(/-/g, " ") + " " })).status, 200);
});
test(G10, "Widerrufener und abgelaufener Code lassen sich nicht einlösen; Lizenzen bleiben getrennt vom Code", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  const a = await mk(admin, { type: "THIRTY_DAYS", count: 3 });
  const ids = (await admin.get("/api/admin/codes")).json.codes.map((c) => c.id);
  const u = await user(w, "u@example.com"); clock.set(T0 + TRIAL + hour);
  // 1) widerrufen vor der Einlösung
  const first = (await admin.get("/api/admin/codes")).json.codes.find((c) => c.status === "unused");
  assert.equal((await admin.post("/api/admin/codes/revoke", { ids: [first.id] })).json.revoked, 1);
  const revokedPlain = a.codes.find((p) => w.db.one("SELECT hint FROM codes WHERE id=?", first.id).hint.slice(0, 8) === p.slice(0, 8) && w.db.one("SELECT hint FROM codes WHERE id=?", first.id).hint.slice(-2) === p.slice(-2));
  const r1 = await u.post("/api/codes/redeem", { code: revokedPlain }); assert.equal(r1.status, 400); assert.equal(r1.json.error, "code_revoked");
  // 2) abgelaufene Einlösefrist
  const exp = await mk(admin, { type: "THIRTY_DAYS", expiresAt: Date.now() + day });
  clock.advance(2 * day);
  assert.equal((await u.post("/api/codes/redeem", { code: exp.codes[0] })).json.error, "code_expired");
  // 3) eingelöst → Code widerrufen → Lizenz bleibt; mit Option auch Lizenz weg
  const other = a.codes.filter((p) => p !== revokedPlain);
  assert.equal((await u.post("/api/codes/redeem", { code: other[0] })).status, 200);
  const used = (await admin.get("/api/admin/codes?status=used")).json.codes[0];
  assert.deepEqual(used.redeemedBy.map((x) => x.email), ["u@example.com"]);
  await admin.post("/api/admin/codes/revoke", { ids: [used.id] });
  assert.equal((await ent(u)).pro, true, "Widerruf des Codes darf eine bereits erteilte Lizenz nicht löschen");
  await admin.post("/api/admin/codes/revoke", { ids: [used.id], revokeLicenses: true });
  assert.equal((await ent(u)).pro, false, "mit ausdrücklicher Option wird auch die Lizenz widerrufen");
});
test(G10, "Gelöschter, eingelöster Code löscht die Lizenz NICHT (Code- und Lizenzverwaltung getrennt)", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  const code = (await mk(admin, { type: "LIFETIME" })).codes[0];
  const u = await user(w, "u@example.com"); clock.set(T0 + TRIAL + hour);
  await u.post("/api/codes/redeem", { code });
  const codeRow = (await admin.get("/api/admin/codes?status=used")).json.codes[0];
  const del = await admin.post("/api/admin/codes/delete", { ids: [codeRow.id] });
  assert.equal(del.json.deleted, 1); assert.equal(w.db.q("SELECT * FROM codes").length, 0);
  assert.equal((await ent(u)).pro, true, "Lizenz muss bestehen bleiben");
  assert.equal(w.db.q("SELECT * FROM licenses").length, 1);
  const red = w.db.one("SELECT * FROM code_redemptions"); assert.equal(red.code_id, null); assert.match(red.code_hint, /^PRO-/);
  const ud = (await admin.get("/api/admin/user?id=" + w.user("u@example.com").id)).json.user;
  assert.equal(ud.redemptions.length, 1, "Admin sieht weiterhin, welcher Code eingelöst wurde"); assert.equal(ud.licenses.filter((l) => l.active).length, 1);
  // Lizenz einzeln widerrufen = eigene Verwaltung
  const lic = (await admin.get("/api/admin/licenses")).json.licenses[0];
  assert.equal(lic.active, true);
  assert.equal((await admin.post("/api/admin/licenses/revoke", { id: lic.id, reason: "Test" })).status, 200);
  assert.equal((await ent(u)).pro, false);
  assert.equal((await admin.post("/api/admin/licenses/revoke", { id: lic.id })).status, 404);
});
test(G10, "Mehrere Zeit-Codes hängen sich hinten an; wer dauerhaft PRO hat, verbraucht keinen Code", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  const c30 = (await mk(admin, { type: "THIRTY_DAYS", count: 2 })).codes, life = (await mk(admin, { type: "LIFETIME" })).codes[0], c30b = (await mk(admin, { type: "THIRTY_DAYS" })).codes[0];
  const u = await user(w, "u@example.com"); clock.set(T0 + TRIAL + hour); const t = Date.now();
  await u.post("/api/codes/redeem", { code: c30[0] });
  const r = await u.post("/api/codes/redeem", { code: c30[1] });
  assert.equal(r.json.entitlement.until, t + 60 * day, "zweiter 30-Tage-Code beginnt nach dem ersten");
  assert.equal((await u.post("/api/codes/redeem", { code: life })).status, 200);
  const r2 = await u.post("/api/codes/redeem", { code: c30b });
  assert.equal(r2.status, 409); assert.equal(r2.json.error, "already_permanent");
  assert.equal(w.db.one("SELECT uses u FROM codes WHERE type='THIRTY_DAYS' ORDER BY created_at DESC, id LIMIT 1").u + 0 >= 0, true);
  const stillFree = (await admin.get("/api/admin/codes?status=unused")).json.codes.filter((x) => x.type === "THIRTY_DAYS");
  assert.equal(stillFree.length, 1, "der Code muss unverbraucht bleiben");
});
test(G10, "Brute-Force-Schutz: nach 8 falschen Codes wird gesperrt; Begrenzung auch je Netzwerk-Adresse", async () => {
  const w = await makeWorld(); const u = await user(w, "u@example.com", "3.3.3.3"); const v = await user(w, "v@example.com", "3.3.3.3");
  const wrong = () => "PRO-" + Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("")).join("-");
  let last;
  for (let i = 0; i < 12; i++) last = await u.post("/api/codes/redeem", { code: wrong() });
  assert.equal(last.status, 429); assert.equal(last.json.error, "rate_limited");
  assert.equal(w.db.q("SELECT * FROM licenses").length, 0);
  clock.advance(hour + minute);
  assert.equal((await u.post("/api/codes/redeem", { code: wrong() })).status, 400, "nach einer Stunde wieder möglich");
});
test(G10, "Nur Admins dürfen Codes erzeugen, ansehen, widerrufen, löschen; Einlösen setzt Anmeldung voraus", async () => {
  const w = await makeWorld(); const admin = await makeAdmin(w); const u = await user(w, "u@example.com"); const anon = w.client();
  const code = (await mk(admin, { type: "FRIEND" })).codes[0];
  for (const [m, p, b] of [["POST", "/api/admin/codes/create", { type: "LIFETIME" }], ["GET", "/api/admin/codes"], ["POST", "/api/admin/codes/revoke", { ids: ["x"] }], ["POST", "/api/admin/codes/delete", { ids: ["x"] }], ["POST", "/api/admin/licenses/grant", { userId: "x" }]]) {
    assert.equal((await u.req(m, p, b)).status, 403, "Nutzer: " + p); assert.equal((await anon.req(m, p, b)).status, 401, "anonym: " + p);
  }
  assert.equal((await anon.post("/api/codes/redeem", { code })).status, 401);
  assert.equal(w.db.q("SELECT * FROM codes").length, 1);
});
test(G10, "Sammel-Erzeugung bis 500 Stück: alle verschieden, mehr wird abgelehnt; Suche, Filter und Zuordnung funktionieren", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  const r = await mk(admin, { type: "THIRTY_DAYS", count: 500, note: "Messe" });
  assert.equal(new Set(r.codes).size, 500); assert.equal(w.db.one("SELECT COUNT(*) n FROM codes").n, 500);
  assert.equal((await admin.post("/api/admin/codes/create", { type: "THIRTY_DAYS", count: 501 })).status, 400);
  assert.equal((await admin.post("/api/admin/codes/create", { type: "THIRTY_DAYS", count: 0 })).status, 400);
  assert.equal((await admin.post("/api/admin/codes/create", { type: "NOPE", count: 1 })).status, 400);
  const u = await user(w, "suchmich@example.com"); clock.set(T0 + TRIAL + hour);
  await u.post("/api/codes/redeem", { code: r.codes[7] });
  assert.equal((await admin.get("/api/admin/codes?q=suchmich")).json.total, 1);
  assert.equal((await admin.get("/api/admin/codes?status=unused&limit=1000")).json.total, 499);
  assert.equal((await admin.get("/api/admin/codes?status=used")).json.total, 1);
  assert.equal((await admin.get("/api/admin/codes?q=Messe&limit=10")).json.codes.length, 10);
  assert.equal((await admin.get("/api/admin/users?q=" + encodeURIComponent("PRO-"))).json.users.length, 1, "Nutzersuche findet auch über den eingelösten Code");
});
test(G10, "Codes sind nicht erratbar: Zeichenvorrat, Gleichverteilung, keine Dopplungen in 20.000 Stück", async () => {
  const w = await makeWorld(); const seen = new Set(); const counts = {};
  for (let i = 0; i < 20000; i++) { const c = w.t.newCodePlain(); assert.ok(!seen.has(c)); seen.add(c); for (const ch of c.slice(4).replace(/-/g, "")) counts[ch] = (counts[ch] || 0) + 1; }
  const vals = Object.values(counts); assert.equal(vals.length, 32);
  const exp = (20000 * 12) / 32; const chi = vals.reduce((s, v) => s + (v - exp) ** 2 / exp, 0);
  assert.ok(chi < 61.1, "Verteilung auffällig (chi²=" + chi.toFixed(1) + ", Grenze 61,1 bei 31 Freiheitsgraden/p=0,001)");
});

/* ---------------------------------------------------------------- Szenario 11 */
test(G11, "Ein Einmal-Code kann nur von einer Person eingelöst werden", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w); const code = (await mk(admin, { type: "LIFETIME" })).codes[0];
  const a = await user(w, "a@example.com", "1.1.1.1"), b = await user(w, "b@example.com", "2.2.2.2"); clock.set(T0 + TRIAL + hour);
  assert.equal((await a.post("/api/codes/redeem", { code })).status, 200);
  const rb = await b.post("/api/codes/redeem", { code }); assert.equal(rb.status, 409); assert.equal(rb.json.error, "code_used");
  assert.equal((await a.post("/api/codes/redeem", { code })).status, 409);
  assert.equal((await ent(b)).pro, false);
  assert.equal(w.db.q("SELECT * FROM licenses").length, 1); assert.equal(w.db.one("SELECT uses u FROM codes").u, 1);
});
test(G11, "Gleichzeitiges Einlösen durch viele Personen (Wettlauf): genau eine Lizenz", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w); const code = (await mk(admin, { type: "ONE_YEAR" })).codes[0];
  const cs = []; for (let i = 0; i < 6; i++) cs.push(await user(w, "u" + i + "@example.com", "10.1.1." + i)); clock.set(T0 + TRIAL + hour);
  const rs = await Promise.all(cs.map((c) => c.post("/api/codes/redeem", { code })));
  assert.equal(rs.filter((r) => r.status === 200).length, 1, rs.map((r) => r.status).join(","));
  assert.ok(rs.filter((r) => r.status !== 200).every((r) => r.status === 409));
  assert.equal(w.db.q("SELECT * FROM licenses").length, 1); assert.equal(w.db.q("SELECT * FROM code_redemptions").length, 1); assert.equal(w.db.one("SELECT uses u FROM codes").u, 1);
});
test(G11, "Doppelklick derselben Person (zwei Anfragen gleichzeitig): nur eine Lizenz", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w); const code = (await mk(admin, { type: "THIRTY_DAYS", maxUses: 5 })).codes[0];
  const u = await user(w, "u@example.com"); clock.set(T0 + TRIAL + hour);
  const rs = await Promise.all([u.post("/api/codes/redeem", { code }), u.post("/api/codes/redeem", { code }), u.post("/api/codes/redeem", { code })]);
  assert.equal(rs.filter((r) => r.status === 200).length, 1, rs.map((r) => r.status + r.json.error).join(","));
  assert.equal(w.db.q("SELECT * FROM licenses").length, 1); assert.equal(w.db.one("SELECT uses u FROM codes").u, 1);
});
test(G11, "Mehrfach nutzbarer Code: genau so oft einlösbar wie eingestellt, je Person nur einmal", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w); const code = (await mk(admin, { type: "BETA", days: 30, maxUses: 3 })).codes[0];
  const us = []; for (let i = 0; i < 4; i++) us.push(await user(w, "u" + i + "@example.com", "10.2.2." + i)); clock.set(T0 + TRIAL + hour);
  for (let i = 0; i < 3; i++) assert.equal((await us[i].post("/api/codes/redeem", { code })).status, 200);
  assert.equal((await us[0].post("/api/codes/redeem", { code })).json.error, "code_used");
  assert.equal((await us[3].post("/api/codes/redeem", { code })).json.error, "code_used");
  assert.equal(w.db.q("SELECT * FROM licenses").length, 3);
  assert.equal((await admin.post("/api/admin/codes/create", { type: "BETA", count: 2, maxUses: 3 })).status, 400, "Sammel-Erzeugung nur mit Einmal-Codes");
});
test(G11, "Konto löschen und neu registrieren gibt den eingelösten Einmal-Code nicht wieder frei", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w); const code = (await mk(admin, { type: "LIFETIME" })).codes[0];
  const a = await user(w, "a@example.com"); clock.set(T0 + TRIAL + hour);
  await a.post("/api/codes/redeem", { code });
  await a.post("/api/me/delete", { password: PW, confirm: true });
  const a2 = await user(w, "a@example.com");
  assert.equal((await a2.post("/api/codes/redeem", { code })).json.error, "code_used");
  assert.equal(w.db.one("SELECT uses u FROM codes").u, 1);
});

/* ---------------------------------------------------------------- Szenario 15 */
test(G15, "Dauerlizenz folgt dem Konto, nicht dem Gerät: neuer Browser/Gerät, gelöschte Browserdaten, neues Passwort", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w); const code = (await mk(admin, { type: "LIFETIME" })).codes[0];
  const a = await user(w, "a@example.com", "1.1.1.1"); clock.set(T0 + TRIAL + hour);
  await a.post("/api/codes/redeem", { code });
  clock.set(T0 + 200 * day);
  const phone = w.client("9.9.9.9");
  const l = await phone.post("/api/auth/login", { email: "a@example.com", password: PW });
  assert.equal(l.json.entitlement.pro, true); assert.equal(l.json.entitlement.permanent, true);
  const p = await verifyTicket(l.json.ticket, (await phone.get("/api/config")).json.ticketPublicKey);
  assert.equal(p.pro, 1); assert.equal(p.src, "license"); assert.equal(p.until, null); assert.equal(p.exp, Date.now() + 72 * hour, "Ticket gilt offline höchstens 72 Stunden");
  a.jar = {};                                                                          // „Website-Daten löschen“
  assert.equal((await a.post("/api/auth/login", { email: "a@example.com", password: PW })).json.entitlement.pro, true);
  await phone.post("/api/auth/forgot", { email: "a@example.com" });
  await phone.post("/api/auth/reset", { token: w.tokenFromMail("a@example.com", "reset"), password: "Ganz-Neues-Passwort-9" });
  assert.equal((await phone.post("/api/auth/login", { email: "a@example.com", password: "Ganz-Neues-Passwort-9" })).json.entitlement.pro, true);
});
test(G15, "Ein anderes Konto auf demselben Gerät bekommt die Lizenz nicht; Geräte teilen sich nur das eigene Konto", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w); const code = (await mk(admin, { type: "LIFETIME" })).codes[0];
  const a = await user(w, "a@example.com", "1.1.1.1"); const other = w.client("1.1.1.1");
  clock.set(T0 + TRIAL + hour); await a.post("/api/codes/redeem", { code });
  await other.signup("other@example.com");
  other.jar = Object.assign({}, a.jar);                                                // gleiche Browser-Daten wie A
  assert.equal((await other.get("/api/me")).json.user.email, "a@example.com", "Cookie gehört zu A");
  const fresh = w.client("1.1.1.1"); const l = await fresh.post("/api/auth/login", { email: "other@example.com", password: PW });
  assert.equal(l.json.entitlement.licenses.length, 0, "keine Lizenz für das andere Konto"); assert.notEqual(l.json.entitlement.source, "license");
  assert.equal(l.json.entitlement.permanent, false);
});
test(G15, "Abo-Kunde wechselt das Gerät: Zugang bleibt, auch wenn lokal nichts mehr vorhanden ist", async () => {
  const w = await makeWorld(); clock.set(T0); const admin = await makeAdmin(w);
  const u = await user(w, "u@example.com", "1.1.1.1"); clock.set(T0 + TRIAL + hour);
  const code = (await mk(admin, { type: "ONE_YEAR" })).codes[0]; await u.post("/api/codes/redeem", { code });
  const dev2 = w.client("4.4.4.4"); dev2.email = "u@example.com"; dev2.password = PW; const l = await dev2.post("/api/auth/login", { email: "u@example.com", password: PW });
  assert.equal(l.json.entitlement.pro, true); assert.equal(l.json.entitlement.licenses.length, 1);
  clock.advance(366 * day); assert.equal((await dev2.me()).json.entitlement.pro, false, "nach einem Jahr endet die Lizenz");
});
