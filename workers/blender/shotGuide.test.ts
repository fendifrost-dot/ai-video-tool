import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as worker from "./shotGuide.mjs";
import * as edge from "../../supabase/functions/_shared/shotGuide.ts";

const SET = "00000000-0000-4000-8000-0000000000aa";
const SHOT = "00000000-0000-4000-8000-0000000000bb";
const TAKE = "00000000-0000-4000-8000-0000000000c1";
const MATTE = "00000000-0000-4000-8000-0000000000c2";
type Rec = Record<string, unknown>;

const card = (over: Rec = {}): Rec => ({ name: "him", kind: "take_card", at: [0, 0.38, 0.11], heading: 180, height: 1.2, take_asset_id: TAKE, matte_asset_id: MATTE, start_frame: 1, count: 131, ...over });
const stand = (over: Rec = {}): Rec => ({ name: "guard", kind: "stand_in", at: [2, 1, 0], heading: 30, pose: "standing", height: 1.8, colour: [0.2, 0.5, 0.3], ...over });
const guide = (over: Rec = {}): Rec => ({
  version: 1,
  name: "B1 push and arc",
  set: { id: SET, plan_revision: 7 },
  shot_id: SHOT,
  frames: 131,
  camera: {
    interpolation: "smooth",
    keys: [
      { frame: 1, at: [0, 3.8, 0.45], look_at: [0, 0.38, 0.66], focal: 24 },
      { frame: 131, at: [-1, 1, 0.9], look_at: [0, 0.38, 0.9], focal: 40 },
    ],
  },
  people: [card(), stand()],
  ...over,
});
const camera = (keys: Rec[], more: Rec = {}) => ({ camera: { keys, ...more } });
const key = (over: Rec = {}): Rec => ({ frame: 1, at: [0, 3, 1], look_at: [0, 0, 1], focal: 35, ...over });
const errorsOf = (g: unknown) => worker.validateGuide(g).errors.join(" | ");

describe("a shot guide's spec is checked the same way in the worker and the edge function", () => {
  it("is one text in both places, after the edge copy's two header lines", () => {
    const mjs = readFileSync("workers/blender/shotGuide.mjs", "utf8");
    const ts = readFileSync("supabase/functions/_shared/shotGuide.ts", "utf8");
    const lines = ts.split("\n");
    expect(lines[0]).toBe("// Same rules as workers/blender/shotGuide.mjs. shotGuide.test.ts holds the two together.");
    expect(lines[1]).toBe("// @ts-nocheck");
    expect(lines.slice(2).join("\n")).toBe(mjs);
    expect(edge.GUIDE_LIMITS).toEqual(worker.GUIDE_LIMITS);
    expect(edge.validateGuide(guide())).toEqual(worker.validateGuide(guide()));
  });

  it("holds the same limits the Python render holds", () => {
    const got = JSON.parse(
      execFileSync("python3", ["-c", `
import json, sys
sys.path.insert(0, "workers/blender")
import guide_geometry as GG
print(json.dumps(dict(version=GG.VERSION, fps=GG.FPS, frames=GG.MAX_FRAMES, keys=GG.MAX_KEYS, people=GG.MAX_PEOPLE, pathKeys=GG.MAX_PATH_KEYS, sizes=GG.SIZES, default=GG.DEFAULT_SIZE,
  sensor=GG.SENSOR, focal=list(GG.FOCAL), reach=GG.REACH, height=list(GG.HEIGHT), cardHeight=list(GG.CARD_HEIGHT), shake=GG.SHAKE_MAX, poses=sorted(GG.POSES), kinds=sorted(GG.KINDS),
  interpolations=sorted(GG.INTERPOLATIONS), cardWarnDegrees=GG.CARD_WARN_DEGREES, faceMinPx=GG.FACE_MIN_PX, leaveOut=GG.MAX_LEAVE_OUT, leaveOutName=GG.LEAVE_OUT_NAME)))
`], { encoding: "utf8" }),
    );
    expect(got.version).toBe(worker.GUIDE_VERSION);
    expect(got.fps).toBe(worker.GUIDE_FPS);
    expect(got.sizes).toEqual(worker.GUIDE_SIZES);
    expect(got.default).toBe(worker.GUIDE_DEFAULT_SIZE);
    expect(got.poses).toEqual([...worker.STAND_IN_POSES].sort());
    expect(got.kinds).toEqual([...worker.PERSON_KINDS].sort());
    expect(got.interpolations).toEqual([...worker.GUIDE_INTERPOLATIONS].sort());
    for (const k of ["frames", "keys", "people", "pathKeys", "sensor", "focal", "reach", "height", "cardHeight", "shake", "cardWarnDegrees", "faceMinPx", "leaveOut"]) {
      expect([k, (worker.GUIDE_LIMITS as Rec)[k]]).toEqual([k, got[k]]);
    }
    // a name a guide leaves out is held to the pattern a plan object's own name is held to: one pattern in the
    // plan's check (both copies), the guide's check (both copies) and the Python render
    const nameRule = (file: string) => /^const NAME = \/\^(.+)\$\/;$/m.exec(readFileSync(file, "utf8"))?.[1];
    const planRule = nameRule("supabase/functions/_shared/setPlan.ts");
    expect(planRule).toBe("[A-Za-z0-9][A-Za-z0-9_.-]{0,39}");
    for (const file of ["workers/blender/setPlan.mjs", "workers/blender/shotGuide.mjs", "supabase/functions/_shared/shotGuide.ts"]) expect([file, nameRule(file)]).toEqual([file, planRule]);
    expect(got.leaveOutName).toBe(planRule);
  });

  it("a guide that passes here is one the Python render takes, and it gives a card the same take frames", () => {
    const g = guide({ frames: 12, people: [card({ start_frame: 5, count: 4 })], camera: { keys: [key(), key({ frame: 12, at: [1, 2, 1] })] } });
    expect(worker.validateGuide(g).ok).toBe(true);
    const python = JSON.parse(
      execFileSync("python3", ["-c", `
import json, sys
sys.path.insert(0, "workers/blender")
import guide_geometry as GG
g = json.loads(sys.stdin.read())
frames, people = GG.check_guide(g)
track = GG.camera_track(g)
p = g["people"][0]
print(json.dumps(dict(frames=frames, people=people, size=list(GG.size_of(g)), rows=len(track), first=list(track[0]["at"]), last=list(track[-1]["at"]),
  take=[min(p["start_frame"] + n, p["start_frame"] + p["count"] - 1) for n in range(frames)])))
`], { encoding: "utf8", input: JSON.stringify(g) }),
    );
    expect(python).toMatchObject({ frames: 12, people: 1, size: worker.guideSize(g), rows: 12, first: [0, 3, 1], last: [1, 2, 1] });
    expect(python.take).toEqual(worker.takeFramesOf(g.people[0], 12));
    expect(python.take).toEqual([5, 6, 7, 8, 8, 8, 8, 8, 8, 8, 8, 8]);
  });
});

