import { describe, expect, it } from "vitest";
import { VEO_FAST_MODEL, VEO_STANDARD_MODEL, RETIRED_VEO_MODEL } from "../_shared/vertexVeo.ts";
import { planVeoImageToVideo } from "./plan.ts";

const project = "11111111-1111-4111-8111-111111111111";
const asset = "33333333-3333-4333-8333-333333333333";

describe("Veo 3.1 image-to-video", () => {
  it("plans a 9:16 clip from a project asset, with a dry run and a cost, and sends nothing", () => {
    const planned = planVeoImageToVideo({
      projectId: project,
      assetId: asset,
      model: VEO_STANDARD_MODEL,
      prompt: "The street keeps its own life.",
      aspectRatio: "9:16",
      dryRun: true,
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect(planned.plan.aspectRatio).toBe("9:16");
    expect(planned.plan.model).toBe(VEO_STANDARD_MODEL);
    expect(planned.plan.durationSeconds).toBe(8);
    expect(planned.plan.resolution).toBe("720p");
    expect(planned.plan.generateAudio).toBe(true);
    expect(planned.plan.estimatedUsd).toBe(3.2);
    expect(planned.plan.dryRun).toBe(true);
    expect(planned.plan.priceNote).toMatch(/\$3\.200/);
    expect(planned.plan.mode).toBe("image_to_video");
  });

  it("uses the fast model when the caller names it, including 1080p at 4 seconds", () => {
    const fast = planVeoImageToVideo({
      projectId: project,
      assetId: asset,
      model: VEO_FAST_MODEL,
      prompt: "A.",
      aspectRatio: "16:9",
      resolution: "1080p",
      duration: 4,
      generateAudio: false,
    });
    expect(fast.ok).toBe(true);
    if (!fast.ok) return;
    expect(fast.plan.model).toBe(VEO_FAST_MODEL);
    expect(fast.plan.aspectRatio).toBe("16:9");
    expect(fast.plan.estimatedUsd).toBe(0.4);
  });

  it("refuses the retired preview id and a ratio Vertex does not take", () => {
    const retired = planVeoImageToVideo({ projectId: project, assetId: asset, model: RETIRED_VEO_MODEL, prompt: "A." });
    expect(retired.ok).toBe(false);
    if (!retired.ok) expect(retired.error).toBe("retired_veo_model");
    expect(planVeoImageToVideo({ projectId: project, assetId: asset, model: VEO_STANDARD_MODEL, prompt: "A.", aspectRatio: "1:1" }).ok).toBe(false);
    expect(planVeoImageToVideo({ projectId: project, assetId: asset, prompt: "A." }).ok).toBe(false);
  });
});
