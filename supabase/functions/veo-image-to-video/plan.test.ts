import { describe, expect, it } from "vitest";
import { planVeoImageToVideo, veoGenerateBody, VEO_MODEL } from "./plan.ts";

const project = "11111111-1111-4111-8111-111111111111";
const asset = "33333333-3333-4333-8333-333333333333";

describe("Veo 3.1 image-to-video", () => {
  it("plans a 9:16 clip from a project asset, with a dry run and a cost, and sends nothing", () => {
    const planned = planVeoImageToVideo({
      projectId: project,
      assetId: asset,
      prompt: "The street keeps its own life.",
      aspectRatio: "9:16",
      dryRun: true,
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect(planned.plan.aspectRatio).toBe("9:16");
    expect(planned.plan.model).toBe(VEO_MODEL);
    expect(planned.plan.duration).toBe(8);
    expect(planned.plan.resolution).toBe("720p");
    expect(planned.plan.estimatedUsd).toBe(4);
    expect(planned.plan.dryRun).toBe(true);
    expect(planned.plan.priceNote).toMatch(/\$4\.000/);
  });

  it("accepts 1080p only at 8 seconds and refuses a portrait ratio it cannot send", () => {
    expect(planVeoImageToVideo({ projectId: project, assetId: asset, prompt: "A.", resolution: "1080p", duration: 4 }).ok).toBe(false);
    const wide = planVeoImageToVideo({ projectId: project, assetId: asset, prompt: "A.", aspectRatio: "16:9", resolution: "1080p" });
    expect(wide.ok).toBe(true);
    if (!wide.ok) return;
    expect(veoGenerateBody(wide.plan, "https://signed.example/still.png", "user").aspectRatio).toBe("16:9");
    expect(planVeoImageToVideo({ projectId: project, assetId: asset, prompt: "A.", aspectRatio: "1:1" }).ok).toBe(false);
  });
});
