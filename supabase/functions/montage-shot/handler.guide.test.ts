// @vitest-environment node
/**
 * montage-shot with `guide`: the whole function, booted over an in-memory store (testHarness.ts). No network, no
 * provider, nothing signed for real. What is proved here is what the function ASKS FOR; what Seedance makes of a
 * guide is learned on a paid draft and nowhere else.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { bootMontageShot, call, world, type Handler } from "./testHarness.ts";
import {
  GUIDE,
  GUIDE_BARE,
  GUIDE_LONG,
  GUIDE_NO_LENGTH,
  GUIDE_REJECTED,
  GUIDE_SHA,
  NOT_MINE,
  P,
  PICTURE,
  SET,
  SHOT_PERF,
  SHOT_PLACE,
  SHOT_PLACE_NO_LIGHT,
  SILENT,
  USER,
  seed,
} from "./testWorld.ts";
import { GUIDE_PERFORMANCE_GOES_TO_ALTER, GUIDE_UNPROVEN } from "./guide.ts";
import { COLD_HOUR } from "../_shared/continuousPrompt.ts";

let handler: Handler;
beforeAll(async () => {
  handler = await bootMontageShot();
}, 60_000);

const ACTION =
  "Six guards in grey robes run in from the left gate; each one pulls a staff off the rack in his own time, none in step, and turns to face the hall. Hard morning sun from the right, long shadows on the paving";

/** The whole prompt of a guided shot of the terrace (c050, whose lighting entity is TERRACE_DAYLIGHT), to the last word. */
const PLACE_PROMPT =
  "@Video1 is a previs of this shot, rendered from a rough 3D scene. It is the layout, not the picture: follow it for the camera path from the first frame to the last, the framing at every moment of the move, where each figure is and how each one travels, and the timing of all of it. " +
  "One continuous take, 6 seconds: a single unbroken shot — no cuts, no edits, no scene change, no fade, no flash, no second angle, from the first frame to the last. " +
  "Copy nothing of how @Video1 looks: its plain surfaces, flat colours, stand-in figures and flat lighting are placeholders, and none of them is in the result. " +
  "The look of the place is @Image1's: its architecture, materials, colours, weather and light, in every frame. " +
  "What is in the shot, and who each stand-in figure of @Video1 is and what each one does, is this: Six guards in grey robes run in from the left gate; each one pulls a staff off the rack in his own time, none in step, and turns to face the hall. Hard morning sun from the right, long shadows on the paving. " +
  "The light: Bright hard morning sun on a mountain terrace. no dusk, no snow falling, no frost, no lamps. " +
  "Every frame is the same kind of picture as @Image1: never a previs, a 3D render or an animatic.";

const place = (over: Record<string, unknown> = {}, cont: Record<string, unknown> = {}) => ({
  projectId: P,
  shotId: SHOT_PLACE,
  guide: { assetId: GUIDE },
  continuous: { action: ACTION, ...cont },
  ...over,
});

type Json = Record<string, any>;

