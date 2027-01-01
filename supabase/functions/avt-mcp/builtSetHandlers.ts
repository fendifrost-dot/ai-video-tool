// A built set, from the MCP side. $0. The Mac Studio worker builds it in Blender; nothing is generated.
// A built set is a set modelled as real geometry from a stored plan: every wall, post, flag and mountain is an
// object, so a camera can stand anywhere. set_plan_save checks a plan and stores it through the owner's door (SQL
// save_built_set_plan); set_plan_get reads what is stored; queue_set_build calls the owner's door (SQL
// queue_set_build): a set id and a size, no path, no command. No tool here changes a take, a shot, a cut or the song.
// set_light_get and set_light_save read and store the set's light record (built_sets.light_match, through the owner's
// door, SQL set_light_save): the numbers a mask-in that asks to match the scene takes when the render gives none.
// The record is not part of the plan: saving it changes no plan, no revision and no build.
import { LIMITS, MATERIAL_KINDS, OBJECT_KINDS, PLAN_VERSION, TEXTURE_BUCKET, imageAssetIds, planMarks, texturePaths, validatePlan, voidVerdict } from "../_shared/setPlan.ts";
import { imagePathOwnedBy } from "../_shared/builtSet.ts";
import { MASK_IN_LIGHT_FIELDS, MASK_IN_LIGHT_KEYS, MASK_IN_MATCH_NOT_MEASURED, maskInLightOf } from "../_shared/maskIn.ts";
import { blenderWorkerIdOf } from "../_shared/blenderTarget.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST_MAX = 20;
const ERRORS_SHOWN = 20;

