import { test, assert, makeWorld, makeAdmin } from "./harness.mjs";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const G = "Entwickler-Modus · Seite /entwickler";
const GC = "Entwickler-Modus · Einrichtungs-Angaben in /api/config";
const GL = "Entwickler-Modus · Zugang (Login-Prüfwert)";

const rawFetch = (w, p, init, envOverride) => w.worker.fetch(new Request(w.origin + p, init || {}), envOverride || w.env, { waitUntil() {} });
const b64u = (buf) => Buffer.from(buf).toString("base64url");
const unb64 = (s) => Buffer.from(s, "base64url");
const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");     // wie auf der Seite
function loginOf(html) { const m = /\/\*DEVLOGIN\*\/([\s\S]*?)\/\*DEVLOGIN\*\//.exec(html); assert.ok(m, "Prüfwert-Markierung fehlt in der Seite"); return JSON.parse(m[1]); }
function sha256b64(s) { return crypto.createHash("sha256").update(s, "utf8").digest("base64"); }
function inlineScripts(html) { const out = [], re = /<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi; let m; while ((m = re.exec(html))) if (m[1].trim()) out.push(m[1]); return out; }

test(G, "In staging und test ist /entwickler erreichbar (mit/ohne Schrägstrich, GET und HEAD) – mit strenger Richtlinie und ohne Zwischenspeicher", async () => {
  for (const environment of ["staging", "test"]) {
    const w = await makeWorld({ env: { ENVIRONMENT: environment } }); const c = w.client();
    for (const p of ["/entwickler", "/entwickler/"]) {
      const r = await c.get(p);
      assert.equal(r.status, 200, environment + " " + p);
      assert.match(r.headers.get("content-type"), /^text\/html/);
      assert.equal(r.headers.get("cache-control"), "no-store");
      assert.match(r.headers.get("x-robots-tag"), /noindex/); assert.match(r.headers.get("x-robots-tag"), /nofollow/);
      assert.equal(r.headers.get("x-frame-options"), "DENY"); assert.equal(r.headers.get("x-content-type-options"), "nosniff");
      assert.match(r.text, /Entwickler-Modus/); assert.match(r.text, /<meta name="robots" content="noindex/);
    }
    const h = await c.raw("HEAD", "/entwickler"); assert.equal(h.status, 200);
  }
});
test(G, "Die Richtlinie der Seite: nur eigene Quellen, keine Verbindungen nach außen, Skript nur mit passendem Hash – und der Hash stimmt mit dem Skript überein", async () => {
  const w = await makeWorld(); const c = w.client();
  const r = await c.get("/entwickler"); const csp = r.headers.get("content-security-policy");
  assert.ok(csp, "Richtlinie fehlt");
  for (const must of ["default-src 'self'", "connect-src 'self'", "script-src-attr 'none'", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-src 'none'", "worker-src 'none'"]) assert.ok(csp.includes(must), must);
  assert.equal(/https?:/.test(csp), false, "keine fremden Adressen in der Richtlinie");
  assert.equal(csp.includes("'unsafe-eval'"), false); assert.equal(/script-src[^;]*'unsafe-inline'/.test(csp), false, "Skripte nie mit unsafe-inline");
  const scripts = inlineScripts(r.text); assert.equal(scripts.length, 1, "genau ein Inline-Skript");
  assert.ok(csp.includes("'sha256-" + sha256b64(scripts[0]) + "'"), "Hash des Skripts steht in der Richtlinie");
  // Admin- und Entwickler-Seite teilen sich den Zwischenspeicher der Richtlinien, dürfen sich aber nie verwechseln
  const admin = await makeAdmin(w);
  const a = await admin.get("/admin"); assert.equal(a.status, 200);
  const cspA = a.headers.get("content-security-policy");
  assert.notEqual(cspA, csp); assert.ok(cspA.includes("'sha256-" + sha256b64(inlineScripts(a.text)[0]) + "'")); assert.equal(cspA.includes("'sha256-" + sha256b64(scripts[0]) + "'"), false);
  assert.equal((await c.get("/entwickler")).headers.get("content-security-policy"), csp, "nach dem Aufruf der Admin-Seite unverändert");
});
test(G, "Die Seite enthält nichts Geheimes, keine Skripte/Adressen von außen und keine Inline-Ereignisse", async () => {
  const w = await makeWorld({ env: { PEPPER: "GEHEIMER-PEPPER-1234567890-abcdef", RESEND_API_KEY: "re_GEHEIM_9999", PAYPAL_CLIENT_SECRET: "PAYPAL-GEHEIM-777", TURNSTILE_SECRET: "TS-GEHEIM-555" } });
  const jwk = JSON.parse(w.env.TICKET_JWK);
  const r = await w.client().get("/entwickler");
  for (const secret of ["GEHEIMER-PEPPER", "re_GEHEIM_9999", "PAYPAL-GEHEIM-777", "TS-GEHEIM-555", jwk.d, "TEST-ZUGANG-NUR-FUER-TESTS", "TESTZUGANGNURFUERTESTS"]) assert.equal(r.text.includes(secret), false, "steht in der Seite: " + String(secret).slice(0, 12));
  assert.equal(/<script[^>]*\bsrc\s*=/i.test(r.text), false, "kein Skript von außen");
  assert.equal(/\son[a-z]+\s*=/i.test(r.text.replace(/<script[\s\S]*?<\/script>/gi, "")), false, "keine Inline-Ereignisse im Markup");
  assert.equal(/javascript:/i.test(r.text), false);
  assert.equal(/https?:\/\//i.test(r.text.replace(/<svg[\s\S]*?<\/svg>/i, "").replace(/xmlns="[^"]*"/g, "")), false, "keine Adressen nach außen");
  assert.equal(/<(iframe|object|embed|link[^>]*rel="stylesheet")/i.test(r.text), false);
  const L = loginOf(r.text); assert.deepEqual(Object.keys(L).sort(), ["hash", "iter", "salt", "user"]); assert.equal(L.user, "entwickler");
});
test(G, "In der PRODUKTION gibt es /entwickler nicht (404, wie jede unbekannte Adresse) – auch bei unbekanntem Umgebungsnamen", async () => {
  for (const env of [{ ENVIRONMENT: "production" }, { ENVIRONMENT: "prod" }, { ENVIRONMENT: "Produktion" }, { ENVIRONMENT: "" }, { ENVIRONMENT: undefined }]) {
    const w = await makeWorld({ env }); const c = w.client();
    for (const p of ["/entwickler", "/entwickler/"]) {
      const r = await c.get(p); assert.equal(r.status, 404, JSON.stringify(env) + " " + p);
      assert.equal(r.text.includes("Entwickler-Modus"), false); assert.equal(r.text.includes("DEVLOGIN"), false); assert.equal(r.text.includes("pbkdf2") || r.text.includes("PBKDF2"), false);
    }
    assert.equal((await c.raw("HEAD", "/entwickler")).status, 404);
    assert.equal((await c.get("/entwickler")).text, (await c.get("/gibt-es-nicht")).text, "gleiche Antwort wie jede unbekannte Adresse");
  }
});
test(G, "Auch von der falschen Adresse aus (Weiterleitung auf die eigene Adresse der Produktion) wird in der Produktion nichts ausgeliefert", async () => {
  const w = await makeWorld({ env: { ENVIRONMENT: "production", APP_ORIGIN: "https://app.example.at" } });
  const wrong = await w.worker.fetch(new Request("https://stundennachweis.pages.dev/entwickler"), w.env, { waitUntil() {} });   // andere Adresse als APP_ORIGIN
  assert.equal(wrong.status, 308); assert.equal(wrong.headers.get("location"), "https://app.example.at/entwickler");
  const right = await w.worker.fetch(new Request("https://app.example.at/entwickler"), w.env, { waitUntil() {} });
  assert.equal(right.status, 404); const t = await right.text(); assert.equal(t.includes("Entwickler-Modus"), false); assert.equal(t.includes("DEVLOGIN"), false);
});
test(G, "Andere Schreibweisen/Pfade ergeben 404; Schreibzugriffe 405 – es gibt keine zweite Datei der Seite", async () => {
  const w = await makeWorld(); const c = w.client();
  for (const p of ["/ENTWICKLER", "/Entwickler", "/entwickler/index.html", "/entwickler.html", "/entwickler/x", "/entwickler//", "/entwickler%2F", "/dev", "/developer", "/src/dev/entwickler.html", "/src/dev/login.json", "/tools/dev-login.mjs", "/login.json"]) {
    const r = await c.get(p); assert.equal(r.status, 404, p); assert.equal(r.text.includes("Entwickler-Modus"), false, p);
  }
  for (const m of ["POST", "PUT", "DELETE", "PATCH"]) assert.equal((await c.raw(m, "/entwickler", "{}")).status, 405, m);
});
test(G, "Die Seite lädt auch, wenn die Einrichtung noch ganz am Anfang steht (keine Datenbank, keine Geheimnisse) – sonst käme man nie zur Schlüssel-Erzeugung", async () => {
  const w = await makeWorld();
  const bare = { ENVIRONMENT: "staging" };                                           // nichts gebunden, nichts gesetzt
  const r = await rawFetch(w, "/entwickler", {}, bare); assert.equal(r.status, 200); assert.match(await r.text(), /Entwickler-Modus/);
  const e = await rawFetch(w, "/entwickler", {}, {}); assert.equal(e.status, 404, "ohne ENVIRONMENT gilt Produktion → 404");
  // /api/config meldet ohne Datenbank einen sauberen JSON-Fehler (darauf stützt sich die Prüfliste der Seite)
  const cfg = await rawFetch(w, "/api/config", {}, bare); assert.equal(cfg.status, 503);
  const j = await cfg.json(); assert.equal(j.ok, false); assert.equal(j.error, "no_db"); assert.match(j.message, /DB/);
});
test(G, "Service Worker lässt /entwickler in Ruhe; robots.txt sperrt die Seite für Suchmaschinen", async () => {
  const sw = fs.readFileSync(path.join(ROOT, "app", "sw.js"), "utf8");
  const m = /const BYPASS = \(p\) => ([^\n]+);/.exec(sw); assert.ok(m, "BYPASS nicht gefunden");
  const bypass = new Function("p", "return " + m[1]);
  for (const p of ["/entwickler", "/entwickler/", "/admin", "/admin/x", "/api/config", "/__dev/x", "/sw.js"]) assert.equal(bypass(p), true, p);
  for (const p of ["/", "/index.html", "/legal/agb", "/entwicklerx", "/icons/icon-192.png"]) assert.equal(bypass(p), false, p);
  const robots = fs.readFileSync(path.join(ROOT, "app", "robots.txt"), "utf8");
  assert.match(robots, /^Disallow: \/entwickler$/m); assert.match(robots, /^Disallow: \/admin$/m); assert.match(robots, /^Disallow: \/api\/$/m); assert.match(robots, /^Allow: \/$/m);
});

test(GC, "Staging: /api/config nennt die Einrichtung nur als Ja/Nein, Zähler und eigene Adresse – kein einziges Geheimnis", async () => {
  const w = await makeWorld({ env: { PEPPER: "GEHEIMER-PEPPER-1234567890-abcdef", RESEND_API_KEY: "re_GEHEIM_9999", PAYPAL_CLIENT_SECRET: "PAYPAL-GEHEIM-777", TURNSTILE_SECRET: "TS-GEHEIM-555", ADMIN_EMAILS: "geheim-admin@example.com, zweite@example.com" } });
  const r = await w.client().get("/api/config"); assert.equal(r.status, 200);
  const s = r.json.setup; assert.ok(s, "setup fehlt");
  assert.deepEqual(Object.keys(s).sort(), ["adminEmails", "appOrigin", "emailFrom", "emailMode", "paypalKeys", "pepper", "requireAdmin2fa", "resendKey", "ticketKey", "turnstileSecret"]);
  assert.equal(s.pepper, true); assert.equal(s.ticketKey, true); assert.equal(s.adminEmails, 2); assert.equal(s.emailMode, "resend"); assert.equal(s.emailFrom, true); assert.equal(s.resendKey, true);
  assert.equal(s.requireAdmin2fa, true); assert.equal(s.turnstileSecret, true); assert.equal(s.paypalKeys, true); assert.equal(s.appOrigin, w.origin);
  for (const [k, v] of Object.entries(s)) assert.ok(typeof v === "boolean" || typeof v === "number" || typeof v === "string" || v === null, k);
  const jwk = JSON.parse(w.env.TICKET_JWK);
  for (const secret of ["GEHEIMER-PEPPER", "re_GEHEIM_9999", "PAYPAL-GEHEIM-777", "TS-GEHEIM-555", "geheim-admin", "zweite@", jwk.d, "csecret"]) assert.equal(r.text.includes(secret), false, "in /api/config: " + secret);
  assert.equal(r.json.ticketPublicKey.x, jwk.x); assert.equal(r.json.ticketPublicKey.y, jwk.y); assert.equal("d" in r.json.ticketPublicKey, false);
});
test(GC, "Staging ohne Geheimnisse: die Prüfliste bekommt „fehlt“ statt eines Fehlers (PEPPER, TICKET_JWK, ADMIN_EMAILS, E-Mail-Modus, APP_ORIGIN)", async () => {
  const w = await makeWorld({ env: { PEPPER: undefined, TICKET_JWK: undefined, ADMIN_EMAILS: "", RESEND_API_KEY: undefined, EMAIL_MODE: undefined, EMAIL_FROM: undefined, APP_ORIGIN: undefined, PAYPAL_CLIENT_ID: undefined, PAYPAL_CLIENT_SECRET: undefined } });
  const r = await w.client().get("/api/config"); assert.equal(r.status, 200);
  assert.equal(r.json.configured, false); assert.equal(r.json.ticketPublicKey, null);
  assert.deepEqual(r.json.setup, { pepper: false, ticketKey: false, appOrigin: null, emailMode: "log", emailFrom: false, resendKey: false, adminEmails: 0, requireAdmin2fa: true, turnstileSecret: false, paypalKeys: false });
});
test(GC, "Staging mit kaputtem TICKET_JWK: „gesetzt, aber unbrauchbar“ (ticketKey ja, öffentlicher Schlüssel nein) – der Server stürzt nicht ab", async () => {
  for (const bad of ["kein-json", "{}", '{"kty":"EC"}', "[1,2]", '{"kty":"EC","crv":"P-256","x":"AAAA","y":"BBBB","d":"CCCC"}', '{"kty":"EC","crv":"P-256","x":"' + "A".repeat(43) + '","y":"' + "B".repeat(43) + '","d":"' + "C".repeat(43) + '"}']) {
    const w = await makeWorld({ env: { TICKET_JWK: bad } }); const r = await w.client().get("/api/config");
    assert.equal(r.status, 200, bad); assert.equal(r.json.setup.ticketKey, true, bad); assert.equal(r.json.ticketPublicKey && r.json.ticketPublicKey.x ? "ok" : "none", "none", bad); assert.equal(r.json.configured, false, bad);
  }
});
test(GC, "Produktion: /api/config enthält den Block „setup“ gar nicht (keine Einrichtungs-Angaben für Fremde)", async () => {
  const w = await makeWorld({ env: { ENVIRONMENT: "production" } }); const r = await w.client().get("/api/config");
  assert.equal(r.status, 200); assert.equal("setup" in r.json, false); assert.equal(r.text.includes('"setup"'), false); assert.equal(r.text.includes("pepper"), false);
  const w2 = await makeWorld({ env: { ENVIRONMENT: "irgendwas" } }); const r2 = await w2.client().get("/api/config"); assert.equal("setup" in r2.json, false, "unbekannter Umgebungsname = Produktion");
});
test(GC, "Zwei-Faktor-Schalter und E-Mail-Modus erscheinen so, wie sie gesetzt sind", async () => {
  const w = await makeWorld({ env: { REQUIRE_ADMIN_2FA: "0", EMAIL_MODE: "log", RESEND_API_KEY: undefined } }); const s = (await w.client().get("/api/config")).json.setup;
  assert.equal(s.requireAdmin2fa, false); assert.equal(s.emailMode, "log"); assert.equal(s.resendKey, false);
});

test(GL, "Der echte Server-Bau (dist/_worker.js) trägt den Prüfwert aus src/dev/login.json; die Testfassung hat einen eigenen, leichten Test-Zugang", async () => {
  const real = (await import("../dist/_worker.js?real=" + Date.now())).default;
  const res = await real.fetch(new Request("https://staging.example.pages.dev/entwickler"), { ENVIRONMENT: "staging" }, { waitUntil() {} });
  assert.equal(res.status, 200);
  const L = loginOf(await res.text());
  const file = JSON.parse(fs.readFileSync(path.join(ROOT, "src", "dev", "login.json"), "utf8"));
  assert.equal(L.user, file.user); assert.match(file.user, /^[a-z0-9._-]{3,32}$/); assert.equal(L.salt, file.salt); assert.equal(L.hash, file.hash); assert.equal(L.iter, file.iter);
  assert.ok(L.iter >= 100000, "echter Zugang: mindestens 100.000 Durchläufe");
  assert.equal(unb64(L.salt).length, 16); assert.equal(unb64(L.hash).length, 32);
  const w = await makeWorld(); const T = loginOf((await w.client().get("/entwickler")).text);
  assert.notEqual(T.hash, L.hash); assert.notEqual(T.salt, L.salt); assert.ok(T.iter < L.iter, "Testfassung rechnet weniger");
  // der Test-Zugang passt zum bekannten Test-Passwort – und zu nichts sonst
  const check = (pw, X) => crypto.timingSafeEqual(crypto.pbkdf2Sync(norm(pw), unb64(X.salt), X.iter, 32, "sha256"), unb64(X.hash));
  assert.equal(check("TEST-ZUGANG-NUR-FUER-TESTS", T), true); assert.equal(check("test zugang nur fuer tests", T), true, "Groß/Klein, Leerzeichen, Bindestriche egal");
  assert.equal(check("TEST-ZUGANG-NUR-FUER-TESTS-X", T), false); assert.equal(check("TEST-ZUGANG-NUR-FUER-TESTS", L), false, "Test-Passwort passt nicht zum echten Zugang");
  // die echte Fassung unterscheidet sich von der Testfassung nur im Prüfwert
  const realHtml = await (await real.fetch(new Request("https://x.example/entwickler"), { ENVIRONMENT: "staging" }, { waitUntil() {} })).text();
  const strip = (h) => h.replace(/\/\*DEVLOGIN\*\/[\s\S]*?\/\*DEVLOGIN\*\//, "");
  assert.equal(strip(realHtml), strip((await w.client().get("/entwickler")).text));
  // und auch die echte Fassung liefert in der Produktion nichts aus
  assert.equal((await real.fetch(new Request("https://x.example/entwickler"), { ENVIRONMENT: "production" }, { waitUntil() {} })).status, 404);
});
test(GL, "Das Werkzeug tools/dev-login.mjs erzeugt ein starkes, gut tippbares Passwort und einen dazu passenden Prüfwert (ohne das Passwort zu speichern)", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "devlogin-"));
  try {
    fs.mkdirSync(path.join(tmp, "tools")); fs.mkdirSync(path.join(tmp, "src", "dev"), { recursive: true });
    fs.copyFileSync(path.join(ROOT, "tools", "dev-login.mjs"), path.join(tmp, "tools", "dev-login.mjs"));
    const run = () => { const r = spawnSync(process.execPath, [path.join(tmp, "tools", "dev-login.mjs")], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
    const out1 = run(), out2 = run();
    const pw1 = /Passwort:\s+(\S+)/.exec(out1)[1], pw2 = /Passwort:\s+(\S+)/.exec(out2)[1];
    assert.match(pw1, /^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){4}$/, "5 Gruppen à 4 Zeichen, ohne verwechselbare Zeichen (I, O, 0, 1)");
    assert.notEqual(pw1, pw2); assert.match(out1, /Benutzername:\s+entwickler/);
    const saved = fs.readFileSync(path.join(tmp, "src", "dev", "login.json"), "utf8"); const L = JSON.parse(saved);
    assert.equal(saved.includes(pw2) || saved.includes(norm(pw2)), false, "das Passwort steht nicht in der Datei");
    assert.equal(L.user, "entwickler"); assert.ok(L.iter >= 100000); assert.equal(unb64(L.salt).length, 16); assert.equal(unb64(L.hash).length, 32);
    const ok = (pw) => crypto.timingSafeEqual(crypto.pbkdf2Sync(norm(pw), unb64(L.salt), L.iter, 32, "sha256"), unb64(L.hash));
    assert.equal(ok(pw2), true); assert.equal(ok(pw2.toLowerCase().replace(/-/g, " ")), true); assert.equal(ok(pw1), false, "das alte Passwort ist nach dem Erneuern ungültig");
    assert.equal(out2.includes(L.hash), false, "der Prüfwert wird nicht ausgegeben");
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
test(GL, "tools/dev-login.mjs: bewusst einfacher Zugang (--benutzer/--passwort) wird richtig gespeichert; fehlerhafte Angaben brechen ab und lassen die vorhandene Datei unberührt", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "devlogin2-"));
  try {
    fs.mkdirSync(path.join(tmp, "tools")); fs.mkdirSync(path.join(tmp, "src", "dev"), { recursive: true });
    fs.copyFileSync(path.join(ROOT, "tools", "dev-login.mjs"), path.join(tmp, "tools", "dev-login.mjs"));
    const run = (...args) => spawnSync(process.execPath, [path.join(tmp, "tools", "dev-login.mjs"), ...args], { encoding: "utf8" });
    const file = () => fs.readFileSync(path.join(tmp, "src", "dev", "login.json"), "utf8");
    const ok = (L, pw) => crypto.timingSafeEqual(crypto.pbkdf2Sync(norm(pw), unb64(L.salt), L.iter, 32, "sha256"), unb64(L.hash));
    const r = run("--benutzer", "user", "--passwort", "user"); assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Benutzername:\s+user\b/); assert.match(r.stdout, /Passwort:\s+user\b/); assert.match(r.stdout, /ACHTUNG: einfacher Zugang/, "Warnhinweis bei einfachem Passwort");
    const L = JSON.parse(file());
    assert.equal(L.user, "user"); assert.ok(L.iter >= 100000, "auch der einfache Zugang wird mit voller Rechenzeit geprüft"); assert.equal(unb64(L.salt).length, 16); assert.equal(unb64(L.hash).length, 32);
    assert.equal(ok(L, "user"), true); assert.equal(ok(L, "USER"), true); assert.equal(ok(L, "u-s e-r"), true, "Groß/Klein, Leerzeichen, Bindestriche egal");
    assert.equal(ok(L, "user1"), false); assert.equal(ok(L, "users"), false); assert.equal(ok(L, "entwickler"), false);
    assert.equal(r.stdout.includes(L.hash), false, "der Prüfwert wird nicht ausgegeben");
    // nur --passwort: der Benutzername bleibt „entwickler“; ein längeres Passwort bekommt keinen Warnhinweis
    const r2 = run("--passwort", "Sehr-langes-Passwort-2026"); assert.equal(r2.status, 0, r2.stderr); assert.match(r2.stdout, /Benutzername:\s+entwickler/); assert.doesNotMatch(r2.stdout, /ACHTUNG/);
    const before = file(); assert.equal(JSON.parse(before).user, "entwickler");
    // Fehlerfälle: Ausgang ungleich 0, Meldung „Fehler“, Datei bleibt, wie sie war
    for (const args of [["--benutzer", "Ab", "--passwort", "user"], ["--benutzer", "u s", "--passwort", "user"], ["--benutzer", "user"], ["--passwort", "a-"], ["--passwort"], ["--benutzer", "--passwort", "x"], ["--foo"], ["user"]]) {
      const bad = run(...args); assert.notEqual(bad.status, 0, JSON.stringify(args)); assert.match(bad.stderr, /Fehler/, JSON.stringify(args));
      assert.equal(file(), before, "Datei unverändert nach " + JSON.stringify(args));
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
test(GL, "Der Build bricht ab, wenn der Zugang fehlt oder ungültig ist (kein stilles Ausliefern ohne/mit leerem Prüfwert)", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "buildchk-"));
  try {
    for (const f of ["build.mjs"]) fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
    fs.cpSync(path.join(ROOT, "src"), path.join(tmp, "src"), { recursive: true }); fs.cpSync(path.join(ROOT, "vendor"), path.join(tmp, "vendor"), { recursive: true });
    const build = () => spawnSync(process.execPath, [path.join(tmp, "build.mjs")], { encoding: "utf8", cwd: tmp });
    assert.equal(build().status, 0, "mit gültigem Zugang gelingt der Build");
    const good = fs.readFileSync(path.join(tmp, "src", "dev", "login.json"), "utf8");
    fs.rmSync(path.join(tmp, "src", "dev", "login.json")); const r1 = build(); assert.notEqual(r1.status, 0); assert.match(r1.stderr, /login\.json/);
    for (const bad of [{ user: "entwickler", iter: 1000, salt: "x", hash: "y" }, { user: "entwickler", iter: 300000, salt: "", hash: "" }, { user: "Admin Chef", iter: 300000, salt: "A".repeat(22), hash: "A".repeat(43) }, { user: "ab", iter: 300000, salt: "A".repeat(22), hash: "A".repeat(43) }]) {
      fs.writeFileSync(path.join(tmp, "src", "dev", "login.json"), JSON.stringify(bad)); const r = build(); assert.notEqual(r.status, 0, JSON.stringify(bad)); assert.match(r.stderr, /ungültig/);
    }
    fs.writeFileSync(path.join(tmp, "src", "dev", "login.json"), good); assert.equal(build().status, 0);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test(GC, "Falsche Datenbank-Markierung (Test-Datenbank steht auf „production“): alles gesperrt – nach der Korrektur per UPDATE sofort wieder erreichbar, ohne neue Bereitstellung", async () => {
  const w = await makeWorld({ env: { ENVIRONMENT: "staging" } });
  assert.equal((await rawFetch(w, "/api/config")).status, 200);                                   // erster Aufruf: legt die Tabellen an und markiert die Datenbank mit „staging“
  w.db.x("UPDATE settings SET value='production' WHERE key='environment'");                        // so geschah es bei der echten Einrichtung (Aufruf, bevor ENVIRONMENT galt)
  const mod = await import("../dist/worker.test.mjs?stamp=1");                                     // „frische Instanz“: eigener Zwischenspeicher, sieht die falsche Markierung zuerst
  const ask = (p) => mod.default.fetch(new Request(w.origin + p), w.env, { waitUntil() {} });
  for (let i = 0; i < 3; i++) { const r = await ask("/api/config"); assert.equal(r.status, 503); assert.equal((await r.json()).error, "environment_mismatch"); }
  assert.equal((await ask("/entwickler")).status, 200, "die Entwickler-Seite muss auch bei falscher Markierung erreichbar sein (sie braucht keine Datenbank)");
  w.db.x("UPDATE settings SET value='staging' WHERE key='environment'");                           // die Korrektur aus der Anleitung
  const ok = await ask("/api/config"); assert.equal(ok.status, 200, "nach der Korrektur ohne Neustart wieder erreichbar");
  const j = await ok.json(); assert.equal(j.environment, "staging");
  assert.equal((await ask("/api/health")).status, 200);
  // Gegenprobe: Die Sicherung gilt weiter – wird die Markierung wieder falsch, sperrt eine frische Instanz erneut
  w.db.x("UPDATE settings SET value='production' WHERE key='environment'");
  const mod2 = await import("../dist/worker.test.mjs?stamp=2");
  assert.equal((await mod2.default.fetch(new Request(w.origin + "/api/config"), w.env, { waitUntil() {} })).status, 503);
});
