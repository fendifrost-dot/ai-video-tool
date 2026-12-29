// Test-only (index.ts does not import it, so it is never part of a deploy): montage-shot's index.ts booted as Deno
// would load it, over an in-memory database.
//
// The same idea as ../entrypoints.test.ts: the entrypoint is bundled with its remote imports replaced by stubs, and
// `serve` hands the handler back. Here `createClient` is a small table store the test fills (globalThis.__avt_db), read
// with the filters index.ts uses (eq, neq, in, lt, lte, gt, not-null, order, limit, JSON paths like
// metadata_json->derived_from->>method), so a request runs the function's own lookups, ownership checks and planner
// and answers what the deployed function would answer to those rows. Nothing leaves the process: `fetch` is the
// test's own function, and every signed link is a stand-in under https://signed.local/.
import { build } from "esbuild";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const DIR = resolve(__dirname);

/** Every name index.ts and what it imports take from a remote URL: what each stub must export. */
function remoteImports(entry: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const seen = new Set<string>();
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/import\s+(?:type\s+)?(\{[^}]*\}|[\w$]+|\*\s+as\s+[\w$]+)?\s*(?:,\s*(\{[^}]*\}))?\s*from\s*["']([^"']+)["']/g)) {
      const spec = m[3];
      if (/^https?:\/\//.test(spec)) {
        const names = out.get(spec) ?? new Set<string>();
        for (const part of [m[1], m[2]]) {
          if (!part) continue;
          if (part.startsWith("{")) {
            for (const n of part.slice(1, -1).split(",")) {
              const name = n.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0].trim();
              if (name) names.add(name);
            }
          } else if (!part.startsWith("*")) names.add("default");
        }
        out.set(spec, names);
      } else if (spec.startsWith(".")) {
        const target = resolve(file, "..", spec);
        if (statSync(target, { throwIfNoEntry: false } as never)) walk(target);
      }
    }
  };
  walk(entry);
  return out;
}

/** The stand-in for one remote module. The client reads globalThis.__avt_db and logs every write to __avt_writes. */
function stubFor(names: Set<string>): string {
  const lines = [
    `const noop = () => undefined;`,
    `const get = (row, path) => { let v = row; for (const p of String(path).split(/->>?/)) { if (v == null) return undefined; v = v[p]; } return v; };`,
    `const same = (a, b) => a != null && b != null && String(a) === String(b);`,
    `function query(table) {
      const filters = []; let order = null; let lim = null; let op = "select"; let patch = null; let row = null;
      const run = () => {
        const db = globalThis.__avt_db;
        if (op === "insert") { const made = { id: "job-" + (++globalThis.__avt_seq), ...row }; (db[table] ??= []).push(made); globalThis.__avt_writes.push({ table, op, row: made }); return [made]; }
        let rows = (db[table] ?? []).filter((r) => filters.every((f) => f(r)));
        if (op === "update") { for (const r of rows) Object.assign(r, patch); globalThis.__avt_writes.push({ table, op, patch, ids: rows.map((r) => r.id) }); return rows; }
        if (order) rows = [...rows].sort((a, b) => { const x = get(a, order.col), y = get(b, order.col); return (x < y ? -1 : x > y ? 1 : 0) * (order.asc ? 1 : -1); });
        return lim == null ? rows : rows.slice(0, lim);
      };
      const q = {
        select: () => q,
        insert: (r) => { op = "insert"; row = r; return q; },
        update: (p) => { op = "update"; patch = p; return q; },
        eq: (c, v) => { filters.push((r) => same(get(r, c), v)); return q; },
        neq: (c, v) => { filters.push((r) => !same(get(r, c), v)); return q; },
        in: (c, vs) => { filters.push((r) => vs.some((v) => same(get(r, c), v))); return q; },
        lt: (c, v) => { filters.push((r) => Number(get(r, c)) < Number(v)); return q; },
        lte: (c, v) => { filters.push((r) => Number(get(r, c)) <= Number(v)); return q; },
        gt: (c, v) => { filters.push((r) => Number(get(r, c)) > Number(v)); return q; },
        not: (c) => { filters.push((r) => get(r, c) != null); return q; },
        order: (col, o) => { order = { col, asc: !o || o.ascending !== false }; return q; },
        limit: (n) => { lim = n; return q; },
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        single: async () => { const r = run()[0]; return r ? { data: r, error: null } : { data: null, error: { message: "no row" } }; },
        then: (res, rej) => Promise.resolve({ data: run(), error: null }).then(res, rej),
      };
      return q;
    }`,
    `const client = {
      auth: { getUser: async () => ({ data: { user: globalThis.__avt_user }, error: globalThis.__avt_user ? null : { message: "no session" } }) },
      from: (table) => query(table),
      storage: { from: (bucket) => ({
        createSignedUrl: async (path, ttl) => { globalThis.__avt_signed.push({ bucket, path, ttl }); return { data: { signedUrl: "https://signed.local/" + bucket + "/" + path + "?sig=stub" }, error: null }; },
        upload: async () => ({ error: null }),
      }) },
    };`,
  ];
  for (const n of names) {
    if (n === "default") lines.push(`export default noop;`);
    else if (n === "serve") lines.push(`export const serve = (h) => { globalThis.__avt_handler = h; };`);
    else if (n === "createClient") lines.push(`export const createClient = () => client;`);
    else lines.push(`export const ${n} = noop;`);
  }
  return lines.join("\n");
}

