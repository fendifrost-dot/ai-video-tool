import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as worker from "./setPlan.mjs";
import * as edge from "../../supabase/functions/_shared/setPlan.ts";

const fixture = () => JSON.parse(readFileSync("workers/blender/__fixtures__/meditate_terrace_plan.json", "utf8"));

const small = () => ({
  version: 1,
  name: "A small set",
  materials: { stone: { kind: "stone_flags", colour: [0.5, 0.5, 0.5] }, haze: { kind: "plain", colour: [0.7, 0.8, 0.9] } },
  objects: [{ name: "block", kind: "box", size: [1, 1, 1], material: "stone" }],
  sky: { sun: { elevation: 45, azimuth: 258, strength: 4, angle: 4 }, strength: 1 },
  ground: { level: -1, radius: 5000, material: "stone", horizon_material: "haze", horizon_top: 20 },
});

const errorsOf = (plan: unknown) => worker.validatePlan(plan).errors.join(" | ");

describe("a built set's plan is checked the same way in the worker and the edge function", () => {
  it("is one text in both places, after the edge copy's two header lines", () => {
    const mjs = readFileSync("workers/blender/setPlan.mjs", "utf8");
    const ts = readFileSync("supabase/functions/_shared/setPlan.ts", "utf8");
    const lines = ts.split("\n");
    expect(lines[0]).toBe("// Same rules as workers/blender/setPlan.mjs. setPlan.test.ts holds the two together.");
    expect(lines[1]).toBe("// @ts-nocheck");
    expect(lines.slice(2).join("\n")).toBe(mjs);
    expect(edge.LIMITS).toEqual(worker.LIMITS);
    expect(edge.validatePlan(fixture())).toEqual(worker.validatePlan(fixture()));
  });

  it("holds the same limits the Python build holds", () => {
    const got = JSON.parse(execFileSync("python3", ["-c", `
import json, sys
sys.path.insert(0, "workers/blender")
import set_geometry as G
print(json.dumps(dict(objects=G.MAX_OBJECTS, instances=G.MAX_INSTANCES, flags=G.MAX_FLAGS, flagsTotal=G.MAX_FLAGS_TOTAL,
  terrainCellsTotal=G.MAX_TERRAIN_CELLS_TOTAL, profilePoints=G.MAX_PROFILE_POINTS,
  textureSide=G.MAX_TEXTURE_SIDE, texturePixelsTotal=G.MAX_TEXTURE_PIXELS_TOTAL, textureBytesTotal=G.MAX_TEXTURE_BYTES_TOTAL,
  irregularFlagWeight=G.IRREGULAR_FLAG_WEIGHT, irregularJitter=G.IRREGULAR_MAX_JITTER,
  footprintPoints=G.MAX_FOOTPRINT_POINTS, segments=G.MAX_SEGMENTS, terrainCells=G.MAX_TERRAIN_CELLS, depth=G.MAX_DEPTH, version=G.VERSION, kinds=sorted(G.KINDS))))
`], { encoding: "utf8" }));
    const { version, kinds, ...limits } = got;
    expect(version).toBe(worker.PLAN_VERSION);
    expect(kinds).toEqual([...worker.OBJECT_KINDS].sort());
    for (const [key, value] of Object.entries(limits)) expect([key, (worker.LIMITS as Record<string, unknown>)[key]]).toEqual([key, value]);
  });

  it("counts the Meditate plan the way the Python build counts it", () => {
    const result = worker.validatePlan(fixture());
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    const python = JSON.parse(execFileSync("python3", ["-c", `
import json, sys
sys.path.insert(0, "workers/blender")
import set_geometry as G
print(json.dumps(G.check_plan(json.load(open("workers/blender/__fixtures__/meditate_terrace_plan.json")))))
`], { encoding: "utf8" }));
    expect([result.counts.objects, result.counts.instances]).toEqual(python);
    expect(result.counts).toMatchObject({ views: 4, orbits: 1, orbitFrames: 96 });
  });
});

describe("the Meditate terrace plan says what was measured", () => {
  const plan = fixture();
  const byName = (name: string) => plan.objects.find((o: { name: string }) => o.name === name);

  it("stands the four cameras and the orbit where the record puts them", () => {
    const views = Object.fromEntries(plan.views.map((v: { name: string }) => [v.name, v]));
    expect(views["6547"]).toMatchObject({ at: [-0.056, 2.63, 1.0], heading: 0, tilt: 0, focal: 1564.45, focal_width: 1080, horizon_row: 926 });
    expect(views["6548"]).toMatchObject({ at: [-1.054, 1.034, 0.222], heading: 40.53, tilt: 1.689 });
    expect(views["6549"]).toMatchObject({ heading: 79.2, tilt: 13.905 });
    expect(views["6549"].at[2]).toBe(0.682);
    expect(views["6550"]).toMatchObject({ heading: -29.47, tilt: -0.681, focal: 782.225 });
    expect(views["6550"].at[2]).toBe(0.271);
    // the two cameras with no recorded position stand 1.2 m from his seat, and the notes say so
    for (const name of ["6549", "6550"]) expect(Math.hypot(views[name].at[0], views[name].at[1] - 0.38)).toBeCloseTo(1.2, 3);
    expect(JSON.stringify(plan.notes.approximate)).toMatch(/6549.*no record/);
    expect(JSON.stringify(plan.notes.approximate)).toMatch(/6550.*no record/);
    expect(plan.orbits).toEqual([expect.objectContaining({ centre: [0, 0.38], radius: 2.2, height: 0.9, look_at_height: 0.8, frames: 96 })]);
  });

  it("puts the sun at 45 degrees and says the records disagree", () => {
    expect(plan.sky.sun.elevation).toBe(45);
    expect(plan.notes.sun).toMatch(/40 to 51 degrees/);
    expect(plan.notes.sun).toMatch(/disagree/);
  });

  it("lists the monks' places and models none of them", () => {
    expect(plan.notes.monks["row_at_y_minus_4.26"]).toEqual([[0.19, -4.26], [-0.43, -4.26], [-1.04, -4.26]]);
    expect(plan.notes.monks.single).toEqual([[0.92, -1.55]]);
    expect(plan.notes.monks.pair).toEqual([[-1.25, -1.32], [-1.35, -1.05]]);
    expect(JSON.stringify(plan.objects)).not.toMatch(/monk/i);
  });

  it("builds the measured things at the measured places", () => {
    expect(byName("terrace_floor")).toMatchObject({ kind: "paving", material: "flagstone" });
    expect(byName("rail_left_posts")).toMatchObject({ from: [1.08, -5.34, 0], spacing: 0.6 });
    expect(byName("rail_left_posts").child.children[0]).toMatchObject({ size: [0.12, 0.12, 0.95] });
    expect(byName("rail_left_posts").child.children[1]).toMatchObject({ kind: "sphere", radius: 0.085 });
    expect(byName("rail_back_posts")).toMatchObject({ from: [1.1, -5.34, 0], to: [-2.23, -5.34, 0], count: 7 });
    expect(byName("monastery")).toMatchObject({ kind: "extrude", height: 7 });
    expect(byName("monastery").footprint[0]).toEqual([-2.23, -5.34]);
    expect(byName("stupas")).toMatchObject({ from: [0.9, -5, 0], to: [-1.89, -5, 0], count: 2 });
    expect(byName("rack_L").at).toEqual([1.05, -3.4, 0]);
    expect(byName("rack_R").at).toEqual([-1.15, -3.4, 0]);
    expect(byName("cushion").at).toEqual([0.02, 0.1, 0]);
    expect(byName("cushion").children[0]).toMatchObject({ size: [0.66, 0.66, 0.11] });
    for (const name of ["flags_left_a", "flags_back", "flags_to_wall"]) {
      expect(byName(name).colours).toEqual(["flag_blue", "flag_white", "flag_red", "flag_green", "flag_yellow"]);
    }
    // the mountains leave +Y open: 45 to 135 degrees is not inside their arc
    expect(byName("mountains").arc).toEqual([135, 405]);
    // nothing is fetched from anywhere: no mesh and no texture file in this plan
    expect(JSON.stringify(plan)).not.toMatch(/"kind": ?"(mesh|pbr)"/);
    expect(JSON.stringify(plan)).not.toMatch(/https?:/);
  });
});

