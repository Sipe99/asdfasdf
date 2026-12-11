/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · physics/body.js – die Hautoberfläche für die Physik
   Die Grafikkarte verformt die Haut beim Zeichnen; Physik und Kollisions-
   prüfung brauchen dieselbe Oberfläche auf dem Prozessor. CpuBody rechnet je
   Bild alle Hautpunkte der gezeichneten Figur mit denselben Knochengewichten
   (lineares Skinning) in Weltkoordinaten um – samt Normalen. Textur-Nähte
   werden zusammengeführt, damit die Haut eine zusammenhängende Fläche ist.
   Jeder Punkt bekommt eine Körperregion (für Meldungen) und eine Weichteil-
   dicke (wie weit sich das Gewebe dort eindrücken lässt – anatomische
   Richtwerte: Oberschenkel 16 mm, Schienbeinkante 4 mm, Bauch 25 mm …).
   ───────────────────────────────────────────────────────────────────────────── */
import { Matrix4, Vector3 } from "three";
import { weld, adjacency, vertexTris } from "./geom.js";

/** Körperregionen: Name (Nominativ/Akkusativ für Meldungen) und Nachbarn (gemeinsames Gelenk) */
export const REGIONS = [
  { id: "head", nom: "Kopf", acc: "den Kopf" },
  { id: "trunk", nom: "Rumpf", acc: "den Rumpf" },
  { id: "pelvis", nom: "Hüfte", acc: "die Hüfte" },
  { id: "upperL", nom: "linker Oberarm", acc: "den linken Oberarm" },
  { id: "upperR", nom: "rechter Oberarm", acc: "den rechten Oberarm" },
  { id: "foreL", nom: "linker Unterarm", acc: "den linken Unterarm" },
  { id: "foreR", nom: "rechter Unterarm", acc: "den rechten Unterarm" },
  { id: "handL", nom: "linke Hand", acc: "die linke Hand" },
  { id: "handR", nom: "rechte Hand", acc: "die rechte Hand" },
  { id: "thighL", nom: "linker Oberschenkel", acc: "den linken Oberschenkel" },
  { id: "thighR", nom: "rechter Oberschenkel", acc: "den rechten Oberschenkel" },
  { id: "shinL", nom: "linkes Schienbein", acc: "das linke Schienbein" },
  { id: "shinR", nom: "rechtes Schienbein", acc: "das rechte Schienbein" },
  { id: "footL", nom: "linker Fuß", acc: "den linken Fuß" },
  { id: "footR", nom: "rechter Fuß", acc: "den rechten Fuß" },
];
export const RID = Object.fromEntries(REGIONS.map((r, i) => [r.id, i]));
// Benachbarte Regionen teilen ein Gelenk: dort ist Hautkontakt (Falte) normal und wird nur außerhalb der Gelenkzone geprüft
const ADJ = [["head", "trunk"], ["trunk", "pelvis"], ["trunk", "upperL"], ["trunk", "upperR"], ["upperL", "foreL"], ["upperR", "foreR"],
  ["foreL", "handL"], ["foreR", "handR"], ["pelvis", "thighL"], ["pelvis", "thighR"], ["thighL", "shinL"], ["thighR", "shinR"],
  ["shinL", "footL"], ["shinR", "footR"]];
