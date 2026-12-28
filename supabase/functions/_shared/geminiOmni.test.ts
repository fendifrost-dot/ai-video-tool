import { describe, expect, it } from "vitest";
import {
  OMNI_CC_PROXY_KEY,
  OMNI_CC_URL_KEY,
  OMNI_MODEL,
  OMNI_RETIRED_MODEL,
  RUNWAY_OMNI_MODEL,
  buildOmniBody,
  interactionIdOf,
  interpretInteraction,
  isGeminiFileUri,
  isOmniJobId,
  omniJobId,
  omniStatusEnvelope,
  omniUsdPerSecond,
  omniVideoInputUsd,
  planOmniVideo,
  readOmniEnv,
  redactOmniBody,
  resolveOmniModel,
} from "./geminiOmni.ts";
import { RETIRED_VEO_MODEL, VEO_STANDARD_MODEL } from "./vertexVeo.ts";
import { statusFromEnvelope } from "./jobProgress.ts";
import { statusFromEnvelope as runnerStatus } from "../../../src/lib/worldBatch/runner.ts";

const img = { base64: "QUJD", mimeType: "image/png" as const };
const base = {
  model: OMNI_MODEL,
  prompt: "An engraved ice block drops onto a bar, single continuous shot.",
};

function plan(extra: Record<string, unknown> = {}) {
  const out = planOmniVideo({ ...base, ...extra });
  if (!out.ok) throw new Error(out.detail);
  return out.plan;
}

describe("Gemini Omni model id", () => {
  it("accepts only gemini-omni-1.2-flash", () => {
    expect(resolveOmniModel(OMNI_MODEL)).toEqual({ ok: true, model: OMNI_MODEL });
  });

  it.each([
    [OMNI_RETIRED_MODEL, "retired_omni_model"],
    [RUNWAY_OMNI_MODEL, "runway_model_on_google_route"],
    [VEO_STANDARD_MODEL, "unsupported_omni_model"],
    [RETIRED_VEO_MODEL, "unsupported_omni_model"],
    ["seedance-2.5-i2v", "unsupported_omni_model"],
    ["", "omni_model_required"],
  ])("refuses %s without rewriting it", (model, error) => {
    const out = planOmniVideo({ ...base, model });
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.error).toBe(error);
      expect(out.detail).toMatch(/[Nn]othing was sent/);
    }
  });

  it("refuses two different ids in model and modelVariant", () => {
    const out = planOmniVideo({ ...base, modelVariant: VEO_STANDARD_MODEL });
    expect(out).toMatchObject({ ok: false, error: "omni_model_conflict" });
  });
});