describe("the sky and the look of a set are the plan's", () => {
  const withSky = (sky: Record<string, unknown>, look?: unknown) => {
    const plan = small() as Record<string, unknown>;
    plan.sky = { sun: (plan.sky as Record<string, unknown>).sun, strength: 0.2, ...sky };
    if (look !== undefined) plan.look = look;
    return plan;
  };

  it("takes a physical sky, with or without its air, and a look", () => {
    expect(errorsOf(withSky({ kind: "physical" }))).toBe("");
    expect(errorsOf(withSky({ kind: "physical", air: 1, dust: 2.5, ozone: 1, altitude: 3600 }, { film: "agx", contrast: "medium", exposure: -0.5, bounce: true }))).toBe("");
    expect(errorsOf(withSky({ kind: "physical" }, {}))).toBe("");
  });

  it("a plan with no kind and no look is the two-colour sky it always was", () => {
    const plan = small();
    expect((plan.sky as Record<string, unknown>).kind).toBeUndefined();
    expect(errorsOf(plan)).toBe("");
    expect(errorsOf(withSky({ kind: "gradient", colour: [0.2, 0.4, 0.8], horizon_colour: [0.7, 0.8, 0.9] }))).toBe("");
  });

  it("refuses a field the chosen sky does not read, so a number is never silently ignored", () => {
    expect(errorsOf(withSky({ kind: "physical", colour: [0.2, 0.4, 0.8] }))).toMatch(/sky\.colour is not read by a physical sky/);
    expect(errorsOf(withSky({ kind: "gradient", colour: [0.2, 0.4, 0.8], horizon_colour: [0.7, 0.8, 0.9], dust: 2 }))).toMatch(/sky\.dust is read only when sky\.kind is "physical"/);
    expect(errorsOf(withSky({ kind: "hdri" }))).toMatch(/sky\.kind must be one of gradient, physical/);
    expect(errorsOf(withSky({ kind: "physical", dust: 11 }))).toMatch(/sky\.dust must be between 0 and 10/);
    expect(errorsOf(withSky({ kind: "physical", altitude: "3600" }))).toMatch(/sky\.altitude must be a number/);
  });

  it("refuses a look it does not know", () => {
    expect(errorsOf(withSky({ kind: "physical" }, { film: "kodak" }))).toMatch(/look\.film must be one of standard, agx, filmic/);
    expect(errorsOf(withSky({ kind: "physical" }, { film: "agx", contrast: "punchy" }))).toMatch(/look\.contrast must be one of none, low, medium, high/);
    expect(errorsOf(withSky({ kind: "physical" }, { contrast: "high" }))).toMatch(/look\.contrast is read only when look\.film is "agx" or "filmic"/);
    expect(errorsOf(withSky({ kind: "physical" }, { exposure: 11 }))).toMatch(/look\.exposure must be between -10 and 10/);
    expect(errorsOf(withSky({ kind: "physical" }, { bounce: "yes" }))).toMatch(/look\.bounce must be true or false/);
    expect(errorsOf(withSky({ kind: "physical" }, { grade: 1 }))).toMatch(/look\.grade is not a field of the plan here/);
    expect(errorsOf(withSky({ kind: "physical" }, [1]))).toMatch(/look must be a record/);
  });
});

