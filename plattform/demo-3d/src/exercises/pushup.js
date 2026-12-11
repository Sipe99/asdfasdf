/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · Liegestütz
   Biomechanik: Körper als starres Brett (Knöchel–Hüfte–Schulter in einer Linie),
   Drehpunkt auf den Fußballen (Zehen gestreckt, Sprunggelenk fest), Hände etwas
   breiter als schulterbreit unter der Brust, Ellbogen ~45° vom Rumpf. Oben
   Arme fast gestreckt, unten Brust ~5 cm über dem Boden. Schulterblätter
   gleiten unten zusammen und oben auseinander.
   ───────────────────────────────────────────────────────────────────────────── */
import { Quaternion } from "three";
import { V, AX, qa, DEG, clamp, lerp, mj, ramp, wobble, blink, headQ, sideSign, smoothSteps } from "./common.js";
import { frameRot } from "../pose.js";

const DUR = 3.8;

export const info = {
  id: "pushup",
  name: "Liegestütz",
  short: "Liegestütz",
  sub: "Körpergewicht · Hände unter der Brust",
  duration: DUR,
  camera: { az: -58, el: 14 },
  primary: ["chest", "triceps", "delts"],
  secondary: ["core", "glutes", "quads", "upback"],
};

export const phases = [
  { id: "start", name: "Ausgangsposition", t0: 0, t1: 0.5, cue: "Hände etwas breiter als schulterbreit, Körper bildet eine Linie von Kopf bis Ferse. Bauch und Gesäß fest." },
  { id: "begin", name: "Beginn der Abwärtsbewegung", t0: 0.5, t1: 0.9, cue: "Ellbogen beugen sich nach hinten-außen (etwa 45°), Schulterblätter gleiten zusammen." },
  { id: "down", name: "Absenkphase", t0: 0.9, t1: 1.8, cue: "Kontrolliert absenken, der ganze Körper bewegt sich als Einheit. Einatmen." },
  { id: "bottom", name: "Tiefste Position", t0: 1.8, t1: 2.1, cue: "Brust knapp über dem Boden, Unterarme etwa senkrecht, Kopf in Verlängerung der Wirbelsäule." },
  { id: "up", name: "Hochdrücken", t0: 2.1, t1: 3.2, cue: "Boden wegdrücken, Hüfte steigt gleichzeitig mit der Brust. Ausatmen." },
  { id: "end", name: "Endposition", t0: 3.2, t1: DUR, cue: "Arme gestreckt ohne Durchdrücken, Schulterblätter auseinander, Brett halten." },
];

const BASE = { depth: 1, sag: 0, sagFall: 0.72, flare: 40, head: -12, wide: 0 };

/** Testfall für die Kollisionsprüfung: Hüfte hängt bis unten voll durch – sie geht durch den Boden */
export const testFault = {
  id: "test", name: "Test: Hüfte im Boden", p: { sag: 9, sagFall: 0 }, test: true, marks: [],
  cause: "Testfall „Kollision erzwingen“: Die Hüfte ist absichtlich unter die Bodenhöhe programmiert.",
};

export const faults = [
  {
    id: "sag", name: "Hüfte hängt durch", p: { sag: 9 },
    marks: [["hip", "Hüfte sinkt ab"]],
    text: "Die Körperspannung fehlt, die Hüfte hängt nach unten und die Lendenwirbelsäule überstreckt. Bauch und Gesäß anspannen, notfalls auf den Knien üben.",
  },
  {
    id: "flare", name: "Ellbogen weit abgespreizt", p: { flare: 82, wide: 0.07 },
    marks: [["elbowL", "Ellbogen im 90°-Winkel"], ["elbowR", ""]],
    text: "Die Ellbogen zeigen seitlich weg, Oberarme stehen fast quer zum Rumpf. Das belastet das Schultergelenk. Ellbogen etwa 45° zum Körper führen.",
  },
  {
    id: "head", name: "Kopf hängt", p: { head: 32 },
    marks: [["head", "Nacken knickt ab"]],
    text: "Der Kopf fällt nach unten, die Halswirbelsäule beugt sich. Blick auf den Boden knapp vor den Händen, Kopf in Verlängerung des Rückens.",
  },
  {
    id: "partial", name: "Halbe Bewegung", p: { depth: 0.42 },
    marks: [["chest", "Brust bleibt weit oben"]],
    text: "Nur die obere Hälfte der Bewegung wird ausgeführt. Brust und Trizeps arbeiten nicht über den ganzen Bewegungsumfang. Tiefer gehen, ggf. erleichterte Variante wählen.",
  },
];

