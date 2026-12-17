import { describe, expect, it } from "vitest";
import {
  RETIRED_VEO_MODEL,
  VEO_FAST_MODEL,
  VEO_STANDARD_MODEL,
  VERTEX_ENV_OUTPUT_URI,
  VERTEX_ENV_PROJECT,
  VERTEX_ENV_SERVICE_ACCOUNT,
  buildPredictBody,
  gcsUriToHttps,
  interpretVertexOperation,
  isVertexOperationName,
  planVertexGenerate,
  readVertexEnv,
  resolveVeoModel,
  vertexStatusEnvelope,
} from "./vertexVeo.ts";

const imageUrl = "https://cdn.example/start.png";

function plan(over: Record<string, unknown> = {}) {
  return planVertexGenerate({
    modelVariant: VEO_STANDARD_MODEL,
    promptText: "The street keeps its own life.",
    referenceImageUrl: imageUrl,
    aspectRatio: "9:16",
    ...over,
  });
}

describe("Vertex Veo model choice", () => {
  it("sends the model the caller named", () => {
    const standard = plan();
    expect(standard.ok).toBe(true);
    if (!standard.ok) return;
    expect(standard.plan.model).toBe(VEO_STANDARD_MODEL);
    const fast = plan({ modelVariant: VEO_FAST_MODEL, resolution: "1080p", duration: 4 });
    expect(fast.ok).toBe(true);
    if (!fast.ok) return;
    expect(fast.plan.model).toBe(VEO_FAST_MODEL);
    expect(fast.plan.durationSeconds).toBe(4);
    expect(fast.plan.resolution).toBe("1080p");
  });

  it("accepts the short alias and records the canonical id", () => {
    expect(resolveVeoModel("veo-3.1")).toEqual({ ok: true, model: VEO_STANDARD_MODEL });
    expect(resolveVeoModel("veo-3.1-fast")).toEqual({ ok: true, model: VEO_FAST_MODEL });
    const planned = plan({ model: "veo-3.1", modelVariant: undefined });
    expect(planned.ok && planned.plan.model).toBe(VEO_STANDARD_MODEL);
  });

  it("refuses the retired preview id and does not rewrite it", () => {
    const retired = plan({ modelVariant: RETIRED_VEO_MODEL });
    expect(retired.ok).toBe(false);
    if (retired.ok) return;
    expect(retired.error).toBe("retired_veo_model");
    expect(retired.detail).toContain(VEO_STANDARD_MODEL);
    expect(retired.detail).not.toContain("rewritten to");
    expect(JSON.stringify(retired)).not.toContain(VEO_FAST_MODEL + " was sent");
  });

  it("refuses another model family instead of substituting Veo", () => {
    for (const model of ["seedance-2.5-i2v", "grok-imagine-video", "veo-2.0-generate-001", "veo-3.0-generate-001", "gemini-omni-flash"]) {
      const refused = plan({ modelVariant: model });
      expect(refused.ok, model).toBe(false);
      if (refused.ok) continue;
      expect(refused.error).toBe("unsupported_veo_model");
      expect(refused.detail).toContain(model);
    }
  });

  it("refuses a missing model and a conflict between two ids", () => {
    const missing = planVertexGenerate({ promptText: "A street.", referenceImageUrl: imageUrl });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error).toBe("veo_model_required");
    const conflict = plan({ model: VEO_FAST_MODEL });
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) expect(conflict.error).toBe("veo_model_conflict");
  });
});

describe("Vertex Veo request", () => {
  it("builds an image-to-video predict body for 9:16", () => {
    const planned = plan({ duration: 8, resolution: "720p", generateAudio: false, seed: 7 });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect(planned.plan.aspectRatio).toBe("9:16");
    expect(planned.plan.mode).toBe("image_to_video");
    expect(planned.plan.estimatedUsd).toBe(1.6);
    expect(planned.plan.personGeneration).toBe("allow_adult");
    const body = buildPredictBody(planned.plan, { base64: "aW1n", mimeType: "image/png" }, "gs://avt-veo/out/");
    expect(body.instances[0]).toEqual({
      prompt: "The street keeps its own life.",
      image: { bytesBase64Encoded: "aW1n", mimeType: "image/png" },
    });
    expect(body.parameters).toMatchObject({
      storageUri: "gs://avt-veo/out/",
      sampleCount: 1,
      aspectRatio: "9:16",
      resolution: "720p",
      durationSeconds: 8,
      personGeneration: "allow_adult",
      generateAudio: false,
      seed: 7,
    });
    expect(JSON.stringify(body)).not.toContain(RETIRED_VEO_MODEL);
  });

  it("prices fast 1080p with audio from the published list rate", () => {
    const planned = plan({ modelVariant: VEO_FAST_MODEL, resolution: "1080p", duration: 8, generateAudio: true });
    expect(planned.ok && planned.plan.estimatedUsd).toBe(0.96);
    expect(planned.ok && planned.plan.priceNote).toContain(VEO_FAST_MODEL);
  });

  it("refuses 4k and a duration Vertex does not list", () => {
    expect(plan({ resolution: "4k" }).ok).toBe(false);
    expect(plan({ duration: 5 }).ok).toBe(false);
    expect(plan({ aspectRatio: "1:1" }).ok).toBe(false);
  });
});

