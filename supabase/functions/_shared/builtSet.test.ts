import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BLEND_MAX_BYTES,
  REPORT_MAX_CHARS,
  SET_BUILD_METHOD,
  SET_TEXTURES_CAN,
  TEXTURE_BUCKET,
  TEXTURE_MAX_BYTES,
  acceptSetBuild,
  isSetBuild,
  setAlreadyFiled,
  setBuildJob,
  setBuildPaths,
  setBuildSummary,
  setMatchesJob,
  setImageAssets,
  setTextureFiles,
  textureBudget,
  texturedMaterials,
} from "./builtSet.ts";

const UID = "3ca10935-8c3d-4479-9a0c-8bfe8050840c";
const PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
const SET = "7d1b3f0e-52a4-4a0e-9a53-0f6f5c1f6a11";
const JOB = "19da2f19-52db-40c0-9a71-68acea0580e5";
const HASH = "f4a84baf7b75fabe609a85f3834af17e28c86ca73e4856602f59bccce9d5365d";

const plan = JSON.parse(readFileSync("workers/blender/__fixtures__/meditate_terrace_plan.json", "utf8")) as Record<string, unknown>;
const settings = { method_id: SET_BUILD_METHOD, shot_id: null, set_id: SET, plan_revision: 3, preview: true, inputs: {}, cost_usd: 0 };
const named = { setId: SET, planRevision: 3, preview: true };
const row = { id: SET, name: "Meditate terrace", status: "queued", plan, plan_revision: 3, last_job_id: JOB, built_revision: null, blend_path: null };

const PIXELS = 540 * 960;
const viewCount = (name: string, over: Record<string, unknown> = {}) => ({ name, file: `view_${name}.png`, width: 540, height: 960, pixels: PIXELS, object: PIXELS - 100_000, sky: 100_000, void: 0, void_share: 0, inside: "", ...over });
const report = (over: Record<string, unknown> = {}) => ({
  version: 1,
  plan_name: "Meditate terrace",
  rendered: true,
  pct: 50,
  samples: 16,
  engine: "BLENDER_EEVEE",
  blender: "5.3.0",
  scene: { objects: 344, by_kind: { box: 84 }, lowest_z: -420, ground_level: -420 },
  skipped: [],
  flat_materials: [],
  views: ["6547", "6548", "6549", "6550"].map((n) => viewCount(n)),
  orbits: [{ name: "seat", dir: "orbit_seat", frames: 96, width: 540, height: 960, pixels: PIXELS, void_pixels: 0, void_frames: [], worst: null, inside_frames: [] }],
  ...over,
});
const files = (over: Record<string, unknown> = {}) => ({
  blend: { sha256: HASH, bytes: 377_806 },
  report: { sha256: HASH, bytes: 9_120 },
  views: ["6547", "6548", "6549", "6550"].map((name) => ({ name, sha256: HASH, bytes: 812_000 })),
  orbits: [{ name: "seat", sha256: HASH, bytes: 4_100_000 }],
  ...over,
});
const body = (reportOver: Record<string, unknown> = {}, filesOver: Record<string, unknown> = {}) => ({ report: report(reportOver), files: files(filesOver) });
const errorOf = (raw: unknown) => {
  const got = acceptSetBuild(raw, plan);
  return got.ok ? "" : got.error;
};

