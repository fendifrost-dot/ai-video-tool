// @vitest-environment node
// The worker API's own handler, run for a shot guide: the claim, `complete` and `fail`, through the function's own
// code, over tables held in memory. The two modules it loads by URL (the server and the database client) are
// stood in for; everything else is the function's own code. The tables answer a read, an update and an insert by
// the filters the handler gives, so a filter that is taken out of the handler changes what a test here sees.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MATTE_ID, MATTE_SHA, SET_ID, SHOT_ID, TAKE_ID, TAKE_SHA, guideReport, guideSpec, guideTakes, leavingOut, withProps } from "../../../workers/blender/__fixtures__/shotGuideReport.mjs";
import { SIGN_TTL_SECONDS } from "../_shared/editMedia.ts";
import { songCopyPath } from "../_shared/craneSong.ts";
import { shotGuidePaths } from "../_shared/shotGuideJob.ts";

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
const OTHER_JOB = "00000000-0000-4000-8000-0000000000cc";
const SONG = "00000000-0000-4000-8000-0000000000d1";
const WORKER_ID = `studio:${WORKER}:w1`;
const HOST = "p.supabase.co";
const READ_TOKEN = "READTOKEN-7f3a";
const UP_TOKEN = "UPTOKEN-55c1";
const A = "a".repeat(64);
const plan = JSON.parse(readFileSync("workers/blender/__fixtures__/meditate_terrace_plan.json", "utf8")) as Row;
const spec = guideSpec() as ReturnType<typeof guideSpec> & Row;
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
const jobRow = (over: Row = {}): Row => ({ id: JOB, user_id: OWNER, project_id: PROJECT, job_kind: "blender", status: "queued", worker_id: null, last_worker_id: null, progress: 0, log_text: "", error: null, settings: { method_id: "shot-guide", guide_id: GUIDE, spec_revision: 2 }, ...over });
const guideRow = (over: Row = {}): Row => ({ id: GUIDE, user_id: OWNER, project_id: PROJECT, name: "B1 push in", status: "queued", error: null, spec: copy(spec), spec_revision: 2, last_job_id: JOB, rendered_revision: null, clip_path: null, shot_id: SHOT_ID, set_id: SET_ID, report: null, ...over });
const setRow = (over: Row = {}): Row => ({ id: SET_ID, user_id: OWNER, project_id: PROJECT, name: "Meditate terrace", plan: copy(plan), plan_revision: 3, ...over });
const songRow = (): Row => ({ id: SONG, user_id: OWNER, project_id: PROJECT, asset_type: "audio", file_url: `${OWNER}/${PROJECT}/song.wav`, sha256: "e".repeat(64), size_bytes: 27_000_000, metadata_json: { bucket: "project-audio" }, created_at: "2026-11-01T00:00:00Z" });

/** A project with one queued guide job: its guide, its set, its shot and the take card's two assets, all the worker's owner's. */
function world(over: Partial<Record<string, Row[]>> = {}): Record<string, Row[]> {
  return {
    edit_render_workers: [{ id: WORKER, label: "studio", revoked_at: null, secret_hash: SECRET_HASH, owner_user_id: OWNER }],
    video_projects: [{ id: PROJECT, user_id: OWNER }, { id: PROJECT_2, user_id: OTHER }],
    edit_renders: [jobRow()],
    shot_guides: [guideRow()],
    built_sets: [setRow()],
    shots: [{ id: SHOT_ID, user_id: OWNER, project_id: PROJECT, timestamp_start: 24.9 }],
    project_assets: [assetRow(TAKE_ID), assetRow(MATTE_ID, { asset_type: "generated_clip" })],
    ...over,
  } as Record<string, Row[]>;
}

