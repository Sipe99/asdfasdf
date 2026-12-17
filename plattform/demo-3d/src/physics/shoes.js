/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · physics/shoes.js – Sportschuhe
   Schuhe sind steif: keine Stoffsimulation, sondern eine feste Hülle aus der
   Fußhaut der Figur, an dieselben Knochen gebunden – sie geht mit Fuß und
   Zehengelenk mit. Aufbau (einmal je Figur, in der Ruhehaltung):
    · Hülle 4,5 mm über der Haut; Mulden (Zehenzwischenräume, Fußgewölbe) werden
      aufgefüllt, Kuppen bleiben – eine glatte Zehenkappe statt einzelner Zehen
    · Sohle seitlich etwas breiter; die Unterseite liegt 1,5 mm unter der
      Fußsohle (der Boden verdeckt sie im Stand). Die Figur steht nicht höher:
      Griffe, Bodenkontakt und Kollisionsprüfung bleiben unverändert.
    · Schaftrand als gerade Schnittkante (Dreiecke werden an der Höhe geteilt),
      mit Kragen bis auf die Haut – kein Blick in den Spalt
    · Farben (Laufsohle, Zwischensohle, Obermaterial, Zunge, Schnürung, Kragen)
      je Bildpunkt aus der Lage in der Ruhehaltung: saubere Kanten
   Die Fußhaut im Schuh wird bei deckenden Schuhen ausgeblendet (muscles.js,
   uShoeHide): so kann sie nirgends durch den Schuh flimmern. Ohne Schuhe und in
   der Muskelansicht (Schuh halb durchsichtig) ist sie wieder sichtbar.
   ───────────────────────────────────────────────────────────────────────────── */
import { BufferGeometry, BufferAttribute, SkinnedMesh, MeshStandardMaterial, Matrix3, Matrix4, Vector3, Color } from "three";

const UPPER = 0.0045;         // Obermaterial über der Haut (m)
const SOLE_DN = 0.0015;       // Unterseite unter der Fußsohle
const FLARE = 0.0075;         // Sohle seitlich über den Fuß hinaus
const MAXOFF = 0.016, MAXTOE = 0.03;   // größte Auffüllung (Zehenkappe: tiefe Zehenzwischenräume)
const SMOOTH = 160, NSMOOTH = 60;   // Glättungsschritte: Hülle, Normalen
const OUT_H = 0.0075;         // Laufsohle bis (Höhe über dem Boden, Ruhehaltung)
const MID_H = 0.026, MID_TOE = 0.018;   // Zwischensohle bis: Ferse … Zehen
const COLLAR = 0.010;         // Kragenband unter dem Schaftrand
const HIDE = 0.004;           // Fußhaut ab 4 mm unter dem Schaftrand ausblenden
const COLORS = { outsole: 0x2b2d31, midsole: 0xeceae4, upper: 0x3d4f6a, tongue: 0x33435b, collar: 0x202328, lace: 0xf2f2ee };

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const CACHE = new WeakMap();

/** Höhe des Schaftrands (Welt, Ruhehaltung) an der Ferse/seitlich: knapp unter dem Knöchel (Halbschuh) */
export function shoeTop(B) {
  const r = B.fig.rig.rest;
  return Math.min(r.footL.p.y, r.footR.p.y) - 0.017;
}
/** Schaftrand über dem Grundmaß: Zunge vorn, Fersenlasche hinten (a längs, c quer zum Fuß, ab Knöchel) */
const rise = (a, c) => 0.026 * ss(0, 0.045, a) * (1 - ss(0.013, 0.026, Math.abs(c))) + 0.007 * ss(-0.03, -0.06, a);
const midH = (a) => MID_H + (MID_TOE - MID_H) * ss(0.02, 0.16, a);

