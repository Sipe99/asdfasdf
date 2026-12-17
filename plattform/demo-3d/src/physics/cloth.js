/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · physics/cloth.js – Stoffsimulation (Shirt, Tanktop, Hose, Shorts)
   Eigene Umsetzung nach den Verfahren aus Ten Minute Physics (Matthias Müller,
   MIT-Lizenz: „14 – Cloth“, „15 – Self Collision“) und XPBD (Macklin et al.
   2016, „Small Steps“ 2019); die Idee, Kleidung aus der Körperoberfläche zu
   erzeugen und am Körper zu befestigen, ist von Breeze (Niklas Niehus, MIT)
   angeregt. Kein Code daraus übernommen.
   Je Bild, in mehreren kleinen Teilschritten:
   1. Vorhersage: Schwerkraft, Trägheit; gedämpft wird nur die Bewegung relativ
      zum Körper (der Stoff schwingt nach, wandert aber nicht davon).
   2. Stoff: Kanten (Dehnung steif, Stauchung weicher → Falten), Biegung über
      Gegenpunkte zweier Nachbardreiecke (weich).
   3. Sitz: Jeder Punkt darf sich nur um seinen Spielraum von seiner Sitzlage am
      Körper entfernen (Bund fest, Saum und Hosenbein locker).
   4. Kollision: mit der verformten Haut (elastische Haut inklusive – drückt die
      Stange die Haut ein, folgt der Stoff der Delle), mit fremden Körperteilen
      (Arm am Rumpf, Wade am Oberschenkel; eingeklemmter Stoff liegt dazwischen),
      mit Stange/Hanteln (Reibung), Boden, eigener Fläche und der unteren Lage
      (Shirt über der Hose).
   Die Lage aller Punkte ist echte Simulation – die Anzeige zeigt genau sie.
   ───────────────────────────────────────────────────────────────────────────── */
import { BufferGeometry, BufferAttribute, Mesh, MeshPhysicalMaterial, DoubleSide, Color } from "three";
import { buildGarment, embedFrame, GARMENTS } from "./garments.js";
import { HashGrid, TriGrid, closestOnTri } from "./geom.js";
import { REGIONS } from "./body.js";
import { makeShoes, removeShoes } from "./shoes.js";

const GRAV = 9.81;
const TH_SKIN = 0.002;          // Abstand Stoff ↔ Haut (m)
const TH_EQ = 0.0005;           // Stoff ↔ Gerät (zusammengedrückt)
const TH_FLOOR = 0.0015;
const LAYER = 0.003;            // Oberteil über der Hose
const FABRIC = 0.001;           // zusammengedrückte Stoffdicke je Lage (für die elastische Haut)
const FOREIGN_R = 0.026;        // Suchradius fremde Körperteile
const FOREIGN_LAT = 0.012;      // … und wie weit seitlich der fremde Hautpunkt höchstens liegen darf
const SELF_R = 0.007;           // Mindestabstand nicht benachbarter Stoffpunkte
const SH_M = 3;                 // Schutzschicht: Dreiecke je Hautpunkt
const SH_REACH = 0.02;          // … die näher als 2 cm vor ihm liegen

/** Netze werden je Figur einmal zugeschnitten (Original und Vergleichsfigur teilen sie) */
const SPECS = new WeakMap();
export function garmentSpec(body, id) {
  let c = SPECS.get(body.mesh.geometry);
  if (!c) SPECS.set(body.mesh.geometry, (c = {}));
  if (!c[id]) {
    if (!c.grid) c.grid = new TriGrid(body.rest, body.tri, 0.03);
    c[id] = buildGarment(body, GARMENTS[id], c.grid);
  }
  return c[id];
}

/** Strahl (o + t·d) gegen Dreieck (a, b, c) im Feld X: out = [t, u, v]; false = verfehlt (Toleranz e) */
function rayTri(ox, oy, oz, dx, dy, dz, X, a, b, c, out, e) {
  const e1x = X[b] - X[a], e1y = X[b + 1] - X[a + 1], e1z = X[b + 2] - X[a + 2];
  const e2x = X[c] - X[a], e2y = X[c + 1] - X[a + 1], e2z = X[c + 2] - X[a + 2];
  const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-14) return false;
  const inv = 1 / det, tx = ox - X[a], ty = oy - X[a + 1], tz = oz - X[a + 2];
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < -e || u > 1 + e) return false;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v < -e || u + v > 1 + e) return false;
  out[0] = (e2x * qx + e2y * qy + e2z * qz) * inv; out[1] = u; out[2] = v;
  return true;
}

/**
 * Schutzschicht: Punkte darunter (Hautpunkte bzw. Punkte der Hose) dürfen nicht durch die Dreiecke des Stoffs
 * treten. Die Stoffpunkte selbst halten Abstand zur Haut – zwischen ihnen könnte aber eine gewölbte Hautstelle
 * (Schulter, Gesäß) durch die flachen Stoffdreiecke stoßen. Je Bild wird für jeden Punkt darunter das Stoffdreieck
 * gesucht, das sein Normalenstrahl trifft; in jedem Teilschritt wird dieses Dreieck dann gewichtet nach außen
 * geschoben, bis es den Mindestabstand hat.
 */
