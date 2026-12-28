// @vitest-environment node
// A take's matte on the worker (method "take-matte"). The pure pieces, the dispatch in pollOnce, and the whole job
// for real on a SYNTHETIC clip (a white square moving over grey, made here by ffmpeg: no footage of anybody is
// read). The real run needs the matting venv, MatAnyone2, SAM 3, ffmpeg and ffprobe on this machine and is skipped
// cleanly where any is missing.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { MATTE_CRF, matteEncodeCommand, matteStillCommand, matteTakeProbeCommand, readMatteTakeProbe, takeDecodeCommand, takeMatteCommand } from "./allowlist.mjs";
import {
  MATANYONE2_SHA256,
  TAKE_MATTE_CAN,
  TAKE_MATTE_METHOD,
  alphaFramesCheck,
  matteEnv,
  matteTools,
  matteToolsMissing,
  readMatteProgress,
  readMatteResult,
  runTakeMatte,
  stillFrames,
  takeMatteInputs,
  validateMatteOptions,
} from "./takeMatte.mjs";
import { WORKER_CAN, pollOnce } from "./worker.mjs";
import * as edge from "../../supabase/functions/_shared/takeMatte.ts";

type Rec = Record<string, unknown>;
const TAKE = "bed41367-3059-4433-b9b3-37e7799c8141";
const HOST = "p.supabase.co";
const READ = `https://${HOST}/storage/v1/object/sign/project-references/u/p/t.mp4?token=x`;
const UP = `https://${HOST}/storage/v1/object/upload/sign/project-exports/u/p/mattes/j/matte.mp4?token=y`;
const claimOf = (over: Rec = {}) => ({
  render: { id: "j1", settings: { method_id: TAKE_MATTE_METHOD } },
  inputs: [{ role: "take", assetId: TAKE, name: "t.mp4", sha256: null, bytes: null, signedUrl: READ }],
  options: { prompt: "person", point: null, box: null, max_size: null, erode: 10, dilate: 10 },
  uploads: { matte: { signedUrl: UP }, stills: ["first", "middle", "last"].map((label) => ({ label, signedUrl: UP })) },
  ...over,
});

describe("a take matte's options", () => {
  const table: unknown[] = [
    undefined,
    {},
    { prompt: "  Man in a   Robe " },
    { prompt: "x; rm -rf /" },
    { prompt: 3 },
    { point: [0.5, 0.4] },
    { point: [1.2, 0.4] },
    { box: [0.1, 0.1, 0.6, 0.9] },
    { box: [0.6, 0.1, 0.1, 0.9] },
    { point: [0.5, 0.5], box: [0.1, 0.1, 0.6, 0.9] },
    { max_size: 1024 },
    { max_size: 100 },
    { max_size: 1024.5 },
    { erode: 0, dilate: 50 },
    { erode: 51 },
    { also: ["stool"] },
    { also: ["  Black   Stool ", "chair"] },
    { also: [] },
    { also: ["a", "b", "c", "d"] },
    { also: ["x; rm"] },
    { also: "stool" },
    { command: "x" },
    [1, 2],
  ];
  it("are checked the same way on the worker and in AVT", () => {
    for (const raw of table) expect(validateMatteOptions(raw)).toEqual(edge.normalizeMatteOptions(raw));
  });
  it("default to MatAnyone2's and SAM 3's own, and refuse what would be dropped", () => {
    expect(validateMatteOptions({})).toEqual({ ok: true, options: { prompt: "person", point: null, box: null, max_size: null, erode: 10, dilate: 10 } });
    expect(validateMatteOptions({ prompt: " Man in a   Robe " })).toMatchObject({ ok: true, options: { prompt: "man in a robe" } });
    expect(validateMatteOptions({ also: [" Black  Stool "] })).toMatchObject({ ok: true, options: { also: ["black stool"] } });
    expect(validateMatteOptions({ also: [] })).toEqual({ ok: true, options: { prompt: "person", point: null, box: null, max_size: null, erode: 10, dilate: 10 } });
    expect(validateMatteOptions({ command: "x" })).toMatchObject({ ok: false, error: expect.stringMatching(/no option "command"/) });
    expect(validateMatteOptions({ point: [0.5, 0.5], box: [0.1, 0.1, 0.6, 0.9] })).toMatchObject({ ok: false, error: "give a point or a box, not both" });
  });
  it("show the same three frames in the stills as AVT expects", () => {
    for (const n of [1, 2, 3, 36, 97, 5151]) expect(stillFrames(n)).toEqual(edge.stillFrames(n));
  });
});