export const ADJACENT = new Set(ADJ.flatMap(([a, b]) => [RID[a] * 32 + RID[b], RID[b] * 32 + RID[a]]));
/** Gelenk zwischen zwei Nachbarregionen (Knochenname im Rig) */
export const JOINT = Object.fromEntries(ADJ.map(([a, b]) => {
  const j = { head: "neck", upperL: "armL", upperR: "armR", foreL: "foreL", foreR: "foreR", handL: "handL", handR: "handR", thighL: "thighL", thighR: "thighR", shinL: "calfL", shinR: "calfR", footL: "footL", footR: "footR", pelvis: "spine0" }[b];
  return [RID[a] * 32 + RID[b], j];
}).concat(ADJ.map(([a, b]) => {
  const j = { head: "neck", upperL: "armL", upperR: "armR", foreL: "foreL", foreR: "foreR", handL: "handL", handR: "handR", thighL: "thighL", thighR: "thighR", shinL: "calfL", shinR: "calfR", footL: "footL", footR: "footR", pelvis: "spine0" }[b];
  return [RID[b] * 32 + RID[a], j];
})));

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class CpuBody {
  constructor(fig) {
    this.fig = fig;
    const mesh = (this.mesh = fig.meshes.find((m) => m.material === fig.mats.body) || fig.meshes[0]);
    const g = mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array;
    const SI = g.attributes.skinIndex.array, SW = g.attributes.skinWeight.array, I = g.index.array;
    const nR = g.attributes.position.count;
    const W = weld(P, nR);
    this.renderId = W.id;                               // gezeichneter Punkt → Hautpunkt
    const n = (this.n = W.count);
    // Dreiecke auf den zusammengeführten Punkten (entartete fallen weg)
    const tri = [];
    for (let t = 0; t < I.length; t += 3) {
      const a = W.id[I[t]], b = W.id[I[t + 1]], c = W.id[I[t + 2]];
      if (a !== b && b !== c && a !== c) tri.push(a, b, c);
    }
    this.tri = Int32Array.from(tri);
    this.adj = adjacency(this.tri, n);
    this.vt = vertexTris(this.tri, n);
    // Ruhelage (Netzraum) und Hautgewichte je Punkt
    this.p0 = new Float32Array(n * 3); this.n0 = new Float32Array(n * 3);
    this.si = new Uint16Array(n * 4); this.sw = new Float32Array(n * 4);
    for (let u = 0; u < n; u++) {
      const r = W.rep[u];
      for (let k = 0; k < 3; k++) { this.p0[u * 3 + k] = P[r * 3 + k]; this.n0[u * 3 + k] = N[r * 3 + k]; }
      for (let k = 0; k < 4; k++) { this.si[u * 4 + k] = SI[r * 4 + k]; this.sw[u * 4 + k] = SW[r * 4 + k]; }
    }
    // Normalen über Nähte mitteln (gleicher Raumpunkt, verschiedene Texturkoordinaten)
    const acc = new Float32Array(n * 3);
    for (let i = 0; i < nR; i++) { const u = W.id[i]; acc[u * 3] += N[i * 3]; acc[u * 3 + 1] += N[i * 3 + 1]; acc[u * 3 + 2] += N[i * 3 + 2]; }
    for (let u = 0; u < n; u++) { const l = Math.hypot(acc[u * 3], acc[u * 3 + 1], acc[u * 3 + 2]) || 1; for (let k = 0; k < 3; k++) this.n0[u * 3 + k] = acc[u * 3 + k] / l; }
    this.x = new Float32Array(n * 3);                   // aktuelle Hautpunkte (Welt)
    this.nrm = new Float32Array(n * 3);                 // aktuelle Normalen (Welt)
    this.xPrev = new Float32Array(n * 3);               // Hautpunkte des letzten Bildes (für Bahnprüfung)
    this.nb = mesh.skeleton.bones.length;
    this.BM = new Float32Array(this.nb * 12);
    this._m = new Matrix4(); this._a = new Matrix4();
    this.frame = 0;
    this._regions();
    this.update(true);
    // Ruhelage in Welt (für Erzeugung der Kleidung): A-Pose
    this.rest = Float32Array.from(this.x); this.restN = Float32Array.from(this.nrm);
    this._area();
  }

  /** Region und Weichteildicke je Punkt (aus Knochengewichten und Lage in der Ruhehaltung) */
  _regions() {
    const fig = this.fig, rig = fig.rig, n = this.n, bones = this.mesh.skeleton.bones;
    rig.reset();
    this.mesh.updateMatrixWorld(true);
    const seg = bones.map((b) => {
      const s = b.name.replace(/_/g, " ");
      const side = / L /.test(s) ? "L" : / R /.test(s) ? "R" : "";
      if (/Thigh/.test(s)) return "thigh" + side;
      if (/Calf/.test(s)) return "shin" + side;
      if (/Foot|Toe/.test(s)) return "foot" + side;
      if (/Pelvis/.test(s)) return "pelvis";
      if (/Spine|Clavicle/.test(s)) return "trunk";
      if (/UpperArm/.test(s)) return "upper" + side;
      if (/Forearm/.test(s)) return "fore" + side;
      if (/Hand|Finger/.test(s)) return "hand" + side;
      if (/Neck|Head|Jaw|Eye|Ponytail/.test(s)) return "head";
      return "trunk";
    });
    this.boneRegion = seg.map((s) => RID[s] ?? RID.trunk);
    this.region = new Uint8Array(n);
    this.cap = new Float32Array(n);                     // eindrückbare Weichteildicke (m)
    this.armW = new Float32Array(n);                    // Anteil Arm (Oberarm … Finger)
    this.footW = new Float32Array(n);
    const R = rig.rest, w = new Float32Array(RID.footR + 1), v = new Vector3();
    const kneeY = R.calfL.p.y, hipY = R.thighL.p.y;
    // Innenseite des Oberarms (zum Rumpf hin, in der Ruhehaltung): Lage des Punkts um die Armachse –
    // unabhängig von der Flächenneigung (Ärmelsaum, Achselfalte)
    const armAx = {};
    for (const sd of ["L", "R"]) {
      const a = R["arm" + sd].p, d = R["fore" + sd].p.clone().sub(a).normalize();
      const m = new Vector3(sd === "L" ? -1 : 1, 0, 0);
      armAx[sd] = { a, d, m: m.addScaledVector(d, -m.dot(d)).normalize() };
    }
    const inner = (sd, p) => {
      const A = armAx[sd], r = p.clone().sub(A.a);
      r.addScaledVector(A.d, -r.dot(A.d));
      return r.dot(A.m) / (r.length() || 1);
    };
    for (let u = 0; u < n; u++) {
      w.fill(0);
      for (let k = 0; k < 4; k++) w[this.boneRegion[this.si[u * 4 + k]]] += this.sw[u * 4 + k];
      let best = 0;
      for (let r = 1; r < w.length; r++) if (w[r] > w[best]) best = r;
      this.region[u] = best;
      this.armW[u] = w[RID.upperL] + w[RID.upperR] + w[RID.foreL] + w[RID.foreR] + w[RID.handL] + w[RID.handR];
      this.footW[u] = w[RID.footL] + w[RID.footR];
      v.set(this.p0[u * 3], this.p0[u * 3 + 1], this.p0[u * 3 + 2]).applyMatrix4(this.mesh.matrixWorld);
      const nx = this.n0[u * 3], ny = this.n0[u * 3 + 1], nz = this.n0[u * 3 + 2];
      const nW = new Vector3(nx, ny, nz).transformDirection(this.mesh.matrixWorld);
      const id = REGIONS[best].id;
      let c = 0.008;
      if (id.startsWith("thigh")) c = 0.016 - 0.01 * (1 - ss(kneeY + 0.04, kneeY + 0.12, v.y));
      else if (id.startsWith("shin")) c = nW.z > 0.35 ? 0.004 : nW.z < -0.2 ? 0.014 : 0.008;    // Schienbeinkante / Wade
      else if (id.startsWith("foot")) c = nW.y < -0.6 ? 0.008 : 0.003;
      else if (id === "pelvis") c = nW.z < 0 ? 0.025 : 0.014;
      // Rumpf: Bauch 25 mm, Flanke und Brustwand seitlich 15 mm, Brust vorn 12 mm, Rücken oben 10 mm, unten 15 mm
      else if (id === "trunk") c = v.y < 1.2 && nW.z > 0.3 ? 0.025 : Math.abs(nW.x) > 0.75 ? 0.015 : nW.z > 0.3 ? 0.012 : nW.z < -0.3 ? (v.y < 1.2 ? 0.015 : 0.01) : 0.015;
      // Oberarm: Innenseite (liegt am Rumpf an) 16 mm, sonst 12 mm
      else if (id.startsWith("upper")) c = inner(id.endsWith("L") ? "L" : "R", v) > 0.3 ? 0.016 : 0.012;
      else if (id.startsWith("fore")) c = 0.008;
      else if (id.startsWith("hand")) c = 0.002;          // Hände: Griff-Kontakt regelt die Hand selbst (hands.js), keine weiche Schicht
      else if (id === "head") c = 0.004;
      if (id.startsWith("thigh") && v.y > hipY - 0.05) c = Math.max(c, 0.018);
      this.cap[u] = c;
    }
  }

  _area() {
    const n = this.n, T = this.tri, X = this.rest;
    this.area = new Float32Array(n);
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
      const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2];
      const vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2];
      const A = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 3;
      this.area[T[t]] += A; this.area[T[t + 1]] += A; this.area[T[t + 2]] += A;
    }
  }

  /** Knochenmatrizen (Welt) für das Skinning auf dem Prozessor */
  _bones() {
    const mesh = this.mesh, sk = mesh.skeleton, M = this._m, A = this._a, BM = this.BM;
    A.multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse);
    for (let k = 0; k < this.nb; k++) {
      M.multiplyMatrices(sk.bones[k].matrixWorld, sk.boneInverses[k]).premultiply(A).multiply(mesh.bindMatrix);
      const e = M.elements, o = k * 12;
      BM[o] = e[0]; BM[o + 1] = e[4]; BM[o + 2] = e[8]; BM[o + 3] = e[12];
      BM[o + 4] = e[1]; BM[o + 5] = e[5]; BM[o + 6] = e[9]; BM[o + 7] = e[13];
      BM[o + 8] = e[2]; BM[o + 9] = e[6]; BM[o + 10] = e[10]; BM[o + 11] = e[14];
    }
  }

  /** Alle Hautpunkte und Normalen der aktuellen Pose (Welt) berechnen */
  update(reset = false) {
    this.fig.root.updateMatrixWorld(true);
    this._bones();
    if (!reset) this.xPrev.set(this.x);
    const n = this.n, P = this.p0, Nn = this.n0, SI = this.si, SW = this.sw, BM = this.BM, X = this.x, NR = this.nrm;
    for (let u = 0; u < n; u++) {
      const px = P[u * 3], py = P[u * 3 + 1], pz = P[u * 3 + 2];
      const qx = Nn[u * 3], qy = Nn[u * 3 + 1], qz = Nn[u * 3 + 2];
      let x = 0, y = 0, z = 0, a = 0, b = 0, c = 0;
      for (let k = 0; k < 4; k++) {
        const w = SW[u * 4 + k];
        if (w === 0) continue;
        const o = SI[u * 4 + k] * 12;
        x += w * (BM[o] * px + BM[o + 1] * py + BM[o + 2] * pz + BM[o + 3]);
        y += w * (BM[o + 4] * px + BM[o + 5] * py + BM[o + 6] * pz + BM[o + 7]);
        z += w * (BM[o + 8] * px + BM[o + 9] * py + BM[o + 10] * pz + BM[o + 11]);
        a += w * (BM[o] * qx + BM[o + 1] * qy + BM[o + 2] * qz);
        b += w * (BM[o + 4] * qx + BM[o + 5] * qy + BM[o + 6] * qz);
        c += w * (BM[o + 8] * qx + BM[o + 9] * qy + BM[o + 10] * qz);
      }
      X[u * 3] = x; X[u * 3 + 1] = y; X[u * 3 + 2] = z;
      const l = 1 / (Math.hypot(a, b, c) || 1);
      NR[u * 3] = a * l; NR[u * 3 + 1] = b * l; NR[u * 3 + 2] = c * l;
    }
    if (reset) this.xPrev.set(this.x);
    this.frame++;
  }

  /** Punkt in Weltlage mit beliebigen Gewichten (z. B. Kleidung): p = Netzraum-Punkt, si/sw je 4 */
  skinPoint(px, py, pz, si, sw, o4, out, oo) {
    const BM = this.BM;
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 4; k++) {
      const w = sw[o4 + k];
      if (w === 0) continue;
      const o = si[o4 + k] * 12;
      x += w * (BM[o] * px + BM[o + 1] * py + BM[o + 2] * pz + BM[o + 3]);
      y += w * (BM[o + 4] * px + BM[o + 5] * py + BM[o + 6] * pz + BM[o + 7]);
      z += w * (BM[o + 8] * px + BM[o + 9] * py + BM[o + 10] * pz + BM[o + 11]);
    }
    out[oo] = x; out[oo + 1] = y; out[oo + 2] = z;
  }
}
