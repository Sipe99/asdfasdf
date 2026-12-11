/* ─────────────────────────────────────────────────────────────────────────────
   3D-Übungsdemo · Ausfallschritt nach vorn (im Wechsel rechts/links)
   Biomechanik: Schrittlänge folgt aus der Endstellung (vorderes Schienbein fast
   senkrecht, vorderer Oberschenkel waagrecht, hinteres Knie knapp über dem
   Boden, hintere Ferse angehoben). Das Becken bewegt sich auf einer festen Bahn;
   der Schrittfuß setzt mit der Ferse auf, rollt ab und drückt sich beim Zurück-
   gehen über den Ballen ab. Hände an der Hüfte.
   ───────────────────────────────────────────────────────────────────────────── */
import { V, AX, qa, DEG, clamp, lerp, mj, ramp, stance, footBlobs, wobble, blink, headQ, sideSign, smoothSteps } from "./common.js";
import { twoBone } from "../pose.js";

const HALF = 4.0, DUR = 8.0;

export const info = {
  id: "lunge",
  name: "Ausfallschritt",
  short: "Ausfallschritt",
  sub: "Körpergewicht · im Wechsel rechts und links",
  duration: DUR,
  half: HALF,
  halves: ["rechtes Bein vorn", "linkes Bein vorn"],
  halvesShort: ["rechts", "links"],                 // Beschriftung unter der Fortschrittsleiste
  camera: { az: -72, el: 6 },
  primary: ["quads", "glutes"],
  secondary: ["hams", "calves", "core"],
};

export const phases = [
  { id: "start", name: "Ausgangsposition", t0: 0, t1: 0.4, cue: "Hüftbreit stehen, Hände an der Hüfte, Oberkörper aufrecht." },
  { id: "step", name: "Schritt nach vorn", t0: 0.4, t1: 1.1, cue: "Großer Schritt nach vorn, die Ferse setzt zuerst auf." },
  { id: "down", name: "Absenken", t0: 1.1, t1: 2.0, cue: "Gerade nach unten sinken. Hintere Ferse hebt sich, Oberkörper bleibt aufrecht." },
  { id: "bottom", name: "Tiefste Position", t0: 2.0, t1: 2.3, cue: "Vorderes Knie über dem Sprunggelenk, hinteres Knie knapp über dem Boden." },
  { id: "up", name: "Hochdrücken", t0: 2.3, t1: 3.0, cue: "Über die vordere Ferse kraftvoll hoch und zurück drücken." },
  { id: "back", name: "Zurück in den Stand", t0: 3.0, t1: HALF, cue: "Vorderen Fuß zurücksetzen, aufrecht stehen. Danach Seitenwechsel." },
];

const BASE = { backHeel: 56, backKnee: 0.115, backThigh: 4, frontShin: 7, lean: 7, valgus: 0, qLand: 0.4 };

/** Testfall für die Kollisionsprüfung: das hintere Knie geht in der Tiefe 3 cm unter den Boden */
export const testFault = {
  id: "test", name: "Test: Knie im Boden", p: { backKnee: -0.03 }, test: true, marks: [],
  cause: "Testfall „Kollision erzwingen“: Das hintere Knie ist absichtlich unter dem Boden programmiert.",
};

export const faults = [
  {
    id: "valgus", name: "Vorderes Knie kippt nach innen", p: { valgus: 24 },
    marks: [["kneeF", "Knie kippt nach innen"]],
    text: "Das vordere Knie fällt nach innen über den großen Zeh. Hüfte und Gesäß stabilisieren zu wenig. Knie über dem zweiten Zeh halten, langsamer werden.",
  },
  {
    id: "short", name: "Schritt zu kurz", p: { frontShin: 30, backKnee: 0.27, backThigh: -12, backHeel: 62 },
    marks: [["kneeF", "Knie weit vor den Zehen"]],
    text: "Bei zu kurzem Schritt schiebt sich das vordere Knie weit nach vorn, die Last liegt auf Knie und Vorfuß, das hintere Knie kommt nicht tief. Größeren Schritt machen.",
  },
  {
    id: "lean", name: "Oberkörper kippt nach vorn", p: { lean: 30 },
    marks: [["chest", "Oberkörper fällt nach vorn"]],
    text: "Der Oberkörper kippt nach vorn, die Last wandert in den unteren Rücken und das Gleichgewicht wird instabil. Brust aufrecht, Blick nach vorn.",
  },
];

/** Fortschritt 0 (Stand) … 1 (tiefste Position) innerhalb einer Hälfte */
export function progressAt(u) {
  if (u < 0.4) return 0;
  if (u < 2.0) return mj((u - 0.4) / 1.6);
  if (u < 2.3) return 1;
  if (u < 3.85) return 1 - mj((u - 2.3) / 1.55);
  return 0;
}

const caches = new Map();

