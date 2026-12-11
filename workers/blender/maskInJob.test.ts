import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { maskInCardCommand, maskInCardScriptPath, maskInCompCommand, maskInCompScriptPath, plateDecodeCommand, plateProbeCommand, readPlateProbe } from "./allowlist.mjs";
import { MASK_IN_FINISH, maskInStills, validateMaskInOptions } from "./maskIn.mjs";
import { MASK_IN_CAN, MASK_IN_METHOD, MASK_IN_REPORT_MAX_BYTES, maskInInputs, maskInReason, maskInSaid, readMaskInReport, runMaskIn } from "./maskInJob.mjs";
import { WORKER_CAN, pollOnce, resolveBlenderBin, silentReviewArgv, spawnCommand } from "./worker.mjs";
import { MATTE_ID, MATTE_SHA, TAKE_ID, TAKE_SHA, guideSpec } from "./__fixtures__/shotGuideReport.mjs";
import * as edge from "../../supabase/functions/_shared/maskInJob.ts";

type Rec = Record<string, unknown>;
const sha = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const HOST = "p.supabase.co";
const PLATE_ID = "00000000-0000-4000-8000-0000000000d1";
const PLATE_SHA = "d1".repeat(32);
/** A read link as the claim signs one. The token is the part that must never be written anywhere. */
const TOKEN = "sekret-token-4c1";
const signed = (path: string) => `https://${HOST}/storage/v1/object/sign/project-references/${path}?token=${TOKEN}`;
const up = (name: string) => `https://${HOST}/storage/v1/object/upload/sign/project-exports/u/p/guides/g1/mask-ins/j1/${name}?token=y`;
const handed = (role: string, assetId: string, sha256: string, name: string) => ({ role, assetId, bucket: "project-references", path: `u/p/${name}`, sha256, bytes: 4000, name, signedUrl: signed(`u/p/${name}`) });

/** A six-frame guide with one take card and one stand-in, which a mask-in leaves out. */
const spec6 = (over: Rec = {}) =>
  guideSpec({
    frames: 6,
    camera: { keys: [{ frame: 1, at: [0, 3.8, 0.5], look_at: [0, 0.38, 0.7], focal: 24 }, { frame: 6, at: [-0.3, 2.6, 0.7], look_at: [0, 0.38, 0.8], focal: 32 }] },
    people: [
      { name: "him", kind: "take_card", at: [0, 0.38, 0.11], heading: 180, height: 1.2, take_asset_id: TAKE_ID, matte_asset_id: MATTE_ID, start_frame: 1, count: 6 },
      { name: "guard", kind: "stand_in", at: [2, 1, 0], heading: 30, height: 1.8 },
    ],
    ...over,
  });

const claimOf = (spec: Rec = spec6(), over: Rec = {}) => ({
  render: { id: "j1", settings: { method_id: MASK_IN_METHOD } },
  guide: { id: "g1", name: "B1 push in", spec, specRevision: 2, shotId: spec.shot_id },
  maskIn: { id: "m1", plateAssetId: PLATE_ID, options: {} },
  plate: handed("plate", PLATE_ID, PLATE_SHA, "plate.mp4"),
  takes: [{ card: "him", take: handed("take", TAKE_ID, TAKE_SHA, "take.mp4"), matte: handed("matte", MATTE_ID, MATTE_SHA, "take_matte.mp4") }],
  uploads: {
    clip: { path: "u/p/guides/g1/mask-ins/j1/mask_in.mp4", signedUrl: up("mask_in.mp4"), token: "y" },
    report: { path: "u/p/guides/g1/mask-ins/j1/report.json", signedUrl: up("report.json"), token: "y" },
    stills: (maskInStills(spec.frames as number) as { label: string; frame: number | null; file: string }[]).map((s) => ({ label: s.label, frame: s.frame, path: `u/p/guides/g1/mask-ins/j1/${s.file}`, signedUrl: up(s.file), token: "y" })),
  },
  ...over,
});

