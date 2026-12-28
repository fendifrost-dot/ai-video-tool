// Plans for vfx, beat_cut, lens_look, qc, and cinetic jobs.
// Creative numbers are whatever the shot set. Nothing here fills in a look.
// Cuts and the song audio are not moved. Film grain is one last pass.
// A red or blood look is refused on the performer.
// QC keeps framing drift and a soft close-up as notes, not failures.

export const NATIVE_KINDS = ["vfx", "beat_cut", "lens_look", "qc", "cinetic"] as const;
export type NativeKind = (typeof NATIVE_KINDS)[number];

export const QC_GATES = [
  "vfx_qc",
  "realism",
  "hero",
  "native_media",
  "composite",
  "construction",
  "look",
] as const;

export const INFORMATIONAL_CHECKS = [
  "framing_drift",
  "drift_1s",
  "scene_drift",
  "soft_close_up",
  "soft_closeup",
  "face_ratio_std",
  "softness",
  "close_up",
  "framing",
] as const;

const PERFORMER = new Set(["fendi_performance", "fendi", "performer"]);
const RED_LOOKS = new Set(["light_leak", "film_burn"]);
const RED_NAME = /blood|gore|wound|hemorrhage|splatter/i;
const SHIFT_KEYS = [
  "shift_audio",
  "shift_cuts",
  "audio_offset",
  "song_nudge",
  "move_song",
  "overwrite",
  "output_asset_id",
  "replace_asset_id",
] as const;

const EFFECTS = [
  "smoke_ember_burst",
  "page_turn",
  "seam_tick",
  "downbeat_punch",
  "zoom_slam_in",
  "zoom_snap_out",
  "zoom_pull_out_crash",
  "zoom_turn",
  "zoom_double_pump",
  "light_wrap",
  "contact_shadow",
  "ambient_occlusion",
  "fog_haze",
  "grain_match",
  "black_level_match",
  "whip_smear",
  "luma_wipe",
  "mask_reveal",
  "split_screen",
  "freeze_shatter",
  "light_leak",
  "flash_frame",
  "speed_ramp",
  "match_cut",
  // a real gas simulation (Blender Mantaflow) rendered through the shot's camera and laid over the clip:
  // scripts/vfx/fire_sim_job.py, workers/blender/vfx_fire.py, vfx_comp.py
  "fire_sim",
] as const;

const RECIPES = [
  "pixel_sort",
  "row_glitch",
  "chromatic",
  "mirror",
  "kaleidoscope",
  "trails",
  "halation",
  "light_leak",
  "vhs",
  "lens",
  "motion_blur",
  "freeze",
  "signal_replay",
] as const;

const REQUIRED: Record<string, readonly string[]> = {
  page_turn: ["progress"],
  light_wrap: ["side", "color"],
  contact_shadow: ["floor_row"],
  ambient_occlusion: ["floor_row"],
  fog_haze: ["density"],
  grain_match: ["sigma", "seed"],
  black_level_match: ["plate_black"],
  whip_smear: ["amount", "direction"],
  luma_wipe: ["threshold"],
  freeze_shatter: ["pieces"],
  light_leak: ["strength"],
  speed_ramp: ["subject"],
  fire_sim: ["camera", "emitters"],
};

const PAIR = new Set([
  "smoke_ember_burst",
  "page_turn",
  "luma_wipe",
  "split_screen",
  "fog_haze",
  "mask_reveal",
  "match_cut",
]);
const MATTE = new Set(["fog_haze", "mask_reveal", "match_cut"]);

export type NativePlan = {
  kind: NativeKind;
  reportOnly: boolean;
  video: boolean;
  roles: string[];
  grainPasses: 0 | 1;
  audio: "copied" | "untouched" | "not_muxed";
};

export type NativeResult<T> = { ok: true; value: T } | { ok: false; error: string };

