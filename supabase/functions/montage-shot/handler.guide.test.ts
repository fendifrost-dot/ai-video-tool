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
  SHOT_PLACE_RACKS,
  SHOT_PLACE_CAST,
  RACKS_ANCHOR,
  CAPTAIN_ANCHOR,
  ARCHER_REF,
  TERRACE_REF,
  SILENT,
  TAKE,
  USER,
  seed,
} from "./testWorld.ts";
import { GUIDE_UNPROVEN, GUIDE_WITH_HIM_IS_MASKED_IN } from "./guide.ts";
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

describe("montage-shot with a guide: a shot he is not in", () => {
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

  it("the only light the tool adds is the shot's own lighting entity; a place with none gets NO light line, never another video's winter hour", async () => {
    world(seed(), USER);
    // c050 names TERRACE_DAYLIGHT: its words are added, once, after the caller's action
    const lit = (await call(handler, { ...place(), dryRun: true })).json as Json;
    expect(lit.prompt.split("The light: ").length).toBe(2);
    expect(lit.prompt).toContain("long shadows on the paving. The light: Bright hard morning sun on a mountain terrace.");
    expect(lit.prompt).not.toContain(COLD_HOUR);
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
        "the clip is sent at 8 s and the guide is 6.04 s: the move may come back stretched or cut short (a 4 s take asked at 5 s came back stretched, 2 Oct 2026)",
        "the caller named method broll-without-him; this call is guide-to-seedance",
        "the caller expected $1.849; the list estimate is $3.883",
      ],
      expectedUsd: 1.849,
      estimateUsd: 3.883,
    });
    expect(a.settings.preflight).toEqual(a.preflight);
  });

  it("a guide with no trace on its record is still sent; the dry run and the job say nothing on it shows where it came from", async () => {
    const w = world(seed(), USER);
    const a = (await call(handler, { ...place({ guide: { assetId: GUIDE_BARE } }), dryRun: true })).json as Json;
    expect(a.ok).toBe(true);
    expect(a.guide).toMatchObject({ assetId: GUIDE_BARE, seconds: 6, sha256: null, setId: null, planRevision: null, editRenderId: null, madeBy: null });
    expect(a.settings.guide).toMatchObject({ assetId: GUIDE_BARE, bucket: "project-clips", sha256: null, setId: null, planRevision: null });
    const remark =
      "the guide's record has no built set id, no plan revision, no sha256: nothing on it shows it was rendered from the built set (any project video is accepted as a guide; check it is the shot's guide render)";
    expect(a.preflight.deviations).toEqual([remark]);
    expect(a.settings.preflight.deviations).toEqual([remark]);
    // any project video passes, his dressed take included: an advisory, never a refusal
    const take = (await call(handler, { ...place({ guide: { assetId: TAKE } }), dryRun: true })).json as Json;
    expect(take.ok).toBe(true);
    expect(take.preflight.deviations.some((d: string) => d.startsWith("the guide's record has no "))).toBe(true);
    // the guide with its trace carries no such line
    const traced = (await call(handler, { ...place(), dryRun: true })).json as Json;
    expect(traced.preflight.deviations).toEqual([]);
    // and the line is on the job row of a send
    const sent = await call(handler, place({ guide: { assetId: GUIDE_BARE } }));
    expect(sent.status).toBe(200);
    const job = w.writes.find((x) => x.table === "provider_jobs" && x.op === "insert");
    expect((job?.row as Json).request_payload_json.settings.preflight.deviations).toEqual([remark]);
  });

  it("seconds: 20 is sent as 15 and the dry run says both; seconds as text is refused in words", async () => {
    const w = world(seed(), USER);
    const a = (await call(handler, { ...place({}, { seconds: 20 }), dryRun: true })).json as Json;
    expect([a.seconds, a.request.duration]).toEqual([15, 15]);
    expect(a.preflight.deviations).toEqual([
      "20 s was asked; 15 s is sent: this lane renders whole seconds, 4 to 15, in one piece",
      "the clip is sent at 15 s and the guide is 6.04 s: the move may come back stretched or cut short (a 4 s take asked at 5 s came back stretched, 2 Oct 2026)",
    ]);
    expect(JSON.stringify(a)).not.toContain("asked at 15");
    const text = await call(handler, { ...place({}, { seconds: "9" }), dryRun: true });
    expect([text.status, text.json]).toEqual([
      400,
      { ok: false, error: "bad_seconds", detail: `seconds is a number (4 to 15), or left out for the guide's own length; "9" is not one. Nothing was sent.` },
    ]);
    expect([w.writes, w.sent]).toEqual([[], []]);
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
    // a shot he is in: told he is masked in
    expect(await ask({ projectId: P, shotId: SHOT_PERF, guide: { assetId: GUIDE }, continuous: { action: ACTION } })).toEqual([422, "guide_with_him_is_masked_in"]);
    expect(await ask({ projectId: P, shotId: SHOT_PERF, guide: { assetId: GUIDE }, continuous: { action: ACTION, mouth: "still" } })).toEqual([422, "guide_with_him_is_masked_in"]);
    expect(await ask(place({}, { withHim: true }))).toEqual([422, "guide_with_him_is_masked_in"]);
    expect(await ask(place({ reference: { assetId: SILENT } }))).toEqual([422, "guide_with_him_is_masked_in"]);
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
    expect(await ask(place({}, { seconds: "9" }))).toEqual([400, "bad_seconds"]);
    expect(await ask(place({}, { seconds: "9".repeat(100_000) }))).toEqual([400, "bad_seconds"]);
    expect([w.signed, w.writes, w.sent]).toEqual([[], [], []]);
    expect(told).toMatchSnapshot();
  });

  it("a shot he is in is masked in: one answer whatever his mouth does, and nothing is read, signed or sent", async () => {
    const w = world(seed(), USER);
    const said = async (body: Record<string, unknown>) => (await call(handler, { ...body, dryRun: true })).json;
    const maskedIn = { ok: false, error: "guide_with_him_is_masked_in", detail: GUIDE_WITH_HIM_IS_MASKED_IN };
    // a performance shot, nothing said about the mouth, or him asked for by name
    expect(await said({ projectId: P, shotId: SHOT_PERF, guide: { assetId: GUIDE }, continuous: { action: ACTION } })).toEqual(maskedIn);
    expect(await said({ projectId: P, shotId: SHOT_PERF, guide: { assetId: GUIDE }, continuous: { action: ACTION, withHim: true } })).toEqual(maskedIn);
    // his mouth asked at rest, either way of asking
    expect(await said({ projectId: P, shotId: SHOT_PERF, guide: { assetId: GUIDE }, continuous: { action: ACTION, mouth: "still" } })).toEqual(maskedIn);
    expect(await said({ projectId: P, shotId: SHOT_PERF, guide: { assetId: GUIDE }, mouth: "still", continuous: { action: ACTION } })).toEqual(maskedIn);
    // him put into a shot that is not a performance shot, and a silent reference clip of him
    expect(await said(place({}, { withHim: true }))).toEqual(maskedIn);
    expect(await said(place({}, { withHim: true, mouth: "still" }))).toEqual(maskedIn);
    expect(await said(place({ reference: { assetId: SILENT } }))).toEqual(maskedIn);
    expect(maskedIn.detail).toContain("queue_mask_in");
    expect(maskedIn.detail).not.toContain("ALTER");
    expect([w.signed, w.writes, w.sent]).toEqual([[], [], []]);
  });

  it("a guide that is not { assetId }: false, an empty string, an empty object and kin are refused, never read as no guide", async () => {
    const w = world(seed(), USER);
    for (const guide of [false, "", {}, 0, [], { assetId: "" }, { assetId: null }, true, 7]) {
      const r = await call(handler, { ...place({ guide }), dryRun: true });
      expect([JSON.stringify(guide), r.status, (r.json as Json).error]).toEqual([JSON.stringify(guide), 400, "bad_guide"]);
      expect((r.json as Json).ok).toBe(false);
      const sent = await call(handler, place({ guide }));
      expect([sent.status, (sent.json as Json).error]).toEqual([400, "bad_guide"]);
    }
    // a falsy guide with no continuous is told about continuous, as any guide is: it is never dropped in silence
    const montage = await call(handler, { projectId: P, shotId: SHOT_PLACE, guide: false, lines: "guards run in" });
    expect([montage.status, (montage.json as Json).error]).toEqual([400, "guide_needs_continuous"]);
    expect([w.signed, w.writes, w.sent]).toEqual([[], [], []]);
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

describe("montage-shot with a guide: scene continuity (Fendi, 13 Dec 2026)", () => {
  const racks = (over: Record<string, unknown> = {}, cont: Record<string, unknown> = {}) => ({
    projectId: P,
    shotId: SHOT_PLACE_RACKS,
    guide: { assetId: GUIDE },
    continuous: { action: ACTION, ...cont },
    ...over,
  });

  it("sends the picture of every location and prop the shot points at, with its words, and lists what it could not send", async () => {
    world(seed(), USER);
    const r = await call(handler, { ...racks(), dryRun: true });
    expect(r.status).toBe(200);
    const a = r.json as Json;
    // the board's override names the racks (once, though written twice); the spec names the place
    expect(a.continuity.used.map((c: Json) => [c.key, c.assetId, c.path])).toEqual([
      ["TERRACE", TERRACE_REF, "u/p/stills/terrace_wide.jpg"],
      ["WEAPON_RACKS", RACKS_ANCHOR, "u/p/stills/racks_anchor.jpg"],
    ]);
    expect(a.continuity.skipped).toEqual([{ key: "GONG", why: "the entity has no picture: set its approved asset or a reference" }]);
    expect(a.labels.slice(2).map((l: Json) => [l.label, l.path])).toEqual([
      ["@Image2", "u/p/stills/terrace_wide.jpg"],
      ["@Image3", "u/p/stills/racks_anchor.jpg"],
    ]);
    expect(a.prompt).toContain(
      "@Image3 is the two wooden weapon racks, the same in every shot of this video (Thin spears, crescent-blade halberds, glaives and one trident; Always full): exactly as this picture shows it, the same objects, the same number of them, in the same order and size; nothing swapped, added or left out unless the action says one is taken.",
    );
    expect(a.prompt).toContain("@Image2 is the place, the monastery terrace, the same in every shot of this video (Pale flagstones, a carved balustrade, prayer flags)");
    expect(a.settings.continuity).toEqual([
      { key: "TERRACE", assetId: TERRACE_REF },
      { key: "WEAPON_RACKS", assetId: RACKS_ANCHOR },
    ]);
  });

  it("puts the caller's own pictures first, so the numbers the action text uses do not move", async () => {
    world(seed(), USER);
    const r = await call(handler, { ...racks({}, { images: [{ assetId: PICTURE, as: "the guards' white tunics" }] }), dryRun: true });
    expect(r.status).toBe(200);
    const a = r.json as Json;
    expect(a.labels.slice(2).map((l: Json) => l.label + " " + l.path)).toEqual([
      "@Image2 u/p/refs/guards.png",
      "@Image3 u/p/stills/terrace_wide.jpg",
      "@Image4 u/p/stills/racks_anchor.jpg",
    ]);
  });

  const cast = (cont: Record<string, unknown> = {}) => ({
    projectId: P,
    shotId: SHOT_PLACE_CAST,
    guide: { assetId: GUIDE },
    continuous: { action: ACTION, ...cont },
  });
  const CAPTAIN_WORDS =
    "@Image3 is the guard captain, the same person in every shot of this video (A tall lean man, dark brown skin, a shaved head, a grey robe with a red sash; Carries one long straight-blade spear): the same face, skin tone, build, hair, clothes and weapon as this picture shows, in every frame; never swapped for another person.";

  it("sends each character the shot lists as its anchor picture, worded for a person, and says why the others were not sent (Fendi, 13 Dec 2026)", async () => {
    world(seed(), USER);
    const r = await call(handler, { ...cast(), dryRun: true });
    expect(r.status).toBe(200);
    const a = r.json as Json;
    // the place, then the board's characters (its list replaces the spec's archer), then the spec's props
    expect(a.continuity.used.map((c: Json) => [c.key, c.kind, c.assetId, c.path])).toEqual([
      ["TERRACE", "location", TERRACE_REF, "u/p/stills/terrace_wide.jpg"],
      ["CAPTAIN", "character", CAPTAIN_ANCHOR, "u/p/stills/captain_anchor.jpg"],
      ["WEAPON_RACKS", "prop", RACKS_ANCHOR, "u/p/stills/racks_anchor.jpg"],
    ]);
    expect(a.continuity.skipped).toEqual([
      { key: "FENDI", why: "the primary artist: his likeness comes from his face pictures and his takes, never from an entity's still" },
      { key: "TERRACE_DAYLIGHT", why: "a lighting entity: only locations, characters and props are sent as pictures here" },
    ]);
    expect(a.labels.slice(2).map((l: Json) => [l.label, l.path])).toEqual([
      ["@Image2", "u/p/stills/terrace_wide.jpg"],
      ["@Image3", "u/p/stills/captain_anchor.jpg"],
      ["@Image4", "u/p/stills/racks_anchor.jpg"],
    ]);
    expect(a.prompt).toContain(CAPTAIN_WORDS);
    expect(a.prompt).not.toContain("u/p/refs/guards.png");
    expect(a.settings.continuity).toEqual([
      { key: "TERRACE", assetId: TERRACE_REF },
      { key: "CAPTAIN", assetId: CAPTAIN_ANCHOR },
      { key: "WEAPON_RACKS", assetId: RACKS_ANCHOR },
    ]);
  });

  it("with no characters on the board, the spec's own list is sent: a character's first reference stands in for an anchor", async () => {
    const t = seed();
    const shot = t.shots.find((s) => s.id === SHOT_PLACE_CAST)!;
    shot.override_json = null;
    world(t, USER);
    const r = await call(handler, { ...cast(), dryRun: true });
    expect(r.status).toBe(200);
    const a = r.json as Json;
    expect(a.continuity.used.map((c: Json) => [c.key, c.assetId])).toEqual([
      ["TERRACE", TERRACE_REF],
      ["ARCHER", ARCHER_REF],
      ["WEAPON_RACKS", RACKS_ANCHOR],
    ]);
    expect(a.continuity.skipped).toEqual([]);
    expect(a.prompt).toContain(
      "@Image3 is the monk archer, the same person in every shot of this video (A short broad monk in saffron): the same face, skin tone, build, hair, clothes and weapon as this picture shows, in every frame; never swapped for another person.",
    );
  });

  it("characters count against the cap of 8 pictures after the place: one that does not fit is listed, never dropped silently", async () => {
    world(seed(), USER);
    const own = Array.from({ length: 7 }, (_, i) => ({ assetId: PICTURE, as: `the guards' white tunics, view ${i + 1}` }));
    const r = await call(handler, { ...cast({ images: own }), dryRun: true });
    expect(r.status).toBe(200);
    const a = r.json as Json;
    expect(a.continuity.used.map((c: Json) => c.key)).toEqual(["TERRACE"]);
    expect(a.continuity.skipped).toEqual([
      { key: "CAPTAIN", why: "no room: at most 8 pictures after the place" },
      { key: "WEAPON_RACKS", why: "no room: at most 8 pictures after the place" },
      { key: "FENDI", why: "the primary artist: his likeness comes from his face pictures and his takes, never from an entity's still" },
      { key: "TERRACE_DAYLIGHT", why: "a lighting entity: only locations, characters and props are sent as pictures here" },
    ]);
    expect(a.labels.slice(2)).toHaveLength(8);
    expect(a.prompt).not.toContain("the guard captain");
    expect(a.settings.continuity).toEqual([{ key: "TERRACE", assetId: TERRACE_REF }]);
  });

  it("a shot that points at nothing is sent exactly as before", async () => {
    world(seed(), USER);
    const r = await call(handler, { ...place(), dryRun: true });
    expect(r.status).toBe(200);
    const a = r.json as Json;
    expect(a.continuity).toBeUndefined();
    expect(a.prompt).toBe(PLACE_PROMPT);
  });
});