function geometry(P, prm, F) {
  const key = JSON.stringify(prm) + F;
  const c = caches.get(key);
  if (c && c.P === P) return c;
  const rig = P.rig, L1 = rig.len.thighL, L2 = rig.len.calfL, hx = rig.rest.thighL.p.x;
  const Bk = F === "R" ? "L" : "R";
  const feet0 = stance(P, { x: 0.105, z: -0.12, out: 8 });
  // Stand
  const aF = P.footXform(F, feet0[F]).ankle, aB = P.footXform(Bk, feet0[Bk]).ankle;
  const z0 = (aF.z + aB.z) / 2 + 0.025;
  const dx0 = hx - Math.abs(aF.x);
  const y0 = aF.y + Math.sqrt((0.993 * (L1 + L2)) ** 2 - dx0 * dx0 - (z0 - aF.z) ** 2);
  // Endstellung hinten: Ferse hoch, Knie auf Höhe backKnee, Oberschenkel um backThigh° vor der Senkrechten
  const Ab = P.footXform(Bk, { ...feet0[Bk], pitch: prm.backHeel }).ankle;
  const dyK = prm.backKnee - Ab.y;
  const Kb = V(Ab.x, prm.backKnee, Ab.z + Math.sqrt(Math.max(0, L2 * L2 - dyK * dyK)));
  const dxH = sideSign(Bk) * hx - Kb.x, Lv = Math.sqrt(L1 * L1 - dxH * dxH);
  const g = prm.backThigh * DEG;
  const pelvis1 = V(0, Kb.y + Lv * Math.cos(g), Kb.z + Lv * Math.sin(g));
  // Endstellung vorn: flacher Fuß, Schienbein frontShin° nach vorn, Oberschenkel verbindet Knie und Hüfte
  const th = prm.frontShin * DEG, ankleY = P.m[F].ankle.y;
  const kx = aF.x, dxF = sideSign(F) * hx - kx, LvF = Math.sqrt(L1 * L1 - dxF * dxF);
  const Ky = ankleY + L2 * Math.cos(th);
  const sinD = clamp((pelvis1.y - Ky) / LvF, -1, 1);
  const Kf = V(kx, Ky, pelvis1.z + LvF * Math.sqrt(1 - sinD * sinD));
  const Af = V(kx, ankleY, Kf.z - L2 * Math.sin(th));
  const flat = P.footXform(F, { at: V(0, 0, 0), out: 8, pitch: 0 });
  const ballF = Af.clone().sub(flat.ankle); ballF.y = feet0[F].at.y;
  const out = { P, F, Bk, feet0, y0, z0, pelvis1, ballF, startF: feet0[F].at.clone(), L1, L2 };
  caches.set(key, out);
  return out;
}

let fitting = false;

