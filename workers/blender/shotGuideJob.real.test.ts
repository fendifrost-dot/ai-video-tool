// @vitest-environment node
// A synthetic take and its matte, each a video, through the whole of a shot guide's job on the worker, with the
// real programs wherever this machine has them: ffprobe counts the two videos, ffmpeg decodes the card's frames
// and encodes the clip, and Blender renders the guide. What is faked is only what is AVT's: the claim, the fetch
// of the two signed files (a local file stands in for each) and the uploads. The report Blender wrote is then put
// through the edge function's own acceptance, which works the camera and the card's angle out again from the guide.
//
// Skipped where ffmpeg or ffprobe is missing. Where Blender is missing the render alone is skipped, and the take's
// path up to Blender still runs. The two videos are made here by ffmpeg from test patterns: no footage is read.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDE_FPS, takeNeedOf } from "./shotGuide.mjs";
import { SHOT_GUIDE_METHOD, TAKE_PATTERN, decodeTakeCard, runShotGuide } from "./shotGuideJob.mjs";
import { silentReviewArgv, spawnCommand } from "./worker.mjs";
import * as edge from "../../supabase/functions/_shared/shotGuideJob.ts";

type Rec = Record<string, unknown>;
const HOST = "p.supabase.co";
const SET = "00000000-0000-4000-8000-0000000000aa";
const SHOT = "00000000-0000-4000-8000-0000000000bb";
const TAKE = "00000000-0000-4000-8000-0000000000c1";
const MATTE = "00000000-0000-4000-8000-0000000000c2";
const plan = JSON.parse(readFileSync("workers/blender/__fixtures__/meditate_terrace_plan.json", "utf8"));
const sha = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");

const which = (name: string) => {
  const found = spawnSync("which", [name]);
  return found.status === 0 ? String(found.stdout).trim() : "";
};
const FFMPEG = process.env.AVT_FFMPEG || which("ffmpeg");
const FFPROBE = process.env.AVT_FFPROBE || which("ffprobe");
const hasFfmpeg = !!FFMPEG && !!FFPROBE && spawnSync(FFMPEG, ["-version"]).status === 0 && spawnSync(FFPROBE, ["-version"]).status === 0;

/** Blender as the Python tests find it: AVT_BLENDER, or the newest Blender app in /Applications. */
function findBlender() {
  const named = (process.env.AVT_BLENDER ?? "").trim();
  if (named) return existsSync(named) ? named : "";
  let names: string[] = [];
  try {
    names = readdirSync("/Applications");
  } catch {
    names = [];
  }
  const apps = names
    .map((name) => ({ name, m: /^Blender(?: ?(\d+(?:\.\d+)*))?\.app$/.exec(name) }))
    .filter((a) => a.m)
    .map((a) => ({ name: a.name, version: a.m![1] ? a.m![1].split(".").map(Number) : null }))
    .sort((a, b) => {
      if (!a.version || !b.version) return a.version ? -1 : b.version ? 1 : 0;
      for (let i = 0; i < Math.max(a.version.length, b.version.length); i++) if ((a.version[i] ?? 0) !== (b.version[i] ?? 0)) return (b.version[i] ?? 0) - (a.version[i] ?? 0);
      return 0;
    });
  for (const app of apps) {
    const binary = `/Applications/${app.name}/Contents/MacOS/Blender`;
    if (existsSync(binary)) return binary;
  }
  return which("blender");
}
const BLENDER = findBlender();

/**
 * A take of `frames` test-pattern pictures at 270 by 480 and 24 a second, stored without loss, and its matte: a
 * white upright box on black, as ordinary narrow-range 4:2:0 video, at 30 a second and half the take's size, the
 * way a matte comes back from a provider. `matteFrames` files a matte of another length.
 */