describe("three things a plan may ask for and none does unless it says so: worn stones, haze by distance, the sun's glow", () => {
  const paved = (more: Record<string, unknown> = {}, region = [[0, 0], [6, 0], [6, 6], [0, 6]]) => {
    const plan = small();
    plan.objects = [{ name: "yard", kind: "paving", material: "stone", joint_material: "haze", flag: [0.4, 1.1], joint: 0.04, thickness: 0.06, region, ...more }] as never;
    return plan;
  };
  const withSky = (more: Record<string, unknown>, sun: Record<string, unknown> = {}) => {
    const plan = small() as Record<string, unknown>;
    const sky = plan.sky as Record<string, unknown>;
    plan.sky = { ...sky, sun: { ...(sky.sun as Record<string, unknown>), ...sun }, ...more };
    return plan;
  };
  const python = (plan: unknown) => execFileSync("python3", ["-c", `
import json, sys
sys.path.insert(0, "workers/blender")
import set_geometry as G
try:
    print(json.dumps(G.check_plan(json.loads(sys.stdin.read()))))
except ValueError as e:
    print(e)
`], { encoding: "utf8", input: JSON.stringify(plan), timeout: 20000 });

  it("a plan that names none of them is checked and counted as it always was", () => {
    expect(worker.validatePlan(paved())).toEqual(worker.validatePlan(paved({ irregular: 0 })));
    expect(worker.validatePlan(paved()).ok).toBe(true);
    const plan = fixture();
    expect([plan.sky.haze, plan.sky.sun.glow]).toEqual([undefined, undefined]);
    expect(JSON.stringify(plan.objects)).not.toMatch(/"irregular"|"joint_depth"/);
    expect(worker.validatePlan(plan).ok).toBe(true);
    expect(errorsOf(paved({ worn: 1 }))).toMatch(/"yard".worn is not a field/);
    expect([worker.HAZE_FIELDS, worker.GLOW_FIELDS]).toEqual([["start", "full", "strength", "colour"], ["size", "strength", "colour"]]);
  });

  it("takes an irregular paving and how deep its joint's filling lies", () => {
    expect(errorsOf(paved({ irregular: 0.8, joint_depth: 0.006, height_jitter: 0.006, bevel: 0.014, seed: 3 }))).toBe("");
    expect(errorsOf(paved({ irregular: 1, height_jitter: 0.02 }))).toBe("");
    expect(errorsOf(paved({ joint_depth: 0 }))).toBe("");
    expect(errorsOf(paved({ irregular: 1.2 }))).toMatch(/"yard".irregular must be between 0 and 1/);
    expect(errorsOf(paved({ irregular: "0.8" }))).toMatch(/"yard".irregular must be a number/);
    expect(errorsOf(paved({ irregular: 0.5, height_jitter: 0.03 }))).toMatch(/"yard".height_jitter may be at most 0.02 on an irregular paving/);
    // An irregular paving no thicker than its stones' tilt: the build would refuse it ("a slab's top has to be above its
    // base"), so the plan is refused here first, with the field named. Just thicker, it passes; cut flags are not held to it.
    expect(errorsOf(paved({ irregular: 1, thickness: 0.004, joint_depth: 0.001 }))).toMatch(/"yard".thickness must be above 0.004 on a paving of irregular 1: each stone's top tilts by up to irregular x 4 mm/);
    expect(errorsOf(paved({ irregular: 0.8, thickness: 0.003, joint_depth: 0.001 }))).toMatch(/"yard".thickness must be above 0.0032 on a paving of irregular 0.8/);
    expect(errorsOf(paved({ irregular: 0.8, thickness: 0.0033, joint_depth: 0.001 }))).toBe("");
    expect(errorsOf(paved({ irregular: 1, thickness: 0.0041, joint_depth: 0.001 }))).toBe("");
    expect(errorsOf(paved({ thickness: 0.003, joint_depth: 0.001 }))).toBe("");
    expect(errorsOf(paved({ irregular: 0, thickness: 0.003, joint_depth: 0.001 }))).toBe("");
    expect(worker.LIMITS.irregularTilt).toBe(0.004);
    // a cut paving keeps the height_jitter it always could have
    expect(errorsOf(paved({ height_jitter: 0.03 }))).toBe("");
    expect(errorsOf(paved({ joint_depth: 0.06 }))).toMatch(/"yard".joint_depth must be less than the thickness/);
    expect(errorsOf(paved({ joint_depth: -0.01 }))).toMatch(/"yard".joint_depth must be between 0 and 10/);
    const bare = paved({ joint_depth: 0.01 });
    delete (bare.objects[0] as Record<string, unknown>).joint_material;
    expect(errorsOf(bare)).toMatch(/"yard".joint_depth is read only when the paving names a joint_material/);
  });

  it("counts an irregular flag as four, in the worker and in the Python build alike", () => {
    const big = [[0, 0], [40, 0], [40, 40], [0, 40]];
    // a floor a cut paving may lay is too large for an irregular one
    expect(errorsOf(paved({ flag: [0.4, 0.9] }, big))).toBe("");
    expect(errorsOf(paved({ flag: [0.4, 0.9], irregular: 0.5 }, big))).toMatch(/"yard".flag could lay up to \d+ flags over the box its region fills; 10000 is the most one irregular paving takes \(an irregular flag counts as 4\)/);
    expect(python(paved({ flag: [0.4, 0.9], irregular: 0.5 }, big))).toMatch(/an irregular paving could lay more than 10000 flags/);
    // what passes here, the layout lays
    const fits = paved({ flag: [0.4, 0.9], irregular: 1, joint: 0.03 }, [[0, 0], [20, 0], [20, 20], [0, 20]]);
    expect(errorsOf(fits)).toBe("");
    expect(python(fits)).toBe("[1, 1]\n");
    const laid = Number(execFileSync("python3", ["-c", `
import sys
sys.path.insert(0, "workers/blender")
import set_geometry as G
print(len(G.flagstone_layout([[0, 0], [20, 0], [20, 20], [0, 20]], 0.4, 0.9, 0.03, irregular=1.0)))
`], { encoding: "utf8", timeout: 60000 }));
    expect(laid).toBeGreaterThan(500);
    expect(laid * worker.LIMITS.irregularFlagWeight).toBeLessThanOrEqual(worker.LIMITS.flags);
    // and the plan's total is reached four times sooner
    const rows = (child: Record<string, unknown>) => {
      const plan = small();
      plan.objects = [{ name: "rows", kind: "repeat", from: [0, 0, 0], to: [120, 0, 0], count: 5,
        child: { name: "floor", kind: "paving", material: "stone", flag: [0.5, 0.6], joint: 0.01, thickness: 0.05, region: [[0, 0], [30, 0], [30, 30], [0, 30]], ...child } }] as never;
      return plan;
    };
    expect(errorsOf(rows({}))).toBe("");
    expect(errorsOf(rows({ irregular: 1 }))).toMatch(/flags in all once every repeat is counted; 60000 is the most/);
    expect(python(rows({ irregular: 1 }))).toMatch(/more than 60000 flags in all/);
  });

  it("takes haze by distance under either sky, with or without its own colour", () => {
    expect(errorsOf(withSky({ haze: { start: 200, full: 30000, strength: 0.85 } }))).toBe("");
    expect(errorsOf(withSky({ kind: "physical", haze: { start: 0, full: 500, strength: 1, colour: [0.7, 0.75, 0.8] } }))).toBe("");
    expect(errorsOf(withSky({ haze: { start: 200, full: 200, strength: 0.5 } }))).toMatch(/sky\.haze\.full must be further than sky\.haze\.start/);
    expect(errorsOf(withSky({ haze: { start: 200, strength: 0.5 } }))).toMatch(/sky\.haze\.full is missing/);
    expect(errorsOf(withSky({ haze: { full: 900, strength: 0.5 } }))).toMatch(/sky\.haze\.start is missing/);
    expect(errorsOf(withSky({ haze: { start: 0, full: 900 } }))).toMatch(/sky\.haze\.strength is missing/);
    expect(errorsOf(withSky({ haze: { start: 0, full: 900, strength: 1.5 } }))).toMatch(/sky\.haze\.strength must be between 0 and 1/);
    expect(errorsOf(withSky({ haze: { start: -1, full: 900, strength: 1 } }))).toMatch(/sky\.haze\.start must be between 0 and 200000(?: \||$)/);
    // the real bounds of full: above 0 (and past start), at most ten times the plan's reach. Never "between -200000 and"
    expect(errorsOf(withSky({ haze: { start: 0, full: 2_000_001, strength: 1 } }))).toMatch(/sky\.haze\.full must be above 0 and at most 2000000(?: \||$)/);
    expect(errorsOf(withSky({ haze: { start: 0, full: 0, strength: 1 } }))).toMatch(/sky\.haze\.full must be above 0(?: \||$)/);
    expect(errorsOf(withSky({ haze: { start: 0, full: -5, strength: 1 } }))).toMatch(/sky\.haze\.full must be above 0(?: \||$)/);
    expect(errorsOf(withSky({ haze: { start: 200000, full: 2_000_000, strength: 1 } }))).toBe("");
    // and so for every number that has a floor to be above: a flag 101 m long, a thickness of 11 m
    expect(errorsOf(paved({ flag: [0.4, 101] }))).toMatch(/"yard".flag\[1\] must be above 0 and at most 100(?: \||$)/);
    expect(errorsOf(paved({ thickness: 11 }))).toMatch(/"yard".thickness must be above 0 and at most 10(?: \||$)/);
    expect(errorsOf(withSky({ haze: { start: 0, full: 900, strength: 1, colour: [2, 0, 0] } }))).toMatch(/sky\.haze\.colour/);
    expect(errorsOf(withSky({ haze: { start: 0, full: 900, strength: 1, falloff: 2 } }))).toMatch(/sky\.haze\.falloff is not a field of the plan here/);
    expect(errorsOf(withSky({ haze: 0.5 }))).toMatch(/sky\.haze must be a record with a start, a full and a strength/);
  });

  it("takes the sun's glow under either sky, and holds its size and strength", () => {
    expect(errorsOf(withSky({}, { glow: { size: 18, strength: 4 } }))).toBe("");
    expect(errorsOf(withSky({ kind: "physical" }, { glow: { size: 18, strength: 4, colour: [1, 0.9, 0.8] } }))).toBe("");
    expect(errorsOf(withSky({}, { glow: { size: 0.5, strength: 4 } }))).toMatch(/sky\.sun\.glow\.size must be between 1 and 90/);
    expect(errorsOf(withSky({}, { glow: { size: 120, strength: 4 } }))).toMatch(/sky\.sun\.glow\.size must be between 1 and 90/);
    expect(errorsOf(withSky({}, { glow: { size: 18, strength: 51 } }))).toMatch(/sky\.sun\.glow\.strength must be between 0 and 50/);
    expect(errorsOf(withSky({}, { glow: { size: 18 } }))).toMatch(/sky\.sun\.glow\.strength is missing/);
    expect(errorsOf(withSky({}, { glow: { size: 18, strength: 4, shadows: true } }))).toMatch(/sky\.sun\.glow\.shadows is not a field of the plan here/);
    expect(errorsOf(withSky({}, { glow: true }))).toMatch(/sky\.sun\.glow must be a record with a size and a strength/);
  });

  it("is checked the same way by the edge copy", () => {
    for (const plan of [paved({ irregular: 0.8, joint_depth: 0.006 }), paved({ irregular: 2 }), withSky({ haze: { start: 5, full: 2, strength: 1 } }, { glow: { size: 18, strength: 4 } })]) {
      expect(edge.validatePlan(plan)).toEqual(worker.validatePlan(plan));
    }
  });
});

describe("a bad plan is refused in plain words that name the field", () => {
  it("passes a small plan and changes nothing in it", () => {
    const plan = small();
    const before = JSON.stringify(plan);
    expect(worker.validatePlan(plan)).toEqual({ ok: true, errors: [], counts: { objects: 1, instances: 1, materials: 2, textures: 0, images: 0, views: 0, orbits: 0, orbitFrames: 0 } });
    expect(JSON.stringify(plan)).toBe(before);
  });

  it("reads a number strictly: text, empty text, null and true are not numbers", () => {
    expect(worker.strictNumber(1.5)).toBe(1.5);
    for (const bad of ["1.5", "", null, undefined, true, NaN, Infinity, [1]]) expect(worker.strictNumber(bad)).toBeNull();
    for (const bad of ["1", "", null, true]) {
      const plan = small();
      (plan.objects[0] as Record<string, unknown>).size = [1, bad, 1];
      expect(errorsOf(plan)).toMatch(/objects\[0\] "block"\.size\[1\] must be a number/);
    }
  });

  it("names what is missing or wrong", () => {
    expect(errorsOf(null)).toMatch(/must be a JSON record/);
    expect(errorsOf({ ...small(), version: 2 })).toMatch(/^version must be 1/);
    expect(errorsOf({ ...small(), name: "" })).toMatch(/name must be 1 to 80 characters/);
    expect(errorsOf({ ...small(), ground: undefined })).toMatch(/ground is missing: what lies under and beyond the set/);
    expect(errorsOf({ ...small(), sky: undefined })).toMatch(/sky is missing/);
    expect(errorsOf({ ...small(), extra: 1 })).toMatch(/plan\.extra is not a field of the plan here/);
    expect(errorsOf({ ...small(), objects: [] })).toMatch(/objects must list at least one object/);
    expect(errorsOf({ ...small(), objects: [{ name: "x", kind: "teapot" }] })).toMatch(/objects\[0\] "x"\.kind must be one of box, cylinder/);
    expect(errorsOf({ ...small(), objects: [{ name: "x", kind: "box", size: [1, 1, 1], material: "gold" }] })).toMatch(/names a material the plan does not have: "gold"/);
    expect(errorsOf({ ...small(), objects: [{ name: "x", kind: "box", size: [1, 0, 1], material: "stone" }] })).toMatch(/size\[1\] must be above 0/);
    expect(errorsOf({ ...small(), objects: [small().objects[0], small().objects[0]] })).toMatch(/"block" is used by another object/);
    expect(errorsOf({ ...small(), objects: [{ name: "bad name", kind: "box", size: [1, 1, 1], material: "stone" }] })).toMatch(/objects\[0\]\.name must be 1 to 40 letters/);
    expect(errorsOf({ ...small(), materials: { stone: { kind: "marble" } } })).toMatch(/materials\.stone\.kind must be one of stone_flags/);
    expect(errorsOf({ ...small(), materials: { ...small().materials, stone: { kind: "stone_flags", colour: [2, 0, 0] } } })).toMatch(/materials\.stone\.colour\[0\] must be between 0 and 1/);
    const ground = { ...small().ground, horizon_top: -5 };
    expect(errorsOf({ ...small(), ground })).toMatch(/ground\.horizon_top must be above ground\.level/);
  });

  it("refuses each kind's own mistakes", () => {
    // a plan is JSON, so a field set to undefined here is a field that is not there
    const one = (node: Record<string, unknown>) => errorsOf(JSON.parse(JSON.stringify({ ...small(), objects: [{ name: "x", material: "stone", ...node }] })));
    expect(one({ kind: "lathe", profile: [[1, 0]] })).toMatch(/profile must have 2 to 64 points, not 1/);
    expect(one({ kind: "lathe", profile: [[-1, 0], [1, 1]] })).toMatch(/profile has a radius below 0/);
    expect(one({ kind: "extrude", footprint: [[0, 0], [1, 1], [2, 2]], height: 1 })).toMatch(/footprint has no area/);
    expect(one({ kind: "paving", region: [[0, 0], [4, 0], [4, 1], [1, 1], [1, 3], [0, 3]], flag: [0.3, 0.6], joint: 0.01, thickness: 0.05 })).toMatch(/region must be a convex outline/);
    expect(one({ kind: "paving", region: [[0, 0], [60, 0], [60, 60], [0, 60]], flag: [0.2, 0.25], joint: 0.01, thickness: 0.05 })).toMatch(/could lay up to \d+ flags over the box its region fills; 40000 is the most/);
    expect(one({ kind: "paving", region: [[0, 0], [4, 0], [4, 4]], flag: [0.3, 0.6], joint: 0.3, thickness: 0.05 })).toMatch(/joint must be narrower than the smallest flag/);
    const child = { name: "c", kind: "box", size: [1, 1, 1], material: "stone" };
    expect(one({ kind: "repeat", material: undefined, child, from: [0, 0, 0], to: [1, 0, 0] })).toMatch(/is laid out by count or by spacing: give one of the two/);
    expect(one({ kind: "repeat", material: undefined, child, from: [0, 0, 0], to: [1, 0, 0], count: 2, ends: "middle" })).toMatch(/ends must be one of both, none, start, end/);
    expect(one({ kind: "flagline", material: undefined, from: [0, 0, 2], to: [4, 0, 2], sag: 0.3, pennants: 5, pennant: [0.1, 0.2], colours: ["pink"], line_material: "stone" })).toMatch(/colours\[0\] names a material the plan does not have/);
    expect(one({ kind: "terrain", distance: [100, 50], height: [0, 10], arc: [0, 90] })).toMatch(/distance is \[near edge, far edge\]/);
    expect(one({ kind: "terrain", distance: [50, 100], height: [0, 10], arc: [0, 400] })).toMatch(/at most a full turn/);
    expect(one({ kind: "terrain", distance: [50, 100], height: [0, 10], arc: [0, 90], segments: [500, 500] })).toMatch(/no more than 40000 cells/);
    expect(one({ kind: "terrain", distance: [50, 100], height: [0, 10], arc: [0, 90], at: [0, 0, 0] })).toMatch(/\.at is not a field of the plan here/);
    expect(one({ kind: "mesh", material: undefined, path: "https://example.com/a.glb" })).toMatch(/path must be a path inside AVT's Storage/);
    expect(one({ kind: "mesh", material: undefined, path: "u/p/../../other/a.glb" })).toMatch(/path must be a path inside AVT's Storage/);
    // a mesh's own fields pass; a plan of nothing but meshes builds nothing yet, and says so
    expect(one({ kind: "mesh", material: undefined, path: "u/p/sets/rock.glb" })).toBe("objects build nothing: a mesh is not loaded yet, so the plan needs at least one object of another kind");
    expect(worker.validatePlan({ ...small(), objects: [...small().objects, { name: "rock", kind: "mesh", path: "u/p/sets/rock.glb" }] }).ok).toBe(true);
    expect(one({ kind: "group", material: undefined, children: [] })).toMatch(/children must list at least one object/);
  });

  it("will not take a plan that asks for too much", () => {
    const child = { name: "c", kind: "box", size: [0.01, 0.01, 0.01], material: "stone" };
    const many = { name: "r", kind: "repeat", child, from: [0, 0, 0], to: [1000, 0, 0], spacing: 0.01 };
    expect(errorsOf({ ...small(), objects: [many] })).toMatch(/"r" lays out 100001 places; 6000 is the most/);
    // a repeat of a repeat multiplies: each is inside the limit by itself, and the two together are not
    const grid = { name: "g", kind: "repeat", from: [0, 0, 0], to: [0, 100, 0], count: 100, child: { name: "row", kind: "repeat", from: [0, 0, 0], to: [100, 0, 0], count: 100, child } };
    expect(worker.validatePlan({ ...small(), objects: [grid] }).counts.instances).toBe(10000);
    expect(errorsOf({ ...small(), objects: [grid] })).toMatch(/objects lay out 10000 objects once every repeat is counted; 6000 is the most/);
    const flat = Array.from({ length: worker.LIMITS.objects + 1 }, (_, i) => ({ ...child, name: `b${i}` }));
    expect(errorsOf({ ...small(), objects: flat })).toMatch(/objects writes more than 600 objects/);
    let deep: Record<string, unknown> = child;
    for (let i = 0; i < worker.LIMITS.depth + 1; i++) deep = { name: `g${i}`, kind: "group", children: [deep] };
    expect(errorsOf({ ...small(), objects: [deep] })).toMatch(/is nested more than 6 deep/);
    expect(errorsOf({ ...small(), notes: "x".repeat(9000) })).toMatch(/notes must be 8000 characters or fewer/);
    expect(errorsOf({ ...small(), notes: "x".repeat(500_000) })).toMatch(/The plan is \d+ characters; 400000 is the most/);
    const view = { at: [0, 2, 1], heading: 0, focal: 1500, focal_width: 1080 };
    expect(errorsOf({ ...small(), views: Array.from({ length: 13 }, (_, i) => ({ ...view, name: `v${i}` })) })).toMatch(/views must be a list of at most 12 cameras/);
    const orbit = { centre: [0, 0], radius: 2, height: 1, look_at_height: 1, focal: 800, focal_width: 1080 };
    expect(errorsOf({ ...small(), orbits: [{ ...orbit, name: "o", frames: 481 }] })).toMatch(/frames must be between 1 and 480/);
    expect(errorsOf({ ...small(), orbits: [1, 2, 3].map((i) => ({ ...orbit, name: `o${i}`, frames: 400 })) })).toMatch(/orbits ask for 1200 frames in all; 960 is the most/);
  });

  it("holds a repeat to the limit by its own places, even when its child lays out nothing", () => {
    // found in review, 10 Dec 2026: 0 objects times any number of places was 0, so the limit never fired and Python built the whole list
    const hidden = small();
    hidden.objects = [{ name: "outer", kind: "repeat", from: [0, 0, 0], to: [100000, 0, 0], spacing: 1e-9,
      child: { name: "inner", kind: "repeat", from: [0, 0, 0], to: [1, 0, 0], spacing: 10, ends: "none", child: { name: "b", kind: "box", size: [1, 1, 1], material: "stone" } } }] as never;
    expect(errorsOf(hidden)).toMatch(/"outer" lays out \d+ places; 6000 is the most/);
    expect(errorsOf(hidden)).toMatch(/"inner" lays out nothing/);
    const tiny = small();
    tiny.objects = [{ name: "outer", kind: "repeat", from: [0, 0, 0], to: [1, 0, 0], spacing: 5e-324, child: { name: "b", kind: "box", size: [1, 1, 1], material: "stone" } }] as never;
    expect(errorsOf(tiny)).toMatch(/"outer" lays out more than can be counted places/);
    expect(worker.validatePlan(tiny).ok).toBe(false);
    for (const plan of [hidden, tiny]) {
      const said = execFileSync("python3", ["-c", `
import json, sys
sys.path.insert(0, "workers/blender")
import set_geometry as G
try:
    G.check_plan(json.loads(sys.stdin.read()))
    print("passed")
except ValueError as e:
    print(e)
`], { encoding: "utf8", input: JSON.stringify(plan), timeout: 20000 });
      expect(said).toMatch(/lays out (more than 6000 places|nothing)/);
    }
  });

  it("holds a paving by the box its layout walks, and the whole plan by its flags and terrain cells", () => {
    const sliver = small();
    sliver.objects = [{ name: "sliver", kind: "paving", material: "stone", flag: [0.2, 0.3], joint: 0.01, thickness: 0.05,
      region: [[0, 0], [0.001, 0], [100000.001, 100000], [100000, 100000]] }] as never;
    expect(errorsOf(sliver)).toMatch(/"sliver".flag could lay up to \d+ flags over the box its region fills; 40000 is the most/);
    // found in review: a floor that passed the validator and that the layout then refused. Whatever passes here, the layout lays
    for (const [side, flag] of [[77.4, [1, 1]], [40, [0.4, 0.9]]] as const) {
      const floor = small();
      floor.objects = [{ name: "floor", kind: "paving", material: "stone", flag, joint: 0, thickness: 0.05, region: [[0, 0], [side, 0], [side, side], [0, side]] }] as never;
      expect(errorsOf(floor)).toBe("");
      const laid = execFileSync("python3", ["-c", `
import sys
sys.path.insert(0, "workers/blender")
import set_geometry as G
print(len(G.flagstone_layout([[0, 0], [${side}, 0], [${side}, ${side}], [0, ${side}]], ${flag[0]}, ${flag[1]}, 0.0)))
`], { encoding: "utf8", timeout: 60000 });
      expect(Number(laid)).toBeGreaterThan(1000);
      expect(Number(laid)).toBeLessThanOrEqual(worker.LIMITS.flags);
    }
    // a repeat whose line has no length would stand every copy on one spot
    const stack = small();
    stack.objects = [{ name: "stack", kind: "repeat", from: [1, 1, 0], to: [1, 1, 0], count: 5, child: { name: "b", kind: "box", size: [1, 1, 1], material: "stone" } }] as never;
    expect(errorsOf(stack)).toMatch(/"stack".to is the same point as from: its 5 copies would stand on one spot/);
    const many = small();
    many.objects = [{ name: "rows", kind: "repeat", from: [0, 0, 0], to: [6000, 0, 0], count: 600,
      child: { name: "floor", kind: "paving", material: "stone", flag: [0.5, 0.6], joint: 0.01, thickness: 0.05, region: [[0, 0], [30, 0], [30, 30], [0, 30]] } }] as never;
    expect(errorsOf(many)).toMatch(/lay about \d+ flags in all once every repeat is counted; 60000 is the most/);
    const ranges = small();
    ranges.objects = Array.from({ length: 6 }, (_, i) => ({ name: `range${i}`, kind: "terrain", material: "stone", distance: [1000, 5000], height: [0, 900], arc: [0, 360], segments: [200, 200] })) as never;
    expect(errorsOf(ranges)).toMatch(/ask for 240000 terrain cells in all; 200000 is the most/);
    for (const plan of [sliver, many, ranges]) {
      const said = execFileSync("python3", ["-c", `
import json, sys
sys.path.insert(0, "workers/blender")
import set_geometry as G
try:
    G.check_plan(json.loads(sys.stdin.read()))
    print("passed")
except ValueError as e:
    print(e)
`], { encoding: "utf8", input: JSON.stringify(plan), timeout: 20000 });
      expect(said).toMatch(/more than (40000 flags over the box|60000 flags in all|200000 terrain cells in all)/);
    }
  });

  it("refuses a camera that does not say where it looks, or says it twice", () => {
    const view = { name: "v", at: [0, 2, 1], focal: 1500, focal_width: 1080 };
    expect(errorsOf({ ...small(), views: [view] })).toMatch(/does not say where it looks/);
    expect(errorsOf({ ...small(), views: [{ ...view, heading: 0, look_at: [0, 0, 1] }] })).toMatch(/aims by look_at or by heading and tilt: give one of the two/);
    expect(errorsOf({ ...small(), views: [{ ...view, look_at: [0, 2, 0] }] })).toMatch(/straight above or below the camera/);
    expect(errorsOf({ ...small(), views: [{ ...view, heading: 0, tilt: 90 }] })).toMatch(/tilt must be between -89 and 89/);
    expect(errorsOf({ ...small(), views: [{ ...view, heading: 0 }, { ...view, heading: 10 }] })).toMatch(/"v" is used twice/);
    expect(errorsOf({ ...small(), views: [{ ...view, heading: 0, horizon_row: 2000 }] })).toMatch(/horizon_row must be between 0 and 1920/);
    expect(errorsOf({ ...small(), views: [{ ...view, heading: 0, look: 1 }] })).toMatch(/\.look is not a field of the plan here/);
  });

  it("refuses what the build cannot make or cannot measure", () => {
    const line = { name: "fl", kind: "flagline", from: [0, 0, 2], to: [0, 0, 2], sag: 0.1, pennants: 3, pennant: [0.1, 0.1], colours: ["stone"], line_material: "stone" };
    expect(errorsOf({ ...small(), objects: [line] })).toMatch(/"fl".to is the same point as from/);
    expect(errorsOf({ ...small(), objects: [{ name: "m", kind: "mesh", path: "u/p/sets/a.glb" }] })).toMatch(/objects build nothing/);
    const view = { name: "v", at: [0, 2, 1], heading: 0, focal: 1500, focal_width: 1080 };
    expect(errorsOf({ ...small(), views: [{ ...view, focal: 50 }] })).toMatch(/"v".focal makes a lens of 0.94 mm on a 36 mm frame, and 1 mm is the shortest/);
    expect(errorsOf({ ...small(), views: [{ ...view, at: [0, 2, -1] }] })).toMatch(/"v".at is at or below ground.level \(-1\)/);
    const orbit = { name: "o", centre: [0, 0], radius: 2, height: -5, look_at_height: 1, focal: 800, focal_width: 1080, frames: 10 };
    expect(errorsOf({ ...small(), orbits: [orbit] })).toMatch(/"o".height is at or below ground.level/);
    const big = { ...orbit, height: 1, frames: 480, frame: [4096, 4096] };
    expect(errorsOf({ ...small(), orbits: [big] })).toMatch(/views and orbits ask for 8053 million pixels in all at full size; 2500 million is the most/);
  });

  it("will not take two cameras whose pictures would be one file on the Studio's disk", () => {
    const view = { at: [0, 2, 1], heading: 0, focal: 1500, focal_width: 1080 };
    expect(errorsOf({ ...small(), views: [{ ...view, name: "Cam" }, { ...view, name: "cam" }] })).toMatch(/"cam" is used twice \(capitals do not tell two names apart\)/);
    expect(errorsOf({ ...small(), views: [{ ...view, name: "a.mp4" }] })).toMatch(/"a.mp4" ends like a file name/);
    expect(worker.validatePlan({ ...small(), views: [{ ...view, name: "wide" }, { ...view, name: "close.1" }] }).ok).toBe(true);
  });

  it("lists at most 60 problems", () => {
    const bad = Array.from({ length: 200 }, (_, i) => ({ name: `b${i}`, kind: "box", size: [0, 0, 0], material: "none" }));
    expect(worker.validatePlan({ ...small(), objects: bad }).errors).toHaveLength(60);
  });
});

describe("a pbr material names its texture files by their place in AVT's Storage", () => {
  const UID = "3ca10935-8c3d-4479-9a0c-8bfe8050840c";
  const PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
  const at = (name: string) => `${UID}/${PID}/textures/${name}`;
  const withPbr = (pbr: Record<string, unknown>, more: Record<string, unknown> = {}) => ({ ...small(), materials: { ...small().materials, paving: { kind: "pbr", ...pbr }, ...more } });
  const full = { base_colour: at("paving_diff_4k.jpg"), roughness_map: at("paving_rough_4k.jpg"), normal: at("paving_nor_gl_4k.jpg"), displacement: at("paving_disp_4k.png"), scale: 2, tint: [1, 0.97, 0.94], bump: 0.8, colour: [0.5, 0.5, 0.5], note: "Poly Haven" };

  it("takes the four files, the metres one repeat covers, a tint and a relief strength", () => {
    const got = worker.validatePlan(withPbr(full));
    expect(got.errors).toEqual([]);
    expect(got.counts).toMatchObject({ materials: 3, textures: 4 });
    expect(worker.texturePaths(withPbr(full))).toEqual([full.base_colour, full.roughness_map, full.normal, full.displacement]);
    expect([worker.TEXTURE_BUCKET, worker.TEXTURE_TYPES, worker.LIMITS.textures, worker.LIMITS.textureBytes]).toEqual(["project-references", [".jpg", ".jpeg", ".png"], 64, 32 * 1024 * 1024]);
    // a pbr with no file is still a plan: it is drawn as its flat colour, and the report says so
    expect(worker.validatePlan(withPbr({ colour: [0.4, 0.4, 0.4] }))).toMatchObject({ ok: true, counts: { textures: 0 } });
    // two materials that share a file read it once
    expect(worker.validatePlan(withPbr(full, { wall: { kind: "pbr", base_colour: full.base_colour, scale: 3 } })).counts.textures).toBe(4);
  });

  it("refuses a path that is not a picture in a user's folder and a project's folder", () => {
    const where = /materials\.paving\.base_colour must be a file in this project's folder of the project-references bucket, written <your user id>\/<the project's id>\/\.\.\.\/<name>, ending in \.jpg, \.jpeg, \.png/;
    for (const bad of [at("paving.exr"), at("paving.tif"), at("paving"), `${UID}/paving.jpg`, "paving.jpg", at(".jpg")]) expect(errorsOf(withPbr({ base_colour: bad })), bad).toMatch(where);
    for (const bad of ["https://polyhaven.com/a/paving.jpg", `/${at("a.jpg")}`, `${UID}/../${PID}/textures/a.jpg`, `${UID}//${PID}/a.jpg`, `project-references:${at("a.jpg")}`, "", 7, null]) {
      expect(errorsOf(withPbr({ base_colour: bad })), String(bad)).toMatch(/materials\.paving\.base_colour must be a path inside AVT's Storage/);
    }
    expect(worker.texturePathOk(at("deep/er/Paving_Diff.JPG"))).toBe(true);
    // a name with a space or a bracket is refused with the rule it broke and the path that broke it
    const rule = "must be a path inside AVT's Storage, written with letters, digits and _ . / + - only (no space, no bracket, no other mark), starting with a letter or a digit, at most 240 characters, with no web address, no leading slash, no .. and no //. It is ";
    for (const bad of [at("paving stones diff.jpg"), at("paving (1).jpg"), at("pavé.jpg"), at("a,b.jpg"), at("a%20b.jpg")]) {
      expect(errorsOf(withPbr({ base_colour: bad })), bad).toBe(`materials.paving.base_colour ${rule}"${bad.replace("é", "?")}"`);
    }
    expect(errorsOf(withPbr({ base_colour: 7 }))).toBe(`materials.paving.base_colour ${rule}7`);
    expect(errorsOf(withPbr({ base_colour: null }))).toBe(`materials.paving.base_colour ${rule}null`);
    expect(errorsOf(withPbr({ base_colour: `${at("a")}${"x".repeat(300)}.jpg` }))).toMatch(/It is "3ca10935-8c3d-4479-9a0c-8bfe8050840c\/295ebf3f-3d92-449c-be13-e2b0f8b3fbc3\/textures\/ax{36}\.\.\."$/);
    expect(worker.storagePathRule(undefined)).toMatch(/It is nothing$/);
    // a "." folder is the folder it stands in: Storage's web address drops it, so the path would name another file
    for (const bad of [`${UID}/${PID}/./a.png`, at("./a.png"), `${UID}/./${PID}/a.png`, `${UID}/${PID}/textures/././a.jpg`]) {
      expect(errorsOf(withPbr({ base_colour: bad })), bad).toMatch(/materials\.paving\.base_colour must be a file in this project's folder .*, with no folder named "\."$/);
      expect(worker.texturePathOk(bad), bad).toBe(false);
      expect(worker.textureOwnedBy(bad, UID, PID), bad).toBe(false);
      expect(edge.textureOwnedBy(bad, UID, PID), bad).toBe(false);
      expect(worker.texturePaths(withPbr({ base_colour: bad }))).toEqual([]);
    }
    // a dot inside a name is a name
    expect(worker.texturePathOk(at("paving.v2.diff.jpg"))).toBe(true);
    expect(worker.texturePathOk(at(".hidden/a.jpg"))).toBe(true);
    expect(worker.texturePaths(withPbr({ base_colour: "https://x/a.jpg" }))).toEqual([]);
  });

  it("refuses a data file with no picture, and numbers outside their bounds", () => {
    for (const key of ["roughness_map", "normal", "displacement"]) {
      expect(errorsOf(withPbr({ [key]: at("x.png") }))).toBe(`materials.paving.${key} is read only when the material also names a base_colour file`);
    }
    expect(errorsOf(withPbr({ ...full, scale: 0.001 }))).toMatch(/materials\.paving\.scale must be between 0\.01 and 1000 for a pbr material: the metres one repeat of the picture covers/);
    expect(errorsOf(withPbr({ ...full, scale: 5000 }))).toMatch(/materials\.paving\.scale must be between 0\.01 and 1000/);
    expect(errorsOf(withPbr({ ...full, scale: 0 }))).toMatch(/materials\.paving\.scale must be above 0/);
    expect(errorsOf(withPbr({ ...full, bump: 3 }))).toMatch(/materials\.paving\.bump must be between 0 and 2/);
    expect(errorsOf(withPbr({ ...full, tint: [1, 2, 1] }))).toMatch(/materials\.paving\.tint\[1\] must be between 0 and 1/);
    expect(errorsOf(withPbr({ ...full, uv: "box" }))).toMatch(/materials\.paving\.uv is not a field/);
    // a texture field belongs to pbr alone
    expect(errorsOf({ ...small(), materials: { ...small().materials, stone: { kind: "stone_flags", base_colour: at("a.jpg") } } })).toMatch(/materials\.stone\.base_colour is not a field/);
  });

  it("counts each file once and stops at 64", () => {
    const many = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`m${i}`, { kind: "pbr", base_colour: at(`m${i}.jpg`), normal: at(`m${i}_nor.png`) }]));
    expect(worker.validatePlan({ ...small(), materials: { ...small().materials, ...many(32) } })).toMatchObject({ ok: true, counts: { textures: 64 } });
    expect(errorsOf({ ...small(), materials: { ...small().materials, ...many(33) } })).toBe("materials name 66 texture files; 64 is the most one build reads. Let materials share a file, or texture fewer materials");
  });

  it("says how many times the scene file packs each file: twice when it is colour and data", () => {
    const set = withPbr(full, { wall: { kind: "pbr", base_colour: full.base_colour, roughness_map: full.base_colour, normal: full.normal }, door: { kind: "pbr", base_colour: at("door.jpg"), roughness_map: full.roughness_map, displacement: full.roughness_map } });
    expect(worker.textureUses(set)).toEqual([
      { path: full.base_colour, packs: 2 },
      { path: full.roughness_map, packs: 1 },
      { path: full.normal, packs: 1 },
      { path: full.displacement, packs: 1 },
      { path: at("door.jpg"), packs: 1 },
    ]);
    expect(worker.textureUses(set).map((use) => use.path)).toEqual(worker.texturePaths(set));
    expect(worker.textureUses(small())).toEqual([]);
    expect(edge.textureUses(set)).toEqual(worker.textureUses(set));
    const sizes = Object.fromEntries(worker.texturePaths(set).map((path: string) => [path, 1000]));
    expect(worker.textureBudget(set, sizes)).toEqual({ ok: true, bytes: 6000 });
    expect(edge.textureBudget(set, sizes)).toEqual({ ok: true, bytes: 6000 });
  });

  it("knows a file in this user's folder for this project from any other", () => {
    expect(worker.textureOwnedBy(at("a.jpg"), UID, PID)).toBe(true);
    const other = "11111111-2222-4333-8444-555555555555";
    expect(worker.textureOwnedBy(`${other}/${PID}/textures/a.jpg`, UID, PID)).toBe(false);
    expect(worker.textureOwnedBy(`${UID}/${other}/textures/a.jpg`, UID, PID)).toBe(false);
    expect(worker.textureOwnedBy(`${PID}/${UID}/textures/a.jpg`, UID, PID)).toBe(false);
    // Storage tells upper case from lower: a folder in another case is another folder
    expect(worker.textureOwnedBy(at("a.jpg").toUpperCase().replace(".JPG", ".jpg"), UID, PID)).toBe(false);
    expect(worker.textureOwnedBy(`${UID}x/${PID}/a.jpg`, UID, PID)).toBe(false);
    expect(worker.textureOwnedBy(at("a.jpg"), "", "")).toBe(false);
    expect(worker.textureOwnedBy(at("a.jpg"), undefined as never, PID)).toBe(false);
    // the edge copy answers the same
    expect(edge.textureOwnedBy(at("a.jpg"), UID, PID)).toBe(true);
    expect(edge.texturePaths(withPbr(full))).toEqual(worker.texturePaths(withPbr(full)));
  });
});

describe("what a build's report means is worked out from its counts", () => {
  const clean = { views: [{ name: "6547", pixels: 1000, void: 0, sky: 300, object: 700 }], orbits: [{ name: "seat", frames: 96, pixels: 1000, void_frames: [], inside_frames: [] }] };

  it("says frames as the stretches they make", () => {
    expect(worker.frameRangeWords([5, 3, 4, 9, 9])).toBe("3 to 5, 9");
    expect(worker.frameRangeWords([])).toBe("");
    expect(worker.frameRangeWords([1, 3, 5, 7, 9, 11, 13, 15, 17, 19], 3)).toBe("1, 3, 5, and 7 more stretches");
  });

  it("a set with no void is complete, and says how many frames were measured", () => {
    expect(worker.voidVerdict(clean)).toMatchObject({ complete: true, voidPixels: 0, frames: 97, words: "No void in 97 rendered frames: every pixel saw an object or the sky. The far ground counts as an object and closes most views, so this does not say the set is finished." });
  });

  it("a set whose orbit shows any void is incomplete, in words, with the frames", () => {
    const report = { ...clean, orbits: [{ name: "seat", frames: 96, pixels: 1000, void_frames: [{ frame: 40, void: 3 }, { frame: 41, void: 250 }, { frame: 42, void: 1 }, { frame: 80, void: 5 }], inside_frames: [] }] };
    const got = worker.voidVerdict(report);
    expect(got.complete).toBe(false);
    expect(got.voidPixels).toBe(259);
    expect(got.words).toBe("Incomplete. Orbit seat shows void in 4 of its 96 frames: 40 to 42, 80. The worst is frame 41, with 25.0% of the picture.");
    // one void pixel in one view is enough
    expect(worker.voidVerdict({ views: [{ name: "a", pixels: 2_000_000, void: 1 }], orbits: [] })).toMatchObject({ complete: false, words: "Incomplete. View a shows void in under 0.01% of its picture (1 pixels)." });
  });

  it("says when the camera passed inside an object, and when something was not built", () => {
    const report = { ...clean, skipped: [{ name: "rock", why: "a mesh file is not loaded yet" }], orbits: [{ name: "seat", frames: 96, pixels: 1000, void_frames: [], inside_frames: [{ frame: 44, object: "monastery" }, { frame: 45, object: "monastery" }] }] };
    const got = worker.voidVerdict(report);
    // a frame from inside an object shows no void and proves nothing: the set is not called complete on it
    expect(got.complete).toBe(false);
    expect(got.voidPixels).toBe(0);
    expect(got.words).toMatch(/^Incomplete\. Orbit seat passes inside monastery on 2 of its 96 frames: 44 to 45\. A camera inside an object does not show the set\./);
    expect(worker.voidVerdict({ views: [{ name: "6548", pixels: 1000, void: 0, inside: "monastery" }], orbits: [] })).toMatchObject({ complete: false, words: "Incomplete. View 6548 stands inside monastery, or so close that the picture cuts into it. A camera inside an object does not show the set." });
    // an object the plan asks for and the build left out is a hole in the set: found in review, 10 Dec 2026, where it read complete
    expect(worker.voidVerdict({ ...clean, skipped: report.skipped })).toMatchObject({ complete: false, voidPixels: 0 });
    // a material drawn flat is said and does not make a set incomplete
    expect(worker.voidVerdict({ ...clean, flat_materials: [{ name: "scan" }] }).complete).toBe(true);
    expect(worker.voidVerdict({ ...clean, flat_materials: [{ name: "scan" }] }).words).toMatch(/1 material is drawn as a flat colour: scan\. A pbr material is textured once it names a base_colour file\./);
    // a material drawn from picture files is said too, and takes nothing from the verdict
    const pictured = worker.voidVerdict({ ...clean, textured_materials: [{ name: "paving" }, { name: "wall" }] });
    expect(pictured.complete).toBe(true);
    expect(pictured.words).toMatch(/2 materials are drawn from picture files: paving, wall\.$/);
    expect(got.words).toMatch(/1 object was not built: rock \(a mesh file is not loaded yet\)\./);
  });

  it("keeps a plan with none of the new fields, and takes image materials, projection, cuts and marks", () => {
    expect(worker.validatePlan(fixture()).ok).toBe(true);
    expect(edge.validatePlan(fixture())).toEqual(worker.validatePlan(fixture()));
    expect(worker.validatePlan(small()).ok).toBe(true);
    const WALL = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee1";
    const ROUGH = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee2";
    const PLATE = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee3";
    const pictured = {
      ...small(),
      materials: {
        ...small().materials,
        wall: { kind: "image", asset_id: WALL, mapping: "box", scale: 2, offset: [0.1, 0], rotation: 15, roughness: 0.8, roughness_asset_id: ROUGH, normal_from_image: 0.4, colour: [0.6, 0.55, 0.5] },
      },
      cameras: [{ name: "plate", at: [0, -6, 1.6], rotate: [90, 0, 0], focal: 35, sensor: 36 }],
      marks: [{ name: "seat_a", at: [1.2, 0.4, 0], facing: 180 }],
      objects: [
        {
          name: "wall",
          kind: "box",
          size: [4, 0.3, 3],
          material: "wall",
          project: { camera: "plate", asset_id: PLATE },
          cutters: [{ kind: "box", at: [0, 0, 1.2], size: [0.8, 0.5, 1.4] }],
          cut_outline: { points: [[-0.4, 0.4], [0.5, 0.3], [0.3, 1.6], [-0.5, 1.5]], through: "y" },
        },
      ],
    };
    const got = worker.validatePlan(pictured);
    expect(got.errors).toEqual([]);
    expect(got.counts.images).toBe(3);
    expect(worker.imageAssetIds(pictured)).toEqual([WALL, ROUGH, PLATE]);
    expect(edge.validatePlan(pictured)).toEqual(got);
    expect(worker.markOf(pictured, "seat_a")).toMatchObject({ at: [1.2, 0.4, 0], facing: 180 });
    expect(errorsOf({ ...pictured, materials: { ...pictured.materials, wall: { kind: "image" } } })).toMatch(/materials\.wall\.asset_id is missing/);
    expect(errorsOf({ ...pictured, materials: { ...pictured.materials, wall: { kind: "image", asset_id: WALL, mapping: "sphere" } } })).toMatch(/mapping must be one of uv, box, planar/);
    expect(errorsOf({ ...pictured, cameras: [{ name: "plate", at: [0, -6, 1.6], rotate: [90, 0, 0] }] })).toMatch(/cameras\[0\] "plate"\.focal is missing/);
    expect(errorsOf({ ...pictured, objects: [{ ...pictured.objects[0], project: { camera: "missing", asset_id: PLATE } }] })).toMatch(/project\.camera names a camera the plan does not have/);
    expect(errorsOf({ ...pictured, marks: [{ name: "seat_a", at: [0, 0, 0] }] })).toMatch(/marks\[0\] "seat_a"\.facing is missing/);
    expect(errorsOf({ ...pictured, objects: [{ ...pictured.objects[0], cutters: [{ kind: "box", size: [1, 1, 1] }, { kind: "cone", radius: 1 }] }] })).toMatch(/cutters\[1\]\.kind must be one of box, cylinder, sphere/);
    expect(errorsOf({ ...pictured, objects: [{ ...pictured.objects[0], cut_outline: { points: [[0, 0], [1, 0], [0, 1]] } }] })).toMatch(/cut_outline\.through is missing/);
    expect(errorsOf({ ...small(), objects: [{ name: "block", kind: "box", size: [1, 1, 1], material: "stone", project: { camera: "plate", asset_id: PLATE } }] })).toMatch(/project\.camera names a camera the plan does not have/);
  });

  it("does not call a set complete when nothing was measured or a count is missing", () => {
    expect(worker.voidVerdict({ views: [], orbits: [] })).toMatchObject({ complete: null, frames: 0 });
    expect(worker.voidVerdict(null).complete).toBeNull();
    expect(worker.voidVerdict({ views: [{ name: "a", pixels: 100 }], orbits: clean.orbits })).toMatchObject({ complete: false });
    // the words in a report are never read: only its counts
    expect(worker.voidVerdict({ ...clean, complete: false, words: "void everywhere" }).complete).toBe(true);
    expect(worker.voidVerdict({ views: [{ name: "a", pixels: 100, void: -1 }] }).complete).toBeNull();
  });
});
