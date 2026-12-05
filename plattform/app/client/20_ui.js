  /* ---------- Fenster (Sheet) und Hilfen ---------- */
  function toast(m, ms){ try{ showToast(m, ms); }catch(e){ console.log(m); } }
  function $pf(id){ return document.getElementById(id); }
  const UI = { open:false, stack:[], bound:false, onEsc:null };
  const SCREENS = {};

  function showSheet(){
    const ov = $pf("pf-overlay"); if(!ov) return;
    ov.classList.add("open"); ov.setAttribute("aria-hidden", "false"); UI.open = true;
  }
  function hideSheet(){
    const ov = $pf("pf-overlay");
    if(ov){ ov.classList.remove("open"); ov.setAttribute("aria-hidden", "true"); }
    UI.open = false; UI.stack = [];
    const b = $pf("pf-body"); if(b) setTimeout(()=>{ if(!UI.open) b.innerHTML = ""; }, 400);
  }
  function go(screen, params, o){
    if(!active && screen !== "legal") return;
    o = o || {};
    if(o.root) UI.stack = [];
    if(o.replace) UI.stack.pop();
    UI.stack.push({ screen, params:params || {}, mode:null });
    showSheet();                                   // zuerst „offen“ markieren: Bildschirme mit Hintergrund-Abfragen (z. B. PayPal-Rückkehr) prüfen das beim Start
    renderScreen();
    const first = $pf("pf-body").querySelector("input:not([type=hidden]):not([type=checkbox]), textarea");
    if(first && !(params && params.noFocus) && window.matchMedia && !window.matchMedia("(pointer:coarse)").matches) setTimeout(()=>{ try{ first.focus(); }catch(e){} }, 380);
  }
  function back(){
    UI.stack.pop();
    if(!UI.stack.length){ hideSheet(); return; }
    renderScreen();
  }
  function renderScreen(){
    const top = UI.stack[UI.stack.length - 1];
    if(!top) return;
    const fn = SCREENS[top.screen];
    if(!fn){ hideSheet(); return; }
    const body = $pf("pf-body");
    let v;
    try{ v = fn(top.params, top); }
    catch(e){ console.error("Platform: Bildschirm", top.screen, e); v = { title:"Fehler", html:'<div class="pf-msg err">Dieser Bildschirm konnte nicht geladen werden. Bitte schließen und noch einmal öffnen.</div>' }; }
    $pf("pf-title").textContent = v.title || "";
    $pf("pf-back").hidden = UI.stack.length < 2;
    body.innerHTML = v.html || "";
    body.scrollTop = 0;
    if(v.bind){ try{ v.bind(body); }catch(e){ console.error("Platform: bind", top.screen, e); } }
  }

  /* ---------- Rückfrage-Fenster (liegt über dem Sheet) ---------- */
  function ask(o){
    return new Promise(resolve=>{
      const host = document.querySelector(".device") || document.body;
      const ov = document.createElement("div");
      ov.className = "warning-overlay pf-dialog-ov";
      const box = document.createElement("div");
      box.className = "warning-box";
      box.setAttribute("role", "alertdialog"); box.setAttribute("aria-modal", "true");
      box.innerHTML = '<div class="warning-text" style="font-weight:800; margin-bottom:8px;">' + esc(o.title || "") + '</div>' +
        '<div style="font-size:12.5px; color:var(--text-soft); line-height:1.55; margin-bottom:16px;">' + (o.html || esc(o.text || "")) + '</div><div class="pf-dlg-actions"></div>';
      const actions = box.querySelector(".pf-dlg-actions");
      (o.buttons || []).forEach((b, i)=>{
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = b.primary ? "primary-btn" : "secondary-btn";
        btn.style.marginTop = i === 0 ? "0" : "8px";
        if(b.danger){ btn.style.background = "var(--cat-krank)"; btn.style.boxShadow = "none"; btn.style.color = "#fff"; }
        btn.textContent = b.label;
        if(b.value != null) btn.dataset.value = String(b.value);
        btn.onclick = ()=>{ ov.classList.remove("open"); setTimeout(()=>ov.remove(), 320); resolve(b.value); };
        actions.appendChild(btn);
      });
      ov.appendChild(box);
      host.appendChild(ov);
      requestAnimationFrame(()=>ov.classList.add("open"));
    });
  }

  /* ---------- Formulare ---------- */
  function formObj(f){
    const o = {};
    new FormData(f).forEach((v, k)=>{ o[k] = typeof v === "string" ? v : ""; });
    f.querySelectorAll("input[type=checkbox]").forEach(c=>{ o[c.name] = c.checked; });
    return o;
  }
  function setMsg(root, kind, text, asHtml){
    const m = root.querySelector("[data-pf-msg]");
    if(!m) return;
    m.className = "pf-msg" + (text ? " " + kind : "");
    if(asHtml) m.innerHTML = text || ""; else m.textContent = text || "";
    if(text){ try{ m.scrollIntoView({ block:"nearest", behavior:"smooth" }); }catch(e){} }
  }
  function onSubmit(root, name, fn){
    const f = root.querySelector('form[data-pf-form="' + name + '"]');
    if(!f) return;
    f.addEventListener("submit", async e=>{
      e.preventDefault();
      if(f.dataset.busy) return;
      f.dataset.busy = "1";
      const btn = f.querySelector('button[type="submit"]');
      const old = btn ? btn.innerHTML : "";
      if(btn){ btn.disabled = true; btn.innerHTML = '<span class="pf-spin"></span>Bitte warten …'; }
      try{ await fn(formObj(f), f); }
      catch(err){ setMsg(root, "err", err && err.message ? err.message : "Das hat nicht geklappt. Bitte noch einmal versuchen."); }
      finally{ delete f.dataset.busy; if(btn && btn.isConnected){ btn.disabled = false; btn.innerHTML = old; } }
    });
  }
  function onClick(root, sel, fn){
    root.querySelectorAll(sel).forEach(n=>{
      n.addEventListener("click", async e=>{
        e.preventDefault();
        if(n.dataset.busy) return;
        n.dataset.busy = "1";
        const old = n.innerHTML, dis = n.disabled;
        try{ await fn(n, e); }
        catch(err){ setMsg(root, "err", err && err.message ? err.message : "Das hat nicht geklappt. Bitte noch einmal versuchen."); }
        finally{ delete n.dataset.busy; if(n.isConnected){ n.disabled = dis; if(n.dataset.keepLabel !== "1") n.innerHTML = old; } }
      });
    });
  }
  function busyBtn(btn, text){ if(btn){ btn.disabled = true; btn.innerHTML = '<span class="pf-spin"></span>' + esc(text || "Bitte warten …"); btn.dataset.keepLabel = "1"; } }
  function field(label, name, type, o){
    o = o || {};
    const id = "pf-f-" + name + (o.idSuffix || "");
    return '<label class="pf-label" for="' + id + '">' + esc(label) + '</label>' +
      '<input class="pf-input' + (o.cls ? " " + o.cls : "") + '" id="' + id + '" name="' + name + '" type="' + (type || "text") + '"' +
      (o.value != null ? ' value="' + esc(o.value) + '"' : "") + (o.auto ? ' autocomplete="' + o.auto + '"' : ' autocomplete="off"') +
      (o.mode ? ' inputmode="' + o.mode + '"' : "") + (o.max ? ' maxlength="' + o.max + '"' : "") + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : "") +
      (o.required ? " required" : "") + ' autocapitalize="off" autocorrect="off" spellcheck="false">' +
      (o.help ? '<div class="pf-help">' + o.help + '</div>' : "");
  }
  function validEmailClient(s){ return /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(String(s || "").trim()); }

  /* ---------- Kopfzeile: kleine Pille mit Status/Restzeit ---------- */
  function pillInfo(){
    const v = view();
    switch(v.mode){
      case "anon": return { t:"Anmelden", c:"", title:"Anmelden oder registrieren – 7 Tage PRO kostenlos testen" };
      case "trial": return { t:"PRO-Test · " + fmtRem(v.remaining), c:"trial", title:"Deine kostenlose PRO-Testphase – tippen für Details" };
      case "pro":
        if(v.sub && v.sub.status === "payment_failed") return { t:"PRO · Zahlung prüfen", c:"warn", title:"Die letzte Zahlung ist fehlgeschlagen" };
        return { t:"PRO", c:"pro", title:"PRO ist aktiv" };
      case "expired": return { t:"Free · PRO holen", c:"free", title:"Testphase abgelaufen – PRO freischalten" };
      case "free": return { t:"Free · PRO holen", c:"free", title:"PRO freischalten" };
      case "stale": return { t:"Online prüfen", c:"warn", title:"Bitte mit dem Internet verbinden, damit PRO geprüft werden kann" };
      default: return { t:"Konto prüfen", c:"warn", title:"Bitte Konto prüfen" };
    }
  }
  function updatePill(){
    const b = $pf("pf-pill");
    if(!b) return;
    const p = pillInfo();
    const html = '<span class="pf-dot"></span>' + esc(p.t);
    if(b.dataset.h !== html){ b.innerHTML = html; b.dataset.h = html; }
    b.className = "pf-pill" + (p.c ? " " + p.c : "");
    b.title = p.title || "";
    b.setAttribute("aria-label", p.title || p.t);
  }
  // Mit Plattform-Server: echte Datei-Symbole (PNG) und Manifest vom Server statt der eingebetteten Ersatz-Symbole (wichtig für „Zum Home-Bildschirm“ am iPhone)
  function swapPwaLinks(on){
    [["link[rel='manifest']", "/manifest.webmanifest"], ["link[rel='apple-touch-icon']", "/apple-touch-icon.png"], ["link[rel='icon']", "/favicon.png"]].forEach(pair=>{
      try{
        const el = document.querySelector(pair[0]); if(!el) return;
        if(on){
          if(!el.hasAttribute("data-pf-orig")){ el.setAttribute("data-pf-orig", el.getAttribute("href") || ""); el.setAttribute("data-pf-orig-type", el.getAttribute("type") || ""); }
          el.setAttribute("href", pair[1]);
          if(pair[0].indexOf("icon") > 0) el.setAttribute("type", "image/png");
        }else if(el.hasAttribute("data-pf-orig")){
          el.setAttribute("href", el.getAttribute("data-pf-orig"));
          const t = el.getAttribute("data-pf-orig-type"); if(t) el.setAttribute("type", t); else el.removeAttribute("type");
          el.removeAttribute("data-pf-orig"); el.removeAttribute("data-pf-orig-type");
        }
      }catch(e){}
    });
  }
  function installUi(){
    if(!document.getElementById("pf-overlay")) return;
    swapPwaLinks(true);
    const brand = document.querySelector("header.appbar .brand");
    if(brand && !$pf("pf-pill")){
      // Status-Pille unter dem Seitentitel (eigene Zeile): schiebt weder die Cloud-Anzeige noch das Menü aus der Kopfzeile
      const b = document.createElement("button");
      b.type = "button"; b.id = "pf-pill"; b.className = "pf-pill";
      b.addEventListener("click", ()=>{ go(me ? "pro" : "auth", {}, { root:true }); });
      brand.appendChild(b);
    }
    if(!UI.bound){
      UI.bound = true;
      // Die App-Hülle darf auch nicht nach oben/unten verrutschen (der Browser „scrollt nach“, wenn ein Eingabefeld in einem Fenster angetippt wird, während die Tastatur offen ist)
      try{ const dev = document.querySelector(".device"); if(dev) dev.addEventListener("scroll", ()=>{ if(dev.scrollTop) dev.scrollTop = 0; }, { passive:true }); }catch(e){}
      $pf("pf-close").addEventListener("click", hideSheet);
      $pf("pf-back").addEventListener("click", back);
      $pf("pf-overlay").addEventListener("click", e=>{ if(e.target === $pf("pf-overlay")) hideSheet(); });
      document.addEventListener("keydown", e=>{ if(e.key === "Escape" && UI.open){ const dlg = document.querySelector(".pf-dialog-ov.open"); if(!dlg) hideSheet(); } });
    }
    updatePill();
  }
  function uninstallUi(){
    hideSheet();
    swapPwaLinks(false);
    const b = $pf("pf-pill");
    if(b && b.parentNode) b.remove();
  }
  // Zahlen im geöffneten Fenster (Ring, Restzeit) laufend aktualisieren, ohne Eingaben zu stören
  function ringParts(v){
    if(v.mode === "trial"){
      const d = Math.floor(v.remaining / DAY_MS), h = Math.floor((v.remaining % DAY_MS) / HOUR_MS), m = Math.floor((v.remaining % HOUR_MS) / MIN_MS);
      if(d > 0) return { big:d + (d === 1 ? " Tag" : " Tage"), small:h + " Std " + m + " Min" };
      if(h > 0) return { big:h + " Std", small:m + " Min" };
      return { big:m < 1 ? "< 1 Min" : m + " Min", small:"bis zum Ende" };
    }
    if(v.mode === "anon") return { big:Math.round(trialTotalMs() / DAY_MS) + " Tage", small:"gratis testen" };
    if(v.mode === "pro") return { big:"PRO", small:v.ps && v.ps.permanent ? "unbegrenzt" : (v.until ? "bis " + fmtDate(v.until) : "aktiv") };
    return { big:"0", small:"Tage übrig" };
  }
  const RING_C = 2 * Math.PI * 66;
  function updateLiveViews(){
    if(!UI.open) return;
    const v = view();
    const top = UI.stack[UI.stack.length - 1];
    if(top && top.screen === "pro" && top.mode && top.mode !== v.mode){ renderScreen(); return; }
    const parts = ringParts(v);
    document.querySelectorAll("#pf-body [data-pf-live]").forEach(n=>{
      const k = n.dataset.pfLive;
      if(k === "big"){ n.textContent = parts.big; n.classList.toggle("pf-long", parts.big.length > 6); }
      else if(k === "small") n.textContent = parts.small;
      else if(k === "bar") n.style.strokeDashoffset = String(RING_C * (1 - v.frac));
      else if(k === "until") n.textContent = fmtDateTime(v.until);
      else if(k === "remlong") n.textContent = fmtRem(v.remaining, true);
    });
  }
