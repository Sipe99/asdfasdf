    /* ─────────────────────────────────────────────────────────────────────────────────────────────
       Fitness & Gesundheit 2.0 · 10_base.js
       Grundbausteine: Schlüssel, kleine Helfer, Bezeichnungen, Quellen, Sicherheitstexte, Symbole.
       Läuft innerhalb der App (Zugriff auf persistData, showToast, WORKOUT_LOG …), hat aber selbst
       keinen Zustand außerhalb dieses Moduls.
       ───────────────────────────────────────────────────────────────────────────────────────────── */
    const FX_SCHEMA = 1;
    const KEY_MIRROR = "stundennachweis_fitness";            // Gerätekopie (auch im Demo-Modus, wird beim Kontowechsel mit gelöscht)
    const KEY_ACTIVE = "stundennachweis_fitness_active";     // laufende Einheit (Absturz/Neuladen → „Fortsetzen?“)
    const KEY_NOTIFIED = "stundennachweis_fitness_notified"; // an welchem Tag die Erinnerung schon kam

    function esc(s){
      return String(s == null ? "" : s).replace(/[&<>"']/g, (c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
    }
    function uid(){ return "fx" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
    function clamp(v, a, b){ return Math.max(a, Math.min(b, v)); }
    function nowIso(){ return new Date().toISOString(); }
    function pad2(n){ return String(n).padStart(2, "0"); }
    function ymd(d){ return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
    function parseYmd(s){ const p = String(s || "").split("-").map(Number); return new Date(p[0], (p[1] || 1) - 1, p[2] || 1); }
    function addDays(d, n){ const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
    function mondayOf(d){ const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
    function dowIdx(d){ return (d.getDay() + 6) % 7; }   // Montag = 0 … Sonntag = 6
    function todayYmd(){ return ymd(new Date()); }

    // Zeiten: „0:45“ für Countdowns, „12 Min.“ für Dauern
    function fmtClock(sec){
      sec = Math.max(0, Math.ceil(sec));
      const m = Math.floor(sec / 60), s = sec % 60;
      return m + ":" + pad2(s);
    }
    function fmtMin(sec, approx){
      const m = Math.round((sec || 0) / 60);
      if(m < 1) return (approx ? "ca. " : "") + "< 1 Min.";
      if(m < 60) return (approx ? "ca. " : "") + m + " Min.";
      return (approx ? "ca. " : "") + Math.floor(m / 60) + " Std. " + pad2(m % 60) + " Min.";
    }
    function fmtSecShort(sec){ return sec >= 60 && sec % 60 === 0 ? (sec / 60) + " Min." : sec + " s"; }
    function plural(n, one, many){ return n + " " + (n === 1 ? one : many); }

    const WD = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
    const WD_LONG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
    const MONTHS = ["Jänner", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
    function fmtDateLong(s){ const d = parseYmd(s); return WD_LONG[dowIdx(d)] + ", " + d.getDate() + ". " + MONTHS[d.getMonth()] + " " + d.getFullYear(); }
    function fmtDateShort(s){ const d = parseYmd(s); return d.getDate() + "." + (d.getMonth() + 1) + "."; }

    const AREAS = {
      ruecken: "Unterer Rücken", bws: "Brustwirbelsäule", nacken: "Nacken & Schultern", rumpf: "Rumpf",
      gesaess: "Gesäß", huefte: "Hüfte", beine: "Beine", ganz: "Ganzkörper"
    };
    const TYPES = { kraft: "Kraft", dehnung: "Dehnung", mobil: "Mobilisation", yoga: "Yoga", atmung: "Atmung" };
    const LEVELS = { 1: "Leicht", 2: "Mittel", 3: "Fortgeschritten" };
    const INTENSITY = { 1: "sanft", 2: "moderat", 3: "kräftigend" };

    /* ── Quellen (zentral, jede Übung verweist darauf) ───────────────────────────────────────────── */
    const SOURCES = {
      "nhs-back": {
        title: "Back pain (Rückenschmerzen)", org: "NHS – National Health Service (UK)",
        url: "https://www.nhs.uk/conditions/back-pain/",
        used: "Warnzeichen, bei denen sofort Hilfe nötig ist (z. B. Taubheit im Genital-/Gesäßbereich, Probleme mit Blase oder Darm); aktiv bleiben."
      },
      "nhs-lbp-ex": {
        title: "Exercises for lower back pain", org: "NHS (UK)",
        url: "https://www.nhs.uk/live-well/exercise/lower-back-pain-exercises/",
        used: "Sanfte Übungen für den unteren Rücken als allgemeine Bewegungsempfehlung."
      },
      "nhs-backcare": {
        title: "Top 10 back care tips", org: "NHS (UK)",
        url: "https://www.nhs.uk/live-well/exercise/top-10-back-care-tips/",
        used: "Allgemeine Tipps zur Rückengesundheit im Alltag."
      },
      "nhs-activity": {
        title: "Physical activity guidelines for adults aged 19 to 64", org: "NHS (UK)",
        url: "https://www.nhs.uk/live-well/exercise/physical-activity-guidelines-for-adults-aged-19-to-64/",
        used: "Richtwert: rund 150 Minuten mäßige Bewegung pro Woche, verteilt über mehrere Tage."
      },
      "nhs-strength": {
        title: "Strength exercises", org: "NHS (UK)",
        url: "https://www.nhs.uk/live-well/exercise/strength-and-flexibility-exercises/strength-exercises/",
        used: "Kraftübungen ohne Geräte (z. B. Aufstehen vom Stuhl, Liegestütz an der Wand); bei Schmerz sofort aufhören."
      },
      "nhs-sitting": {
        title: "Sitting exercises", org: "NHS (UK)",
        url: "https://www.nhs.uk/live-well/exercise/strength-and-flexibility-exercises/sitting-exercises/",
        used: "Beweglichkeitsübungen im Sitzen (z. B. für den oberen Rücken)."
      },
      "nhsi-back-ex": {
        title: "Exercises to help with back pain", org: "NHS inform (NHS 24, Schottland)",
        url: "https://www.nhsinform.scot/illnesses-and-conditions/muscle-bone-and-joints/neck-and-back-problems-and-conditions/exercises-for-back-pain/",
        used: "Knie-Pendel, Becken kippen, Knie zur Brust, Katze-Kamel; Dehnungen ca. 20–30 s sanft halten; Beschwerden bei den Übungen möglichst im Bereich 0–5 (Skala bis 10); klein anfangen, langsam steigern; aufhören, wenn es schlimmer wird."
      },
      "nhsi-back": {
        title: "Back problems", org: "NHS inform (Schottland)",
        url: "https://www.nhsinform.scot/illnesses-and-conditions/muscle-bone-and-joints/neck-and-back-problems-and-conditions/back-problems/",
        used: "Bettruhe hilft bei Rückenschmerzen nicht – in Bewegung bleiben."
      },
      "nhsi-neck-ex": {
        title: "Exercises for neck muscle and joint problems", org: "NHS inform (Schottland)",
        url: "https://www.nhsinform.scot/illnesses-and-conditions/muscle-bone-and-joints/neck-and-back-problems-and-conditions/exercises-for-neck-problems",
        used: "Sanfte Nackenübungen (z. B. Kinn einziehen, seitliche Dehnung); bei Schwindel aufhören."
      },
      "nice-ng59": {
        title: "NG59 – Low back pain and sciatica in over 16s", org: "NICE – National Institute for Health and Care Excellence (UK)",
        url: "https://www.nice.org.uk/guidance/ng59",
        used: "Bewegungs- bzw. Übungsprogramme (z. B. Kräftigung, Beweglichkeit, Körper-Geist-Ansätze wie Yoga) als Grundlage der Behandlung; Auswahl nach Bedürfnissen und Fähigkeiten."
      },
      "vadod-lbp": {
        title: "Clinical Practice Guideline: Diagnosis and Treatment of Low Back Pain (2022)", org: "U.S. Department of Veterans Affairs / Department of Defense",
        url: "https://www.healthquality.va.gov/guidelines/Pain/lbp/",
        used: "Strukturierte Übungsprogramme (z. B. Beweglichkeit, Rumpfkontrolle/Motor-Control, Pilates, Yoga) bei Kreuzschmerzen."
      },
      "who-2020": {
        title: "WHO guidelines on physical activity and sedentary behaviour (2020)", org: "World Health Organization",
        url: "https://www.who.int/publications/i/item/9789240015128",
        used: "Erwachsene: 150–300 Min. mäßige Ausdauerbewegung pro Woche und an mindestens 2 Tagen Kräftigung aller großen Muskelgruppen; Sitzzeiten unterbrechen."
      },
      "acsm-2026": {
        title: "Resistance Training Guidelines, Update 2026", org: "ACSM – American College of Sports Medicine (USA)",
        url: "https://acsm.org/resistance-training-guidelines-update-2026/",
        used: "Alle großen Muskelgruppen mindestens zweimal pro Woche trainieren; Training bis zum völligen Muskelversagen bringt keinen verlässlichen Vorteil; Training zu Hause wirkt ebenfalls."
      },
      "who-2020-bjsm": {
        title: "World Health Organization 2020 guidelines on physical activity and sedentary behaviour (Bull et al., Br J Sports Med 2020)", org: "PubMed Central",
        url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7719906/",
        used: "Zusammenfassung der WHO-Empfehlungen (frei zugänglich)."
      },
      "nvl-ks": {
        title: "Nationale VersorgungsLeitlinie Nicht-spezifischer Kreuzschmerz", org: "Programm für Nationale VersorgungsLeitlinien (BÄK, KBV, AWMF), Deutschland",
        url: "https://www.leitlinien.de/themen/kreuzschmerz",
        used: "Bewegungstherapie ist eine zentrale Empfehlung bei anhaltenden Kreuzschmerzen; Bettruhe ist nicht geeignet."
      },
      "ggv-ruecken": {
        title: "Rückenschmerzen", org: "gesundheit.gv.at – Öffentliches Gesundheitsportal Österreichs",
        url: "https://www.gesundheit.gv.at/krankheiten/koerper/schmerzen/rueckenschmerzen.html",
        used: "Aktiv bleiben; Ausdauer mit Kräftigung und Beweglichkeit kombinieren; auch Yoga, Pilates oder Tai-Chi stärken den Rücken."
      },
      "hse-mh": {
        title: "Construction – Manual handling", org: "HSE – Health and Safety Executive (UK)",
        url: "https://www.hse.gov.uk/construction/healthrisks/physical-ill-health-risks/manual-handling.htm",
        used: "Heben und Tragen auf der Baustelle ist eine Hauptursache für Rückenbeschwerden – zuerst Hilfsmittel und gute Arbeitsorganisation, Training ersetzt das nicht."
      }
    };
    // Kurze Herkunfts-Hinweise je Übungsgruppe (ehrlich: Leitlinien empfehlen Übungsprogramme allgemein, nicht jede einzelne Übung)
    const SRC_NOTE = {
      named: "Diese Übung wird in der genannten Quelle ausdrücklich beschrieben.",
      general: "Verbreitete Übung aus Physiotherapie und Training. Die genannten Leitlinien empfehlen strukturierte Übungsprogramme allgemein – nicht diese eine Übung im Besonderen.",
      yoga: "Sanfte, anfängertaugliche Variante einer verbreiteten Yoga-Haltung. Leitlinien nennen Yoga als eine mögliche Bewegungsform, ohne einzelne Haltungen vorzuschreiben."
    };
    const IMG_LICENSE = "Illustration: eigene Darstellung, im Code erzeugt (keine fremden Bildrechte).";

    /* ── Sicherheit ───────────────────────────────────────────────────────────────────────────────── */
    const SAFETY = {
      short: "Kein medizinisches System. Bei zunehmenden Schmerzen abbrechen.",
      intro: "Die Übungen sind allgemeine Bewegungsangebote für Erwachsene – auch bei alltäglichen, unspezifischen Rückenbeschwerden. Sie ersetzen keine ärztliche Untersuchung, keine Diagnose und keine Physiotherapie.",
      rules: [
        "Langsam und kontrolliert üben. Dehnungen sanft halten: ein leichtes Ziehen ist in Ordnung, Schmerz nicht.",
        "Faustregel nach NHS inform: Beschwerden während der Übungen möglichst im Bereich 0 bis 5 halten (auf einer Skala bis 10). Wird es mehr: weniger Wiederholungen, langsamer üben oder länger pausieren.",
        "Sofort aufhören, wenn Schmerzen stärker werden, ins Bein ausstrahlen oder neu auftreten – ebenso bei Schwindel, Atemnot oder Unwohlsein.",
        "Klein anfangen (z. B. 2–3 Wiederholungen) und langsam steigern. Mehrere kurze Einheiten über den Tag verteilt sind oft angenehmer als eine lange.",
        "In Bewegung bleiben hilft bei gewöhnlichen Rückenschmerzen meist mehr als Schonung – Bettruhe ist keine gute Strategie.",
        "Keine erzwungenen oder ruckartigen Dehnungen und keine extremen Haltungen. Im Zweifel die leichtere Variante wählen.",
        "Nach Operationen, Unfällen, in der Schwangerschaft oder bei bekannten Erkrankungen vorher ärztlich oder physiotherapeutisch abklären."
      ],
      redNow: [
        "Taubheit oder Kribbeln im Genital-, Gesäß- oder Dammbereich („Reithosen-Bereich“)",
        "neue Probleme beim Wasserlassen oder Stuhlgang – nicht können oder nicht mehr halten können",
        "Lähmung, deutliche Schwäche oder Gefühlsverlust in einem oder beiden Beinen",
        "Rückenschmerzen nach einem schweren Sturz oder Unfall",
        "starke Schmerzen in Brust oder oberem Rücken, Atemnot"
      ],
      redSoon: [
        "Fieber oder starkes Krankheitsgefühl zusammen mit Rückenschmerzen",
        "ungewollter Gewichtsverlust oder eine Krebserkrankung in der Vorgeschichte",
        "starke Schmerzen in der Nacht oder in Ruhe, die nicht nachlassen",
        "Schmerzen, die nach einigen Wochen nicht besser werden oder immer schlimmer werden",
        "eine neue Schwellung oder Verformung am Rücken"
      ],
      callNow: "Sofort Hilfe holen: Notruf 144 (Rettung) oder 112 (Euro-Notruf). In Deutschland: 112.",
      callSoon: "Zeitnah ärztlich abklären lassen – in Österreich berät rund um die Uhr die Gesundheitsnummer 1450, in Deutschland der ärztliche Bereitschaftsdienst 116 117.",
      noTraining: "Bei akuten, starken Beschwerden oder einem dieser Warnzeichen gibt der Assistent bewusst keine Trainingsempfehlung."
    };

    /* ── Symbole (eigene, schlichte Strich-Icons, 24×24) ─────────────────────────────────────────── */
    const ICONS = {
      cam: '<rect x="3" y="7" width="18" height="13" rx="3"/><circle cx="12" cy="13.5" r="3.6"/><path d="M8.5 7l1.6-2.6h3.8L15.5 7"/>',
      dumbbell: '<path d="M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11"/>',
      lotus: '<path d="M12 20c-4.5 0-8-2.4-9-6 3 0 5.6 1.2 7.2 3.3M12 20c4.5 0 8-2.4 9-6-3 0-5.6 1.2-7.2 3.3"/><path d="M12 19.5c-2.6-2-3.6-4.8-3-8.2 1.6.8 2.6 2 3 3.4.4-1.4 1.4-2.6 3-3.4.6 3.4-.4 6.2-3 8.2z"/><path d="M12 11.6c-1.2-1.8-1.3-4-.1-6.6 1.3 2.6 1.2 4.8.1 6.6z"/>',
      apple: '<path d="M12 7.5c-1.8-1.3-5.6-1.6-6.8 2-1.2 3.5 1.2 9.4 3.9 10.2 1.2.4 2-.4 2.9-.4s1.7.8 2.9.4c2.7-.8 5.1-6.7 3.9-10.2-1.2-3.6-5-3.3-6.8-2z"/><path d="M12 7.5c0-2 .8-3.6 2.6-4.3"/>',
      play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
      pause: '<rect x="6.5" y="5" width="3.8" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.7" y="5" width="3.8" height="14" rx="1.2" fill="currentColor" stroke="none"/>',
      skip: '<path d="M5.5 6v12l8.5-6z" fill="currentColor" stroke="none"/><path d="M17.5 6v12"/>',
      repeat: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v4.5h4.5"/>',
      close: '<path d="M6 6l12 12M18 6L6 18"/>',
      down: '<path d="M6 9l6 6 6-6"/>',
      left: '<path d="M15 5l-7 7 7 7"/>',
      right: '<path d="M9 5l7 7-7 7"/>',
      star: '<path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
      search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
      info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>',
      shield: '<path d="M12 3l7.5 3v5.6c0 4.6-3.2 8-7.5 9.4-4.3-1.4-7.5-4.8-7.5-9.4V6z"/><path d="M12 8.5v4.5M12 16v.1"/>',
      calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
      chart: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
      gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v2.6M12 18.6v2.6M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2.8 12h2.6M18.6 12h2.6M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
      plus: '<path d="M12 5v14M5 12h14"/>',
      check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
      timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M9.5 2.5h5"/>',
      flame: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.3 2.4-5.4 3.6-8.3.6 1.6 1.6 2.6 2.6 3.2.2-2.8 1.5-5 3.3-6.7.2 2.8 1.6 4.4 2.7 6.1.9 1.4.8 3 .8 4.1 0 4.6-2.6 7.8-6.5 7.8z"/>',
      download: '<path d="M12 4v11M7 10.5l5 5 5-5M4.5 19.5h15"/>',
      bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2H4.5z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
      minimize: '<path d="M5 14h5v5M19 10h-5V5M10 14l-6 6M14 10l6-6"/>',
      expand: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>',
      helmet: '<path d="M3.5 17.5h17M5 17.5V15a7 7 0 0 1 14 0v2.5"/><path d="M12 8V5.5M9 8.6l-.8-2.4M15 8.6l.8-2.4"/>',
      sparkle: '<path d="M12 3.5l1.8 5 5 1.8-5 1.8-1.8 5-1.8-5-5-1.8 5-1.8zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
      list: '<path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.1M4.5 12h.1M4.5 17.5h.1"/>',
      edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
      trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
      up: '<path d="M6 15l6-6 6 6"/>',
      book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>',
      sound: '<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.5a8 8 0 0 1 0 11"/>',
      heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>'
    };
    function icon(name, size, extra){
      const s = size || 20;
      return '<svg class="fx-ic" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (extra || "") + '>' + (ICONS[name] || "") + '</svg>';
    }
    function reducedMotion(){
      try{
        if(document.body && document.body.classList.contains("no-animations")) return true;
        return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      }catch(e){ return false; }
    }
    function lsGet(key){ try{ return localStorage.getItem(key); }catch(e){ return null; } }
    function lsSet(key, val){
      try{
        if(window.__pfWiping) return false;          // während die Daten eines Kontos entfernt werden, nichts zurückschreiben
        localStorage.setItem(key, val); return true;
      }catch(e){ return false; }
    }
    function lsDel(key){ try{ localStorage.removeItem(key); }catch(e){} }
    function deepCopy(o){ return o == null ? o : JSON.parse(JSON.stringify(o)); }
