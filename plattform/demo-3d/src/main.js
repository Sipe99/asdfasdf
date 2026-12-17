/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · main.js – Steuerung
   Lädt die Figur, verbindet Bühne, Kamera, Übungsbibliothek, Zeitsteuerung,
   Muskel-Einfärbung, Vergleich richtig/falsch und Oberfläche. Gezeichnet wird
   nur, wenn sich etwas bewegt (schont Akku). URL-Parameter für Tests:
   ?ex=deadlift&fault=round&q=hoch&fig=athlete-bare&view=seite&t=2.2&muskeln=1
   Körperphysik: &haut=0 (elastische Haut aus), &pruefung=0 (Kollisionsprüfung aus),
   &test=1 (Testfall „Kollision erzwingen“)
   Kleidung (Figur „Stoffsimulation“): &oben=shirt|tanktop|aus &unten=hose|shorts|aus &schuhe=an|aus
   ───────────────────────────────────────────────────────────────────────────── */
import { Box3, Vector3, Quaternion } from "three";
import { Stage, TIERS, TIER_ORDER, detectTier } from "./stage.js";
import { AVATARS, figureFiles, buildFigure } from "./figure.js";
import { fetchAll, fmtBytes } from "./loader.js";
import { Poser, clamp } from "./pose.js";
import { EXERCISES, byId } from "./exercises/index.js";
import { computeRegions, patchFigure } from "./muscles.js";
import { makeBarbell, makeDumbbell, placeAlong, fadeSide } from "./equipment.js";
import { Animator } from "./animator.js";
import { CameraRig, VIEWS } from "./camera.js";
import { Markers } from "./markers.js";
import { UI } from "./ui.js";
import { ActorPhysics } from "./physics/world.js";
import { CLS } from "./physics/monitor.js";
import { PhysUI } from "./physui.js";

const Q = new URLSearchParams(location.search);
const coarse = matchMedia("(pointer: coarse)").matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

/* ── Darsteller: Figur + Poser + Muskel-Einfärbung + Geräte ── */
class Actor {
  constructor(scene) { this.scene = scene; this.eq = {}; this.need = []; this.res = null; this.contacts = []; }
  setFigure(fig) {
    if (this.fig) this.scene.remove(this.fig.root);
    if (this.phys) this.phys.dispose();
    this.fig = fig;
    this.P = new Poser(fig);
    this.mus = patchFigure(fig);
    this.scene.add(fig.root);
    this.phys = null;                                    // Physik (Haut, Kleidung, Kollisionsprüfung) – beim ersten Bild angelegt
  }
  prepare(ex) {
    this.need = ex.info.equipment || [];
    if (this.need.includes("barbell") && !this.eq.barbell) this.scene.add((this.eq.barbell = makeBarbell()));
    if (this.need.includes("dumbbells") && !this.eq.dumbbells) {
      this.eq.dumbbells = [makeDumbbell(), makeDumbbell()];
      for (const d of this.eq.dumbbells) this.scene.add(d);
    }
  }
  pose(ex, t, T, fault) {
    const r = (this.res = ex.pose(this.P, t, T, fault));
    const e = r.equip || {};
    if (e.barbell && this.eq.barbell) placeAlong(this.eq.barbell, e.barbell.pos, e.barbell.axis);
    if (e.dumbbells && this.eq.dumbbells) e.dumbbells.forEach((d, i) => placeAlong(this.eq.dumbbells[i], d.pos, d.axis, d.up));
    this.contacts = r.contacts || [];
    return r;
  }
  show(on) {
    this.fig.root.visible = on;
    if (this.phys && this.phys.cloth) this.phys.cloth.setVisible(on);
    if (this.eq.barbell) this.eq.barbell.visible = on && this.need.includes("barbell");
    if (this.eq.dumbbells) for (const d of this.eq.dumbbells) d.visible = on && this.need.includes("dumbbells");
  }
}

function disposeFigure(fig, shared) {
  for (const m of Object.values(fig.mats)) {
    if (shared) for (const k of ["map", "normalMap", "roughnessMap"]) if (m[k]) m[k].dispose();
    m.dispose();
  }
  for (const mesh of fig.meshes) {
    if (shared) mesh.geometry.dispose();                 // Netz teilen sich Original und Vergleichsfigur
    if (mesh.skeleton && mesh.skeleton.dispose) mesh.skeleton.dispose();
  }
}