describe("planOmniVideo", () => {
  it("defaults to 8 s, 9:16, 720p text-to-video", () => {
    const p = plan();
    expect(p).toMatchObject({
      mode: "text_to_video",
      durationSeconds: 8,
      aspectRatio: "9:16",
      resolution: "720p",
    });
    expect(p.usdPerSecond).toBeCloseTo(0.0695, 4);
    expect(p.estimatedUsd).toBeCloseTo(0.556, 3);
  });

  it("prices each resolution from Google's tokens per second", () => {
    expect(omniUsdPerSecond("360p")).toBeCloseTo(0.0232, 4);
    expect(omniUsdPerSecond("720p")).toBeCloseTo(0.0695, 4);
    expect(omniUsdPerSecond("1080p")).toBeCloseTo(0.1043, 4);
    expect(omniUsdPerSecond("4k")).toBeCloseTo(0.2085, 4);
  });

  it("takes 3 to 15 whole seconds", () => {
    expect(plan({ duration: 3 }).durationSeconds).toBe(3);
    expect(plan({ duration: 15 }).durationSeconds).toBe(15);
    for (const duration of [2, 16, 8.5, "8"]) {
      expect(planOmniVideo({ ...base, duration })).toMatchObject({
        ok: false,
        error: "invalid_duration",
      });
    }
  });

  it("holds a start and end frame to 10 s", () => {
    expect(plan({ hasStart: true, hasEnd: true, duration: 10 }).mode).toBe("first_last_frame");
    expect(planOmniVideo({ ...base, hasStart: true, hasEnd: true, duration: 11 })).toMatchObject({
      ok: false,
      error: "invalid_duration",
    });
    expect(planOmniVideo({ ...base, hasEnd: true })).toMatchObject({
      ok: false,
      error: "end_without_start",
    });
  });

  it("names image-to-video and reference-to-video", () => {
    expect(plan({ hasStart: true, duration: 15 }).mode).toBe("image_to_video");
    expect(plan({ referenceCount: 6 }).mode).toBe("reference_to_video");
    expect(planOmniVideo({ ...base, referenceCount: 7 })).toMatchObject({
      ok: false,
      error: "too_many_references",
    });
    expect(planOmniVideo({ ...base, referenceCount: 1, hasStart: true })).toMatchObject({
      ok: false,
      error: "references_with_start_frame",
    });
  });

  it("holds an extension to 10 s a turn and 30 s in all, with no images", () => {
    expect(plan({ continues: true, duration: 10, continuesSeconds: 20 }).mode).toBe("extend");
    expect(planOmniVideo({ ...base, continues: true, duration: 12 })).toMatchObject({
      ok: false,
      error: "invalid_duration",
    });
    expect(
      planOmniVideo({ ...base, continues: true, duration: 8, continuesSeconds: 25 }),
    ).toMatchObject({ ok: false, error: "extend_too_long" });
    expect(planOmniVideo({ ...base, continues: true, hasStart: true })).toMatchObject({
      ok: false,
      error: "extend_with_images",
    });
  });

  it("plans a video edit for 3 to 15 s and prices the source clip input", () => {
    const p = plan({ hasVideo: true, duration: 15, videoInputSeconds: 8 });
    expect(p.mode).toBe("video_edit");
    expect(p.video).toBe(true);
    expect(p.durationSeconds).toBe(15);
    expect(p.videoInputSeconds).toBe(8);
    expect(omniVideoInputUsd(8)).toBeCloseTo(0.003156, 6);
    expect(p.estimatedUsd).toBeCloseTo(0.0695 * 15 + omniVideoInputUsd(8), 3);
    expect(p.priceNote).toMatch(/source clip input/);
    expect(plan({ hasVideo: true, duration: 3 }).mode).toBe("video_edit");
    expect(planOmniVideo({ ...base, hasVideo: true, duration: 16 })).toMatchObject({
      ok: false,
      error: "invalid_duration",
    });
    expect(planOmniVideo({ ...base, hasVideo: true, videoInputSeconds: 16 })).toMatchObject({
      ok: false,
      error: "video_too_long",
    });
  });

  it("keeps a video edit exclusive of frames and extension, and allows reference images", () => {
    expect(plan({ hasVideo: true, referenceCount: 2 }).mode).toBe("video_edit");
    expect(planOmniVideo({ ...base, hasVideo: true, hasStart: true })).toMatchObject({
      ok: false,
      error: "video_edit_with_frames",
    });
    expect(planOmniVideo({ ...base, hasVideo: true, hasStart: true, hasEnd: true })).toMatchObject({
      ok: false,
      error: "video_edit_with_frames",
    });
    expect(planOmniVideo({ ...base, hasVideo: true, continues: true })).toMatchObject({
      ok: false,
      error: "video_edit_with_extend",
    });
  });

  it("refuses an unknown aspect or resolution", () => {
    expect(planOmniVideo({ ...base, aspectRatio: "1:1" })).toMatchObject({
      ok: false,
      error: "invalid_aspect_ratio",
    });
    expect(planOmniVideo({ ...base, resolution: "2k" })).toMatchObject({
      ok: false,
      error: "invalid_resolution",
    });
    expect(plan({ resolution: "4K" }).resolution).toBe("4k");
  });
});

