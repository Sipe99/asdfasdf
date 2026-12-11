/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · hand.js – Greifen mit Hautkontakt
   Eigene Umsetzung. Prinzip:
   • Die Finger schließen sich gestaffelt: Grundgelenk zuerst, Mittel- und
     Endglied etwas später, der kleine Finger etwas früher als der Zeigefinger,
     der Daumen zuletzt.
   • Jedes Gelenk dreht nur so weit, bis die Haut den Griff berührt (beim
     Daumen auch die Finger, bei den Fingerkuppen auch die Handfläche). Dann
     bleibt es stehen, die weiter außen liegenden Glieder schließen sich weiter.
   • Geprüft wird an den echten Hautpunkten des Modells, mit derselben
     Gewichtung wie beim Zeichnen (lineare Hautbindung), innerhalb anatomischer
     Bewegungsgrenzen. Gebeugt wird um die Gelenkachsen des Skeletts: Zeige- und
     kleiner Finger laufen beim Schließen leicht zur Mitte zusammen.
   • Das Ergebnis hängt nur von Hand, Griff und Schließgrad ab. Es wird einmal
     berechnet und als Tabelle über den Schließgrad abgelegt: Abspielen, Spulen
     und Wiederholen liefern immer dieselbe Stellung.
   Alle Rechnungen laufen in der Ruhelage der Hand (Weltkoordinaten bei
   ruhendem Skelett); Fingerwinkel sind lokal und gelten so in jeder Armstellung.
   ───────────────────────────────────────────────────────────────────────────── */
import { Vector3 } from "three";

const D2R = Math.PI / 180, SEG = ["", "1", "2"];
const sstep = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const win = (c, a, b) => sstep((c - a) / (b - a));

/** Bewegungsgrenzen relativ zur Ruhelage des Modells (Grad): Finger je Glied, Daumen (Drehung, Abspreizen, Beugung je Glied) */
export const RANGE = {
  f: [[-25, 90], [-5, 100], [-5, 75]],
  tw: [-25, 40], ab: [-45, 55], t: [[-35, 45], [-15, 55], [-15, 75]],
};

/* ── Starrkörper-Transformation als 12 Zahlen: Drehmatrix zeilenweise, dann Verschiebung ── */
function tRot(o, u, deg, J) {
  const a = deg * D2R, c = Math.cos(a), s = Math.sin(a), k = 1 - c, x = u.x, y = u.y, z = u.z;
  o[0] = c + k * x * x; o[1] = k * x * y - s * z; o[2] = k * x * z + s * y;
  o[3] = k * y * x + s * z; o[4] = c + k * y * y; o[5] = k * y * z - s * x;
  o[6] = k * z * x - s * y; o[7] = k * z * y + s * x; o[8] = c + k * z * z;
  o[9] = J.x - (o[0] * J.x + o[1] * J.y + o[2] * J.z);
  o[10] = J.y - (o[3] * J.x + o[4] * J.y + o[5] * J.z);
  o[11] = J.z - (o[6] * J.x + o[7] * J.y + o[8] * J.z);
  return o;
}
const _T = new Float64Array(12);
function tMul(o, A, B) {
  for (let r = 0; r < 3; r++) {
    const a0 = A[r * 3], a1 = A[r * 3 + 1], a2 = A[r * 3 + 2];
    _T[r * 3] = a0 * B[0] + a1 * B[3] + a2 * B[6];
    _T[r * 3 + 1] = a0 * B[1] + a1 * B[4] + a2 * B[7];
    _T[r * 3 + 2] = a0 * B[2] + a1 * B[5] + a2 * B[8];
    _T[9 + r] = a0 * B[9] + a1 * B[10] + a2 * B[11] + A[9 + r];
  }
  o.set(_T);
  return o;
}

/** Winkelsatz einer Hand: f = [[Grund, Mittel, End] × Zeige…kleiner Finger], spread, thumb = {tw, ab, fl: [3]} */
export function cloneAngles(A) {
  return { f: A.f.map((x) => x.slice()), spread: A.spread || 0, thumb: { tw: A.thumb.tw || 0, ab: A.thumb.ab || 0, fl: A.thumb.fl.slice() } };
}
export function mixAngles(A, B, k) {
  const l = (a, b) => (a || 0) + ((b || 0) - (a || 0)) * k;
  return {
    f: A.f.map((x, i) => x.map((v, j) => l(v, B.f[i][j]))),
    spread: l(A.spread, B.spread),
    thumb: { tw: l(A.thumb.tw, B.thumb.tw), ab: l(A.thumb.ab, B.thumb.ab), fl: A.thumb.fl.map((v, j) => l(v, B.thumb.fl[j])) },
  };
}

const ROW = 17;                                       // Tabellenzeile: 4 × 3 Fingerwinkel, Daumen tw, ab, 3 × Beugung
const N = 40;                                         // Stufen des Schließgrads

