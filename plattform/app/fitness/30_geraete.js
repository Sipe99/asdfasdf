    /* ─────────────────────────────────────────────────────────────────────────────────────────────
       Fitness & Gesundheit 2.0 · 30_geraete.js – Übungen mit den Geräten zu Hause
       (Butterfly-Maschine, Kurzhanteln, Langhantel, Flach- und Schrägbank). Felder wie in 30_exercises.js,
       dazu equip (Schlüssel aus EQUIP, erscheint unter „Du brauchst“). fig.load zeichnet das Gewicht in die Hände.
       ───────────────────────────────────────────────────────────────────────────────────────────── */
    const EQUIP = { butterfly: "Butterfly-Maschine", kh: "Kurzhanteln", lh: "Langhantel", flach: "Flachbank", schraeg: "Schrägbank" };
    const HOME_SRC = ["acsm-2026", "who-2020"];
    const HOME_LIE = { t: 270, h: 272, l1: [104, 184, 90], l2: [106, 185, 90] };
    const HOME_INCL = { t: 308, h: 312, l1: [97, 182, 90], l2: [99, 183, 90] };
    EXERCISES.push(
      {
        id: "goblet-squat", name: "Kniebeuge mit Kurzhantel (Goblet Squat)", type: "kraft", areas: ["beine", "gesaess", "rumpf"], mt: ["quads", "glutes", "core"], equip: ["kh"],
        muscles: ["Oberschenkel vorn", "Gesäß", "Rumpf"], level: 2, mode: "reps", sets: [2, 3], reps: [10, 12], rest: 75, tempo: 4,
        desc: "Kniebeuge mit einer Kurzhantel vor der Brust. Das Gewicht vorn hilft, den Oberkörper aufrecht zu halten.",
        start: "Etwas mehr als hüftbreit stehen, Füße leicht nach außen. Eine Kurzhantel senkrecht mit beiden Händen dicht vor der Brust halten.",
        steps: ["Bauch anspannen, Hüfte nach hinten und unten schieben.", "So tief gehen, wie der Rücken gerade bleibt und die Fersen am Boden sind.", "Unten kurz halten.", "Über die ganze Fußsohle wieder aufrichten."],
        form: "Brust offen, Rücken gerade, Knie zeigen in Richtung der Zehen. Die Hantel bleibt nah am Körper.",
        breath: "Runter einatmen, hoch ausatmen.",
        mistakes: ["Knie fallen nach innen.", "Fersen heben ab.", "Hantel wandert vom Körper weg."],
        easier: "Ohne Gewicht oder nur halb so tief.", harder: "3 Sekunden absenken oder etwas mehr Gewicht.",
        safety: "Bei Kniebeschwerden nur so tief, wie es schmerzfrei geht.",
        src: HOME_SRC, srcNote: "general", cue: "Hantel nah an die Brust, Rücken gerade, Knie über den Zehen.",
        fig: { v: "s", floor: "line", anchor: "A1", load: "goblet", move: 1.4, hold: 0.6, poses: [pz(PZ.STAND, { a1: [172, 22], a2: [173, 22] }), { t: 30, h: 20, a1: [168, 32], a2: [169, 32], l1: [118, 206, 90], l2: [120, 207, 90] }] }
      },
      {
        id: "bench-press", name: "Bankdrücken mit Langhantel", type: "kraft", areas: ["ganz", "bws"], mt: ["chest", "shoulders", "arms"], equip: ["lh", "flach"],
        muscles: ["Brust", "vordere Schulter", "Trizeps"], level: 2, mode: "reps", sets: [2, 3], reps: [8, 10], rest: 90, tempo: 4,
        desc: "Grundübung für Brust, Schultern und Trizeps auf der flachen Bank.",
        start: "Rücklings auf die Flachbank legen, Augen unter der Stange, Füße fest am Boden. Stange etwas breiter als schulterbreit fassen.",
        steps: ["Schulterblätter nach hinten und unten ziehen, Stange aus der Ablage heben.", "Langsam zur unteren Brust absenken.", "Kurz über der Brust anhalten.", "Gleichmäßig nach oben drücken, bis die Arme fast gestreckt sind."],
        form: "Daumen umschließt die Stange, Handgelenke gerade. Ellbogen etwa 45° vom Körper weg, nicht im rechten Winkel.",
        breath: "Beim Absenken einatmen, beim Drücken ausatmen.",
        mistakes: ["Stange auf der Brust abprallen lassen.", "Ellbogen weit nach außen.", "Gesäß hebt von der Bank ab."],
        easier: "Nur die leere Stange oder zwei leichte Kurzhanteln.", harder: "3 Sekunden absenken oder etwas mehr Gewicht.",
        safety: "Allein nie bis zum letzten Versuch drücken. Sicherheitsablagen unter Brusthöhe einstellen. Hast du keine, nimm zwei Kurzhanteln statt der Langhantel.",
        src: HOME_SRC, srcNote: "general", cue: "Schulterblätter fest, langsam ab, gleichmäßig hoch.",
        fig: { v: "s", floor: "line", anchor: "A1", load: "bar", move: 1.5, hold: 0.5, props: [{ k: "pad", a: "head", b: "hip" }], poses: [pz(HOME_LIE, { a1: [[128, 0.75], 0], a2: [[128, 0.75], 0] }), pz(HOME_LIE, { a1: [4, 2], a2: [4, 2] })] }
      },
      {
        id: "db-row", name: "Rudern einarmig mit Kurzhantel", type: "kraft", areas: ["bws", "ruecken"], mt: ["upperback", "arms", "shoulders"], equip: ["kh", "flach"],
        muscles: ["breiter Rückenmuskel", "Muskeln zwischen den Schulterblättern", "Bizeps"], level: 1, mode: "reps", sides: true, sets: [2, 3], reps: [10, 12], rest: 60, tempo: 3,
        desc: "Zugübung für den oberen Rücken und Gegengewicht zum Bankdrücken. Der Rumpf ist auf der Bank abgestützt.",
        start: "Ein Knie und die Hand derselben Seite auf die Flachbank, der andere Fuß steht am Boden. Rücken gerade, Hantel hängt am gestreckten Arm.",
        steps: ["Bauch anspannen, Schulter vom Ohr wegziehen.", "Ellbogen dicht am Körper nach hinten Richtung Hüfte ziehen.", "Oben kurz halten.", "Langsam ablassen. Erst eine Seite fertig, dann wechseln."],
        form: "Rücken bleibt gerade wie ein Tisch, der Oberkörper dreht sich nicht mit.",
        breath: "Beim Ziehen ausatmen, beim Ablassen einatmen.",
        mistakes: ["Mit Schwung reißen.", "Oberkörper aufdrehen.", "Schulter zum Ohr ziehen."],
        easier: "Weniger Gewicht oder kleinerer Bewegungsweg.", harder: "Oben 2 Sekunden halten oder etwas mehr Gewicht.",
        src: HOME_SRC, srcNote: "general", cue: "Ellbogen zur Hüfte ziehen, Rücken bleibt ruhig.",
        fig: { v: "s", floor: "line", anchor: "A1", load: "db1", move: 1.2, hold: 0.5, props: [{ k: "pad", a: "A2", b: "W2", y: "K2", dy: 6 }], poses: [{ t: 76, h: 86, a1: [180, 180], a2: [168, 172], l1: [184, 180, 90], l2: [172, 270, 270] }, { t: 76, h: 86, a1: [282, 184], a2: [168, 172], l1: [184, 180, 90], l2: [172, 270, 270] }] }
      },
      {
        id: "db-shoulder-press", name: "Schulterdrücken mit Kurzhanteln", type: "kraft", areas: ["nacken", "bws"], mt: ["shoulders", "arms"], equip: ["kh", "schraeg"],
        muscles: ["Schultern", "Trizeps", "oberer Rücken"], level: 2, mode: "reps", sets: [2, 3], reps: [8, 10], rest: 75, tempo: 4,
        desc: "Kräftigt die Schultern für Arbeiten über Kopf. Im Sitzen mit Lehne ist der untere Rücken entlastet.",
        start: "Lehne der Schrägbank fast senkrecht stellen, mit dem Rücken anlehnen. Kurzhanteln neben den Schultern, Handflächen nach vorn.",
        steps: ["Bauch anspannen, Rücken bleibt an der Lehne.", "Hanteln nach oben drücken, bis die Arme fast gestreckt sind.", "Oben kurz halten.", "Langsam bis auf Schulterhöhe absenken."],
        form: "Unterarme bleiben senkrecht, Schultern weg von den Ohren, kein Hohlkreuz.",
        breath: "Beim Drücken ausatmen, beim Absenken einatmen.",
        mistakes: ["Ins Hohlkreuz ausweichen.", "Hanteln oben zusammenschlagen.", "Zu schnell absenken."],
        easier: "Leichtere Hanteln oder ein Arm nach dem anderen.", harder: "3 Sekunden absenken oder etwas mehr Gewicht.",
        safety: "Zwickt es in der Schulter: Bewegungsweg verkleinern oder die Übung auslassen.",
        src: HOME_SRC, srcNote: "general", cue: "Senkrecht hochdrücken, Rücken bleibt an der Lehne.",
        fig: { v: "f", crop: "upper", load: "db", move: 1.4, hold: 0.5, props: [{ k: "back" }], poses: [pz(PZ.FSTAND, { a1: [248, 0], a2: [112, 0] }), pz(PZ.FSTAND, { a1: [340, 8], a2: [20, 352] })] }
      },
      {
        id: "deadlift", name: "Kreuzheben mit Langhantel", type: "kraft", areas: ["ruecken", "gesaess", "beine"], mt: ["hamstrings", "glutes", "lowback"], equip: ["lh"],
        muscles: ["Beinrückseite", "Gesäß", "Rückenstrecker"], level: 2, mode: "reps", sets: [2, 3], reps: [8, 8], rest: 90, tempo: 4,
        desc: "Heben mit geradem Rücken und Kraft aus der Hüfte. Dieselbe Bewegung wie beim richtigen Heben auf der Baustelle.",
        start: "Hüftbreit an die Stange stellen, sie liegt über der Mitte der Füße. Knie beugen, Stange schulterbreit fassen, Rücken gerade, Arme lang.",
        steps: ["Bauch fest anspannen, Brust leicht anheben.", "Füße in den Boden drücken, die Stange bleibt dicht an den Beinen.", "Oben gerade stehen, Gesäß anspannen.", "Hüfte nach hinten schieben und die Stange kontrolliert ablegen."],
        form: "Der Rücken bleibt vom Anfang bis zum Ende gerade. Hüfte und Schultern kommen gleichzeitig hoch.",
        breath: "Unten einatmen und Bauch anspannen, beim Aufrichten ausatmen.",
        mistakes: ["Rundrücken.", "Stange weit weg vom Körper.", "Oben ins Hohlkreuz lehnen."],
        easier: "Stange erhöht ablegen (zum Beispiel auf Scheiben) oder leichte Kurzhanteln.", harder: "Langsamer ablassen, erst danach etwas mehr Gewicht.",
        safety: "Leicht anfangen und die Technik üben. Bei Rückenschmerzen auslassen und „Hüftbeuge-Technik“ ohne Gewicht machen.",
        src: ["acsm-2026", "hse-mh"], srcNote: "general", cue: "Rücken gerade, Stange nah am Bein, Hüfte nach vorn.",
        fig: { v: "s", floor: "line", anchor: "A1", load: "bar", move: 1.6, hold: 0.6, poses: [{ t: 68, h: 66, a1: [186, 186], a2: [186, 186], l1: [115, 205, 90], l2: [116, 206, 90] }, pz(PZ.STAND, { a1: [174, 176], a2: [174, 176] })] }
      },
      {
        id: "incline-db-press", name: "Schrägbankdrücken mit Kurzhanteln", type: "kraft", areas: ["ganz", "bws"], mt: ["chest", "shoulders", "arms"], equip: ["kh", "schraeg"],
        muscles: ["obere Brust", "vordere Schulter", "Trizeps"], level: 2, mode: "reps", sets: [2, 3], reps: [8, 10], rest: 75, tempo: 4,
        desc: "Drücken auf der schrägen Bank: trainiert den oberen Teil der Brust und die Schultern.",
        start: "Lehne auf etwa 30 bis 45° stellen, Füße fest am Boden. Kurzhanteln seitlich auf Brusthöhe halten.",
        steps: ["Schulterblätter nach hinten und unten ziehen.", "Hanteln nach oben drücken, bis die Arme fast gestreckt sind.", "Oben kurz halten.", "Langsam bis auf Brusthöhe absenken."],
        form: "Handgelenke gerade, Ellbogen etwa 45° vom Körper weg, unterer Rücken ohne starkes Hohlkreuz.",
        breath: "Beim Drücken ausatmen, beim Absenken einatmen.",
        mistakes: ["Lehne zu steil.", "Hanteln fallen lassen statt absenken.", "Schultern zu den Ohren ziehen."],
        easier: "Leichtere Hanteln.", harder: "3 Sekunden absenken oder etwas mehr Gewicht.",
        src: HOME_SRC, srcNote: "general", cue: "Schulterblätter fest, Hanteln ruhig nach oben.",
        fig: { v: "s", floor: "line", anchor: "A1", load: "db", move: 1.5, hold: 0.5, props: [{ k: "pad", a: "head", b: "hip" }], poses: [pz(HOME_INCL, { a1: [[165, 0.8], 0], a2: [[165, 0.8], 0] }), pz(HOME_INCL, { a1: [6, 3], a2: [6, 3] })] }
      },
      {
        id: "incline-db-row", name: "Rudern auf der Schrägbank", type: "kraft", areas: ["bws", "ruecken"], mt: ["upperback", "arms", "shoulders"], equip: ["kh", "schraeg"],
        muscles: ["Muskeln zwischen den Schulterblättern", "breiter Rückenmuskel", "Bizeps"], level: 1, mode: "reps", sets: [2, 3], reps: [10, 12], rest: 60, tempo: 4,
        desc: "Rudern mit der Brust auf der Lehne. Der untere Rücken muss dabei nicht halten, gut nach dem Kreuzheben.",
        start: "Lehne auf etwa 45° stellen, mit der Brust darauf legen, Füße am Boden. Kurzhanteln hängen an gestreckten Armen.",
        steps: ["Schultern von den Ohren wegziehen.", "Ellbogen nach hinten oben ziehen und die Schulterblätter zusammenführen.", "Oben kurz halten.", "Langsam ablassen, bis die Arme gestreckt sind."],
        form: "Die Brust bleibt auf der Lehne, der Nacken ist lang.",
        breath: "Beim Ziehen ausatmen, beim Ablassen einatmen.",
        mistakes: ["Oberkörper von der Lehne abheben.", "Mit Schwung ziehen.", "Kopf in den Nacken legen."],
        easier: "Leichtere Hanteln oder ein Arm nach dem anderen.", harder: "Oben 2 Sekunden halten oder etwas mehr Gewicht.",
        src: HOME_SRC, srcNote: "general", cue: "Brust bleibt auf der Bank, Schulterblätter zusammen.",
        fig: { v: "s", floor: "line", anchor: "A1", load: "db", move: 1.3, hold: 0.6, props: [{ k: "pad", a: "hip", b: "top", side: 1 }], poses: [{ t: 48, h: 55, a1: [180, 180], a2: [180, 180], l1: [205, 200, 90], l2: [207, 202, 90] }, { t: 48, h: 55, a1: [262, 176], a2: [260, 176], l1: [205, 200, 90], l2: [207, 202, 90] }] }
      },
      {
        id: "butterfly", name: "Butterfly an der Maschine", type: "kraft", areas: ["ganz", "bws"], mt: ["chest", "shoulders"], equip: ["butterfly"],
        muscles: ["Brust", "vordere Schulter"], level: 1, mode: "reps", sets: [2, 3], reps: [10, 12], rest: 60, tempo: 4,
        desc: "Die Arme werden vor der Brust zusammengeführt. Die Maschine gibt den Weg vor, das macht die Übung einfach und sicher.",
        start: "Sitz so einstellen, dass die Griffe oder Polster auf Brusthöhe sind. Rücken an die Lehne, Füße fest am Boden, Arme seitlich.",
        steps: ["Schulterblätter leicht nach hinten ziehen.", "Arme gleichmäßig vor der Brust zusammenführen.", "Vorn 1 Sekunde halten und die Brust anspannen.", "Langsam öffnen, nur so weit, wie es in der Schulter angenehm ist."],
        form: "Rücken bleibt an der Lehne, Schultern bleiben unten.",
        breath: "Beim Zusammenführen ausatmen, beim Öffnen einatmen.",
        mistakes: ["Arme zu weit nach hinten ziehen lassen.", "Gewicht zurückschnellen lassen.", "Schultern nach vorn rollen."],
        easier: "Weniger Gewicht oder kleinerer Bewegungsweg.", harder: "Vorn 3 Sekunden halten oder eine Stufe mehr Gewicht.",
        safety: "Zieht es vorn in der Schulter: Startposition der Arme weiter vorn einstellen.",
        src: HOME_SRC, srcNote: "general", cue: "Arme ruhig zusammenführen, vorn kurz halten.",
        fig: { v: "f", crop: "upper", load: "pads", thumb: 0, move: 1.5, hold: 0.7, props: [{ k: "back" }], poses: [pz(PZ.FSTAND, { a1: [262, [0, 0.7]], a2: [98, [0, 0.7]] }), pz(PZ.FSTAND, { a1: [[150, 0.5], [0, 0.7]], a2: [[210, 0.5], [0, 0.7]] })] }
      }
    );
