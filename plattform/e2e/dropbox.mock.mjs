// Nachbau von Dropbox für die Browser-Tests – nur das, was die App braucht (Metadaten, Liste, Herunterladen, Hochladen, Anmelde-Token).
// KEIN echter Dienst: Der Test sieht damit, was die App hochlädt und wie sie bei abweichenden Ständen reagiert.
export function makeDropbox() {
  const S = { files: new Map(), revCounter: 1, calls: [], clock: Date.parse("2026-12-03T10:00:00Z"), validToken: "tok", offline: false, folderExists: false };
  S.put = (path, content, whenMs) => {
    const rev = (S.revCounter++).toString(16).padStart(9, "0");
    const lower = path.toLowerCase();
    const f = { path_lower: lower, name: path.split("/").pop(), content, rev, size: Buffer.byteLength(content), server_modified: new Date(whenMs || (S.clock += 1000)).toISOString() };
    S.files.set(lower, f);
    return f;
  };
  S.names = () => [...S.files.values()].map((f) => f.name);
  S.json = (path) => { const f = S.files.get(path.toLowerCase()); return f ? JSON.parse(f.content) : null; };
  S.countCalls = (endpoint) => S.calls.filter((c) => c === endpoint).length;
  const meta = (f) => ({ ".tag": "file", name: f.name, path_lower: f.path_lower, rev: f.rev, size: f.size, server_modified: f.server_modified });
  const err409 = (summary) => ({ status: 409, body: JSON.stringify({ error_summary: summary, error: { ".tag": "path" } }) });

  // url, Header (klein geschrieben), Körper (Text) → { status, body }
  S.handle = (url, headers, bodyText) => {
    const u = new URL(url);
    const endpoint = u.pathname.replace(/^\/2\//, "");
    S.calls.push(endpoint);
    if (u.pathname === "/oauth2/token") {
      const p = new URLSearchParams(bodyText || "");
      if (p.get("grant_type") === "authorization_code") return { status: 200, body: JSON.stringify({ access_token: S.validToken, refresh_token: "ref", token_type: "bearer" }) };
      return { status: 200, body: JSON.stringify({ access_token: S.validToken, token_type: "bearer" }) };
    }
    if ((headers.authorization || "") !== "Bearer " + S.validToken) return { status: 401, body: JSON.stringify({ error_summary: "expired_access_token/", error: { ".tag": "expired_access_token" } }) };
    const arg = headers["dropbox-api-arg"] ? JSON.parse(headers["dropbox-api-arg"]) : (bodyText && (headers["content-type"] || "").includes("json") ? JSON.parse(bodyText) : {});
    if (endpoint === "files/get_metadata") {
      const f = S.files.get(String(arg.path).toLowerCase());
      return f ? { status: 200, body: JSON.stringify(meta(f)) } : err409("path/not_found/..");
    }
    if (endpoint === "files/list_folder") {
      const all = [...S.files.values()].filter((f) => f.path_lower.startsWith(String(arg.path).toLowerCase() + "/")).sort((a, b) => (a.name < b.name ? -1 : 1)).map(meta);
      if (!all.length && !S.folderExists) return err409("path/not_found/..");
      return { status: 200, body: JSON.stringify({ entries: all, has_more: false, cursor: "c1" }) };
    }
    if (endpoint === "files/download") {
      const p = String(arg.path);
      const f = p.startsWith("rev:") ? [...S.files.values()].find((x) => x.rev === p.slice(4)) : S.files.get(p.toLowerCase());
      return f ? { status: 200, body: f.content } : err409("path/not_found/..");
    }
    if (endpoint === "files/upload") {
      const lower = String(arg.path).toLowerCase();
      const ex = S.files.get(lower);
      const mode = arg.mode && arg.mode[".tag"];
      let target = arg.path;
      if (mode === "add" && ex) {
        if (!arg.autorename) return err409("path/conflict/file/..");
        target = String(arg.path).replace(/\.json$/, " (1).json");
      }
      if (mode === "update" && (!ex || ex.rev !== arg.mode.update) && !arg.autorename) return err409("path/conflict/file/..");
      const f = S.put(target, bodyText || "");
      return { status: 200, body: JSON.stringify({ name: f.name, path_lower: f.path_lower, rev: f.rev, size: f.size, server_modified: f.server_modified }) };
    }
    return { status: 400, body: "unknown endpoint " + endpoint };
  };

  // Playwright: alle Adressen von dropboxapi.com hierher umleiten (Vorabfragen für CORS beantwortet Playwright selbst)
  S.route = async (route) => {
    const req = route.request();
    if (S.offline) return route.abort("failed");
    const buf = req.postDataBuffer();
    const r = S.handle(req.url(), req.headers(), buf ? buf.toString("utf8") : "");
    return route.fulfill({ status: r.status, contentType: "application/json; charset=utf-8", headers: { "access-control-allow-origin": "*", "access-control-expose-headers": "*" }, body: r.body });
  };
  return S;
}
