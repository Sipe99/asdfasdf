/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · rig.js – das Skelett der Figur
   Vollständiges Menschen-Rig (3ds-Max-Biped, 80 Knochen): Becken, drei Wirbel-
   säulenabschnitte, Hals, Kopf, Schlüsselbeine, Ober-/Unterarme, Hände mit je
   15 Fingergliedern, Ober-/Unterschenkel, Füße, Zehen, Augen, Lider, Kiefer.
   Gesteuert wird anatomisch: „diese Achse des Knochens soll dorthin zeigen“
   (orient) – unabhängig davon, wie die Knochenachsen im Modell liegen.
   ───────────────────────────────────────────────────────────────────────────── */
import { Vector3, Quaternion, Matrix4 } from "three";

const N = (s) => "Bip01 " + s;
export const SIDES = ["L", "R"];
export const FINGERS = ["0", "1", "2", "3", "4"];          // 0 = Daumen, 1 = Zeigefinger … 4 = kleiner Finger

// Körpersegmente: Massenanteil und Lage des Schwerpunkts (Winter, Biomechanics and Motor Control of Human Movement, 4. Aufl., Tab. 4.1)
const SEG = [
  // [Name, von, bis, Masse, Anteil ab „von“]
  ["Rumpf", "hipMid", "neck", 0.497, 0.5],
  ["Kopf", "head", "headTop", 0.081, 0.45],
  ["OberarmL", "armL", "foreL", 0.028, 0.436], ["OberarmR", "armR", "foreR", 0.028, 0.436],
  ["UnterarmL", "foreL", "handL", 0.016, 0.43], ["UnterarmR", "foreR", "handR", 0.016, 0.43],
  ["HandL", "handL", "f2L", 0.006, 0.506], ["HandR", "handR", "f2R", 0.006, 0.506],
  ["OberschenkelL", "thighL", "calfL", 0.1, 0.433], ["OberschenkelR", "thighR", "calfR", 0.1, 0.433],
  ["UnterschenkelL", "calfL", "footL", 0.0465, 0.433], ["UnterschenkelR", "calfR", "footR", 0.0465, 0.433],
  ["FußL", "footL", "toeL", 0.0145, 0.5], ["FußR", "footR", "toeR", 0.0145, 0.5],
];

const _m = new Matrix4(), _q = new Quaternion(), _q2 = new Quaternion(), _v = new Vector3(), _s = new Vector3();

export class Rig {
  constructor(root) {
    this.root = root;
    const byName = {};
    // GLTFLoader ersetzt Leerzeichen in Knotennamen durch „_“ – beide Schreibweisen zulassen
    root.traverse((o) => { if (o.isBone || /^Bip01/.test(o.name)) byName[o.name.replace(/_/g, " ")] = o; });
    const need = (n) => { const b = byName[n]; if (!b) throw new Error("Knochen fehlt: " + n); return b; };
    this.b = {
      root: need("Bip01"), pelvis: need(N("Pelvis")), spine0: need(N("Spine")), spine1: need(N("Spine1")), spine2: need(N("Spine2")),
      neck: need(N("Neck")), head: need(N("Head")), jaw: byName[N("MJaw")] || null,
    };
    for (const s of SIDES) {
      const p = (n) => need(N(s + " " + n));
      Object.assign(this.b, {
        ["clav" + s]: p("Clavicle"), ["arm" + s]: p("UpperArm"), ["fore" + s]: p("Forearm"), ["hand" + s]: p("Hand"),
        ["thigh" + s]: p("Thigh"), ["calf" + s]: p("Calf"), ["foot" + s]: p("Foot"), ["toe" + s]: p("Toe0"),
        ["eye" + s]: byName[N(s + "Eye")] || null, ["lidTop" + s]: byName[N(s + "EyeBlinkTop")] || null, ["lidBot" + s]: byName[N(s + "EyeBlinkBottom")] || null,
      });
      for (const f of FINGERS) {
        this.b["f" + f + s] = p("Finger" + f);
        this.b["f" + f + "1" + s] = p("Finger" + f + "1");
        this.b["f" + f + "2" + s] = p("Finger" + f + "2");
      }
    }
    // Biped-Eigenheit: Oberschenkel hängen an „Spine“, Schlüsselbeine am „Neck“. Für eine anatomische Steuerung
    // werden sie ans Becken bzw. an den Brustkorb gehängt (Weltlage bleibt gleich, die Hautbindung ändert sich nicht).
    root.updateMatrixWorld(true);
    for (const s of SIDES) { this.b.pelvis.attach(this.b["thigh" + s]); this.b.spine2.attach(this.b["clav" + s]); }
    root.updateMatrixWorld(true);
    this.order = this._order();
    this._rest();
  }

