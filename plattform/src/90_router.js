/* ---------------------------------------------------------------- Verteilung der Anfragen, Sicherheits-Header, statische Dateien */
const ADMIN_HTML = "__ADMIN_HTML__";
const DEV_HTML = "__DEV_HTML__";                          // Entwickler-Seite (/entwickler) – nur außerhalb der Produktion
const ROUTES = {
  "GET /api/health": hHealth,
  "GET /api/config": hConfig,
  "POST /api/auth/register": hRegister,
  "POST /api/auth/resend": hResend,
  "POST /api/auth/verify": hVerify,
  "POST /api/auth/login": hLogin,
  "POST /api/auth/logout": hLogout,
  "POST /api/auth/forgot": hForgot,
  "POST /api/auth/reset": hReset,
  "POST /api/auth/mfa": hMfa,
  "GET /api/me": hMe,
  "POST /api/me/update": hMeUpdate,
  "POST /api/me/password": hMePassword,
  "GET /api/me/sessions": hMeSessions,
  "POST /api/me/sessions/revoke": hMeSessionsRevoke,
  "POST /api/me/dropbox": hMeDropbox,
  "GET /api/me/export": hMeExport,
  "POST /api/me/delete": hMeDelete,
  "POST /api/me/totp/setup": hTotpSetup,
  "POST /api/me/totp/enable": hTotpEnable,
  "POST /api/me/totp/disable": hTotpDisable,
  "POST /api/billing/subscribe": hSubscribe,
  "POST /api/billing/confirm": hConfirm,
  "POST /api/billing/cancel": hCancel,
  "POST /api/billing/refresh": hBillingRefresh,
  "POST /api/codes/redeem": hRedeem,
  "POST /api/paypal/webhook": hPaypalWebhook,
  "POST /api/ai": hAi,
  "GET /api/admin/overview": hAdminOverview,
  "GET /api/admin/status": hAdminStatus,
  "GET /api/admin/users": hAdminUsers,
  "GET /api/admin/user": hAdminUser,
  "POST /api/admin/user/action": hAdminUserAction,
  "GET /api/admin/codes": hAdminCodes,
  "POST /api/admin/codes/create": hAdminCodesCreate,
  "POST /api/admin/codes/revoke": hAdminCodesRevoke,
  "POST /api/admin/codes/delete": hAdminCodesDelete,
  "GET /api/admin/licenses": hAdminLicenses,
  "POST /api/admin/licenses/grant": hAdminLicenseGrant,
  "POST /api/admin/licenses/revoke": hAdminLicenseRevoke,
  "GET /api/admin/payments": hAdminPayments,
  "GET /api/admin/audit": hAdminAudit,
  "POST /api/admin/paypal/setup": hAdminPaypalSetup,
  "GET /api/admin/testlab/state": hTlState,
  "POST /api/admin/testlab/action": hTlAction
};
const NO_ORIGIN_CHECK = { "POST /api/paypal/webhook": 1 };         // kommt von PayPal ohne Cookie; geschützt durch die Signaturprüfung
const PATTERN_ROUTES = [];                                          // z. B. /api/admin/users/:id – wird von den Admin-Modulen gefüllt
function route(method, pattern, handler) {
  const names = [];
  const re = new RegExp("^" + pattern.replace(/:([a-z]+)/g, (m, n) => { names.push(n); return "([A-Za-z0-9_-]{1,64})"; }) + "$");
  PATTERN_ROUTES.push({ method, re, names, handler });
}
async function hHealth(c) {
  return json({ ok: true, version: SERVER_VERSION, environment: c.cfg.environment, time: Date.now() });
}
async function hConfig(c) {
  let pub = null;
  try { pub = ticketPublicJwk(c); await ticketKey(c); } catch (e) { pub = null; }       // „gültig“ heißt: lässt sich wirklich als Signatur-Schlüssel laden (nicht nur: sieht wie JSON aus)
  const pp = await paypalStatus(c);
  return json({
    ok: true, platform: true, version: SERVER_VERSION, environment: c.cfg.environment,
    configured: !!pub && !!c.env.PEPPER && (c.cfg.emailMode !== "log" || !c.cfg.isProduction),
    ticketPublicKey: pub, trialHours: Math.round(c.cfg.trialMs / HOUR), offlineGraceHours: Math.round(c.cfg.offlineGraceMs / HOUR),
    plans: PLANS, paypalReady: pp.ready, paypalMode: pp.mode, turnstileSiteKey: c.env.TURNSTILE_SITEKEY || null,
    testLab: testLabAllowed(c), aiEnabled: aiConfigured(c), serverTime: Date.now(),
    setup: c.cfg.isProduction ? undefined : setupFlags(c)
  });
}
/* Für die Prüfliste der Entwickler-Seite: NUR Ja/Nein-Angaben, Zähler und die eigene öffentliche Adresse – nie ein Geheimnis. In der Produktion fehlt der ganze Block. */
function setupFlags(c) {
  return {
    pepper: !!c.env.PEPPER, ticketKey: !!c.env.TICKET_JWK, appOrigin: c.cfg.appOrigin || null,
    emailMode: c.cfg.emailMode, emailFrom: !!c.env.EMAIL_FROM, resendKey: !!c.env.RESEND_API_KEY,
    adminEmails: c.cfg.adminEmails.length, requireAdmin2fa: c.cfg.requireAdmin2fa,
    turnstileSecret: !!c.env.TURNSTILE_SECRET, paypalKeys: !!(c.env.PAYPAL_CLIENT_ID && c.env.PAYPAL_CLIENT_SECRET)
  };
}

