import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  PROFILE_HEIGHTS,
  SUBJECT_3D_METHOD,
  SUBJECT_3D_SAMPLES,
  buildArgv,
  buildEnv,
  buildJob,
  lastReason,
  readBuildResult,
  readProgressLine,
  runSubject3dBuild,
  subjectInputs,
  uploadUrlOk,
} from "./subject3d.mjs";
import { pollOnce, uploadSigned } from "./worker.mjs";

const sha = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const FRONT_ID = "bed41367-3059-4433-b9b3-37e7799c8141";
const SIDE_ID = "1f0c2a55-8d3e-4a0b-9c57-2f6f1f0a7e10";
const BACK_ID = "7a9d5b0e-41c2-4f7d-8a11-0d3b6c9e2f44";
const HOST = "p.supabase.co";
const signed = (name: string) => `https://${HOST}/storage/v1/object/sign/project-references/u/p/${name}?token=x`;
const UPLOAD = `https://${HOST}/storage/v1/object/upload/sign/project-references/u/p/subjects/s1/report.jpg?token=y`;
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);

const take = (role: "front" | "view", assetId: string, name: string, text: string, offsetSeconds: number, driftPpm: number | null = 0) => ({
  role,
  assetId,
  name,
  sha256: sha(text),
  bytes: text.length,
  signedUrl: signed(name),
  offsetSeconds,
  driftPpm,
});
const front = take("front", FRONT_ID, "IMG_6547.MOV", "front bytes", -23.5, 3);
const side = take("view", SIDE_ID, "IMG_6548.MOV", "side bytes", -12.12);
const claimOf = (inputs: unknown[] = [front, side]) => ({ render: { id: "r1" }, inputs, upload: { path: "u/p/subjects/s1/report.jpg", signedUrl: UPLOAD, token: "y" }, subject: { id: "s1", name: "Him" } });

/** Storage, faked: each signed link serves the bytes its asset row was hashed from. */
const storage = (files: Record<string, string>) =>
  vi.fn(async (url: string) => {
    const name = new URL(url).pathname.split("/").pop() ?? "";
    return name in files ? { ok: true, status: 200, body: new Response(files[name]).body } : { ok: false, status: 404, body: null };
  });
const FILES = { "IMG_6547.MOV": "front bytes", "IMG_6548.MOV": "side bytes", "IMG_6549.MOV": "back bytes" };

const profile = { front: Array.from({ length: PROFILE_HEIGHTS }, (_, i) => 0.1 + i / 1000), back: Array.from({ length: PROFILE_HEIGHTS }, () => 0.2) };
const record = { profile, views: [{ assetId: FRONT_ID, role: "front" }, { assetId: SIDE_ID, role: "side" }], report: { version: 1, profileFrom: SIDE_ID, notes: [] } };

type Seen = { argv?: string[]; env?: Record<string, string>; job?: unknown; killed?: boolean };
type Script = { stdout?: string[]; stderr?: string; code?: number; hang?: boolean; record?: unknown; sheet?: Buffer | null; resultLine?: (out: string) => string };

/** The build script, faked: it reads --job, writes what it is told to into --out, prints, and exits. */
function python(script: Script = {}, seen: Seen = {}) {
  return (bin: string, args: string[], opts: { env: Record<string, string> }) => {
    seen.argv = [bin, ...args];
    seen.env = opts.env;
    const out = args[args.indexOf("--out") + 1];
    seen.job = JSON.parse(readFileSync(args[args.indexOf("--job") + 1], "utf8"));
    if (script.record !== null) writeFileSync(join(out, "subject.json"), JSON.stringify(script.record ?? record));
    if (script.sheet !== null) writeFileSync(join(out, "report.jpg"), script.sheet ?? JPEG);
    const last = script.resultLine ? script.resultLine(out) : JSON.stringify({ ok: true, subject: join(out, "subject.json"), sheet: join(out, "report.jpg") });
    const printed = script.stdout ?? ["PROGRESS 0.5 reading IMG_6548.MOV\n", `${last}\n`];
    return {
      stdout: { on: (ev: string, cb: (c: string) => void) => ev === "data" && printed.forEach((chunk) => cb(chunk)) },
      stderr: { on: (ev: string, cb: (c: string) => void) => ev === "data" && script.stderr && cb(script.stderr) },
      on: (ev: string, cb: (code?: number) => void) => {
        if (ev === "close" && !script.hang) cb(script.code ?? 0);
      },
      kill: () => {
        seen.killed = true;
      },
    };
  };
}