function makeVideos(frames: number, matteFrames = frames) {
  const folder = mkdtempSync(join(tmpdir(), "avt-guide-videos-"));
  const take = join(folder, "take.mp4");
  const matte = join(folder, "matte.mp4");
  const quiet = ["-hide_banner", "-nostdin", "-v", "error", "-y"];
  const a = spawnSync(FFMPEG, [...quiet, "-f", "lavfi", "-i", "testsrc2=s=270x480:r=24", "-frames:v", String(frames), "-an", "-c:v", "libx264", "-qp", "0", "-pix_fmt", "yuv444p", take]);
  const b = spawnSync(FFMPEG, [...quiet, "-f", "lavfi", "-i", "color=c=black:s=136x240:r=30,drawbox=x=38:y=20:w=60:h=220:color=white:t=fill", "-frames:v", String(matteFrames), "-an", "-color_range", "tv", "-c:v", "libx264", "-crf", "8", "-pix_fmt", "yuv420p", matte]);
  if (a.status !== 0 || b.status !== 0) throw new Error(`the test videos could not be made: ${String(a.stderr)}${String(b.stderr)}`);
  return { take, matte };
}

const TOKEN = "sekret-token-9f3";
const signed = (name: string) => `https://${HOST}/storage/v1/object/sign/project-references/u/p/${name}?token=${TOKEN}`;
const up = (name: string) => `https://${HOST}/storage/v1/object/upload/sign/project-exports/u/p/guides/g1/j1/${name}?token=${TOKEN}`;

/** Three keys on a curve, the camera coming round toward the card's side: the move between the keys is the part to check. */
const guideOf = (over: Rec = {}): Rec => ({
  version: 1,
  name: "real take",
  set: { id: SET, plan_revision: 3 },
  shot_id: SHOT,
  frames: 6,
  camera: {
    interpolation: "smooth",
    keys: [
      { frame: 1, at: [0, 3.6, 0.9], look_at: [0, 0.38, 0.8], focal: 28 },
      { frame: 3, at: [-0.5, 2.9, 1.1], look_at: [0, 0.38, 0.85], focal: 32 },
      { frame: 6, at: [-1.4, 2.2, 0.95], look_at: [0, 0.38, 0.9], focal: 40 },
    ],
  },
  people: [
    { name: "him", kind: "take_card", at: [0, 0.38, 0.11], heading: 180, height: 1.2, take_asset_id: TAKE, matte_asset_id: MATTE, start_frame: 3, count: 4, face_width: 0.3 },
    { name: "guard", kind: "stand_in", at: [1.2, 1, 0.11], heading: 150, height: 1.8 },
  ],
  ...over,
});

const stillsOf = (frames: number) => [
  { label: "first", frame: 1 },
  { label: "middle", frame: Math.floor((frames + 1) / 2) },
  { label: "last", frame: frames },
];

function claimOf(spec: Rec, videos: { take: string; matte: string }) {
  const file = (role: string, assetId: string, path: string) => ({ role, assetId, bucket: "project-references", path: `u/p/${role}.mp4`, sha256: sha(path), bytes: readFileSync(path).length, name: `${role}.mp4`, signedUrl: signed(`${role}.mp4`) });
  const cards = (spec.people as Rec[]).filter((p) => p.kind === "take_card");
  return {
    render: { id: "j1", settings: { method_id: SHOT_GUIDE_METHOD } },
    guide: { id: "g1", name: spec.name, spec, specRevision: 1, shotId: spec.shot_id },
    set: { id: SET, name: "Meditate terrace", plan, planRevision: 3 },
    takes: cards.map((p) => ({ card: p.name, take: file("take", p.take_asset_id as string, videos.take), matte: file("matte", p.matte_asset_id as string, videos.matte) })),
    uploads: {
      clip: { path: "u/p/guides/g1/j1/guide.mp4", signedUrl: up("guide.mp4"), token: TOKEN },
      report: { path: "u/p/guides/g1/j1/report.json", signedUrl: up("report.json"), token: TOKEN },
      stills: stillsOf(spec.frames as number).map((s) => ({ ...s, path: `u/p/guides/g1/j1/still_${s.label}.png`, signedUrl: up(`still_${s.label}.png`), token: TOKEN })),
    },
  };
}

/** The fetch of a signed file, faked: the local video stands in for the download, and is said to be the hash its row gave. */
const fetchFrom = (videos: { take: string; matte: string }) => async (input: Rec) => ({ path: input.role === "take" ? videos.take : videos.matte, sha256: String(input.sha256), verified: true, cached: false });

/** A PNG's size and colour type, from its first bytes. */
const pngOf = (file: string) => {
  const head = readFileSync(file).subarray(0, 33);
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20), depth: head[24], colour: head[25] };
};

