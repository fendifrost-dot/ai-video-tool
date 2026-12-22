// @vitest-environment node
// A clip slowed down on the worker (method "clip-retime"). The pure pieces, the dispatch in pollOnce, and the whole job
// for real on a SYNTHETIC clip (a white square moving over grey, made here by ffmpeg: no footage of anybody is read).
// The real run needs ffmpeg and ffprobe on this machine and is skipped cleanly where either is missing.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { clipRetimeCommand, clipRetimeFilter, clipStillCommand } from "./allowlist.mjs";
import { CLIP_RETIME_CAN, CLIP_RETIME_METHOD, clipRetimeInputs, expectedRetimeFrames, retimeStillFrames, runClipRetime, validateRetimeOptions } from "./clipRetime.mjs";
import { WORKER_CAN, pollOnce } from "./worker.mjs";
import * as edge from "../../supabase/functions/_shared/clipRetime.ts";

type Rec = Record<string, unknown>;
const SRC = "bc775d27-0379-4a6c-9f98-1968127790d4";
const HOST = "p.supabase.co";
const READ = `https://${HOST}/storage/v1/object/sign/project-exports/u/p/plate.mp4?token=x`;
const UP = `https://${HOST}/storage/v1/object/upload/sign/project-exports/u/p/retimes/j/retimed.mp4?token=y`;
const claimOf = (over: Rec = {}) => ({
  render: { id: "j1", settings: { method_id: CLIP_RETIME_METHOD } },
  inputs: [{ role: "source", assetId: SRC, name: "plate.mp4", sha256: null, bytes: null, signedUrl: READ }],
  options: { speed: 0.5, method: "mci", out_fps: 24 },
  uploads: { clip: { signedUrl: UP }, stills: ["first", "middle", "last"].map((label) => ({ label, signedUrl: UP })) },
  ...over,
});

describe("a clip retime's options and commands", () => {
  const table: unknown[] = [undefined, {}, { speed: 0.5 }, { speed: 0.333333 }, { speed: 0.05 }, { speed: 1.01 }, { speed: "0.5" }, { method: "blend" }, { method: "rife" }, { out_fps: 30 }, { out_fps: 0 }, { out_fps: 29.97 }, { filter: "x" }, [], "x"];
  it("are checked the same on the worker and in AVT", () => {
    for (const raw of table) {
      const w = validateRetimeOptions(raw);
      const e = edge.normalizeRetimeOptions(raw);
      expect(w.ok, JSON.stringify(raw)).toBe(e.ok);
      if (w.ok && e.ok) expect(w.options).toEqual(e.options);
    }
    for (const [f, fps, s, o] of [[240, 24, 0.5, 24], [241, 24, 0.5, 30], [300, 30, 0.4, 24], [97, 23.976, 0.25, 24]] as const) {
      expect(expectedRetimeFrames(f, fps, s, o)).toBe(edge.expectedRetimeFrames(f, fps, s, o));
    }
    expect(retimeStillFrames(481)).toEqual(edge.retimeStillFrames(481));
  });
  it("build one fixed command with the filter the options name, and nothing from outside", () => {
    expect(clipRetimeFilter({ speed: 0.5, method: "mci", outFps: 24 })).toBe("setpts=(PTS-STARTPTS)*2,minterpolate=fps=24:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,tpad=stop_mode=clone:stop=-1,format=yuv420p");
    expect(clipRetimeFilter({ speed: 0.5, method: "blend", outFps: 30 })).toContain("framerate=fps=30");
    expect(clipRetimeFilter({ speed: 0.5, method: "repeat", outFps: 24 })).toContain(",fps=24,");
    expect(() => clipRetimeFilter({ speed: 0.5, method: "x;rm", outFps: 24 })).toThrow();
    expect(() => clipRetimeFilter({ speed: 2, method: "mci", outFps: 24 })).toThrow();
    const argv = clipRetimeCommand({ ffmpeg: "ffmpeg", source: "/in.mp4", outFile: "/out.mp4", speed: 0.5, method: "mci", outFps: 24, frames: 480 });
    expect(argv).toEqual(expect.arrayContaining(["-frames:v", "480", "-an", "-colorspace", "bt709", "-crf", "12"]));
    expect(() => clipRetimeCommand({ ffmpeg: "ffmpeg", source: "in.mp4", outFile: "/out.mp4", speed: 0.5, method: "mci", outFps: 24, frames: 480 })).toThrow(/absolute/);
    expect(clipStillCommand({ ffmpeg: "ffmpeg", file: "/a.mp4", frame: 3, height: 1080, outFile: "/s.jpg" })).toContain("select='eq(n,2)',scale=-2:1080");
  });
  it("a claim hands one source from this project's Storage and four uploads, or the job stops", () => {
    expect(clipRetimeInputs(claimOf(), HOST)).toMatchObject({ ok: true, options: { speed: 0.5 } });
    expect(clipRetimeInputs(claimOf({ inputs: [] }), HOST)).toMatchObject({ ok: false });
    expect(clipRetimeInputs(claimOf({ inputs: [{ role: "source", assetId: SRC, signedUrl: "https://evil.example/x" }] }), HOST)).toMatchObject({ ok: false });
    expect(clipRetimeInputs(claimOf({ options: { speed: 3 } }), HOST)).toMatchObject({ ok: false });
    expect(clipRetimeInputs(claimOf({ uploads: { clip: { signedUrl: UP }, stills: [] } }), HOST)).toMatchObject({ ok: false });
  });
});