describe("buildOmniBody", () => {
  it("sends a text-to-video request in the background", () => {
    const body = buildOmniBody(
      plan({ duration: 6, aspectRatio: "16:9", resolution: "1080p" }),
      {},
      null,
    );
    expect(body).toEqual({
      model: OMNI_MODEL,
      input: base.prompt,
      response_format: { type: "video", aspect_ratio: "16:9", duration: "6s", resolution: "1080p" },
      background: true,
      store: true,
    });
  });

  it("puts the start frame first and names the task", () => {
    const body = buildOmniBody(plan({ hasStart: true }), { start: img }, null);
    expect(body.input).toEqual([
      { type: "image", data: "QUJD", mime_type: "image/png" },
      { type: "text", text: base.prompt },
    ]);
    expect(body.generation_config).toEqual({ video_config: { task: "image_to_video" } });
    expect(body.response_format).toMatchObject({ aspect_ratio: "9:16", duration: "8s" });
  });

  it("sends start then end for a first and last frame", () => {
    const end = { base64: "REVG", mimeType: "image/jpeg" as const };
    const body = buildOmniBody(
      plan({ hasStart: true, hasEnd: true, duration: 5 }),
      { start: img, end },
      null,
    );
    expect((body.input as { data?: string }[]).map((p) => p.data)).toEqual([
      "QUJD",
      "REVG",
      undefined,
    ]);
    expect(body.generation_config).toEqual({ video_config: { task: "image_to_video" } });
    expect(body.response_format).toMatchObject({ aspect_ratio: "9:16", duration: "5s" });
  });

  it("sends references as reference_to_video", () => {
    const body = buildOmniBody(plan({ referenceCount: 2 }), { references: [img, img] }, null);
    expect((body.input as unknown[]).length).toBe(3);
    expect(body.generation_config).toEqual({ video_config: { task: "reference_to_video" } });
    expect(body.response_format).toMatchObject({ aspect_ratio: "9:16", duration: "8s" });
  });

  it("sends a source video then the prompt as a video edit", () => {
    const clip = { base64: "AAAA", mimeType: "video/mp4" as const };
    const body = buildOmniBody(plan({ hasVideo: true, duration: 6 }), { video: clip }, null);
    expect(body.input).toEqual([
      { type: "video", data: "AAAA", mime_type: "video/mp4" },
      { type: "text", text: base.prompt },
    ]);
    expect(body.generation_config).toEqual({ video_config: { task: "edit" } });
    expect(body.response_format).toEqual({
      type: "video",
      resolution: "720p",
    });
    expect(body.response_format).not.toHaveProperty("duration");
    expect(body.response_format).not.toHaveProperty("aspect_ratio");
  });

  it("sends reference images after the source video on a video edit", () => {
    const clip = { base64: "AAAA", mimeType: "video/quicktime" as const };
    const body = buildOmniBody(
      plan({ hasVideo: true, referenceCount: 1 }),
      { video: clip, references: [img] },
      null,
    );
    expect(body.input).toEqual([
      { type: "video", data: "AAAA", mime_type: "video/quicktime" },
      { type: "image", data: "QUJD", mime_type: "image/png" },
      { type: "text", text: base.prompt },
    ]);
    expect(body.generation_config).toEqual({ video_config: { task: "edit" } });
    expect(body.response_format).toEqual({
      type: "video",
      resolution: "720p",
    });
    expect(body.response_format).not.toHaveProperty("duration");
    expect(body.response_format).not.toHaveProperty("aspect_ratio");
  });

  it("shows a dry-run video marker and redacts the bytes on a paid body", () => {
    const dry = buildOmniBody(
      plan({ hasVideo: true }),
      {
        video: {
          base64: "<video: asset ecb4f589-8607-49a6-8cb3-145f2e286df6>",
          mimeType: "video/mp4",
        },
      },
      null,
    );
    expect((dry.input as { data?: string }[])[0].data).toBe(
      "<video: asset ecb4f589-8607-49a6-8cb3-145f2e286df6>",
    );
    const paid = redactOmniBody(
      buildOmniBody(
        plan({ hasVideo: true }),
        { video: { base64: "A".repeat(400), mimeType: "video/mp4" } },
        null,
      ),
    );
    expect(JSON.stringify(paid)).not.toContain("AAAA");
    expect((paid.input as { data?: string }[])[0].data).toBe("<300 bytes>");
  });

  it("extends from the earlier interaction", () => {
    const body = buildOmniBody(plan({ continues: true, duration: 5 }), {}, "v1_abc");
    expect(body.previous_interaction_id).toBe("v1_abc");
    expect(body.generation_config).toEqual({ video_config: { task: "extend" } });
    expect(body.response_format).toMatchObject({ aspect_ratio: "9:16", duration: "5s" });
    expect(() => buildOmniBody(plan({ continues: true, duration: 5 }), {}, null)).toThrow();
  });

  it("keeps aspect_ratio and duration on response_format for every mode except video_edit", () => {
    const clip = { base64: "AAAA", mimeType: "video/mp4" as const };
    const cases: Array<{
      extra: Record<string, unknown>;
      media: Parameters<typeof buildOmniBody>[1];
      previous: string | null;
      duration: string | null;
    }> = [
      { extra: { duration: 6 }, media: {}, previous: null, duration: "6s" },
      {
        extra: { hasStart: true, duration: 7 },
        media: { start: img },
        previous: null,
        duration: "7s",
      },
      {
        extra: { hasStart: true, hasEnd: true, duration: 5 },
        media: { start: img, end: img },
        previous: null,
        duration: "5s",
      },
      {
        extra: { referenceCount: 1, duration: 9 },
        media: { references: [img] },
        previous: null,
        duration: "9s",
      },
      { extra: { continues: true, duration: 4 }, media: {}, previous: "v1_abc", duration: "4s" },
      {
        extra: { hasVideo: true, duration: 6 },
        media: { video: clip },
        previous: null,
        duration: null,
      },
    ];
    for (const c of cases) {
      const body = buildOmniBody(plan(c.extra), c.media, c.previous);
      expect(body.response_format).toMatchObject({ type: "video" });
      expect(body.response_format).toHaveProperty("resolution");
      if (c.duration) {
        expect(body.response_format).toMatchObject({
          aspect_ratio: "9:16",
          duration: c.duration,
        });
      } else {
        expect(body.response_format).toEqual({ type: "video", resolution: "720p" });
        expect(body.response_format).not.toHaveProperty("duration");
        expect(body.response_format).not.toHaveProperty("aspect_ratio");
      }
    }
  });

  it("refuses bytes that do not match the plan", () => {
    expect(() => buildOmniBody(plan({ hasStart: true }), {}, null)).toThrow();
    expect(() => buildOmniBody(plan({ referenceCount: 2 }), { references: [img] }, null)).toThrow();
    expect(() => buildOmniBody(plan({ hasVideo: true }), {}, null)).toThrow();
    expect(() =>
      buildOmniBody(plan(), { video: { base64: "AAAA", mimeType: "video/mp4" } }, null),
    ).toThrow();
  });

  it("redacts image bytes for a dry run", () => {
    const body = redactOmniBody(
      buildOmniBody(
        plan({ hasStart: true }),
        { start: { base64: "A".repeat(400), mimeType: "image/png" } },
        null,
      ),
    );
    expect(JSON.stringify(body)).not.toContain("AAAA");
    expect((body.input as { data?: string }[])[0].data).toBe("<300 bytes>");
  });
});