/* ---- Sicherheits-Header */
function b64std(bytes) { let s = ""; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); }
const CSP_CACHE = new Map();
async function inlineScriptHashes(html) {
  const out = [], re = /<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) if (m[1].trim()) out.push("'sha256-" + b64std(await sha256(enc.encode(m[1]))) + "'");
  return out;
}
/* Skripte bleiben streng (nur eigene Datei + Hash des Inline-Skripts, keine Inline-Ereignisse, kein eval). Die übrigen Richtlinien sind so weit geöffnet, wie die
   bestehende App es braucht: Google Fonts, Bilder/Rezepte/Webcams von https-Adressen, Cloud-Dienste und der optionale eigene KI-Worker (beliebige https-Adresse), YouTube-Videos. */
const cspKey = (c, key) => key + "|" + (c.env.TURNSTILE_SITEKEY ? "t" : "");
async function buildCsp(c, html, key) {
  const ck = cspKey(c, key);
  if (CSP_CACHE.has(ck)) return CSP_CACHE.get(ck);
  const hashes = await inlineScriptHashes(html);
  const ts = c.env.TURNSTILE_SITEKEY ? " https://challenges.cloudflare.com" : "";
  const csp = ["default-src 'self'", "script-src 'self' " + hashes.join(" ") + ts, "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "img-src 'self' data: blob: https:", "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' https:", "worker-src 'self' blob:", "manifest-src 'self' data:", "media-src 'self' blob: data: https:",
    "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com" + ts, "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join("; ");
  if (CSP_CACHE.size > 20) CSP_CACHE.clear();
  CSP_CACHE.set(ck, csp);
  return csp;
}
/* Admin- und Entwickler-Seite: eigene, strengere Richtlinie – sie sprechen nur mit dem eigenen Server (keine Schriften, Bilder, Frames oder Verbindungen nach außen). */
const buildAdminCsp = (html) => buildPageCsp(html, "admin");
async function buildPageCsp(html, tag) {
  const ck = tag + ":" + html.length;
  if (CSP_CACHE.has(ck)) return CSP_CACHE.get(ck);
  const hashes = await inlineScriptHashes(html);
  const csp = ["default-src 'self'", "script-src 'self' " + hashes.join(" "), "script-src-attr 'none'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self' data:",
    "connect-src 'self'", "worker-src 'none'", "manifest-src 'none'", "media-src 'none'", "frame-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join("; ");
  CSP_CACHE.set(ck, csp);
  return csp;
}
function baseHeaders(c, h) {
  h.set("x-content-type-options", "nosniff");
  h.set("referrer-policy", "strict-origin-when-cross-origin");
  h.set("permissions-policy", "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), bluetooth=()");
  h.set("x-frame-options", "DENY");
  h.set("cross-origin-opener-policy", "same-origin-allow-popups");
  if (isHttps(c)) h.set("strict-transport-security", "max-age=31536000; includeSubDomains");
}
function finalize(c, res) {
  const h = new Headers(res.headers);
  baseHeaders(c, h);
  for (const ck of c.setCookies) h.append("set-cookie", ck);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

/* ---- statische Dateien: nur eine feste Liste ist öffentlich (kein Quelltext, keine Tests, keine Server-Datei) */
const PUBLIC_PATHS = new Set(["/", "/index.html", "/sw.js", "/manifest.webmanifest", "/favicon.ico", "/favicon.png", "/apple-touch-icon.png", "/robots.txt"]);
// Weitere freigegebene Dateien: die Symbole (/icons/…) und die Rechtstexte (mit und ohne „.html“). Eine neue Seite hier ergänzen – alles andere liefert der Server nie aus.
const PUBLIC_FILE_RE = /^\/(?:icons\/[A-Za-z0-9_-]+\.(?:png|svg|ico|webp)|legal\/(?:datenschutz|agb|impressum)(?:\.html)?)$/;
function isPublicPath(p) { return PUBLIC_PATHS.has(p) || PUBLIC_FILE_RE.test(p); }
const NOT_FOUND = () => new Response("Nicht gefunden", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
/* Cloudflare Pages leitet „schöne Adressen“ um (/index.html → /, /seite.html → /seite). Solche Weiterleitungen folgt der Server selbst, damit die Seite unter der
   angefragten Adresse direkt (ohne Umweg, ohne Endlosschleife) ausgeliefert wird. Fremde Ziele oder Schleifen ergeben „nicht gefunden“. */
function assetHeaders() { return new Headers(); }   // keine Cookies, keine Kompression, keine Bedingungs-Kopfzeilen: der Server liest die Seite als Text und prüft den Zwischenspeicher selbst
async function assetFetch(c, path) {
  const seen = new Set();
  let url = c.url.origin + path, res = null;
  for (let hop = 0; hop < 3; hop++) {
    seen.add(url);
    res = await c.env.ASSETS.fetch(new Request(url, { method: "GET", headers: assetHeaders() }));
    const loc = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!loc) return res;
    let next; try { next = new URL(loc, url); } catch (e) { return NOT_FOUND(); }
    if (next.origin !== c.url.origin || seen.has(next.href)) return NOT_FOUND();
    url = next.href;
  }
  return NOT_FOUND();
}
/* Zwischenspeicher-Prüfung: Die Antwort trägt ein eigenes ETag. Bei der Startseite fließt die berechnete Sicherheitsrichtlinie mit ein – ändert sich sie (z. B. Turnstile an/aus),
   gilt der Zwischenspeicher des Browsers nicht mehr. Der Asset-Server bekommt keine Bedingungs-Kopfzeilen; die Prüfung (304) macht dieser Server selbst. */
function etagMatches(inm, etag) {
  if (!inm || !etag) return false;
  const norm = (v) => v.trim().replace(/^W\//, "");
  return inm.trim() === "*" || inm.split(",").some((v) => norm(v) === norm(etag));
}
async function serveStatic(c) {
  const p = c.url.pathname;
  if (!isPublicPath(p) || !c.env.ASSETS) return NOT_FOUND();
  let res = await assetFetch(c, p);
  if (res.status === 404 && p === "/") res = await assetFetch(c, "/index.html");        // Asset-Server ohne Startseiten-Zuordnung
  if (res.status !== 200) return res;
  const h = new Headers(res.headers);
  const isHtml = /text\/html/i.test(String(h.get("content-type") || ""));
  const ext = /\.([A-Za-z0-9]+)$/.exec(p);
  if (isHtml && ext && ext[1].toLowerCase() !== "html") return NOT_FOUND();   // Einzelseiten-Modus des Asset-Servers: eine fehlende Datei darf nicht als Startseite erscheinen
  let body = res.body;
  if (isHtml) {
    const assetTag = h.get("etag") || "";
    let csp = assetTag ? CSP_CACHE.get(cspKey(c, assetTag)) : null;       // bekannte Datei: Richtlinie liegt schon vor, der Inhalt wird nur durchgereicht (spart Rechenzeit)
    if (!csp) {
      const html = await res.text();
      h.delete("content-length"); h.delete("content-encoding");
      csp = await buildCsp(c, html, assetTag || (":" + html.length));
      body = html;
    }
    h.set(c.cfg.cspStrict ? "content-security-policy" : "content-security-policy-report-only", csp);
    h.set("cache-control", "no-cache");
    const tag = (h.get("etag") || "").replace(/^W\//, "").replace(/"/g, "");
    if (tag) h.set("etag", '"' + tag + "." + b64u((await sha256(enc.encode((c.cfg.cspStrict ? "S" : "R") + csp))).slice(0, 9)) + '"');
  } else if (p === "/sw.js") { h.set("cache-control", "no-cache"); h.set("service-worker-allowed", "/"); }
  if (etagMatches(c.request.headers.get("if-none-match"), h.get("etag"))) { h.delete("content-length"); return new Response(null, { status: 304, headers: h }); }
  return new Response(body, { status: 200, headers: h });
}
async function serveAdmin(c) {
  let s = null;
  try { s = await getSession(c); } catch (e) { s = null; }
  if (!s || s.user.role !== "admin") return new Response("Nicht gefunden", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  if (c.cfg.requireAdmin2fa && (!s.user.totp_enabled || !s.mfaAt || Date.now() - s.mfaAt > MFA_FRESH_MS)) {
    return new Response("Für den Admin-Bereich ist die Zwei-Faktor-Anmeldung nötig. Bitte in der App unter Konto → Sicherheit einrichten bzw. neu anmelden.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  const csp = await buildAdminCsp(ADMIN_HTML);
  return new Response(ADMIN_HTML, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": csp } });
}

/* Entwickler-Seite: gibt es nur in „staging“ und „test“. In der Produktion ist sie nicht vorhanden (404, wie jede unbekannte Adresse).
   Die Anmeldung der Seite ist ein reiner Sichtschutz im Browser; geheim ist darin nichts (die Schlüssel entstehen erst im Browser des Besuchers). */
async function serveDev(c) {
  if (c.cfg.isProduction) return NOT_FOUND();
  const csp = await buildPageCsp(DEV_HTML, "dev");
  return new Response(DEV_HTML, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": csp, "x-robots-tag": "noindex, nofollow, noarchive" } });
}

async function handleApi(c) {
  const key = c.request.method + " " + c.url.pathname;
  let handler = ROUTES[key], params = {};
  if (!handler) {
    for (const r of PATTERN_ROUTES) {
      if (r.method !== c.request.method) continue;
      const m = r.re.exec(c.url.pathname);
      if (m) { handler = r.handler; r.names.forEach((n, i) => { params[n] = m[i + 1]; }); break; }
    }
  }
  if (!handler) fail(404, "not_found", "Diese Funktion gibt es nicht.");
  c.params = params;
  if (!NO_ORIGIN_CHECK[key]) checkOrigin(c);
  await ensureSchema(c);
  await loadTestOffset(c);
  return handler(c);
}
async function handleFetch(request, env, ctx) {
  const c = { env, ctx, request, url: new URL(request.url), cfg: cfg(env), setCookies: [], ip: getIp(request), params: {} };
  try {
    const p = c.url.pathname;
    // Produktion: nur unter der eigenen Adresse erreichbar (z. B. nicht über *.pages.dev)
    if (c.cfg.isProduction && c.cfg.appOrigin && c.url.origin !== c.cfg.appOrigin && request.method === "GET" && p.indexOf("/api/") !== 0) {
      return Response.redirect(c.cfg.appOrigin + p + c.url.search, 308);
    }
    if (p.indexOf("/api/") === 0) return finalize(c, await handleApi(c));
    if (p === "/admin" || p === "/admin/") { return finalize(c, await serveAdmin(c)); }
    if (request.method !== "GET" && request.method !== "HEAD") return finalize(c, new Response("Methode nicht erlaubt", { status: 405 }));
    if (p === "/entwickler" || p === "/entwickler/") return finalize(c, await serveDev(c));
    return finalize(c, await serveStatic(c));
  } catch (e) {
    if (e instanceof HttpError) {
      const body = { ok: false, error: e.code, message: e.message };
      if (e.extra) Object.assign(body, e.extra);
      const headers = {};
      if (e.extra && e.extra.retryAfterSec) headers["retry-after"] = String(e.extra.retryAfterSec);
      return finalize(c, json(body, e.status, headers));
    }
    console.error("Fehler", c.request.method, c.url.pathname, e && e.stack || e);
    return finalize(c, json({ ok: false, error: "server_error", message: "Interner Fehler. Bitte später erneut versuchen." }, 500));
  }
}
