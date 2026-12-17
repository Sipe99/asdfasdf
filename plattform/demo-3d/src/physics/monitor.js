/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · physics/monitor.js – Kollisionsprüfung
   Prüft je Bild die Haut, so wie die Animation sie vorgibt (unverformt), gegen
   Geräte, Boden, den eigenen Körper und – falls angezogen – die Kleidung.
   Jede Berührung wird eingeordnet:
     Berührung      – Abstand unter 0,5 mm
     Druckkontakt   – Eindringen bis zur Weichteildicke der Stelle: so weit gibt
                      die elastische Haut nach (softskin.js) – normal, kein Fehler
     Durchdringung  – tiefer, als das Gewebe nachgeben kann: Fehler
   Geräte werden zwischen zwei Bildern in Teilschritten verfolgt (Lage vorher →
   nachher), damit schnelle Bewegungen nicht unbemerkt durch den Körper gehen.
   Dünne Formen (Stange, Griffe) werden gegen Hautdreiecke geprüft, nicht nur
   gegen Hautpunkte – sonst könnten sie zwischen zwei Punkten hindurchrutschen.
   Körper gegen Körper: Hash-Gitter über alle Hautpunkte; ein Punkt gilt als
   eingedrungen, wenn er hinter der Tangentialebene des nächsten Punkts einer
   anderen Körperregion liegt. An Gelenken (Falten) wird nicht geprüft.
   ───────────────────────────────────────────────────────────────────────────── */
import { REGIONS, RID, ADJACENT, JOINT } from "./body.js";
import { HashGrid, segTriDist2 } from "./geom.js";

export const CLS = { FREI: 0, BERUEHRUNG: 1, DRUCK: 2, FEHLER: 3 };
const TOL = 0.002;                // Messtoleranz über der erlaubten Tiefe (m)
const TOUCH = 0.0005;             // bis hierhin „Berührung“
const TAUS = [0.25, 0.5, 0.75, 1], ONE = [1];
const SELF_R = 0.03;              // Suchradius Körper gegen Körper
// Gelenkzone je Gelenk (m): innerhalb liegen Hautfalten, die beim Beugen normal sind (Ellbogen und Knie
// ganz gebeugt: Unterarm liegt am Bizeps, Wade am Oberschenkel; Achsel bei anliegendem Arm; Fußrücken am
// Schienbein, wenn das Sprunggelenk stark gebeugt ist – weiches Gewebe auf weichem Gewebe)
const JZONE = { neck: 0.1, armL: 0.16, armR: 0.16, foreL: 0.17, foreR: 0.17, handL: 0.07, handR: 0.07, thighL: 0.15, thighR: 0.15, calfL: 0.17, calfR: 0.17, footL: 0.1, footR: 0.1, spine0: 0.16 };