describe("set build job", () => {
  it("knows its own rows and reads the set and the revision only from the row", () => {
    expect(isSetBuild({ job_kind: "blender", settings })).toBe(true);
    expect(isSetBuild({ job_kind: "blender", settings: { method_id: "subject-3d-build" } })).toBe(false);
    expect(isSetBuild({ job_kind: "edit", settings })).toBe(false);
    expect(isSetBuild(null)).toBe(false);
    expect(setBuildJob(settings)).toEqual({ ok: true, ...named });
    expect(setBuildJob({ ...settings, preview: false })).toMatchObject({ preview: false });
    // anything but an outright false is the small size
    expect(setBuildJob({ ...settings, preview: "no" })).toMatchObject({ preview: true });
    expect(setBuildJob({ ...settings, preview: undefined })).toMatchObject({ preview: true });
    expect(setBuildJob({ ...settings, set_id: "../x" }).ok).toBe(false);
    expect(setBuildJob({ ...settings, plan_revision: "3" }).ok).toBe(false);
    expect(setBuildJob({ ...settings, plan_revision: 0 }).ok).toBe(false);
    expect(setBuildJob({ ...settings, plan_revision: 1.5 }).ok).toBe(false);
    expect(setBuildJob(null).ok).toBe(false);
  });

  it("runs a job only for the set that names it back, at the plan the set holds now", () => {
    expect(setMatchesJob(row, JOB, named)).toMatchObject({ ok: true, name: "Meditate terrace" });
    expect(setMatchesJob({ ...row, status: "building" }, JOB.toUpperCase(), named).ok).toBe(true);
    expect(setMatchesJob(null, JOB, named)).toMatchObject({ ok: false, error: expect.stringMatching(/not found/) });
    // a job row a client wrote by hand, pointing at a set another job builds
    expect(setMatchesJob({ ...row, last_job_id: "00000000-0000-4000-8000-000000000009" }, JOB, named)).toMatchObject({ ok: false, error: "this job is not the one that builds its set" });
    expect(setMatchesJob({ ...row, last_job_id: null }, JOB, named).ok).toBe(false);
    // the plan was saved again after the job was queued
    expect(setMatchesJob({ ...row, plan_revision: 4, status: "draft" }, JOB, named)).toMatchObject({ ok: false, error: expect.stringMatching(/saved again after this build was queued \(the job is for revision 3, the plan is at revision 4\)/) });
    expect(setMatchesJob({ ...row, status: "complete" }, JOB, named)).toMatchObject({ ok: false, error: expect.stringMatching(/already built/) });
    expect(setMatchesJob({ ...row, status: "failed" }, JOB, named)).toMatchObject({ ok: false, error: expect.stringMatching(/marked failed/) });
    expect(setMatchesJob({ ...row, plan: null }, JOB, named)).toMatchObject({ ok: false, error: "the set has no plan" });
    // a plan that reached the row some other way and does not pass the check is not handed to a worker
    const bad = { ...plan, ground: undefined };
    expect(setMatchesJob({ ...row, plan: bad }, JOB, named)).toMatchObject({ ok: false, error: expect.stringMatching(/the plan does not pass its check: ground is missing/) });
  });

  it("knows when the same job has already filled the set in", () => {
    const done = { ...row, status: "incomplete", built_revision: 3, blend_path: `${UID}/${PID}/sets/${SET}/${JOB}/set.blend` };
    expect(setAlreadyFiled(done, JOB, named)).toBe(true);
    expect(setAlreadyFiled({ ...done, status: "complete" }, JOB, named)).toBe(true);
    expect(setAlreadyFiled(row, JOB, named)).toBe(false);
    expect(setAlreadyFiled({ ...done, built_revision: 2 }, JOB, named)).toBe(false);
    expect(setAlreadyFiled({ ...done, last_job_id: SET }, JOB, named)).toBe(false);
    expect(setAlreadyFiled({ ...done, blend_path: "" }, JOB, named)).toBe(false);
    expect(setAlreadyFiled(null, JOB, named)).toBe(false);
  });

  it("puts every file of one build in that job's own folder", () => {
    const paths = setBuildPaths(UID, PID, SET, JOB, plan);
    const folder = `${UID}/${PID}/sets/${SET}/${JOB}`;
    expect(paths.blend).toBe(`${folder}/set.blend`);
    expect(paths.report).toBe(`${folder}/report.json`);
    expect(paths.views).toEqual(["6547", "6548", "6549", "6550"].map((name) => ({ name, path: `${folder}/view_${name}.png` })));
    expect(paths.orbits).toEqual([{ name: "seat", path: `${folder}/orbit_seat.mp4`, frames: 96 }]);
    // a name that is not a name never becomes a path
    const odd = setBuildPaths(UID, PID, SET, JOB, { views: [{ name: "../../x" }, { name: "ok" }, 7], orbits: "none" });
    expect(odd.views).toEqual([{ name: "ok", path: `${folder}/view_ok.png` }]);
    expect(odd.orbits).toEqual([]);
  });
});