class Shield {
  /** pid: Punktnummern darunter, cp: nächster Stoffpunkt (Start), th: Mindestabstand, rest: Ruhelage der Punkte darunter */
  constructor(sim, pid, cp, th, rest) {
    const m = (this.m = pid.length);
    this.sim = sim; this.pid = pid; this.cp = cp; this.th = th; this.rest = rest;
    this.nid = Int32Array.from(pid);
    // je Punkt bis zu SH_M Dreiecke (liegt der Stoff gefaltet oder schräg darüber, mehrere zugleich),
    // je Eintrag Schwerpunktkoordinaten und Richtung, in der der Stoff vor dem Punkt liegen muss
    this.tri = new Int32Array(m * SH_M).fill(-1);
    this.bu = new Float32Array(m * SH_M); this.bv = new Float32Array(m * SH_M); this.dir = new Float32Array(m * SH_M * 3);
    this.bt = new Float32Array(SH_M);
    this._o = new Float64Array(3); this._o5 = new Float64Array(5);
  }
  /**
   * Je Bild: zu jedem Punkt darunter die Stoffdreiecke über ihm finden – auf dem Normalenstrahl des Punkts,
   * oder (Stoff schräg über einer Hautkante, der Strahl verfehlt ihn) senkrecht auf das Dreieck; „außen“ ist
   * dann die Hautnormale unter den drei Stoffpunkten. P: Lagen der Punkte darunter, NR: Normalen (über nid),
   * X: Lagen der Stoffpunkte für die Suche (vorhergesagt, siehe begin)
   */
  track(P, NR, X = this.sim.x) {
    const sim = this.sim, SN = sim.sn, T = sim.spec.tri, { off, nb } = sim.spec.adj, VT = sim.spec.vtri, o3 = this._o, o5 = this._o5;
    const PID = this.pid, NID = this.nid, CP = this.cp, TR = this.tri, BU = this.bu, BV = this.bv, DIR = this.dir, BT = this.bt;
    const RP = this.rest, RC = sim.spec.rest, R2 = 0.045 * 0.045;
    // nur Stoff, der in Ruhe über dem Punkt lag (sonst schöbe z. B. die Haut am Arm die Rumpfseite des Shirts weg)
    const own = (po, v) => (RC[v * 3] - RP[po]) ** 2 + (RC[v * 3 + 1] - RP[po + 1]) ** 2 + (RC[v * 3 + 2] - RP[po + 2]) ** 2 < R2;
    for (let k = 0; k < this.m; k++) {
      let c = CP[k];
      const base = k * SH_M;
      for (let j = 0; j < SH_M; j++) TR[base + j] = -1;
      if (c < 0) continue;
      const po = PID[k] * 3, no = NID[k] * 3;
      const sx = P[po], sy = P[po + 1], sz = P[po + 2], nx = NR[no], ny = NR[no + 1], nz = NR[no + 2];
      let best = (X[c * 3] - sx) ** 2 + (X[c * 3 + 1] - sy) ** 2 + (X[c * 3 + 2] - sz) ** 2;
      for (let step = 0; step < 6; step++) {
        let bc = -1;
        for (let q = off[c]; q < off[c + 1]; q++) {
          const v = nb[q];
          if (!own(po, v)) continue;
          const d = (X[v * 3] - sx) ** 2 + (X[v * 3 + 1] - sy) ** 2 + (X[v * 3 + 2] - sz) ** 2;
          if (d < best) { best = d; bc = v; }
        }
        if (bc < 0) break;
        c = bc;
      }
      CP[k] = c;
      // Dreiecke um den nächsten Stoffpunkt. Trifft dort kein Dreieck den Normalenstrahl, auch die Dreiecke um
      // seine Nachbarn auf Strahltreffer prüfen: Straff über eine Hautkante gespannter Stoff (hintere Achselfalte
      // bei vorgehobenem Arm) läuft sonst durch die Haut – das durchstoßene Dreieck hängt dann oft nur am
      // Nachbarpunkt. Ganz ohne Strahltreffer: Lot auf ein Dreieck (erst Ring 0, dann Ring 1).
      let nh = 0, rayHit = false;
      for (let pass = 0; pass < 3; pass++) {
        if ((pass === 1 && rayHit) || (pass === 2 && nh > 0)) continue;
        const ring = pass ? 1 : 0, tryRay = pass < 2, tryPerp = pass !== 1;
        const lo = ring ? off[c] : 0, hi = ring ? off[c + 1] : 1;
        for (let r = lo; r < hi; r++) {
          const cc = ring ? nb[r] : c;
          for (let q = VT.off[cc]; q < VT.off[cc + 1]; q++) {
            const t = VT.list[q];
            let dup = false;
            for (let j = 0; j < nh; j++) if (TR[base + j] === t) dup = true;
            const ia = T[t * 3], ib = T[t * 3 + 1], ic = T[t * 3 + 2];
            if (dup || !own(po, ia) || !own(po, ib) || !own(po, ic)) continue;
            let tt = Infinity, uu = 0, vv = 0, dx = nx, dy = ny, dz = nz;
            if (tryRay && rayTri(sx, sy, sz, nx, ny, nz, X, ia * 3, ib * 3, ic * 3, o3, 0.02) && o3[0] >= -0.03 && o3[0] < SH_REACH) {
              tt = o3[0]; uu = o3[1]; vv = o3[2]; rayHit = true;
            } else if (!tryPerp) continue;
            else {
              const a = ia * 3, b = ib * 3, e = ic * 3;
              closestOnTri(X[a], X[a + 1], X[a + 2], X[b], X[b + 1], X[b + 2], X[e], X[e + 1], X[e + 2], sx, sy, sz, o5);
              const u = o5[3], v = o5[4], w = 1 - u - v;
              if (u < 0.02 || v < 0.02 || w < 0.02) continue;             // nur echt über dem Dreieck
              let mx = w * SN[a] + u * SN[b] + v * SN[e], my = w * SN[a + 1] + u * SN[b + 1] + v * SN[e + 1], mz = w * SN[a + 2] + u * SN[b + 2] + v * SN[e + 2];
              const ml = Math.hypot(mx, my, mz) || 1; mx /= ml; my /= ml; mz /= ml;
              if (mx * nx + my * ny + mz * nz < 0.2) continue;              // Stoff gehört zu einer anderen Fläche
              const d = (o5[0] - sx) * mx + (o5[1] - sy) * my + (o5[2] - sz) * mz;
              if (d < -0.03 || d >= SH_REACH) continue;
              tt = d; uu = u; vv = v; dx = mx; dy = my; dz = mz;
            }
            let j = nh;
            if (nh < SH_M) nh++;
            else { j = 0; for (let jj = 1; jj < SH_M; jj++) if (BT[jj] > BT[j]) j = jj; if (tt >= BT[j]) continue; }
            TR[base + j] = t; BU[base + j] = uu; BV[base + j] = vv; BT[j] = tt;
            DIR[(base + j) * 3] = dx; DIR[(base + j) * 3 + 1] = dy; DIR[(base + j) * 3 + 2] = dz;
          }
        }
      }
    }
  }
  /** Teilschritt: Dreiecke vor die Punkte darunter schieben */
  apply(P) {
    const sim = this.sim, X = sim.x, W = sim.w, T = sim.spec.tri, th = this.th, PID = this.pid, TR = this.tri, DIR = this.dir;
    for (let k = 0; k < this.m; k++) {
      const po = PID[k] * 3;
      for (let j = k * SH_M, je = j + SH_M; j < je; j++) {
        const t = TR[j];
        if (t < 0) break;
        const nx = DIR[j * 3], ny = DIR[j * 3 + 1], nz = DIR[j * 3 + 2];
        const ia = T[t * 3], ib = T[t * 3 + 1], ic = T[t * 3 + 2], a = ia * 3, b = ib * 3, c = ic * 3;
        let u = this.bu[j], v = this.bv[j];
        u = u < 0 ? 0 : u > 1 ? 1 : u; v = v < 0 ? 0 : v > 1 - u ? 1 - u : v;
        const w0 = 1 - u - v;
        const d = (w0 * X[a] + u * X[b] + v * X[c] - P[po]) * nx + (w0 * X[a + 1] + u * X[b + 1] + v * X[c + 1] - P[po + 1]) * ny + (w0 * X[a + 2] + u * X[b + 2] + v * X[c + 2] - P[po + 2]) * nz;
        if (d >= th) continue;
        const wa = W[ia] * w0, wb = W[ib] * u, wc = W[ic] * v, den = wa * w0 + wb * u + wc * v;
        if (den <= 0) continue;
        const s = (th - d) / den;
        X[a] += nx * s * wa; X[a + 1] += ny * s * wa; X[a + 2] += nz * s * wa;
        X[b] += nx * s * wb; X[b + 1] += ny * s * wb; X[b + 2] += nz * s * wb;
        X[c] += nx * s * wc; X[c + 1] += ny * s * wc; X[c + 2] += nz * s * wc;
      }
    }
  }
}

/** Nächster Punkt einer Punktmenge Q (Feld, nQ Punkte) je Punkt aus P (Liste ids) im Umkreis r, sonst −1 */
function nearestIn(P, ids, Q, nQ, r) {
  const G = new HashGrid(r, nQ), out = new Int32Array(ids.length).fill(-1);
  G.build(Q, nQ);
  ids.forEach((u, k) => {
    const o = u * 3;
    G.query(P[o], P[o + 1], P[o + 2], r);
    let best = r * r;
    for (let q = 0; q < G.qN; q++) {
      const j = G.qIds[q], d = (Q[j * 3] - P[o]) ** 2 + (Q[j * 3 + 1] - P[o + 1]) ** 2 + (Q[j * 3 + 2] - P[o + 2]) ** 2;
      if (d < best) { best = d; out[k] = j; }
    }
  });
  return out;
}

