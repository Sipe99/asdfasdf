// Erzeugt (oder erneuert) den Zugang zum Entwickler-Modus (Seite /entwickler):
// ein neues zufälliges Passwort und dazu nur den Prüfwert (PBKDF2-SHA256, Salz) in src/dev/login.json.
// Das Passwort wird NUR auf der Konsole ausgegeben und nirgends gespeichert. Danach: node build.mjs und neu veröffentlichen.
// Aufruf: node tools/dev-login.mjs
import fs from "node:fs";
import path from "node:path";
import { pbkdf2Sync, randomBytes } from "node:crypto";
const root = path.resolve(import.meta.dirname, "..");
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";           // 32 Zeichen ohne I, O, 0, 1 (nicht verwechselbar) → 5 Bit je Zeichen
const ITER = 300000;
const b64u = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");   // genau wie im Browser (Bindestriche und Leerzeichen egal, Groß/Klein egal)
const raw = randomBytes(20);
let pass = ""; for (let i = 0; i < 20; i++) pass += ALPHABET[raw[i] & 31];  // 20 Zeichen = 100 Bit
const shown = pass.match(/.{4}/g).join("-");
const salt = randomBytes(16);
const hash = pbkdf2Sync(norm(shown), salt, ITER, 32, "sha256");
const out = { user: "entwickler", iter: ITER, salt: b64u(salt), hash: b64u(hash), created: new Date().toISOString().slice(0, 10) };
fs.mkdirSync(path.join(root, "src", "dev"), { recursive: true });
fs.writeFileSync(path.join(root, "src", "dev", "login.json"), JSON.stringify(out, null, 2) + "\n");
console.log("Benutzername: " + out.user);
console.log("Passwort:     " + shown);
console.log("(Nur der Prüfwert wurde in src/dev/login.json gespeichert – das Passwort nirgends.)");
