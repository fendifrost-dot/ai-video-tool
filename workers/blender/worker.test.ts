import { describe, expect, it, vi } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync as makeDir, mkdtempSync as makeTempDir, rmSync as removeDir } from "node:fs";
import { tmpdir as osTmp } from "node:os";
import { join as joinPath } from "node:path";
import { REVIEW_COLOUR_FILTER, WORKER_CAN, findReviewFrames, overlayReviewArgv, framesOutsideList, hasAimPoint, parseProbeDuration, pollOnce, probeReviewDuration, renamesForSparseFrames, resolveBlenderBin, silentReviewArgv, softEdgeLines, finishLines } from "./worker.mjs";

const craneInputs = {
  layers: "STUDIO/terrace/layers_6547_c16",
  plate: "STUDIO/terrace/plates/c16.png",
  clean: "STUDIO/terrace/plates/c16_clean.png",
  frames: 192,
  pct: 200,
  rise: 0.3,
  push: 0.22,
  side: 0.05,
  tilt: -6,
  pan: 0.6,
  ease: "sine",
};

function craneOnDisk(p: string) {
  return p.endsWith("terrace_set2.py") || p.endsWith("c16.png") || p.endsWith("c16_clean.png");
}

function spawnOk(bin?: string) {
  return {
    stdout: {
      on: (ev: string, cb: (chunk: string) => void) => {
        if (ev === "data" && bin === "ffprobe") cb("8.0\n");
      },
    },
    stderr: { on: () => {} },
    on: (ev: string, cb: (code?: number) => void) => {
      if (ev === "close") cb(0);
    },
  };
}

describe("sparse review frames", () => {
  it("renumbers every 4th frame into one continuous clip", () => {
    expect(renamesForSparseFrames(["f_0001.png", "f_0005.png", "f_0009.png"])).toEqual([
      { from: "f_0001.png", to: "f_0001.png" },
      { from: "f_0005.png", to: "f_0002.png" },
      { from: "f_0009.png", to: "f_0003.png" },
    ]);
  });

  it("leaves a continuous sequence alone", () => {
    expect(renamesForSparseFrames(["f_0001.png", "f_0002.png", "f_0003.png"])).toEqual([]);
  });
});