export class ClothSim {
  constructor(set, spec, P) {
    this.set = set; this.spec = spec; this.body = set.body;
    const n = (this.n = spec.n);
    this.x = new Float32Array(n * 3); this.xp = new Float32Array(n * 3); this.v = new Float32Array(n * 3);
    this.w = new Float32Array(n);
    for (let i = 0; i < n; i++) this.w[i] = 1 / Math.max(1e-6, spec.mass[i]);
    this.A0 = new Float32Array(n * 3); this.A1 = new Float32Array(n * 3);   // Sitzlage letztes / dieses Bild
    this.near = Int32Array.from(spec.near);                                // nächster Hautpunkt
    this.ak = Int32Array.from(spec.near);                                  // … der Sitzlage (eigene Suche)
    this.xq = new Float32Array(n * 3);                                     // vorhergesagte Lage (Suchen je Bild)
    // nächster Punkt der Hautfläche (Dreieck + Schwerpunktkoordinaten; je Bild nachgeführt) – an scharfen
    // Kanten (Brustmuskel vor der Achsel, Hüftbeuge) liegt der Stoff sonst vor dem nächsten Hautpunkt,
    // aber unter der Fläche daneben
    this.ft = new Int32Array(n).fill(-1); this.fb = new Float32Array(n * 2);
    this.sc0 = new Float32Array(n * 3); this.sc1 = new Float32Array(n * 3); this.sn = new Float32Array(n * 3);
    this.fv = new Int32Array(n).fill(-1);                                  // nächster fremder Hautpunkt
    this.lth = new Float32Array(n).fill(TH_SKIN); this.fth = new Float32Array(n).fill(TH_SKIN);
    this.eqc = new Uint8Array(n);                                          // berührt ein Gerät
    this.under = null;                                                     // untere Lage (Hose) für Oberteile
    this.partner = null;
    this.pairs = new Int32Array(4096); this.pairD = new Float32Array(2048); this.nPairs = 0;
    this.cand = []; this.candN = [];
    this.grid = new HashGrid(SELF_R * 1.5, n);
    this.stats = { maxIn: 0, worst: -1 };
    this.slice = 0;
    // Steifigkeit (Nachgiebigkeit α = 1/k, k in N/m je Kante)
    this.aStretch = 1 / P.kStretch; this.aComp = 1 / P.kComp; this.aBend = 1 / P.kBend; this.aTether = 1e-4;
    this.dampRel = P.dampRel; this.dampAir = P.dampAir;
    this.selfOn = P.self;
    // Anzeige
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(this.x, 3));
    this.nrm = new Float32Array(n * 3);
    g.setAttribute("normal", new BufferAttribute(this.nrm, 3));
    g.setIndex(new BufferAttribute(new Uint32Array(spec.tri), 1));
    const d = spec.def;
    this.mat = new MeshPhysicalMaterial({
      name: "stoff-" + d.id, color: new Color(d.color), roughness: 0.86, metalness: 0,
      sheen: 1, sheenRoughness: 0.5, sheenColor: new Color(d.sheen), side: DoubleSide,
      specularIntensity: 0.25,
    });
    this.mesh = new Mesh(g, this.mat);
    this.mesh.name = d.name;
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.geom = g;
    this._F = new Float64Array(9);
    this._o5 = new Float64Array(5);
    // Dreiecke je Punkt (für die Dreiecksprüfung gegen dünne Geräte)
    if (!spec.vtri) {
      const T = spec.tri, cnt = new Int32Array(n + 1);
      for (let t = 0; t < T.length; t++) cnt[T[t] + 1]++;
      for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
      const fill = cnt.slice(0, n), list = new Int32Array(T.length);
      for (let t = 0; t < T.length; t++) list[fill[T[t]]++] = (t / 3) | 0;
      spec.vtri = { off: cnt, list };
    }
    this.tstamp = new Uint32Array(spec.tri.length / 3); this.tst = 0;
    if (!spec.adj) spec.adj = clothAdj(spec);
    // Schutzschicht gegen die Haut darunter (Hautpunkte unter dem Stoff, Start: nächster Stoffpunkt in Ruhe)
    if (!spec.coverCp) spec.coverCp = nearestIn(this.body.rest, spec.cover, spec.rest, n, 0.06);
    this.skinShield = new Shield(this, spec.cover, Int32Array.from(spec.coverCp), TH_SKIN, this.body.rest);
    this.layerShield = null;
  }

  /** Sitzlage aller Punkte aus der aktuellen Haut (inkl. elastischer Verformung) */
  anchors(into) {
    const S = this.set.skin, NR = this.body.nrm, sp = this.spec, off = sp.off, F = this._F;
    for (let i = 0, n = this.n; i < n; i++) {
      embedFrame(S, NR, sp.emb, sp.bw, i, F);
      const ox = off[i * 3], oy = off[i * 3 + 1], oz = off[i * 3 + 2];
      const e1x = F[3], e1y = F[4], e1z = F[5], nx = F[6], ny = F[7], nz = F[8];
      const e2x = ny * e1z - nz * e1y, e2y = nz * e1x - nx * e1z, e2z = nx * e1y - ny * e1x;
      into[i * 3] = F[0] + ox * e1x + oy * e2x + oz * nx;
      into[i * 3 + 1] = F[1] + ox * e1y + oy * e2y + oz * ny;
      into[i * 3 + 2] = F[2] + ox * e1z + oy * e2z + oz * nz;
    }
  }

  /** Neustart: Stoff auf der Sitzlage, in Ruhe */
  reset() {
    this.anchors(this.A1);
    this.A0.set(this.A1); this.x.set(this.A1); this.xp.set(this.A1); this.v.fill(0);
    this.near.set(this.spec.near); this.ak.set(this.spec.near); this.fv.fill(-1); this.ft.fill(-1);
    this.skinShield.cp.set(this.spec.coverCp);
    this._walk(); this._surf(); this._foreign(true);
  }

  /** Nächsten Hautpunkt je Punkt nachführen (gieriger Weg über die Hautnachbarn); X: Punkte, K: Hautpunkte */
  _walk(X = this.x, K = this.near) {
    const S = this.set.skin, { off, nb } = this.body.adj;
    for (let i = 0, n = this.n; i < n; i++) {
      const o = i * 3, px = X[o], py = X[o + 1], pz = X[o + 2];
      let k = K[i], ko = k * 3;
      let best = (S[ko] - px) ** 2 + (S[ko + 1] - py) ** 2 + (S[ko + 2] - pz) ** 2;
      for (let step = 0; step < 8; step++) {
        let bk = -1;
        for (let q = off[k]; q < off[k + 1]; q++) {
          const v = nb[q], vo = v * 3, d = (S[vo] - px) ** 2 + (S[vo + 1] - py) ** 2 + (S[vo + 2] - pz) ** 2;
          if (d < best) { best = d; bk = v; }
        }
        if (bk < 0) break;
        k = bk;
      }
      K[i] = k;
    }
  }

  /**
   * Nächster Punkt der Hautfläche je Stoffpunkt: Weg über die Hautdreiecke (vom letzten Bild aus; liegt der
   * nächste Punkt auf einer Kante, weiter ins Nachbardreieck, auf einer Ecke in den Fächer um sie).
   * Ergebnis: Flächenpunkt am Bildanfang (sc0) und -ende (sc1), Normale dort (sn).
   */
  _surf(X = this.x) {
    const set = this.set, S = set.skin, SP = set.skinPrev, NR = this.body.nrm, T = this.body.tri, VT = this.body.vt;
    const TA = set.tadj, K = this.near, FT = this.ft, FB = this.fb, C0 = this.sc0, C1 = this.sc1, SN = this.sn, o5 = this._o5;
    let px = 0, py = 0, pz = 0;
    const test = (t) => {
      const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
      closestOnTri(S[a], S[a + 1], S[a + 2], S[b], S[b + 1], S[b + 2], S[c], S[c + 1], S[c + 2], px, py, pz, o5);
      return (o5[0] - px) ** 2 + (o5[1] - py) ** 2 + (o5[2] - pz) ** 2;
    };
    for (let i = 0, n = this.n; i < n; i++) {
      const o = i * 3;
      px = X[o]; py = X[o + 1]; pz = X[o + 2];
      let t = FT[i], best = Infinity, bu = 0, bv = 0;
      if (t < 0) {
        const k = K[i];
        for (let q = VT.off[k]; q < VT.off[k + 1]; q++) { const tt = VT.list[q], d = test(tt); if (d < best) { best = d; t = tt; bu = o5[3]; bv = o5[4]; } }
      } else { best = test(t); bu = o5[3]; bv = o5[4]; }
      for (let step = 0; step < 6; step++) {
        const zu = bu < 1e-6, zv = bv < 1e-6, zw = 1 - bu - bv < 1e-6;
        if (!zu && !zv && !zw) break;                       // im Inneren des Dreiecks
        let nt = -1, nd = best - 1e-12, nu = 0, nv = 0;
        if ((zu && zv) || (zv && zw) || (zu && zw)) {
          const vx = zu && zv ? T[t * 3] : zv && zw ? T[t * 3 + 1] : T[t * 3 + 2];
          for (let q = VT.off[vx]; q < VT.off[vx + 1]; q++) {
            const tt = VT.list[q];
            if (tt === t) continue;
            const d = test(tt);
            if (d < nd) { nd = d; nt = tt; nu = o5[3]; nv = o5[4]; }
          }
        } else {
          const tt = TA[t * 3 + (zv ? 0 : zw ? 1 : 2)];
          if (tt >= 0) { const d = test(tt); if (d < nd) { nd = d; nt = tt; nu = o5[3]; nv = o5[4]; } }
        }
        if (nt < 0) break;
        t = nt; best = nd; bu = nu; bv = nv;
      }
      FT[i] = t; FB[i * 2] = bu; FB[i * 2 + 1] = bv;
      const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3, w = 1 - bu - bv;
      for (let k = 0; k < 3; k++) {
        C1[o + k] = w * S[a + k] + bu * S[b + k] + bv * S[c + k];
        C0[o + k] = w * SP[a + k] + bu * SP[b + k] + bv * SP[c + k];
      }
      const nx = w * NR[a] + bu * NR[b] + bv * NR[c], ny = w * NR[a + 1] + bu * NR[b + 1] + bv * NR[c + 1], nz = w * NR[a + 2] + bu * NR[b + 2] + bv * NR[c + 2];
      const l = Math.hypot(nx, ny, nz) || 1;
      SN[o] = nx / l; SN[o + 1] = ny / l; SN[o + 2] = nz / l;
    }
  }

  /** Fremde Körperteile in der Nähe (andere Region, Fläche zeigt zum Stoff): je Bild ein Viertel neu gesucht */
  _foreign(all, X = this.x) {
    const set = this.set, S = set.skin, NR = this.body.nrm, reg = this.body.region, K = this.near, FV = this.fv;
    const Gs = set.skinGrid, R2 = FOREIGN_R * FOREIGN_R, { off, nb } = this.body.adj;
    const k0 = this.slice;
    this.slice = (this.slice + 1) % 4;
    for (let i = 0, n = this.n; i < n; i++) {
      const o = i * 3, px = X[o], py = X[o + 1], pz = X[o + 2], k = K[i], ko = k * 3, rk = reg[k];
      const kx = NR[ko], ky = NR[ko + 1], kz = NR[ko + 2];
      let f = FV[i], best = R2;
      if (all || (i & 3) === k0) {
        Gs.query(px, py, pz, FOREIGN_R);
        f = -1;
        for (let q = 0; q < Gs.qN; q++) {
          const v = Gs.qIds[q];
          if (reg[v] === rk) continue;
          const vo = v * 3;
          if (NR[vo] * kx + NR[vo + 1] * ky + NR[vo + 2] * kz > -0.1) continue;     // keine Gegenfläche
          const d = (S[vo] - px) ** 2 + (S[vo + 1] - py) ** 2 + (S[vo + 2] - pz) ** 2;
          if (d < best) { best = d; f = v; }
        }
      } else if (f >= 0) {
        // nur nachführen: Nachbarn derselben fremden Region
        const rf = reg[f];
        let fo = f * 3;
        best = (S[fo] - px) ** 2 + (S[fo + 1] - py) ** 2 + (S[fo + 2] - pz) ** 2;
        for (let step = 0; step < 4; step++) {
          let bf = -1;
          for (let q = off[f]; q < off[f + 1]; q++) {
            const v = nb[q];
            if (reg[v] !== rf) continue;
            const vo = v * 3, d = (S[vo] - px) ** 2 + (S[vo + 1] - py) ** 2 + (S[vo + 2] - pz) ** 2;
            if (d < best) { best = d; bf = v; }
          }
          if (bf < 0) break;
          f = bf;
        }
        fo = f * 3;
        if (best > R2 || reg[f] === rk || NR[fo] * kx + NR[fo + 1] * ky + NR[fo + 2] * kz > -0.1) f = -1;
      }
      FV[i] = f;
    }
  }

  /** Bildbeginn: Sitzlage, Hautnachbarn, eingeklemmte Stellen, Gerätekandidaten, Selbstkontakt-Paare */
  begin(dt, cols) {
    this.A0.set(this.A1);
    this.anchors(this.A1);
    const S = this.set.skin, NR = this.body.nrm;
    // Sitzlage nie unter der Haut (in starken Beugungen – Hüftbeuge, Kniekehle – wird das Hautdreieck der
    // Befestigung gestaucht; die Sitzlage rückt dann vor die Haut). Maßgeblich ist der Hautpunkt nächst der
    // Sitzlage, nicht der nächst dem Stoffpunkt: Rutscht lockerer Stoff seitlich um ein Bein, läge dessen
    // Tangentialebene schräg zur Sitzlage – die Sitzlage würde Bild für Bild weiter um das Bein und schließlich
    // hindurch auf die Gegenseite geschoben (Stoffdreiecke quer durch das Bein).
    const A1 = this.A1, AK = this.ak;
    this._walk(A1, AK);
    for (let i = 0, n = this.n; i < n; i++) {
      const o = i * 3, ko = AK[i] * 3;
      const d = (A1[o] - S[ko]) * NR[ko] + (A1[o + 1] - S[ko + 1]) * NR[ko + 1] + (A1[o + 2] - S[ko + 2]) * NR[ko + 2];
      if (d < TH_SKIN) { const c = TH_SKIN - d; A1[o] += c * NR[ko]; A1[o + 1] += c * NR[ko + 1]; A1[o + 2] += c * NR[ko + 2]; }
    }
    // Alle Suchen dieses Bildes an der vorhergesagten Lage: Stoff bewegt sich mit seiner Sitzlage. Bei schnellen
    // Bewegungen (Bein im Ausfallschritt: 8 cm je Bild) läge die alte Lage sonst weit hinter der Haut – der
    // nächste Hautpunkt wäre dann auf der falschen Seite des Beins und der Stoff würde seitlich weggedrückt.
    const XQ = this.xq, Xc = this.x, Ap = this.A0, An = this.A1;
    for (let k = 0, m = this.n * 3; k < m; k++) XQ[k] = Xc[k] + An[k] - Ap[k];
    this._walk(XQ, this.near);
    this._surf(XQ);
    this._foreign(false, XQ);
    // Eingeklemmt zwischen eigener und fremder Haut: Stoff liegt in der Mitte (ist die Lücke zu klein, bleibt
    // er an der eigenen Haut und liegt dann in der Falte zwischen beiden Körperteilen)
    const K = this.near, FV = this.fv, X0 = XQ;
    for (let i = 0, n = this.n; i < n; i++) {
      const f = FV[i];
      if (f < 0) { this.lth[i] = TH_SKIN; continue; }
      const ko = K[i] * 3, fo = f * 3, o = i * 3;
      // nur, wenn die fremde Fläche über dem Stoffpunkt liegt (seitlich weit weg sagt ihre Tangentialebene
      // nichts über die Lage: gewölbte Hand neben der Hüfte)
      const ex = X0[o] - S[fo], ey = X0[o + 1] - S[fo + 1], ez = X0[o + 2] - S[fo + 2], en = ex * NR[fo] + ey * NR[fo + 1] + ez * NR[fo + 2];
      if (ex * ex + ey * ey + ez * ez - en * en > FOREIGN_LAT * FOREIGN_LAT) { FV[i] = -1; this.lth[i] = TH_SKIN; continue; }
      const G = (S[ko] - S[fo]) * NR[fo] + (S[ko + 1] - S[fo + 1]) * NR[fo + 1] + (S[ko + 2] - S[fo + 2]) * NR[fo + 2];
      if (G >= 2 * TH_SKIN) { this.lth[i] = TH_SKIN; this.fth[i] = TH_SKIN; }
      else if (G > 0) { this.lth[i] = this.fth[i] = G / 2; }
      else { this.lth[i] = 0; FV[i] = -1; }
    }
    // Geräte: Kandidaten in Reichweite (Spielraum + Weg in diesem Bild); dünne Formen auch mit Dreiecken
    this.cand.length = 0;
    const X = XQ, sl = this.spec.slack, VT = this.spec.vtri, TS = this.tstamp;
    this.eqc.fill(0);
    for (const c of cols) {
      if (c.kind === "plane" || !c.cloth) continue;
      const list = [];
      // Reichweite: Spielraum um die Sitzlage (freier Saum ohne Bindung: wie lockerer Stoff, 6 cm)
      for (let i = 0, n = this.n; i < n; i++) { const o = i * 3; if (c.near(X[o], X[o + 1], X[o + 2], 0.02 + Math.min(sl[i], 0.06))) list.push(i); }
      if (!list.length) continue;
      let tris = null;
      if (c.kind === "capsule") {
        const st = ++this.tst, tl = [];
        for (const i of list) for (let q = VT.off[i]; q < VT.off[i + 1]; q++) { const t = VT.list[q]; if (TS[t] !== st) { TS[t] = st; tl.push(t); } }
        tris = Int32Array.from(tl);
      }
      this.cand.push({ c, ids: Int32Array.from(list), tris });
    }
    if (this.selfOn) this._pairs();
    this.skinShield.track(S, NR, XQ);
  }

  /** Selbstkontakt: Paare nicht benachbarter Punkte, die sich näher als SELF_R kommen (Gitter je Bild) */
  _pairs() {
    const X = this.x, R = this.spec.rest, G = this.grid, n = this.n, r = SELF_R * 1.5;
    G.build(X, n);
    let m = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      G.query(X[o], X[o + 1], X[o + 2], r);
      for (let q = 0; q < G.qN; q++) {
        const j = G.qIds[q];
        if (j <= i) continue;
        const jo = j * 3;
        const d2 = (X[o] - X[jo]) ** 2 + (X[o + 1] - X[jo + 1]) ** 2 + (X[o + 2] - X[jo + 2]) ** 2;
        if (d2 > r * r) continue;
        const rd = Math.hypot(R[o] - R[jo], R[o + 1] - R[jo + 1], R[o + 2] - R[jo + 2]);
        if (rd < 2.5 * SELF_R) continue;                                       // Nachbarn in Ruhe
        if (m * 2 + 2 > this.pairs.length) { const p = new Int32Array(this.pairs.length * 2); p.set(this.pairs); this.pairs = p; const d = new Float32Array(this.pairD.length * 2); d.set(this.pairD); this.pairD = d; }
        this.pairs[m * 2] = i; this.pairs[m * 2 + 1] = j; this.pairD[m] = Math.min(SELF_R, rd);
        m++;
      }
    }
    this.nPairs = m;
  }

  /** Teilschritt, Teil 1: Vorhersage */
  predict(h, dt) {
    const X = this.x, XP = this.xp, Vv = this.v, A0 = this.A0, A1 = this.A1, n = this.n;
    const kr = Math.exp(-this.dampRel * h), ka = Math.exp(-this.dampAir * h), inv = dt > 0 ? 1 / dt : 0;
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      const ax = (A1[o] - A0[o]) * inv, ay = (A1[o + 1] - A0[o + 1]) * inv, az = (A1[o + 2] - A0[o + 2]) * inv;
      let vx = Vv[o], vy = Vv[o + 1] - GRAV * h, vz = Vv[o + 2];
      vx = (ax + (vx - ax) * kr) * ka; vy = (ay + (vy - ay) * kr) * ka; vz = (az + (vz - az) * kr) * ka;
      // Geschwindigkeit relativ zum Körper begrenzen (Stabilität nach Sprüngen)
      const rx = vx - ax, ry = vy - ay, rz = vz - az, rl = Math.hypot(rx, ry, rz);
      if (rl > 2.5) { const f = 2.5 / rl; vx = ax + rx * f; vy = ay + ry * f; vz = az + rz * f; }
      Vv[o] = vx; Vv[o + 1] = vy; Vv[o + 2] = vz;
      XP[o] = X[o]; XP[o + 1] = X[o + 1]; XP[o + 2] = X[o + 2];
      X[o] += vx * h; X[o + 1] += vy * h; X[o + 2] += vz * h;
    }
  }

  /** Teil 2: Stoff (Kanten, Biegung) und Sitz (Spielraum um die Sitzlage) */
  solve(h, tau) {
    const X = this.x, W = this.w, sp = this.spec, h2 = 1 / (h * h);
    const E = sp.edges, EL = sp.edgeLen, aS = this.aStretch * h2, aC = this.aComp * h2;
    for (let k = 0, m = EL.length; k < m; k++) {
      const i = E[k * 2] * 3, j = E[k * 2 + 1] * 3, wi = W[E[k * 2]], wj = W[E[k * 2 + 1]];
      const dx = X[j] - X[i], dy = X[j + 1] - X[i + 1], dz = X[j + 2] - X[i + 2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l < 1e-9) continue;
      const C = l - EL[k], a = C > 0 ? aS : aC;
      const s = -C / (wi + wj + a) / l;
      X[i] -= wi * s * dx; X[i + 1] -= wi * s * dy; X[i + 2] -= wi * s * dz;
      X[j] += wj * s * dx; X[j + 1] += wj * s * dy; X[j + 2] += wj * s * dz;
    }
    const Bd = sp.bends, BL = sp.bendLen, aB = this.aBend * h2;
    for (let k = 0, m = BL.length; k < m; k++) {
      const i = Bd[k * 2] * 3, j = Bd[k * 2 + 1] * 3, wi = W[Bd[k * 2]], wj = W[Bd[k * 2 + 1]];
      const dx = X[j] - X[i], dy = X[j + 1] - X[i + 1], dz = X[j + 2] - X[i + 2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l < 1e-9) continue;
      const s = -(l - BL[k]) / (wi + wj + aB) / l;
      X[i] -= wi * s * dx; X[i + 1] -= wi * s * dy; X[i + 2] -= wi * s * dz;
      X[j] += wj * s * dx; X[j + 1] += wj * s * dy; X[j + 2] += wj * s * dz;
    }
    // Sitz: höchstens „Spielraum“ von der Sitzlage entfernt (einseitige Bedingung; freier Saum: Spielraum unendlich)
    const A0 = this.A0, A1 = this.A1, SL = sp.slack, aT = this.aTether * h2;
    for (let i = 0, n = this.n; i < n; i++) {
      const o = i * 3;
      const ax = A0[o] + (A1[o] - A0[o]) * tau, ay = A0[o + 1] + (A1[o + 1] - A0[o + 1]) * tau, az = A0[o + 2] + (A1[o + 2] - A0[o + 2]) * tau;
      const dx = X[o] - ax, dy = X[o + 1] - ay, dz = X[o + 2] - az;
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz), C = l - SL[i];
      if (C <= 0) continue;
      const f = (W[i] / (W[i] + aT)) * C / l;
      X[o] -= dx * f; X[o + 1] -= dy * f; X[o + 2] -= dz * f;
    }
  }

  /** Teil 3: Körper – eigene Haut, fremde Körperteile, Boden – und Selbstkontakt */
  collideBody(tau) {
    const set = this.set, X = this.x, XP = this.xp, S = set.skin, SP = set.skinPrev, NR = this.body.nrm;
    const FV = this.fv, LT = this.lth, FT = this.fth, n = this.n, EQ = this.eqc, inv = 1 / set.sub;
    const C0 = this.sc0, C1 = this.sc1, SN = this.sn;
    // Selbstkontakt zuerst (weichste Bedingung), die Haut hat danach Vorrang
    const P = this.pairs, PD = this.pairD, W = this.w;
    for (let m = 0; m < this.nPairs; m++) {
      const i = P[m * 2], j = P[m * 2 + 1], io = i * 3, jo = j * 3;
      const dx = X[jo] - X[io], dy = X[jo + 1] - X[io + 1], dz = X[jo + 2] - X[io + 2];
      const l2 = dx * dx + dy * dy + dz * dz, dm = PD[m];
      if (l2 >= dm * dm || l2 < 1e-14) continue;
      const l = Math.sqrt(l2), wi = W[i], wj = W[j], s = (dm - l) / l / (wi + wj);
      X[io] -= dx * s * wi; X[io + 1] -= dy * s * wi; X[io + 2] -= dz * s * wi;
      X[jo] += dx * s * wj; X[jo + 1] += dy * s * wj; X[jo + 2] += dz * s * wj;
    }
    // Hautpunkte zwischen den Stoffpunkten: Stoffdreiecke davor halten. Vor den Punktbedingungen: wo Stoff
    // zwischen zwei Körperteilen eingeklemmt ist, darf die Schutzschicht ihn nicht in das andere drücken
    this.skinShield.apply(S);
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      // fremde Haut (Arm am Rumpf, Wade am Oberschenkel …)
      const fv = FV[i];
      if (fv >= 0) {
        const fo = fv * 3;
        const px = SP[fo] + (S[fo] - SP[fo]) * tau, py = SP[fo + 1] + (S[fo + 1] - SP[fo + 1]) * tau, pz = SP[fo + 2] + (S[fo + 2] - SP[fo + 2]) * tau;
        const nx = NR[fo], ny = NR[fo + 1], nz = NR[fo + 2];
        const d = (X[o] - px) * nx + (X[o + 1] - py) * ny + (X[o + 2] - pz) * nz, ft = FT[i];
        if (d < ft) { const c = ft - d; X[o] += c * nx; X[o + 1] += c * ny; X[o + 2] += c * nz; }
      }
      // eigene Haut (nächster Punkt der Hautfläche, Ebene dort) – zuletzt: der Stoff liegt nie unter der Haut
      const ux = C1[o] - C0[o], uy = C1[o + 1] - C0[o + 1], uz = C1[o + 2] - C0[o + 2];
      const px = C0[o] + ux * tau, py = C0[o + 1] + uy * tau, pz = C0[o + 2] + uz * tau;
      const nx = SN[o], ny = SN[o + 1], nz = SN[o + 2];
      const th = EQ[i] ? Math.min(LT[i], TH_EQ) : LT[i];
      const d = (X[o] - px) * nx + (X[o + 1] - py) * ny + (X[o + 2] - pz) * nz;
      if (d < th) {
        const c = th - d;
        X[o] += c * nx; X[o + 1] += c * ny; X[o + 2] += c * nz;
        // Haftreibung an der Haut: Bewegung entlang der Haut (relativ zur Haut) bremsen
        const mx = X[o] - XP[o] - ux * inv, my = X[o + 1] - XP[o + 1] - uy * inv, mz = X[o + 2] - XP[o + 2] - uz * inv;
        const mn = mx * nx + my * ny + mz * nz, tx = mx - mn * nx, ty = my - mn * ny, tz = mz - mn * nz;
        const tl = Math.hypot(tx, ty, tz), lim = 0.5 * c;
        const f = tl <= lim ? 1 : lim / tl;
        X[o] -= tx * f; X[o + 1] -= ty * f; X[o + 2] -= tz * f;
      }
      // Boden
      if (X[o + 1] < TH_FLOOR) {
        X[o + 1] = TH_FLOOR;
        X[o] -= (X[o] - XP[o]) * 0.6; X[o + 2] -= (X[o + 2] - XP[o + 2]) * 0.6;   // Reibung am Boden
      }
    }
  }

  /**
   * Teil 5: Geräte (Stange, Hanteln) – Punkte aus der Form schieben; dünne Formen (Stange Ø 28 mm, Griffe)
   * zusätzlich gegen die Stoffdreiecke, sonst könnte die Stange zwischen zwei Stoffpunkten hindurchgleiten.
   * Reibung relativ zur Bewegung des Geräts.
   */
  collideEquip(tau) {
    if (!this.cand.length) return;
    const set = this.set, X = this.x, XP = this.xp, W = this.w, EQ = this.eqc, g = set._g, mv = set._mv, inv = 1 / set.sub;
    const T = this.spec.tri, o5 = this._o5;
    for (const C of this.cand) {
      const c = C.c, ids = C.ids;
      c.at(tau);
      c.moved(mv);
      const sx = mv[0] * inv, sy = mv[1] * inv, sz = mv[2] * inv;
      for (let q = 0; q < ids.length; q++) {
        const i = ids[q], o = i * 3;
        const dd = c.pushOut(X[o], X[o + 1], X[o + 2], TH_EQ, g);
        if (dd <= 0) continue;
        X[o] += g[0] * dd; X[o + 1] += g[1] * dd; X[o + 2] += g[2] * dd;
        EQ[i] = 1;
        const mx = X[o] - XP[o] - sx, my = X[o + 1] - XP[o + 1] - sy, mz = X[o + 2] - XP[o + 2] - sz;
        const mn = mx * g[0] + my * g[1] + mz * g[2], tx = mx - mn * g[0], ty = my - mn * g[1], tz = mz - mn * g[2];
        const tl = Math.hypot(tx, ty, tz), lim = 0.6 * dd;
        const f = tl <= lim ? 1 : lim / tl;
        X[o] -= tx * f; X[o + 1] -= ty * f; X[o + 2] -= tz * f;
      }
      if (!C.tris) continue;
      // Stoffdreieck gegen Achse: nächstes Punktepaar (abwechselnde Projektion), dann Dreieck gewichtet verschieben
      const cc = c.c, R = c.r + TH_EQ;
      const ax = cc[0], ay = cc[1], az = cc[2], dx = cc[3] - ax, dy = cc[4] - ay, dz = cc[5] - az, L2 = dx * dx + dy * dy + dz * dz;
      for (let q = 0; q < C.tris.length; q++) {
        const t = C.tris[q] * 3, a = T[t] * 3, b = T[t + 1] * 3, e = T[t + 2] * 3;
        let qx = (X[a] + X[b] + X[e]) / 3, qy = (X[a + 1] + X[b + 1] + X[e + 1]) / 3, qz = (X[a + 2] + X[b + 2] + X[e + 2]) / 3;
        let k = ((qx - ax) * dx + (qy - ay) * dy + (qz - az) * dz) / L2;
        k = k < 0 ? 0 : k > 1 ? 1 : k;
        qx = ax + dx * k; qy = ay + dy * k; qz = az + dz * k;
        for (let it = 0; it < 3; it++) {
          closestOnTri(X[a], X[a + 1], X[a + 2], X[b], X[b + 1], X[b + 2], X[e], X[e + 1], X[e + 2], qx, qy, qz, o5);
          k = ((o5[0] - ax) * dx + (o5[1] - ay) * dy + (o5[2] - az) * dz) / L2;
          k = k < 0 ? 0 : k > 1 ? 1 : k;
          qx = ax + dx * k; qy = ay + dy * k; qz = az + dz * k;
        }
        closestOnTri(X[a], X[a + 1], X[a + 2], X[b], X[b + 1], X[b + 2], X[e], X[e + 1], X[e + 2], qx, qy, qz, o5);
        let nx = o5[0] - qx, ny = o5[1] - qy, nz = o5[2] - qz;
        const dist = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (dist >= R) continue;
        const b1 = o5[3], b2 = o5[4], b0 = 1 - b1 - b2;
        if (b0 > 0.97 || b1 > 0.97 || b2 > 0.97) continue;                 // Ecke: Punktprüfung genügt
        if (dist > 1e-7) { nx /= dist; ny /= dist; nz /= dist; }
        else {
          // Achse schneidet das Dreieck: Flächennormale, vom Körper weg (Richtung der Stoffbewegung relativ zum Gerät)
          const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[e] - X[a], vy = X[e + 1] - X[a + 1], vz = X[e + 2] - X[a + 2];
          nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
          const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        }
        const wa = W[T[t]], wb = W[T[t + 1]], we = W[T[t + 2]];
        const den = wa * b0 * b0 + wb * b1 * b1 + we * b2 * b2;
        if (den <= 0) continue;
        const sC = (R - dist) / den;
        X[a] += nx * sC * wa * b0; X[a + 1] += ny * sC * wa * b0; X[a + 2] += nz * sC * wa * b0;
        X[b] += nx * sC * wb * b1; X[b + 1] += ny * sC * wb * b1; X[b + 2] += nz * sC * wb * b1;
        X[e] += nx * sC * we * b2; X[e + 1] += ny * sC * we * b2; X[e + 2] += nz * sC * we * b2;
        EQ[T[t]] = EQ[T[t + 1]] = EQ[T[t + 2]] = 1;
      }
    }
  }

  /** Teil 4: Geschwindigkeit aus der Lageänderung */
  finish(h) {
    const X = this.x, XP = this.xp, Vv = this.v, inv = 1 / h;
    for (let o = 0, m = this.n * 3; o < m; o++) Vv[o] = (X[o] - XP[o]) * inv;
  }

  /** Oberteil über der unteren Lage halten (Shirt liegt außen auf der Hose) */
  layer() {
    const U = this.under;
    if (!U) return;
    if (this.layerShield) this.layerShield.apply(U.x);
    const X = this.x, Y = U.x, PT = this.partner, NR = this.body.nrm, K = U.near, SN = this.sn;
    for (let i = 0, n = this.n; i < n; i++) {
      const j = PT[i];
      if (j < 0) continue;
      const o = i * 3, jo = j * 3, ko = K[j] * 3;
      const nx = NR[ko], ny = NR[ko + 1], nz = NR[ko + 2];
      // Partner auf der Gegenseite einer Falte (Leiste, Gesäßfalte): dort gibt es kein „darüber“
      if (nx * SN[o] + ny * SN[o + 1] + nz * SN[o + 2] < 0.3) continue;
      const d = (X[o] - Y[jo]) * nx + (X[o + 1] - Y[jo + 1]) * ny + (X[o + 2] - Y[jo + 2]) * nz;
      if (d < LAYER) { const c = LAYER - d; X[o] += c * nx; X[o + 1] += c * ny; X[o + 2] += c * nz; }
    }
  }

  /** Nach der Lagenbedingung: der Stoff liegt trotzdem nie unter der eigenen Haut (in Falten – Leiste, Gesäßfalte –
   *  zeigt die Normale der Hose darunter sonst in die Gegenfläche und schöbe das Oberteil in den Körper) */
  keepOut(tau) {
    const X = this.x, C0 = this.sc0, C1 = this.sc1, SN = this.sn, LT = this.lth, EQ = this.eqc;
    for (let i = 0, n = this.n; i < n; i++) {
      const o = i * 3, nx = SN[o], ny = SN[o + 1], nz = SN[o + 2];
      const px = C0[o] + (C1[o] - C0[o]) * tau, py = C0[o + 1] + (C1[o + 1] - C0[o + 1]) * tau, pz = C0[o + 2] + (C1[o + 2] - C0[o + 2]) * tau;
      const th = EQ[i] ? Math.min(LT[i], TH_EQ) : LT[i];
      const d = (X[o] - px) * nx + (X[o + 1] - py) * ny + (X[o + 2] - pz) * nz;
      if (d < th) { const c = th - d; X[o] += c * nx; X[o + 1] += c * ny; X[o + 2] += c * nz; }
    }
  }

  /** Partner in der unteren Lage nachführen (nächster Punkt, Weg über die Nachbarn der Hose) */
  trackPartner() {
    const U = this.under;
    if (!U) return;
    const X = this.x, Y = U.x, PT = this.partner, { off, nb } = U.adj;
    for (let i = 0, n = this.n; i < n; i++) {
      let j = PT[i];
      if (j < 0) continue;
      const o = i * 3, px = X[o], py = X[o + 1], pz = X[o + 2];
      let best = (Y[j * 3] - px) ** 2 + (Y[j * 3 + 1] - py) ** 2 + (Y[j * 3 + 2] - pz) ** 2;
      for (let step = 0; step < 6; step++) {
        let bj = -1;
        for (let q = off[j]; q < off[j + 1]; q++) {
          const v = nb[q], d = (Y[v * 3] - px) ** 2 + (Y[v * 3 + 1] - py) ** 2 + (Y[v * 3 + 2] - pz) ** 2;
          if (d < best) { best = d; bj = v; }
        }
        if (bj < 0) break;
        j = bj;
      }
      PT[i] = j;
      this.pd[i] = Math.sqrt(best);
    }
  }

  /** Anzeige: Lage und Normalen hochladen */
  draw() {
    const X = this.x, Nn = this.nrm, T = this.spec.tri;
    Nn.fill(0);
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
      const ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2];
      const vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      Nn[a] += nx; Nn[a + 1] += ny; Nn[a + 2] += nz; Nn[b] += nx; Nn[b + 1] += ny; Nn[b + 2] += nz; Nn[c] += nx; Nn[c + 1] += ny; Nn[c + 2] += nz;
    }
    for (let o = 0, m = this.n * 3; o < m; o += 3) {
      const l = 1 / (Math.hypot(Nn[o], Nn[o + 1], Nn[o + 2]) || 1);
      Nn[o] *= l; Nn[o + 1] *= l; Nn[o + 2] *= l;
    }
    this.geom.attributes.position.needsUpdate = true;
    this.geom.attributes.normal.needsUpdate = true;
  }

  dispose() { this.geom.dispose(); this.mat.dispose(); }
}

