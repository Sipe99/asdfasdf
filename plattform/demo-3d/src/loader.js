/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · loader.js – Dateien laden mit Fortschritt in Bytes
   ───────────────────────────────────────────────────────────────────────────── */
let manifest = null;

/** Erwartete Dateigrößen (für den Fortschrittsbalken, falls der Server keine Länge sendet) */
export async function loadManifest() {
  if (manifest) return manifest;
  try { manifest = await (await fetch("assets/manifest.json")).json(); } catch { manifest = {}; }
  return manifest;
}

/** Lädt alle Dateien parallel; onProgress(geladen, gesamt) in Bytes. Ergebnis: ArrayBuffers in Reihenfolge. */
export async function fetchAll(urls, onProgress) {
  const man = await loadManifest();
  const total = urls.reduce((s, u) => s + (man[u] || 0), 0);
  const got = new Array(urls.length).fill(0);
  let expected = total;
  const report = () => onProgress && onProgress(got.reduce((a, b) => a + b, 0), expected);
  report();
  return Promise.all(urls.map(async (u, i) => {
    const res = await fetch(u);
    if (!res.ok) throw new Error(u + ": HTTP " + res.status);
    const len = +res.headers.get("content-length") || man[u] || 0;
    if (!man[u] && len) { expected += len; }
    if (!res.body || !res.body.getReader) {
      const b = await res.arrayBuffer();
      got[i] = b.byteLength; report();
      return b;
    }
    const reader = res.body.getReader(), parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); n += value.length; got[i] = n; report();
    }
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out.buffer;
  }));
}

export const fmtBytes = (b) => (b >= 1e6 ? (b / 1e6).toFixed(1).replace(".", ",") + " MB" : Math.round(b / 1e3) + " KB");
