/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · Bizepscurl (Kurzhanteln, beidarmig, Untergriff)
   Biomechanik: Oberarme hängen nahezu senkrecht am Rumpf, nur der Unterarm
   bewegt sich (Ellbogenbeugung ~12° → ~140°); Handflächen zeigen nach vorn bzw.
   oben (Supination); Handgelenke gerade. Die Hanteln (je 12 kg) verschieben den
   Schwerpunkt nach vorn – der Körper gleicht über die Sprunggelenke minimal aus.
   ───────────────────────────────────────────────────────────────────────────── */
import { Quaternion } from "three";
import { V, AX, qa, DEG, clamp, lerp, mj, ramp, stance, midfoot, balance, footBlobs, wobble, blink, headQ, sideSign, smoothSteps } from "./common.js";

const DUR = 4.2;

export const info = {
  id: "curl",
  name: "Bizepscurl",
  short: "Bizepscurl",
  sub: "Kurzhanteln · Untergriff, beidarmig",
  duration: DUR,
  camera: { az: 40, el: 6 },
  equipment: ["dumbbells"],
  primary: ["biceps"],
  secondary: ["forearms", "delts", "core"],
  load: 0.16,                                       // je Hantel 12 kg bei 75 kg Körpermasse
};

export const phases = [
  { id: "start", name: "Ausgangsposition", t0: 0, t1: 0.5, cue: "Aufrecht stehen, Hanteln im Untergriff, Arme fast gestreckt, Ellbogen nah am Körper." },
  { id: "up", name: "Beugen", t0: 0.5, t1: 1.7, cue: "Unterarme heben die Hanteln, die Ellbogen bleiben an der Seite. Ausatmen." },
  { id: "top", name: "Obere Position", t0: 1.7, t1: 2.1, cue: "Hanteln vor den Schultern, Bizeps kurz anspannen, Handgelenke gerade." },
  { id: "down", name: "Absenken", t0: 2.1, t1: 3.7, cue: "Langsam absenken – etwa doppelt so lang wie das Heben. Einatmen." },
  { id: "end", name: "Endposition", t0: 3.7, t1: DUR, cue: "Arme fast gestreckt, Spannung halten, nicht durchschwingen." },
];

const BASE = { lo: 12, hi: 142, elev: 10, hang: 10, swing: 0, wrist: 0 };

/** Testfall für die Kollisionsprüfung: Hanteln hängen zu nah am Körper – die inneren Köpfe stecken in den Oberschenkeln */
export const testFault = {
  id: "test", name: "Test: Hanteln im Oberschenkel", p: { hang: 1 }, test: true, marks: [],
  cause: "Testfall „Kollision erzwingen“: Die Arme hängen absichtlich zu nah am Körper.",
};

export const faults = [
  {
    id: "swing", name: "Schwung aus dem Rücken", p: { swing: 16 },
    marks: [["lowback", "Oberkörper schwingt zurück"]],
    text: "Der Oberkörper lehnt sich zurück und holt Schwung, die Hüfte schiebt nach vorn. Der Bizeps wird entlastet, der untere Rücken belastet. Leichteres Gewicht, Oberkörper ruhig halten.",
  },
  {
    id: "elbows", name: "Ellbogen wandern nach vorn", p: { elev: 50 },
    marks: [["elbowL", "Ellbogen verlässt die Seite"], ["elbowR", ""]],
    text: "Die Oberarme heben sich nach vorn, der vordere Schultermuskel übernimmt. Oben entlastet das den Bizeps. Ellbogen seitlich am Körper fixieren.",
  },
  {
    id: "partial", name: "Unvollständige Bewegung", p: { lo: 55, hi: 112 },
    marks: [["handL", "Arme werden nie gestreckt"]],
    text: "Die Hanteln werden weder ganz abgesenkt noch ganz hochgeführt. Der Bizeps arbeitet nur im mittleren Bereich. Volle Bewegung mit kontrolliertem Tempo.",
  },
  {
    id: "wrist", name: "Handgelenke knicken ein", p: { wrist: 34, hi: 124 },     // eingerollt stößt die Hantel früher an die Brust
    marks: [["handL", "Handgelenk gebeugt"]],
    text: "Die Handgelenke rollen ein, die Unterarmbeuger übernehmen einen Teil der Arbeit. Handgelenke neutral halten, Gewicht verringern.",
  },
];

/** Beugung 0 (unten) … 1 (oben) */
export function flexAt(t) {
  if (t < 0.5) return 0;
  if (t < 1.7) return mj((t - 0.5) / 1.2);
  if (t < 2.1) return 1;
  if (t < 3.7) return 1 - mj((t - 2.1) / 1.6);
  return 0;
}