/** Nachbarschaft eines Stoffnetzes (CSR) – für das Nachführen der Partner */
function clothAdj(spec) {
  const n = spec.n, E = spec.edges, cnt = new Int32Array(n + 1);
  for (let k = 0; k < E.length; k++) cnt[E[k] + 1]++;
  for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
  const fill = cnt.slice(0, n), nb = new Int32Array(E.length);
  for (let k = 0; k < E.length; k += 2) { nb[fill[E[k]]++] = E[k + 1]; nb[fill[E[k + 1]]++] = E[k]; }
  return { off: cnt, nb };
}

/** Qualitätsstufen der Stoffsimulation */
export const CLOTH_Q = {
  hoch: { sub: 6, self: true, kStretch: 120, kComp: 25, kBend: 0.6, dampRel: 4.5, dampAir: 0.4, settle: 14 },
  mittel: { sub: 4, self: true, kStretch: 120, kComp: 25, kBend: 0.6, dampRel: 5, dampAir: 0.4, settle: 10 },
  niedrig: { sub: 3, self: false, kStretch: 120, kComp: 25, kBend: 0.6, dampRel: 6, dampAir: 0.5, settle: 8 },
};

/** Kleidung eines Darstellers: verwaltet die angezogenen Teile, rechnet sie gemeinsam (Lagen) */
export class ClothSet {
  constructor(body, soft, scene, tier = "hoch") {
    this.body = body; this.soft = soft; this.scene = scene;
    this.P = CLOTH_Q[tier] || CLOTH_Q.hoch;
    this.sims = [];
    this.outfit = { top: "none", bottom: "none" };
    const n = body.n;
    this.skin = new Float32Array(n * 3); this.skinPrev = new Float32Array(n * 3);
    this.skinGrid = new HashGrid(FOREIGN_R, n);
    this.tadj = body._tadj || (body._tadj = triAdj(body.tri, body.vt));
    this._g = new Float64Array(3); this._mv = new Float64Array(3);
    this.sub = this.P.sub;
    this.visible = true;
    this.opacity = 1;
    this.stats = { ms: 0, n: 0 };
    this.failed = null;
    this.shoes = null;                                   // feste Hülle um die Füße (keine Stoffsimulation)
  }

