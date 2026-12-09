import { describe, expect, it } from "vitest";
import { clipAspect, planBrollMontage, planMontage, picturesAfterPlace, referencesForPreflight, wornPieces, type MontageInput } from "./plan.ts";
import {
  montagePrompt,
  planMontageScenes,
  seedanceAnglePrompt,
  restageKeep,
  montageRecord,
  footwearLine,
  NO_FEET,
  NEVER_WIDER,
  WAIST_UP,
  WHOLE_BODY,
  castLine,
  brollMontagePrompt,
  planShotMontageScenes,
  planBeatLockedScenes,
  DEFAULT_LOOK_SUFFIX,
  CALM_CAMERA,
  FIGHT_CAMERA,
  defaultMontageLines,
} from "../_shared/montagePrompt.ts";

/** c042 on 16 Oct 2026: the Mastic corner shot (73.8–75.28 s) and its dressed take (first frame at 73.5268 s, 4.004 s long). */
function c042(over: Partial<MontageInput> = {}): MontageInput {
  return {
    projectId: "764a63d2-93cd-44f3-905f-292f14ab2f51",
    userId: "3ca10935-8c3d-4479-9a0c-8bfe8050840c",
    aspect: "9:16",
    shot: {
      id: "928ff526-26d3-44cd-b9c9-299590524b9a",
      key: "c042",
      start: 73.8,
      end: 75.28,
      variationId: "358363e6",
      events: [],
      madeFrom: {
        treatment: "6826:kyok8p",
        sceneWrittenAt: "2026-10-15T03:43:41.979Z",
        shotUpdatedAt: null,
      },
    },
    take: {
      id: "6eea726d-a243-478a-8f4e-09f5b5665b77",
      bucket: "project-clips",
      path: "u/p/c07c8dc6/generated_higgsfield_71ff19f4-094.mp4",
      seconds: 4.003866,
      shows: null,
      sync: { offsetSeconds: 73.5268, driftPpm: 0 },
    },
    plate: {
      id: "0fe81de8-543b-40f7-9414-13a54537dd12",
      bucket: "project-references",
      path: "u/p/worlds/plate_redline_orcas_mvb5otjm_2.png",
      shotLabel: "plate_redline_orcas",
      sceneTitle: "Chicago, the corner",
    },
    ...over,
  };
}

const LINES = [
  "0-1.4 s: the orcas surface outside the window; he is not in it",
  "HARD CUT to him in profile by the window, rapping",
  "HARD CUT to a tight shot of one orca's eye",
  "3.2-4.0 s: HARD CUT to a low angle from the seats",
].join("\n");

