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

  // v0.8.7: Keine harten Kanten beim Scrollen (Gestaltung in platform.css, Abschnitt v0.8.7).
  // 1) Unter der Kopfzeile: .main-edge wird mit den ersten 24 px Scrollweg sichtbar (in Ruhe nichts abgedeckt).
  (function(){
    const dev = document.querySelector(".device"), main = document.getElementById("view-container"), hdr = document.querySelector("header.appbar");
    if(!dev || !main || !hdr) return;
    const edge = document.createElement("div");
    edge.className = "main-edge"; edge.setAttribute("aria-hidden", "true");
    dev.appendChild(edge);
    const F = 24;
    let last = -1, top = -1, queued = false;
    function update(){
      queued = false;
      const t = hdr.offsetTop + hdr.offsetHeight;                 // Unterkante der Kopfzeile (auch bei anderer Schriftgröße)
      if(t !== top){ top = t; edge.style.top = t + "px"; dev.style.setProperty("--hdr-h", t + "px"); }
      const v = Math.round(Math.max(0, Math.min(1, (main.scrollTop || 0) / F)) * 100) / 100;
      if(v === last) return;
      last = v;
      edge.style.opacity = String(v);
      edge.style.setProperty("--edge-o", String(v));
      hdr.style.setProperty("--edge-o", String(v));
    }
    const queue = ()=>{ if(!queued){ queued = true; requestAnimationFrame(update); } };
    main.addEventListener("scroll", queue, { passive:true });
    window.addEventListener("resize", queue);
    try{ if(window.ResizeObserver){ const ro = new ResizeObserver(queue); ro.observe(main); ro.observe(hdr); } }catch(e){}
    try{ new MutationObserver(queue).observe(main, { childList:true }); }catch(e){}   // neue Ansicht: Scrollstand kann ohne Ereignis springen
    update();
  })();

  // 2) Scroll-Bereiche in Menü/Einstellungen, Fenstern, Listen und Fitness: Der Inhalt läuft am Rand durchsichtig aus –
  //    oben erst, wenn gescrollt wurde, unten nur, solange noch etwas folgt (wächst mit dem Scrollweg, kein Springen).
  (function(){
    const SEL_Y = ".menu-drawer-body, .sheet-body, .plz-list, .fx-pl-main, .fx-sum-scroll, #block-site-picker-grid";
    const SEL_X = ".pdf-strip, .wcs-chips, .fx-chips";
    const SEL = SEL_Y + ", " + SEL_X, FY = 24, FX = 18;
    const pending = new Set();
    let raf = 0, all = false;
    function set(el, key, prop, v){ if(el[key] !== v){ el[key] = v; el.style.setProperty(prop, v + "px"); } }
    function measure(el){
      if(!el.isConnected) return;
      if(el.matches(SEL_Y)){
        const max = el.scrollHeight - el.clientHeight;
        const t = max > 1 ? Math.min(FY, Math.max(0, Math.round(el.scrollTop))) : 0;
        const b = max > 1 ? Math.min(FY, Math.max(0, Math.round(max - el.scrollTop))) : 0;
        set(el, "__seT", "--se-t", t); set(el, "__seB", "--se-b", b);
        el.classList.toggle("se-y", t > 0 || b > 0);
      }
      if(el.matches(SEL_X)){
        const max = el.scrollWidth - el.clientWidth;
        const l = max > 1 ? Math.min(FX, Math.max(0, Math.round(el.scrollLeft))) : 0;
        const r = max > 1 ? Math.min(FX, Math.max(0, Math.round(max - el.scrollLeft))) : 0;
        set(el, "__seL", "--se-l", l); set(el, "__seR", "--se-r", r);
        el.classList.toggle("se-x", l > 0 || r > 0);
      }
    }
    function flush(){
      raf = 0;
      if(all){ all = false; document.querySelectorAll(SEL).forEach(el=>pending.add(el)); }
      pending.forEach(measure); pending.clear();
    }
    function queue(el){ if(el) pending.add(el); else all = true; if(!raf) raf = requestAnimationFrame(flush); }
    document.addEventListener("scroll", (e)=>{ const el = e.target; if(el && el.nodeType === 1 && el.matches(SEL)) queue(el); }, { capture:true, passive:true });
    window.addEventListener("resize", ()=>queue(null));
    document.addEventListener("transitionend", ()=>queue(null), true);
    try{ new MutationObserver(()=>queue(null)).observe(document.body, { subtree:true, childList:true, attributes:true, attributeFilter:["class"] }); }catch(e){}
    queue(null);
  })();

