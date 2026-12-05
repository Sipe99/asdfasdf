/**
 * Stundennachweis – KI Einfüllen – Cloudflare Worker (Version 3)
 * ---------------------------------------------------------------
 * Nimmt den gesprochenen oder getippten Text aus der App entgegen, lässt ihn von einer KI
 * in Arbeitszeit-Einträge (auch mehrere Tage, Kollegen, Pausen) umwandeln und liefert
 * strukturierte Daten zurück.
 *
 * Zwei Wege – der Worker wählt automatisch:
 *   GRATIS  Die KI von Cloudflare (Workers AI, Modell Gemma 4): Binding „AI" hinzufügen – kein Schlüssel, kein Guthaben.
 *           Cloudflare schenkt dafür täglich 10.000 „Neurons" (nach Rechnung grob 100 bis 300 Auswertungen pro Tag; ein Tag = ca. 30 Neurons, ein ganzer Monat auf einmal ca. 100).
 *   OPENAI  Kostenpflichtig, meist stärkeres Modell: Secret OPENAI_API_KEY. Der Schlüssel liegt NUR als Secret
 *           in Cloudflare – nie in der App, nie im Code.
 * Ist das Binding „AI" da, läuft die Gratis-KI (auch wenn zusätzlich ein OpenAI-Schlüssel gesetzt ist).
 * Mit der Variable KI_ANBIETER = openai (oder cloudflare) lässt sich der Weg fest vorgeben.
 *
 * Einrichtung (einmalig, ohne Kommandozeile möglich):
 *   EINFACH: In der App Menü → KI-Kopplung → „Einrichten / testen" öffnen. Der Assistent führt mit Direkt-Links durch alle
 *            Schritte. Der dort kopierte Code enthält schon deinen persönlichen Zugangscode (APP_ACCESS_CODE) und die
 *            erlaubte App-Adresse (DEFAULT_ORIGIN).
 *   VON HAND:
 *   1. Cloudflare-Dashboard → Workers & Pages → Create → „Start with Hello World!" → Deploy →
 *      „Edit code" → diesen kompletten Code einfügen → Deploy.
 *   2. GRATIS: Worker → Bindings → Add binding → „Workers AI" → Variablenname AI → Deploy.
 *      ODER OPENAI: Worker → Settings → Variables and Secrets → Add → Typ „Secret", Name OPENAI_API_KEY, Wert = dein Schlüssel (sk-…).
 *   3. Weitere Werte unter Settings → Variables and Secrets (alle optional):
 *        ACCESS_CODE      (Typ „Secret")   eigener Zugangscode (hat Vorrang vor APP_ACCESS_CODE unten); schützt vor fremder Nutzung und erlaubt auch die lokal geöffnete App-Datei
 *        ALLOWED_ORIGIN   (Typ „Text")     Adresse deiner App (mehrere mit Komma), Standard unten bei DEFAULT_ORIGIN
 *        KI_ANBIETER      (Typ „Text")     openai oder cloudflare: Weg fest vorgeben
 *        CF_MODEL         (Typ „Text")     Gratis-Modell festlegen (Standard siehe DEFAULT_CF_MODELS)
 *        OPENAI_MODEL     (Typ „Text")     OpenAI-Modell festlegen (Standard siehe DEFAULT_MODELS)
 *   4. Die Adresse des Workers (https://….workers.dev) in der App unter
 *      Menü → KI-Kopplung eintragen (und ggf. den Zugangscode) → „Verbindung testen".
 *
 * Hinweis: Die OpenAI-API wird getrennt von einem ChatGPT-Abo abgerechnet (platform.openai.com → Billing).
 */

var WORKER_VERSION = 3;
// Reihenfolge = Versuchsreihenfolge. Ist ein Modell abgeschaltet oder nicht verfügbar, wird automatisch das nächste probiert.
var DEFAULT_MODELS = ["gpt-6-luna", "gpt-6.1-terra", "gpt-4o-mini"];
// Gratis-Modelle von Cloudflare (Workers AI), die im kostenlosen Plan laufen. Reihenfolge = Versuchsreihenfolge.
var DEFAULT_CF_MODELS = ["@cf/google/gemma-4-26b-a4b-it", "@cf/zai-org/glm-4.7-flash", "@cf/nvidia/nemotron-3-120b-a12b", "@cf/meta/llama-3.3-70b-instruct-fp8-fast"];
var DEFAULT_ORIGIN = "https://sipe99.github.io";
// Zugangscode: Der Assistent in der App setzt hier beim Kopieren automatisch deinen persönlichen Code ein (leer = nur das Secret ACCESS_CODE gilt).
// Ein Secret ACCESS_CODE im Dashboard hat Vorrang.
var APP_ACCESS_CODE = "";
var MAX_TEXT = 12000;
var MAX_ENTRIES = 31;
var WEEKDAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
var workingModel = null;   // merkt sich im laufenden Worker das zuletzt funktionierende OpenAI-Modell
var workingCfModel = null; // … und das zuletzt funktionierende Gratis-Modell von Cloudflare