function setup() {
  const root = mkdtempSync(join(tmpdir(), "avt-subject3d-"));
  const dir = join(root, "cache");
  const workDir = join(root, "work");
  mkdirSync(workDir);
  const said: { event: string; detail?: string; progress?: number }[] = [];
  const say = vi.fn(async (event: string, extra: { detail?: string; progress?: number } = {}) => {
    said.push({ event, ...extra });
  });
  const uploadFile = vi.fn(async () => ({ sha256: sha(JPEG), bytes: JPEG.length, durationSeconds: null }));
  return { dir, workDir, said, say, uploadFile, base: { dir, workDir, say, uploadFile, storageHost: HOST, python: "/venv/bin/python", ffmpeg: "/opt/homebrew/bin/ffmpeg", progressEveryMs: 0 } };
}

describe("the takes a 3D subject is built from", () => {
  it("are one front take and one to six other views, each with its place on the song", () => {
    expect(SUBJECT_3D_METHOD).toBe("subject-3d-build");
    const ok = subjectInputs(claimOf());
    expect(ok).toMatchObject({ ok: true, front: { assetId: FRONT_ID }, views: [{ assetId: SIDE_ID }] });
    expect(subjectInputs(claimOf([front]))).toMatchObject({ ok: false, error: expect.stringMatching(/no other view of him.*Setup/) });
    expect(subjectInputs(claimOf([side]))).toMatchObject({ ok: false, error: expect.stringMatching(/no front take/) });
    expect(subjectInputs(claimOf([front, { ...front, assetId: BACK_ID }, side]))).toMatchObject({ ok: false, error: expect.stringMatching(/2 front takes/) });
    const many = Array.from({ length: 7 }, (_, i) => ({ ...side, assetId: `${SIDE_ID.slice(0, -1)}${i}` }));
    expect(subjectInputs(claimOf([front, ...many]))).toMatchObject({ ok: false, error: expect.stringMatching(/7 other views; 6 is the most/) });
    expect(subjectInputs(claimOf([front, { ...side, assetId: FRONT_ID }]))).toMatchObject({ ok: false, error: expect.stringMatching(/named twice/) });
    expect(subjectInputs(claimOf([front, { ...side, offsetSeconds: null }]))).toMatchObject({ ok: false, error: expect.stringMatching(/IMG_6548\.MOV has no place on the song.*Line it up/) });
    expect(subjectInputs(claimOf([front, { ...side, offsetSeconds: Number.NaN }]))).toMatchObject({ ok: false });
    expect(subjectInputs(claimOf([front, { ...side, driftPpm: "fast" }]))).toMatchObject({ ok: false, error: expect.stringMatching(/drift that is not a number/) });
    expect(subjectInputs(claimOf([front, { ...side, assetId: "../x" }]))).toMatchObject({ ok: false, error: expect.stringMatching(/no asset id/) });
    expect(subjectInputs(null)).toMatchObject({ ok: false });
    // a sync with no drift measured is no drift
    expect(subjectInputs(claimOf([front, { ...side, driftPpm: null }]))).toMatchObject({ ok: true, views: [{ driftPpm: 0 }] });
  });
});

