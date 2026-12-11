/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · pose.js – aus einer Pose-Beschreibung die Knochenstellung
   Eine Übung beschreibt je Zeitpunkt, was der Körper tun soll (Becken, Rumpf-
   neigung, Fußaufsatz, Handziel, Griff …). Dieses Modul setzt das anatomisch
   um: Wirbelsäule verteilt die Beugung, Beine und Arme per Zwei-Knochen-IK mit
   Kniezielrichtung bzw. Ellbogenrichtung, Füße rollen über Ballen oder Ferse ab,
   Zehen bleiben flach am Boden, Unterarm-Drehung wird zwischen Unterarm und Hand
   aufgeteilt, Finger greifen (an Stange und Hantel mit Hautkontakt, siehe hand.js).
   Kein Gleiten der Füße: Fußpunkte sind Vorgaben.
   ───────────────────────────────────────────────────────────────────────────── */
import { Vector3, Quaternion, Matrix4 } from "three";
import { SIDES, FINGERS } from "./rig.js";
import { Hand, Surface, mixAngles } from "./hand.js";

export const DEG = Math.PI / 180;
export const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const AX = { X: V(1, 0, 0), Y: V(0, 1, 0), Z: V(0, 0, 1) };
export const qa = (axis, deg) => new Quaternion().setFromAxisAngle(axis, deg * DEG);
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
/** Minimal-Ruck-Verlauf 0→1 (Flash & Hogan 1985): glatte Geschwindigkeit und Beschleunigung an beiden Enden */
// Ergebnis auf [0, 1] begrenzt: kurz vor 1 liefert die Formel durch Rundung sonst 1 + 2e-16 (→ (1 − x)^a = NaN)
export const mj = (t) => { t = clamp(t, 0, 1); return Math.min(1, t * t * t * (t * (t * 6 - 15) + 10)); };
/** Übergang zwischen zwei Zeitpunkten */
export const ramp = (t, a, b) => mj((t - a) / (b - a));
export const sideSign = (s) => (s === "L" ? 1 : -1);

const _q = new Quaternion(), _q2 = new Quaternion(), _v = new Vector3(), _v2 = new Vector3(), _m = new Matrix4();

/** Zwei-Knochen-IK: Mittelgelenk so, dass es Richtung pole zeigt. Liefert Kniepunkt und Achsen. */
export function twoBone(root, target, L1, L2, pole) {
  const u = target.clone().sub(root);
  const reach = u.length();
  u.multiplyScalar(1 / Math.max(reach, 1e-6));
  const d = clamp(reach, Math.abs(L1 - L2) + 1e-4, (L1 + L2) * 0.99985);
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const p = pole.clone().addScaledVector(u, -pole.dot(u));
  if (p.lengthSq() < 1e-9) p.set(0, 0, 1).addScaledVector(u, -u.z);
  p.normalize();
  const mid = root.clone().addScaledVector(u, a).addScaledVector(p, h);
  const end = root.clone().addScaledVector(u, d);
  return { mid, end, u, p, a, h, d, reach, ok: reach <= (L1 + L2) * 0.9999 };
}

/** Drehung, die den Rahmen (a0,b0) auf (a,b) abbildet */
export function frameRot(a0, b0, a, b, out = new Quaternion()) {
  const basis = (A, B) => {
    const x = A.clone().normalize(), y = B.clone().addScaledVector(x, -B.dot(x)).normalize(), z = new Vector3().crossVectors(x, y);
    return new Matrix4().makeBasis(x, y, z);
  };
  const M0 = basis(a0, b0), M1 = basis(a, b);
  return out.setFromRotationMatrix(M1.multiply(M0.transpose()));
}

