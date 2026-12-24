    /* ─────────────────────────────────────────────────────────────────────────────────────────────
       Fitness & Gesundheit 2.0 · 40_programs.js – Programme und Ablauf-Berechnung
       Ein Programm ist eine Liste von Übungen mit Dosierung. compileSteps() macht daraus die genaue
       Schrittfolge (Vorbereitung, Übung, Seitenwechsel, Satz, Satzpause, Übergang). Die angezeigte Dauer
       wird immer aus dieser Schrittfolge berechnet – nie geschätzt oder fest eingetragen.
       Felder: id, kind (home|yoga|training|site|quick|custom|single), name, short, desc, focus (Bereiche),
       level 1–3, intensity 1–3, range [min, max] Minuten (Zielkorridor Anfänger, wird getestet), rangeAdv (Fortgeschrittene),
       sets [Anfänger, Fortgeschritten] (Satzzahl für das ganze Programm, optional), prep, trans
       (Übergang zwischen Übungen, s), sw (Seitenwechsel, s), tags, safety, items [{ ex, sec | sets/reps/hold,
       rest, adv (Übung für Fortgeschrittene), note }].
       ───────────────────────────────────────────────────────────────────────────────────────────── */
    const HOME_SAFETY = "Gewicht so wählen, dass am Satzende noch 2 bis 3 saubere Wiederholungen gehen würden. Schaffst du alle Sätze sauber, nimm beim nächsten Mal etwas mehr. Vor dem ersten Satz mit Hanteln einmal ganz leicht aufwärmen.";
    const PROGRAMS = [
      /* ── WOCHENENDPLAN MIT DEN GERÄTEN ZU HAUSE (Freitag + Sonntag, Samstag frei) ─────────────── */
      {
        id: "home-fri", kind: "home", name: "Freitag: Ganzkörper A", short: "Kniebeuge, Bankdrücken, Rudern, Schultern",
        desc: "Erster Ganzkörpertag nach der Arbeitswoche: Beine, Brust, Rücken, Schultern und Rumpf mit Kurzhanteln und Langhantel. Davor kurz aufwärmen, danach dehnen.",
        focus: ["ganz", "beine", "bws"], level: 2, intensity: 3, range: [18, 26], rangeAdv: [28, 38], tags: ["kraft", "geraete"],
        prep: 10, trans: 45, sw: 5, safety: HOME_SAFETY,
        items: [{ ex: "march", sec: 90 }, { ex: "arm-circles", sec: 30 }, { ex: "goblet-squat" }, { ex: "bench-press" }, { ex: "db-row" }, { ex: "db-shoulder-press" },
          { ex: "plank-knee", adv: "plank" }, { ex: "doorway-stretch", sec: 25 }, { ex: "hip-flexor-stretch", sec: 30 }]
      },
      {
        id: "home-sun", kind: "home", name: "Sonntag: Ganzkörper B", short: "Kreuzheben, Schrägbank, Rudern, Butterfly",
        desc: "Zweiter Ganzkörpertag mit anderen Übungen: Heben aus der Hüfte, Brust auf der Schrägbank und an der Butterfly-Maschine, oberer Rücken, Beine und Bauch.",
        focus: ["ganz", "ruecken", "bws"], level: 2, intensity: 3, range: [20, 28], rangeAdv: [33, 43], tags: ["kraft", "geraete"],
        prep: 10, trans: 45, sw: 5, safety: HOME_SAFETY,
        items: [{ ex: "march", sec: 90 }, { ex: "hip-hinge", sec: 40, note: "Ohne Gewicht, als Vorbereitung auf das Kreuzheben." }, { ex: "deadlift" }, { ex: "incline-db-press" },
          { ex: "incline-db-row" }, { ex: "butterfly" }, { ex: "split-squat" }, { ex: "dead-bug" }, { ex: "child-pose", sec: 45 }]
      },

      /* ── YOGA (zeitgesteuert, Übergang 10 s, Seitenwechsel 5 s) ─────────────────────────────── */
      {
        id: "yoga-morning", kind: "yoga", name: "Morgenmobilisation", short: "Wach werden im Stehen – ohne Matte",
        desc: "Kurzer, sanfter Start in den Tag: Kreislauf anregen, Schultern lösen, Hüfte und Rücken in alle Richtungen bewegen. Alles im Stehen, auch im Bauwagen möglich.",
        focus: ["ganz", "ruecken", "nacken"], level: 1, intensity: 1, range: [5, 8], tags: ["morgen", "stehend"],
        prep: 10, trans: 10, sw: 5,
        items: [{ ex: "march", sec: 45 }, { ex: "mountain-breath", sec: 40 }, { ex: "arm-circles", sec: 30 }, { ex: "shoulder-rolls", sec: 30 },
          { ex: "side-bend-standing", sec: 20 }, { ex: "standing-back-extension", sec: 30 }, { ex: "leg-swings", sec: 25 }, { ex: "ragdoll", sec: 30 }]
      },
      {
        id: "yoga-lowback", kind: "yoga", name: "Unterer Rücken", short: "Sanft lösen und beweglich werden",
        desc: "Ruhige Abfolge für den unteren Rücken: Bauchatmung, Becken kippen, Knie-Pendel, Knie zur Brust und sanfte Dehnungen. Die NHS-inform-Rückenübungen bilden den Kern.",
        focus: ["ruecken", "huefte"], level: 1, intensity: 1, range: [10, 15], tags: ["ruecken", "matte"],
        prep: 10, trans: 10, sw: 5,
        items: [{ ex: "belly-breathing", sec: 60 }, { ex: "pelvic-tilt", sec: 45, note: "Langsam im eigenen Tempo, etwa 8–10 Mal." }, { ex: "knee-rolls", sec: 60 },
          { ex: "knee-hug-single", sec: 25 }, { ex: "knee-hug-double", sec: 30 }, { ex: "figure-four", sec: 30 }, { ex: "hamstring-stretch-supine", sec: 30 },
          { ex: "supine-twist", sec: 30 }, { ex: "cat-cow", sec: 45 }, { ex: "sphinx", sec: 30 }, { ex: "child-pose", sec: 45 }]
      },
      {
        id: "yoga-bws", kind: "yoga", name: "Brustwirbelsäule", short: "Oberen Rücken aufrichten und drehen",
        desc: "Gegen den runden Rücken nach Bücken, Fahren und Überkopf-Arbeit: Strecken, Drehen und Öffnen der Brustwirbelsäule – erst im Stehen, dann am Stuhl, zum Schluss am Boden.",
        focus: ["bws", "nacken"], level: 1, intensity: 1, range: [8, 12], tags: ["haltung"],
        prep: 10, trans: 10, sw: 5,
        items: [{ ex: "mountain-breath", sec: 40 }, { ex: "shoulder-rolls", sec: 30 }, { ex: "wall-angel", sec: 45, note: "Langsam im eigenen Tempo, etwa 6–8 Mal." },
          { ex: "doorway-stretch", sec: 25 }, { ex: "seated-cat-cow", sec: 40 }, { ex: "thoracic-extension-chair", sec: 40 },
          { ex: "cat-cow", sec: 45 }, { ex: "thread-needle", sec: 30 }, { ex: "sphinx", sec: 30 }, { ex: "child-pose", sec: 45 }]
      },
      {
        id: "yoga-neck", kind: "yoga", name: "Nacken & Schultern", short: "Verspannungen lösen – im Stehen und Sitzen",
        desc: "Für Nacken und Schultern nach langem Tragen, Überkopf-Arbeit oder Bildschirm: kleine, ruhige Bewegungen, sanfte Dehnungen und zum Schluss ruhige Atmung.",
        focus: ["nacken", "bws"], level: 1, intensity: 1, range: [8, 12], tags: ["nacken", "stehend"],
        prep: 10, trans: 10, sw: 5,
        items: [{ ex: "shoulder-rolls", sec: 30 }, { ex: "chin-tuck", sec: 40 }, { ex: "neck-side-stretch", sec: 25 }, { ex: "arm-circles", sec: 30 },
          { ex: "scap-squeeze", sec: 40, note: "Langsam im eigenen Tempo, etwa 10 Mal." }, { ex: "doorway-stretch", sec: 25 },
          { ex: "wall-angel", sec: 45, note: "Langsam im eigenen Tempo, etwa 6–8 Mal." }, { ex: "seated-cat-cow", sec: 40 },
          { ex: "thoracic-extension-chair", sec: 40 }, { ex: "belly-breathing", sec: 60, note: "Gern im Sitzen: aufrecht, Hände auf dem Bauch." }]
      },
      {
        id: "yoga-hips", kind: "yoga", name: "Hüfte & Beine", short: "Stand, Kraft und Dehnung für Hüfte und Beine",
        desc: "Erst im Stehen aufwärmen und kräftigen (Krieger, Baum, Stuhlhaltung), dann Oberschenkel, Waden, Hüftbeuger und Gesäß dehnen.",
        focus: ["huefte", "beine", "gesaess"], level: 2, intensity: 2, range: [10, 15], tags: ["beine"],
        prep: 10, trans: 10, sw: 5,
        items: [{ ex: "march", sec: 45 }, { ex: "leg-swings", sec: 25 }, { ex: "chair-pose", sec: 20 }, { ex: "warrior-1", sec: 25 }, { ex: "warrior-2", sec: 25 },
          { ex: "tree", sec: 25 }, { ex: "quad-stretch", sec: 25 }, { ex: "calf-stretch", sec: 25 }, { ex: "hip-flexor-stretch", sec: 30 },
          { ex: "figure-four", sec: 30 }, { ex: "hamstring-stretch-supine", sec: 30 }]
      },
      {
        id: "yoga-regen", kind: "yoga", name: "Regeneration nach der Arbeit", short: "Runterfahren, lösen, durchatmen",
        desc: "Ruhige Abfolge für den Feierabend: ankommen im Vierfüßlerstand, dann liegend lösen und mit langer Ausatmung zur Ruhe kommen. Keine Kraftübungen.",
        focus: ["ruecken", "ganz", "huefte"], level: 1, intensity: 1, range: [10, 15], tags: ["abend", "regeneration", "matte"],
        prep: 10, trans: 10, sw: 5,
        items: [{ ex: "cat-cow", sec: 45 }, { ex: "child-pose", sec: 45 }, { ex: "belly-breathing", sec: 60 }, { ex: "pelvic-tilt", sec: 45, note: "Ganz klein und langsam." },
          { ex: "knee-rolls", sec: 60 }, { ex: "knee-hug-double", sec: 30 }, { ex: "figure-four", sec: 30 }, { ex: "hamstring-stretch-supine", sec: 30 },
          { ex: "supine-twist", sec: 30 }, { ex: "savasana", sec: 90 }]
      },
      {
        id: "yoga-full", kind: "yoga", name: "Ganzkörper-Mobilisation", short: "Einmal alles durchbewegen",
        desc: "Ausführliche Einheit vom Stand über den Vierfüßlerstand bis in die Rückenlage: alle großen Gelenke und die ganze Wirbelsäule werden bewegt, gekräftigt und gedehnt.",
        focus: ["ganz", "ruecken", "huefte", "bws"], level: 2, intensity: 2, range: [20, 30], tags: ["ganz", "matte"],
        prep: 10, trans: 10, sw: 5,
        items: [{ ex: "mountain-breath", sec: 40 }, { ex: "march", sec: 45 }, { ex: "arm-circles", sec: 30 }, { ex: "shoulder-rolls", sec: 30 },
          { ex: "side-bend-standing", sec: 20 }, { ex: "standing-back-extension", sec: 30 }, { ex: "leg-swings", sec: 25 }, { ex: "chair-pose", sec: 20 },
          { ex: "warrior-1", sec: 25 }, { ex: "warrior-2", sec: 25 }, { ex: "tree", sec: 25 }, { ex: "ragdoll", sec: 30 },
          { ex: "cat-cow", sec: 45 }, { ex: "thread-needle", sec: 30 }, { ex: "down-dog", sec: 30 }, { ex: "child-pose", sec: 45 }, { ex: "sphinx", sec: 30 },
          { ex: "hip-flexor-stretch", sec: 30 }, { ex: "seated-forward-bend", sec: 30 }, { ex: "knee-rolls", sec: 60 }, { ex: "figure-four", sec: 30 },
          { ex: "hamstring-stretch-supine", sec: 30 }, { ex: "supine-twist", sec: 30 }, { ex: "savasana", sec: 60 }]
      },

      /* ── TRAINING (Kraft: Sätze × Wiederholungen, Satz wird bestätigt) ──────────────────────── */
      {
        id: "tr-back", kind: "training", name: "Rücken-Basis", short: "Stabil und belastbar im unteren Rücken",
        desc: "Grundprogramm für einen belastbaren unteren Rücken: Rumpfkontrolle (Bird Dog, Dead Bug), Gesäß (Glute Bridge) und Seitstütz – zum Schluss sanft lösen.",
        focus: ["ruecken", "rumpf", "gesaess"], level: 1, intensity: 2, range: [12, 18], rangeAdv: [16, 24], sets: [2, 2], tags: ["ruecken", "kraft", "matte"],
        prep: 10, trans: 30, sw: 5,
        items: [{ ex: "pelvic-tilt" }, { ex: "bird-dog" }, { ex: "glute-bridge" }, { ex: "dead-bug" }, { ex: "side-plank-knee", adv: "side-plank" },
          { ex: "cat-cow", sec: 45 }, { ex: "child-pose", sec: 45 }]
      },
      {
        id: "tr-glutes", kind: "training", name: "Gesäß & Hüfte", short: "Kraft aus der Hüfte statt aus dem Kreuz",
        desc: "Ein kräftiges Gesäß entlastet beim Heben, Tragen und Bücken den unteren Rücken. Beckenheben, Beinstrecken, seitliches Beinheben und Kniebeugen – danach Hüfte dehnen.",
        focus: ["gesaess", "huefte", "beine"], level: 1, intensity: 3, range: [14, 22], rangeAdv: [18, 28], sets: [2, 2], tags: ["kraft", "matte"],
        prep: 10, trans: 30, sw: 5,
        items: [{ ex: "glute-bridge", adv: "single-leg-bridge" }, { ex: "kickback-quadruped" }, { ex: "side-leg-raise" }, { ex: "squat" },
          { ex: "split-squat" }, { ex: "hip-flexor-stretch", sec: 30 }, { ex: "figure-four", sec: 30 }]
      },
      {
        id: "tr-core", kind: "training", name: "Rumpf stabil", short: "Bauch, Rücken und Seiten als stabile Mitte",
        desc: "Gezielte Rumpfstabilisation ohne Druck auf die Wirbelsäule: Bauchmuskel-Stabilisation (Bracing), Dead Bug, Fersentippen, Unterarm- und Seitstütz, Bird Dog und Curl-up.",
        focus: ["rumpf", "ruecken"], level: 2, intensity: 3, range: [14, 22], rangeAdv: [18, 28], sets: [2, 2], tags: ["kraft", "rumpf", "matte"],
        prep: 10, trans: 30, sw: 5,
        items: [{ ex: "bracing" }, { ex: "dead-bug" }, { ex: "heel-taps" }, { ex: "plank-knee", adv: "plank" }, { ex: "side-plank-knee", adv: "side-plank" },
          { ex: "bird-dog" }, { ex: "curl-up" }, { ex: "child-pose", sec: 40 }]
      },
      {
        id: "tr-lift", kind: "training", name: "Heben wie ein Profi", short: "Technik und Kraft für schwere Lasten",
        desc: "Übt das Bewegungsmuster für Heben und Tragen auf der Baustelle: Rumpfspannung, Hüftbeuge, Kniebeuge und Aufstehen – plus Gesäß und Rücken. Hebehilfen und gute Organisation gehen trotzdem immer vor.",
        focus: ["ruecken", "gesaess", "beine", "rumpf"], level: 1, intensity: 3, range: [14, 22], rangeAdv: [18, 28], sets: [2, 2], tags: ["kraft", "baustelle"],
        prep: 10, trans: 30, sw: 5,
        safety: "Training ersetzt keine Hebehilfen: Lasten wenn möglich mit Kran, Sackkarre oder zu zweit bewegen (HSE).",
        items: [{ ex: "bracing" }, { ex: "hip-hinge" }, { ex: "sit-to-stand", adv: "squat" }, { ex: "glute-bridge" }, { ex: "bird-dog" },
          { ex: "split-squat" }, { ex: "calf-raise" }, { ex: "standing-back-extension", sec: 30 }]
      },
      {
        id: "tr-full", kind: "training", name: "Ganzkörper-Kraft", short: "Alle großen Muskelgruppen in einer Einheit",
        desc: "Ausgewogenes Krafttraining ohne Geräte für Beine, Gesäß, Rumpf, Brust und Schultern – passend zur Empfehlung, an mindestens zwei Tagen pro Woche die Muskeln zu kräftigen.",
        focus: ["ganz", "beine", "rumpf"], level: 2, intensity: 3, range: [16, 26], rangeAdv: [20, 30], sets: [2, 2], tags: ["kraft"],
        prep: 10, trans: 30, sw: 5,
        items: [{ ex: "squat" }, { ex: "wall-pushup", adv: "knee-pushup" }, { ex: "glute-bridge" }, { ex: "bird-dog" }, { ex: "split-squat" },
          { ex: "plank-knee", adv: "plank" }, { ex: "scap-squeeze" }, { ex: "calf-raise" }]
      },
      {
        id: "tr-posture", kind: "training", name: "Oberkörper & Haltung", short: "Schultern zurück, oberer Rücken stark",
        desc: "Kräftigt den oberen Rücken und die Schultern, öffnet die Brust und entlastet den Nacken – gut nach viel Arbeit vor dem Körper und über Kopf.",
        focus: ["bws", "nacken"], level: 1, intensity: 2, range: [9, 14], rangeAdv: [12, 20], tags: ["kraft", "haltung"],
        prep: 10, trans: 30, sw: 5,
        items: [{ ex: "scap-squeeze" }, { ex: "wall-angel" }, { ex: "wall-pushup", adv: "knee-pushup" }, { ex: "prone-extension" },
          { ex: "doorway-stretch", sec: 25 }, { ex: "chin-tuck", sec: 40 }]
      },

      /* ── BAUSTELLEN-MODUS ───────────────────────────────────────────────────────────────────── */
      {
        id: "site-before", kind: "site", name: "Vor der Arbeit", short: "Aufwärmen in 6 Minuten – im Stehen",
        desc: "Bringt Kreislauf, Schultern, Hüfte und Beine in Schwung, bevor es schwer wird. Hüftbeuge und Kniebeuge als Technik-Erinnerung für das Heben. Ohne Matte, auch in Arbeitskleidung.",
        focus: ["ganz", "ruecken", "huefte"], level: 1, intensity: 1, range: [5, 8], tags: ["morgen", "stehend", "baustelle"],
        prep: 10, trans: 8, sw: 5,
        items: [{ ex: "march", sec: 45 }, { ex: "arm-circles", sec: 30 }, { ex: "shoulder-rolls", sec: 30 },
          { ex: "hip-hinge", sec: 40, note: "Langsam im eigenen Tempo – die Technik zählt, nicht die Anzahl." },
          { ex: "squat", sec: 40, note: "Nur so tief, wie es angenehm ist, ruhiges Tempo." }, { ex: "leg-swings", sec: 20 },
          { ex: "side-bend-standing", sec: 20 }, { ex: "calf-raise", sec: 30, note: "Locker im eigenen Tempo." }]
      },
      {
        id: "site-break", kind: "site", name: "Bewegungspause", short: "3 Minuten zwischendurch",
        desc: "Kurze Unterbrechung nach langem Bücken, Knien oder Überkopf-Arbeit: Schultern, Nacken, Rücken und Kreislauf bewegen – direkt auf der Baustelle.",
        focus: ["ruecken", "nacken", "ganz"], level: 1, intensity: 1, range: [2, 4], tags: ["pause", "stehend", "baustelle"],
        prep: 5, trans: 5, sw: 4,
        items: [{ ex: "shoulder-rolls", sec: 30 }, { ex: "standing-back-extension", sec: 30 }, { ex: "side-bend-standing", sec: 15 },
          { ex: "chin-tuck", sec: 25 }, { ex: "march", sec: 30 }]
      },
      {
        id: "site-standing", kind: "site", name: "Nach langem Stehen", short: "Beine lockern, Rücken entlasten",
        desc: "Nach Stunden auf hartem Boden: Waden aktivieren und dehnen, Oberschenkel lösen, den Rücken locker hängen lassen und strecken.",
        focus: ["beine", "ruecken"], level: 1, intensity: 1, range: [4, 7], tags: ["stehend", "baustelle"],
        prep: 10, trans: 8, sw: 5,
        items: [{ ex: "march", sec: 30 }, { ex: "calf-raise", sec: 30, note: "Locker im eigenen Tempo." }, { ex: "calf-stretch", sec: 25 },
          { ex: "quad-stretch", sec: 25 }, { ex: "ragdoll", sec: 30 }, { ex: "standing-back-extension", sec: 30 }]
      },
      {
        id: "site-after", kind: "site", name: "Rückenentlastung nach der Arbeit", short: "9 Minuten liegend entspannen",
        desc: "Für den Feierabend nach einem Baustellentag: im Liegen den Rücken entlasten, sanft bewegen und dehnen. Ruhig und ohne Kraftanstrengung.",
        focus: ["ruecken", "huefte"], level: 1, intensity: 1, range: [8, 10], tags: ["abend", "regeneration", "matte", "baustelle"],
        prep: 10, trans: 10, sw: 5,
        items: [{ ex: "belly-breathing", sec: 60 }, { ex: "pelvic-tilt", sec: 45, note: "Klein und langsam." }, { ex: "knee-rolls", sec: 60 },
          { ex: "knee-hug-single", sec: 25 }, { ex: "knee-hug-double", sec: 30 }, { ex: "figure-four", sec: 25 }, { ex: "supine-twist", sec: 25 },
          { ex: "cat-cow", sec: 45 }, { ex: "child-pose", sec: 45 }]
      },
      {
        id: "site-heavy", kind: "site", name: "Regeneration nach schwerer Belastung", short: "Ganz sanft – nach einem harten Tag",
        desc: "Wenn der Tag körperlich sehr hart war: nur sanfte Bewegungen im Liegen und lange, ruhige Atmung. Kein Training im eigentlichen Sinn, sondern Entlastung.",
        focus: ["ruecken", "ganz"], level: 1, intensity: 1, range: [6, 10], tags: ["abend", "regeneration", "matte", "baustelle"],
        prep: 10, trans: 10, sw: 5,
        safety: "Bei starken oder zunehmenden Schmerzen heute nicht üben – siehe Warnzeichen.",
        items: [{ ex: "belly-breathing", sec: 90 }, { ex: "knee-hug-single", sec: 25 }, { ex: "knee-rolls", sec: 45 }, { ex: "knee-hug-double", sec: 30 },
          { ex: "supine-twist", sec: 30 }, { ex: "child-pose", sec: 45 }, { ex: "savasana", sec: 90 }]
      },
      {
        id: "site-freeday", kind: "site", name: "Kräftigung am freien Tag", short: "Rücken, Rumpf und Beine stärken",
        desc: "Am freien Tag oder Wochenende in Ruhe Kraft aufbauen: der Kern aus Rücken-, Rumpf- und Beinübungen, die beim Heben und Tragen helfen.",
        focus: ["ruecken", "rumpf", "beine", "gesaess"], level: 1, intensity: 3, range: [18, 26], rangeAdv: [22, 30], sets: [2, 2], tags: ["kraft", "frei", "baustelle"],
        prep: 10, trans: 30, sw: 5,
        items: [{ ex: "glute-bridge" }, { ex: "bird-dog" }, { ex: "dead-bug" }, { ex: "side-plank-knee", adv: "side-plank" }, { ex: "squat" },
          { ex: "hip-hinge" }, { ex: "wall-pushup", adv: "knee-pushup" }, { ex: "plank-knee", adv: "plank" }, { ex: "cat-cow", sec: 45 }]
      },
      {
        id: "quick-10", kind: "quick", name: "10-Minuten-Schnelltraining", short: "Intervall: 40 s Übung, 15 s Pause",
        desc: "Wenn wenig Zeit ist: elf Übungen im Intervall, je 40 Sekunden in deinem Tempo, dazwischen 15 Sekunden Pause. Kräftigt den ganzen Körper mit Schwerpunkt Rumpf, Gesäß und Beine.",
        focus: ["ganz", "rumpf", "gesaess"], level: 1, intensity: 2, range: [9, 11], tags: ["kraft", "kurz", "intervall"], interval: true,
        prep: 10, trans: 15, sw: 5,
        items: [{ ex: "march", sec: 40 }, { ex: "squat", sec: 40 }, { ex: "glute-bridge", sec: 40 }, { ex: "bird-dog", sec: 40 },
          { ex: "plank-knee", sec: 30 }, { ex: "dead-bug", sec: 40 }, { ex: "side-plank-knee", sec: 20 }, { ex: "sit-to-stand", sec: 40 },
          { ex: "wall-pushup", sec: 40 }, { ex: "calf-raise", sec: 40 }, { ex: "cat-cow", sec: 40 }]
      }
    ];
    const PROG = {};
    PROGRAMS.forEach((p)=>{ PROG[p.id] = p; });
    const KIND_LABEL = { home: "Meine Geräte", yoga: "Yoga", training: "Training", site: "Baustellen-Modus", quick: "Schnelltraining", custom: "Eigenes Programm", single: "Einzelübung" };

    /* ── Dosierung je Übung (Anfänger/Fortgeschritten, Programm-Vorgaben, eigene Anpassung) ─────── */
    function pickLv(v, adv){ return Array.isArray(v) ? v[adv ? 1 : 0] : v; }
    function itemExercise(it, level){
      const id = (level === "adv" && it.adv && EX[it.adv]) ? it.adv : it.ex;
      return EX[id] || null;
    }
    function itemDose(it, e, level, p){
      const adv = level === "adv";
      const d = exDefaults(e, level);
      const pSets = p && p.sets ? pickLv(p.sets, adv) : 0;          // Satzzahl für das ganze Programm (optional)
      if(it.sec != null) return { mode: "time", sec: Math.max(5, Math.round(pickLv(it.sec, adv))) };
      if(d.mode === "reps"){
        return { mode: "reps", sets: pickLv(it.sets, adv) || pSets || d.sets, reps: pickLv(it.reps, adv) || d.reps,
          rest: it.rest != null ? it.rest : d.rest, tempo: e.tempo || 4 };
      }
      if(d.mode === "hold") return { mode: "hold", sets: pickLv(it.sets, adv) || pSets || d.sets, hold: pickLv(it.hold, adv) || d.hold, rest: it.rest != null ? it.rest : d.rest };
      return { mode: "time", sec: d.sec };
    }
    function doseText(d, e){
      const side = e.sides ? (e.alt ? " je Seite, abwechselnd" : " je Seite") : "";
      if(d.mode === "reps") return d.sets + " × " + d.reps + " Wdh." + side;
      if(d.mode === "hold") return d.sets + " × " + d.hold + " s halten" + side;
      return fmtSecShort(d.sec) + (e.sides && !e.alt ? " je Seite" : "");
    }

    /* ── Schrittfolge ─────────────────────────────────────────────────────────────────────────────
       k: prep | work | switch | set | hold | setrest | rest | done
       ei = Index der Übung im Ablauf; „est“ = geschätzte Dauer eines Satzes mit Wiederholungen (s). */
    function compileSteps(p, opt){
      opt = opt || {};
      const level = opt.level === "adv" ? "adv" : "beg";
      const mul = opt.pauseMul == null ? 1 : opt.pauseMul;
      const prep = Math.max(3, Math.round(opt.prep != null ? opt.prep : (p.prep == null ? 10 : p.prep)));
      const sw = p.sw == null ? 5 : p.sw;
      const list = [];
      (p.items || []).forEach((it)=>{
        const e = itemExercise(it, level);
        if(!e) return;                                            // unbekannte Übung (z. B. aus älteren Daten) überspringen
        list.push({ e, it, d: itemDose(it, e, level, p) });
      });
      const steps = [];
      if(!list.length) return { steps: [{ k: "done" }], list, level };
      steps.push({ k: "prep", sec: prep, ei: 0 });
      list.forEach((x, i)=>{
        const e = x.e, d = x.d;
        const sides = e.sides && !e.alt ? ["rechte Seite", "linke Seite"] : [null];
        if(d.mode === "time"){
          sides.forEach((sd, si)=>{
            if(si > 0) steps.push({ k: "switch", sec: sw, ei: i });
            steps.push({ k: "work", sec: d.sec, ei: i, side: sd });
          });
        }else{
          for(let s = 1; s <= d.sets; s++){
            sides.forEach((sd, si)=>{
              if(si > 0) steps.push({ k: "switch", sec: sw, ei: i, set: s });
              if(d.mode === "reps") steps.push({ k: "set", ei: i, set: s, sets: d.sets, reps: d.reps, side: sd, est: Math.round(d.reps * d.tempo * (e.alt ? 2 : 1)) });
              else steps.push({ k: "hold", sec: d.hold, ei: i, set: s, sets: d.sets, side: sd });
            });
            if(s < d.sets) steps.push({ k: "setrest", sec: Math.max(5, Math.round(d.rest * mul)), ei: i, set: s + 1 });
          }
        }
        if(i < list.length - 1){
          const tr = x.it.restAfter != null ? x.it.restAfter : (p.trans == null ? 10 : p.trans);
          steps.push({ k: "rest", sec: Math.max(3, Math.round(tr * mul)), ei: i + 1 });
        }
      });
      steps.push({ k: "done" });
      return { steps, list, level };
    }
    function stepSec(st){ return st.k === "set" ? (st.est || 0) : (st.sec || 0); }
    function totalSec(compiled){ return compiled.steps.reduce((a, st)=> a + stepSec(st), 0); }
    function programSec(p, opt){ return totalSec(compileSteps(p, opt)); }
    // Was braucht man? (aus den Illustrationen abgeleitet: Matte, Stuhl, Wand, Bank)
    function programEquip(p){
      const set = {}, gear = {};
      (p.items || []).forEach((it)=>{
        const e = EX[it.ex]; if(!e || !e.fig) return;
        (e.equip || []).forEach((k)=>{ gear[k] = 1; });
        if(e.fig.floor === "mat") set.mat = 1;
        (e.fig.props || []).forEach((pr)=>{ set[pr.k] = 1; });
      });
      const out = Object.keys(EQUIP).filter((k)=> gear[k]).map((k)=> EQUIP[k]);
      if(set.mat) out.push("Matte oder Teppich");
      if(set.chair) out.push("stabiler Stuhl");
      if(set.wall) out.push("Wand");
      if(set.bench) out.push("Bank oder Sofa");
      return out;
    }
    function programFromExercise(e, level){
      const d = exDefaults(e, level);
      return { id: "ex:" + e.id, kind: "single", name: e.name, short: TYPES[e.type], desc: e.desc, focus: e.areas, level: e.level,
        intensity: e.type === "kraft" ? 2 : 1, prep: 8, trans: 0, sw: 5, items: [d.mode === "time" ? { ex: e.id, sec: d.sec } : { ex: e.id }] };
    }
