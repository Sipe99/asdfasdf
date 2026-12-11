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

  // v0.8.4: Home-Bildschirm-App auf dem iPhone. Die Höhe der App kommt allein aus dem CSS (.device = 100 % der Seite).
  // Hier wird nur iOS nach dem Schließen der Tastatur zum Neu-Messen gebracht (bekannter WebKit-Fehler: die Seite bleibt
  // sonst zu klein). Bewusst KEINE feste Höhe aus screen.height mehr (v0.8.3): ab iOS 26.1 gehört die Statusleiste nicht
  // mehr zur Seite, screen.height ist dann um ≈59 pt zu groß und die Navigationsleiste rutschte unten aus dem Bild.
  (function(){
    const root = document.documentElement;
    function standalone(){ return !!(navigator.standalone || (window.matchMedia && matchMedia("(display-mode: standalone)").matches)); }
    function heal(){
      const dev = document.querySelector(".device");
      if(!dev) return;
      const sc = Array.prototype.map.call(dev.querySelectorAll("main, .sheet, [data-scroll]"), el=>[el, el.scrollTop]);
      const old = dev.style.display;
      dev.style.display = "none";
      void dev.offsetHeight;                      // erzwingt das Neu-Berechnen (synchron, kein sichtbares Flackern)
      dev.style.display = old;
      void dev.offsetHeight;
      sc.forEach(([el, t])=>{ el.scrollTop = t; });
    }
    function mark(){ try{ root.classList.toggle("is-standalone", standalone()); }catch(e){} }
    mark();
    window.addEventListener("resize", mark);
    window.addEventListener("orientationchange", ()=>setTimeout(mark, 250));
    // nach dem Schließen der Tastatur: iOS neu messen lassen
    document.addEventListener("focusout", (e)=>{
      const t = e.target;
      if(!standalone() || !t || !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      setTimeout(()=>{
        const a = document.activeElement;
        if(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;   // Tastatur noch offen (Feldwechsel)
        try{ heal(); }catch(err){}
      }, 160);
    }, true);
  })();
