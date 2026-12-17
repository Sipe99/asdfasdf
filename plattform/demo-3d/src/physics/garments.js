/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · physics/garments.js – Schnittmuster der Kleidung
   Jedes Kleidungsstück entsteht aus der Hautoberfläche der Figur (CpuBody):
   1. Zuschnitt: Hautdreiecke der passenden Körperregionen, an glatten
      Schnittflächen (Saum, Ärmel, Halsausschnitt, Armloch, Bund, Beinabschluss)
      genau beschnitten – die Kanten verlaufen sauber statt im Zickzack der
      Dreiecke. Punkte nahe einer Schnittlinie rasten auf ihr ein (keine
      Splitterdreiecke, die die Simulation instabil machen würden).
   2. Passform: Abstand zur Haut je Stelle (eng an Bund und Schultern, locker
      an Bauch, Saum und Beinen). Danach wird die Fläche einige Male geglättet –
      sie überspannt Vertiefungen (Gesäßfalte, Wirbelsäule, Schritt, Achsel) wie
      echter Stoff unter Spannung, bleibt aber überall außerhalb der Haut.
   3. Sitz: Jeder Stoffpunkt kennt seine Lage relativ zu einem Hautdreieck
      (Schwerpunktkoordinaten und Versatz im Rahmen des Dreiecks). Daraus folgt
      in jeder Pose seine „Sitzlage“; wie weit er sich davon entfernen darf,
      bestimmt sein Spielraum (Bund: fest, Saum und Hosenbein: einige cm).
   Ergebnis: Dreiecksnetz mit Ruhelage, Kanten, Biegepaaren, Masse, Spielraum.
   ───────────────────────────────────────────────────────────────────────────── */
import { RID } from "./body.js";
import { TriGrid } from "./geom.js";

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const ARM = new Set(["upperL", "upperR", "foreL", "foreR", "handL", "handR"].map((k) => RID[k]));
const LEG = new Set(["thighL", "thighR", "shinL", "shinR", "footL", "footR"].map((k) => RID[k]));

/** Gelenklage in Ruhe (A-Pose, Welt) */
function landmarks(body) {
  const R = body.fig.rig.rest, P = (k) => R[k].p.clone();
  const L = { neck: P("neck"), pelvis: P("pelvis"), chest: P("spine2") };
  for (const s of ["L", "R"]) {
    L["sh" + s] = P("arm" + s); L["el" + s] = P("fore" + s);
    L["hip" + s] = P("thigh" + s); L["knee" + s] = P("calf" + s); L["ank" + s] = P("foot" + s);
    L["arm" + s] = L["el" + s].clone().sub(L["sh" + s]).normalize();
  }
  return L;
}
/** Abstand entlang der Oberarmachse vom Schultergelenk */
const alongArm = (L, x, y, z) => {
  const s = x >= 0 ? "L" : "R", A = L["sh" + s], d = L["arm" + s];
  return (x - A.x) * d.x + (y - A.y) * d.y + (z - A.z) * d.z;
};

/* ── Schnittflächen: Funktion ≥ 0 = Stoff bleibt (etwa ein Abstand in Metern) ── */
/** Ärmel: Ebene quer zur Oberarmachse im Abstand s vom Schultergelenk (nur an den Armen) */
const sleeveCut = (L, s) => (x, y, z, r) => (ARM.has(r) ? s - alongArm(L, x, y, z) : 1);
/** Halsausschnitt: Höhe unter dem Halsgelenk, vorne tiefer als hinten */
const neckCut = (L, front, back, side) => (x, y, z) => {
  const N = L.neck, dx = x - N.x, dz = z - N.z, r = Math.hypot(dx, dz);
  if (r > 0.14) return 1;
  const c = r > 1e-6 ? dz / r : 0;
  const depth = side + (front - side) * Math.max(0, c) ** 2 + (back - side) * Math.max(0, -c) ** 2;
  return N.y - depth - y;
};
/** Armloch (Tanktop): Ellipse um die Schulter in der Seitenansicht, außerhalb der Trägerbreite xs */
const armholeCut = (L, R, dy, xs) => (x, y, z) => {
  const A = L[x >= 0 ? "shL" : "shR"];
  const d = Math.hypot(y - (A.y - dy), (z - A.z) * 1.2) - R;
  return Math.max(d, xs - Math.abs(x));
};