describe("montage-shot with a guide: a shot he does not perform in", () => {
  it("dry run, the place at 720p: the exact prompt, every reference by label and role, the cost with its arithmetic", async () => {
    const w = world(seed(), USER);
    const r = await call(handler, { ...place(), dryRun: true });
    expect(r.status).toBe(200);
    const a = r.json as Json;
    expect(a.prompt).toBe(PLACE_PROMPT);
    expect(a.request).toEqual({
      promptText: PLACE_PROMPT,
      mode: "reference_to_video",
      modelVariant: "seedance-2.5-reference",
      duration: 6,
      resolution: "720p",
      aspectRatio: "9:16",
      generate_audio: false,
      avt_user_id: USER.id,
      avt_project_id: P,
    });
    expect(a.mode).toBe("guided");
    expect(a.seconds).toBe(6);
    expect(a.labels.map((l: Json) => [l.label, l.kind, l.role])).toEqual([
      ["@Video1", "video", "the guide: the camera path, the framing, where each figure is and how it travels, the timing; nothing of its look"],
      ["@Image1", "image", "the place: the look of every frame"],
    ]);
    expect(a.labels[0]).toMatchObject({ assetId: GUIDE, path: "u/p/guides/c050_guide.mp4", seconds: 6.0417, billedSeconds: 6 });
    expect(a.labels[1].path).toBe("u/p/worlds/plate_terrace.png");
    // 921600 px x (6 s guide + 6 s out) x 24 / 1024 = 259,200 tokens; 259.2 x $0.0214 x 0.6 = $3.328
    expect(a.cost).toEqual({
      resolution: "720p",
      outputSeconds: 6,
      inputVideoSeconds: 6,
      pixels: 921600,
      tokens: 259200,
      usdPer1000Tokens: 0.0214,
      videoInputFactor: 0.6,
      usd: 3.328,
      rule: "tokens = ceil(pixels x (inputVideoSeconds + outputSeconds) x 24 / 1024); usd = tokens / 1000 x usdPer1000Tokens x videoInputFactor",
    });
    expect(a.estimateUsd).toBe(3.328);
    expect(a.estimateNote).toBeUndefined();
    expect(a.guide).toEqual({ assetId: GUIDE, path: "u/p/guides/c050_guide.mp4", seconds: 6.0417, sha256: GUIDE_SHA, setId: SET, planRevision: 7, editRenderId: a.guide.editRenderId, madeBy: "shot-guide" });
    expect(a.guide.editRenderId).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.unproven).toEqual([...GUIDE_UNPROVEN]);
    expect(a.advisory).toBe('guide-to-seedance is under "Needs confirmation" in VERIFIED_METHODS.md: no result made this way has been approved. The call proceeds.');
    expect(a.preflight).toEqual({ methodId: "guide-to-seedance", registry: "needs-confirmation: untested, no approved result", deviations: [], estimateUsd: 3.328 });
    expect(a.take).toBe(null);
    expect(a.broll).toBe(true);
    expect(a.note).toBe("nothing was sent, spent or written");
    // a dry run signs nothing, writes nothing, sends nothing
    expect([w.signed, w.writes, w.sent]).toEqual([[], [], []]);
    expect(r.json).toMatchSnapshot();
  });

  it("dry run at 480p: 115,290 tokens, $1.480, and the answer says the price was never charged", async () => {
    world(seed(), USER);
    const a = (await call(handler, { ...place({}, { resolution: "480p" }), dryRun: true })).json as Json;
    // 409920 px x 12 s x 24 / 1024 = 115,290 tokens; 115.29 x $0.0214 x 0.6 = $1.4803
    expect([a.cost.pixels, a.cost.tokens, a.cost.usd, a.estimateUsd, a.request.resolution]).toEqual([409920, 115290, 1.48, 1.48, "480p"]);
    expect(a.estimateNote).toBe("480p: the published token rule, never yet charged; an estimate, not a verified price");
    expect(a.preflight.deviations).toEqual(["480p: the published token rule, never yet charged on this route; an estimate, not a verified price"]);
    expect(a.settings.variant.resolution).toBe("480p");
  });

  it("dry run at 1080p keeps the note every 1080p estimate carries", async () => {
    world(seed(), USER);
    const a = (await call(handler, { ...place({}, { resolution: "1080p" }), dryRun: true })).json as Json;
    expect([a.cost.tokens, a.estimateUsd]).toEqual([583200, 8.188]);
    expect(a.estimateNote).toBe("1080p: the published token rule, never yet charged; an estimate, not a verified price");
  });

  it("a place with no light of its own gets NO light line: the winter hour of another video is never appended", async () => {
    world(seed(), USER);
    const a = (await call(handler, { ...place({ shotId: SHOT_PLACE_NO_LIGHT }), dryRun: true })).json as Json;
    expect(a.prompt).toBe(PLACE_PROMPT.replace("The light: Bright hard morning sun on a mountain terrace. no dusk, no snow falling, no frost, no lamps. ", ""));
    expect(a.prompt).not.toContain(COLD_HOUR);
    expect(a.prompt).not.toContain("The light:");
  });

  it("pictures after the place are @Image2 …, the camera words and seconds are the caller's, and the checklist records every difference", async () => {
    world(seed(), USER);
    const a = (
      await call(handler, {
        ...place(
          { methodId: "broll-without-him", preflight: { acknowledged: true, methodId: "broll-without-him", deviations: [], expectedUsd: 1.849, advisory: null } },
          { camera: "a slow crane down over the racks", endMotion: "the last guard still running out left", seconds: 8, images: [{ assetId: PICTURE, as: "the guards: they are these men" }] },
        ),
        dryRun: true,
      })
    ).json as Json;
    expect(a.prompt).toContain("in every frame. @Image2 is the guards: they are these men. What is in the shot");
    expect(a.prompt).toContain("The move in words, where the guide leaves a doubt: a slow crane down over the racks. On the last frames: the last guard still running out left. The light:");
    expect(a.prompt).toContain("One continuous take, 8 seconds:");
    expect(a.labels.map((l: Json) => l.label)).toEqual(["@Video1", "@Image1", "@Image2"]);
    expect(a.labels[2].role).toBe("the guards: they are these men");
    // 921600 x (6 + 8) x 24 / 1024 = 302,400 tokens; x 0.0214 x 0.6 = $3.883
    expect([a.cost.tokens, a.estimateUsd]).toEqual([302400, 3.883]);
    expect(a.settings.method_id).toBe("guide-to-seedance");
    expect(a.preflight).toEqual({
      acknowledged: true,
      advisory: null,
      methodId: "guide-to-seedance",
      registry: "needs-confirmation: untested, no approved result",
      deviations: [
        "the clip is asked at 8 s and the guide is 6.04 s: the move may come back stretched or cut short (a 4 s take asked at 5 s came back stretched, 2 Oct 2026)",
        "the caller named method broll-without-him; this call is guide-to-seedance",
        "the caller expected $1.849; the list estimate is $3.883",
      ],
      expectedUsd: 1.849,
      estimateUsd: 3.883,
    });
    expect(a.settings.preflight).toEqual(a.preflight);
  });

  it("a guide with no trace on its record is still sent; the trace is then its id and path", async () => {
    world(seed(), USER);
    const a = (await call(handler, { ...place({ guide: { assetId: GUIDE_BARE } }), dryRun: true })).json as Json;
    expect(a.guide).toMatchObject({ assetId: GUIDE_BARE, seconds: 6, sha256: null, setId: null, planRevision: null, editRenderId: null, madeBy: null });
    expect(a.settings.guide).toMatchObject({ assetId: GUIDE_BARE, bucket: "project-clips", sha256: null, setId: null, planRevision: null });
  });

  it("a performance shot can still have its place shot from a guide: withHim false", async () => {
    world(seed(), USER);
    const r = await call(handler, { projectId: P, shotId: SHOT_PERF, guide: { assetId: GUIDE }, continuous: { action: ACTION, withHim: false }, dryRun: true });
    expect(r.status).toBe(200);
    const a = r.json as Json;
    expect([a.mode, a.take, a.broll]).toEqual(["guided", null, true]);
    expect(a.labels.map((l: Json) => l.label)).toEqual(["@Video1", "@Image1"]);
    expect(a.lyrics).toBeUndefined();
  });

  it("send: ONE reference video, the guide; the job row carries the trace, the method and the checklist", async () => {
    const w = world(seed(), USER);
    const r = await call(handler, place({}, { images: [{ assetId: PICTURE, as: "the guards: they are these men" }] }));
    expect(r.status).toBe(200);
    expect(w.sent.length).toBe(1);
    const sent = w.sent[0] as { url: string; body: Json };
    expect(sent.url).toMatch(/\/functions\/v1\/proxy-provider-call$/);
    expect(sent.body.endpoint).toBe("video-providers-higgsfield-model");
    const b = sent.body.body as Json;
    expect(b.referenceVideoUrls).toEqual(["https://signed.local/edit-renders/u/p/guides/c050_guide.mp4?sig=stub"]);
    expect(b.referenceImageUrls.length).toBe(2);
    expect(b.referenceImageUrls[0]).toBe("https://signed.local/project-references/u/p/worlds/plate_terrace.png?sig=stub");
    expect(b).not.toHaveProperty("referenceAudioUrls");
    expect(b).not.toHaveProperty("referenceVideoUrl");
    expect([b.mode, b.modelVariant, b.duration, b.resolution, b.aspectRatio, b.generate_audio]).toEqual(["reference_to_video", "seedance-2.5-reference", 6, "720p", "9:16", false]);
    expect(b.promptText).toBe(PLACE_PROMPT.replace("in every frame. What", "in every frame. @Image2 is the guards: they are these men. What"));
    // the job row, written before the spend
    const insert = w.writes.find((x: Json) => x.table === "provider_jobs" && x.op === "insert") as Json;
    const settings = insert.row.request_payload_json.settings as Json;
    expect(settings.guide).toEqual({
      assetId: GUIDE,
      label: "@Video1",
      bucket: "edit-renders",
      path: "u/p/guides/c050_guide.mp4",
      seconds: 6.0417,
      billedSeconds: 6,
      sha256: GUIDE_SHA,
      setId: SET,
      planRevision: 7,
      editRenderId: settings.guide.editRenderId,
      madeBy: "shot-guide",
    });
    expect([settings.method_id, settings.route, settings.kind, settings.batchShotId, settings.alternate]).toEqual(["guide-to-seedance", "seedance_ref", "world", "c050_guided", true]);
    expect(settings.preflight.methodId).toBe("guide-to-seedance");
    expect(settings).not.toHaveProperty("sourceAssetId");
    expect(JSON.stringify(insert.row)).not.toContain("signed.local");
    expect({ answer: r.json, sent: w.sent, writes: w.writes, signed: w.signed }).toMatchSnapshot();
  });

  it("refusals, each in words, with nothing signed, written or sent", async () => {
    const w = world(seed(), USER);
    // every refusal, whole: the status and the words the caller reads (pinned beside this file)
    const told: Record<string, unknown> = {};
    const ask = async (body: Record<string, unknown>) => {
      const r = await call(handler, body);
      const j = r.json as Json;
      expect(j.ok).toBe(false);
      expect(Object.keys(j).sort()).toEqual(["detail", "error", "ok"]);
      told[`${Object.keys(told).length + 1} ${j.error}`] = { status: r.status, detail: j.detail };
      return [r.status, j.error];
    };
    // someone else's asset: the same answer as an id that does not exist
    expect(await ask(place({ guide: { assetId: NOT_MINE } }))).toEqual([404, "guide_not_found"]);
    expect(await ask(place({ guide: { assetId: "00000000-0000-4000-8000-00000000dead" } }))).toEqual([404, "guide_not_found"]);
    // an image given as a guide
    expect(await ask(place({ guide: { assetId: PICTURE } }))).toEqual([422, "guide_not_video"]);
    // a guide on a mode that cannot carry it: a montage (no continuous), with him or without
    expect(await ask({ projectId: P, shotId: SHOT_PLACE, guide: { assetId: GUIDE }, lines: "guards run in" })).toEqual([400, "guide_needs_continuous"]);
    expect(await ask({ projectId: P, shotId: SHOT_PERF, guide: { assetId: GUIDE } })).toEqual([400, "guide_needs_continuous"]);
    // a shot he performs in: told to use ALTER
    expect(await ask({ projectId: P, shotId: SHOT_PERF, guide: { assetId: GUIDE }, continuous: { action: ACTION } })).toEqual([422, "guide_performance_goes_to_alter"]);
    expect(await ask(place({}, { withHim: true }))).toEqual([422, "guide_performance_goes_to_alter"]);
    expect(await ask(place({ reference: { assetId: SILENT } }))).toEqual([422, "guide_performance_goes_to_alter"]);
    // the clip itself
    expect(await ask(place({ guide: { assetId: GUIDE_LONG } }))).toEqual([422, "guide_too_long"]);
    expect(await ask(place({ guide: { assetId: GUIDE_REJECTED } }))).toEqual([422, "guide_rejected"]);
    expect(await ask(place({ guide: { assetId: GUIDE_NO_LENGTH } }))).toEqual([422, "guide_length_unknown"]);
    expect(await ask(place({ guide: { assetId: "c050_guide" } }))).toEqual([400, "bad_guide"]);
    expect(await ask(place({ guide: "the guide" }))).toEqual([400, "bad_guide"]);
    // the words
    expect(await ask(place({}, { action: "" }))).toEqual([400, "missing_action"]);
    expect(await ask(place({}, { action: "a".repeat(1201) }))).toEqual([400, "line_too_long"]);
    expect(await ask(place({}, { resolution: "4k" }))).toEqual([400, "bad_resolution"]);
    expect([w.signed, w.writes, w.sent]).toEqual([[], [], []]);
    expect(told).toMatchSnapshot();
    const alter = (await call(handler, { projectId: P, shotId: SHOT_PERF, guide: { assetId: GUIDE }, continuous: { action: ACTION }, dryRun: true })).json as Json;
    expect(alter).toEqual({ ok: false, error: "guide_performance_goes_to_alter", detail: GUIDE_PERFORMANCE_GOES_TO_ALTER });
  });

  it("guide: null is no guide: the continuous take answers as it always did", async () => {
    world(seed(), USER);
    const cont = { camera: "a slow crane down", action: "Guards run in and take the staffs off the racks", endMotion: "the last guard running out left", seconds: 6 };
    const without = await call(handler, { projectId: P, shotId: SHOT_PLACE, continuous: cont, dryRun: true });
    const withNull = await call(handler, { projectId: P, shotId: SHOT_PLACE, continuous: cont, guide: null, dryRun: true });
    expect(withNull.json).toEqual(without.json);
    expect((without.json as Json).mode).toBe("continuous");
    expect(without.json).not.toHaveProperty("guide");
    expect(without.json).not.toHaveProperty("labels");
    expect(without.json).not.toHaveProperty("cost");
  });
});
