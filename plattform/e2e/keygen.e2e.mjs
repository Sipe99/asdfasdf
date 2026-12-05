// Prüft die Seite „setup/Schluessel-Generator.html“: beide Werte werden im Browser erzeugt, sind brauchbar für den Server, und die Seite sendet nichts ins Netz.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HERE = path.dirname(fileURLToPath(import.meta.url));
let pass = 0, fail = 0;
const check = (ok, name) => { if (ok) { pass++; console.log("  ✓ " + name); } else { fail++; console.log("  ✗ " + name); } };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const requests = [];
page.on("request", (r) => { if (!/^file:|^data:|^about:/.test(r.url())) requests.push(r.url()); });
const errors = []; page.on("pageerror", (e) => errors.push(String(e))); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
console.log("\nSchlüssel-Generator");
await page.goto("file://" + path.resolve(HERE, "../setup/Schluessel-Generator.html"));
await page.waitForFunction(() => document.getElementById("jwk").value.length > 50, null, { timeout: 8000 });
const initial = await page.evaluate(() => ({ p: document.getElementById("pepper").value, j: document.getElementById("jwk").value, h: document.body.innerText }));
check(/PEPPER/.test(initial.h) && /TICKET_JWK/.test(initial.h) && initial.p.length > 40 && initial.j.length > 50, "Seite lädt: erklärt PEPPER und TICKET_JWK und hat beide Werte sofort erzeugt");
await page.click("#b-pepper"); await page.click("#b-jwk"); await page.waitForTimeout(500);
const v = await page.evaluate(() => ({ p: document.getElementById("pepper").value, j: document.getElementById("jwk").value, mp: document.getElementById("m-pepper").textContent, mj: document.getElementById("m-jwk").textContent, ow: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
check(/^[A-Za-z0-9_-]{64}$/.test(v.p), "PEPPER: 48 Zufallsbytes als Base64url (64 Zeichen)");
let jwk = null; try { jwk = JSON.parse(v.j); } catch (e) { /* unten geprüft */ }
check(!!jwk && jwk.kty === "EC" && jwk.crv === "P-256" && !!jwk.x && !!jwk.y && !!jwk.d, "TICKET_JWK: gültiges JSON mit kty EC, crv P-256, x, y, d");
check(!!jwk && !jwk.key_ops && !jwk.ext && Object.keys(jwk).sort().join(",") === "crv,d,kty,x,y", "TICKET_JWK enthält nur die nötigen Felder (crv, d, kty, x, y)");
// Brauchbar für den Server: importieren, signieren, mit dem öffentlichen Teil prüfen
const rt = await page.evaluate(async (j) => {
  const priv = await crypto.subtle.importKey("jwk", j, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const pub = await crypto.subtle.importKey("jwk", { kty: j.kty, crv: j.crv, x: j.x, y: j.y, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const data = new TextEncoder().encode("test");
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, data);
  return { ok: await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, sig, data), len: sig.byteLength };
}, jwk);
check(rt.ok && rt.len === 64, "Schlüssel lässt sich importieren, damit signieren und mit dem öffentlichen Teil prüfen");
// Neu erzeugen liefert neue Werte
await page.click("#b-pepper"); await page.click("#b-jwk"); await page.waitForTimeout(600);
const v2 = await page.evaluate(() => ({ p: document.getElementById("pepper").value, j: document.getElementById("jwk").value }));
check(v2.p !== v.p && v2.j !== v.j && v.p !== initial.p && v.j !== initial.j, "„Neu erzeugen“ liefert jedes Mal neue Werte");
check(/erzeugt/.test(v.mp) && /erzeugt/.test(v.mj), "Rückmeldung „✓ erzeugt“ erscheint");
check(v.ow <= 0, "kein waagrechtes Scrollen (390 px breit)");
// Kopieren-Knopf (Zwischenablage in Chromium nur mit Erlaubnis)
await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
await page.click('[data-copy="jwk"]'); await page.waitForTimeout(300);
const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => null));
if (clip === null) console.log("  – Kopieren-Knopf: Zwischenablage in dieser Testumgebung nicht lesbar (nicht geprüft)");
else check(clip === v2.j, "Kopieren-Knopf legt den Schlüssel in die Zwischenablage");
check(requests.length === 0, "die Seite sendet keine Netzwerk-Anfragen (Schlüssel entstehen nur im Browser)" + (requests.length ? ": " + requests.join(", ") : ""));
check(errors.length === 0, "keine Skript-Fehler" + (errors.length ? ": " + errors.join(" | ") : ""));
const SHOTS = process.env.SHOTS || ((process.env.TMPDIR || "/tmp") + "/stundennachweis-shots");
fs.mkdirSync(SHOTS, { recursive: true });
await page.screenshot({ path: SHOTS + "/setup-keygen.png" });
await browser.close();
console.log("\nSchlüssel-Generator: " + pass + " bestanden, " + fail + " fehlgeschlagen");
process.exit(fail ? 1 : 0);
