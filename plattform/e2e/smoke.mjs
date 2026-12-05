import { chromium, ORIGIN, newContext, watch, sleep, devices } from "./lib.mjs";
import fs from "node:fs";
const OUT = process.env.SHOTS || ((process.env.TMPDIR || "/tmp") + "/stundennachweis-shots");
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const ctx = await newContext(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const log = watch(page);
await page.goto(ORIGIN + "/", { waitUntil: "load" });
await sleep(2500);
console.log("title:", await page.title());
console.log("debug:", JSON.stringify(await page.evaluate(() => window.__pfDebug && window.__pfDebug())));
console.log("pill:", await page.locator("#pf-pill").count() ? await page.locator("#pf-pill").innerText() : "(keine)");
await page.screenshot({ path: OUT + "/smoke-home.png" });
if (await page.locator("#pf-pill").count()) {
  await page.click("#pf-pill");
  await sleep(700);
  await page.screenshot({ path: OUT + "/smoke-auth.png" });
}
console.log("Fehler:", JSON.stringify(log.errors.slice(0, 12), null, 1));
console.log("CSP:", JSON.stringify((await log.collectCsp()).slice(0, 12), null, 1));
console.log("Netz-Fehler:", JSON.stringify(log.failed.slice(0, 12), null, 1));
await browser.close();
