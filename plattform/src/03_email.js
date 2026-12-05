/* ---------------------------------------------------------------- E-Mail (Resend; im Test „log“-Modus ohne echten Versand) */
function appLink(c, query) {
  let base = c.cfg.appOrigin;
  if (!base) {
    if (c.cfg.isProduction) fail(503, "not_configured", "Der Server ist noch nicht fertig eingerichtet (APP_ORIGIN fehlt).");
    base = c.url.origin;                      // nur außerhalb der Produktion: nie die Host-Angabe der Anfrage für Links verwenden
  }
  return base + "/" + (query ? "?" + query : "");
}
function mailLayout(title, intro, buttonText, link, outro) {
  const text = title + "\n\n" + intro + "\n\n" + (link ? link + "\n\n" : "") + outro + "\n\nStundennachweis";
  const html = '<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#1b2430">' +
    '<h2 style="margin:0 0 12px;font-size:20px">' + esc(title) + "</h2>" +
    '<p style="line-height:1.5;margin:0 0 18px">' + esc(intro).replace(/\n/g, "<br>") + "</p>" +
    (link ? '<p style="margin:0 0 18px"><a href="' + esc(link) + '" style="background:#2563eb;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;display:inline-block;font-weight:600">' + esc(buttonText) + "</a></p>" +
      '<p style="font-size:12px;color:#5b6675;word-break:break-all;margin:0 0 18px">Falls der Knopf nicht geht, kopiere diesen Link in den Browser:<br>' + esc(link) + "</p>" : "") +
    '<p style="line-height:1.5;color:#5b6675;font-size:13px;margin:0">' + esc(outro).replace(/\n/g, "<br>") + "</p>" +
    '<p style="color:#8a94a3;font-size:12px;margin:18px 0 0">Stundennachweis</p></div>';
  return { text, html };
}
const MAIL = {
  verify(c, name, token) {
    const link = appLink(c, "verify=" + encodeURIComponent(token));
    const m = mailLayout("Bitte bestätige deine E-Mail-Adresse",
      (name ? "Hallo " + name + ",\n\n" : "Hallo,\n\n") + "mit der Bestätigung wird dein Konto aktiv und deine 7-tägige PRO-Testphase beginnt.", "E-Mail bestätigen", link,
      "Der Link ist 24 Stunden gültig. Wenn du dich nicht registriert hast, kannst du diese Nachricht einfach ignorieren.");
    return { subject: "Bitte bestätige deine E-Mail-Adresse – Stundennachweis", text: m.text, html: m.html };
  },
  reset(c, name, token) {
    const link = appLink(c, "reset=" + encodeURIComponent(token));
    const m = mailLayout("Neues Passwort festlegen", (name ? "Hallo " + name + ",\n\n" : "Hallo,\n\n") + "für dein Konto wurde ein neues Passwort angefordert.", "Passwort ändern", link,
      "Der Link ist 1 Stunde gültig und funktioniert nur einmal. Wenn du das nicht warst, ignoriere diese Nachricht – dein Passwort bleibt unverändert.");
    return { subject: "Passwort zurücksetzen – Stundennachweis", text: m.text, html: m.html };
  },
  exists(c, name) {
    const link = appLink(c, "");
    const m = mailLayout("Du hast bereits ein Konto", (name ? "Hallo " + name + ",\n\n" : "Hallo,\n\n") + "mit dieser E-Mail-Adresse wurde gerade eine Registrierung versucht, aber es gibt schon ein Konto. Melde dich einfach an oder setze – falls nötig – dein Passwort zurück.", "Zur Anmeldung", link,
      "Wenn du das nicht warst, kannst du diese Nachricht ignorieren.");
    return { subject: "Du hast bereits ein Konto – Stundennachweis", text: m.text, html: m.html };
  },
  passwordChanged(c, name) {
    const m = mailLayout("Dein Passwort wurde geändert", (name ? "Hallo " + name + ",\n\n" : "Hallo,\n\n") + "das Passwort deines Kontos wurde gerade geändert. Alle anderen Geräte wurden abgemeldet.", "", "",
      "Wenn du das nicht warst, setze dein Passwort sofort über „Passwort vergessen“ zurück.");
    return { subject: "Dein Passwort wurde geändert – Stundennachweis", text: m.text, html: m.html };
  },
  deleted(c, name) {
    const m = mailLayout("Dein Konto wurde gelöscht", (name ? "Hallo " + name + ",\n\n" : "Hallo,\n\n") + "dein Konto und alle dazu gespeicherten Daten wurden gelöscht. Ein laufendes PayPal-Abo wurde beendet.", "", "",
      "Deine Arbeitszeitdaten lagen nie bei uns, sondern nur auf deinen Geräten bzw. in deinem eigenen Dropbox-/Google-Konto.");
    return { subject: "Dein Konto wurde gelöscht – Stundennachweis", text: m.text, html: m.html };
  }
};
async function sendEmail(c, kind, to, mail) {
  const mode = c.cfg.emailMode;
  if (mode === "resend") {
    if (!c.env.RESEND_API_KEY || !c.env.EMAIL_FROM) fail(503, "email_not_configured", "Der E-Mail-Versand ist nicht eingerichtet (RESEND_API_KEY / EMAIL_FROM).");
    let res;
    try {
      res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: "Bearer " + c.env.RESEND_API_KEY, "content-type": "application/json" },
        body: JSON.stringify({ from: c.env.EMAIL_FROM, to: [to], subject: mail.subject, text: mail.text, html: mail.html })
      });
    } catch (e) { res = null; }
    if (!res || !res.ok) {
      await audit(c, "system", "email.failed", { detail: { kind, status: res ? res.status : "netzwerk" } });
      fail(502, "email_failed", "Die E-Mail konnte nicht gesendet werden. Bitte später erneut versuchen.");
    }
    return true;
  }
  if (mode === "log") {
    if (c.cfg.isProduction) fail(503, "email_not_configured", "In der Produktion muss der E-Mail-Versand eingerichtet sein (EMAIL_MODE=resend).");
    await run(c, "INSERT INTO email_outbox(id,created_at,kind,to_email,subject,body,status) VALUES(?,?,?,?,?,?,?)", randHex(8), Date.now(), kind, to, mail.subject, mail.text, "logged");
    return true;
  }
  fail(503, "email_not_configured", "Unbekannter E-Mail-Modus.");
}
