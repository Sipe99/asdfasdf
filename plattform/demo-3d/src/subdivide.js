/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · subdivide.js
   Glättet ein (skinned) Dreiecksnetz um eine Stufe: jedes Dreieck wird zu vier.
   Neue Kantenpunkte liegen auf der gekrümmten Fläche, die die Normalen beschreiben
   (PN-Dreiecke, Vlachos et al. 2001) – die Originalpunkte bleiben, die Silhouette
   wird runder, ohne zu schrumpfen. UVs werden linear geteilt, Hautgewichte gemischt.
   ───────────────────────────────────────────────────────────────────────────── */
import { BufferGeometry, BufferAttribute, Uint16BufferAttribute, Uint32BufferAttribute } from "three";

const KEY = 1e5;
const posKey = (x, y, z) => Math.round(x * KEY) + "," + Math.round(y * KEY) + "," + Math.round(z * KEY);

// Gemeinsame, geglättete Normale je Raumpunkt (auch über mehrere Netzteile hinweg, z. B. Kopf/Körper)
export function weldedNormals(geometries) {
  const sum = new Map();
  for (const g of geometries) {
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) {
      const k = posKey(p[i], p[i + 1], p[i + 2]);
      const s = sum.get(k) || [0, 0, 0];
      s[0] += n[i]; s[1] += n[i + 1]; s[2] += n[i + 2];
      sum.set(k, s);
    }
  }
  for (const s of sum.values()) { const l = Math.hypot(s[0], s[1], s[2]) || 1; s[0] /= l; s[1] /= l; s[2] /= l; }
  return sum;
}

function mixSkin(si, sw, a, b) {
  const m = new Map();
  for (const v of [a, b]) for (let k = 0; k < 4; k++) {
    const w = sw[v * 4 + k]; if (w <= 0) continue;
    const j = si[v * 4 + k]; m.set(j, (m.get(j) || 0) + w * 0.5);
  }
  const top = [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
  const tot = top.reduce((s, e) => s + e[1], 0) || 1;
  const idx = [0, 0, 0, 0], wt = [0, 0, 0, 0];
  top.forEach((e, k) => { idx[k] = e[0]; wt[k] = e[1] / tot; });
  return [idx, wt];
}

/** Eine Stufe PN-Unterteilung. smooth: Map aus weldedNormals (für rissfreie Nähte). */
export function subdivideOnce(geo, smooth) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array;
  const UV = geo.attributes.uv ? geo.attributes.uv.array : null;
  const SI = geo.attributes.skinIndex ? geo.attributes.skinIndex.array : null;
  const SW = geo.attributes.skinWeight ? geo.attributes.skinWeight.array : null;
  const I = geo.index.array;
  const nv0 = P.length / 3;
  const pos = Array.from(P), nor = Array.from(N), uv = UV ? Array.from(UV) : null;
  const si = SI ? Array.from(SI) : null, sw = SI ? Array.from(SW) : null;
  const sn = (v) => smooth.get(posKey(P[v * 3], P[v * 3 + 1], P[v * 3 + 2])) || [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]];
  const edges = new Map();
  let nv = nv0;
  const mid = (a, b) => {
    const k = a < b ? a * 1048576 + b : b * 1048576 + a;
    let m = edges.get(k);
    if (m !== undefined) return m;
    const pa = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], pb = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]];
    const na = sn(a), nb = sn(b);
    const d = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
    const wab = d[0] * na[0] + d[1] * na[1] + d[2] * na[2];
    const wba = -(d[0] * nb[0] + d[1] * nb[1] + d[2] * nb[2]);
    let off = [-(wab * na[0] + wba * nb[0]) / 8, -(wab * na[1] + wba * nb[1]) / 8, -(wab * na[2] + wba * nb[2]) / 8];
    const len = Math.hypot(d[0], d[1], d[2]), ol = Math.hypot(off[0], off[1], off[2]);
    if (ol > len * 0.2) off = off.map((x) => x * (len * 0.2) / ol);        // scharfe Kanten nicht aufblähen
    pos.push((pa[0] + pb[0]) / 2 + off[0], (pa[1] + pb[1]) / 2 + off[1], (pa[2] + pb[2]) / 2 + off[2]);
    const n = [N[a * 3] + N[b * 3], N[a * 3 + 1] + N[b * 3 + 1], N[a * 3 + 2] + N[b * 3 + 2]];
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    nor.push(n[0] / nl, n[1] / nl, n[2] / nl);
    if (uv) uv.push((UV[a * 2] + UV[b * 2]) / 2, (UV[a * 2 + 1] + UV[b * 2 + 1]) / 2);
    if (si) { const [ix, w] = mixSkin(SI, SW, a, b); si.push(...ix); sw.push(...w); }
    m = nv++;
    edges.set(k, m);
    return m;
  };
  const idx = [];
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    idx.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
  }
  const out = new BufferGeometry();
  out.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  out.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  if (uv) out.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  if (si) {
    out.setAttribute("skinIndex", new BufferAttribute(new Uint16Array(si), 4));
    out.setAttribute("skinWeight", new BufferAttribute(new Float32Array(sw), 4));
  }
  out.setIndex(nv > 65535 ? new Uint32BufferAttribute(idx, 1) : new Uint16BufferAttribute(idx, 1));
  out.groups = geo.groups.map((g) => ({ start: g.start * 4, count: g.count * 4, materialIndex: g.materialIndex }));
  return out;
}
