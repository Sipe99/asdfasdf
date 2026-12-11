/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · Kniebeuge (Körpergewicht, Arme als Gegengewicht nach vorn)
   Biomechanik: Füße schulterbreit, Zehen 15–20° nach außen; Knie folgen der
   Zehenrichtung; Schienbeinwinkel bis ~34° (Sprunggelenk-Dorsalflexion);
   Hüftgelenk in der Tiefe knapp unter Kniehöhe; Rumpfneigung ergibt sich aus
   dem Gleichgewicht (Körperschwerpunkt über der Fußmitte); Fersen bleiben am Boden.
   ───────────────────────────────────────────────────────────────────────────── */
import { V, AX, qa, DEG, clamp, lerp, mj, ramp, stance, midfoot, balance, footBlobs, wobble, blink, headQ, blendGrip, sideSign, smoothSteps } from "./common.js";

const DUR = 4.6;

export const info = {
  id: "squat",
  name: "Kniebeuge",
  short: "Kniebeuge",
  sub: "Körpergewicht · Arme als Gegengewicht",
  duration: DUR,
  camera: { az: 38, el: 6 },
  primary: ["quads", "glutes"],
  secondary: ["hams", "core", "lowback", "calves"],
};

export const phases = [
  { id: "start", name: "Ausgangsposition", t0: 0, t1: 0.6, cue: "Füße etwa schulterbreit, Zehen leicht nach außen. Rumpf anspannen, einatmen." },
  { id: "begin", name: "Beginn der Abwärtsbewegung", t0: 0.6, t1: 1.15, cue: "Hüfte und Knie beugen gleichzeitig. Gewicht auf dem ganzen Fuß." },
  { id: "down", name: "Absenkphase", t0: 1.15, t1: 2.2, cue: "Kontrolliert absenken. Knie zeigen in Richtung der Zehen, Rücken bleibt gerade." },
  { id: "bottom", name: "Tiefste Position", t0: 2.2, t1: 2.6, cue: "Oberschenkel etwa waagrecht oder tiefer, Fersen fest am Boden." },
  { id: "up", name: "Aufwärtsbewegung", t0: 2.6, t1: 3.8, cue: "Durch die ganze Fußsohle drücken, Hüfte und Knie strecken gemeinsam. Ausatmen." },
  { id: "end", name: "Endposition", t0: 3.8, t1: DUR, cue: "Aufrecht stehen, Hüfte ganz gestreckt, Knie nicht durchdrücken." },
];

const BASE = { depth: 1, shin: 34, hipBelow: 0.03, knees: 4, heel: 0, wink: 4, lumbar: 3, out: 18, x: 0.165, z: -0.075, target: 0.58, headFollow: 0.42 };

/** Testfall für die Kollisionsprüfung: Knie absichtlich so weit nach innen, dass sich die Beine überschneiden */
export const testFault = {
  id: "test", name: "Test: Knie durchdringen sich", p: { knees: -26 }, test: true, marks: [],
  cause: "Testfall „Kollision erzwingen“: Die Knie sind absichtlich so weit nach innen programmiert, dass sich die Beine überschneiden.",
};