/* ── Kleidungsstücke ── */
export const GARMENTS = {
  shirt: {
    id: "shirt", slot: "top", name: "Sportshirt", nom: "das Sportshirt", color: 0x2e5f8f, sheen: 0x9fc4e8,
    density: 0.16, layer: 1,
    // Vorne endet der Ausschnitt an der Kante des Körpernetzes (Hals und obere Brust gehören bei diesen
    // Figuren zum Kopfnetz): ein runder U-Ausschnitt; hinten und seitlich schneidet neckCut
    regions: ["trunk", "pelvis", "upperL", "upperR", "thighL", "thighR"],
    attach: ["trunk", "pelvis", "upperL", "upperR"],          // hängt an Rumpf und Schultern, nicht an den Beinen
    hem: { mass: 2 },                                          // Saum: doppelt gelegt, frei hängend
    cuts: (L) => [(x, y) => y - (L.pelvis.y - 0.025), neckCut(L, 0.05, 0.02, 0.026), sleeveCut(L, 0.15)],
    gap: (L, x, y, z, r) => {
      if (ARM.has(r)) return lerp(0.004, 0.011, ss(0.03, 0.15, alongArm(L, x, y, z)));
      const top = ss(L.chest.y - 0.12, L.chest.y + 0.06, y);
      return lerp(0.011, 0.0025, top) + 0.005 * (1 - ss(L.pelvis.y, L.pelvis.y + 0.12, y));
    },
    slack: (L, x, y, z, r) => {
      if (ARM.has(r)) return lerp(0.003, 0.013, ss(0.02, 0.15, alongArm(L, x, y, z)));
      const top = ss(L.chest.y - 0.06, L.chest.y + 0.1, y);
      return lerp(0.02, 0.002, top) + 0.012 * (1 - ss(L.pelvis.y, L.pelvis.y + 0.12, y));
    },
  },
  tank: {
    id: "tank", slot: "top", name: "Tanktop", nom: "das Tanktop", color: 0x7c8a96, sheen: 0xd4dde4,
    density: 0.14, layer: 1,
    regions: ["trunk", "pelvis", "thighL", "thighR"],
    attach: ["trunk", "pelvis"],
    hem: { mass: 2 },
    cuts: (L) => [(x, y) => y - (L.pelvis.y - 0.02), neckCut(L, 0.13, 0.06, 0.03), armholeCut(L, 0.13, 0.085, 0.118)],
    gap: (L, x, y) => {
      const top = ss(L.chest.y - 0.1, L.chest.y + 0.08, y);
      return lerp(0.012, 0.003, top) + 0.006 * (1 - ss(L.pelvis.y, L.pelvis.y + 0.12, y));
    },
    slack: (L, x, y) => {
      const top = ss(L.chest.y - 0.04, L.chest.y + 0.12, y);
      return lerp(0.022, 0.002, top) + 0.012 * (1 - ss(L.pelvis.y, L.pelvis.y + 0.12, y));
    },
  },
  pants: {
    id: "pants", slot: "bottom", name: "Trainingshose", nom: "die Trainingshose", color: 0x2b2e35, sheen: 0x8a909c,
    density: 0.24, layer: 0,
    regions: ["trunk", "pelvis", "thighL", "thighR", "shinL", "shinR"],
    cuts: (L) => [(x, y) => L.pelvis.y + 0.088 - y, (x, y) => y - (L.ankL.y + 0.032)],
    gap: (L, x, y) => {
      const waist = ss(L.pelvis.y + 0.04, L.pelvis.y + 0.075, y);       // Bund
      const knee = L.kneeL.y, ank = L.ankL.y;
      let g = lerp(0.004, 0.009, 1 - ss(L.pelvis.y - 0.14, L.pelvis.y - 0.02, y));
      g += 0.004 * (1 - ss(knee - 0.05, knee + 0.12, y));
      g = lerp(g, 0.006, 1 - ss(ank + 0.04, ank + 0.1, y));              // Beinbündchen
      return lerp(g, 0.0015, waist);
    },
    slack: (L, x, y) => {
      const waist = ss(L.pelvis.y + 0.03, L.pelvis.y + 0.07, y);
      const knee = L.kneeL.y, ank = L.ankL.y;
      let s = lerp(0.004, 0.012, 1 - ss(L.pelvis.y - 0.12, L.pelvis.y, y));
      s += 0.008 * (1 - ss(knee - 0.04, knee + 0.1, y));
      s = lerp(s, 0.008, 1 - ss(ank + 0.04, ank + 0.1, y));
      return lerp(s, 0.0005, waist);
    },
  },
  shorts: {
    id: "shorts", slot: "bottom", name: "Shorts", nom: "die Shorts", color: 0x1e2127, sheen: 0x7d8594,
    density: 0.2, layer: 0,
    regions: ["trunk", "pelvis", "thighL", "thighR"],
    cuts: (L) => [(x, y) => L.pelvis.y + 0.088 - y, (x, y) => y - (L.kneeL.y + 0.11)],
    gap: (L, x, y) => {
      const waist = ss(L.pelvis.y + 0.04, L.pelvis.y + 0.075, y);
      const g = lerp(0.004, 0.016, 1 - ss(L.kneeL.y + 0.12, L.pelvis.y - 0.04, y));
      return lerp(g, 0.0015, waist);
    },
    slack: (L, x, y) => {
      const waist = ss(L.pelvis.y + 0.03, L.pelvis.y + 0.07, y);
      const s = lerp(0.005, 0.02, 1 - ss(L.kneeL.y + 0.12, L.pelvis.y - 0.04, y));
      return lerp(s, 0.0005, waist);
    },
  },
};
export const OUTFIT = {
  top: [["shirt", "Sportshirt"], ["tank", "Tanktop"], ["none", "Kein Oberteil"]],
  bottom: [["pants", "Trainingshose"], ["shorts", "Shorts"], ["none", "Keine Hose"]],
  shoes: [["on", "Sportschuhe"], ["off", "Keine Schuhe"]],
};

