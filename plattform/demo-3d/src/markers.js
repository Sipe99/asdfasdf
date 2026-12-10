/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · markers.js – Hinweise, die an Körperstellen haften
   (z. B. „Knie kippt nach innen“): HTML-Beschriftung mit Punkt und Linie,
   je Bild auf die Bildschirmposition des 3D-Punkts gesetzt.
   ───────────────────────────────────────────────────────────────────────────── */
import { Vector3 } from "three";

const _v = new Vector3();

export class Markers {
  constructor(root) {
    this.root = root;
    this.items = [];
  }

  /** list: [[schlüssel, text], …] */
  set(list) {
    this.root.textContent = "";
    this.items = (list || []).map(([key, text], i) => {
      const el = document.createElement("div");
      el.className = "mk" + (text ? "" : " mk-dot");
      el.innerHTML = `<span class="mk-dot-i"></span>${text ? `<span class="mk-line"></span><span class="mk-txt"></span>` : ""}`;
      if (text) el.querySelector(".mk-txt").textContent = text;
      el.style.setProperty("--d", i * 80 + "ms");
      this.root.appendChild(el);
      return { key, el };
    });
  }

  /** points: {schlüssel: Vector3}, camera, rect [x,y,w,h] in CSS-Pixeln (Bühne) */
  update(points, camera, rect) {
    const [x0, y0, w, h] = rect;
    for (const it of this.items) {
      const p = points && points[it.key];
      if (!p) { it.el.style.opacity = "0"; continue; }
      _v.copy(p).project(camera);
      const vis = _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05;
      const sx = x0 + (_v.x * 0.5 + 0.5) * w, sy = y0 + (-_v.y * 0.5 + 0.5) * h;
      it.el.style.opacity = vis ? "" : "0";
      // Beschriftung zur Bildmitte hin ausrichten, damit sie nicht aus dem Bild läuft
      const left = sx > x0 + w * 0.55;
      it.el.classList.toggle("mk-left", left);
      it.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
    }
  }
}