/* ---------------------------------------------------------------- Hilfsfunktionen */

function pad2(n) { return (n < 10 ? "0" : "") + n; }
function str(v, max) { return String(v == null ? "" : v).replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function cleanList(v, maxItems, maxLen) {
  if (!Array.isArray(v)) return [];
  var out = [], seen = {};
  v.forEach(function (x) {
    var s = str(x && typeof x === "object" && x.name != null ? x.name : x, maxLen);
    var k = s.toLowerCase();
    if (s && !seen[k]) { seen[k] = 1; out.push(s); }
  });
  return out.slice(0, maxItems);
}
function isRealDate(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return false;
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
function viennaToday() {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vienna", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
  catch (e) { return new Date().toISOString().slice(0, 10); }
}
function addDays(iso, n) {
  var p = iso.split("-");
  return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)).toISOString().slice(0, 10);
}
function weekdayOf(iso) {
  var p = iso.split("-");
  return WEEKDAYS[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()];
}
function normTime(v) {
  if (v == null) return "";
  var s = String(v).trim().toLowerCase().replace(/uhr/g, "").replace(/\s+/g, "");
  var m = /^(\d{1,2})[:.,h](\d{2})(?::\d{2})?$/.exec(s);
  if (!m) { m = /^(\d{1,2})$/.exec(s); if (m) m = [m[0], m[1], "00"]; }
  if (!m) return "";
  var h = +m[1], mi = +m[2];
  if (h > 24 || mi > 59 || (h === 24 && mi > 0)) return "";
  return pad2(h) + ":" + pad2(mi);
}
function safeEqual(a, b) {
  a = String(a); b = String(b);
  var diff = a.length ^ b.length, len = Math.max(a.length, b.length);
  for (var i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
function accessCodeOf(env) { return String((env && env.ACCESS_CODE) || APP_ACCESS_CODE || ""); }
function modelChain(env) {
  var list = [];
  var wish = str(env && env.OPENAI_MODEL, 80);
  if (wish) list.push(wish);
  if (workingModel && list.indexOf(workingModel) < 0) list.push(workingModel);
  DEFAULT_MODELS.forEach(function (m) { if (list.indexOf(m) < 0) list.push(m); });
  return list;
}
function cfModelChain(env) {
  var list = [];
  var wish = str(env && env.CF_MODEL, 100);
  if (wish) list.push(wish);
  if (workingCfModel && list.indexOf(workingCfModel) < 0) list.push(workingCfModel);
  DEFAULT_CF_MODELS.forEach(function (m) { if (list.indexOf(m) < 0) list.push(m); });
  return list;
}
// Welche KI beantwortet die Anfragen?
//   „cloudflare“ = Gratis-KI von Cloudflare (Binding „AI“) – hat Vorrang, sobald das Binding da ist
//   „openai“     = OpenAI (Secret OPENAI_API_KEY, kostenpflichtig)
//   „none“       = noch keine KI verbunden
// Mit der Variable KI_ANBIETER („openai“ oder „cloudflare“) lässt sich der Weg fest vorgeben.
function aiBound(env) { return !!(env && env.AI && typeof env.AI.run === "function"); }
function providerOf(env) {
  var want = str(env && env.KI_ANBIETER, 20).toLowerCase();
  var hasAi = aiBound(env), hasKey = !!(env && env.OPENAI_API_KEY);
  if (want === "openai") return hasKey ? "openai" : "none";
  if (want === "cloudflare") return hasAi ? "cloudflare" : "none";
  if (hasAi) return "cloudflare";
  if (hasKey) return "openai";
  return "none";
}
function chainFor(provider, env) { return provider === "cloudflare" ? cfModelChain(env) : modelChain(env); }

/* ---------------------------------------------------------------- CORS & Antworten */

function corsFor(request, env) {
  var allowed = String((env && env.ALLOWED_ORIGIN) || DEFAULT_ORIGIN).split(",").map(function (s) { return s.trim(); }).filter(Boolean);
  var origin = request.headers.get("Origin") || "";
  var allowAll = allowed.indexOf("*") >= 0;
  // Die lokal geöffnete App-Datei (file://) schickt die Herkunft „null“. Das ist nur erlaubt, wenn ein ACCESS_CODE gesetzt ist.
  var localOk = origin === "null" && !!accessCodeOf(env);
  var ok = allowAll || !origin || localOk || allowed.indexOf(origin) >= 0;
  var h = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Access-Code",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
  if (allowAll) h["Access-Control-Allow-Origin"] = "*";
  else if (origin && ok) h["Access-Control-Allow-Origin"] = origin;
  return { headers: h, ok: ok };
}
function json(obj, status, cors) {
  var h = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  Object.keys(cors.headers).forEach(function (k) { h[k] = cors.headers[k]; });
  return new Response(JSON.stringify(obj), { status: status, headers: h });
}

/* ---------------------------------------------------------------- Prompt */

function buildSystemPrompt(today, ctx) {
  var cal = [];
  for (var i = -21; i <= 7; i++) {
    var d = addDays(today, i);
    var tag = i === 0 ? " (heute)" : i === -1 ? " (gestern)" : i === -2 ? " (vorgestern)" : "";
    cal.push(d + " " + weekdayOf(d) + tag);
  }
  var lines = [];
  lines.push("Du bist der Auswertungsdienst einer Stundennachweis-App für Monteure und Handwerker in Österreich. Du wandelst gesprochene oder getippte deutsche Texte in Arbeitszeit-Einträge um. Der Text stammt oft aus der Spracherkennung: Satzzeichen fehlen, Wörter sind verhört, es wird Umgangssprache und österreichisches Deutsch gesprochen.");
  lines.push("");
  lines.push("HEUTE: " + weekdayOf(today) + ", " + today + ".");
  lines.push("KALENDER (Datum Wochentag):");
  lines.push(cal.join("\n"));
  lines.push("");
  lines.push("BEKANNTE DATEN DES NUTZERS (nur zum Abgleichen von Namen – nichts daraus erfinden):");
  lines.push("Baustellen: " + (ctx.sites.length ? ctx.sites.join(", ") : "(keine)"));
  lines.push("Kategorien: " + (ctx.categories.length ? ctx.categories.join(", ") : "(keine)"));
  lines.push("Kollegen: " + (ctx.colleagues.length ? ctx.colleagues.join(", ") : "(keine)"));
  var dh = WEEKDAYS.slice(1).concat(WEEKDAYS[0]).filter(function (w) { return ctx.defaultHours[w]; }).map(function (w) { return w + " " + ctx.defaultHours[w]; });
  if (dh.length) lines.push("Standardarbeitszeiten: " + dh.join("; "));
  lines.push("");
  lines.push("AUSGABE: Antworte ausschließlich mit EINEM JSON-Objekt (kein Markdown, kein Text davor oder danach) in genau diesem Aufbau:");
  lines.push('{"entries":[{"date":"YYYY-MM-DD","dateAssumed":false,"blocks":[{"start":"HH:MM","end":"HH:MM","site":"","category":""}],"site":"","category":"","note":"","colleagues":[],"breakMinutes":0,"breakAssumed":false,"uncertain":[],"questions":[]}],"warnings":[]}');
  lines.push("");
  lines.push("REGELN");
  lines.push("1. Ein Eintrag je Kalendertag; mehrere Tage im Text ergeben mehrere Einträge (höchstens " + MAX_ENTRIES + "), nach Datum aufsteigend. Bereiche wie „von Montag bis Mittwoch jeweils …“ in einzelne Tage auflösen; Samstag und Sonntag nur, wenn sie genannt sind. Wurde ein Tag nur in zwei Teilen beschrieben (z. B. vormittags/nachmittags), gehört alles in EINEN Eintrag.");
  lines.push("2. Datum: Benutze ausschließlich den Kalender oben. „heute“, „gestern“, „vorgestern“; ein Wochentag allein („Montag“) = der jüngste solche Tag bis einschließlich heute; „letzten Donnerstag“ / „letzte Woche Donnerstag“ = der Donnerstag der Vorwoche bzw. der letzte vor heute; „am 12.“ = der jüngste 12. bis heute; „12.11.“ usw. Ohne Datumsangabe gilt heute. Musstest du ein Datum erraten, setze dateAssumed=true und erkläre es in uncertain. Wähle kein Datum in der Zukunft, außer es wird ausdrücklich genannt.");
  lines.push("3. Zeiten im 24-Stunden-Format „HH:MM“. Arbeitstag-Logik: Beginn 4–11 → vormittags; Ende 1–10 → nachmittags (bis fünf = 17:00, ab eins = 13:00); „zwölf“ = 12:00. „halb acht“ = 07:30, „halb eins“ = 12:30, „Viertel nach sieben“ = 07:15, „Viertel vor fünf“ = 16:45, „dreiviertel fünf“ = 16:45, „sieben Uhr dreißig“ = 07:30, „Mittag“ = 12:00. Gib die genauen Minuten an, auch wenn sie nicht auf :00 oder :30 fallen (die App rundet selbst und markiert es).");
  lines.push("4. Pausen sind Lücken zwischen den Zeitblöcken. „Mittagspause zwölf bis halb eins“ → Block 1 endet 12:00, Block 2 beginnt 12:30, breakMinutes=30. Wird nur eine Dauer genannt („eine halbe Stunde Pause“), nicht aber die Lage, lege die Pause auf 12:00 (bei kurzen Tagen in die Mitte), setze breakAssumed=true und vermerke es in uncertain. Wird gar keine Pause erwähnt, erfinde keine: ein durchgehender Block und breakMinutes=0.");
  lines.push("5. blocks: je Arbeitsabschnitt ein Block (start < end, am selben Tag, ohne Überschneidung). Fehlen Zeiten ganz, ist blocks=[] und in questions steht eine kurze Rückfrage. „wie immer“, „normal“, „Standardzeiten“ → Standardarbeitszeiten dieses Wochentags von oben verwenden und in uncertain vermerken. Nur eine Stundenzahl ohne Uhrzeiten („acht Stunden gearbeitet“) → blocks=[] und Rückfrage nach Beginn und Ende. Urlaub, Krankenstand und Feiertag brauchen keine Zeiten (blocks=[]).");
  lines.push("6. site: Baustelle bzw. Ort des Tages. Passt er zu einer bekannten Baustelle (auch bei Schreib- oder Hörfehlern), gib exakt den Namen aus der Liste aus; sonst so, wie er genannt wurde. Wechselt die Baustelle innerhalb eines Tages, setze site je Block und lass site des Eintrags leer. Wird keine Baustelle genannt, bleibt site leer.");
  lines.push("7. category: die passende Kategorie aus der Liste (z. B. „montiert“ → Montage, „Urlaub“, „krank“ → Krankenstand, „Feiertag“), nur wenn sie eindeutig passt, sonst leer. Erfinde keine neuen Kategorien. Wechselt die Kategorie innerhalb des Tages (z. B. Anfahrt, dann Montage), setze category je Block.");
  lines.push("8. note: kurze, sachliche Beschreibung der Tätigkeit auf Deutsch („Lüftungsmodule montiert“), ohne Zeiten, Ort oder Namen zu wiederholen. Nichts dazuerfinden; leer, wenn nichts beschrieben wurde.");
  lines.push("9. colleagues: Namen der Kollegen, die laut Text mit dabei waren („mit Manfred und Kevin“, „zusammen mit …“, „Team: …“). Der Sprecher selbst („ich“, „wir“) ist kein Name. Passt ein Name zu einem Namen der Kollegenliste (Vorname, Kurzform, Hörfehler wie „Kewin“ statt „Kevin“), gib ihn EXAKT wie in der Liste aus. Unbekannte Personennamen gibst du unverändert so aus, wie sie genannt wurden. Nur Personen, keine Firmen. Nennt der Text die Kollegen einmal für mehrere Tage („Montag bis Mittwoch mit Manfred“), gelten sie für alle diese Tage.");
  lines.push("10. uncertain: kurze deutsche Hinweise auf alles, was du angenommen oder nicht sicher verstanden hast. questions: nur echte Rückfragen, wenn eine wichtige Angabe fehlt (z. B. das Arbeitsende). Beides leer lassen, wenn alles eindeutig ist.");
  lines.push("11. Erfinde nichts. Was nicht gesagt wurde, bleibt leer oder wird erfragt. Ist der Text kein Arbeitszeit-Bericht, gib entries=[] zurück und erkläre es kurz in warnings.");
  lines.push("");
  lines.push("BEISPIEL 1 (angenommen, heute ist Donnerstag, 2026-12-03)");
  lines.push('Eingabe: Montag mit Manfred und Kevin in Stockerau, Lüftungsmodule montiert, ab sieben, Mittagspause zwölf bis halb eins, bis fünf');
  lines.push('Ausgabe: {"entries":[{"date":"2026-11-30","dateAssumed":false,"blocks":[{"start":"07:00","end":"12:00"},{"start":"12:30","end":"17:00"}],"site":"Stockerau","category":"Montage","note":"Lüftungsmodule montiert","colleagues":["Manfred","Kevin"],"breakMinutes":30,"breakAssumed":false,"uncertain":[],"questions":[]}],"warnings":[]}');
  lines.push("");
  lines.push("BEISPIEL 2 (gleiches Datum)");
  lines.push('Eingabe: Dienstag und Mittwoch jeweils sieben bis halb vier mit Hubert in Haag Rohre verlegt, Donnerstag Urlaub');
  lines.push('Ausgabe: {"entries":[{"date":"2026-12-01","dateAssumed":false,"blocks":[{"start":"07:00","end":"15:30"}],"site":"Haag","category":"Montage","note":"Rohre verlegt","colleagues":["Hubert"],"breakMinutes":0,"breakAssumed":false,"uncertain":[],"questions":[]},{"date":"2026-12-02","dateAssumed":false,"blocks":[{"start":"07:00","end":"15:30"}],"site":"Haag","category":"Montage","note":"Rohre verlegt","colleagues":["Hubert"],"breakMinutes":0,"breakAssumed":false,"uncertain":[],"questions":[]},{"date":"2026-12-03","dateAssumed":false,"blocks":[],"site":"","category":"Urlaub","note":"","colleagues":[],"breakMinutes":0,"breakAssumed":false,"uncertain":[],"questions":[]}],"warnings":[]}');
  return lines.join("\n");
}

/* ---------------------------------------------------------------- Ergebnis prüfen */

function sanitizeEntry(e) {
  if (!e || typeof e !== "object") return null;
  var blocks = [], dropped = 0;
  (Array.isArray(e.blocks) ? e.blocks : []).forEach(function (b) {
    if (!b || typeof b !== "object") { dropped++; return; }
    var s = normTime(b.start), t = normTime(b.end);
    if (!s || !t) { dropped++; return; }
    var o = { start: s, end: t };
    var site = str(b.site, 60), cat = str(b.category, 60);
    if (site) o.site = site;
    if (cat) o.category = cat;
    blocks.push(o);
  });
  var br = Number(e.breakMinutes);
  var uncertain = cleanList(e.uncertain, 6, 220);
  if (dropped) uncertain.push("Ein Zeitblock war unlesbar und wurde ignoriert.");
  return {
    date: isRealDate(e.date) ? e.date : "",
    dateAssumed: e.dateAssumed === true,
    blocks: blocks.slice(0, 12),
    site: str(e.site, 60),
    category: str(e.category, 60),
    note: str(e.note, 600),
    colleagues: cleanList(e.colleagues, 12, 60),
    breakMinutes: isFinite(br) && br > 0 ? Math.min(480, Math.round(br)) : 0,
    breakAssumed: e.breakAssumed === true,
    uncertain: uncertain,
    questions: cleanList(e.questions, 4, 220)
  };
}
function sanitizeResult(parsed) {
  var list = [], warnings = [];
  if (parsed && Array.isArray(parsed.entries)) list = parsed.entries;
  else if (Array.isArray(parsed)) list = parsed;
  else if (parsed && typeof parsed === "object" && (parsed.date || parsed.blocks)) list = [parsed];
  if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.warnings)) warnings = cleanList(parsed.warnings, 6, 240);
  var entries = list.slice(0, 100).map(sanitizeEntry).filter(Boolean);
  if (entries.length > MAX_ENTRIES) { entries = entries.slice(0, MAX_ENTRIES); warnings.push("Es wurden nur die ersten " + MAX_ENTRIES + " Tage ausgewertet."); }
  return { entries: entries, warnings: warnings };
}
function extractJson(content) {
  if (typeof content !== "string") return null;
  var s = content.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();          // „Denk“-Abschnitte mancher Modelle entfernen
  try { return JSON.parse(s); } catch (e) { /* weiter */ }
  s = s.replace(/^```[a-zA-Z]*\s*/, "").replace(/\s*```$/, "");              // Markdown-Zaun um das JSON entfernen
  try { return JSON.parse(s); } catch (e1) { /* weiter */ }
  var b = s.lastIndexOf("}"), a = s.indexOf("{"), tries = 0;                 // JSON mitten im Text suchen (auch nach einleitendem Text mit Klammern)
  while (a >= 0 && b > a && tries < 20) {
    try { return JSON.parse(s.slice(a, b + 1)); } catch (e2) { /* nächste Klammer probieren */ }
    a = s.indexOf("{", a + 1); tries++;
  }
  return null;
}

