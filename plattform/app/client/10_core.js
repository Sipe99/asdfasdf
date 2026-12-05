  /* ---------- Speicher: nur Bequemlichkeit. PRO gilt NIE wegen dieser Werte allein, sondern nur mit der vom Server signierten Bestätigung ---------- */
  const K = {
    seen:"sn_pf_seen", cfg:"sn_pf_cfg", me:"sn_pf_me", clk:"sn_pf_clk", owner:"sn_pf_owner", warned:"sn_pf_warned",
    expSeen:"sn_pf_expseen", pendingSub:"sn_pf_pendingsub", dbxRep:"sn_pf_dbxrep", welcomed:"sn_pf_welcomed"
  };
  const store = {
    get(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } },
    set(k, v){ try{ localStorage.setItem(k, v); return true; }catch(e){ return false; } },
    del(k){ try{ localStorage.removeItem(k); }catch(e){} },
    getJson(k){ try{ const s = localStorage.getItem(k); return s ? JSON.parse(s) : null; }catch(e){ return null; } },
    setJson(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
  };
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
  const MIN_MS = 60000, HOUR_MS = 3600000, DAY_MS = 86400000;

  let active = false;      // true = ein Plattform-Server antwortet (oder hat hier schon einmal geantwortet) → Konten und PRO-Sperre gelten
  let cfg = null;          // letzte Antwort von /api/config
  let me = null;           // { user, entitlement, ticket, mfa } – zuletzt vom Server
  let tk = null;           // Daten des Tickets, aber NUR wenn die Signatur gestimmt hat
  let pubKey = null, pubKeyId = "";
  let remoteDone = false;
  let lastRefreshOk = 0;

  class PfError extends Error {
    constructor(code, message, status, data){ super(message); this.code = code; this.status = status || 0; this.data = data || null; }
  }

  /* ---------- Vertrauenswürdige Uhr: die Geräteuhr allein entscheidet nie. Rückwärts-Stellen bringt nichts (die Zeit läuft weiter),
     jede Antwort des Servers setzt die Uhr wieder auf die Serverzeit. ---------- */
  let clk = null, lastMono = null;
  (function loadClk(){ const c = store.getJson(K.clk); clk = c && typeof c.w === "number" && typeof c.t === "number" ? c : null; })();
  function monoNow(){ try{ return typeof performance !== "undefined" && performance.now ? performance.now() : null; }catch(e){ return null; } }
  function now(){
    const w = Date.now(), m = monoNow();
    if(!clk){ clk = { w, t:w }; }
    else{
      const dw = w - clk.w;
      const dm = (lastMono != null && m != null && m > lastMono) ? (m - lastMono) : 0;
      clk = { w, t: clk.t + Math.max(dw > 0 ? dw : 0, dm) };
    }
    lastMono = m;
    store.setJson(K.clk, clk);
    return clk.t;
  }
  function setServerTime(ms){
    if(typeof ms !== "number" || !isFinite(ms)) return;
    clk = { w:Date.now(), t:ms }; lastMono = monoNow();
    store.setJson(K.clk, clk);
  }

  /* ---------- Ticket prüfen (ECDSA P-256 mit dem öffentlichen Schlüssel des Servers) ---------- */
  function b64uBytes(s){
    s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
    while(s.length % 4) s += "=";
    const bin = atob(s), out = new Uint8Array(bin.length);
    for(let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function importKey(jwk){
    try{
      if(!(window.crypto && crypto.subtle)) return null;
      return await crypto.subtle.importKey("jwk", { kty:jwk.kty, crv:jwk.crv, x:jwk.x, y:jwk.y, ext:true }, { name:"ECDSA", namedCurve:"P-256" }, false, ["verify"]);
    }catch(e){ return null; }
  }
  async function setKey(jwk){
    if(!jwk || !jwk.x || !jwk.y){ pubKey = null; pubKeyId = ""; return; }
    const id = jwk.x + "." + jwk.y;
    if(pubKey && id === pubKeyId) return;
    pubKey = await importKey(jwk);
    pubKeyId = pubKey ? id : "";
  }
  async function verifyTicket(str){
    try{
      if(!pubKey || typeof str !== "string") return null;
      const parts = str.split(".");
      if(parts.length !== 2) return null;
      const ok = await crypto.subtle.verify({ name:"ECDSA", hash:"SHA-256" }, pubKey, b64uBytes(parts[1]), new TextEncoder().encode(parts[0]));
      if(!ok) return null;
      const p = JSON.parse(new TextDecoder().decode(b64uBytes(parts[0])));
      return p && p.v === 1 && typeof p.uid === "string" ? p : null;
    }catch(e){ return null; }
  }

  /* ---------- Berechtigung: genau eine Stelle entscheidet in der App, ob PRO gilt ---------- */
  function platformUsable(){ return active && !!cfg && cfg.configured !== false && !!cfg.ticketPublicKey; }
  function proState(){
    if(!platformUsable()) return { pro:true, reason:"off" };            // kein (fertiger) Server: App verhält sich wie Version 0.7
    if(!me) return { pro:false, reason:"anon" };
    if(!tk || tk.uid !== me.user.id) return { pro:false, reason:"unverified" };
    if(tk.env && cfg.environment && tk.env !== cfg.environment) return { pro:false, reason:"unverified" };
    const t = now();
    if(t >= tk.exp) return { pro:false, reason:"stale" };                // Offline-Frist abgelaufen → erst wieder online prüfen
    if(!tk.pro) return { pro:false, reason:"free" };
    if(tk.until != null && t >= tk.until) return { pro:false, reason:"expired" };
    return { pro:true, reason:"pro", source:tk.src, until:tk.until, permanent:tk.until == null };
  }
  function isPro(){ return proState().pro; }

  /* ---------- Anzeige-Zustand (Restzeit, Abo, Lizenz) ---------- */
  function trialTotalMs(){ return Math.max(1, Math.round(((cfg && cfg.trialHours) || 168) * HOUR_MS)); }
  function view(){
    const ps = proState();
    const ent = me && me.entitlement || null;
    const t = now();
    const out = { ps, mode:ps.reason, remaining:0, until:null, frac:0, source:null, sub:ent && ent.subscription || null, licenses:ent && ent.licenses || [] };
    if(ps.reason === "pro"){
      out.source = ps.source;
      out.until = ps.until;
      if(ps.source === "trial"){ out.mode = "trial"; out.remaining = Math.max(0, ps.until - t); out.frac = Math.min(1, out.remaining / trialTotalMs()); }
      else{ out.mode = "pro"; out.frac = 1; if(ps.until != null) out.remaining = Math.max(0, ps.until - t); }
    }else if(ps.reason === "free"){
      const tr = ent && ent.trial;
      out.mode = tr && tr.state === "expired" ? "expired" : "free";
    }
    return out;
  }
  function fmtRem(ms, long){
    ms = Math.max(0, ms);
    const d = Math.floor(ms / DAY_MS), h = Math.floor((ms % DAY_MS) / HOUR_MS), m = Math.floor((ms % HOUR_MS) / MIN_MS);
    if(long){
      if(d > 0) return d + (d === 1 ? " Tag " : " Tage ") + h + " Std " + m + " Min";
      if(h > 0) return h + " Std " + m + " Min";
      return m < 1 ? "weniger als 1 Minute" : m + " Min";
    }
    if(d > 0) return d + " T " + h + " Std";
    if(h > 0) return h + " Std " + m + " Min";
    return m < 1 ? "< 1 Min" : m + " Min";
  }
  function fmtDateTime(ms){
    if(ms == null) return "–";
    try{ return new Date(ms).toLocaleString("de-AT", { weekday:"short", day:"2-digit", month:"2-digit", year:"numeric", hour:"2-digit", minute:"2-digit" }).replace(",", ",") + " Uhr"; }
    catch(e){ return new Date(ms).toISOString(); }
  }
  function fmtDate(ms){
    if(ms == null) return "–";
    try{ return new Date(ms).toLocaleDateString("de-AT", { day:"2-digit", month:"2-digit", year:"numeric" }); }catch(e){ return new Date(ms).toISOString().slice(0, 10); }
  }
  function fmtEuro(cents){ return (Number(cents) / 100).toFixed(2).replace(".", ",") + " €"; }
  const LICENSE_LABELS = { LIFETIME:"LIFETIME PRO", ONE_YEAR:"ONE YEAR PRO", THIRTY_DAYS:"30 DAYS PRO", FRIEND:"FRIEND LICENSE", BETA:"BETA TESTER" };
  const SUB_STATUS = {
    active:{ t:"Aktiv", k:"" }, payment_failed:{ t:"Zahlung fehlgeschlagen", k:"warn" }, suspended:{ t:"Pausiert", k:"warn" },
    cancelled:{ t:"Gekündigt", k:"warn" }, expired:{ t:"Abgelaufen", k:"off" }, refunded:{ t:"Erstattet", k:"off" }, approval_pending:{ t:"Wartet auf PayPal", k:"warn" }
  };

  /* ---------- Verbindung zum Server ---------- */
  async function api(path, body, opts){
    opts = opts || {};
    const init = { method:body === undefined ? "GET" : "POST", credentials:"same-origin", cache:"no-store", headers:{ "Accept":"application/json" } };
    if(body !== undefined){ init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
    let res;
    try{ res = await fetch(path, init); }
    catch(e){ throw new PfError("network", "Keine Verbindung zum Server. Bitte Internet prüfen und noch einmal versuchen.", 0); }
    if(opts.raw) return res;
    let data = null;
    try{ data = await res.json(); }catch(e){ data = null; }
    if(!res.ok || !data || data.ok === false){
      throw new PfError((data && data.error) || ("http_" + res.status), (data && data.message) || ("Unerwartete Antwort vom Server (" + res.status + ")."), res.status, data);
    }
    return data;
  }

  /* ---------- Antwort des Servers übernehmen (me / login / confirm / redeem …) ---------- */
  const listeners = [];
  function onChange(fn){ listeners.push(fn); }
  function emit(){ listeners.forEach(fn=>{ try{ fn(); }catch(e){ console.error(e); } }); }
  async function applyMe(d){
    const wasPro = isPro(), wasUid = me && me.user && me.user.id;
    setServerTime(d.serverTime);
    const t = await verifyTicket(d.ticket);
    me = { user:d.user, entitlement:d.entitlement, ticket:d.ticket, mfa:!!d.mfa };
    tk = t && t.uid === d.user.id ? t : null;
    store.setJson(K.me, me);
    lastRefreshOk = Date.now();
    if(!tk && d.ticket) console.warn("Platform: Ticket konnte nicht geprüft werden (Schlüssel oder Signatur)");
    const nowPro = isPro();
    emit();
    if(wasPro !== nowPro || wasUid !== d.user.id) onProChanged(wasPro, nowPro);
  }
  async function clearMe(){
    const wasPro = isPro();
    me = null; tk = null;
    store.del(K.me);
    emit();
    if(wasPro) onProChanged(true, isPro());
  }
  async function refresh(){
    if(!active) return false;
    try{ await applyMe(await api("/api/me")); return true; }
    catch(e){
      if(e.status === 401 && me){ await clearMe(); }
      return false;                                   // offline oder Serverfehler: zwischengespeicherter Stand (mit Offline-Frist) bleibt
    }
  }
  function onProChanged(was, nowPro){
    try{ if(typeof updateSyncStatusUI === "function") updateSyncStatusUI(); }catch(e){}
    try{ if(typeof refreshMenuComputes === "function") refreshMenuComputes(); }catch(e){}
    if(!was && nowPro){
      // PRO frisch freigeschaltet: Cloud-Abgleich nachholen, falls eine Cloud verbunden ist
      try{ if(typeof isDropboxConnected === "function" && isDropboxConnected()) dbxCycle({ reason:"open" }); }catch(e){}
    }
    if(was && !nowPro) maybeShowExpired();
  }

  /* ---------- Start ---------- */
  async function fetchConfig(){
    if(!/^https?:$/.test(location.protocol)) return { state:"none" };      // lokale Datei (file://) u. Ä.: dort gibt es keinen Plattform-Server – gar nicht erst anfragen (keine Konsolenfehler)
    try{
      const res = await fetch("/api/config", { cache:"no-store", credentials:"same-origin" });
      const ct = String(res.headers.get("content-type") || "");
      if(res.status === 404 || res.status === 405 || !/json/i.test(ct)) return { state:"none" };
      let j = null; try{ j = await res.json(); }catch(e){ return { state:"none" }; }
      if(j && j.ok && j.platform === true) return { state:"platform", cfg:j };
      if(j && j.ok === false) return { state:"error", message:j.message || "Der Server meldet einen Fehler.", code:j.error };
      return { state:"none" };
    }catch(e){ return { state:"offline" }; }
  }
  // Schnell und ohne Netz: gespeicherten Stand laden, damit die Sperren sofort richtig sind (vor dem ersten Cloud-Abgleich der App)
  async function bootLocal(){
    try{
      if(store.get(K.seen) === "1"){
        const c = store.getJson(K.cfg);
        if(c){
          cfg = c; active = true;
          await setKey(cfg.ticketPublicKey);
          const m = store.getJson(K.me);
          if(m && m.user && m.ticket){ me = m; tk = await verifyTicket(m.ticket); if(tk && tk.uid !== me.user.id) tk = null; }
        }
      }
    }catch(e){ console.error("Platform.bootLocal", e); }
    if(active) installUi();
  }
  async function bootRemote(){
    try{
      const c = await fetchConfig();
      if(c.state === "none"){
        if(active){ active = false; cfg = null; me = null; tk = null; store.del(K.seen); store.del(K.cfg); store.del(K.me); uninstallUi(); emit(); }
        remoteDone = true;
        return;
      }
      if(c.state === "platform"){
        cfg = c.cfg;
        store.set(K.seen, "1"); store.setJson(K.cfg, cfg);
        await setKey(cfg.ticketPublicKey);
        if(!active){ active = true; installUi(); }
        if(cfg.serverTime) setServerTime(cfg.serverTime);
      }
      if(c.state === "error" && active) toast(c.message, 6000);
      if(!active){ remoteDone = true; return; }
      remoteDone = true;
      await refresh();                                  // zuerst die Sitzung (Cookie) prüfen – auch die Rückkehr von PayPal muss wissen, wer angemeldet ist
      if(me) await ensureOwner();                       // (bei Konto-Wechsel lädt die Seite neu – die Adresse mit ?paypal=… bleibt dafür unberührt)
      await handleUrl();
      emit();
      startTimers();
      if(!maybeWelcomeBack()) maybeShowExpired();
      resumePendingSub();
    }catch(e){ console.error("Platform.bootRemote", e); remoteDone = true; }
  }

  let timers = null;
  function startTimers(){
    if(timers) return;
    timers = {
      tick: setInterval(()=>{ try{ tick(); }catch(e){ console.error(e); } }, 15000),
      refresh: setInterval(()=>{ if(document.visibilityState === "visible") refresh(); }, 10 * MIN_MS)
    };
    document.addEventListener("visibilitychange", ()=>{ if(document.visibilityState === "visible" && active){ tick(); if(Date.now() - lastRefreshOk > 60000) refresh(); } });
    window.addEventListener("online", ()=>{ if(active) refresh(); });
  }
  let lastMode = "";
  function tick(){
    if(!active) return;
    const v = view();
    if(lastMode && lastMode !== v.mode && (lastMode === "trial" || lastMode === "pro") && v.mode !== "trial" && v.mode !== "pro"){ onProChanged(true, false); }
    lastMode = v.mode;
    updatePill();
    updateLiveViews();
    warnSoon(v);
    // frühzeitig neu bestätigen lassen, bevor die Offline-Frist des Tickets abläuft
    if(tk && me && tk.exp - now() < 12 * HOUR_MS && Date.now() - lastRefreshOk > 5 * MIN_MS) refresh();
  }
  function warnSoon(v){
    if(v.mode !== "trial") return;
    const step = v.remaining <= HOUR_MS ? "1h" : (v.remaining <= DAY_MS ? "24h" : "");
    if(!step) return;
    const w = store.getJson(K.warned) || {};
    const key = String(v.until);
    if(w.key === key && (w.step === "1h" || w.step === step)) return;      // jede Stufe nur einmal melden
    store.setJson(K.warned, { key, step });
    toast("Deine PRO-Testphase endet in " + fmtRem(v.remaining, true) + ".", 5000);
  }
  // Beide Hinweise geben sofort zurück, ob gleich ein Fenster erscheint (dann braucht es keine zusätzliche Einblendung)
  function maybeShowExpired(){
    const v = view();
    if(v.mode !== "expired" && v.mode !== "free") return false;
    const tr = me && me.entitlement && me.entitlement.trial;
    const marker = tr && tr.endsAt ? String(tr.endsAt) : "";
    if(!marker || store.get(K.expSeen) === marker) return false;
    store.set(K.expSeen, marker);
    setTimeout(()=>{ if(!UI.open) go("pro", { expiredNotice:true }, { root:true }); }, 600);
    return true;
  }
  function maybeWelcomeBack(){
    if(!me) return false;
    const v = view();
    if(v.mode === "trial" && !store.get(K.welcomed + "_" + me.user.id)){
      store.set(K.welcomed + "_" + me.user.id, "1");
      if(!UI.open) setTimeout(()=>go("pro", { welcome:true }, { root:true }), 500);
      return true;
    }
    return false;
  }