describe("the worker and AVT name a mask-in the same way", () => {
  it("has one method id, one capability and one report size in both places", () => {
    expect(MASK_IN_METHOD).toBe("mask-in");
    expect(MASK_IN_METHOD).toBe(edge.MASK_IN_METHOD);
    expect(MASK_IN_CAN).toBe(edge.MASK_IN_CAN);
    expect(WORKER_CAN).toContain(MASK_IN_CAN);
    expect(MASK_IN_REPORT_MAX_BYTES).toBe(edge.MASK_IN_REPORT_FILE_MAX_BYTES);
  });

  it("keeps a mask-in's files in the folder the claim signs: four stills, named as the worker writes them", () => {
    const paths = edge.maskInPaths("u", "p", "g1", "j1", 6);
    expect(paths.clip).toBe("u/p/guides/g1/mask-ins/j1/mask_in.mp4");
    expect(paths.report).toBe("u/p/guides/g1/mask-ins/j1/report.json");
    expect(paths.stills.map((s) => s.path.split("/").pop())).toEqual(["still_first.png", "still_middle.png", "still_last.png", "still_head_closest.png"]);
    expect(paths.stills.map((s) => s.frame)).toEqual([1, 3, 6, null]);
  });
});

describe("what a claim hands a mask-in", () => {
  it("is a guide with one take card, the plate the mask-in names, the card's two files and a signed place for six files", () => {
    const got = maskInInputs(claimOf(), HOST) as Rec;
    expect(got).toMatchObject({ ok: true, guideId: "g1", specRevision: 2, name: "B1 push in" });
    expect((got.person as Rec).name).toBe("him");
    expect(got.options).toEqual({ frame_map: null, finish: { ...MASK_IN_FINISH } });
    expect(got.plate).toMatchObject({ role: "plate", assetId: PLATE_ID });
    expect((got.takes as Rec[]).length).toBe(1);
    expect(((got.uploads as Rec).stills as Rec[]).map((s) => s.label)).toEqual(["first", "middle", "last", "head_closest"]);
  });

  it("is refused in words when the guide has no take card, or two", () => {
    const none = spec6({ people: [{ name: "guard", kind: "stand_in", at: [2, 1, 0], heading: 30, height: 1.8 }] });
    expect(maskInInputs(claimOf(none, { takes: [] }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/take card/) });
    const him = (spec6().people as Rec[])[0];
    const two = spec6({ people: [him, { ...him, name: "him2", at: [1, 0.38, 0.11] }] });
    expect(maskInInputs(claimOf(two), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/one take card/) });
  });

  it("is refused when the plate is not the one the mask-in names, is not signed from this project's Storage, or the options do not pass", () => {
    const other = "00000000-0000-4000-8000-0000000000d2";
    expect(maskInInputs(claimOf(spec6(), { plate: handed("plate", other, PLATE_SHA, "plate.mp4") }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/did not hand the plate/) });
    expect(maskInInputs(claimOf(spec6(), { plate: { ...handed("plate", PLATE_ID, PLATE_SHA, "plate.mp4"), signedUrl: "https://elsewhere.example/plate.mp4" } }), HOST)).toMatchObject({ ok: false });
    expect(maskInInputs(claimOf(spec6(), { plate: undefined }), HOST)).toMatchObject({ ok: false });
    expect(maskInInputs(claimOf(spec6(), { maskIn: { plateAssetId: PLATE_ID, options: { finish: { wrap: 0.5 } } } }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/options do not pass/) });
    expect(maskInInputs(claimOf(spec6(), { maskIn: { plateAssetId: PLATE_ID, options: { finish: { choke: 0.15 } } } }), HOST)).toMatchObject({ ok: false });
    expect(maskInInputs(claimOf(spec6(), { maskIn: null }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/no mask-in/) });
  });

  it("is refused when an upload link is missing, out of order or not on this project's Storage", () => {
    const good = claimOf();
    for (const uploads of [
      { ...good.uploads, clip: { signedUrl: "http://p.supabase.co/x" } },
      { ...good.uploads, report: null },
      { ...good.uploads, stills: good.uploads.stills.slice(0, 3) },
      { ...good.uploads, stills: [...good.uploads.stills].reverse() },
      { ...good.uploads, stills: good.uploads.stills.map((s, i) => (i === 3 ? { ...s, signedUrl: "https://elsewhere.example/a.png" } : s)) },
    ]) {
      expect(maskInInputs({ ...good, uploads }, HOST)).toMatchObject({ ok: false });
    }
  });
});