describe("the build command", () => {
  it("is the repo's own script with a job file and a folder, and nothing from the job row", () => {
    expect(buildArgv("/venv/bin/python", "/w/job.json", "/w", "/repo")).toEqual(["/venv/bin/python", "-I", "/repo/workers/blender/subject3d_build.py", "--job", "/w/job.json", "--out", "/w"]);
    expect(buildJob({ ...front, path: "/c/a.mov" }, [{ ...side, path: "/c/b.mov" }])).toEqual({
      front: { assetId: FRONT_ID, path: "/c/a.mov", offsetSeconds: -23.5, driftPpm: 3, name: "IMG_6547.MOV" },
      views: [{ assetId: SIDE_ID, path: "/c/b.mov", offsetSeconds: -12.12, driftPpm: 0, name: "IMG_6548.MOV" }],
      samples: SUBJECT_3D_SAMPLES,
    });
    // whether a person has checked a take's place on the song is passed on, as one of four known words only
    const withStatus = buildJob({ ...front, path: "/c/a.mov", syncStatus: "confirmed" }, [{ ...side, path: "/c/b.mov", syncStatus: "auto" }, { ...side, path: "/c/c.mov", syncStatus: "--flag" }]);
    expect([withStatus.front.syncStatus, ...withStatus.views.map((v: { syncStatus?: string }) => v.syncStatus)]).toEqual(["confirmed", "auto", undefined]);
  });

  it("runs without the worker's secret, with the models folder passed on and a temp folder of its own", () => {
    const env = buildEnv({ PATH: "/usr/bin", AVT_WORKER_SECRET: "s", AVT_MODELS_DIR: "/models" }, { ffmpeg: "/opt/homebrew/bin/ffmpeg", tmp: "/w/tmp" });
    expect(env).toEqual({ PATH: "/opt/homebrew/bin:/usr/bin", AVT_MODELS_DIR: "/models", TMPDIR: "/w/tmp" });
    expect(buildEnv({ PATH: "/usr/bin" }, { ffmpeg: "ffmpeg" })).toEqual({ PATH: "/usr/bin" });
  });

  it("reads a progress line, the result line and the script's last reason", () => {
    expect(readProgressLine("PROGRESS 0.25 reading IMG_6548.MOV (6 of 24)")).toEqual({ progress: 0.25, words: "reading IMG_6548.MOV (6 of 24)" });
    expect(readProgressLine("PROGRESS 7")).toEqual({ progress: 1, words: "" });
    expect(readProgressLine("PROGRESS soon")).toBeNull();
    expect(readProgressLine("progress 0.5 x")).toBeNull();
    expect(readProgressLine('{"ok":true}')).toBeNull();
    expect(readBuildResult('noise\n{"ok":false}\n{"ok":true,"subject":"/w/subject.json"}\n')).toEqual({ ok: true, subject: "/w/subject.json" });
    expect(readBuildResult("{not json")).toBeNull();
    expect(lastReason("Traceback (most recent call last):\n  File x\nNo face could be read in IMG_6548.MOV. Use a take where his face shows.\n\n")).toBe("No face could be read in IMG_6548.MOV. Use a take where his face shows.");
    expect(lastReason("x".repeat(900))).toHaveLength(500);
    expect(lastReason("")).toBe("");
  });

  it("takes an upload link only over https and only on this project's Storage", () => {
    expect(uploadUrlOk(UPLOAD, HOST)).toBe(true);
    expect(uploadUrlOk(UPLOAD, "q.supabase.co")).toBe(false);
    expect(uploadUrlOk(UPLOAD.replace("https:", "http:"), HOST)).toBe(false);
    expect(uploadUrlOk(undefined, HOST)).toBe(false);
    expect(uploadUrlOk(UPLOAD)).toBe(true);
  });
});

