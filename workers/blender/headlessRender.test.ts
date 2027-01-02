// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HEADLESS_RENDER_CAN, HEADLESS_RENDER_METHOD, collectHeadlessOutputs, headlessInputs } from "./headlessRender.mjs";
import { WORKER_CAN, pollOnce } from "./worker.mjs";

const ASSET = "bc775d27-0379-4a6c-9f98-1968127790d4";
const HOST = "p.supabase.co";
const READ = `https://${HOST}/storage/v1/object/sign/project-references/u/p/scene.blend?token=x`;
const ZIP = `https://${HOST}/storage/v1/object/upload/sign/project-exports/u/p/headless/j/outputs.zip?token=y`;
const LOG = `https://${HOST}/storage/v1/object/upload/sign/project-exports/u/p/headless/j/blender.log?token=y`;

const claimOf = (over: Record<string, unknown> = {}) => ({
  render: {
    id: "j1",
    settings: {
      method_id: HEADLESS_RENDER_METHOD,
      files: [{ asset_id: ASSET, name: "scene.blend", role: "blend" }],
      blender: { frame: 1, output_name: "frame_" },
      script_args: [],
      timeout_seconds: 1800,
    },
  },
  inputs: [{ role: "blend", assetId: ASSET, name: "scene.blend", signedUrl: READ }],
  uploads: { zip: { signedUrl: ZIP }, log: { signedUrl: LOG } },
  ...over,
});

describe("headless render worker", () => {
  it("says it can, and a claim hands signed files from this project's Storage", () => {
    expect(WORKER_CAN).toContain(HEADLESS_RENDER_CAN);
    expect(headlessInputs(claimOf(), HOST)).toMatchObject({ ok: true });
    expect(headlessInputs(claimOf({ inputs: [{ role: "blend", assetId: ASSET, signedUrl: "https://evil.example/x" }] }), HOST)).toMatchObject({ ok: false });
  });

  it("copies a picture written beside the job folder into out, so the zip is not empty", () => {
    const workDir = mkdtempSync(join(tmpdir(), "avt-headless-"));
    const outDir = join(workDir, "out");
    mkdirSync(outDir);
    writeFileSync(join(workDir, "out.png"), "png-bytes");
    const packed = collectHeadlessOutputs(workDir, outDir);
    expect(packed.map((f) => f.rel)).toEqual(["out.png"]);
  });

  it("hands the job to headlessRender.mjs, completes it and clears its folder", async () => {
    const calls: Record<string, unknown>[] = [];
    const api = vi.fn(async (body: Record<string, unknown>) => {
      calls.push(body);
      if (body.action === "claim") return claimOf();
      if (body.action === "complete") return { ok: true, words: "headless render: 1 files" };
      return { ok: true };
    });
    const headlessRender = vi.fn(async () => ({ headless: { zip: { sha256: "b".repeat(64), bytes: 12 }, files: ["frame_0001.png"], seconds: 1 } }));
    const result = await pollOnce({ api: api as never, workerId: "gcp-l4-blender", root: "/root", blender: "/b", headlessRender: headlessRender as never, uploadFile: vi.fn() as never });
    expect(result).toEqual({ id: "j1", ok: true });
    expect(calls[0]).toMatchObject({ action: "claim", can: expect.arrayContaining([HEADLESS_RENDER_CAN]) });
    expect(calls.find((c) => c.action === "complete")).toMatchObject({ renderId: "j1", headless: { files: ["frame_0001.png"] } });
  });
});
