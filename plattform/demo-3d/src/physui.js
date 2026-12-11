/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · physui.js – Bedienung der Körperphysik
   Schalter für elastische Haut und Kollisionsprüfung, Liste der aktuellen
   Kontakte (Berührung / Druckkontakt / Durchdringung), Rechenzeit, Testfall
   „Kollision erzwingen“ und die Kollisionsmeldung auf der Bühne. Kennt kein
   3D und keine Physik: Alles kommt fertig aufbereitet aus main.js.
   ───────────────────────────────────────────────────────────────────────────── */
const $ = (id) => document.getElementById(id);
const num = (x, d = 1) => x.toFixed(d).replace(".", ",");

export class PhysUI {
  /** h: { onSkin(on), onCheck(on), onTest(on), onContinue() } */
  constructor(h) {
    this.h = h;
    this.e = {};
    for (const id of ["physSkin", "physCheck", "physList", "physPerf", "physTest", "physTestNote", "testChip",
      "colErr", "colErrLine", "colErrEx", "colErrPh", "colErrAt", "colErrCause", "colWhy", "colGo", "colOff", "stage"]) this.e[id] = $(id);
    const e = this.e;
    e.physSkin.onchange = () => h.onSkin(e.physSkin.checked);
    e.physCheck.onchange = () => h.onCheck(e.physCheck.checked);
    e.physTest.onclick = () => h.onTest(e.physTest.getAttribute("aria-pressed") !== "true");
    e.colGo.onclick = () => h.onContinue();
    e.colOff.onclick = () => h.onCheck(false);
    this._list = null;
    this._shown = null;
  }

  /** s: { skin, check, test, testName } */
  setState(s) {
    const e = this.e;
    e.physSkin.checked = s.skin;
    e.physCheck.checked = s.check;
    e.physTest.setAttribute("aria-pressed", String(s.test));
    e.physTest.textContent = s.test ? "Testfall beenden" : "Test: Kollision erzwingen";
    e.physTest.disabled = !s.check && !s.test;
    e.physTestNote.textContent = s.test
      ? `Aktiv: „${s.testName}“. Die Bewegung ist absichtlich falsch programmiert – die Prüfung muss anhalten und die Stelle zeigen.`
      : s.check ? "Spielt eine absichtlich falsch programmierte Bewegung ab, an der die Prüfung anschlagen muss." : "Erst die Kollisionsprüfung einschalten.";
    e.testChip.hidden = !s.test;
    e.testChip.textContent = s.test ? "Testfall: " + s.testName.replace(/^Test:\s*/, "") : "";
  }

  /** groups: [{ title, items: [{ cls, text }] }] – nur bei Änderung neu aufbauen */
  setContacts(groups) {
    const key = JSON.stringify(groups);
    if (key === this._list) return;
    this._list = key;
    const ul = this.e.physList;
    ul.textContent = "";
    for (const g of groups) {
      if (g.title) { const h = document.createElement("li"); h.className = "ct-h"; h.textContent = g.title; ul.appendChild(h); }
      if (!g.items.length) { const li = document.createElement("li"); li.className = "ct ct-0"; li.innerHTML = "<i></i><span></span>"; li.lastChild.textContent = g.off ? "Prüfung ausgeschaltet" : "Kein Kontakt mit Gerät, Boden oder eigenem Körper"; ul.appendChild(li); }
      for (const it of g.items) {
        const li = document.createElement("li");
        li.className = "ct ct-" + it.cls;
        li.innerHTML = "<i></i><span></span>";
        li.lastChild.textContent = it.text;
        ul.appendChild(li);
      }
    }
  }

  /** ms: Rechenzeit je Bild; parts: { skin, check } */
  setPerf(ms, parts) {
    const e = this.e.physPerf;
    if (ms == null) { e.textContent = ""; e.title = ""; return; }
    e.textContent = `${num(ms)} ms je Bild`;
    e.title = `Elastische Haut ${num(parts.skin)} ms · Kollisionsprüfung ${num(parts.check)} ms`;
  }

  /** Kollisionsmeldung zeigen (msg aus monitor.message) oder ausblenden (null); focus: „Weiter“ fokussieren
      (nur beim Anhalten der Wiedergabe, nicht beim Ziehen an der Zeitleiste) */
  error(msg, focus = false) {
    const e = this.e;
    if (!msg) { if (this._shown) { e.colErr.hidden = true; e.stage.classList.remove("has-err"); this._shown = null; } return; }
    const k = [msg.line, msg.ex, msg.phase, msg.at, msg.cause].join("|");
    if (k === this._shown) return;
    const first = !this._shown;
    this._shown = k;
    e.colErrLine.textContent = msg.line;
    e.colErrEx.textContent = msg.ex;
    e.colErrPh.textContent = msg.phase;
    e.colErrAt.textContent = msg.at;
    e.colErrCause.textContent = msg.cause.replace(/^Ursache:\s*/, "");      // Überschrift „Ursache“ steht schon darüber
    if (first) {
      // Ursache auf breiten Bühnen gleich offen, auf dem Telefon aufklappbar (sonst verdeckt die Meldung die Figur)
      e.colWhy.open = e.stage.clientWidth >= 640 && e.stage.clientHeight >= 420;
      e.colErr.hidden = false;
      e.stage.classList.add("has-err");
      if (focus) e.colGo.focus({ preventScroll: true });
    }
  }
}
