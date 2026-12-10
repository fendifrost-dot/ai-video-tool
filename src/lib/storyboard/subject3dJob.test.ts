import { describe, expect, it } from "vitest";
import { anySubject3dActive, subject3dReportLines, subject3dState, takeLabel, type Subject3dRow } from "./subject3dJob";

const FRONT = "bed41367-3059-4433-b9b3-37e7799c8141";
const SIDE = "1f0c2a55-8d3e-4a0b-9c57-2f6f1f0a7e10";
const OTHER = "7a9d5b0e-41c2-4f7d-8a11-0d3b6c9e2f44";
const names: Record<string, string> = { [FRONT]: "IMG_6547.MOV", [SIDE]: "IMG_6548.MOV", [OTHER]: "IMG_6549.MOV" };
const nameOf = (id: string) => names[id] ?? null;

// The shape subject3d_build.py writes and the worker API stores (its checked take records under `views`).
const report = {
  version: 1,
  sampleTimes: [20, 24, 28],
  profileFrom: SIDE,
  views: [
    { assetId: FRONT, role: "front", yawDeg: 2, yawFrom: "face", samples: 24, found: 24, faceReadable: 24, usedForProfile: false, profileSpread: 0.01 },
    { assetId: SIDE, role: "view", yawDeg: 88, yawFrom: "face", samples: 24, found: 24, faceReadable: 24, usedForProfile: true, profileSpread: 0.02 },
    { assetId: OTHER, role: "view", yawDeg: -40, yawFrom: "assumed", samples: 24, found: 22, faceReadable: 0, usedForProfile: false, profileSpread: null },
  ],
  depth: { assumedHeightM: 1.3, faceM: -0.38, chestM: -0.3, lapM: -0.12, backM: -0.55 },
  seam: { steepestStepM: 0.12, atHeight: 0.66, stretchAt15deg: 1.3 },
  crossCheck: [{ assetId: OTHER, frontDiff: 0.02 }],
  poseMismatch: [
    { assetId: SIDE, handsHeightMedianDiff: 0.003, handsHeightMaxDiff: 0.004, samples: 24 },
    { assetId: OTHER, handsHeightMedianDiff: 0.04, handsHeightMaxDiff: 0.09, samples: 22 },
  ],
  mouth: [
    { assetId: SIDE, readable: 24, agreement: 0.92 },
    { assetId: OTHER, readable: 0, agreement: null },
  ],
  back: { seatedBackView: false, note: "None of these views is from behind him. A camera that passes behind him has no real pixels to show there." },
  notes: ["The takes are separate performances. Only his shape is taken from the side view; his picture in a shot is always the front take's own pixels."],
};

const subject = (over: Partial<Subject3dRow> = {}): Subject3dRow => ({ id: "s1", name: "Him", status: "queued", front_asset_id: FRONT, view_asset_ids: [SIDE], build_render_id: "r1", ...over });

