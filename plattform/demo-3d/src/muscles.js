/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · muscles.js – Muskelgruppen farbig hervorheben
   Kein anatomisches Muskelmodell (keins frei verfügbar, das zur Figur passt):
   Jede Hautstelle bekommt Anteile an 12 Körperregionen, berechnet aus den
   Hautgewichten (welcher Knochen bewegt die Stelle) und der Lage um den Knochen
   (vorn/hinten, Abstand zum Gelenk). Der Shader färbt je nach Aktivität von
   Bernstein (mäßig) bis Rot (stark) – bei Licht und Schatten wie aufgemalt.
   ───────────────────────────────────────────────────────────────────────────── */
import { BufferAttribute, Vector3, Vector4, Color } from "three";
import { MUSCLES } from "./exercises/common.js";
import { softShader, softUniforms } from "./physics/softskin.js";

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const band = (x, a, b, soft) => ss(a - soft, a + soft, x) * (1 - ss(b - soft, b + soft, x));

/** Werte über die Hautoberfläche weichzeichnen (Nachbarn mitteln, Textur-Nähte zusammengefasst) */
function smoothOnSurface(g, arrs, iters) {
  const P = g.attributes.position.array, I = g.index ? g.index.array : null, n = P.length / 3;
  if (!I) return;
  const id = new Int32Array(n), map = new Map();
  let m = 0;
  for (let i = 0; i < n; i++) {
    const k = Math.round(P[i * 3] * 1e4) + "," + Math.round(P[i * 3 + 1] * 1e4) + "," + Math.round(P[i * 3 + 2] * 1e4);
    let j = map.get(k);
    if (j === undefined) { j = m++; map.set(k, j); }
    id[i] = j;
  }
  const deg = new Int32Array(m + 1);
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { deg[id[I[t + e]]]++; deg[id[I[t + ((e + 1) % 3)]]]++; }
  const off = new Int32Array(m + 1);
  for (let j = 0; j < m; j++) off[j + 1] = off[j] + deg[j];
  const nb = new Int32Array(off[m]), fill = off.slice(0, m);
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = id[I[t + e]], b = id[I[t + ((e + 1) % 3)]];
    nb[fill[a]++] = b; nb[fill[b]++] = a;
  }
  const ch = arrs.length * 4;
  let cur = new Float32Array(m * ch), nxt = new Float32Array(m * ch);
  const cnt = new Float32Array(m);
  for (let i = 0; i < n; i++) { const j = id[i]; cnt[j]++; for (let a = 0; a < arrs.length; a++) for (let c = 0; c < 4; c++) cur[j * ch + a * 4 + c] += arrs[a][i * 4 + c]; }
  for (let j = 0; j < m; j++) for (let c = 0; c < ch; c++) cur[j * ch + c] /= cnt[j];
  for (let it = 0; it < iters; it++) {
    for (let j = 0; j < m; j++) {
      const o = j * ch, d = off[j + 1] - off[j];
      for (let c = 0; c < ch; c++) {
        let sum = 0;
        for (let q = off[j]; q < off[j + 1]; q++) sum += cur[nb[q] * ch + c];
        nxt[o + c] = d ? 0.5 * cur[o + c] + (0.5 * sum) / d : cur[o + c];
      }
    }
    [cur, nxt] = [nxt, cur];
  }
  for (let i = 0; i < n; i++) { const j = id[i]; for (let a = 0; a < arrs.length; a++) for (let c = 0; c < 4; c++) arrs[a][i * 4 + c] = cur[j * ch + a * 4 + c]; }
}

