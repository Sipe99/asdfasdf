    /* ─────────────────────────────────────────────────────────────────────────────────────────────
       Fitness & Gesundheit 2.0 · 80_ui.js – Seiten des Fitness-Bereichs
       Start mit den Bereichen Webcams · Training · Yoga zum Aufklappen (gleiche Seite, v0.8.10),
       dazu eigene Seiten: Ernährung (bisherige Teile), Wochenplan, Fortschritt. Ein Klick-Verteiler je Seite (data-a="…"), keine Inline-Handler (CSP).
       ───────────────────────────────────────────────────────────────────────────────────────────── */
    const newLib = ()=>({ q: "", type: "", area: "", muscle: "", level: 0, dur: "", fav: false });
    const UI = { page: "hub", stack: [], anim: false, hubScroll: 0, open: { webcams: false, training: false, yoga: false }, seg: { training: "prog", yoga: "prog" },
      lib: { training: newLib(), yoga: newLib() }, planOff: 0, calCursor: null, hist: "all", table: false };
    const PAGES = {}, AFTER = {};      // eigene Seiten
    const PANELS = {}, BIND = {};      // aufklappbare Bereiche der Startseite
    const COVER = { "home-fri": "bench-press", "home-sun": "butterfly", "yoga-morning": "mountain-breath", "yoga-lowback": "knee-hug-double", "yoga-bws": "thread-needle", "yoga-neck": "neck-side-stretch",
      "yoga-hips": "warrior-2", "yoga-regen": "child-pose", "yoga-full": "down-dog", "tr-back": "bird-dog", "tr-glutes": "glute-bridge", "tr-core": "side-plank",
      "tr-lift": "hip-hinge", "tr-full": "squat", "tr-posture": "wall-angel", "site-before": "arm-circles", "site-break": "standing-back-extension",
      "site-standing": "calf-stretch", "site-after": "knee-rolls", "site-heavy": "savasana", "site-freeday": "dead-bug", "quick-10": "plank-knee" };
    const TITLES = { hub: "Fitness", plan: "Wochenplan", progress: "Fortschritt", food: "Ernährung" };

    function stopWebcams(){ try{ if(webcamRefreshTimer){ clearInterval(webcamRefreshTimer); webcamRefreshTimer = null; } }catch(e){} }
    function scroller(){ return view.closest("main") || view; }
    function scrollTo(y){ try{ scroller().scrollTop = y; }catch(e){} }
    function nav(page){
      if(!PAGES[page] || page === UI.page) return;
      if(UI.page === "hub") UI.hubScroll = scroller().scrollTop;
      if(page === "hub") UI.stack = []; else UI.stack.push(UI.page);
      UI.page = page; UI.anim = true;
      renderPage();
      scrollTo(0);
    }
    function back(){ UI.page = UI.stack.pop() || "hub"; UI.anim = true; renderPage(); scrollTo(UI.page === "hub" ? UI.hubScroll : 0); }

    /* ── Aufklappen: Höhe und Scrollstand laufen in einer gemeinsamen Bewegung ─────────────────── */
    let accStop = null;                // beendet eine laufende Bewegung sofort (Endzustand)
    function panelEl(key){ return view.querySelector('.fx-acc[data-key="' + key + '"]'); }
    function camState(){ return JSON.stringify([WEBCAM_VISIBLE, WEBCAM_ORDER, WEBCAM_FAVORITES]); }
    function bindPanel(key){
      const el = panelEl(key);
      if(!el || !UI.open[key] || !BIND[key]) return;
      const box = el.querySelector(".fx-acc-in");
      BIND[key](box);
      if(key === "webcams") box.__camKey = camState();
    }
    function fillPanel(key){ const el = panelEl(key); if(el && UI.open[key]){ el.querySelector(".fx-acc-in").innerHTML = PANELS[key](); bindPanel(key); } }
    // Kurve wie bei iOS-Blättern: schnell los, weich aus
    function accEase(t){ return 1 - Math.pow(1 - t, 3); }
    function toggleAcc(key){
      const el = panelEl(key);
      if(!el) return;
      if(accStop) accStop();
      const open = !UI.open[key], body = el.querySelector(".fx-acc-body"), m = scroller();
      const btn = el.querySelector(".fx-big");
      UI.open[key] = open;
      if(open) fillPanel(key);
      btn.setAttribute("aria-expanded", String(open));
      const finish = ()=>{
        accStop = null;
        body.style.height = ""; el.classList.remove("moving");
        if(!open){ el.classList.remove("open"); el.querySelector(".fx-acc-in").innerHTML = ""; if(key === "webcams") stopWebcams(); }
      };
      const s0 = m.scrollTop, mTop = m.getBoundingClientRect().top;
      const pad = parseFloat(getComputedStyle(m).scrollPaddingTop) || 8;
      const headY = Math.max(0, s0 + el.getBoundingClientRect().top - mTop - pad);     // Scrollstand, bei dem der Bereich oben anliegt
      if(open) el.classList.add("open");
      else el.classList.remove("open-look");
      if(open) el.classList.add("open-look");
      const full = body.scrollHeight, seen = m.clientHeight;
      // Auf: Bereich nach oben holen, wenn er erst im unteren Teil des Bildschirms beginnt. Zu: zurück zur Kopfzeile, falls sie schon weggescrollt ist.
      const s1 = open ? (headY - s0 > seen * .3 ? headY : s0) : Math.min(s0, headY);
      const h0 = open ? 0 : (s1 < s0 ? full : Math.min(full, seen)), h1 = open ? Math.min(full, seen) : 0;   // unterhalb des Bildschirms muss nichts bewegt werden
      if(reducedMotion()){ finish(); if(s1 !== s0) m.scrollTop = s1; return; }
      el.classList.add("moving");
      body.style.height = h0 + "px";
      const ms = open ? 680 : 480;
      let follow = s1 !== s0, raf = 0, t0 = null;
      const letGo = ()=>{ follow = false; };                                            // Finger oder Mausrad hat Vorrang
      const done = ()=>{ cancelAnimationFrame(raf); m.removeEventListener("touchmove", letGo); m.removeEventListener("wheel", letGo); finish(); };
      m.addEventListener("touchmove", letGo, { passive: true }); m.addEventListener("wheel", letGo, { passive: true });
      accStop = done;
      const step = (now)=>{
        if(!el.isConnected){ done(); return; }
        if(t0 === null) t0 = now;
        const t = clamp((now - t0) / ms, 0, 1), e = accEase(t);
        body.style.height = (h0 + (h1 - h0) * e).toFixed(1) + "px";
        if(follow) m.scrollTop = s0 + (s1 - s0) * e;
        if(t < 1) raf = requestAnimationFrame(step); else done();
      };
      raf = requestAnimationFrame(step);
    }

    // Einstieg vom Router der App (renderFitness)
    function renderPage(){
      if(!PAGES[UI.page]) UI.page = "hub";
      if(accStop) accStop();
      const camOn = UI.page === "hub" && UI.open.webcams;
      if(!camOn) stopWebcams();
      // Offene Webcams beim Neuzeichnen behalten: sonst laden alle Bilder neu und flackern
      const oldCam = camOn ? view.querySelector('.fx-acc[data-key="webcams"] .fx-acc-in') : null;
      try{ headerTitle.textContent = TITLES[UI.page] || "Fitness"; }catch(e){}
      view.innerHTML = '<div class="fx-root fx-pg-' + UI.page + (UI.anim && !reducedMotion() ? " fx-anim" : "") + '">' + PAGES[UI.page]() + "</div>";
      UI.anim = false;
      const root = view.querySelector(".fx-root");
      bindRoot(root, ACT);
      if(AFTER[UI.page]) AFTER[UI.page](root);
      if(UI.page === "hub") Object.keys(UI.open).forEach((key)=>{
        if(!UI.open[key]) return;
        const cur = panelEl(key).querySelector(".fx-acc-in");
        if(key === "webcams" && oldCam && oldCam.childElementCount && oldCam.__camKey === camState()) cur.replaceWith(oldCam);
        else{ cur.innerHTML = PANELS[key](); bindPanel(key); }
      });
      miniSync();
    }
    // Ein Klick-Verteiler für eine Seite oder ein Blatt
    function bindRoot(root, table){
      root.addEventListener("click", (ev)=>{
        const t = ev.target.closest("[data-a]");
        if(!t || !root.contains(t) || t.disabled) return;
        const fn = table[t.dataset.a];
        if(fn){ ev.stopPropagation(); fn(t, ev); }
      });
      root.addEventListener("keydown", (ev)=>{
        if(ev.key !== "Enter" && ev.key !== " ") return;
        const t = ev.target;
        if(t && t.getAttribute && t.getAttribute("role") === "button" && t.dataset.a){ ev.preventDefault(); t.click(); }
      });
    }

    /* ── Bausteine ───────────────────────────────────────────────────────────────────────────────── */
    function pageHead(title, sub){
      return '<div class="fx-head"><button type="button" class="fx-back" data-a="back" aria-label="Zurück">' + icon("left", 22) + '</button>' +
        '<div class="fx-head-t"><h2>' + esc(title) + "</h2>" + (sub ? '<div class="fx-head-sub">' + esc(sub) + "</div>" : "") + "</div></div>";
    }
    function segCtl(key, items, active){
      return '<div class="fx-seg" role="tablist">' + items.map(([v, l])=> '<button type="button" role="tab" aria-selected="' + (v === active) + '" class="fx-seg-b' + (v === active ? " on" : "") +
        '" data-a="seg" data-k="' + key + '" data-v="' + v + '">' + esc(l) + "</button>").join("") + "</div>";
    }
    function section(title, sub){ return '<div class="fx-sec"><div class="section-title fx-sec-t">' + esc(title) + "</div>" + (sub ? '<div class="fx-sec-sub">' + esc(sub) + "</div>" : "") + "</div>"; }
    function starBtn(kind, id){
      const on = isFav(kind, id);
      return '<button type="button" class="fx-star' + (on ? " on" : "") + '" data-a="fav" data-k="' + kind + '" data-id="' + esc(id) + '" aria-pressed="' + on + '" aria-label="' + (on ? "Aus Favoriten entfernen" : "Zu Favoriten") + '">' + icon("star", 18) + "</button>";
    }
    function coverEx(p){
      const id = COVER[p.id];
      if(id && EX[id]) return EX[id];
      const it = (p.items || []).find((x)=> EX[x.ex]);
      return it ? EX[it.ex] : null;
    }
    function progSecNow(p){ return programSec(p, compileOpts()); }
    function progCard(p){
      const e = coverEx(p);
      const sec = progSecNow(p);
      return '<div class="fx-prog" role="button" tabindex="0" data-a="prog" data-id="' + esc(p.id) + '" aria-label="' + esc(p.name + ", " + fmtMin(sec, true)) + '">' +
        '<div class="fx-prog-fig">' + (e ? FIG.thumb(e) : "") + "</div>" +
        '<div class="fx-prog-info"><div class="fx-prog-name">' + esc(p.name) + "</div>" +
        (p.short ? '<div class="fx-prog-short">' + esc(p.short) + "</div>" : "") +
        '<div class="fx-prog-meta"><span class="fx-meta-time">' + icon("timer", 14) + esc(fmtMin(sec, true)) + "</span>" +
        (p.intensity ? '<span class="fx-tag fx-int' + p.intensity + '">' + INTENSITY[p.intensity] + "</span>" : "") +
        (p.interval ? '<span class="fx-tag">Intervall</span>' : "") + (p.kind === "custom" ? '<span class="fx-tag">eigenes</span>' : "") + "</div></div>" +
        (p.kind === "custom" ? "" : starBtn("prog", p.id)) + "</div>";
    }
    function progList(list){ return '<div class="fx-prog-list">' + list.map(progCard).join("") + "</div>"; }
    function exRow(e){
      return '<div class="fx-ex-row" role="button" tabindex="0" data-a="ex" data-id="' + e.id + '">' +
        '<div class="fx-ex-thumb">' + FIG.thumb(e) + "</div>" +
        '<div class="fx-ex-info"><div class="fx-ex-name">' + esc(e.name) + "</div>" +
        '<div class="fx-ex-meta">' + esc(TYPES[e.type] + " · " + LEVELS[e.level] + " · " + exDoseText(e, settings().level)) + "</div>" +
        '<div class="fx-ex-areas">' + esc(e.areas.map((a)=> AREAS[a]).join(" · ")) + "</div></div>" + starBtn("ex", e.id) + "</div>";
    }
    function banner(ic, html, actions, cls){
      return '<div class="fx-banner' + (cls ? " " + cls : "") + '">' + '<span class="fx-banner-ic">' + icon(ic, 20) + "</span>" +
        '<div class="fx-banner-t">' + html + "</div>" + (actions ? '<div class="fx-banner-act">' + actions + "</div>" : "") + "</div>";
    }
    function safetyFoot(){
      return '<div class="fx-foot"><div class="fx-foot-links"><button type="button" class="fx-link" data-a="safety">' + icon("shield", 15) + " Sicherheit & Warnzeichen</button>" +
        '<button type="button" class="fx-link" data-a="sources">' + icon("book", 15) + " Quellen</button></div>" +
        '<div class="fx-disclaimer">' + esc(SAFETY.short) + " " + esc("Die Übungen ersetzen keine ärztliche Untersuchung oder Therapie.") + "</div></div>";
    }

    /* ── Banner: unterbrochene Einheit, Plan für heute ─────────────────────────────────────────── */
    function resumeBanner(){
      if(ENG.run && !ENG.run.endedAt) return "";
      const rec = readActive();
      if(!rec) return "";
      let where = "";
      try{
        const c = compileSteps(rec.prog, rec.opts || compileOpts());
        const st = c.steps[clamp(rec.idx | 0, 0, c.steps.length - 1)];
        if(st && st.ei != null) where = "Übung " + (st.ei + 1) + " von " + c.list.length;
      }catch(e){}
      return banner("timer", "<b>Unterbrochene Einheit:</b> " + esc(rec.prog.name) + (where ? "<span>" + esc(where) + " · öffnet pausiert</span>" : ""),
        '<button type="button" class="fx-pill" data-a="resume">Fortsetzen</button><button type="button" class="fx-pill fx-pill-ghost" data-a="discard">Verwerfen</button>', "fx-banner-warn");
    }
    function todayBanner(){
      const t = todayYmd();
      const pl = plannedFor(t);
      if(!pl || !pl.prog) return "";
      const p = getProgram(pl.prog);
      if(!p) return "";
      if(doneSessions().some((s)=> s.date === t && s.progId === p.id)) return banner("check", "<b>Heute erledigt:</b> " + esc(p.name), "", "fx-banner-ok");
      return banner("calendar", "<b>Heute geplant:</b> " + esc(p.name) + "<span>" + esc(fmtMin(progSecNow(p), true)) + "</span>",
        '<button type="button" class="fx-pill" data-a="start" data-id="' + esc(p.id) + '">Starten</button>');
    }

    /* ── Start ───────────────────────────────────────────────────────────────────────────────────── */
    PAGES.hub = ()=>{
      const wk = weekStats(), st = streaks(), any = activities().length > 0;
      let status;
      if(!any) status = "Noch keine Einheit – fang einfach mit 5 Minuten an.";
      else{
        status = "Diese Woche: " + plural(wk.count, "Einheit", "Einheiten") + " · " + wk.min + " Min.";
        if(st.current >= 2) status += " · Serie: " + st.current + " Tage";
      }
      const goal = plan().goal.sessions;
      const big = (p, ic, title, sub, cls)=>{
        const on = !!UI.open[p];
        return '<section class="fx-acc fx-acc-' + p + " fx-pg-" + p + (on ? " open open-look" : "") + '" data-key="' + p + '">' +
          '<button type="button" class="fx-big ' + cls + '" data-a="acc" data-p="' + p + '" aria-expanded="' + on + '" aria-controls="fx-acc-' + p + '">' +
          '<span class="fx-big-orb">' + icon(ic, 30) + '</span><span class="fx-big-t"><span class="fx-big-title">' + title + '</span><span class="fx-big-sub">' + sub + "</span></span>" +
          '<span class="fx-big-go">' + icon("down", 20) + "</span></button>" +
          '<div class="fx-acc-body" id="fx-acc-' + p + '"><div class="fx-acc-in"></div>' +
          '<button type="button" class="fx-acc-close" data-a="acc" data-p="' + p + '">' + icon("down", 16) + " " + title + " zuklappen</button></div></section>";
      };
      return '<div class="fx-hero"><div class="fx-eyebrow">Fitness & Gesundheit</div><div class="fx-status">' + esc(status) + "</div></div>" +
        resumeBanner() + todayBanner() +
        '<div class="fx-big-list">' +
        big("webcams", "cam", "Webcams", "Berge &amp; Autobahn – live", "fx-big-cam") +
        big("training", "dumbbell", "Training", "Rücken, Rumpf &amp; Gesäß – Kraft und Stabilität", "fx-big-train") +
        big("yoga", "lotus", "Yoga", "Mobilisation &amp; Dehnung – geführt mit Timer", "fx-big-yoga") + "</div>" +
        '<div class="fx-mini-grid">' +
        '<button type="button" class="fx-tile" data-a="assist">' + icon("sparkle", 22) + '<span class="fx-tile-t">Was passt heute?</span><span class="fx-tile-s2">Assistent</span></button>' +
        '<button type="button" class="fx-tile" data-a="go" data-p="plan">' + icon("calendar", 22) + '<span class="fx-tile-t">Wochenplan</span><span class="fx-tile-s2">' + esc(goal ? wk.count + " von " + goal + " diese Woche" : "freiwillig") + "</span></button>" +
        '<button type="button" class="fx-tile" data-a="go" data-p="progress">' + icon("chart", 22) + '<span class="fx-tile-t">Fortschritt</span><span class="fx-tile-s2">' + esc(any ? "Serie: " + plural(st.current, "Tag", "Tage") : "noch leer") + "</span></button>" +
        '<button type="button" class="fx-tile" data-a="go" data-p="food">' + icon("apple", 22) + '<span class="fx-tile-t">Ernährung</span><span class="fx-tile-s2">Ideen &amp; Rezepte</span></button>' +
        "</div>" +
        '<div class="fx-hub-set"><button type="button" class="fx-link" data-a="settings">' + icon("gear", 15) + " Einstellungen</button></div>" +
        safetyFoot();
    };

    /* ── Webcams (bisheriger Teil) ────────────────────────────────────────────────── */
    PANELS.webcams = ()=>
      '<div style="font-size:11px; color:var(--text-soft); margin-bottom:12px; line-height:1.5;">★ = Favorit auf der Startseite · Karte gedrückt halten = Reihenfolge ändern.</div>' +
      '<div class="webcam-edit-bar" id="webcam-edit-bar"><span>Gedrückt halten und ziehen zum Sortieren</span><button type="button" class="webcam-done-btn">Fertig</button></div>' +
      '<div class="webcam-subhead">⛰️ Bergkameras</div><div id="webcam-grid" class="webcam-grid"></div>' +
      '<div id="webcam-sec-autobahn" style="display:none;"><div class="webcam-sec-divider"></div><div class="webcam-subhead">🛣️ Autobahn</div><div id="webcam-grid-autobahn" class="webcam-grid"></div></div>' +
      '<button type="button" class="primary-btn webcam-search-btn" id="webcam-more-btn">🔍 Weitere Kameras suchen</button>' +
      '<div style="display:flex; align-items:center; justify-content:space-between; margin-top:14px;"><span id="webcam-updated" style="font-size:10px; color:var(--text-soft);"></span>' +
      '<button class="secondary-btn" id="webcam-refresh-btn" style="margin-top:0; padding:7px 14px; font-size:11.5px; width:auto;">↻ Aktualisieren</button></div>' +
      '<div style="font-size:9.5px; color:var(--text-soft); margin-top:8px;">Bilder: <a href="https://www.foto-webcam.eu" target="_blank" rel="noopener" style="color:var(--text-soft);">foto-webcam.eu</a> · Antippen öffnet die Original-Webcam</div>';
    BIND.webcams = ()=>{ try{ initWebcamGrid(); }catch(e){ console.error("Webcams konnten nicht geladen werden", e); } };

    /* ── Ernährung & Rezepte (bisheriger Teil, unverändert) ────────────────────────────────────── */
    PAGES.food = ()=>{
      const ideas = MEAL_IDEAS.slice().sort((a, b)=> (b.createdAt || "").localeCompare(a.createdAt || ""));
      return pageHead("Ernährung & Rezepte", "Essensideen, Vorschlag und Rezeptsuche") +
        '<div class="section-title">Essensideen</div><div class="card"><div class="card-body">' +
        '<button class="primary-btn" id="fit-add-meal" style="margin-top:0;">＋ Neue Idee</button>' +
        '<div style="font-size:10.5px; color:var(--text-soft); margin-top:8px; line-height:1.5;">Speichere, was du kochen oder essen möchtest – mit Notizen, Link und Fotos. Bilder werden mit der Cloud synchronisiert.</div>' +
        '<div id="fit-meal-list" style="margin-top:14px;">' + renderMealList(ideas) + "</div></div></div>" +
        '<div class="section-title">Was esse ich heute?</div><div class="card"><div class="card-body">' +
        '<div style="font-size:11.5px; color:var(--text-soft); margin-bottom:10px; line-height:1.5;">Kein Plan? Lass dir eine deiner Ideen vorschlagen.</div>' +
        '<button class="secondary-btn" id="fit-suggest" style="margin-top:0;">🎲 Vorschlag anzeigen</button><div id="fit-suggestion" style="margin-top:12px;"></div></div></div>' +
        '<div class="section-title">Rezepte finden</div><div class="card"><div class="card-body">' +
        '<div class="search-box" style="margin-bottom:10px;">' + icon("search", 16) + '<input type="text" id="recipe-search-input" placeholder="z. B. chicken, pasta, salmon…" /></div>' +
        '<div class="recipe-filter-row"><div class="recipe-filter-chip" data-rcat="Chicken">🍗 Hähnchen</div><div class="recipe-filter-chip" data-rcat="Beef">🥩 Rind</div>' +
        '<div class="recipe-filter-chip" data-rcat="Seafood">🐟 Fisch</div><div class="recipe-filter-chip" data-rcat="Vegetarian">🥗 Vegetarisch</div>' +
        '<div class="recipe-filter-chip" data-rcat="Breakfast">🍳 Frühstück</div><div class="recipe-filter-chip" data-rrandom="1">🎲 Zufall</div></div>' +
        '<div style="font-size:10px; color:var(--text-soft); margin:8px 0 0 2px;">Rezepte & Bilder von TheMealDB · mit Video, wo verfügbar</div>' +
        '<div id="recipe-results" style="margin-top:14px;"></div></div></div>';
    };
    AFTER.food = (root)=>{
      const q = (id)=> root.querySelector("#" + id);
      if(q("fit-add-meal")) q("fit-add-meal").onclick = ()=> openMealSheet(null);
      if(q("fit-suggest")) q("fit-suggest").onclick = ()=>{
        const box = q("fit-suggestion");
        if(!MEAL_IDEAS.length){ box.innerHTML = '<div style="color:var(--text-soft); font-size:12.5px;">Noch keine Ideen gespeichert.</div>'; return; }
        const pick = MEAL_IDEAS[Math.floor(Math.random() * MEAL_IDEAS.length)];
        box.innerHTML = '<div class="fit-suggest-card" data-openmeal="' + esc(pick.id) + '"><div style="font-size:20px; font-weight:700; color:var(--baustellenorange);">' + esc(pick.title) + "</div>" +
          (pick.cat ? '<div style="font-size:11px; color:var(--text-soft); margin-top:2px;">' + esc(pick.cat) + "</div>" : "") +
          (pick.note ? '<div style="font-size:12px; margin-top:6px;">' + esc(pick.note.slice(0, 120)) + (pick.note.length > 120 ? "…" : "") + "</div>" : "") + "</div>";
        box.querySelector("[data-openmeal]").onclick = ()=> openMealSheet(pick.id);
      };
      try{ bindMealListClicks(); }catch(e){ console.error(e); }
      const input = q("recipe-search-input");
      let timer = null;
      if(input) input.oninput = ()=>{ clearTimeout(timer); const v = input.value.trim(); timer = setTimeout(()=>{ if(v) searchRecipesByName(v); }, 450); };
      root.querySelectorAll("[data-rcat]").forEach((c)=>{ c.onclick = ()=> searchRecipesByCategory(c.dataset.rcat); });
      root.querySelectorAll("[data-rrandom]").forEach((c)=>{ c.onclick = ()=> loadRandomRecipe(); });
    };

    /* ── Training ────────────────────────────────────────────────────────────────────────────────── */
    PANELS.training = ()=>{
      const seg = UI.seg.training;
      let h = segCtl("training", [["prog", "Programme"], ["ex", "Übungen"]], seg);
      if(seg === "ex") return h + libraryHtml("training");
      h += section("Dein Wochenende", "Freitag und Sonntag trainieren, Samstag frei. Abgestimmt auf deine Geräte zu Hause.");
      h += progList(PROGRAMS.filter((p)=> p.kind === "home"));
      h += homePlanOn() ? banner("check", "<b>Steht im Wochenplan:</b> jeden Freitag und Sonntag", '<button type="button" class="fx-pill fx-pill-ghost" data-a="go" data-p="plan">Ansehen</button>', "fx-banner-ok fx-home-plan")
        : '<button type="button" class="primary-btn fx-home-plan" data-a="homePlan">' + icon("calendar", 16) + " In den Wochenplan übernehmen</button>";
      h += '<button type="button" class="fx-assist" data-a="assist"><span class="fx-assist-ic">' + icon("sparkle", 24) + '</span><span class="fx-assist-t"><b>Was passt heute?</b><span>Zeit, Bereich und Tagesform angeben – der Assistent wählt ein passendes Programm.</span></span>' + icon("right", 18) + "</button>";
      h += section("Baustellen-Modus", "Kurze Einheiten rund um den Arbeitstag – die meisten im Stehen, ohne Matte.");
      h += progList(PROGRAMS.filter((p)=> p.kind === "site"));
      h += section("Wenig Zeit", "");
      h += progList(PROGRAMS.filter((p)=> p.kind === "quick"));
      h += section("Kraft & Stabilität", "Sätze und Wiederholungen – jeden Satz bestätigst du selbst, ohne Zeitdruck.");
      h += progList(PROGRAMS.filter((p)=> p.kind === "training"));
      h += section("Eigene Programme", "Eigene Auswahl, Reihenfolge, Dauer und Pausen.");
      const own = ST.data.custom;
      h += own.length ? progList(own) : '<div class="fx-empty">Noch keine eigenen Programme.</div>';
      h += '<button type="button" class="secondary-btn fx-btn-add" data-a="newCustom">' + icon("plus", 16) + " Eigenes Programm erstellen</button>";
      return h + legacyStudioHtml();
    };
    BIND.training = (root)=>{ if(UI.seg.training === "ex") bindLibrary(root, "training"); else bindLegacyStudio(root); };
    // Bisherige Studio-Pläne zum Abhaken und händisches Trainings-Log (unverändert weiterverwendet)
    function legacyStudioHtml(){
      try{
        ensureWorkoutPlans();
        if(!activePlanId || !WORKOUT_PLANS.find((p)=> p.id === activePlanId)) activePlanId = WORKOUT_PLANS[0].id;
      }catch(e){ return ""; }
      const workouts = WORKOUT_LOG.slice().sort((a, b)=> (b.date || "").localeCompare(a.date || ""));
      return section("Studio-Pläne & Trainings-Log", "Deine bisherigen Pläne zum Abhaken und händisch eingetragene Trainings.") +
        '<div class="card"><div class="card-body"><div class="plan-switch" id="plan-switch">' +
        WORKOUT_PLANS.map((p)=> '<div class="plan-tab ' + (p.id === activePlanId ? "active" : "") + '" data-plan="' + esc(p.id) + '">' + esc(p.name) + "</div>").join("") +
        '</div><div id="plan-body" style="margin-top:14px;"></div></div></div>' +
        '<div class="card"><div class="card-body"><button class="primary-btn" id="fit-add-workout" style="margin-top:0;">＋ Training eintragen</button>' +
        '<div style="font-size:10.5px; color:var(--text-soft); margin-top:8px; line-height:1.5;">Halte fest, was du trainiert hast – ganz ohne Gewichts-Zwang. Eingetragene Trainings zählen im Fortschritt mit.</div>' +
        '<div id="fit-workout-list" style="margin-top:14px;">' + renderWorkoutList(workouts) + "</div></div></div>";
    }
    function bindLegacyStudio(root){
      try{
        renderPlanBody();
        root.querySelectorAll("#plan-switch [data-plan]").forEach((tab)=>{
          tab.onclick = ()=>{
            activePlanId = tab.dataset.plan;
            root.querySelectorAll("#plan-switch [data-plan]").forEach((t)=> t.classList.toggle("active", t === tab));
            renderPlanBody();
          };
        });
        bindWorkoutListClicks();
        const add = root.querySelector("#fit-add-workout");
        if(add) add.onclick = ()=> openWorkoutSheet(null);
      }catch(e){ console.error("Studio-Pläne konnten nicht angezeigt werden", e); }
    }

    /* ── Yoga ────────────────────────────────────────────────────────────────────────────────────── */
    PANELS.yoga = ()=>{
      const seg = UI.seg.yoga;
      let h = segCtl("yoga", [["prog", "Programme"], ["ex", "Haltungen & Dehnungen"]], seg);
      if(seg === "ex") return h + libraryHtml("yoga");
      h += '<div class="fx-intro">Jede Übung mit großem Bild, Countdown und Vorschau auf die nächste. Pausieren, überspringen oder wiederholen geht jederzeit. Sanft üben – nichts erzwingen.</div>';
      h += progList(PROGRAMS.filter((p)=> p.kind === "yoga"));
      return h;
    };
    BIND.yoga = (root)=>{ if(UI.seg.yoga === "ex") bindLibrary(root, "yoga"); };

    /* ── Übungs-Bibliothek mit Suche, Filtern und Favoriten ────────────────────────────────────── */
    const DUR = { short: "bis 1 Min.", mid: "1–3 Min.", long: "über 3 Min." };
    const durCache = {};
    function exSec(e){
      const k = e.id + "|" + settings().level;
      if(durCache[k] == null){ const c = compileSteps(programFromExercise(e, settings().level), { level: settings().level, prep: 3 }); durCache[k] = totalSec(c) - 3; }
      return durCache[k];
    }
    function scopeTypes(scope){ return scope === "yoga" ? ["yoga", "mobil", "dehnung", "atmung"] : ["kraft", "mobil", "dehnung", "yoga", "atmung"]; }
    function libResults(scope){
      const f = UI.lib[scope], types = scopeTypes(scope);
      const words = searchNorm(f.q).split(/\s+/).filter(Boolean);
      return EXERCISES.filter((e)=>{
        if(!types.includes(e.type)) return false;
        if(f.type && types.includes(f.type) && e.type !== f.type) return false;
        if(f.area && !e.areas.includes(f.area)) return false;
        if(f.muscle && !e.mt.includes(f.muscle)) return false;
        if(f.level && e.level !== f.level) return false;
        if(f.fav && !isFav("ex", e.id)) return false;
        if(f.dur){ const s = exSec(e); if((f.dur === "short" && s > 60) || (f.dur === "mid" && (s <= 60 || s > 180)) || (f.dur === "long" && s <= 180)) return false; }
        if(words.length){ const t = exSearchText(e); if(!words.every((w)=> t.indexOf(w) >= 0)) return false; }
        return true;
      });
    }
    function libraryHtml(scope){
      const f = UI.lib[scope], types = scopeTypes(scope);
      const chip = (a, v, label, on)=> '<button type="button" class="fx-chip' + (on ? " on" : "") + '" data-a="' + a + '" data-v="' + v + '" aria-pressed="' + on + '">' + label + "</button>";
      const sel = (id, label, opts, val)=> '<label class="fx-sel"><span>' + label + '</span><select id="' + id + '"><option value="">Alle</option>' +
        opts.map(([v, l])=> '<option value="' + v + '"' + (String(val) === String(v) ? " selected" : "") + ">" + esc(l) + "</option>").join("") + "</select></label>";
      return '<div class="fx-lib"><div class="search-box fx-search">' + icon("search", 16) + '<input type="text" id="fx-q" placeholder="Übung, Muskel oder Bereich suchen …" autocomplete="off" value="' + esc(f.q) + '" aria-label="Übungen durchsuchen"></div>' +
        '<div class="fx-chips">' + chip("libType", "", "Alle", !f.type || !types.includes(f.type)) + types.map((t)=> chip("libType", t, TYPES[t], f.type === t)).join("") + "</div>" +
        '<div class="fx-filters">' + sel("fx-f-area", "Bereich", Object.keys(AREAS).map((k)=> [k, AREAS[k]]), f.area) +
        sel("fx-f-muscle", "Muskel", Object.keys(MUSCLES).map((k)=> [k, MUSCLES[k]]), f.muscle) +
        sel("fx-f-level", "Stufe", [[1, LEVELS[1]], [2, LEVELS[2]], [3, LEVELS[3]]], f.level || "") +
        sel("fx-f-dur", "Dauer", Object.keys(DUR).map((k)=> [k, DUR[k]]), f.dur) + "</div>" +
        '<div class="fx-lib-bar"><span id="fx-lib-count" class="fx-count" aria-live="polite"></span>' + chip("libFav", "1", icon("star", 14) + " Favoriten", f.fav) + "</div>" +
        '<div id="fx-lib-list" class="fx-ex-list"></div></div>';
    }
    function renderLibList(root, scope){
      const list = libResults(scope);
      const box = root.querySelector("#fx-lib-list");
      if(!box) return;
      box.innerHTML = list.length ? list.map(exRow).join("") : '<div class="fx-empty">' + (UI.lib[scope].fav ? "Keine Favoriten mit diesen Filtern. Tippe bei einer Übung auf den Stern." : "Keine Übung gefunden – Filter lockern?") + "</div>";
      const c = root.querySelector("#fx-lib-count");
      if(c) c.textContent = plural(list.length, "Übung", "Übungen");
    }
    function bindLibrary(root, scope){
      const q = root.querySelector("#fx-q");
      if(q) q.addEventListener("input", ()=>{ UI.lib[scope].q = q.value; renderLibList(root, scope); });
      [["fx-f-area", "area"], ["fx-f-muscle", "muscle"], ["fx-f-level", "level"], ["fx-f-dur", "dur"]].forEach(([id, k])=>{
        const el = root.querySelector("#" + id);
        if(el) el.addEventListener("change", ()=>{ UI.lib[scope][k] = k === "level" ? Number(el.value) || 0 : el.value; renderLibList(root, scope); });
      });
      renderLibList(root, scope);
    }

    /* ── Wochenplan ──────────────────────────────────────────────────────────────────────────────── */
    function progOptions(selected){
      const grp = (label, list)=> list.length ? '<optgroup label="' + esc(label) + '">' + list.map((p)=> '<option value="' + esc(p.id) + '"' + (p.id === selected ? " selected" : "") + ">" + esc(p.name) + "</option>").join("") + "</optgroup>" : "";
      return '<option value="">Frei</option>' + grp("Meine Geräte", PROGRAMS.filter((p)=> p.kind === "home")) + grp("Yoga", PROGRAMS.filter((p)=> p.kind === "yoga")) + grp("Training", PROGRAMS.filter((p)=> p.kind === "training" || p.kind === "quick")) +
        grp("Baustellen-Modus", PROGRAMS.filter((p)=> p.kind === "site")) + grp("Eigene Programme", ST.data.custom);
    }
    function meter(value, max, label){
      const pct = max > 0 ? clamp(value / max, 0, 1) : 0;
      return '<div class="fx-meter" role="meter" aria-valuemin="0" aria-valuemax="' + max + '" aria-valuenow="' + value + '" aria-label="' + esc(label) + '"><i style="width:' + (pct * 100).toFixed(1) + '%"></i></div>';
    }
    PAGES.plan = ()=>{
      const mon = addDays(mondayOf(new Date()), UI.planOff * 7);
      const sun = addDays(mon, 6);
      const wk = weekStats(mon), goal = plan().goal, today = todayYmd();
      const acts = activities();
      let h = pageHead("Wochenplan", "Freiwillig – plane, was dir guttut. Verschieben und Auslassen ist jederzeit okay.");
      h += '<div class="card"><div class="card-body">';
      h += '<div class="fx-week-nav"><button type="button" class="icon-btn" data-a="planWeek" data-v="-1" aria-label="Vorige Woche">' + icon("left", 16) + "</button>" +
        '<div class="fx-week-t"><b>' + (UI.planOff === 0 ? "Diese Woche" : UI.planOff === 1 ? "Nächste Woche" : UI.planOff === -1 ? "Letzte Woche" : "KW " + isoWeekNo(mon)) + "</b><span>KW " + isoWeekNo(mon) + " · " + fmtDateShort(ymd(mon)) + "–" + fmtDateShort(ymd(sun)) + "</span></div>" +
        '<button type="button" class="icon-btn" data-a="planWeek" data-v="1" aria-label="Nächste Woche">' + icon("right", 16) + "</button></div>";
      if(goal.sessions > 0){
        h += '<div class="fx-goal"><div class="fx-goal-t"><span>Wochenziel</span><b>' + wk.count + " von " + goal.sessions + " Einheiten</b></div>" + meter(wk.count, goal.sessions, "Wochenziel Einheiten") +
          (goal.minutes ? '<div class="fx-goal-t fx-goal-min"><span>Minuten</span><b>' + wk.min + " von " + goal.minutes + "</b></div>" + meter(wk.min, goal.minutes, "Wochenziel Minuten") : "") + "</div>";
      }
      h += '<div class="fx-days">';
      for(let i = 0; i < 7; i++){
        const d = addDays(mon, i), ds = ymd(d);
        const pl = plannedFor(ds);
        const p = pl && pl.prog ? getProgram(pl.prog) : null;
        const doneList = acts.filter((a)=> a.date === ds);
        const isToday = ds === today, past = ds < today;
        let mid;
        if(p) mid = '<div class="fx-day-p">' + esc(p.name) + '</div><div class="fx-day-s">' + esc(fmtMin(progSecNow(p), true)) + (pl.moved ? " · verschoben vom " + esc(fmtDateShort(pl.from)) : "") + "</div>";
        else if(pl && pl.skipped) mid = '<div class="fx-day-p fx-soft">' + (pl.to ? "Verschoben auf " + esc(fmtDateShort(pl.to)) : "Ausgelassen") + "</div>";
        else mid = '<div class="fx-day-p fx-soft">Frei</div>';
        const status = doneList.length ? '<span class="fx-day-done">' + icon("check", 14) + " " + doneList.length + "</span>" : "";
        const doneThis = p && ST.data.sessions.some((s)=> s.status === "done" && s.date === ds && s.progId === p.id);
        const startBtn = p && isToday && !doneThis ? '<button type="button" class="fx-pill" data-a="start" data-id="' + esc(p.id) + '">Start</button>' : "";
        h += '<div class="fx-day' + (isToday ? " today" : "") + (past ? " past" : "") + '"><div class="fx-day-d"><b>' + WD[i] + "</b><span>" + d.getDate() + "." + (d.getMonth() + 1) + ".</span></div>" +
          '<div class="fx-day-m">' + mid + "</div>" + status + startBtn +
          '<button type="button" class="fx-more" data-a="planDay" data-d="' + ds + '" aria-label="Tag ' + esc(fmtDateLong(ds)) + ' bearbeiten">' + icon("edit", 16) + "</button></div>";
      }
      h += "</div></div></div>";
      // Feste Wochentage + Ziel
      h += section("Plan einrichten", "Gilt jede Woche. Einzelne Tage änderst du oben über den Stift.");
      h += '<div class="card"><div class="card-body"><div class="fx-tpl">' +
        WD_LONG.map((w, i)=>{ const d = plan().days[i]; return '<label class="fx-tpl-row"><span>' + w + '</span><select data-day="' + i + '" aria-label="Programm am ' + w + '">' + progOptions(d ? d.prog : "") + "</select></label>"; }).join("") +
        "</div>" +
        '<div class="fx-goal-set"><div class="fx-stepper"><span>Ziel: Einheiten pro Woche</span><div><button type="button" class="icon-btn" data-a="goal" data-k="sessions" data-v="-1" aria-label="weniger">−</button><b>' + goal.sessions +
        '</b><button type="button" class="icon-btn" data-a="goal" data-k="sessions" data-v="1" aria-label="mehr">+</button></div></div>' +
        '<div class="fx-stepper"><span>Ziel: Minuten pro Woche</span><div><button type="button" class="icon-btn" data-a="goal" data-k="minutes" data-v="-15" aria-label="weniger">−</button><b>' + goal.minutes +
        '</b><button type="button" class="icon-btn" data-a="goal" data-k="minutes" data-v="15" aria-label="mehr">+</button></div></div>' +
        '<div class="fx-note">Zur Orientierung: Die WHO empfiehlt Erwachsenen 150–300 Minuten moderate Bewegung pro Woche (Arbeit zählt mit) und an mindestens 2 Tagen Kräftigung.</div></div>' +
        '<button type="button" class="secondary-btn" data-a="planWizard">' + icon("sparkle", 16) + " Plan-Vorschlag erstellen</button>" +
        '<button type="button" class="secondary-btn" data-a="settings" data-sec="remind">' + icon("bell", 16) + " Erinnerungen einstellen</button></div></div>";
      return h + safetyFoot();
    };
    AFTER.plan = (root)=>{
      root.querySelectorAll("select[data-day]").forEach((s)=>{
        s.addEventListener("change", ()=>{ setPlanDay(Number(s.dataset.day), s.value || null); renderPage(); showToast("Wochenplan gespeichert"); });
      });
    };
    function isoWeekNo(d){
      const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
      const n = (t.getUTCDay() + 6) % 7;
      t.setUTCDate(t.getUTCDate() - n + 3);
      const first = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
      return 1 + Math.round((t - first) / 604800000);
    }

    /* ── Fortschritt ─────────────────────────────────────────────────────────────────────────────── */
    function statTile(label, value, sub){
      return '<div class="fx-stat"><div class="fx-stat-l">' + esc(label) + '</div><div class="fx-stat-v">' + esc(value) + "</div>" + (sub ? '<div class="fx-stat-s">' + esc(sub) + "</div>" : "") + "</div>";
    }
    function weeksSeries(n){
      const out = [];
      const mon0 = mondayOf(new Date());
      for(let i = n - 1; i >= 0; i--){
        const mon = addDays(mon0, -7 * i);
        const s = weekStats(mon);
        out.push({ mon, kw: isoWeekNo(mon), min: s.min, count: s.count, current: i === 0 });
      }
      return out;
    }
    function niceMax(v){
      if(v <= 30) return 30;
      const steps = [30, 60, 90, 120, 150, 180, 240, 300, 360, 480, 600, 900, 1200];
      return steps.find((s)=> s >= v) || Math.ceil(v / 300) * 300;
    }
    function weekChart(){
      const data = weeksSeries(8);
      if(!data.some((d)=> d.count > 0)) return "";
      const max = niceMax(Math.max(...data.map((d)=> d.min)));
      const ticks = [0, max / 2, max];
      const cols = data.map((d, i)=>{
        const hPct = d.min > 0 ? Math.max(2.5, d.min / max * 100) : 0;
        const lab = "KW " + d.kw + (d.current ? " (diese Woche)" : "");
        const val = d.min + " Min.";
        return '<div class="fx-col"><button type="button" class="fx-bar-hit" data-tip-v="' + esc(val) + '" data-tip-l="' + esc(lab + " · " + plural(d.count, "Einheit", "Einheiten")) + '" aria-label="' + esc(lab + ": " + val + ", " + plural(d.count, "Einheit", "Einheiten")) + '">' +
          (d.current && d.min > 0 ? '<span class="fx-bar-val" style="bottom:calc(' + hPct.toFixed(1) + '% + 4px)">' + d.min + "</span>" : "") +
          '<span class="fx-bar' + (d.current ? " cur" : "") + '" style="height:' + hPct.toFixed(1) + '%"></span></button><span class="fx-col-l">' + d.kw + "</span></div>";
      }).join("");
      const grid = ticks.map((t)=> '<div class="fx-grid-l" style="bottom:' + (t / max * 100) + '%"><span>' + Math.round(t) + "</span></div>").join("");
      const table = '<table class="fx-table"><thead><tr><th>Woche</th><th>Einheiten</th><th>Minuten</th></tr></thead><tbody>' +
        data.slice().reverse().map((d)=> "<tr><td>KW " + d.kw + (d.current ? " (aktuell)" : "") + "</td><td>" + d.count + "</td><td>" + d.min + "</td></tr>").join("") + "</tbody></table>";
      return '<div class="card"><div class="card-body"><div class="fx-chart-h"><div><div class="fx-chart-t">Trainingsminuten pro Woche</div><div class="fx-chart-s">Letzte 8 Wochen · Kalenderwoche</div></div>' +
        '<button type="button" class="fx-link" data-a="toggleTable" aria-pressed="' + UI.table + '">' + (UI.table ? "Diagramm" : "Tabelle") + "</button></div>" +
        (UI.table ? table : '<div class="fx-chart"><div class="fx-plot">' + grid + '<div class="fx-cols">' + cols + '</div><div class="fx-tip" role="status" aria-hidden="true"></div></div></div>') + "</div></div>";
    }
    function calendarHtml(){
      const cur = UI.calCursor || new Date();
      const y = cur.getFullYear(), m = cur.getMonth();
      const first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate();
      const lead = dowIdx(first);
      const byDay = {};
      activities().forEach((a)=>{ const d = parseYmd(a.date); if(d.getFullYear() === y && d.getMonth() === m){ const k = d.getDate(); (byDay[k] = byDay[k] || { g: 0, m: 0 }); if(a.manual) byDay[k].m++; else byDay[k].g++; } });
      const today = todayYmd();
      let cells = "";
      for(let i = 0; i < lead; i++) cells += '<div class="fx-cal-c empty"></div>';
      for(let d = 1; d <= days; d++){
        const ds = ymd(new Date(y, m, d)), b = byDay[d];
        const lab = fmtDateLong(ds) + (b ? ": " + (b.g ? plural(b.g, "Einheit", "Einheiten") : "") + (b.g && b.m ? ", " : "") + (b.m ? b.m + " eingetragen" : "") : "");
        cells += '<button type="button" class="fx-cal-c' + (ds === today ? " today" : "") + (b ? " has" : "") + '" data-a="calDay" data-d="' + ds + '" aria-label="' + esc(lab) + '"><span>' + d + "</span>" +
          (b ? '<i class="fx-dots">' + (b.g ? '<b class="fx-dot-g"></b>' : "") + (b.m ? '<b class="fx-dot-m"></b>' : "") + "</i>" : "") + "</button>";
      }
      const ms = monthStats(cur);
      return '<div class="card"><div class="card-body"><div class="fx-week-nav"><button type="button" class="icon-btn" data-a="calMonth" data-v="-1" aria-label="Voriger Monat">' + icon("left", 16) + "</button>" +
        '<div class="fx-week-t"><b>' + MONTHS[m] + " " + y + "</b><span>" + plural(ms.count, "Training", "Trainings") + " · " + ms.min + " Min.</span></div>" +
        '<button type="button" class="icon-btn" data-a="calMonth" data-v="1" aria-label="Nächster Monat">' + icon("right", 16) + "</button></div>" +
        '<div class="fx-cal">' + WD.map((w)=> '<div class="fx-cal-h">' + w + "</div>").join("") + cells + "</div>" +
        '<div class="fx-legend"><span><b class="fx-dot-g"></b> geführte Einheit</span><span><b class="fx-dot-m"></b> eingetragenes Training</span></div></div></div>';
    }
    function historyHtml(){
      const f = UI.hist;
      let rows = ST.data.sessions.map((s)=>({ date: s.date, t: s.start || s.date, name: s.name, min: Math.max(1, Math.round(s.activeSec / 60)), st: s.status, id: s.id, manual: false }))
        .concat(manualActivities().map((a)=>({ date: a.date, t: a.date + "T23:59", name: a.name, min: a.min, st: "manual", id: a.ref, manual: true })));
      if(f === "done") rows = rows.filter((r)=> r.st === "done");
      else if(f === "manual") rows = rows.filter((r)=> r.manual);
      else if(f === "aborted") rows = rows.filter((r)=> r.st === "aborted");
      rows.sort((a, b)=> b.t.localeCompare(a.t));
      const chip = (v, l)=> '<button type="button" class="fx-chip' + (f === v ? " on" : "") + '" data-a="hist" data-v="' + v + '" aria-pressed="' + (f === v) + '">' + l + "</button>";
      const badge = (r)=> r.st === "done" ? '<span class="fx-badge ok">' + icon("check", 12) + " abgeschlossen</span>" : r.st === "aborted" ? '<span class="fx-badge">abgebrochen · zählt nicht</span>' : '<span class="fx-badge">eingetragen</span>';
      return '<div class="fx-chips">' + chip("all", "Alle") + chip("done", "Abgeschlossen") + chip("manual", "Eingetragen") + chip("aborted", "Abgebrochen") + "</div>" +
        (rows.length ? '<div class="fx-hist">' + rows.slice(0, 60).map((r)=> '<button type="button" class="fx-hist-r" data-a="' + (r.manual ? "openManual" : "openSession") + '" data-id="' + esc(r.id) + '" data-d="' + r.date + '">' +
          '<span class="fx-hist-d">' + esc(fmtDateShort(r.date)) + '</span><span class="fx-hist-m"><b>' + esc(r.name) + "</b>" + badge(r) + '</span><span class="fx-hist-min">' + (r.min ? r.min + " Min." : "") + "</span></button>").join("") + "</div>"
          : '<div class="fx-empty">Noch nichts in dieser Ansicht.</div>');
    }
    PAGES.progress = ()=>{
      const wk = weekStats(), ms = monthStats(), tot = totalStats(), st = streaks(), goal = plan().goal;
      let h = pageHead("Fortschritt", "Gezählt werden nur abgeschlossene Einheiten und eingetragene Trainings.");
      if(!tot.count && !ST.data.sessions.length){
        h += '<div class="card"><div class="card-body fx-empty-big">' + icon("chart", 34) + "<b>Noch keine abgeschlossene Einheit</b><span>Sobald du ein Programm bis zum Ende machst (oder ein Training einträgst), erscheinen hier Wochen, Serien, Kalender und Verlauf.</span>" +
          '<button type="button" class="primary-btn" data-a="assist">Was passt heute?</button></div></div>';
        return h + calendarHtml() + safetyFoot();
      }
      h += '<div class="fx-stats">' +
        statTile("Diese Woche", plural(wk.count, "Einheit", "Einheiten"), wk.min + " Min.") +
        statTile("Dieser Monat", plural(ms.count, "Einheit", "Einheiten"), ms.min + " Min.") +
        statTile("Gesamt", plural(tot.count, "Einheit", "Einheiten"), fmtMin(tot.min * 60)) +
        statTile("Aktuelle Serie", plural(st.current, "Tag", "Tage"), st.today ? "heute schon dabei" : (st.current ? "heute noch offen" : "")) +
        statTile("Längste Serie", plural(st.longest, "Tag", "Tage"), "") +
        statTile("Übungen gemacht", String(tot.exercises), "in geführten Einheiten") + "</div>";
      if(goal.sessions > 0) h += '<div class="card"><div class="card-body"><div class="fx-goal-t"><span>Wochenziel</span><b>' + wk.count + " von " + goal.sessions + " Einheiten</b></div>" + meter(wk.count, goal.sessions, "Wochenziel") + "</div></div>";
      h += weekChart();
      h += calendarHtml();
      h += section("Verlauf", "");
      h += historyHtml();
      h += '<div class="fx-export"><button type="button" class="secondary-btn" data-a="export" data-v="json">' + icon("download", 16) + ' Export (JSON)</button><button type="button" class="secondary-btn" data-a="export" data-v="csv">' + icon("download", 16) + " Export (CSV)</button></div>";
      return h + safetyFoot();
    };
    AFTER.progress = (root)=>{
      // Tooltip für die Wochenbalken (Maus, Finger und Tastatur)
      const plot = root.querySelector(".fx-plot");
      if(!plot) return;
      const tip = plot.querySelector(".fx-tip");
      const show = (b)=>{
        tip.textContent = "";
        const v = document.createElement("b"); v.textContent = b.dataset.tipV;
        const l = document.createElement("span"); l.textContent = b.dataset.tipL;
        tip.appendChild(v); tip.appendChild(l);
        const pr = plot.getBoundingClientRect(), br = b.getBoundingClientRect();
        const w = tip.offsetWidth || 120;
        // ganz sichtbar halten: links darf er in den Rand der Achsenbeschriftung (30 px), rechts nicht über die Karte hinaus
        tip.style.left = clamp(br.left - pr.left + br.width / 2, w / 2 - 28, pr.width - w / 2 + 4) + "px";
        tip.classList.add("on");
        plot.querySelectorAll(".fx-bar-hit").forEach((x)=> x.classList.toggle("hov", x === b));
      };
      const hide = ()=>{ tip.classList.remove("on"); plot.querySelectorAll(".fx-bar-hit.hov").forEach((x)=> x.classList.remove("hov")); };
      plot.querySelectorAll(".fx-bar-hit").forEach((b)=>{
        b.addEventListener("pointerenter", ()=> show(b));
        b.addEventListener("focus", ()=> show(b));
        b.addEventListener("click", ()=> show(b));
        b.addEventListener("pointerleave", hide);
        b.addEventListener("blur", hide);
      });
    };

    /* ── Aktionen der Seiten ─────────────────────────────────────────────────────────────────────── */
    // Zu welcher Übungsliste (Training oder Yoga) gehört das angetippte Element? Beide können gleichzeitig offen sein.
    function libOf(t){ const p = t.closest(".fx-acc"); return p ? { root: p.querySelector(".fx-acc-in"), scope: p.dataset.key } : null; }
    const ACT = {
      go: (t)=> nav(t.dataset.p),
      back: ()=> back(),
      acc: (t)=> toggleAcc(t.dataset.p),
      seg: (t)=>{ UI.seg[t.dataset.k] = t.dataset.v; fillPanel(t.dataset.k); },
      prog: (t)=> openProgram(t.dataset.id),
      ex: (t)=> openExercise(t.dataset.id),
      start: (t)=> startProgram(t.dataset.id),
      assist: ()=> openAssistant(),
      settings: (t)=> openSettings(t.dataset.sec),
      safety: ()=> openSafety(),
      sources: ()=> openSources(),
      fav: (t)=>{ const on = toggleFav(t.dataset.k, t.dataset.id); t.classList.toggle("on", on); t.setAttribute("aria-pressed", String(on)); t.setAttribute("aria-label", on ? "Aus Favoriten entfernen" : "Zu Favoriten");
        const l = libOf(t); if(l && UI.lib[l.scope].fav && t.dataset.k === "ex") renderLibList(l.root, l.scope); },
      resume: ()=> resumeActive(),
      discard: ()=>{ clearActive(); renderPage(); showToast("Unterbrochene Einheit verworfen"); },
      newCustom: ()=> openEditor(null),
      homePlan: ()=>{ applyHomePlan(); renderPage(); showToast("Freitag und Sonntag stehen im Wochenplan"); },
      libType: (t)=>{ const l = libOf(t), f = UI.lib[l.scope]; f.type = t.dataset.v; l.root.querySelectorAll('[data-a="libType"]').forEach((c)=>{ const on = c.dataset.v === f.type; c.classList.toggle("on", on); c.setAttribute("aria-pressed", String(on)); }); renderLibList(l.root, l.scope); },
      libFav: (t)=>{ const l = libOf(t), f = UI.lib[l.scope]; f.fav = !f.fav; t.classList.toggle("on", f.fav); t.setAttribute("aria-pressed", String(f.fav)); renderLibList(l.root, l.scope); },
      planWeek: (t)=>{ UI.planOff = clamp(UI.planOff + Number(t.dataset.v), -8, 8); renderPage(); },
      planDay: (t)=> openPlanDay(t.dataset.d),
      planWizard: ()=> openPlanWizard(),
      goal: (t)=>{
        const g = plan().goal, k = t.dataset.k;
        g[k] = clamp(g[k] + Number(t.dataset.v), 0, k === "sessions" ? 14 : 1500);
        plan().updatedAt = nowIso(); save(); renderPage();
      },
      calMonth: (t)=>{ const c = UI.calCursor || new Date(); UI.calCursor = new Date(c.getFullYear(), c.getMonth() + Number(t.dataset.v), 1); renderPage(); },
      calDay: (t)=> openDay(t.dataset.d),
      hist: (t)=>{ UI.hist = t.dataset.v; renderPage(); },
      toggleTable: ()=>{ UI.table = !UI.table; renderPage(); },
      openSession: (t)=> openSessionSheet(t.dataset.id),
      openManual: (t)=>{ try{ openTrainingForm(t.dataset.d, t.dataset.id); }catch(e){ console.error(e); } },
      export: (t)=> exportData(t.dataset.v)
    };
