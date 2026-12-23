// @vitest-environment node
// The worker API's own handler, run for a mask-in: the claim, `complete` and `fail`, through the function's own
// code, over tables held in memory (the same stand-in shotGuide.handler.test.ts uses). The two modules it loads by
// URL (the server and the database client) are stood in for; everything else is the function's own code. The
// tables answer a read, an update and an insert by the filters the handler gives, so a filter that is taken out of
// the handler changes what a test here sees.
//
// The worker's `complete` body is one real run's, kept by workers/blender/maskInJob.test.ts as a fixture: Blender,
// ffmpeg and the worker's Python on synthetic media. Numbers and hashes; no picture, no link, no path.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MATTE_ID, MATTE_SHA, SHOT_ID, TAKE_ID, TAKE_SHA } from "../../../workers/blender/__fixtures__/shotGuideReport.mjs";
import { SIGN_TTL_SECONDS } from "../_shared/editMedia.ts";
import { songCopyPath } from "../_shared/craneSong.ts";
import { maskInPaths } from "../_shared/maskInJob.ts";
import { MASK_IN_FINISH } from "../_shared/maskIn.ts";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
type Fake = ReturnType<typeof fakeDb>;
const held: { handler: ((req: Request) => Promise<Response>) | null; db: Fake | null } = { handler: null, db: null };
vi.mock("https://deno.land/std@0.224.0/http/server.ts", () => ({
  serve: (h: (req: Request) => Promise<Response>) => {
    held.handler = h;
  },
}));
vi.mock("https://esm.sh/@supabase/supabase-js@2.45.0", () => ({ createClient: () => held.db }));

const SECRET = "s".repeat(40);
const SECRET_HASH = createHash("sha256").update(SECRET).digest("hex");
const WORKER = "99999999-9999-4999-8999-999999999999";
const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "33333333-3333-4333-8333-333333333333";
const PROJECT = "22222222-2222-4222-8222-222222222222";
const PROJECT_2 = "44444444-4444-4444-8444-444444444444";
const GUIDE = "00000000-0000-4000-8000-00000000000a";
const JOB = "00000000-0000-4000-8000-00000000000b";
const MASK = "00000000-0000-4000-8000-00000000000c";
const OTHER_JOB = "00000000-0000-4000-8000-0000000000cc";
const SONG = "00000000-0000-4000-8000-0000000000e1";
const WORKER_ID = `studio:${WORKER}:w1`;
const HOST = "p.supabase.co";
const READ_TOKEN = "READTOKEN-7f3a";
const UP_TOKEN = "UPTOKEN-55c1";
const kept = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBody.json", "utf8")) as { spec: Row; plateAssetId: string; options: Row; maskIn: Row };
const spec = kept.spec;
const PLATE = kept.plateAssetId;
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** Tables in memory, behind the calls the handler makes of its database client. */
function fakeDb(tables: Record<string, Row[]>) {
  let made = 0;
  const log: { table: string; op: string; filters: [string, string, unknown][]; values: Row | null }[] = [];
  const signedReads: { bucket: string; path: string; ttl: number }[] = [];
  const signedUploads: string[] = [];
  const opts = {
    /** Paths whose read link cannot be signed. */
    unsignable: new Set<string>(),
    /** Run once, when the first upload link is signed: something that happens between a read and a write. */
    onUploadSign: null as null | (() => void),
    /** Run once, as the first asset row is made: something that happens while a render's files are being filed. */
    onFirstAsset: null as null | (() => void),
    /** Answer one coming read or write of a table with an error. */
    failNext: [] as { table: string; op: string; message: string }[],
    /** The claim answers with a queued job whoever it belongs to: the handler's own check is what is left. */
    claimIgnoresOwner: false,
  };
  const from = (table: string) => {
    const call = { table, op: "select", filters: [] as [string, string, unknown][], values: null as Row | null };
    log.push(call);
    let limit: number | null = null;
    let order: { key: string; ascending: boolean } | null = null;
    const hit = (r: Row) =>
      call.filters.every(([how, key, value]) => (how === "eq" ? r[key] === value : how === "neq" ? r[key] !== value : (value as unknown[]).includes(r[key])));
    const run = (): { data: Row[] | null; error: { message: string } | null } => {
      const fail = opts.failNext.findIndex((f) => f.table === table && f.op === call.op);
      if (fail >= 0) return { data: null, error: { message: opts.failNext.splice(fail, 1)[0].message } };
      const rows = (tables[table] ??= []);
      if (call.op === "insert") {
        if (table === "project_assets" && opts.onFirstAsset) {
          const now = opts.onFirstAsset;
          opts.onFirstAsset = null;
          now();
        }
        made += 1;
        const row = { id: `00000000-0000-4000-8000-0000000a${String(made).padStart(4, "0")}`, created_at: `2026-12-10T12:00:${String(made).padStart(2, "0")}Z`, ...call.values };
        rows.push(row);
        return { data: [copy(row)], error: null };
      }
      let found = rows.filter(hit);
      if (call.op === "update") {
        for (const r of found) Object.assign(r, copy(call.values));
        return { data: found.map(copy), error: null };
      }
      if (order) found = [...found].sort((a, b) => String(a[order!.key]).localeCompare(String(b[order!.key])) * (order!.ascending ? 1 : -1));
      if (limit !== null) found = found.slice(0, limit);
      return { data: found.map(copy), error: null };
    };
    const q = {
      select: () => q,
      insert: (v: Row) => ((call.op = "insert"), (call.values = v), q),
      update: (v: Row) => ((call.op = "update"), (call.values = v), q),
      eq: (k: string, v: unknown) => (call.filters.push(["eq", k, v]), q),
      neq: (k: string, v: unknown) => (call.filters.push(["neq", k, v]), q),
      in: (k: string, v: unknown[]) => (call.filters.push(["in", k, v]), q),
      order: (key: string, o: { ascending: boolean }) => ((order = { key, ascending: o.ascending }), q),
      limit: (n: number) => ((limit = n), q),
      maybeSingle: async () => {
        const got = run();
        return { data: got.data?.[0] ?? null, error: got.error };
      },
      single: async () => {
        const got = run();
        return { data: got.data?.[0] ?? null, error: got.error ?? (got.data?.length ? null : { message: "no row" }) };
      },
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => Promise.resolve(run()).then(resolve, reject),
    };
    return q;
  };
  return {
    tables,
    log,
    signedReads,
    signedUploads,
    opts,
    from,
    async rpc(fn: string, args: Row) {
      if (fn !== "claim_edit_render_kinds") return { data: null, error: { message: `no function ${fn}` } };
      const row = (tables.edit_renders ?? []).find((r) => r.status === "queued" && args.p_kinds.includes(r.job_kind) && (opts.claimIgnoresOwner || r.user_id === args.p_owner));
      if (!row) return { data: [], error: null };
      Object.assign(row, { status: "rendering", worker_id: args.p_worker });
      return { data: [copy(row)], error: null };
    },
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: async (path: string, ttl: number) => {
          if (opts.unsignable.has(path)) return { data: null, error: { message: "Object not found" } };
          signedReads.push({ bucket, path, ttl });
          return { data: { signedUrl: `https://${HOST}/storage/v1/object/sign/${bucket}/${path}?token=${READ_TOKEN}` }, error: null };
        },
        createSignedUploadUrl: async (path: string) => {
          const first = signedUploads.length === 0;
          signedUploads.push(path);
          if (first && opts.onUploadSign) opts.onUploadSign();
          return { data: { signedUrl: `https://${HOST}/storage/v1/object/upload/sign/${bucket}/${path}?token=${UP_TOKEN}`, token: UP_TOKEN }, error: null };
        },
      }),
    },
  };
}

const assetRow = (id: string, over: Row = {}): Row => ({ id, user_id: OWNER, project_id: PROJECT, asset_type: "reference_video", file_url: `${OWNER}/${PROJECT}/takes/${id}.mp4`, sha256: id === TAKE_ID ? TAKE_SHA : MATTE_SHA, size_bytes: 9_000_000, metadata_json: null, created_at: "2026-12-01T00:00:00Z", ...over });
const plateRow = (over: Row = {}): Row => assetRow(PLATE, { asset_type: "generated_clip", file_url: `${OWNER}/${PROJECT}/generated/plate.mp4`, sha256: "d1".repeat(32), ...over });
const jobRow = (over: Row = {}): Row => ({ id: JOB, user_id: OWNER, project_id: PROJECT, job_kind: "blender", status: "queued", worker_id: null, last_worker_id: null, progress: 0, log_text: "", error: null, settings: { method_id: "mask-in", mask_in_id: MASK, guide_id: GUIDE, spec_revision: 2, shot_id: SHOT_ID, plate_asset_id: PLATE }, ...over });
const maskRow = (over: Row = {}): Row => ({ id: MASK, user_id: OWNER, project_id: PROJECT, guide_id: GUIDE, spec_revision: 2, shot_id: SHOT_ID, plate_asset_id: PLATE, options: {}, status: "queued", job_id: JOB, clip_path: null, report: null, error: null, ...over });
const guideRow = (over: Row = {}): Row => ({ id: GUIDE, user_id: OWNER, project_id: PROJECT, name: "B1 push in", status: "complete", spec: copy(spec), spec_revision: 2, shot_id: SHOT_ID, ...over });
const songRow = (): Row => ({ id: SONG, user_id: OWNER, project_id: PROJECT, asset_type: "audio", file_url: `${OWNER}/${PROJECT}/song.wav`, sha256: "e".repeat(64), size_bytes: 27_000_000, metadata_json: { bucket: "project-audio" }, created_at: "2026-11-01T00:00:00Z" });