describe("the montage request from the database's facts", () => {
  it("is the browser's request: the whole dressed take as the source, the scene's plate as the place, filed as an alternate on the shot", () => {
    const r = planMontage(c042({ lines: LINES }));
    if (!r.ok) throw new Error(r.detail);
    const p = r.plan;
    expect(p.seconds).toBe(4);
    expect(p.songStart).toBe(73.527);
    expect(p.lead).toBe(0.273);
    expect(p.estimateUsd).toBe(2.219);
    expect(p.thing).toBeNull();
    const scenes = planMontageScenes(LINES, 4);
    if (!scenes.ok) throw new Error(scenes.why);
    expect(p.scenes).toEqual(scenes.scenes);
    expect(p.prompt).toBe(
      seedanceAnglePrompt(montagePrompt(scenes.scenes), restageKeep({ shows: null })),
    );
    expect(p.body).toEqual({
      promptText: p.prompt,
      mode: "reference_to_video",
      modelVariant: "seedance-2.5-reference",
      duration: 4,
      resolution: "720p",
      aspectRatio: "9:16",
      generate_audio: false,
      avt_user_id: "3ca10935-8c3d-4479-9a0c-8bfe8050840c",
      avt_project_id: "764a63d2-93cd-44f3-905f-292f14ab2f51",
    });
    expect(p.body).not.toHaveProperty("referenceVideoUrls");
    const s = p.payload.settings as Record<string, unknown>;
    expect(p.payload.shotId).toBe("928ff526-26d3-44cd-b9c9-299590524b9a");
    expect(p.payload.referenceImagePath).toBe("u/p/worlds/plate_redline_orcas_mvb5otjm_2.png");
    expect(s.batchRun).toBe("storyboard");
    expect(s.batchShotId).toBe("c042_montage");
    expect(s.route).toBe("seedance_ref");
    expect(s.kind).toBe("angle");
    expect(s.alternate).toBe(true);
    expect(s.sourceAssetId).toBe("6eea726d-a243-478a-8f4e-09f5b5665b77");
    expect(s.sourcePath).toBe("u/p/c07c8dc6/generated_higgsfield_71ff19f4-094.mp4");
    expect(s.sourceWindow).toEqual([0, 4]);
    expect(s.sourceSeconds).toBe(4);
    expect(s.masterStart).toBe(73.527);
    expect(s.lookPreset).toBe("film_bar_v1");
    expect(s.variant).toEqual(montageRecord(scenes.scenes, null));
    expect(s.madeFrom).toEqual({
      treatment: "6826:kyok8p",
      sceneWrittenAt: "2026-10-15T03:43:41.979Z",
      shotUpdatedAt: null,
    });
  });

  it("the dialog's prefill when no lines are given, naming the thing in the plate", () => {
    const r = planMontage(
      c042({ plate: { ...c042().plate, shotLabel: "plate_79th_lafayette_bear_edge" } }),
    );
    if (!r.ok) throw new Error(r.detail);
    expect(r.plan.thing).toBe("the polar bear");
    expect(r.plan.scenes).toHaveLength(4);
    expect(r.plan.scenes[0].text).toMatch(/^the place: a wide shot with the polar bear in it/);
    expect(r.plan.scenes[3].text).toMatch(/the polar bear behind his shoulder/);
    expect(r.plan.prompt).toMatch(/HARD CUT to him in profile/);
    expect(r.plan.prompt).not.toMatch(/rapping straight to camera/);
  });

  it("the light goes in when the shot points at one", () => {
    const r = planMontage(c042({ lines: LINES, light: "sodium streetlight, cold and orange" }));
    if (!r.ok) throw new Error(r.detail);
    expect(r.plan.prompt).toContain("The light: sodium streetlight, cold and orange");
  });

  it("his shoes go after the place: named in the prompt before the light, recorded, and their picture listed for the I/O half", () => {
    const shoes = {
      id: "5a78f069-ca44-4e51-9320-9dedfeabc6dc",
      bucket: "wardrobe-refs",
      path: "u/a/prada_cream.jpg",
      label: "Prada America's Cup Sneakers - Cream (Raw White)",
      words: "cream soft rubber and silver-grey bike mesh",
    };
    const r = planMontage(c042({ lines: LINES, light: "sodium streetlight", footwear: shoes }));
    if (!r.ok) throw new Error(r.detail);
    const scenes = planMontageScenes(LINES, 4);
    if (!scenes.ok) throw new Error(scenes.why);
    expect(r.plan.prompt).toBe(
      seedanceAnglePrompt(
        [montagePrompt(scenes.scenes), footwearLine(shoes), "The light: sodium streetlight"].join(
          " ",
        ),
        restageKeep({ shows: null }),
      ),
    );
    expect(r.plan.footwear).toEqual(shoes);
    const s = r.plan.payload.settings as Record<string, unknown>;
    expect(s.extraImages).toEqual([{ bucket: "wardrobe-refs", path: "u/a/prada_cream.jpg" }]);
    expect(s.variant).toEqual(montageRecord(scenes.scenes, null, shoes));
    expect(r.plan.body).not.toHaveProperty("referenceImageUrls");
    const none = planMontage(c042({ lines: LINES }));
    if (!none.ok) throw new Error(none.detail);
    expect(none.plan.footwear).toBeNull();
    expect(none.plan.prompt).not.toContain("@Image2");
    expect(none.plan.payload.settings as Record<string, unknown>).not.toHaveProperty("extraImages");
  });

  it("the pieces he wears: the shot's own, else by its outfit mode", () => {
    expect(wornPieces({ wardrobe: { garments: ["a", "b"] } }, "YSL_JACKET")).toEqual({
      ids: ["a", "b"],
    });
    expect(wornPieces({ wardrobe: { garments: [] } }, "YSL_JACKET")).toEqual({
      outfitKey: "YSL_JACKET",
    });
    expect(wornPieces({}, "YSL_JACKET")).toEqual({ outfitKey: "YSL_JACKET" });
    expect(wornPieces({ wardrobe: { outfitMode: "none" } }, "YSL_JACKET")).toEqual({ none: true });
    expect(
      wornPieces(
        { wardrobe: { outfitMode: "exception", outfitKey: "YSL_BUBBLE_BUCKET" } },
        "YSL_JACKET",
      ),
    ).toEqual({ outfitKey: "YSL_BUBBLE_BUCKET" });
    expect(wornPieces({ wardrobe: { outfitMode: "exception" } }, "YSL_JACKET")).toEqual({
      none: true,
    });
    expect(wornPieces({}, null)).toEqual({ none: true });
  });

  it("refuses what the browser refuses, before any money moves", () => {
    const events = planMontage(c042({ shot: { ...c042().shot, events: [{ id: "e1" }] } }));
    expect(events.ok).toBe(false);
    if (!events.ok) expect(events.error).toBe("shot_has_timed_events");
    const partial = planMontage(
      c042({ take: { ...c042().take, sync: { offsetSeconds: 74.2, driftPpm: 0 } } }),
    );
    expect(partial.ok).toBe(false);
    if (!partial.ok) expect(partial.error).toBe("take_starts_after_shot");
    const short = planMontage(c042({ take: { ...c042().take, seconds: 1.2 } }));
    expect(short.ok).toBe(false);
    if (!short.ok) expect(short.error).toBe("take_ends_before_shot");
    const late = planMontage(
      c042({ take: { ...c042().take, sync: { offsetSeconds: 70, driftPpm: 0 }, seconds: 4.0 } }),
    );
    expect(late.ok).toBe(false);
    if (!late.ok) expect(late.error).toBe("take_ends_before_shot");
    const bad = planMontage(c042({ lines: "0-9 s: a window past the end" }));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toBe("scenes_refused");
    const many = planMontage(
      c042({ lines: Array.from({ length: 9 }, (_, i) => `scene ${i}`).join("\n") }),
    );
    expect(many.ok).toBe(false);
  });

  it("the frame is the project's, 4:5 going to the nearest the model has", () => {
    expect(clipAspect("9:16")).toBe("9:16");
    expect(clipAspect("16:9")).toBe("16:9");
    expect(clipAspect("1:1")).toBe("1:1");
    expect(clipAspect("4:5")).toBe("3:4");
    expect(clipAspect(null)).toBe("9:16");
  });
});

