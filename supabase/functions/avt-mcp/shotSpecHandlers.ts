// Derived shot specs. Get rebuilds when sources changed. Corrections are logged.
// Check records pass/fail against the checklist. $0. Nothing is generated.

import { buildShotSpecs, sourceFingerprint, type SpecSources, type ShotListSlot } from "../_shared/shotSpecBuild.ts";
import { hashSpec, parseChangeLogEntry, parseShotSpec, planReview, sha256Hex, type OwnerCorrection } from "../_shared/shotSpec.ts";
import { CMEW_PROJECT_ID } from "../_shared/cmewV1ShotSpecs.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = Record<string, unknown>;
type UserDb = { from: (table: string) => any; rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };

export const SHOT_SPEC_TOOL_NAMES = [
  "avt_shot_spec_get",
  "avt_shot_spec_list",
  "avt_shot_spec_correct",
  "avt_shot_spec_check",
  "avt_shot_spec_preflight",
] as const;

export const SHOT_SPEC_TOOLS = [
  {
    name: "avt_shot_spec_get",
    description:
      "The current derived shot spec for one cut or one shot. Rebuilt from the shot list, continuity, built sets, guides, treatment, project rules, notes, skills and owner corrections. If a source changed, the spec is regenerated on this read. Returns id, spec_revision, spec_hash, conflicts and per-field sources. Pass shot_spec_id and shot_spec_hash on every later generation. Read only apart from that rebuild. $0.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        cut_number: { type: "number" },
        shot_id: { type: "string" },
        shot_list_asset_id: { type: "string" },
      },
      required: ["project_id"],
    },
  },
  {
    name: "avt_shot_spec_list",
    description: "Derived shot specs for a project or section. Rebuilds stale specs first. Read only apart from that rebuild. $0.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string" }, section: { type: "string" }, with_spec: { type: "boolean" } },
      required: ["project_id"],
    },
  },
  {
    name: "avt_shot_spec_correct",
    description:
      "Log an owner correction on a cut (cut_number 0 = every cut). Needs who, when and why. The correction wins over older source entries on the next read. Marks the spec stale. $0.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        cut_number: { type: "number" },
        field: { type: "string" },
        value: {},
        change: { type: "object" },
      },
      required: ["project_id", "field", "value", "change"],
    },
  },
  {
    name: "avt_shot_spec_check",
    description:
      "Record pass or fail for every checklist item of the current spec against one render or clip. Needs shot_spec_id, shot_spec_hash, clip_asset_id and items. A take cannot be marked approved without a passing check. $0.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        shot_spec_id: { type: "string" },
        shot_spec_hash: { type: "string" },
        clip_asset_id: { type: "string" },
        items: { type: "array", items: { type: "object" } },
        notes: { type: "string" },
        change: { type: "object" },
      },
      required: ["project_id", "shot_spec_id", "shot_spec_hash", "clip_asset_id", "items", "change"],
    },
  },
  {
    name: "avt_shot_spec_preflight",
    description:
      "Record that the current shot spec was read before a generation outside AVT, such as Higgsfield MCP, Kling, Seedance, LTX or a local Blender render. Needs shot_spec_id, shot_spec_hash, provider, model, prompt and caller. Returns preflight_id. An import that omits that id is flagged. A missing or stale spec is refused. $0.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        shot_spec_id: { type: "string" },
        shot_spec_hash: { type: "string" },
        provider: { type: "string" },
        model: { type: "string" },
        prompt: { type: "string" },
        caller: { type: "string" },
      },
      required: ["project_id", "shot_spec_id", "shot_spec_hash", "provider", "model", "prompt", "caller"],
    },
  },
] as const;

function uuidArg(args: Record<string, unknown>, key: string, required = true): string | null {
  const v = args[key];
  if (v == null || v === "") {
    if (required) throw new Error(`${key} is required`);
    return null;
  }
  if (typeof v !== "string" || !UUID.test(v)) throw new Error(`${key} is a uuid`);
  return v;
}

/** Columns the rebuild reads. Each name must exist on the production table. */
export const SHOT_SPEC_SOURCE_SELECTS = {
  project_assets: "id, metadata_json, tags, version_number, created_at",
  continuity_entities: "id, kind, name, description, constraints",
  built_sets: "id, name, plan_revision, status",
  shot_guides: "id, shot_id, name, spec_revision",
  shots: "id, shot_number, spec_key, scene_description, notes, generated_json",
  video_projects: "id, notes, treatment_json",
  shot_spec_corrections: "cut_number, field, value, who, when, why",
  project_skill_pins: "skill_version_id",
  shot_specs: "id, spec_hash, spec_revision, stale, shot_id, cut_number",
  shot_spec_preflights: "id, spec_hash, shot_spec_id",
  shot_spec_reviews: "id, overall",
} as const;