describe("the worker runs a clip retime", () => {
  const apiOf = (calls: Rec[], claim: unknown = claimOf()) =>
    vi.fn(async (b: Rec) => {
      calls.push(b);
      if (b.action === "claim") return claim;
      if (b.action === "complete") return { ok: true, words: "retime: 480 frames" };
      return { ok: true };
    });
  it("says it can, hands the job to clipRetime.mjs, completes it and clears its folder", async () => {
    expect(WORKER_CAN).toContain(CLIP_RETIME_CAN);
    const calls: Rec[] = [];
    let workDir = "";
    const uploadFile = vi.fn();
    const clipRetime = vi.fn(async (_claim: unknown, opts: Rec) => {
      workDir = String(opts.workDir);
      expect(existsSync(workDir)).toBe(true);
      await (opts.uploadFile as (u: string, f: string, c: string) => Promise<unknown>)(UP, "/w/retimed.mp4", "video/mp4");
      return { retime: { clip: { frames: 480 } } };
    });
    const result = await pollOnce({ api: apiOf(calls) as never, workerId: "w", root: "/root", blender: "/b", clipRetime: clipRetime as never, uploadFile: uploadFile as never });
    expect(result).toEqual({ id: "j1", ok: true });
    expect(calls[0]).toMatchObject({ action: "claim", can: expect.arrayContaining([CLIP_RETIME_CAN]) });
    expect(uploadFile).toHaveBeenCalledExactlyOnceWith(UP, "/w/retimed.mp4", undefined, undefined, "video/mp4");
    expect(calls.find((c) => c.action === "complete")).toMatchObject({ renderId: "j1", retime: { clip: { frames: 480 } } });
    expect(existsSync(workDir)).toBe(false);
  });
  it("fails the job with the reason in words, and still clears its folder", async () => {
    const calls: Rec[] = [];
    let workDir = "";
    const clipRetime = vi.fn(async (_claim: unknown, opts: Rec) => {
      workDir = String(opts.workDir);
      throw new Error("the source counts 241 frames in its file and plays 240 (an edit list)");
    });
    const result = await pollOnce({ api: apiOf(calls) as never, workerId: "w", root: "/root", blender: "/b", clipRetime: clipRetime as never, uploadFile: vi.fn() as never });
    expect(result).toEqual({ id: "j1", ok: false });
    expect(calls.find((c) => c.action === "fail")).toMatchObject({ error: expect.stringMatching(/^Failed\. the source counts 241 frames/) });
    expect(calls.some((c) => c.action === "complete")).toBe(false);
    expect(existsSync(workDir)).toBe(false);
  });
});