describe("a set build reads only its own project's texture files", () => {
  const OTHER_USER = "11111111-2222-4333-8444-555555555555";
  const OTHER_PROJECT = "99999999-8888-4777-8666-555555555555";
  const owner = { userId: UID, projectId: PID };
  const at = (name: string, user = UID, project = PID) => `${user}/${project}/textures/${name}`;
  const textured = (pbr: Record<string, unknown>, more: Record<string, unknown> = {}) => ({ ...plan, materials: { ...(plan.materials as Record<string, unknown>), paving: { kind: "pbr", ...pbr }, ...more } });

  it("lists each file the plan names once, when every one is in the job's own folder", () => {
    const set = textured({ base_colour: at("paving_diff.jpg"), normal: at("paving_nor_gl.png"), scale: 2 }, { wall: { kind: "pbr", base_colour: at("paving_diff.jpg"), roughness_map: at("wall_rough.jpg") } });
    expect(setTextureFiles(set, owner)).toEqual({ ok: true, paths: [at("paving_diff.jpg"), at("paving_nor_gl.png"), at("wall_rough.jpg")] });
    expect(setTextureFiles(plan, owner)).toEqual({ ok: true, paths: [] });
    expect([TEXTURE_BUCKET, TEXTURE_MAX_BYTES, SET_TEXTURES_CAN]).toEqual(["project-references", 32 * 1024 * 1024, "set_textures"]);
  });

  it("stops a plan that names another user's file, another project's, or a file that only looks like its own", () => {
    const refused = (path: string) => {
      const got = setTextureFiles(textured({ base_colour: at("ok.jpg"), normal: path }), owner);
      return got.ok ? "" : got.error;
    };
    for (const path of [at("a.png", OTHER_USER), at("a.png", UID, OTHER_PROJECT), at("a.png", PID, UID), at("a.png", UID.toUpperCase()), `${UID}x/${PID}/a.png`]) {
      expect(refused(path), path).toBe(`texture file ${path} is not in this project's own folder. A build reads only files under <your user id>/<this project's id>/ in the project-references bucket. Put the file there, name that path in the plan, save it and build again.`);
    }
    // a "." folder is dropped by Storage's web address, so the path would name another file: it is never signed
    for (const path of [`${UID}/${PID}/./a.png`, `${UID}/${PID}/textures/./a.png`, `${UID}/./${PID}/a.png`, `./${UID}/${PID}/a.png`, `${UID}/${PID}/../${PID}/a.png`, `${UID}/${PID}/a.exr`]) {
      expect(refused(path), path).toBe(`material paving: its normal is not written as a texture file's path (<your user id>/<this project's id>/.../<name>.jpg, .jpeg or .png, with no folder named "." or ".."). Change it in the plan, save it and build again.`);
    }
    // the job's user and project are the job row's: with none, nothing is anyone's
    expect(setTextureFiles(textured({ base_colour: at("ok.jpg") }), { userId: "", projectId: PID }).ok).toBe(false);
    expect(setTextureFiles(textured({ base_colour: at("ok.jpg") }), { userId: UID, projectId: "" }).ok).toBe(false);
  });

  it("reads an image asset this user owns even when its path is outside this project's folder", () => {
    const WALL = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee1";
    const pictured = { ...plan, materials: { ...(plan.materials as Record<string, unknown>), wall: { kind: "image", asset_id: WALL } } };
    const bucketOf = () => "project-references";
    const row = { id: WALL, user_id: UID, project_id: OTHER_PROJECT, asset_type: "reference_image", file_url: at("wall.jpg", UID, OTHER_PROJECT) };
    expect(setImageAssets(pictured, [row], owner, bucketOf)).toEqual({ ok: true, assets: [{ assetId: WALL, path: at("wall.jpg", UID, OTHER_PROJECT), bucket: "project-references", key: `asset:${WALL}` }] });
    expect(setImageAssets(plan, [], owner, bucketOf)).toEqual({ ok: true, assets: [] });
    expect(setImageAssets(pictured, [{ ...row, user_id: OTHER_USER }], owner, bucketOf).ok).toBe(false);
    expect(setImageAssets(pictured, [{ ...row, file_url: at("wall.jpg", OTHER_USER, PID) }], owner, bucketOf).ok).toBe(false);
    expect(setImageAssets(pictured, [{ ...row, asset_type: "reference_video" }], owner, bucketOf).ok).toBe(false);
    expect(setImageAssets(pictured, [], owner, bucketOf).ok).toBe(false);
  });

  it("weighs a plan's texture files before a link is signed, as the scene file will pack them", () => {
    const MB = 1024 * 1024;
    const one = textured({ base_colour: at("a.jpg"), normal: at("a_nor.png") });
    expect(textureBudget(one, { [at("a.jpg")]: 6 * MB, [at("a_nor.png")]: 9 * MB })).toEqual({ ok: true, bytes: 15 * MB });
    expect(textureBudget(plan, {})).toEqual({ ok: true, bytes: 0 });
    // one file past the most a file may be
    expect(textureBudget(one, { [at("a.jpg")]: 32 * MB + 1, [at("a_nor.png")]: MB })).toEqual({ ok: false, error: `texture file ${at("a.jpg")} is 32 MB; 32 MB is the most a texture file may be. Use a smaller picture (a 4K JPEG is enough for a set), then build the set again.` });
    expect(textureBudget(one, { [at("a.jpg")]: 40 * MB, [at("a_nor.png")]: MB })).toMatchObject({ ok: false, error: expect.stringMatching(/a\.jpg is 40 MB; 32 MB is the most/) });
    // a file whose size Storage does not give is not weighed as nothing
    for (const sizes of [{ [at("a.jpg")]: MB }, { [at("a.jpg")]: MB, [at("a_nor.png")]: NaN }, { [at("a.jpg")]: MB, [at("a_nor.png")]: 0 }, { [at("a.jpg")]: MB, [at("a_nor.png")]: "9" }]) {
      expect(textureBudget(one, sizes as never)).toEqual({ ok: false, error: `texture file ${at("a_nor.png")} has no size in AVT's Storage. Upload it again, then build the set again.` });
    }
    // 25 files of 31 MB are 775 MB: each is allowed, together they are more than a scene file can pack
    const many = { ...plan, materials: { ...(plan.materials as Record<string, unknown>), ...Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`m${i}`, { kind: "pbr", base_colour: at(`m${i}.jpg`) }])) } };
    const each = (bytes: number) => Object.fromEntries(Array.from({ length: 25 }, (_, i) => [at(`m${i}.jpg`), bytes]));
    expect(textureBudget(many, each(30 * MB))).toEqual({ ok: true, bytes: 750 * MB });
    const over = textureBudget(many, { ...each(31 * MB), [at("m7.jpg")]: 32 * MB });
    expect(over).toEqual({
      ok: false,
      error: `this plan's texture files come to 776 MB as the scene file packs them; 768 MB is the most one build reads, so the scene file stays under the 1 GB AVT takes. The largest: ${at("m7.jpg")} (32 MB), ${at("m0.jpg")} (31 MB), ${at("m1.jpg")} (31 MB). Use smaller pictures (4K JPEGs are enough for a set) or texture fewer materials, then build the set again.`,
    });
    // a file used as colour and as data is packed twice, and is counted twice
    const twice = { ...many, materials: { ...(many.materials as Record<string, unknown>), m0: { kind: "pbr", base_colour: at("m0.jpg"), roughness_map: at("m0.jpg") } } };
    expect(textureBudget(many, each(30 * MB)).ok).toBe(true);
    const doubled = textureBudget(twice, each(30 * MB));
    expect(doubled.ok).toBe(false);
    expect(doubled).toMatchObject({ error: expect.stringMatching(/come to 780 MB as the scene file packs them; 768 MB is the most.*m0\.jpg \(60 MB, packed twice: it is used as colour and as data\)/) });
    // and the most it lets through leaves room under what AVT takes as a scene file
    expect(768 * MB).toBeLessThanOrEqual(BLEND_MAX_BYTES - 256 * MB);
  });

  it("files a build only when every textured material was drawn from its files", () => {
    const set = textured({ base_colour: at("paving_diff.jpg"), normal: at("paving_nor_gl.png"), scale: 2 }, { scan: { kind: "pbr", colour: [0.5, 0.5, 0.5] } });
    expect(texturedMaterials(set)).toEqual([{ name: "paving", scale: 2, files: { base_colour: at("paving_diff.jpg"), normal: at("paving_nor_gl.png") } }]);
    const textures = [
      { path: at("paving_diff.jpg"), width: 4096, height: 4096, bytes: 6_000_000, sha256: HASH, loads: 1 },
      { path: at("paving_nor_gl.png"), width: 4096, height: 4096, bytes: 9_000_000, sha256: HASH.replace("f4", "0a"), loads: 1 },
    ];
    // an older worker's build: the picture was named and a flat colour was drawn
    const old = acceptSetBuild(body({ flat_materials: [{ name: "paving", why: "flat" }] }), set);
    expect(old).toEqual({ ok: false, error: "the build did not draw material paving from its picture files. Update the worker on the Studio (pull and restart), then build the set again." });
    expect(acceptSetBuild(body(), set).ok).toBe(false);
    expect(acceptSetBuild(body({ textured_materials: [{ name: "paving" }], flat_materials: [{ name: "paving", why: "flat" }], textures }), set).ok).toBe(false);
    // each file the plan names is in the report with its size and its sha256, or the build is not filed
    const unnamed = (rows: unknown) => acceptSetBuild(body({ textured_materials: [{ name: "paving" }], textures: rows }), set);
    const missing = (path: string) => ({ ok: false, error: `the build's report does not give texture file ${path} with its size and sha256. Update the worker on the Studio (pull and restart), then build the set again.` });
    expect(unnamed([])).toEqual(missing(at("paving_diff.jpg")));
    expect(acceptSetBuild(body({ textured_materials: [{ name: "paving" }] }), set)).toEqual(missing(at("paving_diff.jpg")));
    expect(unnamed([textures[0]])).toEqual(missing(at("paving_nor_gl.png")));
    expect(unnamed([textures[0], { ...textures[1], sha256: "abc" }])).toEqual(missing(at("paving_nor_gl.png")));
    expect(unnamed([textures[0], { path: textures[1].path, bytes: textures[1].bytes }])).toEqual(missing(at("paving_nor_gl.png")));
    expect(unnamed([textures[0], { ...textures[1], bytes: 0 }])).toEqual(missing(at("paving_nor_gl.png")));
    expect(unnamed([textures[0], { ...textures[1], bytes: 33 * 1024 * 1024 }])).toEqual(missing(at("paving_nor_gl.png")));
    // the list kept on the set is the plan's own, whatever else the worker wrote beside the name
    const got = acceptSetBuild(body({ textured_materials: [{ name: "paving", scale: 99, files: { base_colour: "elsewhere.jpg" } }], flat_materials: [{ name: "scan", why: "no picture" }], textures: [...textures, { path: "someone/else.jpg", bytes: 1, sha256: HASH }, { ...textures[0], extra: "words" }] }), set);
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.value.report.textured_materials).toEqual(texturedMaterials(set));
    // and so is the list of files: the plan's paths, each with the size and sha256 the build read
    expect(got.value.report.textures).toEqual(textures);
    expect(got.value.complete).toBe(true);
    expect(got.value.words).toMatch(/1 material is drawn as a flat colour: scan\./);
    expect(got.value.words).toMatch(/1 material is drawn from picture files: paving\.$/);
  });
});

