import { describe, expect, it } from "vitest";
import {
  CLIP_RETIME_METHOD,
  RETIME_DEFAULTS,
  acceptClipRetime,
  clipRetimeJob,
  clipRetimePaths,
  clipRetimeSummary,
  expectedRetimeFrames,
  isClipRetime,
  normalizeRetimeOptions,
  retimeMetadata,
  retimeStillFrames,
  sourceRowSha256,
  type RetimeOptions,
} from "./clipRetime.ts";

const SRC = "bc775d27-0379-4a6c-9f98-1968127790d4";
const H = (c: string) => c.repeat(64);
const opts: RetimeOptions = { ...RETIME_DEFAULTS };

/** What a worker sends for a 240-frame 1920x1080 24 fps source slowed to 0.5 at 24 fps. */
const good = (over: Record<string, unknown> = {}) => ({
  source: { assetId: SRC, sha256: H("a"), verified: true, frames: 240, packets: 240, width: 1920, height: 1080, rate: "24/1", fps: 24 },
  clip: { frames: 480, packets: 480, width: 1920, height: 1080, fps: 24, sha256: H("b"), bytes: 123456, codec: "h264", crf: 12 },
  stills: [
    { label: "first", frame: 1, sha256: H("c"), bytes: 1000 },
    { label: "middle", frame: 240, sha256: H("d"), bytes: 1000 },
    { label: "last", frame: 480, sha256: H("e"), bytes: 1000 },
  ],
  settings: { speed: 0.5, method: "mci", out_fps: 24, expected_frames: 480, filter: "setpts=(PTS-STARTPTS)*2,minterpolate=…" },
  versions: { ffmpeg: "ffmpeg version 8.0" },
  seconds: { retime: 200, total: 210 },
  ...over,
});
const want = { sourceAssetId: SRC, sourceSha256: H("a"), options: opts };

describe("a clip retime's options", () => {
  it("defaults to half speed, mci, 24 fps, and refuses what it does not take", () => {
    expect(normalizeRetimeOptions(undefined)).toEqual({ ok: true, options: { speed: 0.5, method: "mci", out_fps: 24 } });
    expect(normalizeRetimeOptions({ speed: 0.25, method: "blend", out_fps: 30 })).toEqual({ ok: true, options: { speed: 0.25, method: "blend", out_fps: 30 } });
    expect(normalizeRetimeOptions({ speed: 0.05 })).toMatchObject({ ok: false });
    expect(normalizeRetimeOptions({ speed: 1.5 })).toMatchObject({ ok: false });
    expect(normalizeRetimeOptions({ speed: "0.5" })).toMatchObject({ ok: false });
    expect(normalizeRetimeOptions({ method: "rife" })).toMatchObject({ ok: false });
    expect(normalizeRetimeOptions({ out_fps: 23.976 })).toMatchObject({ ok: false });
    expect(normalizeRetimeOptions({ filter: "x" })).toMatchObject({ ok: false, error: expect.stringMatching(/no option "filter"/) });
    expect(normalizeRetimeOptions([])).toMatchObject({ ok: false });
  });
  it("counts the frames the slowed clip has", () => {
    expect(expectedRetimeFrames(240, 24, 0.5, 24)).toBe(480);
    expect(expectedRetimeFrames(240, 24, 0.5, 30)).toBe(600);
    expect(expectedRetimeFrames(241, 24, 0.5, 24)).toBe(482);
    expect(expectedRetimeFrames(300, 30, 0.4, 24)).toBe(600);
    expect(expectedRetimeFrames(1, 24, 1, 24)).toBe(1);
  });
});