describe("the commands a mask-in runs", () => {
  it("are the repo's own two scripts, with paths the worker made and no number from a job row", () => {
    expect(existsSync(maskInCardScriptPath())).toBe(true);
    expect(existsSync(maskInCompScriptPath())).toBe(true);
    const card = maskInCardCommand({ blender: "/b/Blender", guideFile: "/w/guide.json", cardsFile: "/w/cards.json", outDir: "/w/card" });
    expect(card.slice(0, 6)).toEqual(["/b/Blender", "--python-exit-code", "1", "-b", "--factory-startup", "-P"]);
    expect(card[6]).toBe(maskInCardScriptPath());
    expect(card.slice(7, 14)).toEqual(["--", "--guide", "/w/guide.json", "--cards", "/w/cards.json", "--out", "/w/card"]);
    expect(() => maskInCardCommand({ blender: "Blender", guideFile: "/w/guide.json", cardsFile: "/w/cards.json", outDir: "/w/card" })).toThrow(/absolute/);

    const comp = maskInCompCommand({ python: "/v/bin/python", cardDir: "/w/card", plateDir: "/w/plate", conformFile: "/w/conform.json", inputsFile: "/w/inputs.json", outDir: "/w", ffmpeg: "/f/ffmpeg", finish: { ...MASK_IN_FINISH } });
    expect(comp[0]).toBe("/v/bin/python");
    expect(comp).toContain(maskInCompScriptPath());
    expect(JSON.parse(comp[comp.indexOf("--settings") + 1])).toEqual({ ...MASK_IN_FINISH });
    expect(comp[comp.indexOf("--card") + 1]).toBe("/w/card");
    expect(comp[comp.indexOf("--plate") + 1]).toBe("/w/plate");
    // a finish that is not six plain numbers never reaches a command line
    expect(() => maskInCompCommand({ python: "/v/bin/python", cardDir: "/w/card", plateDir: "/w/plate", conformFile: "/w/conform.json", inputsFile: "/w/inputs.json", outDir: "/w", ffmpeg: "/f/ffmpeg", finish: { ...MASK_IN_FINISH, wrap: "0.15; rm -rf /" } })).toThrow();
  });

  it("count a plate's frames without decoding it, and read its colour tags as said or not said", () => {
    const probe = plateProbeCommand({ ffprobe: "/f/ffprobe", file: "/c/plate.mp4" });
    expect(probe).toContain("-count_packets");
    expect(probe[probe.length - 1]).toBe("/c/plate.mp4");
    const out = (extra: Rec) => JSON.stringify({ streams: [{ codec_type: "video", width: 1080, height: 1920, avg_frame_rate: "24/1", nb_read_packets: "96", ...extra }] });
    expect(readPlateProbe(out({ color_space: "bt709", color_range: "tv" }))).toMatchObject({ frames: 96, width: 1080, height: 1920, fps: 24, colour: { space: "bt709", range: "tv" } });
    expect(readPlateProbe(out({}))).toMatchObject({ colour: { space: null, range: null } });
    expect(readPlateProbe(out({ color_space: "unknown" }))).toMatchObject({ colour: { space: null } });
    expect(readPlateProbe("not json")).toBeNull();
  });

  it("decode plate frames 1 to a count by frame number, at the guide's size, with one named filter and no model", () => {
    const decode = plateDecodeCommand({ ffmpeg: "/f/ffmpeg", plateFile: "/c/plate.mp4", outDir: "/w/plate", count: 96, width: 720, height: 1280 });
    const graph = decode[decode.indexOf("-filter_complex") + 1];
    expect(graph).toContain("sws_flags=accurate_rnd+full_chroma_int+bicubic");
    expect(graph).toContain("select='between(n,0,95)'");
    expect(graph).toContain("scale=720:1280");
    // by frame number: no frame-rate filter, no retime, no in-between frames
    expect(graph).not.toMatch(/fps=|minterpolate|framerate|tblend/);
    expect(decode.slice(decode.indexOf("-fps_mode"), decode.indexOf("-fps_mode") + 2)).toEqual(["-fps_mode", "passthrough"]);
    expect(decode[decode.length - 1]).toBe("/w/plate/f_%04d.png");
    expect(() => plateDecodeCommand({ ffmpeg: "/f/ffmpeg", plateFile: "/c/plate.mp4", outDir: "/w/plate", count: 1201, width: 720, height: 1280 })).toThrow(/count/);
    expect(() => plateDecodeCommand({ ffmpeg: "/f/ffmpeg", plateFile: "/c/plate.mp4", outDir: "/w/plate", count: 96, width: 4000, height: 1280 })).toThrow(/size/);
    expect(() => plateDecodeCommand({ ffmpeg: "/f/ffmpeg", plateFile: "plate.mp4", outDir: "/w/plate", count: 96, width: 720, height: 1280 })).toThrow(/absolute/);
  });
});

