/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · physics/softskin.js – elastische Haut („Jelly-Haut“)
   Eine physikalische Schicht über der Skelett-Animation. Das Skelett bleibt
   unverändert; berechnet wird nur, wie weit die Haut von ihrer animierten Lage
   abweicht. Zwei Teile:
   1. Kontaktschicht (XPBD, Macklin et al. 2016/2019, nach Ten Minute Physics
      „10 – Soft Bodies“): Jeder Hautpunkt hat Masse und hängt mit einer
      weichen Feder an seiner animierten Lage (Gewebesteifigkeit). Nachbar-
      punkte sind über Membranbedingungen gekoppelt – eine Delle verteilt sich
      daher weich auf die Umgebung. Drückt ein Gerät (Stange, Hantel) oder der
      Boden auf die Haut, wird sie herausgeschoben – höchstens so weit, wie das
      Gewebe dort nachgeben kann (Weichteildicke). Eine Volumenbedingung wölbt
      die Umgebung leicht auf. Nach dem Lösen federt die Haut gedämpft zurück.
   2. Trägheit der Weichteile: je Weichteilregion (Oberschenkel, Gesäß, Bauch,
      Brust, Waden, Oberarm-Rückseite) ein gedämpfter Feder-Masse-Schwinger,
      angetrieben von der tatsächlichen Beschleunigung der Region. Ergebnis:
      leichtes Nachwippen bei Richtungswechseln, keine Gummi-Optik.
   Das Ergebnis (Verschiebung und Normalen-Änderung je Hautpunkt) geht als
   Datentextur an den Shader der Figur und wird nach dem Skinning addiert.
   ───────────────────────────────────────────────────────────────────────────── */
import { DataTexture, RGBAFormat, FloatType, NearestFilter, Matrix3, Matrix4 } from "three";
import { RID } from "./body.js";

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const TEXW = 128;
// Zugabe unter Stoff an dünnen Geräten (Stange Ø 28 mm, Griffe): Der Stoff ist ein Dreiecksnetz mit etwa 2 cm
// Punktabstand. Liegt er um die Stange, verläuft jede Dreieckskante als Sehne bis zu 3–4 mm innerhalb der Rundung;
// die eingedrückte Haut muss hinter diesen Sehnen bleiben, sonst sähe man sie entlang der Stange durch den Stoff.
const CHORD = 0.0025;

/** Shader-Ergänzung (wird vom Muskel-Patch in figure-Materialien eingesetzt) */
export function softShader(sh, U) {
  Object.assign(sh.uniforms, { uSoftOff: U.uSoftOff, uSoftNrm: U.uSoftNrm, uSoftOn: U.uSoftOn });
  sh.vertexShader = sh.vertexShader
    .replace("#include <common>", "#include <common>\nattribute float softIdx;\nuniform sampler2D uSoftOff; uniform sampler2D uSoftNrm; uniform float uSoftOn;\nivec2 softCell() { int i = int(softIdx + 0.5); return ivec2(i % " + TEXW + ", i / " + TEXW + "); }")
    .replace("#include <skinnormal_vertex>", "#include <skinnormal_vertex>\nif (uSoftOn > 0.5) objectNormal = normalize(objectNormal + texelFetch(uSoftNrm, softCell(), 0).xyz);")
    .replace("#include <skinning_vertex>", "#include <skinning_vertex>\nif (uSoftOn > 0.5) transformed += texelFetch(uSoftOff, softCell(), 0).xyz;");
}

export function softUniforms() {
  const dummy = () => { const t = new DataTexture(new Float32Array(4), 1, 1, RGBAFormat, FloatType); t.needsUpdate = true; return t; };
  return { uSoftOff: { value: dummy() }, uSoftNrm: { value: dummy() }, uSoftOn: { value: 0 } };
}