export function pose(P, t, T, fault) {
  if (!P.surf.huefte && !fitting) {
    // Hände einmalig in der Ausgangsstellung (t = 0) an die Hüfte anlegen – gleiches Ergebnis bei jedem Start
    fitting = true;
    try { pose(P, 0, 0, null); P.fitBody("huefte"); } finally { fitting = false; }
  }
  const prm = { ...BASE, ...(fault ? fault.p : {}) };
  const half = t < HALF ? 0 : 1;
  const u = t - half * HALF;
  const F = half === 0 ? "R" : "L";
  const G = geometry(P, prm, F), Bk = G.Bk, rig = P.rig;
  const q = progressAt(u);
  const back = u >= 2.15;                                            // Rückweg
  // Beckenbahn: früh nach vorn, später nach unten (sonst erreicht das Schrittbein den Boden nicht)
  const zq = 1 - Math.pow(1 - q, 2.4), yq = Math.pow(q, 0.78);
  const still = 1 - clamp(q * 5, 0, 1);
  const pelvisPos = V(wobble(T, 5) * 0.003 * still, lerp(G.y0, G.pelvis1.y, yq), lerp(G.z0, G.pelvis1.z, zq));
  const lam = prm.lean * q;
  const qp = qa(AX.X, lam * 0.8), qc = qa(AX.X, lam);
  // Schrittfuß: hin setzt er bei qLand auf, zurück löst er sich schon bei qR (Abdruck über den Ballen)
  const qL = prm.qLand, qR = 0.55, q0 = back ? qR : qL;
  const ff = { out: 8 };
  if (q >= q0) {
    ff.at = G.ballF.clone();
    ff.pitch = back ? 22 * (1 - ramp(q, qR, qR + 0.22)) : -14 * (1 - ramp(q, qL, qL + 0.18));
  } else {
    const k = q / q0;
    ff.at = G.startF.clone().lerp(G.ballF, back ? k * k * (3 - 2 * k) : mj(k));
    ff.at.y += 0.075 * Math.pow(Math.sin(Math.PI * k), 1.1);
    ff.pitch = back ? 22 * ramp(k, 0.45, 1) : 18 * Math.sin(Math.PI * Math.min(k / 0.45, 1)) - 14 * ramp(k, 0.5, 1);
  }
  // Kniezielrichtung: im Stand für beide Beine gleich (Fußrichtung), damit der Seitenwechsel nicht springt
  const neutral = (s) => V(0, 0, 1).applyAxisAngle(AX.Y, sideSign(s) * 8 * DEG);
  ff.pole = neutral(F).applyAxisAngle(AX.Y, -sideSign(F) * prm.valgus * q * DEG);
  // Hinterer Fuß: Ferse hebt sich so weit wie geplant bzw. wie nötig, damit das Bein reicht
  const hipB = pelvisPos.clone().add(V(sideSign(Bk) * rig.rest.thighL.p.x, 0, 0));
  let beta = prm.backHeel * ramp(q, 0.12, 1);
  const reach = 0.995 * (G.L1 + G.L2);                              // > Standlänge (0,993): im Stand keine Fersenhebung
  const fb = (b) => P.footXform(Bk, { ...G.feet0[Bk], pitch: b }).ankle;
  if (hipB.distanceTo(fb(beta)) > reach) {
    let lo = beta, hi = 85;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (hipB.distanceTo(fb(m)) > reach) lo = m; else hi = m; }
    beta = hi;
  }
  const feet = {
    [F]: ff,
    [Bk]: { ...G.feet0[Bk], pitch: beta, pole: neutral(Bk).lerp(V(0, -0.45, 1), ramp(q, 0, 0.2)) },
  };
  // Hände an der Hüfte (Beckenkamm), Finger nach vorn, Handfläche leicht nach unten: liegt auf, Finger folgen der Rundung
  const arms = {};
  for (const sd of ["L", "R"]) {
    const sg = sideSign(sd);
    arms[sd] = {
      bar: pelvisPos.clone().add(V(sg * 0.165, 0.115, 0.012).applyQuaternion(qp)),
      grip: P.surf.huefte ? P.m[sd].grip.clone().sub(P.surf.huefte[sd].shift) : null,   // Hand liegt auf (hand.js)
      dir: V(0, -0.3, 1).normalize().applyQuaternion(qp),
      palm: V(-sg, -0.35, 0.1).normalize().applyQuaternion(qp),
      pole: V(sg, -0.1, -0.55).applyQuaternion(qp),
    };
  }
  const breath = Math.cos((u / HALF) * Math.PI * 2) * 0.5 + 0.5;
  const spec = {
    pelvis: { pos: pelvisPos, q: qp },
    chest: qc.clone().multiply(qa(AX.X, -breath * 0.8)), spine: [0.3, 0.66],
    head: headQ(qc, 0.35, 3),
    feet,
    clav: { L: [0.8 * breath, -1], R: [0.8 * breath, -1] },
    arms,
    grip: { L: "huefte", R: "huefte" },
    eyes: V(0, 1.4, 4), blink: blink(T),
  };
  P.apply(spec);
  // Hände bleiben auf ihrem Hautstück an der Hüfte (Rumpf und Becken bewegen sich gegeneinander): zweiter Durchgang
  if (P.surf.huefte && !fitting) {
    // Starke Vorlage (Fehlerbild): Das Becken kippt so weit, dass die Finger in die Leiste des vorderen Beins
    // drücken würden – die Hand kippt im Handgelenk zurück (Finger bleiben etwa waagrecht), der Handballen bleibt liegen
    const tilt = Math.max(0, lam - 10) * 0.8 * DEG;
    for (const sd of ["L", "R"]) {
      arms[sd] = P.skinArm("huefte", sd, arms[sd]);
      if (tilt > 0) { arms[sd].dir = arms[sd].dir.clone().applyAxisAngle(AX.X, -tilt); arms[sd].palm = arms[sd].palm.clone().applyAxisAngle(AX.X, -tilt); }
    }
    P.apply(spec);
  }
  return {
    s: q, lean: lam, half,
    contacts: footBlobs(P),
    marks: {
      kneeF: P.out.knee[F], kneeB: P.out.knee[Bk],
      chest: rig.pos("spine2").add(V(0, 0.05, 0.15).applyQuaternion(qc)),
    },
  };
}

export function muscles(t) {
  const u = t % HALF, q = progressAt(u);
  const up = smoothSteps(u, [[0, 0.8], [2.3, 1], [3.85, 0.8]]);
  return {
    quads: 0.15 + 0.85 * q * up, glutes: 0.1 + 0.85 * Math.pow(q, 1.2) * up, hams: 0.1 + 0.35 * q, calves: 0.2 + 0.3 * q,
    core: 0.35 + 0.2 * q, lowback: 0.2 + 0.15 * q, delts: 0.12, upback: 0.12, forearms: 0.08, biceps: 0.05, triceps: 0.06, chest: 0.04,
  };
}