export const faults = [
  {
    id: "valgus", name: "Knie fallen nach innen", p: { knees: -8 },     // Knie deutlich innerhalb der Füße (8 cm je Seite), berühren sich aber nicht
    marks: [["kneeL", "Knie kippt nach innen"], ["kneeR", ""]],
    text: "Die Knie wandern nach innen statt über die Zehen. Das belastet Knieband und Kniescheibe. Knie aktiv nach außen schieben, Fußgewölbe halten.",
  },
  {
    id: "heels", name: "Fersen heben ab", p: { heel: 15, shin: 43, target: 0.78 },
    marks: [["heelL", "Ferse hebt ab"], ["heelR", ""]],
    text: "Das Gewicht rutscht auf die Fußballen, die Knie schieben weit nach vorn. Oft fehlt Beweglichkeit im Sprunggelenk. Gewicht auf die ganze Sohle, ggf. weniger tief oder Fersen leicht erhöhen.",
  },
  {
    id: "round", name: "Runder unterer Rücken", p: { wink: 24, lumbar: 26, headFollow: 0.7 },
    marks: [["lowback", "Becken kippt, Rücken rundet sich"]],
    text: "In der Tiefe kippt das Becken nach hinten und die Lendenwirbelsäule beugt sich. Nur so tief gehen, wie der Rücken gerade bleibt; Rumpf vorher anspannen.",
  },
  {
    id: "shallow", name: "Zu wenig Tiefe", p: { depth: 0.48 },
    marks: [["hip", "Hüfte bleibt hoch"]],
    text: "Die Bewegung endet weit über der Waagrechten. Gesäß und Oberschenkel arbeiten nur im oberen Bereich. Tiefer gehen, soweit Rücken und Fersen es erlauben.",
  },
  {
    id: "lean", name: "Oberkörper kippt nach vorn", p: { shin: 13 },
    marks: [["chest", "Brust fällt nach vorn"]],
    text: "Die Knie bleiben hinten, dafür muss der Oberkörper weit nach vorn kippen, um das Gleichgewicht zu halten. Das verlagert die Last auf den unteren Rücken. Knie dürfen nach vorn wandern.",
  },
];

/** Tiefe 0 (stehend) … 1 (tiefste Position) */
export function depthAt(t) {
  if (t < 0.6) return 0;
  if (t < 2.2) return mj((t - 0.6) / 1.6);
  if (t < 2.6) return 1;
  if (t < 3.8) return 1 - mj((t - 2.6) / 1.2);
  return 0;
}

