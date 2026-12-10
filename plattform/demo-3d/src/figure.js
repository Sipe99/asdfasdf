/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · figure.js – die Figur
   Lädt ein Rocketbox-Modell (GLB) samt Foto-Texturen, glättet das Netz,
   setzt physikalisch basierte Materialien (Haut/Stoff) und liefert das Rig.
   ───────────────────────────────────────────────────────────────────────────── */
import {
  MeshPhysicalMaterial, Texture, SRGBColorSpace, NoColorSpace, Color, LinearMipmapLinearFilter, Vector3,
} from "three";
import { GLTFLoader, cloneSkinned } from "three-addons";
import { weldedNormals, subdivideOnce } from "./subdivide.js";
import { Rig } from "./rig.js";

// Modellformat: normal GLB; die Vorschau als claude.ai-Artefakt liefert kein .glb aus und nutzt
// dieselben Daten als glTF-JSON (Puffer als Base64), erkennbar an <meta name="demo3d-model" content="gltf-json">
const MODEL_EXT = document.querySelector('meta[name="demo3d-model"]')?.content === "gltf-json" ? ".gltf.json" : ".glb";

export const AVATARS = {
  athlete: { model: "assets/athlete" + MODEL_EXT, code: "m026", label: "Sportkleidung" },
  "athlete-bare": { model: "assets/athlete-bare" + MODEL_EXT, code: "m021", label: "Barfuß, Oberkörper frei" },
};

