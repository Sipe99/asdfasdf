// Ausdruck in der Prüfansicht auswerten: node test/eval.mjs "<query>" "<js-ausdruck>"
import { createRequire } from "node:module";
const require = createRequire("/opt/node22/lib/node_modules/");
const pw = require("playwright");
const [query, expr] = process.argv.slice(2);
const port = process.env.PORT || 8765;
const b = await pw.chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 400, height: 400 } });
p.on("pageerror", (e) => console.log("pageerror", e.message));
await p.goto(`http://127.0.0.1:${port}/${process.env.PAGE || "test/look.html"}?${query || ""}`);
await p.waitForFunction(() => (window.__look && window.__look.ready) || (window.__demo3d && window.__demo3d.ready), null, { timeout: 120000 });
console.log(JSON.stringify(await p.evaluate(expr), null, 1));
await b.close();