async function rows(db: UserDb, table: string, projectId: string, columns = "*"): Promise<Row[]> {
  const { data, error } = await db.from(table).select(columns).eq("project_id", projectId).limit(500);
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data as Row[] : [];
}

async function loadSources(db: UserDb, projectId: string): Promise<SpecSources> {
  const assets = await rows(db, "project_assets", projectId, SHOT_SPEC_SOURCE_SELECTS.project_assets);
  const lists = assets
    .filter((a) => {
      const meta = (a.metadata_json ?? {}) as Row;
      const doc = (meta.document ?? meta) as Row;
      return doc.format === "avt.shot_list" || meta.format === "avt.shot_list";
    })
    .filter((a) => !Array.isArray(a.tags) || !(a.tags as string[]).includes("superseded"))
    .sort((a, b) => Number(b.version_number ?? 0) - Number(a.version_number ?? 0));
  const list = lists[0];
  if (!list) throw new Error("no shot list on this project; save one with avt_shot_list_save");
  const meta = (list.metadata_json ?? {}) as Row;
  const doc = ((meta.document ?? meta) as Row);
  const slots = Array.isArray(doc.slots) ? doc.slots as ShotListSlot[] : [];
  const continuity = (await rows(db, "continuity_entities", projectId, SHOT_SPEC_SOURCE_SELECTS.continuity_entities)).map((r) => ({
    id: String(r.id), kind: String(r.kind), name: String(r.name), description: r.description as string | null, constraints: r.constraints as string | null,
  }));
  const built = (await rows(db, "built_sets", projectId, SHOT_SPEC_SOURCE_SELECTS.built_sets)).map((r) => ({
    id: String(r.id), name: String(r.name), plan_revision: Number(r.plan_revision ?? 0), status: String(r.status ?? ""),
  }));
  const guides = (await rows(db, "shot_guides", projectId, SHOT_SPEC_SOURCE_SELECTS.shot_guides)).map((r) => ({
    id: String(r.id), shot_id: String(r.shot_id), name: String(r.name), spec_revision: Number(r.spec_revision ?? 0),
  }));
  const board = (await rows(db, "shots", projectId, SHOT_SPEC_SOURCE_SELECTS.shots)).map((r) => ({
    id: String(r.id), shot_number: Number(r.shot_number ?? 0), spec_key: r.spec_key as string | null, scene_description: r.scene_description as string | null, notes: r.notes as string | null, generated_json: r.generated_json as Record<string, unknown> | null,
  }));
  const { data: project } = await db.from("video_projects").select(SHOT_SPEC_SOURCE_SELECTS.video_projects).eq("id", projectId).maybeSingle();
  const rulesAsset = assets.find((a) => {
    const m = (a.metadata_json ?? {}) as Row;
    return m.format === "avt.project_rules" || ((m.document ?? {}) as Row).format === "avt.project_rules";
  });
  let corrections: OwnerCorrection[] = [];
  const corr = await db.from("shot_spec_corrections").select(SHOT_SPEC_SOURCE_SELECTS.shot_spec_corrections).eq("project_id", projectId).limit(500);
  if (!corr.error && Array.isArray(corr.data)) {
    corrections = corr.data.map((r: Row) => ({
      cut_number: Number(r.cut_number ?? 0),
      field: String(r.field),
      value: r.value,
      who: String(r.who),
      when: String(r.when),
      why: String(r.why),
    }));
  }
  const pins = await rows(db, "project_skill_pins", projectId, SHOT_SPEC_SOURCE_SELECTS.project_skill_pins);
  return {
    project_id: projectId,
    shot_list_asset_id: String(list.id),
    slots,
    continuity,
    built_sets: built,
    guides,
    board_shots: board,
    treatment_text: project ? JSON.stringify((project as Row).treatment_json ?? {}) : "",
    project_rules_text: rulesAsset ? JSON.stringify(rulesAsset.metadata_json ?? {}) : "",
    notes: project ? String((project as Row).notes ?? "") : "",
    skills_text: pins.map((p) => String(p.skill_version_id)).join(","),
    corrections,
  };
}

async function rebuild(db: UserDb, projectId: string) {
  const sources = await loadSources(db, projectId);
  const fingerprint = await sha256Hex(sourceFingerprint(sources));
  const built = buildShotSpecs(sources);
  const saved = [];
  for (const spec of built) {
    const specHash = await hashSpec(spec);
    const { data, error } = await db.rpc("avt_upsert_shot_spec", {
      p_project_id: projectId,
      p_shot_list_asset_id: spec.shot_list_asset_id,
      p_cut_number: spec.cut_number,
      p_shot_id: spec.shot_id,
      p_spec: spec,
      p_source_hash: fingerprint,
      p_spec_hash: specHash,
      p_change: null,
    });
    if (error) throw new Error(error.message);
    saved.push({ ...(data as Row), spec, spec_hash: specHash, source_hash: fingerprint, cut_number: spec.cut_number, shot_id: spec.shot_id, stale: false });
  }
  return saved;
}