describe("job ids", () => {
  it("stores Google's interaction id behind a prefix", () => {
    const id = omniJobId("v1_ChdEZ-x.Y");
    expect(id).toBe("gemini-omni:v1_ChdEZ-x.Y");
    expect(isOmniJobId(id)).toBe(true);
    expect(interactionIdOf(id)).toBe("v1_ChdEZ-x.Y");
    expect(isOmniJobId("v1_ChdEZ")).toBe(false);
    expect(isOmniJobId("gemini-omni:../x")).toBe(false);
    expect(
      isOmniJobId(
        "projects/p/locations/us-central1/publishers/google/models/veo-3.1-generate-001/operations/1",
      ),
    ).toBe(false);
    expect(() => omniJobId("a/b")).toThrow();
  });
});

describe("interpretInteraction", () => {
  const finished = (content: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    id: "v1_x",
    status: "completed",
    model: OMNI_MODEL,
    object: "interaction",
    steps: [
      { type: "user_input" },
      { type: "thought" },
      { type: "model_output", content: [content] },
    ],
    ...extra,
  });

  it("reads inline base64", () => {
    expect(
      interpretInteraction(finished({ type: "video", mime_type: "video/mp4", data: "AAAA" })),
    ).toEqual({
      state: "succeeded",
      status: "completed",
      bytesBase64: "AAAA",
      uri: null,
      mimeType: "video/mp4",
    });
  });

  it("reads a file uri", () => {
    const uri = "https://generativelanguage.googleapis.com/v1beta/files/abc:download?alt=media";
    expect(interpretInteraction(finished({ type: "video", uri }))).toMatchObject({
      state: "succeeded",
      bytesBase64: null,
      uri,
    });
  });

  it("is running while in progress", () => {
    expect(interpretInteraction({ id: "v1_x", status: "in_progress" })).toEqual({
      state: "running",
      status: "in_progress",
    });
  });

  it("fails a completed interaction with no video", () => {
    expect(interpretInteraction(finished({ type: "text", text: "no" }))).toMatchObject({
      state: "failed",
    });
  });

  it("fails a clip from another model", () => {
    expect(
      interpretInteraction(
        finished({ type: "video", data: "AAAA" }, { model: VEO_STANDARD_MODEL }),
      ),
    ).toMatchObject({ state: "failed" });
  });

  it.each(["failed", "cancelled", "incomplete", "requires_action", "requires_continuation"])(
    "maps %s to failed",
    (status) => {
      const out = interpretInteraction({ id: "v1_x", status, error: { message: "safety filter" } });
      expect(out).toMatchObject({ state: "failed", status });
    },
  );

  it("keeps Google's own sentence", () => {
    expect(
      interpretInteraction({ status: "failed", error: { message: "The prompt was blocked." } }),
    ).toMatchObject({ message: "The prompt was blocked." });
  });

  it("refuses a body that is not an object", () => {
    expect(interpretInteraction("nope")).toMatchObject({ ok: false, error: "omni_bad_response" });
  });
});

