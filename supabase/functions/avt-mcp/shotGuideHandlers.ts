// A shot guide, from the MCP side. $0. The Mac Studio worker renders it in Blender; nothing is generated.
// A shot guide is one shot's camera move and blocking rendered from a built set: where the camera stands and looks
// on every frame, and where the people are. It is a guide for a later generation, not the final picture.
// shot_guide_save checks a spec and stores it through the owner's door (SQL save_shot_guide); shot_guide_get reads
// what is stored and what a render reported; queue_shot_guide calls the owner's door (SQL queue_shot_guide): a
// guide id, no path, no command. No tool here changes a take, a shot's selection, a cut or the song.
// A guide may name top-level objects of its set's plan to leave out of its own render (set.leave_out). The list's
// shape is checked at the save; the names are held to the plan when the render is claimed (the save reads the
// set's id, name and revision, not its plan). Nothing is left out unless a guide names it.
import { GUIDE_DEFAULT_SIZE, GUIDE_FPS, GUIDE_INTERPOLATIONS, GUIDE_LIMITS, GUIDE_SIZES, GUIDE_VERSION, STAND_IN_POSES, guideVerdict, leaveOutOf, takeCardsOf, validateGuide } from "../_shared/shotGuide.ts";
import { markOf, planMarks } from "../_shared/setPlan.ts";
import { SUBJECT_3D_TAKE_TYPES } from "../_shared/subject3d.ts";
import { blenderWorkerIdOf } from "../_shared/blenderTarget.ts";

/** The asset types a take card's take and matte may be: the project's video assets (shotGuideJob.ts GUIDE_TAKE_TYPES). */
const TAKE_TYPES: readonly string[] = SUBJECT_3D_TAKE_TYPES;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST_MAX = 20;
const ERRORS_SHOWN = 20;
const SIZES = Object.keys(GUIDE_SIZES).join(" or ");

