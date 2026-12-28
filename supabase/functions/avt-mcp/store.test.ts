// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseBeatGrid, parseProjectRules, parseShotList, REVIEW_PREVIEW } from "../_shared/assetFormats.ts";
import { STYLE_APPROXIMATED, STYLE_MATCHED } from "../_shared/styleLearn.ts";
import { effectsFromSignals } from "../_shared/styleLibrary.ts";
import { checkCompatibility, compareVersions } from "../_shared/skillDeps.ts";
import { TOOLS } from "./contract.ts";
import { scratchClearance, tusUploadPlan } from "./contract.ts";
import { BUCKET_FILE_SIZE_LIMIT_BYTES, STORE_READ_TOOLS, STORE_WRITE_TOOLS, appendSupersededNote, deleteGuardStatus, planAssetTag, planBoardShots, planEditLock, planEffectDraft, planPublish, planShotListApply, planSkillDraft, planSupersede, preserveLocks, remapReason, renderLockReason } from "./storeContract.ts";
import { lockedPathBlock, runStoreTool } from "./storeHandlers.ts";

const SONG = "067a4cbf-6fd0-4601-9111-df1119c52fa6";
const PROJECT = "764a63d2-93cd-44f3-905f-292f14ab2f51";
const OWNER = "3ca10935-8c3d-4479-9a0c-8bfe8050840c";

describe("Lovable migration rules", () => {
  it("does not write storage.buckets or put a trigger on storage.objects", () => {
    const root = new URL("../../..", import.meta.url);
    const asset = readFileSync(new URL("supabase/migrations/20261113120000_asset_store_extensions.sql", root), "utf8");
    const worker = readFileSync(new URL("supabase/migrations/20261113140000_worker_capability.sql", root), "utf8");
    for (const sql of [asset, worker]) {
      expect(sql).not.toMatch(/update\s+storage\.buckets/i);
      expect(sql).not.toMatch(/insert\s+into\s+storage\.buckets/i);
      expect(sql).not.toMatch(/trigger[\s\S]{0,120}storage\.objects/i);
      expect(sql).not.toMatch(/create\s+(or\s+replace\s+)?function[\s\S]{0,40}storage/i);
    }
    expect(asset).toContain("project_assets_locked_delete");
    expect(asset).toContain("create policy locked_objects_no_delete");
    expect(asset).toContain("as restrictive");
    expect(asset).toContain("notify pgrst, 'reload schema'");
    expect(worker).not.toMatch(/storage\./i);
    const columns = readFileSync(new URL("supabase/migrations/20261207140000_mcp_tool_columns.sql", root), "utf8");
    expect(columns).toContain("add column if not exists tags");
    expect(columns).toContain("add column if not exists origin");
    expect(columns).toContain("edit_sequences add column if not exists locked");
    expect(columns).toContain("add column if not exists time_remap_allowed");
    expect(columns).toContain("notify pgrst, 'reload schema'");
    expect(columns).not.toMatch(/delete\s+from/i);
    expect(columns).not.toMatch(/storage\.objects/i);
  });
});

describe("formats", () => {
  const shot = {
    format: "avt.shot_list",
    format_version: 1,
    project_id: PROJECT,
    slots: [{ slot: "c033", length_frames: 48, subject: "fendi_performance", wardrobe_swap: true, rules: ["NO_FEET", "MOUTH_AT_REST"], status: "review", approver: null }],
  };
  it("accepts a shot list and rejects a downscaled preview", () => {
    expect(parseShotList(shot).ok).toBe(true);
    expect(parseShotList({ ...shot, slots: [{ ...shot.slots[0], rules: ["x".repeat(80)] }] }).ok).toBe(true);
    expect(parseShotList({ ...shot, slots: [{ ...shot.slots[0], rules: ["x".repeat(81)] }] }).ok).toBe(false);
    expect(parseShotList({ ...shot, slots: [{ ...shot.slots[0], subject: "crowd" }] }).ok).toBe(false);
    const rules = parseProjectRules({
      format: "avt.project_rules",
      format_version: 1,
      project_id: PROJECT,
      face: "real_pixels_only",
      mouth: "no_alteration",
      likeness: "no_generated_likeness",
      preview: REVIEW_PREVIEW,
      locked_looks: ["ysl-black"],
      plates: [],
      allowed_black_windows: [],
    });
    expect(rules.ok).toBe(true);
    expect(parseProjectRules({ ...(rules.ok ? rules.value : {}), preview: { width: 720, height: 1280, sar: "1:1" } }).ok).toBe(false);
  });
  it("keeps beats strictly increasing", () => {
    const ok = parseBeatGrid({
      format: "avt.beat_grid",
      format_version: 1,
      song_asset_id: SONG,
      fps: 24,
      bpm: 120,
      beats: [{ frame: 0, downbeat: true }, { frame: 12, downbeat: false }],
      sections: [{ name: "verse", in_frame: 0, out_frame: 48 }],
    });
    expect(ok.ok).toBe(true);
    expect(parseBeatGrid({ ...(ok.ok ? ok.value : {}), beats: [{ frame: 4, downbeat: true }, { frame: 4, downbeat: false }] }).ok).toBe(false);
  });
  it("keeps the Meditate list and the optional slot fields", () => {
    const live = JSON.parse(readFileSync(new URL("../_shared/fixtures/meditate-shot-list-8a8e7170.json", import.meta.url), "utf8"));
    const parsed = parseShotList(live);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.slots).toHaveLength(80);
    expect(parsed.value.slots[0]).toMatchObject({ slot: "A1", length_frames: 38, subject: "fendi_performance", status: "open" });
    expect(parsed.value.slots.map((row) => row.slot)).toContain("Y2");
    expect(parsed.value.treatment_asset_id).toBeUndefined();
    expect(parsed.value.slots[0].in_frame).toBeUndefined();
    const built = "8a8e7170-33cf-463b-b62e-e66dfb01ffbd";
    const treatment = "f27f428f-a365-4abd-8f04-0310e18bbcd3";
    const next = parseShotList({
      ...shot,
      treatment_asset_id: treatment,
      slots: [{
        ...shot.slots[0],
        in_frame: 0,
        out_frame: 48,
        section: "Verse 1",
        story: "He sits",
        on_screen: "Eyes closed",
        camera: "6547",
        move: "slow push-in",
        source: "take 6547",
        made_by: "his real take",
        built_asset_id: built,
      }],
    });
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(next.value.treatment_asset_id).toBe(treatment);
    expect(next.value.slots[0]).toMatchObject({ in_frame: 0, out_frame: 48, section: "Verse 1", built_asset_id: built, move: "slow push-in" });
    expect(parseShotList({ ...shot, slots: [{ ...shot.slots[0], out_frame: 0, in_frame: 4 }] }).ok).toBe(false);
    expect(parseShotList({ ...shot, slots: [{ ...shot.slots[0], built_asset_id: "not-a-uuid" }] }).ok).toBe(false);
    expect(parseShotList({ ...shot, treatment_asset_id: "f27f428f" }).ok).toBe(false);
  });
});

