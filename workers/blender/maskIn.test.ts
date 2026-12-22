import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as worker from "./maskIn.mjs";
import * as edge from "../../supabase/functions/_shared/maskIn.ts";

type Rec = Record<string, unknown>;
const TAKE = "00000000-0000-4000-8000-0000000000c1";
const MATTE = "00000000-0000-4000-8000-0000000000c2";
const card = (over: Rec = {}): Rec => ({ name: "him", kind: "take_card", at: [0, 0, 0], heading: 180, height: 1.2, take_asset_id: TAKE, matte_asset_id: MATTE, start_frame: 1, count: 131, ...over });
const stand = (over: Rec = {}): Rec => ({ name: "guard", kind: "stand_in", at: [2, 1, 0], heading: 30, pose: "standing", height: 1.8, ...over });
const plate = (over: Rec = {}) => ({ frames: 144, fps: 24, width: 720, height: 1280, ...over });
const pair = (over: Rec = {}) => worker.plateConform({ plate: plate(), frames: 131, width: 1080, height: 1920, ...over });

describe("a mask-in's rules are one text in the worker and the edge function", () => {
  it("is one text in both places, after the edge copy's two header lines", () => {
    const mjs = readFileSync("workers/blender/maskIn.mjs", "utf8");
    const ts = readFileSync("supabase/functions/_shared/maskIn.ts", "utf8");
    const lines = ts.split("\n");
    expect(lines[0]).toBe("// Same rules as workers/blender/maskIn.mjs. maskIn.test.ts holds the two together.");
    expect(lines[1]).toBe("// @ts-nocheck");
    expect(lines.slice(2).join("\n")).toBe(mjs);
    expect(edge.MASK_IN_FINISH).toEqual(worker.MASK_IN_FINISH);
    expect(edge.plateConform({ plate: plate(), frames: 131, width: 720, height: 1280 })).toEqual(worker.plateConform({ plate: plate(), frames: 131, width: 720, height: 1280 }));
  });

  it("never calls it 3D and imports nothing", () => {
    const mjs = readFileSync("workers/blender/maskIn.mjs", "utf8");
    expect(mjs).not.toMatch(/^import /m);
    expect(mjs.replace(/nothing here calls it 3D/g, "")).not.toMatch(/\b3D\b/);
  });
});