/* ── Zuschnitt ── */
function vdist(A, B) { return Math.hypot(A.x - B.x, A.y - B.y, A.z - B.z); }
function lerpVert(A, B, t) {
  const m = new Map();
  A.ids.forEach((u, k) => m.set(u, (m.get(u) || 0) + A.w[k] * (1 - t)));
  B.ids.forEach((u, k) => m.set(u, (m.get(u) || 0) + B.w[k] * t));
  const ids = [...m.keys()];
  return { ids, w: ids.map((u) => m.get(u)), x: lerp(A.x, B.x, t), y: lerp(A.y, B.y, t), z: lerp(A.z, B.z, t), r: t < 0.5 ? A.r : B.r };
}
/** Dreiecke an der Fläche f = 0 beschneiden (Sutherland–Hodgman je Dreieck, Kantenpunkte gemeinsam) */
function clip(tris, verts, f) {
  const nv = verts.length, val = new Float64Array(nv), h = new Float64Array(nv), cnt = new Int32Array(nv);
  for (const [i, j, k] of tris) for (const [p, q] of [[i, j], [j, k], [k, i]]) {
    const d = vdist(verts[p], verts[q]); h[p] += d; h[q] += d; cnt[p]++; cnt[q]++;
  }
  for (let i = 0; i < nv; i++) {
    const v = verts[i];
    let s = f(v.x, v.y, v.z, v.r);
    if (cnt[i] && Math.abs(s) < 0.22 * (h[i] / cnt[i])) s = 0;          // einrasten: keine Splitter
    val[i] = s;
  }
  const edge = new Map(), out = [];
  const cut = (p, q) => {                                               // p innen (> 0), q außen (< 0)
    const key = Math.min(p, q) * 4194304 + Math.max(p, q);
    let m = edge.get(key);
    if (m === undefined) { m = verts.length; verts.push(lerpVert(verts[p], verts[q], val[p] / (val[p] - val[q]))); edge.set(key, m); }
    return m;
  };
  for (const tr of tris) {
    const vs = [tr[0], tr[1], tr[2]], ins = vs.map((v) => val[v] >= 0);
    if (ins[0] && ins[1] && ins[2]) { out.push(tr); continue; }
    if (!ins[0] && !ins[1] && !ins[2]) continue;
    const poly = [];
    for (let e = 0; e < 3; e++) {
      const p = vs[e], q = vs[(e + 1) % 3];
      if (val[p] >= 0) poly.push(p);
      if (val[p] > 0 && val[q] < 0) poly.push(cut(p, q));
      else if (val[p] < 0 && val[q] > 0) poly.push(cut(q, p));
    }
    for (let a = 1; a + 1 < poly.length; a++) out.push([poly[0], poly[a], poly[a + 1], tr[3]]);
  }
  return out;
}

