import { describe, expect, it } from "vitest";
import {
  ASK_FENDI_MODEL,
  OFFERED_GENERATION_MODELS,
  blockUnconfirmedModel,
  decideModelChoice,
  generationCallFromProxy,
  generationCallIsGated,
  planModelChoiceRecord,
  type GenerationCall,
  type GenerationModelChoice,
} from "./modelChoice.ts";
import { veoInlineExceeded, veoIngestTarget, VEO_INLINE_LIMIT } from "./veoDelivery.ts";

const project = "11111111-1111-4111-8111-111111111111";
const shot = "22222222-2222-4222-8222-222222222222";

function call(over: Partial<GenerationCall> = {}): GenerationCall {
  return {
    endpoint: "video-providers-veo-generate",
    model: "veo-3.1-generate-001",
    projectId: project,
    shotId: null,
    jobKind: "motion",
    dryRun: false,
    estimatedUsd: 4,
    ...over,
  };
}

describe("the model is confirmed per job, not hard-wired", () => {
  it("lets a dry run and a $0 call through, and a status poll", () => {
    expect(generationCallIsGated(call({ dryRun: true }))).toBe(false);
    expect(generationCallIsGated(call({ estimatedUsd: 0 }))).toBe(false);
    expect(generationCallIsGated(call({ endpoint: "video-providers-job-status" }))).toBe(false);
    expect(generationCallIsGated(call())).toBe(true);
  });

  it("refuses a paid call when nothing is confirmed, and names the tool that records his words", () => {
    const refused = decideModelChoice([], call());
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.detail).toContain(ASK_FENDI_MODEL);
  });

  it("accepts the confirmed model and refuses a different one", () => {
    const rows: GenerationModelChoice[] = [{ shot_id: null, model: "veo-3.1", job_kind: "motion" }];
    expect(decideModelChoice(rows, call()).ok).toBe(true);
    const other = decideModelChoice(rows, call({ model: "seedance-2.5-i2v" }));
    expect(other.ok).toBe(false);
    if (!other.ok) {
      expect(other.detail).toContain("seedance-2.5-i2v");
      expect(other.detail).toContain("veo-3.1");
    }
  });

  it("lets a shot choose a different model from the project, and does not let a motion confirmation block a still", () => {
    const rows: GenerationModelChoice[] = [
      { shot_id: null, model: "gemini-nano-banana-2.1", job_kind: "still" },
      { shot_id: shot, model: "veo-3.1-generate-001", job_kind: "motion" },
    ];
    expect(decideModelChoice(rows, call({ shotId: shot })).ok).toBe(true);
    expect(decideModelChoice(rows, call({ shotId: shot, model: "seedance-2.5-reference" })).ok).toBe(false);
    expect(decideModelChoice(rows, call({
      endpoint: "world-still-proxy",
      model: "gemini-nano-banana-2.1",
      jobKind: "still",
      shotId: shot,
    })).ok).toBe(true);
  });

  it("an agent cannot record a model without his words and the time", () => {
    expect(planModelChoiceRecord({ actor: "agent", model: "veo-3.1", jobKind: "motion", fendiWords: "", instructedAt: null }).ok).toBe(false);
    expect(planModelChoiceRecord({ actor: "agent", model: "veo-3.1", jobKind: "motion", fendiWords: "use veo", instructedAt: null }).ok).toBe(false);
    const recorded = planModelChoiceRecord({
      actor: "agent",
      model: "veo-3.1-generate-001",
      jobKind: "motion",
      fendiWords: "Use Veo for this one.",
      instructedAt: "2026-12-16T11:29:00-06:00",
    });
    expect(recorded.ok).toBe(true);
    const owner = planModelChoiceRecord({ actor: "owner", model: "gemini-nano-banana-2.1", jobKind: "still", fendiWords: null, instructedAt: null });
    expect(owner.ok).toBe(true);
  });

  it("reads the model and the project off a provider proxy body, and skips a poll", () => {
    const parsed = generationCallFromProxy("video-providers-higgsfield-model", {
      modelVariant: "seedance-2.5-reference",
      avt_project_id: project,
      avt_shot_id: shot,
      dryRun: false,
    });
    expect(parsed.model).toBe("seedance-2.5-reference");
    expect(parsed.projectId).toBe(project);
    expect(parsed.shotId).toBe(shot);
    expect(generationCallIsGated(generationCallFromProxy("video-providers-job-result", {}))).toBe(false);
  });

  it("reads a confirmation from the thenable a supabase query builder returns", async () => {
    let queried = false;
    const db = {
      from: () => ({
        select: () => ({
          eq: () => ({
            is: () => {
              queried = true;
              return {
                then(resolve: (value: { data: unknown; error: null }) => unknown) {
                  return resolve({
                    data: [{ shot_id: null, model: "veo-3.1", job_kind: "motion" }],
                    error: null,
                  });
                },
              };
            },
          }),
        }),
      }),
    };
    expect(await blockUnconfirmedModel(db, call())).toBeNull();
    expect(queried).toBe(true);
  });

  it("does not query when the call is a dry run", async () => {
    let queried = false;
    const db = {
      from: () => {
        queried = true;
        return { select: () => ({ eq: () => ({ is: async () => ({ data: [], error: null }) }) }) };
      },
    };
    expect(await blockUnconfirmedModel(db, call({ dryRun: true }))).toBeNull();
    expect(queried).toBe(false);
  });

  it("offers every generation model AVT has, and does not mark one of them approved", () => {
    const ids = OFFERED_GENERATION_MODELS.map((model) => model.id).join(" ");
    for (const name of ["seedance-2.5", "wan-3.0", "kling", "veo-3.1", "grok-imagine", "gemini-nano-banana", "genjutsu", "aleph2", "pika-2.0"]) {
      expect(ids).toContain(name);
    }
    expect(JSON.stringify(OFFERED_GENERATION_MODELS)).not.toContain("approved");
  });
});

describe("Veo delivery", () => {
  it("streams a keyless deliveryUrl and keeps the Gemini URL on the inline path", () => {
    expect(veoIngestTarget({
      resultUrl: "https://generativelanguage.googleapis.com/v1beta/files/x",
      deliveryUrl: "https://cdn.example/clip.mp4",
    })).toEqual({ url: "https://cdn.example/clip.mp4", needsGeminiKey: false });
    expect(veoIngestTarget({ resultUrl: "https://generativelanguage.googleapis.com/v1beta/files/x" })).toEqual({
      url: "https://generativelanguage.googleapis.com/v1beta/files/x",
      needsGeminiKey: true,
    });
  });

  it("recognises the response-size failure and names the Control Center change", () => {
    expect(veoInlineExceeded(546, "unknown")).toBe(true);
    expect(veoInlineExceeded(200, "payload too large")).toBe(true);
    expect(veoInlineExceeded(500, "no_bytes")).toBe(false);
    expect(VEO_INLINE_LIMIT).toContain("deliveryUrl");
  });
});