describe("a 3D subject's report, in plain words", () => {
  it("says where the depth came from, how deep he is, and what a moving camera will show", () => {
    expect(subject3dReportLines(report, nameOf)).toEqual([
      "Depth read from IMG_6548 (side view, 24 of 24 moments)",
      "IMG_6547: the front take, he was found in 24 of 24 moments",
      "IMG_6549: three-quarter view, angle assumed, he was found in 22 of 24 moments, his face cannot be read from here",
      "Face about 38 cm behind his shins, chest about 30 cm, lap about 12 cm, back about 55 cm",
      "Steepest step 12 cm at his lap: about 1.3× stretch at 15° off axis",
      "IMG_6548: hands sit where they do in the front take",
      "IMG_6549: hands sit 4% of his height away from where they are in the front take, up to 9% at one moment (pose differs)",
      "IMG_6548: his mouth moves in step with the front take (0.92 of 1)",
      "IMG_6549: his mouth cannot be read from this angle",
      "None of these views is from behind him. A camera that passes behind him has no real pixels to show there.",
      "The takes are separate performances. Only his shape is taken from the side view; his picture in a shot is always the front take's own pixels.",
    ]);
  });

  it("uses no word a director would have to look up", () => {
    expect(subject3dReportLines(report, nameOf).join(" ")).not.toMatch(/mesh|proxy|\bUV\b|vertex|geometry|displace/i);
  });

  it("says only what the report holds", () => {
    expect(subject3dReportLines({ depth: { faceM: 0.38, backM: 0.55 } })).toEqual(["Face about 38 cm behind his shins, back about 55 cm"]);
    // a depth stored as a negative number (behind his shins) reads the same; a tiny one is not "0 cm"
    expect(subject3dReportLines({ depth: { faceM: -0.38, backM: 0.004 } })).toEqual(["Face about 38 cm behind his shins, back under 1 cm"]);
    expect(subject3dReportLines({ depth: { backM: 0.55 } })).toEqual(["Back about 55 cm behind his shins"]);
    expect(subject3dReportLines({ seam: { steepestStepM: 0.12 } })).toEqual(["Steepest step 12 cm"]);
    expect(subject3dReportLines({ seam: { steepestStepM: 0.12, atHeight: "lap", stretchAt15deg: 1.25 } })).toEqual(["Steepest step 12 cm at his lap: about 1.3× stretch at 15° off axis"]);
    expect([0.1, 0.35, 0.7, 0.95].map((atHeight) => subject3dReportLines({ seam: { steepestStepM: 0.05, atHeight } })[0])).toEqual([
      "Steepest step 5 cm at his head",
      "Steepest step 5 cm at his chest",
      "Steepest step 5 cm at his lap",
      "Steepest step 5 cm at his shins",
    ]);
    expect(subject3dReportLines({ seam: { stretchAt15deg: 1.3 } })).toEqual(["About 1.3× stretch at 15° off axis"]);
    // the build's own sentence about his back is used when there is one; the page has its own for when there is not
    expect(subject3dReportLines({ back: { seatedBackView: true, note: "A view from behind him was given." } })).toEqual(["A view from behind him was given."]);
    expect(subject3dReportLines({ back: { seatedBackView: true } })).toEqual(["A take shows his back. It is used to measure his depth only: the relief shows his front take alone, so a camera cannot go behind him"]);
    expect(subject3dReportLines({ back: { seatedBackView: false, note: " " } })).toEqual(["No view from behind him was given. The relief shows his front take alone, so a camera cannot go behind him"]);
    expect(subject3dReportLines({ back: {} })).toEqual([]);
    // the build keeps how far apart the hands are, not which way: neither sign is read as higher or lower
    expect(subject3dReportLines({ poseMismatch: [{ assetId: OTHER, handsHeightMedianDiff: 0.06 }] }, nameOf)).toEqual(["IMG_6549: hands sit 6% of his height away from where they are in the front take (pose differs)"]);
    expect(subject3dReportLines({ poseMismatch: [{ assetId: OTHER, handsHeightMedianDiff: -0.06 }] }, nameOf)).toEqual(["IMG_6549: hands sit 6% of his height away from where they are in the front take (pose differs)"]);
    expect(subject3dReportLines({ poseMismatch: [{ assetId: OTHER, handsHeightMedianDiff: 0.001 }] }, nameOf)).toEqual(["IMG_6549: hands sit where they do in the front take"]);
    expect(subject3dReportLines({ mouth: [{ assetId: SIDE, readable: 4, agreement: null }] }, nameOf)).toEqual(["IMG_6548: his mouth can be read, but not in enough moments to compare with the front take"]);
    expect(subject3dReportLines({ mouth: [{ assetId: SIDE, readable: false }] }, nameOf)).toEqual(["IMG_6548: his mouth cannot be read from this angle"]);
    expect(subject3dReportLines({ mouth: [{ assetId: SIDE, readable: 20, agreement: 0.45 }] }, nameOf)).toEqual(["IMG_6548: his mouth moves only partly in step with the front take (0.45 of 1)"]);
    expect(subject3dReportLines({ mouth: [{ assetId: SIDE, readable: 20, agreement: -0.1 }] }, nameOf)).toEqual(["IMG_6548: his mouth does not move in step with the front take (-0.10 of 1). Check where this take sits on the song"]);
    // a face read in some moments only is said with its count; the older yes/no still reads
    // his face does not read from his side: the truest side view is named, the other's angle comes from his outline
    expect(subject3dReportLines({
      profileFrom: OTHER,
      views: [
        { assetId: OTHER, role: "view", yawDeg: 90, yawFrom: "assumed", samples: 24, found: 24, faceReadable: 8, usedForProfile: true },
        { assetId: SIDE, role: "view", yawDeg: 61.6, yawFrom: "outline", samples: 24, found: 24, faceReadable: 9, usedForProfile: false, cutByFrame: true },
      ],
    }, nameOf)).toEqual([
      "Depth read from IMG_6549 (the view square-on to his side, 24 of 24 moments)",
      "IMG_6548: side view (about 62° round, read off his outline), he was found in 24 of 24 moments, he runs off the edge of the frame, his face reads in 9 of 24 moments",
    ]);
    expect(subject3dReportLines({ views: [{ assetId: OTHER, role: "view", yawDeg: 70, samples: 24, found: 24, faceReadable: 9 }] }, nameOf)).toEqual(["IMG_6549: side view, he was found in 24 of 24 moments, his face reads in 9 of 24 moments"]);
    expect(subject3dReportLines({ views: [{ assetId: OTHER, faceReadable: false }] }, nameOf)).toEqual(["IMG_6549: his face cannot be read from here"]);
    // the angle is read off the number when the report gives no word for it
    expect(subject3dReportLines({ profileFrom: SIDE, views: [{ assetId: SIDE, yawDeg: -92, samples: 24, found: 20 }] }, nameOf)).toEqual(["Depth read from IMG_6548 (side view, 20 of 24 moments)"]);
    expect(subject3dReportLines({ profileFrom: SIDE, views: [{ assetId: SIDE, role: "three_quarter" }] }, nameOf)).toEqual(["Depth read from IMG_6548 (three quarter view)"]);
    expect(subject3dReportLines({ views: [{ assetId: OTHER, yawDeg: 175, usedForProfile: true }] }, nameOf)).toEqual(["IMG_6549: view from behind, also used for his depth"]);
    expect(subject3dReportLines({ views: [{ assetId: OTHER, role: "view", yawDeg: 8 }] }, nameOf)).toEqual(["IMG_6549: nearly the front view"]);
    // a take the page has no name for is still a sentence
    expect(subject3dReportLines({ profileFrom: SIDE })).toEqual(["Depth read from a take"]);
  });

  it("never crashes on a report that is missing, empty or the wrong shape", () => {
    for (const bad of [null, undefined, "", 7, [], {}, { views: "x", depth: 4, seam: [], poseMismatch: {}, mouth: [null, 3, {}], back: "no", notes: [null, 5, "  ", { a: 1 }] }]) {
      expect(subject3dReportLines(bad)).toEqual([]);
    }
    expect(subject3dReportLines({ depth: { faceM: "0.4", backM: Number.NaN }, views: [null, { assetId: 5 }], poseMismatch: [{ handsHeightMedianDiff: "x" }], notes: ["kept"] })).toEqual(["kept"]);
  });

  it("names a take without its file ending", () => {
    expect(takeLabel("IMG_6548.MOV")).toBe("IMG_6548");
    expect(takeLabel("take.final.mp4")).toBe("take.final");
    expect(takeLabel("IMG_6548")).toBe("IMG_6548");
    expect(takeLabel("")).toBe("a take");
    expect(takeLabel(null)).toBe("a take");
  });
});