/** Netz-Hilfen: Kanten mit Dreieckszahl, Nachbarn */
function meshInfo(n, tri) {
  const em = new Map();
  for (let t = 0; t < tri.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = tri[t + e], b = tri[t + ((e + 1) % 3)], c = tri[t + ((e + 2) % 3)];
    const key = Math.min(a, b) * 4194304 + Math.max(a, b);
    const r = em.get(key);
    if (r) { r.n++; r.d = c; } else em.set(key, { a: Math.min(a, b), b: Math.max(a, b), n: 1, c, d: -1 });
  }
  const nb = Array.from({ length: n }, () => []), bnb = Array.from({ length: n }, () => []);
  const boundary = new Uint8Array(n);
  for (const e of em.values()) {
    nb[e.a].push(e.b); nb[e.b].push(e.a);
    if (e.n === 1) { boundary[e.a] = boundary[e.b] = 1; bnb[e.a].push(e.b); bnb[e.b].push(e.a); }
  }
  return { em, nb, bnb, boundary };
}

/**
 * Kleidungsstück aus der Haut erzeugen. body: CpuBody (Ruhelage), def: Eintrag aus GARMENTS.
 * grid: TriGrid über die Ruhe-Haut (optional, wird sonst angelegt; mehrere Teile teilen eins).
 */