/* ── Zustand ── */
const qParam = TIERS[Q.get("q")] ? Q.get("q") : null;
const S = {
  ex: byId(Q.get("ex")),
  compare: false,
  fault: null,
  muscles: Q.get("muskeln") === "1",
  musK: Q.get("muskeln") === "1" ? 1 : 0,                // eingeblendeter Anteil der Muskelfarbe
  view: VIEWS[Q.get("view")] ? Q.get("view") : "schraeg",
  figName: AVATARS[Q.get("fig")] ? Q.get("fig") : "athlete-bare",
  qChoice: qParam || "auto",
  tier: qParam || detectTier(false),
  loop: null,
  fps: 0,
  busy: true,
  camMoved: false,
  retry: null,
  // Körperphysik: elastische Haut, Kollisionsprüfung, Testfall (absichtlich falsche Bewegung)
  phys: { skin: Q.get("haut") !== "0", check: Q.get("pruefung") !== "0", test: Q.get("test") === "1" && !Q.has("fault") },
  // Kleidung der Figur „Stoffsimulation“
  outfit: {
    top: { shirt: "shirt", tanktop: "tank", aus: "none" }[Q.get("oben")] || "shirt",
    bottom: { hose: "pants", shorts: "shorts", aus: "none" }[Q.get("unten")] || "pants",
    shoes: Q.get("schuhe") === "aus" ? "off" : "on",
  },
  clothBlocked: null,                                     // Grund, warum die Stoffsimulation aus ist (Gerät zu langsam, Fehler)
  clothRetry: true,                                       // Stoffsimulation darf trotzdem gewählt werden
  clothForced: false,                                     // nach dem Abschalten selbst wieder gewählt: bleibt an
};
/** Figuren mit simulierter Kleidung (ohne fest modellierte) */
const CLOTHED = (fig) => fig.name === "athlete-bare";

const ui = new UI({
  onExercise: (id) => setExercise(id),
  onPlay: () => togglePlay(),
  onRestart: () => restart(),
  onSpeed: (v) => { anim.setSpeed(v); ui.setSpeed(v); },
  onScrubStart: () => { S.wasPlaying = anim.playing || !!anim.loop; stopLoop(); },
  onScrub: (f) => { anim.scrubTo(f * S.ex.info.duration); },
  onScrubEnd: () => {
    const target = anim.scrub;
    anim.endScrub();
    if (target != null && Math.abs(target - anim.t) > 0.005) anim.seekTo(target, { direct: true, dur: 0.25 });
    if (S.wasPlaying) anim.play(); else anim.pause();
    ui.setPlaying(anim.playing);
  },
  onStep: (d) => step(d),
  onPhase: (i) => loopPhase(i),
  onStopLoop: () => stopLoop(),
  onView: (v) => setView(v),
  onCamReset: () => setView(S.view),
  onMuscles: (on) => { S.muscles = on; },
  onCompare: (on) => setCompare(on),
  onFault: (id) => setCompare(true, id),
  onFigure: (name) => pickFigure(name),
  onQuality: (v) => setQuality(v),
  onRetry: () => { if (S.retry) S.retry(); },
});

const pui = new PhysUI({
  onSkin: (on) => { S.phys.skin = on; applyPhys(); },
  onCheck: (on) => { S.phys.check = on; if (!on) S.phys.test = false; applyPhys(); },
  onTest: (on) => setTest(on),
  onContinue: () => colContinue(),
  onOutfit: (o) => setOutfit(o),
  onClothFigure: () => pickFigure("athlete-bare"),
});

const anim = new Animator();
const markers = new Markers(document.getElementById("markers"));
const colMarks = new Markers(document.getElementById("colMarks"));
const canvas = document.getElementById("c");
let stage = null, camRig = null, A = null, B = null;
let views = [], dirty = true, poseDirty = true, needLayout = true, switchTok = 0;

/* ── Laden ── */
async function loadFigure(name, tier) {
  const T = TIERS[tier];
  const title = "Figur wird geladen …";
  ui.loading(title, 0, 0, fmtBytes);
  const bufs = await fetchAll(figureFiles(name, T.tex), (l, t) => ui.loading(title, l, t, fmtBytes));
  ui.loading("Figur wird aufbereitet …");
  await nextFrame();
  // Figur mit Stoffsimulation immer fein unterteilt: Der Stoff entsteht aus dem Körpernetz; aus dem groben
  // Netz würden die Stoffdreiecke so groß, dass die gewölbte Haut zwischen den Stoffpunkten durchdrückt.
  const subdiv = name === "athlete-bare" ? Math.max(1, T.subdiv) : T.subdiv;
  const fig = await buildFigure(name, bufs, { subdiv, aniso: stage.maxAniso });
  computeRegions(fig);                                   // Muskelregionen (für Original und Klone)
  fig.built = { tex: T.tex, subdiv };
  return fig;
}

async function precompile() {
  try { await stage.renderer.compileAsync(stage.scene, camRig.cam); } catch { /* ältere Browser: beim ersten Bild */ }
}