describe("a clip retime job", () => {
  it("is a blender job of its own method, and names its source and options from the row only", () => {
    expect(isClipRetime({ job_kind: "blender", settings: { method_id: CLIP_RETIME_METHOD } })).toBe(true);
    expect(isClipRetime({ job_kind: "blender", settings: { method_id: "take-matte" } })).toBe(false);
    expect(isClipRetime({ job_kind: "render", settings: { method_id: CLIP_RETIME_METHOD } })).toBe(false);
    expect(clipRetimeJob({ source_asset_id: SRC.toUpperCase(), options: { speed: 0.5 } })).toEqual({ ok: true, sourceAssetId: SRC, options: opts });
    expect(clipRetimeJob({ source_asset_id: "x" })).toMatchObject({ ok: false });
    expect(clipRetimeJob({ source_asset_id: SRC, options: { speed: 9 } })).toMatchObject({ ok: false });
  });
  it("keeps its files in its own folder, and its stills at the first, middle and last frame", () => {
    const p = clipRetimePaths("u", "p", "j");
    expect(p.clip).toBe("u/p/retimes/j/retimed.mp4");
    expect(p.stills.map((s) => s.path)).toEqual(["u/p/retimes/j/still_first.jpg", "u/p/retimes/j/still_middle.jpg", "u/p/retimes/j/still_last.jpg"]);
    expect(retimeStillFrames(480)).toEqual({ first: 1, middle: 240, last: 480 });
    expect(retimeStillFrames(1)).toEqual({ first: 1, middle: 1, last: 1 });
  });
  it("reads the source's hash from its row or its metadata", () => {
    expect(sourceRowSha256({ sha256: H("a") })).toBe(H("a"));
    expect(sourceRowSha256({ sha256: null, metadata_json: { sha256: H("c") } })).toBe(H("c"));
    expect(sourceRowSha256({ sha256: "nope" })).toBeNull();
    expect(sourceRowSha256(null)).toBeNull();
  });
});

describe("what the worker sends back", () => {
  it("accepts a retime with the expected count of frames, and drops what it does not know", () => {
    const got = acceptClipRetime({ ...good(), extra: "x" }, want);
    expect(got).toMatchObject({ ok: true, value: { source: { verified: true, frames: 240 }, clip: { frames: 480, fps: 24 }, settings: { expected_frames: 480 } } });
    if (!got.ok) throw new Error(got.error);
    expect(got.value).not.toHaveProperty("extra");
    const meta = retimeMetadata(got.value, { id: "job", bucket: "project-exports" });
    expect(meta).toMatchObject({ method_id: CLIP_RETIME_METHOD, source_asset_id: SRC, speed: 0.5, retime_method: "mci", frames: 480, cost_usd: 0, review_draft: true });
    expect(clipRetimeSummary(got.value)).toMatch(/240 frames at 24 fps to 480 at 24 fps/);
  });
  it("refuses another source, another file, a wrong count, size or rate, and other settings", () => {
    expect(acceptClipRetime(good({ source: { ...good().source, assetId: "00000000-0000-4000-8000-000000000000" } }), want)).toMatchObject({ ok: false, error: expect.stringMatching(/another clip/) });
    expect(acceptClipRetime(good({ source: { ...good().source, sha256: H("9") } }), want)).toMatchObject({ ok: false, error: expect.stringMatching(/sha256 differs/) });
    expect(acceptClipRetime(good({ clip: { ...good().clip, frames: 479 } }), want)).toMatchObject({ ok: false, error: expect.stringMatching(/should have 480 frames/) });
    expect(acceptClipRetime(good({ clip: { ...good().clip, packets: 481 } }), want)).toMatchObject({ ok: false });
    expect(acceptClipRetime(good({ clip: { ...good().clip, width: 1280 } }), want)).toMatchObject({ ok: false, error: expect.stringMatching(/1280 by 1080/) });
    expect(acceptClipRetime(good({ clip: { ...good().clip, fps: 30 } }), want)).toMatchObject({ ok: false, error: expect.stringMatching(/asked for 24/) });
    expect(acceptClipRetime(good({ settings: { ...good().settings, method: "blend" } }), want)).toMatchObject({ ok: false, error: expect.stringMatching(/not the job's options/) });
    expect(acceptClipRetime(good({ settings: { ...good().settings, expected_frames: 479 } }), want)).toMatchObject({ ok: false });
    expect(acceptClipRetime(good({ stills: good().stills.slice(0, 2) }), want)).toMatchObject({ ok: false });
    expect(acceptClipRetime(good({ stills: [good().stills[0], { ...good().stills[1], frame: 7 }, good().stills[2]] }), want)).toMatchObject({ ok: false, error: expect.stringMatching(/should show frame 240/) });
    expect(acceptClipRetime(good({ seconds: {} }), want)).toMatchObject({ ok: false });
    expect(acceptClipRetime(null, want)).toMatchObject({ ok: false });
  });
  it("says the source was not checked when its row has no hash", () => {
    const got = acceptClipRetime(good(), { ...want, sourceSha256: null });
    expect(got).toMatchObject({ ok: true, value: { source: { verified: false } } });
    if (got.ok) expect(clipRetimeSummary(got.value)).toMatch(/not checked/);
  });
});