  setTier(tier) { this.P = CLOTH_Q[tier] || CLOTH_Q.hoch; this.sub = this.P.sub; for (const s of this.sims) s.selfOn = this.P.self; }

  /** Angezogene Teile setzen ({top: shirt|tank|none, bottom: pants|shorts|none, shoes: on|off}); baut nur Geändertes neu */
  setOutfit(o) {
    if (o.shoes === "on" && !this.shoes) {
      this.shoes = makeShoes(this.body);
      this.shoes.visible = this.visible;
      this._applyOpacity({ mat: this.shoes.material, mesh: this.shoes });
    } else if (o.shoes !== "on" && this.shoes) { removeShoes(this.shoes); this.shoes = null; }
    this._shoeHide();
    const same = this.outfit.top === o.top && this.outfit.bottom === o.bottom;
    this.outfit = { top: o.top, bottom: o.bottom, shoes: o.shoes === "on" ? "on" : "off" };
    if (same && this.sims.length) return;
    const want = [o.top, o.bottom].filter((id) => id && id !== "none" && GARMENTS[id]);
    const keep = this.sims.filter((s) => want.includes(s.spec.def.id));
    for (const s of this.sims) if (!keep.includes(s)) { this.scene.remove(s.mesh); s.dispose(); }
    const sims = [];
    for (const id of want) {
      let s = keep.find((k) => k.spec.def.id === id);
      if (!s) {
        s = new ClothSim(this, garmentSpec(this.body, id), this.P);
        s.mesh.visible = this.visible;
        this._applyOpacity(s);
        this.scene.add(s.mesh);
      }
      sims.push(s);
    }
    this.sims = sims.sort((a, b) => a.spec.def.layer - b.spec.def.layer);
    // Lagen: Oberteil kennt die Hose darunter
    const bottom = this.sims.find((s) => s.spec.def.slot === "bottom");
    for (const s of this.sims) {
      if (s.spec.def.slot !== "top") continue;
      s.under = bottom || null;
      if (bottom) {
        if (!bottom.adj) bottom.adj = clothAdj(bottom.spec);
        s.partner = layerPartners(s.spec, bottom.spec);
        s.pd = new Float32Array(s.n);
        // Punkte der Hose unter dem Oberteil: dürfen nicht durch dessen Dreiecke treten
        const all = Int32Array.from({ length: bottom.n }, (_, j) => j);
        const cp = nearestIn(bottom.spec.rest, all, s.spec.rest, s.n, 0.03);
        const ids = [], cps = [];
        cp.forEach((c, j) => { if (c >= 0) { ids.push(j); cps.push(c); } });
        s.layerShield = new Shield(s, Int32Array.from(ids), Int32Array.from(cps), LAYER, bottom.spec.rest);
        s.layerCp0 = Int32Array.from(cps);
      } else { s.partner = null; s.layerShield = null; }
    }
    // Stoffdicke unter der Kleidung für die elastische Haut und die Prüfung (zusammengedrückt)
    const C = this.soft.cloth;
    C.fill(0);
    for (const s of this.sims) for (const u of s.spec.cover) C[u] += FABRIC;
    this.needReset = true;
    this.stats.n = this.sims.reduce((a, s) => a + s.n, 0);
  }

