// @vitest-environment node
// The rebuild may select only columns that exist on the production schema
// regenerated in src/integrations/supabase/types.ts.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SHOT_SPEC_SOURCE_SELECTS, runShotSpecTool } from "./shotSpecHandlers.ts";

const TYPES = readFileSync(new URL("../../../src/integrations/supabase/types.ts", import.meta.url), "utf8");

function rowColumns(table: string): Set<string> {
  const start = TYPES.indexOf(`      ${table}: {\n        Row: {`);
  if (start < 0) throw new Error(`types.ts has no table ${table}`);
  const end = TYPES.indexOf("\n        }", start);
  const block = TYPES.slice(start, end);
  const cols = new Set([...block.matchAll(/^\s+([a-z0-9_]+):/gm)].map((m) => m[1]));
  // Columns added by a migration that the generated types have not caught up with yet.
  if (table === "shot_spec_corrections") {
    for (const column of ["section", "shot_list_asset_id", "slot", "shot_id", "scope_project"]) cols.add(column);
  }
  return cols;
}

describe("shot spec selects match the production schema", () => {
  it("names only columns that exist on each table", () => {
    for (const [table, columns] of Object.entries(SHOT_SPEC_SOURCE_SELECTS)) {
      const allowed = rowColumns(table);
      for (const column of columns.split(",").map((c) => c.trim())) {
        expect(allowed.has(column), `${table}.${column} is not on the production schema`).toBe(true);
      }
    }
    expect(rowColumns("shots").has("title")).toBe(false);
  });

  it("rebuilds a spec from a fixture shaped like the production rows", async () => {
    const projectId = "8e30f156-1a5e-40a1-9600-43f0ba07e3a2";
    const tables: Record<string, Record<string, unknown>[]> = {
      project_assets: [{
        id: "11111111-1111-4111-8111-111111111111",
        metadata_json: {
          format: "avt.shot_list",
          document: {
            format: "avt.shot_list",
            slots: [{
              slot: "V1-01",
              section: "Verse 1",
              story: "Kids film from the street.",
              on_screen: "kids on the street",
              camera: "handheld",
              move: "cut 1 51.42-53.36 slow push",
            }],
          },
        },
        tags: [],
        version_number: 22,
        created_at: "2026-12-29T00:00:00Z",
      }],
      continuity_entities: [],
      built_sets: [],
      shot_guides: [],
      shots: [{
        id: "22222222-2222-4222-8222-222222222222",
        shot_number: 1,
        spec_key: "V1-01",
        scene_description: "kids on the street",
        notes: null,
        generated_json: null,
      }],
      video_projects: [{ id: projectId, notes: "", treatment_json: {} }],
      shot_spec_corrections: [],
      project_skill_pins: [],
    };

    const db = {
      from(table: string) {
        const allowed = rowColumns(table);
        const chain: Record<string, unknown> = {};
        const self = () => chain;
        chain.select = (columns: string) => {
          if (columns !== "*") {
            for (const column of columns.split(",").map((c) => c.trim())) {
              if (!allowed.has(column)) throw new Error(`column ${table}.${column} does not exist`);
            }
          }
          return chain;
        };
        chain.eq = self;
        chain.limit = self;
        chain.maybeSingle = async () => ({ data: (tables[table] ?? [])[0] ?? null, error: null });
        chain.then = (resolve: (value: unknown) => unknown) => resolve({ data: tables[table] ?? [], error: null });
        return chain;
      },
      rpc: async (_fn: string, args: Record<string, unknown>) => ({
        data: {
          id: "33333333-3333-4333-8333-333333333333",
          spec_revision: 1,
          spec_hash: args.p_spec_hash,
          cut_number: args.p_cut_number,
          shot_id: args.p_shot_id,
        },
        error: null,
      }),
    };

    const spec = await runShotSpecTool(db, "avt_shot_spec_get", { project_id: projectId, cut_number: 1 }) as { cut_number: number; shot_id: string | null };
    expect(spec.cut_number).toBe(1);
    expect(spec.shot_id).toBe("22222222-2222-4222-8222-222222222222");
  });
});
