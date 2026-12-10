    /* ─────────────────────────────────────────────────────────────────────────────────────────────
       Fitness & Gesundheit 2.0 · 70_recommend.js – Trainings-Assistent (regelbasiert, lokal)
       Wählt aus den vorhandenen Programmen das passende – nachvollziehbar mit Begründung.
       Erweiterbar: recommend() bekommt nur Antworten und gibt { best, alt, why } zurück; eine spätere
       KI-Variante kann dieselbe Schnittstelle bedienen.
       ───────────────────────────────────────────────────────────────────────────────────────────── */
    const ASK = {
      time: { label: "Wie viel Zeit hast du?", opts: [[5, "5 Min."], [10, "10 Min."], [15, "15 Min."], [20, "20 Min."], [30, "30 Min."]] },
      area: { label: "Welcher Bereich?", opts: [["ruecken", "Rücken"], ["nacken", "Nacken & Schultern"], ["huefte", "Hüfte & Beine"], ["rumpf", "Rumpf"], ["ganz", "Ganzkörper"], ["egal", "Egal"]] },
      state: { label: "Wie fühlst du dich?", opts: [["fit", "Fit"], ["tense", "Verspannt"], ["tired", "Erschöpft"]] },
      work: { label: "Körperliche Arbeit heute?", opts: [["none", "Keine / frei"], ["light", "Normal"], ["hard", "Harter Baustellentag"]] },
      trained: { label: "Heute schon trainiert?", opts: [[false, "Nein"], [true, "Ja"]] },
      level: { label: "Dein Trainingsstand", opts: [["beg", "Einsteiger"], ["adv", "Geübt"]] },
      pain: { label: "Beschwerden gerade?", opts: [["none", "Keine"], ["mild", "Leicht, bekannt"], ["strong", "Stark / Warnzeichen"]] }
    };
    function askDefaults(){
      const h = new Date().getHours();
      return { time: 10, area: "ruecken", state: "fit", work: h < 12 ? "none" : "light", trained: trainedToday(), level: settings().level, pain: "none" };
    }
    function recommend(a){
      a = Object.assign(askDefaults(), a || {});
      if(a.pain === "strong"){
        return { blocked: true, why: [SAFETY.noTraining, "Wenn ein Warnzeichen zutrifft: " + SAFETY.callNow, "Starke oder zunehmende Schmerzen ohne Warnzeichen: " + SAFETY.callSoon] };
      }
      const level = a.level === "adv" ? "adv" : "beg";
      const opts = { level, pauseMul: pauseMul(), prep: settings().prep };
      const hour = new Date().getHours();
      const target = a.time * 60;
      const maxSec = target * 1.1;
      let maxInt = 3;
      const ctx = [];
      if(a.work === "hard"){ maxInt = 1; ctx.push("Nach einem harten Baustellentag ist sanfte Entlastung sinnvoller als zusätzliche Belastung."); }
      if(a.state === "tired"){ maxInt = 1; ctx.push("Du bist erschöpft – heute nur sanfte Bewegung und Entspannung."); }
      if(a.trained){ maxInt = Math.min(maxInt, 1); ctx.push("Du hast heute schon trainiert – jetzt eher lockern als nochmal belasten."); }
      if(a.pain === "mild"){ maxInt = Math.min(maxInt, 2); ctx.push("Bei leichten, bekannten Beschwerden: sanft bleiben, nichts erzwingen, bei Verschlechterung aufhören."); }
      const all = PROGRAMS.map((p)=>({ p, sec: programSec(p, opts) }));
      let pool = all.filter((c)=> c.p.intensity <= maxInt);
      if(level === "beg") pool = pool.filter((c)=> c.p.level <= 2);
      let fit = pool.filter((c)=> c.sec <= maxSec);
      let over = false;
      if(!fit.length){ fit = pool.slice().sort((x, y)=> x.sec - y.sec).slice(0, 3); over = true; }
      const wantStrength = maxInt >= 3 && a.state === "fit" && a.work !== "hard" && !a.trained;
      fit.forEach((c)=>{
        const p = c.p;
        let s = 0;
        const why = [];
        if(a.area !== "egal"){
          const i = p.focus.indexOf(a.area);
          if(i === 0){ s += 6; why.push("Schwerpunkt " + AREA_SHORT[a.area]); }
          else if(i > 0){ s += 3.5; why.push("trainiert auch " + AREA_SHORT[a.area]); }
          else if(a.area === "rumpf" && p.focus.includes("ruecken")){ s += 1.5; }
        }
        // Zeit gut nutzen: lieber nah an der verfügbaren Zeit als viel zu kurz
        const use = c.sec / target;
        s += use >= 0.6 ? 3 - Math.abs(1 - use) * 3 : use * 2;
        if(a.work === "hard" && (p.tags.includes("regeneration") || p.tags.includes("abend"))){ s += 4; why.push("zur Erholung nach der Arbeit"); }
        if(a.state === "tense" && p.intensity <= 2 && (p.kind === "yoga" || p.kind === "site")){ s += 3; why.push("löst Verspannungen"); }
        if(a.state === "tired" && p.tags.includes("regeneration")){ s += 3; }
        if(wantStrength){
          if(p.intensity === 3){ s += 3.5; why.push("kräftigend – du bist fit und hast Zeit"); }
          else if(p.intensity === 2) s += 1;
        }
        if(hour < 10 && a.work !== "hard" && p.tags.includes("morgen")){ s += 3; why.push("passt gut am Morgen"); }
        if(hour >= 17 && p.tags.includes("abend")) s += 1.5;
        if(a.time <= 5 && (p.tags.includes("pause") || p.tags.includes("kurz"))) s += 2;
        if(a.work === "none" && p.tags.includes("frei") && wantStrength) s += 1.5;
        if(level === "adv" && p.level >= 2) s += 0.8;
        c.score = s; c.why = why;
      });
      fit.sort((x, y)=> y.score - x.score || x.sec - y.sec);
      const best = fit[0];
      const why = [];
      why.push(over ? "Für " + a.time + " Minuten gibt es nichts Passendes – das kürzeste geeignete Programm dauert " + fmtMin(best.sec, true) + "."
        : "Passt in deine " + a.time + " Minuten (" + fmtMin(best.sec, true) + ").");
      best.why.forEach((w)=>{ if(why.indexOf(w) < 0) why.push(w.charAt(0).toUpperCase() + w.slice(1) + "."); });
      ctx.forEach((w)=> why.push(w));
      return { blocked: false, best: best.p, bestSec: best.sec, alt: fit.slice(1, 3).map((c)=>({ p: c.p, sec: c.sec })), why, level, answers: a };
    }
    const AREA_SHORT = { ruecken: "Rücken", bws: "oberer Rücken", nacken: "Nacken & Schultern", rumpf: "Rumpf", gesaess: "Gesäß", huefte: "Hüfte & Beine", beine: "Beine", ganz: "Ganzkörper" };