// Griffarten. Feste Haltungen: Beugung je Fingerglied [Grund-, Mittel-, Endglied] in Grad (Zeige- … kleiner Finger),
// Spreizen, Daumen {tw: Drehung, ab: Abspreizen von der Handfläche, fl: Beugung je Glied}. Gebeugt wird um die
// Gelenkachsen des Skeletts. Zylindergriffe (Stange, Hantel) werden mit Hautkontakt berechnet (hand.js):
// cyl = Griffradius, x = Lage entlang der Hand ab der Grundgelenkreihe (negativ = zum Handgelenk).
export const GRIPS = {
  locker: { f: [[14, 20, 10], [16, 24, 12], [19, 28, 14], [23, 33, 16]], spread: 0, thumb: { tw: 0, ab: 6, fl: [2, 8, 10] } },
  offen: { f: [[2, 4, 2], [2, 4, 2], [3, 5, 3], [4, 6, 3]], spread: 4, thumb: { tw: 0, ab: -4, fl: [-6, 0, 2] } },
  // Flächen: Ausgangshaltung, dann legen sich Finger und Daumen bis zur Berührung an (Boden bzw. Körper)
  flach: { plane: true, base: { f: [[-6, 0, 0], [-6, 0, 0], [-6, 0, 0], [-6, 0, 0]], spread: 9, thumb: { tw: 0, ab: -24, fl: [-8, -4, -2] } } },
  huefte: { body: true, base: { f: [[8, 8, 4], [8, 8, 4], [10, 10, 5], [12, 12, 6]], spread: 3, thumb: { tw: 0, ab: -30, fl: [-22, 4, 4] } } },
  stange: { cyl: 0.014, x: -0.004 },
  hantel: { cyl: 0.016, x: -0.012 },
};

export class Poser {
  constructor(figure) {
    this.fig = figure;
    const rig = (this.rig = figure.rig);
    rig.reset();
    const R = rig.rest;
    this.m = {};
    for (const s of SIDES) {
      const ankle = R["foot" + s].p, ball = R["toe" + s].p.clone();
      const heel = V(ankle.x, 0, figure.foot[s].heel.z);
      const axis = ball.clone().sub(heel); axis.y = 0;
      this.m[s] = {
        ankle: ankle.clone(), ball, heel,
        ankleFromBall: ankle.clone().sub(ball), ankleFromHeel: ankle.clone().sub(heel),
        heelFromBall: heel.clone().sub(ball),
        yaw0: Math.atan2(axis.x, axis.z),             // Fußstellung in Ruhe (Zehen leicht nach außen)
        footLen: figure.foot[s].tip.z - figure.foot[s].heel.z,
      };
      // Greifpunkt in der Hand (Mitte zwischen Zeige- und Mittelfinger-Grundgelenk, etwas zur Handfläche hin)
      const grip = R["f2" + s].p.clone().add(R["f3" + s].p).multiplyScalar(0.5).sub(R["hand" + s].p).addScaledVector(R["palm" + s], 0.022);
      this.m[s].grip = grip;                          // Weltversatz in Ruhe → mit der Handdrehung mitführen
      this.m[s].palm0 = R["palm" + s].clone();
      this.m[s].hand0 = R["f2" + s].p.clone().sub(R["hand" + s].p).normalize();
      // Querachse der Hand (kleiner Finger → Zeigefinger) = Achse eines gegriffenen Hantelgriffs
      const across = R["f1" + s].p.clone().sub(R["f4" + s].p);
      this.m[s].across0 = across.addScaledVector(this.m[s].hand0, -across.dot(this.m[s].hand0)).normalize();
    }
    // Fingerglieder: Beugung um die lokale Z-Achse des Skeletts (bei Zeige- und kleinem Finger leicht schräg, die Finger
    // laufen beim Schließen zur Mitte), Spreizen um die Handflächennormale, Daumenwurzel zusätzlich um X (Drehung) und Y
    this.fingerAxes = {};
    for (const s of SIDES) for (const f of FINGERS) {
      for (const k of ["", "1", "2"]) {
        const name = "f" + f + k + s;
        const qInv = R[name].q.clone().invert();
        this.fingerAxes[name] = { spread: R["palm" + s].clone().applyQuaternion(qInv), rest: rig.b[name].quaternion.clone() };
      }
    }
    // Hände mit Hautpunkten (Ruhelage) für Kontaktgriffe; surf: an den Körper angelegte Haltungen
    this.hands = { L: new Hand(figure, rig, "L"), R: new Hand(figure, rig, "R") };
    this.surf = {};
    this.trunkLen = R.neck.p.y - R.pelvis.p.y;
    this.shoulderH = R.armL.p.y;
    this.out = {};                                    // Ergebnisse der letzten Pose (für Marker, Kontakte, Tests)
  }