describe("what a claim hands a take matte", () => {
  it("is one take signed from this project's Storage, options that pass, and four uploads", () => {
    expect(takeMatteInputs(claimOf(), HOST)).toMatchObject({ ok: true, take: { assetId: TAKE } });
    expect(takeMatteInputs(claimOf({ inputs: [] }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/exactly one take/) });
    expect(takeMatteInputs(claimOf({ inputs: [{ role: "take", assetId: TAKE, signedUrl: "file:///etc/passwd" }] }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/did not sign/) });
    expect(takeMatteInputs(claimOf({ inputs: [{ role: "take", assetId: TAKE, signedUrl: READ.replace(HOST, "other.co") }] }), HOST)).toMatchObject({ ok: false });
    expect(takeMatteInputs(claimOf({ options: { erode: 99 } }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/erode/) });
    expect(takeMatteInputs(claimOf({ uploads: { matte: { signedUrl: UP }, stills: [] } }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/three stills/) });
  });
});

describe("the matting tools", () => {
  it("come from the worker's environment with the Studio's defaults, and what is missing is said by its variable", () => {
    const t = matteTools({}, "/Users/me");
    expect(t).toMatchObject({ python: "/Users/me/avt-tools/matting-venv/bin/python", matanyoneDir: "/Users/me/avt-tools/MatAnyone2", sam3Dir: "/Users/me/avt-tools/models/sam3", matanyoneSha256: MATANYONE2_SHA256 });
    expect(matteTools({ AVT_MATTING_PYTHON: "/v/py", AVT_SAM3_DIR: "/m/sam3" }, "/h")).toMatchObject({ python: "/v/py", sam3Dir: "/m/sam3" });
    const missing = matteToolsMissing(t, () => false);
    expect(missing.join("; ")).toMatch(/AVT_MATTING_PYTHON.*AVT_MATANYONE2_DIR.*AVT_SAM3_DIR/);
  });
  it("run offline, without the worker's secret", () => {
    const env = matteEnv({ AVT_WORKER_SECRET: "s", PATH: "/bin" }, { tmp: "/w/tmp" });
    expect(env).toMatchObject({ HF_HUB_OFFLINE: "1", TRANSFORMERS_OFFLINE: "1", TMPDIR: "/w/tmp", PATH: "/bin" });
    expect("AVT_WORKER_SECRET" in env).toBe(false);
  });
  it("a job whose tools are missing stops in words before anything is fetched", async () => {
    const fetchOne = vi.fn();
    await expect(
      runTakeMatte(claimOf(), { workDir: "/w", uploadFile: vi.fn(), fetchOne, storageHost: HOST, tools: matteTools({}, "/nowhere"), exists: () => false }),
    ).rejects.toThrow(/matting tools are not all on this machine: the matting venv's Python \(AVT_MATTING_PYTHON\)/);
    expect(fetchOne).not.toHaveBeenCalled();
  });
});

describe("the four fixed commands", () => {
  it("count a take's frames twice, and read a file that is not one picture stream as a refusal", () => {
    expect(matteTakeProbeCommand({ ffprobe: "ffprobe", file: "/c/t.mp4" })).toEqual(expect.arrayContaining(["-count_frames", "-count_packets", "/c/t.mp4"]));
    expect(() => matteTakeProbeCommand({ ffprobe: "ffprobe", file: "t.mp4" })).toThrow(/absolute/);
    const one = (s: Rec) => JSON.stringify({ streams: [{ codec_type: "video", width: 2160, height: 3840, avg_frame_rate: "24/1", nb_read_frames: "96", nb_read_packets: "96", disposition: { attached_pic: 0 }, ...s }] });
    expect(readMatteTakeProbe(one({}))).toEqual({ ok: true, frames: 96, packets: 96, width: 2160, height: 3840, rate: "24/1", fps: 24 });
    expect(readMatteTakeProbe(one({ nb_read_frames: "95" }))).toMatchObject({ ok: true, frames: 95, packets: 96 });
    expect(readMatteTakeProbe(one({ width: 3840, height: 2160, side_data_list: [{ rotation: -90 }] }))).toMatchObject({ width: 2160, height: 3840 });
    expect(readMatteTakeProbe(one({ avg_frame_rate: "0/0", r_frame_rate: "30000/1001" }))).toMatchObject({ rate: "30000/1001", fps: 29.97 });
    expect(readMatteTakeProbe(JSON.stringify({ streams: [] }))).toMatchObject({ ok: false, error: expect.stringMatching(/0 picture streams/) });
    const two = JSON.parse(one({}));
    two.streams.push({ ...two.streams[0] });
    expect(readMatteTakeProbe(JSON.stringify(two))).toMatchObject({ ok: false, error: expect.stringMatching(/2 picture streams/) });
    // cover art is not a picture stream
    two.streams[1].disposition = { attached_pic: 1 };
    expect(readMatteTakeProbe(JSON.stringify(two))).toMatchObject({ ok: true });
    expect(readMatteTakeProbe(one({ nb_read_frames: "N/A" }))).toMatchObject({ ok: false, error: expect.stringMatching(/count of frames/) });
    expect(readMatteTakeProbe("not json")).toMatchObject({ ok: false });
  });
  it("build the matting from the worker's own paths and numbers only", () => {
    const argv = takeMatteCommand({ python: "/v/python", script: "/r/take_matte.py", take: "/c/t.mp4", ffmpeg: "ffmpeg", width: 1536, height: 2048, frames: 96, settingsFile: "/w/s.json", outDir: "/w/alpha", reportFile: "/w/r.json", matanyoneDir: "/m/MatAnyone2", matanyoneSha256: MATANYONE2_SHA256, sam3Dir: "/m/sam3" });
    expect(argv.slice(0, 3)).toEqual(["/v/python", "-I", "/r/take_matte.py"]);
    expect(argv).toEqual(expect.arrayContaining(["--frames", "96", "--matanyone-sha256", MATANYONE2_SHA256]));
    expect(() => takeMatteCommand({ python: "python3", take: "/c/t.mp4", ffmpeg: "f", width: 2, height: 2, frames: 1, settingsFile: "/s", outDir: "/o", reportFile: "/r", matanyoneDir: "/m", sam3Dir: "/s3" })).toThrow(/AVT_MATTING_PYTHON/);
    expect(() => takeMatteCommand({ python: "/p", take: "/c/t.mp4", ffmpeg: "f", width: 5000, height: 2, frames: 1, settingsFile: "/s", outDir: "/o", reportFile: "/r", matanyoneDir: "/m", sam3Dir: "/s3" })).toThrow(/size/);
  });
  it("encode the matte once, grey and full range, at the take's size, rate and count", () => {
    const argv = matteEncodeCommand({ ffmpeg: "ffmpeg", alphaDir: "/w/alpha", rate: "30000/1001", frames: 96, width: 2160, height: 3840, outFile: "/w/matte.mp4" });
    expect(argv).toEqual(expect.arrayContaining(["-framerate", "30000/1001", "/w/alpha/a_%06d.png", "scale=2160:3840:flags=bicubic,format=gray", "-frames:v", "96", "-pix_fmt", "gray", "-color_range", "pc", "-crf", String(MATTE_CRF), "-an"]));
    expect(() => matteEncodeCommand({ ffmpeg: "ffmpeg", alphaDir: "/w/alpha", rate: "24", frames: 96, width: 2, height: 2, outFile: "/w/m.mp4" })).toThrow(/rate/);
    const still = matteStillCommand({ ffmpeg: "ffmpeg", takeFile: "/c/t.mp4", matteFile: "/w/matte.mp4", frame: 48, height: 3840, outFile: "/w/still_middle.jpg" });
    expect(still.join(" ")).toMatch(/select='eq\(n,47\)'.*scale=-2:1280.*hstack=inputs=2/);
  });
});

describe("the matting's own lines", () => {
  it("are read as progress or as the result, and nothing else", () => {
    expect(readMatteProgress('{"progress": 12, "of": 96}')).toEqual({ done: 12, of: 96 });
    expect(readMatteProgress("loading")).toBeNull();
    expect(readMatteResult('{"progress": 1, "of": 2}\n{"ok": false, "error": "SAM 3 found nothing"}\n')).toEqual({ ok: false, error: "SAM 3 found nothing" });
    expect(readMatteResult("nothing")).toBeNull();
  });
  it("the alpha frames are exactly one a take frame", () => {
    expect(alphaFramesCheck(["a_000001.png", "a_000002.png", "first_mask.png"], 2)).toEqual({ ok: true });
    expect(alphaFramesCheck(["a_000001.png"], 2)).toMatchObject({ ok: false, error: "the take has 2 frames and the matting wrote 1" });
    expect(alphaFramesCheck(["a_000001.png", "a_000003.png"], 2)).toMatchObject({ ok: false, error: "the matting's frame 2 is missing" });
  });
});

describe("the worker runs a take matte", () => {
  const apiOf = (calls: Rec[], claim: unknown = claimOf()) =>
    vi.fn(async (b: Rec) => {
      calls.push(b);
      if (b.action === "claim") return claim;
      if (b.action === "complete") return { ok: true, words: "matte: 96 frames" };
      return { ok: true };
    });
  it("says it can, hands the job to takeMatte.mjs, completes it and clears its folder", async () => {
    expect(WORKER_CAN).toContain(TAKE_MATTE_CAN);
    const calls: Rec[] = [];
    let workDir = "";
    const uploadFile = vi.fn();
    const takeMatte = vi.fn(async (_claim: unknown, opts: Rec) => {
      workDir = String(opts.workDir);
      expect(existsSync(workDir)).toBe(true);
      await (opts.uploadFile as (u: string, f: string, c: string) => Promise<unknown>)(UP, "/w/matte.mp4", "video/mp4");
      return { matte: { frames: 96 } };
    });
    const result = await pollOnce({ api: apiOf(calls) as never, workerId: "w", root: "/root", blender: "/b", takeMatte: takeMatte as never, uploadFile: uploadFile as never });
    expect(result).toEqual({ id: "j1", ok: true });
    expect(calls[0]).toMatchObject({ action: "claim", can: expect.arrayContaining([TAKE_MATTE_CAN]) });
    expect(uploadFile).toHaveBeenCalledExactlyOnceWith(UP, "/w/matte.mp4", undefined, undefined, "video/mp4");
    expect(calls.find((c) => c.action === "complete")).toMatchObject({ renderId: "j1", matte: { frames: 96 } });
    expect(existsSync(workDir)).toBe(false);
  });
  it("fails the job with the reason in words, and still clears its folder", async () => {
    const calls: Rec[] = [];
    let workDir = "";
    const takeMatte = vi.fn(async (_claim: unknown, opts: Rec) => {
      workDir = String(opts.workDir);
      throw new Error("the take counts 97 frames in its file and plays 96 (an edit list)");
    });
    const result = await pollOnce({ api: apiOf(calls) as never, workerId: "w", root: "/root", blender: "/b", takeMatte: takeMatte as never, uploadFile: vi.fn() as never });
    expect(result).toEqual({ id: "j1", ok: false });
    expect(calls.find((c) => c.action === "fail")).toMatchObject({ error: expect.stringMatching(/^Failed\. the take counts 97 frames/) });
    expect(calls.some((c) => c.action === "complete")).toBe(false);
    expect(existsSync(workDir)).toBe(false);
  });
});

// ---- the whole job, for real, on a SYNTHETIC clip. Skipped where the matting venv or its models are not here.
const firstThere = (...paths: (string | undefined)[]) => paths.find((p) => !!p && existsSync(p)) ?? null;
const FFMPEG = firstThere(process.env.AVT_FFMPEG, "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg");
const FFPROBE = firstThere(process.env.AVT_FFPROBE, "/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe", "/usr/bin/ffprobe");
const TOOLS = matteTools();
const hasMatting = !!FFMPEG && !!FFPROBE && matteToolsMissing(TOOLS).length === 0 && !process.env.AVT_SKIP_MATTING_TEST;
const sha = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");

describe.skipIf(!hasMatting)("a synthetic take, matted for real (SAM 3 + MatAnyone2 in the matting venv)", () => {
  it("makes a matte with the take's count of frames that the mask-in reads exactly, and AVT accepts it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "avt-matte-real-"));
    const take = join(dir, "take.mp4");
    const made = spawnSync(FFMPEG!, ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x303840:s=320x240:r=24:d=1", "-f", "lavfi", "-i", "color=c=white:s=90x90:r=24:d=1", "-filter_complex", "[0][1]overlay=x='40+t*60':y=70:shortest=1,format=yuv420p", "-c:v", "libx264", "-crf", "12", take]);
    expect(made.status).toBe(0);
    const takeSha = sha(take);
    const work = join(dir, "job");
    const uploads: { file: string; type: string }[] = [];
    const body = await runTakeMatte(
      claimOf({ inputs: [{ role: "take", assetId: TAKE, name: "take.mp4", sha256: takeSha, bytes: statSync(take).size, signedUrl: READ }], options: { prompt: "square" } }),
      {
        workDir: work,
        ffmpeg: FFMPEG!,
        ffprobe: FFPROBE!,
        storageHost: HOST,
        fetchOne: async () => ({ path: take, sha256: takeSha, verified: true, cached: true }),
        uploadFile: async (_url: string, file: string, type: string) => {
          uploads.push({ file, type });
          return { sha256: sha(file), bytes: statSync(file).size };
        },
      },
    );
    expect(uploads.map((u) => u.type)).toEqual(["video/mp4", "image/jpeg", "image/jpeg", "image/jpeg"]);
    expect(body.matte.take).toMatchObject({ frames: 24, packets: 24, width: 320, height: 240, rate: "24/1" });
    expect(body.matte.matte).toMatchObject({ frames: 24, packets: 24, width: 320, height: 240 });
    expect(body.matte.model.matanyone2.sha256).toBe(MATANYONE2_SHA256);
    expect(body.matte.firstFrame.instances).toBeGreaterThanOrEqual(1);

    // the matte, through the mask-in's own decode (alpha from the matte, paired by index), is the square
    const matteFile = uploads[0].file;
    const out = join(dir, "card");
    spawnSync("mkdir", ["-p", out]);
    const decode = spawnSync(takeDecodeCommand({ ffmpeg: FFMPEG!, takeFile: take, matteFile, outDir: out, first: 12, count: 1, width: 320, height: 240 })[0], takeDecodeCommand({ ffmpeg: FFMPEG!, takeFile: take, matteFile, outDir: out, first: 12, count: 1, width: 320, height: 240 }).slice(1));
    expect(decode.status).toBe(0);
    expect(readdirSync(out)).toEqual(["f_0012.png"]);
    const alpha = spawnSync(FFMPEG!, ["-v", "error", "-i", matteFile, "-vf", "select='eq(n,11)',scale=320:240:in_range=auto:out_range=full,format=gray", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"]);
    const a = new Uint8Array(alpha.stdout);
    expect(a.length).toBe(320 * 240);
    const at = (x: number, y: number) => a[y * 320 + x];
    const x0 = Math.floor(40 + (11 / 24) * 60);
    expect(at(x0 + 45, 115)).toBeGreaterThan(240); // inside the square
    expect(at(10, 10)).toBeLessThan(15); // the background
    expect(at(300, 220)).toBeLessThan(15);

    const accepted = edge.acceptTakeMatte(body.matte, { takeAssetId: TAKE, takeSha256: takeSha, options: (edge.normalizeMatteOptions({ prompt: "square" }) as { options: edge.MatteOptions }).options });
    expect(accepted).toMatchObject({ ok: true, value: { take: { verified: true }, settings: { max_size_used: null } } });
  }, 600_000);
});
