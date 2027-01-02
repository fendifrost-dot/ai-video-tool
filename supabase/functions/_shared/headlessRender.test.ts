import { describe, expect, it } from "vitest";
import {
  DEFAULT_CLOUD_WORKER,
  acceptHeadlessRender,
  headlessInputOf,
  headlessRenderJob,
  isHeadlessRender,
  normalizeCloudWorkerId,
  normalizeHeadlessJob,
} from "./headlessRender.ts";

const ASSET = "bc775d27-0379-4a6c-9f98-1968127790d4";
const USER = "3ca10935-8c3d-4479-9a0c-8bfe8050840c";
const PROJECT = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";

describe("headless render request", () => {
  it("accepts a blend and a script, and refuses a command or a host path", () => {
    const ok = normalizeHeadlessJob({
      files: [
        { asset_id: ASSET, name: "scene.blend", role: "blend" },
        { asset_id: "00000000-0000-4000-8000-0000000000b1", name: "guide.py", role: "script" },
      ],
      blender: { frame: 1, format: "PNG", output_name: "frame_" },
      script_args: ["--out", "out"],
    });
    expect(ok.ok).toBe(true);
    expect(normalizeHeadlessJob({ files: [{ asset_id: ASSET, name: "scene.blend", role: "blend" }], command: "blender -b" }).ok).toBe(false);
    expect(normalizeHeadlessJob({ files: [{ asset_id: ASSET, name: "../scene.blend", role: "blend" }] }).ok).toBe(false);
    expect(normalizeHeadlessJob({ files: [{ asset_id: ASSET, name: "scene.blend", role: "blend" }], script_args: ["/Users/workhard/out"] }).ok).toBe(false);
    expect(normalizeHeadlessJob({ files: [] }).ok).toBe(false);
  });

  it("reads the job from the row and pins the default worker", () => {
    expect(isHeadlessRender({ job_kind: "blender", settings: { method_id: "headless-render" } })).toBe(true);
    expect(isHeadlessRender({ job_kind: "blender", settings: { method_id: "set-build" } })).toBe(false);
    const job = headlessRenderJob({
      method_id: "headless-render",
      files: [{ asset_id: ASSET, name: "scene.blend", role: "blend" }],
      blender: { animation: true, frame_start: 1, frame_end: 4 },
    });
    expect(job.ok).toBe(true);
    expect(normalizeCloudWorkerId(undefined)).toEqual({ ok: true, id: DEFAULT_CLOUD_WORKER });
    expect(normalizeCloudWorkerId("mac-studio-blender").ok).toBe(true);
    expect(normalizeCloudWorkerId("bad id").ok).toBe(false);
  });

  it("signs only a file in this project's folder", () => {
    const file = { asset_id: ASSET, name: "scene.blend", role: "blend" as const };
    const row = {
      id: ASSET,
      user_id: USER,
      project_id: PROJECT,
      asset_type: "other",
      file_url: `${USER}/${PROJECT}/cloud/scene.blend`,
      sha256: "a".repeat(64),
      size_bytes: 12,
      metadata_json: { bucket: "project-references" },
    };
    const located = headlessInputOf(file, row, { userId: USER, projectId: PROJECT }, () => "project-references", ["project-references"]);
    expect(located.ok).toBe(true);
    expect(headlessInputOf(file, { ...row, file_url: `${USER}/other/scene.blend` }, { userId: USER, projectId: PROJECT }, () => "project-references", ["project-references"]).ok).toBe(false);
  });

  it("accepts a worker zip record and refuses a missing hash", () => {
    expect(acceptHeadlessRender({ zip: { sha256: "b".repeat(64), bytes: 40 }, files: ["frame_0001.png"], seconds: 1.2 }).ok).toBe(true);
    expect(acceptHeadlessRender({ zip: { bytes: 40 }, files: ["frame_0001.png"], seconds: 1 }).ok).toBe(false);
    expect(acceptHeadlessRender({ zip: { sha256: "b".repeat(64), bytes: 22 }, files: ["out.png"], seconds: 1 }).ok).toBe(false);
    expect(acceptHeadlessRender({ zip: { sha256: "b".repeat(64), bytes: 40 }, files: ["notes.txt"], seconds: 1 }).ok).toBe(false);
  });
});