describe("blender worker poll", () => {
  it("fails the job when the Meditate script is not on the machine, and does not spawn", async () => {
    const api = vi.fn(async (body) => {
      if (body.action === "claim") {
        return { render: { id: "job-1", settings: { method_id: "his-take-in-a-built-plate", inputs: {} } } };
      }
      return { ok: true };
    });
    const spawnImpl = vi.fn();
    const result = await pollOnce({
      api,
      workerId: "mac",
      root: "/studio",
      exists: () => false,
      spawnImpl,
      outDir: "/tmp/out",
    });
    expect(result).toEqual({ id: "job-1", ok: false });
    expect(spawnImpl).not.toHaveBeenCalled();
    const fail = api.mock.calls.map((c) => c[0]).find((b) => b.action === "fail");
    expect(fail.error).toMatch(/relight_plate.py/);
  });

  it("runs the allowlisted command and fails when the script writes nothing", async () => {
    const api = vi.fn(async (body) => {
      if (body.action === "claim") {
        return {
          render: {
            id: "job-2",
            settings: { method_id: "meditate-crane", inputs: craneInputs },
          },
        };
      }
      return { ok: true };
    });
    const spawnImpl = vi.fn(() => ({
      stdout: { on: () => {} },
      stderr: { on: () => {} },
      on: (ev: string, cb: (code?: number) => void) => {
        if (ev === "close") cb(0);
      },
    }));
    await pollOnce({
      api,
      workerId: "mac",
      root: "/studio",
      blender: "blender",
      exists: craneOnDisk,
      spawnImpl,
      outDir: "/tmp/out",
      findFrames: () => null,
    });
    expect(spawnImpl).toHaveBeenCalled();
    const argv = spawnImpl.mock.calls[0];
    expect(argv[0]).toBe("blender");
    expect(argv[1]).toContain("-b");
    expect(argv[1].join(" ")).not.toMatch(/finish_rap|perfmatch|\.wav/);
    const fail = api.mock.calls.map((c) => c[0]).find((b) => b.action === "fail");
    expect(fail.error).toMatch(/wrote nothing/);
  });

  it("uploads a silent review and stamps the method", async () => {
    const sha = "ab".repeat(32);
    const api = vi.fn(async (body) => {
      if (body.action === "claim") {
        return {
          render: {
            id: "job-3",
            settings: { method_id: "meditate-crane", inputs: craneInputs },
          },
          upload: { signedUrl: "https://example.test/upload" },
        };
      }
      return { ok: true };
    });
    const spawnImpl = vi.fn((bin: string) => spawnOk(bin));
    const uploadFile = vi.fn(async () => ({ sha256: sha, bytes: 12, durationSeconds: null }));
    await pollOnce({
      api,
      workerId: "mac",
      root: "/studio",
      blender: "blender",
      exists: craneOnDisk,
      spawnImpl,
      outDir: "/tmp/out",
      findFrames: () => ({ kind: "png", dir: "/tmp/out/env", pattern: "f_%04d.png", start: 1 }),
      uploadFile,
    });
    const encode = spawnImpl.mock.calls.find((call) => call[0] === "ffmpeg");
    expect(encode?.[1]).toContain("-an");
    expect(encode?.[1].join(" ")).not.toMatch(/\.wav|audio/);
    const probed = spawnImpl.mock.calls.find((call) => call[0] === "ffprobe");
    expect(probed?.[1]).toContain("format=duration");
    expect(uploadFile).toHaveBeenCalledWith("https://example.test/upload", "/tmp/out/review.mp4");
    const done = api.mock.calls.map((c) => c[0]).find((b) => b.action === "complete");
    expect(done.sha256).toBe(sha);
    expect(done.durationSeconds).toBe(8);
    expect(done.probe.method_id).toBe("meditate-crane");
    expect(done.probe.silent).toBe(true);
    expect(done.probe.cost_usd).toBe(0);
  });

  it("uploads the finished file as it is, with no second encode and no sound, when the shot asks for the finish", async () => {
    const run = async (onDisk: (p: string) => boolean) => {
      const api = vi.fn(async (body) => {
        if (body.action === "claim") {
          return {
            render: { id: "job-f", settings: { method_id: "meditate-crane", inputs: { ...craneInputs, fg_dir: "him/fg", fg_distance: 2.2461, finish: { grain: 1.2 } } } },
            upload: { signedUrl: "https://example.test/upload" },
          };
        }
        return { ok: true };
      });
      const spawnImpl = vi.fn((bin: string) => spawnOk(bin));
      const uploadFile = vi.fn(async () => ({ sha256: "cd".repeat(32), bytes: 12, durationSeconds: null }));
      const result = await pollOnce({ api, workerId: "mac", root: "/studio", blender: "blender", python: "py", exists: onDisk, spawnImpl, outDir: "/tmp/out", findFrames: () => null, uploadFile });
      return { api, spawnImpl, uploadFile, result };
    };
    const disk = (p: string) => craneOnDisk(p) || p === "/studio/him/fg";
    const ok = await run((p) => disk(p) || p === "/tmp/out/finish/finished.mp4");
    expect(ok.result.ok).toBe(true);
    const finish = ok.spawnImpl.mock.calls.find((call) => call[0] === "py" && String(call[1][1]).endsWith("crane_finish.py"));
    expect(finish).toBeTruthy();
    const encodes = ok.spawnImpl.mock.calls.filter((call) => call[0] === "ffmpeg");
    expect(encodes).toHaveLength(1);
    expect(encodes[0][1]).toEqual(["-y", "-i", "/tmp/out/finish/finished.mp4", "-an", "-c:v", "copy", "/tmp/out/review.mp4"]);
    const done = ok.api.mock.calls.map((c) => c[0]).find((b) => b.action === "complete");
    expect(done.probe.finished).toBe(true);
    expect(done.probe.finish.grain).toBe(1.2);
    expect(done.probe.finish.f_stop).toBe(11);
    expect(done.probe.silent).toBe(true);
    // a finish that wrote nothing fails the job: the unfinished picture is never uploaded in its place
    const none = await run(disk);
    expect(none.result.ok).toBe(false);
    expect(none.uploadFile).not.toHaveBeenCalled();
    expect(none.api.mock.calls.map((c) => c[0]).find((b) => b.action === "fail").error).toContain("The finish ran and wrote no file");
  });

  it("fails the job when the aim lock has no point and the detector crashes", async () => {
    const api = vi.fn(async (body) => {
      if (body.action === "claim") {
        return {
          render: {
            id: "job-lock",
            settings: {
              method_id: "meditate-crane",
              inputs: { ...craneInputs, preview: true, subject_lock: true, subject_auto: true, fg_dir: "him/card", fg_distance: 2.2, lock: { x: 0.5, y: 0.35, follow: 100, from: 40, to: 192 } },
            },
          },
        };
      }
      return { ok: true };
    });
    const spawnImpl = vi.fn(() => ({
      stdout: { on: () => {} },
      stderr: {
        on: (ev: string, cb: (chunk: string) => void) => {
          if (ev === "data") cb("AttributeError: module 'cv2' has no attribute 'CascadeClassifier'\n");
        },
      },
      on: (ev: string, cb: (code?: number) => void) => {
        if (ev === "close") cb(1);
      },
    }));
    const result = await pollOnce({
      api,
      workerId: "mac",
      root: "/studio",
      blender: "blender",
      exists: craneOnDisk,
      spawnImpl,
      outDir: "/tmp/out",
    });
    expect(result).toEqual({ id: "job-lock", ok: false });
    expect(spawnImpl).toHaveBeenCalledTimes(1);
    expect(spawnImpl.mock.calls[0][0]).toMatch(/python/);
    expect(String(spawnImpl.mock.calls[0][1])).toMatch(/detect_subject.py/);
    const fail = api.mock.calls.map((c) => c[0]).find((b) => b.action === "fail");
    expect(fail.error).toMatch(/aim lock is on/);
    expect(fail.error).toMatch(/CascadeClassifier/);
    expect(hasAimPoint({ subject_row: 1, subject_col: 2 })).toBe(true);
    expect(hasAimPoint({ lock_target_u: 0.5, lock_target_v: 0.2 })).toBe(true);
    expect(hasAimPoint({})).toBe(false);
  });
});

