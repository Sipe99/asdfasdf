/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · Kreuzheben (konventionell, Langhantel 60 kg)
   Biomechanik: Stange senkrecht über der Fußmitte (gerade Stangenbahn); Arme
   gestreckt, Schultern zu Beginn knapp vor der Stange; Rücken neutral (Becken und
   Brustkorb drehen gemeinsam); erst strecken die Knie (Schienbein wird senkrecht,
   bevor die Stange die Knie passiert), dann die Hüfte. Hüfthöhe und Rumpfwinkel
   folgen geometrisch aus Kniestellung und Schulterziel (Zwei-Glieder-Kette
   Unterschenkel–Oberschenkel–Rumpf).
   ───────────────────────────────────────────────────────────────────────────── */
import { Quaternion, Vector3 } from "three";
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

/**
 * Testfall für die Kollisionsprüfung (Schalter „Test: Kollision erzwingen“): absichtlich falsche Stangenbahn
 * 5 cm zu nah am Körper, ohne die Anlage-Korrektur – die Stange fährt durch Schienbeine und Oberschenkel.
 */
export const testFault = {
  id: "test", name: "Test: Stangenbahn durch die Beine", p: { drift: -0.05 }, test: true, marks: [],
  cause: "Testfall „Kollision erzwingen“: Die Stangenbahn ist absichtlich 5 cm zu nah am Körper programmiert.",
};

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
  const gw = 0.265;                                                  // Griffbreite je Seite (Hände knapp außerhalb der Beine, Unterarme streifen die Knie)
  const handDir = V(0, -1, -0.06).normalize(), palm = V(0, 0, -1);   // Obergriff: Handrücken nach vorn
  // Griffpunkt in der Hand (Stange liegt in den Fingern über den Grundgelenken, Hautkontakt siehe hand.js)
  const off = { L: P.cyl("L", "stange").off, R: P.cyl("R", "stange").off };
  const grip = off.L.clone().applyQuaternion(frameRot(P.m.L.hand0, P.m.L.palm0, handDir, palm));
  const reach = 0.986 * (rig.len.armL + rig.len.foreL);
  const shoulderMid = R.armL.p.clone().add(R.armR.p).multiplyScalar(0.5);
  const r = shoulderMid.clone().sub(R.pelvis.p);                    // Rumpfvektor Hüfte → Schulter (Ruhe)
  const ankle = {};
  for (const s of ["L", "R"]) ankle[s] = P.footXform(s, feet[s]).ankle;
  return (cache = { P, feet, zBar, gw, handDir, palm, grip, off, reach, r, rLen: r.length(), psi0: Math.atan2(r.z, r.y), ankle, front: thighFront(P) });
}

/**
 * Haut der Oberschenkel-Vorderseite und des Schritts (gezeichnetes Netz): an ihr liegt die Stange oben an.
 * Geprüft werden Dreiecke, nicht nur Punkte – die Stange (28 mm) ist dünner als manches Hautdreieck.
 */
function thighFront(P) {
  const fig = P.fig, body = fig.meshes.find((m) => m.material === fig.mats.body) || fig.meshes[0];
  const g = body.geometry, Pos = g.attributes.position, Nrm = g.attributes.normal, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
  const bones = body.skeleton.bones, R = P.rig.rest;
  const arm = bones.map((b) => /(UpperArm|Forearm|Hand|Finger)/.test(b.name));
  const sel = new Uint8Array(Pos.count), v = new Vector3(), n = new Vector3();
  body.updateMatrixWorld(true);
  for (let i = 0; i < Pos.count; i++) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (arm[SI.getComponent(i, k)]) w += SW.getComponent(i, k);
    if (w > 0.05) continue;                              // Hände und Arme halten die Stange – nicht mitzählen
    v.fromBufferAttribute(Pos, i).applyMatrix4(body.matrixWorld);
    n.fromBufferAttribute(Nrm, i).transformDirection(body.matrixWorld);
    if (n.z > -0.25 && v.y > R.calfL.p.y + 0.03 && v.y < R.thighL.p.y + 0.02 && Math.abs(v.x) < 0.22) sel[i] = 1;
  }
  // Dreiecke mit mindestens einem gewählten Punkt; ihre Punkte werden je Bild mitgerechnet
  const I = g.index.array, local = new Int32Array(Pos.count).fill(-1), ids = [], tris = [];
  for (let t = 0; t < I.length; t += 3) {
    if (!sel[I[t]] && !sel[I[t + 1]] && !sel[I[t + 2]]) continue;
    for (let e = 0; e < 3; e++) { const i = I[t + e]; if (local[i] < 0) { local[i] = ids.length; ids.push(i); } tris.push(local[i]); }
  }
  return { body, ids, tris: Int32Array.from(tris) };
}