/* ---------------------------------------------------------------- OpenAI */

function apiError(status, body, rawText) {
  var e = (body && body.error) || {};
  var err = new Error(e.message || rawText || ("OpenAI-Fehler " + status));
  err.status = status;
  err.code = e.code || "";
  err.type = e.type || "";
  err.param = e.param || "";
  return err;
}
function isModelProblem(err) {
  if (err.status === 404) return true;
  if (/model_not_found|model_deprecated|model_not_available|model_decommissioned/i.test(err.code || "")) return true;
  var msg = String(err.message || "");
  if (err.status === 403 && /model/i.test(msg)) return true;
  return /does not exist|has been deprecated|no longer available|decommissioned|not have access to (the )?model/i.test(msg);
}
async function callOpenAI(env, body) {
  var res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Authorization": "Bearer " + env.OPENAI_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  var raw = await res.text();
  var data = null;
  try { data = JSON.parse(raw); } catch (e) { data = null; }
  if (!res.ok) throw apiError(res.status, data, raw.slice(0, 300));
  return data;
}
// Probiert die Modelle der Reihe nach. Nicht unterstützte Zusatz-Parameter (z. B. reasoning_effort bei älteren Modellen)
// werden automatisch weggelassen, damit derselbe Worker mit alten und neuen Modellen funktioniert.
async function askModel(env, system, userText) {
  var models = modelChain(env);
  var lastModelErr = null;
  for (var mi = 0; mi < models.length; mi++) {
    var model = models[mi];
    var optional = { response_format: { type: "json_object" } };
    var effort = str(env.OPENAI_REASONING_EFFORT, 20) || "low";
    if (effort !== "off") optional.reasoning_effort = effort;
    var tokenParam = "max_completion_tokens";
    var parseTries = 0;
    for (var attempt = 0; attempt < 7; attempt++) {
      var body = { model: model, messages: [{ role: "system", content: system }, { role: "user", content: userText }] };
      body[tokenParam] = 6000;
      Object.keys(optional).forEach(function (k) { body[k] = optional[k]; });
      var data;
      try {
        data = await callOpenAI(env, body);
      } catch (err) {
        if (isModelProblem(err)) { lastModelErr = err; break; }            // nächstes Modell
        var p = err.param || "";
        if (err.status === 400 && p === "max_completion_tokens" && tokenParam === "max_completion_tokens") { tokenParam = "max_tokens"; continue; }
        if (err.status === 400 && p && optional[p] !== undefined) { delete optional[p]; continue; }
        if (err.status === 400) {
          var hit = Object.keys(optional).filter(function (k) { return String(err.message).indexOf(k) >= 0; })[0];
          if (hit) { delete optional[hit]; continue; }
        }
        throw err;
      }
      var choice = data && data.choices && data.choices[0];
      var content = choice && choice.message && choice.message.content;
      var parsed = extractJson(content);
      if (parsed) { workingModel = model; return { parsed: parsed, model: (data && data.model) || model }; }
      if (choice && choice.finish_reason === "length") { var tl = new Error("Antwort wurde abgeschnitten"); tl.code = "truncated"; throw tl; }
      parseTries++;
      if (parseTries >= 2) { var bad = new Error("Antwort war kein gültiges JSON"); bad.code = "bad_json"; throw bad; }
    }
  }
  throw lastModelErr || new Error("Kein Modell verfügbar");
}
/* ---------------------------------------------------------------- Gratis-KI von Cloudflare (Workers AI) */

