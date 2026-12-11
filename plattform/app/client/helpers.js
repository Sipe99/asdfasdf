  /* ---------- v0.8: kleine Verbindungsstücke zwischen der bestehenden App und dem Plattform-Modul ---------- */
  function __pfMenu(){ return (__pf && __pf.active()) ? __pf.menuCategories(MENU_STRUCTURE) : MENU_STRUCTURE; }
  function __pfGate(feature){ return !__pf || __pf.gate(feature); }                       // true = erlaubt; sonst wurde der PRO-Hinweis gezeigt
  function __pfSyncPaused(){ return !!(__pf && !__pf.syncAllowed() && syncMode && syncMode !== "local-fs"); }
  function __pfLockedHint(el, text, feature){
    if(!el || !__pf || !__pf.active() || __pf.isPro()) return false;
    el.innerHTML = '<div class="pdf-strip-hint">' + text + '</div><button type="button" class="secondary-btn" data-pf-lock="' + feature + '" style="margin-top:8px;">PRO ansehen</button>';
    const b = el.querySelector("[data-pf-lock]");
    if(b) b.onclick = ()=>__pf.gate(feature);
    return true;
  }
  // Bilder, die nicht laden (ersetzt die früheren onerror-Attribute: die Sicherheitsrichtlinie des Servers erlaubt keine Inline-Ereignisse)
  document.addEventListener("error", (e)=>{
    const t = e.target;
    if(!t || t.tagName !== "IMG" || !t.dataset || !t.dataset.imgfail) return;
    const p = t.parentElement;
    if(t.dataset.imgfail === "hide"){ if(p) p.classList.add("img-fail"); t.remove(); }
    else if(t.dataset.imgfail === "msg"){ if(p) p.innerHTML = '<div style="color:var(--text-soft);font-size:12px;padding:30px;text-align:center">Bild konnte nicht geladen werden</div>'; }
  }, true);

  // v0.8.3: Home-Bildschirm-App auf dem iPhone – iOS meldet die Seitenhöhe teils zu klein (unten bleibt ein Streifen).
  // Stufe 1 „heilen“: App-Hülle kurz aus- und einblenden, damit iOS neu misst (bekannter WebKit-Fehler nach der Tastatur).
  // Stufe 2 „fullfix“: bleibt die Höhe zu klein, bekommt die Hülle die echte Bildschirmhöhe und reicht bis ganz unten.
  (function(){
    const root = document.documentElement;
    let lastHeal = 0;
    function measure(){
      const sa = !!(navigator.standalone || (window.matchMedia && matchMedia("(display-mode: standalone)").matches));
      const portrait = window.innerHeight >= window.innerWidth;
      const sh = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
      const gap = sh - window.innerHeight;
      return { sa, sh, short: !!(sa && portrait && gap >= 20 && gap <= 120) };
    }
    function heal(){
      const dev = document.querySelector(".device");
      if(!dev) return;
      const sc = Array.prototype.map.call(dev.querySelectorAll("main, .sheet, [data-scroll]"), el=>[el, el.scrollTop]);
      const old = dev.style.display;
      dev.style.display = "none";
      void dev.offsetHeight;                      // erzwingt das Neu-Berechnen
      dev.style.display = old;
      void dev.offsetHeight;
      sc.forEach(([el, t])=>{ el.scrollTop = t; });
    }
    function fit(tryHeal){
      try{
        let m = measure();
        root.classList.toggle("is-standalone", m.sa);
        if(m.short && tryHeal !== false && root.classList.contains("fullfix") === false && Date.now() - lastHeal > 1500){
          lastHeal = Date.now();
          heal();
          m = measure();
        }
        root.classList.toggle("shortview", m.short);
        root.classList.toggle("fullfix", m.short);
        if(m.short) root.style.setProperty("--full-h", m.sh + "px"); else root.style.removeProperty("--full-h");
      }catch(e){}
    }
    function later(ms){ setTimeout(()=>fit(), ms); }
    fit();
    window.addEventListener("load", ()=>later(300));
    window.addEventListener("resize", ()=>fit());
    window.addEventListener("pageshow", ()=>later(200));
    window.addEventListener("orientationchange", ()=>later(250));
    document.addEventListener("visibilitychange", ()=>{ if(!document.hidden) later(200); });
    // nach dem Schließen der Tastatur: erst neu messen lassen, dann prüfen
    document.addEventListener("focusout", (e)=>{
      const t = e.target;
      if(t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)){
        setTimeout(()=>{
          const a = document.activeElement;
          if(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;   // Tastatur noch offen (Feldwechsel)
          root.classList.remove("fullfix");
          lastHeal = 0;
          fit();
        }, 160);
      }
    }, true);
  })();
