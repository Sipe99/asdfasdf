// Mehrere Bildschirmfotos der Demo in einem Durchgang:
// node test/shots.mjs <ausgabeordner> <plan.json>   – plan: [{name, w, h, q, js:[…], mobile}]
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire("/opt/node22/lib/node_modules/");
const pw = require("playwright");
const [outDir, planFile] = process.argv.slice(2);
const plan = JSON.parse(fs.readFileSync(planFile, "utf8"));
const port = process.env.PORT || 8765;
const b = await pw.chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
for (const s of plan) {
  const ctx = await b.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.dpr || 1, hasTouch: !!s.mobile, isMobile: !!s.mobile, colorScheme: s.dark ? "dark" : "light" });
  const p = await ctx.newPage();
  const errs = [];
  p.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !/GPU stall|KHR_parallel/.test(m.text())) errs.push(m.type() + ": " + m.text()); });
  p.on("pageerror", (e) => errs.push("pageerror: " + e.message));
  p.on("requestfailed", (r) => errs.push("requestfailed: " + r.url()));
  const t0 = Date.now();
  await p.goto(`http://127.0.0.1:${port}/index.html?${s.q || ""}`);
  await p.waitForFunction(() => window.__demo3d && window.__demo3d.ready, null, { timeout: 150000 });
  for (const e of s.js || []) await p.evaluate(e);
  await p.evaluate("window.__demo3d.frames(4)");
  await p.waitForTimeout(s.wait || 500);
  await p.screenshot({ path: `${outDir}/${s.name}.png`, fullPage: !!s.full });
  const r = s.eval ? await p.evaluate(s.eval) : null;
  console.log(s.name, ((Date.now() - t0) / 1000).toFixed(1) + " s", r != null ? JSON.stringify(r) : "", errs.length ? "\n  " + errs.join("\n  ") : "");
  await ctx.close();
}
await b.close();
