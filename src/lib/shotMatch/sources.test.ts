import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchMatchSource,
  fileMatch,
  matchSources,
  useFileMatch,
  useMatchSources,
} from "./sources";

const OWNER = "00000000-0000-4000-8000-000000000001";
const db = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  insert: vi.fn(),
  sign: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/lib/queries/projects", () => ({
  useProject: () => ({ data: { active_variation_id: null } }),
}));
vi.mock("@/lib/queries/shots", () => ({ useProjectShots: () => ({ data: [] }) }));
vi.mock("@/lib/supabase", () => ({ supabase: { from: db.from, rpc: db.rpc } }));
vi.mock("@/lib/authSession", () => ({
  getSessionWithTimeout: async () => ({ user: { id: OWNER } }),
}));
vi.mock("@/lib/storage", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/storage")>()),
  signedUrl: db.sign,
  uploadBytesToBucket: db.upload,
  deleteFromBucket: db.remove,
}));

type Clip = Parameters<typeof matchSources>[2][number];
const clip: Clip = {
  id: "a",
  user_id: OWNER,
  project_id: "p",
  shot_id: "s1",
  asset_type: "generated_clip",
  file_url: `${OWNER}/p/clip.mp4`,
  approval_status: "approved",
  footage_role: null,
  tags: [],
  notes: null,
  duration_seconds: null,
  seconds: "3.5",
  bucket: null,
  mime: "video/mp4",
  filename: "Street.mp4",
  preview: null,
};
const camera: Clip = {
  ...clip,
  id: "cam",
  shot_id: null,
  asset_type: "reference_video",
  approval_status: "pending",
  file_url: `${OWNER}/p/original.MOV`,
  filename: "Blackmagic.MOV",
  footage_role: "performance",
};
const shot = {
  id: "s1",
  project_id: "p",
  variation_id: "v",
  shot_number: 1,
  status: "approved",
} as const;
const primary = {
  project_id: "p",
  variation_id: "v",
  asset_id: "cam",
  shot_id: "s1",
  is_primary: true,
  role: "performance",
  excluded: false,
};
const catalog = matchSources("p", "v", [clip, camera], [shot], []);
const source = catalog.targets[0];
const input = { source, groupName: "Evening", blob: new Blob(["file"]), recipe: { contrast: 1.1 } };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("color and grain source catalog", () => {
  it("uses project-wide approvals and lets camera takes supply a look without approval", () => {
    const { targets, references } = matchSources(
      "p",
      "v",
      [
        clip,
        camera,
        { ...clip, id: "library", shot_id: null, bucket: "project-exports" },
        { ...clip, id: "other", project_id: "other" },
        { ...clip, id: "declined", approval_status: "rejected" },
        { ...clip, id: "retired", approval_status: "archived" },
        { ...clip, id: "old", tags: ["superseded"] },
        { ...clip, id: "preview", preview: { section: "intro" } },
        { ...clip, id: "still", mime: "image/png", file_url: `${OWNER}/p/a.png` },
        { ...clip, id: "bad", bucket: "artist-assets" },
      ],
      [shot],
      [],
    );
    expect(targets.map((t) => t.assetId)).toEqual(["a", "library"]);
    expect(targets[0]).toMatchObject({ label: "Shot 1 · Street.mp4", duration: 3.5 });
    expect(targets[1].bucket).toBe("project-exports");
    expect(references).toHaveLength(3);
    expect(references.find((t) => t.assetId === "cam")).toMatchObject({
      performance: true,
      eligible: false,
      bucket: "project-references",
      path: camera.file_url,
    });
  });

  it("distinguishes identical filenames on separate versions of the same shot", () => {
    const { targets } = matchSources("p", "v", [clip, { ...clip, id: "other" }], [shot], []);
    expect(targets[0].label).not.toBe(targets[1].label);
  });

  it("lets two approved shots sharing one primary take use different settings", () => {
    const shots = [shot, { ...shot, id: "s2", shot_number: 2 }];
    const assignments = [primary, { ...primary, shot_id: "s2" }];
    const { targets, references } = matchSources(
      "p",
      "v",
      [camera, { ...clip, approval_status: "pending" }],
      shots,
      assignments,
    );
    expect(targets.map((t) => t.id)).toEqual(["cam:s1", "cam:s2"]);
    expect(targets.every((t) => t.assetId === "cam")).toBe(true);
    expect(references.filter((r) => r.assetId === "cam")).toHaveLength(1);
  });

  it("does not turn other variations, alternates or excluded takes into approvals", () => {
    const { targets } = matchSources(
      "p",
      "v",
      [camera],
      [shot],
      [
        { ...primary, variation_id: "x" },
        { ...primary, is_primary: false },
        { ...primary, excluded: true },
        { ...primary, role: "reference" },
      ],
    );
    expect(targets).toEqual([]);
  });

  it("pages through a project with more than 1000 assets without opening a clip", async () => {
    const rows = Array.from({ length: 1017 }, (_, i) => ({
      ...clip,
      id: String(i).padStart(4, "0"),
    }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    db.from.mockImplementation(() => {
      let cursor = "",
        count = 0;
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        in() {
          return this;
        },
        neq() {
          return this;
        },
        order() {
          return this;
        },
        gt(_key: string, value: string) {
          cursor = value;
          return this;
        },
        limit(max: number) {
          count = max;
          return this;
        },
        abortSignal: async () => ({ data: rows.filter((r) => r.id > cursor).slice(0, count) }),
      };
    });
    const { result, unmount } = renderHook(() => useMatchSources("p"), {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client }, children),
    });
    await waitFor(() => expect(result.current.targets).toHaveLength(1017));
    expect(db.from).toHaveBeenCalledTimes(3);
    expect(db.sign).not.toHaveBeenCalled();
    unmount();
    client.clear();
  });

  it("requires a positive folder grant before signing an older anonymous upload", async () => {
    const legacy = {
      ...source,
      bucket: "project-references" as const,
      path: "00000000-0000-4000-8000-000000000002/p/clip.mov",
    };
    db.rpc.mockResolvedValueOnce({ data: false }).mockResolvedValueOnce({ data: true });
    await expect(fetchMatchSource(legacy)).rejects.toThrow(/outside/);
    expect(db.sign).not.toHaveBeenCalled();
    const blob = new Blob(["camera"]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, blob: async () => blob }));
    db.sign.mockResolvedValue("signed");
    expect(await fetchMatchSource(legacy)).toBe(blob);
    expect(db.rpc).toHaveBeenCalledWith("storage_legacy_folder_access", {
      bucket: legacy.bucket,
      object_name: legacy.path,
    });
    expect(db.sign).toHaveBeenCalledWith(legacy.bucket, legacy.path);
  });

  it("opens the private original only for its owner, on demand", async () => {
    const blob = new Blob(["original"]);
    const fetcher = vi.fn().mockResolvedValue({ ok: true, blob: async () => blob });
    vi.stubGlobal("fetch", fetcher);
    db.sign.mockResolvedValue("signed");
    for (const path of [
      "other/p/clip.mp4",
      `${OWNER}/other/clip.mp4`,
      `${OWNER}/p/../other/clip.mp4`,
      `${OWNER}/p/%2e%2e/clip.mp4`,
      `${OWNER}/p/clip.mp4?other`,
      `${OWNER}/p/a\nb.mp4`,
    ])
      await expect(fetchMatchSource({ ...source, path })).rejects.toThrow(/outside/);
    expect(db.sign).not.toHaveBeenCalled();
    expect(await fetchMatchSource(source)).toBe(blob);
    expect(db.sign).toHaveBeenCalledWith("project-clips", clip.file_url);
    expect(fetcher).toHaveBeenCalledWith("signed", expect.anything());
  });
});

