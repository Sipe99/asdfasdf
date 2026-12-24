    /* ─────────────────────────────────────────────────────────────────────────────────────────────
       Fitness & Gesundheit 2.0 · 50_store.js – Zustand, Speichern, Abgleich, Auswertung
       Ein einziger Datenblock „fitness“ läuft über die bestehende Speicherung der App
       (collectAllData → Zwischenspeicher + Cloud). Zusätzlich liegt eine Gerätekopie im localStorage,
       damit nichts verloren geht, solange die App Beispieldaten zeigt (dann speichert die App selbst nicht).
       Abgleich: Einheiten werden über ihre ID vereinigt (nie doppelt), Löschungen über Grabsteine,
       eigene Programme je Programm nach Änderungszeit, Einstellungen/Plan/Favoriten: der neuere Stand gilt.
       ───────────────────────────────────────────────────────────────────────────────────────────── */
    const MAX_SESSIONS = 3000;

    function defaultSettings(){
      return { level: "beg", sound: true, volume: 0.8, ticks: true, voice: false, vibrate: true, pause: "normal", prep: 10,
        remind: { on: false, time: "18:00", days: [0, 1, 2, 3, 4] }, updatedAt: "" };
    }
    function defaultPlan(){ return { days: [null, null, null, null, null, null, null], over: {}, goal: { sessions: 3, minutes: 60 }, updatedAt: "" }; }
    function emptyData(){
      return { schema: FX_SCHEMA, sessions: [], tomb: {}, favs: { ex: [], prog: [], updatedAt: "" }, custom: [],
        settings: defaultSettings(), plan: defaultPlan(), updatedAt: "" };
    }

    /* ── Eingangsdaten prüfen (Cloud-Dateien können alt, gekürzt oder von Hand bearbeitet sein) ───── */
    const isStr = (v)=> typeof v === "string";
    const str = (v, max)=> isStr(v) ? v.slice(0, max || 200) : "";
    const num = (v, a, b, def)=> (typeof v === "number" && isFinite(v)) ? clamp(v, a, b) : def;
    const isYmd = (v)=> isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);
    function normSession(s){
      if(!s || typeof s !== "object" || !isStr(s.id) || !s.id) return null;
      if(s.status !== "done" && s.status !== "aborted") return null;
      const start = str(s.start, 40);
      const date = isYmd(s.date) ? s.date : (start ? ymd(new Date(start)) : "");
      if(!isYmd(date)) return null;
      return {
        id: str(s.id, 60), progId: str(s.progId, 80), name: str(s.name, 120) || "Einheit", kind: str(s.kind, 20),
        start, end: str(s.end, 40), date, status: s.status, level: s.level === "adv" ? "adv" : "beg",
        activeSec: num(s.activeSec, 0, 86400, 0), planSec: num(s.planSec, 0, 86400, 0),
        exercises: Array.isArray(s.exercises) ? s.exercises.slice(0, 80).filter((x)=> x && isStr(x.id)).map((x)=>({
          id: str(x.id, 60), name: str(x.name, 120), st: x.st === "done" ? "done" : (x.st === "partial" ? "partial" : "skipped"),
          sets: num(x.sets, 0, 99, 0), reps: num(x.reps, 0, 999, 0), sec: num(x.sec, 0, 86400, 0)
        })) : [],
        note: str(s.note, 2000), feel: num(s.feel, 0, 5, 0), updatedAt: str(s.updatedAt, 40) || start
      };
    }
    function normItem(it){
      if(!it || typeof it !== "object" || !isStr(it.ex)) return null;
      const o = { ex: str(it.ex, 60) };
      ["sec", "sets", "reps", "hold"].forEach((k)=>{ if(typeof it[k] === "number" && isFinite(it[k])) o[k] = clamp(Math.round(it[k]), 1, k === "sec" || k === "hold" ? 1800 : 99); });
      if(typeof it.rest === "number" && isFinite(it.rest)) o.rest = clamp(Math.round(it.rest), 0, 600);
      return o;
    }
    function normCustom(c){
      if(!c || typeof c !== "object" || !isStr(c.id) || !c.id) return null;
      return { id: str(c.id, 60), kind: "custom", name: str(c.name, 80) || "Mein Programm", base: str(c.base, 60),
        items: Array.isArray(c.items) ? c.items.slice(0, 60).map(normItem).filter(Boolean) : [],
        trans: num(c.trans, 0, 300, 15), prep: 10, sw: 5, updatedAt: str(c.updatedAt, 40) };
    }
    function normSettings(x){
      const d = defaultSettings();
      if(!x || typeof x !== "object") return d;
      if(x.level === "adv" || x.level === "beg") d.level = x.level;
      ["sound", "ticks", "voice", "vibrate"].forEach((k)=>{ if(typeof x[k] === "boolean") d[k] = x[k]; });
      d.volume = num(x.volume, 0, 1, d.volume);
      if(["short", "normal", "long"].includes(x.pause)) d.pause = x.pause;
      d.prep = num(x.prep, 3, 30, d.prep);
      if(x.remind && typeof x.remind === "object"){
        d.remind.on = !!x.remind.on;
        if(isStr(x.remind.time) && /^\d{2}:\d{2}$/.test(x.remind.time)) d.remind.time = x.remind.time;
        if(Array.isArray(x.remind.days)) d.remind.days = x.remind.days.filter((n)=> Number.isInteger(n) && n >= 0 && n <= 6);
      }
      d.updatedAt = str(x.updatedAt, 40);
      return d;
    }
    function normPlan(x){
      const d = defaultPlan();
      if(!x || typeof x !== "object") return d;
      if(Array.isArray(x.days)) for(let i = 0; i < 7; i++){ const v = x.days[i]; d.days[i] = v && isStr(v.prog) ? { prog: str(v.prog, 80) } : null; }
      if(x.over && typeof x.over === "object") Object.keys(x.over).slice(0, 400).forEach((k)=>{
        const v = x.over[k];
        if(isYmd(k) && v && typeof v === "object") d.over[k] = { prog: isStr(v.prog) ? str(v.prog, 80) : null, skip: !!v.skip, from: isYmd(v.from) ? v.from : "", to: isYmd(v.to) ? v.to : "" };
      });
      if(x.goal && typeof x.goal === "object"){ d.goal.sessions = num(x.goal.sessions, 0, 14, 3); d.goal.minutes = num(x.goal.minutes, 0, 1500, 60); }
      d.updatedAt = str(x.updatedAt, 40);
      return d;
    }
    function normData(raw){
      const d = emptyData();
      if(!raw || typeof raw !== "object" || Array.isArray(raw)) return d;
      if(Array.isArray(raw.sessions)) d.sessions = raw.sessions.map(normSession).filter(Boolean);
      if(raw.tomb && typeof raw.tomb === "object") Object.keys(raw.tomb).slice(0, 5000).forEach((k)=>{ if(isStr(raw.tomb[k])) d.tomb[k] = raw.tomb[k].slice(0, 40); });
      if(raw.favs && typeof raw.favs === "object"){
        d.favs.ex = Array.isArray(raw.favs.ex) ? raw.favs.ex.filter(isStr).slice(0, 300) : [];
        d.favs.prog = Array.isArray(raw.favs.prog) ? raw.favs.prog.filter(isStr).slice(0, 300) : [];
        d.favs.updatedAt = str(raw.favs.updatedAt, 40);
      }
      if(Array.isArray(raw.custom)) d.custom = raw.custom.map(normCustom).filter(Boolean);
      d.settings = normSettings(raw.settings);
      d.plan = normPlan(raw.plan);
      d.updatedAt = str(raw.updatedAt, 40);
      return d;
    }

    /* ── Abgleich zweier Stände ──────────────────────────────────────────────────────────────────── */
    function mergeData(local, inc){
      const out = emptyData();
      let extra = false;                                     // hat das Gerät etwas, das im anderen Stand fehlt?
      out.tomb = Object.assign({}, inc.tomb);
      Object.keys(local.tomb).forEach((k)=>{ if(!out.tomb[k] || local.tomb[k] > out.tomb[k]){ if(!inc.tomb[k]) extra = true; out.tomb[k] = local.tomb[k]; } });
      const byId = new Map();
      inc.sessions.forEach((s)=> byId.set(s.id, s));
      local.sessions.forEach((s)=>{
        const o = byId.get(s.id);
        if(!o){ byId.set(s.id, s); if(!out.tomb[s.id]) extra = true; }
        else if((s.updatedAt || "") > (o.updatedAt || "")){ byId.set(s.id, s); extra = true; }
      });
      out.sessions = Array.from(byId.values()).filter((s)=> !out.tomb[s.id]).sort((a, b)=> (a.start || a.date).localeCompare(b.start || b.date));
      if(out.sessions.length > MAX_SESSIONS) out.sessions = out.sessions.slice(-MAX_SESSIONS);
      const cById = new Map();
      inc.custom.forEach((c)=> cById.set(c.id, c));
      local.custom.forEach((c)=>{
        const o = cById.get(c.id);
        if(!o){ cById.set(c.id, c); if(!out.tomb[c.id]) extra = true; }
        else if((c.updatedAt || "") > (o.updatedAt || "")){ cById.set(c.id, c); extra = true; }
      });
      out.custom = Array.from(cById.values()).filter((c)=> !out.tomb[c.id]);
      ["favs", "settings", "plan"].forEach((k)=>{
        if((local[k].updatedAt || "") > (inc[k].updatedAt || "")){ out[k] = local[k]; extra = true; }
        else out[k] = inc[k];
      });
      out.updatedAt = (local.updatedAt || "") > (inc.updatedAt || "") ? local.updatedAt : inc.updatedAt;
      return { data: out, extra };
    }

    /* ── Zustand ─────────────────────────────────────────────────────────────────────────────────── */
    const ST = { data: null, persistTimer: null };
    function loadMirror(){
      try{ const raw = lsGet(KEY_MIRROR); return raw ? normData(JSON.parse(raw)) : null; }catch(e){ return null; }
    }
    function writeMirror(){
      try{ lsSet(KEY_MIRROR, JSON.stringify(ST.data)); }catch(e){ console.warn("Fitness: Gerätekopie nicht geschrieben", e); }
    }
    ST.data = loadMirror() || emptyData();

    function hasData(d){ d = d || ST.data; return d.sessions.length > 0 || d.custom.length > 0 || Object.keys(d.tomb).length > 0 || !!(d.favs.updatedAt || d.settings.updatedAt || d.plan.updatedAt); }
    // Änderung speichern: Gerätekopie sofort, dann über die App (Zwischenspeicher + Cloud, dort entprellt)
    function save(){
      ST.data.updatedAt = nowIso();
      pruneOverrides();
      writeMirror();
      try{ if(typeof persistData === "function") persistData(); }catch(e){ console.error("Fitness: Speichern fehlgeschlagen", e); }
    }
    // Daten aus Zwischenspeicher, Cloud oder Import übernehmen (raw darf fehlen: dann gilt der Gerätestand)
    function applyIncoming(raw){
      const inc = normData(raw);
      const res = mergeData(ST.data, inc);
      ST.data = res.data;
      writeMirror();
      if(res.extra && hasData(ST.data)){
        // erst nach applyAllData (setzt „ungespeichert“ am Ende zurück) und nach dem Start nachspeichern
        clearTimeout(ST.persistTimer);
        ST.persistTimer = setTimeout(()=>{ try{ if(typeof persistData === "function") persistData(); }catch(e){} }, 1500);
      }
    }
    function collectOut(){ return deepCopy(ST.data); }

    /* ── Einstellungen, Favoriten ────────────────────────────────────────────────────────────────── */
    function settings(){ return ST.data.settings; }
    function setSetting(path, val){
      const s = ST.data.settings;
      if(path.indexOf(".") > 0){ const p = path.split("."); s[p[0]][p[1]] = val; } else s[path] = val;
      s.updatedAt = nowIso();
      save();
    }
    function pauseMul(){ const p = settings().pause; return p === "short" ? 0.6 : p === "long" ? 1.5 : 1; }
    function compileOpts(){ const s = settings(); return { level: s.level, pauseMul: pauseMul(), prep: s.prep }; }
    function isFav(kind, id){ return ST.data.favs[kind].includes(id); }
    function toggleFav(kind, id){
      const arr = ST.data.favs[kind];
      const i = arr.indexOf(id);
      if(i >= 0) arr.splice(i, 1); else arr.push(id);
      ST.data.favs.updatedAt = nowIso();
      save();
      return i < 0;
    }

    /* ── Programme (fest + eigene) ───────────────────────────────────────────────────────────────── */
    function getProgram(id){
      if(!id) return null;
      if(PROG[id]) return PROG[id];
      if(id.indexOf("ex:") === 0){ const e = EX[id.slice(3)]; return e ? programFromExercise(e, settings().level) : null; }
      return ST.data.custom.find((c)=> c.id === id) || null;
    }
    function saveCustom(c){
      c.updatedAt = nowIso();
      const i = ST.data.custom.findIndex((x)=> x.id === c.id);
      if(i >= 0) ST.data.custom[i] = c; else ST.data.custom.push(c);
      save();
    }
    function deleteCustom(id){
      ST.data.custom = ST.data.custom.filter((c)=> c.id !== id);
      ST.data.tomb[id] = nowIso();
      // geplante Tage mit diesem Programm freigeben
      ST.data.plan.days = ST.data.plan.days.map((d)=> d && d.prog === id ? null : d);
      ST.data.plan.updatedAt = nowIso();
      save();
    }

    /* ── Einheiten ───────────────────────────────────────────────────────────────────────────────── */
    function addSession(s){
      const n = normSession(s);
      if(!n) return null;
      ST.data.sessions = ST.data.sessions.filter((x)=> x.id !== n.id).concat([n]);
      if(ST.data.sessions.length > MAX_SESSIONS) ST.data.sessions = ST.data.sessions.slice(-MAX_SESSIONS);
      save();
      return n;
    }
    function updateSession(id, patch){
      const s = ST.data.sessions.find((x)=> x.id === id);
      if(!s) return;
      Object.assign(s, patch, { updatedAt: nowIso() });
      save();
    }
    function deleteSession(id){
      ST.data.sessions = ST.data.sessions.filter((x)=> x.id !== id);
      ST.data.tomb[id] = nowIso();
      save();
    }
    function doneSessions(){ return ST.data.sessions.filter((s)=> s.status === "done"); }

    // Händisch eingetragene Trainings der bisherigen Seite (WORKOUT_LOG) – werden mitgezählt und gekennzeichnet
    function parseDurMin(v){
      const t = String(v || "").toLowerCase().replace(",", ".").trim();
      if(!t) return 0;
      let m = t.match(/^(\d{1,2}):(\d{2})$/);
      if(m) return Number(m[1]) * 60 + Number(m[2]);
      m = t.match(/(\d+(?:\.\d+)?)\s*(h|std|stunde)/);
      let min = m ? Math.round(Number(m[1]) * 60) : 0;
      const mm = t.match(/(\d+)\s*(m(?!s)|min)/);
      if(mm) min += Number(mm[1]);
      if(!m && !mm){ const n = t.match(/^(\d{1,3})$/); if(n) min = Number(n[1]); }
      return clamp(min, 0, 600);
    }
    function manualActivities(){
      let log = [];
      try{ log = Array.isArray(WORKOUT_LOG) ? WORKOUT_LOG : []; }catch(e){ log = []; }
      return log.filter((w)=> w && isYmd(w.date)).map((w)=>({ key: "m:" + w.id, ref: w.id, date: w.date, name: w.type || "Training", min: parseDurMin(w.duration), manual: true }));
    }
    function activities(){
      return doneSessions().map((s)=>({ key: s.id, ref: s.id, date: s.date, name: s.name, min: Math.max(1, Math.round(s.activeSec / 60)), kind: s.kind, manual: false, start: s.start }))
        .concat(manualActivities());
    }
    function activeDays(list){ const set = new Set(); (list || activities()).forEach((a)=> set.add(a.date)); return set; }
    function streaks(){
      const days = activeDays();
      let cur = 0;
      let d = new Date();
      if(!days.has(ymd(d))) d = addDays(d, -1);           // heute noch offen → die Serie zählt bis gestern
      while(days.has(ymd(d))){ cur++; d = addDays(d, -1); }
      const sorted = Array.from(days).sort();
      let best = 0, run = 0, prev = null;
      sorted.forEach((s)=>{
        const dt = parseYmd(s);
        run = prev && ymd(addDays(prev, 1)) === s ? run + 1 : 1;
        best = Math.max(best, run);
        prev = dt;
      });
      return { current: cur, longest: best, today: days.has(todayYmd()) };
    }
    function sumRange(fromYmd, toYmd){
      const list = activities().filter((a)=> a.date >= fromYmd && a.date <= toYmd);
      return { count: list.length, min: list.reduce((a, x)=> a + x.min, 0), guided: list.filter((x)=> !x.manual).length, manual: list.filter((x)=> x.manual).length, list };
    }
    function weekStats(ref){
      const mon = mondayOf(ref || new Date());
      return Object.assign(sumRange(ymd(mon), ymd(addDays(mon, 6))), { from: mon });
    }
    function monthStats(ref){
      const d = ref || new Date();
      const first = new Date(d.getFullYear(), d.getMonth(), 1), last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      return sumRange(ymd(first), ymd(last));
    }
    function totalStats(){
      const list = activities();
      const ex = doneSessions().reduce((a, s)=> a + s.exercises.filter((x)=> x.st === "done").length, 0);
      return { count: list.length, min: list.reduce((a, x)=> a + x.min, 0), exercises: ex, guided: doneSessions().length };
    }
    function trainedToday(){ return activities().some((a)=> a.date === todayYmd()); }

    /* ── Wochenplan ──────────────────────────────────────────────────────────────────────────────── */
    function plan(){ return ST.data.plan; }
    function plannedFor(dateStr){
      const p = plan();
      const o = p.over[dateStr];
      if(o) return o.skip ? { prog: null, skipped: true, to: o.to } : { prog: o.prog, moved: !!o.from, from: o.from };
      const d = p.days[dowIdx(parseYmd(dateStr))];
      return d ? { prog: d.prog } : null;
    }
    function setPlanDay(idx, progId){
      plan().days[idx] = progId ? { prog: progId } : null;
      plan().updatedAt = nowIso();
      save();
    }
    // Wochenendplan mit den eigenen Geräten: Freitag A, Sonntag B – alle anderen Tage bleiben, wie sie sind
    const HOME_PLAN = { 4: "home-fri", 6: "home-sun" };
    function homePlanOn(){ return Object.keys(HOME_PLAN).every((i)=>{ const d = plan().days[i]; return !!d && d.prog === HOME_PLAN[i]; }); }
    function applyHomePlan(){
      const p = plan();
      Object.keys(HOME_PLAN).forEach((i)=>{ p.days[i] = { prog: HOME_PLAN[i] }; });
      const list = p.days.filter(Boolean).map((d)=> getProgram(d.prog)).filter(Boolean);
      p.goal.sessions = list.length;
      p.goal.minutes = Math.round(list.reduce((a, x)=> a + programSec(x, compileOpts()), 0) / 60 / 5) * 5;
      p.updatedAt = nowIso();
      save();
    }
    function setOverride(dateStr, val){
      if(val) plan().over[dateStr] = Object.assign({ prog: null, skip: false, from: "", to: "" }, val);
      else delete plan().over[dateStr];
      plan().updatedAt = nowIso();
      save();
    }
    function moveDay(fromYmd, toYmd){
      const cur = plannedFor(fromYmd);
      if(!cur || !cur.prog) return;
      const p = plan();
      p.over[fromYmd] = { prog: null, skip: true, from: "", to: toYmd };
      p.over[toYmd] = { prog: cur.prog, skip: false, from: fromYmd, to: "" };
      p.updatedAt = nowIso();
      save();
    }
    function pruneOverrides(){
      const lim = ymd(addDays(new Date(), -70));
      const o = ST.data.plan.over;
      Object.keys(o).forEach((k)=>{ if(k < lim) delete o[k]; });
    }