// ---- the whole job, for real, on a SYNTHETIC clip.
const firstThere = (...paths: (string | undefined)[]) => paths.find((p) => !!p && existsSync(p)) ?? null;
const FFMPEG = firstThere(process.env.AVT_FFMPEG, "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/usr/bin/ffmpeg");
const FFPROBE = firstThere(process.env.AVT_FFPROBE, "/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe", "/usr/bin/ffprobe");
const sha = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");

describe.skipIf(!FFMPEG || !FFPROBE)("a synthetic clip, slowed for real", () => {
  for (const method of ["mci", "blend", "repeat"] as const) {
    it(`${method}: twice the frames at 24 fps, the square moving half as fast, and AVT accepts it`, async () => {
      const dir = mkdtempSync(join(tmpdir(), "avt-retime-real-"));
      const src = join(dir, "plate.mp4");
      // 24 frames: a white square moving 4 px a frame to the right over grey
      const made = spawnSync(FFMPEG!, ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x303840:s=320x240:r=24:d=1", "-f", "lavfi", "-i", "color=c=white:s=40x40:r=24:d=1", "-filter_complex", "[0][1]overlay=x='20+n*4':y=100:shortest=1,format=yuv420p", "-c:v", "libx264", "-crf", "12", src]);
      expect(made.status).toBe(0);
      const srcSha = sha(src);
      const uploads: { file: string; type: string }[] = [];
      const body = await runClipRetime(
        claimOf({ inputs: [{ role: "source", assetId: SRC, name: "plate.mp4", sha256: srcSha, bytes: statSync(src).size, signedUrl: READ }], options: { speed: 0.5, method } }),
        {
          workDir: join(dir, "job"),
          ffmpeg: FFMPEG!,
          ffprobe: FFPROBE!,
          storageHost: HOST,
          fetchOne: async () => ({ path: src, sha256: srcSha, verified: true, cached: true }),
          uploadFile: async (_url: string, file: string, type: string) => {
            uploads.push({ file, type });
            return { sha256: sha(file), bytes: statSync(file).size };
          },
        },
      );
      expect(uploads.map((u) => u.type)).toEqual(["video/mp4", "image/jpeg", "image/jpeg", "image/jpeg"]);
      expect(body.retime.source).toMatchObject({ frames: 24, packets: 24, width: 320, height: 240 });
      expect(body.retime.clip).toMatchObject({ frames: 48, packets: 48, width: 320, height: 240, fps: 24 });
      // the source's square starts at x 24 and moves 4 px a frame; slowed to half, output frame n (from 0) puts it at
      // about 24 + n*2 (mci draws the in-between; blend and repeat hold or mix the source frames, up to 2 px behind)
      const out = uploads[0].file;
      const raw = spawnSync(FFMPEG!, ["-v", "error", "-i", out, "-vf", "format=gray", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: 64 * 1024 * 1024 });
      const px = new Uint8Array(raw.stdout);
      expect(px.length).toBe(48 * 320 * 240);
      const leftEdge = (n: number) => {
        const row = n * 320 * 240 + 120 * 320;
        for (let x = 0; x < 320; x++) if (px[row + x] > 140) return x;
        return -1;
      };
      for (const n of [0, 10, 20, 30, 44]) expect(Math.abs(leftEdge(n) - (24 + n * 2)), `frame ${n} (${method})`).toBeLessThanOrEqual(method === "mci" ? 1 : 2);
      const accepted = edge.acceptClipRetime(body.retime, { sourceAssetId: SRC, sourceSha256: srcSha, options: { speed: 0.5, method, out_fps: 24 } });
      expect(accepted).toMatchObject({ ok: true, value: { source: { verified: true }, clip: { frames: 48 } } });
    }, 120_000);
  }
});
