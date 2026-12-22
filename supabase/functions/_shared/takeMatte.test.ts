import { describe, expect, it } from "vitest";
import {
  MATTE_DEFAULTS,
  TAKE_MATTE_CAN,
  TAKE_MATTE_METHOD,
  acceptTakeMatte,
  isTakeMatte,
  matteMetadata,
  normalizeMatteOptions,
  stillFrames,
  takeMatteJob,
  takeMattePaths,
  takeMatteSummary,
  takeRowSha256,
  type MatteOptions,
} from "./takeMatte.ts";

const TAKE = "bed41367-3059-4433-b9b3-37e7799c8141";
const H = (c: string) => c.repeat(64);
const opts: MatteOptions = { ...MATTE_DEFAULTS };

/** What a worker sends for a 96-frame, 2160x3840 take matted at full size. */
const good = (over: Record<string, unknown> = {}) => ({
  take: { assetId: TAKE, sha256: H("a"), verified: true, frames: 96, packets: 96, width: 2160, height: 3840, rate: "24/1", fps: 24 },
  matte: { frames: 96, packets: 96, width: 2160, height: 3840, sha256: H("b"), bytes: 123456, codec: "h264", crf: 4 },
  stills: [
    { label: "first", frame: 1, sha256: H("c"), bytes: 1000 },
    { label: "middle", frame: 48, sha256: H("d"), bytes: 1000 },
    { label: "last", frame: 96, sha256: H("e"), bytes: 1000 },
  ],
  model: { matanyone2: { file: "matanyone2.pth", sha256: H("f") }, sam3: [{ file: "model.safetensors", sha256: H("1") }], device: "mps", warmup: 10, versions: { torch: "2.9.1" } },
  firstFrame: { instances: 2, picked: "the largest instance", score: 0.97, areaShare: 0.2 },
  settings: { ...opts, max_size_used: null, processing: { width: 2160, height: 3840 } },
  seconds: { sam3: 70, matanyone2: 1400, total: 1500 },
  ...over,
});
const expect0 = { takeAssetId: TAKE, takeSha256: H("a"), options: opts };

describe("a take matte job", () => {
  it("is a blender job of its own method, and names its take and options from the row only", () => {
    expect(TAKE_MATTE_METHOD).toBe("take-matte");
    expect(TAKE_MATTE_CAN).toBe("take_matte");
    expect(isTakeMatte({ job_kind: "blender", settings: { method_id: "take-matte" } })).toBe(true);
    expect(isTakeMatte({ job_kind: "edit", settings: { method_id: "take-matte" } })).toBe(false);
    expect(takeMatteJob({ take_asset_id: TAKE.toUpperCase(), options: { max_size: 1024 } })).toEqual({ ok: true, takeAssetId: TAKE, options: { ...opts, max_size: 1024 } });
    expect(takeMatteJob({ take_asset_id: "../x" })).toMatchObject({ ok: false, error: "the job names no take" });
    expect(takeMatteJob({ take_asset_id: TAKE, options: { max_size: 1 } })).toMatchObject({ ok: false, error: expect.stringMatching(/max_size/) });
  });

  it("checks its options in words", () => {
    expect(normalizeMatteOptions(null)).toEqual({ ok: true, options: opts });
    expect(normalizeMatteOptions({ box: [0.1, 0.2, 0.5, 0.9], erode: 0 })).toEqual({ ok: true, options: { ...opts, box: [0.1, 0.2, 0.5, 0.9], erode: 0 } });
    expect(normalizeMatteOptions({ point: [0.5] })).toMatchObject({ ok: false, error: expect.stringMatching(/point has to be/) });
    expect(normalizeMatteOptions({ prompt: "" })).toMatchObject({ ok: false, error: expect.stringMatching(/prompt/) });
    expect(normalizeMatteOptions({ dilate: -1 })).toMatchObject({ ok: false, error: expect.stringMatching(/dilate/) });
    expect(normalizeMatteOptions({ path: "/etc" })).toMatchObject({ ok: false, error: expect.stringMatching(/no option "path"/) });
  });

  it("writes into a folder of its own job, and its stills show the first, middle and last frame", () => {
    expect(takeMattePaths("u", "p", "j")).toEqual({
      matte: "u/p/mattes/j/matte.mp4",
      stills: [
        { label: "first", path: "u/p/mattes/j/still_first.jpg" },
        { label: "middle", path: "u/p/mattes/j/still_middle.jpg" },
        { label: "last", path: "u/p/mattes/j/still_last.jpg" },
      ],
    });
    expect(stillFrames(96)).toEqual({ first: 1, middle: 48, last: 96 });
    expect(stillFrames(1)).toEqual({ first: 1, middle: 1, last: 1 });
  });

  it("reads the take's hash from its row or its metadata", () => {
    expect(takeRowSha256({ sha256: H("a") })).toBe(H("a"));
    expect(takeRowSha256({ sha256: null, metadata_json: { sha256: H("b") } })).toBe(H("b"));
    expect(takeRowSha256({ sha256: "nope" })).toBeNull();
  });
});

