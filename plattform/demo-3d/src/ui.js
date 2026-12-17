/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · ui.js – Bedienoberfläche
   Baut Reiter, Phasenliste, Zeitleiste, Muskel-Legende, Fehlerauswahl und
   Schalter auf und meldet jede Eingabe an die Steuerung (main.js). Kennt kein
   3D: Darstellung und Logik bleiben getrennt.
   ───────────────────────────────────────────────────────────────────────────── */
import { MUSCLES } from "./exercises/common.js";

const $ = (id) => document.getElementById(id);
const num = (x, d = 1) => x.toFixed(d).replace(".", ",");
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/** Segment-Schalter füllen: items [[wert, text], …] */
export function fillSeg(root, items, onPick) {
  root.textContent = "";
  for (const [v, label] of items) {
    const b = el("button", null, label);
    b.type = "button";
    b.dataset.v = v;
    b.setAttribute("aria-pressed", "false");
    root.appendChild(b);
  }
  root.onclick = (e) => { const b = e.target.closest("button[data-v]"); if (b) onPick(b.dataset.v); };
}
export function markSeg(root, v) {
  for (const b of root.querySelectorAll("button[data-v]")) b.setAttribute("aria-pressed", String(b.dataset.v === String(v)));
}

export class UI {
  /** h: Rückmeldungen an die Steuerung (onExercise, onPlay, onRestart, onSpeed, onScrub…, onPhase, …) */
  constructor(h) {
    this.h = h;
    this.e = {};
    for (const id of ["exTabs", "stage", "labBText", "phaseNow", "views", "camReset", "hint", "loader", "ldTitle", "ldBar", "ldSub", "ldRetry",
      "btnPlay", "btnRestart", "prog", "progFill", "progSegs", "progThumb", "progHalves", "time", "speed", "exName", "exSub", "halfLabel",
      "phases", "loopBar", "loopStop", "cue", "musOn", "musList", "cmpOn", "faults", "faultText", "figSeg", "qSeg", "qInfo"]) this.e[id] = $(id);
    this.ex = null;
    this.pi = -2;
    this.half = -2;
    this._bind();
  }

