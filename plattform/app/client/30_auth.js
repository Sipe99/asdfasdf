  /* ---------- Anmelden, Registrieren, E-Mail-Bestätigung, Passwort vergessen ---------- */
  const sleep = (ms)=>new Promise(r=>setTimeout(r, ms));
  let tsLoading = null;
  function loadTurnstile(){
    if(window.turnstile) return Promise.resolve(window.turnstile);
    if(tsLoading) return tsLoading;
    tsLoading = new Promise((res, rej)=>{
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = ()=>res(window.turnstile);
      s.onerror = ()=>{ tsLoading = null; rej(new Error("Die Roboter-Prüfung konnte nicht geladen werden. Bitte Internet prüfen.")); };
      document.head.appendChild(s);
    });
    return tsLoading;
  }
  async function mountTurnstile(root, st){
    const holder = root.querySelector("[data-pf-ts]");
    if(!holder || !cfg || !cfg.turnstileSiteKey) return;
    try{
      const ts = await loadTurnstile();
      st.tsId = ts.render(holder, {
        sitekey:cfg.turnstileSiteKey, theme:document.body.classList.contains("dark") ? "dark" : "light",
        callback:tok=>{ st.ts = tok; }, "expired-callback":()=>{ st.ts = ""; }, "error-callback":()=>{ st.ts = ""; }
      });
    }catch(e){ setMsg(root, "err", e.message); }
  }

  function legalLinks(){
    return '<a href="/legal/datenschutz.html" target="_blank" rel="noopener">Datenschutzerklärung</a> und die <a href="/legal/agb.html" target="_blank" rel="noopener">Nutzungsbedingungen</a>';
  }

  SCREENS.auth = function(p){
    const tab = p.tab === "register" ? "register" : "login";
    const email = p.email || store.get("sn_pf_lastemail") || "";
    let html = '<p class="pf-lead">' + (tab === "register"
      ? 'Erstelle dein Konto und teste <b>alle PRO-Funktionen 7 Tage kostenlos</b> – ohne Zahlungsdaten. Deine Arbeitszeit-Daten bleiben auf deinem Gerät bzw. in deiner eigenen Cloud.'
      : 'Melde dich an, um PRO zu nutzen und auf allen Geräten mit demselben Konto zu arbeiten.') + '</p>';
    html += '<div class="pf-seg" role="tablist"><button type="button" role="tab" data-pf-tab="login" class="' + (tab === "login" ? "on" : "") + '">Anmelden</button>' +
      '<button type="button" role="tab" data-pf-tab="register" class="' + (tab === "register" ? "on" : "") + '">Registrieren</button></div>';
    html += '<div data-pf-msg class="pf-msg"></div>';
    if(tab === "login"){
      html += '<form data-pf-form="login" novalidate>' +
        field("E-Mail", "email", "email", { value:email, auto:"username", mode:"email", required:true }) +
        field("Passwort", "password", "password", { auto:"current-password", required:true }) +
        '<div data-pf-totp hidden>' + field("Zwei-Faktor-Code", "totp", "text", { auto:"one-time-code", mode:"numeric", max:8, cls:"pf-code", ph:"123456", help:"Der 6-stellige Code aus deiner Authenticator-App." }) + '</div>' +
        '<div class="pf-actions"><button class="primary-btn" type="submit">Anmelden</button></div></form>' +
        '<button type="button" class="pf-textbtn" data-pf="forgot">Passwort vergessen?</button>';
    }else{
      html += '<form data-pf-form="register" novalidate>' +
        field("Name (optional)", "name", "text", { auto:"name", max:80 }) +
        field("E-Mail", "email", "email", { value:email, auto:"username", mode:"email", required:true, help:"An diese Adresse schicken wir den Bestätigungslink. Mit der Bestätigung startet deine Testphase." }) +
        field("Passwort", "password", "password", { auto:"new-password", required:true, help:"Mindestens 10 Zeichen. Am besten ein langer Satz oder ein Passwort-Manager." }) +
        '<label class="pf-check-row"><input type="checkbox" name="terms"><span>Ich habe die ' + legalLinks() + ' gelesen und akzeptiere sie.</span></label>' +
        '<div data-pf-ts style="margin-top:10px;"></div>' +
        '<div class="pf-actions"><button class="primary-btn" type="submit">Konto erstellen &amp; Testphase vorbereiten</button></div></form>' +
        '<p class="pf-fine">Die kostenlose PRO-Testphase (7 Tage) startet, sobald du deine E-Mail-Adresse bestätigt hast. Sie endet automatisch – es entsteht kein Abo und es werden keine Zahlungsdaten verlangt.</p>';
    }
    return {
      title:tab === "register" ? "Konto erstellen" : "Anmelden",
      html,
      bind(body){
        if(p.notice) setMsg(body, p.noticeKind || "ok", p.notice);
        body.querySelectorAll("[data-pf-tab]").forEach(b=>b.addEventListener("click", ()=>{
          const em = body.querySelector('input[name="email"]');
          go("auth", { tab:b.dataset.pfTab, email:em ? em.value : "", noFocus:true }, { replace:true });
        }));
        const forgot = body.querySelector('[data-pf="forgot"]');
        if(forgot) forgot.addEventListener("click", ()=>{ const em = body.querySelector('input[name="email"]'); go("forgot", { email:em ? em.value : "" }); });
        const st = {};
        if(tab === "register") mountTurnstile(body, st);
        onSubmit(body, "login", async d=>{
          const em = String(d.email || "").trim();
          if(!validEmailClient(em)) throw new Error("Bitte gib eine gültige E-Mail-Adresse ein.");
          if(!d.password) throw new Error("Bitte gib dein Passwort ein.");
          let r;
          try{ r = await api("/api/auth/login", { email:em, password:d.password, totp:d.totp ? String(d.totp).replace(/\s+/g, "") : undefined }); }
          catch(e){
            if(e.code === "totp_required" || e.code === "bad_totp"){
              body.querySelector("[data-pf-totp]").hidden = false;
              const t = body.querySelector('input[name="totp"]'); if(t) t.focus();
              setMsg(body, e.code === "bad_totp" ? "err" : "info", e.message);
              return;
            }
            if(e.code === "not_verified"){
              setMsg(body, "err", esc(e.message) + ' <button type="button" class="pf-link" data-pf-resend>Link erneut senden</button>', true);
              const rb = body.querySelector("[data-pf-resend]");
              if(rb) rb.addEventListener("click", async ()=>{ try{ const x = await api("/api/auth/resend", { email:em }); setMsg(body, "ok", x.message); }catch(err){ setMsg(body, "err", err.message); } });
              return;
            }
            throw e;
          }
          store.set("sn_pf_lastemail", em);
          await onLoggedIn(r);
        });
        onSubmit(body, "register", async d=>{
          const em = String(d.email || "").trim();
          if(!validEmailClient(em)) throw new Error("Bitte gib eine gültige E-Mail-Adresse ein.");
          if(String(d.password || "").length < 10) throw new Error("Das Passwort braucht mindestens 10 Zeichen.");
          if(!d.terms) throw new Error("Bitte bestätige Datenschutzerklärung und Nutzungsbedingungen.");
          if(cfg && cfg.turnstileSiteKey && !st.ts) throw new Error("Bitte bestätige zuerst die Roboter-Prüfung.");
          try{
            await api("/api/auth/register", { email:em, password:d.password, name:String(d.name || "").trim(), acceptTerms:true, turnstile:st.ts || undefined });
          }finally{
            if(window.turnstile && st.tsId != null){ try{ window.turnstile.reset(st.tsId); st.ts = ""; }catch(e){} }
          }
          store.set("sn_pf_lastemail", em);
          go("registered", { email:em }, { replace:true });
        });
      }
    };
  };

  SCREENS.registered = function(p){
    return {
      title:"Fast geschafft",
      html:'<div class="pf-center"><div class="pf-icon-big warn">✉</div></div>' +
        '<p class="pf-lead pf-center">Wir haben dir eine E-Mail an <b>' + esc(p.email) + '</b> geschickt. Tippe darin auf den <b>Bestätigungslink</b> – danach startet deine kostenlose 7-Tage-PRO-Testphase.</p>' +
        '<div data-pf-msg class="pf-msg"></div>' +
        '<div class="pf-card"><h3>Keine E-Mail bekommen?</h3><p>Schau auch im Spam-Ordner nach. Der Link ist 24 Stunden gültig.</p>' +
        '<button type="button" class="secondary-btn" data-pf="resend" style="margin-top:0;">E-Mail erneut senden</button></div>' +
        '<div class="pf-actions"><button type="button" class="primary-btn" data-pf="tologin">Zur Anmeldung</button></div>' +
        '<button type="button" class="pf-textbtn" data-pf="other">Falsche Adresse? <b>Neu registrieren</b></button>',
      bind(body){
        const rb = body.querySelector('[data-pf="resend"]');
        rb.addEventListener("click", async ()=>{
          if(rb.disabled) return;
          rb.disabled = true;
          try{ const x = await api("/api/auth/resend", { email:p.email }); setMsg(body, "ok", x.message); }
          catch(e){ setMsg(body, "err", e.message); }
          let s = 30; const orig = "E-Mail erneut senden";
          const iv = setInterval(()=>{ if(!rb.isConnected){ clearInterval(iv); return; } s--; if(s <= 0){ clearInterval(iv); rb.disabled = false; rb.textContent = orig; } else rb.textContent = orig + " (" + s + ")"; }, 1000);
          rb.textContent = orig + " (30)";
        });
        body.querySelector('[data-pf="tologin"]').addEventListener("click", ()=>go("auth", { tab:"login", email:p.email }, { root:true }));
        body.querySelector('[data-pf="other"]').addEventListener("click", ()=>go("auth", { tab:"register" }, { root:true }));
      }
    };
  };

  SCREENS.forgot = function(p){
    return {
      title:"Passwort vergessen",
      html:'<p class="pf-lead">Gib die E-Mail-Adresse deines Kontos ein. Wir schicken dir einen Link, mit dem du ein neues Passwort festlegen kannst (1 Stunde gültig).</p>' +
        '<div data-pf-msg class="pf-msg"></div>' +
        '<form data-pf-form="forgot" novalidate>' + field("E-Mail", "email", "email", { value:p.email || "", auto:"username", mode:"email", required:true }) +
        '<div class="pf-actions"><button class="primary-btn" type="submit">Link senden</button></div></form>',
      bind(body){
        onSubmit(body, "forgot", async d=>{
          const em = String(d.email || "").trim();
          if(!validEmailClient(em)) throw new Error("Bitte gib eine gültige E-Mail-Adresse ein.");
          const x = await api("/api/auth/forgot", { email:em });
          setMsg(body, "ok", x.message);
        });
      }
    };
  };

  SCREENS.reset = function(p){
    return {
      title:"Neues Passwort",
      html:'<p class="pf-lead">Lege jetzt ein neues Passwort fest. Danach meldest du dich überall neu an.</p>' +
        '<div data-pf-msg class="pf-msg"></div>' +
        '<form data-pf-form="reset" novalidate>' +
        field("Neues Passwort", "password", "password", { auto:"new-password", required:true, help:"Mindestens 10 Zeichen." }) +
        field("Passwort wiederholen", "password2", "password", { auto:"new-password", required:true }) +
        '<div class="pf-actions"><button class="primary-btn" type="submit">Passwort speichern</button></div></form>',
      bind(body){
        onSubmit(body, "reset", async d=>{
          if(String(d.password || "").length < 10) throw new Error("Das Passwort braucht mindestens 10 Zeichen.");
          if(d.password !== d.password2) throw new Error("Die beiden Passwörter sind nicht gleich.");
          const x = await api("/api/auth/reset", { token:p.token, password:d.password });
          await clearMe();
          go("auth", { tab:"login", notice:x.message || "Passwort geändert. Bitte melde dich jetzt neu an.", noticeKind:"ok" }, { root:true });
        });
      }
    };
  };

  SCREENS.verify = function(p){
    return {
      title:"E-Mail bestätigen",
      html:'<div class="pf-center" style="padding:30px 0;"><span class="pf-spin"></span>E-Mail-Adresse wird bestätigt …</div><div data-pf-msg class="pf-msg"></div>',
      async bind(body){
        try{
          const r = await api("/api/auth/verify", { token:p.token });
          go("verified", { email:r.email, trial:r.trial }, { replace:true });
        }catch(e){
          body.innerHTML = '<div class="pf-center"><div class="pf-icon-big warn">!</div></div><div class="pf-msg err">' + esc(e.message) + '</div>' +
            '<div class="pf-actions"><button type="button" class="primary-btn" data-pf="tologin">Zur Anmeldung</button></div>';
          body.querySelector('[data-pf="tologin"]').addEventListener("click", ()=>go("auth", { tab:"login" }, { root:true }));
        }
      }
    };
  };
  SCREENS.verified = function(p){
    const tr = p.trial || {};
    const active = tr.state === "active";
    const rem = active ? Math.max(0, Number(tr.remainingMs) || 0) : 0;
    return {
      title:"E-Mail bestätigt",
      html:'<div class="pf-center"><div class="pf-icon-big">✓</div></div>' +
        '<div class="pf-hero"><h2>' + (active ? "Deine Testphase läuft!" : "Konto bestätigt") + '</h2>' +
        (active
          ? '<p>Du hast jetzt <b>' + esc(fmtRem(rem, true)) + '</b> lang Zugriff auf alle PRO-Funktionen (bis ' + esc(fmtDateTime(tr.endsAt)) + ').</p>'
          : '<p>Die kostenlose Testphase wurde für diese E-Mail-Adresse schon einmal genutzt. Du kannst PRO aber jederzeit freischalten – oder die kostenlosen Funktionen weiter nutzen.</p>') +
        '</div><div class="pf-actions"><button type="button" class="primary-btn" data-pf="login">Jetzt anmelden</button></div>',
      bind(body){ body.querySelector('[data-pf="login"]').addEventListener("click", ()=>go("auth", { tab:"login", email:p.email }, { root:true })); }
    };
  };

  /* ---------- nach erfolgreicher Anmeldung ---------- */
  async function onLoggedIn(r){
    await applyMe(r);
    const ok = await ensureOwner();
    if(!ok) return;
    hideSheet();
    const sheetFollows = maybeWelcomeBack() || maybeShowExpired();
    if(!sheetFollows) toast("Angemeldet als " + (r.user.name || r.user.email));   // folgt ein Willkommens-/Ablauf-Fenster, braucht es die zusätzliche Einblendung nicht
    reportDropbox(true);
    resumePendingSub();
  }
  async function logoutServer(){
    try{ await api("/api/auth/logout", {}); }catch(e){ /* offline: lokal trotzdem abmelden */ }
    await clearMe();
  }

  /* ---------- Konto-Wechsel auf einem Gerät: jeder sieht nur seine eigenen Daten ---------- */
  function hasLocalWork(){
    try{ if(typeof entries === "object" && entries && !isDemoData && Object.keys(entries).some(dt=>entryHasContent(entries[dt]))) return true; }catch(e){}
    try{ if(typeof rememberedSyncProvider === "function" && rememberedSyncProvider()) return true; }catch(e){}
    try{ if(__fit && typeof __fit.hasLocalData === "function" && __fit.hasLocalData()) return true; }catch(e){}   // Fitness-Einheiten, eigene Programme
    return false;
  }
  async function wipeLocalData(){
    window.__pfWiping = true;                                     // der Zwischenspeicher der App schreibt ab jetzt nichts mehr zurück
    try{ clearSyncCredentials(); }catch(e){}
    try{
      const keys = [];
      for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k && /^(zeiterfassung:|stundennachweis_)/.test(k)) keys.push(k); }
      keys.forEach(k=>localStorage.removeItem(k));
    }catch(e){}
    try{ await new Promise(res=>{ const r = indexedDB.deleteDatabase("stundennachweis-cache"); r.onsuccess = r.onerror = r.onblocked = ()=>res(); setTimeout(res, 1500); }); }catch(e){}
  }
  async function ensureOwner(){
    if(!me) return true;
    const uid = me.user.id, owner = store.get(K.owner);
    if(!owner){ store.set(K.owner, uid); return true; }
    if(owner === uid) return true;
    if(!hasLocalWork()){ store.set(K.owner, uid); return true; }
    const c = await ask({
      title:"Daten eines anderen Kontos",
      html:"Auf diesem Gerät liegen noch Arbeitsdaten (oder eine Cloud-Anmeldung) von einem <b>anderen Konto</b>. Damit jeder nur seine eigenen Daten sieht, müssen sie vor der Anmeldung von diesem Gerät entfernt werden. Deine Daten in einer Cloud bleiben dort unverändert.",
      buttons:[{ label:"Sicherung laden, dann entfernen", value:"backup", primary:true }, { label:"Ohne Sicherung entfernen", value:"wipe" }, { label:"Abbrechen und abmelden", value:"cancel" }]
    });
    if(c === "cancel"){ await logoutServer(); return false; }
    if(c === "backup"){ try{ downloadDataFile(); }catch(e){} await sleep(900); }
    store.set(K.owner, uid);
    await wipeLocalData();
    location.reload();
    return false;
  }
  async function logout(){
    const c = await ask({
      title:"Abmelden?",
      html:"Du kannst dich jederzeit wieder anmelden. Deine Arbeitsdaten bleiben auf diesem Gerät, außer du entfernst sie jetzt (z. B. auf einem fremden Gerät).",
      buttons:[{ label:"Abmelden", value:"keep", primary:true }, { label:"Abmelden und Daten von diesem Gerät entfernen", value:"wipe" }, { label:"Abbrechen", value:"cancel" }]
    });
    if(c === "cancel" || c == null) return;
    if(c === "wipe"){
      const sure = await ask({ title:"Wirklich entfernen?", html:"Alle Einträge, Einstellungen und die Cloud-Anmeldung werden von <b>diesem Gerät</b> gelöscht. Was in deiner Cloud liegt, bleibt erhalten. Lade vorher eine Sicherung, wenn du nicht sicher bist.", buttons:[{ label:"Sicherung laden und entfernen", value:"backup", primary:true }, { label:"Ohne Sicherung entfernen", value:"wipe", danger:true }, { label:"Abbrechen", value:"cancel" }] });
      if(sure === "cancel" || sure == null) return;
      if(sure === "backup"){ try{ downloadDataFile(); }catch(e){} await sleep(900); }
      await logoutServer();
      store.del(K.owner);
      await wipeLocalData();
      location.reload();
      return;
    }
    await logoutServer();
    hideSheet();
    toast("Abgemeldet");
  }
