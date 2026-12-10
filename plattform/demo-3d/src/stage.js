/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · stage.js – die Bühne
   WebGL-Renderer, Bildbasiertes Licht (Studio-Umgebung), Haupt-, Kanten- und
   Fülllicht, weiche Schatten, Boden mit Kontaktschatten, Qualitätsstufen und
   das Zeichnen mehrerer Ansichten nebeneinander (Vergleich richtig/falsch).
   ───────────────────────────────────────────────────────────────────────────── */
import {
  WebGLRenderer, Scene, DirectionalLight, HemisphereLight, PMREMGenerator, Object3D, Mesh, PlaneGeometry,
  CircleGeometry, ShadowMaterial, MeshBasicMaterial, CanvasTexture, Color, NeutralToneMapping, PCFShadowMap,
  SRGBColorSpace, Vector3,
} from "three";
import { RoomEnvironment } from "three-addons";

// Qualitätsstufen: Texturauflösung (2 = 2048², 1 = 1024²), Glättung des Netzes, Schatten, Pixeldichte
export const TIERS = {
  hoch: { pixelRatio: 2, shadow: 2048, radius: 5, tex: 2, subdiv: 1, antialias: true },
  mittel: { pixelRatio: 2, shadow: 1024, radius: 4, tex: 1, subdiv: 1, antialias: true },
  niedrig: { pixelRatio: 1, shadow: 512, radius: 2, tex: 1, subdiv: 0, antialias: false },
};
export const TIER_ORDER = ["hoch", "mittel", "niedrig"];

/** Erste Einschätzung des Geräts; die Bildrate korrigiert später nach unten. */
export function detectTier(useQuery = true) {
  const q = useQuery && new URLSearchParams(location.search).get("q");
  if (q && TIERS[q]) return q;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const small = Math.min(screen.width, screen.height) < 820;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  if (cores <= 2 || mem <= 2) return "niedrig";
  if (coarse || small) return "mittel";
  return "hoch";
}