  /** Ballenpunkt aus Fersenposition und Fußwinkel (Zehen nach außen, Grad) */
  ballFromHeel(s, heelX, heelZ, outDeg) {
    const m = this.m[s];
    const yaw = sideSign(s) * outDeg * DEG - m.yaw0;
    const r = m.ball.clone().sub(m.heel).applyAxisAngle(AX.Y, yaw);
    return V(sideSign(s) * Math.abs(heelX), m.ball.y, heelZ).add(r);
  }

  /** Fußstellung: Drehung und Sprunggelenkspunkt aus {at, out, pitch, roll} */
  footXform(s, F) {
    const m = this.m[s];
    const yaw = sideSign(s) * (F.out ?? 14) * DEG - m.yaw0;
    const qy = qa(AX.Y, yaw / DEG);
    const pitch = F.pitch || 0;                       // + Ferse hoch (um den Ballen), − Zehen hoch (um die Ferse)
    const q = qy.clone().multiply(qa(AX.X, pitch));
    if (F.roll) q.premultiply(qa(V(0, 0, 1).applyQuaternion(qy), sideSign(s) * F.roll));
    let ankle;
    if (pitch >= 0) ankle = F.at.clone().add(m.ankleFromBall.clone().applyQuaternion(q));
    else {
      const heelP = F.at.clone().add(m.heelFromBall.clone().applyQuaternion(qy));
      ankle = heelP.add(m.ankleFromHeel.clone().applyQuaternion(q));
    }
    return { q, qy, ankle, pitch };
  }

  /**
   * Pose anwenden.
   * spec = {
   *   pelvis: {pos: Vector3, q: Quaternion}, chest: Quaternion, spine: [w0,w1] (Anteil Lende/Brust), head: Quaternion,
   *   feet: {L: {at, out, pitch, pole, toes}, R: …},
   *   clav: {L: [hebung, vorschub], R: …},
   *   arms: {L: {wrist|bar, pole, palm, dir} oder {fk:[elev, azim, rot], elbow, palm|pron}, R: …},
   *   grip: {L: "stange", R: …} oder Überblendung [von, nach, Anteil], gripClose: Schließgrad 0..1 (Zahl oder {L, R}),
   *   eyes: Vector3 (Blickpunkt), blink: 0..1, jaw: Grad
   * }
   */
  apply(S) {
    const rig = this.rig, b = rig.b, out = (this.out = { knee: {}, elbow: {}, wrist: {}, ankle: {}, footQ: {}, legOk: {}, armOk: {} });
    this.lastSpec = S;
    rig.reset();
    // Becken und Rumpf
    rig.setPelvisPos(S.pelvis.pos);
    const qp = S.pelvis.q || new Quaternion(), qc = S.chest || qp;
    rig.setDelta("pelvis", qp);
    const [w0, w1] = S.spine || [0.33, 0.68];
    rig.setDelta("spine0", _q.copy(qp).slerp(qc, w0));
    rig.setDelta("spine1", _q.copy(qp).slerp(qc, w1));
    rig.setDelta("spine2", qc);
    const qh = S.head || qc;
    rig.setDelta("neck", _q.copy(qc).slerp(qh, 0.5));
    rig.setDelta("head", qh);
    // Schlüsselbeine (Schulterblatt-Bewegung): Hebung um die Vorwärtsachse, Vorschub um die Hochachse – im Brustkorb-Rahmen
    for (const s of SIDES) {
      const [el, pr] = (S.clav && S.clav[s]) || [0, 0];
      const sg = sideSign(s);
      const d = qc.clone().multiply(qa(AX.Y, -sg * pr)).multiply(qa(AX.Z, sg * el));
      rig.setDelta("clav" + s, d);
    }
    // Beine
    for (const s of SIDES) {
      const F = S.feet[s];
      const fx = this.footXform(s, F);
      const H = rig.pos("thigh" + s);
      const pole = (F.pole || V(0, 0, 1).applyQuaternion(fx.qy)).clone();
      const L1 = rig.len["thigh" + s], L2 = rig.len["calf" + s];
      const ik = twoBone(H, fx.ankle, L1, L2, pole);
      const { u, p, a, h, d } = ik;
      const aT = ik.mid.clone().sub(H).normalize();
      const bT = u.clone().multiplyScalar(-h).addScaledVector(p, a).normalize();          // Vorderseite Oberschenkel
      rig.orient("thigh" + s, aT, bT);
      const aC = ik.end.clone().sub(ik.mid).normalize();
      const bC = u.clone().multiplyScalar(h).addScaledVector(p, d - a).normalize();       // Schienbeinkante
      rig.orient("calf" + s, aC, bC);
      rig.setDelta("foot" + s, fx.q);
      // Zehen: am Boden flach (Grundgelenk streckt sich), in der Luft folgen sie dem Fuß
      const planted = F.at.y < 0.012 && fx.pitch > 0;
      const tq = planted ? fx.qy.clone().multiply(qa(AX.X, F.toes || 0)) : fx.q.clone().multiply(qa(AX.X, F.toes || 0));
      rig.setDelta("toe" + s, tq);
      out.knee[s] = ik.mid; out.ankle[s] = rig.pos("foot" + s); out.footQ[s] = fx.q; out.legOk[s] = ik.ok;
    }
    // Arme
    for (const s of SIDES) if (S.arms && S.arms[s]) this._arm(s, S.arms[s], qc);
    // Finger
    out.hand = {};
    for (const s of SIDES) {
      const c = S.gripClose == null ? 1 : typeof S.gripClose === "number" ? S.gripClose : S.gripClose[s] ?? 1;
      out.hand[s] = this.handAngles(s, (S.grip && S.grip[s]) || "locker", c);
      this._setHand(s, out.hand[s]);
    }
    // Augen und Lider
    if (S.eyes) this._eyes(S.eyes);
    if (S.blink) this._blink(S.blink);
    if (S.jaw && b.jaw) { b.jaw.quaternion.copy(rig.restLocal.get(b.jaw).q).multiply(qa(AX.Z, S.jaw)); b.jaw.updateMatrixWorld(true); }
    return out;
  }