export function pose(P, t, T, fault) {
  const prm = { ...BASE, ...(fault ? fault.p : {}) };
  const f = flexAt(t), rig = P.rig;
  const feet = stance(P, { x: 0.11, z: -0.07, out: 9 });
  // Schwung: Knie-Dip vor dem Hochziehen, Rücklage während der Beugung
  const swing = prm.swing ? prm.swing * Math.sin(Math.PI * clamp((t - 0.45) / 1.6, 0, 1)) : 0;
  const dip = prm.swing ? 0.025 * Math.sin(Math.PI * clamp((t - 0.3) / 0.6, 0, 1)) : 0;
  const elbow = lerp(prm.lo, prm.hi, f);
  // hängend leicht vor den Oberschenkeln: die inneren Hantelköpfe (Ø 13 cm) liegen an, statt einzutauchen
  // (Kollisionsprüfung, physics/monitor.js)
  const elev = lerp(prm.hang, prm.elev, f) + swing * 0.5;
  const breath = t < 0.5 ? 1 : t < 1.7 ? 1 - ramp(t, 0.5, 1.7) : t < 2.1 ? 0 : t < 3.7 ? ramp(t, 2.1, 3.7) : 1;
  const L1 = rig.len.thighL, L2 = rig.len.calfL;
  const standY = rig.rest.pelvis.p.y - 0.004 - dip;
  const build = (dz) => {
    const qc = qa(AX.X, -swing - breath * 0.8);
    const arm = () => ({ fk: [elev, 10, 6], elbow, supine: true, wristFlex: prm.wrist * f });
    return {
      pelvis: { pos: V(wobble(T, 3) * 0.003, standY, -0.02 + dz), q: qa(AX.X, -swing * 0.7) },
      chest: qc, spine: [0.3, 0.66],
      head: headQ(qc, 0.3, 2),
      feet: { L: { ...feet.L, pole: V(0.15, 0, 1) }, R: { ...feet.R, pole: V(-0.15, 0, 1) } },
      clav: { L: [0.8 * breath + 2 * f, -2], R: [0.8 * breath + 2 * f, -2] },
      arms: { L: arm("L"), R: arm("R") },
      grip: { L: "hantel", R: "hantel" },
      eyes: V(0, 1.5, 3), blink: blink(T),
    };
  };
  // Gleichgewicht über die Sprunggelenke (Becken verschiebt sich, Füße bleiben)
  const db = () => {
    const out = [];
    for (const sd of ["L", "R"]) out.push({ p: handGrip(P, sd), m: info.load });
    return out;
  };
  const target = midfoot(P, feet, 0.42);
  const dz = balance(P, build, target, 0, 0.01, -0.09, 0.09, db);
  const dumbbells = [];
  for (const sd of ["L", "R"]) {
    const g = handGrip(P, sd);
    const hq = rig.b["hand" + sd].getWorldQuaternion(new Quaternion()).multiply(rig.rest["hand" + sd].q.clone().invert());
    const axis = P.m[sd].across0.clone().applyQuaternion(hq);
    const up = P.m[sd].palm0.clone().applyQuaternion(hq);
    dumbbells.push({ pos: g, axis, up });
  }
  return {
    s: f, lean: -swing, dz,
    equip: { dumbbells },
    contacts: footBlobs(P),
    load: dumbbells.map((d) => ({ p: d.pos, m: info.load })),
    marks: {
      lowback: rig.pos("spine0").add(V(0, 0, -0.13)),
      elbowL: P.out.elbow.L, elbowR: P.out.elbow.R,
      handL: rig.pos("handL").add(V(0.05, 0, 0)),
    },
  };
}

/** Greifpunkt (Hantelgriffmitte) der Hand in der aktuellen Pose */
export function handGrip(P, sd) {
  const rig = P.rig;
  const hq = rig.b["hand" + sd].getWorldQuaternion(new Quaternion()).multiply(rig.rest["hand" + sd].q.clone().invert());
  return rig.pos("hand" + sd).add(P.cyl(sd, "hantel").off.clone().applyQuaternion(hq));
}

export function muscles(t, fault) {
  const f = flexAt(t);
  const lift = smoothSteps(t, [[0, 0], [0.5, 1], [2.1, 0]]);              // 1 beim Heben (konzentrisch)
  const load = Math.sin(Math.PI * clamp(f, 0, 1));                          // Drehmoment am Ellbogen, am größten bei 90°
  const sw = fault && fault.id === "swing";
  return {
    biceps: 0.2 + 0.4 * f + 0.4 * load * (0.8 + 0.2 * lift), forearms: 0.45 + 0.3 * f,
    delts: 0.12 + 0.18 * f + (fault && fault.id === "elbows" ? 0.4 * f : 0), core: 0.3, upback: 0.15, triceps: 0.06,
    lowback: sw ? 0.6 * f + 0.2 : 0.18, chest: 0.05, glutes: sw ? 0.4 : 0.1, quads: 0.12, hams: 0.1, calves: 0.12,
  };
}