function radialTexture(stops) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export class Stage {
  constructor(canvas, tierName) {
    this.canvas = canvas;
    this.tierName = tierName;
    const T = TIERS[tierName];
    const r = (this.renderer = new WebGLRenderer({ canvas, antialias: T.antialias, alpha: true, powerPreference: "high-performance" }));
    r.setClearColor(0x000000, 0);
    r.toneMapping = NeutralToneMapping;          // farbtreu für Fototexturen (Haut, Stoff)
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    this.maxAniso = Math.min(8, r.capabilities.getMaxAnisotropy());

    const s = (this.scene = new Scene());
    const pm = new PMREMGenerator(r);
    const env = new RoomEnvironment();
    s.environment = pm.fromScene(env, 0.04).texture;
    s.environmentIntensity = 0.5;
    env.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    pm.dispose();

    // Licht: warmes Hauptlicht schräg von vorn, kühles Kantenlicht von hinten, weiches Füllicht
    this.target = new Object3D();
    s.add(this.target);
    const key = (this.key = new DirectionalLight(0xfff1e2, 2.4));
    key.castShadow = true;
    key.target = this.target;
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.025;
    s.add(key);
    const rim = (this.rim = new DirectionalLight(0xdde8ff, 1.5));
    rim.target = this.target;
    s.add(rim);
    const fill = (this.fill = new HemisphereLight(0xe8eef6, 0x40382f, 0.55));
    s.add(fill);
    this.keyDir = new Vector3(1.2, 2.6, 2.0).normalize();
    this.rimDir = new Vector3(-1.4, 1.6, -2.6).normalize();

    // Boden: unsichtbarer Schattenfänger + dezente helle Fläche + weiche Kontaktschatten
    const shadowFloor = (this.shadowFloor = new Mesh(new PlaneGeometry(12, 12), new ShadowMaterial({ opacity: 0.3, transparent: true, depthWrite: false })));
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.receiveShadow = true;
    shadowFloor.renderOrder = 1;
    s.add(shadowFloor);
    this.pool = new Mesh(new CircleGeometry(2.6, 96), new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
    this.pool.rotation.x = -Math.PI / 2;
    this.pool.position.y = -0.001;
    s.add(this.pool);
    this.blobTex = radialTexture([[0, "rgba(0,0,0,0.85)"], [0.45, "rgba(0,0,0,0.42)"], [1, "rgba(0,0,0,0)"]]);
    this.blobs = [];
    this.setTheme(matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    this.applyTier();
  }

  setTheme(theme) {
    this.theme = theme;
    const dark = theme === "dark";
    const pool = dark
      ? radialTexture([[0, "rgba(120,132,150,0.30)"], [0.55, "rgba(90,100,115,0.12)"], [1, "rgba(60,66,76,0)"]])
      : radialTexture([[0, "rgba(255,255,255,0.75)"], [0.5, "rgba(250,250,252,0.35)"], [1, "rgba(240,242,245,0)"]]);
    const m = this.pool.material;
    if (m.map) m.map.dispose();
    m.map = pool;
    m.needsUpdate = true;
    this.shadowFloor.material.opacity = dark ? 0.42 : 0.26;
    this.fill.groundColor.set(dark ? 0x2a2622 : 0x5a5047);
  }

  applyTier(name = this.tierName) {
    this.tierName = name;
    const T = TIERS[name];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, T.pixelRatio));
    const sh = this.key.shadow;
    if (sh.mapSize.x !== T.shadow) {
      sh.mapSize.set(T.shadow, T.shadow);
      if (sh.map) { sh.map.dispose(); sh.map = null; }
    }
    sh.radius = T.radius;
    this.resize();
  }

  /** Licht und Schattenkamera auf den Bewegungsraum der Übung ausrichten (Box3) */
  frame(box) {
    const c = box.getCenter(new Vector3()), size = box.getSize(new Vector3());
    const R = Math.max(size.x, size.y, size.z) * 0.5 + 0.35;
    this.target.position.set(c.x, 0, c.z);
    this.key.position.copy(this.target.position).addScaledVector(this.keyDir, 6);
    this.rim.position.copy(this.target.position).addScaledVector(this.rimDir, 6);
    const cam = this.key.shadow.camera;
    cam.left = -R; cam.right = R; cam.top = R + c.y * 0.4; cam.bottom = -R;
    cam.near = 1; cam.far = 12;
    cam.updateProjectionMatrix();
    this.pool.position.x = c.x;
    this.pool.position.z = c.z;
    const ps = Math.max(1, Math.max(size.x, size.z) / 1.6);
    this.pool.scale.setScalar(ps);
  }

  /** Weiche Kontaktschatten unter Füßen, Händen, Hantelscheiben: [{x, z, h, len, wid, rot}] */
  setBlobs(list) {
    while (this.blobs.length < list.length) {
      const m = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: this.blobTex, transparent: true, depthWrite: false, toneMapped: false }));
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 2;
      this.scene.add(m);
      this.blobs.push(m);
    }
    this.blobs.forEach((m, i) => {
      const b = list[i];
      m.visible = !!b;
      if (!b) return;
      const fade = Math.max(0, 1 - b.h / (b.reach || 0.22));
      m.position.set(b.x, 0.0015 + i * 0.0002, b.z);
      m.rotation.z = b.rot || 0;
      const grow = 1 + (1 - fade) * 0.6;
      m.scale.set(b.wid * grow, b.len * grow, 1);
      m.material.opacity = (b.o ?? 0.55) * fade * (this.theme === "dark" ? 1.0 : 0.75);
    });
  }

  resize() {
    const c = this.canvas;
    const w = Math.max(1, c.clientWidth), h = Math.max(1, c.clientHeight);
    if (this._w !== w || this._h !== h || this._pr !== this.renderer.getPixelRatio()) {
      this._w = w; this._h = h; this._pr = this.renderer.getPixelRatio();
      this.renderer.setSize(w, h, false);
      return true;
    }
    return false;
  }

  get width() { return this._w; }
  get height() { return this._h; }

  /** views: [{camera, rect:[x,y,w,h] in CSS-Pixeln von links oben, before()}] */
  render(views) {
    const r = this.renderer, H = this._h;
    const split = views.length > 1;
    r.setScissorTest(split);
    for (const v of views) {
      const [x, y, w, h] = v.rect;
      r.setViewport(x, H - y - h, w, h);
      if (split) r.setScissor(x, H - y - h, w, h);
      if (v.before) v.before();
      r.render(this.scene, v.camera);
    }
    r.setScissorTest(false);
  }

  dispose() { this.renderer.dispose(); }
}