export const SHOT_GUIDE_TOOLS = [
  {
    name: "shot_guide_save",
    description:
      `Store a shot guide: one shot's camera move and blocking, to be rendered from a built set (set_plan_save) as a guide clip. $0. Nothing is rendered by this call. A guide is the layout and the movement for a later generation; it is not the final picture, and nothing in it asks for a look (no material, sky or texture field). The guide is JSON, format version ${GUIDE_VERSION}, in the set's metres with Z up: set {id, plan_revision, leave_out} (the built set and the plan revision this move was written for; a guide is not rendered through a plan saved since; leave_out is optional and is said below), shot_id, frames (1 to ${GUIDE_LIMITS.frames} at ${GUIDE_FPS} fps), size (${SIZES}; ${GUIDE_DEFAULT_SIZE} when left out), camera {keys, interpolation (${GUIDE_INTERPOLATIONS.join(" or ")}), shake {amplitude in degrees up to ${GUIDE_LIMITS.shake}, seed}} and people. A camera key is {frame, at [x, y, z], focal (mm on a ${GUIDE_LIMITS.sensor} mm sensor, ${GUIDE_LIMITS.focal[0]} to ${GUIDE_LIMITS.focal[1]})} with either look_at [x, y, z] or heading and tilt in degrees (heading 0 looks toward -Y and turns toward +X; a positive tilt looks down); every key of one move aims the same way, and the camera is held before the first key and after the last. The camera is free: it may go round a person, over a railing, anywhere. No framing rule, distance or cap on a move is applied; a render reports the frames where the camera is inside an object or under the ground, and still finishes. people is a list of at most ${GUIDE_LIMITS.people}, each {name, kind, heading (degrees; 0 faces -Y)}. kind "stand_in" is a plain figure built in code, real geometry readable from every side: pose ${STAND_IN_POSES.join(" or ")}, height in metres (${GUIDE_LIMITS.height[0]} to ${GUIDE_LIMITS.height[1]}, the standing height), colour [r, g, b] 0 to 1, and either at [x, y, z] (its feet, or its seat) or path, a list of {frame, at, heading} keys it slides along; its limbs do not animate. kind "take_card" is the performer's real take on an upright flat card: at [x, y, z] (the card's bottom centre), height in metres (${GUIDE_LIMITS.cardHeight[0]} to ${GUIDE_LIMITS.cardHeight[1]}), take_asset_id and matte_asset_id (two video assets of this project: the take, and its matte as a grey picture, white where he is, made from that very take file so the two have the same count of frames), start_frame and count (the take frame shown on guide frame 1, counted from 1, and how many there are; one take frame a guide frame, the last one held), optionally anchor [u, v] and face_width (the face's share of the card's width, when you have measured it). The two assets are the only way a take reaches a guide: his media is a project asset (avt_upload_asset, avt_file_asset, or the app's upload), and a guide names no folder, file, drive or link. When the job is claimed AVT checks both are this account's, in this project, and videos, and hands them to the worker, which decodes only the frames the card shows at the take's own size (a side of at most 3840 pixels) and pairs each with its matte by frame number; a take and a matte with different counts of frames stop the job, with the two numbers. The card shows the take's own pixels unlit: no shading, relight, blur or grade. It is one flat view, never a 3D figure: it reads only while the camera stays near its front, and a render lists the frames seen from more than ${GUIDE_LIMITS.cardWarnDegrees} degrees off it and the frames where the face is under ${GUIDE_LIMITS.faceMinPx} pixels wide (a mouth check on a redraw is not valid there). Those are warnings and change nothing. set.leave_out is optional: a list of at most ${GUIDE_LIMITS.leaveOut} names, each the name of a top-level object of the set's plan (set_plan_get shows them; a group or a repeat goes with everything it makes), that this guide's own render leaves out. A name is written as the plan writes it: 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit; anything else is refused by this call. An object inside a group or a repeat is not a top-level object: name the top-level one it is in (the refusal says which). What it is for: a plate guide for a shot where the performer is masked in leaves out the set's own copy of what his take brings (his cushion), so the plate is not generated with a second one under him. Nothing is left out unless a guide names it. It changes only this guide's render: the plan is not changed, and no other guide, set build or mask-in reads the list. The names are held to the plan when the render is claimed, not by this call: a name the plan does not have stops the job and is listed, and so does a list that names every object. The render's report says which objects were left out and how many drawn objects that removed. props is optional: at most ${GUIDE_LIMITS.props} plain solids, each {name, kind "box" (size [x, y, z] in metres) or "cylinder" (radius, height), colour [r, g, b] 0 to 1, note} with either at [x, y, z] (the centre of its bottom face, as a plan box stands) and optionally rotate [x, y, z] in degrees, or path, 2 to ${GUIDE_LIMITS.propKeys} {frame, at, rotate} keys it is keyed along in Blender, with interpolation linear (the default) or smooth, held before the first key and after the last. A prop is layout only, no look: a thing the action moves, such as a book that slides off a stack and falls; it is keyed by hand, with no gravity or collision. The guide is checked here before it is stored; one that does not pass comes back with plain sentences naming each field at fault, and nothing is stored. An unknown field is refused. Leave guide_id out to make a new guide; give it to save a new revision. Then queue_shot_guide.`,
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        name: { type: "string", description: "What to call the guide, 1 to 80 characters. For example: B1 arc left." },
        guide: { type: "object", description: `The guide, format version ${GUIDE_VERSION}. At most ${GUIDE_LIMITS.guideChars} characters as JSON, ${GUIDE_LIMITS.frames} frames, ${GUIDE_LIMITS.keys} camera keys and ${GUIDE_LIMITS.people} people.` },
        guide_id: { type: "string", description: "Optional. The guide this replaces. Left out, a new guide is made." },
      },
      required: ["project_id", "name", "guide"],
    },
  },
  {
    name: "shot_guide_get",
    description:
      `Read the project's shot guides (a shot's camera move and blocking rendered from a built set), newest first (at most ${LIST_MAX}), one of them with guide_id, or a shot's with shot_id. For each: its name, shot, built set, status (draft, queued, rendering, complete, failed), spec revision, the revision that was last rendered, and what the render reported in plain words: the frames that show void, the frames where the camera is inside an object or under the ground, and for a take card the frames seen from the side and the frames where the face is under ${GUIDE_LIMITS.faceMinPx} pixels wide. Each is a warning that changed nothing; none is a judgement of the move, which is the owner's. When the guide left objects of its set out (set.leave_out), render.set.left_out names them and counts the drawn objects that removed. Also the camera as rendered at each key with its distance from the key, the clip, the song review copy and the three stills as asset ids, and the render job's status. The spec comes with guide_id, or with with_spec: true. with_frames: true (with guide_id) also returns the per-frame rows: the camera's place, aim and lens on every frame, each person's place, and for a card the take frame, the angle and the face's width in pixels. A complete guide is a rendered guide. It is not the final picture and not an approved shot. Read only. $0.`,
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        guide_id: { type: "string", description: "Optional. One guide only, with its spec." },
        shot_id: { type: "string", description: "Optional. Only the guides of this shot." },
        with_spec: { type: "boolean", description: "Also return each guide's spec when listing." },
        with_frames: { type: "boolean", description: "With guide_id: also return the report's per-frame rows. Large: several numbers a frame." },
      },
      required: ["project_id"],
    },
  },
  {
    name: "queue_shot_guide",
    description:
      `Queue the render of a shot guide, as a job for the owner's Studio worker. $0, no generation, no paid call. The worker draws the built set from its stored plan (every pbr material as its flat colour: a guide reads no texture file and does not open the set's scene file), without the top-level objects the guide names in set.leave_out when it names any, puts the people in, moves the camera on its keys and renders every frame in Blender's Eevee at ${GUIDE_FPS} fps: a silent guide clip, a copy with the song under it at the shot's song time when the project has a song, the first, middle and last frames as stills, and a report. The clip and stills are filed on the guide's shot as reference: not selected, not judged, and not the final picture. The paid generation that would be made from a guide is not part of this job. Refused when the set's plan has been saved again since the guide was written: read the plan, check the move against it, and save the guide with the new plan_revision. A guide that leaves objects out (set.leave_out) is held to the plan when the worker claims the job: a name the plan does not have stops the job and is listed, and a worker older than that field is not handed the job (update the worker on the Studio). The same spec revision already queued or rendering returns that job. A take card's take and its matte are two video assets of the project, named by id in the guide: AVT checks both and hands them to the worker when it claims the job, and the worker downloads them and decodes the frames the card shows. No folder on the Studio is read. Nothing of the take is filed but what the camera sees of it. About 2 seconds a frame at 720x1280 with one card (measured on the Meditate palace plan). Read the result with shot_guide_get (guide_id), the job with avt_job_status (job_id).`,
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        guide_id: { type: "string", description: "The guide to render, from shot_guide_save or shot_guide_get." },
        target_worker_id: { type: "string", description: "Optional. Pin the render to this worker id (AVT_WORKER_ID), for example gcp-l4-blender. Left out, the set or project default is used when one is set." },
      },
      required: ["project_id", "guide_id"],
    },
  },
] as const;