export function depthAt(t) {
  if (t < 0.5) return 0;
  if (t < 1.8) return mj((t - 0.5) / 1.3);
  if (t < 2.1) return 1;
  if (t < 3.2) return 1 - mj((t - 2.1) / 1.1);
  return 0;
}

let cache = null;

function setup(P) {
  if (cache && cache.P === P) return cache;
  const rig = P.rig, R = rig.rest, fig = P.fig;
  const pf = 32;                                                      // zusätzliche Streckung im Sprunggelenk
  const bx = 0.085, zB = -0.98;
  const legVec = R.thighL.p.clone().sub(R.footL.p).multiplyScalar(0.9985);
  const pelvisFromHip = R.pelvis.p.clone().sub(R.thighL.p);
  const r = R.armL.p.clone().add(R.armR.p).multiplyScalar(0.5).sub(R.pelvis.p);
  const chestR = fig.chest.clone().sub(R.pelvis.p);
  // Körperlage zu Brettwinkel a (° über der Waagrechten): Becken, Schulter, Brustbein
  const body = (a, sag = 0) => {
    const beta = 90 - a;
    const balls = {}, ankles = {};
    for (const s of ["L", "R"]) {
      balls[s] = V(sideSign(s) * bx + sideSign(s) * 0.03, P.m[s].ball.y, zB);      // Zehengrundgelenk in Ruhehöhe: Zehen liegen flach auf
      ankles[s] = P.footXform(s, { at: balls[s], out: 6, pitch: beta - pf }).ankle;
    }
    const A = ankles.L;
    const H = A.clone().add(legVec.clone().applyAxisAngle(AX.X, (beta + sag) * DEG));
    const pelvis = H.clone().add(pelvisFromHip);
    pelvis.x = 0;
    return { beta, pelvis, balls, shoulder: pelvis.clone().add(r.clone().applyAxisAngle(AX.X, beta * DEG)), chest: pelvis.clone().add(chestR.clone().applyAxisAngle(AX.X, beta * DEG)) };
  };
  // Unten: Brustbein 5 cm über dem Boden
  let lo = 0, hi = 40;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (body(m).chest.y > 0.05) hi = m; else lo = m; }
  const aBottom = (lo + hi) / 2;
  const SB = body(aBottom).shoulder;
  const zHand = SB.z - 0.035, hxBase = 0.262;
  const lift = 0;                                     // Auflagepunkt der Handfläche liegt auf dem Boden (hand.js)
  const handDir = (s) => V(sideSign(s) * Math.sin(12 * DEG), 0, Math.cos(12 * DEG));
  const palm = V(0, -1, 0);
  const grip = {}, off = {};
  for (const s of ["L", "R"]) {
    off[s] = P.flat(s).off;
    grip[s] = off[s].clone().applyQuaternion(frameRot(P.m[s].hand0, P.m[s].palm0, handDir(s), palm));
  }
  // Oben: Arme fast gestreckt (Reichweite Schulter → Handgelenk)
  const reach = 0.975 * (rig.len.armL + rig.len.foreL);
  const wristL = V(hxBase, lift, zHand).sub(grip.L);
  lo = aBottom; hi = 45;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    const S = body(m).shoulder.clone().add(V(R.armL.p.x, 0, 0));
    if (S.distanceTo(wristL) > reach) hi = m; else lo = m;
  }
  const aTop = (lo + hi) / 2;
  return (cache = { P, body, aBottom, aTop, zHand, hxBase, lift, handDir, palm, grip, off, pf, r });
}