/** Fußrahmen je Seite (Ruhehaltung): a = längs (Knöchel → Zehen), c = quer; Punkt → [a, c] des näheren Fußes */
function footFrames(B) {
  const rest = B.fig.rig.rest;
  const F = ["L", "R"].map((s) => {
    const p = rest["foot" + s].p, q = rest["toe" + s].p;
    const dir = new Vector3(q.x - p.x, 0, q.z - p.z).normalize();
    return { x: p.x, z: p.z, dx: dir.x, dz: dir.z };
  });
  return (x, z, out) => {
    const f = (x - F[0].x) ** 2 + (z - F[0].z) ** 2 < (x - F[1].x) ** 2 + (z - F[1].z) ** 2 ? F[0] : F[1];
    const rx = x - f.x, rz = z - f.z;
    out[0] = rx * f.dx + rz * f.dz; out[1] = rx * f.dz - rz * f.dx; out[2] = f === F[0] ? 0 : 1;
    return out;
  };
}

/** Konvexe Hülle in der Ebene (gegen den Uhrzeigersinn) */
function hull2(P) {
  P = P.slice().sort((A, Bq) => A[0] - Bq[0] || A[1] - Bq[1]);
  if (P.length < 3) return P;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
/** nächster Punkt auf dem Rand eines Vielecks */
function closestOnPoly(H, x, z) {
  let best = Infinity, bx = x, bz = z;
  for (let i = 0; i < H.length; i++) {
    const a = H[i], b = H[(i + 1) % H.length], ex = b[0] - a[0], ez = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
    const px = a[0] + ex * t, pz = a[1] + ez * t, d2 = (px - x) ** 2 + (pz - z) ** 2;
    if (d2 < best) { best = d2; bx = px; bz = pz; }
  }
  return [bx, bz];
}

/** Geometrie (Netzraum der Figur) aus der Fußhaut; je Figur einmal */
function shoeGeometry(B) {
  const mesh = B.mesh, g = mesh.geometry;
  if (CACHE.has(g)) return CACHE.get(g);
  const n = B.n, T = B.tri, R = B.rest, RN = B.restN, P0 = B.p0, BSI = B.si, BSW = B.sw;
  const top = shoeTop(B), frame = footFrames(B), ac = [0, 0, 0];
  mesh.updateMatrixWorld(true);
  const toMesh = new Matrix3().setFromMatrix4(new Matrix4().copy(mesh.matrixWorld).invert());
  // Abstand unter dem Schaftrand je Hautpunkt (< 0: im Schuh)
  const fv = new Float32Array(n);
  for (let u = 0; u < n; u++) { frame(R[u * 3], R[u * 3 + 2], ac); fv[u] = R[u * 3 + 1] - top - rise(ac[0], ac[1]); }
  const f = (u) => fv[u];

  // 1) Dreiecke, die unter den Schaftrand reichen, und ihre Punkte
  const inU = new Uint8Array(n), tris = [];
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t], b = T[t + 1], c = T[t + 2];
    if (f(a) < 0 || f(b) < 0 || f(c) < 0) { tris.push(a, b, c); inU[a] = inU[b] = inU[c] = 1; }
  }
  const list = [];
  for (let u = 0; u < n; u++) if (inU[u]) list.push(u);

  // 2) Hülle in der Ruhehaltung (Welt): wie ein darübergespanntes Tuch – Mulden (Zehenzwischenräume, Gewölbe)
  //    werden überbrückt, Kuppen bleiben. Jeder Punkt bewegt sich nur entlang einer geglätteten Normalen NS
  //    (zwischen den Zehen zeigt sie nach vorn, nicht zur Nachbarzehe; kein Verrutschen auf der Haut).
  //    Abstand: mindestens dmin zur Haut (entlang ihrer Normalen), nicht tiefer als SOLE_DN unter dem Boden.
  //    Am Schaftrand wird nicht geglättet: dort bleibt die Hülle im gleichmäßigen Abstand (gerade Kante).
  const { off: AO, nb: AN } = B.adj;
  const NS = new Float32Array(n * 3), NT = new Float32Array(n * 3);
  for (const u of list) for (let k = 0; k < 3; k++) NS[u * 3 + k] = RN[u * 3 + k];
  for (let it = 0; it < NSMOOTH; it++) {
    for (const u of list) {
      let x = NS[u * 3], y = NS[u * 3 + 1], z = NS[u * 3 + 2];
      for (let k = AO[u]; k < AO[u + 1]; k++) { const v = AN[k]; if (inU[v]) { x += NS[v * 3]; y += NS[v * 3 + 1]; z += NS[v * 3 + 2]; } }
      const l = Math.hypot(x, y, z) || 1;
      NT[u * 3] = x / l; NT[u * 3 + 1] = y / l; NT[u * 3 + 2] = z / l;
    }
    for (const u of list) for (let k = 0; k < 3; k++) NS[u * 3 + k] = NT[u * 3 + k];
  }
  const S = new Float32Array(n * 3), d = new Float32Array(n), dlo = new Float32Array(n), dhi = new Float32Array(n), lam = new Float32Array(n);
  for (const u of list) {
    const dmin = UPPER + (SOLE_DN - UPPER) * ss(-0.35, -0.75, RN[u * 3 + 1]);
    const c = NS[u * 3] * RN[u * 3] + NS[u * 3 + 1] * RN[u * 3 + 1] + NS[u * 3 + 2] * RN[u * 3 + 2];
    dlo[u] = c > 0.3 ? dmin / c : dmin;
    frame(R[u * 3], R[u * 3 + 2], ac);
    dhi[u] = ac[0] > 0.08 ? MAXTOE : MAXOFF;
    if (NS[u * 3 + 1] < -0.05) dhi[u] = Math.min(dhi[u], (R[u * 3 + 1] + SOLE_DN) / -NS[u * 3 + 1]);
    dhi[u] = Math.max(dhi[u], dlo[u]);
    lam[u] = 0.5 * ss(0.004, 0.022, -f(u));
    d[u] = dlo[u];
  }
  const place = (u) => { for (let k = 0; k < 3; k++) S[u * 3 + k] = R[u * 3 + k] + NS[u * 3 + k] * d[u]; };
  for (const u of list) place(u);
  const nd = new Float32Array(n);
  for (let it = 0; it < SMOOTH; it++) {
    for (const u of list) {
      nd[u] = d[u];
      if (!lam[u]) continue;
      let sx = 0, sy = 0, sz = 0, m = 0;
      for (let k = AO[u]; k < AO[u + 1]; k++) { const v = AN[k]; if (inU[v]) { sx += S[v * 3]; sy += S[v * 3 + 1]; sz += S[v * 3 + 2]; m++; } }
      if (!m) continue;
      const L = (sx / m - S[u * 3]) * NS[u * 3] + (sy / m - S[u * 3 + 1]) * NS[u * 3 + 1] + (sz / m - S[u * 3 + 2]) * NS[u * 3 + 2];
      nd[u] = Math.min(dhi[u], Math.max(dlo[u], d[u] + lam[u] * L));
    }
    for (const u of list) { d[u] = nd[u]; place(u); }
  }
  // Schmale, tiefe Zehenzwischenräume schließt das Glätten nicht (die Wände stehen fast parallel). Vorn und
  // unten (Schuhspitze, Sohlenrand) rücken daher seitlich gerichtete Punkte waagrecht an den Umriss des Fußes
  // (konvexe Hülle von oben gesehen) – wie beim Leisten eines Schuhs.
  for (let side = 0; side < 2; side++) {
    const mine = list.filter((u) => { frame(R[u * 3], R[u * 3 + 2], ac); return ac[2] === side; });
    const H = hull2(mine.filter((u) => S[u * 3 + 1] < 0.045).map((u) => [S[u * 3], S[u * 3 + 2]]));
    if (H.length < 3) continue;
    for (const u of mine) {
      const y = S[u * 3 + 1];
      frame(R[u * 3], R[u * 3 + 2], ac);
      const wy = (1 - ss(0.028, 0.042, y)) * ss(0.1, 0.13, ac[0]);
      const nh = Math.hypot(NS[u * 3], NS[u * 3 + 2]);
      if (!wy || nh < 0.6) continue;
      const q = closestOnPoly(H, S[u * 3], S[u * 3 + 2]);
      const dx = q[0] - S[u * 3], dz = q[1] - S[u * 3 + 2], dl = Math.hypot(dx, dz);
      if (dl < 1e-6 || (dx * NS[u * 3] + dz * NS[u * 3 + 2]) / (dl * nh) < 0.3) continue;
      const w = wy * (1 - ss(0.016, 0.026, dl));
      S[u * 3] += dx * w; S[u * 3 + 2] += dz * w;
    }
  }

  // 3) Sohle seitlich breiter (entlang der Normalen der geglätteten Hülle, nicht der Haut: sonst stünden die
  //    Zehenspitzen einzeln vor); Versatz → Netzraum; Lage für die Farben (Höhe, längs, quer, unter dem Rand)
  const SN = new Float32Array(n * 3);
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
    const ux = S[b] - S[a], uy = S[b + 1] - S[a + 1], uz = S[b + 2] - S[a + 2], wx = S[c] - S[a], wy = S[c + 1] - S[a + 1], wz = S[c + 2] - S[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    for (const q of [a, b, c]) { SN[q] += nx; SN[q + 1] += ny; SN[q + 2] += nz; }
  }
  const offM = new Float32Array(n * 3), att = new Float32Array(n * 4), v = new Vector3();
  for (const u of list) {
    const l = Math.hypot(SN[u * 3], SN[u * 3 + 1], SN[u * 3 + 2]) || 1, nx = SN[u * 3] / l, nz = SN[u * 3 + 2] / l, hl = Math.hypot(nx, nz);
    frame(S[u * 3], S[u * 3 + 2], ac);
    const h = midH(ac[0]), fl = hl > 1e-6 ? FLARE * (1 - ss(h - 0.003, h + 0.007, S[u * 3 + 1])) * ss(0.15, 0.45, hl) / hl : 0;
    v.set(S[u * 3] - R[u * 3] + nx * fl, S[u * 3 + 1] - R[u * 3 + 1], S[u * 3 + 2] - R[u * 3 + 2] + nz * fl).applyMatrix3(toMesh);
    offM[u * 3] = v.x; offM[u * 3 + 1] = v.y; offM[u * 3 + 2] = v.z;
    att[u * 4] = S[u * 3 + 1]; att[u * 4 + 1] = ac[0]; att[u * 4 + 2] = ac[1]; att[u * 4 + 3] = f(u);
  }

  // 4) Hülle: Dreiecke an der Randhöhe teilen; Kragen von der Schnittkante bis auf die Haut
  const pos = [], si = [], sw = [], at = [], idx = [], map = new Map();
  const wsum = new Map();
  const push = (px, py, pz, a4, sI, sW) => { pos.push(px, py, pz); at.push(...a4); si.push(...sI); sw.push(...sW); return pos.length / 3 - 1; };
  const V = (u) => {
    let k = map.get(u);
    if (k === undefined) {
      k = push(P0[u * 3] + offM[u * 3], P0[u * 3 + 1] + offM[u * 3 + 1], P0[u * 3 + 2] + offM[u * 3 + 2],
        att.subarray(u * 4, u * 4 + 4), BSI.subarray(u * 4, u * 4 + 4), BSW.subarray(u * 4, u * 4 + 4));
      map.set(u, k);
    }
    return k;
  };
  // Gewichte an einer Schnittkante: beide Punkte gemischt, die vier größten behalten
  const blendW = (p, q, t) => {
    wsum.clear();
    for (let k = 0; k < 4; k++) {
      const wp = BSW[p * 4 + k] * (1 - t), wq = BSW[q * 4 + k] * t;
      if (wp > 0) wsum.set(BSI[p * 4 + k], (wsum.get(BSI[p * 4 + k]) || 0) + wp);
      if (wq > 0) wsum.set(BSI[q * 4 + k], (wsum.get(BSI[q * 4 + k]) || 0) + wq);
    }
    const best = [...wsum.entries()].sort((A, Bq) => Bq[1] - A[1]).slice(0, 4);
    const tot = best.reduce((s2, e) => s2 + e[1], 0) || 1;
    const I4 = [0, 0, 0, 0], W4 = [0, 0, 0, 0];
    best.forEach((e, k) => { I4[k] = e[0]; W4[k] = e[1] / tot; });
    return [I4, W4];
  };
  const cut = new Map();                                 // Kante → { outer, inner }
  const E = (p, q) => {
    const key = p < q ? p * n + q : q * n + p;
    let e = cut.get(key);
    if (e) return e;
    const t = f(p) / (f(p) - f(q));
    const L = (A, w, k) => A[p * w + k] + (A[q * w + k] - A[p * w + k]) * t;
    const [I4, W4] = blendW(p, q, t);
    const a4 = [L(att, 4, 0) + 0.002, L(att, 4, 1), L(att, 4, 2), 0];
    const outer = push(L(P0, 3, 0) + L(offM, 3, 0), L(P0, 3, 1) + L(offM, 3, 1), L(P0, 3, 2) + L(offM, 3, 2), a4, I4, W4);
    // innen: auf der Haut (1,5 mm hinein, damit die nachgebende Haut keinen Spalt öffnet)
    v.set(L(RN, 3, 0), L(RN, 3, 1), L(RN, 3, 2)).normalize().multiplyScalar(-0.0015).applyMatrix3(toMesh);
    const inner = push(L(P0, 3, 0) + v.x, L(P0, 3, 1) + v.y, L(P0, 3, 2) + v.z, a4, I4, W4);
    e = { outer, inner };
    cut.set(key, e);
    return e;
  };
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t], b = tris[t + 1], c = tris[t + 2];
    if (f(a) < 0 && f(b) < 0 && f(c) < 0) { idx.push(V(a), V(b), V(c)); continue; }
    // Teil unter dem Rand (Reihenfolge wie im Dreieck: Vorderseite bleibt außen)
    const poly = [], edge = [];
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      if (f(p) < 0) poly.push(V(p));
      if ((f(p) < 0) !== (f(q) < 0)) { const e = E(p, q); edge.push(poly.length, e); poly.push(e.outer); }
    }
    for (let k = 1; k + 1 < poly.length; k++) idx.push(poly[0], poly[k], poly[k + 1]);
    // Randstück s1 → s2 (in Umlaufrichtung); der Kragen setzt es gegenläufig fort
    let [i1, e1, i2, e2] = edge;
    if (i2 !== i1 + 1) [e1, e2] = [e2, e1];               // Randstück läuft über das Ende der Liste
    idx.push(e2.outer, e1.outer, e1.inner, e2.outer, e1.inner, e2.inner);
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute("skinIndex", new BufferAttribute(new Uint16Array(si), 4));
  geo.setAttribute("skinWeight", new BufferAttribute(new Float32Array(sw), 4));
  geo.setAttribute("aShoe", new BufferAttribute(new Float32Array(at), 4));
  geo.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  CACHE.set(g, geo);
  return geo;
}