// Fehler der Workers-AI-Anbindung kommen als Text mit vierstelligem Code, z. B. „3036: You have used up your daily free allocation …“.
function cfCode(err) {
  var m = /(?:^|[^0-9])(\d{4})\s*:/.exec(String((err && err.message) || ""));
  return m ? +m[1] : 0;
}
function cfKind(err) {
  var msg = String((err && err.message) || err || "");
  var code = cfCode(err);
  if (code === 3036 || /daily free allocation|used up your daily/i.test(msg)) return "limit";            // Tageslimit (10.000 Neurons) erreicht
  if (code === 3040 || /capacity temporarily exceeded/i.test(msg)) return "busy";                        // Cloudflare gerade ausgelastet
  if (code === 5035 || /requires a workers paid plan/i.test(msg)) return "paid_model";                   // Modell nur im bezahlten Plan
  if ([5007, 3042, 5028, 5018, 3041].indexOf(code) >= 0 || /no such model|model name is invalid|was deprecated|not allowed to access this model/i.test(msg)) return "model";
  if (code === 3006 || /request too large/i.test(msg)) return "too_large";
  if (code === 3007 || code === 3008 || /timeout|timed out|aborted/i.test(msg)) return "timeout";
  if (code === 3023 || /account blocked/i.test(msg)) return "blocked";
  if (code === 5006 || /bad input|invalid input|additional propert|unexpected (property|field)|required propert/i.test(msg)) return "input";
  return "other";
}
// Die Antwort kann je nach Modell im OpenAI-Format (choices[0].message.content) oder als „response“ kommen.
function cfText(res) {
  if (typeof res === "string") return { text: res, finish: "" };
  if (!res || typeof res !== "object") return { text: "", finish: "" };
  var ch = res.choices && res.choices[0];
  if (ch) {
    var c = (ch.message || {}).content;
    if (Array.isArray(c)) c = c.map(function (p) { return typeof p === "string" ? p : (p && (p.text || p.content)) || ""; }).join("");
    if (c && typeof c === "object") c = JSON.stringify(c);
    return { text: typeof c === "string" ? c : "", finish: String(ch.finish_reason || "") };
  }
  var r = res.response !== undefined ? res.response : (res.result && res.result.response !== undefined ? res.result.response : res.output_text);
  if (r && typeof r === "object") return { text: JSON.stringify(r), finish: "" };
  return { text: typeof r === "string" ? r : "", finish: "" };
}
// Probiert die Gratis-Modelle der Reihe nach. Nicht unterstützte Zusatz-Parameter werden automatisch weggelassen.
async function askCloudflare(env, system, userText) {
  var models = cfModelChain(env);
  var lastErr = null;
  for (var mi = 0; mi < models.length; mi++) {
    var model = models[mi];
    var optional = { chat_template_kwargs: { enable_thinking: false } };   // kein langes „Nachdenken“ – spart das Gratis-Kontingent
    var tokenParam = "max_completion_tokens";
    var parseTries = 0, strict = false;
    for (var attempt = 0; attempt < 6; attempt++) {
      var input = {
        messages: [{ role: "system", content: system }, { role: "user", content: userText + (strict ? "\n\n(Antworte ausschließlich mit dem JSON-Objekt, ohne Erklärung und ohne Markdown.)" : "") }],
        temperature: 0.1
      };
      input[tokenParam] = 6000;
      Object.keys(optional).forEach(function (k) { input[k] = optional[k]; });
      var res;
      try {
        res = await env.AI.run(model, input);
      } catch (err) {
        if (!err || typeof err !== "object") err = new Error(String(err));   // auch Text-Fehler sicher behandeln (Module laufen im Strict-Mode)
        var kind = cfKind(err);
        err.provider = "cloudflare"; err.cfKind = kind;
        if (kind === "paid_model" || kind === "model") { lastErr = err; break; }   // nächstes Modell
        if (kind === "input") {
          var emsg = String(err.message || "");
          var hit = Object.keys(optional).filter(function (k) { return emsg.indexOf(k) >= 0; })[0];
          if (hit) { delete optional[hit]; continue; }
          if (tokenParam === "max_completion_tokens") { tokenParam = "max_tokens"; continue; }
          if (Object.keys(optional).length) { optional = {}; continue; }
        }
        throw err;
      }
      var t = cfText(res);
      var parsed = extractJson(t.text);
      if (parsed) { workingCfModel = model; return { parsed: parsed, model: model }; }
      if (t.finish === "length") { var tl = new Error("Antwort wurde abgeschnitten"); tl.code = "truncated"; throw tl; }
      parseTries++;
      if (parseTries >= 2) { var bad = new Error("Antwort war kein gültiges JSON"); bad.code = "bad_json"; throw bad; }
      strict = true;
    }
  }
  throw lastErr || Object.assign(new Error("Kein Modell verfügbar"), { provider: "cloudflare", cfKind: "model" });
}
function askAi(env, provider, system, userText) {
  return provider === "cloudflare" ? askCloudflare(env, system, userText) : askModel(env, system, userText);
}
function friendlyCfError(err) {
  var k = err.cfKind || cfKind(err);
  var d = String((err && err.message) || "").slice(0, 200);
  if (k === "limit") return { status: 502, code: "cf_limit", error: "Das Gratis-Kontingent von Cloudflare ist für heute aufgebraucht (10.000 „Neurons“ pro Tag). Morgen geht es automatisch weiter – oder du wechselst in der App unter Menü → KI-Kopplung auf OpenAI." };
  if (k === "busy") return { status: 502, code: "cf_busy", error: "Die Cloudflare-KI ist gerade ausgelastet. Bitte in einer Minute noch einmal versuchen." };
  if (k === "timeout") return { status: 502, code: "cf_busy", error: "Die Cloudflare-KI hat zu lange gebraucht. Bitte noch einmal versuchen (ggf. mit kürzerem Text)." };
  if (k === "too_large") return { status: 502, code: "truncated", error: "Die Eingabe war zu umfangreich für eine Auswertung. Bitte in kleineren Teilen (z. B. wochenweise) auswerten." };
  if (k === "blocked") return { status: 502, code: "cf_blocked", error: "Cloudflare hat die KI für dein Konto gesperrt. Bitte dein Cloudflare-Konto prüfen oder in der App auf OpenAI wechseln.", details: d };
  if (k === "paid_model") return { status: 502, code: "cf_model", error: "Die Gratis-Modelle sind bei Cloudflare gerade nicht freigeschaltet (sie verlangen den bezahlten Workers-Plan). Bitte später noch einmal versuchen oder in der App auf OpenAI wechseln.", details: d };
  if (k === "model") return { status: 502, code: "cf_model", error: "Kein passendes Gratis-Modell erreichbar. Trage im Worker die Variable CF_MODEL mit einem aktuellen Modell aus dem Cloudflare-Katalog ein (Workers AI → Models).", details: d };
  return { status: 502, code: "cf_unavailable", error: "Die Cloudflare-KI ist gerade nicht erreichbar. Bitte später noch einmal versuchen.", details: d };
}