describe("a set build's result is checked against the plan before anything is stored", () => {
  it("takes a build with no void as complete and works the words out itself", () => {
    const got = acceptSetBuild(body({ verdict: { complete: false, words: "void everywhere" }, extra: "kept" }), plan);
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.value.complete).toBe(true);
    expect(got.value.voidPixels).toBe(0);
    expect(got.value.frames).toBe(100);
    expect(got.value.words).toBe("No void in 100 rendered frames: every pixel saw an object or the sky. The far ground counts as an object and closes most views, so this does not say the set is finished.");
    // the worker's own verdict is not kept
    expect(got.value.report.verdict).toEqual({ complete: true, words: got.value.words, void_pixels: 0, frames: 100 });
    expect(got.value.report.extra).toBe("kept");
    expect(got.value.files.orbits).toEqual([{ name: "seat", sha256: HASH, bytes: 4_100_000, frames: 96 }]);
    expect(setBuildSummary("Meditate terrace", got.value)).toBe(`set: Meditate terrace, 344 objects, 4 stills, 1 clips, scene file 377806 bytes. ${got.value.words}`);
  });

  it("reports a set whose orbit shows any void as incomplete, in words, with the frames", () => {
    const orbit = { ...report().orbits[0], void_frames: [{ frame: 40, void: 3 }, { frame: 41, void: 129_600 }, { frame: 80, void: 5 }], inside_frames: [{ frame: 31, object: "monastery" }, { frame: 32, object: "<b>x</b>" }] };
    const got = acceptSetBuild(body({ orbits: [orbit] }), plan);
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.value.complete).toBe(false);
    expect(got.value.voidPixels).toBe(129_608);
    expect(got.value.words).toMatch(/^Incomplete\. Orbit seat shows void in 3 of its 96 frames: 40 to 41, 80\. The worst is frame 41, with 25\.0% of the picture\./);
    // a name that is not a plan name is not shown as one
    expect(got.value.words).toMatch(/Orbit seat passes inside monastery, an object on 2 of its 96 frames: 31 to 32\./);
    const kept = (got.value.report.orbits as Record<string, unknown>[])[0];
    expect(kept.void_pixels).toBe(129_608);
    expect(kept.worst).toEqual({ frame: 41, void: 129_600, void_share: 0.25 });
    // one void pixel in one still is enough
    const one = acceptSetBuild(body({ views: [viewCount("6547", { void: 1, object: PIXELS - 100_001 }), viewCount("6548"), viewCount("6549"), viewCount("6550")] }), plan);
    expect(one.ok && one.value.complete).toBe(false);
    expect(one.ok && one.value.words).toMatch(/View 6547 shows void in under 0\.01% of its picture \(1 pixels\)\./);
  });

  it("refuses counts that do not add up or do not match the plan", () => {
    expect(errorOf(null)).toBe("the worker sent no set");
    expect(errorOf({ files: files() })).toBe("the build has no report");
    expect(errorOf(body({ rendered: false }))).toMatch(/was not rendered/);
    expect(errorOf(body({ scene: {} }))).toMatch(/how many objects were built/);
    expect(errorOf(body({ views: report().views.slice(0, 3) }))).toBe("the report counts 3 views; the plan names 4");
    expect(errorOf(body({ orbits: [] }))).toBe("the report counts 0 orbits; the plan names 1");
    const swapped = [viewCount("6548"), viewCount("6547"), viewCount("6549"), viewCount("6550")];
    expect(errorOf(body({ views: swapped }))).toBe("the report's view 1 is not the plan's view 6547");
    const short = [viewCount("6547", { object: 5 }), viewCount("6548"), viewCount("6549"), viewCount("6550")];
    expect(errorOf(body({ views: short }))).toBe("view 6547: its object, sky and void pixels do not add up to its picture");
    const wrongSize = [viewCount("6547", { pixels: 10 }), viewCount("6548"), viewCount("6549"), viewCount("6550")];
    expect(errorOf(body({ views: wrongSize }))).toMatch(/view 6547 does not count every pixel of its 540 by 960 frame/);
    const negative = [viewCount("6547", { void: -1, object: PIXELS - 100_000 + 1 }), viewCount("6548"), viewCount("6549"), viewCount("6550")];
    expect(errorOf(body({ views: negative }))).toMatch(/do not add up/);
    const orbit = report().orbits[0];
    expect(errorOf(body({ orbits: [{ ...orbit, frames: 48 }] }))).toBe("orbit seat: the report counts 48 frames; the plan asks for 96");
    expect(errorOf(body({ orbits: [{ ...orbit, void_frames: [{ frame: 97, void: 1 }] }] }))).toMatch(/out of order, out of range or counts no void/);
    expect(errorOf(body({ orbits: [{ ...orbit, void_frames: [{ frame: 5, void: 1 }, { frame: 5, void: 1 }] }] }))).toMatch(/out of order/);
    expect(errorOf(body({ orbits: [{ ...orbit, void_frames: [{ frame: 5, void: 0 }] }] }))).toMatch(/counts no void/);
    expect(errorOf(body({ orbits: [{ ...orbit, void_frames: [{ frame: 5, void: PIXELS + 1 }] }] }))).toMatch(/out of range/);
    expect(errorOf(body({ orbits: [{ ...orbit, void_frames: null }] }))).toMatch(/does not list its void frames/);
    expect(errorOf(body({ orbits: [{ ...orbit, inside_frames: [{ frame: 0, object: "monastery" }] }] }))).toMatch(/inside an object is out of order or out of range/);
    expect(errorOf(body({ notes: "x".repeat(REPORT_MAX_CHARS) }))).toMatch(/the report is \d+ characters; it may be 200000/);
    expect(errorOf({ report: { ...report(), when: new Date() }, files: files() })).toMatch(/not plain data/);
  });

  it("refuses a build that did not upload every file", () => {
    expect(errorOf({ report: report() })).toMatch(/no record of the files/);
    expect(errorOf(body({}, { blend: { sha256: "nope", bytes: 5 } }))).toBe("the scene file has no sha256");
    expect(errorOf(body({}, { blend: { sha256: HASH, bytes: 0 } }))).toBe("the scene file has no size");
    expect(errorOf(body({}, { blend: { sha256: HASH, bytes: BLEND_MAX_BYTES + 1 } }))).toMatch(/the scene file is 1024 MB; it may be 1024 MB|the scene file is \d+ MB/);
    expect(errorOf(body({}, { report: undefined }))).toMatch(/no record of the report file/);
    expect(errorOf(body({}, { views: files().views.slice(1) }))).toMatch(/one still for every view and one clip for every orbit/);
    expect(errorOf(body({}, { orbits: [] }))).toMatch(/one still for every view and one clip for every orbit/);
    expect(errorOf(body({}, { orbits: [{ name: "other", sha256: HASH, bytes: 5 }] }))).toBe("the clip for orbit seat is missing or out of order");
    expect(errorOf(body({}, { views: [...files().views.slice(0, 3), { name: "6550", sha256: HASH, bytes: 0 }] }))).toBe("the still for view 6550 has no size");
  });

  it("keeps a list of what was not built, held to names and short reasons", () => {
    const got = acceptSetBuild(body({ skipped: [{ name: "rock", why: "a mesh file from Storage is not loaded by this build yet" }, { name: "<script>", why: "x\u0000y".repeat(100) }, 7], flat_materials: [{ name: "scan", why: "flat" }] }), plan);
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    const skipped = got.value.report.skipped as { name: string; why: string }[];
    expect(skipped.map((s) => s.name)).toEqual(["rock", "unnamed"]);
    expect(skipped[1].why.length).toBeLessThanOrEqual(120);
    expect(skipped[1].why).not.toMatch(/\u0000/);
    // an object left out is a hole in the set: the build is stored as incomplete
    expect(got.value.complete).toBe(false);
    expect(got.value.words).toMatch(/2 objects were not built: rock \(a mesh file from Storage is not loaded by this build yet\)/);
    expect(got.value.words).toMatch(/1 material is drawn as a flat colour: scan\. A pbr material is textured once it names a base_colour file\./);
  });

  it("calls a plan with no camera incomplete: nothing was measured", () => {
    const bare = { ...plan, views: [], orbits: [] };
    const got = acceptSetBuild({ report: report({ views: [], orbits: [] }), files: files({ views: [], orbits: [] }) }, bare);
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect(got.value.complete).toBe(false);
    expect(got.value.words).toMatch(/Nothing was rendered, so nothing was measured/);
  });
});