/* ── Bewegungsraum der Übung (für Kamera und Schatten) ── */
const boundsCache = new Map();
const _v = new Vector3(), _q = new Quaternion(), _qi = new Quaternion(), _up = new Vector3(), _e = new Vector3();
function boundsFor(ex, fault) {
  const key = ex.info.id + "|" + (fault ? fault.id : "") + "|" + A.fig.name;
  if (boundsCache.has(key)) return boundsCache.get(key);
  const body = new Box3(), eq = new Box3(), rig = A.fig.rig, bones = Object.values(rig.b).filter(Boolean);
  const n = 36, D = ex.info.duration;
  for (let i = 0; i < n; i++) {
    const r = A.pose(ex, (i / n) * D, 0, fault);
    for (const b of bones) body.expandByPoint(_v.setFromMatrixPosition(b.matrixWorld));
    // Scheitel und Gesicht liegen vor bzw. über dem Kopfknochen
    rig.b.head.getWorldQuaternion(_q).multiply(_qi.copy(rig.rest.head.q).invert());
    body.expandByPoint(rig.pos("head", _v).add(_up.set(0, 0.22, 0.05).applyQuaternion(_q)));
    const e = r.equip || {};
    if (e.barbell) for (const sx of [-0.9, 0.9]) for (const sy of [-0.226, 0.226]) for (const sz of [-0.226, 0.226]) eq.expandByPoint(_v.copy(e.barbell.pos).add(_e.set(sx, sy, sz)));
    if (e.dumbbells) for (const d of e.dumbbells) { eq.expandByPoint(_v.copy(d.pos).addScalar(0.15)); eq.expandByPoint(_v.copy(d.pos).addScalar(-0.15)); }
  }
  body.expandByScalar(0.1);
  body.min.y = 0;
  const res = { body, eq: eq.isEmpty() ? null : eq };
  boundsCache.set(key, res);
  poseDirty = true;
  return res;
}

function applyBounds() {
  const a = boundsFor(S.ex, null), b = S.compare && S.fault ? boundsFor(S.ex, S.fault) : null;
  const body = a.body.clone(), eq = a.eq ? a.eq.clone() : null;
  if (b) { body.union(b.body); if (eq && b.eq) eq.union(b.eq); }
  camRig.box.copy(body);
  camRig.boxEq = eq;
  stage.frame(eq ? body.clone().union(eq) : body);
}

/* ── Ansichten und Aufteilung ── */
function viewAngles(v) {
  const c = S.ex.info.camera;
  if (v === "schraeg") return [c.az, c.el];
  if (v === "seite") return [c.az >= 0 ? 90 : -90, VIEWS.seite.el];
  return [VIEWS[v].az, VIEWS[v].el];
}

function setView(v, instant = false) {
  S.view = v;
  ui.setView(v);
  const [az, el] = viewAngles(v);
  camRig.goTo(az, el, instant);
  dirty = true;
}

function layout() {
  stage.resize();
  const W = stage.width, H = stage.height;
  if (!S.compare || !B) {
    views = [{ actor: A, rect: [0, 0, W, H] }];
    camRig.setAspect(W / H);
    ui.setSplit("");
  } else {
    // nebeneinander oder übereinander – je nachdem, wo die Figuren größer erscheinen
    const { az, el } = camRig.view, tgt = camRig.target();
    camRig.setAspect(W / 2 / H);
    const sx = H / camRig.fitDistance(az, el, tgt);
    camRig.setAspect((2 * W) / H);
    const sy = H / 2 / camRig.fitDistance(az, el, tgt);
    if (sx >= sy) {
      const w = Math.floor(W / 2);
      views = [{ actor: A, rect: [0, 0, w, H] }, { actor: B, rect: [W - w, 0, w, H] }];
      camRig.setAspect(w / H);
      ui.setSplit("x");
    } else {
      const h = Math.floor(H / 2);
      views = [{ actor: A, rect: [0, 0, W, h] }, { actor: B, rect: [0, H - h, W, h] }];
      camRig.setAspect(W / h);
      ui.setSplit("y");
    }
  }
  camRig.refit(true);
  needLayout = false;
  dirty = true;
}

/* ── Übung, Vergleich, Figur, Qualität ── */
async function setExercise(id, first = false) {
  const ex = byId(id);
  if (!first && (ex === S.ex || S.busy)) return;
  const tok = ++switchTok;
  if (!first) {
    ui.fade(true);
    await wait(170);
    if (tok !== switchTok) return;
  }
  S.ex = ex;
  S.loop = null;
  phys.jump = true;
  colReset();
  anim.setDuration(ex.info.duration);
  if (S.compare) S.fault = ex.faults[0];
  for (const a of [A, B]) if (a) a.prepare(ex);
  ui.setExercise(ex);
  ui.setCompare(S.compare, S.fault);
  physState();
  markers.set(S.compare && S.fault ? S.fault.marks : []);
  applyBounds();
  layout();
  setView(S.view, true);
  poseDirty = true;
  if (!first) {
    await nextFrame();
    await nextFrame();
    if (tok === switchTok) ui.fade(false);
  }
}