function friendlyError(err) {
  var msg = String((err && err.message) || err || "");
  var st = err && err.status;
  if (err && err.code === "truncated") return { status: 502, code: "truncated", error: "Die Eingabe war zu umfangreich für eine Auswertung. Bitte in kleineren Teilen (z. B. wochenweise) auswerten." };
  if (err && err.code === "bad_json") return { status: 502, code: "bad_json", error: "Die KI hat eine unlesbare Antwort geliefert. Bitte noch einmal auswerten." };
  if (err && err.provider === "cloudflare") return friendlyCfError(err);
  if (st === 401) return { status: 502, code: "openai_auth", error: "OpenAI hat den API-Schlüssel abgelehnt. Prüfe im Worker das Secret OPENAI_API_KEY (Einstellungen → Variables and Secrets)." };
  if (st === 429 && /quota|billing|credit|insufficient/i.test(msg + " " + (err.code || ""))) return { status: 502, code: "openai_quota", error: "Bei OpenAI ist kein Guthaben (mehr) für die API vorhanden. Unter platform.openai.com → Billing Guthaben aufladen. Ein ChatGPT-Abo ist davon getrennt." };
  if (st === 429) return { status: 502, code: "openai_rate", error: "OpenAI ist gerade ausgelastet (Anfragelimit). Bitte in einer Minute erneut versuchen." };
  if (st === 404 || (err && isModelProblem(err))) return { status: 502, code: "openai_model", error: "Kein passendes OpenAI-Modell verfügbar. Trage im Worker die Variable OPENAI_MODEL mit einem aktuellen Modellnamen ein (siehe platform.openai.com/docs/models).", details: msg.slice(0, 200) };
  if (st >= 500) return { status: 502, code: "openai_unavailable", error: "OpenAI ist gerade nicht erreichbar. Bitte später noch einmal versuchen." };
  if (st === 400) return { status: 502, code: "openai_rejected", error: "OpenAI hat die Anfrage abgelehnt: " + msg.slice(0, 200) };
  return { status: 500, code: "server", error: "Serverfehler im KI-Dienst.", details: msg.slice(0, 200) };
}