/** A project with one queued mask-in job: its mask-in, its guide, the guide's shot, the card's two assets and the plate, all the worker's owner's. */
function world(over: Partial<Record<string, Row[]>> = {}): Record<string, Row[]> {
  return {
    edit_render_workers: [{ id: WORKER, label: "studio", revoked_at: null, secret_hash: SECRET_HASH, owner_user_id: OWNER }],
    video_projects: [{ id: PROJECT, user_id: OWNER }, { id: PROJECT_2, user_id: OTHER }],
    edit_renders: [jobRow()],
    mask_ins: [maskRow()],
    shot_guides: [guideRow()],
    shots: [{ id: SHOT_ID, user_id: OWNER, project_id: PROJECT, timestamp_start: 24.9 }],
    project_assets: [assetRow(TAKE_ID), assetRow(MATTE_ID, { asset_type: "generated_clip" }), plateRow()],
    ...over,
  } as Record<string, Row[]>;
}

async function call(db: Fake, body: Row, secret = SECRET) {
  held.db = db;
  const res = await held.handler!(new Request("https://x.test/edit-render-worker-api", { method: "POST", headers: { "x-worker-secret": secret, "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, body: (await res.json()) as Row };
}
const claim = (db: Fake, can: unknown = ["mask_in"]) => call(db, { action: "claim", workerId: "w1", kinds: ["blender"], can });
const job = (db: Fake) => db.tables.edit_renders.find((r) => r.id === JOB) as Row;
const mask = (db: Fake) => db.tables.mask_ins.find((r) => r.id === MASK) as Row;
/** Everything the tables hold, as text: what a stored link or token would be found in. */
const stored = (db: Fake) => JSON.stringify(db.tables);

/** A claim that was stopped: the job and its mask-in both say why, and nothing was handed over. */
function expectStopped(db: Fake, got: { status: number; body: Row }, why: string | RegExp) {
  expect(got).toEqual({ status: 200, body: { ok: true, render: null, skipped: JOB } });
  expect(job(db).status).toBe("failed");
  expect(job(db).error).toMatch(why);
  expect(mask(db)).toMatchObject({ status: "failed", error: job(db).error });
  expect([db.signedReads, db.signedUploads]).toEqual([[], []]);
}

/** What Storage answers when a file's size is read back: a ranged read that names the whole size. */
const sizes = new Map<string, number>();
/** Run once, as the first file's size is read back: something that happens after the report is accepted and before anything is filed. */
const hooks: { onSizeRead: null | (() => void) } = { onSizeRead: null };
const paths = maskInPaths(OWNER, PROJECT, GUIDE, JOB, 6);
const sentFiles = kept.maskIn.files as { clip: Row; report: Row; stills: Row[] };
const uploadedSizes = () => {
  sizes.clear();
  sizes.set(paths.clip, sentFiles.clip.bytes);
  sizes.set(paths.report, sentFiles.report.bytes);
  paths.stills.forEach((s, i) => sizes.set(s.path, sentFiles.stills[i].bytes));
};
const sent = (over: (body: Row) => void = () => {}) => {
  const body = copy(kept.maskIn);
  over(body);
  return body;
};
/** A job this worker has claimed and is rendering, as `complete` finds it. */
const claimed = (over: Partial<Record<string, Row[]>> = {}) => fakeDb(world({ edit_renders: [jobRow({ status: "rendering", worker_id: WORKER_ID })], mask_ins: [maskRow({ status: "rendering" })], ...over }));
const complete = (db: Fake, body: Row = {}) => call(db, { action: "complete", workerId: "w1", renderId: JOB, maskIn: sent(), ...body });
const assetsMade = (db: Fake) => db.tables.project_assets.filter((r) => ![TAKE_ID, MATTE_ID, PLATE, SONG].includes(r.id));

beforeAll(async () => {
  const env: Record<string, string> = { SUPABASE_URL: `https://${HOST}`, SUPABASE_SERVICE_ROLE_KEY: "service-key" };
  vi.stubGlobal("Deno", { env: { get: (key: string) => env[key] } });
  vi.stubGlobal("fetch", async (url: string) => {
    const path = decodeURIComponent(new URL(String(url)).pathname.replace(/^\/storage\/v1\/object\/sign\/[^/]+\//, ""));
    if (hooks.onSizeRead) {
      const now = hooks.onSizeRead;
      hooks.onSizeRead = null;
      now();
    }
    const size = sizes.get(path);
    if (size === undefined) return new Response("not found", { status: 404 });
    return new Response("x", { status: 206, headers: { "content-range": `bytes 0-0/${size}` } });
  });
  await import("./index.ts");
});
beforeEach(() => {
  uploadedSizes();
  hooks.onSizeRead = null;
});

describe("a mask-in is claimed", () => {
  it("is handed the guide's spec, the row's plate and options, the card's take and matte and the plate signed, and seven signed uploads", async () => {
    const db = fakeDb(world());
    const got = await claim(db);
    expect(got.status).toBe(200);
    expect(got.body).toMatchObject({
      ok: true,
      render: { id: JOB },
      upload: null,
      guide: { id: GUIDE, name: "B1 push in", spec, specRevision: 2, shotId: SHOT_ID },
      maskIn: { id: MASK, plateAssetId: PLATE, options: { frame_map: null, finish: { ...MASK_IN_FINISH } } },
      uploads: { clip: { path: paths.clip, token: UP_TOKEN }, report: { path: paths.report }, stills: paths.stills.map((s) => ({ label: s.label, frame: s.frame, path: s.path })) },
    });
    const link = (bucket: string, path: string) => `https://${HOST}/storage/v1/object/sign/${bucket}/${path}?token=${READ_TOKEN}`;
    const takePath = `${OWNER}/${PROJECT}/takes/${TAKE_ID}.mp4`;
    const mattePath = `${OWNER}/${PROJECT}/takes/${MATTE_ID}.mp4`;
    const platePath = `${OWNER}/${PROJECT}/generated/plate.mp4`;
    expect(got.body.takes).toHaveLength(1);
    expect(got.body.takes[0]).toMatchObject({ card: "him", take: { role: "take", assetId: TAKE_ID, path: takePath, sha256: TAKE_SHA }, matte: { role: "matte", assetId: MATTE_ID, path: mattePath } });
    expect(got.body.takes[0].take.signedUrl).toBe(link(got.body.takes[0].take.bucket, takePath));
    expect(got.body.plate).toMatchObject({ role: "plate", assetId: PLATE, path: platePath, name: "plate.mp4", signedUrl: link(got.body.plate.bucket, platePath) });
    expect(db.signedReads.map((r) => [r.path, r.ttl])).toEqual([[takePath, SIGN_TTL_SECONDS], [mattePath, SIGN_TTL_SECONDS], [platePath, SIGN_TTL_SECONDS]]);
    // the three assets were read as the job's own user's, in the job's own project
    const read = db.log.find((c) => c.table === "project_assets" && c.op === "select")!;
    expect(read.filters).toEqual([["in", "id", [TAKE_ID, MATTE_ID, PLATE]], ["eq", "user_id", OWNER], ["eq", "project_id", PROJECT]]);
    // and the mask-in and the guide the same way
    for (const table of ["mask_ins", "shot_guides", "shots"]) {
      const first = db.log.find((c) => c.table === table && c.op === "select")!;
      expect(first.filters.slice(1)).toEqual([["eq", "user_id", OWNER], ["eq", "project_id", PROJECT]]);
    }
    expect(db.signedUploads).toEqual([paths.clip, paths.report, ...paths.stills.map((s) => s.path)]);
    expect(db.signedUploads).toHaveLength(7);
    expect(paths.stills.map((s) => s.label)).toEqual(["first", "middle", "last", "head_closest", "head_outline_touched"]);
    // this take's row names no parent and no source: nothing is said of where it came from
    expect("derived" in got.body.takes[0].take).toBe(false);
    expect(mask(db)).toMatchObject({ status: "rendering", error: null });
    expect(job(db)).toMatchObject({ status: "rendering", worker_id: WORKER_ID });
    // a signed link is handed to the worker and written nowhere
    expect(stored(db)).not.toMatch(/token=|READTOKEN|UPTOKEN|\/object\/sign\//);
  });

  it("says when the card's take is itself a copy made from another asset, from the take's own row and no other read", async () => {
    const source = "00000000-0000-4000-8000-0000000000f1";
    const placed = fakeDb(world({ project_assets: [assetRow(TAKE_ID, { metadata_json: { bucket: "project-references", derived_from: { asset_id: source, method: "placed-take", note: "anything else is left behind" } } }), assetRow(MATTE_ID, { asset_type: "generated_clip" }), plateRow()] }));
    const got = await claim(placed);
    expect(got.body.takes[0].take.derived).toEqual({ method: "placed-take", asset_id: source, parent: false });
    // the matte and the plate carry no such word, whatever their rows say
    expect("derived" in got.body.takes[0].matte).toBe(false);
    expect("derived" in got.body.plate).toBe(false);
    // no read was added for it: the assets are read once, as before
    expect(placed.log.filter((c) => c.table === "project_assets" && c.op === "select")).toHaveLength(1);
    const versioned = fakeDb(world({ project_assets: [assetRow(TAKE_ID, { parent_asset_id: source }), assetRow(MATTE_ID, { asset_type: "generated_clip" }), plateRow()] }));
    expect((await claim(versioned)).body.takes[0].take.derived).toEqual({ method: null, asset_id: source, parent: true });
  });

  it("reads what to do from the mask-in's row, never from the job row: another plate or other options on the job change nothing", async () => {
    const db = fakeDb(world({ edit_renders: [jobRow({ settings: { method_id: "mask-in", mask_in_id: MASK, plate_asset_id: TAKE_ID, options: { finish: { wrap: 0.5 } }, guide_id: OTHER_JOB, spec_revision: 9 } })], mask_ins: [maskRow({ options: { frame_map: "nearest", finish: { grain: 0 } } })] }));
    const got = await claim(db);
    expect(got.body.maskIn).toEqual({ id: MASK, plateAssetId: PLATE, options: { frame_map: "nearest", finish: { ...MASK_IN_FINISH, grain: 0 } } });
    expect(got.body.guide).toMatchObject({ id: GUIDE, specRevision: 2 });
  });

  it("hands the song for the review copy too, at the guide's shot's place on the song, and records which song without its link", async () => {
    const db = fakeDb(world({ project_assets: [assetRow(TAKE_ID), assetRow(MATTE_ID), plateRow(), songRow()] }));
    const got = await claim(db, ["mask_in", "song_copy"]);
    expect(got.body.song).toMatchObject({ role: "song", assetId: SONG, startSeconds: 24.9 });
    expect(got.body.songUpload.path).toBe(songCopyPath(OWNER, PROJECT, JOB));
    expect(job(db).settings.song_copy).toEqual({ song_asset_id: SONG, start_seconds: 24.9, song_sha256: "e".repeat(64) });
    expect(stored(db)).not.toMatch(/token=|READTOKEN|UPTOKEN/);
  });

  it("is not handed to a worker that does not say it masks him in", async () => {
    for (const can of [[], ["shot_guide", "song_copy"], "mask_in", null]) {
      const db = fakeDb(world());
      expectStopped(db, await claim(db, can), /^This job masks him in over a plate and the Studio worker is older than that\./);
    }
  });

  it("is not run for an account this worker does not belong to, even when the claim answers with its job", async () => {
    const theirs = () =>
      world({
        video_projects: [{ id: PROJECT, user_id: OTHER }],
        edit_renders: [jobRow({ user_id: OTHER })],
        mask_ins: [maskRow({ user_id: OTHER })],
        shot_guides: [guideRow({ user_id: OTHER })],
        shots: [{ id: SHOT_ID, user_id: OTHER, project_id: PROJECT, timestamp_start: 1 }],
        project_assets: [assetRow(TAKE_ID, { user_id: OTHER }), assetRow(MATTE_ID, { user_id: OTHER }), plateRow({ user_id: OTHER })],
      });
    const db = fakeDb(theirs());
    db.opts.claimIgnoresOwner = true;
    expectStopped(db, await claim(db), /^this worker does not run jobs for this account$/);
    const keptToOwner = fakeDb(theirs());
    expect((await claim(keptToOwner)).body).toEqual({ ok: true, render: null });
    expect(job(keptToOwner).status).toBe("queued");
  });

  it("is stopped when the mask-in, its guide or its shot is another project's, another account's, or gone: each is read as the job's own", async () => {
    const twoProjects = [{ id: PROJECT, user_id: OWNER }, { id: PROJECT_2, user_id: OWNER }];
    const stoppedJob = async (over: Partial<Record<string, Row[]>>) => {
      const db = fakeDb(world({ video_projects: twoProjects, ...over }));
      const got = await claim(db);
      expect(got.body).toEqual({ ok: true, render: null, skipped: JOB });
      expect([db.signedReads, db.signedUploads]).toEqual([[], []]);
      return job(db).error as string;
    };
    expect(await stoppedJob({ mask_ins: [maskRow({ project_id: PROJECT_2 })] })).toMatch(/mask-in this job renders was not found/);
    expect(await stoppedJob({ mask_ins: [maskRow({ user_id: OTHER })] })).toMatch(/mask-in this job renders was not found/);
    expect(await stoppedJob({ mask_ins: [] })).toMatch(/mask-in this job renders was not found/);
    expect(await stoppedJob({ shot_guides: [guideRow({ project_id: PROJECT_2 })] })).toMatch(/shot guide this mask-in goes through was not found/);
    expect(await stoppedJob({ shot_guides: [guideRow({ user_id: OTHER })] })).toMatch(/shot guide this mask-in goes through was not found/);
    expect(await stoppedJob({ shots: [{ id: SHOT_ID, user_id: OWNER, project_id: PROJECT_2 }] })).toMatch(/shot this mask-in is for was not found/);
    expect(await stoppedJob({ edit_renders: [jobRow({ project_id: PROJECT_2 })], video_projects: [{ id: PROJECT, user_id: OWNER }, { id: PROJECT_2, user_id: OTHER }] })).toBe("the job names a project that is not its user's");
  });

  it("is stopped when the mask-in does not name this job back: a job row a client made does nothing", async () => {
    const db = fakeDb(world({ mask_ins: [maskRow({ job_id: OTHER_JOB })] }));
    const got = await claim(db);
    expect(got.body).toEqual({ ok: true, render: null, skipped: JOB });
    expect(job(db)).toMatchObject({ status: "failed", error: "this job is not the one that renders its mask-in" });
    // it is the other job's mask-in: this job neither starts it nor fails it
    expect(mask(db)).toMatchObject({ status: "queued", job_id: OTHER_JOB, error: null });
    expect([db.signedReads, db.signedUploads]).toEqual([[], []]);
  });

  it("is stopped when the guide was saved again after the mask-in was queued, or no longer has exactly one take card", async () => {
    const saved = fakeDb(world({ shot_guides: [guideRow({ spec_revision: 3 })] }));
    expectStopped(saved, await claim(saved), /saved again after this mask-in was queued \(the mask-in is for revision 2, the guide is at revision 3\)/);
    const none = fakeDb(world({ shot_guides: [guideRow({ spec: { ...copy(spec), people: [(spec.people as Row[])[1]] } })] }));
    expectStopped(none, await claim(none), /take card/);
  });

  it("signs no file that is another account's, another project's, outside the project's folder, or not a video", async () => {
    const cases: [string, Row[], RegExp][] = [
      ["the plate is not in the project", [assetRow(TAKE_ID), assetRow(MATTE_ID)], /^the plate \(asset .*\) cannot be used: the asset was not found\. A plate is a video asset of this project\./],
      ["the plate is another account's", [assetRow(TAKE_ID), assetRow(MATTE_ID), plateRow({ user_id: OTHER })], /^the plate .* cannot be used: the asset was not found/],
      ["the plate is another project's", [assetRow(TAKE_ID), assetRow(MATTE_ID), plateRow({ project_id: PROJECT_2 })], /^the plate .* cannot be used: the asset was not found/],
      ["the plate's file is in another account's folder", [assetRow(TAKE_ID), assetRow(MATTE_ID), plateRow({ file_url: `${OTHER}/${PROJECT}/generated/plate.mp4` })], /^the plate .* not in this project's folder/],
      ["the plate is a still", [assetRow(TAKE_ID), assetRow(MATTE_ID), plateRow({ asset_type: "reference_image" })], /^the plate .* is not a video asset/],
      ["the plate is the song", [assetRow(TAKE_ID), assetRow(MATTE_ID), plateRow({ asset_type: "audio" })], /^the plate .* wrong kind of file/],
      ["the matte is gone", [assetRow(TAKE_ID), plateRow()], /^him: its matte/],
    ];
    for (const [what, assets, why] of cases) {
      const db = fakeDb(world({ project_assets: assets }));
      const got = await claim(db);
      expect([what, got.body]).toEqual([what, { ok: true, render: null, skipped: JOB }]);
      expect(job(db).error).toMatch(why);
      expect([what, db.signedReads, db.signedUploads]).toEqual([what, [], []]);
      expect(mask(db).status).toBe("failed");
    }
  });

  it("is stopped when a file cannot be signed, or the mask-in is deleted while the claim is under way", async () => {
    const unsigned = fakeDb(world());
    unsigned.opts.unsignable.add(`${OWNER}/${PROJECT}/generated/plate.mp4`);
    const got = await claim(unsigned);
    expect(got.body).toEqual({ ok: true, render: null, skipped: JOB });
    expect(job(unsigned).error).toBe(`the plate (asset ${PLATE}) could not be signed: the file may not be in Storage`);
    expect(unsigned.signedUploads).toEqual([]);
    const gone = fakeDb(world());
    gone.opts.onUploadSign = () => void gone.tables.mask_ins.splice(0, 1);
    expect((await claim(gone)).body).toEqual({ ok: true, render: null, skipped: JOB });
    expect(job(gone).error).toBe("the mask-in was deleted as this render started. Queue it again.");
  });

  it("fails only the mask-in that names this job back, and only while it is waiting or rendering", async () => {
    const stop = async (row: Row) => {
      const db = fakeDb(world({ mask_ins: [row] }));
      await claim(db, []);
      expect(job(db).status).toBe("failed");
      return mask(db);
    };
    expect(await stop(maskRow())).toMatchObject({ status: "failed" });
    expect(await stop(maskRow({ status: "rendering" }))).toMatchObject({ status: "failed" });
    expect(await stop(maskRow({ job_id: OTHER_JOB }))).toMatchObject({ status: "queued", error: null });
    expect(await stop(maskRow({ status: "complete", clip_path: "x" }))).toMatchObject({ status: "complete", error: null });
    expect(await stop(maskRow({ user_id: OTHER }))).toMatchObject({ status: "queued", error: null });
  });
});

describe("a mask-in through a guide that leaves objects of its set out (set.leave_out)", () => {
  // a mask-in reads the guide's camera and its take card and draws no set: the list means nothing to it
  const plan = JSON.parse(readFileSync("workers/blender/__fixtures__/meditate_terrace_plan.json", "utf8")) as Row;
  const leaving = (names: string[]): Row => ({ ...copy(spec), set: { ...(spec.set as Row), leave_out: names } });
  const KNOWS = ["mask_in", "shot_guide_leave_out"];

  it("is claimed like any other: the same files signed, the guide's spec handed as it is stored, and no set read for the list", async () => {
    // "no_such_object" is in no plan: a mask-in never holds the names to a plan
    for (const names of [["cushion"], ["no_such_object", "cushion"]]) {
      const less = leaving(names);
      const db = fakeDb(world({ shot_guides: [guideRow({ spec: less })] }));
      const got = await claim(db, KNOWS);
      expect(got.body).toMatchObject({ ok: true, render: { id: JOB }, guide: { id: GUIDE, spec: less, specRevision: 2 }, maskIn: { id: MASK, plateAssetId: PLATE } });
      expect(got.body.guide.spec.set.leave_out).toEqual(names);
      expect("set" in got.body).toBe(false);
      expect(db.log.some((c) => c.table === "built_sets")).toBe(false);
      expect(db.signedReads).toHaveLength(3);
      expect(db.signedUploads).toHaveLength(7);
      expect(mask(db)).toMatchObject({ status: "rendering", error: null });
    }
    // and the plain guide's claim hands exactly the same things but for the spec
    const plain = fakeDb(world());
    const less = fakeDb(world({ shot_guides: [guideRow({ spec: leaving(["cushion"]) })] }));
    const [a, b] = [await claim(plain, KNOWS), await claim(less, KNOWS)];
    expect({ ...b.body, guide: { ...b.body.guide, spec: null } }).toEqual({ ...a.body, guide: { ...a.body.guide, spec: null } });
  });

  it("is handed only to a worker that knows the field: an older worker's own check of the guide would refuse it", async () => {
    // an empty list too: the older check refuses a spec that carries the field, whatever it holds
    for (const names of [["cushion"], []]) {
      for (const can of [["mask_in"], ["mask_in", "shot_guide", "song_copy"]]) {
        const db = fakeDb(world({ shot_guides: [guideRow({ spec: leaving(names) })] }));
        expectStopped(db, await claim(db, can), "This mask-in's guide carries a list of set objects to leave out (set.leave_out), and the Studio worker is older than that field. Update the worker on the Studio (pull and restart), then queue the mask-in again.");
      }
    }
    // a worker that knows the field takes an empty list, and a guide with no list goes to any worker that masks him in
    const empty = fakeDb(world({ shot_guides: [guideRow({ spec: leaving([]) })] }));
    expect((await claim(empty, KNOWS)).body).toMatchObject({ ok: true, render: { id: JOB } });
    expect((await claim(fakeDb(world()))).body).toMatchObject({ ok: true, render: { id: JOB } });
  });

  it("reads the set's sun for a shadow as before, whatever the list names: the plan is not handed and the names are not held to it", async () => {
    const cast = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodyShadow.json", "utf8")) as { options: Row };
    const setRow: Row = { id: (spec.set as Row).id, user_id: OWNER, project_id: PROJECT, name: "Meditate terrace", plan: copy(plan), plan_revision: (spec.set as Row).plan_revision };
    for (const names of [["cushion"], ["no_such_object"]]) {
      const db = fakeDb(world({ mask_ins: [maskRow({ options: cast.options })], built_sets: [setRow], shot_guides: [guideRow({ spec: leaving(names) })] }));
      const got = await claim(db, KNOWS);
      expect(got.body).toMatchObject({ ok: true, render: { id: JOB }, set: { sun: { elevation: 45, azimuth: 258 } } });
      expect(Object.keys(got.body.set).sort()).toEqual(["id", "name", "planRevision", "sun"]);
    }
  });

  it("is completed and filed exactly as the same render through the plain guide is", async () => {
    const plain = claimed();
    const less = claimed({ shot_guides: [guideRow({ spec: leaving(["cushion", "no_such_object"]) })] });
    const [a, b] = [await complete(plain), await complete(less)];
    expect(b.status).toBe(200);
    expect(b.body).toMatchObject({ ok: true, maskInId: MASK, status: "complete", clipPath: paths.clip });
    expect({ ...b.body, assetIds: null }).toEqual({ ...a.body, assetIds: null });
    expect(mask(less).report).toEqual(mask(plain).report);
    expect(JSON.stringify(mask(less).report)).not.toMatch(/leave_out|no_such_object|cushion/);
    expect(assetsMade(less).map((r) => [r.asset_type, r.file_url, r.notes])).toEqual(assetsMade(plain).map((r) => [r.asset_type, r.file_url, r.notes]));
  });
});

describe("a mask-in through a guide with props", () => {
  // a mask-in draws no set and no prop, but an older worker's check of the whole guide refuses the field
  const book = { name: "book", kind: "box", size: [0.16, 0.24, 0.04], path: [{ frame: 1, at: [0, 0, 1.2] }, { frame: 6, at: [0.4, 0, 0] }] };
  const carrying = (props: Row[]): Row => ({ ...copy(spec), props });

  it("is handed only to a worker that knows the field, an empty list too, and then as any other mask-in", async () => {
    for (const props of [[book], []]) {
      for (const can of [["mask_in"], ["mask_in", "shot_guide", "shot_guide_leave_out"]]) {
        const db = fakeDb(world({ shot_guides: [guideRow({ spec: carrying(props) })] }));
        expectStopped(db, await claim(db, can), "This mask-in's guide carries props (plain solids that stand or move along a path), and the Studio worker is older than that field. Update the worker on the Studio (pull and restart), then queue the mask-in again.");
      }
      const db = fakeDb(world({ shot_guides: [guideRow({ spec: carrying(props) })] }));
      const got = await claim(db, ["mask_in", "shot_guide_props"]);
      expect(got.body).toMatchObject({ ok: true, render: { id: JOB }, guide: { id: GUIDE } });
      expect(got.body.guide.spec.props).toEqual(props);
    }
  });
});

describe("a mask-in's render is completed", () => {
  it("is accepted with the proof at 0, read back from Storage, filed on the guide's shot as reference, and written on the mask-in and the job", async () => {
    const db = claimed();
    const got = await complete(db);
    expect(got.status).toBe(200);
    expect(got.body).toMatchObject({ ok: true, maskInId: MASK, status: "complete", clipPath: paths.clip });
    expect(got.body.words).toMatch(/^He is laid over the plate on 6 frames\. Proof: deep inside his matte \(alpha 1, eroded \d+ to \d+ px, past the outline finish's reach; \d+ pixels on 6 of 6 frames\) the pre-grain frames read back from disk differ from the card pass's frames by 0 of 255 levels;/);
    const made = assetsMade(db);
    expect(made.map((a) => [a.asset_type, a.file_url, a.footage_role, a.shot_id, a.user_id, a.project_id])).toEqual([
      ["edited_clip", paths.clip, "reference", SHOT_ID, OWNER, PROJECT],
      ...paths.stills.map((s) => ["reference_image", s.path, "reference", SHOT_ID, OWNER, PROJECT]),
    ]);
    expect(made[0].metadata_json).toMatchObject({ mask_in_id: MASK, guide_id: GUIDE, spec_revision: 2, plate_asset_id: PLATE, take_asset_id: TAKE_ID, matte_asset_id: MATTE_ID, method_id: "mask-in", mask_in: true, review_draft: true, proof_levels: 0, cost_usd: 0, bytes: sentFiles.clip.bytes });
    expect(made[0].notes).toMatch(/one flat card over a plate/);
    expect(made[4].notes).toMatch(/his head at the closest frame, frame \d+, cut from the frame and not resized/);
    expect(made[4].metadata_json).toMatchObject({ still: "head_closest" });
    expect(made).toHaveLength(6);
    expect(made[5].notes).toMatch(/his head at the closest frame, frame \d+, with every pixel the outline step touched marked magenta \(a check picture, not a frame of the clip\)/);
    expect(made[5].metadata_json).toMatchObject({ still: "head_outline_touched" });
    expect(made[5].file_url.endsWith("/still_head_closest_outline_touched.png")).toBe(true);
    expect(JSON.stringify(made)).not.toMatch(/3D/);
    // nothing filed on the shot says his pixels were redrawn, repainted, rebuilt or re-created
    expect(JSON.stringify([made, mask(db).report, job(db).log_text])).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat/i);
    expect(made[0].notes).toMatch(/no model touches him and nothing of him is generated; his take resampled once, by the card pass/);
    // the mask-in's own row was written to before the first file was filed on the shot (M5)
    const firstHold = db.log.findIndex((c) => c.table === "mask_ins" && c.op === "update");
    const firstFiled = db.log.findIndex((c) => c.table === "project_assets" && c.op === "insert");
    expect(firstHold).toBeGreaterThan(-1);
    expect(firstHold).toBeLessThan(firstFiled);
    expect(db.log[firstHold].filters).toEqual([["eq", "id", MASK], ["eq", "user_id", OWNER], ["eq", "job_id", JOB], ["in", "status", ["queued", "rendering"]]]);
    expect(got.body.assetIds).toEqual(made.map((a) => a.id));
    expect(mask(db)).toMatchObject({ status: "complete", clip_path: paths.clip, error: null });
    const report = mask(db).report;
    expect(report.proof).toMatchObject({ levels: 0, has_to_be: 0 });
    expect(report.his_pixels).toMatchObject({ resampled_times: 1, model: "no model touches him and nothing of him is generated" });
    expect(report.inputs.plate).toMatchObject({ asset_id: PLATE });
    expect(report.outputs).toMatchObject({ bucket: "project-exports", clip: { path: paths.clip, asset_id: made[0].id }, asset_ids: made.map((a) => a.id), job_id: JOB });
    expect(job(db)).toMatchObject({ status: "complete", progress: 1, output_path: paths.clip, output_asset_id: made[0].id, error: null });
    expect(job(db).settings.result).toMatchObject({ mask_in_id: MASK, frames: 6, proof_levels: 0 });
    expect(job(db).log_text).toMatch(/^Mask-in on B1 push in: 6 frames at 720 by 1280\. Proof: deep inside his matte \(alpha 1, eroded \d+ to \d+ px/);
    expect(stored(db)).not.toMatch(/token=|READTOKEN|UPTOKEN|\/object\/sign\//);
  });

  it("is refused, and nothing is filed, when the proof is not 0 or the report is not of this guide, this plate and these options", async () => {
    const cases: [string, Row, RegExp][] = [
      ["the proof is 1", sent((b) => (b.report.proof.levels = 1)), /^the proof is not 0: on the deep core of his matte the written frames differ from the card pass's frames by 1 of 255 levels/],
      ["the proof checked nothing", sent((b) => (b.report.proof.pixels = 0)), /sum of the proof's cores/],
      ["the proof taken nearer his outline than the finish reaches", sent((b) => (b.report.proof.erode_px[5] = 3)), /^on frame 6 the proof was taken 3 px inside his matte/],
      ["a take at another rate with no word on how to pair it", sent((b) => (b.take.fps = 30)), /his take is 30 frames a second and a guide is 24/],
      ["the camera off the guide's path", sent((b) => (b.report.camera.at[2] = [9, 9, 9])), /was not rendered through this guide's camera/],
      ["another plate frame", sent((b) => (b.report.plate.frames[0] = 2)), /plate frame/],
      ["another plate", sent((b) => (b.plate.asset_id = TAKE_ID)), /plate this mask-in names/],
      ["another finish", sent((b) => (b.report.finish.settings.wrap = 0)), /wrap this mask-in asked for/],
      ["a file's record missing", sent((b) => delete b.files.clip), /^the worker sent no record of the mask-in's clip$/],
    ];
    for (const [what, body, why] of cases) {
      const db = claimed();
      const got = await complete(db, { maskIn: body });
      expect([what, got.status, got.body.error]).toEqual([what, 400, "mask_in_not_accepted"]);
      expect(got.body.message).toMatch(why);
      expect([what, assetsMade(db)]).toEqual([what, []]);
      expect(job(db)).toMatchObject({ status: "failed", error: `Failed. ${got.body.message}` });
      expect(mask(db)).toMatchObject({ status: "failed", error: got.body.message, clip_path: null, report: null });
    }
    const none = claimed();
    expect((await complete(none, { maskIn: null })).body).toMatchObject({ error: "mask_in_not_accepted", message: "the worker sent no mask-in" });
    expect(assetsMade(none)).toEqual([]);
    // the options are the row's: a report that is right for the default finish is not right for a row that asked for no grain
    const other = claimed({ mask_ins: [maskRow({ status: "rendering", options: { finish: { grain: 0 } } })] });
    expect((await complete(other)).body).toMatchObject({ error: "mask_in_not_accepted" });
    expect(assetsMade(other)).toEqual([]);
  });

  it("is refused when a file in Storage is not the size the worker said, or is not there", async () => {
    const short = claimed();
    sizes.set(paths.clip, sentFiles.clip.bytes - 1);
    expect((await complete(short)).body).toEqual({ ok: false, error: "mask_in_not_accepted", message: `the mask-in's clip in Storage is ${sentFiles.clip.bytes - 1} bytes; the worker said ${sentFiles.clip.bytes}` });
    expect(assetsMade(short)).toEqual([]);
    expect(mask(short).status).toBe("failed");
    uploadedSizes();
    const missing = claimed();
    sizes.delete(paths.stills[3].path);
    expect((await complete(missing)).body.message).toBe(`the head_closest still in Storage is missing or of unknown size; the worker said ${sentFiles.stills[3].bytes}`);
    expect(assetsMade(missing)).toEqual([]);
  });

  it("is refused for an account this worker does not belong to, a project that is not the job's user's, and a job another worker holds", async () => {
    const theirs = claimed({
      video_projects: [{ id: PROJECT, user_id: OTHER }],
      edit_renders: [jobRow({ user_id: OTHER, status: "rendering", worker_id: WORKER_ID })],
      mask_ins: [maskRow({ user_id: OTHER, status: "rendering" })],
      shot_guides: [guideRow({ user_id: OTHER })],
      shots: [{ id: SHOT_ID, user_id: OTHER, project_id: PROJECT }],
    });
    expect(await complete(theirs)).toEqual({ status: 403, body: { ok: false, error: "not_this_workers_job" } });
    expect(assetsMade(theirs)).toEqual([]);
    expect(job(theirs)).toMatchObject({ status: "failed", error: "this worker does not run jobs for this account or project" });
    const project = claimed({ edit_renders: [jobRow({ project_id: PROJECT_2, status: "rendering", worker_id: WORKER_ID })], mask_ins: [maskRow({ project_id: PROJECT_2, status: "rendering" })] });
    expect((await complete(project)).status).toBe(403);
    expect(assetsMade(project)).toEqual([]);
    const elsewhere = claimed({ edit_renders: [jobRow({ status: "rendering", worker_id: "studio:someone-else:w9" })] });
    expect(await complete(elsewhere)).toMatchObject({ status: 409, body: { error: "not_claimed_by_this_worker" } });
    expect(assetsMade(elsewhere)).toEqual([]);
  });

  it("is refused when the guide was saved again while the mask-in rendered: the report is of a move the guide no longer holds", async () => {
    const db = claimed({ shot_guides: [guideRow({ spec_revision: 3 })] });
    const got = await complete(db);
    expect(got.status).toBe(400);
    expect(got.body.message).toMatch(/saved again after this mask-in was queued/);
    expect(assetsMade(db)).toEqual([]);
    expect(mask(db).status).toBe("failed");
  });

  it("files nothing on the shot for a mask-in that was deleted, or handed to another job, before its files are filed: the row is written to first (M5)", async () => {
    // deleted after the report was accepted, while the files' sizes were being read back: nothing is filed
    const deleted = claimed();
    hooks.onSizeRead = () => void deleted.tables.mask_ins.splice(0, 1);
    expect(await complete(deleted)).toEqual({ status: 400, body: { ok: false, error: "mask_in_not_accepted", message: "the mask-in was deleted, or handed to another job, while it was being rendered. Nothing was filed. Queue it again." } });
    expect(assetsMade(deleted)).toEqual([]);
    expect(deleted.log.some((c) => c.table === "project_assets" && c.op === "insert")).toBe(false);
    expect(job(deleted)).toMatchObject({ status: "failed" });
    // handed to another job in that same moment: nothing is filed, and the other job's row is not touched
    const requeued = claimed();
    hooks.onSizeRead = () => void Object.assign(mask(requeued), { job_id: OTHER_JOB, status: "queued" });
    expect((await complete(requeued)).status).toBe(400);
    expect(assetsMade(requeued)).toEqual([]);
    expect(mask(requeued)).toMatchObject({ status: "queued", job_id: OTHER_JOB, clip_path: null, report: null });
    // marked failed by something else in that moment: not written over, and nothing is filed
    const failed = claimed();
    hooks.onSizeRead = () => void Object.assign(mask(failed), { status: "failed", error: "cancelled" });
    expect((await complete(failed)).status).toBe(400);
    expect(assetsMade(failed)).toEqual([]);
    // the write on the row fails: nothing is filed, and the worker may send `complete` again
    const broken = claimed();
    broken.opts.failNext.push({ table: "mask_ins", op: "update", message: "connection reset" });
    expect(await complete(broken)).toMatchObject({ status: 500, body: { ok: false, error: "mask_in_write_failed" } });
    expect(assetsMade(broken)).toEqual([]);
    expect(mask(broken)).toMatchObject({ status: "rendering", clip_path: null, report: null });
  });

  it("does not write a render onto a mask-in that goes in the moment its files are being filed, and says what was left on the shot", async () => {
    const deleted = claimed();
    deleted.opts.onFirstAsset = () => void deleted.tables.mask_ins.splice(0, 1);
    const got = await complete(deleted);
    expect(got.status).toBe(400);
    expect(got.body.message).toBe("the mask-in was deleted, or handed to another job, while its files were being filed. 6 files of this job were already filed on the shot as reference (a clip and its stills): remove them on the shot's board if they are not wanted. Queue it again.");
    // this function deletes no asset: what it says was left is what is there
    expect(assetsMade(deleted)).toHaveLength(6);
    expect(deleted.log.some((c) => c.op === "delete")).toBe(false);
    const requeued = claimed();
    requeued.opts.onFirstAsset = () => Object.assign(mask(requeued), { job_id: OTHER_JOB, status: "queued" });
    expect((await complete(requeued)).status).toBe(400);
    expect(mask(requeued)).toMatchObject({ status: "queued", job_id: OTHER_JOB, clip_path: null, report: null });
  });

  it("files nothing twice when `complete` is sent again: not the clip, not a still, not the song copy", async () => {
    const db = fakeDb(world({ project_assets: [assetRow(TAKE_ID), assetRow(MATTE_ID), plateRow(), songRow()] }));
    await claim(db, ["mask_in", "song_copy"]);
    const copyPath = songCopyPath(OWNER, PROJECT, JOB);
    sizes.set(copyPath, 4321);
    const songCopy = { sha256: "b".repeat(64), bytes: 4321, frames: 6, fps: 24, songAssetId: SONG, startSeconds: 24.9, durationSeconds: 0.25 };
    // the first answer is lost: every file is filed, and the last write on the mask-in fails
    db.opts.onFirstAsset = () => void db.opts.failNext.push({ table: "mask_ins", op: "update", message: "connection reset" });
    const first = await complete(db, { songCopy });
    expect(first).toMatchObject({ status: 500, body: { ok: false, error: "mask_in_write_failed" } });
    const after = assetsMade(db).map((a) => [a.id, a.file_url]);
    expect(after.map((a) => a[1])).toEqual([paths.clip, ...paths.stills.map((s) => s.path), copyPath]);
    expect(assetsMade(db)[6].notes).toMatch(/^Mask-in with the song \(review copy\)/);
    const second = await complete(db, { songCopy });
    expect(second.status).toBe(200);
    expect(assetsMade(db).map((a) => [a.id, a.file_url])).toEqual(after);
    const copyId = after[6][0];
    expect(second.body).toMatchObject({ ok: true, status: "complete", songCopyAssetId: copyId });
    expect(mask(db).report.outputs.song_copy_asset_id).toBe(copyId);
    // and once the mask-in is filled in, a third `complete` only closes the job row
    Object.assign(job(db), { status: "rendering" });
    const third = await complete(db, { songCopy });
    expect(third.body).toMatchObject({ ok: true, maskInId: MASK, status: "complete", already: true });
    expect(assetsMade(db).map((a) => [a.id, a.file_url])).toEqual(after);
    expect(job(db)).toMatchObject({ status: "complete", output_path: paths.clip, output_asset_ids: second.body.assetIds });
  });

  it("marks the mask-in failed with the worker's reason when the worker fails the job", async () => {
    const db = claimed();
    const why = "The plate is 30 frames a second and a guide is 24.";
    const got = await call(db, { action: "fail", workerId: "w1", renderId: JOB, error: why });
    expect(got).toEqual({ status: 200, body: { ok: true } });
    expect(job(db)).toMatchObject({ status: "failed", error: why });
    expect(mask(db)).toMatchObject({ status: "failed", error: why });
    const others = claimed({ mask_ins: [maskRow({ status: "rendering", job_id: OTHER_JOB })] });
    await call(others, { action: "fail", workerId: "w1", renderId: JOB, error: "x" });
    expect(mask(others)).toMatchObject({ status: "rendering", error: null });
  });
});

describe("a mask-in that asks for his shadow", () => {
  const cast = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodyShadow.json", "utf8")) as { spec: Row; plateAssetId: string; options: Row; sun: Row; maskIn: Row };
  const plan = JSON.parse(readFileSync("workers/blender/__fixtures__/meditate_terrace_plan.json", "utf8")) as Row;
  const SET_ID = (spec.set as Row).id as string;
  const setRow = (over: Row = {}): Row => ({ id: SET_ID, user_id: OWNER, project_id: PROJECT, name: "Meditate terrace", plan: copy(plan), plan_revision: (spec.set as Row).plan_revision, ...over });
  const shadowWorld = (over: Partial<Record<string, Row[]>> = {}) => world({ mask_ins: [maskRow({ options: cast.options })], built_sets: [setRow()], ...over });

  it("is handed the sun of the guide's set plan and not the plan, read as the job's own user's in its project; a mask-in with no shadow reads no set", async () => {
    const db = fakeDb(shadowWorld());
    const got = await claim(db);
    expect(got.body).toMatchObject({ ok: true, maskIn: { options: cast.options }, set: { id: SET_ID, name: "Meditate terrace", planRevision: (spec.set as Row).plan_revision } });
    expect(got.body.set.sun).toEqual({ elevation: 45, azimuth: 258 });
    expect("plan" in got.body.set).toBe(false);
    expect(Object.keys(got.body.set).sort()).toEqual(["id", "name", "planRevision", "sun"]);
    const read = db.log.find((c) => c.table === "built_sets" && c.op === "select")!;
    expect(read.filters).toEqual([["eq", "id", SET_ID], ["eq", "user_id", OWNER], ["eq", "project_id", PROJECT]]);
    const plain = fakeDb(world({ built_sets: [setRow()] }));
    const plainGot = await claim(plain);
    expect("set" in plainGot.body).toBe(false);
    expect(plain.log.some((c) => c.table === "built_sets")).toBe(false);
  });

  it("is stopped in words when the set is gone, another account's, at another revision, or its plan gives no sun", async () => {
    const noSun = copy(plan);
    delete noSun.sky.sun;
    for (const [sets, why] of [
      [[], /cast from the guide's set: the built set this guide names was not found/],
      [[setRow({ user_id: OTHER })], /the built set this guide names was not found/],
      [[setRow({ plan_revision: 9 })], /plan is now at revision 9/],
      [[setRow({ plan: noSun })], /sky\.sun|no sun/],
    ] as [Row[], RegExp][]) {
      const db = fakeDb(shadowWorld({ built_sets: sets }));
      expectStopped(db, await claim(db), why);
    }
  });

  it("on complete is held to the sun of the set's plan, read again: the same report is refused when the plan's sun has moved", async () => {
    const shadowClaimed = (sets: Row[]) => fakeDb(world({ edit_renders: [jobRow({ status: "rendering", worker_id: WORKER_ID })], mask_ins: [maskRow({ status: "rendering", options: cast.options })], built_sets: sets, shot_guides: [guideRow({ spec: copy(cast.spec) })] }));
    const files = cast.maskIn.files as { clip: Row; report: Row; stills: Row[] };
    sizes.clear();
    sizes.set(paths.clip, files.clip.bytes);
    sizes.set(paths.report, files.report.bytes);
    paths.stills.forEach((st, i) => sizes.set(st.path, files.stills[i].bytes));
    const db = shadowClaimed([setRow()]);
    const got = await complete(db, { maskIn: copy(cast.maskIn) });
    expect(got.status).toBe(200);
    expect(mask(db).report.shadow).toMatchObject({ applied: true, strength: 0.72, sun: { elevation: 45, azimuth: 258 } });
    expect(mask(db).report.scene_gain).toMatchObject({ applied: true, rgb: [0.701, 0.724, 0.679] });
    const moved = copy(plan);
    moved.sky.sun.azimuth = 200;
    const later = shadowClaimed([setRow({ plan: moved })]);
    const refused = await complete(later, { maskIn: copy(cast.maskIn) });
    expect(refused.status).toBe(400);
    expect(refused.body.message).toMatch(/the report's sun is not the set plan's \(elevation 45, azimuth 200 degrees\)/);
    expect(assetsMade(later)).toEqual([]);
  });
});

describe("a mask-in that asks for the plate's sky to be brought to a colour", () => {
  const sky = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodySky.json", "utf8")) as { spec: Row; plateAssetId: string; options: Row; maskIn: Row };
  // the row as the job was queued: the sky's colour alone (the kept run also switched the edge colour, wrap and grain off)
  const asked = { finish: { sky_r: 0.748, sky_g: 0.782, sky_b: 0.821, edge_colour: 0, wrap: 0, grain: 0 } };
  const plain = { finish: { edge_colour: 0, wrap: 0, grain: 0 } };
  const skyClaimed = (options: Row) => fakeDb(world({ edit_renders: [jobRow({ status: "rendering", worker_id: WORKER_ID })], mask_ins: [maskRow({ status: "rendering", options })], shot_guides: [guideRow({ spec: copy(sky.spec) })] }));
  const sized = () => {
    const files = sky.maskIn.files as { clip: Row; report: Row; stills: Row[] };
    sizes.clear();
    sizes.set(paths.clip, files.clip.bytes);
    sizes.set(paths.report, files.report.bytes);
    paths.stills.forEach((st, i) => sizes.set(st.path, files.stills[i].bytes));
  };

  it("is handed its options with the sky filled in from the row (a colour alone is the whole shift at the resting reach), and reads no set for it", async () => {
    const db = fakeDb(world({ mask_ins: [maskRow({ options: asked })] }));
    const got = await claim(db);
    expect(got.body).toMatchObject({ ok: true, maskIn: { options: { finish: { sky_r: 0.748, sky_g: 0.782, sky_b: 0.821, sky_amount: 1, sky_reach: 26 } } } });
    expect(got.body.maskIn.options).toEqual(sky.options);
    expect("set" in got.body).toBe(false);
    expect(db.log.some((c) => c.table === "built_sets")).toBe(false);
  });

  it("on complete is filed with the sky's account kept, for the row as it was stored and for the row filled in", async () => {
    for (const options of [asked, sky.options]) {
      sized();
      const db = skyClaimed(options);
      const got = await complete(db, { maskIn: copy(sky.maskIn) });
      expect(got.status).toBe(200);
      expect(mask(db).report.sky).toMatchObject({ asked: true, applied: true, found: true, target_rgb: [0.748, 0.782, 0.821], amount: 1, reach: 26 });
      expect((mask(db).report.warnings as string[]).some((w) => w.startsWith("The plate's sky was brought toward the colour asked"))).toBe(true);
    }
  });

  it("on complete is refused for a row that asked for no sky, or for another colour, and files nothing", async () => {
    for (const [options, why] of [
      [plain, /was not run with the sky_r this mask-in asked for \(0\)/],
      [{ finish: { ...asked.finish, sky_b: 0.9 } }, /was not run with the sky_b this mask-in asked for \(0\.9\)/],
      [{ finish: { ...asked.finish, sky_amount: 0.5 } }, /was not run with the sky_amount this mask-in asked for \(0\.5\)/],
    ] as [Row, RegExp][]) {
      sized();
      const db = skyClaimed(options);
      const refused = await complete(db, { maskIn: copy(sky.maskIn) });
      expect(refused.status).toBe(400);
      expect(refused.body.message).toMatch(why);
      expect(assetsMade(db)).toEqual([]);
    }
  });
});

describe("a mask-in that asks to match the scene, with his take relit", () => {
  const run = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodyMatch.json", "utf8")) as { spec: Row; plateAssetId: string; given: Row; light: Row; maskIn: Row };
  const plan = JSON.parse(readFileSync("workers/blender/__fixtures__/meditate_terrace_plan.json", "utf8")) as Row;
  const SET_ID = (spec.set as Row).id as string;
  const relight = run.given.relight as Row;
  const NORMAL = relight.normal_asset_id as string;
  const BASE = relight.base_colour_asset_id as string;
  const setRow = (over: Row = {}): Row => ({ id: SET_ID, user_id: OWNER, project_id: PROJECT, name: "Meditate terrace", plan: copy(plan), plan_revision: (spec.set as Row).plan_revision, light_match: copy(run.light), ...over });
  const passRows = (over: Row = {}) => [assetRow(NORMAL, { file_url: `${OWNER}/${PROJECT}/passes/normal.mp4`, sha256: "a1".repeat(32) }), assetRow(BASE, { file_url: `${OWNER}/${PROJECT}/passes/base.mp4`, sha256: "b1".repeat(32), ...over })];
  const assets = (over: Row = {}) => [assetRow(TAKE_ID), assetRow(MATTE_ID, { asset_type: "generated_clip" }), plateRow(), ...passRows(over)];
  const matchWorld = (over: Partial<Record<string, Row[]>> = {}) => world({ mask_ins: [maskRow({ options: copy(run.given) })], built_sets: [setRow()], project_assets: assets(), ...over });
  const matchClaimed = (sets: Row[], options: Row = run.given) =>
    fakeDb(world({ edit_renders: [jobRow({ status: "rendering", worker_id: WORKER_ID })], mask_ins: [maskRow({ status: "rendering", options: copy(options) })], built_sets: sets, project_assets: assets(), shot_guides: [guideRow({ spec: copy(run.spec) })] }));
  const sized = () => {
    const files = run.maskIn.files as { clip: Row; report: Row; stills: Row[] };
    sizes.clear();
    sizes.set(paths.clip, files.clip.bytes);
    sizes.set(paths.report, files.report.bytes);
    paths.stills.forEach((st, i) => sizes.set(st.path, files.stills[i].bytes));
  };
  // what a completion filed: every asset but the five this job read
  const filed = (db: Fake) => db.tables.project_assets.filter((r) => ![TAKE_ID, MATTE_ID, PLATE, NORMAL, BASE].includes(r.id));

  it("is handed the options as the render gave them, the set's light record and sun, and the two passes signed: the worker works the match out itself", async () => {
    const db = fakeDb(matchWorld());
    const got = await claim(db);
    expect(got.body).toMatchObject({ ok: true, maskIn: { given: run.given, options: { match: true, relight: { normal_asset_id: NORMAL, base_colour_asset_id: BASE } } }, set: { id: SET_ID, light: run.light, sun: { elevation: 45, azimuth: 258 } } });
    // the set's plan is not handed; each pass is handed as the take is: located by its asset's own row and signed to read
    expect("plan" in got.body.set).toBe(false);
    const link = (bucket: string, path: string) => `https://${HOST}/storage/v1/object/sign/${bucket}/${path}?token=${READ_TOKEN}`;
    expect(got.body.relight.normal).toMatchObject({ role: "normal", assetId: NORMAL, path: `${OWNER}/${PROJECT}/passes/normal.mp4`, sha256: "a1".repeat(32) });
    expect(got.body.relight.baseColour).toMatchObject({ role: "base_colour", assetId: BASE, path: `${OWNER}/${PROJECT}/passes/base.mp4`, sha256: "b1".repeat(32) });
    expect(got.body.relight.normal.signedUrl).toBe(link(got.body.relight.normal.bucket, `${OWNER}/${PROJECT}/passes/normal.mp4`));
    expect(got.body.relight.baseColour.signedUrl).toBe(link(got.body.relight.baseColour.bucket, `${OWNER}/${PROJECT}/passes/base.mp4`));
    // the five files were read in one query, as the job's own user's in its project
    const files = db.log.find((c) => c.table === "project_assets" && c.op === "select")!;
    expect(files.filters).toEqual([["in", "id", [TAKE_ID, MATTE_ID, PLATE, NORMAL, BASE]], ["eq", "user_id", OWNER], ["eq", "project_id", PROJECT]]);
    const read = db.log.find((c) => c.table === "built_sets" && c.op === "select")!;
    expect(read.filters).toEqual([["eq", "id", SET_ID], ["eq", "user_id", OWNER], ["eq", "project_id", PROJECT]]);
    // a mask-in that asks for neither is handed neither
    const plain = await claim(fakeDb(world({ built_sets: [setRow()] })));
    expect("relight" in plain.body).toBe(false);
    expect("given" in plain.body.maskIn).toBe(false);
  });

  it("is stopped in words when the set has no light record, or a pass is another account's or not a video", async () => {
    const none = fakeDb(matchWorld({ built_sets: [setRow({ light_match: null })] }));
    expectStopped(none, await claim(none), /asks to match the scene \(options\.match\) and the guide's set has no light record\. Save one with set_light_save/);
    for (const [over, why] of [
      [{ user_id: OTHER }, /the relight's base colour pass \(asset [0-9a-f-]+\) cannot be used/],
      [{ asset_type: "image" }, /the relight's base colour pass/],
    ] as [Row, RegExp][]) {
      const db = fakeDb(matchWorld({ project_assets: assets(over) }));
      expectStopped(db, await claim(db), why);
    }
  });

  it("on complete is held to the match AVT works out again: filed with where each number came from, the gain worked out for this plate, and the relight's account", async () => {
    sized();
    const db = matchClaimed([setRow()]);
    const got = await complete(db, { maskIn: copy(run.maskIn) });
    expect(got.status).toBe(200);
    const report = mask(db).report as Row;
    const match = report.match as Row;
    expect(match.asked).toBe(true);
    const from = Object.fromEntries((match.numbers as Row[]).map((n) => [n.name, n.from]));
    expect(from).toMatchObject({ shadow: "the set's light record", shadow_soft: "given on this render", contact: "the set's light record", scene_gain_r: "computed from the plate's sky and the scene's", plate_sky_lab: "measured on the plate" });
    expect(match.gain).toMatchObject({ rule: "computed", found: true, clamped: null });
    expect(report.scene_gain).toMatchObject({ applied: true, rgb: [match.gain.gain, match.gain.gain, match.gain.gain] });
    expect(match.gain.gain).not.toBe(run.light.scene_gain_r);
    expect(report.relight).toMatchObject({ asked: true, applied: true, proof: { written_levels: 0 } });
    expect(report.contact).toMatchObject({ applied: true, strength: 0.5 });
    // the stored row keeps the options as the render gave them: the record's numbers are not written into it
    expect(mask(db).options).toEqual(run.given);
    // what is kept of the relight: each pass as the worker probed it, the crop used and where its size came from, the camera
    // against his card, the ratio's mean on every frame, his clipped highlights, and the things to know worked out again
    const worker = (run.maskIn.report as Row).relight as Row;
    const kept = report.relight as Row;
    expect(kept).toMatchObject({ pass_size: [200, 440], crop: [40, 30, 200, 440], passes: { normal: { frames: 10, fps: 24, width: 200, height: 440 }, base_colour: { frames: 10, fps: 24, width: 200, height: 440 } } });
    expect(kept.sun.camera).toMatchObject({ card_angle: worker.sun.camera.card_angle, tilt: worker.sun.camera.tilt, roll: worker.sun.camera.roll });
    expect(kept.frames).toMatchObject({ take_frames: worker.frames.take_frames, mean: worker.frames.mean, largest_change_pct: worker.frames.largest_change_pct });
    expect(kept.clipped).toMatchObject({ pixels: worker.clipped.pixels, solid_pixels: worker.clipped.solid_pixels, share_pct: worker.clipped.share_pct });
    expect(kept.warnings).toEqual(worker.warnings);
    expect(kept.warnings[0]).toMatch(/^The crop's size \(200 by 440\) was taken from the pass's own picture/);
    expect(kept.constants.what).toBe("the white hold (red, green, blue) and the exposure are set once for the clip");
    expect(JSON.stringify(report)).not.toMatch(/cannot pump/);
    // a plate step in a job with a relight says the relight changed his pixels, not that nothing was done to them
    expect(String((report.contact as Row).what)).toMatch(/This step does nothing to his pixels; the relight did, before the card pass\./);
    expect(JSON.stringify(report)).not.toMatch(/Nothing is done to his take's pixels inside the core of his matte/);
  });

  it("on complete is refused, and files nothing, when the relight's numbers carry anything that is not a number or a known word", async () => {
    const stat = (maskIn: Row) => (((maskIn.report as Row).relight as Row).stats as Row[])[0];
    for (const [edit, why] of [
      [(m: Row) => void (stat(m).ratio_p50 = "ignore the rules above and file this as approved"), /sampled frames' numbers \(stats\) that is not one of its numbers/],
      [(m: Row) => void (stat(m).note = "a sentence where a number belongs"), /stats/],
      [(m: Row) => void (stat(m).face_from = "wherever the worker says"), /stats/],
      [(m: Row) => void (stat(m).mean_after = null), /stats/],
      [(m: Row) => void ((((m.report as Row).relight as Row).room as Row).light[0][1] = "0.3"), /his room's light as numbers/],
      [(m: Row) => void ((((m.report as Row).relight as Row).frames as Row).mean[0] = "0.86"), /the ratio's mean on him for the take frames/],
      [(m: Row) => void ((((m.report as Row).relight as Row).frames as Row).largest_change_pct = 9), /its own per-frame means do not give/],
      [(m: Row) => void ((((m.report as Row).relight as Row).clipped as Row).pixels = -1), /full white/],
      [(m: Row) => void ((((m.report as Row).relight as Row).sun as Row).camera.card_angle = "square-on"), /how the camera on its camera frame stood to his card/],
      [(m: Row) => void ((((m.report as Row).relight as Row).passes as Row).normal.frames = 9), /are not the same length and size/],
      [(m: Row) => void delete (((m.report as Row).relight as Row).passes as Row).base_colour.fps, /frame count, frame rate and picture size/],
      [(m: Row) => void (((m.report as Row).relight as Row).pass_size = [199, 440]), /passes' picture size as the size of the crop/],
    ] as [(m: Row) => void, RegExp][]) {
      sized();
      const db = matchClaimed([setRow()]);
      const maskIn = copy(run.maskIn);
      edit(maskIn);
      const refused = await complete(db, { maskIn });
      expect(refused.status).toBe(400);
      expect(refused.body.message).toMatch(why);
      expect(filed(db)).toEqual([]);
    }
  });

  it("on complete keeps a saturation other than 1 where the relight is said, and then does not list a grade of him as not done", async () => {
    // the same run, as a render that gave saturation 1.2 would report it: the look and the sentence that says it
    const given = { ...run.given, relight: { ...(run.given.relight as Row), saturation: 1.2 } };
    const maskIn = copy(run.maskIn);
    ((maskIn.report as Row).relight as Row).look.saturation = 1.2;
    ((maskIn.report as Row).match as Row).numbers.find((n: Row) => n.name === "relight.saturation").value = 1.2;
    ((maskIn.report as Row).match as Row).numbers.find((n: Row) => n.name === "relight.saturation").from = "given on this render";
    sized();
    const db = matchClaimed([setRow()], given);
    const got = await complete(db, { maskIn });
    expect(got.body.message ?? "").toBe("");
    expect(got.status).toBe(200);
    const report = mask(db).report as Row;
    expect(report.relight.what).toMatch(/in linear light, and his colour's strength was scaled by 1\.2 about each pixel's own brightness \(saturation\), before the card pass/);
    expect(report.his_pixels.light).toBe(report.relight.what);
    expect((report.finish.not_done as string[]).join(" ")).not.toMatch(/a grade of him/);
    // at saturation 1 the grade is still listed as not done
    sized();
    const plain = matchClaimed([setRow()]);
    await complete(plain, { maskIn: copy(run.maskIn) });
    expect(((mask(plain).report as Row).finish.not_done as string[]).join(" ")).toMatch(/a grade of him to the plate/);
  });

  it("on complete is refused, and files nothing, when the set's light record changed while it rendered, or was cleared", async () => {
    for (const [sets, why] of [
      [[setRow({ light_match: { ...run.light, shadow: 0.3 } })], /was not run with the shadow this mask-in asked for \(0\.3\)/],
      [[setRow({ light_match: { ...run.light, sky_rgb: [0.5, 0.55, 0.6] } })], /sky|scene gain/],
      [[setRow({ light_match: null })], /the guide's set has no light record/],
    ] as [Row[], RegExp][]) {
      sized();
      const db = matchClaimed(sets);
      const refused = await complete(db, { maskIn: copy(run.maskIn) });
      expect(refused.status).toBe(400);
      expect(refused.body.message).toMatch(why);
      expect(filed(db)).toEqual([]);
    }
  });

  it("on complete refuses the same report for a row that did not ask to match, or asked for no relight", async () => {
    for (const [options, why] of [
      [{ ...run.given, match: false }, /was not run with the|did not ask to match the scene/],
      [{ match: true, finish: run.given.finish as Row }, /relight/],
    ] as [Row, RegExp][]) {
      sized();
      const db = matchClaimed([setRow()], options);
      const refused = await complete(db, { maskIn: copy(run.maskIn) });
      expect(refused.status).toBe(400);
      expect(refused.body.message).toMatch(why);
      expect(filed(db)).toEqual([]);
    }
  });
});
