/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · physics/colliders.js – feste Körper für die Physik
   Langhantel (Griffstange, Hülsen, Scheiben), Kurzhanteln (Griff, Köpfe) und
   Boden als einfache Formen mit Abstandsfunktion. Jede Form kennt ihre Lage im
   letzten und im aktuellen Bild; dazwischen wird für die Teilschritte und die
   Bahnprüfung (kontinuierliche Kollisionsprüfung) linear interpoliert.
   ───────────────────────────────────────────────────────────────────────────── */
import { Vector3 } from "three";
import { BAR } from "../equipment.js";

const _v = new Vector3(), _w = new Vector3();

/** Strecke (Kapsel: runde Enden, Zylinder: flache Enden) im Körper-Rahmen eines Geräts */
class Segment {
  constructor(name, kind, a, b, r, opts = {}) {
    this.name = name; this.kind = kind;
    this.la = a; this.lb = b; this.r = r;                 // lokale Endpunkte (Vector3) und Radius
    this.skin = opts.skin !== false;                       // drückt die Haut ein
    this.cloth = opts.cloth !== false;                     // schiebt Kleidung
    this.p0 = new Float64Array(6); this.p1 = new Float64Array(6); this.c = new Float64Array(6);   // a,b vorher/jetzt/interpoliert
    this.on = true;
    this.box = new Float64Array(6);
  }
  /** Weltlage aus dem Objekt übernehmen (obj: three.js-Gruppe des Geräts) */
  sync(obj, first) {
    if (!first) this.p0.set(this.p1);
    _v.copy(this.la).applyMatrix4(obj.matrixWorld); _w.copy(this.lb).applyMatrix4(obj.matrixWorld);
    const p = this.p1;
    p[0] = _v.x; p[1] = _v.y; p[2] = _v.z; p[3] = _w.x; p[4] = _w.y; p[5] = _w.z;
    if (first) this.p0.set(p);
    this.c.set(p);
    const r = this.r + 0.02, B = this.box;
    for (let k = 0; k < 3; k++) { B[k] = Math.min(p[k], p[k + 3], this.p0[k], this.p0[k + 3]) - r; B[k + 3] = Math.max(p[k], p[k + 3], this.p0[k], this.p0[k + 3]) + r; }
  }
  /** Lage im Teilschritt tau ∈ [0, 1] */
  at(tau) { const c = this.c, a = this.p0, b = this.p1; for (let k = 0; k < 6; k++) c[k] = a[k] + (b[k] - a[k]) * tau; }
  /** Vorprüfung: Punkt im Umkreis r um die Form (Lage im letzten oder im aktuellen Bild)? */
  near(x, y, z, r) {
    const B = this.box;
    if (!(x > B[0] - r && x < B[3] + r && y > B[1] - r && y < B[4] + r && z > B[2] - r && z < B[5] + r)) return false;
    return this.sdf(x, y, z, 0, this.p1) < r || this.sdf(x, y, z, 0, this.p0) < r;
  }
  /** Abstand zur Oberfläche (negativ = innen) bei Lage c (oder einer anderen Lage); extra vergrößert den Radius (z. B. Stoffdicke) */
  sdf(x, y, z, extra = 0, c = this.c) {
    const dx = c[3] - c[0], dy = c[4] - c[1], dz = c[5] - c[2], L2 = dx * dx + dy * dy + dz * dz;
    let t = ((x - c[0]) * dx + (y - c[1]) * dy + (z - c[2]) * dz) / L2;
    const R = this.r + extra;
    if (this.kind === "capsule") {
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      return Math.hypot(x - c[0] - dx * t, y - c[1] - dy * t, z - c[2] - dz * t) - R;
    }
    // Zylinder mit flachen Enden
    const L = Math.sqrt(L2), tc = t < 0 ? 0 : t > 1 ? 1 : t;
    const rad = Math.hypot(x - c[0] - dx * tc, y - c[1] - dy * tc, z - c[2] - dz * tc);
    const ax = Math.abs(t - 0.5) * L - 0.5 * L;          // Abstand über die Endfläche hinaus
    const dr = Math.hypot(x - c[0] - dx * t, y - c[1] - dy * t, z - c[2] - dz * t) - R;
    if (ax <= 0 && dr <= 0) return Math.max(ax, dr);
    if (ax <= 0) return rad - R;
    if (dr <= 0) return ax;
    return Math.hypot(ax, dr);
  }
  /**
   * Haut-Punkt p (Normale n) liegt in der Form: um welche Strecke t ≥ 0 entlang −n schieben, bis er außen ist?
   * (Die Haut weicht immer nach innen aus – das Gerät dringt nie „von hinten“ durch.) 0 = kein Kontakt.
   */
  pushIn(px, py, pz, nx, ny, nz, extra = 0) {
    if (this.sdf(px, py, pz, extra) >= 0) return 0;
    let lo = 0, hi = 2 * (this.r + extra) + 0.02;
    for (let i = 0; i < 14; i++) { const m = 0.5 * (lo + hi); if (this.sdf(px - nx * m, py - ny * m, pz - nz * m, extra) < 0) lo = m; else hi = m; }
    return hi;
  }
  /** Punkt aus der Form schieben (kürzester Weg); liefert Normale in out[0..2] und Tiefe; 0 = außen */
  pushOut(x, y, z, extra, out) {
    const d = this.sdf(x, y, z, extra);
    if (d >= 0) return 0;
    const e = 1e-4;
    let gx = this.sdf(x + e, y, z, extra) - this.sdf(x - e, y, z, extra);
    let gy = this.sdf(x, y + e, z, extra) - this.sdf(x, y - e, z, extra);
    let gz = this.sdf(x, y, z + e, extra) - this.sdf(x, y, z - e, extra);
    const l = Math.hypot(gx, gy, gz) || 1;
    out[0] = gx / l; out[1] = gy / l; out[2] = gz / l;
    return -d;
  }
  /** Geschwindigkeit der Form am Punkt (für Reibung), Weltlage-Änderung je Bild */
  moved(out) { for (let k = 0; k < 3; k++) out[k] = 0.5 * (this.p1[k] - this.p0[k] + this.p1[k + 3] - this.p0[k + 3]); }
}