describe("blender on this Mac", () => {
  it("uses the highest versioned app when AVT_BLENDER is unset", () => {
    const bin = resolveBlenderBin({
      env: "",
      exists: () => true,
      listApps: () => ["Notes.app", "Blender.app", "Blender 4.2.app", "Blender 5.3.app", "Blender 5.10.app"],
    });
    expect(bin).toBe("/Applications/Blender 5.10.app/Contents/MacOS/Blender");
  });

  it("keeps an explicit AVT_BLENDER and falls back to the unversioned name when nothing is installed", () => {
    expect(resolveBlenderBin({
      env: "/opt/blender/blender",
      exists: () => true,
      listApps: () => ["Blender 5.3.app"],
    })).toBe("/opt/blender/blender");
    expect(resolveBlenderBin({
      env: undefined,
      exists: () => false,
      listApps: () => [],
    })).toBe("/Applications/Blender.app/Contents/MacOS/Blender");
  });
});

describe("review duration", () => {
  it("reads a positive ffprobe duration and rejects 0", () => {
    expect(parseProbeDuration("8.0\n")).toBe(8);
    expect(parseProbeDuration("0")).toBeNull();
    expect(parseProbeDuration("N/A")).toBeNull();
    expect(parseProbeDuration("")).toBeNull();
  });

  it("returns null instead of failing when ffprobe is missing or errors", async () => {
    expect(await probeReviewDuration("ffprobe", "/tmp/review.mp4", () => spawnOk("ffprobe"))).toBe(8);
    const enoent = () => ({
      stdout: { on: () => {} },
      stderr: { on: () => {} },
      on: (ev: string, cb: (arg?: unknown) => void) => {
        if (ev === "error") cb(new Error("spawn ffprobe ENOENT"));
      },
    });
    expect(await probeReviewDuration("ffprobe", "/tmp/review.mp4", enoent)).toBeNull();
    const na = () => ({
      stdout: { on: (ev: string, cb: (chunk: string) => void) => { if (ev === "data") cb("N/A\n"); } },
      stderr: { on: () => {} },
      on: (ev: string, cb: (code?: number) => void) => { if (ev === "close") cb(0); },
    });
    expect(await probeReviewDuration("ffprobe", "/tmp/review.mp4", na)).toBeNull();
  });
});