describe("what the worker sends back", () => {
  it("is accepted when it is the job's take, its bytes, its options and the take's count of frames", () => {
    const got = acceptTakeMatte(good(), expect0);
    expect(got).toMatchObject({ ok: true, value: { take: { verified: true, frames: 96 }, matte: { frames: 96 }, settings: { max_size_used: null } } });
    // a take row with no hash: used, and said to be unchecked
    expect(acceptTakeMatte(good(), { ...expect0, takeSha256: null })).toMatchObject({ ok: true, value: { take: { verified: false } } });
  });

  it("is refused when the matte's frames are not the take's", () => {
    expect(acceptTakeMatte(good({ matte: { ...good().matte, frames: 95 } }), expect0)).toMatchObject({ ok: false, error: "the take has 96 frames and its matte has 95 (96 packets): a matte must have the take's count of frames" });
    expect(acceptTakeMatte(good({ matte: { ...good().matte, packets: 97 } }), expect0)).toMatchObject({ ok: false });
    expect(acceptTakeMatte(good({ take: { ...good().take, packets: 97 } }), expect0)).toMatchObject({ ok: false, error: expect.stringMatching(/counts 97 packets and plays 96 frames/) });
    expect(acceptTakeMatte(good({ matte: { ...good().matte, width: 1080, height: 1920 } }), expect0)).toMatchObject({ ok: false, error: expect.stringMatching(/1080 by 1920/) });
  });

  it("is refused when it is another take, other bytes or other options", () => {
    expect(acceptTakeMatte(good({ take: { ...good().take, assetId: "00000000-0000-4000-8000-000000000001" } }), expect0)).toMatchObject({ ok: false, error: expect.stringMatching(/another take/) });
    expect(acceptTakeMatte(good({ take: { ...good().take, sha256: H("9") } }), expect0)).toMatchObject({ ok: false, error: expect.stringMatching(/sha256 differs/) });
    expect(acceptTakeMatte(good({ settings: { ...good().settings, erode: 3 } }), expect0)).toMatchObject({ ok: false, error: expect.stringMatching(/not the job's options/) });
    expect(acceptTakeMatte(good({ settings: { ...good().settings, processing: { width: 1080, height: 1920 } } }), expect0)).toMatchObject({ ok: false, error: expect.stringMatching(/no max_size/) });
  });

  it("takes a smaller matting only when the job asked for it", () => {
    const asked = { ...opts, max_size: 1024 };
    const small = good({ settings: { ...asked, max_size_used: 1024, processing: { width: 1024, height: 1820 } } });
    expect(acceptTakeMatte(small, { ...expect0, options: asked })).toMatchObject({ ok: true, value: { settings: { max_size_used: 1024, processing: { width: 1024, height: 1820 } } } });
    expect(acceptTakeMatte(good({ settings: { ...opts, max_size_used: 1024, processing: { width: 1024, height: 1820 } } }), expect0)).toMatchObject({ ok: false });
  });

  it("is refused without its stills, its models or its timing", () => {
    expect(acceptTakeMatte(good({ stills: good().stills.slice(0, 2) }), expect0)).toMatchObject({ ok: false, error: expect.stringMatching(/2 stills/) });
    expect(acceptTakeMatte(good({ stills: [good().stills[0], { ...good().stills[1], frame: 40 }, good().stills[2]] }), expect0)).toMatchObject({ ok: false, error: expect.stringMatching(/should show frame 48/) });
    expect(acceptTakeMatte(good({ model: { ...good().model, matanyone2: {} } }), expect0)).toMatchObject({ ok: false, error: expect.stringMatching(/MatAnyone2/) });
    expect(acceptTakeMatte(good({ model: { ...good().model, sam3: [] } }), expect0)).toMatchObject({ ok: false, error: expect.stringMatching(/SAM 3/) });
    expect(acceptTakeMatte(good({ seconds: {} }), expect0)).toMatchObject({ ok: false, error: expect.stringMatching(/how long/) });
    expect(acceptTakeMatte(null, expect0)).toMatchObject({ ok: false, error: "the worker sent no matte" });
  });

  it("is described on the matte asset: what it is of, the counts, the models and the settings, at $0", () => {
    const got = acceptTakeMatte(good({ extra: "dropped" }), expect0);
    if (!got.ok) throw new Error(got.error);
    const meta = matteMetadata(got.value, { id: "job-1", bucket: "project-exports" });
    expect(meta).toMatchObject({
      bucket: "project-exports",
      method_id: "take-matte",
      edit_render_id: "job-1",
      matte_of: TAKE,
      source_take_asset_id: TAKE,
      source_take_sha256: H("a"),
      frame_count: { take: 96, matte: 96 },
      cost_usd: 0,
      model: { matting: { name: "MatAnyone2", weights: { sha256: H("f") } }, first_frame: { name: "SAM 3" } },
    });
    expect(JSON.stringify(meta)).not.toMatch(/dropped|https?:/);
    expect(takeMatteSummary(got.value)).toMatch(/^matte: 96 frames \(the take's 96\), 2160x3840, full size/);
  });
});