describe("Vertex operation polling", () => {
  const name = `projects/avt/locations/us-central1/publishers/google/models/${VEO_STANDARD_MODEL}/operations/op-1`;

  it("recognises a Vertex operation and reads a Cloud Storage result without keeping the bytes", () => {
    expect(isVertexOperationName(name)).toBe(true);
    expect(isVertexOperationName("models/veo-3.1-generate-preview/operations/x")).toBe(false);
    const interpreted = interpretVertexOperation({
      done: true,
      response: { videos: [{ gcsUri: "gs://avt-veo/out/sample_0.mp4", bytesBase64Encoded: "AAAA", mimeType: "video/mp4" }] },
    });
    expect(interpreted).toMatchObject({ state: "succeeded", gcsUri: "gs://avt-veo/out/sample_0.mp4" });
    if (!("state" in interpreted) || interpreted.state !== "succeeded") return;
    const envelope = vertexStatusEnvelope(name, interpreted);
    expect(envelope.status).toBe("succeeded");
    expect(envelope.vertexVeo).toBe(true);
    expect(envelope.model).toBe(VEO_STANDARD_MODEL);
    expect(envelope.resultUrl).toBe(gcsUriToHttps("gs://avt-veo/out/sample_0.mp4"));
    expect(JSON.stringify(envelope)).not.toContain("bytesBase64Encoded");
    expect(JSON.stringify(envelope)).not.toContain("AAAA");
  });

  it("keeps an inline clip out of the status envelope and surfaces a filter with no file", () => {
    const inline = interpretVertexOperation({
      done: true,
      response: { videos: [{ bytesBase64Encoded: "AAAA", mimeType: "video/mp4" }] },
    });
    expect(inline).toMatchObject({ state: "succeeded", gcsUri: null });
    if (!("state" in inline) || inline.state !== "succeeded") return;
    const envelope = vertexStatusEnvelope(name, inline);
    expect(envelope.status).toBe("succeeded");
    expect(envelope.resultUrl).toBeNull();
    expect(envelope.inlineBytes).toBe(true);
    expect(JSON.stringify(envelope)).not.toContain("AAAA");
    expect(interpretVertexOperation({ done: false })).toEqual({ state: "running" });
    expect(interpretVertexOperation({
      done: true,
      response: { raiMediaFilteredCount: 1, videos: [] },
    })).toMatchObject({ state: "failed" });
    expect(interpretVertexOperation({ done: true, error: { message: "quota" } })).toEqual({ state: "failed", message: "quota" });
  });
});

describe("Vertex env", () => {
  const account = JSON.stringify({
    client_email: "veo@avt.iam.gserviceaccount.com",
    private_key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n",
    project_id: "avt-veo",
  });

  it("names the secrets that are missing and refuses a project mismatch", () => {
    const missing = readVertexEnv(() => undefined);
    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.missing).toEqual([VERTEX_ENV_PROJECT, VERTEX_ENV_OUTPUT_URI, VERTEX_ENV_SERVICE_ACCOUNT]);
    const mismatch = readVertexEnv((name) => {
      if (name === VERTEX_ENV_PROJECT) return "other-project";
      if (name === VERTEX_ENV_OUTPUT_URI) return "gs://avt-veo/out";
      if (name === VERTEX_ENV_SERVICE_ACCOUNT) return account;
      return undefined;
    });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) expect(mismatch.detail).toContain("same project");
  });

  it("reads a configured project and normalises the output prefix", () => {
    const ready = readVertexEnv((name) => {
      if (name === VERTEX_ENV_PROJECT) return "avt-veo";
      if (name === VERTEX_ENV_OUTPUT_URI) return "gs://avt-veo/out";
      if (name === VERTEX_ENV_SERVICE_ACCOUNT) return account;
      return undefined;
    });
    expect(ready.ok).toBe(true);
    if (!ready.ok) return;
    expect(ready.env.location).toBe("us-central1");
    expect(ready.env.outputUri).toBe("gs://avt-veo/out/");
    expect(ready.env.account.private_key).toContain("BEGIN PRIVATE KEY");
  });
});