export type Handler = (req: Request) => Promise<Response>;
type G = Record<string, unknown>;
const g = globalThis as G;

/** Bundle and boot montage-shot/index.ts once; the handler it registered through serve(). */
export async function bootMontageShot(): Promise<Handler> {
  const entry = join(DIR, "index.ts");
  const remotes = remoteImports(entry);
  const outfile = join(mkdtempSync(join(tmpdir(), "avt-montage-shot-")), "index.mjs");
  await build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    outfile,
    logLevel: "silent",
    plugins: [
      {
        name: "remote-stubs",
        setup(b) {
          b.onResolve({ filter: /^https?:\/\// }, (args) => ({ path: args.path, namespace: "remote" }));
          b.onLoad({ filter: /.*/, namespace: "remote" }, (args) => ({
            contents: stubFor(remotes.get(args.path) ?? new Set()),
            loader: "js",
          }));
        },
      },
    ],
  });
  g.__avt_handler = null;
  g.Deno = {
    env: { get: (k: string) => (k === "SUPABASE_URL" ? "https://stub.local" : k === "SUPABASE_ANON_KEY" ? "anon" : undefined) },
  };
  await import(/* @vite-ignore */ pathToFileURL(outfile).href + `?t=${Date.now()}`);
  const handler = g.__avt_handler as Handler | null;
  if (!handler) throw new Error("montage-shot registered no handler");
  return handler;
}

export type Sent = { url: string; body: Record<string, unknown> };
export type Write = { table: string; op: string; row?: Record<string, unknown>; patch?: Record<string, unknown>; ids?: unknown[] };

/** Fill the store for one test. Returns what the function wrote, signed and sent while the test ran. */
export function world(tables: Record<string, Record<string, unknown>[]>, user: Record<string, unknown> | null) {
  const writes: Write[] = [];
  const signed: { bucket: string; path: string; ttl: number }[] = [];
  const sent: Sent[] = [];
  const copy = JSON.parse(JSON.stringify(tables)) as Record<string, Record<string, unknown>[]>;
  const shots = copy.shots ?? [];
  copy.shot_specs = [
    ...(copy.shot_specs ?? []),
    ...shots.map((shot, i) => ({
      id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(i + 1).padStart(12, "0")}`,
      spec_hash: "current-spec-hash",
      spec_revision: 1,
      stale: false,
      shot_id: shot.id,
      cut_number: i + 1,
    })),
  ];
  g.__avt_db = copy;
  g.__avt_user = user;
  g.__avt_seq = 0;
  g.__avt_writes = writes;
  g.__avt_signed = signed;
  // the one outbound call montage-shot makes is to proxy-provider-call: answered here, never by a provider
  g.fetch = async (url: unknown, init?: { body?: unknown }) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body ?? "{}")) });
    return new Response(JSON.stringify({ ok: true, providerJobId: "prov-1", status: "queued" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { writes, signed, sent };
}

export async function call(
  handler: Handler,
  body: unknown,
  signedIn = true,
): Promise<{ status: number; json: Record<string, unknown> }> {
  const payload = body && typeof body === "object" && !Array.isArray(body) ? { ...(body as Record<string, unknown>) } : body;
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const rec = payload as Record<string, unknown>;
    if (rec.shot_spec_id == null) {
      const db = ((globalThis as { __avt_db?: { shots?: { id: string; spec_key?: string }[]; shot_specs?: { id: string; shot_id: string; spec_hash: string }[] } }).__avt_db);
      const shotId = typeof rec.shotId === "string"
        ? rec.shotId
        : db?.shots?.find((shot) => shot.spec_key === rec.shotKey)?.id;
      const spec = shotId ? db?.shot_specs?.find((row) => row.shot_id === shotId) : undefined;
      if (spec) {
        rec.shot_spec_id = spec.id;
        rec.shot_spec_hash = spec.spec_hash;
      }
    }
  }
  const res = await handler(
    new Request("https://stub.local/functions/v1/montage-shot", {
      method: "POST",
      headers: { "content-type": "application/json", ...(signedIn ? { authorization: "Bearer stub" } : {}) },
      body: JSON.stringify(payload),
    }),
  );
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}