  // Reihenfolge: Eltern vor Kindern
  _order() {
    const out = [], seen = new Set();
    const walk = (o) => { if (o.isBone || /^Bip01/.test(o.name)) { if (!seen.has(o)) { seen.add(o); out.push(o); } } o.children.forEach(walk); };
    walk(this.b.root);
    return out;
  }

  pos(name, out = new Vector3()) { return out.setFromMatrixPosition(this.b[name].matrixWorld); }

  _rest() {
    const b = this.b, R = (this.rest = {});
    const P = (n) => new Vector3().setFromMatrixPosition(b[n].matrixWorld);
    for (const [k, bone] of Object.entries(b)) {
      if (!bone) continue;
      bone.matrixWorld.decompose(_v, _q, _s);
      R[k] = { q: _q.clone(), p: _v.clone(), lq: bone.quaternion.clone(), lp: bone.position.clone() };
    }
    this.restLocal = new Map(this.order.map((o) => [o, { q: o.quaternion.clone(), p: o.position.clone() }]));
    const up = new Vector3(0, 1, 0), fwd = new Vector3(0, 0, 1);
    const dir = (a, c) => P(c).sub(P(a)).normalize();
    // Achsen je Knochen in der Ruhelage: a = Längsachse, b = zweite Bezugsachse
    const F = (this.frames = {});
    const set = (k, a, bb) => { F[k] = this._basis(a, bb); };
    set("pelvis", up, fwd);
    set("spine0", dir("spine0", "spine1"), fwd);
    set("spine1", dir("spine1", "spine2"), fwd);
    set("spine2", dir("spine2", "neck"), fwd);
    set("neck", dir("neck", "head"), fwd);
    set("head", up, fwd);
    for (const s of SIDES) {
      set("clav" + s, dir("clav" + s, "arm" + s), up);
      set("arm" + s, dir("arm" + s, "fore" + s), fwd);
      // Handflächen-Normale (zeigt aus der Handfläche heraus): links nach innen (−x), rechts nach innen (+x)
      const hdir = dir("hand" + s, "f2" + s);
      const across = P("f1" + s).sub(P("f4" + s));
      const palm = new Vector3().crossVectors(hdir, across).normalize().multiplyScalar(s === "L" ? 1 : -1);
      if ((s === "L" && palm.x > 0) || (s === "R" && palm.x < 0)) palm.negate();
      this.rest["palm" + s] = palm.clone();
      set("fore" + s, dir("fore" + s, "hand" + s), palm);
      set("hand" + s, hdir, palm);
      set("thigh" + s, dir("thigh" + s, "calf" + s), fwd);
      set("calf" + s, dir("calf" + s, "foot" + s), fwd);
      set("foot" + s, dir("foot" + s, "toe" + s), up);
      const tf = dir("foot" + s, "toe" + s); tf.y = 0; tf.normalize();
      set("toe" + s, tf, up);
      // Fingerglieder: Beugeachse je Finger (Drehung um +Achse bewegt den Finger zur Handfläche)
      for (const f of FINGERS) {
        const a = dir("f" + f + s, "f" + f + "1" + s);
        const flex = new Vector3().crossVectors(a, palm).normalize();
        this.rest["flex" + f + s] = flex;
        this.rest["fdir" + f + s] = a;
      }
    }
    // Maße für IK und Kontakt
    this.len = {};
    for (const s of SIDES) {
      this.len["thigh" + s] = P("thigh" + s).distanceTo(P("calf" + s));
      this.len["calf" + s] = P("calf" + s).distanceTo(P("foot" + s));
      this.len["arm" + s] = P("arm" + s).distanceTo(P("fore" + s));
      this.len["fore" + s] = P("fore" + s).distanceTo(P("hand" + s));
    }
    this.height = 0;
  }