  _arm(s, A, qc) {
    const rig = this.rig, m = this.m[s], sg = sideSign(s);
    const S = rig.pos("arm" + s);
    const L1 = rig.len["arm" + s], L2 = rig.len["fore" + s];
    let aU, bU, aF, E, W;
    let handDir = A.dir ? A.dir.clone().normalize() : null;
    let palm = A.palm ? A.palm.clone().normalize() : null;
    if (A.fk) {
      // Vorwärts: Hebung (0 = hängend), Richtung (0 = nach vorn, 90 = zur Seite), Drehung des Oberarms, Ellbogenbeugung
      const [elev, azim, rot] = A.fk;
      const down = V(0, -1, 0);
      const dirArm = V(Math.sin(azim * DEG) * sg, 0, Math.cos(azim * DEG)).multiplyScalar(Math.sin(elev * DEG)).addScaledVector(down, Math.cos(elev * DEG)).normalize();
      const swing = new Quaternion().setFromUnitVectors(down, dirArm);
      const flex0 = V(0, 0, 1).applyAxisAngle(down, sg * (rot || 0) * DEG);            // Beugeseite bei hängendem Arm (+ = Innendrehung)
      const frame = A.world ? new Quaternion() : qc;                                     // Winkel relativ zum Brustkorb oder zur Welt
      aU = dirArm.applyQuaternion(frame);
      bU = flex0.applyQuaternion(swing).applyQuaternion(frame);
      const el = (A.elbow || 0) * DEG;
      aF = aU.clone().multiplyScalar(Math.cos(el)).addScaledVector(bU, Math.sin(el));
      E = S.clone().addScaledVector(aU, L1);
      W = E.clone().addScaledVector(aF, L2);
      if (A.supine) palm = aU.clone().multiplyScalar(-Math.sin(el)).addScaledVector(bU, Math.cos(el));
    } else {
      // Zielpunkt: Handgelenk direkt oder Greifpunkt (z. B. Stange) – dann Handgelenk aus Handdrehung zurückrechnen
      if (A.bar) {
        handDir = handDir || V(0, -1, 0); palm = palm || V(0, 0, -1);
        const qH = frameRot(m.hand0, m.palm0, handDir, palm);
        W = A.bar.clone().sub((A.grip || m.grip).clone().applyQuaternion(qH));
      } else W = A.wrist.clone();
      const ik = twoBone(S, W, L1, L2, A.pole || V(0, 0, -1));
      E = ik.mid; W = ik.end;
      aU = E.clone().sub(S).normalize();
      bU = ik.u.clone().multiplyScalar(ik.h).addScaledVector(ik.p, -ik.a).normalize();     // Beugeseite
      aF = W.clone().sub(E).normalize();
      this.out.armOk[s] = ik.ok;
    }
    // Oberarm
    const dU = rig.orient("arm" + s, aU, bU);
    // Neutrale Unterarmdrehung: Ruhe-Unterarm mit dem Oberarm mitgedreht, dann um die Ellbogenachse gebeugt
    const R = rig.rest;
    const foreRest = R["hand" + s].p.clone().sub(R["fore" + s].p).normalize();
    const f1 = foreRest.clone().applyQuaternion(dU);
    const dE = new Quaternion().setFromUnitVectors(f1, aF);
    const palmN = m.palm0.clone().applyQuaternion(dU).applyQuaternion(dE);
    let target;
    if (palm) target = palm.clone();
    else target = palmN.clone().applyAxisAngle(aF, sg * (A.pron || 0) * DEG);
    target.addScaledVector(aF, -target.dot(aF)).normalize();
    // Drehwinkel zwischen neutral und Ziel um die Unterarmachse; Hälfte im Unterarm, Rest im Handgelenk
    const pn = palmN.clone().addScaledVector(aF, -palmN.dot(aF)).normalize();
    const ang = Math.atan2(_v.crossVectors(pn, target).dot(aF), pn.dot(target));
    const foreB = pn.clone().applyAxisAngle(aF, ang * 0.5);
    rig.orient("fore" + s, aF, foreB);
    let hd = handDir ? handDir.clone() : aF.clone(), pal = palm ? palm.clone() : target.clone();
    if (A.wristFlex) {                                // Handgelenksbeugung: Hand kippt zur Handfläche hin
      const w = A.wristFlex * DEG, h0 = hd.clone();
      hd.multiplyScalar(Math.cos(w)).addScaledVector(pal, Math.sin(w));
      pal.multiplyScalar(Math.cos(w)).addScaledVector(h0, -Math.sin(w));
    }
    rig.orient("hand" + s, hd, pal);
    this.out.elbow[s] = E; this.out.wrist[s] = rig.pos("hand" + s);
    this.out.twist = this.out.twist || {}; this.out.twist[s] = ang / DEG;
  }