/** Regionsgewichte für alle Netze einer Figur berechnen (einmal je Modell; Klone teilen die Geometrie) */
export function computeRegions(fig) {
  const rig = fig.rig;
  rig.reset();
  const R = rig.rest;
  const hipY = R.thighL.p.y, kneeY = R.calfL.p.y, ankleY = R.footL.p.y;
  const sh = R.armL.p, el = R.foreL.p;
  for (const mesh of fig.meshes) {
    const g = mesh.geometry;
    if (g.attributes.mA) continue;
    const P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
    const bones = mesh.skeleton.bones;
    const seg = bones.map((b) => {
      const n = b.name.replace(/_/g, " ");
      if (/Thigh/.test(n)) return "thigh";
      if (/Calf/.test(n)) return "calf";
      if (/Foot|Toe/.test(n)) return "foot";
      if (/Pelvis/.test(n)) return "pelvis";
      if (/Spine2/.test(n)) return "spine2";
      if (/Spine1/.test(n)) return "spine1";
      if (/Spine$/.test(n)) return "spine0";
      if (/Neck/.test(n)) return "neck";
      if (/Clavicle/.test(n)) return "clav";
      if (/UpperArm/.test(n)) return "upper";
      if (/Forearm/.test(n)) return "fore";
      if (/Hand|Finger/.test(n)) return "hand";
      return "head";
    });
    const n = P.count;
    const A = new Float32Array(n * 4), B = new Float32Array(n * 4), C = new Float32Array(n * 4);
    const v = new Vector3(), W = {};
    mesh.updateMatrixWorld(true);
    for (let i = 0; i < n; i++) {
      for (const k in W) W[k] = 0;
      for (let k = 0; k < 4; k++) { const s = seg[SI.getComponent(i, k)]; W[s] = (W[s] || 0) + SW.getComponent(i, k); }
      v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld);
      const ax = Math.abs(v.x), side = v.x >= 0 ? 1 : -1;
      const w = (k) => W[k] || 0;
      // vorn/hinten relativ zur Körperachse (Rumpf) bzw. zur Beinachse
      const legX = side * (0.1 + (hipY - v.y) * 0.03);
      const legZ = v.y > kneeY ? 0.005 : 0.012;
      const lr = Math.hypot(v.x - legX, v.z - legZ) || 1;
      const legFront = (v.z - legZ) / lr;
      const torsoFront = v.z / Math.max(0.05, Math.hypot(v.x * 0.6, v.z));
      // Arm: Achse Schulter → Ellbogen (A-Pose)
      const axU = new Vector3(side * (el.x - sh.x), el.y - sh.y, el.z - sh.z).normalize();
      const shS = new Vector3(side * Math.abs(sh.x), sh.y, sh.z);
      const rel = v.clone().sub(shS), along = rel.dot(axU), rad = rel.addScaledVector(axU, -along);
      const armFront = rad.z / (rad.length() || 1);
      const thigh = w("thigh"), calf = w("calf"), pel = w("pelvis"), sp0 = w("spine0"), sp1 = w("spine1"), sp2 = w("spine2");
      const upper = w("upper"), clav = w("clav"), fore = w("fore"), hand = w("hand"), neck = w("neck");
      const quads = thigh * ss(-0.25, 0.45, legFront) * band(v.y, kneeY + 0.03, hipY - 0.02, 0.07);
      const hams = thigh * ss(-0.1, -0.55, legFront) * band(v.y, kneeY + 0.04, hipY - 0.12, 0.07);
      const back = ss(0.05, -0.4, torsoFront), front = ss(-0.1, 0.45, torsoFront);
      const ell = (x0, y0, rx, ry) => 1 - ss(0.45, 1, ((ax - x0) / rx) ** 2 + ((v.y - y0) / ry) ** 2);
      const glutes = Math.min(1, thigh + pel + sp0 * 0.5) * back * ell(0.085, hipY - 0.03, 0.1, 0.13);
      const calves = calf * ss(0.05, -0.5, legFront) * band(v.y, ankleY + 0.09, kneeY - 0.02, 0.07);
      const trunkLow = Math.min(1, pel + sp0 + sp1 + sp2 * 0.3);
      const core = trunkLow * front * band(v.y, hipY + 0.03, 1.28, 0.07) * (1 - ss(0.1, 0.17, ax));
      // Rückenstrecker: zwei Stränge links und rechts der Wirbelsäule
      const lowback = Math.min(1, pel + sp0 + sp1 + sp2 * 0.5) * back * band(ax, 0.012, 0.085, 0.025) * band(v.y, hipY + 0.02, 1.28, 0.08);
      const upback = Math.min(1, sp1 + sp2 + clav + neck * 0.6) * back * band(v.y, 1.1, 1.56, 0.07) * (1 - upper * 0.8) * (1 - ss(0.14, 0.2, ax) * ss(1.38, 1.3, v.y));
      const chest = Math.min(1, sp2 + clav + upper * 0.3) * front * ell(0.095, 1.33, 0.125, 0.115);
      const dist = v.distanceTo(shS);
      const delts = Math.min(1, upper + clav * 0.6) * (1 - ss(0.09, 0.15, dist)) * ss(0.12, 0.17, ax);
      const biceps = upper * ss(-0.05, 0.5, armFront) * ss(0.09, 0.15, dist) * (1 - ss(0.25, 0.3, dist));
      const triceps = upper * ss(0.05, -0.5, armFront) * ss(0.09, 0.15, dist) * (1 - ss(0.26, 0.31, dist));
      const forearms = Math.min(1, fore + hand * 0.25);
      A.set([quads, hams, glutes, calves], i * 4);
      B.set([core, lowback, upback, chest], i * 4);
      C.set([delts, biceps, triceps, forearms], i * 4);
    }
    smoothOnSurface(g, [A, B, C], 10);
    g.setAttribute("mA", new BufferAttribute(A, 4));
    g.setAttribute("mB", new BufferAttribute(B, 4));
    g.setAttribute("mC", new BufferAttribute(C, 4));
  }
}

