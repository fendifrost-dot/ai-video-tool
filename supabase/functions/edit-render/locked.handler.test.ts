// @vitest-environment node
// edit-render refuses a locked cut, or a cut with a locked clip, unless `unlock` is true: the same rule avt_edit_render
// keeps. Before 17 Dec 2026 this function rendered a locked cut from the Timeline page. It also refuses a placed sound
// that is out of range. The function's own handler, over tables in memory; it never reaches storage here.
import { beforeAll, describe, expect, it, vi } from "vitest";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
const held: {
  handler: ((req: Request) => Promise<Response>) | null;
  tables: Record<string, Row[]>;
} = { handler: null, tables: {} };
vi.mock("https://deno.land/std@0.224.0/http/server.ts", () => ({
  serve: (h: (req: Request) => Promise<Response>) => {
    held.handler = h;
  },
}));
const USER = "11111111-1111-4111-8111-111111111111";
const PROJECT = "22222222-2222-4222-8222-222222222222";
const SEQ = "33333333-3333-4333-8333-333333333333";
vi.mock("https://esm.sh/@supabase/supabase-js@2.45.0", () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: USER, is_anonymous: false } }, error: null }),
    },
    from: (table: string) => {
      const q: Row = {
        select: () => q,
        eq: () => q,
        in: () => q,
        maybeSingle: async () => ({ data: held.tables[table]?.[0] ?? null, error: null }),
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve({ data: held.tables[table] ?? [], error: null }).then(resolve),
      };
      return q;
    },
  }),
}));

const clip = (over: Row = {}): Row => ({
  id: "44444444-4444-4444-8444-444444444444",
  track: "V1",
  item_order: 1,
  name: "c1",
  source_in_seconds: 0,
  source_out_seconds: 2,
  timeline_in_seconds: 0,
  timeline_out_seconds: 2,
  speed: 1,
  enabled: true,
  ...over,
});
async function render(tables: Record<string, Row[]>, body: Row = {}) {
  held.tables = { edit_markers: [], project_assets: [], ...tables };
  const res = await held.handler!(
    new Request("https://x.test/", {
      method: "POST",
      headers: { authorization: "Bearer t" },
      body: JSON.stringify({ sequenceId: SEQ, ...body }),
    }),
  );
  return { status: res.status, body: (await res.json()) as Row };
}
const sequence = (over: Row = {}) => [
  { id: SEQ, project_id: PROJECT, name: "cut", fps: 24, locked: false, ...over },
];

beforeAll(async () => {
  vi.stubGlobal("Deno", {
    env: {
      get: (k: string) => ({ SUPABASE_URL: "https://p.supabase.co", SUPABASE_ANON_KEY: "anon" })[k],
    },
  });
  await import("./index.ts");
});

describe("edit-render and locks", () => {
  it("refuses a locked cut", async () => {
    expect(
      await render({ edit_sequences: sequence({ locked: true }), edit_clips: [clip()] }),
    ).toEqual({
      status: 409,
      body: {
        ok: false,
        error: "cut_locked",
        detail: "This cut is locked, so it is not rendered again. Unlock it first.",
      },
    });
  });

  it("refuses a cut with a locked clip that is switched on", async () => {
    expect(
      (await render({ edit_sequences: sequence(), edit_clips: [clip({ locked: true })] })).status,
    ).toBe(409);
    expect(
      (
        await render({
          edit_sequences: sequence(),
          edit_clips: [clip({ locked: true, enabled: false })],
        })
      ).status,
    ).toBe(200);
  });

  it("plans a locked cut when unlock is passed, and an unlocked cut as before", async () => {
    expect(
      (
        await render(
          { edit_sequences: sequence({ locked: true }), edit_clips: [clip()] },
          { unlock: true },
        )
      ).status,
    ).toBe(200);
    const plain = await render({ edit_sequences: sequence(), edit_clips: [clip()] });
    expect(plain).toMatchObject({ status: 200, body: { ok: true, dryRun: true, costUsd: 0 } });
  });

  it("refuses a placed sound out of range", async () => {
    const loud = clip({
      id: "55555555-5555-4555-8555-555555555555",
      track: "A3",
      asset_id: "66666666-6666-4666-8666-666666666666",
      gain_db: 30,
    });
    expect(await render({ edit_sequences: sequence(), edit_clips: [clip(), loud] })).toMatchObject({
      status: 422,
      body: { error: "bad_sound" },
    });
  });
});