  /** Zylindergriff einer Hand (Lage im Handrahmen, Tabelle über den Schließgrad); name = Eintrag in GRIPS */
  cyl(s, name) {
    const G = GRIPS[name];
    return this.hands[s].cylinder(G.cyl, G.x, G.tilt || 0);
  }

  /** Winkelsatz der Hand für eine Griffangabe (Name, Überblendung [von, nach, Anteil] oder Winkelsatz) */
  handAngles(s, spec, close = 1) {
    if (Array.isArray(spec)) {
      const [ga, gb, k] = spec;
      return mixAngles(this.handAngles(s, ga, close), this.handAngles(s, gb, close), clamp(k, 0, 1));
    }
    const G = typeof spec === "string" ? GRIPS[spec] || GRIPS.locker : spec;
    if (G.cyl) return this.hands[s].cylAngles(this.hands[s].cylinder(G.cyl, G.x, G.tilt || 0), close);
    if (G.plane) return this.hands[s].plane(G.base).angles;
    if (G.body) return (this.surf[spec] && this.surf[spec][s].angles) || G.base;
    return G;
  }

  /** Flache Hand auf dem Boden: Auflagepunkt (off, relativ zum Handgelenk in Ruhelage) und Fingerhaltung */
  flat(s) { return this.hands[s].plane(GRIPS.flach.base); }

