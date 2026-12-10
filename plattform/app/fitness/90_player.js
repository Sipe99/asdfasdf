    /* ─────────────────────────────────────────────────────────────────────────────────────────────
       Fitness & Gesundheit 2.0 · 90_player.js – geführte Einheit: Vollbild-Player, Abschluss, Mini-Player
       Ablauf und Zeit liegen in 60_engine.js (Uhrzeit-basiert); hier wird nur angezeigt und bedient.
       ───────────────────────────────────────────────────────────────────────────────────────────── */
    const PL = { el: null, mini: null, live: null, open: false, idx: -1, raf: 0, lastSec: -1, lastLeft: -1, confirm: false, wasRunning: false,
      pre: null, preId: "", miniKey: "", noteTimer: null };
    const RING_C = 2 * Math.PI * 54;
    const PHASE = { prep: "Gleich geht's los", work: "Übung", hold: "Halten", set: "Satz", switch: "Seite wechseln", setrest: "Satzpause", rest: "Pause" };

    function plHost(){ return document.querySelector(".device") || document.body; }
    function plEnsure(){
      if(!PL.el){
        PL.el = document.getElementById("fx-player") || plHost().appendChild(document.createElement("div"));
        PL.el.id = "fx-player";
        PL.el.className = "fx-player";
        PL.el.setAttribute("role", "dialog");
        PL.el.setAttribute("aria-modal", "true");
        PL.el.setAttribute("aria-label", "Geführte Einheit");
        bindRoot(PL.el, PACT);
        PL.el.addEventListener("input", (ev)=>{ if(ev.target && ev.target.id === "fx-sum-note"){ clearTimeout(PL.noteTimer); PL.noteTimer = setTimeout(flushSumNote, 800); } });
      }
      if(!PL.mini){
        PL.mini = document.getElementById("fx-mini") || plHost().appendChild(document.createElement("div"));
        PL.mini.id = "fx-mini";
        PL.mini.className = "fx-mini";
        bindRoot(PL.mini, PACT);
      }
      if(!PL.live){
        PL.live = document.getElementById("fx-live") || plHost().appendChild(document.createElement("div"));
        PL.live.id = "fx-live";
        PL.live.className = "fx-sr";
        PL.live.setAttribute("aria-live", "polite");
      }
    }
    function live(text){ if(PL.live && text){ PL.live.textContent = ""; setTimeout(()=>{ PL.live.textContent = text; }, 30); } }
    function refreshPage(){ try{ if(view && view.querySelector(".fx-root")) renderPage(); }catch(e){ console.error(e); } }

    /* ── Hilfen ──────────────────────────────────────────────────────────────────────────────────── */
    function plInfo(r){
      const st = r.compiled.steps[r.idx] || { k: "done" };
      const list = r.compiled.list;
      const ei = st.ei != null ? clamp(st.ei, 0, list.length - 1) : list.length - 1;
      const x = list[ei] || null;
      return { r, st, ei, x, e: x ? x.e : null, n: list.length, next: list[ei + 1] || null };
    }
    function plProgress(r, now){
      const key = r.id + "|" + r.compiled.steps.length;
      if(PL.preId !== key){
        const a = [0];
        r.compiled.steps.forEach((s, i)=> a.push(a[i] + stepSec(s)));
        PL.pre = a; PL.preId = key;
      }
      const st = r.compiled.steps[r.idx];
      const ext = isTimed(st) ? stepMs(r, st) / 1000 - stepSec(st) : 0;          // verlängerte Pause
      const total = (PL.pre[PL.pre.length - 1] || 1) + ext;
      const done = PL.pre[r.idx] + Math.min(stepSec(st) + ext, stepElapsed(r, now) / 1000);
      return { frac: clamp(done / total, 0, 1), left: Math.max(0, total - done) };
    }
    function plFig(e, anim){ return e ? FIG.render(e, { anim, ghost: !anim, hl: e.fig && e.fig.hl ? e.fig.hl : e.mt.slice(0, 2) }) : ""; }
    function cueOf(x){ return x ? (x.it.note || x.e.cue || "") : ""; }
    function ringHtml(kind){
      return '<div class="fx-ring fx-ring-' + kind + '"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="fx-ring-bg" cx="60" cy="60" r="54"/>' +
        '<circle class="fx-ring-fg" cx="60" cy="60" r="54" stroke-dasharray="' + RING_C.toFixed(2) + '" stroke-dashoffset="0" transform="rotate(-90 60 60)"/></svg>' +
        '<div class="fx-ring-c"><b class="fx-ring-time">0:00</b><span>übrig</span></div></div>';
    }
    function pauseText(r){
      if(r.pauseReason === "restore") return "Unterbrochene Einheit – tippe auf Start, wenn du bereit bist.";
      if(r.pauseReason === "auto"){
        const st = cur();
        return st && st.k === "set" ? "Automatisch angehalten – lange kein Satz bestätigt." : "Automatisch angehalten – die App war länger im Hintergrund.";
      }
      return "Angehalten";
    }
    function liveText(I){
      const st = I.st, e = I.e;
      if(!e) return "";
      if(st.k === "prep") return "Gleich geht's los: " + e.name;
      if(st.k === "work") return "Übung " + (I.ei + 1) + " von " + I.n + ": " + e.name + (st.side ? ", " + st.side : "") + ", " + fmtSecShort(st.sec);
      if(st.k === "hold") return e.name + ": halten, Satz " + st.set + " von " + st.sets + (st.side ? ", " + st.side : "") + ", " + st.sec + " Sekunden";
      if(st.k === "set") return e.name + ": Satz " + st.set + " von " + st.sets + ", " + st.reps + " Wiederholungen" + (st.side ? ", " + st.side : "");
      if(st.k === "switch") return "Seite wechseln";
      if(st.k === "setrest") return "Satzpause, " + st.sec + " Sekunden";
      if(st.k === "rest") return "Pause, " + st.sec + " Sekunden. Als Nächstes: " + e.name;
      return "";
    }

    /* ── Vollbild-Player ─────────────────────────────────────────────────────────────────────────── */
    function renderPlayer(){
      plEnsure();
      const r = ENG.run;
      if(!r){ PL.el.innerHTML = ""; return; }
      if(r.endedAt){ renderSummary(); return; }
      const I = plInfo(r), st = I.st, e = I.e, x = I.x;
      PL.idx = r.idx; PL.lastSec = -1; PL.lastLeft = -1;
      const work = st.k === "work" || st.k === "hold" || st.k === "set";
      const anim = (st.k === "work" || st.k === "set") && !reducedMotion();
      const ring = st.k === "switch" ? "switch" : work ? "work" : "rest";
      const sideTag = st.side ? '<span class="fx-pl-side">' + esc(st.side) + "</span>" : "";
      let phase, sub = "", body = "", fixed = "";
      if(st.k === "prep"){
        phase = PHASE.prep;
        sub = "Übung 1 von " + I.n + " · " + doseText(x.d, e);
        body = ringHtml(ring) + '<div class="fx-pl-line">' + esc("Ausgangsposition: " + e.start) + "</div>";
      }else if(st.k === "work"){
        phase = "Übung " + (I.ei + 1) + " von " + I.n;
        body = ringHtml(ring) + (cueOf(x) ? '<div class="fx-pl-line">' + esc(cueOf(x)) + "</div>" : "");
      }else if(st.k === "hold"){
        phase = "Halten · Satz " + st.set + " von " + st.sets;
        body = ringHtml(ring) + (cueOf(x) ? '<div class="fx-pl-line">' + esc(cueOf(x)) + "</div>" : "");
      }else if(st.k === "set"){
        phase = "Satz " + st.set + " von " + st.sets;
        body = '<div class="fx-set"><div class="fx-set-big"><b>' + st.reps + "</b><span>Wiederholungen" + (e.alt ? " – abwechselnd je Seite" : "") + "</span></div>" +
          '<div class="fx-set-time">Satzzeit <b>0:00</b></div></div>' +
          (cueOf(x) ? '<div class="fx-pl-line">' + esc(cueOf(x)) + "</div>" : "");
        // immer sichtbar, auch auf kleinen Bildschirmen (nicht im scrollbaren Bereich)
        fixed = '<div class="fx-pl-setbar"><button type="button" class="primary-btn fx-set-done" data-a="setDone">' + icon("check", 20) + " Satz fertig</button></div>";
      }else if(st.k === "switch"){
        phase = PHASE.switch;
        body = ringHtml(ring) + '<div class="fx-pl-line fx-pl-strong">Jetzt: ' + esc(st.side || "andere Seite") + "</div>";
      }else if(st.k === "setrest"){
        phase = PHASE.setrest;
        body = ringHtml(ring) + '<div class="fx-pl-line fx-pl-strong">Gleich: Satz ' + st.set + " von " + (x.d.sets || st.set) + "</div>";
      }else{
        phase = "Pause · als Nächstes Übung " + (I.ei + 1) + " von " + I.n;
        sub = doseText(x.d, e);
        body = ringHtml(ring) + '<div class="fx-pl-line">Locker atmen, Schultern lösen, kurz trinken.</div>';
      }
      const breath = work && e.breath ? '<div class="fx-pl-breath">' + icon("heart", 15) + "<span>" + esc(e.breath) + "</span></div>" : "";
      let nextRow = "";
      if(work || st.k === "switch" || st.k === "setrest"){
        nextRow = I.next ? '<div class="fx-pl-next"><span class="fx-ex-thumb">' + FIG.thumb(I.next.e) + '</span><span class="fx-pl-next-t"><em>Als Nächstes</em><b>' + esc(I.next.e.name) + "</b></span><span class=\"fx-pl-next-d\">" + esc(doseText(I.next.d, I.next.e)) + "</span></div>"
          : '<div class="fx-pl-next fx-pl-last">' + icon("flame", 18) + "<span>Letzte Übung – gleich geschafft!</span></div>";
      }
      const canRepeat = st.k !== "prep";
      const skipLabel = st.k === "set" ? "Satz überspringen" : st.k === "rest" || st.k === "setrest" ? "Pause überspringen" : st.k === "prep" ? "Jetzt starten" : "Weiter";
      const extra = (st.k === "rest" || st.k === "setrest" || st.k === "prep" ? '<button type="button" class="fx-pill fx-pill-ghost" data-a="addRest">+15 s</button>' : "") +
        (work || st.k === "switch" || st.k === "setrest" ? '<button type="button" class="fx-pill fx-pill-ghost" data-a="skipEx">Übung überspringen</button>' : "") +
        '<button type="button" class="fx-pill fx-pill-ghost" data-a="info">' + icon("info", 15) + " Anleitung</button>";
      PL.el.setAttribute("data-phase", ring);
      PL.el.innerHTML = '<div class="fx-pl-in fx-pl-' + ring + '">' +
        '<div class="fx-pl-top"><button type="button" class="fx-pl-ib" data-a="askEnd" aria-label="Einheit beenden">' + icon("close", 22) + "</button>" +
        '<div class="fx-pl-tt"><b>' + esc(r.prog.name) + '</b><span class="fx-pl-sub"></span></div>' +
        '<button type="button" class="fx-pl-ib" data-a="minimize" aria-label="Verkleinern">' + icon("minimize", 22) + "</button></div>" +
        '<div class="fx-pl-bar" aria-hidden="true"><i></i></div>' +
        '<div class="fx-pl-main">' +
        '<div class="fx-pl-phase"><span>' + esc(phase) + "</span>" + sideTag + "</div>" +
        '<div class="fx-pl-fig">' + plFig(e, anim) + "</div>" +
        '<h2 class="fx-pl-name">' + esc(e.name) + "</h2>" + (sub ? '<div class="fx-pl-dose">' + esc(sub) + "</div>" : "") +
        '<div class="fx-pl-pnote" aria-hidden="true"></div>' +
        body + breath + "</div>" +
        fixed + nextRow +
        '<div class="fx-pl-ctl">' +
        '<button type="button" class="fx-pl-cb" data-a="repeat"' + (canRepeat ? "" : " disabled") + ' aria-label="' + (st.k === "rest" ? "Vorige Übung wiederholen" : "Übung von vorn") + '">' + icon("repeat", 22) + "<span>Wiederholen</span></button>" +
        '<button type="button" class="fx-pl-play" data-a="toggle" aria-label="Anhalten">' + icon("pause", 34) + "</button>" +
        '<button type="button" class="fx-pl-cb" data-a="skip" aria-label="' + skipLabel + '">' + icon("skip", 22) + "<span>" + (st.k === "prep" ? "Los" : "Weiter") + "</span></button></div>" +
        '<div class="fx-pl-extra">' + extra + "</div>" +
        "</div>" + confirmHtml();
      plSyncPause();
      plUpdate();
    }
    function confirmHtml(){
      return '<div class="fx-pl-confirm" aria-hidden="true"><div class="fx-pl-cbox" role="alertdialog" aria-modal="true" aria-labelledby="fx-pl-ct">' +
        '<h3 id="fx-pl-ct">Einheit beenden?</h3><p class="fx-pl-cmsg"></p>' +
        '<button type="button" class="primary-btn" data-a="keepGoing">Weiter trainieren</button>' +
        '<button type="button" class="secondary-btn fx-danger" data-a="endNow">Einheit beenden</button></div></div>';
    }
    // Laufende Anzeige (Ring, Restzeit, Fortschritt) – ohne neu zu zeichnen
    function plUpdate(){
      const r = ENG.run;
      if(!r || !PL.el || r.endedAt || !PL.open) return;
      if(r.idx !== PL.idx){ renderPlayer(); return; }
      const now = Date.now(), st = r.compiled.steps[r.idx];
      const pr = plProgress(r, now);
      const bar = PL.el.querySelector(".fx-pl-bar i");
      if(bar) bar.style.transform = "scaleX(" + pr.frac.toFixed(4) + ")";
      const leftMin = Math.round(pr.left / 60);
      if(leftMin !== PL.lastLeft){
        PL.lastLeft = leftMin;
        const sub = PL.el.querySelector(".fx-pl-sub");
        if(sub) sub.textContent = pr.left < 30 ? "gleich geschafft" : "noch " + fmtMin(pr.left, true);
      }
      if(isTimed(st)){
        const rem = stepRemaining(r, now);
        const frac = st.sec > 0 ? clamp(rem / stepMs(r, st), 0, 1) : 0;
        const fg = PL.el.querySelector(".fx-ring-fg");
        if(fg) fg.setAttribute("stroke-dashoffset", (RING_C * (1 - frac)).toFixed(2));
        const s = Math.ceil(rem / 1000);
        if(s !== PL.lastSec){
          PL.lastSec = s;
          const t = PL.el.querySelector(".fx-ring-time");
          if(t) t.textContent = fmtClock(s);
          const ringEl = PL.el.querySelector(".fx-ring");
          if(ringEl) ringEl.classList.toggle("fx-ring-end", s <= 3 && st.sec >= 8 && !r.paused);
        }
      }else if(st.k === "set"){
        const s = Math.floor(stepElapsed(r, now) / 1000);
        if(s !== PL.lastSec){ PL.lastSec = s; const t = PL.el.querySelector(".fx-set-time b"); if(t) t.textContent = fmtClock(s); }
      }
    }
    function plSyncPause(){
      const r = ENG.run;
      if(!r || !PL.el) return;
      const p = !!r.paused && !r.endedAt;
      const inner = PL.el.querySelector(".fx-pl-in");
      if(inner) inner.classList.toggle("is-paused", p);
      const b = PL.el.querySelector(".fx-pl-play");
      if(b){ b.innerHTML = icon(p ? "play" : "pause", 34); b.setAttribute("aria-label", p ? (r.pauseReason === "restore" ? "Start" : "Fortsetzen") : "Anhalten"); }
      const note = PL.el.querySelector(".fx-pl-pnote");
      if(note) note.textContent = p ? pauseText(r) : "";
      PL.el.querySelectorAll(".fx-pl-fig svg").forEach((svg)=>{ try{ if(p) svg.pauseAnimations(); else svg.unpauseAnimations(); }catch(e){} });
    }
    function rafLoop(){
      PL.raf = 0;
      const r = ENG.run;
      if(!PL.open || !r || r.endedAt) return;
      plUpdate();
      PL.raf = requestAnimationFrame(rafLoop);
    }
    function startRaf(){ if(!PL.raf && !reducedMotion()) PL.raf = requestAnimationFrame(rafLoop); }
    function stopRaf(){ if(PL.raf){ cancelAnimationFrame(PL.raf); PL.raf = 0; } }

    /* ── Beenden mit Rückfrage (nichts läuft danach von selbst weiter) ─────────────────────────── */
    function askEnd(){
      const r = ENG.run;
      if(!r || r.endedAt){ closePlayer(); return; }
      PL.wasRunning = !r.paused;
      if(!r.paused) pause();
      const done = r.ex.filter((x)=> exResult(x) === "done").length;
      const box = PL.el.querySelector(".fx-pl-confirm");
      if(!box) return;
      box.querySelector(".fx-pl-cmsg").textContent = "Bisher " + plural(done, "Übung", "Übungen") + " von " + r.ex.length + " geschafft. Abgebrochene Einheiten zählen nicht in der Statistik." +
        (done >= 1 ? " Wenn du schon über eine Minute geübt hast, steht sie als „abgebrochen“ im Verlauf." : "");
      box.classList.add("on");
      box.setAttribute("aria-hidden", "false");
      PL.confirm = true;
      setTimeout(()=>{ try{ box.querySelector(".primary-btn").focus({ preventScroll: true }); }catch(e){} }, 40);
    }
    function hideConfirm(){
      PL.confirm = false;
      const box = PL.el && PL.el.querySelector(".fx-pl-confirm");
      if(box){ box.classList.remove("on"); box.setAttribute("aria-hidden", "true"); }
    }

    /* ── Abschluss ───────────────────────────────────────────────────────────────────────────────── */
    function renderSummary(){
      plEnsure();
      const r = ENG.run;
      if(!r || !r.result) return;
      const res = r.result, s = res.session;
      PL.idx = -2;
      stopRaf();
      const stored = res.stored ? ST.data.sessions.find((x)=> x.id === s.id) : null;
      const sets = s.exercises.reduce((a, x)=> a + (x.sets || 0), 0);
      let h = '<div class="fx-pl-top"><span class="fx-pl-ib fx-pl-ghost"></span><div class="fx-pl-tt"><b>' + esc(r.prog.name) + "</b><span>" + esc(fmtDateLong(s.date)) + "</span></div>" +
        '<button type="button" class="fx-pl-ib" data-a="closeDone" aria-label="Schließen">' + icon("close", 22) + "</button></div>";
      h += '<div class="fx-sum-scroll">';
      if(res.completed){
        const stk = streaks();
        h += '<div class="fx-sum-hero ok"><span class="fx-sum-ic">' + icon("check", 40) + '</span><h2>Geschafft!</h2><p>Einheit abgeschlossen – sie zählt in deinem Fortschritt.' +
          (stk.current >= 2 ? " Serie: " + stk.current + " Tage in Folge." : "") + "</p></div>";
      }else{
        h += '<div class="fx-sum-hero"><span class="fx-sum-ic">' + icon("info", 36) + "</span><h2>Einheit beendet</h2><p>" +
          (res.reachedEnd ? "Weniger als die Hälfte der Übungen wurde erledigt – diese Einheit zählt nicht in der Statistik." : "Abgebrochen – abgebrochene Einheiten zählen nicht in der Statistik.") +
          (res.stored ? " Sie steht als „abgebrochen“ im Verlauf." : "") + "</p></div>";
      }
      h += '<div class="fx-stats fx-sum-stats">' + statTile("Aktive Zeit", fmtMin(s.activeSec), s.planSec ? "geplant " + fmtMin(s.planSec, true) : "") +
        statTile("Übungen", res.done + " von " + res.total, "erledigt") + (sets ? statTile("Sätze", String(sets), s.exercises.reduce((a, x)=> a + (x.reps || 0), 0) + " Wiederholungen") : "") + "</div>";
      h += '<div class="fx-sess-ex">' + s.exercises.map((x)=> '<div class="fx-sess-r"><span class="fx-st fx-st-' + x.st + '">' + (x.st === "done" ? icon("check", 13) : x.st === "partial" ? "½" : "–") + "</span><b>" + esc(x.name) + "</b><span>" +
        esc(x.st === "skipped" ? "übersprungen" : x.sets ? x.sets + " × " + Math.round(x.reps / Math.max(1, x.sets)) + " Wdh." : fmtSecShort(x.sec)) + "</span></div>").join("") + "</div>";
      if(stored){
        h += '<div class="fx-q-t">Wie war es?</div><div class="fx-chips">' + FEEL.map(([v, l])=> '<button type="button" class="fx-chip' + (stored.feel === v ? " on" : "") + '" data-a="feel" data-v="' + v + '" aria-pressed="' + (stored.feel === v) + '">' + l + "</button>").join("") + "</div>";
        h += '<label class="fx-field"><span>Notiz (optional)</span><textarea id="fx-sum-note" rows="2" maxlength="2000" placeholder="z. B. Rücken danach lockerer">' + esc(stored.note) + "</textarea></label>";
      }
      h += '<div class="fx-note">' + esc(SAFETY.short) + "</div>";
      h += "</div>";
      h += '<div class="fx-sum-act"><button type="button" class="primary-btn" data-a="closeDone">Fertig</button><button type="button" class="secondary-btn" data-a="again">' + icon("repeat", 15) + " Nochmal</button></div>";
      PL.el.setAttribute("data-phase", res.completed ? "done" : "rest");
      PL.el.innerHTML = '<div class="fx-pl-in fx-sum">' + h + "</div>";
    }
    function flushSumNote(){
      clearTimeout(PL.noteTimer);
      const r = ENG.run, n = PL.el && PL.el.querySelector("#fx-sum-note");
      if(!r || !r.result || !n) return;
      const s = ST.data.sessions.find((x)=> x.id === r.result.session.id);
      const v = n.value.slice(0, 2000);
      if(s && v !== (s.note || "")) updateSession(s.id, { note: v });
    }

    /* ── Öffnen, verkleinern, schließen ──────────────────────────────────────────────────────────── */
    function openPlayer(){
      const r = ENG.run;
      if(!r) return;
      plEnsure();
      hideConfirm();
      PL.open = true;
      PL.idx = -1;
      if(r.endedAt) renderSummary(); else renderPlayer();
      PL.el.classList.add("open");
      document.body.classList.add("fx-player-on");
      miniSync();
      if(!r.endedAt){ startRaf(); live(liveText(plInfo(r))); }
      setTimeout(()=>{ try{ const b = PL.el.querySelector(r.endedAt ? ".fx-sum-act .primary-btn" : ".fx-pl-play"); if(b) b.focus({ preventScroll: true }); }catch(e){} }, 80);
    }
    function minimizePlayer(){
      if(!PL.open) return;
      PL.open = false;
      hideConfirm();
      PL.el.classList.remove("open");
      document.body.classList.remove("fx-player-on");
      stopRaf();
      miniSync();
      refreshPage();
    }
    function closePlayer(){
      const r = ENG.run;
      if(r && !r.endedAt) return false;            // eine laufende Einheit wird nie still geschlossen
      flushSumNote();
      if(r) close();                               // → Ereignis „close“ räumt die Anzeige auf
      else plHide();
      return true;
    }
    function plHide(){
      plEnsure();
      PL.open = false; PL.idx = -1;
      hideConfirm();
      stopRaf();
      PL.el.classList.remove("open");
      setTimeout(()=>{ if(!PL.open) PL.el.innerHTML = ""; }, 350);
      document.body.classList.remove("fx-player-on");
      miniSync();
    }

    /* ── Mini-Player über der Leiste ─────────────────────────────────────────────────────────────── */
    function miniSync(){
      plEnsure();
      const r = ENG.run;
      const show = !!r && !PL.open;
      PL.mini.classList.toggle("on", show);
      document.body.classList.toggle("fx-mini-on", show);
      if(show) miniRender();
      else if(PL.miniKey){ PL.mini.innerHTML = ""; PL.miniKey = ""; }
    }
    function miniRender(){
      const r = ENG.run;
      if(!r) return;
      if(r.endedAt){
        if(PL.miniKey === "end") return;
        const ok = !!(r.result && r.result.completed);
        PL.mini.innerHTML = '<div class="fx-mini-in"><button type="button" class="fx-mini-main" data-a="expand"><span class="fx-mini-ic' + (ok ? " ok" : "") + '">' + icon(ok ? "check" : "info", 20) + "</span>" +
          '<span class="fx-mini-t"><b>' + (ok ? "Geschafft!" : "Einheit beendet") + "</b><span>" + esc(r.prog.name) + '</span></span></button><button type="button" class="fx-pill" data-a="expand">Ergebnis</button></div>';
        PL.miniKey = "end";
        return;
      }
      const I = plInfo(r);
      const key = r.id + "|" + r.idx + "|" + r.paused;
      if(key !== PL.miniKey){
        PL.miniKey = key;
        PL.mini.innerHTML = '<div class="fx-mini-in"><button type="button" class="fx-mini-main" data-a="expand" aria-label="Einheit öffnen"><span class="fx-mini-fig">' + (I.e ? FIG.thumb(I.e) : "") + "</span>" +
          '<span class="fx-mini-t"><b>' + esc(I.e ? I.e.name : r.prog.name) + '</b><span class="fx-mini-s"></span></span></button>' +
          '<button type="button" class="fx-mini-btn" data-a="toggle" aria-label="' + (r.paused ? "Fortsetzen" : "Anhalten") + '">' + icon(r.paused ? "play" : "pause", 22) + "</button>" +
          '<i class="fx-mini-bar" aria-hidden="true"><b></b></i></div>';
      }
      const st = I.st, now = Date.now();
      const s = PL.mini.querySelector(".fx-mini-s");
      if(s){
        const ph = st.k === "set" ? "Satz " + st.set + "/" + st.sets + " · " + st.reps + " Wdh." : (PHASE[st.k] || "");
        const t = isTimed(st) ? fmtClock(Math.ceil(stepRemaining(r, now) / 1000)) : "";
        s.textContent = (r.paused ? "Angehalten · " : "") + ph + (t ? " · " + t : "");
      }
      const bar = PL.mini.querySelector(".fx-mini-bar b");
      if(bar) bar.style.transform = "scaleX(" + plProgress(r, now).frac.toFixed(4) + ")";
    }

    /* ── Bedienung ───────────────────────────────────────────────────────────────────────────────── */
    const PACT = {
      askEnd: ()=> askEnd(),
      keepGoing: ()=>{ hideConfirm(); if(PL.wasRunning && ENG.run && !ENG.run.endedAt) resume(); },
      endNow: ()=>{ hideConfirm(); abort(); },
      minimize: ()=> minimizePlayer(),
      expand: ()=> openPlayer(),
      toggle: ()=>{ const r = ENG.run; if(!r || r.endedAt) return; audioUnlock(); if(r.paused) resume(); else pause(); },
      skip: ()=>{ const r = ENG.run; if(!r || r.endedAt) return; next(true); },
      setDone: ()=>{ const r = ENG.run; if(!r || r.endedAt) return; if(r.paused) resume(); next(); },
      repeat: ()=>{ repeatExercise(); showToast("Übung beginnt von vorn"); },
      skipEx: ()=> skipExercise(),
      addRest: ()=>{ addRest(15); PL.lastSec = -1; plUpdate(); },
      info: ()=>{ const r = ENG.run; if(!r || r.endedAt) return; const I = plInfo(r); if(!r.paused){ pause(); showToast("Angehalten – weiter mit ▶"); } if(I.e) openExercise(I.e.id); },
      feel: (t)=>{
        const r = ENG.run;
        if(!r || !r.result) return;
        const s = ST.data.sessions.find((x)=> x.id === r.result.session.id);
        if(!s) return;
        const v = Number(t.dataset.v);
        updateSession(s.id, { feel: s.feel === v ? 0 : v });
        PL.el.querySelectorAll('[data-a="feel"]').forEach((c)=>{ const on = Number(c.dataset.v) === s.feel; c.classList.toggle("on", on); c.setAttribute("aria-pressed", String(on)); });
      },
      closeDone: ()=> closePlayer(),
      again: ()=>{ const r = ENG.run; const id = r && r.prog ? r.prog.id : ""; closePlayer(); if(id && getProgram(id)) startProgram(id); else showToast("Dieses Programm gibt es nicht mehr"); }
    };

    /* ── Ereignisse des Ablaufs ──────────────────────────────────────────────────────────────────── */
    onRun((ev, r)=>{
      if(!PL.el && ev !== "start") plEnsure();
      if(ev === "close"){ plHide(); refreshPage(); return; }
      if(!r) return;
      plEnsure();
      if(ev === "finish"){
        hideConfirm();
        if(PL.open) renderSummary();
        miniSync();
        live(r.result && r.result.completed ? "Geschafft! Einheit abgeschlossen." : "Einheit beendet.");
        refreshPage();
        return;
      }
      if(ev === "start") PL.idx = -1;
      if(PL.open){
        if(r.idx !== PL.idx) renderPlayer();
        else if(ev === "pause" || ev === "resume"){ plSyncPause(); plUpdate(); }
        else if(!PL.raf) plUpdate();
        if(ev === "resume") startRaf();
      }else if(PL.mini && PL.mini.classList.contains("on")) miniRender();
      else miniSync();
      if(ev === "step" || ev === "start") live(liveText(plInfo(r)));
    });
    document.addEventListener("keydown", (ev)=>{
      if(ev.key !== "Escape" || !PL.open || ev.defaultPrevented || SHEETS.length) return;
      const co = document.getElementById("confirm-overlay");
      if(co && co.classList.contains("open")) return;
      ev.preventDefault();
      if(PL.confirm){ PACT.keepGoing(); return; }
      if(ENG.run && ENG.run.endedAt) closePlayer(); else minimizePlayer();
    });