function setCompare(on, faultId) {
  if (S.busy) { ui.setCompare(S.compare, S.fault); return; }
  if (on && !B) {
    B = new Actor(stage.scene);
    B.setFigure(A.fig.clone());
  }
  if (B) B.prepare(S.ex);
  S.compare = on;
  S.fault = on ? S.ex.faults.find((f) => f.id === faultId) || S.fault || S.ex.faults[0] : null;
  if (on && S.phys.test) { S.phys.test = false; physState(); }    // Vergleich und Testfall schließen sich aus
  phys.jump = true;
  colReset();
  ui.setCompare(on, S.fault);
  markers.set(on ? S.fault.marks : []);
  applyBounds();
  layout();
  poseDirty = true;
}

async function setFigure(name, force = false) {
  if (S.busy || (!force && name === S.figName)) return;
  S.busy = true;
  ui.setFigure(name);
  try {
    const fig = await loadFigure(name, S.tier);
    const oldA = A.fig, oldB = B && B.fig;
    A.setFigure(fig);
    if (B) B.setFigure(fig.clone());
    disposeFigure(oldA, true);
    if (oldB) disposeFigure(oldB, false);
    S.figName = name;
    phys.jump = true;
    colReset();
    boundsCache.clear();
    applyBounds();
    layout();
    await precompile();
    ui.loaded();
  } catch (err) {
    console.error(err);
    S.retry = () => { ui.loaded(); S.busy = false; setFigure(name, true); };
    ui.fail("Figur konnte nicht geladen werden", "Grund: " + (err && err.message ? err.message : err));
  }
  ui.setFigure(S.figName);
  S.busy = false;
  poseDirty = true;
  clothUI();
}

function setQuality(choice) {
  S.qChoice = choice;
  S.tier = choice === "auto" ? detectTier(false) : choice;
  stage.applyTier(S.tier);
  clothTier();
  perf.warm = 3; perf.t = 0; perf.n = 0;
  needLayout = true;
  ui.setQuality(choice, S.tier, S.fps);
  const T = TIERS[S.tier], b = A && A.fig.built, sd = S.figName === "athlete-bare" ? Math.max(1, T.subdiv) : T.subdiv;
  if (b && (b.tex !== T.tex || b.subdiv !== sd)) setFigure(S.figName, true);
}

/* ── Wiedergabe ── */
function togglePlay() {
  if (col.msg && !anim.playing) { colContinue(); return; }     // Abspielen bei angezeigter Kollision = „Weiter“
  if (anim.scrub != null) anim.endScrub();
  anim.toggle();
  ui.setPlaying(anim.playing);
}
function restart() {
  stopLoop();
  anim.seekTo(0);
}
function step(d) {
  stopLoop();
  anim.pause();
  ui.setPlaying(false);
  const D = S.ex.info.duration;
  anim.seekTo(clamp((anim.tween ? anim.tween.from + anim.tween.delta : anim.t) + d, 0, D - 1e-3), { direct: true, dur: 0.22 });
}
function loopPhase(i) {
  if (S.loop === i) { stopLoop(); return; }
  const ex = S.ex, p = ex.phases[i], half = ex.info.half || 0;
  const off = half ? Math.min(Math.floor(anim.t / half), Math.round(ex.info.duration / half) - 1) * half : 0;
  anim.loopPhase(off + p.t0, off + p.t1);
  S.loop = i;
  ui.setLoop(i);
  ui.setPlaying(true);
}
function stopLoop() {
  anim.stopLoop();
  S.loop = null;
  ui.setLoop(null);
}

/* ── Physik: läuft in Animationszeit (Zeitlupe = langsamere Physik, Pause = Stillstand) ── */
const phys = { lastT: null, jump: true, ms: [0, 0], skin: [0, 0], mon: [0, 0], cloth: [0, 0], panelT: 0 };
function physStep() {
  const D = S.ex.info.duration;
  let dt = 0;
  if (phys.lastT != null) { let d = anim.t - phys.lastT; if (d < -D / 2) d += D; if (d > D / 2) d -= D; dt = Math.abs(d); }
  phys.lastT = anim.t;
  for (const a of [A, B]) {
    if (!a || (a === B && !S.compare)) continue;
    if (!a.phys) continue;
    if (phys.jump || dt > 0.3) a.phys.reset();
    a.phys.step(dt);
    const st = a.phys.stats, k = a === A ? 0 : 1;
    if (!st.first) {
      phys.ms[k] += (st.ms - phys.ms[k]) * 0.1; phys.skin[k] += (st.skinMs - phys.skin[k]) * 0.1; phys.mon[k] += (st.monMs - phys.mon[k]) * 0.1;
      phys.cloth[k] += (st.clothMs - phys.cloth[k]) * 0.1;
    }
    // Stoffsimulation gescheitert (Ausnahme beim Aufbau oder Rechnen): Figur mit fester Kleidung zeigen
    if (a.phys.clothError && CLOTHED(a.fig) && !phys.failing) {
      phys.failing = true;
      console.warn("Stoffsimulation aus:", a.phys.clothError);
      setTimeout(() => clothFallback("Fehler in der Stoffsimulation (" + a.phys.clothError + ")", false), 0);
    }
  }
  phys.jump = false;
}

