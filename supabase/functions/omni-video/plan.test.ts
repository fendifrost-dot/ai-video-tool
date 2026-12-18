import { describe, expect, it } from "vitest";
import { OMNI_MODEL } from "../_shared/geminiOmni.ts";
import { isStartImage, readOmniRequest, secondsOfOmniJob } from "./plan.ts";

const P = "92a16eea-2042-4fe9-80cd-394ef31ca221";
const A = "ecb4f589-8607-49a6-8cb3-145f2e286df6";
const B = "0f8c2b9e-1d2a-4b3c-9d4e-5f6a7b8c9d0e";
const base = {
  projectId: P,
  model: OMNI_MODEL,
  prompt: "An engraved ice block drops onto the bar.",
};

describe("readOmniRequest", () => {
  it("reads a text-to-video request", () => {
    const out = readOmniRequest(base);
    expect(out).toMatchObject({
      ok: true,
      plan: { mode: "text_to_video" },
      request: { projectId: P, dryRun: false, startAssetId: null },
    });
  });

  it("takes assetId as the start frame", () => {
    const out = readOmniRequest({ ...base, assetId: A, dryRun: true });
    expect(out).toMatchObject({
      ok: true,
      plan: { mode: "image_to_video" },
      request: { startAssetId: A, dryRun: true },
    });
  });

  it("takes a start look and an end look", () => {
    const out = readOmniRequest({ ...base, lookId: A, endLookId: B, duration: 6 });
    expect(out).toMatchObject({
      ok: true,
      plan: { mode: "first_last_frame" },
      request: { startLookId: A, endLookId: B },
    });
  });

  it("refuses two start images", () => {
    expect(readOmniRequest({ ...base, assetId: A, startAssetId: B })).toMatchObject({
      ok: false,
      error: "start_conflict",
    });
    expect(readOmniRequest({ ...base, assetId: A, lookId: B })).toMatchObject({
      ok: false,
      error: "start_conflict",
    });
    expect(readOmniRequest({ ...base, assetId: A, endAssetId: B, endLookId: B })).toMatchObject({
      ok: false,
      error: "end_conflict",
    });
  });

  it("reads an extension", () => {
    const out = readOmniRequest({ ...base, continueFromJobId: A, duration: 5 });
    expect(out).toMatchObject({
      ok: true,
      plan: { mode: "extend" },
      request: { continueFromJobId: A },
    });
  });

  it("records the clip a last-frame start continues", () => {
    const out = readOmniRequest({ ...base, assetId: A, continuesAssetId: B });
    expect(out).toMatchObject({
      ok: true,
      plan: { mode: "image_to_video" },
      request: { continuesAssetId: B },
    });
  });

  it("refuses bad ids and a missing project", () => {
    expect(readOmniRequest({ ...base, projectId: "x" })).toMatchObject({
      ok: false,
      error: "missing_project_id",
    });
    expect(readOmniRequest({ ...base, shotId: "nope" })).toMatchObject({
      ok: false,
      error: "bad_shotId",
    });
    expect(readOmniRequest({ ...base, referenceAssetIds: ["nope"] })).toMatchObject({
      ok: false,
      error: "bad_referenceAssetIds",
    });
    expect(readOmniRequest({ ...base, dryRun: "yes" })).toMatchObject({
      ok: false,
      error: "invalid_dry_run",
    });
  });

  it("refuses a Veo model on this route", () => {
    expect(readOmniRequest({ ...base, model: "veo-3.1-generate-001" })).toMatchObject({
      ok: false,
      error: "unsupported_omni_model",
    });
  });

  it("counts each reference once", () => {
    const out = readOmniRequest({ ...base, referenceAssetIds: [A, A, B] });
    expect(out).toMatchObject({
      ok: true,
      plan: { mode: "reference_to_video", images: { references: 2 } },
    });
  });
});

describe("secondsOfOmniJob", () => {
  it("prefers the recorded total over the turn's length", () => {
    expect(secondsOfOmniJob({ duration: 8, settings: { totalSeconds: 18 } })).toBe(18);
    expect(secondsOfOmniJob({ duration: 8 })).toBe(8);
    expect(secondsOfOmniJob({})).toBeNull();
  });
});

describe("isStartImage", () => {
  it("takes JPEG and PNG images, not video", () => {
    expect(isStartImage({ file_url: "a/b.png" })).toBe(true);
    expect(isStartImage({ file_url: "a/b.mp4" })).toBe(false);
    expect(isStartImage({ metadata_json: { mime_type: "image/jpeg" } })).toBe(true);
    expect(isStartImage({ metadata_json: { mime_type: "video/mp4" }, file_url: "a.png" })).toBe(
      false,
    );
  });
});