describe("status envelope", () => {
  const id = "gemini-omni:v1_x";
  it("never carries bytes and reads the same in the server and the runner", () => {
    const states = [
      { state: "running", status: "in_progress" },
      { state: "failed", status: "failed", message: "no" },
      {
        state: "succeeded",
        status: "completed",
        bytesBase64: "AAAA",
        uri: null,
        mimeType: "video/mp4",
      },
    ] as const;
    const expected = ["running", "failed", "succeeded"];
    states.forEach((s, i) => {
      const env = omniStatusEnvelope(id, s);
      expect(JSON.stringify(env)).not.toContain("AAAA");
      expect(env.geminiOmni).toBe(true);
      expect(statusFromEnvelope(env)).toBe(expected[i]);
      expect(runnerStatus(env)).toBe(expected[i]);
    });
  });
});

describe("readOmniEnv", () => {
  it("names the missing Control Center secrets and never echoes them", () => {
    expect(readOmniEnv(() => undefined)).toMatchObject({
      ok: false,
      missing: [OMNI_CC_URL_KEY, OMNI_CC_PROXY_KEY],
    });
    expect(readOmniEnv(() => "  ")).toMatchObject({ ok: false });
    expect(
      readOmniEnv((n) =>
        n === OMNI_CC_URL_KEY
          ? "https://cc.example"
          : n === OMNI_CC_PROXY_KEY
            ? "k-123"
            : undefined,
      ),
    ).toEqual({
      ok: true,
      url: "https://cc.example",
      key: "k-123",
    });
  });
});

describe("isGeminiFileUri", () => {
  it("accepts only the Gemini API files path", () => {
    expect(
      isGeminiFileUri(
        "https://generativelanguage.googleapis.com/v1beta/files/abc:download?alt=media",
      ),
    ).toBe(true);
    expect(isGeminiFileUri("https://evil.example/v1beta/files/abc")).toBe(false);
    expect(isGeminiFileUri("http://generativelanguage.googleapis.com/v1beta/files/abc")).toBe(
      false,
    );
    expect(isGeminiFileUri("https://generativelanguage.googleapis.com/v1beta/models")).toBe(false);
  });
});
