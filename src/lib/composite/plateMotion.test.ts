import { describe, expect, it } from "vitest";
import type { MediaAsset } from "@/lib/storyboard/media";
import {
  PLATE_EVENT_MAX,
  PLATE_MODELS,
  PLATE_MOTION_ROUTE,
  plateModelOf,
  plateMotionPrompt,
  animatePlate,
  composePlateMotionRequest,
  findLivePlateJob,
  planPlateMotion,
  plateMotionSettings,
} from "./plateMotion";

const asset = (over: Partial<MediaAsset>): MediaAsset => ({
  id: "a",
  assetType: "generated_image",
  footageRole: null,
  bucket: "project-references",
  path: "u/p/worlds/plate_x_1.png",
  playback: null,
  name: "plate_x_1.png",
  mime: "image/png",
  isVideo: false,
  isImage: true,
  durationSeconds: null,
  shotId: null,
  sourceTool: "xai",
  providerJobId: null,
  createdAt: "2026-10-15T00:00:00Z",
  plate: { kind: "still", sceneTitle: "79th & Lafayette", shotLabel: "plate_x", usable: true, stillAssetId: null },
  ...over,
});

describe("a scene still with its own people (v5)", () => {
  const cast = asset({
    id: "scene-1",
    path: "u/p/worlds/scene_oak_street_1.png",
    plate: { kind: "still", sceneTitle: "Oak Street, the chase", shotLabel: "scene_oak_street", usable: true, stillAssetId: null, cast: true },
  });
  it("lets the people in the picture act, keeps them the same, and lets the camera follow", () => {
    const r = planPlateMotion({ still: cast, assets: [cast], event: "they sprint out of the store, the guard behind them" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.cast).toBe(true);
    expect(r.plan.prompt.startsWith("they sprint out of the store, the guard behind them — it plays out fully")).toBe(true);
    expect(r.plan.prompt).toContain("the same faces, the same clothes, the same things in their hands; nobody new appears");
    expect(r.plan.prompt).toContain("handheld news camera");
    expect(r.plan.prompt).not.toContain("Locked-off camera");
    expect(r.plan.prompt).not.toContain("centre foreground");
    expect(plateMotionSettings({ still: cast, seconds: 5, prompt: r.plan.prompt, event: r.plan.event }).cast).toBe(true);
  });
  it("an empty plate keeps the locked-off camera and the empty centre", () => {
    const p = plateMotionPrompt("a horse gallops by");
    expect(p).toContain("Locked-off camera");
    expect(p).toContain("The centre foreground stays empty");
    expect(plateMotionPrompt("a horse gallops by", false)).toBe(p);
  });
});

describe("planPlateMotion", () => {
  it("animates a realism still and prices five seconds of the default (Seedance); a moving plate is not animated again", () => {
    const still = asset({ id: "still-1" });
    const r = planPlateMotion({ still, assets: [still] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.seconds).toBe(5);
    expect(r.plan.cost.usd).toBeCloseTo(3.259, 3);
    expect(r.plan.model).toBe("seedance-2.5-i2v");
    expect(r.plan.option.id).toBe(PLATE_MODELS[0].id);
    expect(r.plan.existing).toEqual([]);
    const video = asset({ id: "v1", isImage: false, isVideo: true, bucket: "project-clips", path: "u/p/j/generated_higgsfield_x.mp4", plate: { kind: "video", sceneTitle: "79th & Lafayette", shotLabel: "plate_x", usable: true, stillAssetId: "still-1" } });
    expect(planPlateMotion({ still: video, assets: [still, video] })).toMatchObject({ ok: false, why: expect.stringMatching(/realism plate/) });
    const again = planPlateMotion({ still, assets: [still, video] });
    expect(again.ok && again.plan.existing.map((a) => a.id)).toEqual(["v1"]);
    expect(planPlateMotion({ still: null, assets: [] })).toMatchObject({ ok: false, why: expect.stringMatching(/no plate/) });
  });
});

describe("the model picker (Fendi, 8 Dec 2026: every model we have, the user picks)", () => {
  it("offers Seedance, Wan 3, Kling, Gemini Veo and Grok, each priced and routed to its own endpoint", () => {
    const labels = PLATE_MODELS.map((m) => m.label).join(" | ");
    for (const name of ["Seedance", "Wan 3", "Kling", "Veo", "Grok"]) expect(labels).toContain(name);
    expect(new Set(PLATE_MODELS.map((m) => m.id)).size).toBe(PLATE_MODELS.length);
    expect(plateModelOf("nope").id).toBe(PLATE_MODELS[0].id);
    expect(plateModelOf(null).id).toBe(PLATE_MODELS[0].id);
    expect(plateModelOf("grok-imagine-video").look).toMatch(/fantasy/);
    const still = asset({ id: "still-1" });
    const kling = planPlateMotion({ still, assets: [still], modelId: "kling-2.5-turbo-pro-i2v" });
    expect(kling.ok && kling.plan.cost.usd).toBeCloseTo(0.35, 3);
    const veo = planPlateMotion({ still, assets: [still], modelId: "veo-3.1" });
    expect(veo.ok && veo.plan.seconds).toBe(8);
    expect(veo.ok && veo.plan.cost.text).toMatch(/Gemini Veo 3\.1/);
  });

  it("sends each model to its own endpoint and provider, with the project's frame where the model takes one", () => {
    const veo = composePlateMotionRequest({ prompt: "P", stillUrl: "https://x/s.png", seconds: 8, projectId: "proj", option: plateModelOf("veo-3.1"), aspect: "4:5" });
    expect(veo.endpoint).toBe("video-providers-veo-generate");
    expect(veo.provider).toBe("veo");
    expect(veo.body).toMatchObject({ modelVariant: "veo-3.1-generate-001", aspectRatio: "9:16", resolution: "1080p", duration: 8, generateAudio: false });
    const grok = composePlateMotionRequest({ prompt: "P", stillUrl: "https://x/s.png", seconds: 5, projectId: "proj", option: plateModelOf("grok-imagine-video"), aspect: "16:9" });
    expect(grok.endpoint).toBe("video-providers-grok-generate");
    expect(grok.provider).toBe("grok");
    expect(grok.body).toMatchObject({ modelVariant: "grok-imagine-video", aspectRatio: "16:9" });
    const wan = composePlateMotionRequest({ prompt: "P", stillUrl: "https://x/s.png", seconds: 5, projectId: "proj", option: plateModelOf("wan-3.0-i2v") });
    expect(wan.endpoint).toBe("video-providers-higgsfield-model");
    expect(wan.body).toMatchObject({ modelVariant: "wan-3.0-i2v", resolution: "1080p", generate_audio: false });
    const s = plateMotionSettings({ still: asset({ id: "still-1" }), seconds: 8, prompt: "P", option: plateModelOf("veo-3.1") });
    expect(s).toMatchObject({ model: "veo-3.1-generate-001", model_id: "veo-3.1", provider: "veo" });
  });
});

describe("the request and the job's settings", () => {
  it("is image-to-video of the still with a locked-off camera, no shot on the job, and the still named for the server", () => {
    const req = composePlateMotionRequest({ prompt: "P", stillUrl: "https://x/still.png", seconds: 5, projectId: "proj" });
    expect(req.endpoint).toBe("video-providers-higgsfield-model");
    expect(req.body).toEqual({ promptText: "P", mode: "image_to_video", modelVariant: "seedance-2.5-i2v", referenceImageUrl: "https://x/still.png", duration: 5, avt_project_id: "proj", resolution: "1080p", generate_audio: false });
    const s = plateMotionSettings({ still: asset({ id: "still-1" }), seconds: 5, prompt: "P" });
    expect(s.route).toBe(PLATE_MOTION_ROUTE);
    expect(s.plate).toEqual({ still_asset_id: "still-1", still_path: "u/p/worlds/plate_x_1.png", scene_title: "79th & Lafayette", shot_label: "plate_x" });
    expect(String(s.prompt)).not.toMatch(/^$/);
  });

  it("finds a running animation of the same still and ignores other jobs", () => {
    const rows = [
      { id: "1", status: "running", finalized_at: null, request_payload_json: { settings: { route: PLATE_MOTION_ROUTE, plate: { still_asset_id: "still-1" } } } },
      { id: "2", status: "running", finalized_at: null, request_payload_json: { settings: { route: "dressed", plate: { still_asset_id: "still-1" } } } },
      { id: "3", status: "succeeded", finalized_at: "x", request_payload_json: { settings: { route: PLATE_MOTION_ROUTE, plate: { still_asset_id: "still-2" } } } },
    ];
    expect(findLivePlateJob(rows, "still-1")?.id).toBe("1");
    expect(findLivePlateJob(rows, "still-2")).toBeNull();
  });
});

describe("animatePlate", () => {
  const plan = () => {
    const r = planPlateMotion({ still: asset({ id: "still-1" }), assets: [] });
    if (!r.ok) throw new Error(r.why);
    return r.plan;
  };

  it("a dry run sends nothing and names the links instead of signing them", async () => {
    const r = await animatePlate({ projectId: "proj", variationId: null, plan: plan(), dryRun: true });
    expect(r.dryRun).toBe(true);
    if (!r.dryRun) return;
    expect(r.request.body.referenceImageUrl).toMatch(/^<signed project-references\//);
    expect(r.settings.route).toBe(PLATE_MOTION_ROUTE);
  });

  it("refuses a second animation of a still that is already running — nothing inserted, nothing sent", async () => {
    const calls: string[] = [];
    const deps = {
      userId: "u",
      sign: async () => "https://signed",
      generateStills: async () => ({ ok: false }),
      insertJob: async () => {
        calls.push("insert");
        return "row";
      },
      updateJob: async () => {
        calls.push("update");
      },
      callProxy: async () => {
        calls.push("proxy");
        return {};
      },
    };
    const lookups = { livePlateRows: async () => [{ id: "1", status: "queued", finalized_at: null, request_payload_json: { settings: { route: PLATE_MOTION_ROUTE, plate: { still_asset_id: "still-1" } } } }] };
    await expect(animatePlate({ projectId: "proj", variationId: null, plan: plan() }, deps, lookups)).rejects.toThrow(/already being animated/);
    expect(calls).toEqual([]);
  });
});

describe("the absurd event", () => {
  it("is added to the prompt in the street, never the centre, bounded, and recorded on the plan and the job", () => {
    const still = asset({ id: "still-1" });
    const plain = planPlateMotion({ still, assets: [] });
    expect(plain.ok && plain.plan.event).toBeNull();
    expect(plain.ok && plain.plan.prompt).toBe(plateMotionPrompt(null));
    const r = planPlateMotion({ still, assets: [], event: "  a riderless white horse gallops down the expressway between the cars.  " });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.event).toBe("a riderless white horse gallops down the expressway between the cars.");
    // the record and the prompt say the same thing, whatever the whitespace typed
    const messy = planPlateMotion({ still, assets: [], event: "a   horse\n\n gallops   " + "z".repeat(500) });
    expect(messy.ok && messy.plan.event!.startsWith("a horse gallops z")).toBe(true);
    expect(messy.ok && messy.plan.prompt.startsWith(`${messy.plan.event} — this is the one thing`)).toBe(true);
    expect(r.plan.prompt).toContain("Locked-off camera");
    // the event leads, and the base no longer forbids "added objects" when one is asked for (v3)
    expect(r.plan.prompt.startsWith("a riderless white horse gallops down the expressway between the cars — this is the one thing")).toBe(true);
    expect(r.plan.prompt).toContain("never in the centre foreground");
    expect(r.plan.prompt).not.toContain("no added objects");
    expect(plateMotionPrompt(null)).toContain("no added objects");
    const long = planPlateMotion({ still, assets: [], event: "x".repeat(1000) });
    expect(long.ok && long.plan.event!.length).toBe(PLATE_EVENT_MAX);
    const s = plateMotionSettings({ still, seconds: 5, prompt: r.plan.prompt, event: r.plan.event });
    expect(s.event).toBe(r.plan.event);
    expect(s.version).toBe("plate-motion-v5-2026-10-17");
    // v4: the life is only what belongs to the place — v3's "cars and buses pass along the street" put a bus on a platform
    expect(r.plan.prompt).toContain("only what belongs to it");
    expect(r.plan.prompt).toContain("no vehicle where there is no road");
    expect(r.plan.prompt).not.toContain("pass along the street");
  });
});
