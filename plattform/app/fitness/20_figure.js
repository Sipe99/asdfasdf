    /* ─────────────────────────────────────────────────────────────────────────────────────────────
       Fitness & Gesundheit 2.0 · 20_figure.js
       Eigene Übungs-Illustrationen: neutrale Figur in Seiten- („s“) oder Frontansicht („f“),
       aus Gelenkwinkeln berechnet (gleichbleibende Gliedlängen). Bewegung als SVG-Animation
       (vorberechnete Zwischenbilder, kein Skript pro Bild). Farben über CSS-Variablen → hell/dunkel.
       Winkel in Grad: 0 = nach oben, 90 = nach vorn (Bild rechts), 180 = nach unten, 270 = nach hinten.
       Ein Winkel darf auch [Winkel, Verkürzung 0…1] sein – für Glieder, die zum Betrachter zeigen.
       Pose: { t: Rumpf (Becken→Schulter), h: Kopf/Hals, c: Wirbelsäulen-Biegung (+ rund, − hohl),
               so: Schulter-Versatz [x,y], a1/a2: Arm vorn/hinten [Oberarm, Unterarm],
               l1/l2: Bein vorn/hinten [Oberschenkel, Unterschenkel, Fuß] }
       ───────────────────────────────────────────────────────────────────────────────────────────── */
    const FIG = (function(){
      const W = 240, H = 160, FLOOR = 150;
      const L = { r: 9.5, neck: 6, torso: 44, upper: 26, fore: 26, thigh: 39, shin: 38, foot: 13, shW: 11, hipW: 7.5 };
      const SW = { torso: 15, ftorso: 8, neck: 7, upper: 8.5, fore: 7.5, thigh: 11.5, shin: 9.5, foot: 6 };
      const RAD = Math.PI / 180;
      const DEF = { t: 0, c: 0, so: [0, 0], a1: [180, 180], a2: [180, 180], l1: [180, 180, 90], l2: [180, 180, 90] };
      const PKEYS = ["hip", "top", "ctrl", "neckEnd", "head", "S1", "E1", "W1", "S2", "E2", "W2", "H1", "K1", "A1", "T1", "H2", "K2", "A2", "T2"];
      const cache = {};

      const angOf = (v)=> Array.isArray(v) ? v[0] : v;
      const sclOf = (v)=> Array.isArray(v) ? (v[1] == null ? 1 : v[1]) : 1;
      const unit = (a)=> [Math.sin(a * RAD), -Math.cos(a * RAD)];
      const add = (p, v, k)=> [p[0] + v[0] * k, p[1] + v[1] * k];
      const mix = (p, q, f)=> [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
      function go(p, a, len){ const u = unit(angOf(a)); return add(p, u, len * sclOf(a)); }
      function qpt(a, c, b, f){ const u = 1 - f; return [u * u * a[0] + 2 * u * f * c[0] + f * f * b[0], u * u * a[1] + 2 * u * f * c[1] + f * f * b[1]]; }
      const r1 = (n)=> Math.round(n * 10) / 10;
      const fp = (p)=> r1(p[0]) + " " + r1(p[1]);

      // Pose vervollständigen (fehlende Werte aus der Grundhaltung, jedes Segment als [Winkel, Verkürzung])
      function norm(P){
        const o = Object.assign({}, DEF, P || {});
        if(o.h == null) o.h = o.t;
        const seg = (v)=> Array.isArray(v) ? [v[0], v[1] == null ? 1 : v[1]] : [v, 1];
        o.a1 = [seg(o.a1[0]), seg(o.a1[1])];
        o.a2 = [seg(o.a2[0]), seg(o.a2[1])];
        o.l1 = [seg(o.l1[0]), seg(o.l1[1]), seg(o.l1[2] == null ? 90 : o.l1[2])];
        o.l2 = [seg(o.l2[0]), seg(o.l2[1]), seg(o.l2[2] == null ? 90 : o.l2[2])];
        o.so = [o.so[0] || 0, o.so[1] || 0];
        return o;
      }
      function lerpAny(a, b, f){
        if(typeof a === "number") return a + ((typeof b === "number" ? b : a) - a) * f;
        if(Array.isArray(a)) return a.map((x, i)=> lerpAny(x, Array.isArray(b) ? b[i] : x, f));
        return a;
      }
      function lerpPose(P, Q, f){ const r = {}; Object.keys(P).forEach((k)=>{ r[k] = lerpAny(P[k], Q[k], f); }); return r; }
      const ease = (x)=> x * x * (3 - 2 * x);

      function joints(P, front){
        const hip = [0, 0];
        const top = go(hip, P.t, L.torso);
        const back = unit(P.t - 90), fwd = unit(P.t + 90);
        const ctrl = add(mix(hip, top, 0.5), back, (P.c || 0) * 2);   // Scheitel der Kurve liegt um c versetzt
        const neckEnd = go(top, P.h, L.neck);
        const head = go(neckEnd, P.h, L.r);
        const J = { front, P, back, fwd, hip, top, ctrl, neckEnd, head };
        const so = P.so;
        if(front){
          const left = unit(P.t - 90), right = unit(P.t + 90);
          J.S1 = add(add(top, left, L.shW), so, 1); J.S2 = add(add(top, right, L.shW), so, 1);
          J.H1 = add(hip, left, L.hipW); J.H2 = add(hip, right, L.hipW);
        }else{
          J.S1 = add(top, so, 1); J.S2 = add(top, so, 1);
          J.H1 = hip.slice(); J.H2 = hip.slice();
        }
        J.E1 = go(J.S1, P.a1[0], L.upper); J.W1 = go(J.E1, P.a1[1], L.fore);
        J.E2 = go(J.S2, P.a2[0], L.upper); J.W2 = go(J.E2, P.a2[1], L.fore);
        J.K1 = go(J.H1, P.l1[0], L.thigh); J.A1 = go(J.K1, P.l1[1], L.shin); J.T1 = go(J.A1, P.l1[2], L.foot);
        J.K2 = go(J.H2, P.l2[0], L.thigh); J.A2 = go(J.K2, P.l2[1], L.shin); J.T2 = go(J.A2, P.l2[2], L.foot);
        return J;
      }
      function shift(J, dx, dy){ PKEYS.forEach((k)=>{ J[k] = [J[k][0] + dx, J[k][1] + dy]; }); }
      // Punkte mit Radius (Strichstärke/2) – für Bodenkontakt und Bildausschnitt
      function pts(J, upperOnly){
        const out = [];
        const tr = (J.front ? SW.ftorso : SW.torso) / 2;
        for(let i = upperOnly ? 3 : 0; i <= 6; i++) out.push([qpt(J.hip, J.ctrl, J.top, i / 6), tr]);
        out.push([J.head, L.r], [J.neckEnd, SW.neck / 2], [J.S1, SW.upper / 2], [J.S2, SW.upper / 2],
          [J.E1, SW.upper / 2], [J.E2, SW.upper / 2], [J.W1, SW.fore / 2], [J.W2, SW.fore / 2]);
        if(!upperOnly){
          out.push([J.H1, SW.thigh / 2], [J.H2, SW.thigh / 2], [J.K1, SW.thigh / 2], [J.K2, SW.thigh / 2],
            [J.A1, SW.shin / 2], [J.A2, SW.shin / 2], [J.T1, SW.foot / 2], [J.T2, SW.foot / 2]);
          if(J.front){ out.push([add(J.H1, unit(J.P.t - 90), 2.5), SW.ftorso / 2], [add(J.H2, unit(J.P.t + 90), 2.5), SW.ftorso / 2]); }
        }
        return out;
      }
      function ground(J){ let low = -Infinity; pts(J).forEach(([p, r])=>{ low = Math.max(low, p[1] + r); }); shift(J, 0, -low); }
      function bbox(frames, upperOnly, load){
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        frames.forEach((J)=> pts(J, upperOnly).forEach(([p, r])=>{
          x0 = Math.min(x0, p[0] - r); x1 = Math.max(x1, p[0] + r); y0 = Math.min(y0, p[1] - r); y1 = Math.max(y1, p[1] + r);
        }));
        if(load) frames.forEach((J)=> [J.W1, J.W2].forEach((p)=>{
          const r = LOAD_R[load] || 0;
          x0 = Math.min(x0, p[0] - r); x1 = Math.max(x1, p[0] + r); y0 = Math.min(y0, p[1] - r); y1 = Math.max(y1, p[1] + r);
        }));
        return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
      }
      // Teilstück einer quadratischen Kurve (für hervorgehobene Muskeln entlang der Wirbelsäule)
      function subQuad(p0, p1, p2, t0, t1){
        const a = qpt(p0, p1, p2, t0), b = qpt(p0, p1, p2, t1);
        const d0 = [2 * (1 - t0) * (p1[0] - p0[0]) + 2 * t0 * (p2[0] - p1[0]), 2 * (1 - t0) * (p1[1] - p0[1]) + 2 * t0 * (p2[1] - p1[1])];
        const k = (t1 - t0) / 2;
        return [a, [a[0] + d0[0] * k, a[1] + d0[1] * k], b];
      }

      // Formen eines Bildes – immer dieselbe Reihenfolge, damit sie sich animieren lassen
      // Gewicht in den Händen (fig.load): bar = Langhantel von der Seite, db = Kurzhantel je Hand, db1 = nur vordere Hand,
      // goblet = eine Kurzhantel vor der Brust, pads = Polster der Butterfly-Maschine
      const LOAD_R = { bar: 15, db: 10, db1: 7, goblet: 9, pads: 7 };
      function loadShapes(J, load, list, line){
        if(load === "bar"){
          list.push({ tag: "circle", cls: "fx-load fx-load-plate", sw: 2.5, a: { cx: J.W1[0], cy: J.W1[1], r: 13.5 } });
          list.push({ tag: "circle", cls: "fx-load-hub", a: { cx: J.W1[0], cy: J.W1[1], r: 3 } });
        }else if(load === "pads"){
          line(J.E1, J.W1, 8, "fx-load"); line(J.E2, J.W2, 8, "fx-load");
        }else if(load === "goblet"){
          const x = J.W1[0], y = J.W1[1];
          line([x, y - 5], [x, y + 7], 3.5, "fx-load"); line([x - 4, y - 6], [x + 4, y - 6], 5, "fx-load"); line([x - 4, y + 8], [x + 4, y + 8], 5, "fx-load");
        }else (load === "db1" ? [J.W1] : [J.W2, J.W1]).forEach((p)=>{
          const x = p[0], y = p[1];
          line([x - 7, y], [x + 7, y], 3.5, "fx-load"); line([x - 7, y - 4], [x - 7, y + 4], 5, "fx-load"); line([x + 7, y - 4], [x + 7, y + 4], 5, "fx-load");
        });
      }
      function shapes(J, hl, load){
        const list = [];
        const line = (p, q, sw, cls)=> list.push({ tag: "line", cls, sw, a: { x1: p[0], y1: p[1], x2: q[0], y2: q[1] } });
        const P = J.P;
        const far = J.front ? "fx-b" : "fx-b fx-far";
        line(J.S2, J.E2, SW.upper, far); line(J.E2, J.W2, SW.fore, far);
        line(J.H2, J.K2, SW.thigh, far); line(J.K2, J.A2, SW.shin, far); line(J.A2, J.T2, SW.foot, far);
        if(J.front){
          const left = unit(P.t - 90), right = unit(P.t + 90);
          const c = [J.S1, J.S2, add(J.H2, right, 2.5), add(J.H1, left, 2.5)];
          list.push({ tag: "path", cls: "fx-b fx-fill", sw: SW.ftorso, a: { d: "M" + c.map(fp).join("L") + "Z" } });
        }else{
          list.push({ tag: "path", cls: "fx-b", sw: SW.torso, a: { d: "M" + fp(J.hip) + "Q" + fp(J.ctrl) + " " + fp(J.top) } });
        }
        line(J.top, J.neckEnd, SW.neck, "fx-b");
        list.push({ tag: "circle", cls: "fx-head", a: { cx: J.head[0], cy: J.head[1], r: L.r } });
        if(!J.front){ const n = unit(P.h + 90); line(add(J.head, n, L.r - 1.5), add(J.head, n, L.r + 2), 4.2, "fx-b"); }
        line(J.H1, J.K1, SW.thigh, "fx-b"); line(J.K1, J.A1, SW.shin, "fx-b"); line(J.A1, J.T1, SW.foot, "fx-b");
        line(J.S1, J.E1, SW.upper, "fx-b"); line(J.E1, J.W1, SW.fore, "fx-b");
        (hl || []).forEach((k)=> highlight(k, J, list));
        if(load) loadShapes(J, load, list, line);
        return list;
      }
      function highlight(key, J, list){
        const P = J.P;
        const hline = (p, q, f0, f1, off, n, sw)=>{
          const a = mix(p, q, f0), b = mix(p, q, f1);
          list.push({ tag: "line", cls: "fx-hl", sw, a: { x1: a[0] + n[0] * off, y1: a[1] + n[1] * off, x2: b[0] + n[0] * off, y2: b[1] + n[1] * off } });
        };
        const torso = (f0, f1, side, sw)=>{
          const s = subQuad(J.hip, J.ctrl, J.top, f0, f1);
          const n = side > 0 ? J.back : side < 0 ? J.fwd : [0, 0];
          const k = side ? 4 : 0;
          const m = (p)=> [p[0] + n[0] * k, p[1] + n[1] * k];
          list.push({ tag: "path", cls: "fx-hl", sw: sw || 6, a: { d: "M" + fp(m(s[0])) + "Q" + fp(m(s[1])) + " " + fp(m(s[2])) } });
        };
        const dot = (p, r)=> list.push({ tag: "circle", cls: "fx-hl fx-hl-dot", a: { cx: p[0], cy: p[1], r } });
        const th1 = angOf(P.l1[0]), sh1 = angOf(P.l1[1]);
        if(J.front){
          const left = unit(P.t - 90), right = unit(P.t + 90);
          switch(key){
            case "core": torso(0.16, 0.62, 0, 7); break;
            case "obliques": hline(J.H1, J.S1, 0.12, 0.6, 2.5, right, 5); hline(J.H2, J.S2, 0.12, 0.6, 2.5, left, 5); break;
            case "glutes": dot(add(J.H1, left, 3), 5.5); dot(add(J.H2, right, 3), 5.5); break;
            case "neck": hline(J.top, J.neckEnd, -0.3, 1, 0, [0, 0], 5.5); break;
            case "shoulders": dot(J.S1, 5.5); dot(J.S2, 5.5); break;
            case "upperback": hline(J.S1, J.S2, 0.18, 0.82, 4, unit(P.t + 180), 5); break;
            case "quads": hline(J.H1, J.K1, 0.18, 0.82, 0, [0, 0], 6); hline(J.H2, J.K2, 0.18, 0.82, 0, [0, 0], 6); break;
            case "adductors": hline(J.H1, J.K1, 0.12, 0.7, 3, right, 4.5); hline(J.H2, J.K2, 0.12, 0.7, 3, left, 4.5); break;
            case "hamstrings": hline(J.H1, J.K1, 0.2, 0.8, 0, [0, 0], 5); hline(J.H2, J.K2, 0.2, 0.8, 0, [0, 0], 5); break;
            case "calves": hline(J.K1, J.A1, 0.12, 0.55, 0, [0, 0], 5); hline(J.K2, J.A2, 0.12, 0.55, 0, [0, 0], 5); break;
            case "chest": hline(J.S1, J.S2, 0.2, 0.8, 5, unit(P.t + 180), 6); break;
            case "lowback": torso(0.06, 0.4, 0, 7); break;
            case "hipflexor": dot(J.H1, 4.5); dot(J.H2, 4.5); break;
            case "arms": hline(J.S1, J.E1, 0.1, 0.9, 0, [0, 0], 5); hline(J.S2, J.E2, 0.1, 0.9, 0, [0, 0], 5); break;
          }
          return;
        }
        switch(key){
          case "core": torso(0.2, 0.66, -1); break;
          case "lowback": torso(0.05, 0.42, 1); break;
          case "upperback": torso(0.5, 0.9, 1); break;
          case "chest": torso(0.62, 0.92, -1); break;
          case "obliques": torso(0.2, 0.6, 0, 7); break;
          case "glutes": dot(add(add(J.hip, J.back, 5), unit(th1), 3.5), 6.5); break;
          case "hipflexor": dot(add(add(J.hip, J.fwd, 5), unit(th1), 3), 5); break;
          case "quads": hline(J.H1, J.K1, 0.18, 0.85, 3, unit(th1 - 90), 5); break;
          case "hamstrings": hline(J.H1, J.K1, 0.18, 0.85, 3, unit(th1 + 90), 5); break;
          case "calves": hline(J.K1, J.A1, 0.1, 0.55, 2.5, unit(sh1 + 90), 5); break;
          case "shoulders": dot(J.S1, 5.5); hline(J.S1, J.E1, 0, 0.42, 0, [0, 0], 5.5); break;
          case "neck": hline(J.top, J.neckEnd, -0.3, 1, 0, [0, 0], 5.5); break;
          case "arms": hline(J.S1, J.E1, 0.1, 0.9, 0, [0, 0], 5); break;
          case "adductors": hline(J.H1, J.K1, 0.2, 0.75, 0, [0, 0], 4.5); break;
        }
      }

      // Zeitachse: Haltepunkt, dann weicher Übergang zur nächsten Pose (Schleife)
      function timeline(fig, poses){
        const seq = fig.seq || poses.map((_, i)=> i);
        const wrap = fig.wrap !== false;
        const hold = fig.hold == null ? 0.7 : fig.hold;
        const mv0 = fig.move || 1.6;
        const pairs = [];
        const n = wrap ? seq.length : seq.length - 1;
        for(let i = 0; i < n; i++) pairs.push([seq[i], seq[(i + 1) % seq.length], fig.times ? fig.times[i % fig.times.length] : mv0]);
        const samples = [], times = [];
        let t = 0;
        const N = 7;
        pairs.forEach(([a, b, mv])=>{
          samples.push(poses[a]); times.push(t);
          if(hold > 0){ t += hold; samples.push(poses[a]); times.push(t); }
          for(let k = 1; k < N; k++){ samples.push(lerpPose(poses[a], poses[b], ease(k / N))); times.push(t + mv * k / N); }
          t += mv;
        });
        samples.push(poses[pairs.length ? pairs[pairs.length - 1][1] : seq[0]]); times.push(t);
        return { samples, total: t, keyTimes: times.map((x)=> Math.round(x / t * 10000) / 10000) };
      }

      function attrStr(a){ return Object.keys(a).map((k)=> k + '="' + (typeof a[k] === "number" ? r1(a[k]) : a[k]) + '"').join(" "); }
      function shapeSvg(sh, anim){
        const sw = sh.sw ? ' stroke-width="' + sh.sw + '"' : "";
        return "<" + sh.tag + ' class="' + sh.cls + '"' + sw + " " + attrStr(sh.a) + (anim ? ">" + anim + "</" + sh.tag + ">" : "/>");
      }

      function render(ex, opt){
        opt = opt || {};
        const fig = ex.fig || {};
        const front = fig.v === "f";
        const crop = fig.crop === "upper";
        const poses = (fig.poses && fig.poses.length ? fig.poses : [{}]).map(norm);
        const animate = !!opt.anim && poses.length > 1 && !reducedMotion();
        let samples, tl = null;
        if(animate){ tl = timeline(fig, poses); samples = tl.samples; }
        else{
          const idx = opt.pose != null ? opt.pose : (fig.thumb != null ? fig.thumb : poses.length - 1);
          samples = [poses[clamp(idx, 0, poses.length - 1)]];
        }
        const ghostIdx = fig.ghost != null ? fig.ghost : 0;
        const ghost = !animate && opt.ghost !== false && poses.length > 1 && samples[0] !== poses[ghostIdx] ? poses[ghostIdx] : null;
        const frames = samples.map((P)=> joints(P, front));
        const extra = [];
        if(ghost) extra.push(joints(ghost, front));
        const propPose = joints(poses[clamp(fig.propPose || 0, 0, poses.length - 1)], front);
        const all = frames.concat(extra, [propPose]);
        if(!crop) all.forEach(ground);
        const ak = fig.anchor || "hip";
        const ref = frames[0][ak];
        all.forEach((J)=>{ const dx = ref[0] - J[ak][0]; if(dx) shift(J, dx, 0); });
        const box = bbox(frames.concat(extra), crop, fig.load);
        const pad = 7;
        let s, ox, oy;
        if(crop){
          s = Math.min(1.9, (W - 2 * pad) / Math.max(1, box.w), (H - 2 * pad) / Math.max(1, box.h));
          ox = W / 2 - s * (box.x0 + box.x1) / 2; oy = H / 2 - s * (box.y0 + box.y1) / 2;
        }else{
          s = Math.min(1.3, (W - 2 * pad) / Math.max(1, box.w), (FLOOR - pad) / Math.max(1, box.h));
          ox = W / 2 - s * (box.x0 + box.x1) / 2; oy = FLOOR;
        }
        const X = (p)=> [ox + s * p[0], oy + s * p[1]];
        const out = ['<svg class="fx-fig' + (opt.cls ? " " + opt.cls : "") + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(opt.label || ex.name || "Übung") + '" preserveAspectRatio="xMidYMid meet">'];
        // Boden und Requisiten
        if(!crop){
          if(fig.floor === "mat") out.push('<rect class="fx-mat" x="14" y="' + FLOOR + '" width="212" height="6" rx="3"/>');
          else out.push('<line class="fx-floor" x1="10" y1="' + (FLOOR + 1) + '" x2="230" y2="' + (FLOOR + 1) + '"/>');
        }
        (fig.props || []).forEach((pr)=>{
          if(pr.k === "chair"){
            const hp = X(propPose.hip), sy = hp[1] + 8.5 * s, xl = hp[0] - 18 * s, xr = hp[0] + 15 * s;
            out.push('<path class="fx-prop" d="M' + r1(xl) + " " + r1(sy - 44 * s) + "L" + r1(xl) + " " + r1(FLOOR) + "M" + r1(xl) + " " + r1(sy) + "L" + r1(xr) + " " + r1(sy) + "L" + r1(xr) + " " + r1(FLOOR) + '"/>');
          }else if(pr.k === "bench"){
            const sp = X(propPose.S1), ty = sp[1] + 8 * s, xl = sp[0] - 36 * s, xr = sp[0] + 7 * s;
            out.push('<rect class="fx-prop fx-prop-fill" x="' + r1(xl) + '" y="' + r1(ty) + '" width="' + r1(xr - xl) + '" height="' + r1(Math.max(4, FLOOR - ty)) + '" rx="3"/>');
          }else if(pr.k === "pad"){
            // Bankpolster unter dem Körper: von Gelenk a nach b, dazu zwei Beine; waagrecht (y/dy) oder entlang des Rumpfs
            const n = pr.side > 0 ? propPose.fwd : propPose.back;
            let a = propPose[pr.a], b = propPose[pr.b];
            if(pr.y){ const y = propPose[pr.y][1] + SW.thigh / 2 + 3; a = [a[0], y]; b = [b[0], y]; }
            else{ a = add(a, n, SW.torso / 2 + 3.5); b = add(b, n, SW.torso / 2 + 3.5); }
            const p = X(a), q = X(b), leg = (f)=>{ const m = mix(p, q, f); return "M" + fp(m) + "L" + r1(m[0]) + " " + FLOOR; };
            out.push('<path class="fx-prop" d="' + leg(0.18) + leg(0.85) + '"/><path class="fx-prop fx-pad" d="M' + fp(p) + "L" + fp(q) + '"/>');
          }else if(pr.k === "back"){
            // Rückenlehne hinter der Figur (Frontansicht)
            const c = X(propPose.top), w2 = 15 * s;
            out.push('<rect class="fx-prop fx-prop-fill" x="' + r1(c[0] - w2) + '" y="' + r1(c[1] - 8 * s) + '" width="' + r1(2 * w2) + '" height="' + r1(H - c[1] + 8 * s) + '" rx="8"/>');
          }else if(pr.k === "wall"){
            const jp = X(propPose[pr.j || "W1"]), x = jp[0] + (pr.dx || 0) * s, w = 7;
            out.push('<rect class="fx-wall" x="' + r1(pr.dx < 0 ? x - w : x) + '" y="6" width="' + w + '" height="' + (FLOOR - 5) + '" rx="2"/>');
          }
        });
        out.push('<g transform="translate(' + r1(ox) + " " + r1(oy) + ") scale(" + Math.round(s * 1000) / 1000 + ')">');
        if(ghost) out.push('<g class="fx-ghost">' + shapes(extra[0], null, fig.load).map((sh)=> shapeSvg(sh)).join("") + "</g>");
        const hlKeys = opt.hl === false ? null : (Array.isArray(opt.hl) ? opt.hl : fig.hl);   // hervorgehobene Zielmuskeln
        const lists = frames.map((J)=> shapes(J, hlKeys, fig.load));
        const base = lists[0];
        base.forEach((sh, i)=>{
          let anim = "";
          if(animate){
            Object.keys(sh.a).forEach((k)=>{
              const vals = lists.map((l)=> typeof l[i].a[k] === "number" ? r1(l[i].a[k]) : l[i].a[k]);
              if(vals.some((v)=> v !== vals[0])){
                anim += '<animate attributeName="' + k + '" dur="' + Math.round(tl.total * 100) / 100 + 's" repeatCount="indefinite" keyTimes="' + tl.keyTimes.join(";") + '" values="' + vals.join(";") + '"/>';
              }
            });
          }
          out.push(shapeSvg(sh, anim));
        });
        out.push("</g></svg>");
        return out.join("");
      }
      // Kleine, unbewegte Vorschau (zwischengespeichert)
      function thumb(ex){
        if(!cache[ex.id]) cache[ex.id] = render(ex, { anim: false, ghost: false, cls: "fx-fig-thumb" });
        return cache[ex.id];
      }
      return { render, thumb, W, H };
    })();