  /**
   * Hände in der aktuellen Pose an den Körper anlegen (z. B. „huefte“): Körperfläche um die Hand (ohne Arme)
   * in die Ruhelage der Hand umrechnen, dann Finger und Daumen bis zur Berührung führen. Ergebnis gilt, solange
   * die Hand zum Körper gleich steht (bei den Händen an der Hüfte: Hand folgt dem Becken).
   */
  fitBody(name) {
    const rig = this.rig, out = {}, v = new Vector3();
    for (const s of SIDES) {
      const hand = this.hands[s];
      const Hn = rig.pos("hand" + s), qd = rig.b["hand" + s].getWorldQuaternion(new Quaternion()).multiply(rig.rest["hand" + s].q.clone().invert());
      const qi = qd.clone().invert(), center = Hn.clone().add(hand.M.clone().sub(hand.H).applyQuaternion(qd));
      const tri = [];
      for (const m of this.fig.meshes) {
        const g = m.geometry, n = g.attributes.position.count, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
        const arm = m.skeleton.bones.map((b) => /(Clavicle|UpperArm|Forearm|Hand|Finger)/.test(b.name));
        const P = new Float32Array(n * 3), ok = new Uint8Array(n);
        for (let q = 0; q < n; q++) {
          let wa = 0;
          for (let c = 0; c < 4; c++) if (arm[SI.getComponent(q, c)]) wa += SW.getComponent(q, c);
          if (wa > 0.1) continue;
          m.getVertexPosition(q, v).applyMatrix4(m.matrixWorld);
          if (v.distanceToSquared(center) > 0.16 * 0.16) continue;
          v.sub(Hn).applyQuaternion(qi).add(hand.H);
          P[q * 3] = v.x; P[q * 3 + 1] = v.y; P[q * 3 + 2] = v.z; ok[q] = 1;
        }
        const I = g.index ? g.index.array : null, cnt = I ? I.length : n;
        for (let t = 0; t < cnt; t += 3) {
          const a = I ? I[t] : t, b = I ? I[t + 1] : t + 1, c = I ? I[t + 2] : t + 2;
          if (ok[a] && ok[b] && ok[c]) for (const k of [a, b, c]) tri.push(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
        }
      }
      out[s] = hand.touch(name, GRIPS[name].base, new Surface(Float32Array.from(tri)));
      // Hautanker: drei Körperpunkte unter der Hand (ohne Arm- und Oberschenkelgewicht). Die Hand folgt später diesem
      // Hautstück, auch wenn sich Rumpf und Becken gegeneinander bewegen.
      const hd = rig.pos("f2" + s).sub(Hn).normalize(), ad = hand.a0.clone().applyQuaternion(qd);
      const want = [center, center.clone().addScaledVector(hd, 0.05), center.clone().addScaledVector(ad, 0.05)];
      const best = want.map(() => ({ d: Infinity, id: null }));
      this.fig.meshes.forEach((m, mi) => {
        const g = m.geometry, n = g.attributes.position.count, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
        const skip = m.skeleton.bones.map((b) => /(Clavicle|UpperArm|Forearm|Hand|Finger|Thigh|Calf|Foot|Toe)/.test(b.name));
        for (let q = 0; q < n; q++) {
          let ws = 0;
          for (let c = 0; c < 4; c++) if (skip[SI.getComponent(q, c)]) ws += SW.getComponent(q, c);
          if (ws > 0.05) continue;
          m.getVertexPosition(q, v).applyMatrix4(m.matrixWorld);
          if (v.distanceToSquared(center) > 0.1 * 0.1) continue;
          want.forEach((w, k) => { const d = v.distanceToSquared(w); if (d < best[k].d && !best.some((x, j) => j !== k && x.id && x.id[0] === mi && x.id[1] === q)) best[k] = { d, id: [mi, q] }; });
        }
      });
      const arm = this.lastSpec && this.lastSpec.arms && this.lastSpec.arms[s];
      if (arm && arm.bar && best.every((x) => x.id)) {
        const ids = best.map((x) => x.id), F = this.skinFrame(ids), qi2 = F.q.clone().invert();
        out[s].anchor = { ids, bar: arm.bar.clone().sub(F.o).applyQuaternion(qi2), dir: arm.dir.clone().applyQuaternion(qi2), palm: arm.palm.clone().applyQuaternion(qi2) };
      }
    }
    this.surf[name] = out;
    return out;
  }

  /** Rahmen aus drei Hautpunkten der aktuellen Pose: Ursprung = Mittelpunkt, Drehung aus dem Dreieck */
  skinFrame(ids) {
    const p = ids.map(([mi, vi]) => { const m = this.fig.meshes[mi]; return m.getVertexPosition(vi, new Vector3()).applyMatrix4(m.matrixWorld); });
    const o = p[0].clone().add(p[1]).add(p[2]).multiplyScalar(1 / 3);
    const e1 = p[1].clone().sub(p[0]), e2 = p[2].clone().sub(p[0]);
    const x = e1.clone().normalize(), z = new Vector3().crossVectors(e1, e2).normalize(), y = new Vector3().crossVectors(z, x);
    return { o, q: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)) };
  }

  /** Armziel einer an den Körper gelegten Hand (fitBody) so mitführen, dass die Hand auf ihrem Hautstück bleibt */
  skinArm(name, s, arm) {
    const A = this.surf[name] && this.surf[name][s] && this.surf[name][s].anchor;
    if (!A) return arm;
    const F = this.skinFrame(A.ids);
    return { ...arm, bar: A.bar.clone().applyQuaternion(F.q).add(F.o), dir: A.dir.clone().applyQuaternion(F.q), palm: A.palm.clone().applyQuaternion(F.q) };
  }

  _setHand(s, A) {
    const rig = this.rig, sg = sideSign(s), K = ["", "1", "2"];
    for (let fi = 1; fi <= 4; fi++) {
      const spreadDeg = (fi - 2.5) * (A.spread || 0) * -sg;
      for (let j = 0; j < 3; j++) {
        const name = "f" + fi + K[j] + s, ax = this.fingerAxes[name];
        const q = rig.b[name].quaternion.copy(ax.rest).multiply(_q.setFromAxisAngle(AX.Z, A.f[fi - 1][j] * DEG));
        if (j === 0 && spreadDeg) q.multiply(_q.setFromAxisAngle(ax.spread, spreadDeg * DEG));
      }
    }
    const T = A.thumb;
    for (let j = 0; j < 3; j++) {
      const name = "f0" + K[j] + s, q = rig.b[name].quaternion.copy(this.fingerAxes[name].rest);
      if (j === 0) q.multiply(_q.setFromAxisAngle(AX.X, (T.tw || 0) * sg * DEG)).multiply(_q.setFromAxisAngle(AX.Y, (T.ab || 0) * sg * DEG));
      q.multiply(_q.setFromAxisAngle(AX.Z, T.fl[j] * DEG));
    }
    rig.b["hand" + s].updateMatrixWorld(true);
  }

  _eyes(target) {
    const rig = this.rig;
    for (const s of SIDES) {
      const e = rig.b["eye" + s];
      if (!e) continue;
      const p = new Vector3().setFromMatrixPosition(e.matrixWorld);
      const want = target.clone().sub(p).normalize();
      // Blickrichtung des Kopfes in Ruhe ist +Z; Augen drehen höchstens 18° aus der Kopfrichtung
      const headQ = rig.b.head.getWorldQuaternion(new Quaternion()).multiply(rig.rest.head.q.clone().invert());
      const fwd = V(0, 0, 1).applyQuaternion(headQ);
      const ang = fwd.angleTo(want);
      if (ang > 18 * DEG) want.copy(fwd).lerp(want, (18 * DEG) / ang).normalize();
      const d = new Quaternion().setFromUnitVectors(fwd, want).multiply(headQ);
      rig.setDelta("eye" + s, d);
    }
  }

  _blink(k) {
    const rig = this.rig;
    for (const s of SIDES) {
      const top = rig.b["lidTop" + s], bot = rig.b["lidBot" + s];
      if (top) { top.position.copy(rig.restLocal.get(top).p); top.position.y -= 0.0; top.quaternion.copy(rig.restLocal.get(top).q).multiply(qa(AX.Z, -26 * k)); top.updateMatrixWorld(true); }
      if (bot) { bot.quaternion.copy(rig.restLocal.get(bot).q).multiply(qa(AX.Z, 8 * k)); bot.updateMatrixWorld(true); }
    }
  }

  /** Körperschwerpunkt der aktuellen Pose (Welt); extra: [{p, m}] in Körpermassen-Anteilen */
  com(extra) { return this.rig.com(extra); }
}