export class Hand {
  /** fig: Figur (Netze), rig: Skelett in Ruhelage, s: "L"|"R" */
  constructor(fig, rig, s) {
    const R = rig.rest;
    this.s = s;
    this.sg = s === "L" ? 1 : -1;
    this.H = R["hand" + s].p.clone();
    this.h0 = R["f2" + s].p.clone().sub(this.H).normalize();             // Fingerrichtung
    this.n0 = R["palm" + s].clone();                                     // aus der Handfläche heraus
    const ac = R["f1" + s].p.clone().sub(R["f4" + s].p);
    this.a0 = ac.addScaledVector(this.h0, -ac.dot(this.h0)).normalize(); // kleiner Finger → Zeigefinger
    this.M = new Vector3();                                              // Mitte der Grundgelenkreihe
    for (let f = 1; f <= 4; f++) this.M.add(R["f" + f + s].p);
    this.M.multiplyScalar(0.25);
    // Gelenke und Achsen (Ruhelage, Welt) je Finger 0 (Daumen) … 4 und Glied
    this.F = [];
    for (let f = 0; f <= 4; f++) this.F.push(SEG.map((k) => {
      const q = R["f" + f + k + s].q;
      return { J: R["f" + f + k + s].p.clone(), X: new Vector3(1, 0, 0).applyQuaternion(q), Y: new Vector3(0, 1, 0).applyQuaternion(q), Z: new Vector3(0, 0, 1).applyQuaternion(q) };
    }));
    this._collect(fig, rig);
    this._profiles();
    this._palmMap();
    this.D = [0, 1, 2, 3, 4].map(() => [new Float64Array(12), new Float64Array(12), new Float64Array(12)]);
    this._t = new Float64Array(12);
    this.cache = new Map();
  }

