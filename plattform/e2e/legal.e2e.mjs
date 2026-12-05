// Rechtstexte (Entwurf): erreichbar, mit Entwurfs-Hinweis, lesbar auf dem Handy (hell/dunkel), ohne seitliches Scrollen, mit Weg zurück zur App.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
import fs from "node:fs";
const ORIGIN = process.env.ORIGIN || "http://localhost:8787";
const OUT = process.env.SHOTS || ((process.env.TMPDIR || "/tmp") + "/stundennachweis-shots");
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const check = (ok, name) => { if (ok) { pass++; console.log("  ✓ " + name); } else { fail++; console.log("  ✗ " + name); } };
const browser = await chromium.launch();
const pages = [["impressum", /Impressum/], ["datenschutz", /Datenschutz/], ["agb", /Allgemeine Geschäftsbedingungen|Nutzungsbedingungen|AGB/]];
console.log("\nRechtstexte");
for (const dark of [false, true]) {
  for (const [name, re] of pages) {
    for (const w of [320, 390]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, colorScheme: dark ? "dark" : "light" });
      const page = await ctx.newPage();
      const errs = []; page.on("pageerror", (e) => errs.push(String(e)));
      const res = await page.goto(ORIGIN + "/legal/" + name + ".html", { waitUntil: "load" });
      const tag = name + " " + (dark ? "dunkel" : "hell") + " " + w + " px";
      const info = await page.evaluate(() => {
        const cs = getComputedStyle(document.body), bg = cs.backgroundColor, fg = cs.color;
        const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
        const l1 = lum(bg), l2 = lum(fg), ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        const back = Array.from(document.querySelectorAll("a")).some((a) => /^(\/|\.\/|\.\.\/)?(#.*)?$/.test(a.getAttribute("href") || "") || /zurück|App/i.test(a.textContent));
        return { text: document.body.innerText, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, ratio, back, title: document.title };
      });
      if (w === 390) {
        check(res.status() === 200 && re.test(info.title + " " + info.text.slice(0, 300)), tag + ": erreichbar, Überschrift passt (" + info.title + ")");
        check(/Entwurf/i.test(info.text), tag + ": enthält den Hinweis „Entwurf“");
        check(info.back, tag + ": Link zurück zur App vorhanden");
      }
      check(info.overflow <= 0, tag + ": kein waagrechtes Scrollen");
      check(info.ratio >= 7, tag + ": Text/Hintergrund-Kontrast " + info.ratio.toFixed(1) + ":1 (≥ 7 = AAA)");
      if (w === 390 && name === "datenschutz") await page.screenshot({ path: OUT + "/legal-" + name + "-" + (dark ? "dark" : "light") + ".png", fullPage: false });
      check(errs.length === 0, tag + ": keine Skript-Fehler");
      await ctx.close();
    }
  }
}
await browser.close();
console.log("\nRechtstexte: " + pass + " bestanden, " + fail + " fehlgeschlagen");
process.exit(fail ? 1 : 0);
