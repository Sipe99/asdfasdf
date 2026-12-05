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
