/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · Kreuzheben (konventionell, Langhantel 60 kg)
   Biomechanik: Stange senkrecht über der Fußmitte (gerade Stangenbahn); Arme
   gestreckt, Schultern zu Beginn knapp vor der Stange; Rücken neutral (Becken und
   Brustkorb drehen gemeinsam); erst strecken die Knie (Schienbein wird senkrecht,
   bevor die Stange die Knie passiert), dann die Hüfte. Hüfthöhe und Rumpfwinkel
   folgen geometrisch aus Kniestellung und Schulterziel (Zwei-Glieder-Kette
   Unterschenkel–Oberschenkel–Rumpf).
   ───────────────────────────────────────────────────────────────────────────── */
import { Quaternion } from "three";
import { V, AX, qa, DEG, clamp, lerp, mj, ramp, stance, midfoot, footBlobs, wobble, blink, headQ, sideSign, smoothSteps } from "./common.js";
import { twoBone, frameRot } from "../pose.js";
import { BAR } from "../equipment.js";

const DUR = 5.6;

export const info = {
  id: "deadlift",
  name: "Kreuzheben",
  short: "Kreuzheben",
  sub: "Langhantel · konventioneller Stand",
  duration: DUR,
  camera: { az: -62, el: 8 },
  equipment: ["barbell"],
  primary: ["glutes", "hams", "lowback"],
  secondary: ["quads", "upback", "forearms", "core"],
  load: 0.8,                                     // Hantelmasse relativ zur Körpermasse (60 kg / 75 kg)
};

export const phases = [
  { id: "start", name: "Ausgangsposition", t0: 0, t1: 0.7, cue: "Stange über der Fußmitte, Schienbeine an der Stange, Schultern knapp davor. Rücken gerade, Rumpf fest." },
  { id: "break", name: "Anheben vom Boden", t0: 0.7, t1: 1.3, cue: "Beine drücken den Boden weg. Stange bleibt nah am Schienbein, der Rückenwinkel ändert sich kaum." },
  { id: "pull", name: "Zug über das Knie", t0: 1.3, t1: 2.2, cue: "Hat die Stange die Knie passiert, schiebt die Hüfte nach vorn. Stange gleitet an den Oberschenkeln hoch." },
  { id: "lock", name: "Endposition", t0: 2.2, t1: 2.8, cue: "Aufrecht stehen, Hüfte und Knie gestreckt, Schultern hinten. Nicht nach hinten lehnen." },
  { id: "lower", name: "Absenken", t0: 2.8, t1: 4.4, cue: "Erst die Hüfte nach hinten schieben, Stange an den Oberschenkeln entlang. Unterhalb der Knie die Knie beugen." },
  { id: "set", name: "Ablegen", t0: 4.4, t1: DUR, cue: "Stange kontrolliert absetzen, Griff kurz lösen und neu fassen, Position ausrichten." },
];

const BASE = { th0: 12, knee: 0.42, lead: 7, drift: 0, wink: 0, lumbar: 0, lock: 0, headUp: 0 };

export const faults = [
  {
    id: "round", name: "Runder Rücken", p: { wink: 14, lumbar: 24, headUp: -8 },
    marks: [["lowback", "Lendenwirbelsäule beugt sich"]],
    text: "Becken kippt nach hinten, der Rücken rundet sich unter Last. Das erhöht die Scherkräfte auf die Bandscheiben. Rücken vor dem Anheben fest machen, Brust raus, Gewicht verringern.",
  },
  {
    id: "drift", name: "Stange weit vom Körper", p: { drift: 0.085 },
    marks: [["bar", "Stange schwingt nach vorn"]],
    text: "Die Stange entfernt sich von den Beinen. Der Hebel am unteren Rücken wird größer, die Last kippt auf die Zehen. Stange am Körper entlangführen, Latissimus anspannen.",
  },
  {
    id: "hips", name: "Hüfte schießt zuerst hoch", p: { knee: 0.12, lead: 12 },
    marks: [["hip", "Hüfte steigt, Stange kaum"]],
    text: "Die Knie strecken zu früh, die Hüfte steigt, während die Stange am Boden klebt. Der Rücken muss dann fast waagrecht allein ziehen. Beine und Hüfte gemeinsam strecken.",
  },
  {
    id: "lean", name: "Überstrecken oben", p: { lock: -12 },
    marks: [["lowback", "Hohlkreuz in der Endposition"]],
    text: "Oben wird der Oberkörper nach hinten gelehnt und die Lendenwirbelsäule überstreckt. Endposition ist aufrechtes Stehen mit fester Gesäßmuskulatur.",
  },
];

