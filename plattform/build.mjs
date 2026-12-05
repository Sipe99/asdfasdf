// Setzt den Server aus den Quell-Modulen (src/*.js) zu EINER Datei zusammen: dist/_worker.js (für Cloudflare Pages) und dist/worker.test.mjs (nur für Tests).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
const root = import.meta.dirname;
const src = path.join(root, "src");
const files = fs.readdirSync(src).filter((f) => f.endsWith(".js")).sort();
const ki = fs.readFileSync(path.join(root, "vendor", "ki-worker.js"), "utf8");
const a = ki.indexOf("var WORKER_VERSION");
const b = ki.indexOf("/* ---------------------------------------------------------------- Einstieg */");
if (a < 0 || b < 0 || b < a) throw new Error("KI-Worker: Abschnitt nicht gefunden");
const kiBody = ki.slice(a, b);
let adminHtml = "";
const adminPath = path.join(src, "admin", "admin.html");
if (fs.existsSync(adminPath)) adminHtml = fs.readFileSync(adminPath, "utf8");
let body = files.map((f) => "// ===== " + f + " =====\n" + fs.readFileSync(path.join(src, f), "utf8")).join("\n");
body = body.replace("/*__KI_WORKER__*/", () => kiBody);
body = body.replace('"__ADMIN_HTML__"', () => JSON.stringify(adminHtml));

/* Entwickler-Seite (/entwickler): Der Zugang besteht NUR aus dem Prüfwert (PBKDF2-Hash) in src/dev/login.json – das Passwort steht nirgends (erneuern: node tools/dev-login.mjs).
   Der echte Server (dist/_worker.js) bekommt den echten Prüfwert. Die Testfassung (dist/worker.test.mjs) bekommt einen bekannten Test-Zugang mit wenig Rechenaufwand,
   damit die Browser-Tests sich anmelden können; das echte Passwort kommt in keiner Testdatei vor. */
const DEV_TEST_PASSWORD = "TEST-ZUGANG-NUR-FUER-TESTS";
const devPath = path.join(src, "dev", "entwickler.html");
const devHtml = fs.existsSync(devPath) ? fs.readFileSync(devPath, "utf8") : "";
const LOGIN_RE = /\/\*DEVLOGIN\*\/[\s\S]*?\/\*DEVLOGIN\*\//;
const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function withLogin(html, login) {
  if (!LOGIN_RE.test(html)) throw new Error("Entwickler-Seite: Markierung /*DEVLOGIN*/ fehlt");
  return html.replace(LOGIN_RE, () => "/*DEVLOGIN*/" + JSON.stringify(login) + "/*DEVLOGIN*/");
}
let realLogin = null, testLogin = null;
if (devHtml) {
  const lp = path.join(src, "dev", "login.json");
  if (!fs.existsSync(lp)) throw new Error("src/dev/login.json fehlt – mit „node tools/dev-login.mjs“ einen Zugang erzeugen");
  realLogin = JSON.parse(fs.readFileSync(lp, "utf8"));
  const okField = (v, n) => typeof v === "string" && /^[A-Za-z0-9_-]+$/.test(v) && v.length === n;
  if (!/^[a-z0-9._-]{3,32}$/.test(String(realLogin.user)) || !(realLogin.iter >= 100000) || !okField(realLogin.salt, 22) || !okField(realLogin.hash, 43)) throw new Error("src/dev/login.json ist ungültig");
  const salt = crypto.randomBytes(16);
  const norm = DEV_TEST_PASSWORD.toUpperCase().replace(/[^A-Z0-9]/g, "");
  testLogin = { user: "entwickler", iter: 2000, salt: b64url(salt), hash: b64url(crypto.pbkdf2Sync(norm, salt, 2000, 32, "sha256")) };
  if (testLogin.hash === realLogin.hash) throw new Error("Test-Zugang und echter Zugang dürfen nicht gleich sein");
}
const bodyReal = body.replace('"__DEV_HTML__"', () => JSON.stringify(devHtml ? withLogin(devHtml, realLogin) : ""));
const bodyTest = body.replace('"__DEV_HTML__"', () => JSON.stringify(devHtml ? withLogin(devHtml, testLogin) : ""));
const header = "/* Stundennachweis Plattform-Server – GENERIERT durch build.mjs aus src/*.js. Nicht von Hand ändern. */\n";
fs.mkdirSync(path.join(root, "dist"), { recursive: true });
fs.writeFileSync(path.join(root, "dist", "_worker.js"), header + bodyReal + "\nexport default { fetch: handleFetch };\n");
const testExports = "\nexport const __t = { cfg, normalizeEmail, validEmail, passwordProblem, canonicalCode, newCodePlain, codeHint, b32enc, b32dec, hotp, totpCheck, computeEntitlement, trialInfo, accessFor, periodEnd, hashPassword, verifyPassword, PLANS, CODE_TYPES, DISPOSABLE, b64u, unb64u, SCHEMA, KI };\n";
fs.writeFileSync(path.join(root, "dist", "worker.test.mjs"), header + bodyTest + "\nexport default { fetch: handleFetch };" + testExports);
console.log("gebaut:", files.length, "Module,", (header + bodyReal).length, "Zeichen; Admin-Seite", adminHtml.length, "Zeichen; Entwickler-Seite", devHtml.length, "Zeichen");