describe("catalog rules", () => {
  it("covers 4 GB masters and refuses a publish without a pass", () => {
    expect(BUCKET_FILE_SIZE_LIMIT_BYTES).toBeGreaterThanOrEqual(Math.ceil(1.7 * 1024 * 1024 * 1024));
    expect(BUCKET_FILE_SIZE_LIMIT_BYTES).toBeGreaterThanOrEqual(245 * 1024 * 1024);
    const draft = {
      id: "v",
      status: "draft",
      is_current: false,
      author_id: "author",
      body_sha: "sha",
      evidence: { render_ids: ["cccccccc-cccc-4ccc-8ccc-cccccccccccc"], job_ids: [], asset_ids: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"] },
    };
    expect(planPublish(draft, [{ result: "fail" }])).toMatchObject({ ok: false, error: expect.stringMatching(/passing validation/) });
    expect(planPublish(draft, [{ result: "pass", effect_preset_id: null }])).toMatchObject({ ok: false, error: expect.stringMatching(/passing method audit/) });
    expect(planPublish(draft, [{ result: "pass" }], [{ id: "audit", result: "pass", auditor_id: "auditor", body_sha: "sha" }])).toMatchObject({ ok: false, error: expect.stringMatching(/Fendi's approval/) });
    expect(planPublish(
      draft,
      [{ result: "pass" }],
      [{ id: "audit", result: "pass", auditor_id: "auditor", body_sha: "sha" }],
      [{ approver_id: "fendi", body_sha: "sha", audit_id: "audit" }],
    ).ok).toBe(true);
    expect(planPublish(
      draft,
      [{ result: "pass" }],
      [{ id: "audit", result: "pass", auditor_id: "auditor", body_sha: "sha" }],
      [{ approver_id: "auditor", body_sha: "sha", audit_id: "audit" }],
    ).ok).toBe(true);
    expect(planPublish(
      draft,
      [{ result: "pass" }],
      [{ id: "audit", result: "pass", auditor_id: "auditor", body_sha: "sha" }],
      [{ approver_id: "author", body_sha: "sha", audit_id: "audit" }],
    )).toMatchObject({ ok: false, error: expect.stringMatching(/Fendi's approval/) });
    expect(planPublish(draft, [{ result: "pass" }], [{ id: "audit", result: "pass", auditor_id: "auditor", body_sha: "other" }])).toMatchObject({ ok: false, error: expect.stringMatching(/passing method audit/) });
    expect(planPublish(draft, [{ result: "pass" }], [{ id: "audit", result: "fail", auditor_id: "auditor", body_sha: "sha", created_at: "2" }, { id: "older", result: "pass", auditor_id: "auditor", body_sha: "sha", created_at: "1" }])).toMatchObject({ ok: false, error: expect.stringMatching(/passing method audit/) });
    expect(planPublish({ id: "v", status: "published", is_current: true, published_before_audit: true }, []).ok).toBe(true);
  });
  it("demotes without deleting and blocks a locked delete", () => {
    const next = planSupersede({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", version_number: 2, tags: ["approved"] }, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    expect(next.ok).toBe(true);
    if (next.ok) {
      expect(next.value.deleted).toBe(false);
      expect(next.value.previousTags).toContain("superseded");
      expect(next.value.version_number).toBe(3);
    }
    expect(deleteGuardStatus(["locked"])).toMatchObject({ deletable: false, deleted: false });
    expect(planAssetTag(["review"], "locked", "add").ok).toBe(true);
    expect(planAssetTag(["locked"], "nope", "add").ok).toBe(false);
  });
  it("compares worker tools and refuses a locked render", () => {
    expect(compareVersions("4.2.3", "4.2")).toBe(1);
    expect(checkCompatibility([{ name: "blender", constraint: ">=4.2" }, { name: "ffmpeg", constraint: ">=6" }], { blender: "4.2.3", ffmpeg: "6.1" }).ok).toBe(true);
    expect(checkCompatibility([{ name: "blender", constraint: ">=4.2" }], { ffmpeg: "6" }).missing.map((m) => m.name)).toEqual(["blender"]);
    expect(renderLockReason(true, [], false)).toMatch(/unlock: true/);
    expect(renderLockReason(true, ["c1"], true)).toBeNull();
    expect(remapReason([{ id: "c", speed: 1.25, timeRemapAllowed: false }])).toMatch(/speed must stay 1/);
    expect(remapReason([{ id: "c", speed: 1.25 }])).toBeNull();
  });
  it("plans a tus upload and a scratch check that deletes nothing", () => {
    const plan = tusUploadPlan({
      supabaseUrl: "https://qoyxgnkvjukovkrvdaiq.supabase.co/",
      bucket: "project-clips",
      path: `${OWNER}/take.mp4`,
      token: "tok",
      contentType: "video/mp4",
      uploadLength: 1700000000,
      upsert: false,
    });
    expect(plan.protocol).toBe("tus-1.0.0");
    // The signed route, with the token in x-signature. As a bearer on /upload/resumable storage refused it (9 Dec 2026).
    expect(plan.endpoint).toBe("https://qoyxgnkvjukovkrvdaiq.supabase.co/storage/v1/upload/resumable/sign");
    expect(plan.chunk_bytes).toBe(6 * 1024 * 1024);
    expect(plan.headers["x-signature"]).toBe("tok");
    expect("authorization" in plan.headers).toBe(false);
    expect(plan.upload_length).toBe(1700000000);
    expect("metadata" in plan.metadata).toBe(false);
    const hash = "a".repeat(64);
    const hashed = tusUploadPlan({
      supabaseUrl: "https://qoyxgnkvjukovkrvdaiq.supabase.co/",
      bucket: "project-clips",
      path: `${OWNER}/take.mp4`,
      token: "tok",
      contentType: "video/mp4",
      uploadLength: 1700000000,
      upsert: false,
      sha256: hash,
    });
    // The hash travels as the object's own metadata, so finalize can answer without reading 1.7 GB back.
    expect(JSON.parse(hashed.metadata.metadata)).toEqual({ sha256: hash });
    expect(scratchClearance(hash, hash)).toMatchObject({ match: true, clear_scratch: true, deleted: false });
    expect(scratchClearance(hash, "b".repeat(64))).toMatchObject({ match: false, clear_scratch: false, deleted: false });
    expect(scratchClearance(hash, null).reason).toMatch(/missing/);
    // The stored hash can be the uploader's own claim. The stored size is the server's, so it can refuse.
    expect(scratchClearance(hash, hash, { localBytes: 10, remoteBytes: 10 }).clear_scratch).toBe(true);
    expect(scratchClearance(hash, hash, { localBytes: 10, remoteBytes: 9 })).toMatchObject({ match: false, clear_scratch: false, reason: "stored size does not match local_bytes" });
    expect(scratchClearance(hash, hash, { localBytes: 10, remoteBytes: null }).clear_scratch).toBe(false);
    expect(scratchClearance(hash, hash, { localBytes: null, remoteBytes: 9 }).clear_scratch).toBe(true);
  });
  it("rejects a skill draft without instructions and an effect schema that is not an object", () => {
    const evidence = { render_ids: ["cccccccc-cccc-4ccc-8ccc-cccccccccccc"], asset_ids: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"] };
    expect(planSkillDraft({ slug: "transitions", name: "Transitions", instructions: "  ", supported_tools: ["ffmpeg"], evidence, method_settings: { tool: "ffmpeg" } }).ok).toBe(false);
    expect(planSkillDraft({ slug: "transitions", name: "Transitions", instructions: "Run ffmpeg.", supported_tools: ["ffmpeg"], dependencies: [{ name: "ffmpeg", constraint: ">=6" }] }).ok).toBe(false);
    expect(planSkillDraft({ slug: "transitions", name: "Transitions", instructions: "Run ffmpeg.", supported_tools: ["ffmpeg"], dependencies: [{ name: "ffmpeg", constraint: ">=6" }], evidence, method_settings: { tool: "ffmpeg" }, free_settings: ["scale"] }).ok).toBe(true);
    expect(planEffectDraft({ slug: "smoke", name: "Smoke", code_ref: "scripts/vfx/library.py:smoke_ember_burst", skill_version_id: SONG, params_schema: { type: "string" } }).ok).toBe(false);
  });
  it("plans board shots without deleting and keeps a lock", () => {
    expect(planShotListApply({ project_id: PROJECT, variation_name: " Official " }).ok).toBe(true);
    expect(planShotListApply({ project_id: PROJECT, variation_name: " " }).ok).toBe(false);
    const sentence = "Superseded by variation \"Official\" (x) via avt_shot_list_apply. Rows kept.";
    expect(appendSupersededNote("map v4", sentence)).toBe(`map v4\n${sentence}`);
    expect(appendSupersededNote(`map v4\n${sentence}`, sentence)).toBe(`map v4\n${sentence}`);
    const doc = parseShotList({
      format: "avt.shot_list",
      format_version: 1,
      project_id: PROJECT,
      slots: [{ slot: "A1", length_frames: 24, subject: "fendi_performance", wardrobe_swap: false, rules: [], status: "open", approver: null }],
    });
    if (!doc.ok) throw new Error(doc.error);
    const plan = planBoardShots(doc.value, 24, [
      { id: "s1", spec_key: "A1", shot_number: 4, locked: true },
      { id: "s2", spec_key: "KEEP", shot_number: 2, locked: false },
    ]);
    expect(plan.kept).toBe(1);
    expect(plan.writes).toHaveLength(1);
    expect(plan.writes[0]).toMatchObject({ action: "update", id: "s1", shot_number: 4 });
    expect(plan.writes[0].patch.locked).toBe(true);
    expect(plan.writes[0].patch.shot_number).toBeUndefined();
  });
  it("keeps a lock when the save omits it", () => {
    const prior = { id: "s", locked: true, clips: [{ id: "c", locked: true }] };
    const next = { id: "s", clips: [{ id: "c", sourceIn: 1 }] };
    expect(preserveLocks<{ id: string; locked?: boolean; clips: { id: string; locked?: boolean; sourceIn?: number }[] }>(prior, next, false).ok).toBe(true);
    const cleared = preserveLocks(prior, { id: "s", locked: false, clips: [{ id: "c", locked: false }] }, false);
    expect(cleared.ok).toBe(false);
    expect(planEditLock({ sequence_id: PROJECT, locked: false }).ok).toBe(false);
    expect(planEditLock({ sequence_id: PROJECT, locked: false, unlock: true }).ok).toBe(true);
  });
});

describe("each store tool is on the server", () => {
  const names = new Set(TOOLS.map((tool) => tool.name));
  it("registers every read and write tool", () => {
    for (const name of [...STORE_READ_TOOLS, ...STORE_WRITE_TOOLS]) expect(names.has(name)).toBe(true);
  });
  it("wires the handler and the upload modes", () => {
    const src = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
    expect(src).toContain("runStoreTool");
    expect(src).toContain("locked asset cannot be deleted");
    expect(src).toContain("tusUploadPlan");
    expect(src).toContain("scratchClearance");
    for (const tool of TOOLS.filter((tool) => tool.name.startsWith("avt_asset_") || tool.name.startsWith("avt_skill_") || tool.name.startsWith("avt_effect_") || tool.name.startsWith("avt_validation_") || tool.name.endsWith("_save") || tool.name === "avt_edit_lock")) {
      if (STORE_WRITE_TOOLS.includes(tool.name as (typeof STORE_WRITE_TOOLS)[number])) {
        expect(tool.description).toMatch(/\$0/);
      }
    }
  });
});

type Row = Record<string, unknown>;

class Memory {
  tables: Record<string, Row[]> = {
    project_assets: [],
    asset_licenses: [],
    production_skills: [],
    production_skill_versions: [],
    project_skill_pins: [],
    effect_presets: [],
    skill_validations: [],
    edit_sequences: [],
    edit_clips: [],
    edit_renders: [],
    video_projects: [],
    video_variations: [],
    shots: [],
  };
  uploads: string[] = [];
  objects = new Map<string, Uint8Array>();
  log: string[] = [];
  actor = "";
  insertError: string | null = null;
  uploadError: string | null = null;
  client() {
    const mem = this;
    return {
      from: (table: string) => new Query(mem, table),
      rpc: async (name: string, args: Record<string, unknown>) => {
        if (name === "record_mcp_write") return { data: "audit-1", error: null };
        if (name === "record_skill_method_audit") {
          const version = mem.tables.production_skill_versions.find((row) => row.id === args.p_version_id);
          const row = {
            id: crypto.randomUUID(),
            user_id: version?.user_id,
            skill_version_id: args.p_version_id,
            body_sha: version?.body_sha,
            result: args.p_result,
            matched: args.p_matched,
            differed: args.p_differed,
            missing: args.p_missing,
            summary: args.p_summary,
            auditor_id: mem.actor,
            created_at: new Date().toISOString(),
          };
          (mem.tables.skill_method_audits ??= []).push(row);
          if (version) version.status = args.p_result === "pass" ? "audited" : "draft";
          return { data: { ...row, status: version?.status ?? "draft" }, error: null };
        }
        if (name === "approve_skill_method") {
          const version = mem.tables.production_skill_versions.find((row) => row.id === args.p_version_id);
          const audits = (mem.tables.skill_method_audits ?? []).filter((row) => row.skill_version_id === args.p_version_id && row.body_sha === version?.body_sha && row.result === "pass");
          const latest = audits[audits.length - 1];
          const row = {
            id: crypto.randomUUID(),
            user_id: version?.user_id,
            skill_version_id: args.p_version_id,
            audit_id: latest?.id,
            body_sha: version?.body_sha,
            approver_id: mem.actor,
            display: "Approved",
            fendi_words: args.p_fendi_words,
            instructed_at: args.p_instructed_at,
          };
          (mem.tables.skill_method_approvals ??= []).push(row);
          if (version) version.status = "approved";
          return { data: { ...row, already: false, status: "approved" }, error: null };
        }
        if (name === "publish_skill_version" || name === "publish_effect_preset") {
          const id = args.p_version_id ?? args.p_preset_id;
          const version = mem.tables.production_skill_versions.find((row) => row.id === args.p_version_id);
          if (version) {
            for (const row of mem.tables.production_skill_versions) {
              if (row.skill_id === version.skill_id) row.is_current = false;
            }
            version.status = "published";
            version.is_current = true;
          }
          const preset = mem.tables.effect_presets.find((row) => row.id === args.p_preset_id);
          if (preset) preset.is_current = true;
          return { data: { id, is_current: true, already: false }, error: null };
        }
        return { data: null, error: { message: `unexpected rpc ${name}` } };
      },
      storage: {
        from: () => ({
          upload: async (path: string, bytes: Uint8Array, opts?: { upsert?: boolean }) => {
            if (mem.uploadError) {
              const message = mem.uploadError;
              mem.uploadError = null;
              return { error: { message } };
            }
            const body = bytes instanceof Uint8Array ? bytes : new Uint8Array();
            if (mem.objects.has(path) && opts?.upsert !== true) return { error: { message: "The resource already exists" } };
            mem.objects.set(path, body);
            mem.uploads.push(path);
            mem.log.push("upload");
            return { error: null };
          },
          download: async (path: string) => {
            const body = mem.objects.get(path);
            if (!body) return { data: null, error: { message: "Object not found" } };
            return { data: body, error: null };
          },
        }),
      },
    };
  }
}

class Query {
  filters: { col: string; value: unknown; op: string }[] = [];
  action: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  patch: Row | null = null;
  sort: { col: string; asc: boolean } | null = null;
  lim: number | null = null;
  constructor(private mem: Memory, private table: string) {}
  select() { return this; }
  eq(col: string, value: unknown) { this.filters.push({ col, value, op: "eq" }); return this; }
  contains(col: string, value: unknown) { this.filters.push({ col, value, op: "contains" }); return this; }
  order(col: string, opts: { ascending: boolean }) { this.sort = { col, asc: opts.ascending }; return this; }
  limit(n: number) { this.lim = n; return this; }
  insert(row: Row) { this.action = "insert"; this.patch = row; return this; }
  update(row: Row) { this.action = "update"; this.patch = row; return this; }
  upsert(row: Row) { this.action = "upsert"; this.patch = row; return this; }
  delete() { this.action = "delete"; return this; }
  maybeSingle() { return Promise.resolve({ data: this.exec()[0] ?? null, error: null }); }
  single() {
    if (this.action === "insert" && this.mem.insertError) {
      const message = this.mem.insertError;
      this.mem.insertError = null;
      return Promise.resolve({ data: null, error: { message } });
    }
    const row = this.exec()[0];
    return Promise.resolve(row ? { data: row, error: null } : { data: null, error: { message: "no row" } });
  }
  then(resolve: (v: { data: Row[] | null; error: null }) => unknown, reject?: (e: unknown) => unknown) {
    return Promise.resolve({ data: this.exec(), error: null as null }).then(resolve, reject);
  }
  private match(row: Row) {
    return this.filters.every((filter) => {
      if (filter.op === "eq") return row[filter.col] === filter.value;
      if (Array.isArray(filter.value)) return filter.value.every((item) => Array.isArray(row[filter.col]) && (row[filter.col] as unknown[]).includes(item));
      if (filter.value && typeof filter.value === "object") {
        const meta = row[filter.col] as Record<string, unknown> | null;
        return !!meta && Object.entries(filter.value as Record<string, unknown>).every(([key, value]) => meta[key] === value);
      }
      return false;
    });
  }
  private exec(): Row[] {
    const table = this.mem.tables[this.table] ?? (this.mem.tables[this.table] = []);
    if (this.action === "delete") {
      const removed: Row[] = [];
      const keep: Row[] = [];
      for (const row of table) {
        if (this.match(row)) removed.push(row);
        else keep.push(row);
      }
      this.mem.tables[this.table] = keep;
      this.mem.log.push("delete");
      return removed;
    }
    if (this.action === "insert" && this.patch) {
      const row = { id: crypto.randomUUID(), tags: [], version_number: 1, ...this.patch };
      table.push(row);
      this.mem.log.push("insert");
      return [row];
    }
    if (this.action === "upsert" && this.patch) {
      const found = table.find((row) => row.project_id === this.patch?.project_id && row.skill_id === this.patch?.skill_id);
      if (found) Object.assign(found, this.patch);
      else table.push({ ...this.patch });
      return [this.patch];
    }
    let rows = table.filter((row) => this.match(row));
    if (this.action === "update" && this.patch) {
      for (const row of rows) Object.assign(row, this.patch);
      return rows;
    }
    if (this.sort) {
      const { col, asc } = this.sort;
      rows = [...rows].sort((a, b) => (a[col] === b[col] ? 0 : (a[col] as number) > (b[col] as number) ? 1 : -1) * (asc ? 1 : -1));
    }
    if (this.lim !== null) rows = rows.slice(0, this.lim);
    return rows;
  }
}

describe("store handlers", () => {
  const skillVersion = "11111111-1111-4111-8111-111111111111";
  function seed() {
    const mem = new Memory();
    mem.tables.project_assets.push({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      user_id: OWNER,
      project_id: PROJECT,
      shot_id: null,
      version_number: 1,
      tags: ["approved"],
      origin: "generated",
      license_id: null,
      file_url: `${OWNER}/clip.mp4`,
      metadata_json: { bucket: "project-clips" },
    });
    mem.tables.production_skill_versions.push({
      id: skillVersion,
      skill_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      user_id: OWNER,
      version_number: 1,
      status: "draft",
      is_current: false,
      instructions: "qc",
    });
    mem.tables.production_skills.push({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", user_id: OWNER, slug: "qc", name: "QC" });
    mem.tables.edit_sequences.push({ id: PROJECT, user_id: OWNER, locked: false });
    mem.tables.edit_clips.push({ id: SONG, sequence_id: PROJECT, user_id: OWNER, locked: false });
    mem.tables.edit_renders.push({ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", user_id: OWNER, skill_version_id: skillVersion, effect_preset_id: null });
    return mem;
  }
  const AUTHOR = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const AUDITOR = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const APPROVER = "ffffffff-ffff-4fff-8fff-ffffffffffff";
  const run = (mem: Memory, name: string, args: Record<string, unknown>, credential = AUTHOR) => {
    mem.actor = credential;
    return runStoreTool(mem.client(), OWNER, credential, name, args);
  };

  it("tags, lists, describes, and reports the delete guard", async () => {
    const mem = seed();
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const tagged = await run(mem, "avt_asset_tag", { asset_id: id, tag: "locked", op: "add" }) as { tags: string[]; audit_id: string };
    expect(tagged.tags).toContain("locked");
    expect(tagged.audit_id).toBe("audit-1");
    const guard = await run(mem, "avt_asset_delete_guard", { asset_id: id }) as { deletable: boolean; deleted: boolean };
    expect(guard).toMatchObject({ deletable: false, deleted: false });
    const path = `${OWNER}/clip.mp4`;
    const blocked = await lockedPathBlock(
      { db: mem.client(), userId: OWNER, credentialId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" },
      "project-clips",
      path,
    );
    expect(blocked).toBe("locked asset cannot be deleted");
    const listed = await run(mem, "avt_asset_list", { project_id: PROJECT, tag: "locked" }) as { assets: { id: string }[] };
    expect(listed.assets.map((row) => row.id)).toEqual([id]);
    await run(mem, "avt_asset_tag", { asset_id: id, tag: "locked", op: "remove" });
    expect(await lockedPathBlock(
      { db: mem.client(), userId: OWNER, credentialId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" },
      "project-clips",
      path,
    )).toBeNull();
    const described = await run(mem, "avt_asset_describe", { asset_id: id, fps: 24, sar: "1:1", sha256: "ab".repeat(32), size_bytes: 10 }) as { fps: number };
    expect(described.fps).toBe(24);
  });

  it("supersedes without deleting and requires a license for stock", async () => {
    const mem = seed();
    const successor = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    mem.tables.project_assets.push({ id: successor, user_id: OWNER, project_id: PROJECT, version_number: 1, tags: [], origin: "generated", file_url: `${OWNER}/next.mp4`, metadata_json: {} });
    const result = await run(mem, "avt_asset_supersede", { asset_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", successor_id: successor }) as { deleted: boolean; version_number: number };
    expect(result.deleted).toBe(false);
    expect(result.version_number).toBe(2);
    expect(mem.tables.project_assets).toHaveLength(2);
    const licensed = await run(mem, "avt_asset_attach_license", {
      asset_id: successor,
      origin: "stock",
      license: { name: "plate pack", source: "bought", license_type: "purchased", terms: "project" },
    }) as { license_id: string };
    expect(licensed.license_id).toMatch(/-/);
    const got = await run(mem, "avt_asset_get_license", { asset_id: successor }) as { license: { name: string } };
    expect(got.license.name).toBe("plate pack");
    await expect(run(mem, "avt_asset_attach_license", { asset_id: successor, origin: "element", license_id: null })).rejects.toThrow(/license/);
  });

  it("drafts a skill and publishes only after validation, an independent audit, and approval", async () => {
    const mem = seed();
    const render = mem.tables.edit_renders[0];
    render.settings = { tool: "ffmpeg", scale: "1.2" };
    render.log_text = "ran ffmpeg";
    const evidence = { render_ids: ["cccccccc-cccc-4ccc-8ccc-cccccccccccc"], asset_ids: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"] };
    const drafted = await run(mem, "avt_skill_draft", {
      slug: "transitions",
      name: "Transitions",
      instructions: "Deterministic frames.",
      supported_tools: ["ffmpeg"],
      dependencies: [{ name: "ffmpeg", constraint: ">=6" }],
      changelog: "first",
      evidence,
      method_settings: { tool: "ffmpeg" },
      free_settings: ["scale"],
    }) as { id: string; status: string; is_current: boolean; author_id: string };
    expect(drafted.status).toBe("draft");
    expect(drafted.is_current).toBe(false);
    expect(drafted.author_id).toBe(AUTHOR);
    await expect(run(mem, "avt_skill_audit_record", {
      version_id: drafted.id,
      result: "pass",
      summary: "The steps match the recorded job.",
      matched: [{ item: "tool" }],
    })).rejects.toThrow(/cannot audit it/);
    expect(mem.tables.skill_method_audits ?? []).toHaveLength(0);
    await expect(run(mem, "avt_skill_publish", { version_id: drafted.id })).rejects.toThrow(/passing validation/);
    const recorded = await run(mem, "avt_validation_record", {
      skill_version_id: drafted.id,
      worker_label: "box",
      os_name: "linux",
      tool_versions: { ffmpeg: "6.1" },
      input_asset_ids: [],
      result: "pass",
    }) as { id: string };
    await expect(run(mem, "avt_skill_publish", { version_id: drafted.id })).rejects.toThrow(/passing method audit/);
    const side = await run(mem, "avt_skill_audit_read", { version_id: drafted.id }) as {
      computed_diff: { matched: { item: string }[]; differed: unknown[] };
      creative_not_compared: { key: string }[];
      recorded: { settings: { tool: string } }[];
      draft: { instructions: string };
    };
    expect(side.draft.instructions).toMatch(/Deterministic/);
    expect(side.recorded[0].settings.tool).toBe("ffmpeg");
    expect(side.computed_diff.matched.map((row) => row.item)).toContain("tool");
    expect(side.computed_diff.differed).toHaveLength(0);
    expect(side.creative_not_compared.map((row) => row.key)).toContain("scale");
    await run(mem, "avt_skill_audit_record", {
      version_id: drafted.id,
      result: "pass",
      summary: "The steps match the recorded ffmpeg job. Scale was not part of the method.",
      matched: [{ item: "tool", detail: "ffmpeg on the job and in the draft" }],
    }, AUDITOR);
    await expect(run(mem, "avt_skill_publish", { version_id: drafted.id })).rejects.toThrow(/Fendi's approval/);
    mem.tables.skill_approvers = [
      { owner_user_id: OWNER, credential_id: AUTHOR },
      { owner_user_id: OWNER, credential_id: AUDITOR },
      { owner_user_id: OWNER, credential_id: APPROVER },
    ];
    await expect(run(mem, "avt_skill_approve", {
      version_id: drafted.id,
      fendi_words: "Publish it.",
      instructed_at: "2026-12-10T12:00:00Z",
    }, AUTHOR)).rejects.toThrow(/logged this draft cannot approve/);
    await expect(run(mem, "avt_skill_approve", { version_id: drafted.id }, APPROVER)).rejects.toThrow(/exact words/);
    const approvedByAuditor = await run(mem, "avt_skill_approve", {
      version_id: drafted.id,
      fendi_words: "Publish it.",
      instructed_at: "2026-12-10T12:00:00Z",
    }, AUDITOR) as { status: string; already?: boolean };
    expect(approvedByAuditor.status).toBe("approved");
    const already = await run(mem, "avt_skill_approve", {
      version_id: drafted.id,
      fendi_words: "Publish it again.",
      instructed_at: "2026-12-10T13:00:00Z",
    }, APPROVER) as { already: boolean };
    expect(already.already).toBe(true);
    const listed = await run(mem, "avt_validation_list", { skill_version_id: drafted.id }) as { validations: { id: string }[] };
    expect(listed.validations.map((row) => row.id)).toContain(recorded.id);
    const one = await run(mem, "avt_validation_get", { id: recorded.id }) as { validation: { result: string } };
    expect(one.validation.result).toBe("pass");
    const published = await run(mem, "avt_skill_publish", { version_id: drafted.id }) as { is_current: boolean };
    expect(published.is_current).toBe(true);
    const skills = await run(mem, "avt_skill_list", { slug: "transitions" }) as { skills: unknown[] };
    expect(skills.skills).toHaveLength(1);
    const got = await run(mem, "avt_skill_get", { version_id: drafted.id }) as { version: { instructions: string } };
    expect(got.version.instructions).toMatch(/Deterministic/);
    const pinned = await run(mem, "avt_skill_pin", { project_id: PROJECT, skill_version_id: drafted.id }) as { skill_version_id: string };
    const pin = await run(mem, "avt_skill_pin_get", { project_id: PROJECT }) as { pins: { skill_version_id: string }[] };
    expect(pin.pins.map((row) => row.skill_version_id)).toContain(pinned.skill_version_id);
    const job = await run(mem, "avt_skill_pin_get", { job_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }) as { skill_version_id: string };
    expect(job.skill_version_id).toBe(skillVersion);
  });

  it("refuses a passing audit when the recorded job settings differ from the draft", async () => {
    const mem = seed();
    mem.tables.edit_renders[0].settings = { tool: "ffmpeg" };
    const drafted = await run(mem, "avt_skill_draft", {
      slug: "transitions",
      name: "Transitions",
      instructions: "Deterministic frames.",
      supported_tools: ["blender"],
      evidence: { render_ids: ["cccccccc-cccc-4ccc-8ccc-cccccccccccc"], asset_ids: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"] },
      method_settings: { tool: "blender" },
    }) as { id: string };
    await expect(run(mem, "avt_skill_audit_record", {
      version_id: drafted.id,
      result: "pass",
      summary: "I think this is the same method anyway.",
      matched: [{ item: "tool", detail: "close enough" }],
    }, AUDITOR)).rejects.toThrow(/recorded job settings differ/);
    expect(mem.tables.skill_method_audits ?? []).toHaveLength(0);
  });

  it("drafts an effect with its schema and publishes only after a pass", async () => {
    const mem = seed();
    const drafted = await run(mem, "avt_effect_draft", {
      slug: "smoke_ember_burst",
      name: "Smoke",
      code_ref: "scripts/vfx/library.py:smoke_ember_burst",
      skill_version_id: skillVersion,
      params_schema: { type: "object", properties: { frames: { type: "integer" } } },
      params_defaults: { frames: 8 },
    }) as { id: string; is_current: boolean };
    expect(drafted.is_current).toBe(false);
    const got = await run(mem, "avt_effect_get", { id: drafted.id }) as { effect: { params_defaults: { frames: number }; code_ref: string } };
    expect(got.effect.params_defaults.frames).toBe(8);
    expect(got.effect.code_ref).toContain("smoke_ember_burst");
    const list = await run(mem, "avt_effect_list", { slug: "smoke_ember_burst" }) as { effects: unknown[] };
    expect(list.effects).toHaveLength(1);
    await expect(run(mem, "avt_effect_publish", { id: drafted.id })).rejects.toThrow(/passing validation/);
    await run(mem, "avt_validation_record", { skill_version_id: skillVersion, effect_preset_id: drafted.id, worker_label: "box", os_name: "linux", result: "pass" });
    const published = await run(mem, "avt_effect_publish", { id: drafted.id }) as { is_current: boolean };
    expect(published.is_current).toBe(true);
  });

  it("saves and reads shot list, beat grid, and rules", async () => {
    const mem = seed();
    const saved = await run(mem, "avt_shot_list_save", {
      project_id: PROJECT,
      document: { format: "avt.shot_list", format_version: 1, slots: [{ slot: "c001", length_frames: 24, subject: "no_fendi", wardrobe_swap: false, rules: [], status: "open", approver: null }] },
    }) as { asset_id: string; version_number: number };
    expect(saved.version_number).toBe(1);
    expect(mem.uploads[0]).toContain("avt.shot_list");
    expect(mem.log.indexOf("upload")).toBeGreaterThan(mem.log.indexOf("insert"));
    const again = await run(mem, "avt_shot_list_save", {
      project_id: PROJECT,
      document: { format: "avt.shot_list", format_version: 1, slots: [{ slot: "c001", length_frames: 12, subject: "ai_broll", wardrobe_swap: false, rules: ["MOUTH_AT_REST"], status: "open", approver: null }] },
    }) as { version_number: number };
    expect(again.version_number).toBe(2);
    const current = await run(mem, "avt_shot_list_get", { project_id: PROJECT }) as { asset: { version_number: number; tags: string[] } };
    expect(current.asset.version_number).toBe(2);
    const old = mem.tables.project_assets.find((row) => row.version_number === 1 && (row.metadata_json as { format?: string }).format === "avt.shot_list");
    expect(old?.tags).toContain("superseded");
    await run(mem, "avt_beat_grid_save", {
      project_id: PROJECT,
      document: { format: "avt.beat_grid", format_version: 1, song_asset_id: SONG, fps: 24, bpm: 100, beats: [{ frame: 0, downbeat: true }], sections: [] },
    });
    const grid = await run(mem, "avt_beat_grid_get", { project_id: PROJECT }) as { document: { bpm: number } };
    expect(grid.document.bpm).toBe(100);
    await run(mem, "avt_project_rules_save", {
      project_id: PROJECT,
      document: {
        format: "avt.project_rules",
        format_version: 1,
        face: "real_pixels_only",
        mouth: "no_alteration",
        likeness: "no_generated_likeness",
        preview: { width: 1080, height: 1920, sar: "1:1" },
        locked_looks: [],
        plates: [],
        allowed_black_windows: [{ in_frame: 0, out_frame: 2 }],
      },
    });
    const rules = await run(mem, "avt_project_rules_get", { project_id: PROJECT }) as { document: { preview: { width: number } } };
    expect(rules.document.preview.width).toBe(1080);
    // standing rules: stored and read back whole; a save that leaves them out is refused; [] clears them on purpose
    const lipRule = {
      id: "lip-sync",
      title: "Lip sync: the rule names the tool that failed",
      rule: "The lip-sync tool that failed stays out.",
      out: ["lipsync-shot (fal-ai/sync-lipsync/v2)"],
      in_use: ["Scenario lip sync", "Face put-back on a generated performance shot"],
      his_words: "My lip rule should be specifically to lip sync tool that doesn't work not a vague rule.",
      said_on: "2026-12-10",
      page: "docs/rules/LIP_SYNC.md",
    };
    const scoped = {
      format: "avt.project_rules",
      format_version: 1,
      face: "real_pixels_only",
      mouth: "failed_lip_sync_tool_out",
      likeness: "his_sources_judged_by_him",
      preview: { width: 1080, height: 1920, sar: "1:1" },
      locked_looks: [],
      plates: [],
      allowed_black_windows: [],
    };
    await run(mem, "avt_project_rules_save", { project_id: PROJECT, document: { ...scoped, standing_rules: [lipRule] } });
    const withRule = await run(mem, "avt_project_rules_get", { project_id: PROJECT }) as { document: { mouth: string; likeness: string; standing_rules: unknown[] } };
    expect(withRule.document.mouth).toBe("failed_lip_sync_tool_out");
    expect(withRule.document.likeness).toBe("his_sources_judged_by_him");
    expect(withRule.document.standing_rules).toEqual([lipRule]);
    await expect(run(mem, "avt_project_rules_save", { project_id: PROJECT, document: scoped })).rejects.toThrow(/holds 1 standing rule \(lip-sync\).*leaves standing_rules out/);
    const stillThere = await run(mem, "avt_project_rules_get", { project_id: PROJECT }) as { document: { standing_rules: unknown[] } };
    expect(stillThere.document.standing_rules).toEqual([lipRule]);
    await expect(run(mem, "avt_project_rules_save", { project_id: PROJECT, document: { ...scoped, standing_rules: [{ ...lipRule, his_words: "" }] } })).rejects.toThrow(/needs his words/);
    await run(mem, "avt_project_rules_save", { project_id: PROJECT, document: { ...scoped, standing_rules: [] } });
    const cleared = await run(mem, "avt_project_rules_get", { project_id: PROJECT }) as { document: { standing_rules: unknown[] } };
    expect(cleared.document.standing_rules).toEqual([]);
    await run(mem, "avt_project_rules_save", { project_id: PROJECT, document: scoped });
    await expect(run(mem, "avt_project_rules_save", { project_id: PROJECT, document: { format: "avt.project_rules", format_version: 1, face: "generated", mouth: "no_alteration", likeness: "no_generated_likeness", preview: REVIEW_PREVIEW, locked_looks: [], plates: [], allowed_black_windows: [] } })).rejects.toThrow(/real_pixels_only/);
    const grade = { contrast: 1, saturation: 1, grain: 0, vignette: 0, lift: 0, gamma: 1, gain: 1 };
    const style = {
      format: "avt.style_profile",
      format_version: 1,
      cost_usd: 0,
      summary: "Two hard cuts, a flat grade, and no paid call.",
      source: { label: "fixture", duration_seconds: 2, width: 320, height: 240, fps: 24 },
      shots: [{ index: 0, start: 0, end: 2, transition_out: "hard_cut", speed: 1, motion: { zoom: 0, shake: 0, intensity: 0 }, grade, fx: [] }],
      shot_length: { count: 1, mean: 2, median: 2, p10: 2, p90: 2 },
      cut_timing: { on_beat_ratio: 0, median_offset_seconds: 0, prefer: "free" },
      transitions: { hard_cut: 1, crossfade: 0, flash: 0, whip: 0 },
      speed: { slow_motion_ratio: 0, fast_ratio: 0 },
      camera: { zoom: 0, shake: 0, intensity: 0 },
      grade,
      frame: { aspect: "4:3", letterbox: false, bar_top: 0, bar_bottom: 0, bar_left: 0, bar_right: 0 },
      overlays: { text_presence: 0 },
      fx: { strobe: false, rgb_split: false, glitch: false },
      vision: { enabled: false, labels: [], status: "off" },
      fidelity: { matched: [...STYLE_MATCHED], approximated: [...STYLE_APPROXIMATED] },
      detectors: { scenes: "chroma-distance", audio: "none", vision: "off", sample_fps: 24 },
    };
    const savedStyle = await run(mem, "avt_style_profile_save", { project_id: PROJECT, document: style }) as { version_number: number; format: string };
    expect(savedStyle.format).toBe("avt.style_profile");
    expect(savedStyle.version_number).toBe(1);
    const currentStyle = await run(mem, "avt_style_profile_get", { project_id: PROJECT }) as { document: { summary: string } };
    expect(currentStyle.document.summary).toContain("flat grade");
    await expect(run(mem, "avt_style_profile_save", { project_id: PROJECT, document: { ...style, cost_usd: 3 } })).rejects.toThrow(/cost_usd/);
    const flash = effectsFromSignals([{ start: 0.4, end: 0.5, signals: { luma_spike: 0.9 } }]);
    const learned = { ...style, effects: flash };
    const savedLib = await run(mem, "avt_style_library_save", { project_id: PROJECT, profile: learned }) as { effects: number; resolution: { counts: { generative: number } } };
    expect(savedLib.effects).toBe(1);
    expect(savedLib.resolution.counts.generative).toBe(0);
    const second = await run(mem, "avt_style_library_save", { project_id: PROJECT, profile: learned }) as { merged: number };
    expect(second.merged).toBe(1);
    const found = await run(mem, "avt_style_library_search", { project_id: PROJECT, query: "the screen flashes white" }) as { effects: { taxonomy_id: string }[] };
    expect(found.effects[0].taxonomy_id).toBe("flash");
    const timed = await run(mem, "avt_style_library_search", { project_id: PROJECT, query: "the thing at 0.4" }) as { effects: { taxonomy_id: string }[] };
    expect(timed.effects[0].taxonomy_id).toBe("flash");
    const applied = await run(mem, "avt_style_library_apply", {
      project_id: PROJECT,
      profile: learned,
      effects: flash,
      beats: [0, 1, 2],
      clips: [{ id: "take", duration: 2, subject: "fendi_performance" }],
    }) as { reanalyzed: boolean; cost_usd: number; tier3_routes: unknown[]; edl: { clips: { speed: number }[] } };
    expect(applied.reanalyzed).toBe(false);
    expect(applied.cost_usd).toBe(0);
    expect(applied.tier3_routes).toEqual([]);
    expect(applied.edl.clips.every((clip) => clip.speed === 1)).toBe(true);
  });

  it("does not overwrite a format file, and rolls the row back when the upload fails", async () => {
    const document = { format: "avt.shot_list", format_version: 1, slots: [{ slot: "c001", length_frames: 24, subject: "no_fendi", wardrobe_swap: false, rules: [], status: "open", approver: null }] };
    const mem = seed();
    const saved = await run(mem, "avt_shot_list_save", { project_id: PROJECT, document }) as { uploaded: boolean };
    expect(saved.uploaded).toBe(true);
    const path = mem.uploads[0];
    const bytes = mem.objects.get(path);
    mem.tables.project_assets = mem.tables.project_assets.filter((row) => (row.metadata_json as { format?: string } | undefined)?.format !== "avt.shot_list");
    const adopted = await run(mem, "avt_shot_list_save", { project_id: PROJECT, document }) as { uploaded: boolean; version_number: number };
    expect(adopted.uploaded).toBe(false);
    expect(adopted.version_number).toBe(1);
    expect(mem.uploads).toEqual([path]);
    expect(mem.objects.get(path)).toBe(bytes);

    const occupied = `${OWNER}/${PROJECT}/formats/avt.shot_list/v1.json`;
    const other = new TextEncoder().encode("{\"not\":\"this document\"}");
    const mem2 = seed();
    mem2.objects.set(occupied, other);
    const moved = await run(mem2, "avt_shot_list_save", { project_id: PROJECT, document }) as { version_number: number; uploaded: boolean };
    expect(moved.version_number).toBe(2);
    expect(moved.uploaded).toBe(true);
    expect(mem2.objects.get(occupied)).toBe(other);

    const mem3 = seed();
    mem3.insertError = "Could not find the 'origin' column of 'project_assets' in the schema cache";
    await expect(run(mem3, "avt_shot_list_save", { project_id: PROJECT, document })).rejects.toThrow(/origin/);
    expect(mem3.uploads).toEqual([]);
    expect(mem3.objects.size).toBe(0);

    const mem4 = seed();
    mem4.uploadError = "storage unavailable";
    await expect(run(mem4, "avt_shot_list_save", { project_id: PROJECT, document })).rejects.toThrow(/storage unavailable/);
    expect(mem4.objects.size).toBe(0);
    expect(mem4.tables.project_assets.filter((row) => (row.metadata_json as { format?: string } | undefined)?.format === "avt.shot_list")).toHaveLength(0);
    expect(mem4.log).toContain("delete");
  });

  it("reads a treatment id stored beside an older shot list", async () => {
    const mem = seed();
    mem.tables.project_assets.push({
      id: "8a8e7170-33cf-463b-b62e-e66dfb01ffbd",
      user_id: OWNER,
      project_id: PROJECT,
      version_number: 2,
      tags: [],
      file_url: `${OWNER}/list.json`,
      metadata_json: {
        format: "avt.shot_list",
        treatment_asset_id: "f27f428f-a365-4abd-8f04-0310e18bbcd3",
        document: {
          format: "avt.shot_list",
          format_version: 1,
          project_id: PROJECT,
          slots: [{ slot: "A1", length_frames: 38, subject: "fendi_performance", wardrobe_swap: false, rules: ["song 0-1.583"], status: "open", approver: null }],
        },
      },
    });
    const got = await run(mem, "avt_shot_list_get", { project_id: PROJECT }) as { document: { treatment_asset_id?: string; slots: unknown[] } };
    expect(got.document.treatment_asset_id).toBe("f27f428f-a365-4abd-8f04-0310e18bbcd3");
    expect(got.document.slots).toHaveLength(1);
  });

  it("applies a shot list onto a named variation and archives the previous one", async () => {
    const mem = seed();
    const previous = "b8a2b84e-1111-4111-8111-111111111111";
    mem.tables.video_projects.push({ id: PROJECT, user_id: OWNER, active_variation_id: previous });
    mem.tables.video_variations.push({ id: previous, user_id: OWNER, project_id: PROJECT, name: "Old board", notes: "map v4", archived: false, created_at: "2026-12-01" });
    mem.tables.shots.push({ id: "11111111-2222-4333-8444-555555555555", user_id: OWNER, project_id: PROJECT, variation_id: previous, spec_key: "c001", shot_number: 1, locked: false });
    const treatment = "f27f428f-a365-4abd-8f04-0310e18bbcd3";
    const document = {
      format: "avt.shot_list",
      format_version: 1,
      treatment_asset_id: treatment,
      slots: [
        { slot: "A1", length_frames: 38, subject: "fendi_performance", wardrobe_swap: false, rules: ["song 0-1.583"], status: "locked", approver: "Fendi", in_frame: 0, out_frame: 38, section: "Cold open", story: "Meditating", on_screen: "He sits", camera: "6547", move: "slow push-in", source: "take 6547", made_by: "his real take" },
        { slot: "B2", length_frames: 26, subject: "no_fendi", wardrobe_swap: false, rules: [], status: "open", approver: null, section: "Intro" },
      ],
    };
    const applied = await run(mem, "avt_shot_list_apply", { project_id: PROJECT, variation_name: "Official", document }) as {
      created_variation: boolean;
      inserted: number;
      deleted: boolean;
      cost_usd: number;
      audit_id: string;
      superseded: { archived: boolean; notes: string } | null;
      shots: { spec_key: string }[];
    };
    expect(applied.created_variation).toBe(true);
    expect(applied.inserted).toBe(2);
    expect(applied.deleted).toBe(false);
    expect(applied.cost_usd).toBe(0);
    expect(applied.audit_id).toBe("audit-1");
    expect(applied.shots.map((row) => row.spec_key)).toEqual(["A1", "B2"]);
    expect(applied.superseded?.archived).toBe(true);
    expect(applied.superseded?.notes).toContain("map v4");
    expect(applied.superseded?.notes).toContain("Superseded by variation \"Official\"");
    expect(mem.tables.shots.filter((row) => row.variation_id === previous)).toHaveLength(1);
    expect(mem.tables.video_variations).toHaveLength(2);
    const target = mem.tables.video_variations.find((row) => row.name === "Official");
    expect(mem.tables.video_projects[0].active_variation_id).toBe(target?.id);
    const a1 = mem.tables.shots.find((row) => row.spec_key === "A1");
    expect(a1?.locked).toBe(true);
    expect(a1?.timestamp_end).toBe(1.58);
    expect((a1?.spec_json as { provenance: { treatment: string } }).provenance.treatment).toBe(treatment);
    const extra = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    mem.tables.shots.push({ id: extra, user_id: OWNER, project_id: PROJECT, variation_id: target?.id, spec_key: "EXTRA", shot_number: 9, locked: true });
    const again = await run(mem, "avt_shot_list_apply", {
      project_id: PROJECT,
      variation_name: "Official",
      document: { ...document, slots: document.slots.map((slot) => slot.slot === "A1" ? { ...slot, status: "open" } : slot) },
      make_active: false,
    }) as { inserted: number; updated: number; created_variation: boolean; kept: number; deleted: boolean };
    expect(again.created_variation).toBe(false);
    expect(again.updated).toBe(2);
    expect(again.inserted).toBe(0);
    expect(again.kept).toBe(1);
    expect(again.deleted).toBe(false);
    expect(mem.tables.shots.find((row) => row.id === a1?.id)?.locked).toBe(true);
    expect(mem.tables.shots.find((row) => row.id === extra)?.spec_key).toBe("EXTRA");
    expect(mem.tables.video_variations.find((row) => row.id === previous)?.notes).toBe(applied.superseded?.notes);
  });

  it("applies the stored shot list when no document is passed", async () => {
    const mem = seed();
    mem.tables.video_projects.push({ id: PROJECT, user_id: OWNER, active_variation_id: null });
    mem.tables.project_assets.push({
      id: "8a8e7170-33cf-463b-b62e-e66dfb01ffbd",
      user_id: OWNER,
      project_id: PROJECT,
      version_number: 2,
      tags: [],
      metadata_json: {
        format: "avt.shot_list",
        treatment_asset_id: "f27f428f-a365-4abd-8f04-0310e18bbcd3",
        document: {
          format: "avt.shot_list",
          format_version: 1,
          project_id: PROJECT,
          slots: [{ slot: "A1", length_frames: 24, subject: "no_fendi", wardrobe_swap: false, rules: [], status: "open", approver: null }],
        },
      },
    });
    const applied = await run(mem, "avt_shot_list_apply", { project_id: PROJECT, variation_name: "Official" }) as { inserted: number; cost_usd: number; deleted: boolean };
    expect(applied.inserted).toBe(1);
    expect(applied.deleted).toBe(false);
    expect(applied.cost_usd).toBe(0);
    const shot = mem.tables.shots.find((row) => row.spec_key === "A1");
    expect((shot?.spec_json as { provenance: { treatment: string } }).provenance.treatment).toBe("f27f428f-a365-4abd-8f04-0310e18bbcd3");
    expect(mem.tables.video_variations).toHaveLength(1);
    expect(mem.objects.size).toBe(0);
  });

  it("locks a sequence and refuses to clear it without unlock", async () => {
    const mem = seed();
    const read = await run(mem, "avt_edit_lock", { sequence_id: PROJECT }) as { locked: boolean };
    expect(read.locked).toBe(false);
    await run(mem, "avt_edit_lock", { sequence_id: PROJECT, locked: true, clips: [{ id: SONG, locked: true }] });
    await expect(run(mem, "avt_edit_lock", { sequence_id: PROJECT, locked: false })).rejects.toThrow(/unlock: true/);
    const cleared = await run(mem, "avt_edit_lock", { sequence_id: PROJECT, locked: false, unlock: true }) as { locked: boolean; audit_id: string };
    expect(cleared.locked).toBe(false);
    expect(cleared.audit_id).toBe("audit-1");
  });
});

describe("beat grid script", () => {
  it("reads a synthetic click wav and prints an avt.beat_grid", () => {
    const dir = mkdtempSync(join(tmpdir(), "beats-"));
    const wav = join(dir, "clicks.wav");
    execFileSync("python3", ["-c", `import sys; sys.path.insert(0, "scripts/asset-store"); from beat_grid import write_click_wav; write_click_wav(${JSON.stringify(wav)})`], { cwd: new URL("../../..", import.meta.url).pathname });
    const out = execFileSync("python3", ["scripts/asset-store/beat_grid.py", "--wav", wav, "--fps", "24", "--song-asset-id", SONG], { cwd: new URL("../../..", import.meta.url).pathname, encoding: "utf8" });
    const doc = JSON.parse(out);
    expect(doc.format).toBe("avt.beat_grid");
    expect(doc.beats.length).toBeGreaterThan(2);
    expect(doc.beats.some((beat: { downbeat: boolean }) => beat.downbeat)).toBe(true);
    expect(doc.bpm).toBeGreaterThan(100);
    expect(doc.bpm).toBeLessThan(140);
  });
});