/** Boden (Ebene y = 0) */
class Floor {
  constructor() { this.name = "Boden"; this.kind = "plane"; this.skin = true; this.cloth = true; this.on = true; }
  sync() {}
  at() {}
  near(x, y, z, r) { return y < 0.4 * r; }                // Boden steht still: nur Punkte knapp darüber
  sdf(x, y) { return y; }
  pushIn(px, py, pz, nx, ny, nz, extra = 0) {
    const d = py - extra;
    if (d >= 0) return 0;
    return ny < -0.2 ? d / ny : 0;                       // nur Hautstellen, die zum Boden zeigen
  }
  pushOut(x, y, z, extra, out) { const d = y - extra; if (d >= 0) return 0; out[0] = 0; out[1] = 1; out[2] = 0; return -d; }
  moved(out) { out[0] = out[1] = out[2] = 0; }
}

/** Formen eines Darstellers aus seinen Geräten; update() je Bild nach der Pose */
export class ActorColliders {
  constructor(actor) {
    this.actor = actor;
    this.list = [];
    this.floor = new Floor();
    this.built = null;
  }
  _build() {
    const a = this.actor, L = [];
    if (a.eq.barbell) {
      const h = BAR.inner / 2;
      const o = a.eq.barbell;
      L.push(Object.assign(new Segment("Langhantel", "capsule", new Vector3(-h, 0, 0), new Vector3(h, 0, 0), BAR.gripR), { obj: o, part: "Stange", eq: "barbell" }));
      for (const sx of [-1, 1]) {
        L.push(Object.assign(new Segment("Langhantel", "cylinder", new Vector3(sx * (h + 0.0), 0, 0), new Vector3(sx * (h + 0.03), 0, 0), 0.03), { obj: o, part: "Verschluss", eq: "barbell" }));
        L.push(Object.assign(new Segment("Langhantel", "cylinder", new Vector3(sx * (h + 0.035), 0, 0), new Vector3(sx * (h + 0.035 + 0.13), 0, 0), BAR.plateR), { obj: o, part: "Scheibe", eq: "barbell", skin: true }));
        L.push(Object.assign(new Segment("Langhantel", "capsule", new Vector3(sx * (h + 0.03), 0, 0), new Vector3(sx * BAR.length / 2, 0, 0), BAR.sleeveR), { obj: o, part: "Hülse", eq: "barbell" }));
      }
    }
    if (a.eq.dumbbells) a.eq.dumbbells.forEach((o, i) => {
      L.push(Object.assign(new Segment("Kurzhantel", "capsule", new Vector3(-0.065, 0, 0), new Vector3(0.065, 0, 0), 0.016), { obj: o, part: "Griff", eq: "dumbbells", idx: i }));
      for (const sx of [-1, 1]) L.push(Object.assign(new Segment("Kurzhantel", "cylinder", new Vector3(sx * 0.065, 0, 0), new Vector3(sx * 0.14, 0, 0), 0.064), { obj: o, part: "Kopf", eq: "dumbbells", idx: i }));
    });
    this.segs = L;
    this.built = (a.eq.barbell ? "b" : "") + (a.eq.dumbbells ? "d" : "");
  }
  /** Lage aller Formen aus dem aktuellen Bild übernehmen; first = Neustart (kein Vorher) */
  update(first = false) {
    const a = this.actor, key = (a.eq.barbell ? "b" : "") + (a.eq.dumbbells ? "d" : "");
    if (key !== this.built) { this._build(); first = true; }
    const out = [];
    for (const s of this.segs) {
      if (!s.obj.visible && !a.need.includes(s.eq)) continue;
      if (!a.need.includes(s.eq)) continue;
      s.obj.updateMatrixWorld(true);
      s.sync(s.obj, first);
      out.push(s);
    }
    out.push(this.floor);
    this.list = out;
    return out;
  }
}
