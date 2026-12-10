// Bildbogen: node test/sheet.mjs <ausgabe.png> <query> <spalten> "<js je Bild>" …  (je Ausdruck ein Bild)
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
const require = createRequire("/opt/node22/lib/node_modules/");
const pw = require("playwright");
const [out, query, cols, ...exprs] = process.argv.slice(2);
const port = process.env.PORT || 8765;
const W = +(process.env.W || 420), H = +(process.env.H || 520);
const b = await pw.chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
p.on("pageerror", (e) => console.log("pageerror", e.message));
p.on("console", (m) => { if (m.type() === "error") console.log("console.error", m.text()); });
await p.goto(`http://127.0.0.1:${port}/${process.env.PAGE || "test/look.html"}?${query || ""}`);
await p.waitForFunction(() => window.__look && window.__look.ready, null, { timeout: 120000 });
const files = [];
for (const [i, e] of exprs.entries()) {
  const r = await p.evaluate(e);
  if (r !== undefined && process.env.V) console.log(i, JSON.stringify(r));
  const f = `${out}.${i}.png`;
  await p.screenshot({ path: f });
  files.push(f);
}
await b.close();
execFileSync("python3", ["-c", `
import sys
from PIL import Image
fs=sys.argv[3:]; cols=int(sys.argv[2]); ims=[Image.open(f) for f in fs]
w,h=ims[0].size; rows=(len(ims)+cols-1)//cols
s=Image.new('RGB',(w*cols,h*rows),(20,20,20))
for i,im in enumerate(ims): s.paste(im,((i%cols)*w,(i//cols)*h))
s.save(sys.argv[1])
import os
for f in fs: os.remove(f)
`, out, cols, ...files]);