describe("silent review", () => {
  it("never takes an audio file", () => {
    const argv = silentReviewArgv("ffmpeg", { kind: "png", dir: "/tmp/frames", pattern: "f_%04d.png", start: 1 }, "/tmp/review.mp4");
    expect(argv).toContain("-an");
    expect(argv.join(" ")).not.toMatch(/\.wav/);
  });

  it("writes BT.709 and says so, from frames and from his card over the set, and copies a finished file untouched", () => {
    // an untagged 4K file is BT.601 from ffmpeg and read as BT.709 by a browser: his dark reds showed green a fifth up
    const frames = silentReviewArgv("ffmpeg", { kind: "png", dir: "/tmp/frames", pattern: "f_%04d.png", start: 1 }, "/tmp/review.mp4");
    expect(frames[frames.indexOf("-vf") + 1]).toBe(REVIEW_COLOUR_FILTER);
    const over = overlayReviewArgv("ffmpeg", "/tmp/env", "/tmp/fg", "/tmp/review.mp4");
    expect(over[over.indexOf("-filter_complex") + 1]).toBe(`[0:v][1:v]overlay=format=rgb,${REVIEW_COLOUR_FILTER}`);
    for (const argv of [frames, over]) {
      expect(argv[argv.indexOf("-colorspace") + 1]).toBe("bt709");
      expect(argv[argv.indexOf("-color_range") + 1]).toBe("tv");
      expect(argv).toContain("-an");
    }
    expect(REVIEW_COLOUR_FILTER).toContain("out_color_matrix=bt709");
    expect(silentReviewArgv("ffmpeg", { kind: "mp4", file: "/tmp/finished.mp4" }, "/tmp/review.mp4")).toEqual(["ffmpeg", "-y", "-i", "/tmp/finished.mp4", "-an", "-c:v", "copy", "/tmp/review.mp4"]);
  });

  // Runs the real encoders on 16-bit frames (what Blender writes). Skipped where ffmpeg is not installed.
  const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
  it.skipIf(!hasFfmpeg)("keeps his colour through both encodes of 16-bit frames, whichever matrix the player uses", () => {
    const dir = makeTempDir(joinPath(osTmp(), "avt-review-colour-"));
    try {
      const robe = [69, 23, 30]; // red, green, blue: his dark red robe on T1
      const make = (name: string, colour: string, fmt: string) => {
        makeDir(joinPath(dir, name));
        execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `color=c=${colour}:s=64x96:r=24`, "-frames:v", "2", "-pix_fmt", fmt, joinPath(dir, name, "f_%04d.png")]);
      };
      make("env", "0x808080", "rgb48be");
      make("fg", "0x45171E", "rgba64be");
      const read = (file: string, matrix: string) => {
        const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-frames:v", "1", "-vf", `scale=in_color_matrix=${matrix}:flags=accurate_rnd+full_chroma_int+bicubic`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
        const at = (48 * 64 + 32) * 3;
        return [raw[at], raw[at + 1], raw[at + 2]];
      };
      const run = (argv: string[]) => execFileSync(argv[0], ["-v", "error", ...argv.slice(1)]);
      const over = joinPath(dir, "over.mp4");
      run(overlayReviewArgv("ffmpeg", joinPath(dir, "env"), joinPath(dir, "fg"), over));
      const plain = joinPath(dir, "plain.mp4");
      run(silentReviewArgv("ffmpeg", { kind: "png", dir: joinPath(dir, "fg"), pattern: "f_%04d.png", start: 1 }, plain));
      for (const file of [over, plain]) {
        for (const matrix of ["auto", "bt709"]) {
          const got = read(file, matrix);
          got.forEach((v, i) => expect(Math.abs(v - robe[i]), `${file} ${matrix} ${got}`).toBeLessThanOrEqual(2));
        }
      }
    } finally {
      removeDir(dir, { recursive: true, force: true });
    }
  });

  it("holds every fourth frame so 192 frames last 8 seconds", () => {
    const argv = silentReviewArgv("ffmpeg", { kind: "png", dir: "/tmp/frames", pattern: "f_%04d.png", start: 1 }, "/tmp/review.mp4", { fps: 24, hold: 4 });
    expect(argv).toContain("-framerate");
    expect(argv[argv.indexOf("-framerate") + 1]).toBe("6");
    expect(argv[argv.indexOf("-r") + 1]).toBe("24");
    const listed = [1, 5, 9, 192];
    expect(framesOutsideList(["f_0001.png", "f_0002.png", "f_0005.png", "f_0192.png"], listed)).toEqual(["f_0002.png"]);
  });

  it("sees only f_0001.png names under the scratch folder", () => {
    const found = findReviewFrames("/scratch", {
      readdir: (dir: string) => {
        if (dir === "/scratch") return [{ name: "static_fg_d1", isDirectory: () => true, isFile: () => false }];
        if (dir === "/scratch/static_fg_d1") {
          return [
            { name: "f_0001.png", isDirectory: () => false, isFile: () => true },
            { name: "song.wav", isDirectory: () => false, isFile: () => true },
          ];
        }
        return [];
      },
    });
    expect(found).toEqual({ kind: "png", dir: "/scratch/static_fg_d1", pattern: "f_%04d.png", start: 1 });
  });
});

