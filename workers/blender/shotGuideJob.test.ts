import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { SHOT_GUIDE_SAMPLES, readTakeProbe, shotGuideCommand, shotGuideScriptPath, takeDecodeCommand, takeProbeCommand } from "./allowlist.mjs";
import { GUIDE_FPS } from "./shotGuide.mjs";
import { GUIDE_REPORT_MAX_BYTES, SHOT_GUIDE_CAN, SHOT_GUIDE_LEAVE_OUT_CAN, SHOT_GUIDE_METHOD, SHOT_GUIDE_PROPS_CAN, TAKE_PATTERN, TAKE_SIDE_MAX, checkTakeFrames, decodeTakeCard, guideReason, readGuideReport, runShotGuide, shotGuideInputs, takeCardInputs } from "./shotGuideJob.mjs";
import { WORKER_CAN, pollOnce, silentReviewArgv } from "./worker.mjs";
import { MATTE_ID, MATTE_SHA, SET_ID, TAKE_ID, TAKE_SHA, guideLeftOut, guideReport, guideSpec, leavingOut } from "./__fixtures__/shotGuideReport.mjs";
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

/** A read link as the claim signs one. The token is the part that must never be written anywhere. */
const TOKEN = "sekret-token-9f3";
const signed = (path: string) => `https://${HOST}/storage/v1/object/sign/project-references/${path}?token=${TOKEN}`;
const handedFile = (role: string, assetId: string, sha256: string, name: string) => ({ role, assetId, bucket: "project-references", path: `u/p/${name}`, sha256, bytes: 4000, name, signedUrl: signed(`u/p/${name}`) });
/** What a claim hands for each take card of `spec`: its take and its matte, each signed. */
const takesOf = (spec: Rec) =>
  ((spec.people ?? []) as Rec[])
    .filter((person) => person.kind === "take_card")
    .map((person) => ({ card: person.name, take: handedFile("take", person.take_asset_id as string, TAKE_SHA, "take.mp4"), matte: handedFile("matte", person.matte_asset_id as string, MATTE_SHA, "take_matte.mp4") }));

