/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · physics/geom.js – Geometrie-Werkzeuge der Physik
   Punkte zusammenführen (Textur-Nähte), Nachbarschaften (CSR), nächster Punkt
   auf einem Dreieck mit Schwerpunktkoordinaten (Ericson, Real-Time Collision
   Detection, Abschn. 5.1.5), räumliches Hash-Gitter (wie in Ten Minute Physics
   „11 – Hashing“, eigene Umsetzung) und PN-Dreiecke (Vlachos et al. 2001).
   Alles auf typisierten Feldern, ohne Speicheranforderung in den Schleifen.
   ───────────────────────────────────────────────────────────────────────────── */

/** Gleiche Raumpunkte zusammenführen: id[i] = eindeutiger Punkt, rep[u] = erster Originalpunkt */
export function weld(pos, n, key = 1e5) {
  const map = new Map(), id = new Int32Array(n), rep = [];
  for (let i = 0; i < n; i++) {
    const k = Math.round(pos[i * 3] * key) + "," + Math.round(pos[i * 3 + 1] * key) + "," + Math.round(pos[i * 3 + 2] * key);
    let u = map.get(k);
    if (u === undefined) { u = rep.length; map.set(k, u); rep.push(i); }
    id[i] = u;
  }
  return { id, rep: Int32Array.from(rep), count: rep.length };
}

/** Kanten-Nachbarschaft als CSR (off[n+1], nb[]) aus Dreiecken (Feld mit je drei Punktnummern) */
export function adjacency(tris, n) {
  const sets = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t], b = tris[t + 1], c = tris[t + 2];
    sets[a].add(b); sets[a].add(c); sets[b].add(a); sets[b].add(c); sets[c].add(a); sets[c].add(b);
  }
  const off = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) off[i + 1] = off[i] + sets[i].size;
  const nb = new Int32Array(off[n]);
  for (let i = 0; i < n; i++) { let k = off[i]; for (const j of sets[i]) nb[k++] = j; }
  return { off, nb };
}

/** Dreiecke je Punkt als CSR */
export function vertexTris(tris, n) {
  const cnt = new Int32Array(n + 1);
  for (let t = 0; t < tris.length; t++) cnt[tris[t] + 1]++;
  for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
  const fill = cnt.slice(0, n), list = new Int32Array(tris.length);
  for (let t = 0; t < tris.length; t++) list[fill[tris[t]]++] = (t / 3) | 0;
  return { off: cnt, list };
}

/** Kantenliste (a < b) aus Dreiecken, dazu die beiden gegenüberliegenden Punkte (−1 am Rand) */
export function edgeList(tris) {
  const map = new Map(), E = [];
  for (let t = 0; t < tris.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = tris[t + k], b = tris[t + ((k + 1) % 3)], c = tris[t + ((k + 2) % 3)];
      const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * 4194304 + hi;
      const e = map.get(key);
      if (e === undefined) { map.set(key, E.length); E.push([lo, hi, c, -1]); }
      else if (E[e][3] < 0) E[e][3] = c;
    }
  }
  return E;
}

/**
 * Nächster Punkt auf Dreieck (A, B, C) zu P. Ergebnis in out: [x, y, z, u, v] mit Punkt = A + u·AB + v·AC.
 * Koordinaten als einzelne Zahlen (kein Objekt), damit die Schleifen ohne Speicheranforderung bleiben.
 */
export function closestOnTri(ax, ay, az, bx, by, bz, cx, cy, cz, px, py, pz, out) {
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let u = 0, v = 0;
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
  out[3] = u; out[4] = v;
}

/**
 * Räumliches Hash-Gitter für Punktmengen: einmal je Bild füllen (Zählsortierung), dann Nachbarn abfragen.
 * Zellgröße = typischer Suchradius. Gleiche Idee wie Ten Minute Physics „11 – Hashing“.
 */