  /* Hautpunkte sammeln: je Finger alle Punkte mit Gewicht auf seinen Gliedern, dazu die feste Handfläche */
  _collect(fig, rig) {
    const s = this.s, idx = new Map(), hand = rig.b["hand" + s];
    for (let f = 0; f <= 4; f++) for (let j = 0; j < 3; j++) idx.set(rig.b["f" + f + SEG[j] + s], f * 3 + j);
    const sets = [0, 1, 2, 3, 4].map(() => ({ p: [], w: [], dom: [], seg: [] })), palm = [];
    const wf = new Float64Array(15), v = new Vector3();
    let edge = 0, edges = 0;
    for (const m of fig.meshes) {
      m.skeleton.update();
      const g = m.geometry, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, n = g.attributes.position.count;
      const map = m.skeleton.bones.map((b) => (idx.has(b) ? idx.get(b) : b === hand ? -1 : -2));
      const keep = new Uint8Array(n), P = new Float32Array(n * 3);
      for (let q = 0; q < n; q++) {
        wf.fill(0);
        let wh = 0, tot = 0;
        for (let c = 0; c < 4; c++) {
          const w = SW.getComponent(q, c); if (!w) continue;
          const k = map[SI.getComponent(q, c)];
          if (k >= 0) { wf[k] += w; tot += w; } else if (k === -1) wh += w;
        }
        if (tot < 0.02 && wh < 0.5) continue;
        m.getVertexPosition(q, v).applyMatrix4(m.matrixWorld);
        P[q * 3] = v.x; P[q * 3 + 1] = v.y; P[q * 3 + 2] = v.z; keep[q] = 1;
        for (let f = 0; f <= 4; f++) {
          const a = wf[f * 3], b = wf[f * 3 + 1], c = wf[f * 3 + 2];
          if (a + b + c < 0.02) continue;
          const S = sets[f];
          S.p.push(v.x, v.y, v.z); S.w.push(a, b, c);
          S.dom.push(a >= 0.5 ? 0 : b >= 0.5 ? 1 : c >= 0.5 ? 2 : -1);
          S.seg.push(a >= b && a >= c ? 0 : b >= c ? 1 : 2);
        }
        if (tot < 0.02 && wh >= 0.5) palm.push(v.x, v.y, v.z);
      }
      // mittlere Kantenlänge der Hand (Auflösung des Netzes → Kontaktabstand)
      const I = g.index ? g.index.array : null, tri = I ? I.length / 3 : n / 3;
      for (let t = 0; t < tri; t++) {
        const a = I ? I[t * 3] : t * 3, b = I ? I[t * 3 + 1] : t * 3 + 1;
        if (!keep[a] || !keep[b]) continue;
        edge += Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); edges++;
      }
    }
    this.sets = sets.map((S) => ({ p: Float32Array.from(S.p), w: Float32Array.from(S.w), dom: Int8Array.from(S.dom), seg: Int8Array.from(S.seg), n: S.dom.length }));
    this.palm = Float32Array.from(palm);
    this.edge = edges ? edge / edges : 0.004;
  }

  /* Querschnitt je Fingerglied (1–4): größter Hautabstand von der Knochenachse in 16 Richtungen, Längsbereich */
  _profiles() {
    this.prof = [];
    for (let f = 1; f <= 4; f++) for (let j = 0; j < 3; j++) {
      const S = this.sets[f], A = this.F[f][j], r = new Float32Array(16);
      let t0 = Infinity, t1 = -Infinity, cx = 0, cy = 0, cz = 0, cn = 0;
      for (let i = 0; i < S.n; i++) {
        if (S.dom[i] !== j) continue;
        const dx = S.p[i * 3] - A.J.x, dy = S.p[i * 3 + 1] - A.J.y, dz = S.p[i * 3 + 2] - A.J.z;
        const t = dx * A.X.x + dy * A.X.y + dz * A.X.z, y = dx * A.Y.x + dy * A.Y.y + dz * A.Y.z, z = dx * A.Z.x + dy * A.Z.y + dz * A.Z.z;
        const b = ((Math.round((Math.atan2(z, y) / (2 * Math.PI)) * 16) % 16) + 16) % 16;
        r[b] = Math.max(r[b], Math.hypot(y, z));
        t0 = Math.min(t0, t); t1 = Math.max(t1, t);
        cx += S.p[i * 3]; cy += S.p[i * 3 + 1]; cz += S.p[i * 3 + 2]; cn++;
      }
      // Lücken (Richtungen ohne Punkt) mit dem Nachbarn füllen, dann je Richtung das Maximum mit den Nachbarn (sicher)
      const rr = new Float32Array(16);
      for (let b = 0; b < 16; b++) rr[b] = Math.max(r[b], r[(b + 1) % 16], r[(b + 15) % 16]);
      const c = cn ? new Vector3(cx / cn, cy / cn, cz / cn) : A.J.clone();
      let rad = 0;
      for (let b = 0; b < 16; b++) rad = Math.max(rad, rr[b]);
      this.prof.push({ f, j, r: rr, t0, t1, c, bound: Math.hypot(Math.max(t1 - t0, 0) / 2 + 0.004, rad) });
    }
  }

  /* Handfläche als Höhenkarte über (Fingerrichtung, Querrichtung): Hautabstand entlang der Handflächennormale */
  _palmMap() {
    const P = this.palm, cell = 0.004, map = new Map();
    const hMax = this.M.clone().sub(this.H).dot(this.h0) - 0.006;
    for (let i = 0; i < P.length; i += 3) {
      const dx = P[i] - this.H.x, dy = P[i + 1] - this.H.y, dz = P[i + 2] - this.H.z;
      const h = dx * this.h0.x + dy * this.h0.y + dz * this.h0.z;
      if (h > hMax) continue;
      const a = dx * this.a0.x + dy * this.a0.y + dz * this.a0.z, n = dx * this.n0.x + dy * this.n0.y + dz * this.n0.z;
      const k = Math.floor(h / cell) * 4096 + Math.floor(a / cell);
      map.set(k, Math.max(map.get(k) ?? -1, n));
    }
    this.pm = { map, cell, hMax };
  }
  _palmH(h, a) {
    const { map, cell, hMax } = this.pm;
    if (h > hMax) return -1;
    const i = Math.floor(h / cell), j = Math.floor(a / cell);
    let best = -1;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const v = map.get((i + di) * 4096 + j + dj); if (v != null && v > best) best = v; }
    return best;
  }

  /* Transformationen der drei Glieder eines Fingers aus seinen Winkeln (Ruhelage → Pose) */
  chain(f, A, out = this.D[f]) {
    const F = this.F[f], t = this._t, sg = this.sg;
    if (f === 0) {
      const T = A.thumb;
      tRot(out[0], F[0].X, T.tw * sg, F[0].J);
      tMul(out[0], out[0], tRot(t, F[0].Y, T.ab * sg, F[0].J));
      tMul(out[0], out[0], tRot(t, F[0].Z, T.fl[0], F[0].J));
      tMul(out[1], out[0], tRot(t, F[1].Z, T.fl[1], F[1].J));
      tMul(out[2], out[1], tRot(t, F[2].Z, T.fl[2], F[2].J));
    } else {
      const g = A.f[f - 1], spr = (f - 2.5) * (A.spread || 0) * -sg;
      tRot(out[0], F[0].Z, g[0], F[0].J);
      if (spr) tMul(out[0], out[0], tRot(t, this.n0, spr, F[0].J));
      tMul(out[1], out[0], tRot(t, F[1].Z, g[1], F[1].J));
      tMul(out[2], out[1], tRot(t, F[2].Z, g[2], F[2].J));
    }
    return out;
  }

  /**
   * Kontaktprüfung eines Fingers in der durch this.D[f] gegebenen Stellung.
   * env = {cyl: {c, a, r2}, palm: bool, fingers: bool (Daumen gegen Finger 1–4), gap}
   * Liefert 0 (frei) oder 1 + Index des ersten berührenden Hautpunkts.
   */
  hit(f, env, first = 0) {
    const S = this.sets[f], P = S.p, W = S.w, n = S.n, D = this.D[f], D0 = D[0], D1 = D[1], D2 = D[2];
    const cy = env.cyl, pl = env.plane;
    const H = this.H, h0 = this.h0, a0 = this.a0, n0 = this.n0, gap = env.gap || 0;
    for (let k = 0; k < n; k++) {
      const i = k === 0 ? first : k === first ? 0 : k;       // zuletzt berührender Punkt zuerst
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], w0 = W[i * 3], w1 = W[i * 3 + 1], w2 = W[i * 3 + 2], wr = 1 - w0 - w1 - w2;
      let X = wr * x, Y = wr * y, Z = wr * z;
      if (w0) { X += w0 * (D0[0] * x + D0[1] * y + D0[2] * z + D0[9]); Y += w0 * (D0[3] * x + D0[4] * y + D0[5] * z + D0[10]); Z += w0 * (D0[6] * x + D0[7] * y + D0[8] * z + D0[11]); }
      if (w1) { X += w1 * (D1[0] * x + D1[1] * y + D1[2] * z + D1[9]); Y += w1 * (D1[3] * x + D1[4] * y + D1[5] * z + D1[10]); Z += w1 * (D1[6] * x + D1[7] * y + D1[8] * z + D1[11]); }
      if (w2) { X += w2 * (D2[0] * x + D2[1] * y + D2[2] * z + D2[9]); Y += w2 * (D2[3] * x + D2[4] * y + D2[5] * z + D2[10]); Z += w2 * (D2[6] * x + D2[7] * y + D2[8] * z + D2[11]); }
      if (cy && wr < 0.75) {
        const dx = X - cy.c.x, dy = Y - cy.c.y, dz = Z - cy.c.z, t = dx * cy.a.x + dy * cy.a.y + dz * cy.a.z;
        if (dx * dx + dy * dy + dz * dz - t * t < cy.r2) return i + 1;
      }
      if (pl && wr < 0.75) {                               // Ebene (Boden): Hautpunkt darf nicht hinter die Ebene
        if ((X - pl.p.x) * pl.n.x + (Y - pl.p.y) * pl.n.y + (Z - pl.p.z) * pl.n.z < gap) return i + 1;
      }
      if (env.surf && wr < 0.75 && env.surf.inside(X, Y, Z, gap)) return i + 1;
      if (env.palm && f > 0 && w1 + w2 >= 0.5) {           // Mittel- und Endglied gegen die Handfläche
        const dx = X - H.x, dy = Y - H.y, dz = Z - H.z;
        const hh = this._palmH(dx * h0.x + dy * h0.y + dz * h0.z, dx * a0.x + dy * a0.y + dz * a0.z);
        if (hh > 0 && dx * n0.x + dy * n0.y + dz * n0.z < hh + gap) return i + 1;
      }
      if (env.fingers && f === 0 && w1 + w2 >= 0.5 && this._inFinger(X, Y, Z, gap)) return i + 1;
    }
    return 0;
  }

  /* Liegt der Punkt in einem Fingerglied (1–4, aktuelle Stellung this.D)? */
  _inFinger(X, Y, Z, gap) {
    for (const p of this.prof) {
      const D = this.D[p.f][p.j];
      const cx = D[0] * p.c.x + D[1] * p.c.y + D[2] * p.c.z + D[9], cy = D[3] * p.c.x + D[4] * p.c.y + D[5] * p.c.z + D[10], cz = D[6] * p.c.x + D[7] * p.c.y + D[8] * p.c.z + D[11];
      const bx = X - cx, by = Y - cy, bz = Z - cz, bb = p.bound + gap;
      if (bx * bx + by * by + bz * bz > bb * bb) continue;
      // in die Ruhelage des Glieds zurück
      const ex = X - D[9], ey = Y - D[10], ez = Z - D[11];
      const rx = D[0] * ex + D[3] * ey + D[6] * ez, ry = D[1] * ex + D[4] * ey + D[7] * ez, rz = D[2] * ex + D[5] * ey + D[8] * ez;
      const A = this.F[p.f][p.j], qx = rx - A.J.x, qy = ry - A.J.y, qz = rz - A.J.z;
      const t = qx * A.X.x + qy * A.X.y + qz * A.X.z;
      if (t < p.t0 || t > p.t1) continue;
      const y = qx * A.Y.x + qy * A.Y.y + qz * A.Y.z, z = qx * A.Z.x + qy * A.Z.y + qz * A.Z.z;
      const b = ((Math.round((Math.atan2(z, y) / (2 * Math.PI)) * 16) % 16) + 16) % 16;
      if (Math.hypot(y, z) < p.r[b] + gap) return true;
    }
    return false;
  }

  /* Ein Gelenk (Wert über get/set) von seinem Stand in Richtung Ziel bewegen, höchstens bis zur Berührung. Liefert true bei Berührung. */
  _advance(f, A, get, set, target, env) {
    const cur = get(A);
    if (target <= cur + 1e-6) { set(A, target); return false; }
    set(A, target); this.chain(f, A);
    let h = this.hit(f, env, this._last[f]);
    if (!h) return false;
    this._last[f] = h - 1;
    // Teilung: größter freier Wert zwischen cur und target
    let lo = cur, hi = target;
    set(A, lo); this.chain(f, A);
    if (this.hit(f, env, this._last[f])) { set(A, lo); this.chain(f, A); return true; }    // schon am Anschlag
    for (let it = 0; it < 8; it++) {
      const mid = (lo + hi) / 2;
      set(A, mid); this.chain(f, A);
      h = this.hit(f, env, this._last[f]);
      if (h) { hi = mid; this._last[f] = h - 1; } else lo = mid;
    }
    set(A, lo); this.chain(f, A);
    return true;
  }

  /* In Schritten von höchstens step Grad zum Ziel; true bei Berührung */
  _sweep(f, A, get, set, target, env, step = 3) {
    let cur = get(A);
    while (cur < target - 1e-6) {
      const nx = Math.min(target, cur + step);
      if (this._advance(f, A, get, set, nx, env)) return true;
      cur = nx;
    }
    return false;
  }

  /**
   * Finger gemeinsam schließen (Sehnenkopplung: Grund-, Mittel-, Endgelenk im Verhältnis rate), bis ein Glied
   * anstößt. Dann stehen das berührende Glied und alle Gelenke davor still, die übrigen schließen weiter –
   * bis auch das Endglied anliegt oder die Bewegungsgrenzen erreicht sind.
   */
  _wrap(f, A, env, rate, max) {
    const g = A.f[f - 1], act = [true, true, true], S = this.sets[f];
    const step = 2;
    for (let it = 0; it < 240 && (act[0] || act[1] || act[2]); it++) {
      const from = g.slice();
      for (let j = 0; j < 3; j++) if (act[j]) g[j] = Math.min(max[j], g[j] + rate[j] * step);
      this.chain(f, A);
      let h = this.hit(f, env, this._last[f]);
      if (!h) { for (let j = 0; j < 3; j++) if (act[j] && g[j] >= max[j] - 1e-6) act[j] = false; continue; }
      const to = g.slice();
      let lo = 0, hi = 1, hk = h;
      for (let k = 0; k < 9; k++) {
        const m = (lo + hi) / 2;
        for (let j = 0; j < 3; j++) g[j] = from[j] + (to[j] - from[j]) * m;
        this.chain(f, A);
        const hh = this.hit(f, env, hk - 1);
        if (hh) { hi = m; hk = hh; } else lo = m;
      }
      for (let j = 0; j < 3; j++) g[j] = from[j] + (to[j] - from[j]) * lo;
      this.chain(f, A);
      this._last[f] = hk - 1;
      // berührendes Glied: alle Gelenke bis zu ihm anhalten (mindestens eines mehr als bisher)
      let k = S.seg[hk - 1];
      while (k < 2 && !act.slice(0, k + 1).some(Boolean)) k++;
      for (let j = 0; j <= k; j++) act[j] = false;
    }
    this.chain(f, A);
  }

  /**
   * Zylindergriff (Stange, Hantelgriff): r = Radius (m), x = Lage des Griffs entlang der Hand, gemessen von der
   * Grundgelenkreihe (m, negativ = Richtung Handgelenk), tilt = Schräglage der Griffachse in der Handfläche
   * (0 = quer zur Hand, 1 = entlang der Grundgelenkreihe). Liefert {off, axis, table …} – off ist der
   * Griffmittelpunkt relativ zum Handgelenk in Ruhelage (Welt), axis die Griffachse (kleiner Finger → Zeigefinger).
   *
   * Ablauf: (1) Griff so tief in die Handfläche, dass Handfläche und geöffnete Finger ihn gerade berühren.
   * (2) Kontaktstellung: je Finger erst das Grundgelenk beugen, bis ein Glied den Griff (oder die Handfläche)
   * berührt, dann das Mittelgelenk, dann das Endgelenk. (3) Daumen: Varianten von Drehung und Abspreizen,
   * jeweils Glied für Glied bis zur Berührung von Griff oder Fingern gebeugt; gewählt wird die Haltung, die den
   * Griff am weitesten umschließt und dabei anliegt. (4) Schließbewegung als Tabelle: Grundgelenke voraus,
   * Mittel- und Endgelenke folgen, kleiner Finger etwas früher, Daumen zuletzt; jede Stufe wird auf Eindringen
   * geprüft und notfalls bis zur Berührung zurückgenommen.
   */
  cylinder(r, x, tilt = 0) {
    const key = "c" + r + "|" + x + "|" + tilt;
    if (this.cache.has(key)) return this.cache.get(key);
    const t0 = performance.now();
    const gap = Math.max(0.0004, Math.min(0.0015, this.edge * 0.12));
    const OPEN = { f: [[4, 6, 3], [4, 6, 3], [5, 7, 4], [6, 8, 4]], spread: -2, thumb: { tw: 0, ab: 10, fl: [-14, 0, 0] } };
    const A = cloneAngles(OPEN);
    // Griffachse: quer zur Hand, um tilt zur Grundgelenkreihe gedreht
    const row = this.F[1][0].J.clone().sub(this.F[4][0].J);
    row.addScaledVector(this.n0, -row.dot(this.n0)).normalize();
    const axis = this.a0.clone().lerp(row, tilt).normalize();
    const hx = this.n0.clone().cross(axis).normalize();                 // senkrecht zur Achse in der Handfläche
    if (hx.dot(this.h0) < 0) hx.negate();
    // 1. Lage des Griffs
    const pts = [this.palm];
    for (let f = 1; f <= 4; f++) { this.chain(f, A); pts.push(this._skinned(f)); }
    {
      const S = this.sets[0], q = [];
      for (let i = 0; i < S.n; i++) if (S.w[i * 3] + S.w[i * 3 + 1] + S.w[i * 3 + 2] < 0.5) q.push(S.p[i * 3], S.p[i * 3 + 1], S.p[i * 3 + 2]);
      pts.push(q);
    }
    let zmin = 0;
    const rr = r + gap;
    for (const P of pts) for (let i = 0; i < P.length; i += 3) {
      const dx = P[i] - this.M.x, dy = P[i + 1] - this.M.y, dz = P[i + 2] - this.M.z;
      const u = dx * hx.x + dy * hx.y + dz * hx.z - x, n = dx * this.n0.x + dy * this.n0.y + dz * this.n0.z;
      if (Math.abs(u) >= rr) continue;
      zmin = Math.max(zmin, n + Math.sqrt(rr * rr - u * u));
    }
    zmin += 2e-5;                                                       // Rechenreserve: Berührpunkt liegt sonst je nach Rundung „innen“
    const C = this.M.clone().addScaledVector(hx, x).addScaledVector(this.n0, zmin);
    const env = { cyl: { c: C, a: axis, r2: rr * rr }, palm: true, fingers: true, gap };
    this._last = [0, 0, 0, 0, 0];
    // Daumen anfangs so weit abgespreizt, dass er den Griff nicht berührt
    this.chain(0, A);
    for (let k = 0; k < 12 && this.hit(0, { cyl: env.cyl }); k++) { A.thumb.ab += 5; this.chain(0, A); }
    A.thumb.ab += 4;
    const open = cloneAngles(A);
    // 2. Kontaktstellung der Finger: gemeinsam schließen, Glied für Glied anlegen
    const MAX = [RANGE.f[0][1], RANGE.f[1][1], RANGE.f[2][1]];
    for (let f = 1; f <= 4; f++) this._wrap(f, A, env, this.rate || [1, 0.8, 0.55], MAX);
    const fin = cloneAngles(A);
    // 3. Daumenhaltung
    let best = null;
    for (const tw of [0, 12, 24, 36]) for (const ab of [-10, 2, 14, 26]) {
      const T = cloneAngles(fin);
      T.thumb = { tw, ab, fl: [-14, 0, 0] };
      this.chain(0, T);
      if (this.hit(0, env)) continue;                    // Ausgangsstellung schon im Griff oder in den Fingern
      let touch = 0;
      for (let j = 0; j < 3; j++) {
        if (this._sweep(0, T, (B) => B.thumb.fl[j], (B, v) => { B.thumb.fl[j] = v; }, RANGE.t[j][1], env)) touch += j === 0 ? 0.5 : 1;
      }
      const tip = this._tip(T), d = tip.clone().sub(C);
      const wrap = Math.atan2(d.dot(this.n0), -d.dot(hx)) / D2R;          // 0° Handgelenkseite, 90° oben, 180° Fingerseite
      const score = touch + wrap / 90 - 0.008 * tw - 0.006 * Math.abs(ab - 8);
      if (!best || score > best.score) best = { score, tw, ab, fl: T.thumb.fl.slice(), wrap, touch };
    }
    if (!best) best = { score: 0, tw: 0, ab: open.thumb.ab, fl: [0, 12, 12], wrap: 0, touch: 0 };
    fin.thumb = { tw: best.tw, ab: best.ab, fl: best.fl.slice() };
    // 4. Schließbewegung als Tabelle
    const table = new Float32Array((N + 1) * ROW);
    const T = cloneAngles(open);
    let fixed = 0;
    for (let st = 0; st <= N; st++) {
      const c = st / N;
      for (let f = 1; f <= 4; f++) {
        const lead = (4 - f) * 0.03, S = [win(c, lead, lead + 0.55), win(c, lead + 0.14, lead + 0.72), win(c, lead + 0.26, lead + 0.86)];
        for (let j = 0; j < 3; j++) T.f[f - 1][j] = open.f[f - 1][j] + (fin.f[f - 1][j] - open.f[f - 1][j]) * S[j];
        this.chain(f, T);
        // Prüfung: dringt eine Zwischenstufe ein, Endgelenk, dann Mittelgelenk bis zur Berührung zurücknehmen
        for (let j = 2; j >= 0 && this.hit(f, env); j--) {
          const cur = T.f[f - 1][j], lo = open.f[f - 1][j];
          let a = lo, b = cur;
          for (let it = 0; it < 10; it++) { const m = (a + b) / 2; T.f[f - 1][j] = m; this.chain(f, T); if (this.hit(f, env)) b = m; else a = m; }
          T.f[f - 1][j] = a; this.chain(f, T); fixed++;
        }
      }
      const kt = win(c, 0.3, 0.75);
      T.thumb.tw = open.thumb.tw + (fin.thumb.tw - open.thumb.tw) * kt;
      T.thumb.ab = open.thumb.ab + (fin.thumb.ab - open.thumb.ab) * kt;
      for (let j = 0; j < 3; j++) T.thumb.fl[j] = open.thumb.fl[j] + (fin.thumb.fl[j] - open.thumb.fl[j]) * win(c, 0.45 + 0.05 * j, 1);
      this.chain(0, T);
      for (let j = 2; j >= 0 && this.hit(0, env); j--) {
        const cur = T.thumb.fl[j], lo = open.thumb.fl[j];
        let a = lo, b = cur;
        for (let it = 0; it < 10; it++) { const m = (a + b) / 2; T.thumb.fl[j] = m; this.chain(0, T); if (this.hit(0, env)) b = m; else a = m; }
        T.thumb.fl[j] = a; this.chain(0, T); fixed++;
      }
      const o = st * ROW;
      for (let f = 0; f < 4; f++) for (let j = 0; j < 3; j++) table[o + f * 3 + j] = T.f[f][j];
      table[o + 12] = T.thumb.tw; table[o + 13] = T.thumb.ab;
      for (let j = 0; j < 3; j++) table[o + 14 + j] = T.thumb.fl[j];
    }
    const res = { off: C.clone().sub(this.H), axis, table, spread: OPEN.spread, r, x, z: zmin, thumb: best, fixed, ms: performance.now() - t0 };
    this.cache.set(key, res);
    return res;
  }

  /* Gegenstück zu _wrap: Finger strecken (gekoppelt), bis kein Glied mehr eindringt */
  _unwrap(f, A, env, rate, min) {
    const g = A.f[f - 1];
    for (let it = 0; it < 60; it++) {
      const prev = g.slice();
      for (let j = 0; j < 3; j++) g[j] = Math.max(min[j], g[j] - rate[j] * 2);
      this.chain(f, A);
      if (!this.hit(f, env)) {
        const to = g.slice();
        let lo = 0, hi = 1;
        for (let k = 0; k < 8; k++) {
          const m = (lo + hi) / 2;
          for (let j = 0; j < 3; j++) g[j] = to[j] + (prev[j] - to[j]) * m;
          this.chain(f, A);
          if (this.hit(f, env)) hi = m; else lo = m;
        }
        for (let j = 0; j < 3; j++) g[j] = to[j] + (prev[j] - to[j]) * lo;
        this.chain(f, A);
        return;
      }
      if (g.every((v, j) => v <= min[j])) return;
    }
  }

  /* Hand an eine Fläche anlegen: Finger beugen sich bis zur Berührung (oder strecken sich, falls sie eindringen),
     der Daumen legt sich durch Abspreizen zur Handflächenseite an. */
  _settle(A, env) {
    this._last = [0, 0, 0, 0, 0];
    const MAX = RANGE.f.map((r) => r[1]), MIN = RANGE.f.map((r) => r[0]);
    for (let f = 1; f <= 4; f++) {
      this.chain(f, A);
      if (this.hit(f, env)) this._unwrap(f, A, env, [1, 0.6, 0.4], MIN);
      else this._wrap(f, A, env, [1, 0.8, 0.55], MAX);
    }
    this.chain(0, A);
    if (this.hit(0, env)) {
      for (let k = 0; k < 40 && this.hit(0, env); k++) { A.thumb.ab -= 1.5; this.chain(0, A); }
    } else this._sweep(0, A, (B) => B.thumb.ab, (B, v) => { B.thumb.ab = v; }, RANGE.ab[1], env, 2);
    this.chain(0, A);
    return A;
  }

  /**
   * Flache Hand auf dem Boden (Liegestütz). Der Boden liegt senkrecht zur Handflächennormale am tiefsten Punkt der
   * Handfläche; Finger und Daumen legen sich an. off = Auflagepunkt relativ zum Handgelenk (Ruhelage).
   */
  plane(base) {
    if (this.cache.has("plane")) return this.cache.get("plane");
    const A = cloneAngles(base), gap = Math.max(0.0004, Math.min(0.0015, this.edge * 0.12));
    let d = -Infinity;
    const scan = (x, y, z) => { d = Math.max(d, (x - this.M.x) * this.n0.x + (y - this.M.y) * this.n0.y + (z - this.M.z) * this.n0.z); };
    for (let i = 0; i < this.palm.length; i += 3) scan(this.palm[i], this.palm[i + 1], this.palm[i + 2]);
    for (const S of this.sets) for (let i = 0; i < S.n; i++) if (S.w[i * 3] + S.w[i * 3 + 1] + S.w[i * 3 + 2] < 0.25) scan(S.p[i * 3], S.p[i * 3 + 1], S.p[i * 3 + 2]);
    this.chain(0, A);                                   // Daumen samt Daumenballen in der Ausgangshaltung
    const T = this._skinned(0);
    for (let i = 0; i < T.length; i += 3) scan(T[i], T[i + 1], T[i + 2]);
    const p = this.M.clone().addScaledVector(this.n0, d + gap + 2e-5);   // + Rechenreserve gegen Rundung
    this._settle(A, { plane: { p, n: this.n0.clone().negate() }, gap });
    const res = { off: p.clone().sub(this.H), angles: A };
    this.cache.set("plane", res);
    return res;
  }

  /**
   * Hand an eine Körperfläche anlegen (Dreiecke in der Ruhelage der Hand, siehe Surface): erst die ganze Hand entlang
   * der Handflächennormale verschieben, bis die Handfläche aufliegt, dann Finger und Daumen anlegen.
   * shift = Verschiebung der Hand (Ruhelage); der Griffpunkt der Armsteuerung verschiebt sich um −shift.
   */
  touch(key, base, surf) {
    if (this.cache.has(key)) return this.cache.get(key);
    const gap = Math.max(0.0004, Math.min(0.0015, this.edge * 0.12)), n0 = this.n0;
    const pts = Array.from(this.palm);
    for (const S of this.sets) for (let i = 0; i < S.n; i++) if (S.w[i * 3] + S.w[i * 3 + 1] + S.w[i * 3 + 2] < 0.25) pts.push(S.p[i * 3], S.p[i * 3 + 1], S.p[i * 3 + 2]);
    const free = (d) => {
      for (let i = 0; i < pts.length; i += 3) if (surf.inside(pts[i] + n0.x * d, pts[i + 1] + n0.y * d, pts[i + 2] + n0.z * d, gap)) return false;
      return true;
    };
    let lo = -0.03, hi = 0.03;                           // lo frei, hi berührt
    if (!free(lo)) lo = 0;
    if (free(hi)) lo = hi;
    else for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (free(m)) lo = m; else hi = m; }
    const shift = n0.clone().multiplyScalar(lo);
    const t = Float32Array.from(surf.t);                // Fläche statt Hand verschieben (gleichwertig)
    for (let i = 0; i < t.length; i += 3) { t[i] -= shift.x; t[i + 1] -= shift.y; t[i + 2] -= shift.z; }
    const moved = new Surface(t);
    const res = { angles: this._settle(cloneAngles(base), { surf: moved, gap }), shift, surf: moved };
    this.cache.set(key, res);
    return res;
  }

  /** Winkel eines Zylindergriffs beim Schließgrad c (0 offen … 1 geschlossen) */
  cylAngles(cyl, c, out) {
    const t = Math.min(1, Math.max(0, c)) * N, i = Math.min(N - 1, Math.floor(t)), k = t - i, T = cyl.table;
    const v = (j) => T[i * ROW + j] + (T[(i + 1) * ROW + j] - T[i * ROW + j]) * k;
    out = out || { f: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], spread: 0, thumb: { tw: 0, ab: 0, fl: [0, 0, 0] } };
    for (let f = 0; f < 4; f++) for (let j = 0; j < 3; j++) out.f[f][j] = v(f * 3 + j);
    out.spread = cyl.spread;
    out.thumb.tw = v(12); out.thumb.ab = v(13);
    for (let j = 0; j < 3; j++) out.thumb.fl[j] = v(14 + j);
    return out;
  }

  /* Hautpunkte eines Fingers in der aktuellen Stellung (für Auswertungen) */
  _skinned(f) {
    const S = this.sets[f], D = this.D[f], out = new Float32Array(S.n * 3);
    for (let i = 0; i < S.n; i++) {
      const x = S.p[i * 3], y = S.p[i * 3 + 1], z = S.p[i * 3 + 2], w = [S.w[i * 3], S.w[i * 3 + 1], S.w[i * 3 + 2]];
      const wr = 1 - w[0] - w[1] - w[2];
      let X = wr * x, Y = wr * y, Z = wr * z;
      for (let j = 0; j < 3; j++) if (w[j]) { const M = D[j]; X += w[j] * (M[0] * x + M[1] * y + M[2] * z + M[9]); Y += w[j] * (M[3] * x + M[4] * y + M[5] * z + M[10]); Z += w[j] * (M[6] * x + M[7] * y + M[8] * z + M[11]); }
      out[i * 3] = X; out[i * 3 + 1] = Y; out[i * 3 + 2] = Z;
    }
    return out;
  }

  /* Daumenspitze (Hautpunkt des Endglieds, am weitesten vom Endgelenk) in der Stellung A */
  _tip(A) {
    const D = this.chain(0, A), S = this.sets[0], J = this.F[0][2].J, X = this.F[0][2].X;
    let best = -Infinity, bi = 0;
    for (let i = 0; i < S.n; i++) {
      if (S.dom[i] !== 2) continue;
      const t = (S.p[i * 3] - J.x) * X.x + (S.p[i * 3 + 1] - J.y) * X.y + (S.p[i * 3 + 2] - J.z) * X.z;
      if (t > best) { best = t; bi = i; }
    }
    const M = D[2], x = S.p[bi * 3], y = S.p[bi * 3 + 1], z = S.p[bi * 3 + 2];
    return new Vector3(M[0] * x + M[1] * y + M[2] * z + M[9], M[3] * x + M[4] * y + M[5] * z + M[10], M[6] * x + M[7] * y + M[8] * z + M[11]);
  }
}