const claimOf = (spec: Rec = guideSpec(), over: Rec = {}, uploads: Rec = {}, takes: unknown = takesOf(spec)) => ({
  render: { id: "j1", settings: { method_id: SHOT_GUIDE_METHOD } },
  guide: { id: "g1", name: "B1 push in", spec, specRevision: 2, shotId: spec.shot_id },
  set: { id: SET_ID, name: "Meditate terrace", plan, planRevision: 3, ...over },
  takes,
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

/** A folder of decoded take frames: 40 to 49, RGBA, 540 by 960. */
function decoded(frames: number[] = [40, 41, 42, 43, 44, 45, 46, 47, 48, 49], make: (n: number) => Buffer = () => png(540, 960)) {
  const folder = mkdtempSync(join(tmpdir(), "avt-guide-takes-"));
  for (const n of frames) writeFileSync(join(folder, TAKE_PATTERN(n)), make(n));
  return folder;
}

/** What ffprobe prints for a video of `frames` pictures, as takeProbeCommand asks for it. */
const probed = (frames: number, width = 540, height = 960, rotation?: number, rate: string | null = "24/1") =>
  JSON.stringify({ programs: [], streams: [{ codec_type: "video", width, height, ...(rate === null ? {} : { avg_frame_rate: rate }), nb_read_packets: String(frames), ...(rotation === undefined ? {} : { side_data_list: [{ rotation }] }) }] });

type Media = { take?: string | null; matte?: string | null; decode?: (outDir: string, first: number, count: number) => void; fetchFails?: string };

/**
 * The three things outside the worker, faked: the fetch of a signed file (it writes nothing and names a file in
 * the cache), ffprobe (it prints what `media` says each file is) and ffmpeg (a take decode writes one RGBA PNG
 * head per frame it was asked for; the clip's encode writes a stand-in clip). Each command is kept as it was run.
 */
function setup(media: Media = {}) {
  const workDir = mkdtempSync(join(tmpdir(), "avt-guide-job-"));
  const cache = mkdtempSync(join(tmpdir(), "avt-guide-cache-"));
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
  const fetched: { role: string; assetId: string; signedUrl: string; dir: string; storageHost: string }[] = [];
  const fetchOne = vi.fn(async (input: Rec, opts: { dir: string; storageHost: string }) => {
    fetched.push({ role: String(input.role), assetId: String(input.assetId), signedUrl: String(input.signedUrl), ...opts });
    if (media.fetchFails) throw new Error(media.fetchFails);
    return { path: join(cache, `${String(input.sha256)}.mp4`), sha256: String(input.sha256), verified: true, cached: false };
  });
  const probes: string[][] = [];
  const decodes: string[][] = [];
  const encodes: string[][] = [];
  const runCommand = vi.fn(async (argv: string[]) => {
    if (argv.includes("-count_packets")) {
      probes.push(argv);
      const isTake = argv[argv.length - 1].includes(TAKE_SHA);
      const out = isTake ? media.take : media.matte;
      if (out === null) throw new Error("ffprobe: Invalid data found when processing input");
      return { stdout: out ?? probed(400), stderr: "" };
    }
    if (argv.includes("-filter_complex")) {
      decodes.push(argv);
      const outDir = argv[argv.length - 1].replace(/\/f_%04d\.png$/, "");
      const first = Number(argv[argv.indexOf("-start_number") + 1]);
      const count = Number(argv[argv.indexOf("-frames:v") + 1]);
      if (media.decode) media.decode(outDir, first, count);
      else for (let n = first; n < first + count; n++) writeFileSync(join(outDir, TAKE_PATTERN(n)), png(540, 960));
      return { stdout: "", stderr: "" };
    }
    encodes.push(argv);
    writeFileSync(argv[argv.length - 1], "not a real clip");
    return { stdout: "", stderr: "" };
  });
  const base = { workDir, dir: cache, fetchOne, say, uploadFile, runCommand, reviewArgv: silentReviewArgv, storageHost: HOST, blender: "/Applications/Blender 5.3.app/Contents/MacOS/Blender", ffmpeg: "/opt/homebrew/bin/ffmpeg", ffprobe: "/opt/homebrew/bin/ffprobe", progressEveryMs: 0 };
  return { workDir, cache, said, sent, fetched, fetchOne, probes, decodes, encodes, uploadFile, runCommand, base };
}

/** What `complete` is told of the two files a card was decoded from: ids, hashes and counts, and no link or path. */
const sourceOf = (over: Rec = {}) => ({ name: "him", take: { asset_id: TAKE_ID, sha256: TAKE_SHA, verified: true }, matte: { asset_id: MATTE_ID, sha256: MATTE_SHA, verified: true }, frames: 400, fps: 24, width: 540, height: 960, matte_width: 540, matte_height: 960, ...over });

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

  it("is the take and the matte of every take card, each the asset the guide names and each signed from this project's Storage", () => {
    const spec = guideSpec();
    const ok = shotGuideInputs(claimOf(spec), HOST);
    expect(ok.takes).toHaveLength(1);
    expect(ok.takes[0]).toMatchObject({ person: { name: "him" }, take: { role: "take", assetId: TAKE_ID, sha256: TAKE_SHA }, matte: { role: "matte", assetId: MATTE_ID, sha256: MATTE_SHA } });
    // an id in another case is the same asset
    const [one] = takesOf(spec);
    expect(takeCardInputs({ takes: [{ ...one, take: { ...one.take, assetId: TAKE_ID.toUpperCase() } }] }, spec, HOST)).toMatchObject({ ok: true });
    const not = /^the claim did not hand him's take and its matte, each the asset the guide names and each signed from this project's Storage\. Queue the guide again\.$/;
    const refused = (takes: unknown) => expect(shotGuideInputs(claimOf(spec, {}, {}, takes), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(not) });
    refused(null);
    refused([]);
    refused("takes");
    refused([{ ...one, card: "someone else" }]);
    refused([{ ...one, matte: undefined }]);
    refused([{ ...one, take: undefined }]);
    // a file that is not the asset the guide names, whichever of the two
    refused([{ ...one, take: { ...one.take, assetId: MATTE_ID } }]);
    refused([{ ...one, matte: { ...one.matte, assetId: "00000000-0000-4000-8000-0000000000ff" } }]);
    // a link that is not https, not this project's Storage, or not a signed read
    refused([{ ...one, take: { ...one.take, signedUrl: "https://elsewhere.example/storage/v1/object/sign/x?token=1" } }]);
    refused([{ ...one, matte: { ...one.matte, signedUrl: `http://${HOST}/storage/v1/object/sign/x?token=1` } }]);
    refused([{ ...one, matte: { ...one.matte, signedUrl: `https://${HOST}/storage/v1/object/public/x` } }]);
    refused([{ ...one, take: { ...one.take, signedUrl: undefined } }]);
    // a guide with no take card needs none
    expect(shotGuideInputs(claimOf(guideSpec({ people: [] }), {}, {}, undefined), HOST)).toMatchObject({ ok: true, takes: [] });
  });

  it("is refused when the set or the plan revision is not the one the guide names", () => {
    expect(shotGuideInputs(claimOf(guideSpec(), { id: "00000000-0000-4000-8000-0000000000cc" }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/a different set from the one the guide names/) });
    expect(shotGuideInputs(claimOf(guideSpec(), { id: SET_ID.toUpperCase() }), HOST)).toMatchObject({ ok: true });
    expect(shotGuideInputs(claimOf(guideSpec(), { planRevision: 4 }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/written for revision 3 of the set's plan and the claim handed revision 4/) });
    expect(shotGuideInputs(claimOf(guideSpec(), { planRevision: "3" }), HOST)).toMatchObject({ ok: false });
  });

  it("is refused when the guide leaves out an object the set's plan does not have, and the name is listed", () => {
    // the Meditate plan has a top-level cushion and a top-level rack_L
    expect(shotGuideInputs(claimOf(leavingOut(["cushion"])), HOST)).toMatchObject({ ok: true, guide: { set: { leave_out: ["cushion"] } } });
    expect(shotGuideInputs(claimOf(leavingOut(["rack_L", "cushion"])), HOST)).toMatchObject({ ok: true });
    expect(shotGuideInputs(claimOf(leavingOut([])), HOST)).toMatchObject({ ok: true });
    expect(shotGuideInputs(claimOf(leavingOut(["cushion", "cushon"])), HOST)).toEqual({
      ok: false,
      error: 'the guide leaves out "cushon", and the set\'s plan has no top-level object of that name. set.leave_out names top-level objects of the plan, each by its name. Read the plan as it is now, correct the list, save the guide and queue it again.',
    });
    expect(shotGuideInputs(claimOf(leavingOut(["Cushion", "throne"])), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/^the guide leaves out "Cushion", "throne", and the set's plan has no top-level object of those names\./) });
    // a part of the cushion is not a top-level object
    const inner = (plan.objects as Rec[]).find((node) => node.name === "cushion")!.children as Rec[];
    expect(inner[0].name).toBe("cushion_body");
    // and the words say which top-level object to name instead
    expect(shotGuideInputs(claimOf(leavingOut([inner[0].name])), HOST)).toEqual({
      ok: false,
      error: 'the guide leaves out "cushion_body", and the set\'s plan has no top-level object of that name. "cushion_body" is inside "cushion": name that. set.leave_out names top-level objects of the plan, each by its name. Read the plan as it is now, correct the list, save the guide and queue it again.',
    });
    // a name no plan object could have is refused as the guide, before the plan is asked
    expect(shotGuideInputs(claimOf(leavingOut(["cushion\n"])), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/^the guide does not pass its check: set\.leave_out\[0\] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores/) });
    // every object named: nothing would be left to draw
    const every = (plan.objects as Rec[]).map((node) => node.name as string);
    expect(every.length).toBeGreaterThan(20);
    const small = { ...plan, objects: (plan.objects as Rec[]).slice(0, 3) };
    expect(shotGuideInputs(claimOf(leavingOut(every.slice(0, 3)), { plan: small }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/^the guide leaves out every object of the set's plan: there would be no set to draw\./) });
    // a list the guide's own check refuses is refused as the guide, before the plan is asked
    expect(shotGuideInputs(claimOf(leavingOut(["cushion", "cushion"])), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/^the guide does not pass its check: set\.leave_out\[1\] is "cushion", and the list already names it/) });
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

describe("the two commands a take card runs", () => {
  it("count a video's frames with ffprobe, without decoding it", () => {
    expect(takeProbeCommand({ ffprobe: "/opt/homebrew/bin/ffprobe", file: "/cache/take.mp4" })).toEqual([
      "/opt/homebrew/bin/ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=codec_type,width,height,avg_frame_rate,nb_read_packets:stream_side_data=rotation", "-of", "json", "/cache/take.mp4",
    ]);
    expect(() => takeProbeCommand({ ffprobe: "", file: "/cache/take.mp4" })).toThrow(/needs ffprobe/);
    expect(() => takeProbeCommand({ ffprobe: "ffprobe", file: "take.mp4" })).toThrow(/absolute file path/);
    expect(() => takeProbeCommand({ ffprobe: "ffprobe", file: "/cache/a\0b" })).toThrow(/absolute file path/);
    expect(readTakeProbe(probed(400, 2160, 3840))).toEqual({ frames: 400, width: 2160, height: 3840, fps: 24 });
    // a phone's take stored on its side: the size is the one a player shows
    expect(readTakeProbe(probed(400, 3840, 2160, -90))).toEqual({ frames: 400, width: 2160, height: 3840, fps: 24 });
    expect(readTakeProbe(probed(400, 3840, 2160, 90))).toEqual({ frames: 400, width: 2160, height: 3840, fps: 24 });
    expect(readTakeProbe(probed(400, 3840, 2160, 180))).toEqual({ frames: 400, width: 3840, height: 2160, fps: 24 });
    // the file's own frame rate, read and never held to: a rate that does not read is null, and the video still counts
    for (const [rate, fps] of [["30/1", 30], ["30000/1001", 29.97], ["24000/1001", 23.976], ["25/1", 25], ["60/1", 60], ["0/0", null], ["24", null], ["-24/1", null], ["24/0", null], ["1/2", null], ["5000/1", null], [null, null]] as [string | null, number | null][]) {
      expect([rate, readTakeProbe(probed(400, 540, 960, undefined, rate))]).toEqual([rate, { frames: 400, width: 540, height: 960, fps }]);
    }
    for (const bad of ["", "not json", "{}", JSON.stringify({ streams: [] }), JSON.stringify({ streams: [{ codec_type: "audio", width: 2, height: 2, nb_read_packets: "9" }] }), probed(0), probed(1.5 as number), probed(10, 1, 960), probed(10, 540, 70000)]) expect([bad, readTakeProbe(bad)]).toEqual([bad, null]);
  });

  it("decode only the frames the card shows with ffmpeg, the take at its own size and the matte as its alpha, paired by frame number", () => {
    const argv = takeDecodeCommand({ ffmpeg: "/opt/homebrew/bin/ffmpeg", takeFile: "/cache/take.mp4", matteFile: "/cache/matte.mp4", outDir: "/job/takes/01", first: 40, count: 10, width: 2160, height: 3840 });
    expect(argv).toEqual([
      "/opt/homebrew/bin/ffmpeg", "-hide_banner", "-nostdin", "-v", "error", "-y",
      "-i", "/cache/take.mp4",
      "-i", "/cache/matte.mp4",
      "-filter_complex",
      "sws_flags=accurate_rnd+full_chroma_int+bicubic;[0:v:0]select='between(n,39,48)',settb=1/1000,setpts=N*40,format=rgba[take];[1:v:0]select='between(n,39,48)',settb=1/1000,setpts=N*40,scale=2160:3840:in_range=auto:out_range=full,format=gray[matte];[take][matte]alphamerge=shortest=1[card]",
      "-map", "[card]", "-an", "-sn", "-dn", "-fps_mode", "passthrough", "-frames:v", "10", "-start_number", "40", "-pix_fmt", "rgba", "/job/takes/01/f_%04d.png",
    ]);
    // the take is never resized, and nothing reads the clock: no -r, no -ss, no -t, no fps filter
    expect(argv.join(" ")).not.toMatch(/ -r | -ss | -t |fps=|\[0:v:0\][^;]*scale/);
    const ok = { ffmpeg: "ffmpeg", takeFile: "/c/t.mp4", matteFile: "/c/m.mp4", outDir: "/j/takes/01", first: 1, count: 1, width: 2, height: 2 };
    expect(() => takeDecodeCommand(ok)).not.toThrow();
    expect(() => takeDecodeCommand({ ...ok, width: TAKE_SIDE_MAX, height: TAKE_SIDE_MAX, first: 99_999, count: 1 })).not.toThrow();
    expect(() => takeDecodeCommand({ ...ok, count: 480 })).not.toThrow();
    expect(() => takeDecodeCommand({ ...ok, ffmpeg: "" })).toThrow(/needs ffmpeg/);
    expect(() => takeDecodeCommand({ ...ok, takeFile: "t.mp4" })).toThrow(/absolute take file path/);
    expect(() => takeDecodeCommand({ ...ok, matteFile: "m.mp4" })).toThrow(/absolute matte file path/);
    expect(() => takeDecodeCommand({ ...ok, outDir: "takes/01" })).toThrow(/absolute output folder path/);
    expect(() => takeDecodeCommand({ ...ok, outDir: "/j/ta%04dkes" })).toThrow(/has a % in its path/);
    for (const bad of [{ first: 0 }, { first: 1.5 }, { first: 100_000 }, { count: 0 }, { count: 481 }, { first: 99_999, count: 2 }]) expect(() => takeDecodeCommand({ ...ok, ...bad })).toThrow(/a first frame and a count of frames inside a take/);
    for (const bad of [{ width: 1 }, { height: 1 }, { width: TAKE_SIDE_MAX + 1 }, { height: TAKE_SIDE_MAX + 1 }, { width: 540.5 }]) expect(() => takeDecodeCommand({ ...ok, ...bad })).toThrow(/each side from 2 to 3840/);
    // his takes are 2160 by 3840, and that is the most a side may be
    expect(TAKE_SIDE_MAX).toBe(3840);
  });
});

describe("a take card's two videos, fetched from AVT and decoded", () => {
  const person = guideSpec().people[0] as Rec;
  const entry = () => ({ person, take: takesOf(guideSpec())[0].take, matte: takesOf(guideSpec())[0].matte });
  const run = (media: Media, over: Rec = {}) => {
    const s = setup(media);
    const folder = join(s.workDir, "takes", "01");
    return { ...s, folder, done: decodeTakeCard(entry(), { frames: 12, folder, ffmpeg: s.base.ffmpeg, ffprobe: s.base.ffprobe, dir: s.cache, storageHost: HOST, fetchOne: s.fetchOne as never, runCommand: s.runCommand as never, ...over }) };
  };

  it("fetches both the way every job fetches a take, counts both, and decodes the frames the card shows", async () => {
    const s = run({ take: probed(400, 2160, 3840), matte: probed(400, 1080, 1920), decode: (outDir, first, count) => {
      for (let n = first; n < first + count; n++) writeFileSync(join(outDir, TAKE_PATTERN(n)), png(2160, 3840));
    } });
    const made = await s.done;
    expect(s.fetched.map((f) => [f.role, f.assetId, f.dir, f.storageHost])).toEqual([["take", TAKE_ID, s.cache, HOST], ["matte", MATTE_ID, s.cache, HOST]]);
    expect(s.probes).toEqual([
      takeProbeCommand({ ffprobe: s.base.ffprobe, file: join(s.cache, `${TAKE_SHA}.mp4`) }),
      takeProbeCommand({ ffprobe: s.base.ffprobe, file: join(s.cache, `${MATTE_SHA}.mp4`) }),
    ]);
    // ten frames from take frame 40, at the take's own size: the matte is the one brought to it
    expect(s.decodes).toEqual([takeDecodeCommand({ ffmpeg: s.base.ffmpeg, takeFile: join(s.cache, `${TAKE_SHA}.mp4`), matteFile: join(s.cache, `${MATTE_SHA}.mp4`), outDir: s.folder, first: 40, count: 10, width: 2160, height: 3840 })]);
    expect(made).toEqual({ folder: s.folder, source: sourceOf({ width: 2160, height: 3840, matte_width: 1080, matte_height: 1920 }) });
    // what is told of the two files holds no link, no token and no path
    expect(JSON.stringify(made.source)).not.toMatch(/https?:|token|sekret|\/storage\/|u\/p\/|\.mp4/);
  });

  it("stops with the two numbers when the take and its matte do not have the same count of frames", async () => {
    const s = run({ take: probed(400), matte: probed(399) });
    await expect(s.done).rejects.toThrow(/^him: the take has 400 frames and its matte has 399\. A matte is paired to its take frame by frame, so the two must be the same cut: make the matte from this very take file, add it to the project and name it in the guide\. Change the guide, save it and queue it again\.$/);
    expect(s.decodes).toEqual([]);
    const longer = run({ take: probed(400), matte: probed(480) });
    await expect(longer.done).rejects.toThrow(/the take has 400 frames and its matte has 480/);
    expect(longer.decodes).toEqual([]);
  });

  it("stops when the take is shorter than the frames the guide shows, is too large, or is not a video", async () => {
    // the card shows take frames 40 to 49
    await expect(run({ take: probed(48), matte: probed(48) }).done).rejects.toThrow(/^him: the guide shows take frames 40 to 49, and the take has 48 frames\./);
    const just = run({ take: probed(49), matte: probed(49) });
    await expect(just.done).resolves.toMatchObject({ source: { frames: 49 } });
    const large = run({ take: probed(400, 4320, 7680), matte: probed(400, 4320, 7680) });
    await expect(large.done).rejects.toThrow(/^him: the take is 4320 by 7680; 3840 pixels is the most a side may be\./);
    expect(large.decodes).toEqual([]);
    await expect(run({ take: null }).done).rejects.toThrow(/^him: the take asset is not a video whose frames could be counted\. A take card's take and its matte are each a video asset of the project\./);
    await expect(run({ matte: "{}" }).done).rejects.toThrow(/^him: the matte asset is not a video whose frames could be counted/);
    await expect(run({ matte: JSON.stringify({ streams: [{ codec_type: "audio", nb_read_packets: "400" }] }) }).done).rejects.toThrow(/the matte asset is not a video/);
  });

  it("says why a file could not be fetched or decoded, and never the link", async () => {
    const s = run({ fetchFails: `the take file answered 403 from ${signed("u/p/take.mp4")}` });
    const why = await s.done.catch((e: Error) => e.message);
    expect(why).toBe("him: the take file answered 403 from [link]");
    expect(why).not.toMatch(/sekret|token|https/);
    const boom = vi.fn(async (argv: string[]) => {
      if (argv.includes("-count_packets")) return { stdout: probed(400), stderr: "" };
      throw new Error(`ffmpeg exit 1: ${signed("u/p/take.mp4")}: Invalid data`);
    });
    const d = run({}, { runCommand: boom });
    const said = await d.done.catch((e: Error) => e.message);
    expect(said).toBe("him: the take's frames could not be decoded (ffmpeg exit 1: [link] Invalid data). Check AVT_FFMPEG on the Studio worker, then queue the guide again.");
    // a frame with no matte is caught before Blender starts
    await expect(run({ decode: (outDir, first, count) => {
      for (let n = first; n < first + count; n++) writeFileSync(join(outDir, TAKE_PATTERN(n)), png(540, 960, n === 44 ? 2 : 6));
    } }).done).rejects.toThrow(/take frame f_0044\.png has no matte/);
  });
});

describe("a take whose file counts frames that never play (an edit list), and a take at another frame rate", () => {
  const person = guideSpec().people[0] as Rec;
  const entry = () => ({ person, take: takesOf(guideSpec())[0].take, matte: takesOf(guideSpec())[0].matte });
  const run = (media: Media) => {
    const s = setup(media);
    const folder = join(s.workDir, "takes", "01");
    return { ...s, folder, done: decodeTakeCard(entry(), { frames: 12, folder, ffmpeg: s.base.ffmpeg, ffprobe: s.base.ffprobe, dir: s.cache, storageHost: HOST, fetchOne: s.fetchOne as never, runCommand: s.runCommand as never }) };
  };
  const writes = (many: number) => (outDir: string, first: number) => {
    for (let n = first; n < first + many; n++) writeFileSync(join(outDir, TAKE_PATTERN(n)), png(540, 960));
  };

  it("stops with the numbers when fewer take frames decode than the card shows", async () => {
    // the card shows take frames 40 to 49; both files count 400, and the take plays only to frame 46
    const why = await run({ take: probed(400), matte: probed(400), decode: writes(7) }).done.catch((e: Error) => e.message);
    expect(why).toBe("him: the card shows take frames 40 to 49 (10 frames) and only 7 of them decoded, to take frame 46. The take's file counts 400 frames and its matte 400, but fewer play: a file cut with an edit list counts frames it never shows. Export the take again as a plain file with every frame shown, make its matte from that file, add both to the project and name them in the guide. Change the guide, save it and queue it again.");
    await expect(run({ decode: writes(9) }).done).rejects.toThrow(/only 9 of them decoded, to take frame 48\./);
    await expect(run({ decode: writes(1) }).done).rejects.toThrow(/only 1 of them decoded, to take frame 40\./);
    await expect(run({ decode: writes(0) }).done).rejects.toThrow(/\(10 frames\) and only 0 of them decoded\. The take's file counts/);
    // a frame missing in the middle counts as the end: what follows it cannot be trusted to be its own frame
    await expect(run({ decode: (outDir, first, count) => {
      for (let n = first; n < first + count; n++) if (n !== 44) writeFileSync(join(outDir, TAKE_PATTERN(n)), png(540, 960));
    } }).done).rejects.toThrow(/only 4 of them decoded, to take frame 43\./);
    await expect(run({ decode: writes(10) }).done).resolves.toMatchObject({ source: { frames: 400 } });
  });

  it("carries the take's own frame rate to `complete`, whatever it is, and stops nothing for it", async () => {
    for (const [rate, fps] of [["30/1", 30], ["24000/1001", 23.976], ["24/1", 24], ["0/0", null]] as [string, number | null][]) {
      const made = await run({ take: probed(400, 540, 960, undefined, rate), matte: probed(400, 540, 960, undefined, "30/1"), decode: writes(10) }).done;
      expect([rate, made.source]).toEqual([rate, sourceOf({ fps })]);
    }
  });
});

describe("a take card's frames, checked after the decode and before Blender starts", () => {
  const person = { name: "him", take_asset_id: TAKE_ID, matte_asset_id: MATTE_ID, start_frame: 40, count: 10 };

  it("are every frame the card will show, each a PNG with a matte, all one size", () => {
    const folder = decoded();
    expect(checkTakeFrames(person, folder, 12)).toEqual({ ok: true, folder, width: 540, height: 960, frames: 10 });
    // a guide shorter than the take reads only what it shows
    expect(checkTakeFrames(person, folder, 3)).toMatchObject({ ok: true, frames: 3 });
    expect(checkTakeFrames(person, decoded([]), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/^him: take frame 40 was not decoded from the take \(f_0040\.png\)\. The guide shows take frames 40 and on; check the take has them\./) });
    expect(checkTakeFrames(person, decoded([40, 41, 42]), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/take frame 43 was not decoded from the take/) });
  });

  it("refuse a frame that is not a PNG, has no matte, is too large or changes size", () => {
    const all = [40, 41, 42, 43, 44, 45, 46, 47, 48, 49];
    const with41 = (data: Buffer) => decoded(all, (n) => (n === 41 ? data : png(540, 960)));
    expect(checkTakeFrames(person, with41(Buffer.from("not a picture at all, just words")), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/take frame f_0041\.png is not a PNG picture/) });
    expect(checkTakeFrames(person, with41(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16])), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/is not a PNG picture/) });
    expect(checkTakeFrames(person, with41(png(540, 960, 2)), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/take frame f_0041\.png has no matte: a card's frames are RGBA/) });
    expect(checkTakeFrames(person, with41(png(540, 960, 4)), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/has no matte/) });
    expect(checkTakeFrames(person, with41(png(540, 960, 6, 4)), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/has no matte/) });
    expect(checkTakeFrames(person, with41(png(540, 960, 6, 16)), 12)).toMatchObject({ ok: true });
    expect(checkTakeFrames(person, with41(png(TAKE_SIDE_MAX + 1, 960)), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/is 3841 by 960; 3840 pixels is the most a side may be/) });
    expect(checkTakeFrames(person, with41(png(960, TAKE_SIDE_MAX)), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/is 960 by 3840 and the first one is 540 by 960/) });
    expect(checkTakeFrames(person, with41(png(1, 960)), 12)).toMatchObject({ ok: false, error: expect.stringMatching(/is not a PNG picture/) });
    const unread = checkTakeFrames(person, decoded(), 12, {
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
  it("writes the plan and the guide, fetches and decodes the take, runs Blender once, makes a silent clip and uploads five files", async () => {
    const { base, workDir, cache, said, sent, encodes, fetched, probes, decodes } = setup();
    const seen: Seen = {};
    const spec = guideSpec();
    const body = await runShotGuide(claimOf(spec), { ...base, spawnImpl: blender({}, seen) as never, env: { PATH: "/usr/bin", AVT_WORKER_SECRET: "hush" } });

    // one command, from the allowlist, on files this job wrote
    const job = seen.argv![seen.argv!.indexOf("--out") + 1];
    expect(seen.argv).toEqual(shotGuideCommand({ blender: base.blender, planFile: join(job, "plan.json"), guideFile: join(job, "guide.json"), outDir: job, cardsFile: join(job, "cards.json") }));
    expect(seen.plan).toEqual(plan);
    expect(seen.guide).toEqual(spec);
    // the take and its matte came from AVT into the worker's cache, and the card's frames were decoded into the job's own folder
    expect(fetched.map((f) => [f.role, f.assetId, f.dir])).toEqual([["take", TAKE_ID, cache], ["matte", MATTE_ID, cache]]);
    expect(probes).toHaveLength(2);
    expect(decodes).toEqual([takeDecodeCommand({ ffmpeg: base.ffmpeg, takeFile: join(cache, `${TAKE_SHA}.mp4`), matteFile: join(cache, `${MATTE_SHA}.mp4`), outDir: join(job, "takes", "01"), first: 40, count: 10, width: 540, height: 960 })]);
    expect(seen.cards).toEqual({ him: join(job, "takes", "01") });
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
        takes: [sourceOf()],
      },
    });
    expect(workDir).toBeTruthy();
    // no signed link, and no token, in anything `complete` is told, in any line that was said, or in a file Blender was handed
    const told = JSON.stringify(body) + JSON.stringify(said) + JSON.stringify(seen.cards) + JSON.stringify(seen.guide) + seen.argv!.join(" ");
    expect(told).not.toMatch(/sekret|token=|https?:\/\//);

    // the lines a person reads while it runs, and what there is to know at the end
    expect(said[0]).toEqual({ event: "progress", detail: "him: fetching the take and its matte from AVT, and decoding 10 frames", progress: 0.01 });
    expect(said[1]).toEqual({ event: "progress", detail: "rendering B1 push in: 12 frames at 720 by 1280, 2 camera keys, 2 stand-ins, 1 take card", progress: 0.02 });
    expect(said.filter((s) => s.event === "progress").map((s) => s.detail)).toEqual(expect.arrayContaining(["building the set", "frame 7 of 12", "making the guide's clip", "sending the clip, the report and the stills to AVT"]));
    const during = said.find((s) => s.detail === "frame 7 of 12")!;
    expect(during.progress).toBeCloseTo(0.02 + 0.8 * 0.6, 6);
    const lines = said.filter((s) => s.event === "guide").map((s) => s.detail);
    expect(lines).toEqual([
      "him: the card is seen from more than 20 degrees off its front on 3 of 12 frames (most 32.1 degrees). A card is one flat view of the take.",
      "him: the face is under 96 pixels wide on 4 of 12 frames (least 80). A mouth check on a redraw is not valid there.",
      "him: the take's last frame is held for 2 frames.",
    ]);
  });

  it("hands Blender the whole plan and the guide's leave_out, and says what was left out after the warnings", async () => {
    const { base, said } = setup();
    const seen: Seen = {};
    const spec = leavingOut(["cushion"]);
    const body = await runShotGuide(claimOf(spec), { ...base, spawnImpl: blender({}, seen) as never });
    // the plan is not changed on its way to the script: the script is what leaves the objects out
    expect(seen.plan).toEqual(plan);
    expect((seen.guide as Rec).set).toEqual({ id: SET_ID, plan_revision: 3, leave_out: ["cushion"] });
    expect(body.guide.report.set.left_out).toEqual(guideLeftOut(spec));
    const lines = said.filter((s) => s.event === "guide").map((s) => s.detail);
    expect(lines).toHaveLength(4);
    expect(lines[3]).toBe("Left out of this render, as the guide asks: cushion. That is 2 drawn objects fewer than the plan lays out. The plan is not changed.");
    // a guide that leaves nothing out says nothing of it
    const plain = setup();
    await runShotGuide(claimOf(leavingOut([])), { ...plain.base, spawnImpl: blender() as never });
    expect(plain.said.filter((s) => s.event === "guide").map((s) => s.detail).join(" ")).not.toMatch(/Left out/);
  });

  it("stops before a take is fetched or Blender starts when the guide leaves out an object the plan does not have", async () => {
    const { base, fetchOne } = setup();
    const spawnImpl = vi.fn();
    await expect(runShotGuide(claimOf(leavingOut(["cushon"])) as never, { ...base, spawnImpl: spawnImpl as never })).rejects.toThrow(/^the guide leaves out "cushon", and the set's plan has no top-level object of that name\./);
    expect(spawnImpl).not.toHaveBeenCalled();
    expect(fetchOne).not.toHaveBeenCalled();
  });

  it("fetches a take into the job's own folder when the worker has no cache folder set", async () => {
    const { base, fetched } = setup();
    const seen: Seen = {};
    await runShotGuide(claimOf(), { ...base, dir: "", spawnImpl: blender({}, seen) as never });
    const job = seen.argv![seen.argv!.indexOf("--out") + 1];
    expect(fetched.map((f) => f.dir)).toEqual([join(job, "inputs"), join(job, "inputs")]);
  });

  it("hands Blender no cards file when the guide has no take card, and fetches no take", async () => {
    const { base, sent, fetchOne, probes, decodes } = setup();
    const seen: Seen = {};
    const spec = guideSpec({ people: [{ name: "guard", kind: "stand_in", at: [2, 1, 0] }] });
    const exists = vi.fn(() => false);
    const body = await runShotGuide(claimOf(spec), { ...base, exists: exists as never, spawnImpl: blender({}, seen) as never });
    expect(seen.argv).not.toContain("--cards");
    expect(exists).not.toHaveBeenCalled();
    expect(fetchOne).not.toHaveBeenCalled();
    expect(probes.concat(decodes)).toEqual([]);
    expect(sent).toHaveLength(5);
    expect((body.guide.report as Rec).people).toHaveLength(1);
    expect("takes" in body.guide).toBe(false);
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
    // the take: not handed, a matte of another cut, a take too short, a frame that was not decoded, a frame with no matte
    await expect(run(claimOf(guideSpec(), {}, {}, []))).rejects.toThrow(/the claim did not hand him's take and its matte/);
    const through = (media: Media) => {
      const s = setup(media);
      return runShotGuide(claimOf() as never, { ...s.base, spawnImpl: spawnImpl as never });
    };
    await expect(through({ take: probed(400), matte: probed(398) })).rejects.toThrow(/^him: the take has 400 frames and its matte has 398\./);
    await expect(through({ take: probed(45), matte: probed(45) })).rejects.toThrow(/the guide shows take frames 40 to 49, and the take has 45 frames/);
    await expect(through({ decode: (outDir) => [40, 41].forEach((n) => writeFileSync(join(outDir, TAKE_PATTERN(n)), png(540, 960))) })).rejects.toThrow(/^him: the card shows take frames 40 to 49 \(10 frames\) and only 2 of them decoded, to take frame 41\. The take's file counts 400 frames and its matte 400, but fewer play/);
    await expect(through({ decode: (outDir, first, count) => {
      for (let n = first; n < first + count; n++) writeFileSync(join(outDir, TAKE_PATTERN(n)), png(540, 960, n === 44 ? 2 : 6));
    } })).rejects.toThrow(/take frame f_0044\.png has no matte/);
    await expect(through({ fetchFails: "the take file answered 404" })).rejects.toThrow(/^him: the take file answered 404$/);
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
    // the take's own commands run as they do; only the clip's encode is changed
    const forClip = (s: ReturnType<typeof setup>, encode: (argv: string[]) => Promise<unknown>) => (argv: string[]) => (argv.includes("-count_packets") || argv.includes("-filter_complex") ? s.runCommand(argv) : encode(argv));
    const one = setup();
    const noClip = vi.fn(async () => {
      throw new Error("ffmpeg: not found");
    });
    await expect(runShotGuide(claimOf(), { ...one.base, runCommand: forClip(one, noClip) as never, spawnImpl: blender() as never })).rejects.toThrow(/the guide's clip could not be made \(ffmpeg: not found\).*AVT_FFMPEG/);
    const two = setup();
    await expect(runShotGuide(claimOf(), { ...two.base, runCommand: forClip(two, async () => ({ stdout: "", stderr: "" })) as never, spawnImpl: blender() as never })).rejects.toThrow(/the guide's clip was not written/);
    const three = setup();
    const loud = (...args: Parameters<typeof silentReviewArgv>) => silentReviewArgv(...args).filter((a: string) => a !== "-an");
    await expect(runShotGuide(claimOf(), { ...three.base, reviewArgv: loud as never, spawnImpl: blender() as never })).rejects.toThrow(/the guide's clip must be silent: the song goes on its review copy/);
    expect(three.encodes).toEqual([]);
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
    // and one more for a guide that leaves objects of its set out: an older worker's check refuses the field
    expect(SHOT_GUIDE_LEAVE_OUT_CAN).toBe("shot_guide_leave_out");
    expect(SHOT_GUIDE_LEAVE_OUT_CAN).toBe(edge.SHOT_GUIDE_LEAVE_OUT_CAN);
    expect(WORKER_CAN).toContain(SHOT_GUIDE_LEAVE_OUT_CAN);
    // and one for a guide with props
    expect(SHOT_GUIDE_PROPS_CAN).toBe("shot_guide_props");
    expect(SHOT_GUIDE_PROPS_CAN).toBe(edge.SHOT_GUIDE_PROPS_CAN);
    expect(WORKER_CAN).toContain(SHOT_GUIDE_PROPS_CAN);
  });

  it("a report of a guide that leaves objects out is one the edge function accepts, and it keeps the names and the count", async () => {
    const { base } = setup();
    const spec = leavingOut(["cushion", "rack_L"]);
    const body = await runShotGuide(claimOf(spec), { ...base, spawnImpl: blender() as never });
    const accepted = edge.acceptShotGuide(body.guide, spec) as { ok: boolean; value: { report: { set: Rec } } };
    expect(accepted.ok).toBe(true);
    expect(accepted.value.report.set.left_out).toEqual({ names: ["cushion", "rack_L"], objects: 4, words: "Left out of this render, as the guide asks: cushion, rack_L. That is 4 drawn objects fewer than the plan lays out. The plan is not changed." });
    expect(accepted.value.report.set.objects).toBe(340);
  });

  it("a report the worker's runner takes from a faked render is one the edge function accepts", async () => {
    const { base } = setup();
    const spec = guideSpec();
    const body = await runShotGuide(claimOf(spec), { ...base, spawnImpl: blender() as never });
    const accepted = edge.acceptShotGuide(body.guide, spec);
    expect(accepted).toMatchObject({ ok: true });
    // and what AVT keeps of the two files is their ids, their hashes and the take's frame count
    const kept = (accepted as { value: { report: { people: Rec[] } } }).value.report.people[0].take as Rec;
    expect(kept.source).toEqual({ take: { asset_id: TAKE_ID, sha256: TAKE_SHA, verified: true }, matte: { asset_id: MATTE_ID, sha256: MATTE_SHA, verified: true }, frames: 400, fps: 24, from: "two video assets of the project, handed to the worker by AVT when it claimed the job" });
    // a body with the worker's record of the two files left off is not accepted
    expect(edge.acceptShotGuide({ ...body.guide, takes: undefined }, spec)).toMatchObject({ ok: false, error: "him: the worker did not say it decoded the take and the matte the guide names" });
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
    const shotGuide = vi.fn(async (_claim: unknown, opts: { workDir: string; blender: string; ffprobe: string; uploadFile: (url: string, file: string, type: string) => Promise<unknown>; reviewArgv: unknown; runCommand: unknown; songCopy: unknown }) => {
      workDir = opts.workDir;
      expect(existsSync(workDir)).toBe(true);
      expect(opts.blender).toBe("/b");
      expect(opts.ffprobe).toBe("/p/ffprobe");
      // the guide reads no folder on the Studio: the worker's media root is not handed to it
      expect("root" in opts).toBe(false);
      expect(opts.reviewArgv).toBe(silentReviewArgv);
      expect(typeof opts.runCommand).toBe("function");
      expect(typeof opts.songCopy).toBe("function");
      await opts.uploadFile(up("guide.mp4"), "/w/guide.mp4", "video/mp4");
      return body;
    });
    const uploadFile = vi.fn(async () => ({ sha256: sha("x"), bytes: 1 }));
    const result = await pollOnce({ api: apiOf(calls) as never, workerId: "w", root: "/root", blender: "/b", ffprobe: "/p/ffprobe", shotGuide: shotGuide as never, uploadFile: uploadFile as never });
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
      throw new Error("him: the take has 400 frames and its matte has 398. Change the guide, save it and queue it again.");
    });
    const result = await pollOnce({ api: apiOf(calls) as never, workerId: "w", root: "/root", blender: "/b", shotGuide: shotGuide as never, uploadFile: vi.fn() as never });
    expect(result).toEqual({ id: "j1", ok: false });
    expect(calls.find((c) => c.action === "fail")).toMatchObject({ error: expect.stringMatching(/^Failed\. him: the take has 400 frames and its matte has 398/) });
    expect(calls.some((c) => c.action === "complete")).toBe(false);
    expect(existsSync(workDir)).toBe(false);
  });
});