export const BUILT_SET_TOOLS = [
  {
    name: "set_plan_save",
    description:
      `Store the plan of a built set: a set modelled as real geometry from a stored plan. $0. Nothing is built or rendered by this call. The plan is JSON, format version ${PLAN_VERSION}, in metres with Z up: materials (kinds ${MATERIAL_KINDS.join(", ")}), objects (kinds ${OBJECT_KINDS.join(", ")}), sky (a sun, and two colours or kind "physical"; optionally sky.haze {start, full, strength, colour}: objects fade toward one colour with distance from the camera (the plan's colour, or with none the sky's at the horizon averaged all the way round), which is not fog and has no height or shadows; and sky.sun.glow {size in degrees, strength, colour}: the bright sky round the sun as the camera sees it, which lights nothing and shows no disc), an optional look (film, contrast, exposure, bounce), ground, views (named camera positions, each rendered as a check still) and orbits (a camera circling a point, rendered as a check clip). Optional cameras (named projectors: at, rotate, focal, sensor) for camera projection, and optional marks (named seat or subject markers: at, facing) that a shot guide or a mask-in can read. A piece or a group may carry project {camera, asset_id} (the picture projected from that camera; faces the camera cannot see keep the piece's own material), cutters (box, cylinder or sphere shapes subtracted from the piece) and cut_outline {points, through, depth} (a polygon cut through the piece, so a jagged hole is one wall with a hole). An image material names a project asset id as its base colour, with mapping uv, box or planar, scale, offset and rotation, and optionally roughness_asset_id and normal_from_image. The asset must be a picture this account owns; its storage path may sit outside this project's folder. A paving with irregular (0 to 1) is laid as hand-laid stones in a pattern of its own in place of cut flags: stepped courses with some stones two courses deep, straight sides, cut and broken corners, and joint as the narrowest a joint gets. Each stone counts as 4 flags toward the limits, and the thickness has to be above irregular x 0.004; joint_depth is how far the joint's filling lies under the paving's top. None of these three is on unless the plan names it. The whole format, every field and its default, is in workers/blender/README.md under "A built set". The plan is checked here before it is stored; a plan that does not pass comes back with plain sentences that name each field at fault, and nothing is stored. Leave set_id out to make a new set; give it to save a new revision of that set's plan (plan_revision goes up by one, and the set reads "draft" until it is built again). A plan cannot be saved while that set is being built. A pbr material is drawn from picture files: it names base_colour and, optionally, roughness_map, normal (an OpenGL normal map) and displacement (a height picture that only shades the surface, as a bump: it moves no geometry, so an edge or a silhouette stays flat), each a JPEG or PNG in the ${TEXTURE_BUCKET} bucket, written in the plan as its path there with no bucket name: <your user id>/<project_id>/textures/<name>.jpg, in letters, digits and _ . / + - only (no space, no bracket). A picture's alpha is not read. Its scale is the metres one repeat of the picture covers; tint multiplies the picture and bump (0 to 2) sets how strong the relief is. Upload the files first (avt_upload_asset, bucket ${TEXTURE_BUCKET}). A build reads only files in this project's own folder, at most ${LIMITS.textures} files a plan, ${Math.round(LIMITS.textureBytes / (1024 * 1024))} MB each and ${Math.round(LIMITS.textureBytesTotal / (1024 * 1024))} MB together, and ${LIMITS.textureSide} pixels on a picture's longer side (a PNG of 16 bits a channel counts four times toward a build's pixel total), and a file that is missing or is not a picture fails the build by name: no flat colour stands in. A pbr material that names no file is drawn as its flat colour and the report says so. Kind mesh (a GLB file) is accepted by the format and not loaded by the build yet: the build report says which objects it left out. Then queue_set_build.`,
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        name: { type: "string", description: "What to call the set, 1 to 80 characters. For example: Meditate terrace." },
        plan: { type: "object", description: `The plan, format version ${PLAN_VERSION}. At most ${LIMITS.planChars} characters as JSON, ${LIMITS.objects} objects, ${LIMITS.instances} placed objects once every repeat is counted, ${LIMITS.views} views and ${LIMITS.orbits} orbits.` },
        set_id: { type: "string", description: "Optional. The set whose plan this replaces. Left out, a new set is made." },
      },
      required: ["project_id", "name", "plan"],
    },
  },
  {
    name: "set_plan_get",
    description:
      "Read the project's built sets (sets modelled as real geometry from a stored plan), newest first (at most 20), or one of them with set_id. For each: its name, status (draft, queued, building, complete, incomplete, failed), plan revision, the revision that was last built, the build's verdict in plain words (complete means only that no rendered frame showed void, a pixel where the camera saw no object and no sky, that no frame was taken from inside an object, and that nothing in the plan was left unbuilt; the far ground counts as an object, so complete does not say the set is finished; incomplete names the views and orbit frames at fault), the check stills and clips as asset ids, the scene file's Storage path, and the build job's status and progress. The plan itself comes with set_id, or with with_plan: true. Read only. $0.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        set_id: { type: "string", description: "Optional. One set only, with its plan." },
        with_plan: { type: "boolean", description: "Also return each set's plan when listing. Left out by default: a plan is large." },
      },
      required: ["project_id"],
    },
  },
  {
    name: "queue_set_build",
    description:
      "Queue the build of a built set (a set modelled as real geometry from a stored plan), as a job for the owner's Studio worker. $0, no generation, no paid call. The worker builds every object of the stored plan in Blender, saves the scene file, renders a check still from each named view and a silent check clip of each orbit, and counts on every rendered frame the pixels where the camera saw no object and no sky (void). A set whose frames show any void, or whose camera stood inside an object on any frame, is stored as incomplete, with the frames named; one with neither is stored as complete. Neither word is a judgement of how the set looks: that is the owner's. Complete is a weak word here: the plan's far ground counts as an object and closes most views, and an object the build left out (skipped) makes the set incomplete. Not yet: no shot or crane job is rendered from a built set, and the performer is not in it. preview is true unless you send false: half size and fewer samples, which is what a check needs. Optional target_worker_id pins the job to the worker whose claim sends that id (AVT_WORKER_ID, for example gcp-l4-blender). Left out, the set's default_blender_worker is used, then the project's; with none of those the job is untargeted and any worker of the account may take it, as today. A worker that sends no id never takes a targeted job. The same plan revision already queued or building at the same size returns that job. Read the result with set_plan_get (set_id), the job with avt_job_status (job_id).",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        set_id: { type: "string", description: "The set to build, from set_plan_save or set_plan_get." },
        preview: { type: "boolean", description: "Default true: half size, fewer samples. false renders the check pictures at the plan's full frame size." },
        target_worker_id: { type: "string", description: "Optional. Pin the build to this worker id (AVT_WORKER_ID), for example gcp-l4-blender. Left out, the set or project default is used when one is set." },
      },
      required: ["project_id", "set_id"],
    },
  },
  {
    name: "set_light_get",
    description:
      `Read a built set's light record: the scene's look numbers that a mask-in asking to match the scene (queue_mask_in with options.match true) takes when the render gives none. $0. Returns the record as stored (null when the set has none), what each field is, and what a match does not measure. ${MASK_IN_MATCH_NOT_MEASURED}`,
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        set_id: { type: "string", description: "The set, from set_plan_get." },
      },
      required: ["project_id", "set_id"],
    },
  },
  {
    name: "set_light_save",
    description:
      `Store, replace or clear a built set's light record: one record per set, kept beside the plan and not part of it (saving it changes no plan, no revision and no build). $0. Nothing is rendered by this call. A mask-in that asks to match the scene (queue_mask_in with options.match true) takes from it every look number the render does not give; a number given on the render wins. Every field is optional, an unknown field is refused and every number is held to its bounds. Fields: ${(MASK_IN_LIGHT_KEYS as readonly string[]).map((key) => `${key} (${(MASK_IN_LIGHT_FIELDS as Record<string, string>)[key]})`).join("; ")}. The whole record is replaced by what is given here: read it first with set_light_get and send every field that should stay. light null clears it. These are the owner's numbers for one scene, not rules: nothing is baked into the tool, and a match made from them is a test until the owner judges it. ${MASK_IN_MATCH_NOT_MEASURED}`,
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        set_id: { type: "string", description: "The set, from set_plan_get." },
        light: { type: ["object", "null"], description: "The light record, or null to clear it. For example: { \"sky_rgb\": [0.67, 0.724, 0.76], \"shadow\": 0.72, \"contact\": 0.4, \"note\": \"the sky read off the approved shot's finished frame\" }. sky_rgb is the sky as it should read in the finished frame: a matched render works its scene gain out for each plate from it." },
      },
      required: ["project_id", "set_id", "light"],
    },
  },
] as const;