/** Figur von Hand gewählt: Stoffsimulation nach automatischem Abschalten bewusst wieder an */
function pickFigure(name) {
  if (name === "athlete-bare" && S.clothBlocked) { S.clothBlocked = null; S.clothForced = true; }
  setFigure(name);
}
/** Kleidung ändern (Oberteil, Unterteil, Schuhe) – sofort sichtbar, der Stoff legt sich in der aktuellen Haltung neu an */
function setOutfit(o) {
  if (S.busy) return;
  Object.assign(S.outfit, o);
  applyPhys();
  clothUI();
}
function clothUI() {
  const sim = !!(A && CLOTHED(A.fig) && (!A.phys || A.phys.cloth));
  pui.setOutfit(S.outfit, { sim, blocked: S.clothBlocked, retry: S.clothRetry });
}
/** Stoffsimulation abschalten (Gerät zu langsam oder Fehler): Figur mit fest modellierter Kleidung */
async function clothFallback(reason, retry) {
  S.clothBlocked = reason;
  S.clothRetry = retry;
  ui.setHint("Stoffsimulation aus (" + reason + ") – Figur mit fester Kleidung");
  setTimeout(() => ui.setHint(""), 9000);
  if (S.figName === "athlete-bare") await setFigure("athlete");
  phys.failing = false;
  clothUI();
}
/** Qualitätsstufe auch für den Stoff übernehmen (Teilschritte, Eigenkollision) */
function clothTier() {
  for (const a of [A, B]) if (a && a.phys && a.phys.cloth) a.phys.cloth.setTier(S.tier);
}

/** Physik eines Darstellers anlegen – vor dem Posieren (der Aufbau setzt das Skelett kurz in Ruhelage) */
function ensurePhys(a) {
  if (!a || a.phys) return;
  a.phys = new ActorPhysics(a, { cloth: CLOTHED(a.fig), tier: S.tier });
  applyPhysTo(a);
  phys.jump = true;
  if (a === A) clothUI();
}
function applyPhysTo(a) {
  a.phys.soft.setEnabled(S.phys.skin);
  a.phys.monitor.enabled = S.phys.check;
  if (a.phys.cloth) a.phys.cloth.setOutfit(S.outfit);
}
/** Schalter übernehmen (Haut, Prüfung) – Physik startet in Ruhelage neu */
function applyPhys() {
  for (const a of [A, B]) if (a && a.phys) applyPhysTo(a);
  if (!S.phys.check) colReset();
  phys.jump = true;
  poseDirty = true;
  physState();
}
function physState() {
  const tf = S.ex.testFault;
  pui.setState({ skin: S.phys.skin, check: S.phys.check, test: S.phys.test, testName: tf ? tf.name : "" });
  phys.panelT = 0;
}
/** Testfall „Kollision erzwingen“: Hauptfigur spielt die absichtlich falsche Bewegung (ohne Vergleich) */
function setTest(on) {
  if (S.busy) return;
  if (on && !S.ex.testFault) return;
  if (on && !S.phys.check) return;
  if (on && S.compare) setCompare(false);
  S.phys.test = on;
  phys.jump = true;
  colReset();
  physState();
  if (on) { stopLoop(); anim.seekTo(0, { then: () => { anim.play(); ui.setPlaying(true); } }); }
  poseDirty = true;
}

/* ── Kollisionsmeldung: Wiedergabe anhalten, Stelle markieren, Ursache nennen ── */
const col = { msg: null, actor: 0, mute: [false, false] };
const _hit = new Vector3();
function colReset() {
  col.mute[0] = col.mute[1] = false;
  colClear();
}
function colClear() {
  if (!col.msg) return;
  col.msg = null;
  pui.error(null);
  colMarks.set([]);
  dirty = true;
}
/** „Weiter“: diese Figur meldet erst wieder, nachdem sie einmal fehlerfrei war */
function colContinue() {
  if (col.msg) col.mute[col.actor] = true;
  colClear();
  if (anim.scrub != null) anim.endScrub();
  anim.play();
  ui.setPlaying(true);
}
function checkCollision(ex, t, pi, faultA) {
  if (!S.phys.check) return;
  let hit = null;
  [A, S.compare ? B : null].forEach((a, i) => {
    if (!a || !a.phys) return;
    const M = a.phys.monitor;
    if (M.result.level < CLS.FEHLER) { col.mute[i] = false; return; }
    if (col.mute[i] || hit) return;
    const ph = ex.phases[pi];
    const msg = M.message({ exName: ex.info.name, phase: pi + 1, phaseCount: ex.phases.length, phaseName: ph.name, t, fault: i ? S.fault : faultA });
    if (msg) hit = { i, msg };
  });
  if (!hit) { colClear(); return; }
  const fresh = !col.msg;
  col.msg = hit.msg;
  col.actor = hit.i;
  // Nur normales Abspielen anhalten – Ziehen an der Zeitleiste und Sprünge laufen weiter
  const stop = anim.playing && !anim.tween && anim.scrub == null;
  if (stop) { stopLoop(); anim.pause(); ui.setPlaying(false); }
  pui.error(hit.msg, stop);
  if (fresh) colMarks.set([["hit", "Durchdringung"]]);
  dirty = true;
}