describe("building a 3D subject", () => {
  it("downloads and checks every take, runs the build, uploads the sheet and returns the record", async () => {
    const { base, dir, workDir, said, uploadFile } = setup();
    const seen: Seen = {};
    const fetchImpl = storage(FILES);
    const out = await runSubject3dBuild(claimOf(), { ...base, fetchImpl: fetchImpl as never, spawnImpl: python({}, seen) as never, env: { PATH: "/usr/bin", AVT_WORKER_SECRET: "s", AVT_MODELS_DIR: "/models" } });

    // both takes came from Storage, in order, into the cache under their hashes
    expect(fetchImpl.mock.calls.map((c) => c[0])).toEqual([front.signedUrl, side.signedUrl]);
    expect(readFileSync(join(dir, `${front.sha256}.mov`), "utf8")).toBe("front bytes");
    // the job file names the local files and each take's place on the song; nothing else
    expect(seen.job).toEqual({
      front: { assetId: FRONT_ID, path: join(dir, `${front.sha256}.mov`), offsetSeconds: -23.5, driftPpm: 3, name: "IMG_6547.MOV" },
      views: [{ assetId: SIDE_ID, path: join(dir, `${side.sha256}.mov`), offsetSeconds: -12.12, driftPpm: 0, name: "IMG_6548.MOV" }],
      samples: 24,
    });
    expect(seen.argv!.slice(0, 2)).toEqual(["/venv/bin/python", "-I"]);
    expect(seen.argv![2]).toMatch(/workers\/blender\/subject3d_build\.py$/);
    expect(seen.argv!.slice(3)).toEqual(["--job", join(workDir, "job.json"), "--out", workDir]);
    expect(seen.env!.AVT_MODELS_DIR).toBe("/models");
    expect(seen.env!.AVT_WORKER_SECRET).toBeUndefined();
    expect(seen.env!.TMPDIR).toBe(join(workDir, "tmp"));
    expect(seen.env!.PATH.startsWith("/opt/homebrew/bin:")).toBe(true);

    // the sheet went up once, and the record carries what was uploaded
    expect(uploadFile).toHaveBeenCalledExactlyOnceWith(UPLOAD, join(realpathSync(workDir), "report.jpg"));
    expect(out).toEqual({ subject: { profile, views: record.views, report: record.report, sheet: { sha256: sha(JPEG), bytes: JPEG.length } } });
    // each take is said to be checked against its row
    expect(said.filter((l) => l.event === "input" && /sha256 matches its asset row/.test(l.detail ?? ""))).toHaveLength(2);
  });

  it("uses the cache for a take it already has", async () => {
    const { base } = setup();
    await runSubject3dBuild(claimOf(), { ...base, fetchImpl: storage(FILES) as never, spawnImpl: python() as never });
    const again = vi.fn();
    const { said, say, uploadFile, workDir } = setup();
    await runSubject3dBuild(claimOf(), { ...base, workDir, say, uploadFile, fetchImpl: again as never, spawnImpl: python() as never });
    expect(again).not.toHaveBeenCalled();
    expect(said.filter((l) => /from the cache/.test(l.detail ?? ""))).toHaveLength(2);
  });

  it("forwards the script's progress as the middle of the job, and no more often than asked", async () => {
    const { base, said } = setup();
    const lines = ["PROGRESS 0 opening the takes\nPROG", "RESS 0.5 reading IMG_6548.MOV\nnot a progress line\n", "PROGRESS 1 writing the report\n"];
    const spawnImpl = python({ stdout: [...lines, `${JSON.stringify({ ok: true })}\n`] });
    await runSubject3dBuild(claimOf(), { ...base, fetchImpl: storage(FILES) as never, spawnImpl: spawnImpl as never });
    const forwarded = said.filter((l) => l.event === "progress").map((l) => [l.detail, Number(l.progress!.toFixed(3))]);
    expect(forwarded).toEqual([
      ["measuring him from 2 takes", 0.3],
      ["opening the takes", 0.3],
      ["reading IMG_6548.MOV", 0.61], // a line split across two chunks is still one line
      ["writing the report", 0.92],
      ["sending the report sheet to AVT", 0.95],
    ]);
    // every number is inside 0..1 and never goes back
    const numbers = said.map((l) => l.progress).filter((p): p is number => typeof p === "number");
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));

    // throttled: with a clock that does not move, only the first line of a burst is sent
    const quiet = setup();
    await runSubject3dBuild(claimOf(), { ...quiet.base, progressEveryMs: 2000, now: () => 1000, fetchImpl: storage(FILES) as never, spawnImpl: python({ stdout: [...lines, `${JSON.stringify({ ok: true })}\n`] }) as never });
    expect(quiet.said.filter((l) => l.event === "progress").map((l) => l.detail)).toEqual(["measuring him from 2 takes", "opening the takes", "sending the report sheet to AVT"]);
  });

  it("stops before anything is downloaded when a view is missing or the claim signed no upload", async () => {
    const { base } = setup();
    const fetchImpl = vi.fn();
    const spawnImpl = vi.fn();
    const opts = { ...base, fetchImpl: fetchImpl as never, spawnImpl: spawnImpl as never };
    await expect(runSubject3dBuild(claimOf([front]), opts)).rejects.toThrow(/no other view of him.*at least one take from another angle/);
    await expect(runSubject3dBuild({ ...claimOf(), upload: null }, opts)).rejects.toThrow(/did not sign a place.*report sheet/);
    await expect(runSubject3dBuild({ ...claimOf(), upload: { signedUrl: "https://elsewhere.example/x" } }, opts)).rejects.toThrow(/did not sign a place/);
    await expect(runSubject3dBuild(claimOf(), { ...opts, uploadFile: null })).rejects.toThrow(/no upload step/);
    await expect(runSubject3dBuild(claimOf(), { ...opts, dir: null })).rejects.toThrow(/no scratch folder/);
    await expect(runSubject3dBuild(claimOf(), { ...opts, workDir: undefined })).rejects.toThrow(/no folder to work in/);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(spawnImpl).not.toHaveBeenCalled();
  });

  it("names the take whose file is missing from Storage or is not the file its row describes", async () => {
    const { base, uploadFile } = setup();
    const spawnImpl = vi.fn();
    const gone = storage({ "IMG_6547.MOV": "front bytes" });
    await expect(runSubject3dBuild(claimOf(), { ...base, fetchImpl: gone as never, spawnImpl: spawnImpl as never })).rejects.toThrow(/^IMG_6548\.MOV: the view file could not be fetched from AVT \(404\)/);
    const swapped = storage({ ...FILES, "IMG_6548.MOV": "another file" });
    await expect(runSubject3dBuild(claimOf(), { ...base, fetchImpl: swapped as never, spawnImpl: spawnImpl as never })).rejects.toThrow(/^IMG_6548\.MOV: the view file from AVT/);
    expect(spawnImpl).not.toHaveBeenCalled();
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("fails with the script's last stderr line when the build stops", async () => {
    const { base, uploadFile } = setup();
    const reason = "No side view could be read: in IMG_6548.MOV he faces the camera. Add a take shot from his side, then build again.";
    const spawnImpl = python({ code: 3, stdout: ["PROGRESS 0.2 reading\n"], stderr: `Traceback (most recent call last):\n  File "subject3d_build.py", line 88\n${reason}\n\n`, record: null, sheet: null });
    await expect(runSubject3dBuild(claimOf(), { ...base, fetchImpl: storage(FILES) as never, spawnImpl: spawnImpl as never })).rejects.toThrow(reason);
    expect(uploadFile).not.toHaveBeenCalled();
    // a long last line is cut, and a build that says nothing still says what to do
    const long = python({ code: 1, stdout: [], stderr: `${"y".repeat(2000)}\n`, record: null, sheet: null });
    const cut = await runSubject3dBuild(claimOf(), { ...base, fetchImpl: storage(FILES) as never, spawnImpl: long as never }).catch((e: Error) => e.message);
    expect(cut).toHaveLength(500);
    const silent = python({ code: 1, stdout: [], record: null, sheet: null });
    await expect(runSubject3dBuild(claimOf(), { ...base, fetchImpl: storage(FILES) as never, spawnImpl: silent as never })).rejects.toThrow(/stopped \(exit 1\) and gave no reason\. Build it again/);
    // exit 0 with no result line is not a success
    const mute = python({ stdout: ["PROGRESS 1 done\n"] });
    await expect(runSubject3dBuild(claimOf(), { ...base, fetchImpl: storage(FILES) as never, spawnImpl: mute as never })).rejects.toThrow(/gave no reason/);
  });

  it("refuses a sheet that is not a JPEG, a missing file, a file outside its folder and a profile that is not whole", async () => {
    const run = async (script: Script) => {
      const { base, uploadFile } = setup();
      const error = await runSubject3dBuild(claimOf(), { ...base, fetchImpl: storage(FILES) as never, spawnImpl: python(script) as never }).then(
        () => null,
        (e: Error) => e.message,
      );
      expect(uploadFile).not.toHaveBeenCalled();
      return error;
    };
    expect(await run({ sheet: Buffer.from("\x89PNG\r\n\x1a\n not a jpeg", "latin1") })).toMatch(/report sheet the build wrote is not a JPEG picture\. Nothing was saved/);
    expect(await run({ sheet: Buffer.alloc(0) })).toMatch(/not a JPEG/);
    expect(await run({ sheet: null })).toMatch(/wrote no report sheet/);
    expect(await run({ record: null })).toMatch(/wrote no record of him/);
    const outside = mkdtempSync(join(tmpdir(), "avt-subject3d-else-"));
    writeFileSync(join(outside, "report.jpg"), JPEG);
    expect(await run({ resultLine: (out) => JSON.stringify({ ok: true, subject: join(out, "subject.json"), sheet: join(outside, "report.jpg") }) })).toMatch(/outside its own folder/);
    expect(await run({ record: { ...record, profile: { front: profile.front.slice(1), back: profile.back } } })).toMatch(/did not measure his depth at all 96 heights/);
    expect(await run({ record: { ...record, profile: { front: profile.front.map((v, i) => (i === 4 ? null : v)), back: profile.back } } })).toMatch(/96 heights/);
    expect(await run({ record: { profile, views: record.views } })).toMatch(/no views or no report/);
    expect(await run({ record: "{" })).toMatch(/96 heights|could not be read/);
  });

  it("says so when the sheet cannot be sent, and stops a build that hangs", async () => {
    const { base } = setup();
    const refused = vi.fn(async () => {
      throw new Error("upload failed 403");
    });
    await expect(runSubject3dBuild(claimOf(), { ...base, uploadFile: refused as never, fetchImpl: storage(FILES) as never, spawnImpl: python() as never })).rejects.toThrow(/report sheet could not be sent to AVT \(upload failed 403\)/);
    const seen: Seen = {};
    await expect(runSubject3dBuild(claimOf(), { ...base, buildTimeoutMs: 20, fetchImpl: storage(FILES) as never, spawnImpl: python({ hang: true, stdout: [] }, seen) as never })).rejects.toThrow(/did not finish in 0 minutes and was stopped/);
    expect(seen.killed).toBe(true);
  });
});

