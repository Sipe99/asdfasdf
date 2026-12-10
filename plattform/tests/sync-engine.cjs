// Test des neuen Dropbox-Sync (Engine + lokaler Zwischenspeicher) gegen einen nachgebauten Dropbox-Server
// Aufruf (im Ordner plattform/): node tests/sync-engine.cjs      – liest die GEBAUTE App (app/index.html) und prüft die Abgleich-Engine (Dropbox-Nachbau, ohne Browser)
const fs = require("fs");
const path = require("path");
const HTML = fs.readFileSync(path.join(__dirname, "..", "app", "index.html"), "utf8");
const _s = HTML.indexOf("  /* ---------- Dropbox-Sync v2 ----------");
const _endMark = "    return { ok, failed };\n  }\n";
const engineSrc = HTML.slice(_s, HTML.indexOf(_endMark, _s) + _endMark.length);
const _cs = HTML.indexOf("  let localChangeSeq = 0;");
const _ceMark = "    cacheReady = true;\n    return cacheRestored;\n  }\n";
const cacheSrc = HTML.slice(_cs, HTML.indexOf(_ceMark, _cs) + _ceMark.length);
const _gs = HTML.indexOf("  let lastFileBackupSeq = -1;");
const _ge = HTML.indexOf("  async function importDataText(text){");
const guardSrc = (_gs >= 0 && _ge > _gs) ? HTML.slice(_gs, _ge) : "";
if(_s < 0 || _cs < 0 || engineSrc.length < 20000 || cacheSrc.length < 5000) throw new Error("Quellen nicht gefunden");
if(guardSrc.length < 500) throw new Error("Schutz-Funktionen nicht gefunden");

