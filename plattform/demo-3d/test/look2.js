// Ergänzung der Prüfansicht: Übung laden und Zeitpunkte darstellen
import { Poser } from "../src/pose.js";
const L = window.__look;
const P = new Poser(L.fig);
const mods = {};
L.P = P;
L.pose = async (ex, t, faultId, T = 0) => {
  const m = mods[ex] || (mods[ex] = await import(`../src/exercises/${ex}.js`));
  const fault = faultId ? m.faults.find((f) => f.id === faultId) : null;
  const r = m.pose(P, t, T || t, fault);
  L.stage.setBlobs(r.contacts || []);
  L.last = r;
  return { s: r.s, lean: r.lean, legOk: P.out.legOk, armOk: P.out.armOk, twist: P.out.twist };
};
L.ready2 = true;
import { makeBarbell, makeDumbbell, placeAlong } from "../src/equipment.js";
const eq = {};
const _pose = L.pose;
L.pose = async (ex, t, faultId, T) => {
  const r = await _pose(ex, t, faultId, T);
  const e = L.last.equip || {};
  for (const o of Object.values(eq).flat()) o.visible = false;
  if (e.barbell) { eq.barbell = eq.barbell || L.stage.scene.add(makeBarbell()).children.at(-1); eq.barbell.visible = true; placeAlong(eq.barbell, e.barbell.pos, e.barbell.axis); }
  if (e.dumbbells) {
    eq.db = eq.db || [0, 1].map(() => L.stage.scene.add(makeDumbbell()).children.at(-1));
    e.dumbbells.forEach((d, i) => { eq.db[i].visible = true; placeAlong(eq.db[i], d.pos, d.axis, d.up); });
  }
  return r;
};
// Durchdringungsprüfung: kleinster Abstand der Hautpunkte (ohne Hände) zur Stangenachse bzw. zum Boden
import { Vector3 } from "three";
L.skinPoints = (excludeHands = true) => {
  const pts = [], v = new Vector3();
  for (const m of L.fig.meshes) {
    const g = m.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
    const bones = m.skeleton.bones;
    const handIdx = new Set(bones.map((b, i) => (/Hand|Finger/.test(b.name) ? i : -1)).filter((i) => i >= 0));
    m.skeleton.update();
    for (let i = 0; i < P.count; i += 1) {
      if (excludeHands) { let w = 0; for (let k = 0; k < 4; k++) if (handIdx.has(SI.getComponent(i, k))) w += SW.getComponent(i, k); if (w > 0.3) continue; }
      m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); pts.push(v.x, v.y, v.z);
    }
  }
  return pts;
};
L.barGap = () => {
  const e = L.last.equip && L.last.equip.barbell; if (!e) return null;
  const p = L.skinPoints(); let min = 9, at = null;
  for (let i = 0; i < p.length; i += 3) { if (Math.abs(p[i]) > 0.65) continue; const d = Math.hypot(p[i + 1] - e.pos.y, p[i + 2] - e.pos.z) - 0.014; if (d < min) { min = d; at = [p[i], p[i + 1], p[i + 2]].map((x) => +x.toFixed(3)); } }
  return { min: +min.toFixed(4), at };
};
L.floorGap = () => { const p = L.skinPoints(false); let min = 9; for (let i = 1; i < p.length; i += 3) min = Math.min(min, p[i]); return +min.toFixed(4); };