export function buildGarment(body, def, grid) {
  const L = landmarks(body);
  const X = body.rest, NR = body.restN, reg = body.region, T = body.tri;
  const allowed = new Uint8Array(32);
  for (const k of def.regions) allowed[RID[k]] = 1;
  // 1. Zuschnitt
  const verts = [], map = new Map();
  const vOf = (u) => {
    let i = map.get(u);
    if (i === undefined) { i = verts.length; map.set(u, i); verts.push({ ids: [u], w: [1], x: X[u * 3], y: X[u * 3 + 1], z: X[u * 3 + 2], r: reg[u] }); }
    return i;
  };
  let tris = [];
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t], b = T[t + 1], c = T[t + 2];
    if (allowed[reg[a]] && allowed[reg[b]] && allowed[reg[c]]) tris.push([vOf(a), vOf(b), vOf(c), t / 3]);
  }
  for (const f of def.cuts(L)) tris = clip(tris, verts, f);
  // entartete Dreiecke weg, dann nur das größte zusammenhängende Stück behalten
  tris = tris.filter(([i, j, k]) => {
    const A = verts[i], B = verts[j], C = verts[k];
    const ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z, vx = C.x - A.x, vy = C.y - A.y, vz = C.z - A.z;
    return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) > 2e-7;
  });
  {
    const par = new Int32Array(verts.length).map((_, i) => i);
    const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    for (const [i, j, k] of tris) { par[find(j)] = find(i); par[find(k)] = find(i); }
    const size = new Map();
    for (const tr of tris) { const r = find(tr[0]); size.set(r, (size.get(r) || 0) + 1); }
    let best = -1, bs = 0;
    for (const [r, s] of size) if (s > bs) { bs = s; best = r; }
    tris = tris.filter((tr) => find(tr[0]) === best);
  }
  // Punkte neu nummerieren
  const remap = new Int32Array(verts.length).fill(-1), V = [], vTri = [];
  for (const tr of tris) for (let k = 0; k < 3; k++) {
    const i = tr[k];
    if (remap[i] < 0) { remap[i] = V.length; V.push(verts[i]); vTri.push(tr[3]); }
  }
  const n = V.length, tri = new Int32Array(tris.length * 3);
  tris.forEach((tr, t) => { tri[t * 3] = remap[tr[0]]; tri[t * 3 + 1] = remap[tr[1]]; tri[t * 3 + 2] = remap[tr[2]]; });
  // 2. Einbettung: Hautdreieck + Schwerpunktkoordinaten; Lage und Normale auf der Haut
  const emb = new Int32Array(n * 3), bw = new Float32Array(n * 3);
  const p = new Float64Array(n * 3), nn = new Float64Array(n * 3), region = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const v = V[i], st = vTri[i];
    let ws = 0;
    for (let k = 0; k < 3; k++) {
      const u = T[st * 3 + k];
      emb[i * 3 + k] = u;
      const j = v.ids.indexOf(u), w = j >= 0 ? v.w[j] : 0;
      bw[i * 3 + k] = w; ws += w;
    }
    for (let k = 0; k < 3; k++) bw[i * 3 + k] /= ws || 1;
    let nx = 0, ny = 0, nz = 0;
    for (let k = 0; k < 3; k++) {
      const u = emb[i * 3 + k] * 3, w = bw[i * 3 + k];
      p[i * 3] += w * X[u]; p[i * 3 + 1] += w * X[u + 1]; p[i * 3 + 2] += w * X[u + 2];
      nx += w * NR[u]; ny += w * NR[u + 1]; nz += w * NR[u + 2];
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    nn[i * 3] = nx / l; nn[i * 3 + 1] = ny / l; nn[i * 3 + 2] = nz / l;
    let br = 0, bwv = -1;
    for (let k = 0; k < 3; k++) if (bw[i * 3 + k] > bwv) { bwv = bw[i * 3 + k]; br = reg[emb[i * 3 + k]]; }
    region[i] = br;
  }
  // Hautpunkte unter dem Stoff (für die Stoffdicke in der elastischen Haut und in der Prüfung)
  const cover = new Set();
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) if (bw[i * 3 + k] > 0.2) cover.add(emb[i * 3 + k]);
  // 3. Passform: Abstand je Stelle, dann glätten (überspannt Vertiefungen), nie in die Haut
  const { em, nb, bnb, boundary } = meshInfo(n, tri);
  const gap = new Float32Array(n), slack = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
    gap[i] = def.gap(L, x, y, z, region[i]);
    slack[i] = def.slack(L, x, y, z, region[i]);
  }
  let R = new Float64Array(n * 3), R2 = new Float64Array(n * 3);
  for (let i = 0; i < n * 3; i++) R[i] = p[i] + nn[i] * gap[(i / 3) | 0];
  const G = grid || new TriGrid(X, T, 0.03);
  const keepOut = (i, A) => {
    // nächster Hautpunkt (echte Fläche, nicht nur die eigene Einbettung): mindestens gap davor
    const x = A[i * 3], y = A[i * 3 + 1], z = A[i * 3 + 2];
    const c = G.closest(x, y, z, 0.06);
    if (!c) return;
    const a = T[c.tri * 3] * 3, b = T[c.tri * 3 + 1] * 3, d = T[c.tri * 3 + 2] * 3, w0 = 1 - c.u - c.v;
    let mx = w0 * NR[a] + c.u * NR[b] + c.v * NR[d], my = w0 * NR[a + 1] + c.u * NR[b + 1] + c.v * NR[d + 1], mz = w0 * NR[a + 2] + c.u * NR[b + 2] + c.v * NR[d + 2];
    const ml = Math.hypot(mx, my, mz) || 1; mx /= ml; my /= ml; mz /= ml;
    const s = (x - c.x) * mx + (y - c.y) * my + (z - c.z) * mz, g = gap[i];
    if (s < g) { A[i * 3] += (g - s) * mx; A[i * 3 + 1] += (g - s) * my; A[i * 3 + 2] += (g - s) * mz; }
  };
  const iters = def.smooth ?? 10;
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < n; i++) {
      const list = boundary[i] ? bnb[i] : nb[i];
      let ax = 0, ay = 0, az = 0;
      for (const j of list) { ax += R[j * 3]; ay += R[j * 3 + 1]; az += R[j * 3 + 2]; }
      const k = list.length || 1, o = i * 3;
      R2[o] = R[o] + 0.5 * (ax / k - R[o]); R2[o + 1] = R[o + 1] + 0.5 * (ay / k - R[o + 1]); R2[o + 2] = R[o + 2] + 0.5 * (az / k - R[o + 2]);
    }
    for (let i = 0; i < n; i++) keepOut(i, R2);
    [R, R2] = [R2, R];
  }
  // Befestigung nur an bestimmten Regionen (Oberteil: Rumpf und Schultern – der Saum über der Hüftbeuge folgt dem
  // Becken, nicht dem Oberschenkel): Punkte darüber an das nächste erlaubte Hautdreieck hängen
  if (def.attach) {
    const ok = new Uint8Array(32);
    for (const k of def.attach) ok[RID[k]] = 1;
    const triOk = (k) => ok[reg[T[k * 3]]] && ok[reg[T[k * 3 + 1]]] && ok[reg[T[k * 3 + 2]]];
    for (let i = 0; i < n; i++) {
      if (ok[reg[emb[i * 3]]] && ok[reg[emb[i * 3 + 1]]] && ok[reg[emb[i * 3 + 2]]]) continue;
      const c = G.closest(R[i * 3], R[i * 3 + 1], R[i * 3 + 2], 0.12, triOk);
      if (!c) continue;
      for (let k = 0; k < 3; k++) emb[i * 3 + k] = T[c.tri * 3 + k];
      bw[i * 3] = 1 - c.u - c.v; bw[i * 3 + 1] = c.u; bw[i * 3 + 2] = c.v;
    }
  }
  // 4. Sitzlage: Versatz im Rahmen des Hautdreiecks (e1 entlang einer Kante, n Normale, e2 = n × e1)
  const off = new Float32Array(n * 3), frame = new Float64Array(9);
  for (let i = 0; i < n; i++) {
    embedFrame(X, NR, emb, bw, i, frame);
    const dx = R[i * 3] - frame[0], dy = R[i * 3 + 1] - frame[1], dz = R[i * 3 + 2] - frame[2];
    // frame: [sx,sy,sz, e1x,e1y,e1z, nx,ny,nz]; e2 = n × e1
    const e1x = frame[3], e1y = frame[4], e1z = frame[5], nx = frame[6], ny = frame[7], nz = frame[8];
    const e2x = ny * e1z - nz * e1y, e2y = nz * e1x - nx * e1z, e2z = nx * e1y - ny * e1x;
    off[i * 3] = dx * e1x + dy * e1y + dz * e1z;
    off[i * 3 + 1] = dx * e2x + dy * e2y + dz * e2z;
    off[i * 3 + 2] = dx * nx + dy * ny + dz * nz;
  }
  // 5. Kanten, Biegepaare (gegenüberliegende Punkte zweier Nachbardreiecke), Masse
  const rest = Float32Array.from(R);
  const E = [], Bd = [];
  for (const e of em.values()) {
    E.push(e.a, e.b);
    if (e.n === 2 && e.d >= 0 && e.c !== e.d) Bd.push(e.c, e.d);
  }
  const len = (A, i, j) => Math.hypot(A[i * 3] - A[j * 3], A[i * 3 + 1] - A[j * 3 + 1], A[i * 3 + 2] - A[j * 3 + 2]);
  const edges = Int32Array.from(E), bends = Int32Array.from(Bd);
  const edgeLen = new Float32Array(E.length / 2), bendLen = new Float32Array(Bd.length / 2);
  for (let k = 0; k < edgeLen.length; k++) edgeLen[k] = len(rest, edges[k * 2], edges[k * 2 + 1]);
  for (let k = 0; k < bendLen.length; k++) bendLen[k] = len(rest, bends[k * 2], bends[k * 2 + 1]);
  const mass = new Float32Array(n);
  let area = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3;
    const ux = rest[b] - rest[a], uy = rest[b + 1] - rest[a + 1], uz = rest[b + 2] - rest[a + 2];
    const vx = rest[c] - rest[a], vy = rest[c + 1] - rest[a + 1], vz = rest[c + 2] - rest[a + 2];
    const A = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    area += A;
    for (let k = 0; k < 3; k++) mass[tri[t + k]] += (A * def.density) / 3;
  }
  // Saum am unteren Rand von Oberteilen: doppelt gelegter Stoff – schwerer und frei hängend, ohne Bindung an die
  // Sitzlage. Gebunden zog die Sitzlage den Saum beim tiefen Vorbeugen in Zacken: In der Hüftbeuge verschiebt
  // sich die Haut so stark, dass sich die Sitzlagen benachbarter Saumpunkte kreuzen.
  if (def.hem) {
    const band = new Uint8Array(n), yMax = L.pelvis.y + 0.05;
    for (let i = 0; i < n; i++) if (boundary[i] && rest[i * 3 + 1] < yMax) band[i] = 1;
    for (let i = 0; i < n; i++) if (band[i] === 1) for (const j of nb[i]) if (!band[j]) band[j] = 2;
    for (let i = 0; i < n; i++) if (band[i]) { mass[i] *= def.hem.mass; slack[i] = Infinity; }
  }
  // Startpunkt der Suche nach dem nächsten Hautpunkt: größtes Gewicht der Einbettung
  const near = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    let k = 0;
    if (bw[i * 3 + 1] > bw[i * 3 + k]) k = 1;
    if (bw[i * 3 + 2] > bw[i * 3 + k]) k = 2;
    near[i] = emb[i * 3 + k];
  }
  const medEdge = [...edgeLen].sort((a, b) => a - b)[edgeLen.length >> 1] || 0.02;
  return {
    def, n, tri, emb, bw, off, rest, mass, slack, gap, region, boundary,
    edges, edgeLen, bends, bendLen, near, cover: Int32Array.from(cover), area, medEdge,
  };
}

