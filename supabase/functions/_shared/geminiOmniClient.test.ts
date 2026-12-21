import { describe, expect, it, vi } from "vitest";
import { OMNI_MODEL, planOmniVideo } from "./geminiOmni.ts";
import {
  decodeOmniBase64,
  downloadOmniVideo,
  fetchOmniVideo,
  pollOmniJob,
  probeOmniKey,
  submitOmniVideo,
} from "./geminiOmniClient.ts";
import { OMNI_VIDEO_MAX_BYTES } from "./geminiOmni.ts";
import type { ControlCenterCall, ControlCenterConfig } from "./controlCenterClient.ts";

const CC: ControlCenterConfig = { url: "https://cc.example", key: "proxy-key-not-real" };
const META = {
  avt_user_id: "user-1",
  avt_project_id: "proj-1",
  avt_shot_id: "shot-1",
  jobRowId: "job-1",
};

function plan(extra: Record<string, unknown> = {}) {
  const out = planOmniVideo({ model: OMNI_MODEL, prompt: "An ice block drops.", ...extra });
  if (!out.ok) throw new Error(out.detail);
  return out.plan;
}

function ccCall(
  handler: (call: ControlCenterCall) => { httpStatus: number; payload: Record<string, unknown> },
) {
  return vi.fn(async (_config: ControlCenterConfig, call: ControlCenterCall) => handler(call));
}

describe("probeOmniKey", () => {
  it("asks Control Center with dryRun and reflects Frost_Gemini", async () => {
    const call = ccCall(() => ({
      httpStatus: 200,
      payload: {
        ok: true,
        dryRun: true,
        billed: false,
        keyConfigured: false,
        keyMissing: ["Frost_Gemini"],
      },
    }));
    await expect(probeOmniKey(CC, call)).resolves.toEqual({
      keyConfigured: false,
      keyMissing: ["Frost_Gemini"],
    });
    expect(call.mock.calls[0][1]).toMatchObject({
      endpoint: "video-providers-omni-generate",
      body: { dryRun: true },
      timeoutMs: 15_000,
    });
  });

  it("reports a configured key", async () => {
    const call = ccCall(() => ({
      httpStatus: 200,
      payload: { ok: true, dryRun: true, billed: false, keyConfigured: true, keyMissing: [] },
    }));
    await expect(probeOmniKey(CC, call)).resolves.toEqual({ keyConfigured: true, keyMissing: [] });
  });
});

describe("submitOmniVideo", () => {
  it("posts the Interactions body to Control Center, not Google", async () => {
    const call = ccCall(() => ({
      httpStatus: 200,
      payload: {
        ok: true,
        interactionId: "v1_abc",
        jobId: "gemini-omni:v1_abc",
        status: "in_progress",
        interaction: { id: "v1_abc", status: "in_progress", model: OMNI_MODEL },
      },
    }));
    const out = await submitOmniVideo(CC, plan(), {}, null, META, call);
    expect(out).toEqual({
      jobId: "gemini-omni:v1_abc",
      interactionId: "v1_abc",
      status: "in_progress",
    });
    const sent = call.mock.calls[0][1];
    expect(sent.endpoint).toBe("video-providers-omni-generate");
    expect(sent.timeoutMs).toBe(125_000);
    expect(sent.body).toMatchObject({
      avt_user_id: "user-1",
      avt_project_id: "proj-1",
      avt_shot_id: "shot-1",
      jobRowId: "job-1",
    });
    expect(sent.body?.body).toMatchObject({ model: OMNI_MODEL, background: true, store: true });
    expect(JSON.stringify(sent)).not.toContain("generativelanguage.googleapis.com");
    expect(JSON.stringify(sent)).not.toContain(CC.key);
  });

  it("passes Control Center's refusal through", async () => {
    const call = ccCall(() => ({
      httpStatus: 400,
      payload: { ok: false, errorMessage: "background is not supported for this model" },
    }));
    await expect(submitOmniVideo(CC, plan(), {}, null, META, call)).rejects.toThrow(
      "background is not supported for this model",
    );
  });

  it("refuses an answer without an interaction id", async () => {
    const call = ccCall(() => ({ httpStatus: 200, payload: { ok: true, status: "in_progress" } }));
    await expect(submitOmniVideo(CC, plan(), {}, null, META, call)).rejects.toThrow(
      /no interaction id/,
    );
  });

  it("refuses an interaction started on another model", async () => {
    const call = ccCall(() => ({
      httpStatus: 200,
      payload: {
        ok: true,
        interactionId: "v1_abc",
        jobId: "gemini-omni:v1_abc",
        interaction: { id: "v1_abc", status: "in_progress", model: "veo-3.1-generate-001" },
      },
    }));
    await expect(submitOmniVideo(CC, plan(), {}, null, META, call)).rejects.toThrow(
      /was not recorded/,
    );
  });
});