/** Physik-Bereich: Kontakte und Rechenzeit (höchstens fünfmal pro Sekunde) */
function physPanel() {
  const now = performance.now();
  if (now - phys.panelT < 200) return;
  phys.panelT = now;
  const list = (a, n) => (a && a.phys ? a.phys.monitor.summary(n) : []);
  const off = !S.phys.check;
  pui.setContacts(S.compare && B
    ? [{ title: "Richtig", items: list(A, 2), off }, { title: "Fehlerbild", items: list(B, 2), off }]
    : [{ title: null, items: list(A, 3), off }]);
  const two = S.compare && B && B.phys ? 1 : 0;
  if (!A.phys) pui.setPerf(null);
  else pui.setPerf(phys.ms[0] + (two ? phys.ms[1] : 0), { skin: phys.skin[0] + (two ? phys.skin[1] : 0), check: phys.mon[0] + (two ? phys.mon[1] : 0) });
  const cl = A.phys && A.phys.cloth && A.phys.cloth.sims.length;
  pui.setClothPerf(cl ? phys.cloth[0] + (two ? phys.cloth[1] : 0) : null);
}

/* ── Pose, Muskeln, Anzeige ── */
function poseAll() {
  const ex = S.ex, D = ex.info.duration, t = Math.min(anim.t, D - 1e-4), T = anim.T;
  const faultA = S.phys.test && !S.compare && ex.testFault ? ex.testFault : null;
  ensurePhys(A);
  if (S.compare) ensurePhys(B);
  A.pose(ex, t, T, faultA);
  if (S.compare && B) B.pose(ex, t, T, S.fault);
  physStep();
  // Phase und Fortschritt
  const half = ex.info.half || 0;
  const hi = half ? Math.min(Math.floor(t / half), Math.round(D / half) - 1) : 0;
  const u = t - hi * half;
  let pi = ex.phases.findIndex((p) => u >= p.t0 && u < p.t1);
  if (pi < 0) pi = ex.phases.length - 1;
  const p = ex.phases[pi];
  checkCollision(ex, t, pi, faultA);
  physPanel();
  muscles();
  ui.setMuscleLevels(ex.muscles(t, null));
  ui.setTime(anim.t, D, pi, hi, (u - p.t0) / (p.t1 - p.t0));
}
function muscles() {
  const ex = S.ex, t = Math.min(anim.t, ex.info.duration - 1e-4);
  A.mus.set(ex.muscles(t, null), S.musK);
  if (B) B.mus.set(ex.muscles(t, S.fault), S.musK);
  for (const a of [A, B]) if (a && a.phys && a.phys.cloth) a.phys.cloth.setOpacity(S.musK);
}

/** Hantelscheiben werden durchsichtig, solange sie Teile des Körpers verdecken (Strahl Kamera → Gelenk
    schneidet die Scheibe). So bleiben Beine und Stangenweg auch in der Seitenansicht sichtbar. */
const OCC = ["calfL", "calfR", "footL", "footR", "toeL", "toeR", "thighL", "thighR", "pelvis", "spine1", "spine2", "foreL", "foreR", "handL", "handR"];
const _c = new Vector3(), _n = new Vector3(), _d = new Vector3(), _h = new Vector3();
const PTS = Array.from({ length: OCC.length + 4 }, () => new Vector3());
function plateHides(a, sx) {
  const bar = a.eq.barbell, o = camRig.cam.position, rig = a.fig.rig;
  bar.localToWorld(_c.set(sx * 0.755, 0, 0));
  _n.set(1, 0, 0).applyQuaternion(bar.quaternion);
  OCC.forEach((k, i) => rig.pos(k, PTS[i]));
  [[0, 2], [1, 3], [0, 6], [1, 7]].forEach(([i, j], k) => PTS[OCC.length + k].copy(PTS[i]).add(PTS[j]).multiplyScalar(0.5));   // Schienbein- und Oberschenkelmitte
  for (const p of PTS) {
    _d.copy(p).sub(o);
    const den = _d.dot(_n);
    if (Math.abs(den) < 1e-6) continue;
    const t = _h.copy(_c).sub(o).dot(_n) / den;
    if (t <= 0 || t >= 1) continue;
    if (_h.copy(o).addScaledVector(_d, t).distanceTo(_c) < 0.235) return true;
  }
  return false;
}
function updatePlates(dt) {
  let changed = false;
  for (const a of [A, B]) {
    const bar = a && a.eq.barbell;
    if (!bar || (a === B && !S.compare)) continue;
    for (const sx of [-1, 1]) {
      const cur = bar.userData.side[sx].a, target = a.need.includes("barbell") && plateHides(a, sx) ? 0.22 : 1;
      let v = cur + (target - cur) * (1 - Math.exp(-dt * 9));
      if (Math.abs(v - target) < 0.01) v = target;
      changed = fadeSide(bar, sx, v) || changed;
    }
  }
  return changed;
}