async function call(db: Fake, body: Row, secret = SECRET) {
  held.db = db;
  const res = await held.handler!(new Request("https://x.test/edit-render-worker-api", { method: "POST", headers: { "x-worker-secret": secret, "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, body: (await res.json()) as Row };
}
const claim = (db: Fake, can: unknown = ["shot_guide"]) => call(db, { action: "claim", workerId: "w1", kinds: ["blender"], can });
const job = (db: Fake) => db.tables.edit_renders.find((r) => r.id === JOB) as Row;
const guide = (db: Fake) => db.tables.shot_guides.find((r) => r.id === GUIDE) as Row;
/** Everything the tables hold, as text: what a stored link or token would be found in. */
const stored = (db: Fake) => JSON.stringify(db.tables);

/** A claim that was stopped: the job and its guide both say why, and nothing was handed over. */
function expectStopped(db: Fake, got: { status: number; body: Row }, why: string) {
  expect(got).toEqual({ status: 200, body: { ok: true, render: null, skipped: JOB } });
  expect(job(db)).toMatchObject({ status: "failed", error: why });
  expect(guide(db)).toMatchObject({ status: "failed", error: why });
}

/** What Storage answers when a file's size is read back: a ranged read that names the whole size. */
const sizes = new Map<string, number>();
const paths = shotGuidePaths(OWNER, PROJECT, GUIDE, JOB, 12);
const files = () => ({
  clip: { sha256: A, bytes: 400_000 },
  report: { sha256: A, bytes: 30_000 },
  stills: ["first", "middle", "last"].map((label, i) => ({ label, frame: [1, 6, 12][i], sha256: A, bytes: 9000 + i })),
});
const uploadedSizes = () => {
  sizes.clear();
  sizes.set(paths.clip, 400_000);
  sizes.set(paths.report, 30_000);
  paths.stills.forEach((s, i) => sizes.set(s.path, 9000 + i));
};
const sentGuide = (over: (report: Row) => void = () => {}) => {
  const report = copy(guideReport(spec)) as Row;
  over(report);
  return { report, files: files(), takes: guideTakes(spec) };
};
/** A job this worker has claimed and is rendering, as `complete` finds it. */
const claimed = (over: Partial<Record<string, Row[]>> = {}) => fakeDb(world({ edit_renders: [jobRow({ status: "rendering", worker_id: WORKER_ID })], shot_guides: [guideRow({ status: "rendering" })], ...over }));
const complete = (db: Fake, body: Row = {}) => call(db, { action: "complete", workerId: "w1", renderId: JOB, guide: sentGuide(), ...body });
const assetsMade = (db: Fake) => db.tables.project_assets.filter((r) => ![TAKE_ID, MATTE_ID, SONG].includes(r.id));

beforeAll(async () => {
  const env: Record<string, string> = { SUPABASE_URL: `https://${HOST}`, SUPABASE_SERVICE_ROLE_KEY: "service-key" };
  vi.stubGlobal("Deno", { env: { get: (key: string) => env[key] } });
  vi.stubGlobal("fetch", async (url: string) => {
    const path = decodeURIComponent(new URL(String(url)).pathname.replace(/^\/storage\/v1\/object\/sign\/[^/]+\//, ""));
    const size = sizes.get(path);
    if (size === undefined) return new Response("not found", { status: 404 });
    return new Response("x", { status: 206, headers: { "content-range": `bytes 0-0/${size}` } });
  });
  await import("./index.ts");
});
beforeEach(() => uploadedSizes());

describe("the worker API itself", () => {
  it("answers only a POST that carries a registered worker's secret", async () => {
    expect(typeof held.handler).toBe("function");
    held.db = fakeDb(world());
    expect((await held.handler!(new Request("https://x.test/", { method: "GET" }))).status).toBe(405);
    expect((await call(fakeDb(world()), { action: "claim" }, "short")).body).toEqual({ ok: false, error: "missing_worker_secret" });
    expect(await call(fakeDb(world()), { action: "claim" }, "x".repeat(40))).toEqual({ status: 401, body: { ok: false, error: "bad_worker_secret" } });
    const revoked = fakeDb(world({ edit_render_workers: [{ id: WORKER, label: "studio", revoked_at: "2026-12-01T00:00:00Z", secret_hash: SECRET_HASH, owner_user_id: OWNER }] }));
    expect((await claim(revoked)).status).toBe(401);
    expect(job(revoked).status).toBe("queued");
  });
});

describe("a shot guide is claimed", () => {
  it("is handed its spec, its plan, five signed uploads and each take card's take and matte, signed", async () => {
    const db = fakeDb(world());
    const got = await claim(db);
    expect(got.status).toBe(200);
    expect(got.body).toMatchObject({
      ok: true,
      render: { id: JOB },
      upload: null,
      guide: { id: GUIDE, name: "B1 push in", spec, specRevision: 2, shotId: SHOT_ID },
      set: { id: SET_ID, name: "Meditate terrace", plan, planRevision: 3 },
      uploads: { clip: { path: paths.clip, token: UP_TOKEN }, report: { path: paths.report }, stills: paths.stills.map((s) => ({ label: s.label, frame: s.frame, path: s.path })) },
    });
    // the take and its matte: the two assets the guide names, located in the project's own folder and signed for a read
    const take = { role: "take", assetId: TAKE_ID, bucket: "project-references", path: `${OWNER}/${PROJECT}/takes/${TAKE_ID}.mp4`, sha256: TAKE_SHA, bytes: 9_000_000, name: `${TAKE_ID}.mp4` };
    const matte = { role: "matte", assetId: MATTE_ID, bucket: got.body.takes[0].matte.bucket, path: `${OWNER}/${PROJECT}/takes/${MATTE_ID}.mp4`, sha256: MATTE_SHA, bytes: 9_000_000, name: `${MATTE_ID}.mp4` };
    expect(got.body.takes).toEqual([
      { card: "him", take: { ...take, signedUrl: `https://${HOST}/storage/v1/object/sign/${take.bucket}/${take.path}?token=${READ_TOKEN}` }, matte: { ...matte, signedUrl: `https://${HOST}/storage/v1/object/sign/${matte.bucket}/${matte.path}?token=${READ_TOKEN}` } },
    ]);
    expect(db.signedReads).toEqual([{ bucket: take.bucket, path: take.path, ttl: SIGN_TTL_SECONDS }, { bucket: matte.bucket, path: matte.path, ttl: SIGN_TTL_SECONDS }]);
    // the two assets were read as the job's own user's, in the job's own project
    const read = db.log.find((c) => c.table === "project_assets" && c.op === "select")!;
    expect(read.filters).toEqual([["in", "id", [TAKE_ID, MATTE_ID]], ["eq", "user_id", OWNER], ["eq", "project_id", PROJECT]]);
    expect(db.signedUploads).toEqual([paths.clip, paths.report, ...paths.stills.map((s) => s.path)]);
    expect(guide(db)).toMatchObject({ status: "rendering", error: null });
    expect(job(db)).toMatchObject({ status: "rendering", worker_id: WORKER_ID });
    // a signed link is handed to the worker and written nowhere
    expect(stored(db)).not.toMatch(/token=|READTOKEN|UPTOKEN|\/object\/sign\//);
  });

  it("hands no take for a guide with no take card, and reads no asset for one", async () => {
    const bare = { ...copy(spec), people: [(spec.people as Row[])[1]] };
    const db = fakeDb(world({ shot_guides: [guideRow({ spec: bare })] }));
    const got = await claim(db);
    expect(got.body).toMatchObject({ ok: true, render: { id: JOB }, takes: [] });
    expect(db.signedReads).toEqual([]);
    expect(db.log.some((c) => c.table === "project_assets")).toBe(false);
  });

  it("hands the song for the review copy too, when the worker makes one, and records which song without its link", async () => {
    const db = fakeDb(world({ project_assets: [assetRow(TAKE_ID), assetRow(MATTE_ID), songRow()] }));
    const got = await claim(db, ["shot_guide", "song_copy"]);
    expect(got.body.song).toMatchObject({ role: "song", assetId: SONG, startSeconds: 24.9 });
    expect(got.body.songUpload.path).toBe(songCopyPath(OWNER, PROJECT, JOB));
    expect(job(db).settings.song_copy).toEqual({ song_asset_id: SONG, start_seconds: 24.9, song_sha256: "e".repeat(64) });
    expect(stored(db)).not.toMatch(/token=|READTOKEN|UPTOKEN/);
  });

  it("is not handed to a worker that does not say it renders shot guides", async () => {
    for (const can of [[], ["set_build", "song_copy"], "shot_guide", null]) {
      const db = fakeDb(world());
      expectStopped(db, await claim(db, can), "This job renders a shot guide and the Studio worker is older than that. Update the worker on the Studio (pull and restart), then queue the guide again.");
      expect([db.signedReads, db.signedUploads]).toEqual([[], []]);
    }
  });

  it("is not run for an account this worker does not belong to, even when the claim answers with its job", async () => {
    // everything about the job is another account's, and whole: only the worker's owner is wrong
    const theirs = () =>
      world({
        video_projects: [{ id: PROJECT, user_id: OTHER }],
        edit_renders: [jobRow({ user_id: OTHER })],
        shot_guides: [guideRow({ user_id: OTHER })],
        built_sets: [setRow({ user_id: OTHER })],
        shots: [{ id: SHOT_ID, user_id: OTHER, project_id: PROJECT, timestamp_start: 1 }],
        project_assets: [assetRow(TAKE_ID, { user_id: OTHER, file_url: `${OTHER}/${PROJECT}/t.mp4` }), assetRow(MATTE_ID, { user_id: OTHER, file_url: `${OTHER}/${PROJECT}/m.mp4` })],
      });
    const db = fakeDb(theirs());
    db.opts.claimIgnoresOwner = true;
    expectStopped(db, await claim(db), "this worker does not run jobs for this account");
    expect([db.signedReads, db.signedUploads]).toEqual([[], []]);
    // and a claim that keeps to the owner never sees the row at all
    const kept = fakeDb(theirs());
    expect((await claim(kept)).body).toEqual({ ok: true, render: null });
    expect(job(kept).status).toBe("queued");
  });

  it("is stopped when the job names a project that is not its user's, though every row it would read is there", async () => {
    const db = fakeDb(
      world({
        edit_renders: [jobRow({ project_id: PROJECT_2 })],
        shot_guides: [guideRow({ project_id: PROJECT_2 })],
        built_sets: [setRow({ project_id: PROJECT_2 })],
        shots: [{ id: SHOT_ID, user_id: OWNER, project_id: PROJECT_2, timestamp_start: 1 }],
        project_assets: [assetRow(TAKE_ID, { project_id: PROJECT_2, file_url: `${OWNER}/${PROJECT_2}/t.mp4` }), assetRow(MATTE_ID, { project_id: PROJECT_2, file_url: `${OWNER}/${PROJECT_2}/m.mp4` })],
      }),
    );
    expectStopped(db, await claim(db), "the job names a project that is not its user's");
    expect([db.signedReads, db.signedUploads]).toEqual([[], []]);
  });

  it("is stopped when the guide, its set or its shot is another project's or another account's: each is read as the job's own", async () => {
    const twoProjects = [{ id: PROJECT, user_id: OWNER }, { id: PROJECT_2, user_id: OWNER }];
    const notFound = "the shot guide this job renders was not found: it may have been deleted";
    // a job row can be written by a client; the guide it names is found only as this user's, in this project
    const elsewhere = fakeDb(world({ video_projects: twoProjects, shot_guides: [guideRow({ project_id: PROJECT_2 })] }));
    expect((await claim(elsewhere)).body).toEqual({ ok: true, render: null, skipped: JOB });
    expect(job(elsewhere).error).toBe(notFound);
    expect(elsewhere.signedUploads).toEqual([]);
    const theirs = fakeDb(world({ shot_guides: [guideRow({ user_id: OTHER })] }));
    await claim(theirs);
    expect(job(theirs).error).toBe(notFound);
    // the other account's guide is not marked failed by this job
    expect(guide(theirs).status).toBe("queued");
    const theirSet = fakeDb(world({ built_sets: [setRow({ user_id: OTHER })] }));
    expectStopped(theirSet, await claim(theirSet), "the built set this guide names was not found in this project: it may have been deleted");
    const otherSet = fakeDb(world({ video_projects: twoProjects, built_sets: [setRow({ project_id: PROJECT_2 })] }));
    expectStopped(otherSet, await claim(otherSet), "the built set this guide names was not found in this project: it may have been deleted");
    const otherShot = fakeDb(world({ video_projects: twoProjects, shots: [{ id: SHOT_ID, user_id: OWNER, project_id: PROJECT_2 }] }));
    expectStopped(otherShot, await claim(otherShot), "the shot this guide is for was not found in this project: it may have been deleted");
    const theirShot = fakeDb(world({ shots: [{ id: SHOT_ID, user_id: OTHER, project_id: PROJECT }] }));
    expectStopped(theirShot, await claim(theirShot), "the shot this guide is for was not found in this project: it may have been deleted");
  });

  it("is stopped when the set's plan was saved again after the guide was written", async () => {
    const db = fakeDb(world({ built_sets: [setRow({ plan_revision: 4 })] }));
    expectStopped(db, await claim(db), "this guide was written for revision 3 of the set's plan, and the plan is now at revision 4. Check the guide against the plan as it is now, save it for that revision, then queue it again.");
    expect([db.signedReads, db.signedUploads]).toEqual([[], []]);
  });

  it("is handed a guide that leaves objects of its set out, with the whole plan, when the worker knows the field", async () => {
    const less = leavingOut(["cushion", "rack_L"], copy(spec));
    const db = fakeDb(world({ shot_guides: [guideRow({ spec: less })] }));
    const got = await claim(db, ["shot_guide", "shot_guide_leave_out"]);
    expect(got.body).toMatchObject({ ok: true, render: { id: JOB }, guide: { id: GUIDE, spec: less }, set: { id: SET_ID, plan, planRevision: 3 } });
    expect(got.body.guide.spec.set.leave_out).toEqual(["cushion", "rack_L"]);
    // the plan is handed whole: the render is what leaves the objects out, and the stored plan is not touched
    expect(got.body.set.plan.objects.map((node: Row) => node.name)).toContain("cushion");
    expect(db.tables.built_sets[0].plan).toEqual(plan);
    expect(guide(db)).toMatchObject({ status: "rendering", error: null });
    // an empty list asks for nothing, and a worker that knows the field takes it and is handed the spec as stored
    const empty = fakeDb(world({ shot_guides: [guideRow({ spec: leavingOut([], copy(spec)) })] }));
    const none = await claim(empty, ["shot_guide", "shot_guide_leave_out"]);
    expect(none.body).toMatchObject({ ok: true, render: { id: JOB } });
    expect(none.body.guide.spec.set.leave_out).toEqual([]);
    // a guide with no list goes to any worker that renders guides, as before
    expect((await claim(fakeDb(world()))).body).toMatchObject({ ok: true, render: { id: JOB } });
  });

  it("is stopped when the guide leaves out an object the plan does not have: the name is listed and nothing is signed", async () => {
    const db = fakeDb(world({ shot_guides: [guideRow({ spec: leavingOut(["cushion", "cushon"], copy(spec)) })] }));
    expectStopped(
      db,
      await claim(db, ["shot_guide", "shot_guide_leave_out"]),
      'the guide leaves out "cushon", and the set\'s plan has no top-level object of that name. set.leave_out names top-level objects of the plan, each by its name. Read the plan as it is now, correct the list, save the guide and queue it again.',
    );
    expect([db.signedReads, db.signedUploads]).toEqual([[], []]);
    expect(db.log.some((c) => c.table === "project_assets")).toBe(false);
    // a part of the cushion is not a top-level object: the words say which one to name
    const part = fakeDb(world({ shot_guides: [guideRow({ spec: leavingOut(["cushion_piping"], copy(spec)) })] }));
    expectStopped(
      part,
      await claim(part, ["shot_guide", "shot_guide_leave_out"]),
      'the guide leaves out "cushion_piping", and the set\'s plan has no top-level object of that name. "cushion_piping" is inside "cushion": name that. set.leave_out names top-level objects of the plan, each by its name. Read the plan as it is now, correct the list, save the guide and queue it again.',
    );
    // a stored spec with a name no plan object could have does not pass the guide's own check at the claim
    for (const name of ["cushion\n", "<b>", "c".repeat(41)]) {
      const odd = fakeDb(world({ shot_guides: [guideRow({ spec: leavingOut([name], copy(spec)) })] }));
      expect((await claim(odd, ["shot_guide", "shot_guide_leave_out"])).body).toEqual({ ok: true, render: null, skipped: JOB });
      expect([name, job(odd).error]).toEqual([name, expect.stringMatching(/set\.leave_out\[0\] must be an object's name: 1 to 40 letters, digits, dots, dashes or underscores/)]);
      expect([odd.signedReads, odd.signedUploads]).toEqual([[], []]);
    }
    // the name is checked before the worker's age is: an older worker is told the same thing
    const old = fakeDb(world({ shot_guides: [guideRow({ spec: leavingOut(["throne"], copy(spec)) })] }));
    expect((await claim(old)).body).toEqual({ ok: true, render: null, skipped: JOB });
    expect(job(old).error).toMatch(/^the guide leaves out "throne"/);
  });

  it("is handed a guide with props only by a worker that says it knows them: an empty list too", async () => {
    const KNOWS = ["shot_guide", "shot_guide_props"];
    for (const props of [withProps(undefined, copy(spec)).props, []]) {
      for (const can of [["shot_guide"], ["shot_guide", "shot_guide_leave_out", "mask_in"]]) {
        const db = fakeDb(world({ shot_guides: [guideRow({ spec: withProps(props, copy(spec)) })] }));
        expectStopped(db, await claim(db, can), "This guide carries props (plain solids that stand or move along a path) and the Studio worker is older than that field. Update the worker on the Studio (pull and restart), then queue the guide again.");
        expect([db.signedReads, db.signedUploads]).toEqual([[], []]);
      }
      const db = fakeDb(world({ shot_guides: [guideRow({ spec: withProps(props, copy(spec)) })] }));
      const got = await claim(db, KNOWS);
      expect(got.body).toMatchObject({ ok: true, render: { id: JOB }, guide: { id: GUIDE } });
      expect(got.body.guide.spec.props).toEqual(props);
    }
  });

  it("is not handed, when its spec carries the list, to a worker that does not say it knows the field", async () => {
    // an empty list too: an older worker's own check refuses a spec that carries the field, whatever it holds
    for (const names of [["cushion"], []]) {
      for (const can of [["shot_guide"], ["shot_guide", "song_copy", "mask_in"]]) {
        const db = fakeDb(world({ shot_guides: [guideRow({ spec: leavingOut(names, copy(spec)) })] }));
        expectStopped(db, await claim(db, can), "This guide carries a list of set objects to leave out (set.leave_out) and the Studio worker is older than that field. Update the worker on the Studio (pull and restart), then queue the guide again.");
        expect([db.signedReads, db.signedUploads]).toEqual([[], []]);
      }
    }
  });

  it("signs no take that is another account's, another project's, outside the project's folder, or not a video", async () => {
    const ends = "A take card's take and its matte are each a video asset of this project.";
    const cases: [string, Row[], string][] = [
      ["the take is another account's asset", [assetRow(TAKE_ID, { user_id: OTHER }), assetRow(MATTE_ID)], `him: its take (asset ${TAKE_ID}) cannot be used: the asset was not found. ${ends}`],
      ["the matte is another account's asset", [assetRow(TAKE_ID), assetRow(MATTE_ID, { user_id: OTHER })], `him: its matte (asset ${MATTE_ID}) cannot be used: the asset was not found. ${ends}`],
      ["the take is another project's asset", [assetRow(TAKE_ID, { project_id: PROJECT_2 }), assetRow(MATTE_ID)], `him: its take (asset ${TAKE_ID}) cannot be used: the asset was not found. ${ends}`],
      ["the matte is another project's asset", [assetRow(TAKE_ID), assetRow(MATTE_ID, { project_id: PROJECT_2 })], `him: its matte (asset ${MATTE_ID}) cannot be used: the asset was not found. ${ends}`],
      ["the matte is not there", [assetRow(TAKE_ID)], `him: its matte (asset ${MATTE_ID}) cannot be used: the asset was not found. ${ends}`],
      ["the take's file is in another account's folder", [assetRow(TAKE_ID, { file_url: `${OTHER}/${PROJECT}/takes/x.mp4` }), assetRow(MATTE_ID)], `him: its take (asset ${TAKE_ID}) cannot be used: the file is not in this project's folder. ${ends}`],
      ["the matte's file is in another project's folder", [assetRow(TAKE_ID), assetRow(MATTE_ID, { file_url: `${OWNER}/${PROJECT_2}/takes/x.mp4` })], `him: its matte (asset ${MATTE_ID}) cannot be used: the file is not in this project's folder. ${ends}`],
      ["the take is a still", [assetRow(TAKE_ID, { asset_type: "reference_image" }), assetRow(MATTE_ID)], `him: its take (asset ${TAKE_ID}) is not a video asset. ${ends}`],
      ["the matte is the song", [assetRow(TAKE_ID), assetRow(MATTE_ID, { asset_type: "audio" })], `him: its matte (asset ${MATTE_ID}) cannot be used: the asset is the wrong kind of file. ${ends}`],
      ["the take is in a bucket a worker is not handed", [assetRow(TAKE_ID, { metadata_json: { bucket: "avatars" } }), assetRow(MATTE_ID)], `him: its take (asset ${TAKE_ID}) cannot be used: the file is in a bucket a worker is not handed. ${ends}`],
    ];
    for (const [what, assets, why] of cases) {
      const db = fakeDb(world({ project_assets: assets }));
      const got = await claim(db);
      expect([what, got.body]).toEqual([what, { ok: true, render: null, skipped: JOB }]);
      expect([what, job(db).status, job(db).error]).toEqual([what, "failed", why]);
      expect([what, guide(db).status, guide(db).error]).toEqual([what, "failed", why]);
      // not one file was signed, for a read or for an upload
      expect([what, db.signedReads, db.signedUploads]).toEqual([what, [], []]);
    }
  });

  it("is stopped when a take's file cannot be signed, or the assets cannot be read", async () => {
    const db = fakeDb(world());
    db.opts.unsignable.add(`${OWNER}/${PROJECT}/takes/${MATTE_ID}.mp4`);
    expectStopped(db, await claim(db), `him: its matte (asset ${MATTE_ID}) could not be signed: the file may not be in Storage`);
    expect(db.signedUploads).toEqual([]);
    const noTake = fakeDb(world());
    noTake.opts.unsignable.add(`${OWNER}/${PROJECT}/takes/${TAKE_ID}.mp4`);
    expectStopped(noTake, await claim(noTake), `him: its take (asset ${TAKE_ID}) could not be signed: the file may not be in Storage`);
    const unread = fakeDb(world());
    unread.opts.failNext.push({ table: "project_assets", op: "select", message: "connection reset" });
    expectStopped(unread, await claim(unread), "the guide's takes could not be read (connection reset). Queue the guide again.");
  });

  it("is stopped when the guide is saved again, or handed to another job, while the claim is under way", async () => {
    const again = "the guide was saved again, or deleted, as this render started. Queue the guide again.";
    // between the guide's read and the write that marks it as rendering, the guide moves on
    const saved = fakeDb(world());
    saved.opts.onUploadSign = () => Object.assign(guide(saved), { spec_revision: 3, status: "draft" });
    expect((await claim(saved)).body).toEqual({ ok: true, render: null, skipped: JOB });
    expect(job(saved).error).toBe(again);
    // the guide as it now is was not marked as rendering, and is not marked failed
    expect(guide(saved)).toMatchObject({ status: "draft", spec_revision: 3, error: null });
    const requeued = fakeDb(world());
    requeued.opts.onUploadSign = () => Object.assign(guide(requeued), { last_job_id: OTHER_JOB });
    expect((await claim(requeued)).body).toEqual({ ok: true, render: null, skipped: JOB });
    expect(job(requeued).error).toBe(again);
    // it is the other job's guide now: this job neither starts it nor fails it
    expect(guide(requeued)).toMatchObject({ status: "queued", last_job_id: OTHER_JOB, error: null });
    const moved = fakeDb(world());
    moved.opts.onUploadSign = () => Object.assign(guide(moved), { user_id: OTHER });
    expect((await claim(moved)).body).toEqual({ ok: true, render: null, skipped: JOB });
    expect(job(moved).error).toBe(again);
    expect(guide(moved)).toMatchObject({ status: "queued", error: null });
  });

  it("fails only the guide that names this job back, and only while that guide is waiting or rendering", async () => {
    const stop = async (row: Row) => {
      const db = fakeDb(world({ shot_guides: [row] }));
      await claim(db, []);
      expect(job(db).status).toBe("failed");
      return guide(db);
    };
    expect(await stop(guideRow())).toMatchObject({ status: "failed" });
    expect(await stop(guideRow({ status: "rendering" }))).toMatchObject({ status: "failed" });
    // another job's guide, a finished guide, a draft, another account's guide: each is left as it is
    expect(await stop(guideRow({ last_job_id: OTHER_JOB }))).toMatchObject({ status: "queued", error: null });
    expect(await stop(guideRow({ status: "complete", rendered_revision: 2, clip_path: "x" }))).toMatchObject({ status: "complete", error: null });
    expect(await stop(guideRow({ status: "draft" }))).toMatchObject({ status: "draft", error: null });
    expect(await stop(guideRow({ user_id: OTHER }))).toMatchObject({ status: "queued", error: null });
  });
});

describe("a shot guide's render is completed", () => {
  it("is accepted, read back from Storage, filed on the guide's shot as reference, and written on the guide and the job", async () => {
    const db = claimed();
    const got = await complete(db);
    expect(got.status).toBe(200);
    expect(got.body).toMatchObject({ ok: true, guideId: GUIDE, status: "complete", words: "The guide rendered 12 frames. 3 things to know; none of them changed the move.", clipPath: paths.clip });
    expect(got.body.warnings).toHaveLength(3);
    const made = assetsMade(db);
    expect(made.map((a) => [a.asset_type, a.file_url, a.footage_role, a.shot_id, a.user_id, a.project_id])).toEqual([
      ["edited_clip", paths.clip, "reference", SHOT_ID, OWNER, PROJECT],
      ...paths.stills.map((s) => ["reference_image", s.path, "reference", SHOT_ID, OWNER, PROJECT]),
    ]);
    expect(made[0].metadata_json).toMatchObject({ guide_id: GUIDE, spec_revision: 2, set_id: SET_ID, plan_revision: 3, method_id: "shot-guide", shot_guide: true, review_draft: true, cost_usd: 0, bytes: 400_000 });
    expect(got.body.assetIds).toEqual(made.map((a) => a.id));
    expect(guide(db)).toMatchObject({ status: "complete", clip_path: paths.clip, rendered_revision: 2, error: null });
    // the report that is kept is AVT's own: the take's two assets by id, the angle worked out here
    const kept = guide(db).report;
    expect(kept.people[0].take.source).toMatchObject({ take: { asset_id: TAKE_ID, sha256: TAKE_SHA }, matte: { asset_id: MATTE_ID, sha256: MATTE_SHA }, frames: 400 });
    expect(kept.people[0].angle.from).toBe("worked out by AVT from the rendered camera and the guide's own card");
    expect(kept.outputs).toMatchObject({ bucket: "project-exports", clip: { path: paths.clip, asset_id: made[0].id }, asset_ids: made.map((a) => a.id), job_id: JOB });
    expect(job(db)).toMatchObject({ status: "complete", progress: 1, output_path: paths.clip, output_asset_id: made[0].id, error: null });
    expect(job(db).log_text).toMatch(/^Shot guide B1 push in: 12 frames at 720 by 1280\./);
    expect(stored(db)).not.toMatch(/token=|READTOKEN|UPTOKEN|\/object\/sign\//);
  });

  it("keeps what a guide left out of its set on the guide's report and says it in the job's log", async () => {
    const less = leavingOut(["cushion"], copy(spec));
    const db = claimed({ shot_guides: [guideRow({ status: "rendering", spec: less })] });
    const report = copy(guideReport(less)) as Row;
    const got = await complete(db, { guide: { report, files: files(), takes: guideTakes(less) } });
    expect(got.body).toMatchObject({ ok: true, guideId: GUIDE, status: "complete" });
    expect(guide(db).report.set.left_out).toEqual({ names: ["cushion"], objects: 2, words: "Left out of this render, as the guide asks: cushion. That is 2 drawn objects fewer than the plan lays out. The plan is not changed." });
    expect(job(db).log_text).toMatch(/Left out of this render, as the guide asks: cushion\. That is 2 drawn objects fewer than the plan lays out\. The plan is not changed\.$/);
    // a render that drew the whole set is not a render of this guide: nothing is filed
    const whole = claimed({ shot_guides: [guideRow({ status: "rendering", spec: less })] });
    const drewAll = await complete(whole, { guide: { report: copy(guideReport(spec)), files: files(), takes: guideTakes(less) } });
    expect([drewAll.status, drewAll.body.error]).toEqual([400, "guide_not_accepted"]);
    expect(drewAll.body.message).toMatch(/^the report does not say the render left out what the guide names \("cushion"\)/);
    expect(assetsMade(whole)).toEqual([]);
    // and a guide that leaves nothing out keeps a report with no word of it
    const plain = claimed();
    await complete(plain);
    expect("left_out" in guide(plain).report.set).toBe(false);
    expect(job(plain).log_text).not.toMatch(/Left out/);
  });

  it("is refused, and nothing is filed, when the report is not of this guide", async () => {
    const cases: [string, Row, RegExp][] = [
      ["fewer frames", sentGuide((r) => (r.frames = 11)), /^the report counts 11 frames; the guide asks for 12$/],
      ["the camera off the guide's path", sentGuide((r) => (r.camera.at[5] = [9, 9, 9])), /from where the guide's keys put it on frame 6/],
      ["another take frame", sentGuide((r) => (r.people[0].take.frames[3] = 99)), /does not show the take frame the guide gives/],
      ["no record of the take's two files", { ...sentGuide(), takes: [] }, /^him: the worker did not say it decoded the take and the matte the guide names$/],
      ["a file's record missing", { ...sentGuide(), files: { ...files(), clip: undefined } }, /^the worker sent no record of the guide's clip$/],
    ];
    for (const [what, sent, why] of cases) {
      const db = claimed();
      const got = await complete(db, { guide: sent });
      expect([what, got.status, got.body.error]).toEqual([what, 400, "guide_not_accepted"]);
      expect(got.body.message).toMatch(why);
      expect([what, assetsMade(db)]).toEqual([what, []]);
      expect(job(db)).toMatchObject({ status: "failed", error: `Failed. ${got.body.message}` });
      expect(guide(db)).toMatchObject({ status: "failed", error: got.body.message, clip_path: null, report: null, rendered_revision: null });
    }
    const none = claimed();
    expect((await complete(none, { guide: null })).body).toMatchObject({ error: "guide_not_accepted", message: "the worker sent no guide" });
    expect(assetsMade(none)).toEqual([]);
  });

  it("is refused when a file in Storage is not the size the worker said, or is not there", async () => {
    const short = claimed();
    sizes.set(paths.clip, 399_999);
    expect(await complete(short)).toEqual({ status: 400, body: { ok: false, error: "guide_not_accepted", message: "the guide's clip in Storage is 399999 bytes; the worker said 400000" } });
    expect(assetsMade(short)).toEqual([]);
    expect(guide(short).status).toBe("failed");
    uploadedSizes();
    const missing = claimed();
    sizes.delete(paths.stills[1].path);
    expect((await complete(missing)).body.message).toBe("the middle still in Storage is missing or of unknown size; the worker said 9001");
    expect(assetsMade(missing)).toEqual([]);
    uploadedSizes();
    const report = claimed();
    sizes.set(paths.report, 30_001);
    expect((await complete(report)).body.message).toBe("the report file in Storage is 30001 bytes; the worker said 30000");
    expect(assetsMade(report)).toEqual([]);
  });

  it("is refused for an account this worker does not belong to, and for a project that is not the job's user's", async () => {
    const theirs = claimed({
      video_projects: [{ id: PROJECT, user_id: OTHER }],
      edit_renders: [jobRow({ user_id: OTHER, status: "rendering", worker_id: WORKER_ID })],
      shot_guides: [guideRow({ user_id: OTHER, status: "rendering" })],
      built_sets: [setRow({ user_id: OTHER })],
      shots: [{ id: SHOT_ID, user_id: OTHER, project_id: PROJECT }],
    });
    expect(await complete(theirs)).toEqual({ status: 403, body: { ok: false, error: "not_this_workers_job" } });
    expect(assetsMade(theirs)).toEqual([]);
    expect(job(theirs)).toMatchObject({ status: "failed", error: "this worker does not run jobs for this account or project" });
    const project = claimed({
      edit_renders: [jobRow({ project_id: PROJECT_2, status: "rendering", worker_id: WORKER_ID })],
      shot_guides: [guideRow({ project_id: PROJECT_2, status: "rendering" })],
      built_sets: [setRow({ project_id: PROJECT_2 })],
      shots: [{ id: SHOT_ID, user_id: OWNER, project_id: PROJECT_2 }],
    });
    expect((await complete(project)).status).toBe(403);
    expect(assetsMade(project)).toEqual([]);
    // a job another worker holds is not this worker's to complete
    const elsewhere = claimed({ edit_renders: [jobRow({ status: "rendering", worker_id: "studio:someone-else:w9" })] });
    expect(await complete(elsewhere)).toMatchObject({ status: 409, body: { error: "not_claimed_by_this_worker" } });
    expect(assetsMade(elsewhere)).toEqual([]);
  });

  it("is refused when the set's plan was saved again while the guide rendered", async () => {
    const db = claimed({ built_sets: [setRow({ plan_revision: 4 })] });
    const got = await complete(db);
    expect(got.status).toBe(400);
    expect(got.body.message).toMatch(/^this guide was written for revision 3 of the set's plan, and the plan is now at revision 4\./);
    expect(assetsMade(db)).toEqual([]);
    expect(guide(db).status).toBe("failed");
  });

  it("does not write a render onto a guide that was saved again, or handed to another job, while its files were being filed", async () => {
    // the guide moves on after it was read and before it is written: here, as the clip's asset row is made
    const during = (change: (g: Row) => void) => {
      const db = claimed();
      db.opts.onFirstAsset = () => change(guide(db));
      return db;
    };
    const saved = during((g) => Object.assign(g, { spec_revision: 3, status: "draft" }));
    expect(await complete(saved)).toEqual({ status: 400, body: { ok: false, error: "guide_not_accepted", message: "the guide was saved again, or deleted, while it was being rendered. Queue the guide again." } });
    expect(guide(saved)).toMatchObject({ status: "draft", spec_revision: 3, clip_path: null, report: null, rendered_revision: null });
    const requeued = during((g) => Object.assign(g, { last_job_id: OTHER_JOB, status: "queued" }));
    expect((await complete(requeued)).status).toBe(400);
    expect(guide(requeued)).toMatchObject({ status: "queued", last_job_id: OTHER_JOB, clip_path: null, report: null });
    const moved = during((g) => Object.assign(g, { user_id: OTHER }));
    expect((await complete(moved)).status).toBe(400);
    expect(guide(moved)).toMatchObject({ clip_path: null, report: null });
  });

  it("files nothing twice when `complete` is sent again: not the clip, not a still, not the song copy", async () => {
    const db = fakeDb(world({ project_assets: [assetRow(TAKE_ID), assetRow(MATTE_ID), songRow()] }));
    await claim(db, ["shot_guide", "song_copy"]);
    const copyPath = songCopyPath(OWNER, PROJECT, JOB);
    sizes.set(copyPath, 4321);
    const songCopy = { sha256: "b".repeat(64), bytes: 4321, frames: 12, fps: 24, songAssetId: SONG, startSeconds: 24.9, durationSeconds: 0.5 };
    // the first answer is lost: every file is filed, and the write on the guide fails
    db.opts.failNext.push({ table: "shot_guides", op: "update", message: "connection reset" });
    const first = await complete(db, { songCopy });
    expect(first).toMatchObject({ status: 500, body: { ok: false, error: "guide_write_failed" } });
    const after = assetsMade(db).map((a) => [a.id, a.file_url]);
    expect(after.map((a) => a[1])).toEqual([paths.clip, ...paths.stills.map((s) => s.path), copyPath]);
    // the worker sends `complete` again
    const second = await complete(db, { songCopy });
    expect(second.status).toBe(200);
    expect(assetsMade(db).map((a) => [a.id, a.file_url])).toEqual(after);
    const copyId = after[4][0];
    expect(second.body).toMatchObject({ ok: true, status: "complete", songCopyAssetId: copyId });
    expect(second.body.assetIds).toEqual([after[0][0], copyId, after[1][0], after[2][0], after[3][0]]);
    expect(guide(db).report.outputs.song_copy_asset_id).toBe(copyId);
    // and once the guide is filled in, a third `complete` only closes the job row
    Object.assign(job(db), { status: "rendering" });
    const third = await complete(db, { songCopy });
    expect(third.body).toMatchObject({ ok: true, guideId: GUIDE, status: "complete", already: true });
    expect(assetsMade(db).map((a) => [a.id, a.file_url])).toEqual(after);
    expect(job(db)).toMatchObject({ status: "complete", output_path: paths.clip, output_asset_ids: second.body.assetIds });
  });

  it("marks the guide failed with the worker's reason when the worker fails the job", async () => {
    const db = claimed();
    const got = await call(db, { action: "fail", workerId: "w1", renderId: JOB, error: "him: the take has 400 frames and its matte has 398." });
    expect(got).toEqual({ status: 200, body: { ok: true } });
    expect(job(db)).toMatchObject({ status: "failed", error: "him: the take has 400 frames and its matte has 398." });
    expect(guide(db)).toMatchObject({ status: "failed", error: "him: the take has 400 frames and its matte has 398." });
    const others = claimed({ shot_guides: [guideRow({ status: "rendering", last_job_id: OTHER_JOB })] });
    await call(others, { action: "fail", workerId: "w1", renderId: JOB, error: "x" });
    expect(guide(others)).toMatchObject({ status: "rendering", error: null });
  });
});