/** Weichteilregionen für das Nachschwingen: Maske je Hautpunkt aus Region, Lage und Gewebedicke */
function jiggleMasks(body) {
  const n = body.n, X = body.rest, Nn = body.restN, R = body.fig.rig.rest, reg = body.region;
  const hipY = R.thighL.p.y, kneeY = R.calfL.p.y, ankleY = R.footL.p.y;
  const defs = [
    { id: "belly", f: (u, x, y, z, nz) => reg[u] === RID.trunk || reg[u] === RID.pelvis ? ss(0.2, 0.6, nz) * band(y, hipY + 0.06, 1.24, 0.05) * (1 - ss(0.1, 0.15, Math.abs(x))) : 0, f0: 6.5, amp: 1 },
    { id: "chestL", f: (u, x, y, z, nz) => reg[u] === RID.trunk && x > 0 ? ss(0.3, 0.7, nz) * band(y, 1.24, 1.4, 0.04) * band(x, 0.02, 0.16, 0.03) : 0, f0: 8, amp: 0.5 },
    { id: "chestR", f: (u, x, y, z, nz) => reg[u] === RID.trunk && x < 0 ? ss(0.3, 0.7, nz) * band(y, 1.24, 1.4, 0.04) * band(-x, 0.02, 0.16, 0.03) : 0, f0: 8, amp: 0.5 },
    { id: "gluteL", f: (u, x, y, z, nz) => (reg[u] === RID.pelvis || reg[u] === RID.thighL) && x > 0 ? ss(-0.2, -0.6, nz) * band(y, hipY - 0.12, hipY + 0.1, 0.04) : 0, f0: 6, amp: 1 },
    { id: "gluteR", f: (u, x, y, z, nz) => (reg[u] === RID.pelvis || reg[u] === RID.thighR) && x < 0 ? ss(-0.2, -0.6, nz) * band(y, hipY - 0.12, hipY + 0.1, 0.04) : 0, f0: 6, amp: 1 },
    { id: "thighL", f: (u, x, y) => reg[u] === RID.thighL ? band(y, kneeY + 0.08, hipY - 0.06, 0.06) : 0, f0: 7, amp: 0.8 },
    { id: "thighR", f: (u, x, y) => reg[u] === RID.thighR ? band(y, kneeY + 0.08, hipY - 0.06, 0.06) : 0, f0: 7, amp: 0.8 },
    { id: "calfL", f: (u, x, y, z, nz) => reg[u] === RID.shinL ? ss(-0.1, -0.5, nz) * band(y, ankleY + 0.12, kneeY - 0.05, 0.05) : 0, f0: 8, amp: 0.6 },
    { id: "calfR", f: (u, x, y, z, nz) => reg[u] === RID.shinR ? ss(-0.1, -0.5, nz) * band(y, ankleY + 0.12, kneeY - 0.05, 0.05) : 0, f0: 8, amp: 0.6 },
    { id: "armL", f: (u, x, y, z, nz) => reg[u] === RID.upperL ? ss(-0.1, -0.5, nz) * band(y, 1.24, 1.38, 0.03) : 0, f0: 8, amp: 0.6 },
    { id: "armR", f: (u, x, y, z, nz) => reg[u] === RID.upperR ? ss(-0.1, -0.5, nz) * band(y, 1.24, 1.38, 0.03) : 0, f0: 8, amp: 0.6 },
  ];
  function band(v, a, b, s) { return ss(a - s, a + s, v) * (1 - ss(b - s, b + s, v)); }
  const out = [];
  for (const d of defs) {
    let m = new Float32Array(n), any = 0;
    for (let u = 0; u < n; u++) {
      const v = d.f(u, X[u * 3], X[u * 3 + 1], X[u * 3 + 2], Nn[u * 3 + 2]);
      m[u] = v * Math.min(1, body.cap[u] / 0.015);
      any += m[u];
    }
    if (any < 1) continue;
    // auf der Haut weichzeichnen (keine harten Ränder)
    const { off, nb } = body.adj;
    let tmp = new Float32Array(n);
    for (let it = 0; it < 6; it++) {
      for (let u = 0; u < n; u++) {
        let s = 0;
        for (let q = off[u]; q < off[u + 1]; q++) s += m[nb[q]];
        const k = off[u + 1] - off[u];
        tmp[u] = k ? 0.5 * m[u] + (0.5 * s) / k : m[u];
      }
      [m, tmp] = [tmp, m];
    }
    const ids = [];
    for (let u = 0; u < n; u++) if (m[u] > 0.02) ids.push(u);
    out.push({ id: d.id, ids: Int32Array.from(ids), w: Float32Array.from(ids.map((u) => m[u] * d.amp)), f0: d.f0, d: new Float64Array(3), v: new Float64Array(3), c: new Float64Array(3), cPrev: new Float64Array(3), vPrev: new Float64Array(3), init: false });
  }
  return out;
}