export function pose(P, t, T, fault) {
  const prm = { ...BASE, ...(fault ? fault.p : {}) };
  const C = setup(P), rig = P.rig;
  const s = depthAt(t) * prm.depth;
  const a = lerp(C.aTop, C.aBottom, s) + wobble(T, 4) * 0.15 * (1 - s);
  const B = C.body(a);
  let qp, qc, pelvisPos = B.pelvis;
  if (prm.sag) {
    // Hüfte sinkt: Beine kippen um die Knöchel nach unten, Rumpf verbindet Hüfte und (gehaltene) Schulter.
    // Nach unten hin weniger Durchhang: In der Tiefe liegt die Hüfte auf dem Boden auf, statt hindurchzugehen
    const sag = prm.sag * (1 - prm.sagFall * s);
    const Bs = C.body(a, sag);
    pelvisPos = Bs.pelvis;
    const v = B.shoulder.clone().sub(Bs.pelvis);
    const ang = Math.atan2(v.z, v.y) / DEG - Math.atan2(C.r.z, C.r.y) / DEG;
    qp = qa(AX.X, ang + sag * 0.9);
    qc = qa(AX.X, ang - sag * 0.35);
  } else {
    qp = qa(AX.X, B.beta);
    qc = qa(AX.X, B.beta);
  }
  const feet = {};
  for (const sd of ["L", "R"]) feet[sd] = { at: B.balls[sd], out: 6, pitch: B.beta - C.pf, pole: V(0, -1, 0.15), toes: 0 };
  const flare = prm.flare * DEG;
  const arms = {};
  for (const sd of ["L", "R"]) {
    const sg = sideSign(sd);
    const contact = V(sg * (C.hxBase + prm.wide), C.lift, C.zHand + prm.wide * 0.6);
    arms[sd] = { bar: contact, grip: C.off[sd], dir: C.handDir(sd), palm: C.palm, pole: V(sg * Math.sin(flare), 0.25, -Math.cos(flare)) };
  }
  const breath = t < 1.8 ? ramp(t, 0.5, 1.8) : t < 2.1 ? 1 : t < 3.2 ? 1 - ramp(t, 2.1, 3.2) : 0;
  const prot = lerp(7, -6, s);
  P.apply({
    pelvis: { pos: pelvisPos, q: qp },
    chest: qc.clone().multiply(qa(AX.X, -breath * 0.6)),
    spine: [0.33, 0.68],
    head: qc.clone().multiply(qa(AX.X, prm.head + 4 * s)),
    feet,
    clav: { L: [0.5 * breath, prot], R: [0.5 * breath, prot] },
    arms,
    grip: { L: "flach", R: "flach" },
    eyes: V(0, 0, C.zHand + 0.6), blink: blink(T),
  });
  const contacts = [];
  for (const sd of ["L", "R"]) {
    contacts.push({ x: arms[sd].bar.x, z: arms[sd].bar.z + 0.03, h: 0, len: 0.22, wid: 0.12, rot: sideSign(sd) * 12 * DEG, o: 0.55 });
    const toe = rig.pos("toe" + sd);
    contacts.push({ x: toe.x, z: toe.z + 0.02, h: 0, len: 0.12, wid: 0.1, rot: 0, o: 0.5 });
  }
  // Körperschatten unter dem Rumpf (Höhe = Brustabstand)
  const ch = rig.pos("spine2");
  contacts.push({ x: 0, z: ch.z - 0.25, h: Math.max(0, ch.y - 0.22), len: 1.1, wid: 0.42, rot: 0, o: 0.32, reach: 0.4 });
  return {
    s, lean: B.beta,
    contacts,
    marks: {
      hip: rig.pos("pelvis").add(V(0, -0.14, 0)),
      elbowL: P.out.elbow.L, elbowR: P.out.elbow.R,
      head: rig.pos("head").add(V(0, -0.05, 0.08)),
      chest: rig.pos("spine2").add(V(0, -0.16, 0)),
    },
  };
}

export function muscles(t, fault) {
  const s = depthAt(t) * ((fault && fault.p.depth) || 1);
  const up = smoothSteps(t, [[0, 0.8], [2.1, 1], [3.2, 0.8]]);
  return {
    chest: 0.25 + 0.75 * s * up, triceps: 0.3 + 0.6 * s * up, delts: 0.3 + 0.55 * s * up, core: 0.6 + 0.15 * s,
    glutes: 0.3, quads: 0.35, upback: 0.2 + 0.15 * s, forearms: 0.25, lowback: 0.15, hams: 0.12, calves: 0.15, biceps: 0.1,
  };
}
