/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · exercises/common.js – gemeinsame Bausteine der Übungen
   Stand, Gleichgewicht (Körperschwerpunkt über der Unterstützungsfläche),
   Atmung, Mikrobewegungen, Blick, Kontaktschatten, Muskelgruppen.
   ───────────────────────────────────────────────────────────────────────────── */
import { Quaternion } from "three";
import { V, AX, qa, DEG, clamp, lerp, mj, ramp, sideSign } from "../pose.js";

export { V, AX, qa, DEG, clamp, lerp, mj, ramp, sideSign };

/** Muskelgruppen (Reihenfolge = Datenkanäle im Shader) */
export const MUSCLES = [
  { id: "quads", name: "Oberschenkel vorn", latin: "Quadrizeps" },
  { id: "hams", name: "Oberschenkel hinten", latin: "Ischiocrurale Muskeln" },
  { id: "glutes", name: "Gesäß", latin: "Gluteus maximus/medius" },
  { id: "calves", name: "Waden", latin: "Gastrocnemius, Soleus" },
  { id: "core", name: "Bauch und Rumpf", latin: "Rectus abdominis, Obliqui" },
  { id: "lowback", name: "Unterer Rücken", latin: "Erector spinae" },
  { id: "upback", name: "Oberer Rücken", latin: "Latissimus, Trapezius, Rhomboiden" },
  { id: "chest", name: "Brust", latin: "Pectoralis major" },
  { id: "delts", name: "Schultern", latin: "Deltoideus" },
  { id: "biceps", name: "Bizeps", latin: "Biceps brachii, Brachialis" },
  { id: "triceps", name: "Trizeps", latin: "Triceps brachii" },
  { id: "forearms", name: "Unterarme", latin: "Unterarmbeuger (Griff)" },
];

/** Glatte, wiederholbare Mikrobewegung (Summe inkommensurabler Sinus), Wert ca. −1…1 */
export function wobble(T, seed = 0) {
  return (Math.sin(T * 0.61 + seed * 1.7) * 0.5 + Math.sin(T * 1.37 + seed * 3.1) * 0.3 + Math.sin(T * 2.83 + seed * 5.3) * 0.2);
}

/** Lidschlag: kurze Schließbewegung alle ~3–5 s (absolute Zeit, unabhängig von der Übung) */
export function blink(T) {
  const period = 4.1, p = (T % period) / period, d = 0.16 / period;
  if (p > d) return 0;
  return Math.sin((p / d) * Math.PI);
}

/** Symmetrischer Stand: Fersenmitte bei ±x, z; Zehen um out° nach außen */
export function stance(poser, { x = 0.12, z = -0.05, out = 14, pitch = 0, toes = 0 } = {}) {
  const f = {};
  for (const s of ["L", "R"]) f[s] = { at: poser.ballFromHeel(s, x, z, out), out, pitch, toes };
  return f;
}

/** Fußmitte (zwischen Ferse und Ballen) als Gleichgewichtsziel */
export function midfoot(poser, feet, k = 0.45) {
  let z = 0;
  for (const s of ["L", "R"]) {
    const m = poser.m[s];
    const heelZ = feet[s].at.z + m.heelFromBall.clone().applyAxisAngle(AX.Y, sideSign(s) * (feet[s].out ?? 14) * DEG - m.yaw0).z;
    z += lerp(heelZ, feet[s].at.z, k);
  }
  return z / 2;
}

/**
 * Gleichgewicht: Parameter x (z. B. Rumpfneigung) so wählen, dass der Körperschwerpunkt
 * in z über target liegt. build(x) liefert die Pose-Beschreibung. Sekantenverfahren, deterministisch.
 */
export function balance(poser, build, target, x0, x1, lo, hi, extra) {
  const f = (x) => { poser.apply(build(x)); return poser.com(extra && extra(x)).z - target; };
  let f0 = f(x0), f1 = f(x1);
  for (let i = 0; i < 5 && Math.abs(f1) > 2e-4; i++) {
    const den = f1 - f0;
    if (Math.abs(den) < 1e-9) break;
    const x2 = clamp(x1 - (f1 * (x1 - x0)) / den, lo, hi);
    x0 = x1; f0 = f1; x1 = x2; f1 = f(x1);
  }
  return x1;
}

/** Kontaktschatten unter beiden Füßen aus der letzten Pose */
export function footBlobs(poser) {
  const out = [];
  for (const s of ["L", "R"]) {
    const rig = poser.rig;
    const a = rig.pos("foot" + s), t = rig.pos("toe" + s);
    const dir = t.clone().sub(a); dir.y = 0;
    const cx = lerp(a.x, t.x, 0.35), cz = lerp(a.z, t.z, 0.35);
    const h = Math.max(0, Math.min(a.y - 0.1, t.y - 0.002));
    out.push({ x: cx, z: cz, h, len: 0.36, wid: 0.15, rot: Math.atan2(dir.x, dir.z), o: 0.6 });
  }
  return out;
}

/** Griff-Überblendung: [von, nach, Anteil] */
export const blendGrip = (a, b, k) => [a, b, clamp(k, 0, 1)];

/** Kopf: Anteil der Rumpfneigung, den der Kopf übernimmt (Rest bleibt zum Horizont gerichtet) + Nicken */
export function headQ(qc, follow, nodDeg = 0) {
  return new Quaternion().slerp(qc, follow).multiply(qa(AX.X, nodDeg));
}

/** Atemkurve: +1 eingeatmet, −1 ausgeatmet (Phase 0…1 je Wiederholung) */
/** Stufenwerte mit weichen Übergängen (kein Sprung in Farbe oder Balken): knots [[t, wert], …], w = Übergangsdauer */
export function smoothSteps(t, knots, w = 0.3) {
  let v = knots[0][1];
  for (let i = 1; i < knots.length; i++) v += (knots[i][1] - knots[i - 1][1]) * ramp(t, knots[i][0] - w / 2, knots[i][0] + w / 2);
  return v;
}

export const breathCurve = (p) => Math.cos(p * Math.PI * 2);