describe.skipIf(!hasFfmpeg)("a synthetic take and its matte, with ffprobe and ffmpeg real", () => {
  it("decodes only the frames the card shows, each named for its take frame, RGBA at the take's own size", async () => {
    const videos = makeVideos(9);
    const spec = guideOf();
    const person = (spec.people as Rec[])[0];
    const folder = join(mkdtempSync(join(tmpdir(), "avt-guide-decode-")), "takes", "01");
    const entry = { person, take: claimOf(spec, videos).takes[0].take, matte: claimOf(spec, videos).takes[0].matte };
    const made = await decodeTakeCard(entry as never, { frames: 6, folder, ffmpeg: FFMPEG, ffprobe: FFPROBE, dir: "/unused", storageHost: HOST, fetchOne: fetchFrom(videos) as never, runCommand: spawnCommand as never });
    expect(takeNeedOf(person, 6)).toEqual({ first: 3, count: 4, last: 6 });
    expect(readdirSync(folder).sort()).toEqual([3, 4, 5, 6].map(TAKE_PATTERN));
    for (const name of readdirSync(folder)) expect(pngOf(join(folder, name))).toEqual({ width: 270, height: 480, depth: 8, colour: 6 });
    // the take is 9 frames at 270 by 480; the matte was filed at half that size and at another frame rate, and is still its matte
    expect(made.source).toEqual({ name: "him", take: { asset_id: TAKE, sha256: sha(videos.take), verified: true }, matte: { asset_id: MATTE, sha256: sha(videos.matte), verified: true }, frames: 9, fps: 24, width: 270, height: 480, matte_width: 136, matte_height: 240 });
  });

  it("stops with the numbers when the take's file counts frames an edit list never plays, and repeats no picture", async () => {
    // a 12-frame take cut by copy from its fourth frame: the file still holds 12 packets, and a player shows 9
    const videos = makeVideos(12);
    const cutFolder = mkdtempSync(join(tmpdir(), "avt-guide-cut-"));
    const whole = join(cutFolder, "whole.mp4");
    const cut = join(cutFolder, "take.mp4");
    const quiet = ["-hide_banner", "-nostdin", "-v", "error", "-y"];
    // one key frame and no reordered frames, so the copy has to keep the three frames before the cut and hide them
    expect(spawnSync(FFMPEG, [...quiet, "-f", "lavfi", "-i", "testsrc2=s=270x480:r=24", "-frames:v", "12", "-an", "-c:v", "libx264", "-qp", "0", "-g", "12", "-bf", "0", "-pix_fmt", "yuv444p", whole]).status).toBe(0);
    expect(spawnSync(FFMPEG, [...quiet, "-ss", "0.125", "-i", whole, "-c", "copy", cut]).status).toBe(0);
    const counted = JSON.parse(String(spawnSync(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-count_packets", "-count_frames", "-show_entries", "stream=nb_read_packets,nb_read_frames", "-of", "json", cut]).stdout)).streams[0];
    expect([Number(counted.nb_read_packets), Number(counted.nb_read_frames)]).toEqual([12, 9]);
    // the card shows take frames 7 to 12: three of them play
    const spec = guideOf({ people: [{ ...(guideOf().people as Rec[])[0], start_frame: 7, count: 6 }] });
    const person = (spec.people as Rec[])[0];
    const files = { take: cut, matte: videos.matte };
    const folder = join(mkdtempSync(join(tmpdir(), "avt-guide-decode-")), "takes", "01");
    const entry = { person, take: claimOf(spec, files).takes[0].take, matte: claimOf(spec, files).takes[0].matte };
    const why = await decodeTakeCard(entry as never, { frames: 6, folder, ffmpeg: FFMPEG, ffprobe: FFPROBE, dir: "/unused", storageHost: HOST, fetchOne: fetchFrom(files) as never, runCommand: spawnCommand as never }).catch((e: Error) => e.message);
    expect(why).toBe("him: the card shows take frames 7 to 12 (6 frames) and only 3 of them decoded, to take frame 9. The take's file counts 12 frames and its matte 12, but fewer play: a file cut with an edit list counts frames it never shows. Export the take again as a plain file with every frame shown, make its matte from that file, add both to the project and name them in the guide. Change the guide, save it and queue it again.");
    // no picture was written for a frame that never played: the join ended with the take
    expect(readdirSync(folder).sort()).toEqual([7, 8, 9].map(TAKE_PATTERN));
  });

  it("reads a take's own frame rate and decodes it all the same: a take at 30 a second is not stopped", async () => {
    const videos = makeVideos(9);
    const fast = join(mkdtempSync(join(tmpdir(), "avt-guide-fast-")), "take.mp4");
    const made = spawnSync(FFMPEG, ["-hide_banner", "-nostdin", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=270x480:r=30", "-frames:v", "9", "-an", "-c:v", "libx264", "-qp", "0", "-pix_fmt", "yuv444p", fast]);
    expect(made.status).toBe(0);
    const spec = guideOf();
    const files = { take: fast, matte: videos.matte };
    const folder = join(mkdtempSync(join(tmpdir(), "avt-guide-decode-")), "takes", "01");
    const entry = { person: (spec.people as Rec[])[0], take: claimOf(spec, files).takes[0].take, matte: claimOf(spec, files).takes[0].matte };
    const read = await decodeTakeCard(entry as never, { frames: 6, folder, ffmpeg: FFMPEG, ffprobe: FFPROBE, dir: "/unused", storageHost: HOST, fetchOne: fetchFrom(files) as never, runCommand: spawnCommand as never });
    expect(read.source).toMatchObject({ frames: 9, fps: 30 });
    expect(readdirSync(folder).sort()).toEqual([3, 4, 5, 6].map(TAKE_PATTERN));
  });

  it("stops with the two numbers when the matte is a frame short of its take, and decodes nothing", async () => {
    const videos = makeVideos(9, 8);
    const spec = guideOf();
    const folder = join(mkdtempSync(join(tmpdir(), "avt-guide-decode-")), "takes", "01");
    const entry = { person: (spec.people as Rec[])[0], take: claimOf(spec, videos).takes[0].take, matte: claimOf(spec, videos).takes[0].matte };
    await expect(decodeTakeCard(entry as never, { frames: 6, folder, ffmpeg: FFMPEG, ffprobe: FFPROBE, dir: "/unused", storageHost: HOST, fetchOne: fetchFrom(videos) as never, runCommand: spawnCommand as never })).rejects.toThrow(
      /^him: the take has 9 frames and its matte has 8\. A matte is paired to its take frame by frame, so the two must be the same cut/,
    );
    expect(existsSync(folder)).toBe(false);
  });

  it("stops when the take is a file that is not a video", async () => {
    const videos = makeVideos(9);
    const spec = guideOf();
    const entry = { person: (spec.people as Rec[])[0], take: claimOf(spec, videos).takes[0].take, matte: claimOf(spec, videos).takes[0].matte };
    const notVideo = { take: "workers/blender/__fixtures__/meditate_terrace_plan.json", matte: videos.matte };
    const absolute = { take: join(process.cwd(), notVideo.take), matte: notVideo.matte };
    await expect(decodeTakeCard(entry as never, { frames: 6, folder: join(mkdtempSync(join(tmpdir(), "avt-guide-decode-")), "01"), ffmpeg: FFMPEG, ffprobe: FFPROBE, dir: "/unused", storageHost: HOST, fetchOne: fetchFrom(absolute) as never, runCommand: spawnCommand as never })).rejects.toThrow(
      /^him: the take asset is not a video whose frames could be counted/,
    );
  });

  it.skipIf(!BLENDER)(
    "goes through the whole job with Blender real too, and the edge function accepts the report it works out again",
    async () => {
      const videos = makeVideos(9);
      const spec = guideOf();
      const workDir = mkdtempSync(join(tmpdir(), "avt-guide-real-"));
      const said: string[] = [];
      const sent: { url: string; file: string; type: string }[] = [];
      const body = await runShotGuide(claimOf(spec, videos) as never, {
        workDir,
        blender: BLENDER,
        ffmpeg: FFMPEG,
        ffprobe: FFPROBE,
        dir: join(workDir, "cache"),
        storageHost: HOST,
        fetchOne: fetchFrom(videos) as never,
        runCommand: spawnCommand as never,
        reviewArgv: silentReviewArgv,
        say: async (event: string, extra: { detail?: string } = {}) => {
          said.push(`${event}: ${extra.detail ?? ""}`);
        },
        uploadFile: (async (url: string, file: string, type: string) => {
          sent.push({ url, file, type });
          return { sha256: sha(file), bytes: readFileSync(file).length };
        }) as never,
      });
      // the card's frames were decoded into the job's own folder, and Blender was handed that folder
      expect(readdirSync(join(workDir, "takes", "01")).sort()).toEqual([3, 4, 5, 6].map(TAKE_PATTERN));
      const cards = JSON.parse(readFileSync(join(workDir, "cards.json"), "utf8"));
      expect(Object.keys(cards)).toEqual(["him"]);
      expect(cards.him).toMatch(/\/takes\/01$/);
      // six frames rendered, a silent clip of them at 24 a second, three stills, a report: five files sent
      expect(readdirSync(join(workDir, "frames")).filter((n) => /^f_\d{4}\.png$/.test(n))).toHaveLength(6);
      expect(sent.map((s) => [s.file.split("/").pop(), s.type])).toEqual([["guide.mp4", "video/mp4"], ["report.json", "application/json"], ["still_first.png", "image/png"], ["still_middle.png", "image/png"], ["still_last.png", "image/png"]]);
      const probe = spawnSync(FFPROBE, ["-v", "error", "-count_packets", "-show_entries", "stream=codec_type,nb_read_packets,r_frame_rate,width,height", "-of", "json", join(workDir, "guide.mp4")]);
      expect(JSON.parse(String(probe.stdout)).streams).toEqual([{ codec_type: "video", width: 720, height: 1280, r_frame_rate: `${GUIDE_FPS}/1`, nb_read_packets: "6" }]);

      const report = body.guide.report as Rec;
      const card = (report.people as Rec[])[0];
      expect(card).toMatchObject({ name: "him", kind: "take_card", take: { start_frame: 3, count: 4, frames: [3, 4, 5, 6, 6, 6], picture: { width: 270, height: 480 } } });
      expect(body.guide.takes).toEqual([{ name: "him", take: { asset_id: TAKE, sha256: sha(videos.take), verified: true }, matte: { asset_id: MATTE, sha256: sha(videos.matte), verified: true }, frames: 9, fps: 24, width: 270, height: 480, matte_width: 136, matte_height: 240 }]);

      // AVT's own acceptance: every frame's camera against the keys and their curve, and the card's angle worked out again
      const accepted = edge.acceptShotGuide(body.guide, spec);
      expect(accepted).toMatchObject({ ok: true });
      if (!accepted.ok) return;
      const kept = (accepted.value.report as { people: Rec[]; camera: Rec }).people[0] as { angle: Rec & { degrees: number[] }; take: Rec };
      const told = ((card.angle as Rec).degrees as number[]);
      // the angle AVT kept is its own, and Blender's was the same to a hundredth of a degree on every frame
      expect(kept.angle.differs_count).toBe(0);
      for (let n = 0; n < 6; n++) expect(Math.abs(kept.angle.degrees[n] - told[n])).toBeLessThan(0.01);
      expect(kept.angle.degrees[5]).toBeGreaterThan(kept.angle.degrees[0]);
      const track = edge.guideCameraTrack(spec);
      const at = (report.camera as { at: number[][] }).at;
      for (let n = 0; n < 6; n++) expect(Math.hypot(at[n][0] - track[n].at[0], at[n][1] - track[n].at[1], at[n][2] - track[n].at[2])).toBeLessThan(0.0005);
      // a frame between two keys is on the curve, not on the straight line between them
      const straight = [(0 + -0.5) / 2, (3.6 + 2.9) / 2, (0.9 + 1.1) / 2];
      expect(Math.hypot(at[1][0] - straight[0], at[1][1] - straight[1], at[1][2] - straight[2])).toBeGreaterThan(0.01);

      // nothing that was said, sent back or written into the job's folder for Blender holds a signed link
      const written = ["guide.json", "plan.json", "cards.json", "report.json"].map((name) => readFileSync(join(workDir, name), "utf8")).join("\n");
      expect(JSON.stringify(body) + said.join("\n") + written).not.toMatch(/sekret|token=|https?:\/\//);
    },
    600_000,
  );
});