/* ---------------------------------------------------------------- Einstieg */

export default {
  async fetch(request, env) {
    env = env || {};
    var cors = corsFor(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors.headers });
    if (!cors.ok) return json({ error: "Diese Webadresse darf den KI-Dienst nicht nutzen. Prüfe die Variable ALLOWED_ORIGIN im Worker.", code: "origin" }, 403, cors);

    var provider = providerOf(env);
    var status = {
      ok: true, service: "stundennachweis-ki", version: WORKER_VERSION,
      provider: provider,                       // „cloudflare“ (Gratis-KI), „openai“ oder „none“
      ready: provider !== "none",
      aiBound: aiBound(env),                    // Binding „AI“ vorhanden?
      openaiKey: !!env.OPENAI_API_KEY,          // Secret OPENAI_API_KEY vorhanden? (nie der Schlüssel selbst)
      keyConfigured: provider !== "none",       // für ältere App-Versionen: „irgendeine KI ist verbunden“
      accessCodeRequired: !!accessCodeOf(env),
      model: provider === "none" ? "" : chainFor(provider, env)[0]
    };
    if (request.method === "GET") return json(status, 200, cors);
    if (request.method !== "POST") return json({ error: "Methode nicht erlaubt", code: "method" }, 405, cors);

    var needCode = accessCodeOf(env);
    if (needCode && !safeEqual(request.headers.get("X-Access-Code") || "", needCode)) {
      return json({ error: "Der Zugangscode fehlt oder ist falsch. Trage ihn in der App unter Menü → KI-Kopplung ein.", code: "access_code" }, 401, cors);
    }
    if (Number(request.headers.get("Content-Length") || 0) > 100000) return json({ error: "Anfrage zu groß.", code: "too_large" }, 413, cors);

    var body;
    try { body = await request.json(); } catch (e) { return json({ error: "Ungültige Anfrage (kein JSON).", code: "bad_request" }, 400, cors); }
    if (!body || typeof body !== "object") body = {};
    if (body.test === true) return json(Object.assign({ test: true }, status), 200, cors);

    var text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text) return json({ error: "Kein Text übermittelt.", code: "no_text" }, 400, cors);
    if (text.length > MAX_TEXT) return json({ error: "Der Text ist zu lang (höchstens " + MAX_TEXT + " Zeichen). Bitte in Teilen auswerten.", code: "too_long" }, 413, cors);
    if (provider === "none") {
      if (str(env.KI_ANBIETER, 20).toLowerCase() === "openai") return json({ error: "Der Worker ist noch nicht fertig eingerichtet: Das Secret OPENAI_API_KEY fehlt.", code: "no_key" }, 500, cors);
      return json({ error: "Im Worker ist noch keine KI eingeschaltet. Füge das Binding „AI“ (Workers AI, gratis) hinzu – oder das Secret OPENAI_API_KEY (OpenAI).", code: "no_ai" }, 500, cors);
    }

    var today = isRealDate(body.today) ? body.today : viennaToday();
    var c = body.context && typeof body.context === "object" ? body.context : {};
    var dh = {};
    if (c.defaultHours && typeof c.defaultHours === "object") {
      WEEKDAYS.forEach(function (w) { var v = c.defaultHours[w]; if (typeof v === "string" && v.trim()) dh[w] = str(v, 80); });
    }
    var ctx = {
      sites: cleanList(c.sites, 80, 60),
      categories: cleanList(c.categories, 40, 40),
      colleagues: cleanList(c.colleagues, 80, 60),
      defaultHours: dh
    };

    try {
      var r = await askAi(env, provider, buildSystemPrompt(today, ctx), text);
      var result = sanitizeResult(r.parsed);
      return json({ version: WORKER_VERSION, provider: provider, model: r.model, entries: result.entries, warnings: result.warnings }, 200, cors);
    } catch (err) {
      var f = friendlyError(err);
      return json({ error: f.error, code: f.code, details: f.details }, f.status, cors);
    }
  }
};