describe("a guide that passes", () => {
  it("is counted: frames, seconds, size, keys and the people by kind", () => {
    const got = worker.validateGuide(guide());
    expect(got).toEqual({ ok: true, errors: [], counts: { frames: 131, seconds: 5.458, width: 720, height: 1280, keys: 2, people: 2, stand_ins: 1, take_cards: 1, moving: 0, props: 0, moving_props: 0 } });
    expect(worker.validateGuide(guide({ size: "1080x1920" })).counts).toMatchObject({ width: 1080, height: 1920 });
    expect(worker.guideSize(guide({ size: "1080x1920" }))).toEqual([1080, 1920]);
    expect(worker.guideSize(guide())).toEqual([720, 1280]);
    expect(Object.keys(worker.GUIDE_SIZES)).toEqual(["720x1280", "1080x1920", "1280x720", "1920x1080"]);
    expect(worker.guideSize(guide({ size: "1920x1080" }))).toEqual([1920, 1080]);
    expect(worker.validateGuide(guide({ size: "1280x720" })).counts).toMatchObject({ width: 1280, height: 720 });
  });

  it("may have no people, a moving stand-in, a shake, and keys that give a heading", () => {
    expect(errorsOf(guide({ people: undefined }))).toBe("");
    const moving = stand({ at: undefined, path: [{ frame: 1, at: [0, 0, 0] }, { frame: 60, at: [3, 0, 0], heading: 90 }] });
    delete moving.at;
    expect(worker.validateGuide(guide({ people: [moving] })).counts).toMatchObject({ stand_ins: 1, moving: 1 });
    expect(errorsOf(guide(camera([key({ look_at: undefined, heading: 350, tilt: -5 }), key({ frame: 9, look_at: undefined, heading: 370 })], { shake: { amplitude: 0.6, seed: 4 }, interpolation: "linear" })))).toBe("");
  });

  it("puts no cap on a move beyond the numbers being numbers: round a person, over a railing, under the floor", () => {
    const keys = [0, 90, 180, 270, 360].map((deg, i) => key({ frame: 1 + i * 30, at: [3 * Math.sin((deg * Math.PI) / 180), 0.38 + 3 * Math.cos((deg * Math.PI) / 180), i === 2 ? -4 : 30 * i], look_at: [0, 0.38, 0.9], focal: i === 4 ? 2000 : 4 }));
    expect(errorsOf(guide(camera(keys)))).toBe("");
    expect(errorsOf(guide(camera([key({ at: [150000, -150000, 9000] })])))).toBe("");
  });

  it("gives the three stills and a card's take frame for every guide frame", () => {
    expect(worker.guideStills(131)).toEqual([
      { label: "first", frame: 1, file: "still_first.png" },
      { label: "middle", frame: 66, file: "still_middle.png" },
      { label: "last", frame: 131, file: "still_last.png" },
    ]);
    expect(worker.guideStills(1).map((s: { frame: number }) => s.frame)).toEqual([1, 1, 1]);
    expect(worker.guideStills(4).map((s: { frame: number }) => s.frame)).toEqual([1, 2, 4]);
    expect(worker.takeFramesOf({ start_frame: 40, count: 3 }, 5)).toEqual([40, 41, 42, 42, 42]);
    expect(worker.takeFramesOf({ start_frame: 1, count: 900 }, 3)).toEqual([1, 2, 3]);
    // what the worker decodes for a card: from its first frame, no more frames than the guide can show
    expect(worker.takeNeedOf({ start_frame: 40, count: 3 }, 5)).toEqual({ first: 40, count: 3, last: 42 });
    expect(worker.takeNeedOf({ start_frame: 7, count: 900 }, 3)).toEqual({ first: 7, count: 3, last: 9 });
    expect(worker.takeCardsOf(guide()).map((p: { name: string }) => p.name)).toEqual(["him"]);
    expect(worker.takeCardsOf(null)).toEqual([]);
  });
});

