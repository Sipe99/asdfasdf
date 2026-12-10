/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · camera.js – Kamera
   360°-Drehen, Zoomen, Verschieben (Maus, Touch, Tastatur), feste Ansichten
   (vorn, seitlich, hinten, schräg) mit weicher Fahrt, automatische Bildausschnitt-
   Berechnung: der gesamte Bewegungsraum der Übung passt immer ins Bild –
   abhängig von Blickrichtung und Seitenverhältnis (Hoch-/Querformat).
   ───────────────────────────────────────────────────────────────────────────── */
import { PerspectiveCamera, Vector3, Box3 } from "three";
import { OrbitControls } from "three-addons";
import { mj } from "./pose.js";

const DEG = Math.PI / 180;
export const VIEWS = {
  schraeg: { label: "Schräg", az: null, el: 8 },
  vorn: { label: "Vorne", az: 0, el: 4 },
  seite: { label: "Seite", az: -90, el: 4 },
  hinten: { label: "Hinten", az: 180, el: 6 },
};

export class CameraRig {
  constructor(dom) {
    this.cam = new PerspectiveCamera(30, 1, 0.05, 60);
    const c = (this.ctl = new OrbitControls(this.cam, dom));
    Object.assign(c, {
      enableDamping: true, dampingFactor: 0.085, rotateSpeed: 0.7, zoomSpeed: 0.85, panSpeed: 0.7,
      minDistance: 0.8, maxDistance: 16, minPolarAngle: 0.1, maxPolarAngle: Math.PI / 2 - 0.01, screenSpacePanning: true,
      zoomToCursor: true,                             // Zoom zur Mausposition: Nahaufnahmen von Füßen oder Händen
    });
    this.box = new Box3(new Vector3(-0.5, 0, -0.5), new Vector3(0.5, 1.8, 0.5));   // Körper über den ganzen Ablauf
    this.boxEq = null;                                                              // Geräte (optional)
    this.aspect = 1;
    this.view = { az: 35, el: 8 };
    this.anim = null;
    this.userMoved = false;
    this._last = new Vector3(Infinity);
    c.addEventListener("start", () => { this.anim = null; this.userMoved = true; });
  }

  setAspect(a) { this.aspect = a; this.cam.aspect = a; this.cam.updateProjectionMatrix(); }

  /** Abstand, bei dem die Box aus dieser Richtung vollständig ins Bild passt (mit Rand).
      boxEq (Geräte, z. B. Langhantel) zählt nur seitlich: liegt ein Hantelende näher zur Kamera als der
      Körper, rückt die Kamera dafür nicht zurück (das Ende darf dann aus dem Bild ragen). */
  fitDistance(az, el, target, margin = 1.12) {
    const dir = new Vector3(Math.sin(az * DEG) * Math.cos(el * DEG), Math.sin(el * DEG), Math.cos(az * DEG) * Math.cos(el * DEG));
    const f = dir.clone().negate();
    const r = new Vector3().crossVectors(f, new Vector3(0, 1, 0)).normalize();
    const u = new Vector3().crossVectors(r, f);
    const tv = Math.tan((this.cam.fov * DEG) / 2) / margin, th = tv * this.aspect;
    let d = 0, zMax = -Infinity;
    const c = new Vector3();
    const corners = (b, fn) => {
      for (let i = 0; i < 8; i++) {
        c.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).sub(target);
        fn(c.dot(r), c.dot(u), c.dot(dir));
      }
    };
    corners(this.box, (x, y, z) => { zMax = Math.max(zMax, z); d = Math.max(d, z + Math.abs(x) / th, z + Math.abs(y) / tv); });
    if (this.boxEq) corners(this.boxEq, (x, y, z) => { z = Math.min(z, zMax); d = Math.max(d, z + Math.abs(x) / th, z + Math.abs(y) / tv); });
    return d;
  }

  target() { return this.box.getCenter(new Vector3()); }

  /** Ansicht anfahren (az/el in Grad, az 0 = von vorn); instant ohne Fahrt */
  goTo(az, el, instant = false) {
    this.view = { az, el };
    this.userMoved = false;
    // Restschwung der Maus-/Fingerbewegung verwerfen
    const c = this.ctl;
    if (c._sphericalDelta) c._sphericalDelta.set(0, 0, 0);
    if (c._panOffset) c._panOffset.set(0, 0, 0);
    if (c._scale) c._scale = 1;
    const tgt = this.target();
    const dist = this.fitDistance(az, el, tgt);
    const to = { az, el, dist, tgt };
    if (instant) { this.anim = null; this._apply(to); return; }
    const cur = this._current();
    let daz = az - cur.az;
    while (daz > 180) daz -= 360;
    while (daz < -180) daz += 360;
    this.anim = { from: cur, to: { ...to, az: cur.az + daz }, el: 0, dur: 0.9 };
  }

  /** Nach Größenänderung oder neuer Übung: Ausschnitt neu berechnen (nur wenn nicht selbst verstellt) */
  refit(instant = true) {
    if (this.userMoved) return;
    this.goTo(this.view.az, this.view.el, instant);
  }

  _current() {
    const t = this.ctl.target, p = this.cam.position.clone().sub(t);
    const dist = p.length();
    return { az: Math.atan2(p.x, p.z) / DEG, el: Math.asin(Math.max(-1, Math.min(1, p.y / dist))) / DEG, dist, tgt: t.clone() };
  }

  _apply(s) {
    const a = s.az * DEG, e = s.el * DEG;
    this.ctl.target.copy(s.tgt);
    this.cam.position.set(s.tgt.x + Math.sin(a) * Math.cos(e) * s.dist, s.tgt.y + Math.sin(e) * s.dist, s.tgt.z + Math.cos(a) * Math.cos(e) * s.dist);
    this.cam.lookAt(s.tgt);
    this.ctl.update();
  }

  /** Pro Bild aufrufen; true, wenn sich die Kamera bewegt hat */
  update(dt) {
    if (this.anim) {
      const A = this.anim;
      A.el += dt;
      const k = mj(A.el / A.dur);
      this._apply({
        az: A.from.az + (A.to.az - A.from.az) * k, el: A.from.el + (A.to.el - A.from.el) * k,
        dist: A.from.dist + (A.to.dist - A.from.dist) * k, tgt: A.from.tgt.clone().lerp(A.to.tgt, k),
      });
      if (A.el >= A.dur) this.anim = null;
    } else this.ctl.update();
    const p = this.cam.position;
    const moved = p.distanceToSquared(this._last) > 1e-10 || !!this.anim;
    this._last.copy(p);
    return moved;
  }
}