export const SHOT_GUIDE_TOOL_NAMES = SHOT_GUIDE_TOOLS.map((tool) => tool.name);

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
const lower = (v: unknown) => String(v ?? "").toLowerCase();

const LIVE_JOB = ["queued", "rendering"];
const COLUMNS = "id, name, status, error, shot_id, set_id, spec_revision, rendered_revision, last_job_id, clip_path, report, created_at, updated_at";

/** A person's row of the report without its per-frame lists. */
function personOut(raw: unknown, withFrames: boolean) {
  const person = recordOf(raw);
  if (!person) return null;
  if (withFrames) return person;
  const { track: _track, ...rest } = person;
  const take = recordOf(person.take);
  const angle = recordOf(person.angle);
  const face = recordOf(person.face);
  return {
    ...rest,
    ...(take ? { take: Object.fromEntries(Object.entries(take).filter(([k]) => k !== "frames")) } : {}),
    ...(angle ? { angle: Object.fromEntries(Object.entries(angle).filter(([k]) => k !== "degrees")) } : {}),
    ...(face ? { face: Object.fromEntries(Object.entries(face).filter(([k]) => k !== "px")) } : {}),
  };
}

function guideOut(row: Row, job: Row | null, withSpec: boolean, withFrames: boolean) {
  const waiting = row.status === "queued" || row.status === "rendering";
  // a job that was cancelled, or reaped three times, leaves its guide saying "rendering": say what is true
  const stranded = waiting && job !== null && !LIVE_JOB.includes(String(job.status));
  const report = recordOf(row.report);
  const outputs = recordOf(report?.outputs);
  const rendered = report && typeof row.rendered_revision === "number";
  const verdict = rendered ? (guideVerdict(report) as { tone: string; headline: string; lines: string[] }) : null;
  const stale = rendered && row.rendered_revision !== row.spec_revision;
  const camera = recordOf(report?.camera);
  const note = stranded
    ? `the render job is ${String(job?.status)} and the guide was not finished: queue it again with queue_shot_guide`
    : stale
      ? `the guide is at revision ${String(row.spec_revision)} and the render below is of revision ${String(row.rendered_revision)}: queue_shot_guide renders the guide as it is now`
      : null;
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    error: row.error ?? null,
    shot_id: row.shot_id,
    set_id: row.set_id,
    spec_revision: row.spec_revision,
    rendered_revision: row.rendered_revision ?? null,
    render:
      verdict && report
        ? {
            words: verdict.headline,
            warnings: verdict.lines,
            what_it_is: "a guide: the layout and the movement for a later generation. Not the final picture, not selected, not judged.",
            frames: report.frames,
            fps: report.fps,
            width: report.width,
            height: report.height,
            set: report.set ?? null,
            camera: camera ? { interpolation: camera.interpolation, shake: camera.shake ?? null, keys: camera.keys ?? [], ...(withFrames ? { at: camera.at, aim: camera.aim, focal: camera.focal } : {}) } : null,
            people: (Array.isArray(report.people) ? report.people : []).map((p) => personOut(p, withFrames)).filter(Boolean),
            void: report.void ?? null,
            inside_frames: report.inside_frames ?? [],
            under_ground_frames: report.under_ground_frames ?? [],
            timings: report.timings ?? null,
            clip: outputs?.clip ?? null,
            song_copy_asset_id: outputs?.song_copy_asset_id ?? null,
            stills: Array.isArray(outputs?.stills) ? outputs.stills : [],
            report_file: outputs?.report ?? null,
            bucket: outputs?.bucket ?? null,
          }
        : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    job: job ? { job_id: job.id, status: job.status, progress: job.progress ?? null, error: job.error ?? null } : row.last_job_id ? { job_id: row.last_job_id, status: null, progress: null, error: null } : null,
    ...(withSpec ? { guide: row.spec ?? null } : {}),
    note,
  };
}