const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export class CollisionMonitor {
  constructor(body, soft) {
    this.body = body; this.soft = soft;
    const n = body.n;
    // erlaubte Eindrücktiefe je Hautpunkt: Weichteildicke; Hände (Griff, Handballen) 5 mm
    this.allow = new Float32Array(n);
    for (let u = 0; u < n; u++) {
      const r = body.region[u];
      this.allow[u] = r === RID.handL || r === RID.handR ? 0.005 : body.cap[u];
    }
    // Gelenklage in Ruhe (für die Faltenzone)
    const R = body.fig.rig.rest;
    this.jointRest = {};
    for (const j of new Set(Object.values(JOINT))) if (R[j]) this.jointRest[j] = R[j].p.clone();
    // Körper gegen Körper: gleichmäßig verteilte Auswahl der Hautpunkte (etwa ein Punkt je 2,2 cm),
    // damit die Prüfung je Bild schnell bleibt; Abweichung der Tangentialebene dabei unter etwa 2 mm
    const cell = 0.022, seen = new Set(), sel = [];
    for (let u = 0; u < n; u++) {
      const o = u * 3, k = Math.floor(body.rest[o] / cell) + "," + Math.floor(body.rest[o + 1] / cell) + "," + Math.floor(body.rest[o + 2] / cell);
      if (seen.has(k)) continue;
      seen.add(k); sel.push(u);
    }
    this.sel = Int32Array.from(sel);
    this.selPos = new Float32Array(sel.length * 3);
    this.grid = new HashGrid(SELF_R, sel.length);
    this.slice = 0;
    this._selfMem = [];
    this.cand = new Int32Array(n);
    this._mv = new Float64Array(3);
    // Dreiecke, zwischen deren Ecken eine Stange (Ø 28 mm) hindurchpassen könnte: längste Kante (Ruhe)
    const T = body.tri, X = body.rest, nt = T.length / 3;
    this.triEdge = new Float32Array(nt);
    for (let t = 0; t < nt; t++) {
      const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3;
      const e = (i, j) => Math.hypot(X[i] - X[j], X[i + 1] - X[j + 1], X[i + 2] - X[j + 2]);
      this.triEdge[t] = Math.max(e(a, b), e(b, c), e(c, a));
    }
    this.triStamp = new Uint32Array(nt); this.stamp = 0;
    this.enabled = true;
    this.selfCheck = true;
    this.result = this._empty();
    this.stats = { ms: 0, equip: 0, self: 0, cloth: 0 };
  }

  _empty() {
    return { level: 0, count: [0, 0, 0, 0], worst: null, pairs: new Map() };
  }

  /** Teilergebnis r in res übernehmen */
  _merge(res, r) {
    for (let c = 0; c < 4; c++) res.count[c] += r.count[c];
    const w = r.worst, W = res.worst;
    if (w && (!W || w.cls > W.cls || (w.cls === W.cls && w.excess > W.excess))) { res.worst = w; res.level = Math.max(res.level, w.cls); }
    for (const [k, p] of r.pairs) {
      const q = res.pairs.get(k);
      if (!q) res.pairs.set(k, { ...p });
      else { if (p.depth > q.depth) { q.depth = p.depth; q.allow = p.allow; } q.cls = Math.max(q.cls, p.cls); }
    }
  }

  /** Ergebnis einer Stelle einordnen; kind: equip | floor | body | cloth */
  _rate(res, kind, depth, allow, info) {
    if (depth < -0.002) return;
    const cls = depth <= TOUCH ? CLS.BERUEHRUNG : depth <= allow + TOL ? CLS.DRUCK : CLS.FEHLER;
    res.count[cls]++;
    const excess = depth - allow;
    const w = res.worst;
    if (!w || cls > w.cls || (cls === w.cls && excess > w.excess)) {
      res.worst = { cls, kind, depth, allow, excess, ...info, pos: info.pos ? info.pos.slice() : null };
      res.level = Math.max(res.level, cls);
    }
    // Übersicht je Paar (für die Anzeige); key: Zahl aus Art, Gegenstand und Region
    const key = info.key;
    const p = res.pairs.get(key);
    if (!p) res.pairs.set(key, { kind, a: info.a, b: info.b, via: info.via || null, depth, allow, cls });
    else if (depth > p.depth) { p.depth = depth; p.allow = allow; p.cls = Math.max(p.cls, cls); }
    else p.cls = Math.max(p.cls, cls);
  }

  /**
   * Prüfen (nach body.update und colliders.update dieses Bildes, vor der Haut-Physik).
   * cols: Formen aus colliders.js; first: erstes Bild nach einem Sprung (keine Bahn vorher).
   */
  check(cols, first = false) {
    const t0 = performance.now();
    const res = this._empty();
    const st = this.stats;
    if (this.enabled) {
      cols.forEach((c, ci) => { if (c.kind === "plane") this._floor(res); else this._equip(c, res, first, ci); });
      for (const c of cols) c.at(1);
      const t1 = performance.now();
      if (this.selfCheck) {
        const rs = this._empty();
        this._self(rs);
        this._selfMem.push(rs); if (this._selfMem.length > 3) this._selfMem.shift();
        for (const r of this._selfMem) this._merge(res, r);
      }
      st.equip = t1 - t0; st.self = performance.now() - t1; st.cloth = 0;
    }
    this.result = res;
    st.ms = performance.now() - t0;
    return res;
  }

  /** Kleidung prüfen (nach dem Stoffschritt dieses Bildes) und ins Ergebnis übernehmen */
  checkCloth(cloth) {
    if (!this.enabled) return;
    const t0 = performance.now(), res = this.result;
    cloth.check((kind, depth, allow, info) => this._rate(res, kind, depth, allow, info));
    this.stats.cloth = performance.now() - t0;
    this.stats.ms += this.stats.cloth;
  }

  _equip(c, res, first, ci) {
    const B = this.body, X = B.x, XP = B.xPrev, n = B.n, cloth = this.soft.cloth, cand = this.cand, reg = B.region;
    let nc = 0;
    for (let u = 0; u < n; u++) { const o = u * 3; if (c.near(X[o], X[o + 1], X[o + 2], 0.03 + cloth[u])) cand[nc++] = u; }
    if (!nc) return;
    const pos = [0, 0, 0], what = c.name, part = c.part, mv = this._mv;
    c.moved(mv);
    // Hautpunkte, in Teilschritten zwischen dem letzten und diesem Bild – wenn sich Haut und Gerät
    // gegeneinander merklich bewegt haben (sonst genügt die aktuelle Lage)
    for (let i = 0; i < nc; i++) {
      const u = cand[i], o = u * 3;
      const rel = Math.abs(X[o] - XP[o] - mv[0]) + Math.abs(X[o + 1] - XP[o + 1] - mv[1]) + Math.abs(X[o + 2] - XP[o + 2] - mv[2]);
      const taus = first || rel < 0.003 ? ONE : TAUS;
      let worst = -1, wt = 1;
      for (const tau of taus) {
        c.at(tau);
        const x = XP[o] + (X[o] - XP[o]) * tau, y = XP[o + 1] + (X[o + 1] - XP[o + 1]) * tau, z = XP[o + 2] + (X[o + 2] - XP[o + 2]) * tau;
        const d = -c.sdf(x, y, z, cloth[u]);
        if (d > worst) { worst = d; wt = tau; pos[0] = x; pos[1] = y; pos[2] = z; }
      }
      if (worst > -0.002) this._rate(res, "equip", worst, this.allow[u], { key: ci * 32 + reg[u], a: what, part, b: reg[u], pos, tau: wt, u });
    }
    // Hautdreiecke gegen dünne Formen (Kapseln): Abstand Achse ↔ Dreieck in der aktuellen Lage und auf halbem Weg
    if (c.kind !== "capsule") return;
    const T = B.tri, vt = B.vt, S = this.triStamp, big = 1.4 * c.r, TE = this.triEdge;
    for (const tau of first ? [1] : [0.5, 1]) {
      const st = ++this.stamp;
      c.at(tau);
      const C = c.c;
      for (let i = 0; i < nc; i++) {
        const u = cand[i];
        for (let q = vt.off[u]; q < vt.off[u + 1]; q++) {
          const t = vt.list[q];
          if (S[t] === st) continue;
          S[t] = st;
          // kleine Dreiecke (Hände, fein unterteilte Stellen) sind durch die Punktprüfung abgedeckt
          if (TE[t] < big) continue;
          const a = T[t * 3], b = T[t * 3 + 1], d = T[t * 3 + 2];
          const P = (k, j) => XP[k * 3 + j] + (X[k * 3 + j] - XP[k * 3 + j]) * tau;
          const ax = P(a, 0), ay = P(a, 1), az = P(a, 2), bx = P(b, 0), by = P(b, 1), bz = P(b, 2), dx = P(d, 0), dy = P(d, 1), dz = P(d, 2);
          const dist = Math.sqrt(segTriDist2(C[0], C[1], C[2], C[3], C[4], C[5], ax, ay, az, bx, by, bz, dx, dy, dz));
          const ext = (cloth[a] + cloth[b] + cloth[d]) / 3;
          const depth = dist === 0 ? c.r + ext + 0.005 : c.r + ext - dist;
          if (depth < -0.002) continue;
          const allow = Math.min(this.allow[a], this.allow[b], this.allow[d]);
          pos[0] = (ax + bx + dx) / 3; pos[1] = (ay + by + dy) / 3; pos[2] = (az + bz + dz) / 3;
          this._rate(res, "equip", depth, allow, { key: ci * 32 + reg[a], a: what, part, b: reg[a], pos, tau, tri: t, through: dist === 0 });
        }
      }
    }
  }

  _floor(res) {
    const B = this.body, X = B.x, n = B.n, cloth = this.soft.cloth, pos = [0, 0, 0];
    for (let u = 0; u < n; u++) {
      const o = u * 3, y = X[o + 1] - cloth[u];
      if (y > 0.002) continue;
      pos[0] = X[o]; pos[1] = X[o + 1]; pos[2] = X[o + 2];
      this._rate(res, "floor", -y, this.allow[u], { key: 2048 + B.region[u], a: "Boden", b: B.region[u], pos, tau: 1, u });
    }
  }

  /** Körper gegen Körper (Auswahl der Hautpunkte, Gitter jedes Bild neu) */
  _self(res) {
    const B = this.body, X = B.x, NR = B.nrm, reg = B.region, rest = B.rest, G = this.grid;
    const sel = this.sel, ns = sel.length, SP = this.selPos, pos = [0, 0, 0];
    for (let i = 0; i < ns; i++) { const o = sel[i] * 3; SP[i * 3] = X[o]; SP[i * 3 + 1] = X[o + 1]; SP[i * 3 + 2] = X[o + 2]; }
    G.build(SP, ns);
    // je Bild ein Drittel der Punkte (nach drei Bildern alle); Funde gelten drei Bilder lang (Anzeige ohne Flackern)
    const k0 = this.slice;
    this.slice = (this.slice + 1) % 3;
    for (let i = k0; i < ns; i += 3) {
      const u = sel[i], o = u * 3, ru = reg[u];
      G.query(X[o], X[o + 1], X[o + 2], SELF_R);
      let best = SELF_R * SELF_R, bv = -1;
      for (let q = 0; q < G.qN; q++) {
        const v = sel[G.qIds[q]], rv = reg[v];
        if (rv === ru) continue;
        const ov = v * 3, dx = X[o] - X[ov], dy = X[o + 1] - X[ov + 1], dz = X[o + 2] - X[ov + 2], d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= best) continue;
        const key = ru * 32 + rv;
        if (ADJACENT.has(key)) {
          const j = JOINT[key], J = this.jointRest[j], zr = JZONE[j] || 0.12;
          if (J) {
            const du = Math.hypot(rest[o] - J.x, rest[o + 1] - J.y, rest[o + 2] - J.z), dv = Math.hypot(rest[ov] - J.x, rest[ov + 1] - J.y, rest[ov + 2] - J.z);
            if (du < zr && dv < zr) continue;
          }
        }
        best = d2; bv = v;
      }
      if (bv < 0) continue;
      const ov = bv * 3;
      const s = (X[o] - X[ov]) * NR[ov] + (X[o + 1] - X[ov + 1]) * NR[ov + 1] + (X[o + 2] - X[ov + 2]) * NR[ov + 2];
      // Stoff zwischen zwei Körperteilen zählt hier nicht: er wird zusammengedrückt, und wie tief sich die
      // Weichteile eindrücken, hängt nicht davon ab, ob die Figur angezogen ist
      const depth = -s;
      if (depth < -0.002) continue;
      // nur echte Gegenflächen (Normalen zeigen nicht in dieselbe Richtung)
      if (NR[o] * NR[ov] + NR[o + 1] * NR[ov + 1] + NR[o + 2] * NR[ov + 2] > 0.5) continue;
      pos[0] = X[o]; pos[1] = X[o + 1]; pos[2] = X[o + 2];
      const rb = reg[bv], lo = Math.min(ru, rb), hi = Math.max(ru, rb);
      this._rate(res, "body", depth, this.allow[u] + this.allow[bv], { key: 1024 + lo * 32 + hi, a: REGIONS[ru].nom, part: null, b: rb, pos, tau: 1, u, v: bv, ra: ru });
    }
  }

  /**
   * Meldung zum schlimmsten Fund. ctx: { exName, phase, phaseCount, phaseName, t, fault } – fault: aktives Fehlerbild
   * (Testfall mit eigener Ursache oder Technikfehler).
   */
  message(ctx) {
    const w = this.result.worst;
    if (!w || w.cls !== CLS.FEHLER) return null;
    const reg = REGIONS[w.b];
    const mm = (x) => (x * 1000).toFixed(0).replace(".", ",");
    let line, cause;
    if (w.kind === "equip") {
      line = `${w.a} durchdringt ${reg.acc}.`;
      cause = w.through ? `Die ${w.part || w.a} liegt vollständig in der Haut (Achse schneidet die Hautoberfläche).` : `Die ${w.part || w.a} ragt ${mm(w.depth)} mm in die Haut; das Gewebe gibt dort nur etwa ${mm(w.allow)} mm nach.`;
      cause += w.tau < 1 ? " Gefunden zwischen zwei Bildern (Bahnprüfung): schnelle Bewegung durch den Körper." : " Die Bahn des Geräts in der Animation führt durch den Körper.";
    } else if (w.kind === "floor") {
      line = `${cap1(reg.nom)} durchdringt den Boden.`;
      cause = `Die Pose führt ${mm(w.depth)} mm unter den Boden (erlaubt etwa ${mm(w.allow)} mm Weichteile).`;
    } else if (w.kind === "body") {
      line = `${cap1(w.a)} durchdringt ${reg.acc}.`;
      cause = `Zwei Körperteile überschneiden sich um ${mm(w.depth)} mm – mehr, als die Weichteile beider Stellen nachgeben (etwa ${mm(w.allow)} mm). Ursache ist die Pose: Gelenkwinkel oder Abstand stimmen hier nicht.`;
    } else if (w.kind === "cloth") {
      line = `${cap1(w.nom || w.a)} liegt unter der Haut (${reg.nom}).`;
      cause = `Ein Stoffpunkt liegt ${mm(w.depth)} mm unter der Hautoberfläche – die Stoffsimulation hat den Stoff hier nicht vor der Haut gehalten (sehr schnelle Bewegung oder zwischen zwei Körperteilen eingeklemmter Stoff).`;
    } else if (w.kind === "clothBody") {
      line = `${cap1(reg.nom)} drückt durch ${w.nom || w.a}.`;
      cause = `Ein anderes Körperteil liegt ${mm(w.depth)} mm tief im Stoff – mehr, als die Weichteile dort nachgeben (etwa ${mm(w.allow)} mm). Ursache ist die Pose: Die Körperteile kommen sich hier zu nah.`;
    } else if (w.kind === "clothEquip") {
      line = `${w.a} durchdringt ${w.nom || w.via} (${reg.nom}).`;
      cause = `${cap1(w.a)} ragt ${mm(w.depth)} mm in den Stoff; zusammengedrückt bleiben nur etwa ${mm(w.allow)} mm. Die Bahn des Geräts führt hier durch Kleidung und Körper.`;
    } else if (w.kind === "clothFloor") {
      line = `${cap1(w.nom || w.a)} liegt unter dem Boden.`;
      cause = `Ein Stoffpunkt liegt ${mm(w.depth)} mm unter dem Boden.`;
    } else if (w.kind === "clothLayer") {
      line = `${cap1(w.nom || w.a)} ist unter ${w.under || "die Hose"} geraten.`;
      cause = `Das Oberteil liegt ${mm(w.depth)} mm unter der Hose – die Lagen (Oberteil über der Hose) haben sich vertauscht.`;
    } else {
      line = `${w.a} durchdringt ${reg.acc}.`;
      cause = w.cause || `Stoff liegt ${mm(w.depth)} mm unter der Haut.`;
    }
    if (ctx.fault && ctx.fault.cause) cause = ctx.fault.cause + " " + cause;
    else if (ctx.fault) cause += ` Aktives Fehlerbild: „${ctx.fault.name}“.`;
    return {
      title: "KOLLISIONSFEHLER",
      line,
      ex: `Übung: ${ctx.exName}.`,
      phase: `Phase: ${ctx.phase} von ${ctx.phaseCount}${ctx.phaseName ? " (" + ctx.phaseName + ")" : ""}.`,
      at: `Zeitpunkt: ${ctx.t.toFixed(2).replace(".", ",")} s · Tiefe ${mm(w.depth)} mm, erlaubt ${mm(w.allow)} mm.`,
      cause: `Ursache: ${cause}`,
      pos: w.pos,
      key: w.kind + ":" + w.a + ":" + w.b,
    };
  }

  /** Kurze Übersicht der Kontakte (für die Anzeige im Physik-Bereich) */
  summary(max = 3) {
    const list = [...this.result.pairs.values()].filter((p) => p.cls >= CLS.BERUEHRUNG).sort((a, b) => b.cls - a.cls || b.depth - a.depth);
    const kind = ["", "Berührung", "Druckkontakt", "Durchdringung"];
    return list.slice(0, max).map((p) => {
      const b = REGIONS[p.b].nom;
      const mm = Math.max(0, p.depth * 1000).toFixed(0);
      const amount = p.cls >= CLS.DRUCK ? `, ${mm} mm (${p.kind === "clothEquip" ? "Stoff" : "Weichteile"} ${(p.allow * 1000).toFixed(0)} mm)` : "";
      let who = `${p.a} – ${b}`;
      if (p.kind === "clothEquip") who = `${p.a} – ${b} (über ${p.via})`;
      else if (p.kind === "clothBody") who = `${cap1(b)} – ${p.a}`;
      else if (p.kind === "clothFloor") who = `${p.a} – Boden`;
      else if (p.kind === "clothLayer") who = `${p.a} – ${p.via}`;
      else if (p.kind === "cloth") who = `${p.a} – Haut (${b})`;
      return { cls: p.cls, text: `${who}: ${kind[p.cls]}${amount}` };
    });
  }
}
