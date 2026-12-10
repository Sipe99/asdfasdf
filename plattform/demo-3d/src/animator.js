/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · animator.js – Zeitsteuerung der Bewegung
   Abspielen, Pause, Tempo (sanft überblendet), Springen ohne Sprung (die Zeit
   läuft in einer kurzen, ruckfreien Bewegung zum Ziel), Phasen-Wiederholung,
   Ziehen am Fortschrittsbalken. t = Zeit im Bewegungszyklus, T = fortlaufende
   Zeit für Atmung, Lidschlag und Mikrobewegungen.
   ───────────────────────────────────────────────────────────────────────────── */
import { mj, clamp } from "./pose.js";

export class Animator {
  constructor() {
    this.t = 0;
    this.T = 0;
    this.dur = 1;
    this.speed = 1;
    this.targetSpeed = 1;
    this.playing = true;
    this.tween = null;
    this.loop = null;                                 // Phasen-Wiederholung {t0, t1, state, v, h}
    this.scrub = null;
  }

  setDuration(d) { this.dur = d; this.t = 0; this.tween = null; this.loop = null; this.scrub = null; }
  wrap(x) { const D = this.dur; return ((x % D) + D) % D; }
  setSpeed(s) { this.targetSpeed = s; }
  play() { this.playing = true; this.scrub = null; }
  pause() { this.playing = false; }
  toggle() { this.playing ? this.pause() : this.play(); }

  /** Zeitpunkt ruckfrei ansteuern (kürzester Weg im Zyklus, außer direct) */
  seekTo(target, opts = {}) {
    let d = target - this.t;
    if (!opts.direct) { const D = this.dur; if (d > D / 2) d -= D; if (d < -D / 2) d += D; }
    const dur = opts.dur || clamp(0.35 + Math.abs(d) * 0.3, 0.35, 1.1);
    this.tween = { from: this.t, delta: d, el: 0, dur, then: opts.then };
  }

  /** Phase wiederholen: hinfahren, Phase abspielen, kurz halten, zurück, erneut */
  loopPhase(t0, t1) {
    this.loop = { t0, t1, state: "go", v: 0, h: 0 };
    this.playing = true;
    this.seekTo(t0, { then: () => { if (this.loop) this.loop.state = "play"; } });
  }
  stopLoop() { this.loop = null; }

  restart() { this.loop = null; this.seekTo(0, { then: () => { this.playing = true; } }); }

  scrubTo(t) { this.playing = false; this.tween = null; this.loop = null; this.scrub = clamp(t, 0, this.dur - 1e-4); }
  endScrub() { this.scrub = null; }

  /** dt in s; liefert true, wenn sich die Pose ändert */
  update(dt) {
    dt = Math.min(dt, 0.1);
    this.speed += (this.targetSpeed - this.speed) * (1 - Math.exp(-dt * 5));
    let moved = false;
    if (this.scrub != null) {
      const k = 1 - Math.exp(-dt * 16);
      const d = this.scrub - this.t;
      if (Math.abs(d) > 1e-4) { this.t = this.wrap(this.t + d * k); moved = true; this.T += Math.abs(d * k); }
    } else if (this.tween) {
      const tw = this.tween;
      tw.el += dt;
      this.t = this.wrap(tw.from + tw.delta * mj(tw.el / tw.dur));
      this.T += dt;
      moved = true;
      if (tw.el >= tw.dur) { this.tween = null; if (tw.then) tw.then(); }
    } else if (this.playing) {
      moved = true;
      this.T += dt * this.speed;
      const L = this.loop;
      if (!L) this.t = this.wrap(this.t + dt * this.speed);
      else if (L.state === "play") {
        L.v += (dt * this.speed) / Math.max(0.2, L.t1 - L.t0);
        this.t = L.t0 + (L.t1 - L.t0) * mj(Math.min(1, L.v));
        if (L.v >= 1) { L.state = "hold"; L.h = 0; }
      } else if (L.state === "hold") {
        L.h += dt;
        if (L.h > 0.7) { L.state = "back"; this.seekTo(L.t0, { direct: true, dur: clamp((L.t1 - L.t0) * 0.45, 0.45, 0.9), then: () => { if (this.loop) { this.loop.state = "rest"; this.loop.h = 0; } } }); }
      } else if (L.state === "rest") {
        L.h += dt;
        if (L.h > 0.3) { L.state = "play"; L.v = 0; }
      }
    }
    return moved;
  }
}
