import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { SHOT_GUIDE_SAMPLES, shotGuideCommand, shotGuideScriptPath } from "./allowlist.mjs";
import { GUIDE_FPS } from "./shotGuide.mjs";
import { GUIDE_REPORT_MAX_BYTES, SHOT_GUIDE_CAN, SHOT_GUIDE_METHOD, TAKE_PATTERN, TAKE_SIDE_MAX, checkTakeFrames, guideReason, readGuideReport, runShotGuide, shotGuideInputs } from "./shotGuideJob.mjs";
import { WORKER_CAN, pollOnce, silentReviewArgv } from "./worker.mjs";
import { SET_ID, guideReport, guideSpec } from "./__fixtures__/shotGuideReport.mjs";
import * as edge from "../../supabase/functions/_shared/shotGuideJob.ts";

type Rec = Record<string, unknown>;
const sha = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const HOST = "p.supabase.co";
const up = (name: string) => `https://${HOST}/storage/v1/object/upload/sign/project-exports/u/p/guides/g1/j1/${name}?token=y`;
const plan = JSON.parse(readFileSync("workers/blender/__fixtures__/meditate_terrace_plan.json", "utf8"));
const STILLS = [
  { label: "first", frame: 1 },
  { label: "middle", frame: 6 },
  { label: "last", frame: 12 },
];

/** A PNG's first 33 bytes: the signature and the IHDR chunk. Colour type 6 is RGBA, 2 is RGB. */
function png(width: number, height: number, colour = 6, depth = 8) {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write("IHDR", 12, "latin1");
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  head[24] = depth;
  head[25] = colour;
  return head;
}

const claimOf = (spec: Rec = guideSpec(), over: Rec = {}, uploads: Rec = {}) => ({
  render: { id: "j1", settings: { method_id: SHOT_GUIDE_METHOD } },
  guide: { id: "g1", name: "B1 push in", spec, specRevision: 2, shotId: spec.shot_id },
  set: { id: SET_ID, name: "Meditate terrace", plan, planRevision: 3, ...over },
  uploads: {
    clip: { path: "u/p/guides/g1/j1/guide.mp4", signedUrl: up("guide.mp4"), token: "y" },
    report: { path: "u/p/guides/g1/j1/report.json", signedUrl: up("report.json"), token: "y" },
    stills: STILLS.map((s) => ({ ...s, path: `u/p/guides/g1/j1/still_${s.label}.png`, signedUrl: up(`still_${s.label}.png`), token: "y" })),
    ...uploads,
  },
});

type Seen = { argv?: string[]; env?: Record<string, string>; plan?: unknown; guide?: unknown; cards?: unknown; killed?: boolean };
type Script = { code?: number; stderr?: string; hang?: boolean; report?: unknown; frames?: number; result?: string | null; noStill?: string; outside?: boolean };