describe("what the scripts say", () => {
  it("keeps the script's own sentence over a later line, and the proof line for the job's log", () => {
    expect(maskInReason("Traceback...\nHe was not masked in: the plate has 4 frames and the guide 6. Queue the mask-in again when that is put right.\nBlender quit")).toMatch(/^He was not masked in: the plate has 4 frames/);
    expect(maskInSaid("PROGRESS 0.5 frame 3\nMASKIN proof: inside the solid core of his matte the composite differs from his card by at most 0 of 255 levels\n{\"ok\":true}")).toEqual(["proof: inside the solid core of his matte the composite differs from his card by at most 0 of 255 levels"]);
  });

  it("reads a report only when it is of this guide and carries the proof at 0", () => {
    const dir = mkdtempSync(join(tmpdir(), "avt-maskin-report-"));
    const file = join(dir, "report.json");
    const good = { kind: "mask-in", rendered: true, frames: 6, width: 720, height: 1280, proof: { levels: 0, pixels: 5000 } };
    const write = (v: unknown) => writeFileSync(file, typeof v === "string" ? v : JSON.stringify(v));
    write(good);
    expect(readMaskInReport(file, spec6())).toMatchObject({ kind: "mask-in" });
    for (const bad of [{ ...good, frames: 7 }, { ...good, width: 1080 }, { ...good, kind: "shot-guide" }, { ...good, rendered: false }, "{not json"]) {
      write(bad);
      expect(() => readMaskInReport(file, spec6())).toThrow(/Nothing was saved/);
    }
    for (const proof of [{ levels: 1, pixels: 5000 }, { levels: 0, pixels: 0 }, { levels: "0", pixels: 5000 }, undefined]) {
      write({ ...good, proof });
      expect(() => readMaskInReport(file, spec6())).toThrow(/does not carry the proof/);
    }
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("the worker loop", () => {
  const apiOf = (calls: Rec[], claim: unknown = claimOf()) =>
    vi.fn(async (b: Rec) => {
      calls.push(b);
      if (b.action === "claim") return claim;
      if (b.action === "complete") return { ok: true, status: "complete", words: "He is laid over the plate on 6 frames." };
      return { ok: true };
    });

  it("finishes a mask-in with the worker's Python, uploads each file as what it is and clears its folder", async () => {
    const calls: Rec[] = [];
    const body = { maskIn: { report: {}, files: {} } };
    let workDir = "";
    const maskIn = vi.fn(async (_claim: unknown, opts: Rec) => {
      workDir = String(opts.workDir);
      expect(existsSync(workDir)).toBe(true);
      expect(opts.blender).toBe("/b");
      expect(opts.python).toBe("/v/python");
      // a mask-in reads no folder on the Studio: the worker's media root is not handed to it
      expect("root" in opts).toBe(false);
      expect(opts.reviewArgv).toBe(silentReviewArgv);
      expect(typeof opts.runCommand).toBe("function");
      expect(typeof opts.songCopy).toBe("function");
      await (opts.uploadFile as (url: string, file: string, type: string) => Promise<unknown>)(up("still_first.png"), "/w/still_first.png", "image/png");
      return body;
    });
    const uploadFile = vi.fn(async () => ({ sha256: sha("x"), bytes: 1 }));
    const result = await pollOnce({ api: apiOf(calls) as never, workerId: "w", root: "/root", blender: "/b", python: "/v/python", maskIn: maskIn as never, uploadFile: uploadFile as never });
    expect(result).toEqual({ id: "j1", ok: true });
    expect(calls[0]).toMatchObject({ action: "claim", can: expect.arrayContaining([MASK_IN_CAN]) });
    expect(uploadFile).toHaveBeenCalledExactlyOnceWith(up("still_first.png"), "/w/still_first.png", undefined, undefined, "image/png");
    expect(calls.find((c) => c.action === "complete")).toMatchObject({ renderId: "j1", workerId: "w", maskIn: body.maskIn });
    const lines = calls.filter((c) => c.action === "progress").map((c) => String(c.line));
    expect(lines[lines.length - 1]).toBe("done mask-in on B1 push in: He is laid over the plate on 6 frames.");
    expect(existsSync(workDir)).toBe(false);
  });

  it("fails the job with the reason, and still clears its folder", async () => {
    const calls: Rec[] = [];
    let workDir = "";
    const maskIn = vi.fn(async (_claim: unknown, opts: Rec) => {
      workDir = String(opts.workDir);
      throw new Error("The plate is 30 frames a second and a guide is 24. Queue the mask-in again.");
    });
    const result = await pollOnce({ api: apiOf(calls) as never, workerId: "w", root: "/root", blender: "/b", maskIn: maskIn as never, uploadFile: vi.fn() as never });
    expect(result).toEqual({ id: "j1", ok: false });
    expect(calls.find((c) => c.action === "fail")).toMatchObject({ error: expect.stringMatching(/^Failed\. The plate is 30 frames a second/) });
    expect(calls.some((c) => c.action === "complete")).toBe(false);
    expect(existsSync(workDir)).toBe(false);
  });
});

// ---- the whole job, for real, on SYNTHETIC media: guide_fixture's coloured figure and ffmpeg's test pattern.
// Nothing of anybody is read. Skipped when Blender, ffmpeg or a Python with numpy and OpenCV is not on the machine.
const firstThere = (...paths: (string | undefined)[]) => paths.find((p) => !!p && existsSync(p)) ?? null;
const FFMPEG = firstThere(process.env.AVT_FFMPEG, "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg");
const FFPROBE = firstThere(process.env.AVT_FFPROBE, "/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe", "/usr/bin/ffprobe");
const PYTHON = firstThere(process.env.AVT_BLENDER_PYTHON, join(homedir(), ".avt-venv/bin/python"));
let BLENDER: string | null = null;
try {
  BLENDER = firstThere(resolveBlenderBin());
} catch {
  BLENDER = null;
}
const hasMedia = !!FFMPEG && !!FFPROBE && !!PYTHON;
const hasAll = hasMedia && !!BLENDER;

describe.skipIf(!hasMedia)("a plate that cannot be paired to the guide stops the job in words, before anything is rendered (real ffmpeg, synthetic plate)", () => {
  let dir = "";
  const plateOf = (name: string, size: string, rate: number, frames: number) => {
    const file = join(dir, name);
    execFileSync(FFMPEG as string, ["-hide_banner", "-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", `testsrc2=s=${size}:r=${rate}`, "-frames:v", String(frames), "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", file]);
    return file;
  };
  const run = async (plateFile: string, options: Rec = {}) => {
    const workDir = mkdtempSync(join(dir, "job-"));
    const fetchOne = vi.fn(async (input: Rec) => {
      if (input.role !== "plate") throw new Error("the take was fetched before the plate was read");
      return { path: plateFile, sha256: sha(readFileSync(plateFile)), verified: false, cached: false };
    });
    const said: string[] = [];
    const job = runMaskIn(claimOf(spec6(), { maskIn: { plateAssetId: PLATE_ID, options } }), {
      workDir,
      dir: join(dir, "cache"),
      fetchOne: fetchOne as never,
      say: async (_e: string, extra: { detail?: string } = {}) => void said.push(String(extra.detail ?? "")),
      uploadFile: vi.fn() as never,
      runCommand: spawnCommand,
      reviewArgv: silentReviewArgv,
      storageHost: HOST,
      // no Blender is at this path: a job that got as far as rendering would say so
      blender: "/nowhere/Blender",
      python: PYTHON as string,
      ffmpeg: FFMPEG as string,
      ffprobe: FFPROBE as string,
    });
    return { job, said, fetchOne };
  };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "avt-maskin-plates-"));
    mkdirSync(join(dir, "cache"), { recursive: true });
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("a plate shorter than the guide", async () => {
    const { job, fetchOne } = await run(plateOf("short.mp4", "720x1280", 24, 4));
    await expect(job).rejects.toThrow(/4 frames.*6|6.*4 frames/s);
    expect(fetchOne).toHaveBeenCalledTimes(1);
  });

  it("a plate at 30 frames a second, unless the mask-in says how its frames are paired", async () => {
    const { job } = await run(plateOf("thirty.mp4", "720x1280", 30, 12));
    await expect(job).rejects.toThrow(/30.*frames a second/s);
    // with frame_map said, the plate passes its check and the job goes on to the take (which this test does not hand over)
    const { job: mapped, said } = await run(plateOf("thirty.mp4", "720x1280", 30, 12), { frame_map: "nearest" });
    await expect(mapped).rejects.toThrow(/the take was fetched before the plate was read|take/);
    expect(said.join("\n")).toMatch(/nearest/);
  });

  it("a plate of another shape", async () => {
    const { job } = await run(plateOf("wide.mp4", "1280x720", 24, 8));
    await expect(job).rejects.toThrow(/shape|wide|tall|by/);
  });

  it("a file that is not a video", async () => {
    const file = join(dir, "notes.mp4");
    writeFileSync(file, "this is not a video");
    const { job } = await run(file);
    await expect(job).rejects.toThrow(/not a video whose frames could be counted/);
  });
});

describe.skipIf(!hasAll)("a mask-in on the worker, for real: Blender, ffmpeg and the worker's Python on a synthetic take and a synthetic plate", () => {
  let dir = "";
  let body: { maskIn: { report: Rec; files: { clip: Rec; report: Rec; stills: Rec[] }; take: Rec; plate: Rec }; songCopy?: unknown };
  let said: { event: string; detail: string }[] = [];
  let sent: { url: string; file: string; type: string; head: Buffer; bytes: number }[] = [];
  let audioStreams = "";
  const spec = spec6();
  const options = (validateMaskInOptions({}) as { options: edge.MaskInOptions }).options;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "avt-maskin-e2e-"));
    // guide_fixture's coloured figure as two videos (a take and its matte), ten frames at 270 by 480
    execFileSync(PYTHON as string, ["-W", "ignore", join(process.cwd(), "workers/blender/guide_fixture.py"), "videos", join(dir, "take"), "10", "270", "480"], { env: { ...process.env, AVT_FFMPEG: FFMPEG as string } });
    // the plate: ffmpeg's test pattern, another size (540 by 960) and longer than the guide (20 frames), 24 a second
    const plate = join(dir, "plate.mp4");
    execFileSync(FFMPEG as string, ["-hide_banner", "-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=540x960:r=24", "-frames:v", "20", "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_range", "tv", plate]);
    const files: Record<string, string> = { plate, take: join(dir, "take", "take.mp4"), matte: join(dir, "take", "matte.mp4") };
    const fetchOne = async (input: Rec) => {
      const path = files[String(input.role)];
      return { path, sha256: sha(readFileSync(path)), verified: true, cached: false };
    };
    const uploadFile = async (url: string, file: string, type: string) => {
      const data = readFileSync(file);
      sent.push({ url, file, type, head: data.subarray(0, 32), bytes: data.length });
      return { sha256: sha(data), bytes: data.length, durationSeconds: null };
    };
    const workDir = join(dir, "job");
    body = (await runMaskIn(claimOf(spec), {
      workDir,
      dir: join(dir, "cache"),
      fetchOne: fetchOne as never,
      say: async (event: string, extra: { detail?: string } = {}) => void said.push({ event, detail: String(extra.detail ?? "") }),
      uploadFile: uploadFile as never,
      runCommand: spawnCommand,
      reviewArgv: silentReviewArgv,
      storageHost: HOST,
      blender: BLENDER as string,
      python: PYTHON as string,
      ffmpeg: FFMPEG as string,
      ffprobe: FFPROBE as string,
      progressEveryMs: 0,
    })) as typeof body;
    audioStreams = execFileSync(FFPROBE as string, ["-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_type", "-of", "csv=p=0", join(workDir, "mask_in.mp4")]).toString().trim();
    // AVT_WRITE_MASK_IN_FIXTURE=1 keeps this run's `complete` body as the fixture the edge function's own tests
    // read (supabase/functions/_shared/maskInJob.test.ts), so they run on a machine with no Blender. It holds
    // numbers and hashes of synthetic media: no picture, no link, no path.
    if (process.env.AVT_WRITE_MASK_IN_FIXTURE === "1") writeFileSync(join(process.cwd(), "workers/blender/__fixtures__/maskInBody.json"), `${JSON.stringify({ spec, plateAssetId: PLATE_ID, options, maskIn: body.maskIn })}\n`);
  }, 600_000);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("prints the proof, and it is 0 on a solid core that is there", () => {
    const report = body.maskIn.report;
    expect((report.proof as Rec).levels).toBe(0);
    expect((report.proof as Rec).pixels as number).toBeGreaterThan(1000);
    expect(said.some((l) => l.event === "mask_in" && /^proof: inside the solid core of his matte .* at most 0 of 255 levels/.test(l.detail))).toBe(true);
  });

  it("says exactly what was done to the plate: paired by frame number, resized once with the named filter, its tail not used", () => {
    const plate = body.maskIn.report.plate as Rec;
    expect(plate).toMatchObject({ map: "index", frames: [1, 2, 3, 4, 5, 6], first: 1, last: 6, tail_unused: 14, dropped_count: 0, repeated_count: 0, speed: 1 });
    expect(plate.resize).toMatchObject({ resized: true, from: [540, 960], to: [720, 1280], filter: "bicubic" });
    expect(said.filter((l) => l.event === "plate").length).toBeGreaterThan(0);
    expect(body.maskIn.plate).toMatchObject({ asset_id: PLATE_ID, frames: 20, fps: 24, width: 540, height: 960, colour: { space: "bt709", range: "tv" } });
  });

  it("uploads a silent clip, the report and four full-size pictures, and hands back no link and no path", () => {
    expect(sent.map((s) => s.url)).toEqual([up("mask_in.mp4"), up("report.json"), up("still_first.png"), up("still_middle.png"), up("still_last.png"), up("still_head_closest.png")]);
    expect(sent.map((s) => s.type)).toEqual(["video/mp4", "application/json", "image/png", "image/png", "image/png", "image/png"]);
    expect(audioStreams).toBe("");
    // a PNG's size is at bytes 16 to 24: the three stills are the guide's own frame, the head still is a crop of it
    const sizeOf = (head: Buffer) => [head.readUInt32BE(16), head.readUInt32BE(20)];
    for (const still of sent.slice(2, 5)) expect(sizeOf(still.head)).toEqual([720, 1280]);
    const headStill = body.maskIn.report.head_still as Rec;
    expect(sizeOf(sent[5].head)).toEqual([headStill.width, headStill.height]);
    expect(headStill.resized).toBe(false);
    const text = JSON.stringify(body);
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain("supabase.co");
    expect(text).not.toContain(dir);
    // nor does a line of the job's log carry a link
    const log = JSON.stringify(said);
    expect(said.length).toBeGreaterThan(0);
    expect(log).not.toContain(TOKEN);
    expect(log).not.toContain("supabase.co");
  });

  it("reports his card's box and his face's width on every frame, the inputs by hash, and who was left out", () => {
    const report = body.maskIn.report;
    const person = report.person as Rec;
    expect((person.matte_box_px as unknown[]).length).toBe(6);
    expect((person.quad_px as unknown[]).length).toBe(6);
    const face = person.face as Rec;
    expect(face.first as number).toBeGreaterThan(0);
    expect(face.last as number).toBeGreaterThan(face.first as number);
    expect(report.left_out).toEqual(["guard"]);
    const inputs = report.inputs as Rec;
    for (const role of ["take", "matte", "plate"]) expect((inputs[role] as Rec).sha256).toMatch(/^[0-9a-f]{64}$/);
    expect((inputs.guide as Rec).sha256).toBe(sha(`${JSON.stringify(spec)}\n`));
  });

  it("is a report AVT accepts, and the same report changed in any one way is refused", () => {
    const bound = { plateAssetId: PLATE_ID, options };
    const accepted = edge.acceptMaskIn(body.maskIn, spec, bound);
    expect(accepted).toMatchObject({ ok: true });
    const value = (accepted as { value: edge.MaskInResult }).value;
    expect(value.headline).toMatch(/^He is laid over the plate on 6 frames\. Inside the solid core of his matte the composite is his card to the level \(0 of 255 apart/);
    expect((value.report.proof as Rec).levels).toBe(0);
    expect((value.report.inputs as Rec).plate).toEqual({ asset_id: PLATE_ID, sha256: (body.maskIn.plate as Rec).sha256, verified: true });
    expect(value.files.stills.map((s) => s.label)).toEqual(["first", "middle", "last", "head_closest"]);
    expect(value.files.stills[3].frame).toBe((body.maskIn.report.head_still as Rec).frame);
    expect(value.warnings.join(" ")).toMatch(/guard/);

    const changed = (edit: (b: { report: Rec; files: Rec; take: Rec; plate: Rec }) => void, over: Partial<typeof bound> = {}) => {
      const copy = JSON.parse(JSON.stringify(body.maskIn));
      edit(copy);
      return edge.acceptMaskIn(copy, spec, { ...bound, ...over });
    };
    expect(changed((b) => void ((b.report.proof as Rec).levels = 1))).toMatchObject({ ok: false, error: expect.stringMatching(/^the proof is not 0/) });
    expect(changed((b) => void ((b.report.proof as Rec).pixels = 0))).toMatchObject({ ok: false });
    expect(changed((b) => void ((b.report.proof as Rec).pixels = ((b.report.proof as Rec).pixels as number) + 1))).toMatchObject({ ok: false, error: expect.stringMatching(/sum of the cores/) });
    expect(changed((b) => void (((b.report.camera as Rec).at as number[][])[2][0] += 0.05))).toMatchObject({ ok: false, error: expect.stringMatching(/was not rendered through this guide's camera/) });
    expect(changed((b) => void (((b.report.plate as Rec).frames as number[])[5] = 7))).toMatchObject({ ok: false, error: expect.stringMatching(/plate frame/) });
    expect(changed((b) => void ((((b.report.person as Rec).take as Rec).frames as number[])[0] = 2))).toMatchObject({ ok: false, error: expect.stringMatching(/take frame/) });
    expect(changed((b) => void (((b.report.finish as Rec).settings as Rec).wrap = 0.1))).toMatchObject({ ok: false, error: expect.stringMatching(/wrap/) });
    expect(changed((b) => void (((b.report.finish as Rec).edge_tween as Rec).applied = true))).toMatchObject({ ok: false, error: expect.stringMatching(/across time/) });
    expect(changed((b) => void (b.plate.asset_id = TAKE_ID))).toMatchObject({ ok: false, error: expect.stringMatching(/plate this mask-in names/) });
    expect(changed((b) => void (b.plate.fps = 30))).toMatchObject({ ok: false, error: expect.stringMatching(/cannot be paired/) });
    expect(changed((b) => void (b.plate.frames = 5))).toMatchObject({ ok: false, error: expect.stringMatching(/cannot be paired/) });
    expect(changed((b) => void ((b.take.take as Rec).asset_id = PLATE_ID))).toMatchObject({ ok: false });
    expect(changed((b) => void ((b.files.stills as Rec[]).pop()))).toMatchObject({ ok: false, error: expect.stringMatching(/four stills/) });
    expect(changed((b) => void (b.files.clip = { sha256: "nope", bytes: 10 }))).toMatchObject({ ok: false });
    // and a report that is right for other options is not this mask-in's
    expect(changed(() => {}, { options: { ...options, finish: { ...options.finish, grain: 0 } } })).toMatchObject({ ok: false });
    expect(changed(() => {}, { plateAssetId: TAKE_ID })).toMatchObject({ ok: false });
  });
});