export class HashGrid {
  constructor(spacing, maxN) {
    this.s = spacing;
    this.size = Math.max(64, 2 * maxN);
    this.start = new Int32Array(this.size + 1);
    this.items = new Int32Array(maxN);
    this.cellOf = new Int32Array(maxN);
    this.qIds = new Int32Array(Math.max(64, maxN));
    this.qN = 0;
  }
  _h(xi, yi, zi) { return Math.abs((xi * 92837111) ^ (yi * 689287499) ^ (zi * 283923481)) % this.size; }
  /** pos: Float32Array (x,y,z …), n Punkte; mask (optional): nur Punkte mit mask[i] ≠ 0 */
  build(pos, n, mask) {
    const s = this.s, st = this.start;
    st.fill(0);
    for (let i = 0; i < n; i++) {
      if (mask && !mask[i]) { this.cellOf[i] = -1; continue; }
      const h = this._h(Math.floor(pos[i * 3] / s), Math.floor(pos[i * 3 + 1] / s), Math.floor(pos[i * 3 + 2] / s));
      this.cellOf[i] = h;
      st[h]++;
    }
    let acc = 0;
    for (let h = 0; h < this.size; h++) { acc += st[h]; st[h] = acc; }
    st[this.size] = acc;
    for (let i = 0; i < n; i++) { const h = this.cellOf[i]; if (h >= 0) this.items[--st[h]] = i; }
  }
  /** Alle Punkte in Zellen, die die Kugel (x, y, z, r) berühren → this.qIds[0 … qN) */
  query(x, y, z, r) {
    const s = this.s, st = this.start;
    const x0 = Math.floor((x - r) / s), x1 = Math.floor((x + r) / s);
    const y0 = Math.floor((y - r) / s), y1 = Math.floor((y + r) / s);
    const z0 = Math.floor((z - r) / s), z1 = Math.floor((z + r) / s);
    let n = 0;
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) for (let k = z0; k <= z1; k++) {
      const h = this._h(i, j, k);
      for (let q = st[h]; q < st[h + 1]; q++) {
        if (n >= this.qIds.length) { const a = new Int32Array(this.qIds.length * 2); a.set(this.qIds); this.qIds = a; }
        this.qIds[n++] = this.items[q];
      }
    }
    this.qN = n;
    return n;
  }
}

/** Gitter für Dreiecke (einmalig, z. B. für die Erzeugung der Kleidung): Zellen → Dreiecksnummern */
export class TriGrid {
  constructor(pos, tris, cell = 0.02) {
    this.p = pos; this.t = tris; this.cell = cell;
    const map = (this.map = new Map());
    for (let k = 0; k < tris.length / 3; k++) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let j = 0; j < 3; j++) {
        const v = tris[k * 3 + j] * 3;
        x0 = Math.min(x0, pos[v]); y0 = Math.min(y0, pos[v + 1]); z0 = Math.min(z0, pos[v + 2]);
        x1 = Math.max(x1, pos[v]); y1 = Math.max(y1, pos[v + 1]); z1 = Math.max(z1, pos[v + 2]);
      }
      for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++)
        for (let j = Math.floor(y0 / cell); j <= Math.floor(y1 / cell); j++)
          for (let l = Math.floor(z0 / cell); l <= Math.floor(z1 / cell); l++) {
            const key = i + "," + j + "," + l;
            let a = map.get(key);
            if (!a) map.set(key, (a = []));
            a.push(k);
          }
    }
    this.out = new Float64Array(5);
    this.seen = new Uint32Array(tris.length / 3);
    this.stamp = 0;
  }
  /** Nächster Punkt im Umkreis r: {tri, x, y, z, u, v, d} oder null; filter(k) kann Dreiecke ausschließen */
  closest(x, y, z, r = 0.06, filter) {
    const c = this.cell, P = this.p, T = this.t, o = this.out;
    let best = r * r, res = null;
    this.stamp++;
    const R = Math.ceil(r / c);
    const i0 = Math.floor(x / c), j0 = Math.floor(y / c), l0 = Math.floor(z / c);
    for (let i = i0 - R; i <= i0 + R; i++) for (let j = j0 - R; j <= j0 + R; j++) for (let l = l0 - R; l <= l0 + R; l++) {
      const list = this.map.get(i + "," + j + "," + l);
      if (!list) continue;
      for (const k of list) {
        if (this.seen[k] === this.stamp) continue;
        this.seen[k] = this.stamp;
        if (filter && !filter(k)) continue;
        const a = T[k * 3] * 3, b = T[k * 3 + 1] * 3, cc = T[k * 3 + 2] * 3;
        closestOnTri(P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2], P[cc], P[cc + 1], P[cc + 2], x, y, z, o);
        const d = (x - o[0]) ** 2 + (y - o[1]) ** 2 + (z - o[2]) ** 2;
        if (d < best) { best = d; res = { tri: k, x: o[0], y: o[1], z: o[2], u: o[3], v: o[4], d: 0 }; }
      }
    }
    if (res) res.d = Math.sqrt(best);
    return res;
  }
}

/**
 * PN-Dreieck (Vlachos et al. 2001): glatte kubische Fläche über einem Dreieck aus Eckpunkten und Normalen.
 * Gleiche Kantenregel wie subdivide.js – die Kleidung liegt damit auf derselben runden Fläche wie die gezeichnete Haut.
 * P0..P2, N0..N2: [x, y, z]; (w0, w1, w2) Schwerpunktkoordinaten; out = [x, y, z]
 */