  _bind() {
    const { e, h } = this;
    e.btnPlay.onclick = () => h.onPlay();
    e.btnRestart.onclick = () => h.onRestart();
    e.loopStop.onclick = () => h.onStopLoop();
    e.camReset.onclick = () => h.onCamReset();
    e.musOn.onchange = () => h.onMuscles(e.musOn.checked);
    e.cmpOn.onchange = () => h.onCompare(e.cmpOn.checked);
    e.ldRetry.onclick = () => h.onRetry();
    e.exTabs.onclick = (ev) => { const b = ev.target.closest("button[data-id]"); if (b) h.onExercise(b.dataset.id); };
    e.exTabs.onkeydown = (ev) => {
      if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
      const tabs = [...e.exTabs.children], i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      const n = tabs[(i + (ev.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
      n.focus();
      h.onExercise(n.dataset.id);
    };
    e.phases.onclick = (ev) => { const b = ev.target.closest("button[data-i]"); if (b) h.onPhase(+b.dataset.i); };
    e.faults.onclick = (ev) => { const b = ev.target.closest("button[data-id]"); if (b) h.onFault(b.dataset.id); };
    fillSeg(e.speed, [["0.25", "25 %"], ["0.5", "50 %"], ["0.75", "75 %"], ["1", "100 %"]], (v) => h.onSpeed(+v));
    fillSeg(e.views, [["schraeg", "Standard"], ["vorn", "Vorne"], ["seite", "Seite"], ["hinten", "Hinten"]], (v) => h.onView(v));
    fillSeg(e.qSeg, [["auto", "Auto"], ["hoch", "Hoch"], ["mittel", "Mittel"], ["niedrig", "Niedrig"]], (v) => h.onQuality(v));

    // Zeitleiste: ziehen, tippen, Tastatur
    const P = e.prog;
    const tAt = (x) => { const r = P.getBoundingClientRect(); return Math.min(1, Math.max(0, (x - r.left) / r.width)); };
    P.addEventListener("pointerdown", (ev) => {
      if (ev.button > 0) return;
      P.setPointerCapture(ev.pointerId);
      this.dragging = true;
      h.onScrubStart();
      h.onScrub(tAt(ev.clientX));
    });
    P.addEventListener("pointermove", (ev) => { if (this.dragging) h.onScrub(tAt(ev.clientX)); });
    const end = () => { if (this.dragging) { this.dragging = false; h.onScrubEnd(); } };
    P.addEventListener("pointerup", end);
    P.addEventListener("pointercancel", end);
    P.addEventListener("lostpointercapture", end);
    P.addEventListener("keydown", (ev) => {
      const k = ev.key;
      if (k === "ArrowRight" || k === "ArrowUp") { ev.preventDefault(); h.onStep(ev.shiftKey ? 0.5 : 0.1); }
      else if (k === "ArrowLeft" || k === "ArrowDown") { ev.preventDefault(); h.onStep(ev.shiftKey ? -0.5 : -0.1); }
      else if (k === "Home") { ev.preventDefault(); h.onRestart(); }
    });
  }

  setExercises(list, activeId) {
    const t = this.e.exTabs;
    t.textContent = "";
    t.setAttribute("role", "tablist");
    for (const ex of list) {
      const b = el("button", "tab", ex.info.short);
      b.type = "button";
      b.dataset.id = ex.info.id;
      b.setAttribute("role", "tab");
      t.appendChild(b);
    }
    this.markExercise(activeId);
  }

  markExercise(id) {
    for (const b of this.e.exTabs.children) {
      const on = b.dataset.id === id;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      // nur die Reiterleiste verschieben (scrollIntoView würde auch die Seite oder den Rahmen bewegen)
      if (on) { const t = this.e.exTabs; t.scrollTo({ left: b.offsetLeft - (t.clientWidth - b.offsetWidth) / 2, behavior: this.ex ? "smooth" : "auto" }); }
    }
  }

  /** Neue Übung: Texte, Phasenliste, Zeitleiste, Muskeln, Fehlerbilder */
  setExercise(ex) {
    this.ex = ex;
    const { e } = this;
    const I = ex.info, D = I.duration, half = I.half || 0, span = half || D;
    e.exName.textContent = I.name;
    e.exSub.textContent = I.sub;
    this.markExercise(I.id);
    e.phases.textContent = "";
    ex.phases.forEach((p, i) => {
      const li = el("li"), b = el("button", "ph");
      b.type = "button";
      b.dataset.i = i;
      b.title = "Diese Phase wiederholen";
      b.append(el("span", "ph-n", String(i + 1)), el("span", "ph-name", p.name), el("span", "ph-d", num(p.t1 - p.t0) + " s"), el("i", "ph-bar"));
      li.appendChild(b);
      e.phases.appendChild(li);
    });
    // Zeitleiste mit Phasengrenzen (beim Ausfallschritt: zwei Durchgänge)
    e.progSegs.textContent = "";
    e.progHalves.textContent = "";
    const reps = half ? Math.round(D / half) : 1;
    for (let r = 0; r < reps; r++) {
      ex.phases.forEach((p, i) => {
        if (i === 0 && r === 0) return;
        const m = el("i", i === 0 ? "half" : null);
        m.style.left = (((r * span + p.t0) / D) * 100).toFixed(3) + "%";
        e.progSegs.appendChild(m);
      });
      if (half && I.halves) e.progHalves.appendChild(el("span", null, (I.halvesShort || I.halves)[r] || ""));
    }
    e.prog.setAttribute("aria-valuemax", num(D));
    // Muskeln: Haupt- und Hilfsmuskeln
    e.musList.textContent = "";
    this.mus = [];
    for (const [ids, tag] of [[I.primary, "Haupt"], [I.secondary, null]]) {
      for (const id of ids) {
        const M = MUSCLES.find((m) => m.id === id);
        if (!M) continue;
        const li = el("li", "mu"), n = el("span", "mu-n", M.name), mtr = el("span", "mtr"), fill = el("i");
        if (tag) n.appendChild(el("em", null, tag));
        n.appendChild(el("small", null, M.latin));
        mtr.appendChild(fill);
        li.append(n, mtr);
        e.musList.appendChild(li);
        this.mus.push({ id, fill, v: -1 });
      }
    }
    // Fehlerbilder
    e.faults.textContent = "";
    for (const f of ex.faults) {
      const b = el("button", "chip", f.name);
      b.type = "button";
      b.dataset.id = f.id;
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", "false");
      e.faults.appendChild(b);
    }
    this.pi = -2;
    this.half = -2;
    this.setLoop(null);
  }

  /** Laufende Anzeige: Zeitleiste, aktuelle Phase, Hinweistext */
  setTime(t, D, pi, half, k) {
    const { e, ex } = this;
    if (!ex) return;
    const f = Math.min(1, t / D) * 100;
    e.progFill.style.width = f.toFixed(2) + "%";
    e.progThumb.style.left = f.toFixed(2) + "%";
    e.prog.setAttribute("aria-valuenow", num(t));
    e.prog.setAttribute("aria-valuetext", num(t) + " von " + num(D) + " Sekunden");
    e.time.textContent = num(t) + " / " + num(D) + " s";
    const btns = e.phases.querySelectorAll(".ph");
    if (pi !== this.pi || half !== this.half) {
      btns.forEach((b, i) => { b.classList.toggle("on", i === pi); if (i !== pi) b.querySelector(".ph-bar").style.width = "0"; });
      const p = ex.phases[pi];
      if (p) {
        const H = ex.info.halves ? ex.info.halves[half] : "";
        e.phaseNow.textContent = "";
        e.phaseNow.append(el("span", null, p.name), el("small", null, `Phase ${pi + 1} von ${ex.phases.length}` + (H ? " · " + H : "")));
        e.cue.textContent = "";
        e.cue.append(el("b", null, `Phase ${pi + 1}: ${p.name}`), document.createTextNode(p.cue));
      }
      e.halfLabel.textContent = ex.info.halves ? ex.info.halves[half] || "" : "";
      this.pi = pi;
      this.half = half;
    }
    if (btns[pi]) btns[pi].querySelector(".ph-bar").style.width = (Math.min(1, Math.max(0, k)) * 100).toFixed(1) + "%";
  }

  setLoop(i) {
    this.loopIdx = i;
    this.e.loopBar.hidden = i == null;
    this.e.phases.querySelectorAll(".ph").forEach((b, j) => {
      b.classList.toggle("loop", j === i);
      b.title = j === i ? "Wiederholung beenden" : "Diese Phase wiederholen";
      b.setAttribute("aria-pressed", String(j === i));
    });
  }

  setPlaying(on) {
    const b = this.e.btnPlay;
    b.classList.toggle("paused", !on);
    b.setAttribute("aria-label", on ? "Pausieren" : "Abspielen");
  }

  setSpeed(v) { markSeg(this.e.speed, v); }
  setView(v) { markSeg(this.e.views, v); }
  setCamMoved(on) { this.e.camReset.hidden = !on; }

  setHint(text) {
    const h = this.e.hint;
    h.textContent = text;
    h.classList.toggle("off", !text);
  }

  /** Muskelaktivität (0…1) als Balken */
  setMuscleLevels(act) {
    for (const m of this.mus || []) {
      const v = Math.round(Math.max(0, Math.min(1, act[m.id] || 0)) * 100);
      if (v !== m.v) { m.v = v; m.fill.style.clipPath = `inset(0 ${100 - v}% 0 0)`; }
    }
  }
  setMuscles(on) { this.e.musOn.checked = on; }

  setCompare(on, fault) {
    const { e } = this;
    e.cmpOn.checked = on;
    for (const b of e.faults.children) b.setAttribute("aria-checked", String(!!fault && b.dataset.id === fault.id));
    e.faultText.textContent = on && fault ? fault.text : "";
    e.labBText.textContent = fault ? "Fehler: " + fault.name : "Fehler";
    e.stage.classList.toggle("cmp", on);
  }

  setFigures(list, active) {
    fillSeg(this.e.figSeg, list, (v) => this.h.onFigure(v));
    markSeg(this.e.figSeg, active);
  }
  setFigure(v) { markSeg(this.e.figSeg, v); }

  setQuality(choice, tier, fps) {
    markSeg(this.e.qSeg, choice);
    const names = { hoch: "Hoch", mittel: "Mittel", niedrig: "Niedrig" };
    let t = choice === "auto" ? `Automatisch gewählt: ${names[tier]}.` : `Fest eingestellt: ${names[tier]}.`;
    if (fps) t += ` Zuletzt gemessen: ${Math.round(fps)} Bilder pro Sekunde.`;
    if (choice === "auto") t += " Bei ruckelnder Wiedergabe schaltet die Demo selbst eine Stufe herunter.";
    this.e.qInfo.textContent = t;
  }

  /** Ladeanzeige: loaded/total in Bytes; total 0 = unbestimmt */
  loading(title, loaded = 0, total = 0, fmt) {
    const { e } = this;
    e.loader.classList.remove("done");
    e.loader.hidden = false;
    e.ldRetry.hidden = true;
    e.ldTitle.textContent = title;
    const bar = e.ldBar.parentElement;
    bar.classList.toggle("busy", !total);
    e.ldBar.style.width = total ? ((100 * loaded) / total).toFixed(1) + "%" : "";
    e.ldSub.textContent = total ? `${fmt(loaded)} von ${fmt(total)}` : "Bitte einen Moment Geduld.";
  }
  loaded() { this.e.loader.classList.add("done"); }
  fail(title, msg, retry = true) {
    const { e } = this;
    e.loader.classList.remove("done");
    e.ldTitle.textContent = title;
    e.ldBar.parentElement.classList.remove("busy");
    e.ldBar.style.width = "0";
    e.ldSub.textContent = msg;
    e.ldRetry.hidden = !retry;
  }

  setSplit(mode) { this.e.stage.dataset.split = mode; }
  fade(on) { this.e.stage.classList.toggle("fading", on); }
}
