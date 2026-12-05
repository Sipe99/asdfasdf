  /* ---------- Einbindung in die bestehende App: Menü, KI, Cloud-Hinweis, Rechtstexte ---------- */
  function statusText(){
    if(!active) return "";
    const v = view();
    switch(v.mode){
      case "anon": return "Nicht angemeldet";
      case "trial": return "PRO-Testphase · noch " + fmtRem(v.remaining);
      case "pro": return v.source === "subscription" ? "PRO-Abo aktiv" : (v.ps.permanent ? "PRO-Lizenz (unbegrenzt)" : "PRO-Lizenz bis " + fmtDate(v.until));
      case "expired": return "Testphase abgelaufen";
      case "free": return "Kostenlose Version";
      case "stale": return "PRO online prüfen";
      default: return "Konto prüfen";
    }
  }
  function devEnv(){ return !!(active && cfg && (cfg.environment === "staging" || cfg.environment === "test")); }   // Entwickler-Modus: nur in der Testumgebung, in der Produktion nie
  function accountCategory(){
    const items = [{ id:"pf-status", label:"Status", type:"info", compute:"pfStatus" }];
    if(!me){
      items.push({ id:"pf-login", label:"Anmelden / Registrieren", type:"action", action:"pfAuth" });
      items.push({ id:"pf-pro", label:"7 Tage PRO kostenlos testen", type:"action", action:"pfPro" });
      items.push({ id:"pf-code", label:"Aktivierungscode einlösen", type:"action", action:"pfRedeem" });
    }else{
      items.push({ id:"pf-who", label:"Angemeldet als", type:"info", staticText:esc(me.user.email) });
      items.push({ id:"pf-pro", label:"PRO &amp; Abo", type:"action", action:"pfPro" });
      items.push({ id:"pf-code", label:"Aktivierungscode einlösen", type:"action", action:"pfRedeem" });
      items.push({ id:"pf-account", label:"Konto &amp; Sicherheit", type:"action", action:"pfAccount" });
      if(me.user.role === "admin") items.push({ id:"pf-admin", label:"Admin-Bereich", type:"action", action:"pfAdmin" });
    }
    if(devEnv()) items.push({ id:"pf-dev", label:'Entwickler-Modus<span class="pf-tag">TEST</span>', type:"action", action:"pfDev" });
    if(me) items.push({ id:"pf-logout", label:"Abmelden", type:"action", action:"pfLogout", danger:true });
    return { id:"konto", icon:"profil", title:"Konto &amp; PRO", items };
  }
  const PRO_ITEMS = { "da-sync":1, "da-cloudbackups":1, "da-pdf":1, "da-fotopdf":1, "da-excel":1, "ki-open":1 };
  function menuCategories(cats){
    if(!active) return cats;
    const pro = isPro();
    const out = [accountCategory()];
    cats.forEach(cat=>{
      if(cat.id === "deploy" && !(me && me.user.role === "admin")) return;               // Veröffentlichen/Update: nur für Administratoren
      if(!pro && cat.items.some(it=>PRO_ITEMS[it.id])){
        out.push(Object.assign({}, cat, { items:cat.items.map(it=>PRO_ITEMS[it.id] ? Object.assign({}, it, { label:it.label + '<span class="pf-tag">PRO</span>' }) : it) }));
        return;
      }
      out.push(cat);
    });
    return out;
  }
  const LEGAL_PAGES = { impressum:"impressum.html", datenschutz:"datenschutz.html", agb:"agb.html" };
  function legalRedirect(page){
    if(!active || !LEGAL_PAGES[page]) return false;
    window.open("/legal/" + LEGAL_PAGES[page], "_blank", "noopener");
    return true;
  }

  /* ---- KI Einfüllen über den Server (nur mit PRO; die Sperre liegt zusätzlich auf dem Server) ---- */
  function aiOwnWorker(){ try{ return !!String(APP_SETTINGS.aiWorkerUrl || "").trim(); }catch(e){ return false; } }
  function aiViaPlatform(){ return !!(active && cfg && cfg.aiEnabled && !aiOwnWorker()); }
  function aiStatusText(){
    if(!active || aiOwnWorker() || !(cfg && cfg.aiEnabled)) return null;
    return isPro() ? "✓ In PRO enthalten" : "Gesperrt – PRO nötig";
  }
  // Auswertung über den Server. Antwortformat = wie beim bisherigen Worker (entries, warnings, provider, model).
  // Fehler werden als { aiPf:true, title, text } geworfen; die App zeigt sie in ihrem KI-Fenster an.
  async function aiCall(body, signal){
    let res;
    try{ res = await fetch("/api/ai", { method:"POST", credentials:"same-origin", cache:"no-store", headers:{ "Content-Type":"application/json", "Accept":"application/json" }, body:JSON.stringify(body), signal }); }
    catch(e){
      if(e && e.name === "AbortError") throw e;
      throw { aiPf:true, title:"Keine Verbindung zum Server", text:"Bitte Internetverbindung prüfen und noch einmal versuchen." };
    }
    let data = null;
    try{ data = await res.json(); }catch(e){ data = null; }
    if(res.ok && data && data.ok !== false && !data.error){ if(data.serverTime) setServerTime(data.serverTime); return data; }
    const code = data && data.error, msg = data && data.message;
    if(res.status === 401){ refresh(); throw { aiPf:true, title:"Bitte anmelden", text:"Deine Anmeldung ist abgelaufen. Melde dich neu an, dann geht es weiter." }; }
    if(res.status === 402 || code === "pro_required"){ refresh(); throw { aiPf:true, title:"PRO nötig", text: msg || "KI Einfüllen gehört zu PRO." }; }
    if(code === "ai_limit") throw { aiPf:true, title:"Tageslimit erreicht", text: msg || "Das Tageslimit für die KI ist erreicht." };
    if(code === "too_long") throw { aiPf:true, title:"Text zu lang", text: msg || "Bitte in Teilen auswerten." };
    throw { aiPf:true, title:"KI-Dienst meldet einen Fehler", text: msg || ("Unerwartete Antwort (Fehler " + res.status + "). Bitte später noch einmal versuchen.") };
  }
  // true = wurde hier behandelt (Hinweis/Panel gezeigt); false = der bisherige Einrichtungs-Assistent soll öffnen
  function openAiPanel(){
    if(!active) return false;
    if(!gate("ai")) return true;
    if(!(cfg && cfg.aiEnabled) || aiOwnWorker()) return false;
    const html = '<div data-pf-msg class="pf-msg"></div>' +
      '<div class="pf-card"><h3>KI ist in PRO enthalten</h3><p>„KI Einfüllen“ läuft über den Server dieser App. Du musst nichts einrichten – kein Worker, kein Schlüssel.</p>' +
      '<button type="button" class="primary-btn" data-pf="aitest" style="margin-top:0;">Verbindung testen</button>' +
      '<button type="button" class="secondary-btn" data-pf="aitry">KI Einfüllen ausprobieren</button></div>' +
      '<div class="pf-card"><h3>Eigenen KI-Dienst nutzen (optional)</h3><p>Für Fortgeschrittene: Wenn du lieber einen eigenen Cloudflare-Worker mit eigenem Schlüssel betreibst, führt dich der Assistent Schritt für Schritt durch die Einrichtung.</p>' +
      '<button type="button" class="secondary-btn" data-pf="aiown" style="margin-top:0;">Einrichtungs-Assistent öffnen</button></div>';
    openMenuSub("KI-Kopplung", html);
    const root = document.getElementById("menu-sub-body");
    onClick(root, '[data-pf="aitest"]', async ()=>{
      const r = await api("/api/ai", { test:true });
      setMsg(root, "ok", "Bereit. Anbieter: " + (r.provider === "cloudflare" ? "Cloudflare Workers AI" : r.provider === "openai" ? "OpenAI" : r.provider) + (r.model ? " · Modell: " + r.model : "") + ".");
    });
    onClick(root, '[data-pf="aitry"]', async ()=>{ closeMenuSub(); closeMenu(); setTimeout(()=>openAiSheet({}), 300); });
    onClick(root, '[data-pf="aiown"]', async ()=>{ closeMenuSub(); aiwOpen(); });
    return true;
  }

  /* ---- Cloud-Abgleich pausiert (PRO fehlt): Hinweis im Status-Fenster ---- */
  function syncBlockedStatus(){
    if(!active || isPro()) return null;
    return { cls:"offline", title:"Pausiert – PRO nötig", detail:"Der Cloud-Abgleich ist pausiert, weil PRO nicht aktiv ist. Deine Daten bleiben auf diesem Gerät und in der Cloud unverändert erhalten. Mit PRO läuft der Abgleich sofort weiter." };
  }

  /* ---------- Links aus E-Mails und die Rückkehr von PayPal: ?verify=…  ?reset=…  ?paypal=return|cancel ---------- */
  function cleanUrl(keys){
    try{
      const u = new URL(location.href);
      keys.forEach(k=>u.searchParams.delete(k));
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);    // nur die eigenen Parameter entfernen (Cloud-Anmeldungen brauchen ihre)
    }catch(e){}
  }
  async function handleUrl(){
    let sp;
    try{ sp = new URLSearchParams(location.search); }catch(e){ return; }
    const verify = sp.get("verify"), reset = sp.get("reset"), pp = sp.get("paypal");
    if(verify){ cleanUrl(["verify"]); go("verify", { token:verify }, { root:true }); return; }
    if(reset){ cleanUrl(["reset"]); go("reset", { token:reset }, { root:true }); return; }
    if(pp === "return"){
      const sub = sp.get("subscription_id") || "";
      cleanUrl(["paypal", "subscription_id", "ba_token", "token"]);
      await handlePaypalReturn(sub);
      return;
    }
    if(pp === "cancel"){
      cleanUrl(["paypal", "ba_token", "token"]);
      store.del(K.pendingSub);
      toast("Zahlung abgebrochen – es wurde nichts berechnet.", 5000);
    }
  }

  /* ---------- Dateien von außen (Cloud, Sicherung, „Daten hochladen“) ----------
     Mit aktivem Plattform-Konto wird die KI-Adresse (aiWorkerUrl) NIE aus einer Datei übernommen: Die KI läuft über den eigenen Server, und eine veränderte Cloud-Datei
     könnte sonst die Texte der Nutzerin / des Nutzers an einen fremden Server umleiten. Ohne Plattform bleibt es wie in Version 0.7 (Adresse wandert mit der Datei). */
  function importSettings(incoming, current){
    if(!active || !incoming || typeof incoming !== "object") return incoming;
    const out = Object.assign({}, incoming);
    if("aiWorkerUrl" in out){ if(current && "aiWorkerUrl" in current) out.aiWorkerUrl = current.aiWorkerUrl; else delete out.aiWorkerUrl; }
    return out;
  }

  /* ---------- Hilfen für Tests (nur lesend) ---------- */
  function debugState(){
    const v = view();
    return { active, platformUsable:platformUsable(), mode:v.mode, remaining:v.remaining, pro:proState().pro, reason:proState().reason, user:me ? me.user.email : null, role:me ? me.user.role : null,
      trusted:clk ? clk.t : null, ticket:tk ? { uid:tk.uid, pro:tk.pro, src:tk.src, until:tk.until, exp:tk.exp } : null, owner:store.get(K.owner), aiOwnWorker:aiOwnWorker(), aiViaPlatform:aiViaPlatform() };
  }

  onChange(()=>{
    updatePill();
    try{
      const ov = document.getElementById("menu-overlay");
      if(ov && ov.classList.contains("open") && typeof renderMenuDrawer === "function") renderMenuDrawer();
      else if(typeof refreshMenuComputes === "function") refreshMenuComputes();
    }catch(e){}
  });

  return {
    bootLocal, bootRemote,
    active:()=>active, isPro, proState, view, gate, refresh,
    syncAllowed:()=>!active || isPro(),
    menuCategories, statusText, legalRedirect, aiViaPlatform, aiStatusText, aiCall, openAiPanel, syncBlockedStatus, syncUiChanged, importSettings,
    openAuth:(tab)=>go("auth", { tab:tab === "register" ? "register" : "login" }, { root:true }),
    openPro:()=>go(me ? "pro" : "auth", {}, { root:true }),
    openRedeem:()=>go(me ? "redeem" : "auth", {}, { root:true }),
    openAccount:()=>go(me ? "account" : "auth", {}, { root:true }),
    openAdmin:()=>openAdmin().catch(e=>toast(e.message)),
    openDev:()=>{ if(devEnv()) window.location.assign("/entwickler"); },
    logout,
    wipeAllowed:()=>!window.__pfWiping,
    debug:debugState
  };
