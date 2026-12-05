// Sichtprüfung: Kopfzeile, Anmelde-Fenster, PRO-Seite, Konto-Menü in mehreren Breiten, Hell/Dunkel.
// Prüft zusätzlich messbar: kein waagrechtes Scrollen, Cloud-Anzeige und Menü-Taste bleiben sichtbar und innerhalb des Bildschirms.
import * as L from "./client.lib.mjs";
const { chromium, ORIGIN, check, summary, sleep, OUT, openPage, dbg, openMenu, openCategory, closeMenu, closeSheet, uiRegister, uiVerifyViaLink, uiLogin, overflowX, mail, PW, waitSheet } = L;

const browser = await chromium.launch();
const sizes = [[320, 700], [375, 812], [390, 844], [430, 932]];
const email = mail("vis");

async function setDark(page, dark) { if (dark) { await page.evaluate(() => document.body.classList.add("dark")); await sleep(250); } }
async function headerGeometry(page) {
  return page.evaluate(() => {
    const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height }; };
    return { vw: document.documentElement.clientWidth, pill: r("#pf-pill"), sync: r("#header-sync-status"), burger: r("#hamburger-btn"), title: r("#header-title"), header: r("header.appbar"), devScroll: (document.querySelector(".device") || {}).scrollTop || 0, docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
}

// Konto einmal anlegen (Mobil 390)
{
  const { ctx, page } = await openPage(browser, { colorScheme: "light" });
  await uiRegister(page, email, PW, "Vera Visuell");
  await uiVerifyViaLink(page, email);
  await ctx.close();
}

for (const dark of [false, true]) {
  for (const [w, h] of sizes) {
    const tag = (dark ? "dark" : "light") + "-" + w;
    // 1) abgemeldet
    {
      const { ctx, page, log } = await openPage(browser, { viewport: { width: w, height: h }, colorScheme: dark ? "dark" : "light" });
      await setDark(page, dark);
      const g = await headerGeometry(page);
      check(g.docOverflow <= 0, tag + " abgemeldet: kein waagrechtes Scrollen");
      check(g.sync && g.sync.r <= g.vw + 0.5 && g.burger && g.burger.r <= g.vw + 0.5 && g.burger.l >= 0, tag + " abgemeldet: Cloud-Anzeige und Menü-Taste sichtbar (" + Math.round(g.sync.l) + "–" + Math.round(g.burger.r) + " von " + g.vw + ")");
      check(g.pill && g.pill.l >= 0 && g.pill.r <= g.sync.l + 1 || (g.pill && g.pill.t >= g.title.b - 2), tag + " abgemeldet: Pille liegt unter dem Titel und ragt nicht in die rechte Gruppe");
      await page.screenshot({ path: OUT + "/v-" + tag + "-anon.png" });
      await page.click("#pf-pill"); await waitSheet(page, /Anmelden/); await sleep(400);
      const o = await overflowX(page);
      check(o.sheet <= 0 && o.body <= 0, tag + " Anmelde-Fenster: nichts läuft seitlich über");
      if (w === 390 || w === 320) await page.screenshot({ path: OUT + "/v-" + tag + "-auth.png" });
      await ctx.close();
    }
    // 2) angemeldet (Testphase)
    {
      const { ctx, page, log } = await openPage(browser, { viewport: { width: w, height: h }, colorScheme: dark ? "dark" : "light" });
      await uiLogin(page, email);
      await sleep(900); await closeSheet(page); await setDark(page, dark);
      const g = await headerGeometry(page);
      check(g.devScroll === 0 && g.header.t === 0, tag + " Testphase: App-Hülle nicht verrutscht (Kopfzeile oben, Scroll " + g.devScroll + ")");
      check(g.docOverflow <= 0, tag + " Testphase: kein waagrechtes Scrollen");
      check(g.sync.r <= g.vw + 0.5 && g.burger.r <= g.vw + 0.5 && g.burger.l >= 0, tag + " Testphase: Cloud-Anzeige und Menü-Taste sichtbar");
      check(g.pill.r <= g.sync.l - 2 || g.pill.t >= g.title.b - 2, tag + " Testphase: Pille überlappt die rechte Gruppe nicht (Pille bis " + Math.round(g.pill.r) + ", Gruppe ab " + Math.round(g.sync.l) + ")");
      await page.screenshot({ path: OUT + "/v-" + tag + "-trial.png" });
      await page.click("#pf-pill"); await waitSheet(page, /Testphase|Tage/); await sleep(500);
      const o = await overflowX(page);
      check(o.sheet <= 0 && o.body <= 0, tag + " PRO-Seite: nichts läuft seitlich über");
      const ring = await page.evaluate(() => { const big = document.querySelector(".pf-ring-big"), ring = document.querySelector(".pf-ring"); if (!big || !ring) return null; const b = big.getBoundingClientRect(), r = ring.getBoundingClientRect(); return { bw: b.width, rw: r.width, sw: big.scrollWidth }; });
      check(ring && ring.sw <= ring.rw * 0.8, tag + " Restzeit-Ring: Zahl passt in den Ring (" + (ring ? Math.round(ring.sw) + " von " + Math.round(ring.rw) : "?") + " px)");
      await page.screenshot({ path: OUT + "/v-" + tag + "-pro.png" });
      await closeSheet(page);
      if (w === 390) {
        await openMenu(page); await openCategory(page, "konto"); await sleep(300);
        await page.screenshot({ path: OUT + "/v-" + tag + "-menu.png" });
      }
      await ctx.close();
    }
  }
}
// Desktop
for (const dark of [false, true]) {
  const tag = (dark ? "dark" : "light") + "-desktop";
  const { ctx, page } = await openPage(browser, { viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1, colorScheme: dark ? "dark" : "light" });
  await uiLogin(page, email); await sleep(900); await closeSheet(page); await setDark(page, dark);
  await page.screenshot({ path: OUT + "/v-" + tag + "-trial.png" });
  await page.click("#pf-pill"); await waitSheet(page, /Testphase|Tage/); await sleep(500);
  await page.screenshot({ path: OUT + "/v-" + tag + "-pro.png" });
  await ctx.close();
}
await browser.close();
process.exit(summary("Sichtprüfung") ? 1 : 0);