/**
 * Körperfläche als Dreiecksnetz mit Rasterzugriff: Abstand eines Punkts zur nächsten Fläche und Seite (über die
 * Flächennormale). inside() meldet Berührung (Abstand < gap) oder einen Punkt knapp unter der Haut.
 */
export class Surface {
  constructor(tri) {
    this.t = tri;                                       // je Dreieck 9 Zahlen (A, B, C)
    const n = tri.length / 9, cell = (this.cell = 0.015), grid = (this.grid = new Map());
    this.nrm = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const o = k * 9;
      const ux = tri[o + 3] - tri[o], uy = tri[o + 4] - tri[o + 1], uz = tri[o + 5] - tri[o + 2];
      const vx = tri[o + 6] - tri[o], vy = tri[o + 7] - tri[o + 1], vz = tri[o + 8] - tri[o + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      this.nrm[k * 3] = nx / l; this.nrm[k * 3 + 1] = ny / l; this.nrm[k * 3 + 2] = nz / l;
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let j = 0; j < 3; j++) {
        const x = tri[o + j * 3], y = tri[o + j * 3 + 1], z = tri[o + j * 3 + 2];
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
      }
      for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++)
        for (let j = Math.floor(y0 / cell); j <= Math.floor(y1 / cell); j++)
          for (let l2 = Math.floor(z0 / cell); l2 <= Math.floor(z1 / cell); l2++) {
            const key = i + "," + j + "," + l2;
            (grid.get(key) || grid.set(key, []).get(key)).push(k);
          }
    }
  }

  /* nächster Punkt auf Dreieck k (nach Ericson, Real-Time Collision Detection, Abschn. 5.1.5) → out */
  _closest(k, px, py, pz, out) {
    const t = this.t, o = k * 9;
    const ax = t[o], ay = t[o + 1], az = t[o + 2], bx = t[o + 3], by = t[o + 4], bz = t[o + 5], cx = t[o + 6], cy = t[o + 7], cz = t[o + 8];
    const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
    const apx = px - ax, apy = py - ay, apz = pz - az;
    const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    let u = 0, v = 0;                                   // Ergebnis = A + u·AB + v·AC
    if (d1 <= 0 && d2 <= 0) { u = 0; v = 0; }
    else {
      const bpx = px - bx, bpy = py - by, bpz = pz - bz;
      const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
      const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
      const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
      const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
      if (d3 >= 0 && d4 <= d3) { u = 1; v = 0; }
      else if (vc <= 0 && d1 >= 0 && d3 <= 0) { u = d1 / (d1 - d3); v = 0; }
      else if (d6 >= 0 && d5 <= d6) { u = 0; v = 1; }
      else if (vb <= 0 && d2 >= 0 && d6 <= 0) { u = 0; v = d2 / (d2 - d6); }
      else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); u = 1 - w; v = w; }
      else { const den = 1 / (va + vb + vc); u = vb * den; v = vc * den; }
    }
    out[0] = ax + abx * u + acx * v; out[1] = ay + aby * u + acy * v; out[2] = az + abz * u + acz * v;
  }

  /** Abstand (m) zur nächsten Fläche im Umkreis von 1,5 Zellen, Vorzeichen negativ unter der Haut; null, wenn keine Fläche nahe ist */
  dist(x, y, z) {
    const c = this.cell, i0 = Math.floor(x / c), j0 = Math.floor(y / c), l0 = Math.floor(z / c), q = this._q || (this._q = [0, 0, 0]);
    let best = Infinity, bk = -1, bx = 0, by = 0, bz = 0;
    const seen = this._seen || (this._seen = new Set());
    seen.clear();
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (let l = l0 - 1; l <= l0 + 1; l++) {
      const list = this.grid.get(i + "," + j + "," + l);
      if (!list) continue;
      for (const k of list) {
        if (seen.has(k)) continue;
        seen.add(k);
        this._closest(k, x, y, z, q);
        const d = (x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2;
        if (d < best) { best = d; bk = k; bx = q[0]; by = q[1]; bz = q[2]; }
      }
    }
    if (bk < 0) return null;
    const d = Math.sqrt(best), n = this.nrm;
    return (x - bx) * n[bk * 3] + (y - by) * n[bk * 3 + 1] + (z - bz) * n[bk * 3 + 2] < 0 ? -d : d;
  }

  inside(x, y, z, gap) {
    const d = this.dist(x, y, z);
    return d != null && d < gap;
  }
}