describe("the 3D subject handed over with a crane claim", () => {
  const side = Array.from({ length: 96 }, (_, i) => -0.3 + i * 0.001);
  const profile = { front: side, back: side.map((v) => v - 0.2) };
  const id = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";

  it("is not touched when the shot asks for none", async () => {
    const { subject3dFileFor } = await import("./worker.mjs");
    const written: string[] = [];
    expect(subject3dFileFor({ subject3d: { id, profile } }, { plate: "p.jpg" }, "/nowhere", (f: string) => written.push(f))).toBeNull();
    expect(written).toEqual([]);
  });

  it("is written into the job's own folder, and only the profile", async () => {
    const { subject3dFileFor } = await import("./worker.mjs");
    const { mkdtempSync, rmSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = mkdtempSync(join(tmpdir(), "avt-s3d-"));
    try {
      const written: Record<string, string> = {};
      const file = subject3dFileFor({ subject3d: { id, profile, path: "/etc/passwd" } }, { subject3d: { id, file: "/etc/passwd" } }, dir, (f: string, text: string) => { written[f] = text; });
      expect(file).toBe(join(dir, "subject3d.json"));
      expect(JSON.parse(written[file as string])).toEqual({ id, profile });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("stops the job when the shot asks and nothing usable was handed over", async () => {
    const { subject3dFileFor } = await import("./worker.mjs");
    const never = () => { throw new Error("must not write"); };
    expect(() => subject3dFileFor({}, { subject3d: { id } }, "/nowhere", never)).toThrow("AVT did not hand it over");
    expect(() => subject3dFileFor({ subject3d: { id, profile: { front: side.slice(1), back: side } } }, { subject3d: { id } }, "/nowhere", never)).toThrow("AVT did not hand it over");
    expect(() => subject3dFileFor({ subject3d: { id, profile: { front: side.map(() => 99), back: side } } }, { subject3d: { id } }, "/nowhere", never)).toThrow("AVT did not hand it over");
    expect(() => subject3dFileFor({ subject3d: { id: "1b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b", profile } }, { subject3d: { id } }, "/nowhere", never)).toThrow("a different 3D subject");
  });
});

describe("the set's soft-edge line", () => {
  it("is picked out of Blender's output for the job log, and nothing else is", () => {
    const out = "Blender 5.3\nterrace_relief faces 10 of 20\nSOFT_EDGE 1.0 px: the band is 27352 still pixels of 4227072\nsoft edge lower case is not it\nrendered 192 frames";
    expect(softEdgeLines(out)).toEqual(["SOFT_EDGE 1.0 px: the band is 27352 still pixels of 4227072"]);
    expect(softEdgeLines(undefined)).toEqual([]);
  });
});

describe("the finish's lines", () => {
  it("are picked out of the finish's output for the job log", () => {
    const out = "pictures change on 192 of 192 frames\nFINISH inputs: 192 frames, his distance 0.95 to 2.25 m, lens zoom 1.00 to 2.00, f/11\nwrote comp.mp4\nFINISH wrote /tmp/x/finish/finished.mp4: wrap 0.15\nFINISHED is not it";
    expect(finishLines(out)).toEqual([
      "FINISH inputs: 192 frames, his distance 0.95 to 2.25 m, lens zoom 1.00 to 2.00, f/11",
      "FINISH wrote /tmp/x/finish/finished.mp4: wrap 0.15",
    ]);
    expect(finishLines(null)).toEqual([]);
  });

  it("is something this worker says it can do, so AVT never hands a finish job to an older worker", () => {
    expect(WORKER_CAN).toContain("finish");
    expect(WORKER_CAN).toContain("subject3d");
  });
});
