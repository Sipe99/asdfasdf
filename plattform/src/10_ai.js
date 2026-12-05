/* ---------------------------------------------------------------- KI „Einfüllen“ als PRO-Funktion auf dem Server
   Der Auswertungs-Code stammt unverändert aus dem bestehenden KI-Worker (vendor/ki-worker.js) und wird vom Build hier eingesetzt.
   Neu ist nur die Zugangsprüfung: nur angemeldete Nutzer mit PRO (serverseitig geprüft) und mit Tageslimit. */
const KI = (function () {
/*__KI_WORKER__*/
  return {
    providerOf: providerOf, askAi: askAi, buildSystemPrompt: buildSystemPrompt, sanitizeResult: sanitizeResult, friendlyError: friendlyError,
    cleanList: cleanList, str: str, isRealDate: isRealDate, viennaToday: viennaToday, WEEKDAYS: WEEKDAYS, MAX_TEXT: MAX_TEXT, chainFor: chainFor
  };
})();
function aiConfigured(c) { return KI.providerOf(c.env) !== "none"; }
async function hAi(c) {
  const u = await requireUser(c);
  await requirePro(c, u);                                     // harte Sperre: ohne PRO gibt es keine KI, egal was die App behauptet
  const provider = KI.providerOf(c.env);
  if (provider === "none") fail(503, "ai_not_configured", "Die KI ist auf diesem Server noch nicht eingerichtet (Binding „AI“ oder Secret OPENAI_API_KEY).");
  const b = await readJson(c.request, 100000);
  if (b.test === true) return json({ ok: true, test: true, provider, ready: true, model: KI.chainFor(provider, c.env)[0] });
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (!text) fail(400, "no_text", "Kein Text übermittelt.");
  if (text.length > KI.MAX_TEXT) fail(413, "too_long", "Der Text ist zu lang (höchstens " + KI.MAX_TEXT + " Zeichen). Bitte in Teilen auswerten.");
  const day = new Date().toISOString().slice(0, 10);
  const row = await first(c, "INSERT INTO ai_usage(user_id,day,count) VALUES(?,?,1) ON CONFLICT(user_id,day) DO UPDATE SET count=count+1 RETURNING count", u.id, day);
  if (Number(row.count) > c.cfg.aiDailyLimit) {
    await run(c, "UPDATE ai_usage SET count=count-1 WHERE user_id=? AND day=?", u.id, day);
    fail(429, "ai_limit", "Das Tageslimit für die KI ist erreicht (" + c.cfg.aiDailyLimit + " Auswertungen pro Tag). Morgen geht es weiter.");
  }
  const today = KI.isRealDate(b.today) ? b.today : KI.viennaToday();
  const ctxIn = b.context && typeof b.context === "object" ? b.context : {};
  const dh = {};
  if (ctxIn.defaultHours && typeof ctxIn.defaultHours === "object") KI.WEEKDAYS.forEach((w) => { const v = ctxIn.defaultHours[w]; if (typeof v === "string" && v.trim()) dh[w] = KI.str(v, 80); });
  const ctx = { sites: KI.cleanList(ctxIn.sites, 80, 60), categories: KI.cleanList(ctxIn.categories, 40, 40), colleagues: KI.cleanList(ctxIn.colleagues, 80, 60), defaultHours: dh };
  try {
    const r = await KI.askAi(c.env, provider, KI.buildSystemPrompt(today, ctx), text);
    const result = KI.sanitizeResult(r.parsed);
    return json({ ok: true, provider, model: r.model, entries: result.entries, warnings: result.warnings });
  } catch (err) {
    await run(c, "UPDATE ai_usage SET count=count-1 WHERE user_id=? AND day=? AND count>0", u.id, day);      // fehlgeschlagene Auswertung zählt nicht
    const f = KI.friendlyError(err);
    return json({ ok: false, error: f.code, message: f.error, details: f.details }, f.status);
  }
}