/** Blender, faked: it reads --plan and --guide, writes what it is told to into --out, prints, and exits. Nothing is rendered. */
function blender(script: Script = {}, seen: Seen = {}) {
  return (bin: string, args: string[], opts: { env: Record<string, string> }) => {
    seen.argv = [bin, ...args];
    seen.env = opts.env;
    const out = args[args.indexOf("--out") + 1];
    seen.plan = JSON.parse(readFileSync(args[args.indexOf("--plan") + 1], "utf8"));
    const guide = JSON.parse(readFileSync(args[args.indexOf("--guide") + 1], "utf8"));
    seen.guide = guide;
    seen.cards = args.includes("--cards") ? JSON.parse(readFileSync(args[args.indexOf("--cards") + 1], "utf8")) : null;
    if (script.report !== null) writeFileSync(join(out, "report.json"), typeof script.report === "string" ? script.report : JSON.stringify(script.report ?? guideReport(guide)));
    mkdirSync(join(out, "frames"), { recursive: true });
    for (let i = 1; i <= (script.frames ?? guide.frames); i++) writeFileSync(join(out, "frames", `f_${String(i).padStart(4, "0")}.png`), png(720, 1280));
    for (const s of STILLS) if (script.noStill !== s.label) writeFileSync(join(out, `still_${s.label}.png`), png(720, 1280));
    if (script.outside) {
      const away = mkdtempSync(join(tmpdir(), "avt-guide-away-"));
      writeFileSync(join(away, "report.json"), JSON.stringify(guideReport(guide)));
      writeFileSync(join(out, "report.json"), "");
      symlinkSync(join(away, "report.json"), join(out, "report.link"));
    }
    const last = script.result === undefined ? JSON.stringify({ ok: true, report: "report.json", frames: guide.frames }) : script.result;
    const printed = ["Blender 5.3.0\n", "PROGRESS 0.1 building the set\n", "PROGRESS 0.6 frame 7 of 12\n", ...(last ? [`${last}\n`] : []), "Blender quit\n"];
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

/** A Studio root with the take's frames in it: 40 to 49, RGBA, 540 by 960. */
function studio(frames: number[] = [40, 41, 42, 43, 44, 45, 46, 47, 48, 49], make: (n: number) => Buffer = () => png(540, 960)) {
  const root = mkdtempSync(join(tmpdir(), "avt-guide-root-"));
  const folder = join(root, "meditate", "B1", "fg");
  mkdirSync(folder, { recursive: true });
  for (const n of frames) writeFileSync(join(folder, TAKE_PATTERN(n)), make(n));
  return { root, folder };
}

function setup() {
  const workDir = mkdtempSync(join(tmpdir(), "avt-guide-job-"));
  const { root, folder } = studio();
  const said: { event: string; detail?: string; progress?: number }[] = [];
  const say = vi.fn(async (event: string, extra: { detail?: string; progress?: number } = {}) => {
    said.push({ event, ...extra });
  });
  const sent: { url: string; file: string; type: string }[] = [];
  const uploadFile = vi.fn(async (url: string, file: string, type: string) => {
    sent.push({ url, file, type });
    const data = readFileSync(file);
    return { sha256: sha(data), bytes: data.length, durationSeconds: null };
  });
  const encodes: string[][] = [];
  const runCommand = vi.fn(async (argv: string[]) => {
    encodes.push(argv);
    writeFileSync(argv[argv.length - 1], "not a real clip");
    return { stdout: "", stderr: "" };
  });
  const base = { workDir, root, say, uploadFile, runCommand, reviewArgv: silentReviewArgv, storageHost: HOST, blender: "/Applications/Blender 5.3.app/Contents/MacOS/Blender", ffmpeg: "/opt/homebrew/bin/ffmpeg", progressEveryMs: 0 };
  return { workDir, root, folder, said, sent, encodes, uploadFile, runCommand, base };
}

describe("what a claim hands a shot guide", () => {
  it("is a spec and a plan that each pass their check, for the same set and revision, and a signed place for five files", () => {
    const ok = shotGuideInputs(claimOf(), HOST);
    expect(ok).toMatchObject({ ok: true, name: "B1 push in", counts: { frames: 12, width: 720, height: 1280, keys: 2, people: 3, stand_ins: 2, take_cards: 1, moving: 1 } });
    expect(ok.uploads.clip).toBe(up("guide.mp4"));
    expect(ok.uploads.stills).toEqual(STILLS.map((s) => ({ ...s, file: `still_${s.label}.png`, signedUrl: up(`still_${s.label}.png`) })));
    expect(shotGuideInputs({ render: { id: "j1" } }, HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/handed no guide/) });
    expect(shotGuideInputs({ ...claimOf(), set: null }, HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/handed no plan for this guide's set/) });
    expect(shotGuideInputs(claimOf(guideSpec({ frames: 0 })), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/^the guide does not pass its check: frames must be between 1 and 480.*Change the guide, save it and queue it again\.$/) });
    expect(shotGuideInputs(claimOf(guideSpec(), { plan: { ...plan, version: 2 } }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/^the set's plan does not pass its check: version/) });
  });

  it("is refused when the set or the plan revision is not the one the guide names", () => {
    expect(shotGuideInputs(claimOf(guideSpec(), { id: "00000000-0000-4000-8000-0000000000cc" }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/a different set from the one the guide names/) });
    expect(shotGuideInputs(claimOf(guideSpec(), { id: SET_ID.toUpperCase() }), HOST)).toMatchObject({ ok: true });
    expect(shotGuideInputs(claimOf(guideSpec(), { planRevision: 4 }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/written for revision 3 of the set's plan and the claim handed revision 4/) });
    expect(shotGuideInputs(claimOf(guideSpec(), { planRevision: "3" }), HOST)).toMatchObject({ ok: false });
  });

  it("is refused when an upload link is not https on this project's Storage, for every file and in order", () => {
    expect(shotGuideInputs(claimOf(guideSpec(), {}, { clip: { signedUrl: "http://p.supabase.co/x" } }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/the clip and the report/) });
    expect(shotGuideInputs(claimOf(guideSpec(), {}, { report: { signedUrl: "https://elsewhere.example/x" } }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/the clip and the report/) });
    const stills = claimOf().uploads.stills as Rec[];
    expect(shotGuideInputs(claimOf(guideSpec(), {}, { stills: stills.slice(1) }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/the three stills/) });
    expect(shotGuideInputs(claimOf(guideSpec(), {}, { stills: [...stills].reverse() }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/the three stills/) });
    expect(shotGuideInputs(claimOf(guideSpec(), {}, { stills: [stills[0], { ...stills[1], signedUrl: "https://elsewhere.example/x" }, stills[2]] }), HOST)).toMatchObject({ ok: false });
    expect(shotGuideInputs(claimOf(guideSpec(), {}, { stills: null }), HOST)).toMatchObject({ ok: false });
  });
});

describe("the shot guide command", () => {
  it("is Blender on the repo's own script, with paths the worker made and one fixed sample count", () => {
    expect(SHOT_GUIDE_SAMPLES).toBe(16);
    expect(shotGuideScriptPath()).toMatch(/workers\/blender\/shot_guide\.py$/);
    expect(existsSync(shotGuideScriptPath())).toBe(true);
    expect(shotGuideCommand({ blender: "/b/Blender", planFile: "/w/plan.json", guideFile: "/w/guide.json", outDir: "/w" })).toEqual([
      "/b/Blender", "--python-exit-code", "1", "-b", "--factory-startup", "-P", shotGuideScriptPath(), "--", "--plan", "/w/plan.json", "--guide", "/w/guide.json", "--out", "/w", "--samples", "16",
    ]);
    expect(shotGuideCommand({ blender: "/b/Blender", planFile: "/w/plan.json", guideFile: "/w/guide.json", outDir: "/w", cardsFile: "/w/cards.json" })).toEqual([
      "/b/Blender", "--python-exit-code", "1", "-b", "--factory-startup", "-P", shotGuideScriptPath(), "--", "--plan", "/w/plan.json", "--guide", "/w/guide.json", "--out", "/w", "--cards", "/w/cards.json", "--samples", "16",
    ]);
    // no device, no engine, no size and no audio is named; nothing but the paths varies
    const argv = shotGuideCommand({ blender: "/b/Blender", planFile: "/w/plan.json", guideFile: "/w/guide.json", outDir: "/w", cardsFile: "/w/cards.json" }).join(" ");
    expect(argv).not.toMatch(/METAL|CYCLES|--engine|--device|--pct|--size|-a\b|\.mp3|\.wav|--no-render/i);
    expect(() => shotGuideCommand({ blender: "Blender", planFile: "/w/plan.json", guideFile: "/w/guide.json", outDir: "/w" })).toThrow(/absolute blender path/);
    expect(() => shotGuideCommand({ blender: "/b/Blender", planFile: "plan.json", guideFile: "/w/guide.json", outDir: "/w" })).toThrow(/absolute planFile path/);
    expect(() => shotGuideCommand({ blender: "/b/Blender", planFile: "/w/plan.json", guideFile: "guide.json", outDir: "/w" })).toThrow(/absolute guideFile path/);
    expect(() => shotGuideCommand({ blender: "/b/Blender", planFile: "/w/plan.json", guideFile: "/w/guide.json" })).toThrow(/absolute outDir path/);
    expect(() => shotGuideCommand({ blender: "/b/Blender", planFile: "/w/plan.json", guideFile: "/w/guide.json", outDir: "/w", cardsFile: "cards.json" })).toThrow(/absolute cardsFile path/);
  });

  it("keeps the script's own sentence over Blender's last line", () => {
    expect(guideReason("Traceback\nThe guide was not rendered: people[0].pose must be one of standing, seated_cross_legged. Change the guide, save it and queue it again.\nBlender quit\n")).toBe(
      "The guide was not rendered: people[0].pose must be one of standing, seated_cross_legged. Change the guide, save it and queue it again.",
    );
    expect(guideReason("something broke\nError: Python: Traceback\n")).toBe("Error: Python: Traceback");
    expect(guideReason("")).toBe("");
  });
});

describe("a take card's frames, checked before Blender starts", () => {
  const person = { name: "him", frames_dir: "meditate/B1/fg", start: 40, count: 10 };

  it("are every frame the card will show, each a PNG with a matte, all one size", () => {
    const { folder } = studio();
    expect(checkTakeFrames(person, folder, 12)).toEqual({ ok: true, folder, width: 540, height: 960, frames: 10 });
    // a guide shorter than the take reads only what it shows
    expect(checkTakeFrames(person, folder, 3)).toMatchObject({ ok: true, frames: 3 });
    expect(checkTakeFrames(person, studio([], () => png(1, 1)).folder, 12)).toMatchObject({ ok: false, error: expect.stringMatching(/^him: take frame 40 is not in its folder \(f_0040\.png in meditate\/B1\/fg\)/) });
    expect(checkTakeFrames(person, studio([40, 41, 42]).folder, 12)).toMatchObject({ ok: false, error: expect.stringMatching(/take frame 43 is not in its folder/) });
  });

  it("refuse a frame that is not a PNG, has no matte, is too large or changes size", () => {
    const all = [40, 41, 42, 43, 44, 45, 46, 47, 48, 49];
    const with41 = (data: Buffer) => studio(all, (n) => (n === 41 ? data : png(540, 960))).folder;
    expect(checkTakeFrames(person, with41(Buffer.from("not a picture at all, just words")), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/take frame f_0041\.png is not a PNG picture/) });
    expect(checkTakeFrames(person, with41(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16])), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/is not a PNG picture/) });
    expect(checkTakeFrames(person, with41(png(540, 960, 2)), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/take frame f_0041\.png has no matte: a card's frames are RGBA/) });
    expect(checkTakeFrames(person, with41(png(540, 960, 4)), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/has no matte/) });
    expect(checkTakeFrames(person, with41(png(540, 960, 6, 4)), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/has no matte/) });
    expect(checkTakeFrames(person, with41(png(540, 960, 6, 16)), 12)).toMatchObject({ ok: true });
    expect(checkTakeFrames(person, with41(png(TAKE_SIDE_MAX + 1, 960)), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/is 8193 by 960; 8192 pixels is the most a side may be/) });
    expect(checkTakeFrames(person, with41(png(960, TAKE_SIDE_MAX)), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/is 960 by 8192 and the first one is 540 by 960/) });
    expect(checkTakeFrames(person, with41(png(1, 960)), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/is not a PNG picture/) });
    const unread = checkTakeFrames(person, studio().folder, 12, {
      head: () => {
        throw new Error("EACCES");
      },
    });
    expect(unread).toMatchObject({ ok: false, error: expect.stringMatching(/take frame f_0040\.png could not be read/) });
  });
});

describe("the report the script wrote", () => {
  const file = (text: string) => {
    const path = join(mkdtempSync(join(tmpdir(), "avt-guide-report-")), "report.json");
    writeFileSync(path, text);
    return path;
  };

  it("is read when it is of this guide's frames at this guide's size", () => {
    const spec = guideSpec();
    expect(readGuideReport(file(JSON.stringify(guideReport(spec))), spec)).toMatchObject({ frames: 12, width: 720, height: 1280, rendered: true });
    const large = guideSpec({ size: "1080x1920" });
    expect(readGuideReport(file(JSON.stringify(guideReport(large))), large)).toMatchObject({ width: 1080, height: 1920 });
  });

  it("is refused when it is of other frames, another size, not rendered, unreadable or far too large", () => {
    const spec = guideSpec();
    const not = /not of this guide's frames at this guide's size.*Update the worker on the Studio/;
    expect(() => readGuideReport(file(JSON.stringify(guideReport(spec, { frames: 11 }))), spec)).toThrow(not);
    expect(() => readGuideReport(file(JSON.stringify(guideReport(spec, { width: 1080 }))), spec)).toThrow(not);
    expect(() => readGuideReport(file(JSON.stringify(guideReport(spec, { height: 1920 }))), spec)).toThrow(not);
    expect(() => readGuideReport(file(JSON.stringify(guideReport(spec, { rendered: false }))), spec)).toThrow(not);
    expect(() => readGuideReport(file(JSON.stringify(guideReport(guideSpec({ size: "1080x1920" })))), spec)).toThrow(not);
    expect(() => readGuideReport(file("[]"), spec)).toThrow(not);
    expect(() => readGuideReport(file("{ not json"), spec)).toThrow(/a report that could not be read/);
    expect(() => readGuideReport(file("x"), spec, { stat: (() => ({ size: GUIDE_REPORT_MAX_BYTES + 1 })) as never })).toThrow(/far larger than a guide's report is/);
    expect(readGuideReport(file(JSON.stringify(guideReport(spec))), spec, { stat: (() => ({ size: GUIDE_REPORT_MAX_BYTES })) as never })).toBeTruthy();
  });
});

describe("a shot guide on the worker", () => {
  it("writes the plan and the guide, finds the take, runs Blender once, makes a silent clip and uploads five files", async () => {
    const { base, workDir, folder, said, sent, encodes } = setup();
    const seen: Seen = {};
    const spec = guideSpec();
    const body = await runShotGuide(claimOf(spec), { ...base, spawnImpl: blender({}, seen) as never, env: { PATH: "/usr/bin", AVT_WORKER_SECRET: "hush" } });

    // one command, from the allowlist, on files this job wrote
    const job = seen.argv![seen.argv!.indexOf("--out") + 1];
    expect(seen.argv).toEqual(shotGuideCommand({ blender: base.blender, planFile: join(job, "plan.json"), guideFile: join(job, "guide.json"), outDir: job, cardsFile: join(job, "cards.json") }));
    expect(seen.plan).toEqual(plan);
    expect(seen.guide).toEqual(spec);
    expect(seen.cards).toEqual({ him: folder });
    // Blender is not handed the worker's secret, and its temp files stay in the job's folder
    expect(seen.env!.AVT_WORKER_SECRET).toBeUndefined();
    expect(seen.env!.TMPDIR).toBe(join(job, "tmp"));
    expect(seen.env!.PATH).toBe("/opt/homebrew/bin:/usr/bin");

    // the clip is the worker's own silent review encode of the guide's frames at 24 a second
    expect(encodes).toHaveLength(1);
    expect(encodes[0]).toEqual(silentReviewArgv(base.ffmpeg, { kind: "png", dir: join(job, "frames"), pattern: "f_%04d.png", start: 1 }, join(job, "guide.mp4"), { fps: GUIDE_FPS }));
    expect(encodes[0]).toContain("-an");
    expect(GUIDE_FPS).toBe(24);

    // five files, each to its own signed place, each as what it is
    expect(sent.map((s) => [s.url, s.file.slice(job.length + 1), s.type])).toEqual([
      [up("guide.mp4"), "guide.mp4", "video/mp4"],
      [up("report.json"), "report.json", "application/json"],
      [up("still_first.png"), "still_first.png", "image/png"],
      [up("still_middle.png"), "still_middle.png", "image/png"],
      [up("still_last.png"), "still_last.png", "image/png"],
    ]);
    // what `complete` is told: the report as written, and each file's hash and size as uploaded
    expect(body).toEqual({
      guide: {
        report: guideReport(spec),
        files: {
          clip: { sha256: sha("not a real clip"), bytes: 15 },
          report: { sha256: sha(JSON.stringify(guideReport(spec))), bytes: JSON.stringify(guideReport(spec)).length },
          stills: STILLS.map((s) => ({ ...s, sha256: sha(png(720, 1280)), bytes: 33 })),
        },
      },
    });
    expect(workDir).toBeTruthy();

    // the lines a person reads while it runs, and what there is to know at the end
    expect(said[0]).toEqual({ event: "progress", detail: "rendering B1 push in: 12 frames at 720 by 1280, 2 camera keys, 2 stand-ins, 1 take card", progress: 0.02 });
    expect(said.filter((s) => s.event === "progress").map((s) => s.detail)).toEqual(expect.arrayContaining(["building the set", "frame 7 of 12", "making the guide's clip", "sending the clip, the report and the stills to AVT"]));
    const during = said.find((s) => s.detail === "frame 7 of 12")!;
    expect(during.progress).toBeCloseTo(0.02 + 0.8 * 0.6, 6);
    const lines = said.filter((s) => s.event === "guide").map((s) => s.detail);
    expect(lines).toEqual([
      "him: the card is seen from more than 20 degrees off its front on 4 of 12 frames (most 29.5 degrees). A card is one flat view of the take.",
      "him: the face is under 96 pixels wide on 4 of 12 frames (least 80). A mouth check on a redraw is not valid there.",
      "him: the take's last frame is held for 2 frames.",
    ]);
  });

  it("hands Blender no cards file when the guide has no take card, and reads no take", async () => {
    const { base, sent } = setup();
    const seen: Seen = {};
    const spec = guideSpec({ people: [{ name: "guard", kind: "stand_in", at: [2, 1, 0] }] });
    const exists = vi.fn(() => false);
    const body = await runShotGuide(claimOf(spec), { ...base, root: "", exists: exists as never, spawnImpl: blender({}, seen) as never });
    expect(seen.argv).not.toContain("--cards");
    expect(exists).not.toHaveBeenCalled();
    expect(sent).toHaveLength(5);
    expect((body.guide.report as Rec).people).toHaveLength(1);
  });

  it("makes the song review copy from the finished clip, after the uploads, and passes on what it answers", async () => {
    const { base, uploadFile } = setup();
    const order: string[] = [];
    const songCopy = vi.fn(async (args: Rec) => {
      order.push(`copy after ${uploadFile.mock.calls.length} uploads`);
      expect(existsSync(String(args.review))).toBe(true);
      return { path: "u/p/guides/g1/j1/guide_song.mp4", sha256: "a".repeat(64), bytes: 9 };
    });
    const body = await runShotGuide(claimOf(), { ...base, songCopy: songCopy as never, spawnImpl: blender() as never });
    expect(songCopy).toHaveBeenCalledExactlyOnceWith({ review: expect.stringMatching(/guide\.mp4$/), frames: 12, fps: 24 });
    expect(order).toEqual(["copy after 5 uploads"]);
    expect(body.songCopy).toEqual({ path: "u/p/guides/g1/j1/guide_song.mp4", sha256: "a".repeat(64), bytes: 9 });
    // a copy that was not made leaves the body without one, and the guide still finishes
    const none = await runShotGuide(claimOf(), { ...setup().base, songCopy: (async () => null) as never, spawnImpl: blender() as never });
    expect("songCopy" in none).toBe(false);
  });

  it("stops before Blender when something it needs is missing", async () => {
    const { base } = setup();
    const spawnImpl = vi.fn();
    const run = (claim: unknown, over: Rec = {}) => runShotGuide(claim as never, { ...base, spawnImpl: spawnImpl as never, ...over });
    await expect(run(claimOf(guideSpec({ frames: 500 })))).rejects.toThrow(/the guide does not pass its check: frames/);
    await expect(run(claimOf(guideSpec(), { planRevision: 9 }))).rejects.toThrow(/written for revision 3 of the set's plan and the claim handed revision 9/);
    await expect(run(claimOf(), { uploadFile: null })).rejects.toThrow(/no upload step for a guide's files/);
    await expect(run(claimOf(), { reviewArgv: null })).rejects.toThrow(/no step that makes a guide's clip/);
    await expect(run(claimOf(), { runCommand: null })).rejects.toThrow(/no step that makes a guide's clip/);
    await expect(run(claimOf(), { blender: "" })).rejects.toThrow(/does not know where Blender is/);
    await expect(run(claimOf(), { workDir: "" })).rejects.toThrow(/no folder to work in/);
    // the take: a folder that is not there, a frame that is missing, a frame with no matte
    await expect(run(claimOf(), { root: studio([]).root.replace(/[^/]+$/, "nowhere") })).rejects.toThrow(/him's take frames \(meditate\/B1\/fg\) is not under the Studio root.*the way a crane job names his card/);
    await expect(run(claimOf(), { root: studio([40, 41]).root })).rejects.toThrow(/him: take frame 42 is not in its folder/);
    await expect(run(claimOf(), { root: studio([40, 41, 42, 43, 44, 45, 46, 47, 48, 49], (n) => png(540, 960, n === 44 ? 2 : 6)).root })).rejects.toThrow(/take frame f_0044\.png has no matte/);
    expect(spawnImpl).not.toHaveBeenCalled();
  });

  it("fails with the script's own sentence when Blender stops", async () => {
    const { base } = setup();
    const stderr = "Traceback (most recent call last):\nThe guide was not rendered: a take frame is not a picture with a matte: f_0044.png is 540 by 960 at 24 bits a pixel, and a card needs RGBA\nBlender quit\n";
    await expect(runShotGuide(claimOf(), { ...base, spawnImpl: blender({ code: 1, stderr, result: null }) as never })).rejects.toThrow(/^The guide was not rendered: a take frame is not a picture with a matte/);
    await expect(runShotGuide(claimOf(), { ...setup().base, spawnImpl: blender({ code: 1, result: null }) as never })).rejects.toThrow(/the guide's render stopped \(exit 1\) and gave no reason/);
    // exit 0 with no result line is not a finished render
    await expect(runShotGuide(claimOf(), { ...setup().base, spawnImpl: blender({ result: null }) as never })).rejects.toThrow(/gave no reason/);
    await expect(runShotGuide(claimOf(), { ...setup().base, spawnImpl: blender({ result: JSON.stringify({ ok: false }) }) as never })).rejects.toThrow(/gave no reason/);
  });

  it("saves nothing when a file the render should have written is missing, short or outside its folder", async () => {
    const uploads = () => {
      const s = setup();
      return { ...s, run: (script: Script) => runShotGuide(claimOf(), { ...s.base, spawnImpl: blender(script) as never }) };
    };
    const a = uploads();
    await expect(a.run({ report: null })).rejects.toThrow(/finished and wrote no report\. Nothing was saved/);
    const b = uploads();
    await expect(b.run({ frames: 11 })).rejects.toThrow(/the render wrote 11 of the guide's 12 frames\. Nothing was saved/);
    const c = uploads();
    await expect(c.run({ noStill: "middle" })).rejects.toThrow(/finished and wrote no middle still/);
    const d = uploads();
    await expect(d.run({ report: guideReport(guideSpec(), { frames: 11 }) })).rejects.toThrow(/not of this guide's frames at this guide's size/);
    for (const s of [a, b, c, d]) expect(s.uploadFile).not.toHaveBeenCalled();
  });

  it("saves nothing when the clip cannot be made, is not written, would carry sound, or an upload is refused", async () => {
    const one = setup();
    const noClip = vi.fn(async () => {
      throw new Error("ffmpeg: not found");
    });
    await expect(runShotGuide(claimOf(), { ...one.base, runCommand: noClip as never, spawnImpl: blender() as never })).rejects.toThrow(/the guide's clip could not be made \(ffmpeg: not found\).*AVT_FFMPEG/);
    const two = setup();
    await expect(runShotGuide(claimOf(), { ...two.base, runCommand: (async () => ({ stdout: "", stderr: "" })) as never, spawnImpl: blender() as never })).rejects.toThrow(/the guide's clip was not written/);
    const three = setup();
    const loud = (...args: Parameters<typeof silentReviewArgv>) => silentReviewArgv(...args).filter((a: string) => a !== "-an");
    await expect(runShotGuide(claimOf(), { ...three.base, reviewArgv: loud as never, spawnImpl: blender() as never })).rejects.toThrow(/the guide's clip must be silent: the song goes on its review copy/);
    expect(three.runCommand).not.toHaveBeenCalled();
    for (const s of [one, two, three]) expect(s.uploadFile).not.toHaveBeenCalled();
    const four = setup();
    const refused = vi.fn(async () => {
      throw new Error("upload failed 403");
    });
    await expect(runShotGuide(claimOf(), { ...four.base, uploadFile: refused as never, spawnImpl: blender() as never })).rejects.toThrow(/the guide's clip could not be sent to AVT \(upload failed 403\)/);
  });

  it("stops a render that does not finish in its time", async () => {
    const { base } = setup();
    const seen: Seen = {};
    await expect(runShotGuide(claimOf(), { ...base, timeoutMs: 20, spawnImpl: blender({ hang: true }, seen) as never })).rejects.toThrow(/did not finish rendering in 0 minutes and was stopped.*give it fewer frames/);
    expect(seen.killed).toBe(true);
  });
});

describe("the worker and AVT name a shot guide the same way", () => {
  it("has one method id and one capability in both places", () => {
    expect(SHOT_GUIDE_METHOD).toBe("shot-guide");
    expect(SHOT_GUIDE_METHOD).toBe(edge.SHOT_GUIDE_METHOD);
    expect(SHOT_GUIDE_CAN).toBe(edge.SHOT_GUIDE_CAN);
    expect(WORKER_CAN).toContain(SHOT_GUIDE_CAN);
    expect(GUIDE_REPORT_MAX_BYTES).toBe(edge.GUIDE_REPORT_FILE_MAX_BYTES);
  });

  it("a report the worker's runner takes from a faked render is one the edge function accepts", async () => {
    const { base } = setup();
    const spec = guideSpec();
    const body = await runShotGuide(claimOf(spec), { ...base, spawnImpl: blender() as never });
    const accepted = edge.acceptShotGuide(body.guide, spec);
    expect(accepted.ok).toBe(true);
  });
});

describe("the worker loop", () => {
  const apiOf = (calls: Rec[], claim: unknown = claimOf()) =>
    vi.fn(async (b: Rec) => {
      calls.push(b);
      if (b.action === "claim") return claim;
      if (b.action === "complete") return { ok: true, status: "complete", words: "The guide rendered 12 frames. 3 things to know; none of them changed the move.", songCopyNote: "The song copy was filed." };
      return { ok: true };
    });

  it("finishes a shot guide, uploads each file as what it is and clears its folder", async () => {
    const calls: Rec[] = [];
    const body = { guide: { report: guideReport(), files: {} } };
    let workDir = "";
    const shotGuide = vi.fn(async (_claim: unknown, opts: { workDir: string; blender: string; root: string; uploadFile: (url: string, file: string, type: string) => Promise<unknown>; reviewArgv: unknown; runCommand: unknown; songCopy: unknown }) => {
      workDir = opts.workDir;
      expect(existsSync(workDir)).toBe(true);
      expect(opts.blender).toBe("/b");
      expect(opts.root).toBe("/root");
      expect(opts.reviewArgv).toBe(silentReviewArgv);
      expect(typeof opts.runCommand).toBe("function");
      expect(typeof opts.songCopy).toBe("function");
      await opts.uploadFile(up("guide.mp4"), "/w/guide.mp4", "video/mp4");
      return body;
    });
    const uploadFile = vi.fn(async () => ({ sha256: sha("x"), bytes: 1 }));
    const result = await pollOnce({ api: apiOf(calls) as never, workerId: "w", root: "/root", blender: "/b", shotGuide: shotGuide as never, uploadFile: uploadFile as never });
    expect(result).toEqual({ id: "j1", ok: true });
    expect(calls[0]).toMatchObject({ action: "claim", can: expect.arrayContaining([SHOT_GUIDE_CAN]) });
    expect(uploadFile).toHaveBeenCalledExactlyOnceWith(up("guide.mp4"), "/w/guide.mp4", undefined, undefined, "video/mp4");
    expect(calls.find((c) => c.action === "complete")).toMatchObject({ renderId: "j1", workerId: "w", guide: body.guide });
    // AVT's own words about the guide are the last line on the job
    const lines = calls.filter((c) => c.action === "progress").map((c) => String(c.line));
    expect(lines[lines.length - 1]).toBe("done shot guide B1 push in: The guide rendered 12 frames. 3 things to know; none of them changed the move.");
    expect(calls.some((c) => c.action === "fail")).toBe(false);
    expect(existsSync(workDir)).toBe(false);
  });

  it("fails the job with the reason, and still clears its folder", async () => {
    const calls: Rec[] = [];
    let workDir = "";
    const shotGuide = vi.fn(async (_claim: unknown, opts: { workDir: string }) => {
      workDir = opts.workDir;
      throw new Error("him: take frame 42 is not in its folder (f_0042.png in meditate/B1/fg). Change the guide, save it and queue it again.");
    });
    const result = await pollOnce({ api: apiOf(calls) as never, workerId: "w", root: "/root", blender: "/b", shotGuide: shotGuide as never, uploadFile: vi.fn() as never });
    expect(result).toEqual({ id: "j1", ok: false });
    expect(calls.find((c) => c.action === "fail")).toMatchObject({ error: expect.stringMatching(/^Failed\. him: take frame 42 is not in its folder/) });
    expect(calls.some((c) => c.action === "complete")).toBe(false);
    expect(existsSync(workDir)).toBe(false);
  });
});
