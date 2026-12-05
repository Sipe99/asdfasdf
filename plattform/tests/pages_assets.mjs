// Nachbau des statischen Datei-Servers von Cloudflare Pages (Bindung „ASSETS“), wie er sich in der Praxis verhält:
//  · /index.html → 308 → /        · /seite.html → 308 → /seite        · /seite liefert seite.html        · /ordner/ liefert ordner/index.html
//  · ohne 404.html gilt „Einzelseiten-Modus“: unbekannte Adressen liefern die Startseite mit 200
// `read(pfad)` liefert { body, etag } oder null (Pfad mit führendem „/“, z. B. "/legal/agb.html").
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".ico": "image/x-icon", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8", ".css": "text/css; charset=utf-8" };
const typeOf = (p) => { const m = /\.[A-Za-z0-9]+$/.exec(p); return (m && TYPES[m[0].toLowerCase()]) || "application/octet-stream"; };
export function pagesAssets(read) {
  const calls = [];                      // alle Anfragen an den Asset-Server (Adresse + Kopfzeilen) – Tests prüfen damit, was der Worker weitergibt
  const ok = (p, f) => new Response(f.body, { status: 200, headers: { "content-type": typeOf(p), etag: f.etag || '"e1"', "cache-control": "public, max-age=0, must-revalidate" } });
  const redir = (to) => new Response(null, { status: 308, headers: { location: to } });
  return {
    calls,
    async fetch(req) {
      const u = new URL(typeof req === "string" ? req : req.url); const p = u.pathname;
      calls.push({ url: u.href, headers: typeof req === "string" ? {} : Object.fromEntries(req.headers) });
      if (/(^|\/)index\.html$/.test(p) && read(p)) return redir(p.replace(/index\.html$/, "") + u.search);
      if (/\.html$/.test(p) && read(p)) return redir(p.slice(0, -5) + u.search);
      let f = !p.endsWith("/") && read(p); if (f) return ok(p, f);
      f = !p.endsWith("/") && read(p + ".html"); if (f) return ok(p + ".html", f);
      const dir = p.endsWith("/") ? p : p + "/";
      f = read(dir + "index.html");
      if (f) return p.endsWith("/") ? ok("x.html", f) : redir(dir + u.search);
      f = read("/404.html"); if (f) return new Response(f.body, { status: 404, headers: { "content-type": typeOf("x.html") } });
      f = read("/index.html"); if (f) return ok("x.html", f);
      return new Response("nf", { status: 404 });
    }
  };
}