export const BUILT_SET_TOOL_NAMES = BUILT_SET_TOOLS.map((tool) => tool.name);

function uuidArg(args: Record<string, unknown>, key: string, required: boolean): string | null {
  const raw = args[key];
  if (raw === undefined || raw === null || raw === "") {
    if (required) throw new Error(`${key} is required`);
    return null;
  }
  if (typeof raw !== "string" || !UUID.test(raw.trim())) throw new Error(`${key} must be a uuid`);
  return raw.trim();
}

type Row = Record<string, unknown>;
const recordOf = (v: unknown): Row | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : null);

const LIVE_JOB = ["queued", "rendering"];
const COLUMNS = "id, name, status, error, plan_revision, built_revision, last_job_id, blend_path, report, default_blender_worker, created_at, updated_at";

function setOut(row: Row, job: Row | null, withPlan: boolean) {
  const waiting = row.status === "queued" || row.status === "building";
  // a job that was cancelled, or reaped three times, leaves its set saying "building": say what is true
  const stranded = waiting && job !== null && !LIVE_JOB.includes(String(job.status));
  const report = recordOf(row.report);
  const outputs = recordOf(report?.outputs);
  const built = report && typeof row.built_revision === "number";
  const verdict = built ? voidVerdict(report) : null;
  const stale = built && row.built_revision !== row.plan_revision;
  const note = stranded
    ? `the build job is ${String(job?.status)} and the set was not finished: queue it again with queue_set_build`
    : stale
      ? `the plan is at revision ${String(row.plan_revision)} and the build below is of revision ${String(row.built_revision)}: queue_set_build builds the plan as it is now`
      : null;
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    error: row.error ?? null,
    plan_revision: row.plan_revision,
    built_revision: row.built_revision ?? null,
    build: verdict
      ? {
          complete: verdict.complete === true,
          words: verdict.words,
          void_pixels: verdict.voidPixels,
          frames: verdict.frames,
          preview: outputs?.preview ?? null,
          objects: recordOf(report?.scene)?.objects ?? null,
          views: Array.isArray(outputs?.views) ? outputs.views : [],
          orbits: Array.isArray(outputs?.orbits) ? outputs.orbits : [],
          blend_path: row.blend_path ?? null,
          bucket: outputs?.bucket ?? null,
        }
      : null,
    default_blender_worker: row.default_blender_worker ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    job: job ? { job_id: job.id, status: job.status, progress: job.progress ?? null, error: job.error ?? null } : row.last_job_id ? { job_id: row.last_job_id, status: null, progress: null, error: null } : null,
    ...(withPlan ? { plan: row.plan ?? null } : {}),
    marks: planMarks(row.plan),
    note,
  };
}