describe("pollOmniJob", () => {
  it("reads the interaction by its id through Control Center", async () => {
    const call = ccCall(() => ({
      httpStatus: 200,
      payload: { ok: true, interaction: { id: "v1_abc", status: "in_progress" } },
    }));
    const out = await pollOmniJob(CC, "gemini-omni:v1_abc", call);
    expect(out.envelope).toMatchObject({
      geminiOmni: true,
      status: "running",
      providerJobId: "gemini-omni:v1_abc",
    });
    expect(call.mock.calls[0][1]).toMatchObject({
      endpoint: "video-providers-omni-status",
      body: { interactionId: "v1_abc" },
    });
  });

  it("refuses an id that is not an Omni job", async () => {
    await expect(pollOmniJob(CC, "v1_abc", vi.fn())).rejects.toThrow(/not a Gemini Omni job/);
  });

  it("throws on an HTTP error so the tick tries again", async () => {
    const call = ccCall(() => ({
      httpStatus: 500,
      payload: { ok: false, errorMessage: "Internal error" },
    }));
    await expect(pollOmniJob(CC, "gemini-omni:v1_abc", call)).rejects.toThrow("Internal error");
  });
});

describe("downloadOmniVideo", () => {
  const done = (content: Record<string, unknown>) => ({
    id: "v1_abc",
    status: "completed",
    model: OMNI_MODEL,
    steps: [
      { type: "model_output", content: [{ type: "video", mime_type: "video/mp4", ...content }] },
    ],
  });

  it("decodes inline bytes from the interaction", async () => {
    const call = ccCall(() => ({
      httpStatus: 200,
      payload: { ok: true, interaction: done({ data: btoa("mp4bytes") }) },
    }));
    const out = await downloadOmniVideo(CC, "gemini-omni:v1_abc", call);
    expect(new TextDecoder().decode(out.bytes)).toBe("mp4bytes");
    expect(out.contentType).toBe("video/mp4");
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("asks Control Center for a Gemini file uri", async () => {
    const uri = "https://generativelanguage.googleapis.com/v1beta/files/abc:download?alt=media";
    const call = ccCall((req) => {
      if (req.body && "interactionId" in req.body) {
        return { httpStatus: 200, payload: { ok: true, interaction: done({ uri }) } };
      }
      expect(req.body).toEqual({ fileUri: uri });
      return {
        httpStatus: 200,
        payload: { ok: true, base64: btoa("clip"), mimeType: "video/mp4" },
      };
    });
    const out = await downloadOmniVideo(CC, "gemini-omni:v1_abc", call);
    expect(new TextDecoder().decode(out.bytes)).toBe("clip");
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("will not ask Control Center to fetch another host", async () => {
    const call = ccCall(() => ({
      httpStatus: 200,
      payload: { ok: true, interaction: done({ uri: "https://evil.example/v1beta/files/x" }) },
    }));
    await expect(downloadOmniVideo(CC, "gemini-omni:v1_abc", call)).rejects.toThrow(
      /will not fetch/,
    );
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("reports a failed generation in Google's words", async () => {
    const call = ccCall(() => ({
      httpStatus: 200,
      payload: {
        ok: true,
        interaction: { id: "v1_abc", status: "failed", error: { message: "blocked by safety" } },
      },
    }));
    await expect(downloadOmniVideo(CC, "gemini-omni:v1_abc", call)).rejects.toThrow(
      "blocked by safety",
    );
  });

  it("does not download an unfinished clip", async () => {
    const call = ccCall(() => ({
      httpStatus: 200,
      payload: { ok: true, interaction: { id: "v1_abc", status: "in_progress" } },
    }));
    await expect(downloadOmniVideo(CC, "gemini-omni:v1_abc", call)).rejects.toThrow(/not finished/);
  });
});

describe("decodeOmniBase64", () => {
  it("round-trips bytes", () => {
    expect(new TextDecoder().decode(decodeOmniBase64(btoa("hello")))).toBe("hello");
  });
});

describe("fetchOmniVideo", () => {
  it("downloads an mp4 and encodes it without a stack overflow", async () => {
    const bytes = new Uint8Array(40_000).fill(7);
    const http = (async () =>
      new Response(bytes, {
        headers: { "content-type": "video/mp4", "content-length": String(bytes.length) },
      })) as typeof fetch;
    const out = await fetchOmniVideo("https://cdn.example/clip.mp4", "video/mp4", http);
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.mimeType).toBe("video/mp4");
      expect(out.base64.length).toBeGreaterThan(1000);
    }
  });

  it("refuses a clip over the inline cap", async () => {
    const http = (async () =>
      new Response(new Uint8Array([1, 2, 3]), {
        headers: {
          "content-type": "video/mp4",
          "content-length": String(OMNI_VIDEO_MAX_BYTES + 1),
        },
      })) as typeof fetch;
    await expect(
      fetchOmniVideo("https://cdn.example/clip.mp4", "video/mp4", http),
    ).resolves.toMatchObject({
      ok: false,
      error: "video_too_large",
    });
  });

  it("refuses a non-video type and a blocked URL", async () => {
    const http = (async () =>
      new Response(new Uint8Array([1]), {
        headers: { "content-type": "image/png" },
      })) as typeof fetch;
    await expect(
      fetchOmniVideo("https://cdn.example/clip.mp4", "video/mp4", http),
    ).resolves.toMatchObject({
      ok: false,
      error: "not_a_video",
    });
    await expect(
      fetchOmniVideo("http://cdn.example/clip.mp4", "video/mp4", http),
    ).resolves.toMatchObject({
      ok: false,
      error: "video_url_refused",
    });
  });
});
