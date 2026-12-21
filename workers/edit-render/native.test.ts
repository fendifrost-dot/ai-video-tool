// @vitest-environment node
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain ESM module
import { nativeCapability, runNative } from "./native.mjs";

const CLIP = "11111111-1111-4111-8111-111111111111";

function fakeSpawn(
  script: (args: string[]) => {
    code?: number;
    out?: string;
    err?: string;
    file?: { path: string; body: unknown };
  },
) {
  const calls: { cmd: string; args: string[]; env: Record<string, string>; shell?: boolean }[] = [];
  const spawn = (
    cmd: string,
    args: string[],
    options: { env?: Record<string, string>; shell?: boolean },
  ) => {
    calls.push({ cmd, args, env: options.env ?? {}, shell: options.shell });
    const child = new EventEmitter() as EventEmitter & {
      stdout: EventEmitter;
      stderr: EventEmitter;
      pid: number;
      kill: () => void;
    };
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.pid = 4242;
    child.kill = () => {};
    setImmediate(() => {
      const answer = script(args);
      if (answer.file) {
        mkdirSync(dirname(answer.file.path), { recursive: true });
        writeFileSync(answer.file.path, JSON.stringify(answer.file.body));
      }
      if (answer.out) child.stdout.emit("data", answer.out);
      if (answer.err) child.stderr.emit("data", answer.err);
      child.emit("close", answer.code ?? 0);
    });
    return child;
  };
  return { spawn, calls };
}

describe("native runners", () => {
  it("claims the four kinds when python can import numpy", async () => {
    const { spawn, calls } = fakeSpawn(() => ({ out: "ok\n" }));
    const ready = await nativeCapability({ spawn });
    expect(ready).toMatchObject({ ok: true, kinds: ["vfx", "beat_cut", "lens_look", "qc", "cinetic"] });
    expect(calls[0].args.slice(0, 2)).toEqual(["-I", "-c"]);
    expect(calls[0].env.AVT_WORKER_SECRET).toBeUndefined();
    const missing = await nativeCapability({
      spawn: fakeSpawn(() => ({ code: 1, err: "no numpy" })).spawn,
    });
    expect(missing.ok).toBe(false);
    expect(missing.kinds).toEqual([]);
  });

  it("runs a vfx job from the fixed script and refuses a job the plan does not accept", async () => {
    const dir = mkdtempSync(join(tmpdir(), "native-"));
    const { spawn, calls } = fakeSpawn((args) => {
      const work = args[args.indexOf("--work") + 1];
      return {
        file: {
          path: join(work, "result.json"),
          body: { kind: "vfx", audio: "copied", grain_passes: 0, effect: "flash_frame" },
        },
        out: join(work, "result.json") + "\n",
      };
    });
    // The picture is missing, so a video job fails closed.
    await expect(
      runNative(
        {
          job_kind: "vfx",
          settings: { effect: "flash_frame" },
          input_asset_ids: [CLIP],
          project_id: "p",
        },
        dir,
        {
          claim: {
            inputs: [{ role: "clip", assetId: CLIP, signedUrl: "https://example.test/clip" }],
          },
          out: join(dir, "out.mp4"),
          fetchImpl: async () => new Response("frames"),
          spawn,
          checkHost: false,
        },
      ),
    ).rejects.toThrow(/no picture/);
    expect(
      calls.some(
        (call) => call.args.includes("-I") && String(call.args[1]).endsWith("native_dispatch.py"),
      ),
    ).toBe(true);
    expect(calls.every((call) => call.shell === false)).toBe(true);
    expect(calls.every((call) => call.env.AVT_WORKER_SECRET === undefined)).toBe(true);
    const job = JSON.parse(readFileSync(join(dir, "native", "job.json"), "utf8"));
    expect(job.settings).toEqual({ effect: "flash_frame" });
    expect(job.kind).toBe("vfx");
  });

  it("returns a qc report without a picture, and a beat cut keeps the document", async () => {
    const qcDir = mkdtempSync(join(tmpdir(), "native-qc-"));
    const qc = {
      pass: true,
      checks: [{ name: "width", pass: true, detail: "1080" }],
      noted: [{ name: "drift_1s", pass: true, informational: true }],
      gates: ["vfx_qc"],
    };
    const summary = await runNative(
      { job_kind: "qc", settings: { probe: { width: 1080 } }, input_asset_ids: [] },
      qcDir,
      {
        claim: { inputs: [] },
        out: join(qcDir, "out.mp4"),
        spawn: fakeSpawn((args) => {
          const work = args[args.indexOf("--work") + 1];
          return {
            file: {
              path: join(work, "result.json"),
              body: { kind: "qc", qc, reportOnly: true, audio: "untouched", grain_passes: 0 },
            },
          };
        }).spawn,
        checkHost: false,
      },
    );
    expect(summary.reportOnly).toBe(true);
    expect(summary.qc.pass).toBe(true);
    expect(summary.qc.noted[0].name).toBe("drift_1s");
    expect(summary.sha256).toMatch(/^[0-9a-f]{64}$/);

    const beat = await runNative(
      {
        job_kind: "beat_cut",
        settings: {
          shot_list: { slots: [{ slot: "a", subject: "no_fendi" }] },
          beat_grid: { fps: 24, beats: [{ frame: 0 }] },
          assets: { a: { asset_id: CLIP } },
        },
        input_asset_ids: [],
      },
      mkdtempSync(join(tmpdir(), "native-beat-")),
      {
        claim: { inputs: [] },
        spawn: fakeSpawn((args) => {
          const work = args[args.indexOf("--work") + 1];
          const document = {
            clips: [{ id: "a", speed: 1, transitionSeconds: 0, locked: false }],
            audio: "untouched",
            cuts_shifted: false,
          };
          return {
            file: {
              path: join(work, "result.json"),
              body: { kind: "beat_cut", document, reportOnly: true },
            },
          };
        }).spawn,
        checkHost: false,
      },
    );
    expect(beat.document.audio).toBe("untouched");
    expect(beat.document.clips[0].transitionSeconds).toBe(0);
  });

  it("a blood effect on the performer is refused before a process starts", async () => {
    const { spawn, calls } = fakeSpawn(() => ({ code: 0 }));
    await expect(
      runNative(
        {
          job_kind: "vfx",
          settings: { effect: "light_leak", on_performer: true, params: { strength: 4 } },
          input_asset_ids: [CLIP],
        },
        mkdtempSync(join(tmpdir(), "native-no-")),
        {
          claim: { inputs: [{ role: "clip", assetId: CLIP, signedUrl: "u" }] },
          spawn,
          checkHost: false,
        },
      ),
    ).rejects.toThrow(/performer/);
    expect(calls).toHaveLength(0);
  });
});