// deno-lint-ignore no-explicit-any
export async function runBuiltSetTool(user: any, name: string, args: Record<string, unknown>) {
  const projectId = uuidArg(args, "project_id", true) as string;
  if (name === "set_plan_save") {
    const rawName = args.name;
    if (typeof rawName !== "string" || rawName.trim() === "") throw new Error("name is required");
    const setName = rawName.trim().replace(/\s+/g, " ");
    if (setName.length > 80) throw new Error("name must be 80 characters or fewer");
    const setId = uuidArg(args, "set_id", false);
    const plan = recordOf(args.plan);
    if (!plan) throw new Error("plan is required and must be an object: the plan itself, not a string of JSON");
    // checked here so every fault is named in one answer; the database holds the plan only to its outline
    const checked = validatePlan(plan);
    if (!checked.ok) {
      const shown = checked.errors.slice(0, ERRORS_SHOWN);
      const more = checked.errors.length - shown.length;
      throw new Error(`The plan was not stored. ${shown.join(" ")}${more > 0 ? ` And ${more} more.` : ""}`);
    }
    // Said here so it is not first heard from a failed build. What a build may read is decided when the worker
    // claims the job, on the job's own user and project (edit-render-worker-api); this is only the early word.
    const elsewhere = texturePaths(plan).filter((path) => path.split("/")[1] !== projectId);
    if (elsewhere.length > 0) {
      throw new Error(`The plan was not stored. Texture file ${elsewhere[0]} is not in this project's folder: a build reads only files written <your user id>/${projectId}/... in the ${TEXTURE_BUCKET} bucket.`);
    }
    const imageIds = imageAssetIds(plan);
    if (imageIds.length > 0) {
      const project = await user.from("video_projects").select("id, user_id").eq("id", projectId).maybeSingle();
      if (project.error) throw new Error(project.error.message);
      const ownerId = typeof project.data?.user_id === "string" ? project.data.user_id : "";
      let query = user.from("project_assets").select("id, user_id, asset_type, file_url").in("id", imageIds);
      if (ownerId) query = query.eq("user_id", ownerId);
      const assets = await query;
      if (assets.error) throw new Error(assets.error.message);
      const rowOf = new Map<string, Row>(((assets.data ?? []) as Row[]).map((a) => [String(a.id).toLowerCase(), a]));
      for (const id of imageIds) {
        const row = rowOf.get(id);
        if (!row) throw new Error(`The plan was not stored. Image asset ${id} was not found. Name a picture asset this account owns.`);
        if (ownerId && row.user_id !== ownerId) throw new Error(`The plan was not stored. Image asset ${id} is not this account's.`);
        if (!imagePathOwnedBy(row.file_url, String(row.user_id ?? ownerId))) {
          throw new Error(`The plan was not stored. Image asset ${id} is not a JPEG or PNG in this account's Storage folder.`);
        }
        const kind = String(row.asset_type ?? "");
        if (kind === "audio" || kind === "reference_video" || kind.endsWith("_video")) {
          throw new Error(`The plan was not stored. Image asset ${id} is not a picture.`);
        }
      }
    }
    const { data, error } = await user.rpc("save_built_set_plan", { p_project_id: projectId, p_set_id: setId, p_name: setName, p_plan: plan });
    if (error) throw new Error(error.message);
    const savedId = typeof data === "string" ? data : null;
    if (!savedId) throw new Error("the plan was stored but no set id came back");
    const read = await user.from("built_sets").select("id, name, status, plan_revision").eq("id", savedId).maybeSingle();
    if (read.error) throw new Error(read.error.message);
    const row = (read.data ?? null) as Row | null;
    return {
      set_id: savedId,
      name: row?.name ?? setName,
      status: row?.status ?? "draft",
      plan_revision: row?.plan_revision ?? null,
      counts: checked.counts,
      cost_usd: 0,
      next: "Nothing is built yet. queue_set_build (set_id) builds it on the Studio worker; set_plan_get reads the result.",
    };
  }
  if (name === "queue_set_build") {
    const setId = uuidArg(args, "set_id", true) as string;
    if (args.preview !== undefined && args.preview !== null && typeof args.preview !== "boolean") throw new Error("preview must be true or false");
    const preview = args.preview !== false;
    const target = blenderWorkerIdOf(args.target_worker_id);
    // the door takes only a set id: make sure it is a set of this project before it is asked
    const found = await user.from("built_sets").select("id, name, plan_revision").eq("id", setId).eq("project_id", projectId).maybeSingle();
    if (found.error) throw new Error(found.error.message);
    const set = (found.data ?? null) as Row | null;
    if (!set) throw new Error("set not found in this project");
    const rpcArgs: Record<string, unknown> = { p_set_id: setId, p_preview: preview };
    if (target) rpcArgs.p_target_worker_id = target;
    const { data, error } = await user.rpc("queue_set_build", rpcArgs);
    if (error) throw new Error(error.message);
    const jobId = typeof data === "string" ? data : null;
    if (!jobId) throw new Error("the build was queued but no job id came back");
    return {
      set_id: setId,
      job_id: jobId,
      name: set.name,
      plan_revision: set.plan_revision,
      preview,
      target_worker_id: target,
      status: "queued",
      cost_usd: 0,
      next: "The Studio worker builds it. Read the result with set_plan_get (set_id), the job with avt_job_status (job_id).",
    };
  }
  if (name === "set_light_get" || name === "set_light_save") {
    const setId = uuidArg(args, "set_id", true) as string;
    // the door takes only a set id: make sure it is a set of this project before it is asked
    const found = await user.from("built_sets").select("id, name, plan_revision, light_match").eq("id", setId).eq("project_id", projectId).maybeSingle();
    if (found.error) throw new Error(found.error.message);
    const set = (found.data ?? null) as Row | null;
    if (!set) throw new Error("set not found in this project");
    let light = recordOf(set.light_match);
    if (name === "set_light_save") {
      if (!Object.hasOwn(args, "light")) throw new Error("light is required: the record itself, or null to clear it");
      let asked: Row | null = null;
      if (args.light !== null) {
        asked = recordOf(args.light);
        if (!asked) throw new Error("light must be an object (the record itself, not a string of JSON), or null to clear it");
        // checked here so every fault is named in one answer; the door holds the same keys and bounds
        const checked = maskInLightOf(asked) as { ok: boolean; errors: string[]; light: Row | null };
        if (!checked.ok || !checked.light) throw new Error(`The light record was not stored. ${checked.errors.slice(0, ERRORS_SHOWN).join(". ")}.`);
        asked = checked.light;
      }
      const { data, error } = await user.rpc("set_light_save", { p_set_id: setId, p_light: asked });
      if (error) throw new Error(error.message);
      light = recordOf(data);
    }
    return {
      project_id: projectId,
      set_id: setId,
      name: set.name,
      light,
      fields: MASK_IN_LIGHT_FIELDS,
      not_measured: MASK_IN_MATCH_NOT_MEASURED,
      cost_usd: 0,
      next: light
        ? "queue_mask_in with options.match true takes from this record every look number the render does not give (and the relight's look, when the render names its two passes in options.relight)."
        : "This set has no light record: a mask-in that asks to match the scene is refused until set_light_save stores one.",
    };
  }
  if (name === "set_plan_get") {
    const only = uuidArg(args, "set_id", false);
    const withPlan = only !== null || args.with_plan === true;
    let query = user.from("built_sets").select(`${COLUMNS}${withPlan ? ", plan" : ""}`).eq("project_id", projectId);
    if (only) query = query.eq("id", only);
    const sets = await query.order("created_at", { ascending: false }).limit(only ? 1 : LIST_MAX);
    if (sets.error) throw new Error(sets.error.message);
    const rows = (Array.isArray(sets.data) ? sets.data : []) as Row[];
    if (only && rows.length === 0) throw new Error("set not found in this project");
    const jobIds = rows.map((row) => row.last_job_id).filter((id): id is string => typeof id === "string");
    const jobOf = new Map<string, Row>();
    if (jobIds.length > 0) {
      const jobs = await user.from("edit_renders").select("id, status, progress, error").in("id", jobIds);
      if (jobs.error) throw new Error(jobs.error.message);
      for (const job of (jobs.data ?? []) as Row[]) jobOf.set(String(job.id), job);
    }
    const out = rows.map((row) => setOut(row, typeof row.last_job_id === "string" ? (jobOf.get(row.last_job_id) ?? null) : null, withPlan));
    if (only) return { project_id: projectId, set: out[0] };
    return {
      project_id: projectId,
      sets: out,
      note: out.length === 0 ? "no built set yet: set_plan_save stores a plan, queue_set_build builds it" : null,
    };
  }
  throw new Error(`unknown tool ${name}`);
}