export function pnPoint(P0, P1, P2, N0, N1, N2, w0, w1, w2, out) {
  const w = (Pi, Pj, Ni) => (Pj[0] - Pi[0]) * Ni[0] + (Pj[1] - Pi[1]) * Ni[1] + (Pj[2] - Pi[2]) * Ni[2];
  const b = (Pi, Pj, Ni, k) => (2 * Pi[k] + Pj[k] - w(Pi, Pj, Ni) * Ni[k]) / 3;
  for (let k = 0; k < 3; k++) {
    const b300 = P0[k], b030 = P1[k], b003 = P2[k];
    const b210 = b(P0, P1, N0, k), b120 = b(P1, P0, N1, k), b021 = b(P1, P2, N1, k);
    const b012 = b(P2, P1, N2, k), b102 = b(P2, P0, N2, k), b201 = b(P0, P2, N0, k);
    const E = (b210 + b120 + b021 + b012 + b102 + b201) / 6, Vc = (b300 + b030 + b003) / 3;
    const b111 = E + (E - Vc) / 2;
    out[k] = b300 * w0 * w0 * w0 + b030 * w1 * w1 * w1 + b003 * w2 * w2 * w2
      + 3 * (b210 * w0 * w0 * w1 + b120 * w0 * w1 * w1 + b201 * w0 * w0 * w2 + b021 * w1 * w1 * w2 + b102 * w0 * w2 * w2 + b012 * w1 * w2 * w2)
      + 6 * b111 * w0 * w1 * w2;
  }
  return out;
}

/** Abstand Punkt–Strecke (A→B) im Quadrat und Parameter t; out = [t, qx, qy, qz] (nächster Punkt) */
export function segClosest(ax, ay, az, bx, by, bz, px, py, pz, out) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, L2 = dx * dx + dy * dy + dz * dz;
  let t = L2 > 0 ? ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  out[0] = t; out[1] = ax + dx * t; out[2] = ay + dy * t; out[3] = az + dz * t;
  return (px - out[1]) ** 2 + (py - out[2]) ** 2 + (pz - out[3]) ** 2;
}

/** Kleinster Abstand zweier Strecken (P1→Q1, P2→Q2) im Quadrat (Ericson, Real-Time Collision Detection 5.1.9) */
export function segSegDist2(p1x, p1y, p1z, q1x, q1y, q1z, p2x, p2y, p2z, q2x, q2y, q2z) {
  const d1x = q1x - p1x, d1y = q1y - p1y, d1z = q1z - p1z, d2x = q2x - p2x, d2y = q2y - p2y, d2z = q2z - p2z;
  const rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz;
  const cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  let s = 0, t = 0;
  if (a <= 1e-12 && e <= 1e-12) return rx * rx + ry * ry + rz * rz;
  if (a <= 1e-12) t = cl(f / e);
  else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= 1e-12) s = cl(-c / a);
    else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b;
      s = den > 1e-14 ? cl((b * f - c * e) / den) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = cl(-c / a); } else if (t > 1) { t = 1; s = cl((b - c) / a); }
    }
  }
  const x = p1x + d1x * s - p2x - d2x * t, y = p1y + d1y * s - p2y - d2y * t, z = p1z + d1z * s - p2z - d2z * t;
  return x * x + y * y + z * z;
}

const _ct = new Float64Array(5);
/**
 * Kleinster Abstand Strecke (P→Q) ↔ Dreieck (A, B, C) im Quadrat; 0, wenn die Strecke das Dreieck durchstößt
 * (Schnitttest nach Möller–Trumbore).
 */
export function segTriDist2(px, py, pz, qx, qy, qz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const dx = qx - px, dy = qy - py, dz = qz - pz;
  const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
  const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
  const det = e1x * hx + e1y * hy + e1z * hz;
  if (Math.abs(det) > 1e-14) {
    const inv = 1 / det, sx = px - ax, sy = py - ay, sz = pz - az;
    const u = (sx * hx + sy * hy + sz * hz) * inv;
    if (u >= 0 && u <= 1) {
      const kx = sy * e1z - sz * e1y, ky = sz * e1x - sx * e1z, kz = sx * e1y - sy * e1x;
      const v = (dx * kx + dy * ky + dz * kz) * inv;
      if (v >= 0 && u + v <= 1) { const t = (e2x * kx + e2y * ky + e2z * kz) * inv; if (t >= 0 && t <= 1) return 0; }
    }
  }
  let best = segSegDist2(px, py, pz, qx, qy, qz, ax, ay, az, bx, by, bz);
  best = Math.min(best, segSegDist2(px, py, pz, qx, qy, qz, bx, by, bz, cx, cy, cz), segSegDist2(px, py, pz, qx, qy, qz, cx, cy, cz, ax, ay, az));
  closestOnTri(ax, ay, az, bx, by, bz, cx, cy, cz, px, py, pz, _ct);
  best = Math.min(best, (px - _ct[0]) ** 2 + (py - _ct[1]) ** 2 + (pz - _ct[2]) ** 2);
  closestOnTri(ax, ay, az, bx, by, bz, cx, cy, cz, qx, qy, qz, _ct);
  return Math.min(best, (qx - _ct[0]) ** 2 + (qy - _ct[1]) ** 2 + (qz - _ct[2]) ** 2);
}
