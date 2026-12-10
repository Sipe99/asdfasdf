// Automatische Prüfung der 3D-Übungsdemo (Chromium ohne GPU, SwiftShader).
// Aufruf:  (im Ordner demo-3d einen Webserver starten, z. B. python3 -m http.server 8765)
//          node test/demo.test.mjs            – PORT=… für anderen Port
// Fassung für die Artefakt-Vorschau (three.js vom CDN, Figuren als glTF-JSON) prüfen:
//          python3 tools/make_artifact.py /tmp/artefakt
//          (in /tmp/artefakt einen Webserver starten, z. B. python3 -m http.server 8766)
//          PORT=8766 ARTIFACT=1 THREE_DIR=<node_modules/three> node test/demo.test.mjs
//          (die CDN-Adressen werden dabei aus THREE_DIR beantwortet, ohne Netz)
import { createRequire } from "node:module";
const require = createRequire("/opt/node22/lib/node_modules/");
const pw = require("playwright");
const port = process.env.PORT || 8765;
const base = `http://127.0.0.1:${port}/index.html`;
const results = [];
const check = (name, ok, info = "") => { results.push({ name, ok: !!ok, info }); console.log((ok ? "OK    " : "FEHLER") + "  " + name + (info ? "  – " + info : "")); };
const IGNORE = /GPU stall|KHR_parallel_shader_compile|Automatic fallback to software WebGL/;
const ARTIFACT = process.env.ARTIFACT, THREE_DIR = process.env.THREE_DIR;
const CDN = "https://cdn.jsdelivr.net/npm/three@0.187.0/";
const bundleHits = [];                                       // Abrufe des lokalen Bündels (in der Artefakt-Fassung unerwünscht)

const browser = await pw.chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
async function open(query, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: opts.w || 1280, height: opts.h || 800 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, colorScheme: opts.dark ? "dark" : "light" });
  if (ARTIFACT) {
    await ctx.route(CDN + "**", (r) => {
      const rel = new URL(r.request().url()).pathname.replace("/npm/three@0.187.0/", "");
      r.fulfill({ path: THREE_DIR + "/" + rel, contentType: "text/javascript; charset=utf-8", headers: { "access-control-allow-origin": "*" } });
    });
  }
  const page = await ctx.newPage();
  page.on("request", (r) => { if (/\/vendor\/three\/|\.glb$/.test(r.url())) bundleHits.push(r.url()); });
  const log = { errors: [], failed: [] };
  page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !IGNORE.test(m.text())) log.errors.push(m.type() + ": " + m.text()); });
  page.on("pageerror", (e) => log.errors.push("pageerror: " + e.message));
  page.on("requestfailed", (r) => log.failed.push(r.url()));
  page.on("response", (r) => { if (r.status() >= 400) log.failed.push(r.status() + " " + r.url()); });
  const t0 = Date.now();
  await page.goto(`${base}?${query}`);
  await page.waitForFunction(() => window.__demo3d && window.__demo3d.ready, null, { timeout: 150000 });
  return { page, ctx, log, loadMs: Date.now() - t0 };
}