// deno-lint-ignore no-explicit-any
export async function runShotGuideTool(user: any, name: string, args: Record<string, unknown>) {
  const projectId = uuidArg(args, "project_id", true) as string;
  if (name === "shot_guide_save") {
    const rawName = args.name;
    if (typeof rawName !== "string" || rawName.trim() === "") throw new Error("name is required");
    const guideName = rawName.trim().replace(/\s+/g, " ");
    if (guideName.length > 80) throw new Error("name must be 80 characters or fewer");
    const guideId = uuidArg(args, "guide_id", false);
    const guide = recordOf(args.guide);
    if (!guide) throw new Error("guide is required and must be an object: the guide itself, not a string of JSON");
    // checked here so every fault is named in one answer; the database holds the guide only to its outline
    const checked = validateGuide(guide);
    if (!checked.ok) {
      const shown = checked.errors.slice(0, ERRORS_SHOWN);
      const more = checked.errors.length - shown.length;
      throw new Error(`The guide was not stored. ${shown.map((s) => s.replace(/\.$/, "")).join(". ")}.${more > 0 ? ` And ${more} more.` : ""}`);
    }
    // Said here so it is not first heard from a failed render. What a render may read is decided again by the SQL
    // door and when the worker claims the job, on the job's own user and project; this is only the early word.
    const named = guide.set as Row;
    const people = Array.isArray(guide.people) ? (guide.people as Row[]) : [];
    const needsMarks = people.some((person) => typeof person.mark === "string" && person.mark);
    const set = await user.from("built_sets").select(needsMarks ? "id, name, plan_revision, plan" : "id, name, plan_revision").eq("id", named.id).eq("project_id", projectId).maybeSingle();
    if (set.error) throw new Error(set.error.message);
    if (!set.data) throw new Error("The guide was not stored. Its built set (set.id) was not found in this project.");
    if (set.data.plan_revision !== named.plan_revision) {
      throw new Error(`The guide was not stored. It says plan_revision ${String(named.plan_revision)} and the set's plan is at revision ${String(set.data.plan_revision)}. Read the plan as it is now (set_plan_get), check the move against it, and save the guide with that revision.`);
    }
    if (needsMarks) {
      for (const person of people) {
        if (typeof person.mark !== "string" || !person.mark) continue;
        const mark = markOf(set.data.plan, person.mark);
        if (!mark) throw new Error(`The guide was not stored. ${String(person.name)} names mark "${person.mark}", which is not a mark of this set's plan.`);
        if (person.at === undefined && Array.isArray(mark.at)) person.at = mark.at;
        if (person.heading === undefined && typeof mark.facing === "number") person.heading = mark.facing;
      }
    }
    const shot = await user.from("shots").select("id").eq("id", guide.shot_id).eq("project_id", projectId).maybeSingle();
    if (shot.error) throw new Error(shot.error.message);
    if (!shot.data) throw new Error("The guide was not stored. Its shot (shot_id) was not found in this project.");
    // A take card's take and its matte are assets of this project, and videos. Said here, early; the check that
    // decides what a worker is handed is made again when the job is claimed, on the job's own user and project.
    const cards = takeCardsOf(guide) as Row[];
    if (cards.length > 0) {
      const ids = [...new Set(cards.flatMap((card) => [lower(card.take_asset_id), lower(card.matte_asset_id)]))];
      const assets = await user.from("project_assets").select("id, asset_type").eq("project_id", projectId).in("id", ids);
      if (assets.error) throw new Error(assets.error.message);
      const typeOf = new Map<string, string>(((assets.data ?? []) as Row[]).map((a) => [lower(a.id), String(a.asset_type ?? "")]));
      for (const card of cards) {
        for (const role of ["take", "matte"] as const) {
          const id = lower(card[`${role}_asset_id`]);
          const type = typeOf.get(id);
          if (type === undefined) throw new Error(`The guide was not stored. ${String(card.name)}: its ${role} (${role}_asset_id ${id}) was not found in this project. A take card's take and its matte are each a video asset of this project: add the file to the project (avt_upload_asset), then name its id.`);
          if (!TAKE_TYPES.includes(type)) throw new Error(`The guide was not stored. ${String(card.name)}: its ${role} (${role}_asset_id ${id}) is not a video asset (it is ${type || "an asset with no type"}). A take card's take and its matte are each a video asset of this project.`);
        }
      }
    }
    const { data, error } = await user.rpc("save_shot_guide", { p_project_id: projectId, p_guide_id: guideId, p_name: guideName, p_spec: guide });
    if (error) throw new Error(error.message);
    const savedId = typeof data === "string" ? data : null;
    if (!savedId) throw new Error("the guide was stored but no guide id came back");
    const leftOut = leaveOutOf(guide) as string[];
    const read = await user.from("shot_guides").select("id, name, status, spec_revision").eq("id", savedId).maybeSingle();
    if (read.error) throw new Error(read.error.message);
    const row = (read.data ?? null) as Row | null;
    return {
      guide_id: savedId,
      name: row?.name ?? guideName,
      status: row?.status ?? "draft",
      spec_revision: row?.spec_revision ?? null,
      set: { id: set.data.id, name: set.data.name, plan_revision: set.data.plan_revision },
      counts: checked.counts,
      cost_usd: 0,
      // only for a guide that leaves objects out: what was stored, and where the names are checked
      ...(leftOut.length > 0
        ? { leaves_out: { names: leftOut, checked: "not yet: the names are held to the set's plan when the render is claimed. A name the plan does not have stops that job and is listed. Nothing else reads this list, and the plan is not changed." } }
        : {}),
      next: "Nothing is rendered yet. queue_shot_guide (guide_id) renders it on the Studio worker; shot_guide_get reads the result.",
    };
  }
  if (name === "queue_shot_guide") {
    const guideId = uuidArg(args, "guide_id", true) as string;
    // the door takes only a guide id: make sure it is a guide of this project before it is asked
    const found = await user.from("shot_guides").select("id, name, spec_revision, shot_id, set_id").eq("id", guideId).eq("project_id", projectId).maybeSingle();
    if (found.error) throw new Error(found.error.message);
    const guide = (found.data ?? null) as Row | null;
    if (!guide) throw new Error("shot guide not found in this project");
    const target = blenderWorkerIdOf(args.target_worker_id);
    const rpcArgs: Record<string, unknown> = { p_guide_id: guideId };
    if (target) rpcArgs.p_target_worker_id = target;
    const { data, error } = await user.rpc("queue_shot_guide", rpcArgs);
    if (error) throw new Error(error.message);
    const jobId = typeof data === "string" ? data : null;
    if (!jobId) throw new Error("the render was queued but no job id came back");
    return {
      guide_id: guideId,
      job_id: jobId,
      name: guide.name,
      spec_revision: guide.spec_revision,
      shot_id: guide.shot_id,
      set_id: guide.set_id,
      status: "queued",
      cost_usd: 0,
      next: "The Studio worker renders it. Read the result with shot_guide_get (guide_id), the job with avt_job_status (job_id). The result is a guide, not the final picture.",
    };
  }
  if (name === "shot_guide_get") {
    const only = uuidArg(args, "guide_id", false);
    const shotId = uuidArg(args, "shot_id", false);
    const withSpec = only !== null || args.with_spec === true;
    const withFrames = only !== null && args.with_frames === true;
    let query = user.from("shot_guides").select(`${COLUMNS}${withSpec ? ", spec" : ""}`).eq("project_id", projectId);
    if (only) query = query.eq("id", only);
    if (shotId) query = query.eq("shot_id", shotId);
    const guides = await query.order("created_at", { ascending: false }).limit(only ? 1 : LIST_MAX);
    if (guides.error) throw new Error(guides.error.message);
    const rows = (Array.isArray(guides.data) ? guides.data : []) as Row[];
    if (only && rows.length === 0) throw new Error("shot guide not found in this project");
    const jobIds = rows.map((row) => row.last_job_id).filter((id): id is string => typeof id === "string");
    const jobOf = new Map<string, Row>();
    if (jobIds.length > 0) {
      const jobs = await user.from("edit_renders").select("id, status, progress, error").in("id", jobIds);
      if (jobs.error) throw new Error(jobs.error.message);
      for (const job of (jobs.data ?? []) as Row[]) jobOf.set(lower(job.id), job);
    }
    const out = rows.map((row) => guideOut(row, typeof row.last_job_id === "string" ? (jobOf.get(lower(row.last_job_id)) ?? null) : null, withSpec, withFrames));
    if (only) return { project_id: projectId, guide: out[0] };
    return {
      project_id: projectId,
      guides: out,
      note: out.length === 0 ? "no shot guide yet: shot_guide_save stores one, queue_shot_guide renders it" : null,
    };
  }
  throw new Error(`unknown tool ${name}`);
}
