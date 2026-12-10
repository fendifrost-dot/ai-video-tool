import { describe, expect, it } from "vitest";
import { anyBuiltSetActive, builtSetBadge, builtSetBuild, builtSetState, type BuiltSetRow } from "./builtSetJob";

const PIXELS = 540 * 960;
const report = (over: Record<string, unknown> = {}) => ({
  rendered: true,
  scene: { objects: 344 },
  skipped: [],
  flat_materials: [],
  views: [{ name: "6547", width: 540, height: 960, pixels: PIXELS, object: PIXELS - 1000, sky: 1000, void: 0, inside: "" }],
  orbits: [{ name: "seat", frames: 96, width: 540, height: 960, pixels: PIXELS, void_frames: [], inside_frames: [] }],
  // the stored words are not read: the counts are
  verdict: { complete: true, words: "all good" },
  outputs: {
    bucket: "project-exports",
    preview: true,
    views: [{ name: "6547", path: "u/p/sets/s/j/view_6547.png", asset_id: "a1" }, { name: "", path: "x" }, { name: "lost" }],
    orbits: [{ name: "seat", path: "u/p/sets/s/j/orbit_seat.mp4", asset_id: "a2", frames: 96 }],
  },
  ...over,
});
const set = (over: Partial<BuiltSetRow> = {}): BuiltSetRow => ({ id: "s1", name: "Meditate terrace", status: "complete", plan_revision: 3, built_revision: 3, last_job_id: "j1", report: report(), ...over });

describe("what a built set's row says", () => {
  it("is a draft until it is built, and says which revision a stored build is of", () => {
    expect(builtSetState(null, null)).toEqual({ phase: "draft", active: false, line: "No plan yet." });
    expect(builtSetState(set({ status: "draft", built_revision: null, report: null, plan_revision: 1 }), null)).toEqual({ phase: "draft", active: false, line: "Plan revision 1 is saved and not built yet." });
    expect(builtSetState(set({ status: "draft", plan_revision: 4 }), null).line).toBe("Plan revision 4 is saved and not built yet. The build below is of revision 3.");
  });

  it("follows the build on the Studio and stops asking when it ends", () => {
    expect(builtSetState(set({ status: "queued" }), null)).toMatchObject({ phase: "queued", active: true, line: "Waiting for the Studio worker…" });
    expect(builtSetState(set({ status: "queued" }), { status: "rendering", progress: 0.1 })).toMatchObject({ phase: "building", line: "The Studio is building the set (10%)…" });
    expect(builtSetState(set({ status: "building" }), { status: "rendering", progress: 0.424 })).toMatchObject({ phase: "building", active: true, line: "The Studio is building the set (42%)…" });
    expect(builtSetState(set({ status: "building" }), { status: "rendering", progress: 0 }).line).toBe("The Studio is building the set…");
    expect(builtSetState(set({ status: "building" }), { status: "complete" })).toMatchObject({ phase: "building", active: true, line: "The Studio has finished building; saving the result…" });
    // the job can stop before the set's row hears of it
    expect(builtSetState(set({ status: "building" }), { status: "failed", error: "Failed. Blender could not start" })).toEqual({ phase: "failed", active: false, line: "Failed. Blender could not start." });
    expect(builtSetState(set({ status: "queued" }), { status: "cancelled" })).toMatchObject({ phase: "failed", active: false, line: "Failed. The build was cancelled. Build it again." });
    expect(builtSetState(set({ status: "failed", error: "Failed. The set was not built: objects[3].material names no material. Change the plan on Setup, save it and build again." }), null).line).toBe(
      "Failed. The set was not built: objects[3].material names no material. Change the plan on Setup, save it and build again.",
    );
    expect(builtSetState(set({ status: "failed", error: null }), null).line).toBe("Failed. The Studio gave no reason. Build it again.");
    expect(builtSetState(set({ status: "complete" }), null)).toMatchObject({ phase: "complete", active: false });
    expect(builtSetState(set({ status: "incomplete" }), null)).toMatchObject({ phase: "incomplete", active: false, line: "Built, and incomplete. The lines below say where." });
    expect(anyBuiltSetActive([set(), set({ status: "building" })], () => null)).toBe(true);
    expect(anyBuiltSetActive([set(), set({ status: "draft" }), set({ status: "failed" })], () => null)).toBe(false);
    expect(anyBuiltSetActive([set({ status: "building" })], () => ({ status: "failed" }))).toBe(false);
    expect([builtSetBadge("draft"), builtSetBadge("queued"), builtSetBadge("building"), builtSetBadge("complete"), builtSetBadge("incomplete"), builtSetBadge("failed")]).toEqual(["not built", "waiting", "building", "no void seen", "incomplete", "failed"]);
  });
});

describe("what a stored build shows", () => {
  it("is nothing until a build has finished", () => {
    expect(builtSetBuild(null)).toBeNull();
    expect(builtSetBuild(set({ report: null }))).toBeNull();
    expect(builtSetBuild(set({ built_revision: null }))).toBeNull();
  });

  it("is complete only on the counts, with the pictures it left", () => {
    const got = builtSetBuild(set());
    expect(got).toMatchObject({ revision: 3, complete: true, frames: 97, voidPixels: 0, objects: 344, preview: true });
    expect(got?.lines).toEqual(["No void in 97 rendered frames: every pixel saw an object or the sky. The far ground counts as an object and closes most views, so this does not say the set is finished."]);
    // a picture with no name or no path is not shown
    expect(got?.views).toEqual([{ name: "6547", bucket: "project-exports", path: "u/p/sets/s/j/view_6547.png" }]);
    expect(got?.orbits).toEqual([{ name: "seat", bucket: "project-exports", path: "u/p/sets/s/j/orbit_seat.mp4", frames: 96 }]);
  });

  it("names the frames that show void, whatever words were stored", () => {
    const orbit = { name: "seat", frames: 96, width: 540, height: 960, pixels: PIXELS, void_frames: [{ frame: 40, void: 3 }, { frame: 41, void: 129_600 }], inside_frames: [{ frame: 50, object: "monastery" }] };
    const got = builtSetBuild(set({ status: "incomplete", report: report({ orbits: [orbit], skipped: [{ name: "rock", why: "a mesh file is not loaded yet" }] }) }));
    expect(got?.complete).toBe(false);
    expect(got?.voidPixels).toBe(129_603);
    expect(got?.lines).toEqual([
      "Orbit seat shows void in 2 of its 96 frames: 40 to 41. The worst is frame 41, with 25.0% of the picture.",
      "Orbit seat passes inside monastery on 1 of its 96 frames: 50. A camera inside an object does not show the set.",
      "1 object was not built: rock (a mesh file is not loaded yet).",
    ]);
    // a report with no frames in it measured nothing
    const none = builtSetBuild(set({ report: { outputs: {} } }));
    expect(none?.complete).toBe(false);
    expect(none?.lines).toEqual(["Nothing was rendered, so nothing was measured. Add a view or an orbit to the plan and build again."]);
    expect(none?.views).toEqual([]);
  });
});