describe("the outline finish's numbers", () => {
  it("are the chain's own by default: edge colour 3, edge tween 6, wrap 0.15, one grain 1.7", () => {
    // docs/videos/meditate/build/01_THE_CHAIN.md step 11
    // the two matte numbers rest at 0 and 1: the matte is used as it came unless a render asks otherwise
    // the plate's three gains rest at 1 and the shadow at 0: the plate is laid as it was decoded unless a render asks otherwise
    // the sky's amount rests at 0, where its three colour numbers say nothing: the plate's sky is left as it is unless a render asks otherwise
    expect(worker.MASK_IN_FINISH).toEqual({ edge_colour: 3, edge_tween: 6, wrap: 0.15, grain: 1.7, grain_size: 0.9, vignette: 0, matte_floor: 0, matte_ceiling: 1, scene_gain_r: 1, scene_gain_g: 1, scene_gain_b: 1, shadow: 0, shadow_soft: 4, sky_r: 0, sky_g: 0, sky_b: 0, sky_amount: 0, sky_reach: 26, contact: 0, shadow_base: 0 });
    // his shadow is carried up to his base only when a render asks: it rests at 0
    expect(worker.maskInShadowBaseOn(worker.MASK_IN_FINISH)).toBe(false);
    // the contact shadow rests at 0: nothing is laid under him unless a render asks
    expect(worker.maskInContactOn(worker.MASK_IN_FINISH)).toBe(false);
    expect(worker.maskInSkyOn(worker.MASK_IN_FINISH)).toBe(false);
    expect(worker.maskInGainOn(worker.MASK_IN_FINISH)).toBe(false);
    expect(worker.maskInShadowOn(worker.MASK_IN_FINISH)).toBe(false);
    expect(worker.maskInMatteFirmed(worker.MASK_IN_FINISH)).toBe(false);
    const got = worker.validateMaskInOptions(undefined);
    expect(got).toEqual({ ok: true, errors: [], options: { frame_map: null, finish: { ...worker.MASK_IN_FINISH } } });
    expect(worker.validateMaskInOptions(null).ok).toBe(true);
    expect(worker.validateMaskInOptions({}).options).toEqual(got.options);
  });

  it("has no choke of the matte to ask for, and the wrap stops at 0.15", () => {
    expect(Object.keys(worker.MASK_IN_BOUNDS)).toEqual(["edge_colour", "edge_tween", "wrap", "grain", "grain_size", "vignette", "matte_floor", "matte_ceiling", "scene_gain_r", "scene_gain_g", "scene_gain_b", "shadow", "shadow_soft", "sky_r", "sky_g", "sky_b", "sky_amount", "sky_reach", "contact", "shadow_base"]);
    expect(worker.validateMaskInOptions({ finish: { edge_choke: 0.15 } }).errors[0]).toContain("options.finish.edge_choke is not a number of the outline finish");
    expect(worker.validateMaskInOptions({ finish: { wrap: 0.5 } }).errors).toEqual(["options.finish.wrap must be between 0 and 0.15"]);
  });

  it("firms the soft edge of his matte only when a render asks, inside bounds that keep the two numbers apart", () => {
    expect(worker.MASK_IN_BOUNDS.matte_floor).toEqual([0, 0.4]);
    expect(worker.MASK_IN_BOUNDS.matte_ceiling).toEqual([0.5, 1]);
    const asked = worker.validateMaskInOptions({ finish: { matte_floor: 0.15, matte_ceiling: 0.6 } });
    expect(asked.ok).toBe(true);
    expect(asked.options.finish).toEqual({ ...worker.MASK_IN_FINISH, matte_floor: 0.15, matte_ceiling: 0.6 });
    expect(worker.maskInMatteFirmed(asked.options.finish)).toBe(true);
    expect(worker.maskInMatteFirmed({ matte_floor: 0, matte_ceiling: 0.9 })).toBe(true);
    expect(worker.maskInMatteFirmed({ matte_floor: 0.1, matte_ceiling: 1 })).toBe(true);
    expect(worker.maskInMatteFirmed({})).toBe(false);
    expect(worker.validateMaskInOptions({ finish: { matte_floor: 0.41 } }).errors).toEqual(["options.finish.matte_floor must be between 0 and 0.4"]);
    expect(worker.validateMaskInOptions({ finish: { matte_ceiling: 0.49 } }).errors).toEqual(["options.finish.matte_ceiling must be between 0.5 and 1"]);
    expect(worker.validateMaskInOptions({ finish: { matte_floor: "0.2" } }).errors).toEqual(["options.finish.matte_floor must be a number"]);
    // the least the two can stand apart is the gap the bounds leave, and it is allowed
    expect(worker.validateMaskInOptions({ finish: { matte_floor: 0.4, matte_ceiling: 0.5 } }).ok).toBe(true);
    expect(worker.MASK_IN_BOUNDS.matte_ceiling[0] - worker.MASK_IN_BOUNDS.matte_floor[1]).toBeCloseTo(worker.MASK_IN_MATTE_SPAN_MIN, 9);
  });

  it("says in words what firming is: the whole outline, every frame, never a touch-up, and which way his outline moves", () => {
    expect(worker.maskInMatteWords(worker.MASK_IN_FINISH)).toEqual({ firmed: false, floor: 0, ceiling: 1, used: worker.MASK_IN_MATTE_AS_IT_CAME, line: "his matte is used as it came" });
    expect(worker.maskInMatteWords({})).toMatchObject({ firmed: false });
    const out = worker.maskInMatteWords({ matte_floor: 0.15, matte_ceiling: 0.6 });
    expect(out).toMatchObject({ firmed: true, floor: 0.15, ceiling: 0.6, numbers: "matte floor 0.15, ceiling 0.6", edge_line_at: 0.375, edge_moves: "outward" });
    expect(out.used).toMatch(/^FIRMED, not as it came/);
    expect(out.used).toMatch(/on his whole outline/);
    expect(out.line).toMatch(/a test until the owner judges it/);
    expect(out.floor_cuts).toMatch(/what a choke does to that part/);
    expect(worker.maskInMatteWords({ matte_floor: 0.3, matte_ceiling: 0.9 })).toMatchObject({ edge_line_at: 0.6, edge_moves: "inward" });
    expect(worker.maskInMatteWords({ matte_floor: 0.3, matte_ceiling: 0.9 }).edge_moves_words).toMatch(/what a choke does/);
    expect(worker.maskInMatteWords({ matte_floor: 0.2, matte_ceiling: 0.8 })).toMatchObject({ edge_line_at: 0.5, edge_moves: "nowhere" });
    expect(worker.maskInMatteWords({ matte_floor: 0, matte_ceiling: 0.7 }).floor_cuts).toMatch(/^the floor is 0/);
    // nothing in these words speaks of him being made again
    expect(JSON.stringify(out)).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat/i);
  });

  it("holds the Python to the same two bounds and the same least gap", () => {
    const comp = readFileSync("workers/blender/mask_in_comp.py", "utf8");
    expect(comp).toMatch(/"matte_floor": \(0\.0, 0\.4\),/);
    expect(comp).toMatch(/"matte_ceiling": \(0\.5, 1\.0\),/);
    expect(Number((comp.match(/^MATTE_SPAN_MIN = ([0-9.]+)/m) ?? [])[1])).toBe(worker.MASK_IN_MATTE_SPAN_MIN);
    expect(Number((comp.match(/^LARGER_THAN_TAKE = ([0-9.]+)/m) ?? [])[1])).toBe(worker.MASK_IN_LARGER_THAN_TAKE);
    expect(comp).toContain(`MATTE_AS_IT_CAME = "${worker.MASK_IN_MATTE_AS_IT_CAME}"`);
  });

  it("can each be set per render, and 0 switches a step off", () => {
    const got = worker.validateMaskInOptions({ finish: { edge_colour: 0, wrap: 0, grain: 0, vignette: 0.1 }, frame_map: "index", note: "draft 2" });
    expect(got.ok).toBe(true);
    expect(got.options).toEqual({ frame_map: "index", finish: { ...worker.MASK_IN_FINISH, edge_colour: 0, wrap: 0, grain: 0, vignette: 0.1 }, note: "draft 2" });
  });

  it("brings the plate to his white only when a render asks, in the crane's own bounds, and says the chain's numbers were read off another plate", () => {
    for (const key of ["scene_gain_r", "scene_gain_g", "scene_gain_b"]) expect(worker.MASK_IN_BOUNDS[key]).toEqual([0.2, 2]);
    const asked = worker.validateMaskInOptions({ finish: { scene_gain_r: 0.701, scene_gain_g: 0.724, scene_gain_b: 0.679 } });
    expect(asked.ok).toBe(true);
    expect(worker.maskInGainOn(asked.options.finish)).toBe(true);
    expect(worker.maskInGainOn({ scene_gain_b: 0.9 })).toBe(true);
    expect(worker.maskInGainOn({})).toBe(false);
    expect(worker.maskInGainOf({ scene_gain_g: 0.5 })).toEqual([1, 0.5, 1]);
    expect(worker.validateMaskInOptions({ finish: { scene_gain_r: 0.1 } }).errors).toEqual(["options.finish.scene_gain_r must be between 0.2 and 2"]);
    expect(worker.validateMaskInOptions({ finish: { scene_gain_g: 2.5 } }).errors).toEqual(["options.finish.scene_gain_g must be between 0.2 and 2"]);
    expect(worker.maskInGainWords({}).line).toBe("the plate is laid as it was decoded: no gain");
    const words = worker.maskInGainWords(asked.options.finish);
    expect(words).toMatchObject({ applied: true, rgb: [0.701, 0.724, 0.679], numbers: "red 0.701, green 0.724, blue 0.679" });
    expect(words.chain).toMatch(/read off the Blender terrace plate, not off this plate: no number is a rule, and the step is off unless a render asks for it/);
    expect(words.line).toBe("the plate was brought to his white (red 0.701, green 0.724, blue 0.679, in linear light)");
    // said exactly: the plate changes, his core does not, his soft edge mixes him with the plate as finished
    expect(words.what).toMatch(/It changes the plate\. Nothing is done to his take's pixels inside the core of his matte \(the proof\); at his soft edge and in the wrap band the picture is a mix of him and the plate as finished, as it always is\.$/);
    // with no shadow asked the gain is not said to come before one
    expect(words.what).not.toMatch(/his shadow/);
    expect(worker.maskInGainWords({ ...asked.options.finish, shadow: 0.5 }).what).toMatch(/before his shadow and before he was laid over it/);
    expect(JSON.stringify([words, worker.maskInShadowWords({ shadow: 0.5 }), worker.maskInHisPixels({ finish: { settings: { scene_gain_r: 0.8, shadow: 0.5 } } })])).not.toMatch(/not touched/);
    expect(worker.maskInHisPixels({ finish: { settings: { scene_gain_r: 0.8 } } }).plate).toMatch(/\. It changes the plate\. Nothing is done to his take's pixels inside the core of his matte/);
    expect(worker.MASK_IN_CHAIN_SCENE_GAIN).toEqual([0.701, 0.724, 0.679]);
  });

  it("lays his shadow on the plate only when a render asks, and says what casts it and what it is not", () => {
    expect(worker.MASK_IN_BOUNDS.shadow).toEqual([0, 0.9]);
    expect(worker.MASK_IN_BOUNDS.shadow_soft).toEqual([0, 12]);
    const asked = worker.validateMaskInOptions({ finish: { shadow: 0.72 } });
    expect(asked.ok).toBe(true);
    expect(asked.options.finish).toMatchObject({ shadow: 0.72, shadow_soft: 4 });
    expect(worker.maskInShadowOn(asked.options.finish)).toBe(true);
    expect(worker.maskInShadowOn({ shadow_soft: 8 })).toBe(false);
    expect(worker.validateMaskInOptions({ finish: { shadow: 0.95 } }).errors).toEqual(["options.finish.shadow must be between 0 and 0.9"]);
    expect(worker.validateMaskInOptions({ finish: { shadow_soft: 13 } }).errors).toEqual(["options.finish.shadow_soft must be between 0 and 12"]);
    expect(worker.maskInShadowWords({}).line).toBe("no shadow of him is laid on the plate");
    const words = worker.maskInShadowWords(asked.options.finish);
    expect(words).toMatchObject({ applied: true, strength: 0.72, soft: 4, numbers: "shadow 0.72, the sun 4 degrees wide" });
    expect(words.what).toMatch(/the plate keeps 0\.28 of its light/);
    expect(worker.MASK_IN_SHADOW_CASTER).toBe("his front outline turned to face the sun: an approximation of his shape from the sun's side, not his true side outline");
    expect(worker.MASK_IN_SHADOW_LIMITS).toHaveLength(6);
    expect(worker.MASK_IN_SHADOW_LIMITS[0]).toBe("it falls on one flat ground plane at the height of his contact, seen through the guide's camera. It does not climb a wall, a step or anything else, and it does not know what the plate drew on its floor. The plate followed the guide's camera only approximately, so it can sit slightly off the plate's floor.");
    expect(worker.MASK_IN_SHADOW_LIMITS[1]).toMatch(/turned at most 90 degrees so that his left stays his left/);
    expect(worker.MASK_IN_SHADOW_LIMITS[2]).toMatch(/can disagree with the set plan's sun, so his shadow can point another way than the plate's own shadows: look at it/);
    expect(worker.MASK_IN_SHADOW_LIMITS[3]).toMatch(/^the guide's set and its stand-in people are not in this pass: nothing of them receives his shadow or casts one\. So under a roof or inside a hall.*leave the shadow off for a shot there\.$/);
    expect(worker.MASK_IN_SHADOW_LIMITS[4]).toMatch(/he takes no light from it/);
    expect(worker.MASK_IN_SHADOW_LIMITS[5]).toMatch(/a test until the owner judges it/);
    // the same six sentences in the shadow pass and the composite, and the same words of what the plate numbers do to him
    const python = (file: string, name: string) => {
      const text = readFileSync(`workers/blender/${file}`, "utf8");
      const at = text.indexOf(`\n${name} = [`);
      return text.slice(at, text.indexOf("\n]", at));
    };
    for (const file of ["mask_in_shadow.py", "mask_in_comp.py"]) {
      const block = python(file, file === "mask_in_shadow.py" ? "LIMITS" : "SHADOW_LIMITS");
      for (const limit of worker.MASK_IN_SHADOW_LIMITS.filter((_l, i) => i !== 1)) expect(block).toContain(JSON.stringify(limit));
      expect(block).toContain('", turned at most 90 degrees so that his left stays his left."');
    }
    expect(readFileSync("workers/blender/mask_in_comp.py", "utf8").replace(/"\s*\n\s*"/g, "")).toContain(worker.MASK_IN_PLATE_EDGE);
    expect(JSON.stringify([words, worker.maskInGainWords({ scene_gain_r: 0.8 }), worker.MASK_IN_SHADOW_LIMITS])).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|regenerat|approved|verified|3D/i);
  });

  it("brings the plate's sky to a colour only when a render asks: a colour is all three numbers or none, and a colour alone is the whole shift", () => {
    for (const key of ["sky_r", "sky_g", "sky_b", "sky_amount"]) expect(worker.MASK_IN_BOUNDS[key]).toEqual([0, 1]);
    expect(worker.MASK_IN_BOUNDS.sky_reach).toEqual([8, 60]);
    const haze = { sky_r: 0.748, sky_g: 0.782, sky_b: 0.821 };
    // a colour alone: the amount is 1 and the reach its resting 26
    const asked = worker.validateMaskInOptions({ finish: haze });
    expect(asked.ok).toBe(true);
    expect(asked.options.finish).toEqual({ ...worker.MASK_IN_FINISH, ...haze, sky_amount: 1, sky_reach: 26 });
    expect(worker.maskInSkyOn(asked.options.finish)).toBe(true);
    expect(worker.maskInSkyOf(asked.options.finish)).toEqual([0.748, 0.782, 0.821]);
    // an amount and a reach given are kept; a colour written down at amount 0 is off
    expect(worker.validateMaskInOptions({ finish: { ...haze, sky_amount: 0.5, sky_reach: 40 } }).options.finish).toMatchObject({ sky_amount: 0.5, sky_reach: 40 });
    const written = worker.validateMaskInOptions({ finish: { ...haze, sky_amount: 0 } });
    expect(written.ok).toBe(true);
    expect(worker.maskInSkyOn(written.options.finish)).toBe(false);
    // black is a colour like any other
    expect(worker.validateMaskInOptions({ finish: { sky_r: 0, sky_g: 0, sky_b: 0 } }).options.finish.sky_amount).toBe(1);
    // a filled-in finish reads the same when it is checked again: the resting one stays off, an asked one stays as asked
    expect(worker.validateMaskInOptions({ finish: { ...worker.MASK_IN_FINISH } }).options.finish).toEqual({ ...worker.MASK_IN_FINISH });
    expect(worker.validateMaskInOptions({ finish: asked.options.finish }).options.finish).toEqual(asked.options.finish);
    expect(worker.validateMaskInOptions({ finish: written.options.finish }).options.finish).toEqual(written.options.finish);
    // one or two of the three, an amount with no colour, and numbers out of bounds are refused in words
    expect(worker.validateMaskInOptions({ finish: { sky_r: 0.7 } }).errors).toEqual(["options.finish.sky_r, sky_g and sky_b are one colour (the colour the plate's sky is brought to): give all three, or none"]);
    expect(worker.validateMaskInOptions({ finish: { sky_r: 0.7, sky_b: 0.8 } }).ok).toBe(false);
    expect(worker.validateMaskInOptions({ finish: { sky_amount: 0.5 } }).errors).toEqual(["options.finish.sky_amount is given and no sky colour is: give sky_r, sky_g and sky_b (each 0 to 1) with it, or leave it out"]);
    expect(worker.validateMaskInOptions({ finish: { sky_amount: 0 } }).ok).toBe(true);
    expect(worker.validateMaskInOptions({ finish: { sky_reach: 30 } }).options.finish).toMatchObject({ sky_reach: 30, sky_amount: 0 });
    expect(worker.validateMaskInOptions({ finish: { ...haze, sky_g: 1.1 } }).errors).toEqual(["options.finish.sky_g must be between 0 and 1"]);
    expect(worker.validateMaskInOptions({ finish: { ...haze, sky_amount: 1.5 } }).errors).toEqual(["options.finish.sky_amount must be between 0 and 1"]);
    expect(worker.validateMaskInOptions({ finish: { ...haze, sky_reach: 7 } }).errors).toEqual(["options.finish.sky_reach must be between 8 and 60"]);
    expect(worker.validateMaskInOptions({ finish: { ...haze, sky_reach: 61 } }).errors).toEqual(["options.finish.sky_reach must be between 8 and 60"]);
    expect(worker.validateMaskInOptions({ finish: { ...haze, sky_b: "0.8" } }).errors).toEqual(["options.finish.sky_b must be a number"]);
  });

  it("says in words what the sky shift is and is not: a colour shift on the plate, found by colour, no clouds drawn", () => {
    expect(worker.maskInSkyWords(worker.MASK_IN_FINISH)).toEqual({ asked: false, line: "the plate's sky is left as it is" });
    expect(worker.maskInSkyWords({})).toMatchObject({ asked: false });
    const words = worker.maskInSkyWords({ sky_r: 0.748, sky_g: 0.782, sky_b: 0.821, sky_amount: 1, sky_reach: 26 });
    expect(words).toMatchObject({ asked: true, rgb: [0.748, 0.782, 0.821], amount: 1, reach: 26, colour: "red 0.748, green 0.782, blue 0.821", numbers: "red 0.748, green 0.782, blue 0.821; amount 1, reach 26" });
    expect(words.line).toBe("the plate's sky was brought toward the colour asked (red 0.748, green 0.782, blue 0.821; amount 1, reach 26), a colour shift on the plate and a test until the owner judges it");
    expect(words.order).toBe("the plate's sky brought toward red 0.748, green 0.782, blue 0.821 (amount 1, reach 26), a colour key on the plate");
    expect(words.what).toMatch(/keyed pixels moved by key x amount x \(target - measured sky colour\), before anything else was done to the plate and before he was laid over it\. It changes the plate\. Nothing is done to his take's pixels inside the core of his matte \(the proof\)/);
    expect(worker.MASK_IN_SKY_LIMITS).toHaveLength(7);
    expect(worker.MASK_IN_SKY_LIMITS[0]).toBe("it shifts colour. It does not draw clouds, and it does not change the shape of the sky or of anything in it.");
    expect(worker.MASK_IN_SKY_LIMITS[1]).toMatch(/anything else in the plate whose colour is within the reach of the sky's own \(water, a reflection, pale blue cloth or paint\) is shifted with it/);
    // a pale or grey sky takes in neutral things, and a sky with its own gradient can show a band: both are said
    expect(worker.MASK_IN_SKY_LIMITS[1]).toMatch(/With a pale or grey sky, pale stone, white cloth and cloud are within the reach and move with it\. Look at the stills\.$/);
    expect(worker.MASK_IN_SKY_LIMITS[2]).toBe("parts of the sky further than the reach from its middle colour are not moved: a sky that grades from a deep colour to a pale horizon is shifted near its middle colour and left as it is beyond the reach. Where the sky grades out of the reach a band can show, and with a large shift its tones can reverse there. Look at the sky from top to horizon.");
    expect(worker.MASK_IN_SKY_LIMITS[3]).toMatch(/leave this off for a shot with no sky\.$/);
    expect(worker.MASK_IN_SKY_LIMITS[6]).toMatch(/a test until the owner judges it/);
    // what it does to his pixels, said from a report: only when asked, and then whether the plate had a sky to read
    const settings = { sky_r: 0.748, sky_g: 0.782, sky_b: 0.821, sky_amount: 1, sky_reach: 26 };
    expect(worker.maskInHisPixels({ finish: { settings: {} } }).plate).toBe("the plate is laid as it was decoded: no gain; no shadow of him is laid on the plate");
    expect(worker.maskInHisPixels({ finish: { settings }, sky: { asked: true, applied: true } }).plate).toBe(`${words.line}; the plate is laid as it was decoded: no gain; no shadow of him is laid on the plate. ${worker.MASK_IN_PLATE_EDGE}`);
    expect(worker.maskInHisPixels({ finish: { settings }, sky: { asked: true, applied: false } }).plate).toBe("a sky colour was asked for and the plate has no sky to read: its sky is left as it is; the plate is laid as it was decoded: no gain; no shadow of him is laid on the plate");
    expect(JSON.stringify([words, worker.MASK_IN_SKY_LIMITS])).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|regenerat|approved|verified|3D|not touched|Reinhard/i);
  });

  it("warns of a band when the shift is large beside the key's falloff, and of a pale sky when its colour is nearer grey than the reach", () => {
    // a deep blue sky brought to a pale haze at reach 26: the shift is 32.5 in the key's own distance, the falloff 15.6 wide
    const blue = { applied: true, measured_lab: [49.72, 0.45, -34.75], shift_lab: [30.29, -1.48, 28.77], reach: 26 };
    const band = worker.maskInSkyBand(blue.shift_lab, blue.reach);
    expect(band.far).toBeCloseTo(Math.sqrt(1.48 ** 2 + 28.77 ** 2 + 0.25 * 30.29 ** 2), 10);
    expect(band.width).toBeCloseTo(15.6, 10);
    expect(band.ratio).toBeCloseTo((1.5 * band.far) / 15.6, 10);
    expect(worker.maskInSkyCautions(blue)).toEqual([
      "The sky's shift is large beside the key's falloff: the keyed colour moves 32.5 (in the key's own colour distance, the amount included) while the key falls from whole to nothing over 15.6, 3.1 times the most that keeps the sky's tones in order. Where the sky grades out of the reach, toward a horizon or a cloud, its tones can reverse and a band can show: look at the sky from top to horizon. A smaller sky_amount makes it gentler; so does a wider sky_reach, which takes in more of the plate.",
    ]);
    // the same sky moved a little: no band is warned of. The line is 1.5 x far / (0.6 x reach) over 1, not at it
    expect(worker.maskInSkyCautions({ ...blue, shift_lab: [4, -1, 6] })).toEqual([]);
    expect(worker.maskInSkyBand([0, 0, 10.4], 26).ratio).toBeCloseTo(1, 12);
    expect(worker.maskInSkyCautions({ ...blue, shift_lab: [0, 0, 10.3] })).toEqual([]);
    expect(worker.maskInSkyCautions({ ...blue, shift_lab: [0, 0, 10.5] })).toHaveLength(1);
    // a difference in lightness counts a quarter, as it does in the key: 20.8 of lightness alone is the line
    expect(worker.maskInSkyBand([20.8, 0, 0], 26).ratio).toBeCloseTo(1, 12);
    // a wider reach or a smaller amount (a smaller shift) is gentler
    expect(worker.maskInSkyBand(blue.shift_lab, 60).ratio).toBeLessThan(worker.maskInSkyBand(blue.shift_lab, 26).ratio);
    // a pale haze sky: its colour is 6.1 from grey, well inside a reach of 26
    const haze = { applied: true, measured_lab: [80, -1, -6], shift_lab: [-2, 0.5, -3], reach: 26 };
    expect(worker.maskInSkyChroma(haze.measured_lab)).toBeCloseTo(Math.sqrt(37), 12);
    expect(worker.maskInSkyCautions(haze)).toEqual(["The plate's sky is pale (its colour is 6.1 from grey, and the reach is 26): stone, white cloth and cloud of about its lightness are within the reach and were shifted with it. Look at the stills."]);
    // the line is the reach itself: a sky as far from grey as the reach is not called pale
    expect(worker.maskInSkyCautions({ ...haze, measured_lab: [80, 0, -26] })).toEqual([]);
    expect(worker.maskInSkyCautions({ ...haze, measured_lab: [80, 0, -25.9] })).toHaveLength(1);
    expect(worker.maskInSkyCautions({ ...haze, reach: 8, shift_lab: [-1, 0, -1], measured_lab: [80, -1, -8.5] })).toEqual([]);
    // both at once, the band first; and nothing for a report that says no sky was shifted
    expect(worker.maskInSkyCautions({ ...haze, shift_lab: [-30, 3, -30] }).map((l: string) => l.slice(0, 22))).toEqual(["The sky's shift is lar", "The plate's sky is pal"]);
    expect(worker.maskInSkyCautions({ ...blue, applied: false })).toEqual([]);
    expect(worker.maskInSkyCautions(null)).toEqual([]);
    // the verdict says them after the sky's own line, as things to know
    const lines = worker.maskInVerdict({ frames: 6, finish: { settings: { ...worker.MASK_IN_FINISH } }, sky: { asked: true, applied: true, target_rgb: [0.748, 0.782, 0.821], amount: 1, reach: 26, measured_lab: [80, -1, -6], target_lab: [50, 2, -36], shift_lab: [-30, 3, -30], smooth_share: 0.9, sampled_plate_frames: [1, 3, 6], touched: { share_at: { first: 0.4, middle: 0.4, last: 0.4 }, share_least: 0.4, share_most: 0.4 } } }).lines as string[];
    const at = lines.findIndex((l) => l.startsWith("The plate's sky was brought toward the colour asked"));
    expect(at).toBeGreaterThanOrEqual(0);
    expect(lines[at + 1]).toMatch(/^The sky's shift is large beside the key's falloff/);
    expect(lines[at + 2]).toMatch(/^The plate's sky is pale \(its colour is 6\.1 from grey, and the reach is 26\)/);
    // the Python words them the same, less the capital
    const comp = readFileSync("workers/blender/mask_in_comp.py", "utf8");
    expect(comp).toContain("(in the key's own colour distance, the amount included) while the key falls from whole to nothing over {width:.1f}, ");
    expect(comp).toContain("times the most that keeps the sky's tones in order. Where the sky grades out of the reach, toward a horizon or a cloud, its tones can reverse and a band can show: look at the sky from top to horizon. ");
    expect(comp).toContain('"A smaller sky_amount makes it gentler; so does a wider sky_reach, which takes in more of the plate."');
    expect(comp).toContain("stone, white cloth and cloud of about its lightness are within the reach and were shifted with it. Look at the stills.");
    expect(comp).toContain("far = math.sqrt(shift_lab[1] * shift_lab[1] + shift_lab[2] * shift_lab[2] + SKY_LIGHTNESS * (shift_lab[0] * shift_lab[0]))");
    expect(comp).toContain("return far, width, SKY_STEEPEST * far / width");
    expect(comp).toContain("if ratio > 1.0:");
    expect(comp).toContain('if chroma < sky_said["reach"]:');
  });

  it("holds the Python to the same sky numbers and the same seven sentences, and works the target out the way the Python does", () => {
    const comp = readFileSync("workers/blender/mask_in_comp.py", "utf8");
    const py = (name: string) => Number((comp.match(new RegExp(`^${name} = ([0-9.]+)`, "m")) ?? [])[1]);
    expect([py("SKY_TOP"), py("SKY_LEAST"), py("SKY_INNER"), py("SKY_LIGHTNESS"), py("SKY_BLUR"), py("SKY_TOUCHED"), py("SKY_FRAMES"), py("SKY_STEEPEST")]).toEqual([worker.MASK_IN_SKY.top, worker.MASK_IN_SKY.least, worker.MASK_IN_SKY.inner, worker.MASK_IN_SKY.lightness, worker.MASK_IN_SKY.blur, worker.MASK_IN_SKY.touched, worker.MASK_IN_SKY.frames, worker.MASK_IN_SKY.steepest]);
    for (const key of ["sky_r", "sky_g", "sky_b", "sky_amount"]) expect(comp).toContain(`"${key}": (0.0, 1.0),`);
    expect(comp).toContain('"sky_reach": (8.0, 60.0),');
    const at = comp.indexOf("\nSKY_LIMITS = [");
    const block = comp.slice(at, comp.indexOf("\n]", at));
    for (const limit of worker.MASK_IN_SKY_LIMITS) expect(block).toContain(JSON.stringify(limit));
    // the frames the sky is read on: five spread evenly, the first, the middle and the last among them
    expect(worker.maskInSkyFrames(1)).toEqual([1]);
    expect(worker.maskInSkyFrames(2)).toEqual([1, 2]);
    expect(worker.maskInSkyFrames(6)).toEqual([1, 2, 3, 4, 6]);
    expect(worker.maskInSkyFrames(144)).toEqual([1, 36, 72, 108, 144]);
    expect(worker.maskInSkyFrames(144)).toContain(worker.maskInStills(144)[1].frame);
    // CIE Lab of a few colours, to the numbers the Python's own conversion gave on this machine
    const lab = (rgb: number[]) => worker.maskInLabOf(rgb).map((v: number) => Number(v.toFixed(2)) + 0);
    expect(lab([1, 1, 1])).toEqual([100, 0, 0]);
    expect(lab([0, 0, 0])).toEqual([0, 0, 0]);
    expect(lab([0.5, 0.5, 0.5])).toEqual([53.39, 0, 0]);
    expect(lab([1, 0, 0])).toEqual([53.24, 80.09, 67.2]);
    const haze = worker.maskInLabOf([0.748, 0.782, 0.821]);
    expect(Math.abs(haze[0] - 80.01)).toBeLessThan(0.02);
    expect(Math.abs(haze[1] + 1.03)).toBeLessThan(0.02);
    expect(Math.abs(haze[2] + 5.98)).toBeLessThan(0.02);
    expect(worker.maskInLabWords([49.72, 0.45, -34.75])).toBe("lightness 49.72 of 100, green-to-red +0.45, blue-to-yellow -34.75");
  });

  it("refuses what is not a plain number in bounds, an unknown option, and options that are not a small record", () => {
    for (const [raw, words] of [
      [{ finish: { grain: "1.7" } }, "options.finish.grain must be a number"],
      [{ finish: { grain: Number.NaN } }, "options.finish.grain must be a number"],
      [{ finish: { grain: 9 } }, "options.finish.grain must be between 0 and 8"],
      [{ finish: { grain_size: 0 } }, "options.finish.grain_size must be between 0.3 and 3"],
      [{ finish: [1] }, "options.finish must be a record of numbers"],
      [{ frame_map: "blend" }, "options.frame_map must be one of index, nearest, or left out"],
      [{ retime: true }, "options.retime is not an option of a mask-in"],
      [{ note: 7 }, "options.note must be text"],
      [[1], "The options must be a record."],
      ["x", "The options must be a record."],
      [{ note: "n".repeat(17000) }, "The options are"],
    ] as [unknown, string][]) {
      const got = worker.validateMaskInOptions(raw);
      expect(got.ok, words).toBe(false);
      expect(got.errors.join(" | ")).toContain(words);
    }
  });
});

describe("the contact shadow, the relight and the match to the scene: each only when a render asks", () => {
  const NORMAL = "00000000-0000-4000-8000-00000000000a";
  const BASE = "00000000-0000-4000-8000-00000000000b";
  const RELIGHT: Rec = { normal_asset_id: NORMAL, base_colour_asset_id: BASE, crop_x: 40, crop_y: 30, take_focal_px: 320 };
  // the scene's sky as it should read in a finished frame: about lightness 74.2, -2.9, -6.3 (the approved shot's)
  const FINISHED_SKY = [0.67, 0.724, 0.76];
  const LIGHT: Rec = { ratio: 5, sky_rgb: FINISHED_SKY, scene_gain_r: 0.7, scene_gain_g: 0.72, scene_gain_b: 0.68, shadow: 0.5, contact: 0.4, note: "c16" };
  const comp = readFileSync("workers/blender/mask_in_comp.py", "utf8");
  const py = (name: string) => Number((comp.match(new RegExp(`^${name} = ([0-9.]+)`, "m")) ?? [])[1]);

  it("lays a contact shadow under him only when a render asks, from 0 to 1, and says it is on the plate and a test", () => {
    expect(worker.MASK_IN_BOUNDS.contact).toEqual([0, 1]);
    expect(worker.validateMaskInOptions({ finish: { contact: 1.5 } }).errors).toEqual(["options.finish.contact must be between 0 and 1"]);
    const asked = worker.validateMaskInOptions({ finish: { contact: 0.5 } });
    expect(asked.ok).toBe(true);
    expect(worker.maskInContactOn(asked.options.finish)).toBe(true);
    const words = worker.maskInContactWords(asked.options.finish);
    expect(words.what).toMatch(/^a contact shadow was laid on the plate under him \(contact 0\.5\): a soft dark band directly under the lower outline of his matte/);
    expect(words.what).toContain("It changes the plate. Nothing is done to his take's pixels inside the core of his matte (the proof)");
    expect(words.line).toBe("a contact shadow was laid on the plate under his lower outline (contact 0.5), a test until the owner judges it");
    // the same three numbers and the same sentences in the Python that lays it
    expect([py("CONTACT_LOW"), py("CONTACT_REACH"), py("CONTACT_LEAST")]).toEqual([worker.MASK_IN_CONTACT.low, worker.MASK_IN_CONTACT.reach, worker.MASK_IN_CONTACT.least]);
    expect(comp).toContain('"contact": (0.0, 1.0),');
    const at = comp.indexOf("\nCONTACT_LIMITS = [");
    const block = comp.slice(at, comp.indexOf("\n]", at));
    for (const limit of worker.MASK_IN_CONTACT_LIMITS) expect(block).toContain(JSON.stringify(limit));
    expect(JSON.stringify([words, worker.MASK_IN_CONTACT_LIMITS])).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat/i);
  });

  it("carries his shadow up to his base only when a render asks, from 0 to 0.25, only with a shadow, and says it is on his shadow's factor and a test", () => {
    expect(worker.MASK_IN_BOUNDS.shadow_base).toEqual([0, 0.25]);
    expect(worker.validateMaskInOptions({ finish: { shadow: 0.5, shadow_base: 0.3 } }).errors).toEqual(["options.finish.shadow_base must be between 0 and 0.25"]);
    expect(worker.validateMaskInOptions({ finish: { shadow_base: "0.1" } }).ok).toBe(false);
    const asked = worker.validateMaskInOptions({ finish: { shadow: 0.72, shadow_base: 0.1 } });
    expect(asked.ok).toBe(true);
    expect(worker.maskInShadowBaseOn(asked.options.finish)).toBe(true);
    const words = worker.maskInShadowBaseWords(asked.options.finish);
    expect(words).toMatchObject({ asked: true, applied: true, share: 0.1 });
    expect(words.what).toMatch(/^his shadow was carried up to his base \(shadow_base 0\.1\): the shadow pass lays his shadow on one flat plane at the lowest row of his matte/);
    expect(words.what).toContain("within 10% of his shown width of rows");
    expect(words.what).toContain("within 10% of his shown width of rows (the width of his whole matte on that frame, arms included), the floor between the two is given the darkest level his shadow reaches under it before it next lightens");
    expect(words.what).toContain(`It changes his shadow's factor before the plate is multiplied by it, and only under the lowest pixel of his matte in a column: the factor is changed at no pixel where his matte is 0.5 or more. ${worker.MASK_IN_PLATE_EDGE}`);
    // no sentence of it says "no pixel inside his matte" or "where it starts": neither is what the code does
    for (const said of [words.what, ...worker.MASK_IN_SHADOW_BASE_LIMITS]) expect(said).not.toMatch(/no pixel inside his matte|darkness his shadow has where it starts|does not darken the plate under his soft edge;/);
    expect(words.order).toBe("his shadow carried up to his base (shadow_base 0.1), on its factor");
    expect(words.line).toBe("his shadow was carried up to his base where his base is not level in his take (shadow_base 0.1), a test until the owner judges it");
    // it is said among what was done to the plate, after his shadow and before the contact shadow; and not said at 0
    // and only of a run that carried it on at least one frame, as the order line is
    const ran = (applied: boolean) => ({ finish: { settings: { ...asked.options.finish, contact: 0.5 } }, shadow: { applied: true, base: { asked: true, applied } } });
    const his = worker.maskInHisPixels(ran(true));
    expect(worker.maskInHisPixels(ran(false)).plate).not.toMatch(/carried up to his base/);
    expect(worker.maskInHisPixels(ran(false)).plate).toMatch(/his shadow was laid on the plate .*; a contact shadow was laid/);
    expect(worker.maskInHisPixels({ finish: { settings: { ...asked.options.finish, contact: 0.5 } } }).plate).not.toMatch(/carried up to his base/);
    expect(his.plate).toContain("; his shadow was carried up to his base where his base is not level in his take (shadow_base 0.1), a test until the owner judges it; a contact shadow was laid");
    expect(JSON.stringify(worker.maskInHisPixels({ finish: { settings: { ...asked.options.finish, shadow_base: 0 } } }))).not.toMatch(/carried up to his base/);
    // with no shadow it does nothing, and says so: it is not refused, since a matched render takes its shadow from the set's light record
    const alone = worker.validateMaskInOptions({ finish: { shadow_base: 0.1 } });
    expect(alone.ok).toBe(true);
    expect(worker.maskInShadowBaseWords(alone.options.finish)).toMatchObject({ asked: true, applied: false, share: 0.1 });
    expect(worker.maskInShadowBaseSaid(alone.options.finish, null)).toBe("his shadow was asked to be carried up to his base (shadow_base 0.1) and no shadow is laid on the plate (shadow 0). Nothing was changed for it.");
    expect(JSON.stringify(worker.maskInHisPixels({ finish: { settings: alone.options.finish } }))).not.toMatch(/carried up to his base/);
    expect(worker.maskInShadowBaseWords(worker.MASK_IN_FINISH)).toEqual({ asked: false, applied: false, share: 0, line: "his shadow is laid as the pass drew it" });
    // what a run says: its own numbers, or that nothing was carried
    expect(worker.maskInShadowBaseSaid(asked.options.finish, { rows_most: 0, rows_most_frame: 1, rows_allowed_there: 19, px_most: 0 })).toBe(
      "his shadow was asked to be carried up to his base (shadow_base 0.1) and on no frame does it start under his base, within the most rows, without already meeting it. Nothing was changed for it.",
    );
    expect(worker.maskInShadowBaseSaid(asked.options.finish, { rows_most: 15, rows_most_frame: 6, rows_allowed_there: 19, px_most: 1812 })).toBe(
      "his shadow was carried up to his base (shadow_base 0.1): in each column of his base where his shadow starts under it, the floor between the two was given the darkest level his shadow reaches under it before it next lightens (looked for within twice the most rows and two more under his base), and the first rows of his shadow lighter than that were darkened to it. " +
        "At the most 15 rows in one column (on frame 6, where the most allowed was 19 rows: 10% of his shown width, the width of his whole matte on that frame, arms included) and 1812 pixels of one frame. " +
        `It changes his shadow's factor before the plate is multiplied by it, and only under the lowest pixel of his matte in a column: the factor is changed at no pixel where his matte is 0.5 or more. ${worker.MASK_IN_PLATE_EDGE}`,
    );
    // it is his take's, not the scene's: the set's light record and a match know nothing of it
    expect(worker.MASK_IN_LIGHT_KEYS).not.toContain("shadow_base");
    expect(worker.maskInLightOf({ shadow: 0.5, shadow_base: 0.1 }).ok).toBe(false);
    const matched = worker.maskInMatched({ match: true, finish: { shadow_base: 0.1 } }, LIGHT, null);
    expect(matched.options.finish).toMatchObject({ shadow: 0.5, shadow_base: 0.1 });
    expect(matched.match.numbers.map((n: Rec) => n.name)).not.toContain("shadow_base");
    // the same numbers and the same sentences in the Python that does it
    expect([py("BASE_START"), py("BASE_FELL"), py("BASE_STEEP"), py("BASE_SIDE"), py("BASE_SIDE_LEAST"), py("BASE_TOUCHED")]).toEqual([
      worker.MASK_IN_SHADOW_BASE.start, worker.MASK_IN_SHADOW_BASE.fell, worker.MASK_IN_SHADOW_BASE.steep, worker.MASK_IN_SHADOW_BASE.side, worker.MASK_IN_SHADOW_BASE.sideLeast, worker.MASK_IN_SHADOW_BASE.touched,
    ]);
    expect(comp).toContain('"shadow_base": (0.0, 0.25),');
    const at = comp.indexOf("\nBASE_LIMITS = [");
    const block = comp.slice(at, comp.indexOf("\n]", at));
    expect(worker.MASK_IN_SHADOW_BASE_LIMITS).toHaveLength(5);
    // the phrases the sentences share, the same in both, and in the limits that hold them
    expect(comp).toContain(`BASE_GIVEN = ${JSON.stringify(worker.MASK_IN_SHADOW_BASE_GIVEN)}`);
    expect(comp).toContain(`BASE_WIDTH = ${JSON.stringify(worker.MASK_IN_SHADOW_BASE_WIDTH)}`);
    expect(comp).toContain(`BASE_NOT_HIM = ${JSON.stringify(worker.MASK_IN_SHADOW_BASE_NOT_HIM)}`);
    expect(worker.MASK_IN_SHADOW_BASE_LIMITS[0]).toContain(worker.MASK_IN_SHADOW_BASE_GIVEN);
    expect(worker.MASK_IN_SHADOW_BASE_LIMITS[1]).toContain(`The most rows are a share of ${worker.MASK_IN_SHADOW_BASE_WIDTH}, so the number is sized for the frame on which his matte is least wide.`);
    expect(worker.MASK_IN_SHADOW_BASE_LIMITS[2]).toContain("under a part of his base where it stays weaker than that (the pale far end of a soft shadow), nothing is changed and nothing is counted.");
    expect(worker.MASK_IN_SHADOW_BASE_LIMITS[3]).toContain("a solid patch of matte under him on a frame becomes his lowest row there and switches it off for that frame. It does not darken the plate under the part of his soft edge that is 0.5 or more (the contact shadow does that); under the part below 0.5, at the bottom of his base, it does.");
    for (const limit of worker.MASK_IN_SHADOW_BASE_LIMITS) expect(block).toContain(JSON.stringify(limit));
    expect(comp.replace(/"\s*\n\s*"/g, "")).toContain(JSON.stringify(worker.MASK_IN_SHADOW_BASE_RULE));
    expect(comp).toContain(`"his shadow carried up to his base (shadow_base {short(settings['shadow_base'])}), on its factor"`);
    // the verdict says a carry from the report's own numbers, with its limits, and a run that carried nothing as that
    const kept = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodyShadowBase.json", "utf8")).maskIn.report as Rec;
    const verdict = worker.maskInVerdict(kept).lines.join(" ");
    expect(verdict).toMatch(/His shadow was carried up to his base \(shadow_base 0\.2\), on 6 of 6 frames: at the most 15 rows in one column \(frame 6\) and \d+ pixels of one frame\. /);
    expect(verdict).toContain(`Its limits: (1) ${worker.MASK_IN_SHADOW_BASE_LIMITS[0]}`);
    expect(verdict).not.toMatch(/lit floor is left there/);
    const short = { ...kept, shadow: { ...kept.shadow, base: { ...kept.shadow.base, beyond: { ...kept.shadow.base.beyond, frames: 2, columns_most: 9 } } } };
    expect(worker.maskInVerdict(short).lines.join(" ")).toContain("On 2 frames his shadow starts further under part of his base than the most rows (in up to 9 columns): lit floor is left there, and a larger shadow_base carries further.");
    // a part of his lower outline the most rows left out of his base, with his shadow under it: counted and said
    expect(kept.shadow.base.higher).toMatchObject({ columns: [0, 0, 0, 0, 0, 0], frames: 0, columns_most: 0 });
    const above = { ...kept, shadow: { ...kept.shadow, base: { ...kept.shadow.base, higher: { ...kept.shadow.base.higher, frames: 1, columns_most: 18 } } } };
    const higherSaid =
      "On 1 frame part of his lower outline ends more than the most rows above his lowest row with his shadow starting under it (in up to 18 columns): it was not taken for his base. If it is his base, lit floor is left there and a larger shadow_base takes it; an arm held out over his shadow is counted here too. The most rows are a share of the width of his whole matte on that frame, arms included.";
    expect(worker.maskInVerdict(above).lines.join(" ")).toContain(`${higherSaid} It changes the plate.`);
    // frames skipped between frames it was carried on: read from the pixels, and said
    expect(worker.maskInShadowBaseGaps([0, 5, 0, 0, 7, 0])).toEqual([3, 4]);
    expect(worker.maskInShadowBaseGaps([0, 0, 0])).toEqual([]);
    expect(worker.maskInShadowBaseGaps(kept.shadow.base.px)).toEqual([]);
    expect(kept.shadow.base.gaps).toEqual({ what: "the frames on which nothing was carried, between frames on which it was", frames: 0, frames_list: [] });
    const gapSaid = "On 2 frames (3 to 4) nothing was carried, between frames on which it was: look at them. A solid patch of matte under him on a frame becomes his lowest row there and switches it off for that frame.";
    const skipped = { ...above, shadow: { ...above.shadow, base: { ...above.shadow.base, gaps: { frames: 2, frames_list: [[3, 4]] } } } };
    expect(worker.maskInShadowBaseLeft(skipped.shadow.base)).toBe(`${higherSaid} ${gapSaid}`);
    expect(worker.maskInShadowBaseLeft(kept.shadow.base)).toBe("");
    expect(worker.maskInVerdict(skipped).lines.join(" ")).toContain(`${higherSaid} ${gapSaid} It changes the plate.`);
    // the Python writes those three sentences with the same words
    for (const words of ["his shadow starts further under part of his base than the most rows (in up to {beyond['columns_most']} columns): lit floor is left there, and a larger shadow_base carries further.",
      "part of his lower outline ends more than the most rows above his lowest row with his shadow starting under it (in up to {higher['columns_most']} columns): it was not taken for his base. ",
      "If it is his base, lit floor is left there and a larger shadow_base takes it; an arm held out over his shadow is counted here too. The most rows are a share of {BASE_WIDTH}.",
      "nothing was carried, between frames on which it was: look at them. A solid patch of matte under him on a frame becomes his lowest row there and switches it off for that frame."]) expect(comp).toContain(words);
    // a run that carried nothing still says what the most rows left out
    const noneAbove = { ...kept, shadow: { ...kept.shadow, base: { ...above.shadow.base, applied: false, what: worker.maskInShadowBaseSaid({ shadow: 0.72, shadow_base: 0.2 }, { px_most: 0 }) } } };
    expect(worker.maskInVerdict(noneAbove).lines.join(" ")).toContain(`Nothing was changed for it. ${higherSaid}`);
    const none = { ...kept, shadow: { ...kept.shadow, base: { asked: true, applied: false, share: 0.2, what: worker.maskInShadowBaseSaid({ shadow: 0.72, shadow_base: 0.2 }, { px_most: 0 }) } } };
    expect(worker.maskInVerdict(none).lines.join(" ")).toContain("His shadow was asked to be carried up to his base (shadow_base 0.2) and on no frame does it start under his base, within the most rows, without already meeting it. Nothing was changed for it.");
    // the worker's own warnings are the verdict's, word for word
    const own = (kept.warnings as string[]).find((w) => w.startsWith("his shadow was carried up to his base"));
    expect(worker.maskInVerdict(kept).lines.map((w: string) => w.toLowerCase())).toContain(String(own).toLowerCase());
    expect(JSON.stringify([words, worker.MASK_IN_SHADOW_BASE_LIMITS, worker.MASK_IN_SHADOW_BASE_RULE])).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|\b3D\b/i);
  });

  it("takes a relight only as its two passes, where their crop sits and his take's lens; the sun is never a field", () => {
    const got = worker.validateMaskInOptions({ relight: RELIGHT });
    expect(got.ok).toBe(true);
    // what is left out of the look stays out: the worker and the match fill it, so a default is never stored as if asked
    expect(got.options.relight).toEqual({ ...RELIGHT, camera_frame: 1, self_shade: 1 });
    expect(worker.validateMaskInOptions({}).options).not.toHaveProperty("relight");
    expect(worker.MASK_IN_RELIGHT_KEYS).not.toContain("sun");
    expect(worker.MASK_IN_RELIGHT_KEYS).not.toContain("up");
    expect(worker.validateMaskInOptions({ relight: { ...RELIGHT, sun: [0, 1, 0] } }).errors[0]).toMatch(/^options\.relight\.sun is not a field of a relight\. They are: normal_asset_id, base_colour_asset_id, crop_x, crop_y, take_focal_px, camera_frame, self_shade, head_box, ratio, face_level, saturation, bounce, rim, rim_px, sky_colour, sun_colour, bounce_colour$/);
    expect(worker.validateMaskInOptions({ relight: { normal_asset_id: NORMAL } }).errors).toEqual([
      "options.relight.base_colour_asset_id must be the id of a project asset: the base colour pass made from his take",
      "options.relight.crop_x must be a whole number of pixels from 0 to 7680: where the passes' crop sits in his take's picture",
      "options.relight.crop_y must be a whole number of pixels from 0 to 7680: where the passes' crop sits in his take's picture",
      "options.relight.take_focal_px must be a number from 100 to 200000: his take's lens, in pixels of his take's picture",
    ]);
    expect(worker.validateMaskInOptions({ relight: { ...RELIGHT, base_colour_asset_id: NORMAL } }).errors).toEqual(["options.relight names one asset as both passes: the normal pass and the base colour pass are two files"]);
    expect(worker.validateMaskInOptions({ relight: { ...RELIGHT, crop_x: 1.5 } }).ok).toBe(false);
    expect(worker.validateMaskInOptions({ relight: { ...RELIGHT, self_shade: 1.2 } }).ok).toBe(false);
    expect(worker.validateMaskInOptions({ relight: { ...RELIGHT, ratio: 100 } }).ok).toBe(false);
    expect(worker.validateMaskInOptions({ relight: { ...RELIGHT, head_box: [10, 10, 5, 40] } }).ok).toBe(false);
    expect(worker.validateMaskInOptions({ relight: { ...RELIGHT, head_box: [10, 10, 50, 40], sun_colour: [1.007, 1, 0.985], self_shade: 0 } }).ok).toBe(true);
    // the look a relight runs with when nothing gives it: the approved method's numbers, colours as red, green, blue
    expect(worker.maskInRelightLook(got.options.relight)).toMatchObject({ ratio: 6.7, face_level: 0.85, saturation: 1, bounce: 0.2, rim: 1, rim_px: 5, sky_colour: [0.95, 1, 1.1], sun_colour: [1.007, 1, 0.985], bounce_colour: [1.1, 1, 0.81] });
    // said for what it is: his own pixels multiplied, nothing of him made
    expect(worker.MASK_IN_RELIGHT_LINE).toMatch(/his own pixels/);
    expect(JSON.stringify([worker.MASK_IN_RELIGHT_LINE, worker.MASK_IN_RELIGHT_LIMITS])).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat/i);
    expect(worker.MASK_IN_RELIGHT_LIMITS.join(" ")).toMatch(/does not shade himself|his own shade/);
  });

  it("says what a plate step does to him for the job it is in: with a relight run, that the relight changed his pixels, before the card pass", () => {
    const finish = { scene_gain_r: 0.8, shadow: 0.5, contact: 0.5, sky_r: 0.7, sky_g: 0.8, sky_b: 0.9, sky_amount: 1 };
    const plain = "It changes the plate. Nothing is done to his take's pixels inside the core of his matte (the proof); at his soft edge and in the wrap band the picture is a mix of him and the plate as finished, as it always is.";
    const relit = "It changes the plate. This step does nothing to his pixels; the relight did, before the card pass. At his soft edge and in the wrap band the picture is a mix of him and the plate as finished, as it always is.";
    expect([worker.MASK_IN_PLATE_EDGE, worker.MASK_IN_PLATE_EDGE_RELIT]).toEqual([plain, relit]);
    for (const words of [worker.maskInGainWords, worker.maskInShadowWords, worker.maskInSkyWords, worker.maskInContactWords]) {
      // no relight in the job (and no second argument): the sentence as it always was
      expect(words(finish).what.endsWith(plain)).toBe(true);
      expect(words(finish, false).what.endsWith(plain)).toBe(true);
      // a relight ran: the same step says it did nothing to his pixels, and that the relight did
      expect(words(finish, true).what.endsWith(relit)).toBe(true);
      expect(words(finish, true).what).not.toContain("Nothing is done to his take's pixels");
    }
    const settings = { finish: { settings: finish }, sky: { asked: true, applied: true } };
    expect(worker.maskInHisPixels(settings).plate.endsWith(plain)).toBe(true);
    expect(worker.maskInHisPixels({ ...settings, relight: { asked: true, applied: true, look: { saturation: 1 } } }).plate.endsWith(relit)).toBe(true);
    // a relight that was asked and did not run changed nothing of him: the first wording stands
    expect(worker.maskInHisPixels({ ...settings, relight: { asked: true, applied: false } }).plate.endsWith(plain)).toBe(true);
    // the composite says the same two sentences
    expect(comp).toContain(`PLATE_EDGE_RELIT = ("It changes the plate. This step does nothing to his pixels; the relight did, before the card pass. At his soft edge and in the wrap band "`);
    // the verdict's lines follow the job too
    const said = (relight: unknown) => worker.maskInVerdict({ frames: 6, finish: { settings: finish }, scene_gain: { applied: true, rgb: [0.8, 1, 1] }, relight }).lines.join(" ");
    expect(said(undefined)).toContain(plain);
    expect(said({ asked: true, applied: true })).toContain(relit);
    expect(said({ asked: true, applied: true })).not.toContain("Nothing is done to his take's pixels");
  });

  it("says a saturation other than 1 where the relight is said, and then does not list a grade of him as not done", () => {
    expect(worker.maskInRelitLine()).toBe(worker.MASK_IN_RELIT_LINE);
    expect(worker.maskInRelitLine(1)).toBe(worker.MASK_IN_RELIT_LINE);
    expect(worker.MASK_IN_RELIT_LINE).not.toMatch(/saturation|colour's strength/);
    expect(worker.maskInRelitLine(1.2)).toBe("his own pixels were multiplied by a smooth light ratio measured from his take and the scene's sun, in linear light, and his colour's strength was scaled by 1.2 about each pixel's own brightness (saturation), before the card pass: nothing of him was generated and nothing was drawn. A test until the owner judges it");
    expect(worker.maskInHisPixels({ relight: { asked: true, applied: true, look: { saturation: 0.8 } } }).light).toBe(worker.maskInRelitLine(0.8));
    expect(worker.maskInHisPixels({ relight: { asked: true, applied: true, look: { saturation: 1 } } }).light).toBe(worker.MASK_IN_RELIT_LINE);
    expect(worker.maskInRelitSaturated({ applied: true, look: { saturation: 1.2 } })).toBe(true);
    expect(worker.maskInRelitSaturated({ applied: true, look: { saturation: 1 } })).toBe(false);
    expect(worker.maskInRelitSaturated({ applied: false, look: { saturation: 1.2 } })).toBe(false);
    expect(worker.maskInVerdict({ frames: 6, relight: { asked: true, applied: true, look: { saturation: 1.2 } } }).lines.join(" ")).toMatch(/the scene's sun, and his colour's strength was scaled by 1\.2 about each pixel's own brightness \(saturation\)\. Nothing of him was generated/);
    // the same clause in the two Python files that say it
    const relightPy = readFileSync("workers/blender/mask_in_relight.py", "utf8");
    for (const text of [comp, relightPy]) expect(text).toContain(`, and his colour's strength was scaled by {`);
    expect(relightPy).toContain("about each pixel's own brightness (saturation)");
  });

  it("holds a relight pass to his take, the way his matte is held: the same count of frames and the same frame rate", () => {
    const take = { frames: 120, fps: 24 };
    expect(worker.maskInPassHeld({ what: "normal", pass: { frames: 120, fps: 24 }, take })).toEqual({ ok: true, frames: 120, fps: 24 });
    expect(worker.maskInPassHeld({ what: "normal", pass: { frames: 120, fps: 23.976 }, take })).toMatchObject({ ok: true });
    const short = worker.maskInPassHeld({ what: "normal", pass: { frames: 119, fps: 24 }, take });
    expect(short.error).toMatch(/^the relight's normal pass has 119 frames and his take has 120\. A pass is paired to its take frame by frame, as his matte is, so the two must be the same cut\./);
    expect(short.error).toMatch(/Nothing was rendered\.$/);
    const fast = worker.maskInPassHeld({ what: "base colour", pass: { frames: 120, fps: 30 }, take });
    expect(fast.error).toMatch(/^the relight's base colour pass is 30 frames a second and his take is 24 frames a second\./);
    expect(worker.maskInPassHeld({ what: "normal", pass: { frames: 120, fps: null }, take }).error).toMatch(/gives no frame rate that reads/);
    expect(worker.maskInPassHeld({ what: "normal", pass: { frames: null, fps: 24 }, take }).ok).toBe(false);
    expect(worker.maskInPassHeld({ what: "normal", pass: { frames: 120, fps: 24 }, take: { frames: null, fps: 24 } }).ok).toBe(false);
    expect(worker.maskInPassHeld().ok).toBe(false);
  });

  it("warns, from the relight's own numbers, of a camera off his card's front, passes that flicker and highlights it clipped; and always says where the crop's size came from", () => {
    const quiet = { applied: true, crop: [40, 30, 200, 440], sun: { camera: { card_angle: 5, tilt: 9, roll: 0 } }, frames: { largest_change_pct: 3, largest_change_take_frames: [4, 5] }, clipped: { pixels: 5, solid_pixels: 1000, share_pct: 0.5 } };
    // at the numbers themselves nothing is warned of: only the crop line, which is always said
    expect(worker.maskInRelightWarnings(quiet)).toEqual(["The crop's size (200 by 440) was taken from the pass's own picture: his take was relit from x 40, y 30 to x 240, y 470. Passes made at another crop than crop_x and crop_y would lay the light off him, and this job cannot tell."]);
    const loud = { ...quiet, sun: { camera: { card_angle: 64.8 } }, frames: { largest_change_pct: 4.09, largest_change_take_frames: [1, 2] }, clipped: { pixels: 1863, solid_pixels: 229701, share_pct: 0.811 } };
    expect(worker.maskInRelightWarnings(loud).slice(1)).toEqual([
      "The sun was placed with a camera 64.8 degrees off his card's front: it is that far wrong around him; pick a camera_frame where the camera faces him.",
      "The ratio's mean on him changes by 4.09% between take frames 1 and 2: the passes flicker, so his shading can boil. Watch it in motion.",
      "0.811% of his solid pixels reached full white after the relight and were not there before (1863 of 229701): his highlights are clipped. Lower face_level or ratio.",
    ]);
    expect(worker.maskInRelightWarnings({ ...loud, applied: false })).toEqual([]);
    expect(worker.maskInRelightWarnings(null)).toEqual([]);
    // the verdict carries them as things to know
    const lines = worker.maskInVerdict({ frames: 6, relight: { asked: true, ...loud } }).lines;
    for (const line of worker.maskInRelightWarnings(loud)) expect(lines).toContain(line);
    // the three numbers past which it warns are the Python's
    const relightPy = readFileSync("workers/blender/mask_in_relight.py", "utf8");
    const num = (name: string) => Number((relightPy.match(new RegExp(`^${name} = ([0-9.]+)`, "m")) ?? [])[1]);
    expect([num("FRAME_CHANGE_WARN"), num("CLIPPED_WARN"), num("CARD_ANGLE_WARN")]).toEqual([worker.MASK_IN_RELIGHT_WARN.frameChangePct, worker.MASK_IN_RELIGHT_WARN.clippedPct, worker.MASK_IN_RELIGHT_WARN.cardAngle]);
    // and the limits say the passes' decode and the contact band's matte
    expect(worker.MASK_IN_RELIGHT_LIMITS.join(" ")).toMatch(/decoded as limited-range BT\.709 whatever their own tags say/);
    expect(worker.MASK_IN_CONTACT_LIMITS.join(" ")).toMatch(/the band follows his matte on each frame by itself: a hem or an outline that flickers in the matte flickers the band\./);
  });

  it("says the sun in words from the two directions the take's camera sees: behind him, in front, to a side, overhead", () => {
    const up = [0, 1, 0];
    const at = (deg: number, high: number) => {
      const e = (high * Math.PI) / 180;
      const a = (deg * Math.PI) / 180;
      return [Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)];      // 0 is straight behind him, 90 is screen right
    };
    expect(worker.maskInSunWords(up, at(0, 45))).toBe("from behind him, 45 degrees up");
    expect(worker.maskInSunWords(up, at(11, 45))).toBe("from behind him, 45 degrees up, a little to screen right");
    expect(worker.maskInSunWords(up, at(-90, 30))).toBe("from screen left, 30 degrees up");
    expect(worker.maskInSunWords(up, at(180, 20))).toBe("from in front of him (the camera's side), 20 degrees up");
    expect(worker.maskInSunWords(up, [0, 1, 0])).toBe("from straight overhead, 90 degrees up");
    expect(worker.maskInSunWords(up, [0, 0, 0])).toBe(null);
    // the numbers checked on the synthetic guide: the plan's sun at elevation 45, azimuth 258, as that camera sees it
    expect(worker.maskInSunWords([-0.000668, 0.999631, -0.027167], [0.135733, 0.688087, -0.712821])).toBe("from behind him, 45 degrees up, a little to screen right");
  });

  it("keeps a set's light record to its own fields and bounds", () => {
    expect(worker.MASK_IN_LIGHT_KEYS).toEqual(["ratio", "face_level", "saturation", "bounce", "rim", "rim_px", "sky_colour", "sun_colour", "bounce_colour", "sky_rgb", "sky_reach", "scene_gain_r", "scene_gain_g", "scene_gain_b", "shadow", "shadow_soft", "contact", "note"]);
    expect(Object.keys(worker.MASK_IN_LIGHT_FIELDS).sort()).toEqual([...worker.MASK_IN_LIGHT_KEYS].sort());
    expect(worker.maskInLightOf(LIGHT)).toEqual({ ok: true, errors: [], light: LIGHT });
    expect(worker.maskInLightOf({ ratio: 5, zoom: 1 }).errors[0]).toMatch(/^zoom is not a field of a set's light record\. They are: ratio, /);
    expect(worker.maskInLightOf(null)).toEqual({ ok: false, errors: ["The light record must be a record."], light: null });
    expect(worker.maskInLightOf({ ratio: 100 }).errors).toEqual(["ratio must be a number from 1 to 40"]);
    expect(worker.maskInLightOf({ sky_rgb: [1, 2] }).errors).toEqual(["sky_rgb must be three numbers, red, green, blue, each from 0 to 1"]);
    // the sky is the sky of the FINISHED frame: the gain is worked out from it, so it is said where the field is described
    expect(worker.MASK_IN_LIGHT_FIELDS.sky_rgb).toMatch(/as it should read in the FINISHED frame \(after the scene gain\)/);
    expect(worker.MASK_IN_LIGHT_FIELDS.scene_gain_r).toMatch(/only when it cannot work the gain out/);
  });

  it("matched to the scene, takes from the record every look number the render did not give, and says where each came from", () => {
    const got = worker.maskInMatched({ match: true, relight: RELIGHT, finish: { shadow_soft: 2 } }, LIGHT, { elevation: 45, azimuth: 258 });
    expect(got.ok).toBe(true);
    expect(got.options.finish).toMatchObject({ shadow: 0.5, shadow_soft: 2, contact: 0.4, sky_r: 0.67, sky_g: 0.724, sky_b: 0.76, sky_amount: 1, sky_reach: 26 });
    expect(got.options.relight).toMatchObject({ ...RELIGHT, ratio: 5, face_level: 0.85 });
    const from = Object.fromEntries(got.match.numbers.map((n: Rec) => [n.name, n.from]));
    expect(from).toMatchObject({ shadow: "the set's light record", shadow_soft: "given on this render", contact: "the set's light record", sky_rgb: "the set's light record", sky_reach: "the tool's default", "relight.ratio": "the set's light record", "relight.face_level": "the tool's default" });
    expect(got.match).toMatchObject({ asked: true, record_note: "c16", relight: { run: true }, sun: { elevation: 45, azimuth: 258, from: "the guide's built set: its plan's sky.sun" } });
    // what the record does not hold is said once, in plain words, and stops nothing
    expect(got.match.warnings).toHaveLength(1);
    expect(got.match.warnings[0]).toMatch(/^The set's light record has no number for: relight face_level, .* For those the tool's defaults were used .* Save them with set_light_save, or give them on the render\.$/);
    expect(got.match.not_measured).toBe(worker.MASK_IN_MATCH_NOT_MEASURED);
    expect(worker.MASK_IN_MATCH_NOT_MEASURED).toMatch(/which side a generated plate is lit from, and how hard its light is, are not measured and are still checked by eye/);
    // a number given on the render wins over the record
    const given = worker.maskInMatched({ match: true, finish: { shadow: 0.2, contact: 0 } }, LIGHT, null);
    expect(given.options.finish).toMatchObject({ shadow: 0.2, contact: 0 });
    expect(Object.fromEntries(given.match.numbers.map((n: Rec) => [n.name, n.from]))).toMatchObject({ shadow: "given on this render", contact: "given on this render" });
    // with no passes named, the match does not relight: a take that is already lit is not lit twice
    expect(given.options).not.toHaveProperty("relight");
    expect(given.match.relight.run).toBe(false);
    expect(given.match.relight.what).toMatch(/^his take's light was not changed: this render names no relight passes \(options\.relight\), and the match never relights by itself/);
    expect(worker.MASK_IN_MATCH_NO_PASSES).toMatch(/the match never relights by itself, because a take that is already lit must not be lit twice/);
  });

  it("refuses a match with no light record in words, and leaves a render that did not ask alone", () => {
    const none = worker.maskInMatched({ match: true }, null, null);
    expect(none).toMatchObject({ ok: false, match: null });
    expect(none.errors).toEqual(["This render asks to match the scene (options.match) and the guide's set has no light record. Save one with set_light_save (the scene's sky colour, his shadow, the relight's look), or queue it without match."]);
    const plain = worker.maskInMatched({ finish: { shadow: 0.3 } }, LIGHT, null);
    expect(plain).toMatchObject({ ok: true, match: null });
    expect(plain.options).toEqual(worker.validateMaskInOptions({ finish: { shadow: 0.3 } }).options);
    expect(worker.validateMaskInOptions({ match: "yes" }).errors).toEqual(["options.match must be true or false: whether every look number the render does not give is taken from the set's light record"]);
    expect(worker.validateMaskInOptions({ match: false }).options).not.toHaveProperty("match");
  });

  it("shifts the plate's sky to the record's only when it is far from it AND strong enough in colour to key (the three branches)", () => {
    const scene = [86.6, -0.7, -9.8];
    const near = worker.maskInMatchSky([81, -1, -2], scene, 26);
    expect(near).toMatchObject({ shift: false, left: "within" });
    expect(near.words).toBe("the plate's sky is within 12 of the scene's (8.3 apart, in the sky key's measure): left as it is");
    const deep = worker.maskInMatchSky([51.5, 2.9, -38], scene, 26);
    expect(deep).toMatchObject({ shift: true, left: null });
    expect(deep.words).toBe("this plate's sky was not the scene's (33.4 apart, where 12 is the most that counts as the same); it has been shifted; its light may still disagree: look at it");
    const pale = worker.maskInMatchSky([55, 0, -3], scene, 26);
    expect(pale).toMatchObject({ shift: false, left: "pale" });
    expect(pale.words).toMatch(/^the plate's sky is pale, so a shift would also move pale stone and white cloth: left as it is; if it must move, give the sky numbers on the render \(it is 17\.2 from the scene's/);
    // at the two lines: 12 apart is still the same sky; a strength of colour equal to the reach is enough to key
    expect(worker.maskInMatchSky([86.6, -0.7, 2.2], scene, 26).left).toBe("within");
    expect(worker.maskInMatchSky([50, 0, -26], scene, 26).shift).toBe(true);
    // the Python decides it by the same number, and a sky given on the render is not under this rule at all
    expect(py("MATCH_SKY_APART")).toBe(worker.MASK_IN_MATCH.skyApart);
    const given = worker.maskInMatched({ match: true, finish: { sky_r: 0.5, sky_g: 0.6, sky_b: 0.9 } }, LIGHT, null);
    expect(given.match.sky.from).toBe("given on this render");
    expect(given.options.finish).toMatchObject({ sky_r: 0.5, sky_g: 0.6, sky_b: 0.9, sky_amount: 1 });
  });

  it("works the scene gain out for each plate, not copied: the scene's sky brightness over the plate's, one number, never over 1", () => {
    // measured on the first real runs: the approved shot's sky in the finished frame reads lightness about 74.3.
    // a plate whose own sky reads 85.3 is dimmed to about 0.71 of its light; one that reads 71 is already darker
    const light = worker.maskInMatchGain([85.3, -1, -6], FINISHED_SKY);
    expect(Math.abs(light.gain - 0.71)).toBeLessThan(0.01);
    expect(light.clamped).toBe(null);
    expect(Math.abs(light.raw - light.target_y / light.plate_y)).toBeLessThan(2e-3);
    expect(light.words).toBe("the plate's sky reads lightness 85.3 of 100 and the scene's 74.2 in the finished frame: the plate is multiplied by 0.707 on all three channels, in linear light (the brightness of the scene's sky over the plate's)");
    const dark = worker.maskInMatchGain([71, -1, -6], FINISHED_SKY);
    expect(dark).toMatchObject({ gain: 1, clamped: "high" });
    expect(dark.raw).toBeGreaterThan(1.1);
    expect(dark.words).toMatch(/a plate is never brightened, so its gain is 1 and its sky stays darker than the scene's: look at it$/);
    expect(worker.maskInMatchGain([99, 0, 0], FINISHED_SKY)).toMatchObject({ gain: 0.6, clamped: "low" });
    expect(worker.maskInMatchGain([80.8, -1, -6], FINISHED_SKY).gain).toBe(0.81);
    // the brightness of a lightness, at its ends and in the middle, and the same two limits in the Python
    expect(worker.maskInSkyY(100)).toBeCloseTo(1, 6);
    expect(worker.maskInSkyY(0)).toBeCloseTo(0, 6);
    expect(worker.maskInSkyY(50)).toBeCloseTo(0.18419, 4);
    expect([py("MATCH_GAIN_LEAST"), py("MATCH_GAIN_MOST")]).toEqual([worker.MASK_IN_MATCH.gainLeast, worker.MASK_IN_MATCH.gainMost]);
    expect(comp).toContain(`FROM_COMPUTED = "${worker.MASK_IN_FROM.computed}"`);
  });

  it("hands the gain's rule with the match: computed from the record's sky, the record's gains only as the fallback, a gain on the render as given", () => {
    const worked = worker.maskInMatched({ match: true }, LIGHT, null);
    expect(worked.match.gain).toMatchObject({ rule: "computed", target_rgb: FINISHED_SKY, clamp: [0.6, 1], fallback: { rgb: [0.7, 0.72, 0.68], from: "the set's light record" } });
    expect(worked.match.gain.what).toMatch(/If the plate has no sky to read, the record's three gains are used$/);
    // the finish carries what runs if the plate has no sky to read
    expect(worked.options.finish).toMatchObject({ scene_gain_r: 0.7, scene_gain_g: 0.72, scene_gain_b: 0.68 });
    const { scene_gain_r: _r, scene_gain_g: _g, scene_gain_b: _b, ...noGains } = LIGHT;
    const bare = worker.maskInMatched({ match: true }, noGains, null);
    expect(bare.match.gain).toMatchObject({ rule: "computed", fallback: { rgb: [1, 1, 1], from: "the tool's default" } });
    expect(bare.match.gain.what).toMatch(/If the plate has no sky to read, no gain is applied \(the record gives none\)$/);
    // a gain given on the render is the render's: nothing is worked out
    const given = worker.maskInMatched({ match: true, finish: { scene_gain_r: 0.9, scene_gain_g: 0.9, scene_gain_b: 0.9 } }, LIGHT, null);
    expect(given.match.gain).toEqual({ rule: "given", what: "the scene gain given on this render is used as given" });
    expect(given.options.finish).toMatchObject({ scene_gain_r: 0.9, scene_gain_g: 0.9, scene_gain_b: 0.9 });
    // a record with no sky colour has nothing to work the gain out from
    expect(worker.maskInMatched({ match: true }, { shadow: 0.5, scene_gain_r: 0.8 }, null).match.gain.rule).toBe("record");
    expect(worker.MASK_IN_MATCH_LINE).toMatch(/The scene gain is worked out for each plate, not copied/);
  });
});

describe("matte shapes (options.matte_shapes): hand-given polygons on his matte", () => {
  const square = [[10, 10], [40, 10], [40, 40], [10, 40]];
  it("are checked and filled in: the feather 1 when left out, frames null for the whole shot, only when at least one is given", () => {
    const got = worker.validateMaskInOptions({ matte_shapes: [{ op: "cut", polygon: square }, { op: "add", polygon: square, feather: 0, frames: [2, 9] }] });
    expect(got).toMatchObject({ ok: true, errors: [] });
    expect(got.options.matte_shapes).toEqual([{ op: "cut", polygon: square, feather: 1, frames: null }, { op: "add", polygon: square, feather: 0, frames: [2, 9] }]);
    expect(Object.keys(got.options)).toEqual(["frame_map", "finish", "matte_shapes"]);
    // none, or an empty list: the options are as they were before shapes, with no key for them
    for (const raw of [{}, { matte_shapes: [] }, { matte_shapes: null }]) expect(Object.keys(worker.validateMaskInOptions(raw).options)).toEqual(["frame_map", "finish"]);
    // points may lie partly outside the picture
    expect(worker.validateMaskInOptions({ matte_shapes: [{ op: "cut", polygon: [[-20, 420], [290, 420], [290, 600]] }] }).ok).toBe(true);
  });

  it("refuse, in words, an unknown op or field, too few or too many points, a number that is not plain, a point too far out, a feather out of bounds, frames reversed or past a guide, and more than eight", () => {
    const one = (shape: unknown) => worker.validateMaskInOptions({ matte_shapes: [shape] });
    for (const [shape, words] of [
      [{ op: "erase", polygon: square }, 'options.matte_shapes[0].op must be "cut"'],
      [{ op: "cut", polygon: square, colour: 1 }, "options.matte_shapes[0].colour is not a field of a matte shape. The fields are: op, polygon, feather, frames"],
      [{ op: "cut", polygon: square.slice(0, 2) }, "options.matte_shapes[0].polygon must be a list of 3 to 64 points"],
      [{ op: "cut", polygon: Array.from({ length: 65 }, (_v, i) => [i, i % 2]) }, "options.matte_shapes[0].polygon must be a list of 3 to 64 points"],
      [{ op: "cut", polygon: [[0, 0], [10, Number.NaN], [10, 10]] }, "options.matte_shapes[0].polygon[1] must be two numbers, [x, y]"],
      [{ op: "cut", polygon: [[0, 0], [10, "5"], [10, 10]] }, "options.matte_shapes[0].polygon[1] must be two numbers, [x, y]"],
      [{ op: "cut", polygon: [[0, 0], [10, 0, 1], [10, 10]] }, "options.matte_shapes[0].polygon[1] must be two numbers, [x, y]"],
      [{ op: "cut", polygon: [[0, 0], [7681, 0], [10, 10]] }, "options.matte_shapes[0].polygon[1] is further outside the picture than a take's longest side (3840 px): x and y run from -3840 to 7680"],
      [{ op: "cut", polygon: [[0, -3841], [10, 0], [10, 10]] }, "options.matte_shapes[0].polygon[0] is further outside the picture"],
      [{ op: "cut", polygon: square, feather: 8.5 }, "options.matte_shapes[0].feather must be a number from 0 to 8"],
      [{ op: "cut", polygon: square, feather: -1 }, "options.matte_shapes[0].feather must be a number from 0 to 8"],
      [{ op: "cut", polygon: square, frames: [5, 2] }, "options.matte_shapes[0].frames runs backwards: the first frame (5) is after the last (2)"],
      [{ op: "cut", polygon: square, frames: [0, 2] }, "options.matte_shapes[0].frames must be [first, last], two guide frames counted from 1"],
      [{ op: "cut", polygon: square, frames: [1, 481] }, "options.matte_shapes[0].frames must be [first, last]"],
      [{ op: "cut", polygon: square, frames: [1.5, 2] }, "options.matte_shapes[0].frames must be [first, last]"],
      ["cut", "options.matte_shapes[0] must be a record"],
    ] as [unknown, string][]) {
      const got = one(shape);
      expect(got.ok, words).toBe(false);
      expect(got.errors.join(" | ")).toContain(words);
    }
    expect(worker.validateMaskInOptions({ matte_shapes: Array.from({ length: 9 }, () => ({ op: "cut", polygon: square })) }).errors).toEqual(["options.matte_shapes holds 9 shapes; 8 is the most"]);
    expect(worker.validateMaskInOptions({ matte_shapes: { op: "cut" } }).errors).toEqual(["options.matte_shapes must be a list of shapes"]);
    // eight shapes of 64 points each, written out with decimals, fit the options' size
    const most = Array.from({ length: 8 }, () => ({ op: "cut", polygon: Array.from({ length: 64 }, (_v, i) => [-3839.25 + i, 7679.75 - i]), feather: 7.5, frames: [100, 480] }));
    expect(worker.validateMaskInOptions({ matte_shapes: most, note: "n".repeat(400) }).ok).toBe(true);
  });

  it("are held to the guide's frames and, once the take is read, to one picture's size round his take's picture", () => {
    const shapes = worker.validateMaskInOptions({ matte_shapes: [{ op: "cut", polygon: [[-270, 0], [540, 0], [540, 960]], frames: [1, 6] }] }).options.matte_shapes;
    expect(worker.maskInShapesFit(shapes, { frames: 6, width: 270, height: 480 })).toEqual({ ok: true, errors: [] });
    expect(worker.maskInShapesFit(shapes, { frames: 5 }).errors).toEqual(["options.matte_shapes[0].frames ends at guide frame 6 and the shot has 5 frames"]);
    expect(worker.maskInShapesFit(shapes, { frames: 6, width: 269, height: 480 }).errors[0]).toMatch(/^options\.matte_shapes\[0\]\.polygon\[0\] is more than one picture's size outside his take's picture \(269 by 480\)/);
    // a shape for the whole shot fits any number of frames
    expect(worker.maskInShapesFit([{ op: "cut", polygon: square, feather: 1, frames: null }], { frames: 1 }).ok).toBe(true);
  });

  it("say what they are and what they are not, wherever they are offered: not tracked, his colour pixels untouched, a test", () => {
    const words = worker.maskInShapesWords([{ op: "cut", polygon: square, feather: 1, frames: null }, { op: "add", polygon: square, feather: 0, frames: [3, 3] }]);
    expect(words.line).toBe("his matte was changed by 2 hand-given shapes (1 cut and 1 add) before he was laid over the plate: they are not tracked, his take's colour pixels are not changed, and it is a test until the owner judges it");
    expect(words.each).toEqual(["shape 1: a cut of 4 points, feather 1 px, on the whole shot", "shape 2: an add of 4 points, feather 0 px, on guide frame 3"]);
    expect(worker.MASK_IN_SHAPES_NOT_TRACKED).toMatch(/not tracked/);
    expect(worker.MASK_IN_SHAPES_NOT_TRACKED).toMatch(/his ear, needs tracking, which this does not have/);
    expect(worker.maskInMatteUsed({ ...worker.MASK_IN_FINISH }, [])).toBe(worker.MASK_IN_MATTE_AS_IT_CAME);
    expect(worker.maskInMatteUsed({ ...worker.MASK_IN_FINISH }, [{ op: "cut", polygon: square, feather: 1, frames: null }])).toMatch(/^CHANGED, not as it came: 1 hand-given shape was \(1 cut\) laid on his take's matte before the card pass; they are not tracked\./);
    const text = `${words.line} ${worker.MASK_IN_SHAPES_NOT_TRACKED} ${worker.MASK_IN_SHAPES_RULE}`;
    expect(text).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|regenerat|approved|verified|\b3D\b/i);
  });

  it("hold the same numbers as the guide's frames, the take's longest side and the Python that lays them", () => {
    const shotGuide = readFileSync("workers/blender/shotGuide.mjs", "utf8");
    expect(Number((shotGuide.match(/frames: (\d+),/) ?? [])[1])).toBe(worker.MASK_IN_SHAPES.framesMost);
    const allow = readFileSync("workers/blender/allowlist.mjs", "utf8");
    expect(Number((allow.match(/export const TAKE_SIDE_MAX = (\d+);/) ?? [])[1])).toBe(worker.MASK_IN_SHAPES.sideMost);
    const py = readFileSync("workers/blender/mask_in_shapes.py", "utf8");
    const comp = readFileSync("workers/blender/mask_in_comp.py", "utf8");
    const pyText = (text: string, name: string) => (text.match(new RegExp(`^${name} = \\(([\\s\\S]*?)\\)\\n`, "m")) ?? [])[1]?.replace(/"\s*\n\s*"/g, "").replace(/^"|"$/g, "");
    expect(pyText(py, "NOT_TRACKED")).toBe(worker.MASK_IN_SHAPES_NOT_TRACKED);
    expect(pyText(comp, "SHAPES_NOT_TRACKED")).toBe(worker.MASK_IN_SHAPES_NOT_TRACKED);
    expect(pyText(py, "RULE")).toBe(worker.MASK_IN_SHAPES_RULE);
  });
});

describe("the one take card", () => {
  it("is the guide's only take card, whoever else is in the guide", () => {
    expect(worker.maskInCardOf({ people: [stand(), card(), stand({ name: "monk" })] })).toEqual({ ok: true, person: card() });
  });

  it("is refused in words when the guide has none or more than one", () => {
    const none = worker.maskInCardOf({ people: [stand()] });
    expect(none.ok).toBe(false);
    expect(none.error).toContain("this guide has none");
    expect(worker.maskInCardOf({}).ok).toBe(false);
    const two = worker.maskInCardOf({ people: [card(), card({ name: "her" })] });
    expect(two.error).toContain("this guide has 2");
  });

  it("takes a plate by an asset's id and by nothing else", () => {
    expect(worker.plateAssetIdOk(TAKE)).toBe(true);
    for (const bad of ["", "/Volumes/T7/plate.mp4", "https://x/y.mp4", `${TAKE}/..`, null, 7]) expect(worker.plateAssetIdOk(bad)).toBe(false);
  });
});

describe("pairing a plate's frames to the guide's", () => {
  it("pairs by frame number, uses the first frames of a longer plate and says what was left", () => {
    const got = pair();
    expect(got.ok).toBe(true);
    const c = got.conform;
    expect(c.map).toBe("index");
    expect(c.frames).toHaveLength(131);
    expect([c.frames[0], c.frames[130], c.first, c.last]).toEqual([1, 131, 1, 131]);
    expect(c.tail_unused).toBe(13);
    expect([c.dropped_count, c.repeated_count, c.speed]).toEqual([0, 0, 1]);
    expect(c.plate).toEqual({ frames: 144, fps: 24, width: 720, height: 1280 });
    expect(c.said).toEqual([
      "Plate frames 1 to 131 are shown on guide frames 1 to 131, one each, by frame number.",
      "The plate's file says 24 frames a second; the guide is 24.",
      "The plate has 144 frames: the last 13 (from frame 132) are not used.",
      "The plate was resized once from 720 by 1280 to the guide's 1080 by 1920 with ffmpeg's bicubic scaler. No model.",
    ]);
  });

  it("resizes a plate of another size once, names the filter, and leaves one of the guide's size alone", () => {
    const up = pair().conform.resize;
    expect(up).toEqual({ resized: true, from: [720, 1280], to: [1080, 1920], scale: [1.5, 1.5], shape_change: 0, filter: "bicubic", by: "ffmpeg's scaler, once, in the decode" });
    const same = pair({ plate: plate({ width: 1080, height: 1920, frames: 131 }) }).conform;
    expect(same.resize).toMatchObject({ resized: false, filter: null, by: null });
    expect(same.said[2]).toBe("The plate has 131 frames: all of them are used.");
    expect(same.said[3]).toBe("The plate is the guide's own size, 1080 by 1920: it was not resized.");
    expect(same.tail_unused).toBe(0);
  });

  it("refuses a plate shorter than the guide: nothing is held, looped or stretched", () => {
    const got = pair({ plate: plate({ frames: 120 }) });
    expect(got.ok).toBe(false);
    expect(got.error).toContain("the plate has 120 frames and the guide needs plate frames 1 to 131");
    expect(got.error).toContain("does not hold, loop or stretch a plate");
  });

  it("stops on a plate at another frame rate, with both numbers and the two ways to say how to pair it", () => {
    const got = pair({ plate: plate({ fps: 30, frames: 180 }) });
    expect(got.ok).toBe(false);
    expect(got.error).toContain("the plate is 30 frames a second and the guide is 24");
    expect(got.error).toContain("not retimed in silence");
    expect(got.error).toContain(`frame_map "index"`);
    expect(got.error).toContain("plays at 0.8 of its own speed");
    expect(got.error).toContain(`"nearest"`);
    expect(got.error).toContain("plate frames are dropped");
    expect(pair({ plate: plate({ fps: 12 }) }).error).toContain("plate frames are repeated");
    const unread = pair({ plate: plate({ fps: null }) });
    expect(unread.error).toContain("gives no frame rate that reads");
    expect(unread.error).not.toContain("nearest");
  });

  it("takes 23.976 as the guide's own rate", () => {
    const got = pair({ plate: plate({ fps: 23.976 }) });
    expect(got.ok).toBe(true);
    expect(got.conform.map).toBe("index");
    expect(got.conform.speed).toBe(1);
    expect(pair({ plate: plate({ fps: 24.06 }) }).ok).toBe(false);
  });

  it("pairs a 30 fps plate by frame number when the job says index, and says the speed", () => {
    const got = pair({ plate: plate({ fps: 30, frames: 180 }), frameMap: "index" });
    expect(got.ok).toBe(true);
    expect(got.conform.frames.slice(0, 4)).toEqual([1, 2, 3, 4]);
    expect(got.conform.speed).toBeCloseTo(0.8, 10);
    expect(got.conform.tail_unused).toBe(49);
    expect(got.conform.map_from).toBe(`frame_map "index", given with the job`);
    expect(got.conform.said).toContain(`Paired by frame number (frame_map "index"), the plate plays at 0.8 of its own speed. No frame was dropped, repeated or blended.`);
    const unread = pair({ plate: plate({ fps: null }), frameMap: "index" });
    expect(unread.ok).toBe(true);
    expect(unread.conform.said).toContain(`It was paired by frame number because the job said so (frame_map "index").`);
  });

  it("pairs a 30 fps plate by the nearest frame in time when the job says nearest, and lists what was dropped", () => {
    const got = pair({ plate: plate({ fps: 30, frames: 180 }), frameMap: "nearest", frames: 9 });
    expect(got.ok).toBe(true);
    const c = got.conform;
    expect(c.map).toBe("nearest");
    // guide frame n is at (n - 1) / 24 s: plate frame round((n - 1) * 30 / 24) + 1
    expect(c.frames).toEqual([1, 2, 4, 5, 6, 7, 9, 10, 11]);
    expect(c.dropped).toEqual([[3, 3], [8, 8]]);
    expect([c.dropped_count, c.repeated_count, c.last, c.speed]).toEqual([2, 0, 11, 1]);
    expect(c.said[0]).toContain("2 of them dropped and 0 guide frames repeating the frame before");
  });

  it("repeats frames of a slower plate under nearest, and says which guide frames repeat", () => {
    const got = pair({ plate: plate({ fps: 12, frames: 60 }), frameMap: "nearest", frames: 6 });
    expect(got.conform.frames).toEqual([1, 2, 2, 3, 3, 4]);
    expect(got.conform.repeated).toEqual([[3, 3], [5, 5]]);
    expect(got.conform.repeated_count).toBe(2);
  });

  it("refuses nearest with no clock, a plate too short for the pairing, and a pairing past the decode limit", () => {
    expect(pair({ plate: plate({ fps: null }), frameMap: "nearest" }).error).toContain(`"nearest" has no clock to go by`);
    const short = pair({ plate: plate({ fps: 30, frames: 150 }), frameMap: "nearest" });
    expect(short.error).toContain("the guide needs plate frames 1 to 164");
    const long = pair({ plate: plate({ fps: 120, frames: 9000 }), frameMap: "nearest", frames: 480 });
    expect(long.error).toContain("1200 is the most one mask-in decodes");
  });

  it("nearest on a plate already at the guide's rate is the plain pairing", () => {
    const got = pair({ frameMap: "nearest" });
    expect(got.conform.map).toBe("index");
    expect(got.conform.dropped_count).toBe(0);
  });

  it("refuses a plate of another shape: nothing is cropped, padded or stretched", () => {
    const got = pair({ plate: plate({ width: 1280, height: 720 }) });
    expect(got.ok).toBe(false);
    expect(got.error).toContain("the plate is 1280 by 720 and the guide is 1080 by 1920: not the same shape");
    expect(pair({ plate: plate({ width: 720, height: 1264 }) }).ok).toBe(false);
    // inside 1% (a size rounded to even numbers) it is resized, and the change of shape is said
    const near = pair({ plate: plate({ width: 718, height: 1280 }) });
    expect(near.ok).toBe(true);
    expect(near.conform.said[3]).toContain("which changes its shape by 0.28%");
  });

  it("refuses what is not a plate or not a guide", () => {
    expect(worker.plateConform().ok).toBe(false);
    expect(pair({ plate: null }).error).toContain("not a video whose frames and size could be read");
    expect(pair({ plate: plate({ frames: 0 }) }).ok).toBe(false);
    expect(pair({ frames: 0 }).ok).toBe(false);
    expect(pair({ frameMap: "blend" }).error).toContain("frame_map must be one of index, nearest");
  });
});

describe("what a mask-in keeps and says", () => {
  it("keeps five stills: first, middle, last, his head at the closest frame, and that crop with what the outline step touched marked", () => {
    expect(worker.maskInStills(131)).toEqual([
      { label: "first", frame: 1, file: "still_first.png" },
      { label: "middle", frame: 66, file: "still_middle.png" },
      { label: "last", frame: 131, file: "still_last.png" },
      { label: "head_closest", frame: null, file: "still_head_closest.png" },
      { label: "head_outline_touched", frame: null, file: "still_head_closest_outline_touched.png" },
    ]);
    expect(worker.MASK_IN_TOUCHED_STILL).toBe("still_head_closest_outline_touched.png");
  });

  it("says the proof in the headline of a clean report, as exactly what was compared and what it does not cover", () => {
    const report = {
      frames: 131,
      plate: pair({ plate: plate({ frames: 131, width: 1080, height: 1920 }) }).conform,
      person: { angle: { warn_frames: [], behind_frames: [], warn_past: 20, most: 4 }, absent_frames: [], take: { held_frames: [] } },
      matte: { not_solid_frames: [], no_core_frames: [], proof_core_px: Array.from({ length: 131 }, (_, n) => (n === 0 ? 9000 - 130 * 60 : 60)) },
      proof: { levels: 0, pixels: 9000, erode_px_least: 30, erode_px_most: 30 },
      finish: { settings: { edge_colour: 3, wrap: 0 }, core_change: { levels: 0 }, grain: { applied: true } },
      left_out: [],
    };
    expect(worker.maskInVerdict(report)).toEqual({
      tone: "ok",
      headline:
        "He is laid over the plate on 131 frames. Proof: deep inside his matte (alpha 1, eroded 30 px, past the outline finish's reach; 9000 pixels on 131 of 131 frames) the pre-grain frames read back from disk differ from the card pass's frames by 0 of 255 levels; the card pass sized and positioned his take to follow the camera, which resamples it once, the outline finish changed nothing inside the 3 px solid core, and one grain and one encode follow.",
      lines: [],
    });
    // no grain: the sentence says so; a range of erosions is said as a range
    expect(worker.maskInProofLine({ ...report, proof: { levels: 0, pixels: 9000, erode_px_least: 22, erode_px_most: 38 }, finish: { ...report.finish, grain: { applied: false } } })).toContain("eroded 22 to 38 px");
    expect(worker.maskInProofLine({ ...report, finish: { ...report.finish, grain: { applied: false } } })).toMatch(/and one encode follows\.$/);
    // it never says more than was compared
    expect(worker.maskInVerdict(report).headline).not.toMatch(/his own take|the picture|the frames it wrote|his card to the level/i);
    for (const text of [worker.maskInVerdict(report).headline, worker.MASK_IN_HIS_PIXELS_LINE, worker.MASK_IN_CARD_LINE]) {
      expect(text).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat/i);
    }
    expect(worker.maskInVerdict(null).tone).toBe("none");
  });

  it("says in the proof sentence on how many frames anything was checked, and keeps the line for the rest (N1)", () => {
    const report = {
      frames: 3,
      person: { angle: { warn_frames: [], behind_frames: [], warn_past: 20, most: 4 }, absent_frames: [], take: { held_frames: [] } },
      matte: { not_solid_frames: [], no_core_frames: [[2, 3]], proof_core_px: [412, 0, 0] },
      proof: { levels: 0, pixels: 412, erode_px_least: 30, erode_px_most: 38 },
      finish: { settings: { edge_colour: 3, wrap: 0.15 }, core_change: { levels: 0 }, grain: { applied: false } },
      left_out: [],
    };
    expect(worker.maskInProofFrames(report)).toEqual({ checked: 1, frames: 3 });
    expect(worker.maskInProofLine(report)).toMatch(/^Proof: deep inside his matte \(alpha 1, eroded 30 to 38 px, past the outline finish's reach; 412 pixels on 1 of 3 frames\) the pre-grain frames read back from disk differ from the card pass's frames by 0 of 255 levels;/);
    const got = worker.maskInVerdict(report);
    expect(got.headline).toContain("412 pixels on 1 of 3 frames");
    expect(got.lines).toEqual(["On 2 of 3 frames no part of his matte is solid past the reach of the outline finish, so the proof had nothing to check there."]);
    // a report that does not hold the count for every frame does not guess one
    expect(worker.maskInProofLine({ ...report, matte: {} })).toContain("412 pixels on ? of 3 frames");
    expect(worker.maskInProofFrames({ frames: 3, matte: { proof_core_px: [1, 2] } })).toEqual({ checked: null, frames: 3 });
  });

  it("words the worker's own report as it words AVT's kept one: the grain and the cut to black are read in both shapes (N3)", () => {
    // the worker's report: the grain's own record with no `applied`, and the cut as a pair for every frame
    const raw = {
      frames: 3,
      person: { angle: { warn_frames: [], behind_frames: [], warn_past: 20, most: 4 }, absent_frames: [], take: { held_frames: [] } },
      matte: { not_solid_frames: [], no_core_frames: [], proof_core_px: [500, 480, 510], cut_to_black: { px: [[10, 900], [600, 1000], [20, 950]], worst_share: 0.6, worst_frame: 2, warn_past: 0.25 } },
      proof: { levels: 0, pixels: 1490, erode_px_least: 30, erode_px_most: 30 },
      finish: {
        settings: { edge_colour: 3, wrap: 0.15, grain: 1.7 },
        core_change: { levels: 20, frame: 3, pixels: 100, core_px: 4000, depth_px: 21.2 },
        grain: { file: "finished.mp4", by: "film_grain.py, unchanged", strength: 1.7, size_px_at_3840: 0.9, size_px_here: 0.3, vignette: 0 },
      },
      left_out: [],
    };
    const kept = { ...raw, matte: { ...raw.matte, cut_to_black: { ...raw.matte.cut_to_black, dark: 600, edge: 1000 } }, finish: { ...raw.finish, grain: { applied: true, strength: 1.7 } } };
    const [fromRaw, fromKept] = [worker.maskInVerdict(raw), worker.maskInVerdict(kept)];
    expect(fromRaw).toEqual(fromKept);
    expect(fromRaw.headline).toMatch(/and one grain and one encode follow\. 2 things to know\.$/);
    expect(fromRaw.lines[0]).toContain("on frame 2, 600 of 1000 pixels of his soft edge beside his body are near black");
    expect(fromRaw.lines.join(" ")).not.toMatch(/0 of 0 pixels/);
    expect(worker.maskInHisPixels(raw)).toEqual(worker.maskInHisPixels(kept));
    expect(JSON.stringify(worker.maskInHisPixels(raw))).toMatch(/grain/i);
    // the worker's report with the grain off says so, in both readers
    const off = { ...raw, finish: { ...raw.finish, settings: { ...raw.finish.settings, grain: 0 }, grain: { applied: false } } };
    expect(worker.maskInProofLine(off)).toMatch(/and one encode follows\.$/);
    expect(worker.maskInHisPixels(off)).toEqual(worker.maskInHisPixels({ ...kept, finish: { ...kept.finish, settings: off.finish.settings, grain: { applied: false } } }));
    // a cut whose counts the report does not hold is not worded as 0 of 0
    const bare = { ...raw, matte: { ...raw.matte, cut_to_black: { worst_share: 0.6, worst_frame: 2, warn_past: 0.25 } } };
    expect(worker.maskInVerdict(bare).lines[0]).toContain("on frame 2, ? of ? pixels");
  });

  it("lists what to know, each as what was measured", () => {
    const report = {
      frames: 131,
      plate: { ...pair().conform, colour: { space: null, range: null, tagged: false, assumed: "bt709", height: 1280 } },
      person: { angle: { warn_frames: [[100, 131]], behind_frames: [], warn_past: 20, most: 31.2 }, absent_frames: [[1, 2]], take: { held_frames: [[130, 131]] } },
      matte: { not_solid_frames: [[5, 9]], least_solid_share: 0.912, no_core_frames: [[7, 7]], cut_to_black: { worst_share: 0.6, warn_past: 0.25, worst_frame: 4, dark: 600, edge: 1000 } },
      proof: { levels: 0, pixels: 9000, erode_px_least: 30, erode_px_most: 30, body: { levels: 14 } },
      finish: { settings: { edge_colour: 3, wrap: 0.15 }, core_change: { levels: 20, frame: 6, pixels: 1790, core_px: 7794, depth_px: 21.24 }, grain: { applied: true } },
      head_still: { outline_touched: { pixels: 1981, pixels_inside: 36 } },
      inputs: { take: { fps: 30, colour: { space: null, range: null, tagged: false, assumed: null, height: 480 }, derived_from: { method: "placed-take", asset_id: TAKE, parent: false } } },
      left_out: ["guard"],
    };
    const got = worker.maskInVerdict(report);
    expect(got.tone).toBe("warn");
    expect(got.lines).toEqual([
      "The plate's last 13 frames are not used: it is longer than the guide.",
      "The plate was resized once from 720 by 1280 to 1080 by 1920 (bicubic). No model.",
      "The take's file does not say which colour matrix it was written with. It is under 720 pixels high, so ffmpeg's own reading of an untagged file (BT.601) was used, the way a browser reads such a file. If its colour is off beside the asset as it plays, export it tagged.",
      "The plate's file does not say which colour matrix it was written with. It was decoded as BT.709 because it is 1280 pixels high (720 or more), the way a browser reads such a file. If its colour is off beside the asset as it plays, export it tagged.",
      "The take on this card is already a placed copy of the original; this job resamples it once more.",
      "The card is seen from more than 20 degrees off its front on 32 of 131 frames (most 31.2 degrees). A card is one flat view of the take: it reads only near its front.",
      "His card is not in the picture on 2 of 131 frames (1 to 2).",
      "His matte is not fully solid inside him on 5 of 131 frames (at the least 91.2% of his body is alpha 1): the plate shows through his body there by up to 14 of 255 levels. The matte was used as it came.",
      "On 1 of 131 frames no part of his matte is solid past the reach of the outline finish, so the proof had nothing to check there.",
      "His take looks cut to black outside a hard outline while its matte is soft: on frame 4, 600 of 1000 pixels of his soft edge beside his body are near black where the body next to them is not. With edge colour from inside on, those edge pixels take the colour of his own neighbouring pixels. With edge_colour at 0 they show as a dark rim round him.",
      "The outline finish changed his card's pixels inside the 3 px solid core of his matte by up to 20 of 255 levels: 1790 of 7794 core pixels on frame 6, reaching 21.2 px inside his outline. That is the light wrap's band, and the proof is taken deeper than that. With the wrap at 0 nothing inside the core changes.",
      "The outline step touched 36 pixels inside him in the head crop (of 1981 touched there): parts of his matte under alpha 0.98 that are not his outer edge, such as an ear, an earring or glasses, took the colour of his own neighbouring pixels. Look at the marked head still (still_head_closest_outline_touched.png).",
      "The take's last frame is held for 2 frames.",
      "The take is 30 frames a second and a guide is 24. This mask-in said to pair it by frame number (take_frame_map \"index\"): the card shows one take frame on each guide frame, so the take plays at 0.80 of its own speed.",
      "The guide's other people are not drawn by a mask-in: guard.",
    ]);
    expect(got.headline).toContain("the outline finish changed up to 20 of 255 levels in a band 21.2 px inside his outline");
    expect(got.headline).toContain("15 things to know.");
    expect(got.lines.join(" ")).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat/i);
    // with edge colour off, the cut to black is said as what shows
    const off = worker.maskInVerdict({ ...report, finish: { ...report.finish, settings: { edge_colour: 0, wrap: 0.15 } } });
    expect(off.lines.join(" ")).toContain("edge_colour is 0, so they show as a dark rim round him.");
    // a derived take that is not a placed copy is said for what its row says, and a row that says nothing adds no line
    const other = worker.maskInVerdict({ ...report, inputs: { take: { derived_from: { method: "conform-24", asset_id: TAKE, parent: false } } } });
    expect(other.lines.join(" ")).toContain("The take on this card is already a copy made from another asset (its row says: conform-24); if that copy was resized or placed, his pixels were resampled then, and this job resamples it once more.");
    expect(worker.maskInVerdict({ ...report, inputs: { take: {} } }).lines.join(" ")).not.toMatch(/already a/);
  });

  it("says what the job did to his pixels, once: no model, resampled once, the outline band as measured", () => {
    const his = worker.maskInHisPixels({ finish: { settings: { edge_colour: 3, wrap: 0.15 }, core_change: { levels: 20, frame: 6, pixels: 1790, core_px: 7794, depth_px: 21.24 }, grain: { applied: true } } });
    expect(his).toMatchObject({ model: "no model touches him and nothing of him is generated", resampled_times: 1, outline: "edge pixels take the colour of his own neighbouring pixels; a light wrap of the blurred plate goes on his edge band" });
    expect(his.changed_by_the_finish).toContain("by up to 20 of 255 levels in a band reaching 21.2 px inside his outline (1790 of 7794 pixels of the 3 px solid core on frame 6)");
    expect(his.then).toMatch(/^one film grain over the whole frame, then one encode/);
    const off = worker.maskInHisPixels({ finish: { settings: { edge_colour: 0, wrap: 0 }, core_change: { levels: 0 }, grain: { applied: false } } });
    expect(off).toMatchObject({ outline: "the outline step is off", resampled_times: 1 });
    expect(off.changed_by_the_finish).toMatch(/^the outline step changed no pixel inside the 3 px solid core/);
    expect(off.then).toMatch(/^one encode, with no grain/);
    expect(worker.MASK_IN_HIS_PIXELS_LINE).toMatch(/^No model touches him and nothing of him is generated\. His take is resampled once by this job \(the card pass\)\./);
  });
});

describe("a take that is not at the guide's rate (H1)", () => {
  it("stops in a plain sentence, 23.976 counting as 24, unless the job says to pair it by frame number", () => {
    expect(worker.maskInTakeRate({ fps: 24 })).toEqual({ ok: true, fps: 24, same: true, speed: 1 });
    expect(worker.maskInTakeRate({ fps: 23.976 })).toMatchObject({ ok: true, same: true });
    expect(worker.maskInTakeRate({ fps: 24.06 }).ok).toBe(false);
    const thirty = worker.maskInTakeRate({ fps: 30 });
    expect(thirty.ok).toBe(false);
    expect(thirty.error).toBe(
      `his take is 30 frames a second and a guide is 24. A card shows one take frame on each guide frame, and a take is not retimed in silence (it would play at 0.8 of its own speed, and his mouth would leave the song). Export the take at 24 frames a second, make its matte from that very file, and save the guide with them; or queue the mask-in again with take_frame_map "index" to pair the take by frame number as it is.`,
    );
    expect(worker.maskInTakeRate({ fps: 30, takeFrameMap: "index" })).toEqual({ ok: true, fps: 30, same: false, speed: 0.8 });
    expect(worker.maskInTakeRate({ fps: null }).error).toContain("his take gives no frame rate that reads");
    expect(worker.maskInTakeRate({ fps: null, takeFrameMap: "index" })).toEqual({ ok: true, fps: null, same: false, speed: null });
    expect(worker.maskInTakeRate({ fps: 30, takeFrameMap: "nearest" }).ok).toBe(false);
    expect(worker.maskInTakeRate().ok).toBe(false);
  });

  it("is an option of its own, kept only when it is given, and only \"index\"", () => {
    expect(worker.TAKE_FRAME_MAPS).toEqual(["index"]);
    expect(worker.validateMaskInOptions({ take_frame_map: "index" }).options).toEqual({ frame_map: null, take_frame_map: "index", finish: { ...worker.MASK_IN_FINISH } });
    expect("take_frame_map" in worker.validateMaskInOptions({}).options).toBe(false);
    expect("take_frame_map" in worker.validateMaskInOptions({ take_frame_map: null }).options).toBe(false);
    expect(worker.validateMaskInOptions({ take_frame_map: "nearest" }).ok).toBe(false);
    expect(worker.validateMaskInOptions({ take_frame_map: 1 }).ok).toBe(false);
  });
});

describe("the note is counted the way the SQL door counts it (M6)", () => {
  it("counts characters as char_length does: code points, not UTF-16 units", () => {
    // 400 characters outside the basic plane are 800 UTF-16 units: the door stores it, so this accepts it
    const wide = "\u{1F3AC}".repeat(400);
    expect(wide.length).toBe(800);
    expect(worker.validateMaskInOptions({ note: wide })).toMatchObject({ ok: true, options: { note: wide } });
    expect(worker.validateMaskInOptions({ note: `${wide}x` }).errors).toEqual(["options.note must be text of 400 characters or fewer"]);
    expect(worker.validateMaskInOptions({ note: "a".repeat(400) }).ok).toBe(true);
    expect(worker.validateMaskInOptions({ note: "a".repeat(401) }).ok).toBe(false);
    // the door as the newest migration leaves it
    const sql = readFileSync("supabase/migrations/20261212120000_mask_in_shadow_base.sql", "utf8");
    expect(sql).toContain(`char_length(v_options ->> 'note') > ${worker.MASK_IN_LIMITS.noteChars}`);
    expect(sql).not.toMatch(/octet_length\(v_options ->> 'note'\)|(?<!char_)length\(v_options ->> 'note'\)/);
  });
});

describe("how deep the proof is taken, and how the card pass filters his take: one set of numbers with the Python", () => {
  const comp = readFileSync("workers/blender/mask_in_comp.py", "utf8");
  const cardPass = readFileSync("workers/blender/mask_in.py", "utf8");
  const pyNumber = (text: string, name: string) => Number((text.match(new RegExp(`^${name} = ([0-9.]+)`, "m")) ?? [])[1]);

  it("reaches as far as the composite's own arithmetic: nothing with the wrap off, and past the wrap's band with it on (B1)", () => {
    const on = { ...worker.MASK_IN_FINISH };
    // the numbers mask_in_comp_test.py holds finish_reach to, scale by scale
    expect([0.2, 0.5, 1, 1.26, 2].map((scale) => worker.maskInFinishReach(on, scale))).toEqual([10, 17, 29, 37, 53]);
    expect(worker.maskInProofErode(on, 1)).toBe(30);
    expect(worker.maskInFinishReach({ ...on, wrap: 0 }, 1)).toBe(0);
    // edge colour reaches no pixel that is alpha 1: with the wrap off the proof is taken on the plain 3 px core
    expect(worker.maskInProofErode({ ...on, wrap: 0 }, 3)).toBe(worker.MASK_IN_CORE_ERODE_PX);
    expect(worker.maskInProofErode(on, null)).toBe(3);
    expect(worker.MASK_IN_CORE_ERODE_PX).toBe(3);
    expect(pyNumber(comp, "CORE_ERODE_PX")).toBe(worker.MASK_IN_CORE_ERODE_PX);
    expect(pyNumber(comp, "PROOF_MARGIN_PX")).toBe(worker.MASK_IN_PROOF_MARGIN_PX);
    expect(pyNumber(comp, "FINE_BLUR")).toBe(0.6);
    expect(comp).toContain(`HEAD_STILL_TOUCHED = "${worker.MASK_IN_TOUCHED_STILL}"`);
  });

  it("filters the card pass by his size on screen: the narrowest at 1:1 and over, widening to 1.5 px where it would alias, never \"Closest\" (H3)", () => {
    expect(worker.MASK_IN_CARD.interpolation).toBe("Linear");
    expect(cardPass).toContain(`CARD_INTERPOLATION = "${worker.MASK_IN_CARD.interpolation}"`);
    expect(pyNumber(cardPass, "FILTER_NARROW")).toBe(worker.MASK_IN_CARD.narrow);
    expect(pyNumber(cardPass, "FILTER_WIDE")).toBe(worker.MASK_IN_CARD.wide);
    expect(pyNumber(cardPass, "FILTER_WIDE_AT")).toBe(worker.MASK_IN_CARD.wideAt);
    expect(cardPass).not.toMatch(/interpolation = "Closest"/);
    expect([3, 1, 0.875, 0.75, 0.5, null].map((scale) => worker.maskInCardFilter(scale))).toEqual([0.01, 0.01, 0.755, 1.5, 1.5, 1.5]);
    // the measured numbers are the Python's own, which mask_in_test.py holds to renders
    const measured = JSON.parse((cardPass.match(/^CARD_RESAMPLE_MEASURED = (\{[\s\S]*?^\})/m) ?? [])[1] ?? "null");
    expect(measured).not.toBeNull();
    for (const key of ["at_1_to_1", "at_0.5"]) expect(worker.MASK_IN_CARD.measured[key]).toEqual(measured[key]);
    // and the line a person reads says those numbers
    const at = measured.at_1_to_1;
    expect(worker.MASK_IN_CARD_LINE).toContain(`on the pixel grid his pixels come through to within 1 of 255 levels (it keeps ${Math.round(at.on_the_grid["1px"] * 100)}% of detail 1 pixel wide)`);
    // it claims no more of the filter than was measured (N2)
    expect(worker.MASK_IN_CARD_LINE).toContain("Shown between 0.75 and 1 of its own size, detail finer than the frame's pixels can shimmer as the card moves, and sharpness can breathe as a move crosses 1:1.");
    expect(worker.MASK_IN_CARD_LINE).not.toMatch(/does not alias|narrowest/);
    expect(worker.MASK_IN_CARD_LINE).toContain(`half a pixel off the grid it keeps ${Math.round(at.half_a_pixel_off["1px"] * 100)}% of detail 1 pixel wide, ${Math.round(at.half_a_pixel_off["2px"] * 100)}% of 2 pixels and ${Math.round(at.half_a_pixel_off["4px"] * 100)}% of 4`);
    expect(worker.MASK_IN_CARD_LINE).toContain("The picture is the guide's size and no larger.");
  });

  it("names an untagged file's matrix by its height, the rule worker.mjs already records (H2)", () => {
    expect(worker.UNTAGGED_BT709_HEIGHT).toBe(720);
    expect(worker.maskInColourRule({ space: null, height: 720 }).assumed).toBe("bt709");
    expect(worker.maskInColourRule({ space: null, height: 718 }).assumed).toBeNull();
    expect(worker.maskInColourRule({ space: "bt709", height: 2160 })).toEqual({ space: "bt709", range: null, tagged: true, assumed: null, height: 2160 });
    // a tag is a short plain word or it is no tag
    expect(worker.maskInColourRule({ space: "bt709; rm", height: 2160 })).toMatchObject({ space: null, tagged: false, assumed: "bt709" });
  });
});

describe("what a mask-in writes as words", () => {
  it("writes frame stretches as words", () => {
    expect(worker.maskInRanges([3, 4, 5, 9])).toEqual([[3, 5], [9, 9]]);
    expect(worker.maskInRangeWords([[3, 5], [9, 9]])).toBe("3 to 5, 9");
    expect(worker.maskInRangeWords([[1, 1], [3, 3], [5, 5], [7, 7], [9, 9]])).toBe("1, 3, 5, 7, and 1 more");
  });
});

describe("an object of the plate drawn in front of him (options.occluder)", () => {
  const OCC = "00000000-0000-4000-8000-0000000000e1";
  it("is checked the same way in the worker and the edge function, with its feather and dilate filled in", () => {
    for (const m of [worker, edge]) {
      const got = m.validateMaskInOptions({ occluder: { matte_asset_id: OCC.toUpperCase() } });
      expect(got.ok).toBe(true);
      expect(got.options.occluder).toEqual({ matte_asset_id: OCC, feather: 1, dilate: 0 });
      expect(m.validateMaskInOptions({ occluder: { matte_asset_id: OCC, feather: 2.5, dilate: 3 } }).options.occluder).toEqual({ matte_asset_id: OCC, feather: 2.5, dilate: 3 });
      // left out, the options carry no occluder at all
      expect(m.validateMaskInOptions({}).options).not.toHaveProperty("occluder");
    }
    expect(worker.MASK_IN_OCCLUDER_BOUNDS).toEqual({ feather: [0, 8], dilate: [0, 6] });
  });

  it("is refused in words: no id, an unknown field, a feather or dilate out of bounds, a dilate that is not whole, not a record", () => {
    const errors = (raw: unknown) => (worker.validateMaskInOptions({ occluder: raw }) as { ok: boolean; errors: string[] }).errors.join(" ");
    expect(errors({})).toMatch(/options\.occluder\.matte_asset_id must be the id of a project asset/);
    expect(errors({ matte_asset_id: "table" })).toMatch(/matte_asset_id/);
    expect(errors({ matte_asset_id: OCC, blur: 2 })).toMatch(/options\.occluder\.blur is not a field of an occluder\. They are: matte_asset_id, feather, dilate/);
    expect(errors({ matte_asset_id: OCC, feather: 9 })).toMatch(/feather must be a number from 0 to 8/);
    expect(errors({ matte_asset_id: OCC, feather: -1 })).toMatch(/feather/);
    expect(errors({ matte_asset_id: OCC, dilate: 7 })).toMatch(/dilate must be a whole number of pixels from 0 to 6/);
    expect(errors({ matte_asset_id: OCC, dilate: 1.5 })).toMatch(/dilate/);
    expect(errors("table")).toMatch(/options\.occluder must be a record/);
    expect(worker.validateMaskInOptions({ occluders: {} }).errors.join(" ")).toMatch(/The options are: frame_map, take_frame_map, finish, matte_shapes, relight, match, occluder, note/);
  });

  it("stands over its plate only with the plate's frame count and size, said with both numbers", () => {
    const p = { frames: 144, fps: 24, width: 720, height: 1280 };
    expect(worker.maskInOccluderFits({ occluder: { ...p }, plate: p })).toEqual({ ok: true });
    expect(worker.maskInOccluderFits({ occluder: { ...p, frames: 143 }, plate: p })).toMatchObject({ ok: false, error: expect.stringMatching(/^the occluder matte has 143 frames and the plate has 144\./) });
    expect(worker.maskInOccluderFits({ occluder: { ...p, width: 360, height: 640 }, plate: p })).toMatchObject({ ok: false, error: expect.stringMatching(/the occluder matte is 360 by 640 and the plate is 720 by 1280/) });
  });

  it("says it is a model's matte of the plate and a test, in the warning every report with one carries", () => {
    expect(worker.MASK_IN_OCCLUDER_WARNING).toMatch(/made by a model \(the take-matte job\) from the plate/);
    expect(worker.MASK_IN_OCCLUDER_WARNING).toMatch(/It is a test until the owner judges it\.$/);
    expect(worker.MASK_IN_OCCLUDER_LINE).toMatch(/A test until the owner judges it\.$/);
  });
});
