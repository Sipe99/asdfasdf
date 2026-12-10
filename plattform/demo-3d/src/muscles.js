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

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const band = (x, a, b, soft) => ss(a - soft, a + soft, x) * (1 - ss(b - soft, b + soft, x));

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
      const quads = thigh * ss(-0.25, 0.45, legFront) * band(v.y, kneeY + 0.02, hipY - 0.03, 0.05);
      const hams = thigh * ss(-0.1, -0.55, legFront) * band(v.y, kneeY + 0.03, hipY - 0.13, 0.04);
      const glutes = Math.min(1, thigh + pel + sp0 * 0.5) * ss(0.05, -0.45, torsoFront) * band(v.y, hipY - 0.15, hipY + 0.13, 0.04) * ss(0.02, 0.07, ax);
      const calves = calf * ss(0.05, -0.5, legFront) * band(v.y, ankleY + 0.07, kneeY - 0.02, 0.04);
      const trunkLow = Math.min(1, pel + sp0 + sp1 + sp2 * 0.3);
      const core = trunkLow * ss(-0.35, 0.3, torsoFront) * band(v.y, hipY + 0.04, 1.3, 0.04);
      const lowback = Math.min(1, pel + sp0 + sp1) * ss(-0.2, -0.75, torsoFront) * band(v.y, hipY + 0.07, 1.2, 0.04) * (1 - ss(0.09, 0.15, ax));
      const upback = Math.min(1, sp1 + sp2 + clav + neck * 0.6) * ss(-0.05, -0.55, torsoFront) * band(v.y, 1.08, 1.56, 0.04) * (1 - upper * 0.8);
      const chest = Math.min(1, sp2 + clav + upper * 0.2) * ss(0.1, 0.65, torsoFront) * band(v.y, 1.2, 1.46, 0.03) * (1 - ss(0.17, 0.22, ax));
      const dist = v.distanceTo(shS);
      const delts = Math.min(1, upper + clav * 0.6) * (1 - ss(0.09, 0.15, dist)) * ss(0.12, 0.17, ax);
      const biceps = upper * ss(-0.05, 0.5, armFront) * ss(0.09, 0.15, dist) * (1 - ss(0.25, 0.3, dist));
      const triceps = upper * ss(0.05, -0.5, armFront) * ss(0.09, 0.15, dist) * (1 - ss(0.26, 0.31, dist));
      const forearms = Math.min(1, fore + hand * 0.25);
      A.set([quads, hams, glutes, calves], i * 4);
      B.set([core, lowback, upback, chest], i * 4);
      C.set([delts, biceps, triceps, forearms], i * 4);
    }
    g.setAttribute("mA", new BufferAttribute(A, 4));
    g.setAttribute("mB", new BufferAttribute(B, 4));
    g.setAttribute("mC", new BufferAttribute(C, 4));
  }
}

/** Materialien einer Figur um die Hervorhebung erweitern; liefert Steuerobjekt */
export function patchFigure(fig) {
  const U = {
    uMA: { value: new Vector4() }, uMB: { value: new Vector4() }, uMC: { value: new Vector4() },
    uMOn: { value: 0 }, uMLo: { value: new Color(0xffb22e) }, uMHi: { value: new Color(0xff2d1f) },
  };
  for (const m of Object.values(fig.mats)) {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec4 mA; attribute vec4 mB; attribute vec4 mC;\nuniform vec4 uMA; uniform vec4 uMB; uniform vec4 uMC;\nvarying float vMAct; varying float vMCov;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvec4 ra = mA * uMA, rb = mB * uMB, rc = mC * uMC;\nvMAct = max(max(max(ra.x, ra.y), max(ra.z, ra.w)), max(max(max(rb.x, rb.y), max(rb.z, rb.w)), max(max(rc.x, rc.y), max(rc.z, rc.w))));\nvMCov = min(1.0, dot(mA, vec4(1.0)) + dot(mB, vec4(1.0)) + dot(mC, vec4(1.0)));");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float uMOn; uniform vec3 uMLo; uniform vec3 uMHi;\nvarying float vMAct; varying float vMCov;")
        .replace("#include <map_fragment>", "#include <map_fragment>\nfloat mAct = smoothstep(0.06, 0.9, vMAct) * uMOn;\nvec3 mCol = mix(uMLo, uMHi, smoothstep(0.35, 0.85, vMAct));\ndiffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 0.55, mCol, 0.85), mAct * 0.82);")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += mCol * mAct * 0.18;");
    };
    m.customProgramCacheKey = () => "muskeln";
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