  _skin() {
    const B = this.body, U = this.soft.u, S = this.skin, X = B.x;
    this.skinPrev.set(S);
    if (this.soft.enabled) for (let k = 0, m = B.n * 3; k < m; k++) S[k] = X[k] + U[k];
    else S.set(X);
  }

  reset() { this.needReset = true; }

  /** Ein Bild rechnen (nach body.update, colliders.update, soft.step) */
  step(dt, cols) {
    if (!this.sims.length) return;
    const t0 = performance.now();
    this._skin();
    this.skinGrid.build(this.skin, this.body.n);
    if (this.needReset) {
      this.skinPrev.set(this.skin);
      for (const s of this.sims) s.reset();
      for (const s of this.sims) if (s.layerShield) s.layerShield.cp.set(s.layerCp0);
      for (const s of this.sims) if (s.partner) s.trackPartner();
      this.needReset = false;
      // Einschwingen in der aktuellen Pose: Stoff fällt in seine Lage (Schwerkraft wirkt auch im Standbild)
      for (let k = 0; k < this.P.settle; k++) this._frame(1 / 30, cols, true);
    }
    if (dt > 0) this._frame(Math.min(dt, 1 / 24), cols, false);
    for (const s of this.sims) s.draw();
    this.stats.ms = performance.now() - t0;
  }