/** Materialien einer Figur um die Hervorhebung erweitern; liefert Steuerobjekt */
export function patchFigure(fig) {
  const U = {
    uMA: { value: new Vector4() }, uMB: { value: new Vector4() }, uMC: { value: new Vector4() },
    uMOn: { value: 0 }, uShoeHide: { value: 0 }, uMLo: { value: new Color(0xffb22e) }, uMHi: { value: new Color(0xff2d1f) },
    ...softUniforms(),                                   // elastische Haut (physics/softskin.js), anfangs aus
  };
  for (const m of Object.values(fig.mats)) {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec4 mA; attribute vec4 mB; attribute vec4 mC;\nuniform vec4 uMA; uniform vec4 uMB; uniform vec4 uMC;\nvarying float vMAct; varying float vMCov;\nattribute float aShoeY; varying float vShoeY;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShoeY = aShoeY;\nvec4 ra = mA * uMA, rb = mB * uMB, rc = mC * uMC;\nvMAct = max(max(max(ra.x, ra.y), max(ra.z, ra.w)), max(max(max(rb.x, rb.y), max(rb.z, rb.w)), max(max(rc.x, rc.y), max(rc.z, rc.w))));\nvMCov = min(1.0, dot(mA, vec4(1.0)) + dot(mB, vec4(1.0)) + dot(mC, vec4(1.0)));");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float uMOn; uniform vec3 uMLo; uniform vec3 uMHi;\nvarying float vMAct; varying float vMCov;\nuniform float uShoeHide; varying float vShoeY;")
        .replace("#include <clipping_planes_fragment>", "if (uShoeHide > 0.5 && vShoeY > 0.5) discard;\n#include <clipping_planes_fragment>")   // Fußhaut im deckenden Schuh (physics/shoes.js)
        .replace("#include <map_fragment>", "#include <map_fragment>\nfloat mAct = smoothstep(0.1, 0.95, vMAct) * uMOn;\nvec3 mCol = mix(uMLo, uMHi, smoothstep(0.4, 0.9, vMAct));\nfloat mLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));\ndiffuseColor.rgb = mix(diffuseColor.rgb, mCol * clamp(mLum * 2.4, 0.38, 1.1), mAct * 0.74);")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += mCol * mAct * 0.06;");
      softShader(sh, U);
    };
    m.customProgramCacheKey = () => "muskeln+haut";
    m.needsUpdate = true;
  }
  return {
    U,
    set(act, on) {
      const a = (id) => Math.max(0, Math.min(1, act[id] || 0));
      U.uMA.value.set(a("quads"), a("hams"), a("glutes"), a("calves"));
      U.uMB.value.set(a("core"), a("lowback"), a("upback"), a("chest"));
      U.uMC.value.set(a("delts"), a("biceps"), a("triceps"), a("forearms"));
      U.uMOn.value = on;
    },
  };
}

export { MUSCLES };