  _basis(a, b) {
    const A = a.clone().normalize();
    const B = b.clone().sub(A.clone().multiplyScalar(b.dot(A))).normalize();
    const C = new Vector3().crossVectors(A, B);
    return new Matrix4().makeBasis(A, B, C);
  }

  /** Alles zurück in die Ruhelage (A-Pose) */
  reset() {
    for (const [o, r] of this.restLocal) { o.quaternion.copy(r.q); o.position.copy(r.p); }
    this.root.updateMatrixWorld(true);
  }

  // Weltlage eines Knochens setzen (Eltern müssen aktuell sein)
  setWorld(name, q) {
    const bone = this.b[name];
    bone.parent.matrixWorld.decompose(_v, _q2, _s);
    bone.quaternion.copy(_q2.invert().multiply(q));
    bone.updateMatrix();
    bone.matrixWorld.multiplyMatrices(bone.parent.matrixWorld, bone.matrix);
    // Kinder mitziehen, damit ihre Gelenkpositionen stimmen
    for (const c of bone.children) c.updateMatrixWorld(true);
  }

  /** Drehung (Welt) relativ zur Ruhelage: Weltlage = d · Ruhelage */
  setDelta(name, d) { this.setWorld(name, _q.copy(d).multiply(this.rest[name].q)); }

  /** Knochen so drehen, dass seine Längsachse nach a und seine Bezugsachse nach b zeigt (Welt). Gibt die Delta-Drehung zurück. */
  orient(name, a, b, outDelta = new Quaternion()) {
    const M0 = this.frames[name], M1 = this._basis(a, b);
    _m.copy(M1).multiply(_m.clone().copy(M0).transpose());
    outDelta.setFromRotationMatrix(_m);
    this.setDelta(name, outDelta);
    return outDelta;
  }

  /** Becken/Wurzel verschieben (Weltposition des Beckens) */
  setPelvisPos(p) {
    const r = this.b.root;
    r.position.copy(this.rest.root.lp).add(_v.copy(p).sub(this.rest.pelvis.p));
    r.updateMatrixWorld(true);
  }

  /** Körperschwerpunkt (Welt) und Einzelsegmente; extra: zusätzliche Massen [{p:Vector3, m:Anteil}] */
  com(extra = []) {
    const g = (n) => this.pos(n, new Vector3());
    const pts = {
      hipMid: g("thighL").add(g("thighR")).multiplyScalar(0.5), neck: g("neck"), head: g("head"),
      headTop: g("head").add(new Vector3(0, 0.2, 0).applyQuaternion(this.b.head.getWorldQuaternion(new Quaternion()).multiply(this.rest.head.q.clone().invert()))),
    };
    for (const s of SIDES) for (const k of ["arm", "fore", "hand", "thigh", "calf", "foot", "toe"]) pts[k + s] = g(k + s);
    for (const s of SIDES) pts["f2" + s] = g("f2" + s);
    const c = new Vector3(); let m = 0;
    for (const [, a, b, mass, r] of SEG) { c.addScaledVector(pts[a].clone().lerp(pts[b], r), mass); m += mass; }
    for (const e of extra) { c.addScaledVector(e.p, e.m); m += e.m; }
    return c.multiplyScalar(1 / m);
  }
}