/** Ausblende-Wert der Körperhaut (je gezeichnetem Punkt): > 0,5 im Schuh */
function hideAttr(B) {
  const g = B.mesh.geometry;
  if (g.attributes.aShoeY) return;
  const id = B.renderId, R = B.rest, cnt = g.attributes.position.count, top = shoeTop(B) - HIDE, frame = footFrames(B), ac = [0, 0, 0];
  const a = new Float32Array(cnt);
  for (let i = 0; i < cnt; i++) {
    const u = id[i];
    frame(R[u * 3], R[u * 3 + 2], ac);
    a[i] = 0.5 + (top + rise(ac[0], ac[1]) - R[u * 3 + 1]) * 50;
  }
  g.setAttribute("aShoeY", new BufferAttribute(a, 1));
}

const f4 = (x) => x.toFixed(4);
function shoeMaterial(top) {
  const m = new MeshStandardMaterial({ name: "schuhe", roughness: 0.6, metalness: 0 });
  const U = {
    uOut: { value: new Color(COLORS.outsole) }, uMid: { value: new Color(COLORS.midsole) }, uUp: { value: new Color(COLORS.upper) },
    uTon: { value: new Color(COLORS.tongue) }, uCol: { value: new Color(COLORS.collar) }, uLace: { value: new Color(COLORS.lace) },
    uTop: { value: top },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aShoe;\nvarying vec4 vShoe;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShoe = aShoe;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
uniform vec3 uOut, uMid, uUp, uTon, uCol, uLace; uniform float uTop;
varying vec4 vShoe;
float stepAA(float e, float x) { float w = max(fwidth(x), 1e-5); return smoothstep(e - w, e + w, x); }`)
      .replace("#include <color_fragment>", `{
  float y = vShoe.x, a = vShoe.y, c = abs(vShoe.z);
  float rim = uTop + 0.026 * smoothstep(0.0, 0.045, a) * (1.0 - smoothstep(0.013, 0.026, c)) + 0.007 * (1.0 - smoothstep(-0.06, -0.03, a));
  float midH = mix(${f4(MID_H)}, ${f4(MID_TOE)}, smoothstep(0.02, 0.16, a));
  vec3 col = mix(uOut, uMid, stepAA(${f4(OUT_H)}, y));
  col = mix(col, uUp, stepAA(midH, y));
  // Zunge mit Ösenleisten und Schnürung oben auf dem Rist
  float panel = stepAA(midH + 0.012, y) * stepAA(0.022, a) * (1.0 - stepAA(0.112, a)) * (1.0 - stepAA(0.021, c));
  col = mix(col, uTon, panel);
  col = mix(col, uCol, panel * stepAA(0.0158, c));
  float bar = 0.5 + 0.5 * cos(6.2831853 * (a - 0.036) / 0.0115);
  col = mix(col, uLace, panel * (1.0 - stepAA(0.0125, c)) * (1.0 - stepAA(0.1, a)) * stepAA(0.028, a) * stepAA(0.55, bar));
  // Kragen am Schaftrand
  col = mix(col, uCol, stepAA(${f4(-COLLAR)}, y - rim));
  diffuseColor.rgb *= col;
}`);
  };
  m.customProgramCacheKey = () => "sportschuhe";
  return m;
}

/** Schuhe für die Figur (CpuBody B): an deren Skelett gebunden, neben dem Körpernetz eingehängt */
export function makeShoes(B) {
  const mesh = B.mesh;
  hideAttr(B);
  const shoes = new SkinnedMesh(shoeGeometry(B), shoeMaterial(shoeTop(B)));
  shoes.name = "Sportschuhe";
  shoes.position.copy(mesh.position); shoes.quaternion.copy(mesh.quaternion); shoes.scale.copy(mesh.scale);
  shoes.bindMode = mesh.bindMode;
  shoes.bind(mesh.skeleton, mesh.bindMatrix);
  shoes.castShadow = true; shoes.receiveShadow = true; shoes.frustumCulled = false;
  mesh.parent.add(shoes);
  return shoes;
}

/** Schuhe entfernen (die Geometrie bleibt für die Figur zwischengespeichert) */
export function removeShoes(shoes) {
  if (!shoes) return;
  if (shoes.parent) shoes.parent.remove(shoes);
  shoes.material.dispose();
}
