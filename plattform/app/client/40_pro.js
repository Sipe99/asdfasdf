  /* ---------- PRO-Seite: Restzeit, Tarife, Abo, Lizenzen, Code ---------- */
  const PRO_FEATURES = [
    ["Cloud-Sync", "Dropbox, Google Drive und OneDrive – deine Daten auf allen Geräten"],
    ["KI Einfüllen", "Sprache oder Text wird zu fertigen Einträgen (mit Kontrolle vor dem Speichern)"],
    ["PDF-Monatsnachweis", "inklusive Foto-Dokumentation als PDF"],
    ["Excel-Export", "Monatsdaten für Buchhaltung und Lohnverrechnung"],
    ["Lohnzettel-Ablage &amp; Sicherungen", "sicher in deiner eigenen Cloud"]
  ];
  const FREE_FEATURES = "Stunden erfassen, Baustellen, Kategorien, Kalender-, Wochen- und Monatsansicht, Diäten- und Lohn-Berechnung, Sicherung als Datei, CSV-Export";

  function ringHtml(v){
    const parts = ringParts(v);
    const cls = v.mode === "pro" ? "pro" : (v.mode === "trial" || v.mode === "anon" ? "" : "off");
    return '<div class="pf-ring ' + cls + '"><svg viewBox="0 0 156 156" aria-hidden="true"><circle class="track" cx="78" cy="78" r="66" fill="none" stroke-width="10"/>' +
      '<circle class="bar" data-pf-live="bar" cx="78" cy="78" r="66" fill="none" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + RING_C + '" stroke-dashoffset="' + (RING_C * (1 - v.frac)) + '"/></svg>' +
      '<div class="pf-ring-in"><div class="pf-ring-big' + (parts.big.length > 6 ? ' pf-long' : '') + '" data-pf-live="big">' + esc(parts.big) + '</div><div class="pf-ring-small" data-pf-live="small">' + esc(parts.small) + '</div></div></div>';
  }
  function subLine(sub){
    if(!sub) return "";
    const st = sub.status;
    if(st === "active") return "Nächste Verlängerung: " + esc(fmtDate(sub.paidUntil)) + ".";
    if(st === "payment_failed") return "Die letzte Zahlung ist fehlgeschlagen. PRO bleibt noch bis " + esc(fmtDate(sub.accessUntil)) + " aktiv – bitte prüfe deine Zahlungsart bei PayPal.";
    if(st === "suspended") return "Das Abo ist bei PayPal pausiert. PRO bleibt bis " + esc(fmtDate(sub.accessUntil)) + " aktiv.";
    if(st === "cancelled") return "Gekündigt – PRO bleibt bis " + esc(fmtDate(sub.accessUntil)) + " aktiv.";
    return "";
  }
  function heroHtml(v, p){
    let title = "", text = "";
    if(!me){
      title = "PRO 7 Tage gratis testen";
      text = "Alle PRO-Funktionen, ohne Zahlungsdaten. Die Testphase startet, sobald du deine E-Mail-Adresse bestätigt hast, und endet automatisch.";
      v = Object.assign({}, v, { mode:"anon", frac:1 });
    }else if(v.mode === "trial"){
      title = p.welcome ? "Willkommen bei PRO!" : "Deine PRO-Testphase läuft";
      text = 'Endet am <b data-pf-live="until">' + esc(fmtDateTime(v.until)) + '</b>. Danach bleiben alle deine Daten erhalten – nur die PRO-Funktionen werden gesperrt.';
    }else if(v.mode === "pro"){
      const src = v.source;
      title = src === "subscription" ? "PRO ist aktiv" : "PRO per Lizenz";
      if(src === "subscription") text = subLine(v.sub) || "Danke für deine Unterstützung!";
      else text = v.ps && v.ps.permanent ? "Deine Lizenz gilt unbegrenzt." : "Deine Lizenz gilt bis " + esc(fmtDateTime(v.until)) + ".";
    }else if(v.mode === "expired"){
      title = "Testphase abgelaufen";
      text = "Deine Daten sind sicher und bleiben erhalten. Mit PRO schaltest du die gesperrten Funktionen wieder frei.";
    }else if(v.mode === "free"){
      title = "Kostenlose Version";
      text = "Alle Grundfunktionen sind frei. PRO schaltet Cloud-Sync, KI, PDF- und Excel-Export frei.";
    }else if(v.mode === "stale"){
      title = "PRO wird geprüft";
      text = "Bitte verbinde dich mit dem Internet, damit dein PRO-Status bestätigt werden kann. Deine Daten sind nicht betroffen.";
    }else{
      title = "Konto wird geprüft";
      text = "Dein Konto konnte noch nicht bestätigt werden. Bitte mit dem Internet verbinden oder neu anmelden.";
    }
    return '<div class="pf-hero">' + ringHtml(v) + '<h2>' + esc(title) + '</h2><p>' + text + '</p></div>';
  }
  function plansHtml(sel){
    const P = (cfg && cfg.plans) || {};
    const m = P.monthly, y = P.yearly;
    if(!m || !y) return "";
    const save = Math.max(0, m.cents * 12 - y.cents);
    const btn = (id, nm, price, unit, sub, extra)=>
      '<button type="button" class="pf-plan' + (sel === id ? " on" : "") + '" role="radio" aria-checked="' + (sel === id) + '" data-plan="' + id + '">' + (extra ? '<span class="save">' + esc(extra) + '</span>' : "") +
      '<div class="nm">' + nm + '</div><div class="pr">' + price + ' <small>' + unit + '</small></div><div class="sb">' + sub + '</div></button>';
    return '<div class="pf-plans" role="radiogroup" aria-label="Tarif wählen">' +
      btn("monthly", "Monatlich", esc(fmtEuro(m.cents)), "/ Monat", "jederzeit kündbar") +
      btn("yearly", "Jährlich", esc(fmtEuro(y.cents)), "/ Jahr", "≈ " + esc(fmtEuro(Math.round(y.cents / 12))) + " pro Monat", save > 0 ? "Spare " + fmtEuro(save) : "") + '</div>';
  }
  function featuresHtml(){
    return '<div class="pf-card"><h3>Das steckt in PRO</h3>' +
      PRO_FEATURES.map(f=>'<div class="pf-feat"><span class="ic">✓</span><div>' + f[0] + '<small>' + f[1] + '</small></div></div>').join("") +
      '<div class="pf-feat free"><span class="ic">•</span><div>Immer kostenlos<small>' + FREE_FEATURES + '</small></div></div></div>';
  }
  function redeemCardHtml(){
    return '<div class="pf-card" data-pf-redeem><h3>Aktivierungscode</h3><p>Du hast einen Code erhalten? Gib ihn hier ein, um PRO freizuschalten.</p>' +
      '<form data-pf-form="redeem" novalidate><input class="pf-input pf-code" name="code" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="19" placeholder="PRO-XXXX-XXXX-XXXX" aria-label="Aktivierungscode">' +
      '<div class="pf-actions"><button class="primary-btn" type="submit">Code einlösen</button></div></form></div>';
  }
  function formatCodeInput(raw){
    let s = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if(s.length > 3 && s.slice(0, 3) !== "PRO") s = "PRO" + s;
    s = s.slice(0, 15);
    const parts = [s.slice(0, 3), s.slice(3, 7), s.slice(7, 11), s.slice(11, 15)].filter(Boolean);
    return parts.join("-");
  }
  function bindRedeem(body){
    const inp = body.querySelector('[data-pf-redeem] input[name="code"]');
    if(inp) inp.addEventListener("input", ()=>{ const f = formatCodeInput(inp.value); if(f !== inp.value) inp.value = f; });
    onSubmit(body, "redeem", async d=>{
      const code = String(d.code || "").trim();
      if(code.length < 15) throw new Error("Bitte gib den vollständigen Code ein (PRO-XXXX-XXXX-XXXX).");
      const r = await api("/api/codes/redeem", { code });
      await applyMe(r);
      const red = r.redeemed || {};
      const until = red.endsAt ? "gültig bis " + fmtDateTime(red.endsAt) : "unbegrenzt gültig";
      toast("Code eingelöst: " + (red.label || "PRO") + " – " + until, 5000);
      if(UI.open) renderScreen();
      const b2 = $pf("pf-body");
      if(b2) setMsg(b2, "ok", "Code eingelöst: " + (red.label || "PRO") + " – " + until + ".");
    });
  }
  function subCardHtml(v){
    const s = v.sub;
    if(!s || s.status === "abandoned" || s.status === "approval_pending") return "";
    const st = SUB_STATUS[s.status] || { t:s.status, k:"" };
    const live = ["active", "payment_failed", "suspended"].indexOf(s.status) >= 0;
    return '<div class="pf-card"><h3>Dein Abo</h3>' +
      '<div class="pf-kv"><span>Tarif</span><b>' + (s.plan === "yearly" ? "Jährlich" : "Monatlich") + '</b></div>' +
      '<div class="pf-kv"><span>Status</span><b><span class="pf-badge ' + st.k + '">' + esc(st.t) + '</span></b></div>' +
      (s.paidUntil ? '<div class="pf-kv"><span>Bezahlt bis</span><b>' + esc(fmtDate(s.paidUntil)) + '</b></div>' : "") +
      (s.accessUntil && s.status !== "active" ? '<div class="pf-kv"><span>PRO aktiv bis</span><b>' + esc(fmtDate(s.accessUntil)) + '</b></div>' : "") +
      (s.status === "payment_failed" ? '<div class="pf-msg err">Die letzte Zahlung ist fehlgeschlagen. Bitte aktualisiere deine Zahlungsart in PayPal – PayPal versucht es automatisch erneut.</div>' : "") +
      '<div class="pf-actions">' +
      '<button type="button" class="secondary-btn" data-pf="syncsub" style="margin-top:0;">Status bei PayPal abgleichen</button>' +
      (live ? '<button type="button" class="pf-textbtn danger" data-pf="cancelsub">Abo kündigen</button>' : "") + '</div></div>';
  }
  function licCardHtml(v){
    const lics = (v.licenses || []).filter(l=>l.active || !l.revokedAt);
    if(!lics.length) return "";
    return '<div class="pf-card"><h3>Deine Lizenzen</h3><div class="pf-list">' + lics.map(l=>{
      const label = LICENSE_LABELS[l.type] || l.type;
      const state = l.revokedAt ? '<span class="pf-badge off">Entzogen</span>' : l.active ? '<span class="pf-badge">Aktiv</span>' : '<span class="pf-badge warn">Abgelaufen</span>';
      return '<div class="pf-li"><div class="l"><b>' + esc(label) + '</b><span>' + (l.endsAt ? "gültig bis " + esc(fmtDate(l.endsAt)) : "unbegrenzt gültig") + (l.codeHint ? " · " + esc(l.codeHint) : "") + '</span></div><div class="r">' + state + '</div></div>';
    }).join("") + '</div></div>';
  }

  SCREENS.pro = function(p, top){
    const v = view();
    top.mode = v.mode;
    top.plan = top.plan || "yearly";
    const liveSub = v.sub && ["active", "payment_failed", "suspended"].indexOf(v.sub.status) >= 0;
    const permanent = v.mode === "pro" && v.ps && v.ps.permanent;
    let html = heroHtml(v, p);
    if(p.expiredNotice) html += '<div class="pf-msg info"><b>Deine Testphase ist zu Ende.</b> Alle Einträge und Einstellungen sind unverändert da. Gesperrt sind nur die PRO-Funktionen.</div>';
    html += '<div data-pf-msg class="pf-msg"></div>';
    if(!me){
      html += featuresHtml();
      html += '<div class="pf-actions"><button type="button" class="primary-btn" data-pf="register">Kostenlos registrieren &amp; testen</button>' +
        '<button type="button" class="secondary-btn" data-pf="login">Ich habe schon ein Konto</button></div>';
    }else{
      if(v.mode === "stale" || v.mode === "unverified"){
        html += '<div class="pf-actions"><button type="button" class="primary-btn" data-pf="recheck">Jetzt prüfen</button></div>';
      }
      if(!liveSub && !permanent){
        html += '<div class="pf-card"><h3>PRO freischalten</h3>' + plansHtml(top.plan) +
          (cfg && cfg.paypalReady === false ? '<div class="pf-msg info">Die Zahlung per PayPal wird gerade eingerichtet und ist deshalb noch nicht möglich. Aktivierungscodes funktionieren schon.</div>' : "") +
          '<button type="button" class="primary-btn" data-pf="subscribe" style="margin-top:0;"' + (cfg && cfg.paypalReady === false ? " disabled" : "") + '>Jetzt zahlungspflichtig abonnieren</button>' +
          '<p class="pf-fine">Du wirst zu PayPal weitergeleitet und bestätigst dort das Abo. Es verlängert sich automatisch um den gewählten Zeitraum, bis du kündigst – jederzeit hier in der App oder in deinem PayPal-Konto. Preise inkl. USt. ' +
          'Mit dem Klick akzeptierst du die <a href="/legal/agb.html" target="_blank" rel="noopener">Nutzungsbedingungen</a> und nimmst die <a href="/legal/datenschutz.html" target="_blank" rel="noopener">Datenschutzerklärung</a> zur Kenntnis.</p></div>';
      }
      html += subCardHtml(v);
      html += licCardHtml(v);
      if(!(v.mode === "pro" && permanent)) html += redeemCardHtml();
      html += featuresHtml();
      html += '<button type="button" class="pf-textbtn" data-pf="account">Konto &amp; Sicherheit</button>';
    }
    return {
      title:"Stundennachweis PRO",
      html,
      bind(body){
        const q = s=>body.querySelector(s);
        body.querySelectorAll("[data-plan]").forEach(b=>b.addEventListener("click", ()=>{
          top.plan = b.dataset.plan;
          body.querySelectorAll("[data-plan]").forEach(x=>{ x.classList.toggle("on", x === b); x.setAttribute("aria-checked", String(x === b)); });
        }));
        const reg = q('[data-pf="register"]'); if(reg) reg.addEventListener("click", ()=>go("auth", { tab:"register" }));
        const lg = q('[data-pf="login"]'); if(lg) lg.addEventListener("click", ()=>go("auth", { tab:"login" }));
        const ac = q('[data-pf="account"]'); if(ac) ac.addEventListener("click", ()=>go("account"));
        const rc = q('[data-pf="recheck"]');
        if(rc) onClick(body, '[data-pf="recheck"]', async ()=>{ const ok = await refresh(); if(!ok) throw new Error("Keine Verbindung zum Server. Bitte Internet prüfen."); if(UI.open) renderScreen(); });
        onClick(body, '[data-pf="subscribe"]', async btn=>{
          const r = await api("/api/billing/subscribe", { plan:top.plan });
          let host = ""; try{ host = new URL(r.approveUrl).hostname; }catch(e){ host = ""; }
          if(!/(^|\.)paypal\.com$/.test(host)) throw new Error("PayPal hat eine unerwartete Adresse geliefert. Bitte später noch einmal versuchen.");
          store.setJson(K.pendingSub, { id:r.subscriptionId, at:Date.now() });
          btn.innerHTML = '<span class="pf-spin"></span>Weiter zu PayPal …'; btn.dataset.keepLabel = "1";
          window.location.assign(r.approveUrl);
        });
        onClick(body, '[data-pf="syncsub"]', async ()=>{
          const d = await api("/api/billing/refresh", {});
          await applyMe(d);
          if(UI.open) renderScreen();
          const b2 = $pf("pf-body"); if(b2) setMsg(b2, "ok", "Status ist aktuell.");
        });
        onClick(body, '[data-pf="cancelsub"]', async ()=>{
          const until = v.sub && v.sub.accessUntil ? fmtDate(v.sub.paidUntil || v.sub.accessUntil) : "dem Ende des bezahlten Zeitraums";
          const c = await ask({ title:"Abo kündigen?", html:"Das Abo wird bei PayPal beendet. PRO bleibt <b>bis " + esc(until) + "</b> aktiv, danach werden die PRO-Funktionen gesperrt. Deine Daten bleiben erhalten.", buttons:[{ label:"Abo kündigen", value:"yes", danger:true }, { label:"Behalten", value:"no", primary:true }] });
          if(c !== "yes") return;
          const d = await api("/api/billing/cancel", {});
          await applyMe(d);
          if(UI.open) renderScreen();
          const b2 = $pf("pf-body"); if(b2) setMsg(b2, "ok", "Dein Abo wurde gekündigt. PRO bleibt bis zum Ende des bezahlten Zeitraums aktiv.");
        });
        bindRedeem(body);
      }
    };
  };

  /* Code-Eingabe als eigene Seite (Menü) */
  SCREENS.redeem = function(){
    return {
      title:"Code einlösen",
      html:'<p class="pf-lead">Gib deinen Aktivierungscode ein. Er schaltet PRO für den auf dem Code angegebenen Zeitraum frei. Jeder Code kann nur einmal verwendet werden.</p><div data-pf-msg class="pf-msg"></div>' + redeemCardHtml(),
      bind(body){ bindRedeem(body); }
    };
  };

  /* Falls die Rückkehr von PayPal in einem anderen Browser-Fenster stattfand (z. B. Safari statt der Home-Bildschirm-App): nach der Anmeldung einmal still nachfragen */
  async function resumePendingSub(){
    try{
      const pend = store.getJson(K.pendingSub);
      if(!pend || !pend.id || !me) return;
      if(Date.now() - (pend.at || 0) > 3 * HOUR_MS){ store.del(K.pendingSub); return; }
      if(UI.open) return;                                       // gerade läuft schon eine Anzeige (z. B. die Bestätigungsseite)
      try{
        const d = await api("/api/billing/confirm", { subscriptionId:pend.id });
        await applyMe(d);
        const s = d.entitlement && d.entitlement.subscription;
        if(s && (s.status === "active" || s.status === "payment_failed")){ store.del(K.pendingSub); toast("PRO ist freigeschaltet – danke für dein Abo!", 5000); }
      }catch(e){ if(e && e.code === "no_subscription") store.del(K.pendingSub); }
    }catch(e){}
  }

  /* ---------- Rückkehr von PayPal ---------- */
  async function handlePaypalReturn(subIdFromUrl){
    const pend = store.getJson(K.pendingSub);
    const subId = subIdFromUrl || (pend && pend.id) || "";
    go("paypal", { subId }, { root:true });
  }
  SCREENS.paypal = function(p){
    return {
      title:"Zahlung",
      html:'<div class="pf-center" style="padding:26px 0 10px;"><span class="pf-spin"></span>Wir bestätigen deine Zahlung bei PayPal …</div><div data-pf-msg class="pf-msg"></div>',
      async bind(body){
        const showDone = (title, text, kind)=>{
          body.innerHTML = '<div class="pf-center"><div class="pf-icon-big' + (kind === "ok" ? "" : " warn") + '">' + (kind === "ok" ? "✓" : "…") + '</div></div><div class="pf-hero"><h2>' + esc(title) + '</h2><p>' + text + '</p></div>' +
            '<div class="pf-actions"><button type="button" class="primary-btn" data-pf="close">' + (kind === "ok" ? "Los geht’s" : "Schließen") + '</button></div>';
          body.querySelector('[data-pf="close"]').addEventListener("click", ()=>{ if(me) go("pro", {}, { root:true }); else hideSheet(); });
        };
        if(!me){
          if(p.subId) store.setJson(K.pendingSub, { id:p.subId, at:Date.now() });
          body.innerHTML = '<div class="pf-center"><div class="pf-icon-big warn">…</div></div><div class="pf-hero"><h2>Fast fertig</h2><p>Wenn du die Zahlung bei PayPal bestätigt hast, schalten wir PRO automatisch frei. Melde dich in der App an, um den Status zu sehen.</p></div>' +
            '<div class="pf-actions"><button type="button" class="primary-btn" data-pf="login">Anmelden</button></div>';
          body.querySelector('[data-pf="login"]').addEventListener("click", ()=>go("auth", { tab:"login" }, { root:true }));
          return;
        }
        let lastErr = null;
        for(let i = 0; i < 8; i++){
          if(!UI.open || !body.isConnected) return;
          try{
            const d = await api("/api/billing/confirm", p.subId ? { subscriptionId:p.subId } : {});
            await applyMe(d);
            const s = d.entitlement && d.entitlement.subscription;
            if(s && (s.status === "active" || s.status === "payment_failed") && d.entitlement.pro){
              store.del(K.pendingSub);
              showDone("PRO ist freigeschaltet", "Danke für dein Abo! Alle PRO-Funktionen sind ab sofort verfügbar. Eine Bestätigung bekommst du von PayPal per E-Mail.", "ok");
              return;
            }
            lastErr = null;
          }catch(e){
            lastErr = e;
            if(e.code === "no_subscription"){ showDone("Kein Abo gefunden", "Zu diesem Zahlungsvorgang gibt es in deinem Konto kein Abo. Es wurde nichts berechnet, falls du den Vorgang bei PayPal abgebrochen hast.", "warn"); return; }
          }
          await sleep(i < 3 ? 2000 : 4000);
        }
        if(lastErr && lastErr.code !== "no_subscription") showDone("PayPal antwortet noch nicht", "Wir konnten die Zahlung gerade nicht abschließend prüfen. Sobald PayPal sie bestätigt, wird PRO automatisch freigeschaltet – du musst nichts weiter tun. Du kannst die App normal weiter benutzen.", "warn");
        else showDone("Zahlung noch nicht bestätigt", "PayPal hat die Zahlung noch nicht gemeldet. Sobald sie eintrifft, wird PRO automatisch freigeschaltet. Das kann einige Minuten dauern.", "warn");
      }
    };
  };

  /* ---------- Hinweis, wenn eine PRO-Funktion ohne PRO benutzt wird ---------- */
  const FEATURE_NAMES = { sync:"Cloud-Sync", ai:"KI Einfüllen", pdf:"PDF-Export", photopdf:"Foto-Dokumentation als PDF", excel:"Excel-Export", payslip:"Lohnzettel-Ablage", backups:"Cloud-Sicherungen" };
  function upsell(feature){
    const name = FEATURE_NAMES[feature] || "Diese Funktion";
    const v = view();
    if(!me){
      go("pro", { feature }, { root:true });
      toast(name + " gehört zu PRO – melde dich an und teste 7 Tage kostenlos.", 4500);
    }else if(v.mode === "stale" || v.mode === "unverified"){
      go("pro", { feature }, { root:true });
      toast("PRO muss online bestätigt werden. Bitte mit dem Internet verbinden.", 4500);
    }else{
      go("pro", { feature, expiredNotice:v.mode === "expired" }, { root:true });
      toast(name + " ist in PRO enthalten.", 3500);
    }
  }
  // true = Funktion erlaubt. false = gesperrt (Hinweis wird gezeigt)
  function gate(feature){
    if(proState().pro) return true;
    upsell(feature);
    return false;
  }