describe("a guide that does not pass is refused in plain sentences that name the field", () => {
  const cases: [string, unknown, RegExp][] = [
    ["not a record", [], /^The guide must be a record\.$/],
    ["a version it does not read", guide({ version: 2 }), /^version must be 1$/],
    ["no set", guide({ set: undefined }), /^set is missing: a guide names the built set it is rendered from$/],
    ["a set id that is not an id", guide({ set: { id: "palace", plan_revision: 1 } }), /^set\.id must be the built set's id$/],
    ["no plan revision", guide({ set: { id: SET } }), /^set\.plan_revision is missing$/],
    ["a plan revision that is text", guide({ set: { id: SET, plan_revision: "7" } }), /^set\.plan_revision must be a number$/],
    ["a plan revision of 0", guide({ set: { id: SET, plan_revision: 0 } }), /^set\.plan_revision must be between 1 and 2147483647$/],
    ["no shot", guide({ shot_id: undefined }), /^shot_id is missing: a guide is for one shot$/],
    ["no frames", guide({ frames: undefined }), /^frames is missing/],
    ["half a frame", guide({ frames: 12.5 }), /^frames must be a whole number/],
    ["more frames than the cap", guide({ frames: 481 }), /^frames must be between 1 and 480/],
    ["no frame at all", guide({ frames: 0 }), /^frames must be between 1 and 480/],
    ["a size that is not one of the four", guide({ size: "1080x1080" }), /^size must be one of 720x1280, 1080x1920, 1280x720, 1920x1080$/],
    ["a size from the prototype chain", guide({ size: "constructor" }), /^size must be one of/],
    ["no camera", guide({ camera: undefined }), /^camera is missing$/],
    ["no keys", guide({ camera: {} }), /^camera\.keys is missing$/],
    ["an empty list of keys", guide(camera([])), /^camera\.keys must have 1 to 120 keys, not 0$/],
    ["too many keys", guide({ frames: 480, ...camera(Array.from({ length: 121 }, (_, i) => key({ frame: i + 1 }))) }), /^camera\.keys must have 1 to 120 keys, not 121$/],
    ["a key that is not a record", guide(camera([7])), /^camera\.keys\[0\] must be a record$/],
    ["a key past the last frame", guide(camera([key({ frame: 132 })])), /^camera\.keys\[0\]\.frame must be between 1 and 131$/],
    ["keys out of order", guide(camera([key({ frame: 9 }), key({ frame: 9 })])), /^camera\.keys\[1\]\.frame is 9: a key comes after the one before it \(9\)$/],
    ["a key with no place", guide(camera([key({ at: undefined })])), /^camera\.keys\[0\]\.at is missing$/],
    ["a place of two numbers", guide(camera([key({ at: [0, 1] })])), /^camera\.keys\[0\]\.at must be 3 numbers$/],
    ["a place that is text", guide(camera([key({ at: [0, "1", 2] })])), /^camera\.keys\[0\]\.at\[1\] must be a number$/],
    ["a place beyond any set", guide(camera([key({ at: [0, 0, 200001] })])), /^camera\.keys\[0\]\.at\[2\] must be between -200000 and 200000$/],
    ["no lens", guide(camera([key({ focal: undefined })])), /^camera\.keys\[0\]\.focal is missing$/],
    ["a lens shorter than any", guide(camera([key({ focal: 3.9 })])), /^camera\.keys\[0\]\.focal must be between 4 and 2000$/],
    ["no aim", guide(camera([key({ look_at: undefined })])), /^camera\.keys\[0\]\.heading is missing$/],
    ["both ways to aim in one key", guide(camera([key({ heading: 10 })])), /^camera\.keys\[0\] gives both look_at and a heading or tilt/],
    ["a key that looks at itself", guide(camera([key({ look_at: [0, 3, 1] })])), /^camera\.keys\[0\]\.look_at is the point the camera stands on/],
    ["a tilt past straight down", guide(camera([key({ look_at: undefined, heading: 0, tilt: 91 })])), /^camera\.keys\[0\]\.tilt must be between -90 and 90$/],
    ["two ways to aim in one move", guide(camera([key(), key({ frame: 5, look_at: undefined, heading: 0 })])), /^camera\.keys mix the two ways to aim: 1 look at a point and 1 give a heading/],
    ["an interpolation it does not know", guide(camera([key()], { interpolation: "bezier" })), /^camera\.interpolation must be one of linear, smooth$/],
    ["a shake with no amplitude", guide(camera([key()], { shake: {} })), /^camera\.shake\.amplitude is missing$/],
    ["a shake past its most", guide(camera([key()], { shake: { amplitude: 5.1 } })), /^camera\.shake\.amplitude must be between 0 and 5$/],
    ["a shake seed that is not whole", guide(camera([key()], { shake: { amplitude: 1, seed: 1.5 } })), /^camera\.shake\.seed must be a whole number$/],
    ["people that are not a list", guide({ people: {} }), /^people must be a list$/],
    ["too many people", guide({ people: Array.from({ length: 61 }, (_, i) => stand({ name: `p${i}` })) }), /^people has 61; 60 is the most$/],
    ["a person with no name", guide({ people: [stand({ name: undefined })] }), /^people\[0\]\.name is missing$/],
    ["a name with a slash in it", guide({ people: [stand({ name: "a/b" })] }), /^people\[0\]\.name must be 1 to 40 letters/],
    ["two people with one name", guide({ people: [stand(), stand({ name: "GUARD" })] }), /^people\[1\]\.name is "GUARD", and another person has that name$/],
    ["a kind it does not know", guide({ people: [stand({ kind: "mannequin" })] }), /^people\[0\]\.kind must be one of stand_in, take_card$/],
    ["a pose it does not know", guide({ people: [stand({ pose: "kneeling" })] }), /^people\[0\]\.pose must be one of standing, seated_cross_legged, lying$/],
    ["a stand-in taller than any", guide({ people: [stand({ height: 3.1 })] }), /^people\[0\]\.height must be between 0\.3 and 3$/],
    ["a colour past 1", guide({ people: [stand({ colour: [0.5, 1.5, 0] })] }), /^people\[0\]\.colour\[1\] must be between 0 and 1$/],
    ["a stand-in with no place", guide({ people: [stand({ at: undefined })] }), /^people\[0\]\.at is missing: give a place, a path, or a mark of the set's plan$/],
    ["a place and a path", guide({ people: [stand({ path: [{ frame: 1, at: [0, 0, 0] }, { frame: 2, at: [1, 0, 0] }] })] }), /^people\[0\] gives both at and path/],
    ["a path of one key", guide({ people: [{ name: "w", kind: "stand_in", path: [{ frame: 1, at: [0, 0, 0] }] }] }), /^people\[0\]\.path must have 2 to 120 keys, not 1$/],
    ["a path key with no place", guide({ people: [{ name: "w", kind: "stand_in", path: [{ frame: 1 }, { frame: 2, at: [1, 0, 0] }] }] }), /^people\[0\]\.path\[0\]\.at is missing$/],
    ["a card on a path", guide({ people: [card({ path: [] })] }), /^people\[0\]\.path is not a field of the guide here/],
    ["a card with no height", guide({ people: [card({ height: undefined })] }), /^people\[0\]\.height is missing$/],
    ["a card with no take", guide({ people: [card({ take_asset_id: undefined })] }), /^people\[0\]\.take_asset_id is missing$/],
    ["a card with no matte", guide({ people: [card({ matte_asset_id: undefined })] }), /^people\[0\]\.matte_asset_id is missing$/],
    ["a take that is a path, not an id", guide({ people: [card({ take_asset_id: "meditate/B1/take.mp4" })] }), /^people\[0\]\.take_asset_id must be the id \(a uuid\) of a video asset of this project$/],
    ["a matte that is a link", guide({ people: [card({ matte_asset_id: "https://example.test/matte.mp4" })] }), /^people\[0\]\.matte_asset_id must be the id \(a uuid\) of a video asset of this project$/],
    ["a matte that is the take", guide({ people: [card({ matte_asset_id: TAKE.toUpperCase() })] }), /^people\[0\]\.matte_asset_id is the take itself: the matte is a second video, the take's matte as a grey picture, frame for frame$/],
    ["a folder of frames on a drive", guide({ people: [card({ frames_dir: "meditate/B1/fg" })] }), /^people\[0\]\.frames_dir is not a field of the guide here\. The fields are: name, kind, heading, note, mark, at, height, take_asset_id, matte_asset_id, start_frame, count, anchor, face_width$/],
    ["the old name of the first frame", guide({ people: [card({ start: 5 })] }), /^people\[0\]\.start is not a field of the guide here/],
    ["a card with no first frame", guide({ people: [card({ start_frame: undefined })] }), /^people\[0\]\.start_frame is missing$/],
    ["a card that starts at 0", guide({ people: [card({ start_frame: 0 })] }), /^people\[0\]\.start_frame must be between 1 and 99999$/],
    ["a card with no frames", guide({ people: [card({ count: 0 })] }), /^people\[0\]\.count must be between 1 and 99999$/],
    ["an anchor outside the picture", guide({ people: [card({ anchor: [0.5, 1.2] })] }), /^people\[0\]\.anchor\[1\] must be between 0 and 1$/],
    ["a face wider than the card", guide({ people: [card({ face_width: 1.5 })] }), /^people\[0\]\.face_width must be between 0\.005 and 1$/],
    ["a note that is not text", guide({ note: 5 }), /^note must be text of 400 characters or fewer$/],
    ["a leave_out that is one name, not a list", guide({ set: { id: SET, plan_revision: 7, leave_out: "cushion" } }), /^set\.leave_out must be a list of names: the top-level objects of the set's plan this guide leaves out of its own render$/],
    ["a leave_out that is null", guide({ set: { id: SET, plan_revision: 7, leave_out: null } }), /^set\.leave_out must be a list of names/],
    ["a leave_out that is a record", guide({ set: { id: SET, plan_revision: 7, leave_out: { cushion: true } } }), /^set\.leave_out must be a list of names/],
    ["too many names to leave out", guide({ set: { id: SET, plan_revision: 7, leave_out: Array.from({ length: 21 }, (_, i) => `n${i}`) } }), /^set\.leave_out has 21 names; 20 is the most$/],
    ["a name to leave out that is not text", guide({ set: { id: SET, plan_revision: 7, leave_out: ["cushion", 7] } }), /^set\.leave_out\[1\] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit$/],
    ["an empty name to leave out", guide({ set: { id: SET, plan_revision: 7, leave_out: [""] } }), /^set\.leave_out\[0\] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit$/],
    ["a name to leave out of 41 characters", guide({ set: { id: SET, plan_revision: 7, leave_out: ["c".repeat(41)] } }), /^set\.leave_out\[0\] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit$/],
    ["a name to leave out with a line break in it", guide({ set: { id: SET, plan_revision: 7, leave_out: ["cushion\nrack_L"] } }), /^set\.leave_out\[0\] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit$/],
    ["a name to leave out that ends in a line break", guide({ set: { id: SET, plan_revision: 7, leave_out: ["cushion\n"] } }), /^set\.leave_out\[0\] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit$/],
    ["a name to leave out with an angle bracket in it", guide({ set: { id: SET, plan_revision: 7, leave_out: ["<cushion>"] } }), /^set\.leave_out\[0\] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit$/],
    ["a name to leave out with a NUL in it", guide({ set: { id: SET, plan_revision: 7, leave_out: ["cushion\u0000"] } }), /^set\.leave_out\[0\] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit$/],
    ["a name to leave out with a space in it", guide({ set: { id: SET, plan_revision: 7, leave_out: ["rack L"] } }), /^set\.leave_out\[0\] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit$/],
    ["a name to leave out that starts with an underscore", guide({ set: { id: SET, plan_revision: 7, leave_out: ["_cushion"] } }), /^set\.leave_out\[0\] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit$/],
    ["a name left out twice", guide({ set: { id: SET, plan_revision: 7, leave_out: ["cushion", "rack_L", "cushion"] } }), /^set\.leave_out\[2\] is "cushion", and the list already names it$/],
  ];
  for (const [what, value, want] of cases) {
    it(what, () => {
      const got = worker.validateGuide(value);
      expect(got.ok).toBe(false);
      expect(got.errors[0]).toMatch(want);
      expect(edge.validateGuide(value)).toEqual(got);
    });
  }

  it("refuses a field it does not know, wherever it is, and says which fields there are", () => {
    expect(errorsOf(guide({ look: { film: "agx" } }))).toMatch(/^guide\.look is not a field of the guide here\. The fields are: version, name, note, set, shot_id, frames, size, camera, people, props$/);
    expect(errorsOf(guide({ materials: {} }))).toMatch(/^guide\.materials is not a field/);
    expect(errorsOf(guide({ set: { id: SET, plan_revision: 7, blend: "x.blend" } }))).toMatch(/^set\.blend is not a field of the guide here\. The fields are: id, plan_revision, leave_out$/);
    expect(errorsOf(guide({ set: { id: SET, plan_revision: 7, leaveOut: ["cushion"] } }))).toMatch(/^set\.leaveOut is not a field of the guide here/);
    expect(errorsOf(guide({ leave_out: ["cushion"] }))).toMatch(/^guide\.leave_out is not a field of the guide here/);
    expect(errorsOf(guide(camera([key()], { depth_of_field: true })))).toMatch(/^camera\.depth_of_field is not a field/);
    expect(errorsOf(guide(camera([key({ roll: 3 })])))).toMatch(/^camera\.keys\[0\]\.roll is not a field/);
    expect(errorsOf(guide(camera([key()], { shake: { amplitude: 1, speed: 2 } })))).toMatch(/^camera\.shake\.speed is not a field/);
    expect(errorsOf(guide({ people: [stand({ take_asset_id: TAKE })] }))).toMatch(/^people\[0\]\.take_asset_id is not a field of the guide here\. The fields are: name, kind, heading, note, mark, at, path, pose, height, colour$/);
    expect(errorsOf(guide({ people: [card({ pose: "standing" })] }))).toMatch(/^people\[0\]\.pose is not a field/);
    expect(errorsOf(guide({ people: [card({ relight: true })] }))).toMatch(/^people\[0\]\.relight is not a field/);
    const moving = { name: "w", kind: "stand_in", path: [{ frame: 1, at: [0, 0, 0], pose: "x" }, { frame: 2, at: [1, 0, 0] }] };
    expect(errorsOf(guide({ people: [moving] }))).toMatch(/^people\[0\]\.path\[0\]\.pose is not a field/);
  });

  it("never turns text, true or null into a number", () => {
    for (const bad of ["12", true, null, Number.NaN, Number.POSITIVE_INFINITY, [12], {}]) {
      expect(worker.strictGuideNumber(bad)).toBeNull();
      expect(worker.validateGuide(guide({ frames: bad })).ok).toBe(false);
    }
    expect(worker.strictGuideNumber(0)).toBe(0);
    expect(worker.strictGuideNumber(-2.5)).toBe(-2.5);
  });

  it("names every fault at once, up to sixty, and stops a guide too large to store before reading it", () => {
    const many = worker.validateGuide(guide({ version: 3, frames: 0, size: "x", people: [stand({ pose: "x", height: 9 })] }));
    expect(many.errors.length).toBeGreaterThanOrEqual(5);
    const flood = worker.validateGuide(guide({ frames: 480, ...camera(Array.from({ length: 100 }, () => ({}))) }));
    expect(flood.errors).toHaveLength(60);
    const big = worker.validateGuide(guide({ note: "x".repeat(100001) }));
    expect(big.errors).toEqual([expect.stringMatching(/^The guide is \d+ characters of JSON; 100000 is the most\.$/)]);
    const loop: Rec = guide();
    loop.self = loop;
    expect(worker.validateGuide(loop).errors).toEqual(["The guide cannot be written as JSON."]);
  });

  it("takes a take and a matte only as an asset's id: never a folder, a file or a link", () => {
    for (const ok of [TAKE, MATTE, TAKE.toUpperCase(), "3f2b9c1e-7a4d-4e0b-9c55-0a1b2c3d4e5f"]) expect([ok, worker.takeAssetIdOk(ok)]).toEqual([ok, true]);
    for (const bad of ["", "meditate/B1/fg", "/Volumes/T7/AVT/meditate/fg", "take.mp4", "https://example.test/a.mp4", `${TAKE} `, `${TAKE}/x`, TAKE.slice(1), 7, null, undefined, {}]) expect([bad, worker.takeAssetIdOk(bad)]).toEqual([bad, false]);
    // the validator has no folder rule left to pass
    expect((worker as Rec).takeFolderOk).toBeUndefined();
  });
});

describe("what a render's report says", () => {
  const reportOf = (over: Rec = {}): Rec => ({ frames: 131, void: { frames: [] }, inside_frames: [], under_ground_frames: [], people: [], ...over });
  const cardRow = (over: Rec = {}): Rec => ({
    name: "him",
    kind: "take_card",
    angle: { warn_past: 20, warn_frames: [], behind_frames: [], most: 4.2 },
    face: { limit: 96, under_count: 0, least: 140.2 },
    take: { held_frames: [] },
    ...over,
  });

  it("is that nothing needs saying when nothing does", () => {
    expect(worker.guideVerdict(reportOf({ people: [cardRow()] }))).toEqual({ tone: "ok", headline: "The guide rendered 131 frames with nothing to warn about.", lines: [] });
    expect(worker.guideVerdict(null)).toEqual({ tone: "none", headline: "This guide has not been rendered.", lines: [] });
  });

  it("is each thing to know as a sentence, and says none of them changed the move", () => {
    const got = worker.guideVerdict(
      reportOf({
        void: { frames: [{ frame: 9, void: 100, void_share: 0.0125 }, { frame: 10, void: 400, void_share: 0.05 }], worst: { frame: 10, void: 400, void_share: 0.05 } },
        inside_frames: [{ frame: 3, object: "railing" }, { frame: 4, object: "railing" }, { frame: 80, object: "person guard" }],
        under_ground_frames: [[100, 104], [110, 110]],
        people: [
          cardRow({ angle: { warn_past: 20, warn_frames: [[60, 100]], behind_frames: [[101, 110]], most: 123.456 }, face: { limit: 96, under_count: 40, least: 61.49 }, take: { held_frames: [[121, 131]] } }),
          { name: "guard", kind: "stand_in" },
        ],
      }),
    );
    expect(got.tone).toBe("warn");
    expect(got.headline).toBe("The guide rendered 131 frames. 6 things to know; none of them changed the move.");
    expect(got.lines).toEqual([
      "2 of 131 frames show void, where the set has nothing (most on frame 10: 5.00% of the frame).",
      "The camera stands inside an object, or cuts into one, on 3 of 131 frames (railing, person guard).",
      "The camera is under the ground on 6 of 131 frames (100 to 104, 110).",
      "him: the card is seen from more than 20 degrees off its front on 51 of 131 frames, and from behind on 10 (most 123.5 degrees). A card is one flat view of the take.",
      "him: the face is under 96 pixels wide on 40 of 131 frames (least 61). A mouth check on a redraw is not valid there.",
      "him: the take's last frame is held for 11 frames.",
    ]);
    expect(worker.guideVerdict(reportOf({ under_ground_frames: [[5, 5]] })).headline).toBe("The guide rendered 131 frames. 1 thing to know; none of them changed the move.");
  });

  it("writes stretches of frames as words", () => {
    expect(worker.guideRangeWords([[3, 5], [9, 9]])).toBe("3 to 5, 9");
    expect(worker.guideRangeWords([[1, 2], [4, 4], [6, 7], [9, 9], [11, 12], [14, 14]])).toBe("1 to 2, 4, 6 to 7, 9, and 2 more");
    expect(worker.guideRangeWords(undefined)).toBe("");
  });
});

// Held after the mutation check of 10 Dec 2026: each case below is a changed line of the validator that no test had caught.
describe("a guide is held at the edge of each limit, not only far past it", () => {
  const passes = (g: unknown) => {
    const got = worker.validateGuide(g);
    expect(got.errors).toEqual([]);
    expect(edge.validateGuide(g)).toEqual(got);
  };
  const refused = (g: unknown, want: RegExp) => {
    const got = worker.validateGuide(g);
    expect(got.ok).toBe(false);
    expect(got.errors.join(" | ")).toMatch(want);
    expect(edge.validateGuide(g)).toEqual(got);
  };
  const walker = (path: unknown[], over: Rec = {}): Rec => ({ name: "walker", kind: "stand_in", path, ...over });

  it("takes a name of 80 characters and a person's name of 40, and one more of either is refused", () => {
    passes(guide({ name: "x".repeat(80) }));
    refused(guide({ name: "x".repeat(81) }), /^name must be text of 80 characters or fewer$/);
    passes(guide({ people: [stand({ name: "a".repeat(40) })] }));
    refused(guide({ people: [stand({ name: "a".repeat(41) })] }), /^people\[0\]\.name must be 1 to 40 letters/);
  });

  it("takes the most keys and the most people there may be, and one more of either is refused", () => {
    const keys = (n: number) => Array.from({ length: n }, (_, i) => key({ frame: i + 1 }));
    passes(guide({ frames: 480, people: [], ...camera(keys(120)) }));
    refused(guide({ frames: 480, people: [], ...camera(keys(121)) }), /^camera\.keys must have 1 to 120 keys, not 121$/);
    const crowd = (n: number) => Array.from({ length: n }, (_, i) => stand({ name: `p${i}`, at: [i, 0, 0] }));
    passes(guide({ people: crowd(60) }));
    refused(guide({ people: crowd(61) }), /^people has 61; 60 is the most$/);
    const steps = (n: number) => Array.from({ length: n }, (_, i) => ({ frame: i + 1, at: [i * 0.01, 0, 0] }));
    passes(guide({ people: [walker(steps(120))] }));
    refused(guide({ people: [walker(steps(121))] }), /^people\[0\]\.path must have 2 to 120 keys, not 121$/);
  });

  it("takes a seed from 0 to 2147483647 and a heading to 36000 either way, and nothing past them", () => {
    const shaken = (seed: unknown) => guide(camera([key()], { shake: { amplitude: 1, seed } }));
    passes(shaken(0));
    passes(shaken(2147483647));
    refused(shaken(2147483648), /^camera\.shake\.seed must be between 0 and 2147483647$/);
    refused(shaken(-1), /^camera\.shake\.seed must be between 0 and 2147483647$/);
    const turned = (heading: number) => guide(camera([key({ look_at: undefined, heading })]));
    passes(turned(36000));
    passes(turned(-36000));
    refused(turned(36000.5), /^camera\.keys\[0\]\.heading must be between -36000 and 36000$/);
    passes(guide({ people: [stand({ heading: 36000 })] }));
    refused(guide({ people: [stand({ heading: 36000.5 })] }), /^people\[0\]\.heading must be between -36000 and 36000$/);
    passes(guide({ people: [walker([{ frame: 1, at: [0, 0, 0], heading: 36000 }, { frame: 2, at: [1, 0, 0] }])] }));
    refused(guide({ people: [walker([{ frame: 1, at: [0, 0, 0], heading: 36000.5 }, { frame: 2, at: [1, 0, 0] }])] }), /^people\[0\]\.path\[0\]\.heading must be between -36000 and 36000$/);
  });

  it("refuses half a frame, half a take frame and half a revision", () => {
    refused(guide(camera([key({ frame: 2.5 })])), /^camera\.keys\[0\]\.frame must be a whole number$/);
    refused(guide({ people: [walker([{ frame: 1.5, at: [0, 0, 0] }, { frame: 3, at: [1, 0, 0] }])] }), /^people\[0\]\.path\[0\]\.frame must be a whole number$/);
    refused(guide({ people: [card({ start_frame: 1.5 })] }), /^people\[0\]\.start_frame must be a whole number$/);
    refused(guide({ people: [card({ count: 2.5 })] }), /^people\[0\]\.count must be a whole number$/);
    refused(guide({ set: { id: SET, plan_revision: 1.5 } }), /^set\.plan_revision must be a whole number$/);
  });

  it("refuses a shot id that is text but not an id, and a camera that looks at where it stands, wherever that is", () => {
    refused(guide({ shot_id: "not-an-id" }), /^shot_id must be the shot's id$/);
    refused(guide({ shot_id: 5 }), /^shot_id must be the shot's id$/);
    refused(guide(camera([key({ at: [1, 2, 3], look_at: [1, 2, 3] })])), /^camera\.keys\[0\]\.look_at is the point the camera stands on: it has nowhere to look$/);
    refused(guide(camera([key({ at: [-4, 0.5, 2], look_at: [-4, 0.5, 2] })])), /^camera\.keys\[0\]\.look_at is the point the camera stands on/);
    passes(guide(camera([key({ at: [1, 2, 3], look_at: [-1, -2, -3] })])));
  });

  it("says a key that is not a record or is out of order once, and still names the faults beside it", () => {
    expect(worker.validateGuide(guide(camera([null as unknown as Rec, 5 as unknown as Rec]))).errors).toEqual(["camera.keys[0] must be a record", "camera.keys[1] must be a record"]);
    expect(worker.validateGuide(guide(camera([key({ frame: 5 }), key({ frame: 5 })]))).errors).toEqual(["camera.keys[1].frame is 5: a key comes after the one before it (5)"]);
    expect(worker.validateGuide(guide({ people: [walker([null, 7])] })).errors).toEqual(["people[0].path[0] must be a record", "people[0].path[1] must be a record"]);
    // every fault is named at once: a bad key does not hide the lens of 1 mm on the key beside it
    expect(worker.validateGuide(guide(camera([null as unknown as Rec, key({ frame: 2, focal: 1 })]))).errors).toEqual(["camera.keys[0] must be a record", "camera.keys[1].focal must be between 4 and 2000"]);
    expect(worker.validateGuide(guide(camera([key({ frame: 5 }), key({ frame: 4 })]))).errors).toEqual(["camera.keys[1].frame is 4: a key comes after the one before it (5)"]);
    expect(worker.validateGuide(guide({ people: [walker([{ frame: 3, at: [0, 0, 0] }, { frame: 3, at: [1, 0, 0] }])] })).errors).toEqual([
      "people[0].path[1].frame is 3: a key comes after the one before it (3)",
    ]);
  });

  it("counts what it can of a guide it refuses", () => {
    expect(worker.validateGuide(guide({ frames: "x", people: [] })).counts).toEqual({ frames: 0, seconds: 0, width: 720, height: 1280, keys: 2, people: 0, stand_ins: 0, take_cards: 0, moving: 0, props: 0, moving_props: 0 });
    expect(worker.validateGuide(guide({ camera: undefined, people: [] })).counts).toMatchObject({ frames: 131, seconds: 5.458, keys: 0 });
    expect(worker.validateGuide([]).counts).toEqual({ frames: 0, seconds: 0, width: 0, height: 0, keys: 0, people: 0, stand_ins: 0, take_cards: 0, moving: 0, props: 0, moving_props: 0 });
  });

  it("words a report's edges: exactly four stretches, a fourth object, a row that is no record, a stand-in with a card's fields", () => {
    expect(worker.guideRangeWords([[1, 2], [4, 4], [6, 7], [9, 9]])).toBe("1 to 2, 4, 6 to 7, 9");
    expect(worker.guideVerdict({})).toEqual({ tone: "ok", headline: "The guide rendered 0 frames with nothing to warn about.", lines: [] });
    const got = worker.guideVerdict({
      frames: 50,
      inside_frames: [{ frame: 1, object: "a" }, { frame: 2, object: "b" }, { frame: 3, object: "c" }, { frame: 4, object: "d" }],
      under_ground_frames: [[5, 5]],
      people: [null, { name: "guard", kind: "stand_in", angle: { warn_past: 20, warn_frames: [[1, 9]], behind_frames: [], most: 40 }, face: { limit: 96, under_count: 9, least: 10 } }],
    });
    expect(got.lines).toEqual(["The camera stands inside an object, or cuts into one, on 4 of 50 frames (a, b, c).", "The camera is under the ground on 1 of 50 frames (5)."]);
  });
});

describe("a guide may leave top-level objects of the set's plan out of its own render", () => {
  const leaving = (leave_out: unknown, over: Rec = {}): Rec => guide({ set: { id: SET, plan_revision: 7, leave_out }, ...over });
  const plan = (): Rec => ({
    version: 1,
    objects: [
      { name: "floor", kind: "plane" },
      { name: "cushion", kind: "group", children: [{ name: "seat", kind: "box" }, { name: "pad", kind: "box" }] },
      { name: "posts", kind: "repeat", child: { name: "post", kind: "cylinder" } },
      { name: "wall", kind: "box" },
    ],
  });
  const both = (g: unknown) => {
    const got = worker.validateGuide(g);
    expect(edge.validateGuide(g)).toEqual(got);
    return got;
  };

  it("is off unless the guide asks: a guide with no list, and one with an empty list, leave nothing out", () => {
    expect(both(guide()).errors).toEqual([]);
    expect(worker.leaveOutOf(guide())).toEqual([]);
    expect(both(leaving([])).errors).toEqual([]);
    expect(worker.leaveOutOf(leaving([]))).toEqual([]);
    // and the count of what a guide asks for is the same with a list as without one
    expect(both(leaving(["cushion"])).counts).toEqual(both(guide()).counts);
    for (const odd of [null, undefined, 5, "x", [], { set: 7 }, { set: { leave_out: "cushion" } }]) expect(worker.leaveOutOf(odd)).toEqual([]);
  });

  it("takes up to 20 names, each a name a plan object could have, in the guide's order", () => {
    const twenty = Array.from({ length: 20 }, (_, i) => `object_${i}`);
    expect(both(leaving(twenty)).errors).toEqual([]);
    expect(worker.leaveOutOf(leaving(twenty))).toEqual(twenty);
    // 40 characters, a digit first, dots, dashes and underscores: all names a plan can give an object
    expect(both(leaving(["c".repeat(40), "rack_L", "Cushion", "cushion", "9.post-a"])).errors).toEqual([]);
    expect(edge.leaveOutOf(leaving(["wall", "cushion"]))).toEqual(["wall", "cushion"]);
  });

  it("refuses, at the save, a name no plan object could have: nothing but letters, digits, dots, dashes and underscores gets through", () => {
    const words = "must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit";
    // a name is not tidied: a space at its end is not trimmed away, it is refused
    const bad = ["cushion ", " cushion", "rack L", "cushion\n", "a\nb", "a\tb", "<cushion>", "a\u0000b", 'cu"shion', "cushion/seat", "c".repeat(41), "", ".cushion", "-cushion", "_cushion", "coussin\u00e9", "\u5ea7"];
    for (const name of bad) expect([name, both(leaving([name])).errors]).toEqual([name, [`set.leave_out[0] ${words}`]]);
    // and every plan the plan's own check passes has only names this check passes: the two hold one pattern
    for (const name of ["a", "A1", "cushion", "rack_L", "wall.2", "post-3", "c".repeat(40)]) expect([name, both(leaving([name])).errors]).toEqual([name, []]);
  });

  it("names every bad entry of the list at once", () => {
    expect(both(leaving(["cushion", 5, "", "cushion", null])).errors).toEqual([
      "set.leave_out[1] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit",
      "set.leave_out[2] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit",
      'set.leave_out[3] is "cushion", and the list already names it',
      "set.leave_out[4] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit",
    ]);
  });

  it("holds the names to the plan: a top-level object goes, with everything a group or a repeat makes", () => {
    for (const side of [worker, edge]) {
      expect(side.leaveOutFromPlan(guide(), plan())).toEqual({ ok: true, names: [] });
      expect(side.leaveOutFromPlan(leaving([]), plan())).toEqual({ ok: true, names: [] });
      expect(side.leaveOutFromPlan(leaving(["cushion"]), plan())).toEqual({ ok: true, names: ["cushion"] });
      expect(side.leaveOutFromPlan(leaving(["wall", "posts", "cushion"]), plan())).toEqual({ ok: true, names: ["wall", "posts", "cushion"] });
    }
  });

  it("never passes over a name the plan does not have: the answer lists each one", () => {
    const one = worker.leaveOutFromPlan(leaving(["cushion", "cushon"]), plan());
    expect(one).toEqual({
      ok: false,
      missing: ["cushon"],
      error: 'the guide leaves out "cushon", and the set\'s plan has no top-level object of that name. set.leave_out names top-level objects of the plan, each by its name. Read the plan as it is now, correct the list, save the guide and queue it again.',
    });
    const two = worker.leaveOutFromPlan(leaving(["Cushion", "wall", "throne"]), plan());
    expect(two.missing).toEqual(["Cushion", "throne"]);
    expect(two.error).toMatch(/^the guide leaves out "Cushion", "throne", and the set's plan has no top-level object of those names\./);
    // an object inside a group or a repeat is not a top-level object: its group is what a guide names, and the words say which
    for (const [inner, holder] of [["seat", "cushion"], ["pad", "cushion"], ["post", "posts"]]) {
      for (const side of [worker, edge]) {
        expect(side.leaveOutFromPlan(leaving([inner]), plan())).toEqual({
          ok: false,
          missing: [inner],
          error: `the guide leaves out "${inner}", and the set's plan has no top-level object of that name. "${inner}" is inside "${holder}": name that. set.leave_out names top-level objects of the plan, each by its name. Read the plan as it is now, correct the list, save the guide and queue it again.`,
        });
      }
    }
    // each missing name that is inside something gets its own line; one that is nowhere in the plan gets none
    expect(worker.leaveOutFromPlan(leaving(["pad", "throne", "wall", "post"]), plan()).error).toBe(
      'the guide leaves out "pad", "throne", "post", and the set\'s plan has no top-level object of those names. "pad" is inside "cushion": name that. "post" is inside "posts": name that. set.leave_out names top-level objects of the plan, each by its name. Read the plan as it is now, correct the list, save the guide and queue it again.',
    );
    // found however deep it sits: a box in a group in a repeat in a group
    const deep = { version: 1, objects: [{ name: "floor", kind: "plane" }, { name: "hall", kind: "group", children: [{ name: "row", kind: "repeat", child: { name: "bay", kind: "group", children: [{ name: "lamp", kind: "box" }] } }] }] };
    for (const inner of ["row", "bay", "lamp"]) expect(worker.leaveOutFromPlan(leaving([inner]), deep).error).toContain(` "${inner}" is inside "hall": name that.`);
    // a name that is both a top-level object and inside another is the top-level one: nothing to correct
    expect(worker.leaveOutFromPlan(leaving(["hall"]), deep)).toEqual({ ok: true, names: ["hall"] });
    // a plan that is not a checked plan is read without a throw: odd children, a child that is no record
    const odd = { objects: [{ name: "a", kind: "group", children: "x", child: 7 }, { name: "b", kind: "group", children: [null, 5, { name: "c" }] }] };
    expect(worker.leaveOutFromPlan(leaving(["c", "zz"]), odd).error).toMatch(/those names\. "c" is inside "b": name that\. set\.leave_out names/);
    // a plan with no objects, or none at all, has no object of any name
    for (const none of [{}, { objects: [] }, { objects: "x" }, null, undefined]) expect(worker.leaveOutFromPlan(leaving(["cushion"]), none)).toMatchObject({ ok: false, missing: ["cushion"] });
    // the check refuses a name that would break a line; should one reach here anyway, it is shown as JSON shows it: one line, quoted
    expect(worker.leaveOutFromPlan(leaving(['a\nb"c']), plan()).error).toMatch(/^the guide leaves out "a\\nb\\"c", and/);
    expect(edge.leaveOutFromPlan(leaving(["cushion", "cushon"]), plan())).toEqual(one);
  });

  it("refuses a list that leaves no set to draw", () => {
    const all = worker.leaveOutFromPlan(leaving(["floor", "cushion", "posts", "wall"]), plan());
    expect(all).toEqual({ ok: false, missing: [], error: "the guide leaves out every object of the set's plan: there would be no set to draw. Take a name off set.leave_out, save the guide and queue it again." });
    expect(worker.leaveOutFromPlan(leaving(["floor", "cushion", "posts"]), plan()).ok).toBe(true);
  });

  it("says what was left out in one sentence, from the names and the count", () => {
    expect(worker.leftOutWords(["cushion"], 2)).toBe("Left out of this render, as the guide asks: cushion. That is 2 drawn objects fewer than the plan lays out. The plan is not changed.");
    expect(worker.leftOutWords(["cushion", "wall"], 1)).toBe("Left out of this render, as the guide asks: cushion, wall. That is 1 drawn object fewer than the plan lays out. The plan is not changed.");
    for (const odd of [null, undefined, -1, 1.5, "3"]) expect(worker.leftOutWords(["a"], odd)).toMatch(/That is 0 drawn objects fewer/);
    expect(edge.leftOutWords(["cushion"], 2)).toBe(worker.leftOutWords(["cushion"], 2));
  });

  it("is read the same way by the Python render: the names, the refusals and the sentence", () => {
    const python = (g: Rec, p: Rec) =>
      JSON.parse(
        execFileSync("python3", ["-c", `
import json, sys
sys.path.insert(0, "workers/blender")
import guide_geometry as GG
g, plan = json.loads(sys.stdin.read())
try:
    GG.check_guide(g)
    names = GG.leave_out_of(g)
    kept, left = GG.plan_without(plan, names)
    print(json.dumps(dict(ok=True, names=list(names), kept=[n["name"] for n in kept["objects"]], left=left, words=GG.left_out_words(left) if left else None)))
except ValueError as e:
    print(json.dumps(dict(ok=False, error=str(e))))
`], { encoding: "utf8", input: JSON.stringify([g, p]) }),
      );
    const small = (leave_out?: unknown): Rec => guide({ frames: 12, people: [], set: { id: SET, plan_revision: 7, ...(leave_out === undefined ? {} : { leave_out }) }, camera: { keys: [key()] } });
    // the plan's boxes carry what set_geometry needs to count them
    expect(python(small(), plan())).toEqual({ ok: true, names: [], kept: ["floor", "cushion", "posts", "wall"], left: null, words: null });
    expect(python(small([]), plan())).toMatchObject({ ok: true, names: [], left: null });
    const got = python(small(["wall", "cushion"]), plan());
    expect(got).toMatchObject({ ok: true, names: ["wall", "cushion"], kept: ["floor", "posts"], left: { names: ["wall", "cushion"], objects: 3 } });
    expect(got.words).toBe(worker.leftOutWords(["wall", "cushion"], 3));
    // the same list is refused by both, and the first sentence of the worker's is the Python's whole sentence
    for (const names of [["cushon"], ["Cushion", "wall", "throne"], ["floor", "cushion", "posts", "wall"], ["seat"], ["post", "throne", "pad"]]) {
      const js = worker.leaveOutFromPlan(small(names), plan());
      const py = python(small(names), plan());
      expect([names, js.ok, py.ok]).toEqual([names, false, false]);
      expect(js.error.startsWith(py.error)).toBe(true);
    }
    // and a list this check refuses is one the Python refuses too, should it ever be handed one
    for (const bad of ["cushion", null, ["cushion", "cushion"], [""], [7], Array.from({ length: 21 }, (_, i) => `n${i}`), ["cushion\n"], ["a\nb"], ["<cushion>"], ["a\u0000b"], ["c".repeat(41)], ["rack L"], ["_cushion"], ["coussin\u00e9"]]) {
      expect([bad, worker.validateGuide(small(bad)).ok]).toEqual([bad, false]);
      expect(python(small(bad), plan())).toMatchObject({ ok: false, error: expect.stringMatching(/^set\.leave_out /) });
    }
    // and the names this check takes are names the Python takes
    for (const good of [["c".repeat(40)], ["9.post-a", "rack_L"]]) {
      expect([good, worker.validateGuide(small(good)).ok]).toEqual([good, true]);
      expect(python(small(good), plan()).error).toMatch(/^the guide leaves out /);
    }
  });
});

describe("a guide may add props: plain solids that stand or move along their own keys", () => {
  const book = (over: Rec = {}): Rec => ({ name: "book", kind: "box", size: [0.16, 0.24, 0.04], colour: [0.35, 0.18, 0.08], path: [{ frame: 3, at: [0.2, 0.3, 1.25] }, { frame: 6, at: [0.35, 0.3, 1.2], rotate: [0, 25, 0] }, { frame: 10, at: [0.6, 0.1, 0], rotate: [0, 0, 40] }], interpolation: "smooth", ...over });
  const can = (over: Rec = {}): Rec => ({ name: "can", kind: "cylinder", radius: 0.04, height: 0.12, at: [1, 0, 0], rotate: [0, 0, 30], ...over });
  const withProps = (props: unknown) => guide({ frames: 12, props, camera: { keys: [key()] } });

  it("is the same rules in the edge copy", () => {
    expect(edge.PROP_KINDS).toEqual(worker.PROP_KINDS);
    expect(edge.validateGuide(withProps([book(), can()]))).toEqual(worker.validateGuide(withProps([book(), can()])));
  });

  it("passes a moving box and a still cylinder, and counts them", () => {
    const got = worker.validateGuide(withProps([book(), can()]));
    expect(got.errors).toEqual([]);
    expect(got.counts).toMatchObject({ props: 2, moving_props: 1 });
    expect(errorsOf(withProps([book({ interpolation: undefined }), can({ rotate: undefined, colour: [1, 1, 1], note: "the stack" })]))).toBe("");
    expect(errorsOf(withProps([]))).toBe("");
    expect(worker.propsOf(withProps([book(), can()])).map((p: Rec) => p.name)).toEqual(["book", "can"]);
    expect(worker.propsOf(guide())).toEqual([]);
  });

  it("refuses a bad prop in plain sentences that name the field", () => {
    const cases: [unknown, RegExp][] = [
      ["book", /^props must be a list$/],
      [Array.from({ length: 13 }, (_, i) => can({ name: `c${i}` })), /^props has 13; 12 is the most$/],
      [[book(), book({ name: "BOOK" })], /props\[1\]\.name is "BOOK", and another prop has that name/],
      [[book({ kind: "sphere" })], /props\[0\]\.kind must be one of box, cylinder/],
      [[book({ name: "a book" })], /props\[0\]\.name must be 1 to 40 letters/],
      [[book({ size: [0.16, 0.24] })], /props\[0\]\.size must be 3 numbers/],
      [[book({ size: [0.005, 0.24, 0.04] })], /props\[0\]\.size\[0\] must be between 0\.01 and 20/],
      [[book({ radius: 0.1 })], /props\[0\]\.radius is not a field of the guide here/],
      [[can({ radius: 11 })], /props\[0\]\.radius must be between 0\.005 and 10/],
      [[can({ height: undefined })], /props\[0\]\.height is missing/],
      [[can({ size: [1, 1, 1] })], /props\[0\]\.size is not a field of the guide here/],
      [[book({ colour: [2, 0, 0] })], /props\[0\]\.colour\[0\] must be between 0 and 1/],
      [[book({ at: [0, 0, 0] })], /props\[0\] gives at or rotate and a path/],
      [[book({ path: [{ frame: 1, at: [0, 0, 0] }] })], /props\[0\]\.path must have 2 to 240 keys, not 1/],
      [[book({ path: [{ frame: 4, at: [0, 0, 0] }, { frame: 2, at: [0, 0, 0] }] })], /props\[0\]\.path\[1\]\.frame is 2: a key comes after the one before it/],
      [[book({ path: [{ frame: 1, at: [0, 0, 0] }, { frame: 13, at: [0, 0, 0] }] })], /props\[0\]\.path\[1\]\.frame must be between 1 and 12/],
      [[book({ path: [{ frame: 1, at: [0, 0, 0], heading: 4 }, { frame: 2, at: [0, 0, 0] }] })], /props\[0\]\.path\[0\]\.heading is not a field of the guide here. The fields are: frame, at, rotate/],
      [[book({ path: [{ frame: 1, at: [0, 0, 0], rotate: [0, "9", 0] }, { frame: 2, at: [0, 0, 0] }] })], /props\[0\]\.path\[0\]\.rotate\[1\] must be a number/],
      [[book({ interpolation: "bouncy" })], /props\[0\]\.interpolation must be one of linear, smooth/],
      [[can({ interpolation: "linear" })], /props\[0\]\.interpolation is for a prop that moves along a path/],
      [[can({ at: undefined })], /props\[0\]\.at is missing/],
      [[can({ rotate: [0, 0, 36001] })], /props\[0\]\.rotate\[2\] must be between -36000 and 36000/],
    ];
    for (const [props, want] of cases) {
      const words = errorsOf(withProps(props));
      expect([JSON.stringify(props).slice(0, 60), words]).toEqual([JSON.stringify(props).slice(0, 60), expect.stringMatching(want)]);
      expect(edge.validateGuide(withProps(props)).errors).toEqual(worker.validateGuide(withProps(props)).errors);
    }
  });

  it("holds the same limits the Python render holds, and a guide that passes here is one the Python render takes", () => {
    const got = JSON.parse(
      execFileSync("python3", ["-c", `
import json, sys
sys.path.insert(0, "workers/blender")
import guide_geometry as GG
g = json.loads(sys.stdin.read())
GG.check_guide(g)
print(json.dumps(dict(props=GG.MAX_PROPS, propKeys=GG.MAX_PROP_KEYS, kinds=list(GG.PROP_KINDS), size=list(GG.PROP_SIZE), radius=list(GG.PROP_RADIUS),
  middle=[list(GG.prop_track(p, g["frames"])[4]) for p in g["props"]])))
`], { encoding: "utf8", input: JSON.stringify(withProps([book({ interpolation: "linear" }), can()])) }),
    );
    expect(got.props).toBe(worker.GUIDE_LIMITS.props);
    expect(got.propKeys).toBe(worker.GUIDE_LIMITS.propKeys);
    expect(got.kinds).toEqual(worker.PROP_KINDS);
    expect(got.size).toEqual(worker.GUIDE_LIMITS.propSize);
    expect(got.radius).toEqual(worker.GUIDE_LIMITS.propRadius);
    // frame 5 is two thirds of the way from the key on 3 to the key on 6
    got.middle[0].forEach((v: number, i: number) => expect(v).toBeCloseTo([0.3, 0.3, 1.2 + 0.05 / 3, 0, 50 / 3, 0][i], 9));
    expect(got.middle[1]).toEqual([1, 0, 0, 0, 0, 30]);
  });
});