export function pose(P, t, T, fault) {
  const prm = { ...BASE, ...(fault ? fault.p : {}) };
  const s = depthAt(t) * prm.depth;
  const rig = P.rig, L1 = rig.len.thighL, L2 = rig.len.calfL;
  const feet = stance(P, { x: prm.x, z: prm.z, out: prm.out });
  const heelAt = (k) => prm.heel * ramp(k, 0.35, 1);
  const shinAt = (k) => lerp(2, prm.shin, 1 - Math.pow(1 - k, 1.6)) * DEG;
  // Knie- und Hüftgeometrie je Seite
  const geo = (k) => {
    const res = {};
    for (const sd of ["L", "R"]) {
      const F = { ...feet[sd], pitch: heelAt(k) };
      const fx = P.footXform(sd, F);
      const kdir = V(0, 0, 1).applyQuaternion(fx.qy).applyAxisAngle(AX.Y, sideSign(sd) * prm.knees * k * DEG);
      const th = shinAt(k);
      const K = fx.ankle.clone().addScaledVector(kdir, Math.sin(th) * L2).addScaledVector(AX.Y, Math.cos(th) * L2);
      res[sd] = { F, K, kdir, ankle: fx.ankle };
    }
    return res;
  };
  // Hüfte aus Knie und Oberschenkelwinkel (in der Ebene aus Hochachse und Blickrichtung; seitlicher
  // Versatz Hüfte–Knie wird herausgerechnet, so bleibt die Oberschenkellänge exakt)
  const g = geo(s), hx = rig.rest.thighL.p.x;
  const phiB = Math.acos(clamp(-prm.hipBelow / L1, -1, 1)) / DEG;     // Endwinkel: Hüfte knapp unter Knie
  const phi = lerp(4, phiB, s) * DEG;
  let yH = 0, zH = 0;
  for (const sd of ["L", "R"]) {
    const K = g[sd].K, dx = sideSign(sd) * hx - K.x;
    const Lv = Math.sqrt(Math.max(1e-6, L1 * L1 - dx * dx));
    yH += (K.y + Lv * Math.cos(phi)) / 2;
    zH += (K.z - Lv * Math.sin(phi)) / 2;
  }
  for (const sd of ["L", "R"]) { feet[sd] = { ...g[sd].F, pole: g[sd].kdir }; }
  // Mikrobewegung im Stand, Atmung (einatmen oben, Luft halten unten, ausatmen beim Hochkommen)
  const still = 1 - clamp(s * 4, 0, 1);
  const pelvisPos = V(wobble(T, 1) * 0.004 * still, yH, zH + wobble(T, 2) * 0.003 * still);
  const breath = t < 0.6 ? ramp(t, 0, 0.6) : t < 2.6 ? 1 : t < 3.8 ? 1 - ramp(t, 2.6, 3.8) : 0;
  const armK = ramp(s, 0.0, 0.62);
  const elev = lerp(6, 86, armK);
  const palmFor = (sd) => V(-sideSign(sd), 0, 0).lerp(V(0, -1, 0), ramp(armK, 0.2, 0.9)).normalize();
  const build = (lam) => {
    const qc = qa(AX.X, lam + prm.lumbar * s - breath * 1.2);
    const arm = (sd) => ({ fk: [elev, 9 + 4 * armK, 0], elbow: lerp(12, 5, armK), world: true, palm: palmFor(sd) });
    return {
      pelvis: { pos: pelvisPos, q: qa(AX.X, lam - prm.wink * s) },
      chest: qc, spine: [0.3, 0.66],
      head: headQ(qc, prm.headFollow, 4 + 4 * s),
      feet,
      clav: { L: [1.2 * breath + 4 * armK, 2 + 4 * armK], R: [1.2 * breath + 4 * armK, 2 + 4 * armK] },
      arms: { L: arm("L"), R: arm("R") },
      grip: { L: blendGrip("locker", "offen", armK), R: blendGrip("locker", "offen", armK) },
      eyes: V(0, 0.2, 4), blink: blink(T),
    };
  };
  // Im Stand liegt der Schwerpunkt knapp vor dem Sprunggelenk, in der Tiefe über der Fußmitte
  const target = midfoot(P, feet, s < 0.5 ? lerp(0.42, 0.58, ramp(s, 0, 0.5)) : lerp(0.58, prm.target, ramp(s, 0.5, 1)));
  const lam0 = 46 * Math.pow(s, 1.15);
  const lam = balance(P, build, target, lam0, lam0 + 4, -6, 78);
  return {
    s, lean: lam,
    contacts: footBlobs(P),
    marks: {
      kneeL: P.out.knee.L, kneeR: P.out.knee.R,
      heelL: P.rig.pos("footL").setY(0.03), heelR: P.rig.pos("footR").setY(0.03),
      lowback: P.rig.pos("spine0").add(V(0, 0, -0.12).applyQuaternion(qa(AX.X, lam))),
      hip: P.rig.pos("pelvis").add(V(0, 0, -0.14)),
      chest: P.rig.pos("spine2").add(V(0, 0.05, 0.14).applyQuaternion(qa(AX.X, lam))),
    },
  };
}

/** Muskelaktivität 0…1 je Gruppe (Richtwerte nach EMG-Studien, vereinfacht) */
export function muscles(t, fault) {
  const s = depthAt(t) * ((fault && fault.p.depth) || 1);
  const k = smoothSteps(t, [[0, 0.8], [2.6, 1], [3.8, 0.8]]);            // Aufwärtsphase (konzentrisch) etwas stärker
  return {
    quads: 0.12 + 0.88 * s * k, glutes: 0.08 + 0.9 * Math.pow(s, 1.3) * k, hams: 0.08 + 0.42 * s * k,
    calves: 0.12 + 0.2 * s, core: 0.4 + 0.3 * s, lowback: 0.2 + 0.45 * s, delts: 0.08 + 0.3 * ramp(s, 0.05, 0.75),
    upback: 0.1 + 0.15 * s, chest: 0.05, biceps: 0.03, triceps: 0.03, forearms: 0.04,
  };
}
