    /* ─────────────────────────────────────────────────────────────────────────────────────────────
       Fitness & Gesundheit 2.0 · 31_exercises.js – Übungs-Datenbank, Teil 2:
       Mobilisation, Dehnung, Yoga, Atmung (zeitgesteuert)
       ───────────────────────────────────────────────────────────────────────────────────────────── */
    EXERCISES.push(
      {
        id: "cat-cow", name: "Katze-Kuh (Katzenbuckel)", type: "mobil", areas: ["ruecken", "bws"], mt: ["lowback", "upperback", "core"],
        muscles: ["gesamte Wirbelsäule (Beweglichkeit)", "Rücken- und Bauchmuskulatur"], level: 1, mode: "time", sec: 45,
        hint: "Langsam im Atemrhythmus, etwa 8–10 Wiederholungen.",
        desc: "Sanfte Mobilisation der ganzen Wirbelsäule im Vierfüßlerstand (bei NHS inform als „cat camel“ beschrieben).",
        start: "Vierfüßlerstand: Hände unter den Schultern, Knie unter den Hüften.",
        steps: ["Ausatmen: Rücken langsam zur Decke runden, Kopf sinkt, Kinn Richtung Brust.", "Einatmen: zurück zur Mitte und den Rücken sanft durchhängen lassen, Brustbein nach vorn, Blick leicht nach vorn.", "Fließend und langsam wiederholen."],
        form: "Bewegung gleichmäßig über die ganze Wirbelsäule verteilen. Nur im angenehmen Bereich.",
        breath: "Runden beim Ausatmen, Durchhängen beim Einatmen.",
        mistakes: ["Zu schnell.", "Kopf weit in den Nacken.", "Starkes Hohlkreuz erzwingen."],
        easier: "Kleinere Bewegung, nur das Runden.", harder: "Langsamer und mit längerer Ausatmung.",
        src: ["nhsi-back-ex"], srcNote: "named", cue: "Ausatmen: rund. Einatmen: lang und sanft durchhängen.",
        fig: { v: "s", floor: "mat", anchor: "K1", move: 1.7, hold: 0.5, seq: [0, 1, 0, 2], poses: [PZ.QUAD, pz(PZ.QUAD, { c: 9, h: 150 }), pz(PZ.QUAD, { c: -6, h: 58 })] }
      },
      {
        id: "knee-rolls", name: "Knie-Pendel (Knee Rolls)", type: "mobil", areas: ["ruecken", "huefte"], mt: ["lowback", "obliques"],
        muscles: ["unterer Rücken (Beweglichkeit)", "seitliche Rumpfmuskeln"], level: 1, mode: "time", sec: 60,
        hint: "Langsam abwechselnd zu beiden Seiten, etwa 8–10 Mal.",
        desc: "Sanfte Drehbewegung für den unteren Rücken aus den NHS-inform-Rückenübungen.",
        start: "Rückenlage, Knie gebeugt und geschlossen, Füße flach, Arme seitlich am Boden.",
        steps: ["Beide Knie langsam zu einer Seite sinken lassen – die Schultern bleiben am Boden.", "Kurz halten.", "Zur Mitte zurück und zur anderen Seite."],
        form: "Nur so weit, wie es angenehm ist. Kopf kann zur Gegenseite drehen.",
        breath: "Beim Absinken ausatmen.",
        mistakes: ["Schultern heben ab.", "Knie fallen schwer zur Seite."],
        easier: "Kleinerer Bewegungsweg.", harder: "Zur Seite 5 Sekunden halten.",
        src: ["nhsi-back-ex"], srcNote: "named", cue: "Knie langsam zur Seite sinken lassen – Schultern bleiben unten.",
        fig: { v: "s", floor: "mat", move: 1.8, hold: 0.6, poses: [PZ.HOOK, pz(PZ.HOOK, { l1: [[70, 0.75], [130, 0.85], 90], l2: [[74, 0.7], [134, 0.8], 90] })] }
      },
      {
        id: "knee-hug-single", name: "Knie zur Brust (einzeln)", type: "dehnung", areas: ["ruecken", "gesaess"], mt: ["lowback", "glutes"],
        muscles: ["unterer Rücken", "Gesäß"], level: 1, mode: "time", sec: 25, sides: true,
        desc: "Sanfte Dehnung für unteren Rücken und Gesäß (NHS inform: „single knee hug“).",
        start: "Rückenlage, beide Knie gebeugt, Füße flach am Boden.",
        steps: ["Ein Knie mit beiden Händen langsam Richtung Brust ziehen.", "Das andere Bein bleibt gebeugt am Boden.", "Sanft halten und locker atmen.", "Langsam lösen, dann die andere Seite."],
        form: "Kopf und Schultern bleiben entspannt am Boden.",
        breath: "Ruhig und tief atmen; beim Ausatmen etwas mehr entspannen.",
        mistakes: ["Ruckartig ziehen.", "Kopf anheben."],
        easier: "Hände hinter dem Oberschenkel statt am Schienbein.", harder: "Anderes Bein gestreckt am Boden ablegen.",
        src: ["nhsi-back-ex"], srcNote: "named", cue: "Knie sanft zur Brust – Schultern locker.",
        fig: { v: "s", floor: "mat", move: 1.6, hold: 1, hl: ["lowback", "glutes"], poses: [PZ.HOOK, { t: 270, h: 276, a1: [4, 78], a2: [6, 80], l1: [320, 80, 355], l2: [45, 145, 90] }] }
      },
      {
        id: "knee-hug-double", name: "Beide Knie zur Brust", type: "dehnung", areas: ["ruecken"], mt: ["lowback", "glutes"],
        muscles: ["unterer Rücken", "Gesäß"], level: 1, mode: "time", sec: 30,
        desc: "Entlastende Dehnung für den unteren Rücken (NHS inform: „double knee hug“).",
        start: "Rückenlage, Knie gebeugt.",
        steps: ["Erst ein, dann das zweite Knie zur Brust holen.", "Mit den Händen locker umfassen.", "Halten; wer mag, schaukelt ganz leicht.", "Füße nacheinander wieder abstellen."],
        form: "Nacken lang, Schultern entspannt.",
        breath: "Ruhig in den Bauch atmen.",
        mistakes: ["Beide Beine gleichzeitig ruckartig anziehen.", "Kopf hochziehen."],
        easier: "Hände hinter den Oberschenkeln.", harder: "Länger halten (45 s).",
        src: ["nhsi-back-ex"], srcNote: "named", cue: "Beide Knie locker zur Brust – ruhig atmen.",
        fig: { v: "s", floor: "mat", move: 1.6, hold: 1, hl: ["lowback"], poses: [PZ.HOOK, { t: 270, h: 276, a1: [4, 78], a2: [6, 80], l1: [320, 80, 355], l2: [323, 83, 358] }] }
      },
      {
        id: "child-pose", name: "Kindhaltung (Balasana)", type: "yoga", areas: ["ruecken", "bws", "huefte"], mt: ["lowback", "upperback"],
        muscles: ["Rückenstrecker", "breiter Rückenmuskel", "Gesäß (sanft)"], level: 1, mode: "time", sec: 45,
        desc: "Entspannende Ruhehaltung, die den Rücken sanft in die Länge zieht.",
        start: "Vierfüßlerstand, Knie etwa hüftbreit.",
        steps: ["Gesäß Richtung Fersen sinken lassen.", "Oberkörper auf den Oberschenkeln ablegen, Stirn am Boden oder auf einem Kissen.", "Arme lang nach vorn oder locker neben den Körper.", "Ruhig atmen und den Rücken weit werden lassen."],
        form: "Kein Druck: ein Kissen zwischen Gesäß und Fersen ist ausdrücklich erlaubt.",
        breath: "In den Rücken atmen – er hebt und senkt sich.",
        mistakes: ["Gesäß mit Gewalt zu den Fersen drücken."],
        easier: "Kissen unter Gesäß oder Stirn; Knie weiter auseinander.", harder: "Hände weiter nach vorn wandern lassen.",
        safety: "Bei Kniebeschwerden auslassen oder mit dicker Unterlage üben.",
        src: ["ggv-ruecken", "nice-ng59"], srcNote: "yoga", cue: "Gesäß zu den Fersen – Rücken weit, ruhig atmen.",
        fig: { v: "s", floor: "mat", anchor: "K1", move: 2, hold: 1.2, hl: ["lowback"], poses: [PZ.QUAD, { t: 103, h: 100, c: 4, a1: [96, 91], a2: [97, 92], l1: [116, 270, 270], l2: [116, 270, 270] }] }
      },
      {
        id: "thread-needle", name: "Nadelöhr (Drehung der Brustwirbelsäule)", type: "mobil", areas: ["bws", "nacken"], mt: ["upperback", "shoulders"],
        muscles: ["Brustwirbelsäule (Drehung)", "hintere Schulter"], level: 1, mode: "time", sec: 30, sides: true,
        hint: "Langsam öffnen und durchfädeln, 5–6 Mal, zuletzt unten kurz halten.",
        desc: "Dreht die Brustwirbelsäule sanft auf und ab – löst Steifheit im oberen Rücken.",
        start: "Vierfüßlerstand.",
        steps: ["Einen Arm zur Decke öffnen, Blick folgt der Hand.", "Denselben Arm unter dem Körper zur anderen Seite durchfädeln, Schulter sinkt Richtung Boden.", "Fließend wiederholen, zuletzt unten ein paar Atemzüge halten.", "Seite wechseln."],
        form: "Becken bleibt über den Knien, die Drehung kommt aus dem oberen Rücken.",
        breath: "Öffnen: einatmen. Durchfädeln: ausatmen.",
        mistakes: ["Becken dreht mit.", "Zu schnell."],
        easier: "Nur die Hand hinter den Kopf und den Ellbogen auf- und abdrehen.", harder: "Unten länger halten.",
        src: ["nhs-sitting"], srcNote: "general", cue: "Arm auf zur Decke, dann unten durchfädeln.",
        fig: { v: "s", floor: "mat", anchor: "K1", move: 1.8, hold: 0.8, thumb: 0, ghost: 1, hl: ["upperback"], poses: [pz(PZ.QUAD, { a1: [5, 0], h: 40 }), { t: 100, h: 135, a1: [200, 262], a2: [168, 172], l1: [180, 270, 270], l2: [180, 270, 270] }] }
      },
      {
        id: "thoracic-extension-chair", name: "Brustwirbelsäule strecken am Stuhl", type: "mobil", areas: ["bws"], mt: ["upperback", "chest"],
        muscles: ["Brustwirbelsäule (Streckung)", "Brustmuskulatur"], level: 1, mode: "time", sec: 40,
        hint: "Langsam 6–8 Mal über die Lehne strecken.",
        desc: "Gegenbewegung zu langem Vorbeugen und Sitzen: öffnet den oberen Rücken über eine Stuhllehne.",
        start: "Aufrecht auf einem stabilen Stuhl mit Lehne, Hände hinter dem Kopf verschränkt, Ellbogen nach vorn.",
        steps: ["Oberen Rücken gegen die Lehne legen.", "Brustbein sanft nach oben, Ellbogen Richtung Decke öffnen.", "Kurz halten, dann zurück in die aufrechte Haltung."],
        form: "Bewegung im oberen Rücken, nicht im unteren. Kopf in den Händen ablegen.",
        breath: "Beim Strecken einatmen, beim Zurückkommen ausatmen.",
        mistakes: ["Ins Hohlkreuz ausweichen.", "Stuhl kippelt – nur stabile Stühle."],
        easier: "Arme vor der Brust gekreuzt.", harder: "Ein Handtuch quer als Rolle an der Lehne.",
        src: ["nhs-sitting"], srcNote: "general", cue: "Brustbein hoch, Ellbogen öffnen – unterer Rücken bleibt ruhig.",
        fig: { v: "s", floor: "line", props: [{ k: "chair" }], move: 1.6, hold: 0.8, poses: [{ t: 0, h: 0, a1: [30, 250], a2: [32, 250], l1: [90, 180, 90], l2: [91, 180, 90] }, { t: 342, h: 330, c: -3, a1: [8, 238], a2: [10, 238], l1: [90, 180, 90], l2: [91, 180, 90] }] }
      },
      {
        id: "chin-tuck", name: "Kinn einziehen (Chin Tuck)", type: "mobil", areas: ["nacken"], mt: ["neck"],
        muscles: ["tiefe Nackenbeuger", "Nackenstrecker (Entlastung)"], level: 1, mode: "time", sec: 40,
        hint: "8–10 Mal, jeweils 2–3 Sekunden halten.",
        desc: "Gegen den „vorgeschobenen Kopf“ beim Bildschirm-, Fahr- oder Überkopfarbeiten.",
        start: "Aufrecht sitzen oder stehen, Blick geradeaus.",
        steps: ["Kopf waagrecht nach hinten schieben, als würdest du ein Doppelkinn machen.", "Blick bleibt geradeaus, Kopf nicht nicken.", "2–3 Sekunden halten, lösen."],
        form: "Kleine Bewegung, Schultern locker.",
        breath: "Ruhig weiteratmen.",
        mistakes: ["Kopf nach unten nicken.", "Schultern hochziehen."],
        easier: "Im Liegen üben (Hinterkopf schiebt sanft in die Unterlage).", harder: "Länger halten (5 s).",
        safety: "Bei Schwindel, Kribbeln in den Armen oder zunehmenden Nackenschmerzen aufhören.",
        src: ["nhsi-neck-ex"], srcNote: "general", cue: "Kopf waagrecht nach hinten – Blick bleibt geradeaus.",
        fig: { v: "s", crop: "upper", move: 1, hold: 1, poses: [{ t: 0, h: 16 }, { t: 0, h: -4 }] }
      },
      {
        id: "neck-side-stretch", name: "Nacken seitlich dehnen", type: "dehnung", areas: ["nacken"], mt: ["neck", "shoulders"],
        muscles: ["oberer Trapezmuskel", "seitliche Halsmuskulatur"], level: 1, mode: "time", sec: 25, sides: true,
        desc: "Sanfte Dehnung für verspannte Nacken- und Schultermuskeln.",
        start: "Aufrecht sitzen oder stehen, Schultern locker.",
        steps: ["Ohr langsam Richtung Schulter neigen, Blick bleibt nach vorn.", "Die gegenüberliegende Schulter sinkt sanft nach unten.", "Halten und ruhig atmen.", "Langsam zur Mitte, dann die andere Seite."],
        form: "Nur sanftes Ziehen. Nicht mit der Hand am Kopf ziehen.",
        breath: "Beim Ausatmen etwas mehr loslassen.",
        mistakes: ["Kopf dreht mit.", "Schulter wird hochgezogen."],
        easier: "Kleinere Neigung, kürzer halten.", harder: "Gegenseitige Hand sanft Richtung Boden schieben.",
        safety: "Bei Schwindel oder Kribbeln in Arm oder Hand sofort aufhören.",
        src: ["nhsi-neck-ex"], srcNote: "general", cue: "Ohr zur Schulter – andere Schulter sinkt.",
        fig: { v: "f", crop: "upper", move: 1.6, hold: 1, poses: [pz(PZ.FSTAND, { a1: [182, 180], a2: [178, 180] }), pz(PZ.FSTAND, { h: -28, a1: [182, 180], a2: [176, 180], so: [0, 1.5] })] }
      },
      {
        id: "shoulder-rolls", name: "Schulterkreisen", type: "mobil", areas: ["nacken"], mt: ["shoulders", "upperback"],
        muscles: ["Schultergürtel", "Nacken (Lockerung)"], level: 1, mode: "time", sec: 30,
        hint: "Langsam 8–10 Mal nach hinten kreisen.",
        desc: "Lockert Schultern und Nacken – ideal als kurze Pause zwischendurch.",
        start: "Aufrecht stehen oder sitzen, Arme locker hängen lassen.",
        steps: ["Schultern zu den Ohren hochziehen.", "Nach hinten führen, Schulterblätter zusammen.", "Nach unten sinken lassen.", "Fließend und langsam kreisen."],
        form: "Große, ruhige Kreise; Kopf bleibt ruhig.",
        breath: "Hoch: einatmen. Hinten und unten: ausatmen.",
        mistakes: ["Zu schnell.", "Kopf wackelt mit."],
        easier: "Kleinere Kreise.", harder: "Abwechselnd vorwärts und rückwärts.",
        src: ["nhs-sitting"], srcNote: "general", cue: "Hoch, nach hinten, tief – langsam kreisen.",
        fig: { v: "s", crop: "upper", move: 0.9, hold: 0, seq: [0, 1, 2, 3], hl: ["shoulders"], poses: [{ so: [0, 0] }, { so: [3, -7] }, { so: [-5, -3] }, { so: [-2, 3] }] }
      },
      {
        id: "doorway-stretch", name: "Brustdehnung im Türrahmen", type: "dehnung", areas: ["bws", "nacken"], mt: ["chest", "shoulders"],
        muscles: ["großer Brustmuskel", "vordere Schulter"], level: 1, mode: "time", sec: 25, sides: true,
        desc: "Öffnet Brust und Schultern – Ausgleich zu Arbeit mit nach vorn gezogenen Armen.",
        start: "Seitlich in einen Türrahmen stellen, Unterarm am Rahmen, Ellbogen etwa auf Schulterhöhe.",
        steps: ["Mit dem Fuß derselben Seite einen kleinen Schritt nach vorn.", "Oberkörper sanft nach vorn schieben, bis es vorn in der Brust zieht.", "Halten, ruhig atmen.", "Seite wechseln."],
        form: "Schulter bleibt tief, kein Hohlkreuz. Nur leichtes Ziehen.",
        breath: "Ruhig atmen, beim Ausatmen etwas weiter.",
        mistakes: ["Ellbogen über Schulterhöhe.", "Ruckartig in die Dehnung fallen."],
        easier: "Ellbogen tiefer, kleinerer Schritt.", harder: "Etwas länger halten.",
        safety: "Bei Kribbeln im Arm oder Schulterschmerz sofort lösen.",
        src: ["nhs-sitting"], srcNote: "general", cue: "Unterarm am Rahmen, sanft nach vorn – Schulter tief.",
        fig: { v: "s", floor: "line", anchor: "A2", props: [{ k: "wall", j: "E1", dx: -5 }], move: 1.6, hold: 1, poses: [{ t: 0, h: 0, a1: [270, 0], a2: [183, 180], l1: [180, 180, 90], l2: [184, 182, 90] }, { t: 8, h: 6, a1: [270, 0], a2: [183, 180], l1: [166, 186, 90], l2: [196, 192, 120] }] }
      },
      {
        id: "hip-flexor-stretch", name: "Hüftbeuger dehnen im Halbknien", type: "dehnung", areas: ["huefte", "ruecken"], mt: ["hipflexor", "quads"],
        muscles: ["Hüftbeuger (Iliopsoas)", "Oberschenkel vorn"], level: 1, mode: "time", sec: 30, sides: true,
        desc: "Dehnt die Hüftbeuger, die durch viel Sitzen (z. B. im Fahrzeug) verkürzt wirken können.",
        start: "Halbkniestand: ein Knie am Boden (weiche Unterlage), der andere Fuß vorn, beide Knie etwa 90°.",
        steps: ["Becken leicht aufrichten (Schambein nach oben), Gesäß des hinteren Beins anspannen.", "Hüfte langsam etwas nach vorn schieben, bis es vorn an der Hüfte zieht.", "Oberkörper bleibt aufrecht, halten.", "Seite wechseln."],
        form: "Kein Hohlkreuz – die Dehnung entsteht durch das Aufrichten des Beckens, nicht durch Vorlehnen.",
        breath: "Ruhig weiteratmen.",
        mistakes: ["Ins Hohlkreuz fallen.", "Zu weit nach vorn schieben.", "Hartes Knie auf hartem Boden."],
        easier: "Im Stehen in Schrittstellung üben, Hand an der Wand.", harder: "Arm der Dehnseite nach oben strecken.",
        safety: "Polster unter das Knie legen.",
        src: BACK_SRC, srcNote: "general", cue: "Becken aufrichten, Hüfte sanft nach vorn – Oberkörper aufrecht.",
        fig: { v: "s", floor: "mat", anchor: "K1", move: 1.6, hold: 1, poses: [{ t: 0, h: 0, a1: [160, 110], a2: [161, 110], l1: [195, 270, 270], l2: [95, 180, 90] }, { t: 356, h: 356, a1: [160, 110], a2: [161, 110], l1: [215, 270, 270], l2: [79, 198, 90] }] }
      },
      {
        id: "hamstring-stretch-supine", name: "Beinrückseite dehnen in Rückenlage", type: "dehnung", areas: ["beine", "ruecken"], mt: ["hamstrings"],
        muscles: ["hintere Oberschenkelmuskulatur", "Wade"], level: 1, mode: "time", sec: 30, sides: true,
        desc: "Rückenschonende Dehnung der Beinrückseite – der Rücken bleibt dabei gestützt am Boden.",
        start: "Rückenlage, beide Knie gebeugt.",
        steps: ["Ein Bein anheben und mit den Händen hinter dem Oberschenkel fassen (oder ein Handtuch um den Fuß legen).", "Knie langsam strecken, bis es hinten im Oberschenkel zieht – das Knie darf leicht gebeugt bleiben.", "Halten und ruhig atmen.", "Seite wechseln."],
        form: "Becken und Kopf bleiben am Boden, Schultern entspannt.",
        breath: "Beim Ausatmen etwas mehr Länge zulassen.",
        mistakes: ["Knie mit Gewalt durchdrücken.", "Am Knie ziehen statt am Oberschenkel."],
        easier: "Knie stärker gebeugt lassen, Handtuch benutzen.", harder: "Anderes Bein gestreckt am Boden.",
        safety: "Wenn es ins Bein ausstrahlt oder kribbelt: sofort lösen.",
        src: ["nhs-lbp-ex"].concat(BACK_SRC), srcNote: "general", cue: "Hände hinter den Oberschenkel, Knie sanft strecken.",
        fig: { v: "s", floor: "mat", move: 1.8, hold: 1, poses: [PZ.HOOK, { t: 270, h: 276, a1: [62, 75], a2: [64, 77], l1: [12, 22, 100], l2: [45, 145, 90] }] }
      },
      {
        id: "figure-four", name: "Gesäß dehnen in Rückenlage (Figur 4)", type: "dehnung", areas: ["gesaess", "huefte", "ruecken"], mt: ["glutes"],
        muscles: ["Gesäßmuskulatur", "tiefe Hüftrotatoren"], level: 1, mode: "time", sec: 30, sides: true,
        desc: "Sanfte Gesäßdehnung, gut nach langem Stehen, Fahren oder Hocken.",
        start: "Rückenlage, Knie gebeugt, Füße am Boden.",
        steps: ["Rechten Knöchel über das linke Knie legen, rechtes Knie zeigt nach außen.", "Wer mehr möchte: linken Fuß abheben und hinter den linken Oberschenkel greifen.", "Sanft Richtung Brust ziehen, bis es im Gesäß zieht.", "Halten, dann Seite wechseln."],
        form: "Kopf und Schultern bleiben am Boden. Das gebeugte Knie nicht nach außen drücken.",
        breath: "Ruhig weiteratmen.",
        mistakes: ["Am Knie drücken.", "Kopf hebt ab."],
        easier: "Fuß bleibt am Boden.", harder: "Oberschenkel etwas näher zur Brust holen.",
        safety: "Bei Knieschmerzen die Variante mit Fuß am Boden nehmen.",
        src: BACK_SRC, srcNote: "general", cue: "Knöchel aufs Knie, sanft heranziehen.",
        fig: { v: "s", floor: "mat", move: 1.8, hold: 1, poses: [pz(PZ.HOOK, { l1: [[55, 0.55], [33, 0.48], 0], l2: [45, 145, 90] }), { t: 270, h: 276, a1: [67, 67], a2: [69, 68], l1: [[40, 0.6], [335, 0.6], 0], l2: [8, 95, 30] }] }
      },
      {
        id: "quad-stretch", name: "Oberschenkel vorn dehnen (Stand)", type: "dehnung", areas: ["beine", "huefte"], mt: ["quads", "hipflexor"],
        muscles: ["vorderer Oberschenkel", "Hüftbeuger"], level: 1, mode: "time", sec: 25, sides: true,
        desc: "Dehnung für die Oberschenkelvorderseite, mit Halt an der Wand.",
        start: "Aufrecht neben einer Wand stehen, eine Hand an der Wand.",
        steps: ["Ein Knie beugen und den Fuß mit der Hand fassen.", "Ferse sanft Richtung Gesäß führen, Knie zeigt nach unten.", "Becken leicht aufrichten, Bauch fest.", "Halten, dann Seite wechseln."],
        form: "Knie bleiben nebeneinander, kein Hohlkreuz.",
        breath: "Ruhig atmen.",
        mistakes: ["Hohlkreuz.", "Knie wandert nach vorn oder außen.", "Ohne Halt wackeln."],
        easier: "Handtuch um den Fuß oder Fuß auf einem Stuhl hinter dir ablegen.", harder: "Becken etwas stärker aufrichten.",
        safety: "Bei Knieschmerzen Handtuch-Variante mit weniger Beugung.",
        src: ["nhs-sitting"], srcNote: "general", cue: "Ferse zum Gesäß, Knie zeigt nach unten.",
        fig: { v: "s", floor: "line", anchor: "A2", props: [{ k: "wall", j: "W2", dx: 4 }], move: 1.6, hold: 1, poses: [{ t: 0, h: 0, a1: [178, 180], a2: [88, 85], l1: [180, 180, 90], l2: [180, 180, 90] }, { t: 0, h: 0, a1: [200, 190], a2: [88, 85], l1: [188, 352, 300], l2: [180, 180, 90] }] }
      },
      {
        id: "calf-stretch", name: "Wade dehnen an der Wand", type: "dehnung", areas: ["beine"], mt: ["calves"],
        muscles: ["Wadenmuskulatur", "Achillessehne"], level: 1, mode: "time", sec: 25, sides: true,
        desc: "Löst die Waden nach langem Stehen und Gehen auf hartem Boden.",
        start: "Vor einer Wand stehen, Hände in Schulterhöhe an der Wand, ein Bein nach hinten.",
        steps: ["Hinteres Bein gestreckt, Ferse bleibt am Boden.", "Vorderes Knie beugen und das Gewicht nach vorn verlagern, bis es in der hinteren Wade zieht.", "Halten, dann Seite wechseln."],
        form: "Hintere Fußspitze zeigt nach vorn, Ferse am Boden.",
        breath: "Ruhig atmen.",
        mistakes: ["Ferse hebt ab.", "Fuß dreht nach außen."],
        easier: "Kürzerer Schritt.", harder: "Längerer Schritt.",
        src: ["nhs-sitting"], srcNote: "general", cue: "Hintere Ferse am Boden – Gewicht nach vorn.",
        fig: { v: "s", floor: "line", anchor: "A1", props: [{ k: "wall", j: "W1", dx: 3.5 }], poses: [{ t: 22, h: 15, a1: [70, 80], a2: [72, 82], l1: [205, 205, 90], l2: [160, 195, 90] }] }
      },
      {
        id: "supine-twist", name: "Liegende Drehung", type: "dehnung", areas: ["ruecken", "bws"], mt: ["lowback", "obliques", "chest"],
        muscles: ["Rückenmuskulatur", "seitliche Rumpfmuskeln", "Brust (sanft)"], level: 1, mode: "time", sec: 30, sides: true,
        desc: "Entspannende Drehdehnung für die Wirbelsäule.",
        start: "Rückenlage, Knie gebeugt, Arme seitlich ausgebreitet (T-Form).",
        steps: ["Beide Knie langsam zu einer Seite sinken lassen.", "Kopf darf zur Gegenseite drehen, Schultern bleiben am Boden.", "Halten und ruhig atmen.", "Zur Mitte zurück, dann die andere Seite."],
        form: "Nur so weit, wie die Schultern am Boden bleiben. Ein Kissen unter den Knien ist erlaubt.",
        breath: "Beim Ausatmen entspannen.",
        mistakes: ["Gegenschulter hebt ab.", "Knie fallen schwer zur Seite."],
        easier: "Kissen unter die Knie.", harder: "Oberes Bein strecken.",
        src: ["nhsi-back-ex"].concat(BACK_SRC), srcNote: "general", cue: "Knie zur Seite, Schultern bleiben unten.",
        fig: { v: "s", floor: "mat", move: 1.8, hold: 1, poses: [pz(PZ.HOOK, { a1: [[110, 0.3], [110, 0.3]], a2: [[112, 0.3], [112, 0.3]] }), pz(PZ.HOOK, { a1: [[110, 0.3], [110, 0.3]], a2: [[112, 0.3], [112, 0.3]], l1: [[70, 0.7], [128, 0.8], 90], l2: [[75, 0.65], [132, 0.75], 90] })] }
      },
      {
        id: "standing-back-extension", name: "Rücken strecken im Stand", type: "mobil", areas: ["ruecken"], mt: ["lowback"],
        muscles: ["Lendenwirbelsäule (Streckung)"], level: 1, mode: "time", sec: 30,
        hint: "5–8 Mal sanft nach hinten strecken.",
        desc: "Kurze Gegenbewegung nach langem Bücken, Heben oder Sitzen.",
        start: "Hüftbreit stehen, Hände in den unteren Rücken (Fingerspitzen zeigen nach unten).",
        steps: ["Becken leicht nach vorn schieben.", "Oberkörper sanft nach hinten neigen, die Hände stützen.", "Kurz halten und zurück zur aufrechten Haltung."],
        form: "Nur kleiner, angenehmer Bewegungsweg. Knie locker, Kopf in Verlängerung.",
        breath: "Beim Zurückneigen einatmen, beim Aufrichten ausatmen.",
        mistakes: ["Kopf weit in den Nacken.", "Zu weit nach hinten."],
        easier: "Nur Becken nach vorn schieben, kaum neigen.", harder: "Etwas länger halten.",
        safety: "Wenn Schmerzen ins Bein ausstrahlen oder stärker werden: nicht weiter üben.",
        src: BACK_SRC, srcNote: "general", cue: "Hände ins Kreuz, sanft nach hinten strecken.",
        fig: { v: "s", floor: "line", anchor: "A1", move: 1.5, hold: 0.8, poses: [{ t: 0, h: 0, a1: [225, 150], a2: [226, 150], l1: [180, 180, 90], l2: [180, 180, 90] }, { t: 344, h: 336, a1: [212, 140], a2: [213, 140], l1: [184, 178, 90], l2: [184, 178, 90] }] }
      },
      {
        id: "seated-cat-cow", name: "Katze-Kuh im Sitzen", type: "mobil", areas: ["ruecken", "bws"], mt: ["lowback", "upperback"],
        muscles: ["gesamte Wirbelsäule (Beweglichkeit)"], level: 1, mode: "time", sec: 40,
        hint: "Langsam im Atemrhythmus, etwa 8 Mal.",
        desc: "Mobilisation für die Pause – geht auf jedem stabilen Stuhl, auch im Bauwagen.",
        start: "Aufrecht auf der vorderen Stuhlhälfte, Hände auf den Oberschenkeln.",
        steps: ["Ausatmen: Rücken rund machen, Kinn Richtung Brust, Becken kippt nach hinten.", "Einatmen: Brustbein nach vorn oben, Becken kippt nach vorn, Blick geradeaus.", "Langsam wiederholen."],
        form: "Bewegung über die ganze Wirbelsäule, ruhig und ohne Druck.",
        breath: "Rund beim Ausatmen, aufrichten beim Einatmen.",
        mistakes: ["Zu schnell.", "Kopf weit in den Nacken."],
        easier: "Kleinere Bewegung.", harder: "Langsamer, mit längerer Ausatmung.",
        src: ["nhs-sitting"], srcNote: "general", cue: "Ausatmen rund – einatmen aufrichten.",
        fig: { v: "s", floor: "line", props: [{ k: "chair" }], move: 1.7, hold: 0.5, seq: [0, 1, 0, 2], poses: [PZ.SIT, pz(PZ.SIT, { t: 10, c: 8, h: 60, a1: [152, 112], a2: [153, 112] }), pz(PZ.SIT, { t: -2, c: -6, h: -12, a1: [170, 118], a2: [171, 118] })] }
      },
      {
        id: "march", name: "Marschieren am Platz", type: "mobil", areas: ["ganz", "huefte", "beine"], mt: ["hipflexor", "quads", "core"],
        muscles: ["Hüftbeuger", "Beine", "Kreislauf"], level: 1, mode: "time", sec: 45,
        hint: "Locker im eigenen Tempo, Arme schwingen gegengleich.",
        desc: "Bringt Kreislauf und Hüften in Schwung – ein sanfter Start vor der Arbeit.",
        start: "Aufrecht stehen.",
        steps: ["Abwechselnd die Knie anheben, etwa bis Hüfthöhe oder weniger.", "Arme schwingen gegengleich mit.", "Locker und rhythmisch weiter."],
        form: "Aufrecht bleiben, nicht nach hinten lehnen.",
        breath: "Gleichmäßig atmen.",
        mistakes: ["Nach hinten lehnen.", "Zu hohes Tempo."],
        easier: "Knie nur wenig anheben, eine Hand an der Wand.", harder: "Knie höher, Tempo etwas steigern.",
        src: ["who-2020", "nhs-activity"], srcNote: "general", cue: "Knie abwechselnd hoch, Arme schwingen mit.",
        fig: { v: "s", floor: "line", move: 0.55, hold: 0.12, poses: [{ t: 0, h: 0, a1: [205, 175], a2: [150, 120], l1: [105, 180, 90], l2: [180, 180, 90] }, { t: 0, h: 0, a1: [150, 120], a2: [205, 175], l1: [180, 180, 90], l2: [105, 180, 90] }] }
      },
      {
        id: "arm-circles", name: "Arme kreisen", type: "mobil", areas: ["nacken", "bws"], mt: ["shoulders", "upperback"],
        muscles: ["Schultergelenk (Beweglichkeit)", "Schultergürtel"], level: 1, mode: "time", sec: 30,
        hint: "Langsam große Kreise, nach der Hälfte die Richtung wechseln.",
        desc: "Wärmt die Schultern auf – vor Überkopfarbeit oder Tragen.",
        start: "Aufrecht stehen, Arme seitlich.",
        steps: ["Arme gestreckt in großen, langsamen Kreisen bewegen.", "Nach der Hälfte der Zeit die Richtung wechseln."],
        form: "Bewegung aus der Schulter, Rumpf bleibt ruhig.",
        breath: "Ruhig atmen.",
        mistakes: ["Schwung aus dem Rücken.", "Schultern hochziehen."],
        easier: "Kleinere Kreise oder mit gebeugten Armen.", harder: "Größere Kreise, langsamer.",
        safety: "Bei Schulterschmerzen nur kleine, schmerzfreie Kreise.",
        src: ["nhs-sitting"], srcNote: "general", cue: "Große, ruhige Kreise – Rumpf bleibt ruhig.",
        fig: { v: "s", floor: "line", move: 0.7, hold: 0, wrap: false, poses: [{ a1: [0, 0], a2: [330, 330] }, { a1: [90, 90], a2: [60, 60] }, { a1: [180, 180], a2: [150, 150] }, { a1: [270, 270], a2: [240, 240] }, { a1: [360, 360], a2: [330, 330] }] }
      },
      {
        id: "leg-swings", name: "Beinpendel mit Halt", type: "mobil", areas: ["huefte", "beine"], mt: ["hipflexor", "hamstrings", "glutes"],
        muscles: ["Hüftbeuger", "Beinrückseite", "Gesäß (Beweglichkeit)"], level: 1, mode: "time", sec: 25, sides: true,
        hint: "Locker vor und zurück, Bewegungsweg langsam vergrößern.",
        desc: "Dynamische Lockerung der Hüfte vor körperlicher Arbeit.",
        start: "Seitlich oder frontal an eine Wand stellen, eine Hand zum Halten.",
        steps: ["Ein Bein locker vor und zurück pendeln lassen.", "Oberkörper bleibt aufrecht, Bewegungsweg langsam vergrößern.", "Seite wechseln."],
        form: "Schwung nur aus der Hüfte, Rücken bleibt ruhig.",
        breath: "Gleichmäßig atmen.",
        mistakes: ["Mit zu viel Schwung.", "Hohlkreuz beim Rückschwung."],
        easier: "Kleiner Bewegungsweg.", harder: "Größerer Bewegungsweg, aber kontrolliert.",
        src: ["who-2020"], srcNote: "general", cue: "Bein locker pendeln – Oberkörper ruhig.",
        fig: { v: "s", floor: "line", anchor: "A2", props: [{ k: "wall", j: "hip", dx: -2 }], move: 0.8, hold: 0.1, hl: ["hipflexor", "glutes"], poses: [{ t: 0, h: 0, a1: [188, 172], a2: [[200, 0.6], [150, 0.5]], l1: [140, 150, 70], l2: [180, 180, 90] }, { t: 4, h: 2, a1: [176, 168], a2: [[200, 0.6], [150, 0.5]], l1: [208, 200, 100], l2: [180, 180, 90] }] }
      },
      {
        id: "side-bend-standing", name: "Seitbeuge im Stand", type: "dehnung", areas: ["rumpf", "bws"], mt: ["obliques", "upperback"],
        muscles: ["seitliche Rumpfmuskulatur", "breiter Rückenmuskel"], level: 1, mode: "time", sec: 20, sides: true,
        desc: "Dehnt die Flanke und macht den Brustkorb weit.",
        start: "Hüftbreit stehen, ein Arm über dem Kopf.",
        steps: ["Zur Gegenseite neigen, als würdest du über eine Kugel greifen.", "Becken bleibt mittig, Oberkörper kippt nicht nach vorn.", "Halten, dann zurück und Seite wechseln."],
        form: "Neigung zur Seite, nicht nach vorn. Schulter weg vom Ohr.",
        breath: "In die gedehnte Flanke atmen.",
        mistakes: ["Nach vorn kippen.", "Zu weit neigen."],
        easier: "Hand auf dem Kopf statt gestreckt.", harder: "Beide Arme über dem Kopf.",
        src: ["nhs-sitting"], srcNote: "general", cue: "Arm über den Kopf, sanft zur Seite neigen.",
        fig: { v: "f", floor: "line", anchor: "A1", move: 1.6, hold: 1, poses: [pz(PZ.FSTAND, { a1: [184, 180], a2: [2, 0] }), pz(PZ.FSTAND, { t: 342, h: 336, a1: [192, 186], a2: [318, 300] })] }
      },
      {
        id: "ragdoll", name: "Hängende Vorbeuge (Knie gebeugt)", type: "yoga", areas: ["ruecken", "beine"], mt: ["hamstrings", "lowback"],
        muscles: ["Rückenstrecker (Entspannung)", "Beinrückseite"], level: 1, mode: "time", sec: 30,
        desc: "Lässt den Rücken locker nach unten hängen – mit gebeugten Knien sanft und rückenfreundlich.",
        start: "Hüftbreit stehen, Knie deutlich gebeugt.",
        steps: ["Oberkörper langsam nach vorn sinken lassen, Kopf und Arme hängen.", "Ellbogen locker umfassen, leicht hin- und herwiegen.", "Langsam Wirbel für Wirbel aufrollen, Kopf kommt zuletzt."],
        form: "Knie bleiben gebeugt, der Bauch liegt fast auf den Oberschenkeln.",
        breath: "Ruhig atmen.",
        mistakes: ["Knie durchstrecken.", "Zu schnell aufrichten (Schwindel)."],
        easier: "Hände auf den Oberschenkeln abstützen.", harder: "Knie etwas weniger beugen.",
        safety: "Bei Schwindel oder Bluthochdruck nur kurz und mit Abstützen; langsam aufrichten.",
        src: ["ggv-ruecken"], srcNote: "yoga", cue: "Knie gebeugt, Oberkörper locker hängen lassen.",
        fig: { v: "s", floor: "line", anchor: "A1", move: 2, hold: 1, poses: [PZ.STAND, { t: 150, h: 175, a1: [175, 90], a2: [177, 270], l1: [160, 200, 90], l2: [161, 200, 90] }] }
      },
      {
        id: "mountain-breath", name: "Berghaltung mit Armheben", type: "yoga", areas: ["ganz", "bws"], mt: ["shoulders", "upperback"],
        muscles: ["Haltungsmuskulatur", "Schultern"], level: 1, mode: "time", sec: 40,
        hint: "Einatmen 4 s – Arme hoch. Ausatmen 6 s – Arme sinken.",
        desc: "Aufrechte Grundhaltung mit ruhiger Atmung – sammelt und richtet auf.",
        start: "Hüftbreit stehen, Gewicht gleichmäßig auf beiden Füßen.",
        steps: ["Einatmen: Arme seitlich oder vorn langsam über den Kopf heben.", "Ausatmen: Arme langsam sinken lassen.", "Im ruhigen Atemrhythmus wiederholen."],
        form: "Knie locker, Rippen bleiben unten, Schultern weg von den Ohren.",
        breath: "Einatmen etwa 4 Sekunden, ausatmen etwa 6 Sekunden.",
        mistakes: ["Hohlkreuz beim Armheben.", "Schultern hochziehen."],
        easier: "Arme nur bis Schulterhöhe.", harder: "Oben einen Atemzug halten.",
        src: ["ggv-ruecken", "nice-ng59"], srcNote: "yoga", cue: "Einatmen: Arme hoch. Ausatmen: sinken lassen.",
        fig: { v: "s", floor: "line", hold: 0.3, times: [4, 6], poses: [PZ.STAND, pz(PZ.STAND, { h: -5, a1: [358, 0], a2: [2, 0] })] }
      },
      {
        id: "down-dog", name: "Herabschauender Hund (Knie gebeugt)", type: "yoga", areas: ["beine", "bws", "ganz"], mt: ["hamstrings", "calves", "shoulders"],
        muscles: ["Beinrückseite", "Waden", "Schultern", "Rücken (Streckung)"], level: 2, mode: "time", sec: 30,
        desc: "Anfängerfreundliche Version: Knie gebeugt, damit der Rücken lang bleibt.",
        start: "Vierfüßlerstand, Zehen aufgestellt.",
        steps: ["Hände fest in den Boden drücken, Knie vom Boden lösen.", "Gesäß nach hinten oben schieben – die Knie bleiben gebeugt.", "Rücken lang, Kopf zwischen den Armen.", "Halten und ruhig atmen, dann Knie ablegen."],
        form: "Langer Rücken ist wichtiger als gestreckte Beine oder Fersen am Boden.",
        breath: "Ruhig und gleichmäßig atmen.",
        mistakes: ["Beine strecken, dafür Rundrücken.", "Schultern zu den Ohren."],
        easier: "Hände auf einem Stuhl oder an der Wand abstützen.", harder: "Fersen abwechselnd sanft Richtung Boden.",
        safety: "Bei Bluthochdruck, Schwindel oder Schulterproblemen die Wand-Variante wählen.",
        src: ["ggv-ruecken", "vadod-lbp"], srcNote: "yoga", cue: "Gesäß hoch, Knie gebeugt – Rücken lang.",
        fig: { v: "s", floor: "mat", anchor: "W1", move: 1.8, hold: 1, poses: [pz(PZ.QUAD, { l1: [180, 270, 137], l2: [180, 270, 137] }), { t: 135, h: 150, a1: [140, 140], a2: [141, 141], l1: [200, 215, 110], l2: [201, 216, 110] }] }
      },
      {
        id: "sphinx", name: "Sphinx (sanfte Rückbeuge)", type: "yoga", areas: ["ruecken", "bws"], mt: ["lowback", "upperback"],
        muscles: ["Rückenstrecker", "Bauchdecke (sanfte Dehnung)"], level: 1, mode: "time", sec: 30,
        desc: "Sehr sanfte Streckung in Bauchlage auf den Unterarmen.",
        start: "Bauchlage, Ellbogen unter den Schultern, Unterarme parallel am Boden.",
        steps: ["Brust sanft anheben, Gewicht auf den Unterarmen.", "Schultern weg von den Ohren, Nacken lang.", "Becken und Beine bleiben schwer am Boden.", "Halten, dann langsam ablegen."],
        form: "Nur so weit, wie es angenehm ist; der untere Rücken bleibt entspannt.",
        breath: "Ruhig in den Bauch atmen.",
        mistakes: ["Kopf in den Nacken.", "Schultern hochziehen."],
        easier: "Ellbogen etwas weiter vorn (flachere Haltung).", harder: "Etwas länger halten.",
        safety: "Wenn es im Rücken zwickt oder ins Bein zieht: ablegen.",
        src: ["ggv-ruecken", "nice-ng59"], srcNote: "yoga", cue: "Auf die Unterarme, Brust sanft hoch – Nacken lang.",
        fig: { v: "s", floor: "mat", move: 1.8, hold: 1, poses: [PZ.PRONE, { t: 58, h: 42, a1: [180, 90], a2: [181, 90], l1: [270, 270, 260], l2: [270, 270, 262] }] }
      },
      {
        id: "warrior-1", name: "Krieger I (sanft)", type: "yoga", areas: ["beine", "huefte", "ganz"], mt: ["quads", "glutes", "hipflexor"],
        muscles: ["Oberschenkel", "Gesäß", "Hüftbeuger des hinteren Beins"], level: 2, mode: "time", sec: 25, sides: true,
        desc: "Kräftigende Stand-Haltung mit Dehnung der Hüfte des hinteren Beins.",
        start: "Großer Schritt nach vorn, hinterer Fuß etwas nach außen gedreht und ganz am Boden.",
        steps: ["Vorderes Knie beugen, bis es etwa über dem Knöchel ist.", "Becken zeigt nach vorn, Oberkörper aufrecht.", "Arme nach oben strecken, Schultern locker.", "Halten, dann Seite wechseln."],
        form: "Vorderes Knie bleibt über dem Fuß, nicht nach innen.",
        breath: "Ruhig atmen.",
        mistakes: ["Knie schiebt über die Zehen.", "Hohlkreuz."],
        easier: "Kürzerer Schritt, Hände an den Hüften.", harder: "Tiefer ins vordere Knie.",
        src: ["ggv-ruecken"], srcNote: "yoga", cue: "Vorderes Knie über dem Fuß, Arme hoch.",
        fig: { v: "s", floor: "line", anchor: "A1", move: 1.8, hold: 1, poses: [PZ.STAND, { t: 0, h: -5, a1: [358, 0], a2: [2, 2], l1: [115, 185, 90], l2: [225, 225, [90, 0.6]] }] }
      },
      {
        id: "warrior-2", name: "Krieger II (sanft)", type: "yoga", areas: ["beine", "huefte", "ganz"], mt: ["quads", "glutes", "shoulders"],
        muscles: ["Oberschenkel", "Gesäß", "Hüfte", "Schultern"], level: 2, mode: "time", sec: 25, sides: true,
        desc: "Breite Stand-Haltung für Beinkraft und offene Hüften.",
        start: "Breiter Stand, vorderer Fuß zeigt nach außen, hinterer Fuß leicht eingedreht.",
        steps: ["Vorderes Knie über dem Knöchel beugen.", "Arme auf Schulterhöhe zur Seite strecken.", "Blick über die vordere Hand.", "Halten, dann Seite wechseln."],
        form: "Oberkörper mittig über dem Becken, Knie zeigt Richtung Zehen.",
        breath: "Ruhig atmen.",
        mistakes: ["Oberkörper kippt nach vorn.", "Knie fällt nach innen."],
        easier: "Weniger tief beugen, Hände an den Hüften.", harder: "Länger halten.",
        src: ["ggv-ruecken"], srcNote: "yoga", cue: "Vorderes Knie über dem Fuß, Arme lang zur Seite.",
        fig: { v: "f", floor: "line", move: 1.8, hold: 1, poses: [pz(PZ.FSTAND, { l1: [200, 180, [270, 0.5]], l2: [160, 180, [90, 0.5]] }), { t: 0, h: 0, a1: [270, 270], a2: [90, 90], l1: [230, 180, [270, 1]], l2: [145, 145, [90, 0.4]] }] }
      },
      {
        id: "tree", name: "Baum (Fuß an der Wade)", type: "yoga", areas: ["beine", "rumpf"], mt: ["glutes", "core", "calves"],
        muscles: ["Fuß- und Wadenmuskulatur", "Gesäß", "Rumpf (Gleichgewicht)"], level: 2, mode: "time", sec: 25, sides: true,
        desc: "Gleichgewichtshaltung – trainiert die Stabilität für unebenen Untergrund.",
        start: "Aufrecht stehen, Gewicht auf ein Bein verlagern; bei Bedarf eine Hand an der Wand.",
        steps: ["Die Fußsohle des anderen Beins an die Innenseite der Wade oder an den Knöchel legen (nicht ans Knie).", "Knie zeigt zur Seite, Becken bleibt gerade.", "Hände vor der Brust zusammen, einen Punkt fixieren.", "Halten, dann Seite wechseln."],
        form: "Standbein aktiv, aber nicht durchgedrückt.",
        breath: "Ruhig atmen.",
        mistakes: ["Fuß gegen das Knie drücken.", "Hüfte kippt zur Seite."],
        easier: "Zehen bleiben am Boden, Ferse am Knöchel; Hand an der Wand.", harder: "Arme über den Kopf.",
        src: ["ggv-ruecken"], srcNote: "yoga", cue: "Fuß an die Wade, Blick auf einen Punkt.",
        fig: { v: "f", floor: "line", anchor: "A2", move: 1.8, hold: 1, poses: [PZ.FSTAND, { t: 0, h: 0, a1: [200, 60], a2: [160, 300], l1: [215, 116, [180, 0.4]], l2: [178, 182, [90, 0.45]] }] }
      },
      {
        id: "chair-pose", name: "Stuhlhaltung (sanft)", type: "yoga", areas: ["beine", "gesaess", "ganz"], mt: ["quads", "glutes", "shoulders"],
        muscles: ["Oberschenkel vorn", "Gesäß", "Rückenstrecker (haltend)"], level: 2, mode: "time", sec: 20,
        desc: "Kräftigende Haltung wie eine gehaltene halbe Kniebeuge.",
        start: "Hüftbreit stehen.",
        steps: ["Knie beugen und das Gesäß nach hinten schieben, als würdest du dich setzen.", "Arme in Verlängerung des Oberkörpers nach vorn oben.", "Gewicht auf den Fersen, halten.", "Aufrichten."],
        form: "Rücken gerade, Knie zeigen Richtung Zehen.",
        breath: "Gleichmäßig weiteratmen.",
        mistakes: ["Knie fallen nach innen.", "Hohlkreuz."],
        easier: "Weniger tief, Hände an den Oberschenkeln.", harder: "Tiefer und länger halten.",
        src: ["ggv-ruecken"], srcNote: "yoga", cue: "Po nach hinten, Arme lang nach vorn oben.",
        fig: { v: "s", floor: "line", anchor: "A1", move: 1.6, hold: 1, poses: [pz(PZ.STAND, { a1: [0, 0], a2: [2, 2] }), { t: 30, h: 20, a1: [18, 15], a2: [20, 17], l1: [125, 210, 90], l2: [127, 211, 90] }] }
      },
      {
        id: "seated-forward-bend", name: "Sitzende Vorbeuge (Knie gebeugt)", type: "yoga", areas: ["beine", "ruecken"], mt: ["hamstrings", "lowback"],
        muscles: ["Beinrückseite", "Rückenstrecker (sanfte Dehnung)"], level: 1, mode: "time", sec: 30,
        desc: "Sanfte Vorbeuge im Sitzen – mit gebeugten Knien rückenfreundlich.",
        start: "Aufrecht am Boden sitzen, Beine nach vorn, Knie deutlich gebeugt.",
        steps: ["Mit langem Rücken aus der Hüfte nach vorn neigen.", "Hände an Schienbeinen oder Füßen ablegen.", "Ruhig halten, nichts erzwingen."],
        form: "Lieber gerader Rücken und gebeugte Knie als Rundrücken mit gestreckten Beinen.",
        breath: "Beim Ausatmen etwas weiter nach vorn sinken.",
        mistakes: ["Mit Schwung ziehen.", "Knie durchdrücken."],
        easier: "Auf ein Kissen setzen.", harder: "Knie etwas weiter strecken.",
        src: ["ggv-ruecken"], srcNote: "yoga", cue: "Aus der Hüfte nach vorn – Knie gebeugt.",
        fig: { v: "s", floor: "mat", move: 1.8, hold: 1, poses: [{ t: 0, h: 0, a1: [170, 165], a2: [171, 165], l1: [85, 100, 10], l2: [86, 101, 10] }, { t: 50, h: 100, a1: [118, 108], a2: [120, 110], l1: [75, 110, 10], l2: [77, 112, 10] }] }
      },
      {
        id: "savasana", name: "Entspannungslage (Savasana)", type: "atmung", areas: ["ganz"], mt: ["core"],
        muscles: ["ganzer Körper (Entspannung)"], level: 1, mode: "time", sec: 90,
        desc: "Ruhige Schlussentspannung in Rückenlage.",
        start: "Rückenlage, Beine locker ausgestreckt, Arme etwas vom Körper weg, Handflächen nach oben.",
        steps: ["Augen schließen.", "Mit jedem Ausatmen schwerer werden.", "Gedanken ziehen lassen, einfach ruhig atmen."],
        form: "Kissen unter den Knien entlastet den unteren Rücken.",
        breath: "Natürlich und ruhig atmen.",
        mistakes: ["Unbequem liegen bleiben – lieber Kissen nehmen."],
        easier: "Knie aufstellen.", harder: "Länger liegen bleiben.",
        src: ["ggv-ruecken"], srcNote: "yoga", cue: "Schwer werden, ruhig atmen.",
        fig: { v: "s", floor: "mat", poses: [{ t: 270, h: 276, a1: [100, 95], a2: [103, 97], l1: [92, 90, 25], l2: [93, 90, 30] }] }
      },
      {
        id: "belly-breathing", name: "Ruhige Bauchatmung", type: "atmung", areas: ["ganz", "rumpf"], mt: ["core"],
        muscles: ["Zwerchfell", "Bauchdecke (Entspannung)"], level: 1, mode: "time", sec: 60,
        hint: "Etwa 4 Sekunden ein, 6 Sekunden aus.",
        desc: "Verlangsamte Atmung zum Ankommen und Runterfahren nach der Arbeit.",
        start: "Rückenlage mit gebeugten Knien (oder bequem sitzend), Hände auf dem Bauch.",
        steps: ["Durch die Nase etwa 4 Sekunden einatmen – der Bauch hebt sich unter den Händen.", "Etwa 6 Sekunden langsam ausatmen – der Bauch sinkt.", "Im eigenen Rhythmus fortsetzen."],
        form: "Schultern und Brust bleiben ruhig, die Bewegung ist im Bauch.",
        breath: "Ausatmung etwas länger als die Einatmung.",
        mistakes: ["Zu tief, bis zum Schwindel.", "In die Brust atmen."],
        easier: "Kürzere Zählzeiten (3 ein, 4 aus).", harder: "Am Ende der Ausatmung kurz pausieren.",
        safety: "Wird dir schwindelig: normal weiteratmen.",
        src: ["nice-ng59"], srcNote: "general", cue: "4 Sekunden ein, 6 Sekunden aus – Bauch hebt und senkt sich.",
        fig: { v: "s", floor: "mat", hold: 0.2, times: [4, 6], poses: [pz(PZ.HOOK, { a1: [100, [0, 0.45]], a2: [101, [0, 0.45]] }), pz(PZ.HOOK, { c: -2.6, a1: [100, [0, 0.5]], a2: [101, [0, 0.5]] })] }
      }
    );

    /* ── Übersicht, Zielmuskeln, Suche ─────────────────────────────────────────────────────────── */
    const MUSCLES = {
      core: "Bauch & tiefe Rumpfmuskeln", lowback: "Unterer Rücken", glutes: "Gesäß", hipflexor: "Hüftbeuger",
      quads: "Oberschenkel vorn", hamstrings: "Oberschenkel hinten", calves: "Waden", chest: "Brust",
      shoulders: "Schultern", upperback: "Oberer Rücken", neck: "Nacken", obliques: "Seitliche Rumpfmuskeln",
      adductors: "Oberschenkel innen", arms: "Arme"
    };
    const EX = {};
    EXERCISES.forEach((e)=>{ EX[e.id] = e; });
    function exImagePath(e){ return "generiert://fitness/" + e.id + ".svg"; }   // Datenbank-Feld „Bildpfad“: Grafik wird im Code erzeugt
    function exDefaults(e, level){
      const adv = level === "adv";
      const pick = (r)=> Array.isArray(r) ? r[adv ? 1 : 0] : r;
      if(e.mode === "reps") return { mode: "reps", sets: pick(e.sets), reps: pick(e.reps), rest: e.rest || 30 };
      if(e.mode === "hold") return { mode: "hold", sets: pick(e.sets), hold: pick(e.hold), rest: e.rest || 30 };
      return { mode: "time", sec: e.sec || 30 };
    }
    function exDoseText(e, level){
      const d = exDefaults(e, level);
      const side = e.sides ? (e.alt ? " je Seite, abwechselnd" : " je Seite") : "";
      if(d.mode === "reps") return d.sets + " × " + d.reps + " Wdh." + side;
      if(d.mode === "hold") return d.sets + " × " + d.hold + " s halten" + side;
      return fmtSecShort(d.sec) + side;
    }
    // Weitere gebräuchliche Namen für die Suche (z. B. findet „Brücke“ das Beckenheben)
    const EX_SYN = {
      "glute-bridge": "Brücke Gesäßbrücke Schulterbrücke Po heben", "single-leg-bridge": "Brücke einbeinig Gesäßbrücke", "hip-thrust-bench": "Brücke Bank Gesäß",
      "bird-dog": "Vierfüßlerstand Arm Bein diagonal", "dead-bug": "toter Käfer", "plank": "Brett Planke Stütz", "plank-knee": "Brett Planke Stütz",
      "side-plank": "seitlicher Unterarmstütz Side Plank", "side-plank-knee": "Seitplanke seitlicher Unterarmstütz", "squat": "Squat Hocke",
      "goblet-squat": "Squat Hocke Hantel", "bench-press": "Bench Press Drückbank", "db-row": "Row Rudern Latissimus", "db-shoulder-press": "Shoulder Press Überkopfdrücken",
      "deadlift": "Deadlift", "incline-db-press": "Incline Press Schrägbank", "incline-db-row": "Row Latissimus", "butterfly": "Pec Deck Fliegende Brustmaschine",
      "split-squat": "Lunge Ausfallschritt", "wall-sit": "Wandsitz Stuhl an der Wand", "wall-pushup": "Liegestütze Push-up", "knee-pushup": "Liegestütze Push-up",
      "calf-raise": "Zehenstand Calf Raise", "child-pose": "Kindeshaltung Päckchen", "down-dog": "Hund Downward Dog", "savasana": "Totenstellung Entspannung",
      "belly-breathing": "Atmung Bauchatmung Zwerchfell Atemübung", "hip-flexor-stretch": "Psoas Hüftbeuger", "hamstring-stretch-supine": "Oberschenkelrückseite Ischiocrurale",
      "quad-stretch": "Quadrizeps", "figure-four": "Piriformis Gesäßdehnung", "thread-needle": "Thread the Needle Drehung", "doorway-stretch": "Brust dehnen Tür",
      "chin-tuck": "Doppelkinn Nacken", "curl-up": "Crunch Sit-up Bauch", "bracing": "Bauch anspannen", "warrior-1": "Virabhadrasana", "warrior-2": "Virabhadrasana",
      "tree": "Gleichgewicht Balance", "mountain-breath": "Tadasana Berg", "cat-cow": "Pferderücken", "seated-cat-cow": "Katzenbuckel Pferderücken Stuhl",
      "ragdoll": "Vorbeuge hängen", "march": "auf der Stelle gehen Aufwärmen", "leg-swings": "Beinschwingen", "knee-hug-single": "Päckchen Knie umarmen", "knee-hug-double": "Päckchen Knie umarmen"
    };
    // Suche ohne Rücksicht auf Groß-/Kleinschreibung und Umlaute: „Brücke“, „brucke“ und „bruecke“ finden dasselbe
    function searchNorm(s){
      return String(s || "").toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/([aou])e/g, "$1");
    }
    const SEARCH_TEXT = {};
    function exSearchText(e){
      if(SEARCH_TEXT[e.id] == null) SEARCH_TEXT[e.id] = searchNorm([e.name, e.desc, (e.muscles || []).join(" "), (e.areas || []).map((a)=> AREAS[a]).join(" "), TYPES[e.type],
        (e.mt || []).map((m)=> MUSCLES[m]).join(" "), EX_SYN[e.id] || ""].join(" "));
      return SEARCH_TEXT[e.id];
    }