export async function runShotSpecTool(db: UserDb, name: string, args: Record<string, unknown>): Promise<unknown> {
  const projectId = uuidArg(args, "project_id");
  if (!projectId) throw new Error("project_id is required");

  if (name === "avt_shot_spec_get" || name === "avt_shot_spec_list") {
    const saved = await rebuild(db, projectId);
    if (name === "avt_shot_spec_list") {
      const section = typeof args.section === "string" ? args.section : null;
      const specs = saved.filter((s) => !section || (s.spec as { section?: string }).section === section);
      return {
        project_id: projectId,
        count: specs.length,
        specs: specs.map((s) => args.with_spec === true ? s : {
          id: s.id, cut_number: s.cut_number, shot_id: s.shot_id, spec_hash: s.spec_hash, spec_revision: s.spec_revision,
          section: (s.spec as { section?: string }).section, slot: (s.spec as { slot?: string }).slot, stale: false,
        }),
      };
    }
    const cut = typeof args.cut_number === "number" ? args.cut_number : null;
    const shotId = uuidArg(args, "shot_id", false);
    const match = saved.find((s) => (cut != null && s.cut_number === cut) || (shotId && s.shot_id === shotId));
    if (!match && shotId) {
      const forShot = saved.filter((s) => s.shot_id === shotId);
      if (forShot.length) return { project_id: projectId, shot_id: shotId, cuts: forShot };
    }
    if (!match) throw new Error("shot spec not found; pass cut_number or shot_id");
    return match;
  }

  if (name === "avt_shot_spec_correct") {
    const change = parseChangeLogEntry(args.change);
    if (!change.ok) throw new Error(change.error);
    if (typeof args.field !== "string" || !args.field.trim()) throw new Error("field is required");
    const cut = typeof args.cut_number === "number" ? args.cut_number : 0;
    const { data, error } = await db.rpc("avt_record_shot_spec_correction", {
      p_project_id: projectId,
      p_cut_number: cut,
      p_field: args.field,
      p_value: args.value,
      p_who: change.value.who,
      p_when: change.value.when,
      p_why: change.value.why,
    });
    if (error) throw new Error(error.message);
    return data;
  }

  if (name === "avt_shot_spec_check") {
    const specId = uuidArg(args, "shot_spec_id");
    const { data: row, error } = await db.from("shot_specs").select("*").eq("id", specId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("shot spec not found");
    if ((row as Row).stale === true || String((row as Row).spec_hash) !== String(args.shot_spec_hash)) {
      throw new Error("that shot spec is stale; call avt_shot_spec_get and check the current hash");
    }
    const spec = parseShotSpec((row as Row).spec);
    if (!spec.ok) throw new Error(spec.error);
    const planned = planReview({
      spec: spec.value,
      clip_asset_id: args.clip_asset_id,
      items: args.items,
      notes: args.notes,
      change: args.change,
    });
    if (!planned.ok) throw new Error(planned.error);
    const recorded = await db.rpc("avt_record_shot_spec_review", {
      p_project_id: projectId,
      p_shot_spec_id: specId,
      p_clip_asset_id: planned.value.clip_asset_id,
      p_spec_hash: args.shot_spec_hash,
      p_items: planned.value.items,
      p_notes: planned.value.notes,
      p_change: planned.value.change,
    });
    if (recorded.error) throw new Error(recorded.error.message);
    return recorded.data;
  }

  if (name === "avt_shot_spec_preflight") {
    const specId = uuidArg(args, "shot_spec_id");
    if (typeof args.shot_spec_hash !== "string" || !args.shot_spec_hash.trim()) throw new Error("shot_spec_hash is required");
    for (const key of ["provider", "model", "caller"]) {
      if (typeof args[key] !== "string" || !String(args[key]).trim()) throw new Error(`${key} is required`);
    }
    const { data, error } = await db.rpc("avt_record_shot_spec_preflight", {
      p_project_id: projectId,
      p_shot_spec_id: specId,
      p_spec_hash: args.shot_spec_hash,
      p_provider: args.provider,
      p_model: args.model,
      p_prompt: typeof args.prompt === "string" ? args.prompt : "",
      p_caller: args.caller,
    });
    if (error) throw new Error(error.message);
    return data;
  }

  throw new Error(`unknown tool ${name}`);
}

export { CMEW_PROJECT_ID };
