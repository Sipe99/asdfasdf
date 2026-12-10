/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · equipment.js – Langhantel und Kurzhanteln
   Maße nach Wettkampfnorm: Langhantel 2,20 m, Griffbereich Ø 28 mm, Hülsen Ø 50 mm,
   Bumper-Scheiben Ø 450 mm (Stangenmitte 22,5 cm über dem Boden). Kurzhantel mit
   Sechskant-Gummiköpfen, Griff Ø 32 mm.
   ───────────────────────────────────────────────────────────────────────────── */
import { Group, Mesh, CylinderGeometry, MeshStandardMaterial, Color, Vector3, Quaternion, CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

export const BAR = { length: 2.2, gripR: 0.014, sleeveR: 0.025, plateR: 0.225, inner: 1.31 };

function knurlTexture() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#8a8f96"; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = "rgba(40,44,50,0.55)"; g.lineWidth = 1;
  for (let i = -64; i < 128; i += 6) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke();
    g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke();
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  return t;
}

const mats = () => {
  const knurl = knurlTexture();
  knurl.repeat.set(1, 60);
  return {
    steel: new MeshStandardMaterial({ color: 0xb9bec6, metalness: 1, roughness: 0.32 }),
    knurl: new MeshStandardMaterial({ color: 0xffffff, map: knurl, metalness: 1, roughness: 0.48 }),
    chrome: new MeshStandardMaterial({ color: 0xe4e7ea, metalness: 1, roughness: 0.16 }),
    rubber: new MeshStandardMaterial({ color: 0x1b1d20, metalness: 0, roughness: 0.82 }),
    rim: new MeshStandardMaterial({ color: 0x2f6fd6, metalness: 0.1, roughness: 0.55 }),
    hub: new MeshStandardMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.3 }),
  };
};

function cyl(r, len, mat, seg = 32, rTop = r) {
  const m = new Mesh(new CylinderGeometry(rTop, r, len, seg, 1), mat);
  m.rotation.z = Math.PI / 2;                                    // Achse entlang X
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Langhantel; Ursprung = Stangenmitte, Achse = X */
export function makeBarbell() {
  const M = mats(), g = new Group();
  g.name = "Langhantel";
  const shaft = cyl(BAR.gripR, BAR.inner, M.knurl, 24);
  g.add(shaft);
  g.userData.side = {};
  for (const sx of [-1, 1]) {
    // eigene Materialien je Seite: die kameranahe Seite kann durchsichtig werden (Seitenansicht)
    const S = {};
    for (const k of ["steel", "chrome", "rubber", "rim", "hub"]) { S[k] = M[k].clone(); S[k].transparent = true; }
    g.userData.side[sx] = { mats: Object.values(S), a: 1 };
    const collar = cyl(0.03, 0.03, S.steel); collar.position.x = sx * (BAR.inner / 2 + 0.015); g.add(collar);
    const sleeve = cyl(BAR.sleeveR, 0.415, S.chrome); sleeve.position.x = sx * (BAR.inner / 2 + 0.03 + 0.2075); g.add(sleeve);
    // zwei Bumper-Scheiben je Seite (2 × 20 kg) + Verschluss
    for (let i = 0; i < 2; i++) {
      const x = sx * (BAR.inner / 2 + 0.035 + 0.032 + i * 0.066);
      const plate = cyl(BAR.plateR, 0.062, S.rubber, 64); plate.position.x = x; g.add(plate);
      const rim = cyl(BAR.plateR + 0.0015, 0.018, S.rim, 64); rim.position.x = x + sx * 0.023; g.add(rim);
      const hub = cyl(0.055, 0.066, S.hub, 32); hub.position.x = x; g.add(hub);
    }
    const clamp = cyl(0.04, 0.04, S.steel); clamp.position.x = sx * (BAR.inner / 2 + 0.035 + 0.132 + 0.03); g.add(clamp);
  }
  return g;
}

/** Deckkraft einer Hantelseite (sx = −1/1) setzen; true, wenn sich etwas geändert hat */
export function fadeSide(bar, sx, a) {
  const S = bar.userData.side[sx];
  if (Math.abs(S.a - a) < 1e-3) return false;
  S.a = a;
  for (const m of S.mats) { m.opacity = a; m.depthWrite = a > 0.98; }
  return true;
}

/** Kurzhantel; Ursprung = Griffmitte, Achse = X */
export function makeDumbbell() {
  const M = mats(), g = new Group();
  g.name = "Kurzhantel";
  const handle = cyl(0.016, 0.13, M.knurl, 20);
  handle.material = handle.material.clone();
  handle.material.map = handle.material.map.clone();
  handle.material.map.repeat.set(1, 8);
  g.add(handle);
  for (const sx of [-1, 1]) {
    const head = cyl(0.068, 0.075, M.rubber, 6);
    head.rotation.x = Math.PI / 6;
    head.position.x = sx * (0.065 + 0.0375);
    g.add(head);
    const cap = cyl(0.03, 0.077, M.hub, 24);
    cap.position.x = sx * (0.065 + 0.0375);
    g.add(cap);
  }
  return g;
}

const _x = new Vector3(1, 0, 0), _q = new Quaternion();

/** Objekt mit Achse X entlang axis an Position pos ausrichten */
export function placeAlong(obj, pos, axis, up) {
  obj.position.copy(pos);
  _q.setFromUnitVectors(_x, axis.clone().normalize());
  obj.quaternion.copy(_q);
  if (up) {
    // Drehung um die eigene Achse, damit die Sechskantflächen sauber liegen
    const curUp = new Vector3(0, 1, 0).applyQuaternion(_q);
    const want = up.clone().addScaledVector(axis, -up.dot(axis)).normalize();
    const ang = Math.atan2(new Vector3().crossVectors(curUp, want).dot(axis), curUp.dot(want));
    obj.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis.clone().normalize(), ang));
  }
}