/** Stangen-Fortschritt 0 (Boden) … 1 (oben) */
export function liftAt(t) {
  if (t < 0.7) return 0;
  if (t < 2.2) return mj((t - 0.7) / 1.5);
  if (t < 2.8) return 1;
  if (t < 4.4) return 1 - mj((t - 2.8) / 1.6);
  return 0;
}

/** Schließgrad der Hände: beim Ablegen kurz lösen (Daumen zuerst) und neu fassen, sonst geschlossen */
export function gripAt(t) {
  if (t < 4.75) return 1;
  if (t < 5.05) return 1 - 0.7 * mj((t - 4.75) / 0.3);
  if (t < 5.2) return 0.3;
  return 0.3 + 0.7 * mj((t - 5.2) / 0.4);
}

let cache = null;

function setup(P) {
  if (cache && cache.P === P) return cache;
  const rig = P.rig, R = rig.rest;
  const feet = stance(P, { x: 0.105, z: -0.07, out: 10 });
  const zBar = midfoot(P, feet, 0.62) + 0.017;                       // Stange über der Fußmitte, Schienbein berührt sie gerade
  const gw = 0.255;                                                  // Griffbreite je Seite (Hände knapp außerhalb der Beine)
  const handDir = V(0, -1, -0.06).normalize(), palm = V(0, 0, -1);   // Obergriff: Handrücken nach vorn
  // Griffpunkt in der Hand (Stange liegt in den Fingern über den Grundgelenken, Hautkontakt siehe hand.js)
  const off = { L: P.cyl("L", "stange").off, R: P.cyl("R", "stange").off };
  const grip = off.L.clone().applyQuaternion(frameRot(P.m.L.hand0, P.m.L.palm0, handDir, palm));
  const reach = 0.986 * (rig.len.armL + rig.len.foreL);
  const shoulderMid = R.armL.p.clone().add(R.armR.p).multiplyScalar(0.5);
  const r = shoulderMid.clone().sub(R.pelvis.p);                    // Rumpfvektor Hüfte → Schulter (Ruhe)
  const ankle = {};
  for (const s of ["L", "R"]) ankle[s] = P.footXform(s, feet[s]).ankle;
  return (cache = { P, feet, zBar, gw, handDir, palm, grip, off, reach, r, rLen: r.length(), psi0: Math.atan2(r.z, r.y), ankle });
}

/** Knie (Mitte beider Seiten) aus Schienbeinwinkel */
function knees(P, C, th, s) {
  const L2 = P.rig.len.calfL, out = {};
  for (const sd of ["L", "R"]) {
    const kdir = V(0, 0, 1).applyAxisAngle(AX.Y, sideSign(sd) * (10 + 6) * DEG);
    out[sd] = { K: C.ankle[sd].clone().addScaledVector(kdir, Math.sin(th) * L2).addScaledVector(AX.Y, Math.cos(th) * L2), kdir };
  }
  return out;
}

