import { describe, expect, it } from "vitest";
import { COLD_HOUR, CONTINUOUS_LINE_MAX, CONTINUOUS_LOOK, NOBODY_PERFORMS, ONE_TAKE } from "./continuousPrompt.ts";
import {
  GUIDE_FIGURES,
  GUIDE_IS_LAYOUT,
  GUIDE_LABEL,
  GUIDE_METHOD_ID,
  GUIDE_NOT_COPIED,
  GUIDE_PLACE,
  GUIDE_REAL,
  GUIDE_REGISTRY_STATUS,
  GUIDE_VERSION,
  guidePrompt,
} from "./guidePrompt.ts";

const ACTION =
  "Six guards in grey robes run in from the left gate; each one pulls a staff off the rack in his own time, none in step, and turns to face the hall. Hard morning sun from the right, long shadows on the paving";

describe("guidePrompt: a shot generated from a guide clip", () => {
  it("the whole prompt of a shot of the place, to the last word", () => {
    expect(guidePrompt({ seconds: 6, action: ACTION })).toBe(
      "@Video1 is a previs of this shot, rendered from a rough 3D scene. It is the layout, not the picture: follow it for the camera path from the first frame to the last, the framing at every moment of the move, where each figure is and how each one travels, and the timing of all of it. " +
        "One continuous take, 6 seconds: a single unbroken shot — no cuts, no edits, no scene change, no fade, no flash, no second angle, from the first frame to the last. " +
        "Copy nothing of how @Video1 looks: its plain surfaces, flat colours, stand-in figures and flat lighting are placeholders, and none of them is in the result. " +
        "The look of the place is @Image1's: its architecture, materials, colours, weather and light, in every frame. " +
        "What is in the shot, and who each stand-in figure of @Video1 is and what each one does, is this: Six guards in grey robes run in from the left gate; each one pulls a staff off the rack in his own time, none in step, and turns to face the hall. Hard morning sun from the right, long shadows on the paving. " +
        "Every frame is the same kind of picture as @Image1: never a previs, a 3D render or an animatic.",
    );
  });

  it("every optional piece, in its place and order", () => {
    const p = guidePrompt({
      seconds: 8,
      action: ACTION,
      camera: "a slow crane down over the racks",
      endMotion: "the last guard still running out left",
      images: [{ as: "the guards: they are these men" }, { as: "the staff each one carries." }],
      light: "Bright hard morning sun on a mountain terrace. no dusk, no lamps.",
    });
    const order = [
      GUIDE_IS_LAYOUT,
      ONE_TAKE(8),
      GUIDE_NOT_COPIED,
      `${GUIDE_PLACE} @Image2 is the guards: they are these men. @Image3 is the staff each one carries.`,
      `${GUIDE_FIGURES} ${ACTION}.`,
      "The move in words, where the guide leaves a doubt: a slow crane down over the racks.",
      "On the last frames: the last guard still running out left.",
      "The light: Bright hard morning sun on a mountain terrace. no dusk, no lamps.",
      GUIDE_REAL,
    ];
    expect(p).toBe(order.join(" "));
  });

  it("the guide is the only video it names, and it is named as the layout before anything else", () => {
    const p = guidePrompt({ seconds: 6, action: ACTION });
    expect(p.startsWith(`${GUIDE_LABEL} is a previs`)).toBe(true);
    expect(p).not.toMatch(/@Video[2-9]/);
    expect(p).not.toMatch(/@Audio/);
    expect(p.match(/@Video1/g)?.length).toBe(3);
  });

  it("is a generation goal, never edit wording (refused on reference-to-video, 26 Nov 2026)", () => {
    const p = guidePrompt({ seconds: 6, action: ACTION, camera: "a push-in", endMotion: "still pushing" });
    expect(p).not.toMatch(/\bEdit\b/i);
    expect(p).not.toMatch(/frame for frame/i);
  });

  it("appends no light, no framing rule, no look of another video", () => {
    const p = guidePrompt({ seconds: 6, action: ACTION });
    expect(p).not.toContain(COLD_HOUR);
    expect(p).not.toMatch(/dusk|winter|blue hour/i);
    expect(p).not.toContain("The light:");
    expect(p).not.toContain(CONTINUOUS_LOOK);
    expect(p).not.toContain(NOBODY_PERFORMS);
    expect(p).not.toMatch(/waist|feet|shoes|one steady pace|35 mm/i);
  });

  it("the shot's own light is said only when the shot names one", () => {
    expect(guidePrompt({ seconds: 6, action: ACTION, light: "   " })).not.toContain("The light:");
    expect(guidePrompt({ seconds: 6, action: ACTION, light: "Noon sun." })).toContain(" The light: Noon sun. ");
  });

  it("says what is not copied from the guide: surfaces, colours, figures, lighting", () => {
    for (const word of ["plain surfaces", "flat colours", "stand-in figures", "flat lighting", "placeholders"]) expect(GUIDE_NOT_COPIED).toContain(word);
    for (const word of ["camera path", "framing", "where each figure is", "how each one travels", "timing"]) expect(GUIDE_IS_LAYOUT).toContain(word);
    expect(GUIDE_PLACE).toContain("@Image1");
  });

  it("whitespace is folded, a sentence is closed once, and a long line is held to the limit", () => {
    const p = guidePrompt({ seconds: 6, action: "  guards\n run   in! ", camera: "a push-in?", images: [{ as: " the  guards " }] });
    expect(p).toContain(`${GUIDE_FIGURES} guards run in! `);
    expect(p).toContain("a doubt: a push-in? ");
    expect(p).toContain("@Image2 is the guards. ");
    const long = guidePrompt({ seconds: 6, action: "a".repeat(CONTINUOUS_LINE_MAX + 50) });
    expect(long).toContain(`${"a".repeat(CONTINUOUS_LINE_MAX)}.`);
    expect(long).not.toContain("a".repeat(CONTINUOUS_LINE_MAX + 1));
  });

  it("the ids the job records", () => {
    expect(GUIDE_METHOD_ID).toBe("guide-to-seedance");
    expect(GUIDE_VERSION).toBe("guide-v1-2026-12-10");
    expect(GUIDE_REGISTRY_STATUS).toMatch(/^needs-confirmation/);
    expect(GUIDE_LABEL).toBe("@Video1");
  });
});
