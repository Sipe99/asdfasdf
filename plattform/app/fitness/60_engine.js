    /* ─────────────────────────────────────────────────────────────────────────────────────────────
       Fitness & Gesundheit 2.0 · 60_engine.js – Ablauf einer Einheit (ohne Oberfläche)
       Zeit wird immer aus der echten Uhr berechnet (Date.now), nie durch Mitzählen von Timer-Takten:
       Bildschirmsperre, Wechsel in andere Apps oder Ansichten verfälschen die Zeit nicht.
       • Hintergrund kurz (≤ 3 Min.): beim Zurückkommen wird genau nachgeholt (Schritte enden zur echten Zeit).
       • Hintergrund länger: nachgeholt wird nur bis 3 Min. nach dem Verlassen, dann automatisch Pause.
       • Schritte mit Bestätigung (Sätze) laufen nie von selbst weiter; nach 15 Min. ohne Bestätigung → Pause.
       • Pausen durch den Nutzer zählen nicht als Trainingszeit.
       • Laufende Einheit wird laufend gesichert → nach Absturz/Neuladen „Fortsetzen?“ (startet pausiert).
       ───────────────────────────────────────────────────────────────────────────────────────────── */
    const BG_LIMIT_MS = 180000, MANUAL_LIMIT_MS = 900000, TICK_MS = 200, ACTIVE_MAX_AGE_MS = 12 * 3600000;

    /* ── Töne, Sprache, Vibration ──────────────────────────────────────────────────────────────── */
    const SND = { ctx: null };
    function audioUnlock(){
      try{
        const AC = window.AudioContext || window.webkitAudioContext;
        if(!AC) return;
        if(!SND.ctx) SND.ctx = new AC();
        if(SND.ctx.state === "suspended") SND.ctx.resume();
      }catch(e){}
    }
    function tone(freq, dur, delay, vol){
      const s = settings();
      if(!s.sound || !SND.ctx || s.volume <= 0) return;
      try{
        const ctx = SND.ctx, t0 = ctx.currentTime + (delay || 0);
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.value = freq;
        const peak = Math.max(0.0001, (vol == null ? 1 : vol) * s.volume * 0.35);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g); g.connect(ctx.destination);
        o.start(t0); o.stop(t0 + dur + 0.03);
      }catch(e){}
    }
    const SOUNDS = {
      tick: ()=> tone(660, 0.09, 0, 0.55),
      go: ()=>{ tone(880, 0.16); tone(1175, 0.22, 0.13); },
      end: ()=>{ tone(784, 0.14); tone(587, 0.2, 0.15); },
      rest: ()=> tone(523, 0.25, 0, 0.8),
      done: ()=>{ tone(523, 0.16); tone(659, 0.16, 0.16); tone(784, 0.16, 0.32); tone(1047, 0.34, 0.48); },
      test: ()=>{ tone(880, 0.16); tone(1175, 0.22, 0.13); }
    };
    function play(name){ try{ (SOUNDS[name] || SOUNDS.tick)(); }catch(e){} }
    function speak(text){
      const s = settings();
      if(!s.voice || !text || !("speechSynthesis" in window)) return;
      try{
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = "de-DE"; u.rate = 1; u.volume = clamp(s.volume, 0.1, 1);
        window.speechSynthesis.speak(u);
      }catch(e){}
    }
    function buzz(pattern){ try{ if(settings().vibrate && navigator.vibrate) navigator.vibrate(pattern); }catch(e){} }

    /* ── Bildschirm wach halten (wo der Browser es kann) ────────────────────────────────────────── */
    const WAKE = { lock: null, want: false };
    async function wakeOn(){
      WAKE.want = true;
      try{
        if(!("wakeLock" in navigator) || WAKE.lock || document.visibilityState !== "visible") return;
        WAKE.lock = await navigator.wakeLock.request("screen");
        WAKE.lock.addEventListener("release", ()=>{ WAKE.lock = null; });
      }catch(e){ WAKE.lock = null; }
    }
    function wakeOff(){
      WAKE.want = false;
      try{ if(WAKE.lock) WAKE.lock.release(); }catch(e){}
      WAKE.lock = null;
    }

    /* ── Ablauf ────────────────────────────────────────────────────────────────────────────────── */
    const ENG = { run: null, timer: null, listeners: [], saveAt: 0 };
    function onRun(fn){ ENG.listeners.push(fn); }
    function emit(ev){ ENG.listeners.forEach((fn)=>{ try{ fn(ev, ENG.run); }catch(e){ console.error(e); } }); }

    function progSnapshot(p){
      return { id: p.id, kind: p.kind, name: p.name, prep: p.prep, trans: p.trans, sw: p.sw, sets: p.sets, interval: !!p.interval,
        items: (p.items || []).map((it)=> Object.assign({}, it)) };
    }
    function newExState(compiled){
      return compiled.list.map((x, i)=>{
        const units = compiled.steps.filter((s)=> s.ei === i && (s.k === "work" || s.k === "hold" || s.k === "set"));
        return { id: x.e.id, name: x.e.name, units: units.length, doneUnits: 0, workMs: 0,
          planMs: units.reduce((a, s)=> a + stepSec(s) * 1000, 0), sets: 0, reps: 0 };
      });
    }
    function cur(){ const r = ENG.run; return r ? r.compiled.steps[r.idx] : null; }
    function isTimed(st){ return st && st.k !== "set" && st.k !== "done"; }
    function stepElapsed(r, now){ return Math.max(0, (r.paused ? r.pausedAt : now) - r.stepStart); }
    // Dauer eines Zeitschritts in ms – eine mit „+15 s“ verlängerte Pause gilt nur für den laufenden Schritt
    function stepMs(r, st){ return st.sec * 1000 + (r.addMs && r.addIdx === r.idx && st === r.compiled.steps[r.idx] ? r.addMs : 0); }
    function stepRemaining(r, now){ const st = r.compiled.steps[r.idx]; return isTimed(st) ? Math.max(0, stepMs(r, st) - stepElapsed(r, now)) : 0; }
    function activeMs(r, now){
      const end = r.endedAt || now;
      return Math.max(0, end - r.startedAt - r.pauseTotal - (r.paused && !r.endedAt ? end - r.pausedAt : 0));
    }

    function start(p, opt){
      if(ENG.run && !ENG.run.endedAt) return false;               // es läuft schon eine Einheit
      const o = Object.assign(compileOpts(), opt || {});
      const compiled = compileSteps(p, o);
      if(compiled.list.length === 0) return false;
      const now = Date.now();
      ENG.run = { id: uid(), prog: progSnapshot(p), opts: o, compiled, idx: 0, stepStart: now, startedAt: now, pauseTotal: 0,
        paused: false, pausedAt: 0, pauseReason: "", hiddenSince: 0, lastTick: now, lastBeepSec: -1, endedAt: 0, result: null,
        ex: newExState(compiled), planSec: totalSec(compiled), addIdx: -1, addMs: 0 };
      audioUnlock();
      wakeOn();
      announce(true);
      startTicker();
      saveActive(true);
      emit("start");
      return true;
    }
    function startTicker(){ stopTicker(); ENG.timer = setInterval(tick, TICK_MS); }
    function stopTicker(){ if(ENG.timer){ clearInterval(ENG.timer); ENG.timer = null; } }

    // Schritt zum Zeitpunkt „at“ beenden (bei Zeitschritten = ihr genaues Ende, nicht „jetzt“)
    function completeStep(at, natural){
      const r = ENG.run, st = cur();
      if(!st) return;
      const x = st.ei != null ? r.ex[st.ei] : null;
      if(x && (st.k === "work" || st.k === "hold")){
        const ms = Math.min(st.sec * 1000, Math.max(0, at - r.stepStart));
        x.workMs += ms;
        if(natural) x.doneUnits++;
      }else if(x && st.k === "set" && natural){
        x.doneUnits++; x.sets++; x.reps += st.reps || 0;
        x.workMs += Math.max(0, at - r.stepStart);
      }else if(x && st.k === "set"){
        x.workMs += Math.max(0, at - r.stepStart);
      }
      r.idx = Math.min(r.idx + 1, r.compiled.steps.length - 1);
      r.stepStart = at;
      r.lastBeepSec = -1;
      r.addMs = 0;
    }
    function tick(){
      const r = ENG.run;
      if(!r || r.endedAt) return;
      const now = Date.now();
      if(r.paused){ r.lastTick = now; return; }
      // Lücke ohne Takt (Gerät schlief, Seite eingefroren) wie „im Hintergrund“ behandeln
      let hs = r.hiddenSince;
      if(!hs && now - r.lastTick > BG_LIMIT_MS) hs = r.lastTick;
      const limit = hs && now - hs > BG_LIMIT_MS ? hs + BG_LIMIT_MS : now;
      let moved = 0;
      for(let guard = 0; guard < 2000; guard++){
        const st = cur();
        if(!st || st.k === "done") break;
        if(st.k === "set"){
          if(limit - r.stepStart > MANUAL_LIMIT_MS){ pauseAt(r.stepStart + MANUAL_LIMIT_MS, "auto"); }
          break;
        }
        const end = r.stepStart + stepMs(r, st);
        if(end > limit) break;
        completeStep(end, true);
        moved++;
      }
      if(!r.paused && limit < now) pauseAt(limit, "auto");
      r.lastTick = now;
      if(!document.hidden) r.hiddenSince = 0;
      const st = cur();
      if(st && st.k === "done"){ finish("end"); return; }
      if(moved){ announce(!document.hidden && limit === now); saveActive(true); }
      else{
        // 3-2-1 vor dem Ende eines Zeitschritts
        if(isTimed(st) && !r.paused && settings().ticks && !document.hidden){
          const remS = Math.ceil(stepRemaining(r, now) / 1000);
          if(remS <= 3 && remS >= 1 && remS !== r.lastBeepSec && st.sec >= 8){ r.lastBeepSec = remS; play("tick"); }
        }
        saveActive(false);
      }
      emit("tick");
    }
    // Ansage beim Beginn eines Schritts
    function announce(withSound){
      const r = ENG.run, st = cur();
      if(!r || !st) return;
      const x = st.ei != null ? r.compiled.list[st.ei] : null;
      const name = x ? x.e.name : "";
      if(withSound){
        if(st.k === "work" || st.k === "hold" || st.k === "set"){ play("go"); buzz(120); }
        else if(st.k === "rest" || st.k === "setrest"){ play("end"); buzz([60, 60, 60]); }
        else if(st.k === "switch"){ play("rest"); buzz(80); }
      }
      let say = "";
      if(st.k === "prep") say = "Gleich geht's los: " + name;
      else if(st.k === "work") say = name + (st.side ? ", " + st.side : "");
      else if(st.k === "set") say = "Satz " + st.set + " von " + st.sets + ", " + st.reps + " Wiederholungen" + (st.side ? ", " + st.side : "");
      else if(st.k === "hold") say = "Halten, Satz " + st.set + " von " + st.sets + (st.side ? ", " + st.side : "");
      else if(st.k === "switch") say = "Seite wechseln";
      else if(st.k === "setrest") say = "Pause";
      else if(st.k === "rest") say = "Pause. Als Nächstes: " + name;
      if(withSound) speak(say);
      emit("step");
    }

    function pauseAt(t, reason){
      const r = ENG.run;
      if(!r || r.paused || r.endedAt) return;
      r.paused = true; r.pausedAt = Math.min(t, Date.now()); r.pauseReason = reason || "user";
      wakeOff();
      saveActive(true);
      emit("pause");
    }
    function pause(){ pauseAt(Date.now(), "user"); }
    function resume(){
      const r = ENG.run;
      if(!r || !r.paused || r.endedAt) return;
      const now = Date.now();
      r.stepStart += now - r.pausedAt;
      r.pauseTotal += now - r.pausedAt;
      r.paused = false; r.pausedAt = 0; r.pauseReason = ""; r.hiddenSince = 0; r.lastTick = now;
      audioUnlock();
      wakeOn();
      saveActive(true);
      emit("resume");
    }
    // Satz bestätigen (oder bei Zeitschritten: vorzeitig weiter). skip = Satz überspringen, ohne ihn zu zählen
    function next(skip){
      const r = ENG.run, st = cur();
      if(!r || !st || st.k === "done" || r.endedAt) return;
      const now = r.paused ? r.pausedAt : Date.now();
      completeStep(now, st.k === "set" && !skip);
      if(r.paused){ r.pausedAt = now; }
      if(cur().k === "done"){ finish("end"); return; }
      announce(!r.paused);
      saveActive(true);
      emit("tick");
    }
    function firstStepOf(ei){
      const steps = ENG.run.compiled.steps;
      for(let i = 0; i < steps.length; i++) if(steps[i].ei === ei && steps[i].k !== "rest" && steps[i].k !== "prep") return i;
      return -1;
    }
    function jumpTo(idx){
      const r = ENG.run;
      const now = Date.now();
      // angefangene Zeit des aktuellen Schritts anrechnen (ohne ihn als erledigt zu zählen)
      const st = cur();
      if(st && st.ei != null && (st.k === "work" || st.k === "hold" || st.k === "set")) r.ex[st.ei].workMs += Math.min(stepElapsed(r, now), isTimed(st) ? st.sec * 1000 : Infinity);
      r.idx = clamp(idx, 0, r.compiled.steps.length - 1);
      r.stepStart = r.paused ? r.pausedAt : now;
      r.lastBeepSec = -1;
      r.addMs = 0;
      if(cur().k === "done"){ finish("end"); return; }
      announce(!r.paused);
      saveActive(true);
      emit("tick");
    }
    // Ganze Übung überspringen → Übergang zur nächsten Übung
    function skipExercise(){
      const r = ENG.run, st = cur();
      if(!r || !st || st.k === "done") return;
      const ei = st.ei;                    // im Übergang ist das die kommende Übung
      if(st.k === "rest" || st.k === "prep"){
        const f = firstStepOf(ei);
        const steps = r.compiled.steps;
        let j = f;
        while(j < steps.length && steps[j].ei === ei && steps[j].k !== "rest") j++;
        jumpTo(j);
        return;
      }
      const steps = r.compiled.steps;
      let j = r.idx + 1;
      while(j < steps.length && steps[j].ei === ei && steps[j].k !== "rest") j++;
      jumpTo(j);
    }
    // Aktuelle Übung von vorn (im Übergang: die vorige Übung)
    function repeatExercise(){
      const r = ENG.run, st = cur();
      if(!r || !st || st.k === "done") return;
      let ei = st.ei;
      if(st.k === "rest") ei = Math.max(0, st.ei - 1);
      const f = firstStepOf(ei);
      if(f < 0) return;
      const x = r.ex[ei];
      x.doneUnits = 0; x.workMs = 0; x.sets = 0; x.reps = 0;
      r.idx = f; r.stepStart = r.paused ? r.pausedAt : Date.now(); r.lastBeepSec = -1; r.addMs = 0;
      announce(!r.paused);
      saveActive(true);
      emit("tick");
    }
    function addRest(sec){
      const r = ENG.run, st = cur();
      if(!r || !st || !(st.k === "rest" || st.k === "setrest" || st.k === "prep")) return;
      if(r.addIdx !== r.idx){ r.addIdx = r.idx; r.addMs = 0; }
      r.addMs = Math.min(r.addMs + sec * 1000, 600000);     // verlängert die laufende Pause (höchstens 10 Min. zusätzlich)
      saveActive(true);
      emit("tick");
    }

    // Ergebnis berechnen: Übung erledigt, teilweise oder übersprungen
    function exResult(x){
      if(x.units === 0) return "skipped";
      if(x.doneUnits >= x.units || (x.planMs > 0 && x.workMs >= x.planMs * 0.8)) return "done";
      if(x.doneUnits > 0 || (x.planMs > 0 && x.workMs >= x.planMs * 0.3)) return "partial";
      return "skipped";
    }
    function finish(how){
      const r = ENG.run;
      if(!r || r.endedAt) return;
      const now = Date.now();
      if(r.paused){ r.pauseTotal += now - r.pausedAt; r.paused = false; r.pausedAt = 0; }
      r.endedAt = now;
      stopTicker();
      wakeOff();
      const exList = r.ex.map((x)=>({ id: x.id, name: x.name, st: exResult(x), sets: x.sets, reps: x.reps, sec: Math.round(x.workMs / 1000) }));
      const done = exList.filter((x)=> x.st === "done").length;
      const reachedEnd = how === "end";
      const completed = reachedEnd && exList.length > 0 && done / exList.length >= 0.5;
      const act = Math.round(activeMs(r, now) / 1000);
      const workSec = exList.reduce((a, x)=> a + x.sec, 0);
      const startIso = new Date(r.startedAt).toISOString();
      const sess = { id: r.id, progId: r.prog.id, name: r.prog.name, kind: r.prog.kind, start: startIso, end: new Date(now).toISOString(),
        date: ymd(new Date(r.startedAt)), status: completed ? "done" : "aborted", level: r.opts.level, activeSec: act, planSec: r.planSec,
        exercises: exList, note: "", feel: 0, updatedAt: nowIso() };
      // abgebrochene Einheiten nur aufheben, wenn wirklich geübt wurde (sie zählen nie in der Statistik)
      const keep = completed || (workSec >= 60 && done >= 1);
      r.result = { session: sess, completed, reachedEnd, stored: keep, done, total: exList.length };
      if(keep) addSession(sess);
      clearActive();
      if(completed){ play("done"); buzz([100, 80, 100, 80, 200]); }
      emit("finish");
    }
    function abort(){ finish("abort"); }
    function close(){
      const r = ENG.run;
      if(r && !r.endedAt) return false;
      ENG.run = null;
      stopTicker();
      wakeOff();
      emit("close");
      return true;
    }

    /* ── Sicherung der laufenden Einheit ────────────────────────────────────────────────────────── */
    function saveActive(force){
      const r = ENG.run;
      if(!r || r.endedAt) return;
      const now = Date.now();
      if(!force && now - ENG.saveAt < 4000) return;
      ENG.saveAt = now;
      const rec = { v: 1, id: r.id, prog: r.prog, opts: r.opts, idx: r.idx, elapsed: stepElapsed(r, now), startedAt: r.startedAt,
        pauseTotal: r.pauseTotal + (r.paused ? now - r.pausedAt : 0), ex: r.ex, planSec: r.planSec, add: r.addIdx === r.idx ? r.addMs : 0, savedAt: now };
      lsSet(KEY_ACTIVE, JSON.stringify(rec));
    }
    function clearActive(){ lsDel(KEY_ACTIVE); }
    function readActive(){
      try{
        const raw = lsGet(KEY_ACTIVE);
        if(!raw) return null;
        const rec = JSON.parse(raw);
        if(!rec || rec.v !== 1 || !rec.prog || !Array.isArray(rec.prog.items)) return null;
        if(Date.now() - (rec.savedAt || 0) > ACTIVE_MAX_AGE_MS){ clearActive(); return null; }
        return rec;
      }catch(e){ return null; }
    }
    // Unterbrochene Einheit wieder aufnehmen – immer pausiert, nie automatisch weiterlaufend
    function restore(rec){
      if(ENG.run && !ENG.run.endedAt) return false;
      const compiled = compileSteps(rec.prog, rec.opts || compileOpts());
      if(!compiled.list.length) return false;
      const now = Date.now();
      const idx = clamp(rec.idx | 0, 0, compiled.steps.length - 1);
      const ex = newExState(compiled);
      if(Array.isArray(rec.ex)) rec.ex.forEach((x, i)=>{ if(ex[i] && x && x.id === ex[i].id){ ex[i].doneUnits = x.doneUnits | 0; ex[i].workMs = +x.workMs || 0; ex[i].sets = x.sets | 0; ex[i].reps = x.reps | 0; } });
      const savedAt = rec.savedAt || now;
      ENG.run = { id: rec.id || uid(), prog: rec.prog, opts: rec.opts || compileOpts(), compiled, idx, stepStart: savedAt - (rec.elapsed || 0),
        startedAt: rec.startedAt || savedAt, pauseTotal: rec.pauseTotal || 0, paused: true, pausedAt: savedAt, pauseReason: "restore",
        hiddenSince: 0, lastTick: now, lastBeepSec: -1, endedAt: 0, result: null, ex, planSec: rec.planSec || totalSec(compiled),
        addIdx: idx, addMs: clamp(+rec.add || 0, 0, 600000) };
      if(compiled.steps[idx].k === "done"){ finish("end"); return true; }
      startTicker();
      emit("start");
      return true;
    }

    document.addEventListener("visibilitychange", ()=>{
      const r = ENG.run;
      if(document.hidden){
        if(r && !r.endedAt){ if(!r.paused) r.hiddenSince = Date.now(); saveActive(true); }
      }else{
        if(r && !r.endedAt){ if(!r.paused) audioUnlock(); tick(); if(!r.paused && WAKE.want) wakeOn(); }
      }
    });
    window.addEventListener("pagehide", ()=>{ if(ENG.run && !ENG.run.endedAt) saveActive(true); });
