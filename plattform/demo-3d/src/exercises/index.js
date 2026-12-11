/* 3D-Übungsdemo · Übungsbibliothek – neue Übungen hier eintragen (gleiche Schnittstelle:
   info, phases, faults, pose(poser, t, T, fault), muscles(t, fault); optional testFault: absichtlich
   falsche Bewegung, an der die Kollisionsprüfung anschlagen muss) */
import * as squat from "./squat.js";
import * as deadlift from "./deadlift.js";
import * as pushup from "./pushup.js";
import * as curl from "./curl.js";
import * as lunge from "./lunge.js";

export const EXERCISES = [squat, deadlift, pushup, curl, lunge];
export const byId = (id) => EXERCISES.find((e) => e.info.id === id) || EXERCISES[0];