function fail(error: string): NativeResult<never> {
  return { ok: false, error };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function isNativeKind(kind: unknown): kind is NativeKind {
  return typeof kind === "string" && (NATIVE_KINDS as readonly string[]).includes(kind);
}

function containsPath(value: unknown): boolean {
  if (typeof value === "string")
    return value.includes("/") || value.includes("\\") || value.startsWith("~");
  if (Array.isArray(value)) return value.some(containsPath);
  if (isRecord(value)) return Object.values(value).some(containsPath);
  return false;
}

function onPerformer(settings: Record<string, unknown>): boolean {
  if (settings.on_performer === true) return true;
  if (typeof settings.subject === "string" && PERFORMER.has(settings.subject)) return true;
  const list = settings.shot_list;
  const slots = isRecord(list) && Array.isArray(list.slots) ? list.slots : [];
  return slots.some(
    (slot) =>
      isRecord(slot) &&
      (slot.on_performer === true ||
        (typeof slot.subject === "string" && PERFORMER.has(slot.subject))),
  );
}

function redColor(color: unknown): boolean {
  if (!Array.isArray(color) || color.length < 3) return false;
  const [red, green, blue] = color.map((item) => Number(item));
  return red >= 160 && green <= 90 && blue <= 90;
}

function refuseBlood(settings: Record<string, unknown>, name: string): string | null {
  if (RED_NAME.test(name)) return "no red or blood effect is run";
  if (!onPerformer(settings)) return null;
  if (RED_LOOKS.has(name)) return "no red or blood effect on the performer";
  const params = isRecord(settings.params) ? settings.params : {};
  if (name === "light_wrap" && redColor(params.color))
    return "no red or blood effect on the performer";
  return null;
}

function refuseShift(settings: Record<string, unknown>): string | null {
  for (const key of SHIFT_KEYS) {
    if (
      key in settings &&
      settings[key] !== false &&
      settings[key] !== 0 &&
      settings[key] !== null &&
      settings[key] !== ""
    ) {
      return `${key} is not a setting: cuts and the song audio stay where they are, and a locked file is not overwritten`;
    }
  }
  if (containsPath(settings)) return "inputs are asset ids; a path in settings is not read";
  return null;
}

function missing(params: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) if (!(key in params)) return `this shot did not set ${key}`;
  return null;
}

function qcRoles(settings: Record<string, unknown>): NativeResult<string[]> {
  const named =
    settings.gates === undefined ? (isRecord(settings.probe) ? ["vfx_qc"] : []) : settings.gates;
  if (
    !Array.isArray(named) ||
    named.some(
      (gate) => typeof gate !== "string" || !(QC_GATES as readonly string[]).includes(gate),
    )
  ) {
    return fail(`gates must be among ${QC_GATES.join(", ")}`);
  }
  const roles: string[] = [];
  const add = (role: string) => {
    if (!roles.includes(role)) roles.push(role);
  };
  for (const gate of named) {
    if (gate === "realism" || gate === "look") add("clip");
    if (gate === "hero" || gate === "construction" || gate === "look") {
      add("anchor");
      add("anchor_master");
    }
    if (gate === "hero" || gate === "construction") add("candidate");
    if (gate === "native_media") {
      add("draft");
      add("assembly");
      add("shotspecs");
    }
    if (gate === "composite") add("run");
  }
  return { ok: true, value: roles };
}

function lensRoles(
  settings: Record<string, unknown>,
): NativeResult<{ roles: string[]; grainPasses: 0 | 1; video: boolean }> {
  const optical = ["lens", "focal_mm", "f_stop", "mode", "subject_m", "background_m", "depth"].some(
    (key) => key in settings,
  );
  const grain = isRecord(settings.grain) ? settings.grain : null;
  const grade = isRecord(settings.grade) ? settings.grade : null;
  const guide = isRecord(settings.shoot_guide) ? settings.shoot_guide : null;
  if (grain && optical)
    return fail(
      "global film grain is a single last pass; this shot asks for a lens look and a film-grain pass",
    );
  if (!optical && !grain && !grade && !guide)
    return fail("a lens look names a lens, a grade, a grain pass, or a shoot guide");
  if (settings.start !== undefined && settings.start !== 0)
    return fail("a lens look runs on the whole clip; a window would move the song audio");
  if (settings.duration !== undefined)
    return fail("a lens look runs on the whole clip; a window would move the song audio");
  if (guide && !("lens" in guide)) return fail("this shot did not set shoot_guide.lens");
  if (grain && !("strength" in grain)) return fail("this shot did not set grain.strength");
  if (grade && (grade.mode === undefined || grade.mode === "bank") && !("strength" in grade))
    return fail("this shot did not set grade.strength");
  const roles: string[] = [];
  if (optical || grain || grade) roles.push("clip");
  if (settings.alpha === true) roles.push("alpha");
  if (grade && grade.mode === "match") roles.push("grade_source");
  else if (grade) roles.push("bank");
  // A bank grain and a film-grain pass are not both applied. The film-grain pass is the one last pass.
  const gradeGrain =
    !!grade && !grain && "grain" in grade && grade.grain !== "0" && grade.grain !== 0;
  return {
    ok: true,
    value: { roles, grainPasses: grain || gradeGrain ? 1 : 0, video: !!(optical || grain || grade) },
  };
}

