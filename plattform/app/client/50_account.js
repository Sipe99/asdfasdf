  /* ---------- Konto & Sicherheit ---------- */
  function uaLabel(ua){
    ua = String(ua || "");
    const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Macintosh|Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Gerät";
    const br = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /CriOS|Chrome/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "Browser";
    return os + " · " + br;
  }
  function chunk4(s){ return String(s || "").replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim(); }

  SCREENS.account = function(){
    if(!me) return SCREENS.auth({});
    const u = me.user;
    const dbxOn = (()=>{ try{ return typeof isDropboxConnected === "function" && isDropboxConnected(); }catch(e){ return false; } })();
    const share = store.get("sn_pf_dbxshare") === "1";
    let html = '<div data-pf-msg class="pf-msg"></div>';
    html += '<div class="pf-card"><h3>Konto</h3>' +
      '<div class="pf-kv"><span>E-Mail</span><b>' + esc(u.email) + '</b></div>' +
      '<div class="pf-kv"><span>Seit</span><b>' + esc(fmtDate(u.createdAt)) + '</b></div>' +
      (u.role === "admin" ? '<div class="pf-kv"><span>Rolle</span><b><span class="pf-badge warn">Admin</span></b></div>' : "") +
      '<form data-pf-form="name" novalidate>' + field("Name", "name", "text", { value:u.name || "", auto:"name", max:80 }) +
      '<div class="pf-actions"><button class="secondary-btn" type="submit" style="margin-top:0;">Name speichern</button></div></form></div>';
    html += '<div class="pf-card"><h3>Sicherheit</h3>' +
      '<button type="button" class="secondary-btn" data-pf="password" style="margin-top:0;">Passwort ändern</button>' +
      '<button type="button" class="secondary-btn" data-pf="totp">Zwei-Faktor-Anmeldung: ' + (u.totpEnabled ? "<b>an</b>" : "aus") + '</button>' +
      '<button type="button" class="secondary-btn" data-pf="sessions">Geräte &amp; Anmeldungen</button></div>';
    html += '<div class="pf-card"><h3>PRO &amp; Abo</h3><button type="button" class="secondary-btn" data-pf="pro" style="margin-top:0;">PRO, Abo und Lizenzen ansehen</button>' +
      '<button type="button" class="secondary-btn" data-pf="redeem">Aktivierungscode einlösen</button></div>';
    html += '<div class="pf-card"><h3>Daten &amp; Datenschutz</h3>' +
      '<p>Deine Arbeitszeit-Daten liegen nie auf unserem Server – nur auf deinem Gerät bzw. in deiner eigenen Cloud. Der Server kennt nur Konto, Testphase, Abo und Lizenzen.</p>' +
      (dbxOn ? '<label class="pf-check-row" style="margin-top:4px;"><input type="checkbox" data-pf-share' + (share ? " checked" : "") + '><span>Meine Dropbox-Kennung für den Support sichtbar machen (freiwillig, nur die Kontonummer – nie Dateien oder Zugangsdaten).</span></label>' : "") +
      '<button type="button" class="secondary-btn" data-pf="export">Meine Kontodaten herunterladen</button>' +
      '<button type="button" class="pf-textbtn danger" data-pf="delete">Konto endgültig löschen</button></div>';
    if(u.role === "admin"){
      html += '<div class="pf-card"><h3>Administration</h3>' +
        (u.totpEnabled ? "" : '<div class="pf-msg info">Für den Admin-Bereich ist die <b>Zwei-Faktor-Anmeldung Pflicht</b>. Richte sie zuerst unter „Sicherheit“ ein.</div>') +
        '<button type="button" class="primary-btn" data-pf="admin" style="margin-top:0;">Admin-Bereich öffnen</button></div>';
    }
    html += '<button type="button" class="pf-textbtn danger" data-pf="logout">Abmelden</button>';
    return {
      title:"Konto & Sicherheit",
      html,
      bind(body){
        const q = s=>body.querySelector(s);
        const on = (sel, fn)=>{ const n = q(sel); if(n) n.addEventListener("click", fn); };
        on('[data-pf="password"]', ()=>go("password"));
        on('[data-pf="totp"]', ()=>go("totp"));
        on('[data-pf="sessions"]', ()=>go("sessions"));
        on('[data-pf="pro"]', ()=>go("pro"));
        on('[data-pf="redeem"]', ()=>go("redeem"));
        on('[data-pf="delete"]', ()=>go("delete"));
        on('[data-pf="logout"]', ()=>logout());
        onClick(body, '[data-pf="admin"]', ()=>openAdmin());
        onClick(body, '[data-pf="export"]', async ()=>{
          const res = await api("/api/me/export", undefined, { raw:true });
          if(!res.ok) throw new Error("Der Export ist gerade nicht möglich (" + res.status + ").");
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url; a.download = "stundennachweis-konto-export.json";
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(()=>URL.revokeObjectURL(url), 10000);
          setMsg(body, "ok", "Die Datei mit deinen Kontodaten wird heruntergeladen.");
        });
        const sh = q("[data-pf-share]");
        if(sh) sh.addEventListener("change", ()=>{ store.set("sn_pf_dbxshare", sh.checked ? "1" : ""); reportDropbox(true); setMsg(body, "ok", sh.checked ? "Deine Dropbox-Kennung ist für den Support sichtbar." : "Deine Dropbox-Kennung ist nicht mehr sichtbar."); });
        onSubmit(body, "name", async d=>{
          const r = await api("/api/me/update", { name:String(d.name || "").trim() });
          await applyMe(r);
          setMsg(body, "ok", "Name gespeichert.");
        });
      }
    };
  };

  SCREENS.password = function(){
    return {
      title:"Passwort ändern",
      html:'<p class="pf-lead">Nach der Änderung werden alle <b>anderen Geräte</b> abgemeldet.</p><div data-pf-msg class="pf-msg"></div>' +
        '<form data-pf-form="password" novalidate>' +
        field("Aktuelles Passwort", "current", "password", { auto:"current-password", required:true }) +
        field("Neues Passwort", "next", "password", { auto:"new-password", required:true, help:"Mindestens 10 Zeichen." }) +
        field("Neues Passwort wiederholen", "next2", "password", { auto:"new-password", required:true }) +
        '<div class="pf-actions"><button class="primary-btn" type="submit">Passwort ändern</button></div></form>',
      bind(body){
        onSubmit(body, "password", async (d, f)=>{
          if(String(d.next || "").length < 10) throw new Error("Das neue Passwort braucht mindestens 10 Zeichen.");
          if(d.next !== d.next2) throw new Error("Die beiden neuen Passwörter sind nicht gleich.");
          await api("/api/me/password", { current:d.current, next:d.next });
          f.reset();
          setMsg(body, "ok", "Passwort geändert. Alle anderen Geräte wurden abgemeldet.");
        });
      }
    };
  };

  SCREENS.totp = function(p, top){
    if(!me) return SCREENS.auth({});
    if(me.user.totpEnabled){
      return {
        title:"Zwei-Faktor-Anmeldung",
        html:'<div class="pf-msg ok"><b>Aktiv.</b> Beim Anmelden wird zusätzlich ein Code aus deiner Authenticator-App verlangt.</div><div data-pf-msg class="pf-msg"></div>' +
          '<div class="pf-card"><h3>Ausschalten</h3><p>Zum Ausschalten brauchst du dein Passwort und einen aktuellen Code.</p><form data-pf-form="off" novalidate>' +
          field("Passwort", "password", "password", { auto:"current-password", required:true }) +
          field("Code", "code", "text", { auto:"one-time-code", mode:"numeric", max:8, cls:"pf-code", ph:"123456" }) +
          '<div class="pf-actions"><button class="secondary-btn" type="submit" style="margin-top:0;">Zwei-Faktor ausschalten</button></div></form></div>',
        bind(body){
          onSubmit(body, "off", async d=>{
            await api("/api/me/totp/disable", { password:d.password, code:String(d.code || "").replace(/\s+/g, "") });
            await refresh();
            back();
            toast("Zwei-Faktor-Anmeldung ausgeschaltet");
          });
        }
      };
    }
    const s = top.secret;
    if(!s){
      return {
        title:"Zwei-Faktor-Anmeldung",
        html:'<p class="pf-lead">Mit einer Authenticator-App (z. B. Google Authenticator, Microsoft Authenticator oder die Passwörter-App von Apple) schützt du dein Konto zusätzlich. Für Administratoren ist das Pflicht.</p><div data-pf-msg class="pf-msg"></div>' +
          '<div class="pf-actions"><button type="button" class="primary-btn" data-pf="start">Einrichtung starten</button></div>',
        bind(body){
          onClick(body, '[data-pf="start"]', async ()=>{
            const r = await api("/api/me/totp/setup", {});
            top.secret = r; renderScreen();
          });
        }
      };
    }
    return {
      title:"Zwei-Faktor einrichten",
      html:'<p class="pf-lead"><b>1.</b> Öffne deine Authenticator-App und füge ein neues Konto hinzu – am einfachsten per Tipp auf den Knopf, sonst mit dem Schlüssel unten (Typ: zeitbasiert).</p>' +
        '<a class="primary-btn" href="' + esc(s.otpauth) + '" style="display:block; text-align:center; text-decoration:none; margin-top:0;">In Authenticator-App öffnen</a>' +
        '<label class="pf-label">Schlüssel zum Eintippen</label><div class="pf-secret" data-pf-secret>' + chunk4(s.secret).split(" ").map(g=>'<span>' + esc(g) + '</span>').join(" ") + '</div>' +
        '<p class="pf-lead" style="margin-top:14px;"><b>2.</b> Gib den 6-stelligen Code ein, den die App jetzt anzeigt:</p><div data-pf-msg class="pf-msg"></div>' +
        '<form data-pf-form="on" novalidate>' + field("Code", "code", "text", { auto:"one-time-code", mode:"numeric", max:8, cls:"pf-code", ph:"123456", required:true }) +
        '<div class="pf-actions"><button class="primary-btn" type="submit">Zwei-Faktor einschalten</button></div></form>',
      bind(body){
        onSubmit(body, "on", async d=>{
          await api("/api/me/totp/enable", { code:String(d.code || "").replace(/\s+/g, "") });
          await refresh();
          back();
          toast("Zwei-Faktor-Anmeldung ist jetzt aktiv");
        });
      }
    };
  };

  SCREENS.sessions = function(){
    return {
      title:"Geräte & Anmeldungen",
      html:'<p class="pf-lead">Hier siehst du, wo dein Konto angemeldet ist. Unbekannte Geräte kannst du abmelden.</p><div data-pf-msg class="pf-msg"></div><div class="pf-card" data-pf-sessions><div class="pf-center"><span class="pf-spin"></span>Wird geladen …</div></div>' +
        '<button type="button" class="pf-textbtn danger" data-pf="others" hidden>Auf allen anderen Geräten abmelden</button>',
      async bind(body){
        const box = body.querySelector("[data-pf-sessions]");
        const load = async ()=>{
          try{
            const r = await api("/api/me/sessions");
            const list = r.sessions || [];
            box.innerHTML = '<div class="pf-list">' + list.map(s=>
              '<div class="pf-li"><div class="l"><b>' + esc(uaLabel(s.ua)) + (s.current ? ' <span class="pf-badge">dieses Gerät</span>' : "") + '</b><span>zuletzt aktiv ' + esc(fmtDateTime(s.lastSeenAt)) + '</span></div>' +
              (s.current ? "" : '<div class="r"><button type="button" class="pf-link" data-revoke="' + esc(s.id) + '">Abmelden</button></div>') + '</div>').join("") + '</div>';
            const o = body.querySelector('[data-pf="others"]'); if(o) o.hidden = list.length < 2;
            box.querySelectorAll("[data-revoke]").forEach(b=>b.addEventListener("click", async ()=>{
              try{ await api("/api/me/sessions/revoke", { id:b.dataset.revoke }); await load(); setMsg(body, "ok", "Gerät abgemeldet."); }catch(e){ setMsg(body, "err", e.message); }
            }));
          }catch(e){ box.innerHTML = '<div class="pf-msg err">' + esc(e.message) + '</div>'; }
        };
        onClick(body, '[data-pf="others"]', async ()=>{ await api("/api/me/sessions/revoke", { all:true }); await load(); setMsg(body, "ok", "Alle anderen Geräte wurden abgemeldet."); });
        await load();
      }
    };
  };

  SCREENS.delete = function(){
    const totp = !!(me && me.user.totpEnabled);
    return {
      title:"Konto löschen",
      html:'<div class="pf-msg err"><b>Das kann nicht rückgängig gemacht werden.</b> Dein Konto, deine Testphase, Lizenzen und Abo-Daten werden gelöscht. Ein laufendes Abo wird bei PayPal beendet. Deine Arbeitsdaten auf dem Gerät und in deiner Cloud bleiben unverändert.</div>' +
        '<div data-pf-msg class="pf-msg"></div>' +
        '<form data-pf-form="delete" novalidate>' + field("Passwort zur Bestätigung", "password", "password", { auto:"current-password", required:true }) +
        (totp ? field("Zwei-Faktor-Code", "code", "text", { auto:"one-time-code", mode:"numeric", max:8, cls:"pf-code", ph:"123456" }) : "") +
        '<label class="pf-check-row"><input type="checkbox" name="confirm"><span>Ja, ich möchte mein Konto endgültig löschen.</span></label>' +
        '<div class="pf-actions"><button class="primary-btn" type="submit" style="background:var(--cat-krank); box-shadow:none;">Konto endgültig löschen</button></div></form>',
      bind(body){
        onSubmit(body, "delete", async d=>{
          if(!d.confirm) throw new Error("Bitte bestätige mit dem Haken, dass du das Konto löschen möchtest.");
          await api("/api/me/delete", { confirm:true, password:d.password, totp:d.code ? String(d.code).replace(/\s+/g, "") : undefined });
          await clearMe();
          store.del(K.owner);
          hideSheet();
          toast("Dein Konto wurde gelöscht.", 5000);
        });
      }
    };
  };

  SCREENS.mfa = function(){
    return {
      title:"Sicherheitscode",
      html:'<p class="pf-lead">Für den Admin-Bereich brauchst du alle 12 Stunden einen aktuellen Code aus deiner Authenticator-App.</p><div data-pf-msg class="pf-msg"></div>' +
        '<form data-pf-form="mfa" novalidate>' + field("Code", "code", "text", { auto:"one-time-code", mode:"numeric", max:8, cls:"pf-code", ph:"123456", required:true }) +
        '<div class="pf-actions"><button class="primary-btn" type="submit">Bestätigen und öffnen</button></div></form>',
      bind(body){
        onSubmit(body, "mfa", async d=>{
          await api("/api/auth/mfa", { code:String(d.code || "").replace(/\s+/g, "") });
          window.location.assign("/admin");
        });
      }
    };
  };
  async function openAdmin(){
    let res;
    try{ res = await fetch("/admin", { method:"HEAD", credentials:"same-origin", cache:"no-store" }); }
    catch(e){ throw new Error("Keine Verbindung zum Server."); }
    if(res.status === 200){ window.location.assign("/admin"); return; }
    if(res.status === 403){
      if(me && me.user.totpEnabled){ go("mfa"); return; }
      toast("Für den Admin-Bereich bitte zuerst die Zwei-Faktor-Anmeldung einrichten.", 5000);
      go("totp");
      return;
    }
    throw new Error("Kein Zugriff auf den Admin-Bereich.");
  }

  /* ---------- Dropbox-Status an den Server melden (nur: verbunden ja/nein, seit wann – nie Tokens oder Dateien) ---------- */
  let dbxReporting = false, dbxTimer = null;
  async function reportDropbox(force){
    if(!active || !me || dbxReporting) return;
    let connected = false;
    try{ connected = typeof isDropboxConnected === "function" && !!isDropboxConnected(); }catch(e){ connected = false; }
    const share = store.get("sn_pf_dbxshare") === "1";
    const last = store.getJson(K.dbxRep) || {};
    const same = last.uid === me.user.id && last.connected === connected && last.share === share;
    if(!force && same && Date.now() - (last.at || 0) < 6 * HOUR_MS) return;
    dbxReporting = true;
    try{
      let accountId;
      if(connected && share){
        try{ const a = await dbxRpcNoArg("users/get_current_account"); accountId = a && a.account_id ? String(a.account_id) : undefined; }catch(e){ accountId = undefined; }
      }
      await api("/api/me/dropbox", { connected, share:!!(connected && share && accountId), accountId });
      store.setJson(K.dbxRep, { uid:me.user.id, connected, share, at:Date.now() });
    }catch(e){ /* nicht kritisch */ }
    finally{ dbxReporting = false; }
  }
  function syncUiChanged(){
    if(!active || !me) return;
    if(dbxTimer) clearTimeout(dbxTimer);
    dbxTimer = setTimeout(()=>{ dbxTimer = null; reportDropbox(false); }, 2500);
  }
