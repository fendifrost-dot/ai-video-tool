// CMEW Verse 1 owner corrections and validation expectations.
// The hand-built sheet is seed and validation data. The live spec is derived
// from AVT sources, then these timestamped corrections win.

import type { OwnerCorrection } from "./shotSpec.ts";

export const CMEW_PROJECT_ID = "8e30f156-1a5e-40a1-9600-43f0ba07e3a2";
export const CMEW_SHOT_LIST_V22 = "6ea1a776-58b9-4373-85ca-44585f8c1575";

const WHEN = "2026-12-29 3:50 PM CT";
const WHEN_GATE = "2026-12-29 4:16 PM CT";

function c(cut: number, field: string, value: unknown, why: string, when = WHEN): OwnerCorrection {
  return { cut_number: cut, field, value, who: "Fendi", when, why, section: "Verse 1", scope_project: false };
}

/** Timestamped owner corrections. Later entries win. cut_number 0 applies to every cut. */
export function cmewOwnerCorrections(): OwnerCorrection[] {
  const roomMotion =
    "Room plate has real motion: a breeze moves the torn wallpaper and hanging debris, smoke billows and drifts, dust and particles move, and camera travel shows 3D parallax. Never a static still.";
  const fire = {
    primary: "Kling",
    backup: "Seedance",
    never: ["Gemini"],
    notes: "Fire: Kling primary, Seedance backup, never Gemini.",
  };
  const windowOnly =
    "The cemetery is seen only through the window behind Fendi. No standalone graveyard cutaway.";

  const corrections: OwnerCorrection[] = [
    c(0, "environment", roomMotion, "Room plates must have real motion, never a static still."),
    c(1, "action", "Fendi raps seated, untouched, front take C020 or C021, knees may show. Street below the break is empty for about 0.4 s; five white kids walk in from frame left, stop under the break outside the room and raise phones.", "White kids film from outside the room. Front takes only. Knees allowed."),
    c(2, "action", "The five white kids film from the street outside the room, phones raised. Camera tracks along their phones and pushes to one. They do not enter the room.", "Kids film from outside the room."),
    c(4, "action", "The interviewer, DJ Vlad-like type, face never shown, body and attire recognizable, walks in from the empty doorway with the can, pours gasoline around the room, and is later shown exiting.", "Interviewer pours gas and must be shown exiting."),
    c(6, "action", "The interviewer walks back out through the doorway and fully out of frame while Fendi remains seated. He is shown exiting. Front take C020 or C021; knees may show.", "Interviewer shown exiting."),
    c(7, "action", "KID1, tall pale blond about 17 in a grey hoodie, steps forward in the street, lights one Molotov and winds up. The other kids keep filming. Only one Molotov is thrown, by KID1.", "Only one Molotov, thrown by KID1. Other kids keep filming."),
    c(8, "action", "KID1 throws the one lit bottle up from the street through the break. It smashes on the floor and starts the fire.", "One Molotov thrown up into the room."),
    c(8, "model_route", fire, "Fire route."),
    c(9, "model_route", fire, "Fire route."),
    c(10, "model_route", fire, "Fire route."),
    c(12, "action", "After ignition the streamer host, DJ Akademiks-like type, face never shown, enters with a blow torch, sprays so the fire erupts and engulfs the room, then exits.", "Host enters after ignition, blowtorches, exits."),
    c(12, "model_route", fire, "Fire route."),
    c(15, "location", [{ entity_id: "UNSPECIFIED", set_id: "UNSPECIFIED", name: "cemetery seen only through the window behind Fendi", notes: windowOnly }], "Cemetery only through the window."),
    c(16, "action", "Through the window behind Fendi, Black men drive up to the cemetery and run over the fence, then stop by a gravesite. Fendi leans forward; knees may show.", "Cemetery story plays in the window, including running over the fence."),
    c(16, "location", [{ entity_id: "UNSPECIFIED", set_id: "UNSPECIFIED", name: "cemetery seen only through the window behind Fendi", notes: windowOnly }], "No standalone graveyard cutaway."),
    c(20, "action", "Through the window, the Black men get out; one takes a shovel; the others stand guard.", "One digs later; others stand guard. Window only."),
    c(23, "action", "Through the window one Black man digs up the graves while the others stand guard.", "Digging and standing guard, window only."),
    c(14, "action", "Remaining kids keep filming from the street below the burning break. This is not a graveyard cutaway.", "No standalone graveyard cutaway."),
    c(19, "action", "Vertical rise with flames on the wall, or kids filming below. Not a graveyard cutaway.", "No standalone graveyard cutaway."),
    c(25, "action", "Kids film from the street under the burning break. Not a graveyard cutaway.", "No standalone graveyard cutaway."),
    c(30, "action", "Quick track across the burning room. Not a graveyard cutaway.", "No standalone graveyard cutaway."),
  ];

  for (const cut of [8, 9, 10, 11, 12, 13, 17, 18, 21, 22, 24, 26, 27, 28, 29, 31, 33, 34]) {
    if (!corrections.some((x) => x.cut_number === cut && x.field === "model_route")) {
      corrections.push(c(cut, "model_route", fire, "Fire route."));
    }
  }

  corrections.push(c(0, "story_intent", "Verse 1 is a moving piece of imagery: kids film from outside, the interviewer primes the room, one Molotov starts the fire, the host accelerates it, and the cemetery disrespect plays in the window behind him.", "Story intent from Fendi 29 Dec, including later corrections.", WHEN_GATE));
  return corrections;
}

export const CMEW_V1_VALIDATION = {
  cuts: 34,
  whiteKids: true,
  oneMolotovByKid1: true,
  kidsOutside: true,
  roomMotion: true,
  interviewerExit: true,
  hostAfterIgnition: true,
  cemeteryWindowOnly: true,
  fireNeverGemini: true,
};
