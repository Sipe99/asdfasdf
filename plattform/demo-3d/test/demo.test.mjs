// Automatische Prüfung der 3D-Übungsdemo (Chromium ohne GPU, SwiftShader).
// Aufruf:  (im Ordner demo-3d einen Webserver starten, z. B. python3 -m http.server 8765)
//          node test/demo.test.mjs            – PORT=… für anderen Port, ONLY=1,4 nur diese Abschnitte
//          (1 Desktop, 2 Smartphone, 3 Querformat, 4 Kleidung, Haut und Kollisionen)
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
const info = (name, text) => console.log("INFO    " + name + "  – " + text);
const ONLY = (process.env.ONLY || "").split(",").filter(Boolean), run = (k) => !ONLY.length || ONLY.includes(k);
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
if (run("1")) {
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

  /* Hände: Hautkontakt an Stange, Hantel, Boden und Hüfte (Hautpunkte der gezeichneten Figur) */
  const hands = await page.evaluate(async () => {
    const { byId } = await import("./src/exercises/index.js");
    const { gripAt } = await import("./src/exercises/deadlift.js");
    const { Surface } = await import("./src/hand.js");
    const { Vector3 } = await import("three");
    const A = window.__demo3d.A, v = new Vector3(), mm = (x) => +(x * 1000).toFixed(1);
    // Hautpunkte der Hände (Gewicht auf Hand/Fingern ≥ 0,5) mit Glied: H Handfläche, F0…F4 Endglieder, P übrige Fingerglieder
    const handPts = () => {
      const out = [];
      for (const m of A.fig.meshes) {
        const pos = m.geometry.attributes.position, SI = m.geometry.attributes.skinIndex, SW = m.geometry.attributes.skinWeight, bones = m.skeleton.bones;
        for (let q = 0; q < pos.count; q++) {
          let hw = 0, bw = 0, bn = "";
          for (let c = 0; c < 4; c++) { const w = SW.getComponent(q, c), n = bones[SI.getComponent(q, c)].name; if (/Hand|Finger/.test(n)) hw += w; if (w > bw) { bw = w; bn = n; } }
          if (hw < 0.5) continue;
          const side = /[ _]L[ _]/.test(bn) ? "L" : "R", f = bn.match(/Finger(\d)2$/);
          out.push({ p: m.getVertexPosition(q, new Vector3()).applyMatrix4(m.matrixWorld), side, seg: f ? "F" + f[1] : /Hand$/.test(bn) ? "H" : "P" });
        }
      }
      return out;
    };
    const res = {};
    // Griffe: Eindringen (min. Abstand Haut–Griff), Luft an den Endgliedern je Finger
    for (const [id, times, r, half] of [["deadlift", [0.3, 1.5, 2.6, 4.0], 0.014, 0.6], ["curl", [0.2, 1.0, 1.9, 3.0], 0.016, 0.065]]) {
      let pen = 9; const tip = {};
      for (const t of times) {
        const out = A.pose(byId(id), t, 0, null);
        const H = out.equip.barbell ? [{ c: out.equip.barbell.pos, a: out.equip.barbell.axis }] : out.equip.dumbbells.map((d) => ({ c: d.pos, a: d.axis }));
        const near = {};                               // je Hand und Endglied: kleinster Abstand zum Griff zu diesem Zeitpunkt
        for (const h of handPts()) {
          let best = 9;
          for (const g of H) { const d = h.p.clone().sub(g.c), s = d.dot(g.a); if (Math.abs(s) <= half) best = Math.min(best, Math.sqrt(Math.max(0, d.lengthSq() - s * s)) - r); }
          if (best > 1) continue;
          pen = Math.min(pen, best);
          if (h.seg[0] === "F") near[h.side + h.seg] = Math.min(near[h.side + h.seg] ?? 9, best);
        }
        // je Finger die größte Lücke über beide Hände und alle Zeitpunkte
        for (const [k, x] of Object.entries(near)) tip[k.slice(1)] = Math.max(tip[k.slice(1)] ?? -9, x);
      }
      res[id] = { pen: mm(pen), tips: Object.fromEntries(Object.entries(tip).sort().map(([k, x]) => [k, mm(x)])) };
    }
    // Kreuzheben: Lösen und Neugreifen beim Ablegen, ohne in die Stange einzudringen
    {
      const ex = byId("deadlift");
      ex.pose(A.P, 1.5, 0, null); const closed = A.P.out.hand.L.f[0][0];
      ex.pose(A.P, 5.12, 0, null); const open = A.P.out.hand.L.f[0][0];
      let pen = 9;
      for (let i = 0; i <= 12; i++) {
        const t = 4.7 + (i / 12) * 0.899, out = A.pose(ex, t, 0, null), g = out.equip.barbell;
        for (const h of handPts()) { const d = h.p.clone().sub(g.pos), s = d.dot(g.axis); if (Math.abs(s) < 0.6) pen = Math.min(pen, Math.sqrt(Math.max(0, d.lengthSq() - s * s)) - 0.014); }
      }
      res.regrip = { closed: +closed.toFixed(1), open: +open.toFixed(1), c: [gripAt(1.5), gripAt(5.12), gripAt(5.5999)].map((x) => +x.toFixed(2)), pen: mm(pen) };
    }
    // Liegestütz: Fingerendglieder und Handfläche am Boden
    {
      const lo = {};                                   // je Glied: [tiefster Punkt überhaupt, höchster der (je Hand und Zeitpunkt) tiefsten Punkte]
      for (const t of [0.4, 2.0]) {
        A.pose(byId("pushup"), t, 0, null);
        const per = {};
        for (const h of handPts()) if (h.seg !== "P") per[h.side + h.seg] = Math.min(per[h.side + h.seg] ?? 9, h.p.y);
        for (const [k, y] of Object.entries(per)) { const f = k.slice(1); lo[f] = lo[f] || [9, -9]; lo[f][0] = Math.min(lo[f][0], y); lo[f][1] = Math.max(lo[f][1], y); }
      }
      res.pushup = Object.fromEntries(Object.entries(lo).sort().map(([k, [a, b]]) => [k, [mm(a), mm(b)]]));
    }
    // Ausfallschritt: Handfläche liegt an der Hüfte (Abstand zur Körperfläche), über den ganzen Ablauf
    {
      const palm = [9, -9], fing = [9, -9];
      for (const t of [0.5, 2.0, 3.0, 4.4, 6.0, 7.2]) {
        A.pose(byId("lunge"), t, 0, null);
        const hp = handPts(), hL = A.P.rig.pos("handL"), hR = A.P.rig.pos("handR"), tri = [];
        for (const m of A.fig.meshes) {
          const g = m.geometry, n = g.attributes.position.count, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, bones = m.skeleton.bones;
          const arm = bones.map((b) => /(Clavicle|UpperArm|Forearm|Hand|Finger)/.test(b.name)), P = new Float32Array(n * 3), ok = new Uint8Array(n);
          for (let q = 0; q < n; q++) {
            let wa = 0; for (let c = 0; c < 4; c++) if (arm[SI.getComponent(q, c)]) wa += SW.getComponent(q, c);
            if (wa > 0.1) continue;
            m.getVertexPosition(q, v).applyMatrix4(m.matrixWorld);
            if (v.distanceTo(hL) > 0.25 && v.distanceTo(hR) > 0.25) continue;
            P[q * 3] = v.x; P[q * 3 + 1] = v.y; P[q * 3 + 2] = v.z; ok[q] = 1;
          }
          const I = g.index.array;
          for (let k = 0; k < I.length; k += 3) if (ok[I[k]] && ok[I[k + 1]] && ok[I[k + 2]]) for (const j of [I[k], I[k + 1], I[k + 2]]) tri.push(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]);
        }
        const S = new Surface(Float32Array.from(tri));
        const per = { L: 9, R: 9 };
        for (const h of hp) {
          const d = S.dist(h.p.x, h.p.y, h.p.z);
          if (d == null) continue;
          if (h.seg === "H") per[h.side] = Math.min(per[h.side], d);
          if (h.seg[0] === "F" || h.seg === "P") fing[0] = Math.min(fing[0], d);
        }
        palm[0] = Math.min(palm[0], per.L, per.R); palm[1] = Math.max(palm[1], per.L, per.R);
      }
      res.lunge = { palm: palm.map(mm), fingerMin: mm(fing[0]) };
    }
    return res;
  });
  for (const id of ["deadlift", "curl"]) {
    const r = hands[id], tips = Object.values(r.tips);
    check(`Hände: Griff ${id === "deadlift" ? "Langhantel" : "Kurzhantel"} – Haut liegt an, ohne einzudringen`,
      r.pen > -1.5 && tips.length === 5 && tips.every((x) => x <= 4.5),
      `Eindringen höchstens ${(-Math.min(0, r.pen)).toFixed(1)} mm, Luft an den Fingerkuppen (Daumen F0 … kleiner Finger F4, schlechtester Zeitpunkt): ${Object.entries(r.tips).map(([k, x]) => k + " " + x).join(", ")} mm`);
  }
  check("Hände: Kreuzheben – Griff löst sich beim Ablegen und schließt wieder", hands.regrip.closed - hands.regrip.open > 15 && hands.regrip.c[0] === 1 && hands.regrip.c[2] > 0.99 && hands.regrip.pen > -1.5,
    `Zeigefinger-Grundgelenk ${hands.regrip.closed}° → ${hands.regrip.open}°, Schließgrad ${hands.regrip.c.join(" / ")}, Eindringen höchstens ${(-Math.min(0, hands.regrip.pen)).toFixed(1)} mm`);
  {
    const r = hands.pushup, tips = ["F0", "F1", "F2", "F3", "F4"].map((k) => r[k]);
    check("Hände: Liegestütz – Finger und Daumen liegen auf dem Boden", tips.every((x) => x && x[0] > -1.5 && x[1] < 4) && r.H[0] > -1.5,
      `Fingerkuppen ${tips.map((x) => x[0] + "…" + x[1]).join(", ")} mm über dem Boden, Handfläche tiefster Punkt ${r.H[0]} mm`);
  }
  check("Hände: Ausfallschritt – Hand liegt an der Hüfte", hands.lunge.palm[0] > -2 && hands.lunge.palm[1] < 4 && hands.lunge.fingerMin > -5,
    `Handfläche ${hands.lunge.palm[0]}…${hands.lunge.palm[1]} mm von der Körperfläche, Finger höchstens ${(-Math.min(0, hands.lunge.fingerMin)).toFixed(1)} mm eingedrückt`);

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
  await page.click("#figSeg button[data-v=athlete]");
  await page.waitForFunction(() => window.__demo3d.S.figName === "athlete" && !window.__demo3d.S.busy, null, { timeout: 120000 });
  // Figur mit fest modellierter Kleidung: Kleiderwahl gesperrt, Knopf zurück zur Stoffsimulation sichtbar
  ui.figure = await page.evaluate(() => {
    const D = window.__demo3d;
    return D.A.fig.name === "athlete" && !(D.A.phys && D.A.phys.cloth) && !document.getElementById("clothSwitchRow").hidden &&
      [...document.querySelectorAll("#topSeg button, #bottomSeg button, #shoeSeg button")].every((b) => b.disabled);
  });
  await page.click("#qSeg button[data-v=niedrig]");
  await page.waitForFunction(() => !window.__demo3d.S.busy && window.__demo3d.A.fig.built.subdiv === 0, null, { timeout: 120000 });
  ui.quality = await page.evaluate(() => window.__demo3d.S.tier === "niedrig");
  await page.click("#clothSwitch");
  await page.waitForFunction(() => window.__demo3d.S.figName === "athlete-bare" && !window.__demo3d.S.busy, null, { timeout: 120000 });
  await page.evaluate(() => window.__demo3d.frames(3));
  ui.clothBack = await page.evaluate(() => {
    const D = window.__demo3d, c = D.A.phys && D.A.phys.cloth;
    return !!c && c.sims.length === 2 && document.getElementById("clothSwitchRow").hidden && [...document.querySelectorAll("#topSeg button")].every((b) => !b.disabled);
  });
  for (const [k, v] of Object.entries(ui)) check("Bedienung: " + { tab: "Übung wechseln", play: "Abspielen", pause: "Pausieren", speed: "Tempo 50 %", loop: "Phase wiederholen", loopStop: "Wiederholung beenden", restart: "Zurücksetzen", muscles: "Muskeln einfärben", compare: "Vergleich mit Fehlerbild und Markierung", compareOff: "Vergleich aus", view: "Ansicht Seite", orbit: "Kamera mit der Maus drehen", reset: "Ansicht zurücksetzen", figure: "Figur mit fester Kleidung (Kleiderwahl gesperrt)", quality: "Qualität Niedrig", clothBack: "Zurück zur Figur mit Stoffsimulation" }[k], v);
  const info = await page.evaluate(() => { const r = window.__demo3d.stage.renderer.info.render; return r.triangles; });
  check("Keine Fehler in der Konsole (Desktop)", log.errors.length === 0 && log.failed.length === 0, log.errors.concat(log.failed).slice(0, 5).join(" | ") || `${info} Dreiecke im letzten Bild (Stufe niedrig)`);
  await ctx.close();
}

