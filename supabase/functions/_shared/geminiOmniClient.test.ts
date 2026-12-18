import { describe, expect, it, vi } from "vitest";
import { OMNI_MODEL, planOmniVideo } from "./geminiOmni.ts";
import { downloadOmniVideo, pollOmniJob, submitOmniVideo } from "./geminiOmniClient.ts";

const KEY = "test-key-not-real";

function plan(extra: Record<string, unknown> = {}) {
  const out = planOmniVideo({ model: OMNI_MODEL, prompt: "An ice block drops.", ...extra });
  if (!out.ok) throw new Error(out.detail);
  return out.plan;
}

function reply(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
}

describe("submitOmniVideo", () => {
  it("posts to the Interactions API with the key in the header only", async () => {
    const fetchImpl = vi.fn(async () =>
      reply({ id: "v1_abc", status: "in_progress", model: OMNI_MODEL }),
    );
    const out = await submitOmniVideo(KEY, plan(), {}, null, fetchImpl as unknown as typeof fetch);
    expect(out).toEqual({
      jobId: "gemini-omni:v1_abc",
      interactionId: "v1_abc",
      status: "in_progress",
    });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
    expect(url).not.toContain(KEY);
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(KEY);
    const sent = JSON.parse(String(init.body));
    expect(sent).toMatchObject({ model: OMNI_MODEL, background: true, store: true });
    expect(String(init.body)).not.toContain(KEY);
  });

  it("passes Google's refusal through", async () => {
    const fetchImpl = vi.fn(async () =>
      reply({ error: { message: "background is not supported for this model" } }, 400),
    );
    await expect(
      submitOmniVideo(KEY, plan(), {}, null, fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow("background is not supported for this model");
  });

  it("refuses an answer without an interaction id", async () => {
    const fetchImpl = vi.fn(async () => reply({ status: "in_progress" }));
    await expect(
      submitOmniVideo(KEY, plan(), {}, null, fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow(/no interaction id/);
  });

  it("refuses an interaction started on another model", async () => {
    const fetchImpl = vi.fn(async () =>
      reply({ id: "v1_abc", status: "in_progress", model: "veo-3.1-generate-001" }),
    );
    await expect(
      submitOmniVideo(KEY, plan(), {}, null, fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow(/was not recorded/);
  });
});

describe("pollOmniJob", () => {
  it("reads the interaction by its id", async () => {
    const fetchImpl = vi.fn(async () => reply({ id: "v1_abc", status: "in_progress" }));
    const out = await pollOmniJob(KEY, "gemini-omni:v1_abc", fetchImpl as unknown as typeof fetch);
    expect(out.envelope).toMatchObject({
      geminiOmni: true,
      status: "running",
      providerJobId: "gemini-omni:v1_abc",
    });
    expect(fetchImpl.mock.calls[0][0]).toBe(
      "https://generativelanguage.googleapis.com/v1beta/interactions/v1_abc",
    );
  });

  it("refuses an id that is not an Omni job", async () => {
    await expect(pollOmniJob(KEY, "v1_abc", vi.fn() as unknown as typeof fetch)).rejects.toThrow(
      /not a Gemini Omni job/,
    );
  });

  it("throws on an HTTP error so the tick tries again", async () => {
    const fetchImpl = vi.fn(async () => reply({ error: { message: "Internal error" } }, 500));
    await expect(
      pollOmniJob(KEY, "gemini-omni:v1_abc", fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow("Internal error");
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

  it("decodes inline bytes", async () => {
    const fetchImpl = vi.fn(async () => reply(done({ data: btoa("mp4bytes") })));
    const out = await downloadOmniVideo(
      KEY,
      "gemini-omni:v1_abc",
      fetchImpl as unknown as typeof fetch,
    );
    expect(new TextDecoder().decode(out.bytes)).toBe("mp4bytes");
    expect(out.contentType).toBe("video/mp4");
  });

  it("fetches a Gemini file uri with the key, and follows a redirect without it", async () => {
    const uri = "https://generativelanguage.googleapis.com/v1beta/files/abc:download?alt=media";
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/interactions/")) return reply(done({ uri }));
      if (url === uri) {
        expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe(KEY);
        return new Response(null, {
          status: 302,
          headers: { location: "https://storage.googleapis.com/b/o.mp4" },
        });
      }
      expect(init?.headers).toBeUndefined();
      return reply("clip", 200, { "content-type": "video/mp4" });
    });
    const out = await downloadOmniVideo(
      KEY,
      "gemini-omni:v1_abc",
      fetchImpl as unknown as typeof fetch,
    );
    expect(new TextDecoder().decode(out.bytes)).toBe("clip");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("will not send the key to another host", async () => {
    const fetchImpl = vi.fn(async () =>
      reply(done({ uri: "https://evil.example/v1beta/files/x" })),
    );
    await expect(
      downloadOmniVideo(KEY, "gemini-omni:v1_abc", fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow(/will not fetch/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("will not follow a redirect off Google", async () => {
    const uri = "https://generativelanguage.googleapis.com/v1beta/files/abc:download?alt=media";
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes("/interactions/")
        ? reply(done({ uri }))
        : new Response(null, { status: 302, headers: { location: "https://evil.example/x" } }),
    );
    await expect(
      downloadOmniVideo(KEY, "gemini-omni:v1_abc", fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow(/redirected to a host/);
  });

  it("reports a failed generation in Google's words", async () => {
    const fetchImpl = vi.fn(async () =>
      reply({ id: "v1_abc", status: "failed", error: { message: "blocked by safety" } }),
    );
    await expect(
      downloadOmniVideo(KEY, "gemini-omni:v1_abc", fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow("blocked by safety");
  });

  it("does not download an unfinished clip", async () => {
    const fetchImpl = vi.fn(async () => reply({ id: "v1_abc", status: "in_progress" }));
    await expect(
      downloadOmniVideo(KEY, "gemini-omni:v1_abc", fetchImpl as unknown as typeof fetch),
    ).rejects.toThrow(/not finished/);
  });
});