/** Diese Haut in der aktuellen Pose (Höhe y und Tiefe z je Punkt) */
const _sv = new Vector3();
function frontYZ(F) {
  const body = F.body, out = F.yz || (F.yz = new Float64Array(F.ids.length * 2));
  F.ids.forEach((i, k) => { body.getVertexPosition(i, _sv).applyMatrix4(body.matrixWorld); out[k * 2] = _sv.y; out[k * 2 + 1] = _sv.z; });
  return out;
}
const dSeg2 = (py, pz, ay, az, by, bz) => {
  const dy = by - ay, dz = bz - az, l = dy * dy + dz * dz;
  let t = l ? ((py - ay) * dy + (pz - az) * dz) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(py - ay - dy * t, pz - az - dz * t);
};
/**
 * Wie tief die Stange (waagrecht, entlang x) in diese Haut ragt (m, > 0 = Überlappung). Die Stange ist eine
 * Gerade entlang x: Sie schneidet ein Hautdreieck genau dann, wenn ihr Punkt (y, z) in dessen Projektion liegt.
 */
function overlapYZ(F, yz, by, bz) {
  const T = F.tris, r = BAR.gripR;
  let best = -1;
  for (let k = 0; k < T.length; k += 3) {
    const a = T[k] * 2, b = T[k + 1] * 2, c = T[k + 2] * 2;
    const ay = yz[a], az = yz[a + 1], yb = yz[b], zb = yz[b + 1], cy = yz[c], cz = yz[c + 1];
    if (by < Math.min(ay, yb, cy) - r || by > Math.max(ay, yb, cy) + r || bz < Math.min(az, zb, cz) - r || bz > Math.max(az, zb, cz) + r) continue;
    const e = Math.min(dSeg2(by, bz, ay, az, yb, zb), dSeg2(by, bz, yb, zb, cy, cz), dSeg2(by, bz, cy, cz, ay, az));
    const s1 = (yb - ay) * (bz - az) - (zb - az) * (by - ay), s2 = (cy - yb) * (bz - zb) - (cz - zb) * (by - yb), s3 = (ay - cy) * (bz - cz) - (az - cz) * (by - cy);
    const inside = (s1 > 0 && s2 > 0 && s3 > 0) || (s1 < 0 && s2 < 0 && s3 < 0);
    const o = inside ? r + e : r - e;
    if (o > best) best = o;
  }
  return best;
}
/** Vorderste Haut (größtes z) auf Höhe y: dort schneidet die Waagrechte die Hautdreiecke (−∞: keine Haut auf dieser Höhe) */
function frontAt(F, yz, y) {
  const T = F.tris;
  let best = -Infinity;
  for (let k = 0; k < T.length; k += 3) for (let e = 0; e < 3; e++) {
    const a = T[k + e] * 2, b = T[k + ((e + 1) % 3)] * 2, ya = yz[a], yb = yz[b];
    if ((ya - y) * (yb - y) > 0 || ya === yb) continue;
    const z = yz[a + 1] + ((y - ya) / (yb - ya)) * (yz[b + 1] - yz[a + 1]);
    if (z > best) best = z;
  }
  return best;
}
/** Stange zu tief in der Haut – oder schon hinter der Vorderseite der Beine (dort kann sie nicht hingelangen)? */
const blocked = (F, yz, y, z) => overlapYZ(F, yz, y, z) > ALLOW || frontAt(F, yz, y) > z;
const ALLOW = 0.006;                                   // so weit darf die Stange die Oberschenkel eindrücken (Weichteile, s. physics/softskin.js)

