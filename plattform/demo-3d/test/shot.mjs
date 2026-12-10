// Bildschirmfotos der Prüfansicht: node test/shot.mjs <ausgabe.png> <url-query> <js-ausdruck>…
import { createRequire } from "node:module";
const require = createRequire("/opt/node22/lib/node_modules/");
const pw = require("playwright");
const [out, query, ...exprs] = process.argv.slice(2);
const port = process.env.PORT || 8765;
const b = await pw.chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: +(process.env.W || 900), height: +(process.env.H || 900) }, deviceScaleFactor: 1 });
const errs = [];
p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") { errs.push(m.type() + ": " + m.text()); if (process.env.V) console.log(m.type(), m.text()); } });
p.on("pageerror", (e) => { errs.push("pageerror: " + e.message); console.log("pageerror", e.message); });
p.on("requestfailed", (r) => console.log("requestfailed", r.url()));
await p.goto(`http://127.0.0.1:${port}/${process.env.PAGE || "test/look.html"}?${query || ""}`);
try { await p.waitForFunction(() => window.__look && window.__look.ready || window.__demo3d && window.__demo3d.ready, null, { timeout: +(process.env.TO || 120000) }); } catch (e) { console.log(errs.join("\n")); throw e; }
for (const e of exprs) await p.evaluate(e);
await p.screenshot({ path: out });
if (errs.length) console.log(errs.join("\n"));
await b.close();