/** glTF-JSON mit eingebettetem Puffer (data:…;base64) → GLB im Speicher (ohne weiteren Abruf) */
function glbFromGltfJson(buf) {
  const json = JSON.parse(new TextDecoder().decode(buf));
  const uri = json.buffers[0].uri;
  const bin = Uint8Array.from(atob(uri.slice(uri.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  delete json.buffers[0].uri;
  const js = new TextEncoder().encode(JSON.stringify(json));
  const jsLen = Math.ceil(js.length / 4) * 4, binLen = Math.ceil(bin.length / 4) * 4;
  const total = 12 + 8 + jsLen + 8 + binLen;
  const out = new ArrayBuffer(total), dv = new DataView(out), u8 = new Uint8Array(out);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);   // "glTF", Version 2
  dv.setUint32(12, jsLen, true); dv.setUint32(16, 0x4e4f534a, true);                          // Abschnitt JSON
  u8.set(js, 20); u8.fill(0x20, 20 + js.length, 20 + jsLen);
  dv.setUint32(20 + jsLen, binLen, true); dv.setUint32(24 + jsLen, 0x004e4942, true);         // Abschnitt BIN
  u8.set(bin, 28 + jsLen);
  return out;
}

export function figureFiles(name, texLevel) {
  const A = AVATARS[name];
  const tex = [];
  for (const part of ["body", "head"]) for (const kind of ["color", "normal", "rough"]) {
    // Kopf-Normalen in 1K reichen auch in der hohen Stufe (Kopf ist klein im Bild, spart 0,6 MB)
    const lvl = part === "head" && kind !== "color" ? 1 : texLevel;
    tex.push(`assets/tex/${A.code}_${part}_${kind}_${lvl}.webp`);
  }
  return [A.model, ...tex];
}

async function toTexture(buf, srgb, aniso) {
  const blob = new Blob([buf], { type: "image/webp" });
  let img;
  try {
    img = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  } catch {
    // Ältere Browser: über ein Bild-Element
    img = await new Promise((res, rej) => {
      const u = URL.createObjectURL(blob), im = new Image();
      im.onload = () => { URL.revokeObjectURL(u); res(im); };
      im.onerror = rej;
      im.src = u;
    });
  }
  const t = new Texture(img);
  t.flipY = false;                                   // glTF-Konvention
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.anisotropy = aniso;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/**
 * buffers: ArrayBuffers in der Reihenfolge von figureFiles()
 * opts: { subdiv: 0|1, aniso }
 */
export async function buildFigure(name, buffers, opts) {
  const head = new Uint8Array(buffers[0], 0, 4);
  const isGlb = head[0] === 0x67 && head[1] === 0x6c && head[2] === 0x54 && head[3] === 0x46;   // "glTF"
  const gltf = await new GLTFLoader().parseAsync(isGlb ? buffers[0] : glbFromGltfJson(buffers[0]), "");
  const root = gltf.scene;
  root.name = "Figur";
  const meshes = [];
  root.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  for (const m of meshes) {
    if (m.geometry.attributes.color) m.geometry.deleteAttribute("color");
  }
  if (opts.subdiv) {
    const smooth = weldedNormals(meshes.map((m) => m.geometry));
    for (const m of meshes) {
      const g = subdivideOnce(m.geometry, smooth);
      m.geometry.dispose();
      m.geometry = g;
    }
  }
  const tex = [];
  for (let i = 0; i < 6; i++) tex.push(await toTexture(buffers[1 + i], i % 3 === 0, opts.aniso));
  const mats = {};
  for (const [pi, part] of ["body", "head"].entries()) {
    const [map, normalMap, roughnessMap] = tex.slice(pi * 3, pi * 3 + 3);
    const m = new MeshPhysicalMaterial({
      name: part, map, normalMap, roughnessMap, roughness: 1, metalness: 0,
      // feiner Samtglanz für Haut und Stoff, sehr dezente Klarschicht für den Hautglanz
      sheen: 0.35, sheenRoughness: 0.75, sheenColor: new Color(0.55, 0.42, 0.38),
      specularIntensity: 0.55, specularColor: new Color(1, 0.96, 0.94),
    });
    // Normalen liegen in OpenGL-Konvention vor (geprüft: Rotationsfreiheit des Normalenfelds). Mit glTF-UVs
    // (V nach unten) und abgeleiteten Tangenten kehrt three.js wie GLTFLoader den Grünkanal um.
    m.normalScale.set(1, -1);
    mats[part] = m;
  }
  for (const m of meshes) {
    m.material = /head/i.test(m.material.name) ? mats.head : mats.body;
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;                         // Pose weicht stark von der Ruhelage ab
  }
  const fig = new Figure(name, root, meshes, mats);
  return fig;
}

export class Figure {
  constructor(name, root, meshes, mats) {
    this.name = name;
    this.root = root;
    this.meshes = meshes;
    this.mats = mats;
    this.rig = new Rig(root);
    this._measure();
  }

  // Fußmaße aus dem Netz: Ferse (hinterster Punkt am Boden), Ballen, Fußspitze, Sohlenbreite
  _measure() {
    const rig = this.rig;
    rig.reset();
    // Körpernetz über das Material finden (die Reihenfolge der Netze unterscheidet sich je Modell)
    const body = this.meshes.find((m) => m.material === this.mats.body) || this.meshes[0], _p = new Vector3();
    body.updateMatrixWorld(true);
    const g = body.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
    const bones = body.skeleton.bones;
    const idx = (b) => bones.indexOf(b);
    const foot = {};
    for (const s of ["L", "R"]) {
      const fi = idx(rig.b["foot" + s]), ti = idx(rig.b["toe" + s]);
      let heel = null, tip = null, minX = Infinity, maxX = -Infinity;
      for (let i = 0; i < P.count; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++) { const j = SI.getComponent(i, k); if (j === fi || j === ti) w += SW.getComponent(i, k); }
        if (w < 0.5) continue;
        // Netz liegt Z-oben vor; der Netzknoten dreht es in die Welt (Y oben)
        _p.fromBufferAttribute(P, i).applyMatrix4(body.matrixWorld);
        const x = _p.x, y = _p.y, z = _p.z;
        if (y < 0.03) {
          if (!heel || z < heel.z) heel = { x, y, z };
          if (!tip || z > tip.z) tip = { x, y, z };
        }
        if (y < 0.05) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
      }
      foot[s] = { heel, tip, width: maxX - minX };
    }
    this.foot = foot;
    // Vorderster Brustpunkt (Brustbein) und Bauch – für Bodenabstand beim Liegestütz
    let chest = null, belly = null;
    for (let i = 0; i < P.count; i++) {
      _p.fromBufferAttribute(P, i).applyMatrix4(body.matrixWorld);
      if (Math.abs(_p.x) > 0.07) continue;
      if (_p.y > 1.2 && _p.y < 1.38 && (!chest || _p.z > chest.z)) chest = _p.clone();
      if (_p.y > 0.98 && _p.y < 1.12 && (!belly || _p.z > belly.z)) belly = _p.clone();
    }
    this.chest = chest;
    this.belly = belly;
  }

  /** Zweite Figur für den Vergleich (teilt Netz und Texturen, eigenes Skelett und eigene Materialien) */
  clone() {
    this.rig.reset();                                // Ruhelage klonen, sonst gilt die aktuelle Pose als Ruhelage
    const root = cloneSkinned(this.root);
    const meshes = [];
    root.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
    const mats = { body: this.mats.body.clone(), head: this.mats.head.clone() };
    for (const m of meshes) m.material = m.material.name === "head" ? mats.head : mats.body;
    const f = Object.create(Figure.prototype);
    Object.assign(f, { name: this.name, root, meshes, mats, foot: this.foot, chest: this.chest, belly: this.belly });
    f.rig = new Rig(root);
    return f;
  }
}