describe("a 3D subject being built on the Studio", () => {
  it("waits, then reports progress", () => {
    expect(subject3dState(null, null)).toEqual({ phase: "queued", active: true, line: "Waiting for the Studio worker…" });
    expect(subject3dState(subject(), null)).toEqual({ phase: "queued", active: true, line: "Waiting for the Studio worker…" });
    expect(subject3dState(subject(), { status: "queued", progress: 0 })).toEqual({ phase: "queued", active: true, line: "Waiting for the Studio worker…" });
    expect(subject3dState(subject({ status: "building" }), { status: "rendering", progress: 0.42 })).toEqual({ phase: "building", active: true, line: "The Studio is measuring him (42%)…" });
    expect(subject3dState(subject({ status: "building" }), { status: "rendering", progress: null })).toEqual({ phase: "building", active: true, line: "The Studio is measuring him…" });
    // the job has started before the subject row says so
    expect(subject3dState(subject({ status: "queued" }), { status: "rendering", progress: 0.1 })).toMatchObject({ phase: "building", line: "The Studio is measuring him (10%)…" });
    expect(subject3dState(subject({ status: "building" }), null)).toMatchObject({ phase: "building", active: true, line: "The Studio is measuring him…" });
    expect(subject3dState(subject({ status: "building" }), { status: "rendering", progress: 7 })).toMatchObject({ line: "The Studio is measuring him (100%)…" });
    // the job is done and the subject row has not caught up: keep asking
    expect(subject3dState(subject({ status: "building" }), { status: "complete", progress: 1 })).toEqual({ phase: "building", active: true, line: "The Studio has finished measuring; saving the result…" });
  });

  it("says ready with one line of what was measured", () => {
    expect(subject3dState(subject({ status: "ready", report }), { status: "complete" }, nameOf)).toEqual({ phase: "ready", active: false, line: "Ready. Depth read from IMG_6548 (side view, 24 of 24 moments)." });
    expect(subject3dState(subject({ status: "ready", report: null }), null)).toEqual({ phase: "ready", active: false, line: "Ready." });
    // a ready subject stays ready whatever its old job row says
    expect(subject3dState(subject({ status: "ready" }), { status: "failed", error: "x" })).toMatchObject({ phase: "ready" });
  });

  it("passes a failure on in the Studio's own words, once", () => {
    expect(subject3dState(subject({ status: "failed", error: "Failed. No side view could be read. Add a take shot from his side, then build again." }), null)).toEqual({
      phase: "failed",
      active: false,
      line: "Failed. No side view could be read. Add a take shot from his side, then build again.",
    });
    expect(subject3dState(subject({ status: "failed", error: null }), { status: "failed", error: "Failed. IMG_6548.MOV: the view file could not be fetched from AVT (404)" })).toMatchObject({ line: "Failed. IMG_6548.MOV: the view file could not be fetched from AVT (404)" });
    expect(subject3dState(subject({ status: "failed", error: "  " }), null)).toMatchObject({ phase: "failed", line: "Failed. The Studio did not say why. Build it again." });
    // the job stopped and the subject row never heard: it is still a failure, and the page stops asking
    expect(subject3dState(subject({ status: "building" }), { status: "failed", error: "the build did not finish in 30 minutes and was stopped" })).toEqual({ phase: "failed", active: false, line: "Failed. the build did not finish in 30 minutes and was stopped" });
    expect(subject3dState(subject({ status: "queued" }), { status: "cancelled" })).toEqual({ phase: "failed", active: false, line: "Failed. The build was cancelled. Build it again." });
  });

  it("keeps the page asking only while one is still being built", () => {
    const jobs: Record<string, { status: string }> = { r1: { status: "rendering" } };
    const jobOf = (s: Subject3dRow) => (s.build_render_id ? jobs[s.build_render_id] : null);
    expect(anySubject3dActive([], jobOf)).toBe(false);
    expect(anySubject3dActive([subject({ status: "ready" }), subject({ status: "failed" })], jobOf)).toBe(false);
    expect(anySubject3dActive([subject({ status: "ready" }), subject({ status: "building" })], jobOf)).toBe(true);
    expect(anySubject3dActive([subject({ status: "queued", build_render_id: null })], jobOf)).toBe(true);
    expect(anySubject3dActive([subject({ status: "building", build_render_id: "gone" })], () => ({ status: "failed" }))).toBe(false);
  });
});