  _frame(dt, cols, settle) {
    const sub = this.sub, h = dt / sub;
    for (const s of this.sims) s.begin(settle ? 0 : dt, cols);
    if (settle) for (const s of this.sims) s.A0.set(s.A1);
    for (const s of this.sims) if (s.partner) s.trackPartner();
    for (const s of this.sims) if (s.layerShield) {
      const L = s.layerShield, U = s.under;
      for (let k = 0; k < L.m; k++) L.nid[k] = U.near[L.pid[k]];
      L.track(U.x, this.body.nrm);
    }
    for (let k = 1; k <= sub; k++) {
      const tau = settle ? 1 : k / sub;
      for (const s of this.sims) s.predict(h, settle ? 0 : dt);
      for (const s of this.sims) s.solve(h, tau);
      for (const s of this.sims) s.collideBody(tau);
      for (const s of this.sims) if (s.under) { s.layer(); s.keepOut(tau); }
      for (const s of this.sims) s.collideEquip(tau);
      for (const s of this.sims) s.finish(h);
    }
    if (settle) this.skinPrev.set(this.skin);
  }

  setVisible(on) { this.visible = on; for (const s of this.sims) s.mesh.visible = on; if (this.shoes) this.shoes.visible = on; this._shoeHide(); }
  /** Fußhaut im Schuh nur ausblenden, solange der Schuh sichtbar und deckend ist */
  _shoeHide() {
    const U = this.soft && this.soft.U;
    if (U && U.uShoeHide) U.uShoeHide.value = this.shoes && this.visible && this.opacity > 0.999 ? 1 : 0;
  }
  /** Muskelansicht: Stoff halb durchsichtig (k = Anteil der Muskelfarbe 0..1) */
  setOpacity(k) {
    const o = 1 - 0.8 * k;
    if (Math.abs(o - this.opacity) < 1e-3) return;
    this.opacity = o;
    for (const s of this.sims) this._applyOpacity(s);
    if (this.shoes) this._applyOpacity({ mat: this.shoes.material, mesh: this.shoes });
    this._shoeHide();
  }
  _applyOpacity(s) {
    const o = this.opacity, m = s.mat, tr = o < 0.999;
    if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; }
    m.opacity = o; m.depthWrite = !tr;
    s.mesh.castShadow = !tr;
  }

  /**
   * Prüfung (nach dem Stoffschritt) – rate(kind, depth, allow, info) wie in monitor.js:
   *  · Stoff unter der eigenen Haut (> 2 mm): Fehler – sichtbares Durchstoßen, darf die Simulation nie zulassen
   *  · fremdes Körperteil drückt auf den Stoff: Berührung bzw. Druckkontakt bis zur Weichteildicke beider
   *    Stellen (der Stoff liegt auf der eigenen Haut; die Hand auf der Hüfte drückt beide Weichteile ein)
   *  · Gerät am Stoff: Berührung/Druck; Oberteil unter die Hose geraten (> 2 mm): Fehler; Boden: Berührung
   * Stellen, an denen ein Gerät den Stoff auf die Haut drückt, prüft die Hautprüfung (Gerät gegen Haut).
   */
  check(rate) {
    const B = this.body, reg = B.region, cap = B.cap, S = this.skin, NR = B.nrm, pos = [0, 0, 0];
    this.sims.forEach((s, si) => {
      const X = s.x, K = s.near, FV = s.fv, EQ = s.eqc, name = s.spec.def.name, nom = s.spec.def.nom;
      for (let i = 0; i < s.n; i++) {
        const o = i * 3;
        if (!EQ[i]) {
          const C1 = s.sc1, SN = s.sn;
          const d = (X[o] - C1[o]) * SN[o] + (X[o + 1] - C1[o + 1]) * SN[o + 1] + (X[o + 2] - C1[o + 2]) * SN[o + 2];
          if (d < -0.0022) { pos[0] = X[o]; pos[1] = X[o + 1]; pos[2] = X[o + 2]; rate("cloth", -d, 0, { key: 4096 + si * 64 + reg[K[i]], a: name, nom, via: null, b: reg[K[i]], pos, tau: 1 }); }
        }
        const f = FV[i];
        if (f >= 0) {
          const fo = f * 3, ex = X[o] - S[fo], ey = X[o + 1] - S[fo + 1], ez = X[o + 2] - S[fo + 2];
          const e = ex * NR[fo] + ey * NR[fo + 1] + ez * NR[fo + 2];
          if (e < 0.0005 && ex * ex + ey * ey + ez * ez - e * e <= FOREIGN_LAT * FOREIGN_LAT) { pos[0] = X[o]; pos[1] = X[o + 1]; pos[2] = X[o + 2]; rate("clothBody", Math.max(0, -e), cap[f] + cap[K[i]], { key: 4608 + si * 64 + reg[f], a: name, nom, via: null, b: reg[f], pos, tau: 1 }); }
        }
        if (X[o + 1] < 0.0025) { pos[0] = X[o]; pos[1] = X[o + 1]; pos[2] = X[o + 2]; rate("clothFloor", Math.max(0, -X[o + 1]), 0, { key: 6144 + si, a: name, nom, via: null, b: reg[K[i]], pos, tau: 1 }); }
      }
      // Geräte
      for (const { c, ids } of s.cand) {
        c.at(1);
        for (let q = 0; q < ids.length; q++) {
          const i = ids[q], o = i * 3, sd = c.sdf(X[o], X[o + 1], X[o + 2], 0);
          if (sd > 0.0015) continue;
          pos[0] = X[o]; pos[1] = X[o + 1]; pos[2] = X[o + 2];
          rate("clothEquip", Math.max(0, -sd), 0.002, { key: 5120 + si * 64 + reg[K[i]], a: c.name, nom, via: name, b: reg[K[i]], pos, tau: 1 });
        }
      }
      // Lage: Oberteil unter die Hose geraten?
      if (s.under && s.partner) {
        const Y = s.under.x, KU = s.under.near, EU = s.under.eqc;
        for (let i = 0; i < s.n; i++) {
          const j = s.partner[i];
          if (j < 0 || s.pd[i] > 0.02 || EQ[i] || EU[j]) continue;
          const o = i * 3, jo = j * 3, ko = KU[j] * 3;
          if (NR[ko] * s.sn[o] + NR[ko + 1] * s.sn[o + 1] + NR[ko + 2] * s.sn[o + 2] < 0.3) continue;
          const d = (X[o] - Y[jo]) * NR[ko] + (X[o + 1] - Y[jo + 1]) * NR[ko + 1] + (X[o + 2] - Y[jo + 2]) * NR[ko + 2];
          if (d < -0.0022) { pos[0] = X[o]; pos[1] = X[o + 1]; pos[2] = X[o + 2]; rate("clothLayer", -d, 0, { key: 7168 + si, a: name, nom, via: s.under.spec.def.name, under: s.under.spec.def.nom, b: reg[K[i]], pos, tau: 1 }); }
        }
      }
    });
  }

  dispose() {
    for (const s of this.sims) { this.scene.remove(s.mesh); s.dispose(); }
    this.sims = [];
    removeShoes(this.shoes); this.shoes = null;
    this._shoeHide();
  }
}

