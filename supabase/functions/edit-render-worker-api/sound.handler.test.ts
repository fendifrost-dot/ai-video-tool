// @vitest-environment node
// A cut with placed voiceovers or sound effects is handed only to a render worker that says it mixes them
// (`can: ["sound_clips"]`). An older worker would leave the sounds out and file the cut as finished. A cut with no
// placed sound is handed over as before, whatever the worker says. The edge function's own handler, over tables in memory.
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
type Fake = ReturnType<typeof fakeDb>;
const held: { handler: ((req: Request) => Promise<Response>) | null; db: Fake | null } = {
  handler: null,
  db: null,
};
vi.mock("https://deno.land/std@0.224.0/http/server.ts", () => ({
  serve: (h: (req: Request) => Promise<Response>) => {
    held.handler = h;
  },
}));
vi.mock("https://esm.sh/@supabase/supabase-js@2.45.0", () => ({ createClient: () => held.db }));

const SECRET = "s".repeat(40);
const WORKER = "99999999-9999-4999-8999-999999999999";
const OWNER = "11111111-1111-4111-8111-111111111111";
const PROJECT = "22222222-2222-4222-8222-222222222222";
const JOB = "00000000-0000-4000-8000-00000000000b";
const HOST = "p.supabase.co";

function fakeDb(tables: Record<string, Row[]>) {
  const from = (table: string) => {
    const filters: [string, unknown][] = [];
    let update: Row | null = null;
    const rows = () => (tables[table] ?? []).filter((r) => filters.every(([k, v]) => r[k] === v));
    const q: Row = {
      select: () => q,
      update: (v: Row) => ((update = v), q),
      eq: (k: string, v: unknown) => (filters.push([k, v]), q),
      in: () => q,
      neq: () => q,
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (resolve: (v: unknown) => unknown) => {
        if (update) for (const r of rows()) Object.assign(r, update);
        return Promise.resolve({ data: rows(), error: null }).then(resolve);
      },
    };
    return q;
  };
  return {
    tables,
    from,
    async rpc(_fn: string, args: Row) {
      const row = tables.edit_renders.find(
        (r) => r.status === "queued" && args.p_kinds.includes(r.job_kind),
      );
      if (!row) return { data: [], error: null };
      Object.assign(row, { status: "rendering", worker_id: args.p_worker });
      return { data: [{ ...row }], error: null };
    },
    storage: {
      from: (bucket: string) => ({
        createSignedUrls: async (paths: string[]) => ({
          data: paths.map((path) => ({
            path,
            signedUrl: `https://${HOST}/storage/v1/object/sign/${bucket}/${path}?token=t`,
            error: null,
          })),
          error: null,
        }),
        createSignedUploadUrl: async (path: string) => ({
          data: { signedUrl: `https://${HOST}/up/${path}`, token: "up" },
          error: null,
        }),
      }),
    },
  };
}

const item = (role: string, id: string) => ({
  role,
  assetId: id,
  bucket: "project-clips",
  path: `${OWNER}/${PROJECT}/${id}.mp3`,
});
function world(items: Row[]) {
  return fakeDb({
    edit_render_workers: [
      {
        id: WORKER,
        label: "studio",
        revoked_at: null,
        secret_hash: createHash("sha256").update(SECRET).digest("hex"),
        owner_user_id: OWNER,
      },
    ],
    video_projects: [{ id: PROJECT, user_id: OWNER }],
    edit_renders: [
      {
        id: JOB,
        user_id: OWNER,
        job_kind: "edit",
        kind: "proxy",
        status: "queued",
        settings: null,
        plan: { inputs: { items }, sequence: { projectId: PROJECT } },
      },
    ],
  });
}
async function claim(db: Fake, can?: string[]) {
  held.db = db;
  const res = await held.handler!(
    new Request("https://x.test/", {
      method: "POST",
      headers: { "x-worker-secret": SECRET },
      body: JSON.stringify({
        action: "claim",
        workerId: "w1",
        kinds: ["edit"],
        ...(can ? { can } : {}),
      }),
    }),
  );
  return (await res.json()) as Row;
}

beforeAll(async () => {
  const env: Record<string, string> = {
    SUPABASE_URL: `https://${HOST}`,
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
  };
  vi.stubGlobal("Deno", { env: { get: (key: string) => env[key] } });
  await import("./index.ts");
});

describe("a cut with placed sounds goes only to a worker that mixes them", () => {
  it("stops the job, with the reason, when the worker does not say it can", async () => {
    const db = world([item("picture", "pic"), item("sound", "voice")]);
    expect(await claim(db)).toEqual({ ok: true, render: null, skipped: JOB });
    expect(db.tables.edit_renders[0]).toMatchObject({
      status: "failed",
      error: expect.stringMatching(
        /^This cut has voiceovers or sound effects and the render worker is older than that\./,
      ),
    });
  });

  it("hands it over, with the sound signed, to a worker that says it can", async () => {
    const got = await claim(world([item("picture", "pic"), item("sound", "voice")]), [
      "sound_clips",
    ]);
    expect(got.render?.id).toBe(JOB);
    expect(Object.keys(got.signed)).toEqual(["pic", "voice"]);
  });

  it("hands a cut with no placed sound to an older worker, as before", async () => {
    const got = await claim(world([item("picture", "pic"), item("song", "song")]));
    expect(got.render?.id).toBe(JOB);
  });
});
