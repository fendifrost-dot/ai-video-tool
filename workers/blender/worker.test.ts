import { describe, expect, it, vi } from "vitest";
import { findReviewFrames, pollOnce, silentReviewArgv } from "./worker.mjs";

describe("blender worker poll", () => {
  it("fails the job when the Meditate script is not on the machine, and does not spawn", async () => {
    const api = vi.fn(async (body) => {
      if (body.action === "claim") {
        return { render: { id: "job-1", settings: { method_id: "his-take-in-a-built-plate", inputs: {} } } };
      }
      return { ok: true };
    });
    const spawnImpl = vi.fn();
    const id = await pollOnce({
      api,
      workerId: "mac",
      root: "/studio",
      exists: () => false,
      spawnImpl,
      outDir: "/tmp/out",
    });
    expect(id).toBe("job-1");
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
            settings: { method_id: "meditate-crane", inputs: { layers: "STUDIO/terrace/layers_6547_c16" } },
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
      exists: (p: string) => p.endsWith("terrace_set2.py"),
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
            settings: { method_id: "meditate-crane", inputs: { layers: "STUDIO/terrace/layers_6547_c16" } },
          },
          upload: { signedUrl: "https://example.test/upload" },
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
    const uploadFile = vi.fn(async () => ({ sha256: sha, bytes: 12, durationSeconds: null }));
    await pollOnce({
      api,
      workerId: "mac",
      root: "/studio",
      blender: "blender",
      exists: (p: string) => p.endsWith("terrace_set2.py"),
      spawnImpl,
      outDir: "/tmp/out",
      findFrames: () => ({ kind: "png", dir: "/tmp/out/env", pattern: "f_%04d.png", start: 1 }),
      uploadFile,
    });
    const encode = spawnImpl.mock.calls.at(-1);
    expect(encode[1]).toContain("-an");
    expect(encode[1].join(" ")).not.toMatch(/\.wav|audio/);
    expect(uploadFile).toHaveBeenCalledWith("https://example.test/upload", "/tmp/out/review.mp4");
    const done = api.mock.calls.map((c) => c[0]).find((b) => b.action === "complete");
    expect(done.sha256).toBe(sha);
    expect(done.probe.method_id).toBe("meditate-crane");
    expect(done.probe.silent).toBe(true);
    expect(done.probe.cost_usd).toBe(0);
  });
});

describe("silent review", () => {
  it("never takes an audio file", () => {
    const argv = silentReviewArgv("ffmpeg", { kind: "png", dir: "/tmp/frames", pattern: "f_%04d.png", start: 1 }, "/tmp/review.mp4");
    expect(argv).toContain("-an");
    expect(argv.join(" ")).not.toMatch(/\.wav/);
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
