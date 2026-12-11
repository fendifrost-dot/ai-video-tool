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
    expect(worker.MASK_IN_FINISH).toEqual({ edge_colour: 3, edge_tween: 6, wrap: 0.15, grain: 1.7, grain_size: 0.9, vignette: 0 });
    const got = worker.validateMaskInOptions(undefined);
    expect(got).toEqual({ ok: true, errors: [], options: { frame_map: null, finish: { ...worker.MASK_IN_FINISH } } });
    expect(worker.validateMaskInOptions(null).ok).toBe(true);
    expect(worker.validateMaskInOptions({}).options).toEqual(got.options);
  });

  it("has no choke of the matte to ask for, and the wrap stops at 0.15", () => {
    expect(Object.keys(worker.MASK_IN_BOUNDS)).toEqual(["edge_colour", "edge_tween", "wrap", "grain", "grain_size", "vignette"]);
    expect(worker.validateMaskInOptions({ finish: { edge_choke: 0.15 } }).errors[0]).toContain("options.finish.edge_choke is not a number of the outline finish");
    expect(worker.validateMaskInOptions({ finish: { wrap: 0.5 } }).errors).toEqual(["options.finish.wrap must be between 0 and 0.15"]);
  });

  it("can each be set per render, and 0 switches a step off", () => {
    const got = worker.validateMaskInOptions({ finish: { edge_colour: 0, wrap: 0, grain: 0, vignette: 0.1 }, frame_map: "index", note: "draft 2" });
    expect(got.ok).toBe(true);
    expect(got.options).toEqual({ frame_map: "index", finish: { edge_colour: 0, edge_tween: 6, wrap: 0, grain: 0, grain_size: 0.9, vignette: 0.1 }, note: "draft 2" });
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
      [{ note: "n".repeat(3000) }, "The options are"],
    ] as [unknown, string][]) {
      const got = worker.validateMaskInOptions(raw);
      expect(got.ok, words).toBe(false);
      expect(got.errors.join(" | ")).toContain(words);
    }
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
  it("keeps four stills: first, middle, last, and his head at the closest frame", () => {
    expect(worker.maskInStills(131)).toEqual([
      { label: "first", frame: 1, file: "still_first.png" },
      { label: "middle", frame: 66, file: "still_middle.png" },
      { label: "last", frame: 131, file: "still_last.png" },
      { label: "head_closest", frame: null, file: "still_head_closest.png" },
    ]);
  });

  it("says the proof in the headline of a clean report", () => {
    const report = { frames: 131, plate: pair({ plate: plate({ frames: 131, width: 1080, height: 1920 }) }).conform, person: { angle: { warn_frames: [], behind_frames: [], warn_past: 20, most: 4 }, absent_frames: [], take: { held_frames: [] } }, matte: { not_solid_frames: [], no_core_frames: [] }, proof: { levels: 0, pixels: 9000 }, left_out: [] };
    expect(worker.maskInVerdict(report)).toEqual({ tone: "ok", headline: "He is laid over the plate on 131 frames. Inside the solid core of his matte the composite is his card to the level (0 of 255 apart, 9000 pixels checked).", lines: [] });
    expect(worker.maskInVerdict(null).tone).toBe("none");
  });

  it("lists what to know, none of which changed a pixel of him", () => {
    const report = {
      frames: 131,
      plate: pair().conform,
      person: { angle: { warn_frames: [[100, 131]], behind_frames: [], warn_past: 20, most: 31.2 }, absent_frames: [[1, 2]], take: { held_frames: [[130, 131]] } },
      matte: { not_solid_frames: [[5, 9]], least_solid_share: 0.912, no_core_frames: [] },
      proof: { levels: 0, pixels: 9000, body: { levels: 14 } },
      inputs: { take: { fps: 30 } },
      left_out: ["guard"],
    };
    const got = worker.maskInVerdict(report);
    expect(got.tone).toBe("warn");
    expect(got.lines).toEqual([
      "The plate's last 13 frames are not used: it is longer than the guide.",
      "The plate was resized once from 720 by 1280 to 1080 by 1920 (bicubic). No model.",
      "The card is seen from more than 20 degrees off its front on 32 of 131 frames (most 31.2 degrees). A card is one flat view of the take: it reads only near its front.",
      "His card is not in the picture on 2 of 131 frames (1 to 2).",
      "His matte is not fully solid inside him on 5 of 131 frames (at the least 91.2% of his body is alpha 1): the plate shows through his body there by up to 14 of 255 levels. The matte was used as it came.",
      "The take's last frame is held for 2 frames.",
      "The take is 30 frames a second and a guide is 24. The card shows one take frame on each guide frame, so the take plays at 0.80 of its own speed.",
      "The guide's other people are not drawn by a mask-in: guard.",
    ]);
    expect(got.headline).toContain("8 things to know.");
  });

  it("writes frame stretches as words", () => {
    expect(worker.maskInRanges([3, 4, 5, 9])).toEqual([[3, 5], [9, 9]]);
    expect(worker.maskInRangeWords([[3, 5], [9, 9]])).toBe("3 to 5, 9");
    expect(worker.maskInRangeWords([[1, 1], [3, 3], [5, 5], [7, 7], [9, 9]])).toBe("1, 3, 5, 7, and 1 more");
  });
});