const SHOES = {
  id: "prada",
  bucket: "wardrobe-refs",
  path: "u/a/prada.jpg",
  label: "Prada America's Cup Sneakers - Cream (Raw White)",
  words: null,
};
const CAST = { id: "17ac4e3a", bucket: "project-references", path: "u/p/worlds/scene_oak_street_boosters_2.png" };

describe("a montage with his mouth still (b-roll with him; Fendi, 23 Oct 2026; 24 Oct: the same performance minus the lips)", () => {
  it("keeps the scenes, the place and the performance copy, drops only the lip sync, and records mouth: still", () => {
    const r = planMontage(c042({ lines: LINES, mouth: "still" }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const same = planMontage(c042({ lines: LINES }));
    if (!same.ok) throw new Error(same.detail);
    expect(r.plan.scenes).toEqual(same.plan.scenes);
    expect(r.plan.prompt).toContain("No lip sync and no lip movement: his lips stay closed and still and he never mouths the words");
    expect(r.plan.prompt).toContain("Re-shoot the exact same performance from a second camera");
    expect(r.plan.prompt).not.toContain("not a timeline to copy");
    expect(r.plan.prompt).not.toMatch(/mouth movements|rapping to camera|word for word/);
    expect(r.plan.prompt).toContain("in sync with @Video1");   // the performance is copied, only the lips are not
    expect(r.plan.prompt).toContain("never frozen, stiff or blank");
    expect(r.plan.prompt).toContain("Place him inside the environment of @Image1");
    expect(((r.plan.payload.settings as Record<string, unknown>).variant as Record<string, unknown>).mouth).toBe("still");
    expect("mouth" in ((same.plan.payload.settings as Record<string, unknown>).variant as Record<string, unknown>)).toBe(false);
    expect(same.plan.prompt).toContain("mouth movements are exactly @Video1's");
  });
});

describe("a silent clip as the source (Fendi, 24 Oct 2026: non-rapping footage for every b-roll shot with him)", () => {
  it("a clip placed with its first frame on the shot's first frame plans like a take: no lead, the shot's own song start, the plain performance copy", () => {
    // montage-shot's referenceClipOf: the clip's own song time does not matter — offset = the shot's start, no drift
    const r = planMontage(
      c042({
        lines: LINES,
        take: { id: "silent-1", bucket: "project-exports", path: "u/p/silent/c042_silent.mp4", seconds: 4.004, shows: null, sync: { offsetSeconds: 73.8, driftPpm: 0 } },
      }),
    );
    if (!r.ok) throw new Error(r.detail);
    expect(r.plan.lead).toBe(0);
    expect(r.plan.songStart).toBe(73.8);
    expect(r.plan.seconds).toBe(4);
    expect(r.plan.prompt).toContain("mouth movements are exactly @Video1's");   // without mouth: "silent" the plain copy applies
    expect(r.plan.prompt).not.toContain("No lip sync");
    const s = r.plan.payload.settings as Record<string, unknown>;
    expect(s.sourceAssetId).toBe("silent-1");
    expect(s.masterStart).toBe(73.8);
    // a clip shorter than the shot is refused like a short take
    const short = planMontage(c042({ lines: LINES, take: { id: "s", bucket: "b", path: "p.mp4", seconds: 1.2, shows: null, sync: { offsetSeconds: 73.8, driftPpm: 0 } } }));
    expect(short.ok).toBe(false);
    if (!short.ok) expect(short.error).toBe("take_ends_before_shot");
  });
  it("mouth: silent (what montage-shot sets for a reference clip): the performance copied whole, mouth included, no 'rapping', no still-mouth block", () => {
    const silentTake = { id: "silent-1", bucket: "project-exports", path: "u/p/silent/c042_silent.mp4", seconds: 4.004, shows: null, sync: { offsetSeconds: 73.8, driftPpm: 0 } };
    const r = planMontage(c042({ take: silentTake, mouth: "silent" }));   // no lines: the prefill, minus its "rapping"
    if (!r.ok) throw new Error(r.detail);
    expect(r.plan.prompt).toContain("@Video1 is the performer. Re-shoot the exact same performance from a second camera");
    expect(r.plan.prompt).toContain("@Video1 is a silent take: whenever he is on screen his movements and his expression are exactly @Video1's");
    expect(r.plan.prompt).toContain("his head, body, hands, eyes, expression and mouth move exactly as in @Video1");
    expect(r.plan.prompt).not.toMatch(/rapping|word for word|No lip sync|lips together/);
    expect(r.plan.prompt).toContain("Place him inside the environment of @Image1");
    expect(r.plan.scenes.map((s) => s.text).join(" ")).not.toContain("rapping");
    expect(((r.plan.payload.settings as Record<string, unknown>).variant as Record<string, unknown>).mouth).toBe("silent");
    // the director's own lines are kept as written
    const own = planMontage(c042({ take: silentTake, mouth: "silent", lines: LINES }));
    if (!own.ok) throw new Error(own.detail);
    expect(own.plan.scenes[1].text).toContain("rapping");
  });
  it("sync: loose (Fendi, 25 Oct 2026: the exact copy of a silent clip came out stiff): identity and wardrobe locked, the body followed loosely, nothing pinned", () => {
    const silentTake = { id: "silent-1", bucket: "project-exports", path: "u/p/silent/c042_silent.mp4", seconds: 4.004, shows: null, sync: { offsetSeconds: 73.8, driftPpm: 0 } };
    const r = planMontage(c042({ take: silentTake, mouth: "silent", sync: "loose", lines: LINES }));
    if (!r.ok) throw new Error(r.detail);
    expect(r.plan.prompt).toContain("@Video1 is him, at ease and not rapping. Shoot him from a second camera");
    expect(r.plan.prompt).toContain("@Video1 is a silent take of him, not rapping. He carries himself as he does there");
    expect(r.plan.prompt).toContain("loosely, as a second take of the same moment rather than a copy");
    // the face is exact (Fendi, 26 Oct 2026: a face told to be "alive and his own" came back "crazy … doesn't even look like me")
    expect(r.plan.prompt).toContain("His face is exactly @Video1's face at that same second: the same man, the same features, the same expression, his mouth at rest as it is there — the lips together, full and relaxed, never pressed, pursed, pulled thin or bunched — and no smile, no word, no new expression is added to it");
    expect(r.plan.prompt).toContain("Keep him identical to @Video1 — his face, skin and build, every piece of his wardrobe and everything he wears, exactly as in @Video1 — and his face and expression exactly @Video1's at the same moments, nothing added to them; nothing he wears changes during the take.");
    expect(r.plan.prompt).not.toMatch(/alive and his own|breathes, blinks/);
    // the body is not pinned: no beat-for-beat sync of head, body or hands, no still-mouth block, no re-shoot of "the exact same performance"
    expect(r.plan.prompt).not.toMatch(/head, body, hands|word for word|No lip sync|Re-shoot the exact same performance|movements and his expression are exactly/);
    expect((r.plan.prompt.match(/exactly/g) ?? []).length).toBe(3);   // the wardrobe lock, the face (block), the face (keep sentence)
    expect(r.plan.prompt).toContain("Place him inside the environment of @Image1");
    expect(r.plan.prompt).toContain(NO_FEET);
    const variant = (r.plan.payload.settings as Record<string, unknown>).variant as Record<string, unknown>;
    expect(variant.mouth).toBe("silent");
    expect(variant.sync).toBe("loose");
    // the exact copy stays the default, and loose without a silent reference is refused
    const exact = planMontage(c042({ take: silentTake, mouth: "silent", lines: LINES }));
    if (!exact.ok) throw new Error(exact.detail);
    expect(exact.plan.prompt).toContain("are exactly @Video1's at that same second");
    expect("sync" in ((exact.plan.payload.settings as Record<string, unknown>).variant as Record<string, unknown>)).toBe(false);
    for (const over of [{ sync: "loose" as const }, { sync: "loose" as const, mouth: "still" as const }]) {
      const bad = planMontage(c042({ lines: LINES, ...over }));
      expect(bad.ok).toBe(false);
      if (!bad.ok) expect(bad.error).toBe("loose_needs_silent_reference");
    }
  });
  it("face pictures (Fendi, 26 Oct 2026: 'you have so many images of my face in my tool you should be referencing'): sent after the place, the shoes and the cast, named by number, the mouth at rest", () => {
    const silentTake = { id: "silent-1", bucket: "project-exports", path: "u/p/silent/c042_silent.mp4", seconds: 4.004, shows: null, sync: { offsetSeconds: 73.8, driftPpm: 0 } };
    const FACES = [
      { id: "f-neutral", bucket: "artist-assets", path: "u/a/face_neutral.jpg", label: "neutral" },
      { id: "f-tql", bucket: "artist-assets", path: "u/a/face_three_quarter_left.jpg", label: "three_quarter_left" },
      { id: "f-tqr", bucket: "artist-assets", path: "u/a/face_three_quarter_right.jpg", label: "three_quarter_right" },
    ];
    // no shoes, no cast: the faces are @Image2–4
    const r = planMontage(c042({ take: silentTake, mouth: "silent", sync: "loose", lines: LINES, faces: FACES }));
    if (!r.ok) throw new Error(r.detail);
    expect(r.plan.prompt).toContain("@Image2, @Image3 and @Image4 are photographs of his face (neutral, three quarter left, three quarter right): he is this man, feature for feature");
    expect(r.plan.prompt).toContain("his mouth at rest is as in these photographs, the lips together, full and relaxed, never pressed, pursed, pulled thin or bunched");
    const s = r.plan.payload.settings as Record<string, unknown>;
    expect((s.extraImages as { bucket: string; path: string }[]).map((x) => x.path)).toEqual(FACES.map((f) => f.path));
    expect((s.variant as Record<string, unknown>).faces).toEqual(FACES.map((f) => ({ id: f.id, label: f.label })));
    // with shoes and a cast still first, the faces move to @Image4–6 and the cast stays @Image3
    const withAll = planMontage(c042({ take: silentTake, mouth: "silent", sync: "loose", lines: LINES, footwear: SHOES, cast: CAST, faces: FACES }));
    if (!withAll.ok) throw new Error(withAll.detail);
    expect(withAll.plan.prompt).toContain("The people in this place are the people in @Image3");
    expect(withAll.plan.prompt).toContain("@Image4, @Image5 and @Image6 are photographs of his face");
    expect(((withAll.plan.payload.settings as Record<string, unknown>).extraImages as unknown[]).length).toBe(5);
    // one picture reads singular
    const one = planMontage(c042({ take: silentTake, mouth: "silent", lines: LINES, faces: [FACES[0]] }));
    if (!one.ok) throw new Error(one.detail);
    expect(one.plan.prompt).toContain("@Image2 is a photograph of his face (neutral)");
    // none: nothing said, nothing recorded
    const none = planMontage(c042({ take: silentTake, mouth: "silent", lines: LINES }));
    if (!none.ok) throw new Error(none.detail);
    expect(none.plan.prompt).not.toContain("photograph");
    expect("faces" in ((none.plan.payload.settings as Record<string, unknown>).variant as Record<string, unknown>)).toBe(false);
    // all of his references (Fendi, 26 Oct 2026): the profiles, the glasses picture and his written identity
    const ALL = [
      ...FACES,
      { id: "f-spl", bucket: "artist-assets", path: "u/a/face_side_profile_left.jpg", label: "side_profile_left", kind: "face" as const },
      { id: "g-cazal", bucket: "wardrobe-refs", path: "u/a/glasses_cazal.jpeg", label: "glasses", kind: "glasses" as const },
    ];
    const all = planMontage(c042({ take: silentTake, mouth: "silent", sync: "loose", lines: LINES, faces: ALL, faceWords: { face: "Long oval face with a defined jawline. Medium-full lips with pronounced lower lip. ", eyewear: "Cazal MOD octagonal aviator frames, clear lenses.", rules: "glasses usually remain on; beard always connected and maintained; never overweight" } }));
    if (!all.ok) throw new Error(all.detail);
    expect(all.plan.prompt).toContain("@Image2, @Image3, @Image4 and @Image5 are photographs of his face (neutral, three quarter left, three quarter right, side profile left)");
    expect(all.plan.prompt).toContain("@Image6 is his glasses: he wears exactly these frames, never another pair.");
    expect(all.plan.prompt).toContain("His face, in words: Long oval face with a defined jawline. Medium-full lips with pronounced lower lip. His glasses: Cazal MOD octagonal aviator frames, clear lenses. Always: glasses usually remain on; beard always connected and maintained; never overweight.");
    expect(((all.plan.payload.settings as Record<string, unknown>).extraImages as { bucket: string }[]).map((x) => x.bucket)).toEqual(["artist-assets", "artist-assets", "artist-assets", "artist-assets", "wardrobe-refs"]);
    // a long written face is cut at a sentence end, never mid-word (the live prompt of 27 Oct 2026 ended "Facial.")
    const long = "Long oval face with defined angular jawline and narrow chin. High cheekbones with lean facial structure. Medium-width nose with narrow bridge and rounded tip. Deep-set almond-shaped dark brown eyes. Thick eyebrows with slight downward taper toward outer edges. Medium-full lips with pronounced lower lip. Facial proportions lean and elongated rather than wide or square. " + "Another sentence that pushes the text well past the limit of the line and then some more words. ".repeat(4);
    const cut = planMontage(c042({ take: silentTake, mouth: "silent", lines: LINES, faces: [FACES[0]], faceWords: { face: long } }));
    if (!cut.ok) throw new Error(cut.detail);
    const said = cut.plan.prompt.match(/His face, in words: ([^]*?)\. Keep (?:him|everything) identical/)?.[1] ?? "";
    expect(said.length).toBeGreaterThan(0);
    expect(said.length).toBeLessThanOrEqual(400);
    expect(said.endsWith("square") || said.endsWith("words")).toBe(true);
    expect(said).not.toMatch(/Facial$/);
  });
  it("motion (Fendi, 26 Oct 2026: 'we need more control over character movement'): still, calm or lively, loose only, body words only", () => {
    const silentTake = { id: "silent-1", bucket: "project-exports", path: "u/p/silent/c042_silent.mp4", seconds: 4.004, shows: null, sync: { offsetSeconds: 73.8, driftPpm: 0 } };
    const lively = planMontage(c042({ take: silentTake, mouth: "silent", sync: "loose", motion: "lively", lines: LINES }));
    if (!lively.ok) throw new Error(lively.detail);
    expect(lively.plan.prompt).toContain("@Video1 is him, in motion and not rapping. Shoot him from a second camera");
    expect(lively.plan.prompt).toContain("He is in motion the whole time he is on screen: he shifts his weight from foot to foot");
    expect(lively.plan.prompt).toContain("never a held pose, never a freeze; the handheld camera moves with him.");
    // the face stays the exact copy whatever the energy
    expect(lively.plan.prompt).toContain("His face is exactly @Video1's face at that same second");
    expect(((lively.plan.payload.settings as Record<string, unknown>).variant as Record<string, unknown>).motion).toBe("lively");
    const calm = planMontage(c042({ take: silentTake, mouth: "silent", sync: "loose", motion: "calm", lines: LINES }));
    if (!calm.ok) throw new Error(calm.detail);
    expect(calm.plan.prompt).toContain("@Video1 is him, at ease and not rapping");
    expect(calm.plan.prompt).toContain("He is never frozen: a breath, a shift of his weight");
    const still = planMontage(c042({ take: silentTake, mouth: "silent", sync: "loose", motion: "still", lines: LINES }));
    if (!still.ok) throw new Error(still.detail);
    expect(still.plan.prompt).toContain("He holds his position: only the small movement of a man standing");
    // no motion: nothing said, nothing recorded; motion without loose is refused
    const none = planMontage(c042({ take: silentTake, mouth: "silent", sync: "loose", lines: LINES }));
    if (!none.ok) throw new Error(none.detail);
    expect(none.plan.prompt).not.toMatch(/holds his position|never frozen|in motion the whole time/);
    expect("motion" in ((none.plan.payload.settings as Record<string, unknown>).variant as Record<string, unknown>)).toBe(false);
    const bad = planMontage(c042({ take: silentTake, mouth: "silent", motion: "lively", lines: LINES }));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toBe("motion_needs_loose");
  });
  it("framing (shot rule 7 as amended 27 Nov 2026): waist up unless the call asks for his whole body, never both", () => {
    const silentTake = { id: "silent-1", bucket: "project-exports", path: "u/p/silent/c042_silent.mp4", seconds: 4.004, shows: null, sync: { offsetSeconds: 73.8, driftPpm: 0 } };
    const waist = planMontage(c042({ take: silentTake, mouth: "silent", sync: "loose", motion: "lively", lines: LINES }));
    if (!waist.ok) throw new Error(waist.detail);
    // the default is word for word what it was: the three 17 Oct sentences, and no whole-body sentence
    expect(waist.plan.prompt).toContain(NEVER_WIDER);
    expect(waist.plan.prompt).toContain(NO_FEET);
    expect(waist.plan.prompt).toContain(WAIST_UP);
    expect(waist.plan.prompt).not.toContain(WHOLE_BODY);
    expect("framing" in ((waist.plan.payload.settings as Record<string, unknown>).variant as Record<string, unknown>)).toBe(false);
    const whole = planMontage(c042({ take: silentTake, mouth: "silent", sync: "loose", motion: "lively", lines: LINES, framing: "whole_body" }));
    if (!whole.ok) throw new Error(whole.detail);
    expect(whole.plan.prompt).toContain(WHOLE_BODY);
    expect(whole.plan.prompt).not.toContain(NEVER_WIDER);
    expect(whole.plan.prompt).not.toContain(NO_FEET);
    expect(whole.plan.prompt).not.toContain(WAIST_UP);
    expect(whole.plan.prompt).not.toMatch(/waist up or closer|never a full-body|Never show more of his body/);
    expect(((whole.plan.payload.settings as Record<string, unknown>).variant as Record<string, unknown>).framing).toBe("whole_body");
    // nothing else in the request moves: the same words apart from the framing sentences, the same job, the same price
    expect(whole.plan.prompt.replace(WHOLE_BODY, [NEVER_WIDER, NO_FEET, WAIST_UP].join(" "))).toBe(waist.plan.prompt);
    expect(whole.plan.body).toEqual({ ...waist.plan.body, promptText: whole.plan.prompt });
    expect(whole.plan.estimateUsd).toBe(waist.plan.estimateUsd);
    // the face stays the exact copy and the mouth at rest whatever the framing
    expect(whole.plan.prompt).toContain("His face is exactly @Video1's face at that same second");
    // on his rapping take too (the default sync): only the framing sentences change
    const rap = planMontage(c042({ lines: LINES, framing: "whole_body" }));
    if (!rap.ok) throw new Error(rap.detail);
    expect(rap.plan.prompt).toContain(WHOLE_BODY);
    expect(rap.plan.prompt).not.toContain(WAIST_UP);
  });
});

describe("the people of the scene, and no shots of his feet (17 Oct 2026)", () => {
  it("every montage asks for no shot of his shoes or feet", () => {
    const r = planMontage(c042({ lines: LINES }));
    if (!r.ok) throw new Error(r.detail);
    expect(r.plan.prompt).toContain(NO_FEET);
  });

  it("the cast still goes after the place and the shoes, named by its number, and is recorded", () => {
    const r = planMontage(c042({ lines: LINES, footwear: SHOES, cast: CAST }));
    if (!r.ok) throw new Error(r.detail);
    expect(r.plan.prompt).toContain(castLine(3));
    expect(r.plan.prompt.indexOf(footwearLine(SHOES))).toBeLessThan(r.plan.prompt.indexOf(castLine(3)));
    const settings = r.plan.payload.settings as Record<string, unknown>;
    expect(settings.extraImages).toEqual([
      { bucket: "wardrobe-refs", path: "u/a/prada.jpg" },
      { bucket: "project-references", path: CAST.path },
    ]);
    expect((settings.variant as Record<string, unknown>).cast).toEqual({ id: CAST.id });
  });

  it("a cast still that is the place is not sent twice: its people are @Image1's", () => {
    expect(picturesAfterPlace({ id: CAST.id }, null, CAST)).toEqual({ extra: [], castImage: 1, faceImage: 2 });
    expect(picturesAfterPlace({ id: "plate" }, null, CAST)).toEqual({
      extra: [{ bucket: "project-references", path: CAST.path }],
      castImage: 2,
      faceImage: 3,
    });
  });
});

describe("a montage of a shot he is not in (b-roll)", () => {
  const c002 = () => {
    const base = c042();
    return {
      projectId: base.projectId,
      userId: base.userId,
      aspect: "9:16",
      shot: { ...base.shot, key: "c002", start: 1.5, end: 2.98 },
      plate: {
        id: CAST.id,
        bucket: "project-references",
        path: CAST.path,
        shotLabel: "scene_oak_street_boosters",
        sceneTitle: "Oak Street, the chase",
      },
      cast: CAST,
    };
  };
  const BOOSTERS = "the doors burst open\nHARD CUT to a guard slipping\nHARD CUT to a hanger in the gutter";

  it("sends no take: the place and its people only, 4 s rendered, the lines in the shot's own seconds", () => {
    const r = planBrollMontage({ ...c002(), lines: BOOSTERS });
    if (!r.ok) throw new Error(r.detail);
    const p = r.plan;
    expect(p.seconds).toBe(4);
    expect(p.songStart).toBe(1.5);
    expect(p.lead).toBe(0);
    const scenes = planBeatLockedScenes(BOOSTERS, { renderSeconds: 4, shotIn: 0, shotOut: 1.48, beats: [] });
    if (!scenes || !scenes.ok) throw new Error("not planned");
    expect(p.scenes).toEqual(scenes.scenes);
    expect(p.prompt).toBe(`${brollMontagePrompt(scenes.scenes, 1)} ${DEFAULT_LOOK_SUFFIX}`);
    expect(p.prompt).not.toMatch(/@Video1/);
    expect(p.estimateUsd).toBe(1.849);
    expect(p.body).not.toHaveProperty("referenceVideoUrls");
    const settings = p.payload.settings as Record<string, unknown>;
    // never a take in sync: filed as a clip of the shot, unselected, at the shot's start
    expect(settings).not.toHaveProperty("sourceAssetId");
    expect(settings.alternate).toBe(true);
    expect(settings.masterStart).toBe(1.5);
    expect(settings).not.toHaveProperty("extraImages");
    expect(settings.variant).toEqual(
      montageRecord(scenes.scenes, null, null, { cast: CAST, broll: true, cutOn: { beats: 0, cuts: 2 } }),
    );
  });

  it("a single-shot B-roll uses the treatment's camera and does not cut the shot in half", () => {
    const camera =
      "locked-off or slow lateral wide, one unbroken 6.5 s take, no crash zooms or cuts. locked-off or slow lateral wide, one unbroken 6.5 s take, no crash zooms or cuts";
    const treatment =
      "THE UNBROKEN WIDE, 6.5 s, one take: guards against invaders across the courtyard, staffs and swords.";
    const base = c002();
    const r = planBrollMontage({
      ...base,
      shot: { ...base.shot, key: "D4", start: 75.79, end: 82.33 },
      lines: defaultMontageLines(null),
      singleShot: true,
      camera,
      purpose: "Fight through temple",
      treatment,
      references: [
        { id: base.plate.id, bucket: base.plate.bucket, path: base.plate.path, kind: "plate", label: "courtyard plate" },
        { id: "guards", bucket: "project-references", path: "u/p/worlds/guards.jpg", kind: "cast", label: "the guards" },
      ],
    });
    if (!r.ok) throw new Error(r.detail);
    expect(r.plan.scenes).toEqual([{ from: 0, to: 7, text: treatment }]);
    expect(r.plan.prompt).toContain("one unbroken 6.5 s take, no crash zooms or cuts");
    expect(r.plan.prompt.match(/one unbroken 6\.5 s take/g)).toHaveLength(1);
    expect(r.plan.prompt).toContain("@Image2 is the guards.");
    expect(r.plan.prompt).not.toMatch(/shaky handheld|news footage|found-footage|HARD CUT|3\.27/);
    expect(r.plan.references).toEqual(
      referencesForPreflight(base.plate, [
        { id: base.plate.id, bucket: base.plate.bucket, path: base.plate.path, kind: "plate", label: "courtyard plate" },
        { id: "guards", bucket: "project-references", path: "u/p/worlds/guards.jpg", kind: "cast", label: "the guards" },
      ]),
    );
    const settings = r.plan.payload.settings as { extraImages?: { path: string }[] };
    expect(settings.extraImages).toEqual([{ bucket: "project-references", path: "u/p/worlds/guards.jpg" }]);
    expect(r.plan.body).not.toHaveProperty("referenceImageUrls");
  });

  it("a fight with no camera sentence is punchy, and a calm shot is a slow push-in, each as one take", () => {
    const base = c002();
    const fight = planBrollMontage({
      ...base,
      singleShot: true,
      purpose: "Fight through temple",
      lines: "guards and invaders",
    });
    if (!fight.ok) throw new Error(fight.detail);
    expect(fight.plan.scenes).toHaveLength(1);
    expect(fight.plan.prompt).toContain(FIGHT_CAMERA);
    expect(fight.plan.prompt).not.toMatch(/shaky handheld|found-footage/);
    const calm = planBrollMontage({
      ...base,
      singleShot: true,
      purpose: "meditation on the terrace",
      lines: "the terrace in the morning",
    });
    if (!calm.ok) throw new Error(calm.detail);
    expect(calm.plan.scenes).toHaveLength(1);
    expect(calm.plan.prompt).toContain(CALM_CAMERA);
    expect(calm.plan.prompt).not.toMatch(/martial-arts|shaky handheld/);
  });

  it("refuses with no lines (there is no prefill for a place without him) and refuses timed events", () => {
    const none = planBrollMontage({ ...c002(), lines: " " });
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.error).toBe("lines_required");
    const timed = planBrollMontage({ ...c002(), lines: BOOSTERS, shot: { ...c002().shot, events: [{}] } });
    expect(!timed.ok && timed.error).toBe("shot_has_timed_events");
  });
});

describe("cut to the song: the montage's lines are cut on the song's beats", () => {
  it("a performance montage: the beats move onto the dressed take's clock and the cuts fall inside the shot", () => {
    // c042 plays 0.273–1.753 s of its dressed take (first frame at song 73.5268); 122 BPM beats on the song clock
    const beats = Array.from({ length: 12 }, (_, k) => 73.0 + k * 0.4918);
    const r = planMontage(c042({ lines: "the orcas\nhim in profile\nthe orca's eye", beats }));
    if (!r.ok) throw new Error(r.detail);
    const s = r.plan.scenes;
    expect(s[0].from).toBe(0);
    expect(s[2].to).toBe(4);
    expect(s[1].from).toBeGreaterThan(0.273);
    expect(s[2].from).toBeLessThan(1.753);
    const settings = r.plan.payload.settings as Record<string, unknown>;
    const cutOn = (settings.variant as Record<string, unknown>).cutOn as { beats: number; cuts: number };
    expect(cutOn.cuts).toBe(2);
    expect(cutOn.beats).toBeGreaterThanOrEqual(1);
  });

  it("lines with their own seconds are kept as written", () => {
    const r = planMontage(c042({ lines: LINES, beats: [73.6, 74.1] }));
    if (!r.ok) throw new Error(r.detail);
    const scenes = planMontageScenes(LINES, 4);
    if (!scenes.ok) throw new Error(scenes.why);
    expect(r.plan.scenes).toEqual(scenes.scenes);
  });
});

