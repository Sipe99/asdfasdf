/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · physics/world.js – Physik eines Darstellers
   Verbindet Hautoberfläche (body.js), elastische Haut (softskin.js), Geräte-
   formen (colliders.js), Kleidung (cloth.js) und Kollisionsprüfung
   (monitor.js). Wird nach jeder neuen Pose mit der vergangenen Animations-
   zeit aufgerufen: Zeitlupe läuft auch in der Physik langsamer, Pause hält
   alles an, Sprünge in der Zeit setzen die Physik in Ruhelage zurück.
   ───────────────────────────────────────────────────────────────────────────── */
import { BufferAttribute } from "three";
import { CpuBody } from "./body.js";
import { SoftSkin } from "./softskin.js";
import { ActorColliders } from "./colliders.js";
import { CollisionMonitor } from "./monitor.js";

export class ActorPhysics {
  constructor(actor, opts = {}) {
    this.actor = actor;
    const fig = actor.fig;
    this.body = new CpuBody(fig);
    // Shader-Zuordnung: gezeichneter Punkt → Hautpunkt (Kopf und andere Netze: Leereintrag ohne Verschiebung)
    const B = this.body, zero = B.n;
    for (const m of fig.meshes) {
      const g = m.geometry, n = g.attributes.position.count;
      if (m === B.mesh) g.setAttribute("softIdx", new BufferAttribute(Float32Array.from(B.renderId), 1));
      else g.setAttribute("softIdx", new BufferAttribute(new Float32Array(n).fill(zero), 1));
    }
    this.soft = new SoftSkin(B, actor.mus.U, { substeps: opts.skinSubsteps || 3 });
    this.cols = new ActorColliders(actor);
    this.monitor = new CollisionMonitor(B, this.soft);
    this.needReset = true;
    this.stats = { ms: 0, monMs: 0, skinMs: 0 };
  }

  /** Physik zurücksetzen (nächster Schritt beginnt in Ruhelage) */
  reset() { this.needReset = true; }

  /** dt: vergangene Animationszeit (s, ≥ 0) */
  step(dt) {
    const t0 = performance.now();
    const first = this.needReset;
    this.body.update(first);
    const cols = this.cols.update(first);
    // Kollisionsprüfung auf der unverformten Haut (so, wie die Animation sie vorgibt)
    this.monitor.check(cols, first);
    this.stats.monMs = this.monitor.stats.ms;
    if (first) {
      // Neustart: Haut in Ruhe, dann kurz einschwingen lassen (Delle bildet sich auch im Standbild)
      this.soft.reset();
      for (let i = 0; i < 6; i++) this.soft.step(0.05, cols);
      this.needReset = false;
      dt = 0;
    }
    if (dt > 0) this.soft.step(Math.min(dt, 1 / 20), cols);
    this.stats.skinMs = this.soft.stats.ms;
    this.stats.ms = performance.now() - t0;
  }
}