/** Nachbardreieck je Dreieckskante (Kante k: Ecke k → Ecke k+1), −1 am Rand */
function triAdj(T, VT) {
  const nt = T.length / 3, A = new Int32Array(nt * 3).fill(-1);
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) {
    const a = T[t * 3 + e], b = T[t * 3 + (e + 1) % 3];
    for (let q = VT.off[a]; q < VT.off[a + 1]; q++) {
      const u = VT.list[q];
      if (u !== t && (T[u * 3] === b || T[u * 3 + 1] === b || T[u * 3 + 2] === b)) { A[t * 3 + e] = u; break; }
    }
  }
  return A;
}

/** Partner der unteren Lage je Oberteil-Punkt (Ruhelage, im Umkreis von 3 cm), sonst −1 */
function layerPartners(top, bottom) {
  const G = new HashGrid(0.03, bottom.n), out = new Int32Array(top.n).fill(-1), R = top.rest, Y = bottom.rest;
  G.build(Y, bottom.n);
  for (let i = 0; i < top.n; i++) {
    const o = i * 3;
    G.query(R[o], R[o + 1], R[o + 2], 0.03);
    let best = 0.03 * 0.03;
    for (let q = 0; q < G.qN; q++) {
      const j = G.qIds[q], jo = j * 3, d = (Y[jo] - R[o]) ** 2 + (Y[jo + 1] - R[o + 1]) ** 2 + (Y[jo + 2] - R[o + 2]) ** 2;
      if (d < best) { best = d; out[i] = j; }
    }
  }
  return out;
}

export { REGIONS };