/* ── 2. Smartphone hochkant, dunkles Design ── */
if (run("2")) {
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
if (run("3")) {
  const { page, ctx, log } = await open("play=0", { w: 844, h: 390, mobile: true });
  const r = await page.evaluate(() => { const de = document.documentElement, st = document.getElementById("stage").getBoundingClientRect(); return { overflow: de.scrollWidth - de.clientWidth, stageH: Math.round(st.height), stageW: Math.round(st.width) }; });
  check("Smartphone quer: Bühne neben der Leiste, kein Überstand", r.overflow <= 0 && r.stageH > 200, `Bühne ${r.stageW} × ${r.stageH} px`);
  check("Keine Fehler in der Konsole (quer)", log.errors.length === 0 && log.failed.length === 0, log.errors.concat(log.failed).slice(0, 5).join(" | "));
  await ctx.close();
}

/* ── 4. Kleidung, elastische Haut und Kollisionsprüfung (Figur „Stoffsimulation“, Stufe hoch) ── */
if (run("4")) {
  const { page, ctx, log } = await open("q=hoch&play=0");
  const state = () => page.evaluate(() => {
    const D = window.__demo3d, c = D.A.phys && D.A.phys.cloth, U = D.A.mus.U;
    const seg = (id) => { const b = document.querySelector(`#${id} button[aria-pressed="true"]`); return b ? b.dataset.v : "-"; };
    return {
      fig: D.A.fig.name,
      sims: c ? c.sims.map((s) => s.spec.def.id).sort().join("+") : "-",
      shown: !!c && c.sims.every((s) => s.mesh.parent && s.mesh.visible),
      shoes: !!(c && c.shoes && c.shoes.parent && c.shoes.visible),
      hide: U.uShoeHide ? U.uShoeHide.value : -1,
      seg: [seg("topSeg"), seg("bottomSeg"), seg("shoeSeg")].join("/"),
      enabled: [...document.querySelectorAll("#topSeg button, #bottomSeg button, #shoeSeg button")].every((b) => !b.disabled),
    };
  });

  /* 4a. Kleidung über die Bedienung wechseln */
  const s0 = await state();
  check("Kleidung: Start mit Sportshirt, Trainingshose und Sportschuhen", s0.fig === "athlete-bare" && s0.sims === "pants+shirt" && s0.shown && s0.shoes && s0.hide === 1 && s0.seg === "shirt/pants/on" && s0.enabled,
    `Figur „Stoffsimulation“, simuliert: ${s0.sims}, Schuhe ${s0.shoes ? "an" : "aus"}, Auswahl ${s0.seg}`);
  const steps = [["topSeg", "none", "pants", "Oberteil aus"], ["topSeg", "tank", "pants+tank", "Tanktop"], ["bottomSeg", "shorts", "shorts+tank", "Shorts"],
    ["bottomSeg", "none", "tank", "Hose aus"], ["topSeg", "none", "", "Oberteil aus"], ["shoeSeg", "off", "", "Schuhe aus"]];
  const seen = [];
  for (const [seg, v, want, name] of steps) {
    await page.click(`#${seg} button[data-v=${v}]`);
    await page.evaluate(() => window.__demo3d.frames(2));
    const s = await state(), i = { topSeg: 0, bottomSeg: 1, shoeSeg: 2 }[seg];
    seen.push({ name, ok: s.sims === want && s.seg.split("/")[i] === v && s.shown && (seg !== "shoeSeg" || (!s.shoes && s.hide === 0)), got: s.sims || "nichts" });
  }
  check("Kleidung einzeln an- und ausziehen (sofort wirksam)", seen.every((x) => x.ok), seen.map((x) => `${x.name} → ${x.got}`).join("; ") + "; Schuhe aus → Fußhaut sichtbar");
  // Ausgezogen: Ist die Körperoberfläche vollständig? (Hautnetz geschlossen, alle Dreiecke gezeichnet, nichts verdeckt)
  const naked = await page.evaluate(() => {
    const D = window.__demo3d, B = D.A.phys.body, T = B.tri, X = B.rest, m = new Map();
    for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], b = T[t + (k + 1) % 3], key = Math.min(a, b) * 4194304 + Math.max(a, b); m.set(key, (m.get(key) || 0) + 1); }
    const adj = new Map();
    for (const [key, c] of m) {
      if (c !== 1) continue;
      const a = Math.floor(key / 4194304), b = key % 4194304;
      for (const [p, q] of [[a, b], [b, a]]) { if (!adj.has(p)) adj.set(p, []); adj.get(p).push(q); }
    }
    const done = new Set(), loops = [];
    for (const v of adj.keys()) {
      if (done.has(v)) continue;
      const st = [v], comp = []; done.add(v);
      while (st.length) { const x = st.pop(); comp.push(x); for (const y of adj.get(x)) if (!done.has(y)) { done.add(y); st.push(y); } }
      loops.push({ n: comp.length, y: comp.reduce((a, x) => a + X[x * 3 + 1], 0) / comp.length });
    }
    const g = B.mesh.geometry;
    return {
      loops, tris: T.length / 3, drawn: (g.index ? g.index.count : g.attributes.position.count) / 3,
      visible: D.A.fig.meshes.every((mm) => mm.visible && mm.material.visible !== false && !mm.material.alphaTest && mm.geometry.drawRange.start === 0 && mm.geometry.drawRange.count === Infinity),
      hide: D.A.mus.U.uShoeHide.value, cloth: D.A.phys.cloth.sims.length, shoes: !!D.A.phys.cloth.shoes,
    };
  });
  check("Ausgezogen: Körper vollständig, keine fehlende Hautfläche", naked.visible && naked.hide === 0 && naked.cloth === 0 && !naked.shoes && naked.tris === naked.drawn && naked.loops.length === 1 && naked.loops[0].y > 1.3,
    `Hautnetz ${naked.tris} Dreiecke, alle gezeichnet; geschlossen bis auf den Halsansatz (Übergang zum Kopf, ${naked.loops.map((l) => l.n).join("/")} Randkanten) – unter der Kleidung ist nichts ausgeschnitten`);
  for (const [seg, v] of [["topSeg", "shirt"], ["bottomSeg", "pants"], ["shoeSeg", "on"]]) await page.click(`#${seg} button[data-v=${v}]`);
  await page.evaluate(() => window.__demo3d.frames(2));
  const s1 = await state();
  check("Kleidung wieder anziehen", s1.sims === "pants+shirt" && s1.shoes && s1.hide === 1 && s1.seg === "shirt/pants/on", `${s1.sims}, Schuhe ${s1.shoes ? "an" : "aus"}`);

  /* 4b. Stoff: Schwerkraft, Bewegung, Falten; Haut: Nachgeben, Nachschwingen, Skelett unverändert */
  const ph = await page.evaluate(async () => {
    const D = window.__demo3d, A = D.A, out = {};
    const { Vector3 } = await import("three");
    // Pose t der Übung, Physik dort neu starten: Stoff fällt mit der Schwerkraft in seine Lage
    const at = async (ex, t) => { if (D.S.ex.info.id !== ex) { await D.setExercise(ex); await D.frames(2); } D.seek(t); D.setPhys({}); D.advance(0); };
    // Abstand Oberteil ↔ Haut an Bauch und Rücken (Punkte, die in Ruhe vorn bzw. hinten am Rumpf liegen)
    const gaps = () => {
      const c = A.phys.cloth, B = A.phys.body, S = c.skin, NR = B.nrm, RN = B.restN, s = c.sims.find((q) => q.spec.def.slot === "top"), sp = s.spec;
      const g = { front: [], back: [] };
      for (let i = 0; i < s.n; i++) {
        const ry = sp.rest[i * 3 + 1];
        if (sp.region[i] !== 1 || s.eqc[i] || ry < 1.0 || ry > 1.3) continue;
        const a = sp.near[i] * 3, side = RN[a + 2] > 0.7 ? "front" : RN[a + 2] < -0.7 ? "back" : null;
        if (!side) continue;
        const k = s.near[i] * 3, o = i * 3;
        g[side].push((s.x[o] - S[k]) * NR[k] + (s.x[o + 1] - S[k + 1]) * NR[k + 1] + (s.x[o + 2] - S[k + 2]) * NR[k + 2]);
      }
      const avg = (L) => L.reduce((p, q) => p + q, 0) / Math.max(1, L.length);
      return { front: avg(g.front), back: avg(g.back) };
    };
    await at("squat", 0); out.stand = gaps();
    await at("pushup", 0); out.plank = gaps();
    // Bewegung: Kreuzheben 1,2 s mit der Animation gerechnet ↔ dieselbe Pose frisch eingeschwungen
    const snap = () => A.phys.cloth.sims.map((s) => Float32Array.from(s.x));
    await at("deadlift", 0);
    const x0 = snap();
    for (let k = 0; k < 36; k++) D.advance(1 / 30);
    const xd = snap();
    D.setPhys({}); D.advance(0);
    const xs = snap();
    let moved = 0, lag = 0, lagSum = 0, n = 0;
    xd.forEach((X, j) => {
      for (let i = 0; i < X.length; i += 3) {
        moved += Math.hypot(X[i] - x0[j][i], X[i + 1] - x0[j][i + 1], X[i + 2] - x0[j][i + 2]);
        const d = Math.hypot(X[i] - xs[j][i], X[i + 1] - xs[j][i + 1], X[i + 2] - xs[j][i + 2]);
        lag = Math.max(lag, d); lagSum += d; n++;
      }
    });
    out.motion = { moved: moved / n, lag, lagMean: lagSum / n };
    // Falten: Anteil der Stoffkanten, über die der Stoff deutlich geknickt ist (tiefe Kniebeuge, mit Bewegung)
    await at("squat", 0);
    for (let k = 0; k < 69; k++) D.advance(1 / 30);
    out.fold = {};
    for (const s of A.phys.cloth.sims) {
      const Bd = s.spec.bends, BL = s.spec.bendLen, X = s.x;
      let f = 0;
      for (let k = 0; k < BL.length; k++) { const a = Bd[k * 2] * 3, b = Bd[k * 2 + 1] * 3; if (Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]) < 0.8 * BL[k]) f++; }
      out.fold[s.spec.def.name] = (100 * f) / BL.length;
    }
    // Nachschwingen der Weichteile im Ausfallschritt (schnelle Bewegung)
    await at("lunge", 0);
    let jig = 0;
    for (let k = 0; k < 120; k++) { D.advance(1 / 30); for (const J of A.phys.soft.jig) jig = Math.max(jig, Math.hypot(J.d[0], J.d[1], J.d[2])); }
    out.jig = jig;
    out.softOn = A.mus.U.uSoftOn.value;
    // Skelett: mit und ohne elastische Haut identisch (die Haut wirkt nicht auf die Knochen zurück)
    await at("deadlift", 2.0);
    const keys = Object.keys(A.fig.rig.b).filter((k) => A.fig.rig.b[k]);
    const bones = () => { A.fig.root.updateMatrixWorld(true); return keys.map((k) => A.fig.rig.pos(k, new Vector3())); };
    const b1 = bones(), depth1 = A.phys.soft.stats.maxDepth;
    D.setPhys({ skin: false }); D.advance(0);
    const b2 = bones(), off2 = A.phys.soft.u.reduce((p, q) => Math.max(p, Math.abs(q)), 0);
    D.setPhys({ skin: true }); D.advance(0);
    out.skel = { diff: Math.max(...b1.map((p, i) => p.distanceTo(b2[i]))), n: keys.length, depth1, off2 };
    return out;
  });
  const mm = (x, d = 1) => (x * 1000).toFixed(d);
  check("Schwerkraft: Shirt hängt im Liegestütz vom Bauch weg und liegt auf dem Rücken", ph.plank.front - ph.plank.back > 0.005 && ph.plank.front > ph.stand.front + 0.003,
    `Abstand Shirt–Haut: Liegestütz Bauch ${mm(ph.plank.front)} mm, Rücken ${mm(ph.plank.back)} mm; stehend Bauch ${mm(ph.stand.front)} mm, Rücken ${mm(ph.stand.back)} mm`);
  check("Stoff bewegt sich mit der Animation und hat Trägheit", ph.motion.moved > 0.05 && ph.motion.lagMean > 0.0005 && ph.motion.lag > 0.003,
    `Kreuzheben 0 → 1,2 s: Stoff im Mittel ${mm(ph.motion.moved, 0)} mm mitbewegt; gegenüber derselben Pose ohne Vorgeschichte im Mittel ${mm(ph.motion.lagMean)} mm, höchstens ${mm(ph.motion.lag)} mm anders (Nachschwingen)`);
  info("Falten (tiefe Kniebeuge)", Object.entries(ph.fold).map(([k, v]) => `${k} ${v.toFixed(1)} % der Stoffkanten deutlich geknickt`).join(", "));
  check("Haut: Nachschwingen der Weichteile bei schneller Bewegung (begrenzt)", ph.jig > 0.0003 && ph.jig <= 0.0061 && ph.softOn === 1, `Ausfallschritt: größte Auslenkung ${mm(ph.jig)} mm (Grenze 6 mm)`);
  check("Skelett bleibt stabil: Knochen mit und ohne elastische Haut identisch", ph.skel.diff < 1e-6 && ph.skel.depth1 > 0 && ph.skel.off2 === 0,
    `${ph.skel.n} Gelenke, größte Abweichung ${(ph.skel.diff * 1000).toFixed(4)} mm; Delle mit Haut ${mm(ph.skel.depth1)} mm, ohne Haut keine Verschiebung`);

  /* 4c. Alle Übungen in beiden Kleidungen: keine Kollisionsfehler, Stange am Oberschenkel, sichtbare Haut durch den Stoff */
  const sweep = await page.evaluate(async () => {
    const D = window.__demo3d, A = D.A, CELL = 0.02, res = {};
    function rayTri(ox, oy, oz, dx, dy, dz, X, a, b, c) {
      const e1x = X[b] - X[a], e1y = X[b + 1] - X[a + 1], e1z = X[b + 2] - X[a + 2], e2x = X[c] - X[a], e2y = X[c + 1] - X[a + 1], e2z = X[c + 2] - X[a + 2];
      const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-14) return null;
      const inv = 1 / det, tx = ox - X[a], ty = oy - X[a + 1], tz = oz - X[a + 2], u = (tx * px + ty * py + tz * pz) * inv;
      if (u < 0 || u > 1) return null;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * inv;
      if (v < 0 || u + v > 1) return null;
      return (e2x * qx + e2y * qy + e2z * qz) * inv;
    }
    function grid(X, T) {
      const map = new Map(), nt = T.length / 3;
      for (let t = 0; t < nt; t++) {
        let x0 = 9, y0 = 9, z0 = 9, x1 = -9, y1 = -9, z1 = -9;
        for (let j = 0; j < 3; j++) { const v = T[t * 3 + j] * 3; x0 = Math.min(x0, X[v]); y0 = Math.min(y0, X[v + 1]); z0 = Math.min(z0, X[v + 2]); x1 = Math.max(x1, X[v]); y1 = Math.max(y1, X[v + 1]); z1 = Math.max(z1, X[v + 2]); }
        for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) for (let l = Math.floor(z0 / CELL); l <= Math.floor(z1 / CELL); l++) {
          const k = i + "," + j + "," + l; let a = map.get(k); if (!a) map.set(k, (a = [])); a.push(t);
        }
      }
      return { map, X, T, seen: new Uint32Array(nt), st: 0 };
    }
    // nächster Treffer entlang des Strahls in [t0, t1]; keep(t): Dreieck zählt
    function cast(G, px, py, pz, nx, ny, nz, t0, t1, keep) {
      const X = G.X, T = G.T;
      G.st++;
      let best = null;
      for (let tt = t0; tt <= t1 + 1e-9; tt += 0.01) {
        const list = G.map.get(Math.floor((px + tt * nx) / CELL) + "," + Math.floor((py + tt * ny) / CELL) + "," + Math.floor((pz + tt * nz) / CELL));
        if (!list) continue;
        for (const t of list) {
          if (G.seen[t] === G.st) continue; G.seen[t] = G.st;
          if (keep && !keep(t)) continue;
          const h = rayTri(px, py, pz, nx, ny, nz, X, T[t * 3] * 3, T[t * 3 + 1] * 3, T[t * 3 + 2] * 3);
          if (h != null && h >= t0 && h <= t1 && (best == null || Math.abs(h) < Math.abs(best))) best = h;
        }
      }
      return best;
    }
    const rig = A.fig.rig, v3 = { x: 0, y: 0, z: 0 };
    const joint = (name) => { const p = rig.pos(name); return [p.x, p.y, p.z]; };
    // Hautpunkte, vor denen kein Stoff liegt, obwohl der eigene Stoff dahinter (bis 2 cm) liegt: Haut sticht durch.
    // Verdeckt (anderes Körperteil oder Gerät auf dem Normalenstrahl davor) zählt nicht. Zonen: Achsel, Schritt, Stange.
    function pokes(out) {
      const c = A.phys.cloth, B = A.phys.body, S = c.skin, NR = B.nrm, RB = B.rest, cols = A.phys.cols.list.filter((q) => q.kind !== "plane");
      const Gs = c.sims.map((s) => ({ s, G: grid(s.x, s.spec.tri) }));
      let BG = null;
      const sh = [joint("armL"), joint("armR")], hip = [joint("thighL"), joint("thighR")];
      const dist = (L, x, y, z) => Math.min(...L.map((j) => Math.hypot(j[0] - x, j[1] - y, j[2] - z)));
      for (const { s, G } of Gs) {
        const RC = s.spec.rest;
        for (const u of s.spec.cover) {
          const o = u * 3, px = S[o], py = S[o + 1], pz = S[o + 2], nx = NR[o], ny = NR[o + 1], nz = NR[o + 2];
          const own = (t) => { for (let j = 0; j < 3; j++) { const v = s.spec.tri[t * 3 + j] * 3; if ((RC[v] - RB[o]) ** 2 + (RC[v + 1] - RB[o + 1]) ** 2 + (RC[v + 2] - RB[o + 2]) ** 2 > 0.045 * 0.045) return false; } return true; };
          const back = cast(G, px, py, pz, nx, ny, nz, -0.02, -0.0005, own);
          if (back == null) continue;
          if (Gs.some((H) => cast(H.G, px, py, pz, nx, ny, nz, -0.0005, 0.04, null) != null)) continue;
          // verdeckt durch ein Gerät?
          let hid = false;
          for (const C of cols) { C.at(1); for (let t = 0.0005; t <= 0.04 && !hid; t += 0.001) if (C.sdf(px + nx * t, py + ny * t, pz + nz * t, 0) < 0) hid = true; }
          // … oder durch ein anderes Körperteil?
          if (!hid) {
            BG = BG || grid(S, B.tri);
            hid = cast(BG, px, py, pz, nx, ny, nz, 0.001, 0.04, (t) => B.tri[t * 3] !== u && B.tri[t * 3 + 1] !== u && B.tri[t * 3 + 2] !== u) != null;
          }
          if (hid) continue;
          const r = B.region[u], d = -back;
          let near = 9;
          for (const C of cols) near = Math.min(near, C.sdf(px, py, pz, 0));
          // Falten, in denen Stoff zwischen zwei Körperteilen eingeklemmt ist: Achsel (Rumpf/Oberarm nahe der Schulter),
          // Hüftbeuge und Schritt (Becken/Oberschenkel nahe der Hüfte, Haut zeigt nach unten)
          const dh = dist(hip, px, py, pz);
          const zone = (r === 1 || r === 3 || r === 4) && dist(sh, px, py, pz) < 0.14 ? "Achsel"
            : (r === 2 && dh < 0.14) || ((r === 2 || r === 9 || r === 10) && dh < 0.2 && ny < -0.5) ? "Hüftbeuge/Schritt" : near < 0.04 ? "Stange" : "frei";
          const z = out[zone] || (out[zone] = { d: 0, n: 0, at: "" });
          z.n++;
          if (d > z.d) {
            const RN = ["Kopf", "Rumpf", "Becken", "Oberarm links", "Oberarm rechts", "Unterarm links", "Unterarm rechts", "Hand links", "Hand rechts", "Oberschenkel links", "Oberschenkel rechts", "Schienbein links", "Schienbein rechts", "Fuß links", "Fuß rechts"];
            z.d = d; z.at = `${s.spec.def.name} über ${RN[r]}, ${D.S.ex.info.name} ${D.anim.t.toFixed(2)} s, Schulter ${(dist(sh, px, py, pz) * 100).toFixed(0)} cm, Hüfte ${(dist(hip, px, py, pz) * 100).toFixed(0)} cm, Gerät ${(near * 100).toFixed(0)} cm, Normale ${[nx, ny, nz].map((q) => q.toFixed(2)).join("/")}`;
          }
        }
      }
    }
    const OUTFITS = [["Sportshirt + Trainingshose", { top: "shirt", bottom: "pants", shoes: "on" }], ["Tanktop + Shorts", { top: "tank", bottom: "shorts", shoes: "on" }]];
    for (const [oname, o] of OUTFITS) {
      // Kleidung wie über die Bedienung setzen
      for (const [id, v] of [["topSeg", o.top], ["bottomSeg", o.bottom]]) document.querySelector(`#${id} button[data-v=${v}]`).click();
      await D.frames(2);
      for (const ex of ["squat", "deadlift", "lunge", "pushup", "curl"]) {
        await D.setExercise(ex); await D.frames(2);
        D.seek(0); D.setPhys({}); D.advance(0);
        const dur = D.S.ex.info.duration, N = Math.round(dur * 30);
        const r = { level: 0, worst: null, ms: 0, msMax: 0, poke: {}, bar: null };
        const bar = { skin: 0, skinCov: 0, eqc: 0, equipCls: 0, clothEquipCls: 0, back: 0 };
        for (let k = 0; k < N; k++) {
          D.advance(1 / 30);
          const P = A.phys, M = P.monitor.result, t = D.anim.t;
          r.ms += P.stats.clothMs; r.msMax = Math.max(r.msMax, P.stats.clothMs);
          if (M.level > r.level) { r.level = M.level; r.worst = M.worst ? `${M.worst.kind} ${M.worst.a}/${M.worst.b} ${(M.worst.depth * 1000).toFixed(1)} mm bei ${t.toFixed(2)} s` : null; }
          if (k % 6 === 3) pokes(r.poke);
          if (ex === "deadlift") {
            const soft = P.soft, reg = P.body.region, cov = soft.cloth;
            // Stange gleitet an den Oberschenkeln (1,3 … 4,0 s): Haut unter dem Stoff gibt nach, Hosenstoff liegt an der Stange
            if (t > 1.3 && t < 4.0) {
              for (let i = 0; i < soft.nAct; i++) { const u = soft.list[i]; if ((reg[u] === 9 || reg[u] === 10) && soft.depth[u] > 0) { bar.skin = Math.max(bar.skin, soft.depth[u]); if (cov[u] > 0) bar.skinCov = Math.max(bar.skinCov, soft.depth[u]); } }
              const pants = P.cloth.sims.find((q) => q.spec.def.slot === "bottom");
              bar.eqc = Math.max(bar.eqc, pants.eqc.reduce((p, q) => p + q, 0));
              for (const p of M.pairs.values()) {
                if (p.kind === "equip" && (p.b === 9 || p.b === 10)) bar.equipCls = Math.max(bar.equipCls, p.cls);
                if (p.kind === "clothEquip" && (p.b === 9 || p.b === 10)) bar.clothEquipCls = Math.max(bar.clothEquipCls, p.cls);
              }
            }
            // Stange am Boden (5,0 … 5,5 s): Oberschenkelhaut wieder in Ruhelage
            if (t > 5.0 && t < 5.5) {
              const UC = soft.uc;
              for (let u = 0; u < P.body.n; u++) if (reg[u] === 9 || reg[u] === 10) bar.back = Math.max(bar.back, Math.hypot(UC[u * 3], UC[u * 3 + 1], UC[u * 3 + 2]));
            }
          }
        }
        r.ms /= N;
        if (ex === "deadlift") r.bar = bar;
        res[oname + "|" + ex] = r;
      }
    }
    for (const [id, v] of [["topSeg", "shirt"], ["bottomSeg", "pants"]]) document.querySelector(`#${id} button[data-v=${v}]`).click();
    await D.frames(2);
    return res;
  });
  const exName = { squat: "Kniebeuge", deadlift: "Kreuzheben", lunge: "Ausfallschritt", pushup: "Liegestütz", curl: "Bizepscurl" };
  for (const [k, r] of Object.entries(sweep)) {
    const [oname, ex] = k.split("|");
    check(`Keine Kollisionsfehler: ${exName[ex]} (${oname})`, r.level < 3,
      `höchste Stufe ${["frei", "Berührung", "Druckkontakt", "Durchdringung"][r.level]}${r.level >= 3 ? " – " + r.worst : ""}; Stoff ${r.ms.toFixed(1)} ms je Bild (max. ${r.msMax.toFixed(1)})`);
  }
  // Haut durch den Stoff: außerhalb der Zonen höchstens 2,5 mm (Messgenauigkeit: Stoffdreiecke ~2 cm); Zonen als Hinweis
  const zones = {};
  for (const r of Object.values(sweep)) for (const [z, v] of Object.entries(r.poke)) { const a = zones[z] || (zones[z] = { d: 0, n: 0, at: "" }); a.n += v.n; if (v.d > a.d) { a.d = v.d; a.at = v.at; } }
  const free = zones.frei || { d: 0, n: 0, at: "" };
  check("Keine Haut sichtbar durch den Stoff (außerhalb von Achsel, Hüftbeuge/Schritt und Stangenkontakt)", free.d <= 0.0025,
    free.n ? `höchstens ${mm(free.d)} mm (${free.at}), ${free.n} Stichproben-Treffer` : "kein Treffer in allen Übungen und beiden Kleidungen");
  for (const z of ["Achsel", "Hüftbeuge/Schritt", "Stange"]) if (zones[z]) info(`Haut vor dem Stoff – Zone ${z} (bekannte Grenze)`, `bis ${mm(zones[z].d)} mm (${zones[z].at}), ${zones[z].n} Stichproben-Treffer`);
  for (const oname of ["Sportshirt + Trainingshose", "Tanktop + Shorts"]) {
    const b = sweep[oname + "|deadlift"].bar;
    check(`Kreuzheben (${oname}): Stange drückt über den Stoff die Oberschenkelhaut ein – Berührung/Druck, kein Fehler`,
      b.skinCov > 0.0005 && b.eqc > 0 && b.equipCls >= 1 && b.equipCls <= 2 && b.clothEquipCls >= 1 && b.clothEquipCls <= 2,
      `Delle unter dem Stoff bis ${mm(b.skinCov)} mm, ${b.eqc} Stoffpunkte an der Stange, Einstufung Haut ${["–", "Berührung", "Druckkontakt", "Fehler"][b.equipCls]}, Stoff ${["–", "Berührung", "Druckkontakt", "Fehler"][b.clothEquipCls]}`);
    check(`Kreuzheben (${oname}): Haut federt zurück, sobald die Stange am Boden liegt`, b.back < 0.0002, `restliche Verschiebung am Oberschenkel ${mm(b.back, 2)} mm`);
  }
  // Saum des Oberteils beim Kreuzheben: glatter Rand, keine Zacken (Saumpunkt höchstens 1,5 Kantenlängen neben dem
  // Mittel seiner Nachbarn). Früher zog die Bindung an die Sitzlage den Saum in der Hüftbeuge in Spitzen.
  const hem = await page.evaluate(async () => {
    const D = window.__demo3d, out = {};
    for (const [top, bottom] of [["shirt", "pants"], ["tank", "shorts"]]) {
      document.querySelector(`#topSeg button[data-v=${top}]`).click();
      document.querySelector(`#bottomSeg button[data-v=${bottom}]`).click();
      await D.setExercise("deadlift"); await D.frames(2);
      const s = D.A.phys.cloth.sims.find((q) => q.spec.def.slot === "top"), T = s.spec.tri, cnt = new Map();
      for (let q = 0; q < T.length; q += 3) for (let k = 0; k < 3; k++) { const a = T[q + k], b = T[q + (k + 1) % 3], key = Math.min(a, b) * 1e6 + Math.max(a, b); cnt.set(key, (cnt.get(key) || 0) + 1); }
      const edge = new Uint8Array(s.n);
      for (const [key, c] of cnt) if (c === 1) { edge[Math.floor(key / 1e6)] = 1; edge[key % 1e6] = 1; }
      const { off, nb } = s.spec.adj, X = s.x, L = s.spec.medEdge, ids = [];
      for (let i = 0; i < s.n; i++) if (edge[i] && s.spec.rest[i * 3 + 1] < 1.0) ids.push(i);
      D.seek(0); D.setPhys({}); D.advance(0);
      let frames = 0, spiky = 0, worst = 0, at = 0;
      for (let k = 0; k < Math.round(D.S.ex.info.duration * 30); k++) {
        D.advance(1 / 30);
        let m = 0;
        for (const i of ids) {
          let ax = 0, ay = 0, az = 0, c = 0;
          for (let q = off[i]; q < off[i + 1]; q++) { const j = nb[q]; ax += X[j * 3]; ay += X[j * 3 + 1]; az += X[j * 3 + 2]; c++; }
          m = Math.max(m, Math.hypot(X[i * 3] - ax / c, X[i * 3 + 1] - ay / c, X[i * 3 + 2] - az / c) / L);
        }
        frames++; if (m > 1.5) spiky++;
        if (m > worst) { worst = m; at = D.anim.t; }
      }
      out[top] = { frames, spiky, worst, at, n: ids.length };
    }
    document.querySelector("#topSeg button[data-v=shirt]").click();
    document.querySelector("#bottomSeg button[data-v=pants]").click();
    await D.frames(2);
    return out;
  });
  for (const [top, name] of [["shirt", "Sportshirt"], ["tank", "Tanktop"]]) {
    const h = hem[top];
    check(`Kreuzheben (${name}): Saum ohne Zacken`, h && h.spiky <= Math.ceil(h.frames * 0.06),
      h ? `${h.spiky} von ${h.frames} Bildern mit Saumpunkt über 1,5 Kantenlängen neben seinen Nachbarn; höchstens ${h.worst.toFixed(2)} (bei ${h.at.toFixed(2)} s), ${h.n} Saumpunkte` : "keine Messung");
  }

  /* 4d. Erkennen echter Durchdringungen */
  // Testfall je Übung: absichtlich falsche Bewegung → Meldung mit Übung und Phase
  const tests = await page.evaluate(async () => {
    const D = window.__demo3d, out = {};
    for (const ex of ["squat", "deadlift", "lunge", "pushup", "curl"]) {
      await D.setExercise(ex); await D.frames(2);
      D.setPhys({ test: true });
      D.seek(0); D.setPhys({}); D.advance(0);
      let msg = null;
      for (let k = 0; k < Math.round(D.S.ex.info.duration * 30) && !msg; k++) { D.advance(1 / 30); if (D.col.msg) msg = D.col.msg; }
      out[ex] = msg ? { title: msg.title, line: msg.line, ex: msg.ex, phase: msg.phase } : null;
      D.setPhys({ test: false });
    }
    return out;
  });
  for (const [ex, m] of Object.entries(tests)) check(`Testfall erkannt: ${exName[ex]}`, m && m.title === "KOLLISIONSFEHLER" && /Phase: \d von \d/.test(m.phase), m ? `${m.line} ${m.ex} ${m.phase}` : "keine Meldung");
  // Wiedergabe: Testfall „Kollision erzwingen“ beim Kreuzheben hält an und zeigt die Meldung; „Weiter“ spielt weiter
  await page.evaluate(async () => { await window.__demo3d.setExercise("deadlift"); await window.__demo3d.frames(2); });
  await page.click("#physTest");
  await page.waitForFunction(() => { const D = window.__demo3d; return D.col.msg && !D.anim.playing && !D.anim.tween && D.anim.t > 0.02; }, null, { timeout: 180000 });
  const box = await page.evaluate(() => {
    const t = (id) => document.getElementById(id).textContent.trim();
    return { shown: !document.getElementById("colErr").hidden, head: document.querySelector("#colErr").textContent.includes("KOLLISIONSFEHLER"), line: t("colErrLine"), ex: t("colErrEx"), ph: t("colErrPh"), cause: t("colErrCause"), playing: window.__demo3d.anim.playing };
  });
  check("Kollisionsmeldung hält die Wiedergabe an (Kreuzheben, Testfall)", box.shown && box.head && !box.playing && box.ex === "Übung: Kreuzheben." && /^Phase: \d von 6/.test(box.ph) && box.cause.length > 20,
    `„KOLLISIONSFEHLER – ${box.line} ${box.ex} ${box.ph}“ Ursache: ${box.cause.slice(0, 90)}…`);
  await page.click("#colGo");
  await page.waitForTimeout(300);
  const go = await page.evaluate(() => ({ playing: window.__demo3d.anim.playing, hidden: document.getElementById("colErr").hidden }));
  check("„Weiter“ blendet die Meldung aus und spielt weiter", go.playing && go.hidden, go.playing ? "spielt" : "steht");
  await page.click("#physTest");
  await page.evaluate(() => { window.__demo3d.seek(0); });
  // Stoff künstlich 12 mm unter die Haut gesetzt: die Prüfung muss es als Durchdringung melden
  const inj = await page.evaluate(() => {
    const D = window.__demo3d, P = D.A.phys, c = P.cloth, s = c.sims.find((q) => q.spec.def.id === "shirt");
    D.setPhys({}); D.advance(0);
    let i = -1;
    for (let j = 0; j < s.n && i < 0; j++) if (s.spec.region[j] === 1 && !s.eqc[j] && s.fv[j] < 0 && s.spec.rest[j * 3 + 1] > 1.1) i = j;
    const o = i * 3, keep = s.x.slice(o, o + 3);
    for (let k = 0; k < 3; k++) s.x[o + k] = s.sc1[o + k] - s.sn[o + k] * 0.012;
    P.monitor.checkCloth(c);
    const w = P.monitor.result.worst, msg = P.monitor.message({ exName: "Kreuzheben", phase: 1, phaseCount: 6, phaseName: "", t: 0, fault: null });
    s.x.set(keep, o);
    D.setPhys({}); D.advance(0);
    return { level: P.monitor.result.level, kind: w && w.kind, depth: w && w.depth, line: msg && msg.line };
  });
  check("Stoff unter der Haut wird als Durchdringung gemeldet (eingefügter Fehler)", inj.kind === "cloth" && inj.depth > 0.01 && /Sportshirt/i.test(inj.line || ""), `${inj.line} (${mm(inj.depth || 0)} mm)`);

  /* 4e. Feste Kleidung: keine Fehlalarme; Rechenzeit je Stufe */
  const perfT = await page.evaluate(async () => {
    const D = window.__demo3d, A = D.A, out = {};
    for (const tier of ["hoch", "mittel", "niedrig"]) {
      D.setQuality(tier);
      while (D.S.busy) await new Promise((r) => setTimeout(r, 100));
      await D.setExercise("deadlift"); await D.frames(2);
      D.seek(0); D.setPhys({}); D.advance(0);
      let ms = 0, cl = 0, sk = 0, mo = 0;
      for (let k = 0; k < 60; k++) { D.advance(1 / 30); const s = A.phys.stats; ms += s.ms; cl += s.clothMs; sk += s.skinMs; mo += s.monMs; }
      out[tier] = { ms: ms / 60, cloth: cl / 60, skin: sk / 60, mon: mo / 60, n: A.phys.cloth.stats.n, sub: A.phys.cloth.sub };
    }
    D.setQuality("hoch");
    while (D.S.busy) await new Promise((r) => setTimeout(r, 100));
    return out;
  });
  info("Rechenzeit Physik je Bild (CPU, ohne Zeichnen)", Object.entries(perfT).map(([k, v]) => `${k}: ${v.ms.toFixed(1)} ms (Stoff ${v.cloth.toFixed(1)} ms, ${v.n} Stoffpunkte, ${v.sub} Teilschritte; Haut ${v.skin.toFixed(1)} ms; Prüfung ${v.mon.toFixed(1)} ms)`).join(" · "));
  await page.evaluate(() => window.__demo3d.setFigure("athlete"));
  await page.waitForFunction(() => window.__demo3d.S.figName === "athlete" && !window.__demo3d.S.busy, null, { timeout: 120000 });
  const fixed = await page.evaluate(async () => {
    const D = window.__demo3d, out = {};
    for (const ex of ["squat", "deadlift", "lunge", "pushup", "curl"]) {
      await D.setExercise(ex); await D.frames(2);
      D.seek(0); D.setPhys({}); D.advance(0);
      let level = 0, worst = "";
      for (let k = 0; k < Math.round(D.S.ex.info.duration * 30); k++) { D.advance(1 / 30); const M = D.A.phys.monitor.result; if (M.level > level) { level = M.level; worst = M.worst ? `${M.worst.kind} ${M.worst.a}` : ""; } }
      out[ex] = { level, worst };
    }
    return out;
  });
  check("Feste Kleidung: keine Fehlalarme in allen Übungen", Object.values(fixed).every((r) => r.level < 3), Object.entries(fixed).map(([k, r]) => `${exName[k]} ${["frei", "Berührung", "Druck", "FEHLER " + r.worst][r.level]}`).join(", "));
  check("Keine Fehler in der Konsole (Kleidung und Physik)", log.errors.length === 0 && log.failed.length === 0, log.errors.concat(log.failed).slice(0, 5).join(" | "));
  await ctx.close();
}

if (ARTIFACT) check("Artefakt-Fassung: three.js nur vom CDN, Figuren als glTF-JSON", bundleHits.length === 0, bundleHits.length ? bundleHits[0] : "kein Abruf von vendor/three/ oder .glb");
await browser.close();
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length} von ${results.length} Prüfungen bestanden.`);
process.exit(bad.length ? 1 : 0);