describe("the worker loop", () => {
  const apiOf = (calls: Record<string, unknown>[]) =>
    vi.fn(async (b: Record<string, unknown>) => {
      calls.push(b);
      if (b.action === "claim") return { render: { id: "r1", settings: { method_id: "subject-3d-build" } }, inputs: claimOf().inputs, upload: claimOf().upload, subject: claimOf().subject };
      return { ok: true };
    });

  it("finishes a build with the record, uploads the sheet as a JPEG and clears its folder", async () => {
    const calls: Record<string, unknown>[] = [];
    const body = { subject: { profile, views: record.views, report: record.report, sheet: { sha256: sha(JPEG), bytes: JPEG.length } } };
    let workDir = "";
    const subject3d = vi.fn(async (_claim: unknown, opts: { workDir: string; uploadFile: (url: string, file: string) => Promise<unknown> }) => {
      workDir = opts.workDir;
      expect(existsSync(workDir)).toBe(true);
      await opts.uploadFile(UPLOAD, "/w/report.jpg");
      return body;
    });
    const uploadFile = vi.fn(async () => ({ sha256: sha(JPEG), bytes: JPEG.length }));
    const result = await pollOnce({ api: apiOf(calls) as never, workerId: "w", root: "/root", blender: "/b", subject3d: subject3d as never, uploadFile: uploadFile as never });
    expect(result).toEqual({ id: "r1", ok: true });
    expect(uploadFile).toHaveBeenCalledExactlyOnceWith(UPLOAD, "/w/report.jpg", undefined, undefined, "image/jpeg");
    expect(calls.find((c) => c.action === "complete")).toMatchObject({ renderId: "r1", workerId: "w", subject: body.subject });
    expect(calls.some((c) => c.action === "fail")).toBe(false);
    expect(existsSync(workDir)).toBe(false);
  });

  it("fails the job with the reason, and still clears its folder", async () => {
    const calls: Record<string, unknown>[] = [];
    let workDir = "";
    const subject3d = vi.fn(async (_claim: unknown, opts: { workDir: string }) => {
      workDir = opts.workDir;
      throw new Error("No side view could be read. Add a take shot from his side, then build again.");
    });
    const result = await pollOnce({ api: apiOf(calls) as never, workerId: "w", root: "/root", blender: "/b", subject3d: subject3d as never, uploadFile: vi.fn() as never });
    expect(result).toEqual({ id: "r1", ok: false });
    expect(calls.find((c) => c.action === "fail")).toMatchObject({ error: "Failed. No side view could be read. Add a take shot from his side, then build again." });
    expect(calls.some((c) => c.action === "complete")).toBe(false);
    expect(existsSync(workDir)).toBe(false);
  });

  it("uploads a review as video/mp4 unless told the file is something else", async () => {
    const dir = mkdtempSync(join(tmpdir(), "avt-subject3d-up-"));
    const file = join(dir, "report.jpg");
    writeFileSync(file, JPEG);
    const put = vi.fn(async () => ({ ok: true, text: async () => "" }));
    expect(await uploadSigned(UPLOAD, file, put as never)).toMatchObject({ sha256: sha(JPEG), bytes: JPEG.length });
    expect(await uploadSigned(UPLOAD, file, put as never, undefined, "image/jpeg")).toMatchObject({ sha256: sha(JPEG) });
    const types = put.mock.calls.map((c) => (c as unknown as [string, { headers: Record<string, string> }])[1].headers["content-type"]);
    expect(types).toEqual(["video/mp4", "image/jpeg"]);
  });
});
