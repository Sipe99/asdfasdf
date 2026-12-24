    /* ─────────────────────────────────────────────────────────────────────────────────────────────
       Fitness & Gesundheit 2.0 · 82_sheets.js – Blätter (von unten einfahrend, stapelbar)
       Programm, Übung, Assistent, Einstellungen, Sicherheit, Quellen, eigenes Programm,
       Plan-Tag, Plan-Vorschlag, Kalendertag, Einheit, Export, Erinnerungen.
       ───────────────────────────────────────────────────────────────────────────────────────────── */
    const SHEETS = [];
    function openSheet(title, body, act, cls){
      const host = document.querySelector(".device") || document.body;
      const ov = document.createElement("div");
      ov.className = "sheet-overlay fx-sheet-ov";
      ov.style.zIndex = String(46 + SHEETS.length * 2);
      ov.innerHTML = '<div class="sheet fx-sheet' + (cls ? " " + cls : "") + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
        '<div class="sheet-handle"></div><div class="sheet-header"><h2>' + esc(title) + '</h2><button type="button" class="close-x fx-x" data-a="close" aria-label="Schließen">' + icon("close", 20) + "</button></div>" +
        '<div class="sheet-body fx-sheet-body"></div></div>';
      host.appendChild(ov);
      const prevFocus = document.activeElement;
      const sh = { ov, title, body: ov.querySelector(".fx-sheet-body"), closed: false };
      sh.set = (html)=>{ sh.body.innerHTML = html; };
      sh.close = ()=>{
        if(sh.closed) return;
        sh.closed = true;
        ov.classList.remove("open");
        const i = SHEETS.indexOf(sh);
        if(i >= 0) SHEETS.splice(i, 1);
        setTimeout(()=> ov.remove(), 400);
        if(sh.onClose) try{ sh.onClose(); }catch(e){}
        try{ if(prevFocus && prevFocus.isConnected && prevFocus.focus) prevFocus.focus({ preventScroll: true }); }catch(e){}
      };
      sh.set(body);
      ov.addEventListener("click", (ev)=>{ if(ev.target === ov) sh.close(); });
      bindRoot(ov, Object.assign({ close: ()=> sh.close() }, act || {}));
      SHEETS.push(sh);
      requestAnimationFrame(()=> requestAnimationFrame(()=> ov.classList.add("open")));
      setTimeout(()=>{ try{ ov.querySelector(".fx-x").focus({ preventScroll: true }); }catch(e){} }, 80);
      return sh;
    }
    function closeAllSheets(){ SHEETS.slice().forEach((s)=> s.close()); }
    document.addEventListener("keydown", (ev)=>{
      if(ev.key !== "Escape" || !SHEETS.length || ev.defaultPrevented) return;
      const co = document.getElementById("confirm-overlay");
      if(co && co.classList.contains("open")) return;            // erst die Rückfrage der App schließen
      ev.preventDefault();
      SHEETS[SHEETS.length - 1].close();
    });
    function blk(title, html){ return '<div class="fx-blk"><div class="fx-blk-t">' + esc(title) + '</div><div class="fx-blk-b">' + html + "</div></div>"; }
    function ul(list){ return '<ul class="fx-ul">' + list.map((x)=> "<li>" + esc(x) + "</li>").join("") + "</ul>"; }
    function srcLinks(keys){
      return '<ul class="fx-src">' + keys.filter((k)=> SOURCES[k]).map((k)=>{ const s = SOURCES[k];
        return '<li><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + "</a><span>" + esc(s.org) + "</span></li>"; }).join("") + "</ul>";
    }
    function switchBtn(act, on, label, key){ return '<button type="button" class="fx-switch' + (on ? " on" : "") + '" role="switch" aria-checked="' + on + '" data-a="' + act + '"' + (key ? ' data-k="' + key + '"' : "") + ' aria-label="' + esc(label) + '"><i></i></button>'; }

    /* ── Start einer Einheit ─────────────────────────────────────────────────────────────────────── */
    function startProgram(id){
      const p = getProgram(id);
      if(!p) return;
      if(ENG.run && !ENG.run.endedAt){ openPlayer(); showToast("Es läuft bereits eine Einheit"); return; }
      if(ENG.run && ENG.run.endedAt) closePlayer();
      const go = ()=>{ clearActive(); closeAllSheets(); if(start(p)) openPlayer(); else showToast("Dieses Programm enthält keine Übungen"); };
      if(readActive()) showConfirmPopup("Es gibt noch eine unterbrochene Einheit. Neue Einheit starten und die alte verwerfen?", go, { okLabel: "Neu starten", okColor: "var(--baustellenorange)" });
      else go();
    }
    function resumeActive(){
      const rec = readActive();
      if(!rec){ renderPage(); return; }
      if(restore(rec)){ closeAllSheets(); openPlayer(); }
      else{ clearActive(); renderPage(); showToast("Die unterbrochene Einheit ließ sich nicht wiederherstellen"); }
    }

    /* ── Programm ────────────────────────────────────────────────────────────────────────────────── */
    function openProgram(id){
      const p = getProgram(id);
      if(!p) return;
      const hasSets = ()=> compileSteps(p, compileOpts()).list.some((x)=> x.d.mode !== "time");
      const draw = ()=>{
        const o = compileOpts(), c = compileSteps(p, o), sec = totalSec(c), eq = programEquip(p), e0 = coverEx(p);
        const lv = settings().level;
        let h = '<div class="fx-pd-fig">' + (e0 ? FIG.render(e0, { anim: true, label: p.name }) : "") + "</div>";
        h += '<div class="fx-pills"><span class="fx-tag">' + esc(KIND_LABEL[p.kind] || "") + '</span><span class="fx-tag">' + icon("timer", 14) + esc(fmtMin(sec, true)) + "</span>" +
          (p.intensity ? '<span class="fx-tag fx-int' + p.intensity + '">' + INTENSITY[p.intensity] + "</span>" : "") + '<span class="fx-tag">' + plural(c.list.length, "Übung", "Übungen") + "</span>" + (p.interval ? '<span class="fx-tag">Intervall</span>' : "") + "</div>";
        if(p.desc) h += '<p class="fx-p">' + esc(p.desc) + "</p>";
        h += '<div class="fx-kv"><span>Schwerpunkt</span><b>' + esc((p.focus || []).map((a)=> AREAS[a]).join(", ") || "–") + "</b></div>";
        h += '<div class="fx-kv"><span>Du brauchst</span><b>' + esc(eq.length ? eq.join(", ") : "nichts – geht überall") + "</b></div>";
        if(hasSets()) h += '<div class="fx-kv"><span>Stufe</span><div class="fx-seg fx-seg-s">' + [["beg", "Einsteiger"], ["adv", "Fortgeschritten"]].map(([v, l])=> '<button type="button" class="fx-seg-b' + (lv === v ? " on" : "") + '" data-a="lvl" data-v="' + v + '" aria-pressed="' + (lv === v) + '">' + l + "</button>").join("") + "</div></div>";
        if(p.safety) h += banner("shield", esc(p.safety), "", "fx-banner-warn");
        h += '<div class="fx-pd-list">' + c.list.map((x, i)=> '<button type="button" class="fx-pd-item" data-a="ex" data-id="' + x.e.id + '"><span class="fx-pd-n">' + (i + 1) + '</span><span class="fx-ex-thumb">' + FIG.thumb(x.e) + "</span>" +
          '<span class="fx-pd-i"><b>' + esc(x.e.name) + "</b><span>" + esc(doseText(x.d, x.e)) + "</span>" + (x.it.note ? '<em>' + esc(x.it.note) + "</em>" : "") + "</span></button>").join("") + "</div>";
        h += '<div class="fx-note">Vorbereitung ' + (o.prep) + " s · Übergang " + Math.round((p.trans == null ? 10 : p.trans) * o.pauseMul) + " s" + (c.list.some((x)=> x.e.sides && !x.e.alt) ? " · Seitenwechsel " + (p.sw == null ? 5 : p.sw) + " s" : "") + " · Pausenlänge in den Einstellungen änderbar.</div>";
        h += '<button type="button" class="primary-btn fx-start" data-a="start">' + icon("play", 18) + " Starten</button>";
        h += '<div class="fx-btn-row">' + (p.kind === "custom"
          ? '<button type="button" class="secondary-btn" data-a="edit">' + icon("edit", 15) + ' Bearbeiten</button><button type="button" class="secondary-btn" data-a="plan">' + icon("calendar", 15) + " In Wochenplan</button>"
          : '<button type="button" class="secondary-btn" data-a="fav" aria-pressed="' + isFav("prog", p.id) + '">' + icon("star", 15) + (isFav("prog", p.id) ? " Favorit" : " Merken") + '</button><button type="button" class="secondary-btn" data-a="plan">' + icon("calendar", 15) + ' In Wochenplan</button><button type="button" class="secondary-btn" data-a="copy">' + icon("edit", 15) + " Anpassen</button>") + "</div>";
        h += '<div class="fx-disclaimer">' + esc(SAFETY.short) + ' <button type="button" class="fx-link" data-a="safety">Warnzeichen</button></div>';
        return h;
      };
      const sh = openSheet(p.name, draw(), {
        start: ()=> startProgram(p.id),
        ex: (t)=> openExercise(t.dataset.id),
        lvl: (t)=>{ setSetting("level", t.dataset.v); sh.set(draw()); renderPage(); },
        fav: ()=>{ toggleFav("prog", p.id); sh.set(draw()); renderPage(); },
        plan: ()=> pickWeekday(p),
        copy: ()=>{
          const items = compileSteps(p, compileOpts()).list.map((x)=>{
            const d = x.d, o = { ex: x.e.id };
            if(d.mode === "time") o.sec = d.sec;
            else if(d.mode === "reps"){ o.sets = d.sets; o.reps = d.reps; o.rest = d.rest; }
            else{ o.sets = d.sets; o.hold = d.hold; o.rest = d.rest; }
            return normItem(o);
          }).filter(Boolean);
          const c = { id: uid(), kind: "custom", name: (p.name + " (angepasst)").slice(0, 80), base: p.id, items, trans: p.trans == null ? 10 : p.trans, prep: 10, sw: 5, updatedAt: "" };
          saveCustom(c); sh.close(); renderPage(); openEditor(c.id); showToast("Kopie angelegt – jetzt anpassen");
        },
        edit: ()=>{ sh.close(); openEditor(p.id); },
        safety: ()=> openSafety()
      });
    }
    function pickWeekday(p){
      const draw = ()=> '<p class="fx-p">An welchen Tagen soll „' + esc(p.name) + '“ fest im Wochenplan stehen?</p><div class="fx-chips fx-chips-wrap">' +
        WD_LONG.map((w, i)=>{ const on = !!(plan().days[i] && plan().days[i].prog === p.id); return '<button type="button" class="fx-chip' + (on ? " on" : "") + '" data-a="day" data-v="' + i + '" aria-pressed="' + on + '">' + w + "</button>"; }).join("") +
        '</div><div class="fx-note">Ein Tag hat ein Programm. Wählst du hier einen Tag, ersetzt das ein anderes Programm an diesem Tag.</div><button type="button" class="primary-btn" data-a="close">Fertig</button>';
      const sh = openSheet("In Wochenplan", draw(), {
        day: (t)=>{ const i = Number(t.dataset.v); const on = plan().days[i] && plan().days[i].prog === p.id; setPlanDay(i, on ? null : p.id); sh.set(draw()); renderPage(); }
      });
    }

    /* ── Übung ───────────────────────────────────────────────────────────────────────────────────── */
    function doseLine(d){ return d.mode === "reps" ? d.sets + " × " + d.reps + " Wdh." : d.mode === "hold" ? d.sets + " × " + d.hold + " s" : fmtSecShort(d.sec); }
    function openExercise(id){
      const e = EX[id];
      if(!e) return;
      const draw = ()=>{
        const d0 = exDefaults(e, "beg"), d1 = exDefaults(e, "adv"), side = e.sides ? (e.alt ? " je Seite, abwechselnd" : " je Seite") : "";
        let h = '<div class="fx-ed-fig">' + FIG.render(e, { anim: true, hl: e.fig && e.fig.hl ? e.fig.hl : e.mt.slice(0, 2) }) + "</div>";
        h += '<div class="fx-pills"><span class="fx-tag">' + TYPES[e.type] + '</span><span class="fx-tag">' + LEVELS[e.level] + "</span>" + e.areas.map((a)=> '<span class="fx-tag fx-tag-soft">' + esc(AREAS[a]) + "</span>").join("") + "</div>";
        h += '<p class="fx-p">' + esc(e.desc) + "</p>";
        h += blk("Zielmuskeln", esc(e.muscles.join(", ")));
        h += blk("Ausgangsposition", esc(e.start));
        h += '<div class="fx-blk"><div class="fx-blk-t">Ausführung</div><ol class="fx-steps">' + e.steps.map((s)=> "<li>" + esc(s) + "</li>").join("") + "</ol></div>";
        h += blk("Haltung", esc(e.form));
        h += blk("Atmung", esc(e.breath));
        h += blk("Dosierung", e.mode === "time" ? esc("ca. " + fmtSecShort(d0.sec) + (e.sides && !e.alt ? " je Seite" : "") + (e.hint ? " – " + e.hint : ""))
          : esc("Einsteiger: " + doseLine(d0) + side + " · Fortgeschritten: " + doseLine(d1) + side + " · Pause zwischen den Sätzen: " + (e.rest || 30) + " s"));
        h += blk("Häufige Fehler", ul(e.mistakes));
        h += '<div class="fx-two">' + blk("Leichter", esc(e.easier)) + blk("Schwerer", esc(e.harder)) + "</div>";
        if(e.safety) h += banner("shield", esc(e.safety), "", "fx-banner-warn");
        h += '<div class="fx-note">' + esc(SAFETY.short) + ' <button type="button" class="fx-link" data-a="safety">Sicherheit &amp; Warnzeichen</button></div>';
        h += blk("Quellen", '<div class="fx-small">' + esc(SRC_NOTE[e.srcNote] || "") + "</div>" + srcLinks(e.src));
        h += '<div class="fx-small">' + esc(IMG_LICENSE) + "</div>";
        h += '<button type="button" class="primary-btn fx-start" data-a="solo">' + icon("play", 18) + " Einzeln üben</button>";
        h += '<button type="button" class="secondary-btn" data-a="fav" aria-pressed="' + isFav("ex", e.id) + '">' + icon("star", 15) + (isFav("ex", e.id) ? " Favorit – entfernen" : " Zu Favoriten") + "</button>";
        return h;
      };
      const sh = openSheet(e.name, draw(), {
        solo: ()=> startProgram("ex:" + e.id),
        fav: ()=>{ toggleFav("ex", e.id); sh.set(draw()); if(UI.page === "hub" && (UI.open.training || UI.open.yoga)) renderPage(); },
        safety: ()=> openSafety()
      });
    }

    /* ── Assistent ───────────────────────────────────────────────────────────────────────────────── */
    function openAssistant(){
      const ans = askDefaults();
      let res = null;
      const draw = ()=>{
        let h = '<p class="fx-p">Ein paar Antworten – dann schlägt der Assistent ein passendes Programm aus der App vor. Alles bleibt auf deinem Gerät.</p>';
        Object.keys(ASK).forEach((k)=>{
          const q = ASK[k];
          h += '<div class="fx-q"><div class="fx-q-t">' + esc(q.label) + '</div><div class="fx-chips fx-chips-wrap">' + q.opts.map(([v, l])=>{
            const on = ans[k] === v;
            return '<button type="button" class="fx-chip' + (on ? " on" : "") + (k === "pain" && v === "strong" ? " fx-chip-warn" : "") + '" data-a="ans" data-k="' + k + '" data-v="' + esc(String(v)) + '" aria-pressed="' + on + '">' + esc(l) + "</button>";
          }).join("") + "</div></div>";
        });
        h += '<div id="fx-rec">' + (res ? recHtml(res) : "") + "</div>";
        return h;
      };
      const recHtml = (r)=>{
        if(r.blocked){
          return '<div class="fx-alert">' + icon("shield", 22) + "<div><b>Heute bitte kein Training aus der App.</b>" + ul(r.why) + '<button type="button" class="fx-link" data-a="safety">Warnzeichen ansehen</button></div></div>';
        }
        let h = '<div class="fx-rec"><div class="fx-rec-h">Vorschlag</div>' + progCard(r.best) + ul(r.why) +
          '<button type="button" class="primary-btn fx-start" data-a="go" data-id="' + esc(r.best.id) + '">' + icon("play", 18) + " " + esc(r.best.name) + " starten</button></div>";
        if(r.alt.length) h += '<div class="fx-q-t">Alternativen</div>' + progList(r.alt.map((x)=> x.p));
        return h;
      };
      const parse = (k, v)=> k === "time" ? Number(v) : k === "trained" ? v === "true" : v;
      const sh = openSheet("Was passt heute?", draw(), {
        ans: (t)=>{
          const k = t.dataset.k;
          ans[k] = parse(k, t.dataset.v);
          res = recommend(ans);
          const sc = sh.body.scrollTop;
          sh.set(draw());
          sh.body.scrollTop = sc;
        },
        go: (t)=>{ if(ans.level !== settings().level) setSetting("level", ans.level); startProgram(t.dataset.id); },
        prog: (t)=> openProgram(t.dataset.id),
        fav: (t)=>{ toggleFav(t.dataset.k, t.dataset.id); sh.set(draw()); },
        safety: ()=> openSafety()
      });
      res = recommend(ans);
      sh.set(draw());
    }

    /* ── Einstellungen (inkl. Erinnerungen und Export) ─────────────────────────────────────────── */
    function openSettings(secName){
      const draw = ()=>{
        const s = settings();
        const seg = (act, cur, opts)=> '<div class="fx-seg fx-seg-s">' + opts.map(([v, l])=> '<button type="button" class="fx-seg-b' + (String(cur) === String(v) ? " on" : "") + '" data-a="' + act + '" data-v="' + v + '" aria-pressed="' + (String(cur) === String(v)) + '">' + l + "</button>").join("") + "</div>";
        const row = (label, ctl, sub)=> '<div class="fx-set-row"><div class="fx-set-l"><b>' + esc(label) + "</b>" + (sub ? "<span>" + esc(sub) + "</span>" : "") + "</div>" + ctl + "</div>";
        let h = '<div class="fx-set-sec">Training</div>';
        h += row("Stufe", seg("level", s.level, [["beg", "Einsteiger"], ["adv", "Fortgeschritten"]]), "Wiederholungen und Sätze der Kraftübungen");
        h += row("Pausen", seg("pause", s.pause, [["short", "Kurz"], ["normal", "Normal"], ["long", "Lang"]]), "zwischen Übungen und Sätzen");
        h += row("Vorbereitung", seg("prep", s.prep, [[5, "5 s"], [10, "10 s"], [15, "15 s"]]), "vor der ersten Übung");
        h += '<div class="fx-set-sec">Ton &amp; Ansage</div>';
        h += row("Töne", switchBtn("tg", s.sound, "Töne", "sound"), "beim Wechsel zwischen Übung und Pause");
        h += row("Lautstärke", '<div class="fx-vol"><input type="range" min="0" max="100" step="5" id="fx-vol" value="' + Math.round(s.volume * 100) + '" aria-label="Lautstärke"><button type="button" class="fx-pill fx-pill-ghost" data-a="testSound">Test</button></div>', "");
        h += row("3-2-1-Zählton", switchBtn("tg", s.ticks, "Zählton", "ticks"), "in den letzten 3 Sekunden");
        h += row("Sprachansage", switchBtn("tg", s.voice, "Sprachansage", "voice"), ("speechSynthesis" in window) ? "nennt Übung und Seite (Gerätestimme)" : "von diesem Browser nicht unterstützt");
        h += row("Vibration", switchBtn("tg", s.vibrate, "Vibration", "vibrate"), navigator.vibrate ? "beim Wechsel" : "auf diesem Gerät nicht verfügbar (z. B. iPhone)");
        h += '<div class="fx-set-sec" id="fx-set-remind">Erinnerungen</div>';
        h += row("Erinnern", switchBtn("remOn", s.remind.on, "Erinnerungen"), "Hinweis zur eingestellten Zeit, wenn du an dem Tag noch nicht trainiert hast");
        h += row("Uhrzeit", '<input type="time" id="fx-rem-time" class="fx-time" value="' + esc(s.remind.time) + '" aria-label="Uhrzeit der Erinnerung">', "");
        h += '<div class="fx-chips fx-chips-wrap" role="group" aria-label="Tage">' + WD.map((w, i)=>{ const on = s.remind.days.includes(i); return '<button type="button" class="fx-chip' + (on ? " on" : "") + '" data-a="remDay" data-v="' + i + '" aria-pressed="' + on + '">' + w + "</button>"; }).join("") + "</div>";
        h += '<div class="fx-note">Die App erinnert dich, solange sie geöffnet ist (Mitteilung, falls erlaubt – sonst Hinweis in der App). Damit es auch bei geschlossener App klappt: als Termin in deinen Kalender übernehmen.</div>';
        h += '<button type="button" class="secondary-btn" data-a="ics">' + icon("calendar", 15) + " In Kalender übernehmen (.ics)</button>";
        h += '<div class="fx-set-sec">Daten</div>';
        h += '<div class="fx-note">Deine Fitness-Daten werden zusammen mit deinen übrigen App-Daten gespeichert und – falls eingerichtet – mit deiner Cloud abgeglichen. Dieses Gerät hält zusätzlich eine eigene Kopie. ' +
          plural(ST.data.sessions.filter((x)=> x.status === "done").length, "abgeschlossene Einheit", "abgeschlossene Einheiten") + ", " + plural(ST.data.custom.length, "eigenes Programm", "eigene Programme") + ".</div>";
        h += '<div class="fx-btn-row"><button type="button" class="secondary-btn" data-a="exp" data-v="json">' + icon("download", 15) + ' JSON</button><button type="button" class="secondary-btn" data-a="exp" data-v="csv">' + icon("download", 15) + " CSV</button></div>";
        h += '<div class="fx-btn-row"><button type="button" class="secondary-btn" data-a="safety">' + icon("shield", 15) + ' Sicherheit</button><button type="button" class="secondary-btn" data-a="sources">' + icon("book", 15) + " Quellen</button></div>";
        return h;
      };
      const redraw = ()=>{ const sc = sh.body.scrollTop; sh.set(draw()); sh.body.scrollTop = sc; bindInputs(); };
      const bindInputs = ()=>{
        const vol = sh.body.querySelector("#fx-vol");
        if(vol) vol.addEventListener("change", ()=>{ setSetting("volume", clamp(Number(vol.value) / 100, 0, 1)); audioUnlock(); play("test"); });
        const tm = sh.body.querySelector("#fx-rem-time");
        if(tm) tm.addEventListener("change", ()=>{ if(/^\d{2}:\d{2}$/.test(tm.value)){ setSetting("remind.time", tm.value); scheduleReminder(); } });
      };
      const sh = openSheet("Fitness-Einstellungen", draw(), {
        level: (t)=>{ setSetting("level", t.dataset.v); redraw(); renderPage(); },
        pause: (t)=>{ setSetting("pause", t.dataset.v); redraw(); renderPage(); },
        prep: (t)=>{ setSetting("prep", Number(t.dataset.v)); redraw(); renderPage(); },
        tg: (t)=>{ const k = t.dataset.k; setSetting(k, !settings()[k]); if(k === "sound" || k === "voice"){ audioUnlock(); if(settings()[k]) k === "voice" ? speak("Sprachansage ist an") : play("test"); } redraw(); },
        testSound: ()=>{ audioUnlock(); play("test"); if(!settings().sound) showToast("Töne sind ausgeschaltet"); },
        remOn: async ()=>{
          const on = !settings().remind.on;
          if(on){
            // Tage aus dem Wochenplan übernehmen, wenn dort welche festgelegt sind
            const planned = plan().days.map((d, i)=> d ? i : -1).filter((i)=> i >= 0);
            if(planned.length && settings().remind.days.join(",") === "0,1,2,3,4") settings().remind.days = planned;
            try{ if("Notification" in window && Notification.permission === "default") await requestNotifyPermission(); }catch(e){}
          }
          setSetting("remind.on", on);
          scheduleReminder();
          showToast(on ? "Erinnerung aktiv – " + settings().remind.time + " Uhr, solange die App geöffnet ist" : "Erinnerung aus");
          redraw();
        },
        remDay: (t)=>{
          const i = Number(t.dataset.v), d = settings().remind.days.slice();
          const k = d.indexOf(i);
          if(k >= 0) d.splice(k, 1); else d.push(i);
          setSetting("remind.days", d.sort());
          scheduleReminder();
          redraw();
        },
        ics: ()=> exportIcs(),
        exp: (t)=> exportData(t.dataset.v),
        safety: ()=> openSafety(),
        sources: ()=> openSources()
      });
      bindInputs();
      if(secName === "remind") setTimeout(()=>{ const el = sh.body.querySelector("#fx-set-remind"); if(el) sh.body.scrollTop = el.offsetTop - 12; }, 120);
    }

    /* ── Sicherheit, Quellen ─────────────────────────────────────────────────────────────────────── */
    function openSafety(){
      let h = '<p class="fx-p">' + esc(SAFETY.intro) + "</p>";
      h += blk("So übst du sicher", ul(SAFETY.rules));
      h += '<div class="fx-alert">' + icon("shield", 22) + "<div><b>Sofort Hilfe holen bei:</b>" + ul(SAFETY.redNow) + '<div class="fx-alert-call">' + esc(SAFETY.callNow) + "</div></div></div>";
      h += '<div class="fx-alert fx-alert-soft">' + icon("info", 22) + "<div><b>Zeitnah ärztlich abklären bei:</b>" + ul(SAFETY.redSoon) + '<div class="fx-alert-call">' + esc(SAFETY.callSoon) + "</div></div></div>";
      h += '<p class="fx-p">' + esc(SAFETY.noTraining) + "</p>";
      h += blk("Grundlagen", srcLinks(["nhs-back", "nhsi-back-ex", "nhsi-back", "nvl-ks", "ggv-ruecken", "nice-ng59"]));
      openSheet("Sicherheit & Warnzeichen", h, {});
    }
    function openSources(){
      let h = '<p class="fx-p">Die Übungen und Hinweise orientieren sich an frei zugänglichen Informationen von Gesundheitsbehörden und Leitlinien. Allgemeine Bewegungsempfehlungen sind von Therapie getrennt: Diese App ersetzt keine Behandlung.</p>';
      h += blk("Wie die Quellen verwendet werden", ul([SRC_NOTE.named, SRC_NOTE.general, SRC_NOTE.yoga]));
      h += '<div class="fx-srclist">' + Object.keys(SOURCES).map((k)=>{ const s = SOURCES[k];
        return '<div class="fx-srcitem"><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + "</a><span>" + esc(s.org) + "</span><p>" + esc(s.used) + "</p></div>"; }).join("") + "</div>";
      h += blk("Bilder", esc(IMG_LICENSE + " Alle Figuren sind neutrale, im Programm gezeichnete Illustrationen."));
      openSheet("Quellen", h, {});
    }

    /* ── Eigenes Programm ────────────────────────────────────────────────────────────────────────── */
    function openEditor(id){
      const orig = id ? ST.data.custom.find((x)=> x.id === id) : null;
      const c = orig ? deepCopy(orig) : { id: uid(), kind: "custom", name: "", base: "", items: [], trans: 15, prep: 10, sw: 5, updatedAt: "" };
      const draw = ()=>{
        const sec = c.items.length ? programSec(c, compileOpts()) : 0;
        let h = '<label class="fx-field"><span>Name</span><input type="text" id="fx-ed-name" maxlength="80" placeholder="z. B. Mein Rücken-Mix" value="' + esc(c.name) + '"></label>';
        const tOpts = [0, 5, 10, 15, 20, 30, 45, 60, 90];
        if(!tOpts.includes(c.trans)) tOpts.push(c.trans);
        tOpts.sort((a, b)=> a - b);
        h += '<label class="fx-field"><span>Pause zwischen den Übungen</span><select id="fx-ed-trans">' + tOpts.map((v)=> '<option value="' + v + '"' + (c.trans === v ? " selected" : "") + ">" + (v ? v + " s" : "keine") + "</option>").join("") + "</select></label>";
        h += '<div class="fx-ed-sum">' + (c.items.length ? plural(c.items.length, "Übung", "Übungen") + " · " + esc(fmtMin(sec, true)) : "Noch keine Übungen") + "</div>";
        h += '<div class="fx-ed-list">' + c.items.map((it, i)=>{
          const e = EX[it.ex];
          if(!e) return "";
          const timeMode = it.sec != null || e.mode === "time";
          const d = itemDose(it, e, settings().level, null);
          let ctl;
          if(timeMode) ctl = stepper(i, "sec", d.sec, "s", 5);
          else if(d.mode === "reps") ctl = stepper(i, "sets", d.sets, "Sätze", 1) + stepper(i, "reps", d.reps, "Wdh.", 1);
          else ctl = stepper(i, "sets", d.sets, "Sätze", 1) + stepper(i, "hold", d.hold, "s", 5);
          return '<div class="fx-ed-item"><div class="fx-ed-top"><span class="fx-ex-thumb">' + FIG.thumb(e) + '</span><b>' + esc(e.name) + (e.sides && !e.alt ? " <em>je Seite</em>" : "") + "</b>" +
            '<div class="fx-ed-mv"><button type="button" class="icon-btn" data-a="mv" data-i="' + i + '" data-v="-1" aria-label="nach oben"' + (i === 0 ? " disabled" : "") + ">" + icon("up", 15) + "</button>" +
            '<button type="button" class="icon-btn" data-a="mv" data-i="' + i + '" data-v="1" aria-label="nach unten"' + (i === c.items.length - 1 ? " disabled" : "") + ">" + icon("down", 15) + "</button>" +
            '<button type="button" class="icon-btn" data-a="rm" data-i="' + i + '" aria-label="entfernen">' + icon("trash", 15) + "</button></div></div>" +
            '<div class="fx-ed-ctl">' + ctl + (e.mode !== "time" ? '<button type="button" class="fx-chip' + (it.sec != null ? " on" : "") + '" data-a="tmode" data-i="' + i + '" aria-pressed="' + (it.sec != null) + '">nach Zeit</button>' : "") + "</div></div>";
        }).join("") + "</div>";
        h += '<button type="button" class="secondary-btn" data-a="add">' + icon("plus", 15) + " Übung hinzufügen</button>";
        h += '<button type="button" class="primary-btn" data-a="save">Speichern</button>';
        h += '<div class="fx-btn-row">' + (c.items.length ? '<button type="button" class="secondary-btn" data-a="saveStart">' + icon("play", 15) + " Speichern & starten</button>" : "") +
          (orig ? '<button type="button" class="secondary-btn fx-danger" data-a="del">' + icon("trash", 15) + " Löschen</button>" : "") + "</div>";
        return h;
      };
      function stepper(i, k, v, unit, step){
        return '<div class="fx-step"><button type="button" class="icon-btn" data-a="inc" data-i="' + i + '" data-k="' + k + '" data-v="' + (-step) + '" aria-label="weniger">−</button><span><b>' + v + "</b> " + unit + '</span><button type="button" class="icon-btn" data-a="inc" data-i="' + i + '" data-k="' + k + '" data-v="' + step + '" aria-label="mehr">+</button></div>';
      }
      const readFields = ()=>{
        const n = sh.body.querySelector("#fx-ed-name"), t = sh.body.querySelector("#fx-ed-trans");
        if(n) c.name = n.value.trim().slice(0, 80);
        if(t) c.trans = Number(t.value) || 0;
      };
      const redraw = ()=>{ readFields(); const sc = sh.body.scrollTop; sh.set(draw()); sh.body.scrollTop = sc; };
      const persist = ()=>{
        readFields();
        if(!c.items.length){ showToast("Bitte mindestens eine Übung hinzufügen"); return false; }
        if(!c.name) c.name = "Mein Programm";
        saveCustom(deepCopy(c));
        return true;
      };
      const sh = openSheet(orig ? "Programm bearbeiten" : "Eigenes Programm", draw(), {
        add: ()=>{ readFields(); pickExercise((eid)=>{ c.items.push({ ex: eid }); redraw(); }); },
        mv: (t)=>{ const i = Number(t.dataset.i), j = i + Number(t.dataset.v); if(j < 0 || j >= c.items.length) return; const x = c.items[i]; c.items[i] = c.items[j]; c.items[j] = x; redraw(); },
        rm: (t)=>{ c.items.splice(Number(t.dataset.i), 1); redraw(); },
        inc: (t)=>{
          const it = c.items[Number(t.dataset.i)], e = EX[it.ex], k = t.dataset.k;
          const d = itemDose(it, e, settings().level, null);
          const curV = k === "sec" ? d.sec : d[k];
          const lim = { sec: [5, 600], sets: [1, 6], reps: [1, 50], hold: [5, 180] }[k];
          it[k] = clamp(curV + Number(t.dataset.v), lim[0], lim[1]);
          redraw();
        },
        tmode: (t)=>{ const it = c.items[Number(t.dataset.i)]; if(it.sec != null) delete it.sec; else it.sec = 45; redraw(); },
        save: ()=>{ if(persist()){ sh.close(); renderPage(); showToast("Programm gespeichert"); } },
        saveStart: ()=>{ if(persist()){ sh.close(); renderPage(); startProgram(c.id); } },
        del: ()=> showConfirmPopup("Programm „" + (orig.name || "") + "“ löschen? Bereits gemachte Einheiten bleiben im Verlauf.", ()=>{ deleteCustom(c.id); sh.close(); renderPage(); showToast("Programm gelöscht"); })
      });
    }
    function pickExercise(onPick){
      let q = "";
      const list = ()=>{
        const words = searchNorm(q).split(/\s+/).filter(Boolean);
        const res = EXERCISES.filter((e)=> !words.length || words.every((w)=> exSearchText(e).indexOf(w) >= 0));
        return res.length ? res.map((e)=> '<button type="button" class="fx-pick" data-a="pick" data-id="' + e.id + '"><span class="fx-ex-thumb">' + FIG.thumb(e) + "</span><span><b>" + esc(e.name) + "</b><em>" + esc(TYPES[e.type] + " · " + LEVELS[e.level]) + "</em></span></button>").join("") : '<div class="fx-empty">Nichts gefunden.</div>';
      };
      const sh = openSheet("Übung hinzufügen", '<div class="search-box fx-search">' + icon("search", 16) + '<input type="text" id="fx-pick-q" placeholder="Suchen …" autocomplete="off" aria-label="Übung suchen"></div><div id="fx-pick-list">' + list() + "</div>", {
        pick: (t)=>{ sh.close(); onPick(t.dataset.id); }
      });
      const inp = sh.body.querySelector("#fx-pick-q");
      inp.addEventListener("input", ()=>{ q = inp.value; sh.body.querySelector("#fx-pick-list").innerHTML = list(); });
    }

    /* ── Wochenplan: Tag bearbeiten, Vorschlag ──────────────────────────────────────────────────── */
    function openPlanDay(ds){
      const draw = ()=>{
        const pl = plannedFor(ds), p = pl && pl.prog ? getProgram(pl.prog) : null, today = todayYmd();
        let h = '<div class="fx-kv"><span>Geplant</span><b>' + (p ? esc(p.name) + " · " + esc(fmtMin(progSecNow(p), true)) : pl && pl.skipped ? "ausgelassen" : "frei") + "</b></div>";
        h += '<label class="fx-field"><span>Programm nur für diesen Tag</span><select id="fx-day-prog">' + progOptions(p ? p.id : "") + "</select></label>";
        if(p){
          const opts = [];
          for(let i = 0; i < 14; i++){ const d = ymd(addDays(new Date(), i)); if(d !== ds) opts.push(d); }
          h += '<div class="fx-q-t">Verschieben auf</div><div class="fx-chips fx-chips-wrap">' + opts.slice(0, 7).map((d)=> '<button type="button" class="fx-chip" data-a="move" data-v="' + d + '">' + esc(WD[dowIdx(parseYmd(d))] + " " + fmtDateShort(d)) + "</button>").join("") + "</div>";
          h += '<div class="fx-btn-row">' + (ds === today ? '<button type="button" class="primary-btn" data-a="startP">' + icon("play", 15) + " Jetzt starten</button>" : "") + '<button type="button" class="secondary-btn" data-a="skip">Auslassen</button></div>';
        }
        if(plan().over[ds]) h += '<button type="button" class="secondary-btn" data-a="reset">Wie im Wochenplan</button>';
        h += '<div class="fx-note">Auslassen ist völlig in Ordnung – der Plan richtet sich nach dir, nicht umgekehrt.</div>';
        return h;
      };
      const sh = openSheet(fmtDateLong(ds), draw(), {
        move: (t)=>{ moveDay(ds, t.dataset.v); sh.close(); renderPage(); showToast("Verschoben auf " + fmtDateLong(t.dataset.v)); },
        skip: ()=>{ setOverride(ds, { prog: null, skip: true }); sh.close(); renderPage(); showToast("Ausgelassen – kein Problem"); },
        reset: ()=>{ setOverride(ds, null); sh.close(); renderPage(); },
        startP: ()=>{ const pl = plannedFor(ds); if(pl && pl.prog) startProgram(pl.prog); }
      });
      const bindSel = ()=>{
        const sel = sh.body.querySelector("#fx-day-prog");
        if(!sel) return;
        sel.addEventListener("change", ()=>{
          const v = sel.value;
          setOverride(ds, v ? { prog: v, skip: false } : { prog: null, skip: true });
          sh.set(draw()); bindSel(); renderPage();
        });
      };
      bindSel();
    }
    function openPlanWizard(){
      const w = { days: [0, 2, 4], min: 15, focus: "mix" };
      const FOCUS = [["ruecken", "Rücken"], ["kraft", "Kraft"], ["beweglich", "Beweglichkeit"], ["mix", "Gemischt"]];
      const proposal = ()=>{
        const o = compileOpts(), lim = w.min * 60 * 1.1;
        const maxLv = settings().level === "adv" ? 3 : 2;
        const pick = (ids)=>{
          let all = ids.map((id)=> PROG[id]).filter(Boolean).map((p)=>({ p, sec: programSec(p, o) }));
          const lvOk = all.filter((x)=> (x.p.level || 1) <= maxLv);
          if(lvOk.length) all = lvOk;
          const fit = all.filter((x)=> x.sec <= lim);
          return (fit.length ? fit : all.sort((a, b)=> a.sec - b.sec).slice(0, 1)).sort((a, b)=> b.sec - a.sec);
        };
        const pools = {
          ruecken: pick(["tr-back", "yoga-lowback", "site-after", "yoga-bws", "yoga-regen"]),
          kraft: pick(["tr-back", "tr-glutes", "tr-core", "tr-full", "tr-lift", "site-freeday", "quick-10", "tr-posture"]),
          beweglich: pick(["yoga-full", "yoga-lowback", "yoga-hips", "yoga-bws", "yoga-neck", "yoga-regen", "yoga-morning"])
        };
        const out = {};
        w.days.slice().sort((a, b)=> a - b).forEach((d, n)=>{
          const pool = w.focus === "mix" ? (n % 2 === 0 ? pools.kraft : pools.beweglich) : pools[w.focus];
          out[d] = pool[(w.focus === "mix" ? Math.floor(n / 2) : n) % pool.length];
        });
        return out;
      };
      const draw = ()=>{
        const pr = proposal();
        let h = '<p class="fx-p">Wähle Tage, Dauer und Schwerpunkt – daraus entsteht ein Vorschlag, den du danach jederzeit ändern kannst.</p>';
        h += '<div class="fx-q-t">Tage</div><div class="fx-chips fx-chips-wrap">' + WD.map((d, i)=>{ const on = w.days.includes(i); return '<button type="button" class="fx-chip' + (on ? " on" : "") + '" data-a="wday" data-v="' + i + '" aria-pressed="' + on + '">' + d + "</button>"; }).join("") + "</div>";
        h += '<div class="fx-q-t">Dauer pro Einheit</div><div class="fx-chips fx-chips-wrap">' + [5, 10, 15, 20, 30].map((m)=> '<button type="button" class="fx-chip' + (w.min === m ? " on" : "") + '" data-a="wmin" data-v="' + m + '" aria-pressed="' + (w.min === m) + '">' + m + " Min.</button>").join("") + "</div>";
        h += '<div class="fx-q-t">Schwerpunkt</div><div class="fx-chips fx-chips-wrap">' + FOCUS.map(([v, l])=> '<button type="button" class="fx-chip' + (w.focus === v ? " on" : "") + '" data-a="wfocus" data-v="' + v + '" aria-pressed="' + (w.focus === v) + '">' + l + "</button>").join("") + "</div>";
        h += '<div class="fx-q-t">Vorschlag</div><div class="fx-prop-list">' + (w.days.length ? w.days.slice().sort((a, b)=> a - b).map((d)=> '<div class="fx-kv"><span>' + WD_LONG[d] + "</span><b>" + esc(pr[d].p.name) + " · " + esc(fmtMin(pr[d].sec, true)) + "</b></div>").join("") : '<div class="fx-empty">Mindestens einen Tag wählen.</div>') + "</div>";
        h += '<button type="button" class="primary-btn" data-a="apply"' + (w.days.length ? "" : " disabled") + ">Vorschlag übernehmen</button>";
        h += '<div class="fx-note">Übernehmen ersetzt die festen Wochentage und das Wochenziel. Einzelne Tage kannst du danach verschieben oder auslassen.</div>';
        return h;
      };
      const sh = openSheet("Plan-Vorschlag", draw(), {
        wday: (t)=>{ const i = Number(t.dataset.v), k = w.days.indexOf(i); if(k >= 0) w.days.splice(k, 1); else w.days.push(i); sh.set(draw()); },
        wmin: (t)=>{ w.min = Number(t.dataset.v); sh.set(draw()); },
        wfocus: (t)=>{ w.focus = t.dataset.v; sh.set(draw()); },
        apply: ()=>{
          const pr = proposal(), p = plan();
          p.days = [0, 1, 2, 3, 4, 5, 6].map((i)=> pr[i] ? { prog: pr[i].p.id } : null);
          p.goal.sessions = w.days.length;
          p.goal.minutes = Math.round(w.days.reduce((a, d)=> a + pr[d].sec, 0) / 60 / 5) * 5;
          p.updatedAt = nowIso();
          save();
          sh.close(); renderPage(); showToast("Wochenplan übernommen");
        }
      });
    }

    /* ── Kalendertag, Einheit ────────────────────────────────────────────────────────────────────── */
    function openDay(ds){
      const sess = ST.data.sessions.filter((s)=> s.date === ds);
      const man = manualActivities().filter((a)=> a.date === ds);
      let h = "";
      if(!sess.length && !man.length) h += '<div class="fx-empty">An diesem Tag ist nichts eingetragen.</div>';
      h += sess.map((s)=> '<button type="button" class="fx-hist-r" data-a="sess" data-id="' + esc(s.id) + '"><span class="fx-hist-d">' + esc(s.start ? new Date(s.start).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "") + '</span><span class="fx-hist-m"><b>' + esc(s.name) + "</b>" +
        (s.status === "done" ? '<span class="fx-badge ok">' + icon("check", 12) + " abgeschlossen</span>" : '<span class="fx-badge">abgebrochen · zählt nicht</span>') + '</span><span class="fx-hist-min">' + Math.max(1, Math.round(s.activeSec / 60)) + " Min.</span></button>").join("");
      h += man.map((a)=> '<button type="button" class="fx-hist-r" data-a="man" data-id="' + esc(a.ref) + '"><span class="fx-hist-d">–</span><span class="fx-hist-m"><b>' + esc(a.name) + '</b><span class="fx-badge">eingetragen</span></span><span class="fx-hist-min">' + (a.min ? a.min + " Min." : "") + "</span></button>").join("");
      h += '<button type="button" class="primary-btn" data-a="add">＋ Training eintragen</button>';
      const sh = openSheet(fmtDateLong(ds), h, {
        sess: (t)=> openSessionSheet(t.dataset.id),
        man: (t)=>{ sh.close(); try{ openTrainingForm(ds, t.dataset.id); }catch(e){ console.error(e); } },
        add: ()=>{ sh.close(); try{ openTrainingForm(ds, null); }catch(e){ console.error(e); } }
      });
    }
    const FEEL = [[2, "Leicht"], [3, "Genau richtig"], [4, "Anstrengend"]];
    function openSessionSheet(id){
      const s = ST.data.sessions.find((x)=> x.id === id);
      if(!s) return;
      const draw = ()=>{
        const t0 = s.start ? new Date(s.start) : null, t1 = s.end ? new Date(s.end) : null;
        const hm = (d)=> d ? d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "";
        let h = '<div class="fx-kv"><span>Datum</span><b>' + esc(fmtDateLong(s.date)) + (t0 ? ", " + hm(t0) + (t1 ? "–" + hm(t1) : "") + " Uhr" : "") + "</b></div>";
        h += '<div class="fx-kv"><span>Aktive Zeit</span><b>' + esc(fmtMin(s.activeSec)) + (s.planSec ? " (geplant " + esc(fmtMin(s.planSec, true)) + ")" : "") + "</b></div>";
        h += '<div class="fx-kv"><span>Status</span><b>' + (s.status === "done" ? "abgeschlossen – zählt in der Statistik" : "abgebrochen – zählt nicht") + "</b></div>";
        h += '<div class="fx-kv"><span>Stufe</span><b>' + (s.level === "adv" ? "Fortgeschritten" : "Einsteiger") + "</b></div>";
        h += '<div class="fx-q-t">Übungen</div><div class="fx-sess-ex">' + s.exercises.map((x)=> '<div class="fx-sess-r"><span class="fx-st fx-st-' + x.st + '">' + (x.st === "done" ? icon("check", 13) : x.st === "partial" ? "½" : "–") + "</span><b>" + esc(x.name) + "</b><span>" +
          esc(x.sets ? x.sets + " Sätze · " + x.reps + " Wdh." : x.sec ? fmtSecShort(x.sec) : (x.st === "skipped" ? "übersprungen" : "")) + "</span></div>").join("") + "</div>";
        h += '<div class="fx-q-t">Wie war es?</div><div class="fx-chips">' + FEEL.map(([v, l])=> '<button type="button" class="fx-chip' + (s.feel === v ? " on" : "") + '" data-a="feel" data-v="' + v + '" aria-pressed="' + (s.feel === v) + '">' + l + "</button>").join("") + "</div>";
        h += '<label class="fx-field"><span>Notiz</span><textarea id="fx-sess-note" rows="3" maxlength="2000" placeholder="z. B. Rücken danach lockerer">' + esc(s.note) + "</textarea></label>";
        h += '<div class="fx-btn-row"><button type="button" class="secondary-btn" data-a="again">' + icon("repeat", 15) + ' Nochmal</button><button type="button" class="secondary-btn fx-danger" data-a="del">' + icon("trash", 15) + " Löschen</button></div>";
        return h;
      };
      let noteTimer = null;
      const flushNote = ()=>{
        clearTimeout(noteTimer);
        const n = sh.body.querySelector("#fx-sess-note");
        if(n && n.value.slice(0, 2000) !== (s.note || "")) updateSession(s.id, { note: n.value.slice(0, 2000) });
      };
      const bindNote = ()=>{
        const n = sh.body.querySelector("#fx-sess-note");
        if(!n) return;
        n.addEventListener("input", ()=>{ clearTimeout(noteTimer); noteTimer = setTimeout(flushNote, 800); });
        n.addEventListener("change", flushNote);
      };
      const sh = openSheet(s.name, draw(), {
        feel: (t)=>{ flushNote(); updateSession(s.id, { feel: s.feel === Number(t.dataset.v) ? 0 : Number(t.dataset.v) }); sh.set(draw()); bindNote(); },
        again: ()=>{ const p = getProgram(s.progId); if(p) startProgram(p.id); else showToast("Dieses Programm gibt es nicht mehr"); },
        del: ()=> showConfirmPopup("Diese Einheit aus dem Verlauf löschen?" + (s.status === "done" ? " Sie zählt dann auch nicht mehr in der Statistik." : ""), ()=>{ clearTimeout(noteTimer); s.__gone = true; deleteSession(s.id); sh.close(); renderPage(); showToast("Einheit gelöscht"); })
      });
      sh.onClose = ()=>{ if(!s.__gone && ST.data.sessions.some((x)=> x.id === s.id)) flushNote(); if(UI.page === "progress") renderPage(); };
      bindNote();
    }

    /* ── Export ──────────────────────────────────────────────────────────────────────────────────── */
    function download(name, text, mime){
      const blob = new Blob([text], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(()=> URL.revokeObjectURL(url), 10000);
    }
    function exportData(kind){
      const stamp = todayYmd();
      const manual = manualActivities().map((a)=>{ const w = (WORKOUT_LOG || []).find((x)=> x.id === a.ref) || {};
        return { date: a.date, type: w.type || "", duration: w.duration || "", note: w.note || "", exercises: (w.exercises || []).map((ex)=>({ name: ex.name, muscle: ex.muscle, sets: ex.sets })) }; });
      if(kind === "csv"){
        const q = (v)=> '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
        const lines = [["Datum", "Beginn", "Ende", "Programm", "Art", "Status", "Aktive Minuten", "Übungen erledigt", "Übungen gesamt", "Notiz"].map(q).join(";")];
        ST.data.sessions.slice().sort((a, b)=> (a.start || a.date).localeCompare(b.start || b.date)).forEach((s)=>{
          const hm = (iso)=> iso ? new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "";
          lines.push([s.date, hm(s.start), hm(s.end), s.name, KIND_LABEL[s.kind] || s.kind, s.status === "done" ? "abgeschlossen" : "abgebrochen", Math.round(s.activeSec / 60),
            s.exercises.filter((x)=> x.st === "done").length, s.exercises.length, s.note].map(q).join(";"));
        });
        manual.forEach((m)=> lines.push([m.date, "", "", m.type || "Training", "Eingetragen", "eingetragen", parseDurMin(m.duration) || "", "", "", m.note].map(q).join(";")));
        download("fitness-verlauf-" + stamp + ".csv", "﻿" + lines.join("\r\n"), "text/csv;charset=utf-8");
      }else{
        const out = { exportedAt: nowIso(), app: "Stundennachweis – Fitness & Gesundheit", schema: FX_SCHEMA, sessions: ST.data.sessions, customPrograms: ST.data.custom,
          weekPlan: ST.data.plan, settings: ST.data.settings, favorites: ST.data.favs, manualWorkouts: manual };
        download("fitness-daten-" + stamp + ".json", JSON.stringify(out, null, 2), "application/json");
      }
      showToast("Export wird heruntergeladen");
    }

    /* ── Erinnerungen (solange die App offen ist) + Kalender-Datei ─────────────────────────────── */
    const REM = { timer: null };
    function nextReminder(from){
      const r = settings().remind;
      if(!r.on || !r.days.length) return null;
      const [hh, mm] = r.time.split(":").map(Number);
      for(let i = 0; i < 8; i++){
        const d = addDays(from, i);
        const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm, 0);
        if(t > from && r.days.includes(dowIdx(d))) return t;
      }
      return null;
    }
    function scheduleReminder(){
      clearTimeout(REM.timer);
      const t = nextReminder(new Date());
      if(!t) return;
      REM.timer = setTimeout(()=>{ fireReminder(); scheduleReminder(); }, Math.min(t - Date.now() + 500, 2147483000));
    }
    function fireReminder(){
      const today = todayYmd();
      if(lsGet(KEY_NOTIFIED) === today || trainedToday()) return;
      lsSet(KEY_NOTIFIED, today);
      const pl = plannedFor(today), p = pl && pl.prog ? getProgram(pl.prog) : null;
      const body = p ? "Heute geplant: " + p.name + " (" + fmtMin(progSecNow(p), true) + ")" : "Ein paar Minuten für Rücken und Beweglichkeit?";
      let shown = false;
      try{ if("Notification" in window && Notification.permission === "granted"){ new Notification("Zeit für Bewegung", { body }); shown = true; } }catch(e){}
      if(!shown) showToast("Zeit für Bewegung – " + body, 6000);
    }
    function exportIcs(){
      const r = settings().remind;
      const days = (r.days.length ? r.days : [0, 1, 2, 3, 4]).slice().sort();
      const BY = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
      const [hh, mm] = r.time.split(":").map(Number);
      let first = new Date();
      for(let i = 0; i < 8; i++){ const d = addDays(new Date(), i); if(days.includes(dowIdx(d))){ first = d; break; } }
      const loc = (d)=> d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + "T" + pad2(hh) + pad2(mm) + "00";
      const now = new Date();
      const utc = now.getUTCFullYear() + pad2(now.getUTCMonth() + 1) + pad2(now.getUTCDate()) + "T" + pad2(now.getUTCHours()) + pad2(now.getUTCMinutes()) + pad2(now.getUTCSeconds()) + "Z";
      const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Stundennachweis//Fitness//DE", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
        "UID:fitness-erinnerung-" + uid() + "@stundennachweis", "DTSTAMP:" + utc, "DTSTART:" + loc(first), "DURATION:PT15M",
        "RRULE:FREQ=WEEKLY;BYDAY=" + days.map((d)=> BY[d]).join(","), "SUMMARY:Bewegung: Zeit für deine Übungen",
        "DESCRIPTION:Zeit-App öffnen: Fitness. Bei Schmerzen abbrechen.",
        "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Zeit für deine Übungen", "TRIGGER:PT0M", "END:VALARM", "END:VEVENT", "END:VCALENDAR"];
      download("fitness-erinnerung.ics", lines.join("\r\n") + "\r\n", "text/calendar;charset=utf-8");
      showToast("Kalender-Datei wird heruntergeladen – öffnen, um den Termin zu übernehmen", 5000);
    }