/** Knie (Mitte beider Seiten) aus Schienbeinwinkel */
function knees(P, C, th, s) {
  const L2 = P.rig.len.calfL, out = {};
  for (const sd of ["L", "R"]) {
    const kdir = V(0, 0, 1).applyAxisAngle(AX.Y, sideSign(sd) * (10 + 4) * DEG);
    out[sd] = { K: C.ankle[sd].clone().addScaledVector(kdir, Math.sin(th) * L2).addScaledVector(AX.Y, Math.cos(th) * L2), kdir };
  }
  return out;
}

/**
 * Pose zum Zeitpunkt t. Oben liegt die Stange am Oberschenkel an: Ragt sie tiefer als ALLOW in die (unverformte)
 * Haut, schwenken die gestreckten Arme um die Schultern nach vorn, bis die Stange nur noch so weit eindrückt –
 * der Oberschenkel schiebt die Stange weg. Rumpf und Beine bleiben, nur die Arme folgen. Stetig in t.
 */
export function pose(P, t, T, fault) {
  const r = solvePose(P, t, T, fault);
  if (fault && fault.test) return r;                     // Testfall: Bahn bewusst nicht korrigieren
  const bar = r.equip.barbell.pos, rig = P.rig;
  const yz = frontYZ(cache.front);
  if (!blocked(cache.front, yz, bar.y, bar.z)) return r;
  const S = rig.pos("armL").add(rig.pos("armR")).multiplyScalar(0.5);
  const dy = bar.y - S.y, dz = bar.z - S.z;
  const at = (a) => [S.y + dy * Math.cos(a) + dz * Math.sin(a), S.z - dy * Math.sin(a) + dz * Math.cos(a)];
  // kleinste Schwenkung nach vorn, bei der die Stange nur noch anliegt: erst in kleinen Schritten vortasten
  // (so bleibt die Korrektur von Bild zu Bild stetig), dann im letzten Schritt halbieren
  let lo = 0, hi = 0.45;
  for (let a = 0.01; a <= 0.45 + 1e-9; a += 0.01) { const [y, z] = at(a); if (blocked(cache.front, yz, y, z)) lo = a; else { hi = a; break; } }
  for (let i = 0; i < 10; i++) { const m = 0.5 * (lo + hi), [y, z] = at(m); if (blocked(cache.front, yz, y, z)) lo = m; else hi = m; }
  const [y, z] = at(hi), ddz = z - bar.z;
  bar.y = y; bar.z = z;
  // Hand schwenkt mit dem Arm (starr um die Schultern): Abstand Schulter–Handgelenk bleibt, die Stange bleibt in der Hand
  const spec = P.lastSpec;
  for (const sd of ["L", "R"]) {
    const a = spec.arms[sd];
    a.bar.y = y; a.bar.z = z;
    a.dir = a.dir.clone().applyAxisAngle(AX.X, -hi);
    a.palm = a.palm.clone().applyAxisAngle(AX.X, -hi);
  }
  P.apply(spec);
  for (const c of r.contacts) if (c.reach === 0.3) c.z = z;     // Kontaktschatten der Scheiben
  r.marks.bar.z += ddz;
  return r;
}

function solvePose(P, t, T, fault) {
  const prm = { ...BASE, ...(fault ? fault.p : {}) };
  const C = setup(P), rig = P.rig, L1 = rig.len.thighL;
  const p = liftAt(t);
  // Stangenbahn: senkrecht über der Fußmitte (Fehlerbild: bogenförmig nach vorn)
  const zb = C.zBar + prm.drift * Math.sin(Math.PI * clamp(p * 1.1, 0, 1)) + 0.007 * ramp(p, 0.8, 1);   // oben liegt die Stange an den Oberschenkeln an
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
