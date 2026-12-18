// @vitest-environment node
import { describe, expect, it } from "vitest";
import { clearVertexTokenCache, fetchStartFrame, signServiceAccountJwt, submitVertexVideo } from "./vertexVeoClient.ts";
import { VEO_STANDARD_MODEL, type VertexEnv, type VertexVideoPlan } from "./vertexVeo.ts";

function pemFromDer(der: ArrayBuffer): string {
  const bytes = new Uint8Array(der);
  const b64 = Buffer.from(bytes).toString("base64");
  const lines = b64.match(/.{1,64}/g)?.join("\n") ?? b64;
  return `-----BEGIN PRIVATE KEY-----\n${lines}\n-----END PRIVATE KEY-----\n`;
}

describe("Vertex service account auth", () => {
  it("signs a JWT the matching public key accepts", async () => {
    const key = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
    const pem = pemFromDer(await crypto.subtle.exportKey("pkcs8", key.privateKey));
    const jwt = await signServiceAccountJwt({
      client_email: "veo@avt.iam.gserviceaccount.com",
      private_key: pem,
      project_id: "avt-veo",
    }, Date.parse("2026-12-17T00:00:00Z"));
    const [header, payload, signature] = jwt.split(".");
    const signed = new TextEncoder().encode(`${header}.${payload}`);
    const sig = Buffer.from(signature.replace(/-/g, "+").replace(/_/g, "/"), "base64");
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key.publicKey, sig, signed);
    expect(ok).toBe(true);
    const claim = JSON.parse(Buffer.from(payload, "base64url").toString());
    expect(claim.iss).toBe("veo@avt.iam.gserviceaccount.com");
    expect(claim.scope).toBe("https://www.googleapis.com/auth/cloud-platform");
  });
});

describe("Vertex submit", () => {
  it("posts predictLongRunning to the model the caller named", async () => {
    clearVertexTokenCache();
    const key = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
    const pem = pemFromDer(await crypto.subtle.exportKey("pkcs8", key.privateKey));
    const plan: VertexVideoPlan = {
      model: VEO_STANDARD_MODEL,
      prompt: "A street.",
      aspectRatio: "9:16",
      resolution: "720p",
      durationSeconds: 8,
      generateAudio: true,
      personGeneration: "allow_adult",
      sampleCount: 1,
      seed: null,
      mode: "text_to_video",
      referenceImageUrl: null,
      estimatedUsd: 3.2,
      usdPerSecond: 0.4,
      priceNote: "test",
    };
    const env: VertexEnv = {
      project: "avt-veo",
      location: "us-central1",
      outputUri: "gs://avt-veo/out/",
      account: { client_email: "veo@avt.iam.gserviceaccount.com", private_key: pem, project_id: "avt-veo" },
    };
    const calls: { url: string; body?: string }[] = [];
    const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
      const href = String(url);
      calls.push({ url: href, body: typeof init?.body === "string" ? init.body : undefined });
      if (href.includes("oauth2.googleapis.com")) {
        return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }), { status: 200 });
      }
      return new Response(JSON.stringify({
        name: `projects/avt-veo/locations/us-central1/publishers/google/models/${VEO_STANDARD_MODEL}/operations/op-9`,
      }), { status: 200 });
    }) as typeof fetch;
    const submitted = await submitVertexVideo(env, plan, null, fetchImpl);
    expect(submitted.operationName).toContain(`/models/${VEO_STANDARD_MODEL}/operations/`);
    const predict = calls.find((call) => call.url.includes(":predictLongRunning"));
    expect(predict?.url).toBe(
      `https://us-central1-aiplatform.googleapis.com/v1/projects/avt-veo/locations/us-central1/publishers/google/models/${VEO_STANDARD_MODEL}:predictLongRunning`,
    );
    const body = JSON.parse(predict?.body ?? "{}") as { parameters?: { durationSeconds?: number; aspectRatio?: string } };
    expect(body.parameters).toMatchObject({ durationSeconds: 8, aspectRatio: "9:16", storageUri: "gs://avt-veo/out/" });
    expect(calls.some((call) => call.url.includes("veo-3.1-generate-preview") || call.url.includes("seedance"))).toBe(false);
  });
});

describe("start frame fetch", () => {
  it("refuses a non-https URL and a non jpeg or png body before any provider call", async () => {
    const http = await fetchStartFrame("http://cdn.example/a.png", fetch);
    expect(http.ok).toBe(false);
    const webp = await fetchStartFrame("https://cdn.example/a.webp", (async () => new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { "content-type": "image/webp" },
    })) as typeof fetch);
    expect(webp.ok).toBe(false);
    if (!webp.ok) expect(webp.error).toBe("start_frame_type");
  });
});