describe("filing a new matched review copy", () => {
  const spec = { id: "current", spec_hash: "pinned" };
  let active: Clip;
  let specs: (typeof spec)[];
  let failure: { status: number; error: { message: string } } | null;

  beforeEach(() => {
    active = clip;
    specs = [spec];
    failure = null;
    db.remove.mockResolvedValue(undefined);
    db.from.mockImplementation((table: string) => ({
      select() {
        return this;
      },
      eq() {
        return this;
      },
      neq() {
        return this;
      },
      limit: async () => ({ data: specs }),
      maybeSingle: async () => ({
        data: table === "project_assets" ? active : table === "shots" ? shot : null,
      }),
      insert(row: object) {
        db.insert(table, row);
        return {
          select: () => ({ single: async () => failure ?? { data: { id: "new", ...row } } }),
        };
      },
    }));
  });

  it("pins the current spec without replacing the original, changing approval or assigning a shot", async () => {
    const copy = await fileMatch("p", input);
    expect(copy).toMatchObject({
      shot_id: "s1",
      parent_asset_id: "a",
      project_id: "p",
      user_id: OWNER,
      origin: "edit",
      asset_type: "edited_clip",
      approval_status: "pending",
      tags: ["review"],
      metadata_json: {
        shot_spec_id: "current",
        shot_spec_hash: "pinned",
        shot_match: {
          source_asset_id: "a",
          source_shot_id: "s1",
          group: "Evening",
          recipe: input.recipe,
        },
      },
    });
    expect(copy.file_url.startsWith(`${OWNER}/p/matched/`)).toBe(true);
    expect(db.upload).toHaveBeenCalledWith("project-clips", copy.file_url, input.blob, "video/mp4");
    expect(db.insert).toHaveBeenCalledTimes(1);
    expect(db.insert).toHaveBeenCalledWith("project_assets", expect.anything());
  });

  it("adds a review copy to the reference catalog without invalidating every page after each render", async () => {
    const client = new QueryClient();
    const key = ["project_assets", "project", "p", "shot-match"];
    client.setQueryData(key, [clip]);
    const { result, unmount } = renderHook(() => useFileMatch("p"), {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client }, children),
    });
    await act(async () => {
      await result.current.mutateAsync(input);
    });
    const updated = matchSources("p", "v", client.getQueryData<Clip[]>(key)!, [shot], []);
    expect(client.getQueryState(key)?.isInvalidated).toBe(false);
    expect(updated.references.map((r) => r.assetId)).toEqual(["new", "a"]);
    expect(updated.targets.map((r) => r.assetId)).toEqual(["a"]);
    unmount();
    client.clear();
  });

  it("keeps a project-only review copy for absent or ambiguous current specs", async () => {
    for (specs of [[], [spec, { ...spec, id: "other" }]]) {
      const copy = await fileMatch("p", input);
      expect(copy.shot_id).toBeNull();
      expect(copy.metadata_json).not.toHaveProperty("shot_spec_id");
      expect(copy.metadata_json).toMatchObject({ shot_match: { source_shot_id: "s1" } });
    }
  });

  it("stops before upload for a wrong project, withdrawn approval or replaced file", async () => {
    await expect(fileMatch("another", input)).rejects.toThrow(/this project/);
    for (active of [
      { ...clip, approval_status: "rejected" as const },
      { ...clip, file_url: `${OWNER}/p/b.mp4` },
      { ...clip, approval_status: "pending" as const },
    ]) {
      await expect(fileMatch("p", input)).rejects.toThrow(/changed/);
    }
    expect(db.upload).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("cleans up only its own new upload when the database refuses the insert", async () => {
    failure = { status: 400, error: { message: "stale spec" } };
    await expect(fileMatch("p", input)).rejects.toThrow(/stale spec/);
    expect(db.remove).toHaveBeenCalledWith("project-clips", db.upload.mock.calls[0][1]);
    expect(db.remove.mock.calls[0][1]).not.toBe(clip.file_url);
  });

  it("cancels before filing if stopped during upload", async () => {
    const controller = new AbortController();
    db.upload.mockImplementationOnce(() => controller.abort());
    await expect(fileMatch("p", { ...input, signal: controller.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(db.remove).toHaveBeenCalledWith("project-clips", db.upload.mock.calls[0][1]);
    expect(db.insert).not.toHaveBeenCalled();
  });
});