export function planNativeJob(
  kind: string,
  settings: unknown,
  inputAssetIds: readonly string[],
): NativeResult<NativePlan> {
  if (!isNativeKind(kind)) return fail(`no runner for ${kind}`);
  if (!isRecord(settings)) return fail("settings must be an object");
  const shifted = refuseShift(settings);
  if (shifted) return fail(shifted);
  for (const key of [
    "reject_framing_drift",
    "reject_soft_close_up",
    "fail_on_drift",
    "fail_on_soft_close_up",
  ]) {
    if (settings[key] !== undefined && settings[key] !== false)
      return fail("QC does not reject framing drift or a soft close-up");
  }
  let roles: string[] = [];
  let grainPasses: 0 | 1 = 0;
  let video = false;
  let reportOnly = false;
  let audio: NativePlan["audio"] = "untouched";
  if (kind === "vfx") {
    const effect = typeof settings.effect === "string" ? settings.effect : "";
    const recipe = typeof settings.recipe === "string" ? settings.recipe : "";
    const chain = isRecord(settings.chain);
    const chosen = [effect, recipe, chain ? "chain" : ""].filter(Boolean);
    if (chosen.length !== 1) return fail("a vfx job names one effect, one recipe, or one chain");
    const params = isRecord(settings.params) ? settings.params : {};
    if (effect) {
      if (!(EFFECTS as readonly string[]).includes(effect)) return fail(`unknown effect ${effect}`);
      const blood = refuseBlood(settings, effect);
      if (blood) return fail(blood);
      const need = missing(params, REQUIRED[effect] ?? []);
      if (need) return fail(need);
      if (
        effect === "speed_ramp" &&
        (params.subject === "fendi_performance" || PERFORMER.has(String(params.subject)))
      )
        return fail("speed ramp is b-roll only");
      if (effect === "grain_match" && isRecord(settings.grain))
        return fail("global film grain is a single last pass");
      roles = ["clip"];
      if (PAIR.has(effect)) roles.push("clip_b");
      if (MATTE.has(effect)) roles.push("matte");
      // fire_sim takes a matte only when the shot asks for something on the clip to stay in front of the fire
      if (effect === "fire_sim" && params.matte === true) roles.push("matte");
      if (effect === "fire_sim" && params.matte !== undefined && typeof params.matte !== "boolean")
        return fail("fire_sim matte must be true or false");
      grainPasses = effect === "grain_match" ? 1 : 0;
      audio = effect === "speed_ramp" ? "not_muxed" : "copied";
    } else if (recipe) {
      if (!(RECIPES as readonly string[]).includes(recipe)) return fail(`unknown recipe ${recipe}`);
      const blood = refuseBlood(settings, recipe);
      if (blood) return fail(blood);
      if (Object.keys(params).length)
        return fail("this recipe does not take per-shot params; leave params unset");
      roles = ["clip"];
      audio = "copied";
    } else {
      const spec = settings.chain as Record<string, unknown>;
      for (const key of ["hand", "collar", "sag"])
        if (!(key in spec)) return fail(`this shot did not set chain.${key}`);
      roles = ["clip"];
      audio = "copied";
    }
    video = true;
  } else if (kind === "beat_cut") {
    const list = settings.shot_list;
    const grid = settings.beat_grid;
    if (!isRecord(list) || !Array.isArray(list.slots))
      return fail("a beat_cut job needs a shot_list");
    if (!isRecord(grid) || !Array.isArray(grid.beats))
      return fail("a beat_cut job needs a beat_grid");
    if (!isRecord(settings.assets)) return fail("a beat_cut job needs assets");
    if (settings.transition !== undefined && typeof settings.transition !== "string")
      return fail("transition must be a preset name");
    if (
      typeof settings.transition === "string" &&
      (RED_LOOKS.has(settings.transition) || settings.transition === "speed_ramp") &&
      onPerformer(settings)
    ) {
      return fail("no red or blood effect on the performer, and a performance cut is not ramped");
    }
    for (const slot of list.slots) {
      if (!isRecord(slot)) continue;
      const asset = isRecord(settings.assets) ? settings.assets[String(slot.slot)] : null;
      const locked = slot.locked === true || (isRecord(asset) && asset.locked === true);
      if (locked) {
        for (const key of ["timelineIn", "timelineOut", "timelineInFrame", "timelineOutFrame"]) {
          if (!(key in slot)) return fail(`locked slot ${String(slot.slot)} has no ${key} to keep`);
        }
      }
    }
    roles = [];
    reportOnly = true;
    audio = "untouched";
  } else if (kind === "lens_look") {
    const lens = lensRoles(settings);
    if (!lens.ok) return lens;
    roles = lens.value.roles;
    grainPasses = lens.value.grainPasses;
    video = lens.value.video;
    reportOnly = !video;
    audio = video ? "copied" : "untouched";
  } else if (kind === "cinetic") {
    const mode = settings.mode;
    if (mode !== "titles" && mode !== "pace") return fail("a cinetic job names mode titles or pace");
    if (mode === "pace") {
      roles = ["clip"];
      reportOnly = true;
      video = false;
      audio = "untouched";
    } else {
      if (!Array.isArray(settings.lines) || settings.lines.length === 0)
        return fail("a titles film names its lines");
      for (const key of ["seconds", "width", "height", "fps", "bpm"] as const) {
        if (!(key in settings)) return fail(`this film did not set ${key}`);
      }
      roles = inputAssetIds.length === 1 ? ["song"] : [];
      if (inputAssetIds.length > 1) return fail("a titles film takes at most one song asset");
      reportOnly = false;
      video = true;
      audio = "copied";
    }
  } else {
    const gates = qcRoles(settings);
    if (!gates.ok) return gates;
    if (
      !gates.value.length &&
      !isRecord(settings.probe) &&
      !(Array.isArray(settings.gates) && settings.gates.length)
    ) {
      return fail("a qc job names the gates to run or a probe");
    }
    roles = gates.value;
    reportOnly = true;
    audio = "untouched";
  }
  if (inputAssetIds.length !== roles.length)
    return fail(
      `this job needs ${roles.length} input asset${roles.length === 1 ? "" : "s"} (${roles.join(", ") || "none"})`,
    );
  return { ok: true, value: { kind, reportOnly, video, roles, grainPasses, audio } };
}