export class SoftSkin {
  /**
   * body: CpuBody; U: Uniforms der Figur (softUniforms); opts: { substeps }
   */
  constructor(body, U, opts = {}) {
    this.body = body; this.U = U;
    const n = (this.n = body.n);
    this.substeps = opts.substeps || 3;
    this.uc = new Float32Array(n * 3);                  // Kontaktschicht: Abweichung von der animierten Lage (Welt)
    this.vc = new Float32Array(n * 3);                  // … und ihre Geschwindigkeit
    this.u = new Float32Array(n * 3);                   // Gesamtverschiebung (Kontakt + Nachschwingen)
    this.active = new Uint8Array(n);
    this.list = new Int32Array(n); this.nAct = 0;
    this.contact = new Uint8Array(n);                   // in diesem Schritt von einem Körper gehalten
    this.cmask = new Uint32Array(n);                    // welche Körper sind nahe (Bit je Körper)
    this._g = new Float64Array(3);
    this.depth = new Float32Array(n);                   // Eindrücktiefe je Punkt (m), für Anzeige/Prüfung
    this.cloth = new Float32Array(n);                   // Stoffdicke über der Haut (m), gesetzt von der Kleidung
    // Masse und Federsteifigkeit je Punkt: Eigenfrequenz der Gewebeschicht ≈ 9 Hz, Dämpfungsgrad 0,45
    this.m = new Float32Array(n); this.k = new Float32Array(n);
    const omega = 2 * Math.PI * 9;
    for (let u = 0; u < n; u++) {
      const m = 1000 * Math.max(2e-5, body.area[u]) * Math.max(0.004, body.cap[u]);
      this.m[u] = m; this.k[u] = m * omega * omega;
    }
    this.zeta = 0.45; this.omega = omega;
    this.membrane = 7;                                  // Kopplung Nachbarn : Haltefeder (Breite der Delle)
    this.volume = 0.35;                                 // Anteil des eingedrückten Volumens, der als Wölbung erscheint
    this.jig = jiggleMasks(body);
    this.jigOn = true;
    // Datentexturen für den Shader: Verschiebung und Normalen-Änderung im Netzraum der Figur
    const rows = Math.ceil((n + 1) / TEXW);              // ein Leereintrag (Index n) für Netze ohne Haut-Physik
    this.offData = new Float32Array(TEXW * rows * 4); this.nrmData = new Float32Array(TEXW * rows * 4);
    const mk = (d) => { const t = new DataTexture(d, TEXW, rows, RGBAFormat, FloatType); t.minFilter = t.magFilter = NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
    this.texOff = mk(this.offData); this.texNrm = mk(this.nrmData);
    U.uSoftOff.value = this.texOff; U.uSoftNrm.value = this.texNrm;
    // Weltrichtung → Netzraum (die Figur ist im Netz Z-oben, gedreht in die Welt)
    this.toLocal = new Matrix3().setFromMatrix4(new Matrix4().copy(body.mesh.matrixWorld).invert());
    this.nonzero = false;
    this.stats = { active: 0, maxDepth: 0, ms: 0 };
    this._sPrev = new Float32Array(n * 3);
    this._fn = new Float32Array(this.body.tri.length);  // Flächennormalen (verformt)
    this._fn0 = new Float32Array(this.body.tri.length); // … unverformt
    this._dirty = new Uint8Array(n);
    this.enabled = true;
  }

  /** Ein- und Ausschalten. Aus: Die Haut folgt genau dem Skelett (keine Verschiebung im Shader). */
  setEnabled(on) {
    if (this.enabled === on) return;
    this.enabled = on;
    this.reset();
    this.U.uSoftOn.value = 0;                          // eingeschaltet setzt der nächste Schritt wieder 1
  }

  /** Zustand auf Ruhe setzen (nach Sprüngen in der Zeit, Übungswechsel) */
  reset() {
    this.uc.fill(0); this.vc.fill(0); this.u.fill(0); this.active.fill(0); this.nAct = 0;
    for (const J of this.jig) { J.d.fill(0); J.v.fill(0); J.init = false; }
    this._sPrev.set(this.body.x);
    this.offData.fill(0); this.nrmData.fill(0);
    this.texOff.needsUpdate = true; this.texNrm.needsUpdate = true;
    this.nonzero = false;
  }

  /**
   * Einen Zeitschritt rechnen. dt = Animationszeit seit dem letzten Bild (s); colliders: Liste aus colliders.js
   * (mit Lage vorher/nachher). Voraussetzung: body.update() ist für dieses Bild gelaufen.
   */
  step(dt, colliders) {
    const t0 = performance.now();
    const B = this.body, n = this.n, S1 = B.x, S0 = this._sPrev, NR = B.nrm;
    if (!this.enabled || dt <= 0) { this._sPrev.set(S1); return; }
    // 1. aktive Punkte: nahe an einem Körper (je Punkt Maske der nahen Körper), oder noch ausgelenkt/in Bewegung
    const act = this.active, list = this.list, cm = this.cmask, UC = this.uc, VC = this.vc;
    const nc = Math.min(colliders.length, 31), REST_U = 5e-5, REST_V = 5e-4;
    let na = 0;
    for (let u = 0; u < n; u++) {
      let on = 0, m = 0;
      const o = u * 3;
      if (B.cap[u] >= 0.003) {
        const r = 0.03 + this.cloth[u];
        for (let c = 0; c < nc; c++) if (colliders[c].skin && colliders[c].near(S1[o], S1[o + 1], S1[o + 2], r)) m |= 1 << c;
        if (m) on = 1;
        else if (Math.abs(UC[o]) + Math.abs(UC[o + 1]) + Math.abs(UC[o + 2]) > REST_U || Math.abs(VC[o]) + Math.abs(VC[o + 1]) + Math.abs(VC[o + 2]) > REST_V) on = 3;
      }
      cm[u] = m; act[u] = on;
      if (on) list[na++] = u;
    }
    // eine Nachbarschaftsschicht dazu (Rand der Delle bewegt sich mit)
    const { off, nb } = B.adj;
    const base = na;
    for (let i = 0; i < base; i++) {
      const u = list[i];
      for (let q = off[u]; q < off[u + 1]; q++) { const v = nb[q]; if (!act[v] && B.cap[v] >= 0.003) { act[v] = 2; cm[v] = 0; list[na++] = v; } }
    }
    this.nAct = na;
    this.depth.fill(0);
    let maxDepth = 0;
    if (na) {
      const h = dt / this.substeps, M = this.m, K = this.k, A = B.area, g = this._g;
      const damp = Math.exp(-2 * this.zeta * this.omega * h);
      for (let s = 1; s <= this.substeps; s++) {
        const tau = s / this.substeps;
        for (let c = 0; c < colliders.length; c++) colliders[c].at(tau);
        // Vorhersage
        for (let i = 0; i < na; i++) { const o = list[i] * 3; UC[o] += VC[o] * h; UC[o + 1] += VC[o + 1] * h; UC[o + 2] += VC[o + 2] * h; }
        // Haltefeder zur animierten Lage (XPBD, nachgiebig)
        const prevU = this._prevU || (this._prevU = new Float32Array(n * 3));
        for (let i = 0; i < na; i++) {
          const u = list[i], o = u * 3;
          prevU[o] = UC[o] - VC[o] * h; prevU[o + 1] = UC[o + 1] - VC[o + 1] * h; prevU[o + 2] = UC[o + 2] - VC[o + 2] * h;
          const w = 1 / M[u], a = 1 / (K[u] * h * h), f = w / (w + a);
          UC[o] -= UC[o] * f; UC[o + 1] -= UC[o + 1] * f; UC[o + 2] -= UC[o + 2] * f;
        }
        // Membran: Unterschied der Verschiebungen benachbarter Punkte klein halten (inaktive Punkte = fest)
        for (let i = 0; i < na; i++) {
          const u = list[i], wu = 1 / M[u];
          for (let q = off[u]; q < off[u + 1]; q++) {
            const v = nb[q];
            if (act[v] && v < u) continue;
            const wv = act[v] ? 1 / M[v] : 0;
            const kk = this.membrane * 0.5 * (K[u] + K[v]);
            const a = 1 / (kk * h * h), den = wu + wv + a;
            const ou = u * 3, ov = v * 3;
            for (let c = 0; c < 3; c++) {
              const C = UC[ov + c] - UC[ou + c], l = -C / den;
              UC[ou + c] -= wu * l; if (wv) UC[ov + c] += wv * l;
            }
          }
        }
        // Kontakt: Haut aus Stange, Hantel und Boden schieben – auf kürzestem Weg aus dem Körper (Gewebe wird
        // dorthin gedrückt, wohin die Oberfläche des Geräts zeigt); höchstens so weit, wie das Gewebe nachgeben kann
        let V = 0, Asum = 0;
        for (let i = 0; i < na; i++) {
          const u = list[i], o = u * 3, mk = cm[u];
          this.contact[u] = 0;
          const sx = S0[o] + (S1[o] - S0[o]) * tau, sy = S0[o + 1] + (S1[o + 1] - S0[o + 1]) * tau, sz = S0[o + 2] + (S1[o + 2] - S0[o + 2]) * tau;
          const nx = NR[o], ny = NR[o + 1], nz = NR[o + 2];
          if (mk) {
            let px = sx + UC[o], py = sy + UC[o + 1], pz = sz + UC[o + 2];
            let pushed = 0;
            for (let c = 0; c < nc; c++) {
              if (!(mk & (1 << c))) continue;
              const C = colliders[c], th = this.cloth[u];
              const d = C.pushOut(px, py, pz, th > 0 && C.kind === "capsule" ? th + CHORD : th, g);
              if (d <= 0) continue;
              // Haut wird nie nach außen gezogen: zeigt der Ausweg vom Körper weg (Gerät gleitet über die Haut
              // oder steckt schon tiefer als sein Radius), bleibt nur der Anteil entlang der Oberfläche
              let mx = g[0] * d, my = g[1] * d, mz = g[2] * d;
              const mn = mx * nx + my * ny + mz * nz;
              if (mn > 0) { mx -= mn * nx; my -= mn * ny; mz -= mn * nz; }
              px += mx; py += my; pz += mz;
              pushed = 1;
            }
            if (pushed) {
              // nicht tiefer als das Gewebe nachgeben kann (darunter liegt Knochen: dann bleibt eine sichtbare
              // Durchdringung → die Kollisionsprüfung meldet sie); seitliches Verschieben ebenso begrenzt
              let dx = px - sx, dy = py - sy, dz = pz - sz;
              const cap = B.cap[u], lim = -cap;
              let dn = dx * nx + dy * ny + dz * nz;
              if (dn < lim) { dx -= (dn - lim) * nx; dy -= (dn - lim) * ny; dz -= (dn - lim) * nz; dn = lim; }
              const tx = dx - dn * nx, ty = dy - dn * ny, tz = dz - dn * nz, tl = Math.hypot(tx, ty, tz);
              if (tl > cap) { const f = cap / tl - 1; dx += tx * f; dy += ty * f; dz += tz * f; }
              UC[o] = dx; UC[o + 1] = dy; UC[o + 2] = dz;
              this.contact[u] = 1;
              const dd = -dn;
              if (dd > this.depth[u]) this.depth[u] = dd;
              if (dd > maxDepth) maxDepth = dd;
            }
          }
          V += A[u] * (UC[o] * nx + UC[o + 1] * ny + UC[o + 2] * nz);
          if (!this.contact[u] && act[u] === 1) Asum += A[u] * A[u] / M[u];
        }
        // Volumen: eingedrücktes Gewebe wölbt die Umgebung (Punkte ohne Kontakt) leicht auf
        if (V < 0 && Asum > 0) {
          const l = (-V * this.volume) / Asum / this.substeps;
          for (let i = 0; i < na; i++) {
            const u = list[i];
            if (this.contact[u] || act[u] !== 1) continue;
            const o = u * 3, k = (l * A[u]) / M[u];
            UC[o] += NR[o] * k; UC[o + 1] += NR[o + 1] * k; UC[o + 2] += NR[o + 2] * k;
          }
        }
        // Geschwindigkeit, Dämpfung
        for (let i = 0; i < na; i++) {
          const o = list[i] * 3;
          VC[o] = ((UC[o] - prevU[o]) / h) * damp; VC[o + 1] = ((UC[o + 1] - prevU[o + 1]) / h) * damp; VC[o + 2] = ((UC[o + 2] - prevU[o + 2]) / h) * damp;
        }
      }
      // Punkte, die zur Ruhe gekommen sind (unter 0,05 mm), wieder genau auf die animierte Lage
      for (let i = 0; i < na; i++) {
        const o = list[i] * 3;
        if (Math.abs(UC[o]) + Math.abs(UC[o + 1]) + Math.abs(UC[o + 2]) < REST_U && Math.abs(VC[o]) + Math.abs(VC[o + 1]) + Math.abs(VC[o + 2]) < REST_V) { UC[o] = UC[o + 1] = UC[o + 2] = 0; VC[o] = VC[o + 1] = VC[o + 2] = 0; }
      }
    }
    // 2. Nachschwingen je Weichteilregion (gedämpfter Schwinger, angetrieben von der Beschleunigung der Region)
    this._jiggle(dt);
    // 3. Gesamtverschiebung, Texturen
    this._compose(colliders);
    this._sPrev.set(S1);
    this.stats.active = na; this.stats.maxDepth = maxDepth; this.stats.ms = performance.now() - t0;
  }

  _jiggle(dt) {
    const S = this.body.x;
    for (const J of this.jig) {
      const c = J.c;
      c.fill(0);
      let wsum = 0;
      for (let i = 0; i < J.ids.length; i++) { const o = J.ids[i] * 3, w = J.w[i]; c[0] += S[o] * w; c[1] += S[o + 1] * w; c[2] += S[o + 2] * w; wsum += w; }
      for (let k = 0; k < 3; k++) c[k] /= wsum;
      if (!J.init || dt <= 0 || !this.jigOn) {
        J.cPrev.set(c); J.vPrev.fill(0); J.init = true;
        if (!this.jigOn) { J.d.fill(0); J.v.fill(0); }
        continue;
      }
      const om = 2 * Math.PI * J.f0, zeta = 0.3;
      const vel = [0, 0, 0], acc = [0, 0, 0];
      for (let k = 0; k < 3; k++) { vel[k] = (c[k] - J.cPrev[k]) / dt; acc[k] = (vel[k] - J.vPrev[k]) / dt; }
      // Beschleunigungen begrenzen (Sprünge in der Zeit, erste Bilder)
      const al = Math.hypot(acc[0], acc[1], acc[2]);
      if (al > 40) for (let k = 0; k < 3; k++) acc[k] *= 40 / al;
      const sub = Math.max(1, Math.ceil(dt / 0.004)), h = dt / sub;
      for (let i = 0; i < sub; i++) for (let k = 0; k < 3; k++) {
        J.v[k] += (-om * om * J.d[k] - 2 * zeta * om * J.v[k] - acc[k]) * h;
        J.d[k] += J.v[k] * h;
      }
      const dl = Math.hypot(J.d[0], J.d[1], J.d[2]);
      if (dl > 0.006) for (let k = 0; k < 3; k++) J.d[k] *= 0.006 / dl;
      J.cPrev.set(c);
      for (let k = 0; k < 3; k++) J.vPrev[k] = vel[k];
    }
  }

  _compose(colliders) {
    const n = this.n, U = this.u, UC = this.uc, B = this.body;
    U.set(UC);
    let jig = false;
    for (const J of this.jig) {
      if (Math.abs(J.d[0]) + Math.abs(J.d[1]) + Math.abs(J.d[2]) < 1e-6) continue;
      jig = true;
      for (let i = 0; i < J.ids.length; i++) { const o = J.ids[i] * 3, w = J.w[i]; U[o] += J.d[0] * w; U[o + 1] += J.d[1] * w; U[o + 2] += J.d[2] * w; }
    }
    // Wo ein Gerät (oder der Boden) anliegt, hält es das Gewebe fest: Das Nachschwingen darf die Haut dort nicht
    // nach außen schieben – sonst drückte es sie in die Stange und durch den Stoff, den die Stange an die Haut
    // presst. Auswärts gerichteter Anteil ab 2 cm Abstand zum Gerät (abzüglich Stoffdicke) ganz frei, darunter
    // weich ausgeblendet, bis 4 mm ganz gesperrt.
    if (jig && colliders && this.nAct) {
      const list = this.list, cm = this.cmask, S = B.x, NR = B.nrm, nc = Math.min(colliders.length, 31);
      for (let i = 0; i < this.nAct; i++) {
        const u = list[i], mk = cm[u];
        if (!mk) continue;
        const o = u * 3, nx = NR[o], ny = NR[o + 1], nz = NR[o + 2];
        const jn = (U[o] - UC[o]) * nx + (U[o + 1] - UC[o + 1]) * ny + (U[o + 2] - UC[o + 2]) * nz;
        if (jn <= 0) continue;
        const px = S[o] + UC[o], py = S[o + 1] + UC[o + 1], pz = S[o + 2] + UC[o + 2];
        let gap = Infinity;
        for (let c = 0; c < nc; c++) if (mk & (1 << c)) gap = Math.min(gap, colliders[c].sdf(px, py, pz, 0));
        const k = 1 - ss(0.004, 0.02, gap - this.cloth[u]);
        if (k <= 0) continue;
        const r = jn * k;
        U[o] -= nx * r; U[o + 1] -= ny * r; U[o + 2] -= nz * r;
      }
    }
    // Welche Punkte weichen ab? Diese und ihre Nachbarn brauchen neue Normalen.
    const dirty = this._dirty, { off, nb } = B.adj;
    dirty.fill(0);
    let any = false;
    for (let u = 0; u < n; u++) {
      const o = u * 3;
      if (Math.abs(U[o]) + Math.abs(U[o + 1]) + Math.abs(U[o + 2]) > 1e-6) {
        any = true; dirty[u] = 1;
        for (let q = off[u]; q < off[u + 1]; q++) if (!dirty[nb[q]]) dirty[nb[q]] = 2;
      }
    }
    if (!any && !this.nonzero) return;
    this.nonzero = any;
    const OD = this.offData, ND = this.nrmData, L = this.toLocal.elements;
    OD.fill(0); ND.fill(0);
    if (any) {
      // Flächennormalen verformt/unverformt für Dreiecke an veränderten Punkten
      const T = B.tri, X = B.x, FN = this._fn, F0 = this._fn0, vt = B.vt;
      const face = (t, def, out) => {
        const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
        const ax = X[a] + (def ? U[a] : 0), ay = X[a + 1] + (def ? U[a + 1] : 0), az = X[a + 2] + (def ? U[a + 2] : 0);
        const bx = X[b] + (def ? U[b] : 0) - ax, by = X[b + 1] + (def ? U[b + 1] : 0) - ay, bz = X[b + 2] + (def ? U[b + 2] : 0) - az;
        const cx = X[c] + (def ? U[c] : 0) - ax, cy = X[c + 1] + (def ? U[c + 1] : 0) - ay, cz = X[c + 2] + (def ? U[c + 2] : 0) - az;
        out[t * 3] = by * cz - bz * cy; out[t * 3 + 1] = bz * cx - bx * cz; out[t * 3 + 2] = bx * cy - by * cx;
      };
      const done = this._doneT || (this._doneT = new Uint32Array(T.length / 3));
      const stamp = (this._stamp = (this._stamp || 0) + 1);
      for (let u = 0; u < n; u++) {
        if (!dirty[u]) continue;
        let x1 = 0, y1 = 0, z1 = 0, x0 = 0, y0 = 0, z0 = 0;
        for (let q = vt.off[u]; q < vt.off[u + 1]; q++) {
          const t = vt.list[q];
          if (done[t] !== stamp) { face(t, true, FN); face(t, false, F0); done[t] = stamp; }
          x1 += FN[t * 3]; y1 += FN[t * 3 + 1]; z1 += FN[t * 3 + 2];
          x0 += F0[t * 3]; y0 += F0[t * 3 + 1]; z0 += F0[t * 3 + 2];
        }
        const l1 = 1 / (Math.hypot(x1, y1, z1) || 1), l0 = 1 / (Math.hypot(x0, y0, z0) || 1);
        const dx = x1 * l1 - x0 * l0, dy = y1 * l1 - y0 * l0, dz = z1 * l1 - z0 * l0;
        const o = u * 4;
        ND[o] = L[0] * dx + L[3] * dy + L[6] * dz; ND[o + 1] = L[1] * dx + L[4] * dy + L[7] * dz; ND[o + 2] = L[2] * dx + L[5] * dy + L[8] * dz;
        const p = u * 3, ux = U[p], uy = U[p + 1], uz = U[p + 2];
        OD[o] = L[0] * ux + L[3] * uy + L[6] * uz; OD[o + 1] = L[1] * ux + L[4] * uy + L[7] * uz; OD[o + 2] = L[2] * ux + L[5] * uy + L[8] * uz;
      }
    }
    this.texOff.needsUpdate = true; this.texNrm.needsUpdate = true;
    this.U.uSoftOn.value = this.enabled ? 1 : 0;
  }
}
