// Erzeugt (oder erneuert) den Zugang zum Entwickler-Modus (Seite /entwickler) und schreibt nur den Prüfwert
// (PBKDF2-SHA256 mit Salz) nach src/dev/login.json. Danach: node build.mjs und neu veröffentlichen.
//
// Aufruf:  node tools/dev-login.mjs
//            Standard: neues zufälliges Passwort (100 Bit), Benutzername „entwickler“. Das Passwort wird NUR auf der Konsole ausgegeben.
//          node tools/dev-login.mjs --benutzer user --passwort user
//            Bewusst EINFACHER Zugang, nur zum Testen (Manuels Wunsch vom 5. 12. 2026). Benutzername: 3–32 Zeichen aus a–z, 0–9, Punkt, Bindestrich, Unterstrich.
//
// Die Seite /entwickler ist nur ein Sichtschutz und gibt es nur in der Testumgebung (in der Produktion 404): Nie etwas Geheimes hineinlegen,
// nie eine echte Berechtigung an diesen Zugang hängen. Der echte Schutz sind die Admin-Konten mit Zwei-Faktor-Anmeldung.
import fs from "node:fs";
import path from "node:path";
import { pbkdf2Sync, randomBytes } from "node:crypto";
const root = path.resolve(import.meta.dirname, "..");
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";           // 32 Zeichen ohne I, O, 0, 1 (nicht verwechselbar) → 5 Bit je Zeichen
const ITER = 300000;
const b64u = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");   // genau wie im Browser (Bindestriche und Leerzeichen egal, Groß/Klein egal)
const fail = (msg) => { console.error("Fehler: " + msg); process.exit(1); };

const argv = process.argv.slice(2);
const KNOWN = ["--benutzer", "--passwort"];
for (let i = 0; i < argv.length; i++) {
  if (KNOWN.includes(argv[i])) { if (argv[i + 1] === undefined || argv[i + 1].startsWith("--")) fail(argv[i] + " braucht einen Wert."); i++; }
  else fail("Unbekannte Angabe „" + argv[i] + "“. Erlaubt: --benutzer NAME --passwort TEXT (beides zusammen) oder keine Angabe.");
}
const opt = (name) => { const i = argv.indexOf("--" + name); return i >= 0 ? argv[i + 1] : undefined; };
const wantUser = opt("benutzer"), wantPass = opt("passwort");
if (wantUser !== undefined && wantPass === undefined) fail("--benutzer gilt nur zusammen mit --passwort.");

let user = "entwickler", shown, simple = false;
if (wantPass !== undefined) {
  simple = true;
  user = wantUser === undefined ? "entwickler" : wantUser;
  if (!/^[a-z0-9._-]{3,32}$/.test(user)) fail("Der Benutzername muss 3–32 Zeichen lang sein und darf nur a–z, 0–9, Punkt, Bindestrich und Unterstrich enthalten.");
  if (norm(wantPass).length < 3) fail("Das Passwort muss mindestens 3 Buchstaben oder Ziffern enthalten (Bindestriche und Leerzeichen zählen nicht).");
  shown = wantPass;
} else {
  const raw = randomBytes(20);
  let pass = ""; for (let i = 0; i < 20; i++) pass += ALPHABET[raw[i] & 31];  // 20 Zeichen = 100 Bit
  shown = pass.match(/.{4}/g).join("-");
}
const salt = randomBytes(16);
const hash = pbkdf2Sync(norm(shown), salt, ITER, 32, "sha256");
const out = { user, iter: ITER, salt: b64u(salt), hash: b64u(hash), created: new Date().toISOString().slice(0, 10) };
fs.mkdirSync(path.join(root, "src", "dev"), { recursive: true });
fs.writeFileSync(path.join(root, "src", "dev", "login.json"), JSON.stringify(out, null, 2) + "\n");
console.log("Benutzername: " + out.user);
console.log("Passwort:     " + shown);
if (simple && norm(shown).length < 12) console.log("ACHTUNG: einfacher Zugang. Er hält nur neugierige Besucher ab; die Seite zeigt nichts Geheimes, und an diesen Zugang darf nie eine echte Berechtigung hängen.");
console.log("(Nur der Prüfwert wurde in src/dev/login.json gespeichert – das Passwort nirgends.)");