export function nativeOutputPath(
  userId: string,
  projectId: string,
  jobId: string,
  attempt: number,
): string {
  return `${userId}/${projectId}/renders/${jobId}_a${Math.max(1, Math.round(attempt))}.mp4`;
}

export type QcCheck = {
  name: string;
  pass: boolean;
  detail?: string;
  informational?: boolean;
  skipped?: boolean;
};

export function settleQcReport(checks: readonly QcCheck[]): {
  pass: boolean;
  checks: QcCheck[];
  noted: QcCheck[];
} {
  const kept: QcCheck[] = [];
  const noted: QcCheck[] = [];
  for (const check of checks) {
    const name = String(check.name ?? "");
    const informational =
      (INFORMATIONAL_CHECKS as readonly string[]).includes(name) || check.informational === true;
    if (informational) {
      noted.push({ ...check, name, pass: true, informational: true });
      continue;
    }
    if (check.skipped === true) {
      noted.push({ ...check, name, skipped: true });
      continue;
    }
    kept.push({ ...check, name, pass: check.pass === true });
  }
  return { pass: kept.length > 0 && kept.every((item) => item.pass), checks: kept, noted };
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) out[key] = sortValue(value[key]);
    return out;
  }
  return value;
}

const SHA256 = /^[0-9a-f]{64}$/;

