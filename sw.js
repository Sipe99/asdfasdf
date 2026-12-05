// Stundennachweis – Service Worker (ab Version 0.8)
// Zweck: Die App-Oberfläche öffnet auch ohne Internet (zuletzt geladene Version aus dem Zwischenspeicher).
// WICHTIG: Die Schnittstelle (/api/…), der Admin-Bereich (/admin) und die Entwickler-Seite (/entwickler, nur in der Testumgebung) werden NIE zwischengespeichert und nicht umgeleitet.
// Konto, PRO-Status, Testzeit, Zahlungen und Aktivierungscodes kommen immer direkt vom Server – ein alter Zwischenspeicher kann nichts freischalten.

const CACHE = "stundennachweis-shell-v2";
// Unter welcher Adresse liegt die App? Cloudflare: "/" – GitHub Pages (Projektseite): "/asdfasdf/". Alle Pfade unten gelten relativ dazu;
// sonst würde die App dort ohne Internet nicht mehr starten (der Service Worker würde Dateien auf der falschen Ebene suchen).
const BASE = (() => { try { return new URL(self.registration.scope).pathname.replace(/[^/]*$/, ""); } catch (e) { return "/"; } })();
const rel = (p) => (p.indexOf(BASE) === 0 ? "/" + p.slice(BASE.length) : null);      // "/asdfasdf/index.html" → "/index.html"; außerhalb der App-Adresse → null
const full = (p) => BASE + p.slice(1);                                              // "/index.html" → "/asdfasdf/index.html"
const SHELL = "/index.html";
const PRECACHE = [SHELL, "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/apple-touch-icon.png", "/favicon.png"];
const CACHEABLE = (p) => p === "/" || p === SHELL || p === "/manifest.webmanifest" || p === "/apple-touch-icon.png" || p === "/favicon.png" || p === "/favicon.ico" || p.indexOf("/icons/") === 0 || p.indexOf("/legal/") === 0;
const BYPASS = (p) => p.indexOf("/api/") === 0 || p === "/admin" || p.indexOf("/admin/") === 0 || p === "/entwickler" || p.indexOf("/entwickler/") === 0 || p.indexOf("/__dev/") === 0 || p === "/sw.js";

// Antworten, die über eine Weiterleitung kamen, dürfen später nicht für eine Seitenaufruf-Anfrage ausgeliefert werden (Browser-Regel). Darum immer eine „saubere“ Kopie ablegen.
async function clean(res) {
  if (!res || !res.ok) return null;
  const body = await res.blob();
  return new Response(body, { status: 200, statusText: "OK", headers: res.headers });
}
async function putClean(c, key, res) { const k = await clean(res); if (k) await c.put(key, k); }

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((c) => Promise.all(PRECACHE.map((u) =>
    fetch(new Request(u === SHELL ? BASE : full(u), { cache: "reload" })).then((res) => putClean(c, full(u), res)).catch(() => {})))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));   // auch den alten Zwischenspeicher der Version 0.7
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;       // fremde Adressen (Dropbox, Google, PayPal …) gehen den normalen Weg
  const p = rel(url.pathname);                            // Pfad innerhalb der App-Adresse (bei Cloudflare identisch mit url.pathname)
  if (p === null) return;                                 // andere Seite derselben Domain: nicht anfassen
  if (BYPASS(p)) return;                                  // Schnittstelle und Admin: nie anfassen
  if (req.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok && res.type === "basic") {
          const copy = res.clone();                         // sofort kopieren – danach liest die Seite die Antwort
          const key = (p === "/" || p === SHELL) ? full(SHELL) : (p.indexOf("/legal/") === 0 ? url.pathname : null);   // die App immer unter derselben Adresse, damit keine Links mit Anmelde-Codes im Zwischenspeicher landen
          if (key) event.waitUntil(caches.open(CACHE).then((c) => putClean(c, key, copy)).catch(() => {}));
        }
        return res;
      } catch (err) {
        const c = await caches.open(CACHE);
        if (p === "/" || p === SHELL) return (await c.match(full(SHELL))) || Response.error();
        return (await c.match(url.pathname)) || Response.error();     // z. B. Rechtstexte; alles andere gibt es ohne Internet nicht
      }
    })());
    return;
  }
  if (!CACHEABLE(p)) return;                              // alles andere: direkt zum Netz
  event.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res.ok && res.type === "basic") c.put(req, res.clone()).catch(() => {});
      return res;
    } catch (err) {
      return (await c.match(req)) || Response.error();
    }
  })());
});
