    /* ─────────────────────────────────────────────────────────────────────────────────────────────
       Fitness & Gesundheit 2.0 · 99_api.js – Schnittstelle zur App
       render  → vom Router der App (renderFitness) aufgerufen
       collect → Teil von collectAllData() (Schlüssel „fitness“)
       apply   → aus applyAllData(): Daten aus Zwischenspeicher/Cloud/Import zusammenführen
       ───────────────────────────────────────────────────────────────────────────────────────────── */
    try{ scheduleReminder(); }catch(e){ console.error("Fitness: Erinnerung nicht geplant", e); }
    return {
      render: renderPage,
      collect: collectOut,
      apply: (raw)=>{ applyIncoming(raw); try{ scheduleReminder(); }catch(e){} },
      // Für den Konto-Wechsel: liegen auf diesem Gerät eigene Fitness-Daten?
      hasLocalData: ()=> ST.data.sessions.length > 0 || ST.data.custom.length > 0
    };