// ---------- nachgebauter Dropbox-Server ----------
function makeServer(opts){
  opts = opts || {};
  const S = {
    files: new Map(), revCounter: 1, calls: [], quotaFull: false, defaultPage: opts.defaultPage || 500,
    clock: Date.parse("2026-12-03T10:00:00Z"), failNext: [], cursors: new Map(), cursorId: 0,
    validToken: "tok", allocated: 2 * 1073741824, extraUsed: 0
  };
  S.put = (path, content, whenMs)=>{
    const rev = (S.revCounter++).toString(16).padStart(9, "0");
    const lower = path.toLowerCase();
    const f = { path_lower:lower, name:path.split("/").pop(), content, rev, size:Buffer.byteLength(content), server_modified:new Date(whenMs || (S.clock += 1000)).toISOString() };
    S.files.set(lower, f); return f;
  };
  const res = (status, body, text)=>({
    ok: status >= 200 && status < 300, status,
    headers:{ get:(h)=> h.toLowerCase()==="retry-after" ? "0" : null },
    json: async ()=> body, text: async ()=> text !== undefined ? text : JSON.stringify(body)
  });
  const err409 = (summary, tag)=> res(409, { error_summary: summary, error:{ ".tag": tag || "path" } });
  S.fetch = async (url, init)=>{
    init = init || {};
    const h = init.headers || {};
    const endpoint = url.replace(/^https:\/\/(api|content)\.dropboxapi\.com\/2\//, "");
    S.calls.push(endpoint);
    if(S.offline) throw new TypeError("Failed to fetch");
    if(h.Authorization !== "Bearer " + S.validToken) return res(401, { error_summary:"expired_access_token/", error:{ ".tag":"expired_access_token" } });
    if(S.failNext.length){ const f = S.failNext.shift(); if(!f.endpoint || f.endpoint === endpoint) return f.make(); else S.failNext.unshift(f); }
    const arg = h["Dropbox-API-Arg"] ? JSON.parse(h["Dropbox-API-Arg"]) : (init.body && h["Content-Type"] === "application/json" ? JSON.parse(init.body) : {});
    const usedBytes = ()=> [...S.files.values()].reduce((a,f)=>a+f.size,0) + S.extraUsed;
    if(endpoint === "files/get_metadata"){
      const f = S.files.get(arg.path.toLowerCase());
      if(!f) return err409("path/not_found/..", "path");
      return res(200, { ".tag":"file", name:f.name, path_lower:f.path_lower, rev:f.rev, size:f.size, server_modified:f.server_modified });
    }
    if(endpoint === "files/list_folder"){
      const all = [...S.files.values()].filter(f=>f.path_lower.startsWith(arg.path.toLowerCase() + "/"))
        .sort((a,b)=> a.name < b.name ? -1 : 1)                     // wie Dropbox: nicht nach Datum, sondern nach Pfad
        .map(f=>({ ".tag":"file", name:f.name, path_lower:f.path_lower, rev:f.rev, size:f.size, server_modified:f.server_modified }));
      if(!all.length && !S.folderExists) return err409("path/not_found/..", "path");
      const lim = Math.min(arg.limit || S.defaultPage, S.maxPage || Infinity);
      const first = all.slice(0, lim);
      const id = "c" + (++S.cursorId); S.cursors.set(id, { all, pos:lim, lim });
      return res(200, { entries:first, has_more: all.length > lim, cursor:id });
    }
    if(endpoint === "files/list_folder/continue"){
      const cur = S.cursors.get(arg.cursor);
      const lim = cur.lim;
      const part = cur.all.slice(cur.pos, cur.pos + lim); cur.pos += lim;
      return res(200, { entries:part, has_more: cur.pos < cur.all.length, cursor:arg.cursor });
    }
    if(endpoint === "files/download"){
      let f = null;
      if(arg.path.startsWith("rev:")){ f = [...S.files.values()].find(x=>x.rev === arg.path.slice(4)); }
      else f = S.files.get(arg.path.toLowerCase());
      if(!f) return err409("path/not_found/..", "path");
      return res(200, {}, f.content);
    }
    if(endpoint === "files/upload"){
      const lower = arg.path.toLowerCase();
      const ex = S.files.get(lower);
      const size = Buffer.byteLength(init.body);
      if(S.quotaFull || usedBytes() + size - (ex ? ex.size : 0) > S.allocated) return err409("path/insufficient_space/..", "path");
      const mode = arg.mode[".tag"];
      let target = arg.path;
      if(mode === "add" && ex){
        if(!arg.autorename) return err409("path/conflict/file/..", "path");
        target = arg.path.replace(/\.json$/, " (1).json");
      }
      if(mode === "update"){
        if(!ex || ex.rev !== arg.mode.update){
          if(!arg.autorename) return err409("path/conflict/file/..", "path");
        }
      }
      const f = S.put(target, init.body);
      return res(200, { name:f.name, path_lower:f.path_lower, rev:f.rev, size:f.size, server_modified:f.server_modified });
    }
    if(endpoint === "files/delete_batch"){
      const entries = arg.entries.map(e=>{ const ok = S.files.delete(e.path.toLowerCase()); return ok ? { ".tag":"success" } : { ".tag":"failure" }; });
      if(arg.entries.length > 100){ S.jobs = S.jobs || {}; S.jobs["job1"] = entries; return res(200, { ".tag":"async_job_id", async_job_id:"job1" }); }
      return res(200, { ".tag":"complete", entries });
    }
    if(endpoint === "files/delete_batch/check"){ return res(200, { ".tag":"complete", entries:S.jobs[arg.async_job_id] }); }
    if(endpoint === "users/get_space_usage"){ return res(200, { used:usedBytes(), allocation:{ ".tag":"individual", allocated:S.allocated } }); }
    return res(400, {}, "unknown endpoint " + endpoint);
  };
  return S;
}

// ---------- App-Umgebung (nur das, was die Engine von der App braucht) ----------
async function makeApp(server, preStore){
  const store = Object.assign({}, preStore || {});
  const toasts = [];
  const log = [];
  const body = `
    let dropboxToken = "tok", dropboxRefreshToken = "ref", syncMode = "dropbox", initialCloudLoadDone = false;
    let hasUnsavedChanges = false, lastSyncTime = null, entries = {}, isDemoData = false, APP_SETTINGS = {}, MONTH_NOTES = {}, WEEK_PLANS = {}, COLLEAGUES = [];
    let renders = 0, savedCreds = 0, loginPopups = 0, __tmp;
    let __pf = null;   // seit v0.8: Plattform-Modul der App (ohne Plattform-Server null = Verhalten wie 0.7)
    const dstr = (d)=> d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
    const todayStr = ()=> dstr(new Date(NOW()));
    const entryHasContent = (e)=> !!(e && (e.blocks && e.blocks.length || e.note));
    const escapeHtml = (s)=> String(s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    function collectAllData(){ return { entries, appSettings:APP_SETTINGS, monthNotes:MONTH_NOTES, weekPlans:WEEK_PLANS, colleagues:COLLEAGUES, savedAt:new Date(NOW()).toISOString() }; }
    function applyAllData(d){ if(!d||typeof d!=="object") return; if(d.entries) entries = d.entries; if(d.weekPlans) WEEK_PLANS = d.weekPlans; if(Array.isArray(d.colleagues)) COLLEAGUES = d.colleagues; lastSyncTime = d.savedAt || null; hasUnsavedChanges = false; }
    function render(){ renders++; }
    function isDropboxConnected(){ return syncMode==="dropbox" && !!(dropboxToken || dropboxRefreshToken); }
    function updateSyncStatusUI(){ __statusLog.push(syncState.phase); }
    function showToast(m, ms){ __toasts.push(m); }
    function saveSyncCredentials(){ savedCreds++; }
    function showSyncLoginPopup(){ loginPopups++; }
    async function refreshDropboxToken(){ __refreshes++; dropboxToken = __server.validToken; return true; }
    ${cacheSrc}
    ${guardSrc}
    ${engineSrc}
    const __api = { get:(n)=>eval(n), set:(n,v)=>{ __tmp = v; eval(n + " = __tmp"); },
      dbxCycle, dropboxListSaves, pickLatestSave, dbxCleanupPlan, dbxDeleteFiles, dbxFileKind, dbxFileLabel, dbxLoadStorageInfo,
      dropboxRestoreBackup, collectAllData, cacheFlushNow, restoreFromLocalCache, cacheRead, persistSyncMeta, readSyncMeta,
      setChoice:(fn)=>{ __choice = fn; }, bumpChange:()=>{ hasUnsavedChanges = true; localChangeSeq++; cacheSaveSoon(); },
      fmtWhen, localIsPristine };
    return __api;
  `;
  let NOWMS = Date.parse("2026-12-03T10:00:00Z");
  const globals = {
    __server: server, __toasts: toasts, __statusLog: log, __refreshes: 0,
    NOW: ()=> NOWMS,
    localStorage: { getItem:(k)=> k in store ? store[k] : null, setItem:(k,v)=>{ store[k] = String(v); }, removeItem:(k)=>{ delete store[k]; } },
    window: { addEventListener(){} }, navigator: { onLine:true },
    document: { addEventListener(){}, querySelector:()=>null, hidden:false, createElement:()=>({ style:{}, classList:{ add(){}, remove(){} }, appendChild(){}, querySelector:()=>({ appendChild(){} }) }) },
    fetch: (u,i)=> server.fetch(u,i), setInterval:()=>0, requestAnimationFrame:(f)=>f(), indexedDB: undefined,
    __choice: null
  };
  const names = Object.keys(globals);
  // dbxSleep soll im Test nicht wirklich warten → setTimeout beschleunigen
  const fastTimeout = (fn, ms)=> setTimeout(fn, 0);
  // showChoicePopup wird von __choice gesteuert: Engine ruft showChoicePopup – wir überschreiben es nach dem Laden
  const code = body.replace("const __api =", "showChoicePopup = async (o)=> __choice ? __choice(o) : 'later';\n    const __api =");
  const fn = new Function(...names, "setTimeout", "let showChoicePopup;\n" + code.replace("function showChoicePopup(opts){", "function __unused(opts){"));
  const api = fn(...names.map(n=>globals[n]), fastTimeout);
  api.toasts = toasts; api.log = log; api.store = store;
  api.setNow = (ms)=>{ NOWMS = ms; };
  await api.restoreFromLocalCache();
  return api;
}

let failed = 0, passed = 0;
function ok(cond, label){ console.log((cond ? "  ✓ " : "  ✗ ") + label); if(cond) passed++; else failed++; }
const wait = (ms)=> new Promise(r=>setTimeout(r, ms));

(async ()=>{
  // ===== 1) Altes Problem nachstellen: >500 Dateien, nur erste Seite gelesen =====
  console.log("1) Dateiliste mit 1234 alten Sicherungen (Seitenweise lesen)");
  {
    const S = makeServer(); S.folderExists = true; S.maxPage = 500;
    for(let i = 0; i < 1234; i++){
      const ts = new Date(Date.parse("2026-10-01T00:00:00Z") + i * 3600000).toISOString().replace(/[:.]/g, "-");
      S.put("/saves/stundennachweis-" + ts + ".json", JSON.stringify({ entries:{ ["e" + i]:{ note:"x" } }, savedAt:ts }), Date.parse("2026-10-01T00:00:00Z") + i * 3600000);
    }
    const A = await makeApp(S);
    // Altes Verhalten (ohne limit/has_more) lieferte nur 500 → die neueste Datei fehlte
    const firstPageOnly = (await S.fetch("https://api.dropboxapi.com/2/files/list_folder", { headers:{ Authorization:"Bearer tok", "Content-Type":"application/json" }, body:JSON.stringify({ path:"/saves" }) }).then(r=>r.json())).entries;
    ok(firstPageOnly.length === 500, "SIMULATION ALT: ohne Seitenlogik kommen nur " + firstPageOnly.length + " von 1234 Dateien an");
    S.calls.length = 0;
    const all = await A.dropboxListSaves();
    ok(all.length === 1234, "NEU: alle " + all.length + " Dateien gelesen");
    ok(S.calls.filter(x=>x==="files/list_folder/continue").length === 2, "NEU: 2× „continue“ für die Folgeseiten");
    const latest = A.pickLatestSave(all);
    ok(latest.name.includes("2026-11-21") || latest.modified === new Date(Date.parse("2026-10-01T00:00:00Z") + 1233 * 3600000).toISOString(), "NEU: wirklich die neueste Sicherung erkannt (" + latest.name + ")");
    const oldPick = A.pickLatestSave(firstPageOnly.map(e=>({ name:e.name, path_lower:e.path_lower, modified:e.server_modified })));
    ok(oldPick.name !== latest.name, "ALT: hätte eine ÄLTERE Sicherung als „neueste“ geladen");
  }

  // ===== 2) Erste Nutzung nach dem Umbau: Altbestand laden, Hauptdatei + Tages-/Monats-Sicherung anlegen =====
  console.log("2) Erstes Öffnen: Altbestand → Hauptdatei + Sicherungen");
  let S2, A2;
  {
    S2 = makeServer(); S2.folderExists = true;
    S2.put("/saves/stundennachweis-2026-11-01T10-00-00-000Z.json", JSON.stringify({ entries:{ "2026-11-01":{ blocks:[1], note:"alt" } }, savedAt:"2026-11-01T10:00:00Z" }));
    S2.put("/saves/stundennachweis-2026-11-30T10-00-00-000Z.json", JSON.stringify({ entries:{ "2026-11-30":{ blocks:[1], note:"neuer" } }, savedAt:"2026-11-30T10:00:00Z" }));
    A2 = await makeApp(S2);
    const r = await A2.dbxCycle({ reason:"open" });
    ok(r.ok, "Abgleich erfolgreich");
    ok(Object.keys(A2.get("entries"))[0] === "2026-11-30", "neuester Altbestand geladen");
    ok(S2.files.has("/saves/stundennachweis-aktuell.json"), "Hauptdatei angelegt");
    // Die App nimmt für die Datei-Namen der Tages-/Monats-Sicherung die ECHTE Uhr (nicht die simulierte) – der Test darf deshalb nicht von einem festen Wochentag/Monat abhängen
    const _real = new Date();
    const _slot = ["so","mo","di","mi","do","fr","sa"][_real.getDay()], _wd = ["Sonntag","Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag"][_real.getDay()];
    const _mo = String(_real.getMonth() + 1).padStart(2, "0");
    ok(S2.files.has("/saves/stundennachweis-tag-" + _slot + ".json"), "Tages-Sicherung (" + _wd + ") angelegt");
    ok(S2.files.has("/saves/stundennachweis-monat-" + _mo + ".json"), "Monats-Sicherung (Monat " + _mo + ") angelegt");
    ok(A2.get("hasUnsavedChanges") === false && A2.get("syncState").phase === "ok", "Status „synchronisiert“, nichts offen");
    ok(A2.get("initialCloudLoadDone") === true, "Riegel geöffnet");
    ok(S2.files.size === 5, "Altbestand unberührt (2 alte + 3 neue Dateien, nichts gelöscht)");
  }

  // ===== 3) Keine unnötigen Downloads =====
  console.log("3) Zweiter Abgleich ohne Änderung");
  {
    S2.calls.length = 0;
    const r = await A2.dbxCycle({ reason:"visible" });
    ok(r.ok && r.pull.unchanged, "erkennt: unverändert");
    ok(!S2.calls.includes("files/download") && !S2.calls.includes("files/upload"), "kein Download, kein Upload (nur " + S2.calls.join(", ") + ")");
  }

  // ===== 4) Änderung → überschreibt die Hauptdatei (keine neue Datei) =====
  console.log("4) Änderung speichern");
  {
    const before = S2.files.size;
    A2.get("entries")["2026-12-03"] = { blocks:[1], note:"heute" };
    A2.bumpChange();
    S2.calls.length = 0;
    const r = await A2.dbxCycle({ reason:"change" });
    ok(r.ok, "gespeichert");
    ok(S2.files.size === before, "keine neue Datei (" + S2.files.size + " Dateien wie zuvor)");
    ok(JSON.parse(S2.files.get("/saves/stundennachweis-aktuell.json").content).entries["2026-12-03"].note === "heute", "Hauptdatei enthält die Änderung");
    ok(S2.calls.filter(c=>c==="files/upload").length === 1, "genau 1 Upload (Tages-/Monats-Sicherung existieren heute schon)");
    ok(A2.get("hasUnsavedChanges") === false, "nichts mehr offen");
    // 30 weitere Änderungen → Dateianzahl bleibt
    for(let i = 0; i < 30; i++){ A2.get("entries")["x" + i] = { note:"n" }; A2.bumpChange(); await A2.dbxCycle({ reason:"change" }); }
    ok(S2.files.size === before, "nach 30 weiteren Speicherungen immer noch " + S2.files.size + " Dateien");
  }

  // ===== 5) Speicher voll → sichtbarer Fehler, lokal gesichert =====
  console.log("5) Dropbox-Speicher voll");
  {
    S2.quotaFull = true;
    A2.get("entries")["2026-12-04"] = { note:"neu" }; A2.bumpChange();
    A2.toasts.length = 0;
    const r = await A2.dbxCycle({ reason:"change" });
    ok(!r.ok && r.reason === "quota", "Fehlerart erkannt: quota");
    ok(A2.get("syncState").phase === "error" && /voll/.test(A2.get("syncState").message), "Status zeigt: " + A2.get("syncState").message);
    ok(A2.toasts.some(t=>/voll/.test(t) && /aufräumen/.test(t)), "Toast sichtbar: " + A2.toasts[0]);
    ok(A2.get("hasUnsavedChanges") === true, "Änderung bleibt als „ungespeichert“ markiert");
    await A2.cacheFlushNow();
    const rec = await A2.cacheRead();
    ok(rec && rec.dirty === true && JSON.parse(rec.json).entries["2026-12-04"], "Änderung liegt trotzdem im lokalen Zwischenspeicher");
    S2.quotaFull = false;
    const r2 = await A2.dbxCycle({ reason:"manual" });
    ok(r2.ok && A2.get("hasUnsavedChanges") === false, "nach Freigabe wird automatisch nachgespeichert");
  }

  // ===== 6) Konflikt: anderes Gerät hat zwischenzeitlich gespeichert =====
  console.log("6) Konflikt zwischen zwei Geräten");
  for(const choice of ["remote", "local", "later"]){
    const S = makeServer(); S.folderExists = true;
    const A = await makeApp(S);
    await A.dbxCycle({ reason:"open" });                       // leere Cloud → erste Nutzung
    A.get("entries")["2026-12-01"] = { blocks:[1], note:"gerät A" }; A.bumpChange();
    await A.dbxCycle({ reason:"change" });
    // anderes Gerät schreibt dazwischen
    S.put("/saves/stundennachweis-aktuell.json", JSON.stringify({ entries:{ "2026-12-01":{ blocks:[1], note:"gerät B" } }, savedAt:"2026-12-03T11:00:00Z" }));
    A.get("entries")["2026-12-02"] = { blocks:[1], note:"nur A" }; A.bumpChange();
    let asked = 0;
    A.setChoice(async (o)=>{ asked++; return choice; });
    const r = await A.dbxCycle({ reason:"change" });
    const names = [...S.files.keys()];
    if(choice === "remote"){
      ok(asked === 1 && r.ok, "Dialog gezeigt, Dropbox-Stand gewählt");
      ok(A.get("entries")["2026-12-01"].note === "gerät B", "lokal = Dropbox-Stand");
      ok(names.some(n=>/konflikt.*lokal/.test(n)), "mein Stand als Konflikt-Kopie aufgehoben");
    }else if(choice === "local"){
      ok(asked === 1 && r.ok, "Dialog gezeigt, eigenen Stand gewählt");
      ok(JSON.parse(S.files.get("/saves/stundennachweis-aktuell.json").content).entries["2026-12-02"].note === "nur A", "Dropbox = mein Stand");
      ok(names.some(n=>/konflikt.*dropbox/.test(n)), "Dropbox-Stand als Konflikt-Kopie aufgehoben");
    }else{
      ok(asked === 1 && !r.ok && r.reason === "conflict", "„Später“: nichts überschrieben, Status = Konflikt");
      ok(JSON.parse(S.files.get("/saves/stundennachweis-aktuell.json").content).entries["2026-12-01"].note === "gerät B", "Dropbox unverändert");
      ok(A.get("hasUnsavedChanges") === true && A.get("entries")["2026-12-02"], "lokale Änderungen bleiben erhalten");
      const r2 = await A.dbxCycle({ reason:"change" });
      ok(asked === 1 && !r2.ok, "kein erneutes Nachfragen innerhalb von 10 Minuten");
    }
  }

  // ===== 7) 401 → Token erneuern, 429 → wiederholen, offline =====
  console.log("7) Token abgelaufen / Überlastung / offline");
  {
    const S = makeServer(); S.folderExists = true; const A = await makeApp(S);
    A.set("dropboxToken", "abgelaufen");
    const r = await A.dbxCycle({ reason:"open" });
    ok(r.ok && A.get("__refreshes") === 1, "abgelaufener Token automatisch erneuert");
    S.failNext.push({ endpoint:"files/upload", make:()=>({ ok:false, status:429, headers:{ get:()=>"0" }, text:async()=>"too_many_requests", json:async()=>({}) }) });
    A.get("entries")["a"] = { note:"1" }; A.bumpChange();
    const r2 = await A.dbxCycle({ reason:"change" });
    ok(r2.ok, "bei 429 automatisch erneut versucht und gespeichert");
    S.offline = true;
    A.get("entries")["b"] = { note:"2" }; A.bumpChange();
    A.toasts.length = 0;
    const r3 = await A.dbxCycle({ reason:"change" });
    ok(!r3.ok && A.get("syncState").phase === "error", "offline erkannt (" + A.get("syncState").message + ")");
    ok(A.get("hasUnsavedChanges") === true, "Änderung bleibt offen");
    S.offline = false;
    const r4 = await A.dbxCycle({ reason:"online" });
    ok(r4.ok && A.get("hasUnsavedChanges") === false, "nach Netz-Rückkehr automatisch nachgeholt");
  }

  // ===== 8) Neustart mit lokalem Zwischenspeicher =====
  console.log("8) App-Neustart: Daten sofort da, kein unnötiger Download");
  {
    const S = makeServer(); S.folderExists = true; const A = await makeApp(S);
    await A.restoreFromLocalCache();                           // sperrt Cache frei (cacheReady)
    await A.dbxCycle({ reason:"open" });
    A.get("entries")["2026-12-03"] = { blocks:[1], note:"cache-test" }; A.bumpChange();
    await A.dbxCycle({ reason:"change" });
    await A.cacheFlushNow();
    // neue App-Instanz, gleicher Speicher + gleicher Server
    const B = await makeApp(S, A.store);
    const restored = B.get("cacheRestored");
    ok(restored && B.get("entries")["2026-12-03"].note === "cache-test", "Daten sind ohne Internet sofort sichtbar");
    ok(B.get("cacheRestored") === true && B.get("hasUnsavedChanges") === false, "Stand = synchronisiert");
    S.calls.length = 0;
    const r = await B.dbxCycle({ reason:"open" });
    ok(r.ok && r.pull.unchanged && !S.calls.includes("files/download"), "Hintergrund-Abruf lädt nichts herunter, weil die Version gleich ist");
  }

  // ===== 9) Aufräumen =====
  console.log("9) Aufräumen alter Einzel-Sicherungen");
  {
    const S = makeServer(); S.folderExists = true;
    for(let i = 0; i < 620; i++){ // 620 Sicherungen über ~62 Tage (10 pro Tag)
      const t = Date.parse("2026-10-01T06:00:00Z") + Math.floor(i / 10) * 86400000 + (i % 10) * 3600000;
      S.put("/saves/stundennachweis-" + new Date(t).toISOString().replace(/[:.]/g, "-") + ".json", "{}".repeat(1000), t);
    }
    S.put("/saves/stundennachweis-aktuell.json", "{}"); S.put("/saves/stundennachweis-tag-mo.json", "{}"); S.put("/saves/stundennachweis-monat-11.json", "{}");
    S.put("/saves/stundennachweis-konflikt-2026-lokal.json", "{}"); S.put("/saves/andere-datei.json", "{}");
    const A = await makeApp(S);
    const files = await A.dropboxListSaves();
    const plan = A.dbxCleanupPlan(files);
    ok(plan.legacyTotal === 620, "620 alte Einzel-Sicherungen erkannt");
    ok(plan.del.every(f=>A.dbxFileKind(f.name) === "legacy"), "nur alte Einzel-Sicherungen stehen zum Löschen an");
    const keptNames = new Set(files.filter(f=>!plan.del.includes(f)).map(f=>f.name));
    ok(["stundennachweis-aktuell.json","stundennachweis-tag-mo.json","stundennachweis-monat-11.json","stundennachweis-konflikt-2026-lokal.json","andere-datei.json"].every(n=>keptNames.has(n)), "aktuell, Tages-/Monats-Sicherung, Konflikt-Kopie und fremde Datei bleiben");
    const newest20 = files.filter(f=>A.dbxFileKind(f.name)==="legacy").sort((a,b)=>a.modified<b.modified?1:-1).slice(0,20);
    ok(newest20.every(f=>keptNames.has(f.name)), "die 20 neuesten bleiben");
    // je Tag bleibt die letzte
    const days = {}; files.filter(f=>A.dbxFileKind(f.name)==="legacy").forEach(f=>{ const d = f.modified.slice(0,10); if(!days[d] || f.modified > days[d].modified) days[d] = f; });
    ok(Object.values(days).every(f=>keptNames.has(f.name)), "pro Tag bleibt die letzte Sicherung (" + Object.keys(days).length + " Tage)");
    console.log("     → " + plan.del.length + " zu löschen, " + plan.keepCount + " bleiben");
    const res = await A.dbxDeleteFiles(plan.del, ()=>{});
    ok(res.ok === plan.del.length && res.failed === 0, "gelöscht: " + res.ok + ", Fehler: " + res.failed);
    ok(S.files.size === 620 - plan.del.length + 5, "danach " + S.files.size + " Dateien in Dropbox");
    const info = await A.dbxLoadStorageInfo(true);
    ok(info.files === S.files.size && info.quota && info.quota.allocated === 2147483648, "Speicher-Check liefert Anzahl, Größe und Konto-Kontingent");
  }

  // ===== 10) Änderung während des Hochladens geht nicht verloren =====
  console.log("10) Änderung während des Hochladens");
  {
    const S = makeServer(); S.folderExists = true; const A = await makeApp(S);
    await A.dbxCycle({ reason:"open" });
    A.get("entries")["a"] = { note:"1" }; A.bumpChange();
    const orig = S.fetch;
    S.fetch = async (u, i)=>{ if(u.endsWith("files/upload") && !S.hit){ S.hit = true; A.get("entries")["b"] = { note:"während upload" }; A.bumpChange(); } return orig(u, i); };
    await A.dbxCycle({ reason:"change" });
    ok(A.get("hasUnsavedChanges") === true, "zweite Änderung bleibt als „offen“ markiert");
    S.fetch = orig;
    await A.dbxCycle({ reason:"change" });
    ok(A.get("hasUnsavedChanges") === false && JSON.parse(S.files.get("/saves/stundennachweis-aktuell.json").content).entries.b, "wird beim nächsten Durchgang gespeichert");
  }

  // ===== 11) Hauptdatei extern gelöscht: lokaler Stand ist neuer → neu anlegen =====
  console.log("11) Hauptdatei wurde in Dropbox gelöscht");
  {
    const S = makeServer(); S.folderExists = true; const A = await makeApp(S);
    await A.dbxCycle({ reason:"open" });
    A.get("entries")["a"] = { note:"1" }; A.bumpChange(); await A.dbxCycle({ reason:"change" });
    S.files.delete("/saves/stundennachweis-aktuell.json");
    const r = await A.dbxCycle({ reason:"visible" });
    ok(r.ok && S.files.has("/saves/stundennachweis-aktuell.json") && A.get("entries")["a"], "lokaler Stand bleibt, Hauptdatei wird neu angelegt");
  }

  // ===== 12) Leerer lokaler Startzustand wird ohne Rückfrage durch Cloud-Stand ersetzt =====
  console.log("12) Leerer Startzustand + vorhandene Cloud-Daten");
  {
    const S = makeServer(); S.folderExists = true;
    S.put("/saves/stundennachweis-aktuell.json", JSON.stringify({ entries:{ "2026-12-02":{ blocks:[1], note:"cloud" } }, savedAt:"2026-12-03T09:00:00Z" }));
    const A = await makeApp(S);
    A.bumpChange();                                            // z.B. PLZ-Nachtrag beim Start → „dirty“, aber keine echten Einträge
    let asked = 0; A.setChoice(async ()=>{ asked++; return "later"; });
    const r = await A.dbxCycle({ reason:"open" });
    ok(r.ok && asked === 0 && A.get("entries")["2026-12-02"].note === "cloud", "Cloud-Stand ohne Rückfrage übernommen");
  }

  // ===== 13) Wochenplan: eigener Datenschlüssel, geht mit der Cloud hin und zurück, zählt als Inhalt =====
  console.log("13) Wochenplan (eigener Datenschlüssel)");
  {
    const S = makeServer(); S.folderExists = true;
    const A = await makeApp(S);
    await A.dbxCycle({ reason:"open" });
    A.get("WEEK_PLANS")["2026-12-01"] = "St. Georgen – Wohnung 4"; A.bumpChange();
    await A.dbxCycle({ reason:"change" });
    const saved = JSON.parse(S.files.get("/saves/stundennachweis-aktuell.json").content);
    ok(saved.weekPlans && saved.weekPlans["2026-12-01"] === "St. Georgen – Wohnung 4", "Wochenplan steckt in der Cloud-Datei unter „weekPlans“");
    ok(Object.keys(saved.entries || {}).length === 0, "Stundeneinträge bleiben davon unberührt");
    const B = await makeApp(S);
    await B.dbxCycle({ reason:"open" });
    ok(B.get("WEEK_PLANS")["2026-12-01"] === "St. Georgen – Wohnung 4", "zweites Gerät bekommt den Wochenplan");
    const C = await makeApp(S);
    C.get("WEEK_PLANS")["2026-12-02"] = "nur lokal"; C.bumpChange();
    let asked = 0; C.setChoice(async ()=>{ asked++; return "later"; });
    ok(C.localIsPristine() === false, "ein getippter Plan gilt als Inhalt (nicht „leer“)");
    await C.dbxCycle({ reason:"open" });
    ok(asked === 1 && C.get("WEEK_PLANS")["2026-12-02"] === "nur lokal", "bei abweichendem Cloud-Stand wird gefragt – der lokale Plan geht nicht still verloren");
    const D = await makeApp(S);
    D.get("WEEK_PLANS")["2026-12-03"] = "   \n  ";
    ok(D.localIsPristine() === true, "nur Leerzeichen im Plan zählen nicht als Inhalt");
  }

  // ===== 14) Arbeitskollegen: gehen mit der Cloud hin und zurück, zählen als Inhalt, alte Dateien bleiben unberührt =====
  console.log("14) Arbeitskollegen (eigener Datenschlüssel)");
  {
    const S = makeServer(); S.folderExists = true;
    const A = await makeApp(S);
    await A.dbxCycle({ reason:"open" });
    A.get("COLLEAGUES").push({ name:"Manfred" }, { name:"Kevin" });
    A.get("entries")["2026-12-01"] = { blocks:[{ start:"07:00", end:"12:00" }], colleagues:["Manfred", "Kevin"] }; A.bumpChange();
    await A.dbxCycle({ reason:"change" });
    const saved = JSON.parse(S.files.get("/saves/stundennachweis-aktuell.json").content);
    ok(Array.isArray(saved.colleagues) && saved.colleagues.length === 2 && saved.colleagues[0].name === "Manfred", "Kollegenliste steckt in der Cloud-Datei unter „colleagues“");
    ok(JSON.stringify(saved.entries["2026-12-01"].colleagues) === JSON.stringify(["Manfred", "Kevin"]), "Kollegen am Tag werden mit dem Eintrag gespeichert");
    const B = await makeApp(S);
    await B.dbxCycle({ reason:"open" });
    ok(B.get("COLLEAGUES").length === 2 && B.get("entries")["2026-12-01"].colleagues[1] === "Kevin", "zweites Gerät bekommt Liste und Tages-Kollegen");
    // Leerer Start + nur eine Kollegenliste lokal → zählt als Inhalt (nichts wird still überschrieben)
    const C = await makeApp(S);
    C.get("COLLEAGUES").push({ name:"Sepp" }); C.bumpChange();
    let asked = 0; C.setChoice(async ()=>{ asked++; return "later"; });
    ok(C.localIsPristine() === false, "eine angelegte Kollegenliste gilt als Inhalt (nicht „leer“)");
    await C.dbxCycle({ reason:"open" });
    ok(asked === 1 && C.get("COLLEAGUES").length === 1 && C.get("COLLEAGUES")[0].name === "Sepp", "bei abweichendem Cloud-Stand wird gefragt – die lokale Liste geht nicht still verloren");
    // Alte Cloud-Datei ohne „colleagues“ (ältere App-Version) darf die lokale Liste nicht leeren
    const S2 = makeServer(); S2.folderExists = true;
    S2.put("/saves/stundennachweis-aktuell.json", JSON.stringify({ entries:{ "2026-11-02":{ blocks:[{ start:"07:00", end:"15:00" }] } }, savedAt:"2026-12-03T09:00:00Z" }));
    const D = await makeApp(S2);
    D.get("COLLEAGUES").push({ name:"Hubert" });
    await D.dbxCycle({ reason:"open" });
    ok(D.get("COLLEAGUES").length === 1 && D.get("COLLEAGUES")[0].name === "Hubert", "Cloud-Datei ohne Kollegenfeld lässt die lokale Liste unverändert");
    ok(D.get("entries")["2026-11-02"] && D.get("entries")["2026-11-02"].colleagues === undefined, "alter Eintrag ohne Kollegen bleibt unverändert lesbar");
  }


  // ===== 15) Erster Kontakt mit einer Dropbox (keine bekannte Version): Cloud-Stand überschreibt lokale Einträge nie still =====
  console.log("15) Erster Kontakt ohne bekannte Version (neue Dropbox-App, frisch angemeldet, Datei geladen)");
  {
    const day = (note) => ({ blocks:[{ start:"07:00", end:"15:00" }], note });
    const cloud = (entries) => JSON.stringify({ entries, savedAt:"2026-12-03T09:00:00Z" });
    for(const choice of ["local", "remote", "later"]){
      const S = makeServer(); S.folderExists = true;
      S.put("/saves/stundennachweis-aktuell.json", cloud({ "2026-11-02":day("cloud") }));
      const A = await makeApp(S);
      A.get("entries")["2026-11-02"] = day("lokal");                              // KEIN bumpChange: lokal „sauber“, aber mit Einträgen und ohne bekannte Dropbox-Version
      ok(A.get("hasUnsavedChanges") === false && A.localIsPristine() === false, "[" + choice + "] Ausgangslage: lokal sauber, aber mit Einträgen");
      let asked = 0; A.setChoice(async ()=>{ asked++; return choice; });
      const r = await A.dbxCycle({ reason:"open" });
      const names = [...S.files.keys()];
      ok(asked === 1, "[" + choice + "] es wird gefragt (statt still zu überschreiben)");
      if(choice === "local") ok(JSON.parse(S.files.get("/saves/stundennachweis-aktuell.json").content).entries["2026-11-02"].note === "lokal" && names.some(n=>/konflikt.*dropbox/.test(n)), "[local] Dropbox = mein Stand, Cloud-Stand als Kopie aufgehoben");
      if(choice === "remote") ok(A.get("entries")["2026-11-02"].note === "cloud" && names.some(n=>/konflikt.*lokal/.test(n)), "[remote] Cloud-Stand geladen, mein Stand als Kopie aufgehoben");
      if(choice === "later") ok(A.get("entries")["2026-11-02"].note === "lokal" && !r.ok && JSON.parse(S.files.get("/saves/stundennachweis-aktuell.json").content).entries["2026-11-02"].note === "cloud", "[later] nichts überschrieben, nichts hochgeladen");
    }
    // Cloud hat dasselbe oder mehr → es geht nichts verloren → keine Rückfrage
    for(const [label, remoteEntries, extraDay] of [["gleicher Stand", { "2026-11-02":day("gleich") }, null], ["Cloud hat alles und mehr", { "2026-11-02":day("gleich"), "2026-11-03":day("extra") }, "2026-11-03"]]){
      const S = makeServer(); S.folderExists = true;
      S.put("/saves/stundennachweis-aktuell.json", cloud(remoteEntries));
      const A = await makeApp(S);
      A.get("entries")["2026-11-02"] = day("gleich");
      let asked = 0; A.setChoice(async ()=>{ asked++; return "later"; });
      const r = await A.dbxCycle({ reason:"open" });
      ok(r.ok && asked === 0, "[" + label + "] keine Rückfrage");
      ok(A.get("entries")["2026-11-02"].note === "gleich" && (!extraDay || A.get("entries")[extraDay].note === "extra"), "[" + label + "] Stand danach vollständig");
    }
    // Bekannte Version (normaler Betrieb mit zwei Geräten): anderes Gerät hat gespeichert → wie bisher still übernommen
    {
      const S = makeServer(); S.folderExists = true;
      const A = await makeApp(S);
      await A.dbxCycle({ reason:"open" });
      A.get("entries")["2026-11-02"] = day("A1"); A.bumpChange(); await A.dbxCycle({ reason:"change" });
      S.put("/saves/stundennachweis-aktuell.json", cloud({ "2026-11-02":day("von Gerät B") }));
      let asked = 0; A.setChoice(async ()=>{ asked++; return "later"; });
      const r = await A.dbxCycle({ reason:"visible" });
      ok(r.ok && asked === 0 && A.get("entries")["2026-11-02"].note === "von Gerät B", "bekannte Version: Änderung des anderen Geräts wird still übernommen (keine unnötigen Rückfragen)");
    }
  }

  console.log(failed ? "\n❌ " + failed + " Prüfungen fehlgeschlagen" : "\n✅ Alle Prüfungen bestanden");
  console.log("\nSync-Engine: " + passed + " bestanden, " + failed + " fehlgeschlagen");
  process.exit(failed ? 1 : 0);
})().catch(e=>{ console.error("TESTFEHLER", e); process.exit(2); });