export function pose(P, t, T, fault) {
  const prm = { ...BASE, ...(fault ? fault.p : {}) };
  const C = setup(P), rig = P.rig, L1 = rig.len.thighL;
  const p = liftAt(t);
  // Stangenbahn: senkrecht über der Fußmitte (Fehlerbild: bogenförmig nach vorn)
  const zb = C.zBar + prm.drift * Math.sin(Math.PI * clamp(p * 1.1, 0, 1)) + 0.007 * ramp(p, 0.8, 1);   // oben liegt die Stange an der Hose an
  // Kniewinkel: zuerst strecken die Knie (bis die Stange auf Kniehöhe ist), dann die Hüfte
  // (Kniescheibe muss hinter der Stange bleiben: Schienbein kurz senkrecht bis leicht zurück, wenn die Stange am Knie ist)
  const kEnd = prm.knee, kHold = prm.knee + 0.13;
  const th = (p < kEnd ? lerp(prm.th0, -1.5, 1 - (1 - p / kEnd) ** 2) : p < kHold ? -1.5 : lerp(-1.5, 2, ramp(p, kHold, 1))) * DEG;
  const K = knees(P, C, th);
  const hx = rig.rest.thighL.p.x, dx = hx - K.L.K.x;
  const Lv = Math.sqrt(L1 * L1 - dx * dx);
  const kz = (K.L.K.z + K.R.K.z) / 2, ky = (K.L.K.y + K.R.K.y) / 2;
  // Stange oben: Schulter im aufrechten Stand, Arme senkrecht
  const leanW = ramp(p, 0.85, 1), lockLean = prm.lock * leanW;
  const standH = V(0, ky + Lv * Math.cos(3 * DEG), kz - Lv * Math.sin(3 * DEG));
  const standS = standH.clone().add(C.r.clone().applyAxisAngle(AX.X, 0));
  const yTop = standS.y - C.reach - (-C.grip.y);
  const yb = lerp(BAR.plateR, yTop, p);
  const bar = V(0, yb, zb);
  // Schulterziel: Arme gestreckt, zu Beginn leicht nach hinten geneigt (Schulter vor der Stange)
  const alpha = (prm.lead * (1 - ramp(p, 0.15, 0.95)) - 5 * ramp(p, 0.6, 1)) * DEG;   // oben: Arme leicht schräg, Schulter hinter der Stange
  const wrist = bar.clone().sub(C.grip);
  const Starget = wrist.clone().add(V(0, Math.cos(alpha), Math.sin(alpha)).multiplyScalar(C.reach));
  // Rumpf: Kette Knie → Hüfte → Schulter (Hüfte liegt hinter der Linie)
  let lam = 0, H = null, spec = null, lean = 0;          // lean: Zurücklehnen beim Fehlerbild „Überstrecken“ (erst ganz am Schluss)
  const spineQ = (lam) => ({
    qp: qa(AX.X, lam - prm.wink * (1 - p)),
    qc: qa(AX.X, lam + prm.lumbar * (1 - p) + lean * 0.6),
  });
  const solve = (St) => {
    const ik = twoBone(V(0, ky, kz), V(0, St.y, St.z), Lv, C.rLen, V(0, 0, -1));
    H = ik.mid;
    lam = (Math.atan2(St.z - H.z, St.y - H.y) - C.psi0) / DEG + lean;
  };
  const build = () => {
    const { qp, qc } = spineQ(lam);
    const feet = {};
    for (const sd of ["L", "R"]) feet[sd] = { ...C.feet[sd], pole: K[sd].kdir };
    const arm = (sd) => ({ bar: V(sideSign(sd) * C.gw, bar.y, bar.z), grip: C.off[sd], dir: C.handDir, palm: C.palm, pole: V(sideSign(sd) * 0.35, 0, -1) });
    const breath = t < 0.7 ? ramp(t, 0, 0.6) : t < 2.2 ? 1 - ramp(t, 1.9, 2.2) * 0.6 : t < 2.8 ? 0.4 + 0.4 * ramp(t, 2.3, 2.7) : t < 4.4 ? 0.8 : 0.8 - 0.8 * ramp(t, 4.4, 5.0);
    return {
      pelvis: { pos: V(0, H.y, H.z), q: qp },
      chest: qc.clone().multiply(qa(AX.X, -breath * 0.8)),
      spine: [0.3, 0.66],
      head: headQ(qc, lerp(0.62, 0.3, p), -6 * (1 - p) + 3 + prm.headUp * (1 - p)),
      feet,
      clav: { L: [-3 + 1 * breath, -6], R: [-3 + 1 * breath, -6] },           // Schultern zurück und tief („Lat an“)
      arms: { L: arm("L"), R: arm("R") },
      grip: { L: "stange", R: "stange" }, gripClose: gripAt(t),
      eyes: V(0, 0, 3).add(V(0, -1.2 * (1 - p), 0)), blink: blink(T),
    };
  };
  solve(Starget);
  P.apply((spec = build()));
  // Korrektur: tatsächliche Schulterlage (Schlüsselbein, Wirbelsäulenkrümmung) messen und nachführen.
  // Die Korrektur wird aufsummiert, bis die Schulter am Ziel liegt (sonst springt die Figur je nach Durchlaufzahl).
  const shoulderErr = () => { const e = rig.pos("armL").add(rig.pos("armR")).multiplyScalar(0.5).sub(Starget); e.x = 0; return e; };
  const corr = V(0, 0, 0);
  for (let i = 0; i < 6; i++) {
    const err = shoulderErr();
    if (err.length() < 0.0003) break;
    corr.sub(err);
    solve(Starget.clone().add(corr));
    P.apply((spec = build()));
  }
  // Fehlerbild „Überstrecken“: Rumpf lehnt zurück, die Hüfte schiebt nach vorn (Oberschenkel kippt um das Knie),
  // die Stange wandert weich unter die hängenden Arme – alles stetig mit dem Grad des Zurücklehnens
  if (lockLean < 0) {
    lean = lockLean;
    const Kp = V(0, ky, kz);
    H = Kp.clone().add(H.clone().sub(Kp).applyAxisAngle(AX.X, -lockLean * 0.3 * DEG));
    lam += lean;
    P.apply((spec = build()));
    // Stange hängt an gestreckten Armen unter den (zurückgelehnten) Schultern: Armwinkel weich vom Normalverlauf
    // zur hängenden Stellung (Handgelenk 7 cm vor der Schulter), Abstand bleibt immer die Armlänge
    const Sa = rig.pos("armL").add(rig.pos("armR")).multiplyScalar(0.5);
    const ab = lerp(alpha, -Math.asin((0.07 * leanW) / C.reach), mj(leanW));
    bar.set(0, Sa.y - C.reach * Math.cos(ab) + C.grip.y, Sa.z - C.reach * Math.sin(ab) + C.grip.z);
    P.apply((spec = build()));
  }
  const contacts = footBlobs(P);
  for (const sx of [-1, 1]) contacts.push({ x: sx * 0.75, z: bar.z, h: bar.y - BAR.plateR, len: 0.5, wid: 0.16, rot: 0, o: 0.75, reach: 0.3 });
  return {
    s: p, lean: lam,
    equip: { barbell: { pos: bar, axis: V(1, 0, 0) } },
    contacts,
    load: [{ p: bar, m: info.load }],
    marks: {
      lowback: rig.pos("spine0").add(V(0, 0, -0.13).applyQuaternion(qa(AX.X, lam))),
      hip: rig.pos("pelvis").add(V(0, 0.02, -0.15)),
      bar: bar.clone().add(V(0.4, 0, 0)),
      kneeL: P.out.knee.L, kneeR: P.out.knee.R,
    },
  };
}

export function muscles(t) {
  const p = liftAt(t);
  // Anstrengung: Heben 1, oben 0,45, Absenken 0,8, unten 0,55 – mit weichen Übergängen
  const eff = smoothSteps(t, [[0, 0.55], [0.7, 1], [2.2, 0.45], [2.8, 0.8], [4.4, 0.55]]);
  return {
    glutes: (0.3 + 0.6 * Math.sin(Math.PI * clamp(p * 0.9 + 0.1, 0, 1))) * eff + 0.1,
    hams: (0.55 + 0.35 * (1 - Math.abs(p - 0.45) * 1.5)) * eff,
    lowback: 0.7 * eff + 0.15, quads: (0.25 + 0.6 * (1 - p)) * eff, upback: 0.65 * eff + 0.1,
    forearms: 0.85, core: 0.65 * eff + 0.15, calves: 0.25 * eff, delts: 0.2, biceps: 0.15, triceps: 0.12, chest: 0.08,
  };
}