/**
 * Rahmen der Einbettung von Stoffpunkt i aus Hautlagen P und Normalen N (Felder x,y,z …):
 * out = [Punkt auf der Haut (3), e1 (3), Normale (3)]. U (optional): Verschiebung der Haut (elastische Haut).
 */
export function embedFrame(P, N, emb, bw, i, out, U) {
  const a = emb[i * 3] * 3, b = emb[i * 3 + 1] * 3, c = emb[i * 3 + 2] * 3;
  const wa = bw[i * 3], wb = bw[i * 3 + 1], wc = bw[i * 3 + 2];
  let ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2];
  if (U) { ax += U[a]; ay += U[a + 1]; az += U[a + 2]; bx += U[b]; by += U[b + 1]; bz += U[b + 2]; cx += U[c]; cy += U[c + 1]; cz += U[c + 2]; }
  out[0] = wa * ax + wb * bx + wc * cx; out[1] = wa * ay + wb * by + wc * cy; out[2] = wa * az + wb * bz + wc * cz;
  let nx = wa * N[a] + wb * N[b] + wc * N[c], ny = wa * N[a + 1] + wb * N[b + 1] + wc * N[c + 1], nz = wa * N[a + 2] + wb * N[b + 2] + wc * N[c + 2];
  let l = 1 / (Math.hypot(nx, ny, nz) || 1);
  nx *= l; ny *= l; nz *= l;
  let ex = bx - ax, ey = by - ay, ez = bz - az;
  const d = ex * nx + ey * ny + ez * nz;
  ex -= d * nx; ey -= d * ny; ez -= d * nz;
  l = 1 / (Math.hypot(ex, ey, ez) || 1);
  out[3] = ex * l; out[4] = ey * l; out[5] = ez * l;
  out[6] = nx; out[7] = ny; out[8] = nz;
}