export function acceptNativeReport(
  kind: "qc" | "beat_cut",
  body: Record<string, unknown>,
): NativeResult<{ sha256: string; result: Record<string, unknown> }> {
  if (typeof body.sha256 !== "string" || !SHA256.test(body.sha256)) return fail("sha256_required");
  if (kind === "qc") {
    const raw = body.qc;
    if (!isRecord(raw) || !Array.isArray(raw.checks))
      return fail("a qc job finishes with its checks");
    const settled = settleQcReport(raw.checks as QcCheck[]);
    const result = { ...raw, ...settled, audio: "untouched" };
    return { ok: true, value: { sha256: body.sha256, result } };
  }
  const document = body.document;
  if (!isRecord(document) || !Array.isArray(document.clips))
    return fail("a beat_cut job finishes with its edit document");
  for (const clip of document.clips) {
    if (!isRecord(clip)) return fail("a beat_cut clip is missing");
    if (clip.transitionSeconds !== 0) return fail("a beat cut does not move the cut");
    if (clip.timeRemapAllowed === false && clip.speed !== 1)
      return fail("a performance clip stays at speed 1");
    if (clip.locked === true && clip.timelineIn === undefined)
      return fail("a locked cut was not kept");
  }
  if (document.audio !== undefined && document.audio !== "untouched")
    return fail("the song audio stays where it is");
  if (document.cuts_shifted === true) return fail("a beat cut does not move the cut");
  return { ok: true, value: { sha256: body.sha256, result: document } };
}

export function assetIsLocked(
  row: { metadata_json?: unknown; footage_role?: unknown } | null | undefined,
): boolean {
  if (!row) return false;
  const meta = isRecord(row.metadata_json) ? row.metadata_json : {};
  if (meta.locked === true || meta.approved === true || meta.is_locked === true) return true;
  return row.footage_role === "master" || row.footage_role === "locked";
}

function unsafeStoredPath(path: string): boolean {
  if (path.includes("%") || path.includes("\\")) return true;
  for (let index = 0; index < path.length; index++) {
    const code = path.charCodeAt(index);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

export function locateNativeInput(
  role: string,
  row: Record<string, unknown> | null | undefined,
  owner: { userId: string; projectId: string },
  bucketOf: (row: { asset_type: string | null; metadata_json: unknown }) => string,
  allowedBuckets: readonly string[],
): NativeResult<{ role: string; assetId: string; bucket: string; path: string; locked: boolean }> {
  if (!row || typeof row.id !== "string") return fail(`the ${role} asset was not found`);
  if (row.user_id !== owner.userId || row.project_id !== owner.projectId)
    return fail(`the ${role} asset is not in this account's project`);
  const path = typeof row.file_url === "string" ? row.file_url : "";
  const parts = path.split("/");
  if (
    parts.length < 3 ||
    parts[0] !== owner.userId ||
    parts[1] !== owner.projectId ||
    parts.some((part) => part === "" || part === "." || part === ".." || part !== part.trim()) ||
    unsafeStoredPath(path) ||
    /^https?:/i.test(path)
  ) {
    return fail(`the ${role} file is not in this project's folder`);
  }
  const bucket = bucketOf({
    asset_type: typeof row.asset_type === "string" ? row.asset_type : null,
    metadata_json: row.metadata_json ?? null,
  });
  if (!allowedBuckets.includes(bucket))
    return fail(`the ${role} file is in a bucket a worker is not handed`);
  return { ok: true, value: { role, assetId: row.id, bucket, path, locked: assetIsLocked(row) } };
}

export type CatalogRow = {
  slug: string;
  name: string;
  family: string;
  code_ref: string;
  params_schema: Record<string, unknown>;
  params_defaults: Record<string, unknown>;
};

/** Rows the caller does not already have at version 1. A second call inserts nothing. */
export function effectPresetInserts(
  existingSlugs: readonly string[],
  rows: readonly CatalogRow[],
): CatalogRow[] {
  const have = new Set(existingSlugs);
  return rows.filter((row) => !have.has(row.slug)).map((row) => ({ ...row, params_defaults: {} }));
}