function render() {
  const cam = camRig.cam;
  stage.render(views.map((v) => ({
    camera: cam, rect: v.rect,
    before: () => { for (const a of [A, B]) if (a) a.show(a === v.actor); stage.setBlobs(v.actor.contacts); },
  })));
  if (S.compare && B && B.res && views[1]) markers.update(B.res.marks, cam, views[1].rect);
  if (col.msg && col.msg.pos) { const v = views[col.actor] || views[0]; colMarks.update({ hit: _hit.fromArray(col.msg.pos) }, cam, v.rect); }
}

/* ── Bildrate messen, Qualität bei Bedarf senken ── */
const perf = { warm: 3, t: 0, n: 0 };
function measure(dt, raw) {
  if (raw > 0.25 || !(anim.playing || anim.tween)) { perf.t = 0; perf.n = 0; return; }
  if (perf.warm > 0) { perf.warm -= dt; return; }
  perf.t += raw;
  perf.n++;
  if (perf.t < 3) return;
  S.fps = perf.n / perf.t;
  perf.t = 0; perf.n = 0;
  if (S.qChoice === "auto" && S.fps < 40) {
    const i = TIER_ORDER.indexOf(S.tier);
    if (i < TIER_ORDER.length - 1) {
      S.tier = TIER_ORDER[i + 1];
      stage.applyTier(S.tier);
      clothTier();
      needLayout = true;
      perf.warm = 3;
    } else if (S.fps < 24 && !S.clothForced && S.figName === "athlete-bare" && A && A.phys && A.phys.cloth && A.phys.cloth.sims.length && !S.busy) {
      // schon die niedrigste Stufe und immer noch ruckelig: Stoffsimulation abschalten (Wahl bleibt möglich)
      clothFallback(`zu wenig Rechenleistung (${Math.round(S.fps)} Bilder je Sekunde auf der niedrigsten Stufe)`, true);
    }
  }
  ui.setQuality(S.qChoice, S.tier, S.fps);
}

/* ── Bildschleife ── */
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = last ? (now - last) / 1000 : 1 / 60;
  const dt = Math.min(0.1, raw);
  last = now;
  if (S.busy || !A) return;
  if (needLayout) layout();
  const moved = anim.update(dt);
  if (anim.loop == null && S.loop != null) { S.loop = null; ui.setLoop(null); }
  const tgt = S.muscles ? 1 : 0;
  let musChanged = false;
  if (S.musK !== tgt) {
    S.musK += (tgt - S.musK) * (1 - Math.exp(-dt * 9));
    if (Math.abs(S.musK - tgt) < 0.004) S.musK = tgt;
    musChanged = true;
  }
  if (moved || poseDirty) { poseAll(); poseDirty = false; dirty = true; }
  else if (musChanged) { muscles(); dirty = true; }
  if (camRig.update(dt)) dirty = true;
  if (camRig.userMoved !== S.camMoved) { S.camMoved = camRig.userMoved; ui.setCamMoved(S.camMoved); }
  if (updatePlates(dt)) dirty = true;
  if (dirty) {
    render();
    dirty = false;
    measure(dt, raw);
  }
}