/* ── 1. Desktop: Laden, Bewegungsprüfungen aller Übungen und Fehlerbilder ── */
{
  const { page, ctx, log, loadMs } = await open("q=hoch&play=0");
  check("Laden (Desktop, Stufe hoch)", true, (loadMs / 1000).toFixed(1) + " s bis bereit (ohne GPU)");
  const bio = await page.evaluate(async () => {
    const { EXERCISES } = await import("./src/exercises/index.js");
    const { Vector3, Box3 } = await import("three");
    const D3 = window.__demo3d, A = D3.A, P = A.P, rig = A.fig.rig;
    const keys = Object.keys(rig.b).filter((k) => rig.b[k]);
    const snap = () => { A.fig.root.updateMatrixWorld(true); return keys.map((k) => rig.pos(k, new Vector3())); };
    const out = {};
    for (const ex of EXERCISES) {
      const D = ex.info.duration, id = ex.info.id;
      for (const fault of [null, ...ex.faults]) {
        const tag = id + (fault ? ":" + fault.id : "");
        const r = { okLimits: true, maxSpeed: 0, loopGap: 0, planted: null, n: 0 };
        const N = 240;
        let prev = null;
        const track = {};
        for (let i = 0; i <= N; i++) {
          const t = Math.min((i / N) * D, D - 1e-4);
          ex.pose(P, t, 0, fault);
          if (!P.out.legOk || !P.out.armOk) r.okLimits = false;
          const s = snap();
          if (prev) for (let j = 0; j < s.length; j++) r.maxSpeed = Math.max(r.maxSpeed, s[j].distanceTo(prev[j]) / (D / N));
          prev = s;
          for (const k of ["toeL", "toeR", "footL", "footR", "f2L", "f2R"]) (track[k] = track[k] || []).push({ t, p: rig.pos(k, new Vector3()) });
          r.n++;
        }
        ex.pose(P, 0, 0, fault); const s0 = snap();
        ex.pose(P, D - 1e-4, 0, fault); const s1 = snap();
        r.loopGap = Math.max(...s0.map((p, j) => p.distanceTo(s1[j])));
        // Standfuß/Hände: Abweichung der Kontaktpunkte, solange sie am Boden sein sollen
        const dev = (k, from = 0, to = D, xzOnly = false) => {
          const pts = track[k].filter((e) => e.t >= from && e.t <= to).map((e) => e.p);
          const c = pts.reduce((a, p) => a.add(p), new Vector3()).multiplyScalar(1 / pts.length);
          return Math.max(...pts.map((p) => (xzOnly ? Math.hypot(p.x - c.x, p.z - c.z) : p.distanceTo(c))));
        };
        if (!fault || fault.id !== "heels") {
          if (id === "squat" || id === "deadlift" || id === "curl") r.planted = { toe: Math.max(dev("toeL"), dev("toeR")), ankle: Math.max(dev("footL"), dev("footR")) };
          if (id === "pushup") r.planted = { toe: Math.max(dev("toeL"), dev("toeR")), finger: Math.max(dev("f2L", 0, D, true), dev("f2R", 0, D, true)) };
          if (id === "lunge") r.planted = { toe: Math.max(dev("toeL", 0, D / 2 - 0.01), dev("toeR", D / 2 + 0.01, D)) };
        }
        for (const k in r) if (typeof r[k] === "number") r[k] = +r[k].toFixed(4);
        if (r.planted) for (const k in r.planted) r.planted[k] = +r.planted[k].toFixed(4);
        out[tag] = r;
      }
    }
    // Boden und Stange: Hautpunkte (ohne Hände) an 16 Zeitpunkten je Übung
    const skinMin = {};
    const v = new Vector3();
    for (const ex of EXERCISES) {
      let minY = 9, barGap = 9;
      for (let i = 0; i < 16; i++) {
        const t = (i / 16) * ex.info.duration;
        const res = A.pose(ex, t, 0, null);
        for (const m of A.fig.meshes) {
          m.skeleton.update();
          const pos = m.geometry.attributes.position, SI = m.geometry.attributes.skinIndex, SW = m.geometry.attributes.skinWeight;
          const hand = new Set(m.skeleton.bones.map((b, j) => (/Hand|Finger/.test(b.name) ? j : -1)).filter((j) => j >= 0));
          for (let q = 0; q < pos.count; q += 2) {
            m.getVertexPosition(q, v).applyMatrix4(m.matrixWorld);
            minY = Math.min(minY, v.y);
            if (res.equip && res.equip.barbell) {
              let w = 0; for (let c = 0; c < 4; c++) if (hand.has(SI.getComponent(q, c))) w += SW.getComponent(q, c);
              if (w < 0.3 && Math.abs(v.x) < 0.6) barGap = Math.min(barGap, Math.hypot(v.y - res.equip.barbell.pos.y, v.z - res.equip.barbell.pos.z) - 0.014);
            }
          }
        }
      }
      skinMin[ex.info.id] = { minY: +minY.toFixed(4), barGap: barGap < 9 ? +barGap.toFixed(4) : null };
    }
    // Kamera: Bewegungsraum bleibt in jeder Ansicht im Bild
    const frame = {};
    for (const ex of EXERCISES) {
      await D3.setExercise(ex.info.id);
      await D3.frames(2);
      let worst = 0;
      for (const view of ["schraeg", "vorn", "seite", "hinten"]) {
        D3.setView(view, true);
        D3.cam.update(0);
        const cam = D3.cam.cam;
        cam.updateMatrixWorld(true);
        for (let i = 0; i < 24; i++) {
          A.pose(ex, (i / 24) * ex.info.duration, 0, null);
          A.fig.root.updateMatrixWorld(true);
          for (const k of keys) { const p = rig.pos(k, new Vector3()).project(cam); worst = Math.max(worst, Math.abs(p.x), Math.abs(p.y)); }
        }
      }
      frame[ex.info.id] = +worst.toFixed(3);
    }
    return { out, skinMin, frame };
  });
  for (const [tag, r] of Object.entries(bio.out)) {
    const pl = r.planted;
    const plOk = !pl || Object.entries(pl).every(([k, v]) => v <= (k === "finger" ? 0.012 : 0.006));
    check(`Bewegung ${tag}`, r.okLimits && r.maxSpeed < 4.5 && r.loopGap < 0.012 && plOk,
      `Gelenkgrenzen ${r.okLimits ? "eingehalten" : "VERLETZT"}, max. Gelenkgeschwindigkeit ${r.maxSpeed.toFixed(2)} m/s, Schleifenübergang ${(r.loopGap * 1000).toFixed(1)} mm` +
      (pl ? ", Standpunkte bewegen sich max. " + Object.entries(pl).map(([k, v]) => `${k} ${(v * 1000).toFixed(1)} mm`).join(", ") : ""));
  }
  for (const [id, r] of Object.entries(bio.skinMin)) {
    check(`Boden ${id}`, r.minY > -0.015, `tiefster Hautpunkt ${(r.minY * 1000).toFixed(1)} mm` + (r.barGap != null ? `, Stange–Haut mind. ${(r.barGap * 1000).toFixed(1)} mm` : ""));
    if (r.barGap != null) check(`Stange dringt nicht in den Körper ein (${id})`, r.barGap > -0.008, `${(r.barGap * 1000).toFixed(1)} mm (Hände ausgenommen, Stoffkontakt bis −8 mm zulässig)`);
  }
  for (const [id, w] of Object.entries(bio.frame)) check(`Kamera: ${id} in allen 4 Ansichten vollständig im Bild`, w <= 1, `äußerster Punkt bei ${w} (1 = Bildrand)`);

  /* Zeitsteuerung */
  const an = await page.evaluate(async () => {
    const { Animator } = await import("./src/animator.js");
    const r = {};
    let a = new Animator(); a.setDuration(4.6); a.speed = a.targetSpeed = 0.25;
    for (let i = 0; i < 240; i++) a.update(1 / 60);
    r.speed25 = a.t;                                         // soll 1,0 s sein
    a = new Animator(); a.setDuration(4.6); a.t = 1; a.pause(); a.seekTo(3.5);   // pausiert springen
    let maxStep = 0, last = a.t;
    for (let i = 0; i < 120; i++) { a.update(1 / 60); let d = Math.abs(a.t - last); d = Math.min(d, 4.6 - d); maxStep = Math.max(maxStep, d); last = a.t; }
    r.seekEnd = a.t; r.seekMaxStep = maxStep;
    a = new Animator(); a.setDuration(4.6); a.t = 0.2; a.loopPhase(1.15, 2.2);
    let inside = true, loopMax = 0; last = a.t;
    for (let i = 0; i < 1200; i++) { a.update(1 / 60); if (i > 90 && (a.t < 1.149 || a.t > 2.201)) inside = false; let d = Math.abs(a.t - last); d = Math.min(d, 4.6 - d); loopMax = Math.max(loopMax, d); last = a.t; }
    r.loopInside = inside; r.loopMaxStep = loopMax;
    a = new Animator(); a.setDuration(4.6); a.t = 2; a.speed = 1; a.setSpeed(0.25);
    let sMax = 0; last = a.t;
    for (let i = 0; i < 60; i++) { a.update(1 / 60); sMax = Math.max(sMax, Math.abs((a.t - last) * 60 - 0)); last = a.t; }
    r.speedSmooth = a.speed;
    return r;
  });
  check("Tempo 25 %: 4 s Wiedergabe = 1 s Bewegung", Math.abs(an.speed25 - 1) < 0.01, `t = ${an.speed25.toFixed(3)} s`);
  check("Springen zu einem Zeitpunkt ohne Ruck", Math.abs(an.seekEnd - 3.5) < 1e-3 && an.seekMaxStep < 0.08, `Ziel erreicht (${an.seekEnd.toFixed(3)}), größter Schritt je Bild ${an.seekMaxStep.toFixed(3)} s`);
  check("Phase wiederholen bleibt in der Phase, ohne Sprung", an.loopInside && an.loopMaxStep < 0.08, `größter Schritt je Bild ${an.loopMaxStep.toFixed(3)} s`);
  check("Tempowechsel wird weich überblendet", an.speedSmooth > 0.25 && an.speedSmooth < 1, `Tempo nach 1 s: ${an.speedSmooth.toFixed(2)} (Ziel 0,25)`);

  /* Bedienung über die Oberfläche */
  await page.evaluate(() => window.__demo3d.setExercise("squat"));
  await page.waitForTimeout(400);
  const ui = {};
  await page.click("#exTabs button[data-id=deadlift]");
  await page.waitForTimeout(600);
  ui.tab = await page.evaluate(() => window.__demo3d.S.ex.info.id === "deadlift" && document.querySelectorAll("#phases .ph").length === 6);
  await page.click("#btnPlay");
  ui.play = await page.evaluate(() => window.__demo3d.anim.playing);
  await page.click("#btnPlay");
  ui.pause = await page.evaluate(() => !window.__demo3d.anim.playing);
  await page.click("#speed button[data-v='0.5']");
  ui.speed = await page.evaluate(() => window.__demo3d.anim.targetSpeed === 0.5 && document.querySelector("#speed button[data-v='0.5']").getAttribute("aria-pressed") === "true");
  await page.click("#phases .ph[data-i='2']");
  ui.loop = await page.evaluate(() => !!window.__demo3d.anim.loop && !document.getElementById("loopBar").hidden);
  await page.click("#loopStop");
  ui.loopStop = await page.evaluate(() => !window.__demo3d.anim.loop && document.getElementById("loopBar").hidden);
  await page.click("#btnRestart");
  await page.waitForTimeout(1500);
  ui.restart = await page.evaluate(() => window.__demo3d.anim.t < 0.6);
  await page.click(".switch:has(#musOn)");
  await page.waitForTimeout(800);
  ui.muscles = await page.evaluate(() => window.__demo3d.S.muscles && window.__demo3d.A.mus.U.uMOn.value > 0.9);
  await page.click("#faults button[data-id=round]");
  await page.waitForTimeout(800);
  ui.compare = await page.evaluate(() => { const D = window.__demo3d; const mk = [...document.querySelectorAll("#markers .mk")]; return D.S.compare && D.B && D.views.length === 2 && mk.length >= 1 && document.getElementById("stage").dataset.split !== ""; });
  await page.click(".switch:has(#cmpOn)");
  await page.waitForTimeout(300);
  ui.compareOff = await page.evaluate(() => !window.__demo3d.S.compare && window.__demo3d.views.length === 1);
  await page.click("#views button[data-v=seite]");
  await page.waitForTimeout(1300);
  ui.view = await page.evaluate(() => { const c = window.__demo3d.cam; return Math.abs(Math.abs(c.view.az) - 90) < 1e-6 && Math.abs(c.cam.position.x - c.ctl.target.x) / c.cam.position.distanceTo(c.ctl.target) > 0.95; });
  await page.mouse.move(400, 400); await page.mouse.down(); await page.mouse.move(520, 380, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(400);
  ui.orbit = await page.evaluate(() => window.__demo3d.cam.userMoved && !document.getElementById("camReset").hidden);
  await page.click("#camReset");
  await page.waitForTimeout(1300);
  ui.reset = await page.evaluate(() => !window.__demo3d.cam.userMoved && document.getElementById("camReset").hidden);
  await page.click("#figSeg button[data-v=athlete-bare]");
  await page.waitForFunction(() => window.__demo3d.S.figName === "athlete-bare" && !window.__demo3d.S.busy, null, { timeout: 120000 });
  ui.figure = await page.evaluate(() => window.__demo3d.A.fig.name === "athlete-bare");
  await page.click("#qSeg button[data-v=niedrig]");
  await page.waitForFunction(() => !window.__demo3d.S.busy && window.__demo3d.A.fig.built.subdiv === 0, null, { timeout: 120000 });
  ui.quality = await page.evaluate(() => window.__demo3d.S.tier === "niedrig");
  for (const [k, v] of Object.entries(ui)) check("Bedienung: " + { tab: "Übung wechseln", play: "Abspielen", pause: "Pausieren", speed: "Tempo 50 %", loop: "Phase wiederholen", loopStop: "Wiederholung beenden", restart: "Zurücksetzen", muscles: "Muskeln einfärben", compare: "Vergleich mit Fehlerbild und Markierung", compareOff: "Vergleich aus", view: "Ansicht Seite", orbit: "Kamera mit der Maus drehen", reset: "Ansicht zurücksetzen", figure: "Figur wechseln (barfuß)", quality: "Qualität Niedrig" }[k], v);
  const info = await page.evaluate(() => { const r = window.__demo3d.stage.renderer.info.render; return r.triangles; });
  check("Keine Fehler in der Konsole (Desktop)", log.errors.length === 0 && log.failed.length === 0, log.errors.concat(log.failed).slice(0, 5).join(" | ") || `${info} Dreiecke im letzten Bild (Stufe niedrig)`);
  await ctx.close();
}

/* ── 2. Smartphone hochkant, dunkles Design ── */
{
  const { page, ctx, log, loadMs } = await open("play=0&t=2.3", { w: 390, h: 844, mobile: true, dark: true });
  const m = await page.evaluate(() => {
    const D = window.__demo3d, de = document.documentElement;
    const small = [...document.querySelectorAll("button, .switch")].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 36).map((b) => b.textContent.trim().slice(0, 20));
    const st = document.getElementById("stage").getBoundingClientRect(), tr = document.querySelector(".transport").getBoundingClientRect();
    return { overflow: de.scrollWidth - de.clientWidth, small, stageH: Math.round(st.height), transportBottom: Math.round(tr.bottom), theme: D.stage.theme, tier: D.S.tier, tris: D.stage.renderer.info.render.triangles };
  });
  check("Smartphone: Laden", true, `${(loadMs / 1000).toFixed(1)} s, automatisch gewählte Stufe: ${m.tier}, ${m.tris} Dreiecke`);
  check("Smartphone: keine waagrechte Verschiebung der Seite", m.overflow <= 0, `Überstand ${m.overflow} px`);
  check("Smartphone: Bühne und Steuerung im ersten Bildschirm", m.stageH >= 300 && m.transportBottom <= 844, `Bühne ${m.stageH} px hoch, Steuerleiste endet bei ${m.transportBottom} px`);
  check("Smartphone: Tippflächen mindestens 36 px hoch", m.small.length === 0, m.small.join(", "));
  check("Dunkles Design folgt dem System", m.theme === "dark", m.theme);
  // Kamera im Hochformat: Bewegungsraum im Bild
  const w = await page.evaluate(async () => {
    const D3 = window.__demo3d, A = D3.A, rig = A.fig.rig, { Vector3 } = await import("three");
    let worst = 0;
    for (const id of ["squat", "deadlift", "pushup", "curl", "lunge"]) {
      await D3.setExercise(id); await D3.frames(2);
      const ex = D3.S.ex; D3.setView("schraeg", true); D3.cam.update(0); D3.cam.cam.updateMatrixWorld(true);
      for (let i = 0; i < 16; i++) { A.pose(ex, (i / 16) * ex.info.duration, 0, null); A.fig.root.updateMatrixWorld(true); for (const k of Object.keys(rig.b)) if (rig.b[k]) { const p = rig.pos(k, new Vector3()).project(D3.cam.cam); worst = Math.max(worst, Math.abs(p.x), Math.abs(p.y)); } }
    }
    return +worst.toFixed(3);
  });
  check("Smartphone: alle Übungen vollständig im Bild", w <= 1, `äußerster Punkt bei ${w}`);
  // Vergleich im Hochformat
  await page.evaluate(() => window.__demo3d.setCompare(true, null));
  await page.waitForTimeout(500);
  const split = await page.evaluate(() => document.getElementById("stage").dataset.split);
  check("Smartphone: Vergleich teilt die Bühne", split === "x" || split === "y", "Aufteilung " + (split === "y" ? "übereinander" : "nebeneinander"));
  check("Keine Fehler in der Konsole (Smartphone)", log.errors.length === 0 && log.failed.length === 0, log.errors.concat(log.failed).slice(0, 5).join(" | "));
  await ctx.close();
}

/* ── 3. Querformat Smartphone ── */
{
  const { page, ctx, log } = await open("play=0", { w: 844, h: 390, mobile: true });
  const r = await page.evaluate(() => { const de = document.documentElement, st = document.getElementById("stage").getBoundingClientRect(); return { overflow: de.scrollWidth - de.clientWidth, stageH: Math.round(st.height), stageW: Math.round(st.width) }; });
  check("Smartphone quer: Bühne neben der Leiste, kein Überstand", r.overflow <= 0 && r.stageH > 200, `Bühne ${r.stageW} × ${r.stageH} px`);
  check("Keine Fehler in der Konsole (quer)", log.errors.length === 0 && log.failed.length === 0, log.errors.concat(log.failed).slice(0, 5).join(" | "));
  await ctx.close();
}

if (ARTIFACT) check("Artefakt-Fassung: three.js nur vom CDN, Figuren als glTF-JSON", bundleHits.length === 0, bundleHits.length ? bundleHits[0] : "kein Abruf von vendor/three/ oder .glb");
await browser.close();
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length} von ${results.length} Prüfungen bestanden.`);
process.exit(bad.length ? 1 : 0);