/* ── Farbschema (Hell/Dunkel folgt dem System bzw. der Umgebung) ── */
function themeNow() {
  const t = document.documentElement.getAttribute("data-theme");
  if (t === "dark" || t === "light") return t;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
function applyTheme() { if (stage) { stage.setTheme(themeNow()); dirty = true; } }

/* ── Start ── */
async function start() {
  S.busy = true;
  try {
    if (!stage) stage = new Stage(canvas, S.tier);
  } catch (err) {
    console.error(err);
    ui.fail("3D-Darstellung nicht möglich", "Dieser Browser oder dieses Gerät unterstützt kein WebGL 2. Bitte einen aktuellen Browser verwenden (Safari, Chrome, Edge oder Firefox).", false);
    return;
  }
  if (!camRig) {
    camRig = new CameraRig(canvas);
    camRig.ctl.addEventListener("start", () => ui.setHint(""));
    new ResizeObserver(() => { needLayout = true; }).observe(canvas);
    new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      ui.fail("Die Grafik wurde vom System zurückgesetzt", "Bitte die Seite neu laden.", false);
    });
  }
  applyTheme();
  ui.setExercises(EXERCISES, S.ex.info.id);
  ui.setFigures(["athlete-bare", "athlete"].filter((k) => AVATARS[k]).map((k) => [k, k === "athlete" ? "Feste Kleidung" : "Stoffsimulation"]), S.figName);
  clothUI();
  ui.setQuality(S.qChoice, S.tier, 0);
  const sp = [0.25, 0.5, 0.75, 1].includes(+Q.get("speed")) ? +Q.get("speed") : 1;
  anim.setSpeed(sp);
  anim.speed = sp;
  ui.setSpeed(sp);
  ui.setMuscles(S.muscles);
  physState();
  try {
    const fig = await loadFigure(S.figName, S.tier);
    A = new Actor(stage.scene);
    A.setFigure(fig);
    await setExercise(S.ex.info.id, true);
    S.busy = false;
    if (Q.has("fault") || Q.get("vergleich") === "1") setCompare(true, Q.get("fault"));
    if (Q.has("t")) { anim.t = clamp(+Q.get("t") || 0, 0, S.ex.info.duration - 1e-3); anim.pause(); }
    if (Q.get("play") === "0") anim.pause();
    ui.setPlaying(anim.playing);
    await precompile();
    ui.loaded();
    ui.setHint(coarse ? "Wischen dreht · zwei Finger zoomen" : "Ziehen dreht · Mausrad zoomt · rechte Maustaste verschiebt");
    setTimeout(() => ui.setHint(""), 9000);
    poseDirty = true;
    window.__demo3d.ready = true;
  } catch (err) {
    console.error(err);
    S.retry = () => { S.retry = null; start(); };
    ui.fail("Laden fehlgeschlagen", "Grund: " + (err && err.message ? err.message : err));
  }
}

// Tastatur: Leertaste = Start/Pause, Pfeile = kleine Schritte (nicht in Eingabefeldern und Knöpfen)
addEventListener("keydown", (ev) => {
  if (ev.altKey || ev.ctrlKey || ev.metaKey || !A) return;
  const t = ev.target;
  if (t && (/^(INPUT|BUTTON|SUMMARY|SELECT|TEXTAREA)$/.test(t.tagName) || (t.getAttribute && t.getAttribute("role") === "slider"))) return;
  if (ev.key === " ") { ev.preventDefault(); togglePlay(); }
  else if (ev.key === "ArrowRight") { ev.preventDefault(); step(0.1); }
  else if (ev.key === "ArrowLeft") { ev.preventDefault(); step(-0.1); }
});
document.addEventListener("visibilitychange", () => { perf.warm = 2; last = 0; });

// Prüfschnittstelle für automatische Tests (ändert nichts am Verhalten)
window.__demo3d = {
  ready: false,
  errors: [],
  get S() { return S; },
  get A() { return A; },
  get B() { return B; },
  get stage() { return stage; },
  get cam() { return camRig; },
  get views() { return views; },
  anim, ui,
  setExercise: (id) => setExercise(id),
  setCompare, setView, setFigure, setQuality,
  setMuscles(on) { S.muscles = on; S.musK = on ? 1 : 0; ui.setMuscles(on); poseDirty = true; },
  seek(t) { anim.pause(); anim.tween = null; anim.loop = null; anim.scrub = null; anim.t = t; S.loop = null; ui.setLoop(null); ui.setPlaying(false); poseDirty = true; },
  /** Zeit um dt weiterlaufen lassen und Pose samt Physik rechnen (ohne Zeichnen; für Prüfungen) */
  advance(dt) { anim.pause(); anim.tween = null; anim.loop = null; anim.t = anim.wrap(anim.t + dt); poseAll(); dirty = true; },
  async frames(n = 3) { for (let i = 0; i < n; i++) await nextFrame(); },
  /** Körperphysik: { skin, check, test } setzen; col: aktuelle Kollisionsmeldung */
  setPhys(o) { if ("test" in o) setTest(!!o.test); if ("skin" in o) S.phys.skin = !!o.skin; if ("check" in o) S.phys.check = !!o.check; applyPhys(); },
  get col() { return col; },
  colContinue: () => colContinue(),
};
addEventListener("error", (e) => window.__demo3d.errors.push(String(e.message || e)));
addEventListener("unhandledrejection", (e) => window.__demo3d.errors.push(String(e.reason && e.reason.message ? e.reason.message : e.reason)));

requestAnimationFrame(frame);
start();
