// This shot's crane. No preset library. $0. The Mac Studio worker runs the job.
import { CLOSE_UP_NOTE, appliedMove, cameraSummary, jobInputs, parseCrane, queueErrors, setWarning, subjectNote, withCarriedEntry, withInsideSet } from "../_shared/crane/move.ts";
import { gateJob, parseSkillSchema, type SkillPin } from "../_shared/skillGate.ts";
import { blenderWorkerIdOf } from "../_shared/blenderTarget.ts";

export const CRANE_TOOLS = [
  {
    name: "get_shot_crane",
    description:
      "Read this shot's crane move. Empty when nobody has set one. There is no preset and no c16 default. A close-up is allowed. If the plate is smaller than 4K, a tight push can look soft, and that soft close-up is the cinematic look. $0. Does not render.",
    inputSchema: {
      type: "object",
      properties: { shot_id: { type: "string" } },
      required: ["shot_id"],
    },
  },
  {
    name: "set_shot_crane",
    description:
      "Save this shot's crane move. Schema 2026-12-10a: a shot can name the camera its take was filmed with (camera_focal, camera_height, camera_tilt) and his size (fg_scale with fg_pivot_x, fg_pivot_y, fg_pivot_z, all four or none). All are optional and empty unless set; an empty one is the set's own (focal 1564.45, height 1 m, level, his card unscaled). The camera row, prow, has no stand-in: a shot with no prow is saved but not queued. camera_note in the result says the numbers a job will use. The aim lock slerps with ease-in-out and finishes when the blend ends. An empty blend in is 24 frames. An empty blend out holds through lock_to. lock_angle_cap is off unless set. Set it to limit the aim to that many times this move's own per-frame turn. Optional aids, off unless set, and not rules: keep_inside_set reports a zoom that would fill the set and does not change the move. lock_on adds aim only while it is on, at lock_x and lock_y (0 to 1, from the left and from the top), lock_follow 0 to 100, lock_from and lock_to, or lock_keys. subject_auto measures the face centre on the card and does not aim. lock_target_row and lock_target_col, or lock_target_u and lock_target_v, pick the point the lock uses. exit_from, exit_label, entry_from_shot, and carry_entry link one shot's ending speed into the next shot's start. The camera can travel past him. A leaves-the-set line is a warning, not a block. Nothing here is a preset. $0. Does not render.",
    inputSchema: {
      type: "object",
      properties: {
        shot_id: { type: "string" },
        keep_inside_set: {
          type: "boolean",
          description: "Optional aid. Off unless set. Reports a zoom that would fill the set. Does not change the move and does not render.",
        },
        lock_on: { type: "boolean", description: "Optional aim lock. Off unless set. Does not change keyframes or zoom." },
        lock_x: { type: "number", description: "Where the locked point sits across the frame, 0 at the left and 1 at the right. No default." },
        lock_y: { type: "number", description: "Where the locked point sits down the frame, 0 at the top and 1 at the bottom. No default." },
        lock_follow: { type: "number", description: "How strongly the aim follows, 0 to 100. 0 leaves the move alone." },
        lock_from: { type: "number", description: "Frame the aim lock starts. Before this frame it adds nothing." },
        lock_to: { type: "number", description: "Frame the aim lock lets go. After this frame it adds nothing." },
        lock_blend_in: { type: "number", description: "Frames to slerp from this frame's own unlocked aim onto the target, ease-in-out unless lock_ease says otherwise. Omit it for 24 frames. 0 is a deliberate snap." },
        lock_blend_out: { type: "number", description: "Frames to ease off the target before the lock ends. Omit it and the lock holds at full strength through lock_to. 0 snaps off." },
        lock_ease: { type: "string", description: "Ease of the blend in and the blend out: sine, linear, ease-in, ease-out, cubic, or snap. Omit it for sine, which eases in and out." },
        lock_angle_cap: { type: "number", description: "Optional. Off unless set. When set, the aim turns at most this many times the move's own per-frame turn during the blend. The blend still aims to finish on its frame count when this is empty." },
        lock_keys: { type: "array", items: { type: "object" }, description: "Aim keys: frame, x, y, follow, ease. The lock can hold, let go, and catch again." },
        lock_target_row: { type: "number", description: "Optional plate row the lock holds, pixels from the top. Overrides the face and subject_row for the aim only." },
        lock_target_col: { type: "number", description: "Optional plate column the lock holds, pixels from the left. Set it with lock_target_row." },
        lock_target_u: { type: "number", description: "Optional point across the card, 0 at the left and 1 at the right. Used when row and column are empty. Maps onto the 2160-wide plate." },
        lock_target_v: { type: "number", description: "Optional point down the card, 0 at the top and 1 at the bottom. Used with lock_target_u. Maps onto the 3840-tall plate." },
        subject_auto: { type: "boolean", description: "Measure the face centre on his card over the lock range when the job runs. Does not aim the camera. Does not guess a torso point if no face is found." },
        exit_from: { type: "number", description: "Frame the exit starts. The end speed is measured from here. No move is filled in." },
        exit_label: { type: "string", description: "A name for the exit, such as whip, push-through, pan-off, or fly-past. The name does not set numbers." },
        entry_from_shot: { type: "string", description: "The shot whose ending speed this one can start from." },
        entry_frames: { type: "number", description: "How many frames the carried speed runs before this shot's own end pose." },
        carry_entry: { type: "boolean", description: "Write that ending speed into this shot's start. Off unless set. Does not change the zoom." },
        move: { type: "object" },
        frames: { type: "number" },
        pct: { type: "number" },
        rise: { type: "number" },
        push: { type: "number" },
        side: { type: "number" },
        tilt: { type: "number" },
        pan: { type: "number" },
        ease: { type: "string" },
        zoom_start: { type: "number" },
        zoom_end: { type: "number" },
        zoom_row: { type: "number" },
        zoom_col: { type: "number" },
        dolly_zoom: { type: "boolean" },
        close_up: { type: "boolean" },
        prow: { type: "number", description: "The camera row of the still the set is built from, in rows of the 1080×1920 frame (terrace_set2.py --prow). Camera 6547's terrace is 926. It has no stand-in: a shot with no row is not queued." },
        camera_focal: { type: "number", description: "Optional. Focal length of the camera that filmed this shot's take, in pixels of the 1080×1920 frame (terrace_set2.py --F). Empty is the set's own, 1564.45 (camera 6547). Take 6550 is 782.225. 50 to 40000: a check against a slipped key, not a limit." },
        camera_height: { type: "number", description: "Optional. Height of that camera's lens above the floor, in metres (--H). Empty is the set's own, 1. Take 6550 is 0.2713. 0.01 to 50." },
        camera_tilt: { type: "number", description: "Optional. How far that camera's lens axis dips below level, in degrees (--tilt-cam); negative looks up. Empty is level. Take 6550 is -0.681. -89 to 89. This is the still camera's own tilt, not the move's tilt." },
        fg_scale: { type: "number", description: "Optional. His size: his whole card made this many times the size about the floor point (--fg-scale). Needs fg_pivot_x, fg_pivot_y and fg_pivot_z too: all four or none. No floor point is assumed. The locked shot c16 used 0.9." },
        fg_pivot_x: { type: "number", description: "The floor point his size is taken about, metres to the right of the still camera's lens." },
        fg_pivot_y: { type: "number", description: "The floor point, metres above the lens. The floor under a level camera is minus the camera height (c16: -1)." },
        fg_pivot_z: { type: "number", description: "The floor point, metres toward the camera from the lens. In front of the lens is negative (c16: -2.5414)." },
        interp: { type: "string" },
        soft_edge: { type: "number", description: "Optional. Draws the set's outline soft, in pixels of the set's still, 0 to 6. Empty or 0 is the hard cut. For a close lens zoom, where the hard cut shows as stair-steps behind him. It does not move the camera or change him." },
        cards: { type: "string" },
        cards_distance: { type: "number" },
        plate: { type: "string" },
        clean: { type: "string" },
        layers: { type: "string" },
        fg_dir: { type: "string", description: "Folder of his foreground card, a relative path under the Studio root." },
        fg_distance: { type: "number", description: "How far his card sits, in metres. 6547 is 2.2461." },
        subject_row: { type: "number", description: "His row on the plate, pixels from the top. Same grid as zoom_row. The 6547 plate is 3840 tall, principal row 1852." },
        subject_col: { type: "number", description: "His column on the plate, pixels from the left. Same grid as zoom_col. The 6547 plate is 2160 wide, principal column 1080." },
        subject3d_on: { type: "boolean", description: "Use a front-view relief on this shot (named a \"3D subject\" until 10 Dec 2026; the field names keep that name). Off unless set. His front take with depth. Not a full 3D model: there is nothing of his sides or back, so the camera cannot go around him. On Meditate B1 it held to about 12° of sideways travel and his robe smeared from about 17°. It lays his front take on the depth measured from his own takes, so a camera moving near the front view sees depth in him and not a flat card. His pixels are not redrawn and frame 1 is the same picture. It does not frame him or move the camera." },
        subject3d_id: { type: "string", description: "Which front-view relief: an id from get_subject_3d with status ready. Needs fg_dir." },
        subject3d_depth: { type: "number", description: "How deep he is. 0 is the flat card, 1 is as measured. Empty means 1. A keyframe may carry its own depth." },
        subject3d_smooth: { type: "number", description: "How much his depth is smoothed, as a share of his height, 0.002 to 0.08. Empty means 0.012. More is softer between his hands and his chest." },
        subject3d_setback: { type: "number", description: "How far his shins sit behind his card, metres. Empty means 0.08." },
        subject3d_head: { type: "number", description: "Where his head ends, as a share of his height from the top, 0 to 0.6. Down to there his head is one flat plane, so a close camera shows perspective and never a bent face. Empty finds it from his face on this shot's frames. 0 leaves his head rounded like his body." },
        subject3d_head_blend: { type: "number", description: "The height, as a share of his, over which the flat head eases into his chest, 0.02 to 0.5. Empty means 0.16. Shorter squeezes his collar when the camera is above him." },
        finish_on: { type: "boolean", description: "Finish the full render of this shot. Off unless set. Needs fg_dir and pct 200. After the scene, distance and card passes it brings the scene to his white, blurs the scene with the lens of the phone that shot him (more on a lens zoom), cleans his outline, darkens the corners a little and adds one film grain. His pixels are not redrawn and no gain is put on his colour; the corner darkening and the grain cover the whole picture, him included. A preview stays unfinished. The file is silent. This is the finish step only (the chain's step 11): it does not relight or grade him." },
        finish_f_stop: { type: "number", description: "Finish: the lens f-stop, 1 to 64. Empty means 11, as the Meditate chain ran it. The tool multiplies the blur by the lens zoom on each frame itself: send the lens's own f-stop, never one already divided by the zoom. The blur has a ceiling of 6 px, so a close, zoomed frame gets less than the lens model asks; the job log says on how many frames." },
        finish_grain: { type: "number", description: "Finish: film grain, its fine-grain reading in 8-bit levels at 4K, 0 to 8. Empty means 1.7, his take's own reading. 0 is none." },
        finish_vignette: { type: "number", description: "Finish: corner darkening of the whole picture, him included, before the grain, 0 to 0.6. Empty means 0.15. 0 is none." },
        finish_wrap: { type: "number", description: "Finish: share of the blurred scene screened onto his outline, 0 to 0.15. Empty means 0.15. More gave a pale rim." },
        finish_edge_tween: { type: "number", description: "Finish: pixels round his outline blended toward the next picture's matte, 0 to 24. Empty means 6." },
        finish_edge_colour: { type: "number", description: "Finish: pixels from inside him that colour his soft outline, 0 to 12. Empty means 3." },
        finish_edge_choke: { type: "number", description: "Finish: the matte's thin outer fringe dropped, 0 to 0.6. Empty means 0.15." },
        finish_ppm: { type: "number", description: "Finish: his take's pixels per metre at his face, at 4K, 300 to 10000. Empty means 1190 (camera 6547); another camera needs its own." },
        finish_scene_gain: { type: "array", items: { type: "number" }, description: "Finish: three gains (red, green, blue), 0.2 to 2, that bring the scene's white to his white, in linear light. Empty means 0.701, 0.724, 0.679 (the Meditate terrace to his white pillow); another plate needs its own." },
        keyframes: { type: "array", items: { type: "object" }, description: "Each key: frame, rise, push, side, tilt, pan, optional zoom, ease, and optional depth (the front-view relief's depth at that key)." },
      },
      required: ["shot_id"],
    },
  },
  {
    name: "queue_crane_preview",
    description:
      "Queue a silent preview of this shot's saved crane move on the Mac Studio. 540×960, every frame, 24 fps, one smooth clip. quick_check defaults off. $0. Does not spend. The plate and the layers have to be saved on the shot first.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        shot_id: { type: "string" },
        quick_check: { type: "boolean", description: "Optional. Off unless set. When true, paints one frame out of four instead of every frame." },
        target_worker_id: { type: "string", description: "Optional. Pin the preview to this worker id (AVT_WORKER_ID). Left out, the project default is used when one is set." },
      },
      required: ["project_id", "shot_id"],
    },
  },
  {
    name: "queue_crane_render",
    description:
      "Queue a full silent crane render of this shot's saved move on the Mac Studio. One frame step. Picture size is whatever the shot saved, including past 200 percent. $0. Does not spend.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        shot_id: { type: "string" },
        target_worker_id: { type: "string", description: "Optional. Pin the render to this worker id (AVT_WORKER_ID). Left out, the project default is used when one is set." },
      },
      required: ["project_id", "shot_id"],
    },
  },
] as const;

export const CRANE_TOOL_NAMES = CRANE_TOOLS.map((tool) => tool.name);

function shotId(args: Record<string, unknown>) {
  const id = typeof args.shot_id === "string" ? args.shot_id.trim() : "";
  if (!id) throw new Error("shot_id is required");
  return id;
}

function moveFromArgs(args: Record<string, unknown>) {
  const raw = args.move && typeof args.move === "object" && !Array.isArray(args.move) ? (args.move as Record<string, unknown>) : args;
  const parsed = parseCrane(raw);
  if (!parsed.ok) throw new Error(parsed.errors.join("; "));
  return appliedMove(parsed.move);
}

// deno-lint-ignore no-explicit-any
async function craneRefusal(user: any, projectId: string, shotId: string, inputs: Record<string, unknown>): Promise<string | null> {
  const listed = await user.from("project_skill_pins").select("skill_id, skill_version_id").eq("project_id", projectId);
  const pins = Array.isArray(listed?.data) ? listed.data as { skill_id: string; skill_version_id: string }[] : [];
  if (!pins.length) return null;
  const skills = await user.from("production_skills").select("id, slug");
  const versions = await user.from("production_skill_versions").select("id, parameter_schema");
  const slugOf = new Map<string, string>((Array.isArray(skills?.data) ? skills.data : []).map((row: { id: string; slug: string }) => [row.id, row.slug]));
  const schemaOf = new Map((Array.isArray(versions?.data) ? versions.data : []).map((row: { id: string; parameter_schema: unknown }) => [row.id, row.parameter_schema]));
  const loaded: SkillPin[] = pins.map((pin) => {
    const slug = slugOf.get(pin.skill_id) ?? "";
    return { slug, skill_version_id: pin.skill_version_id, schema: parseSkillSchema(schemaOf.get(pin.skill_version_id), slug) };
  });
  const settings = { ...inputs, method_id: "meditate-crane", shot_id: shotId };
  const gated = gateJob({ task: "crane-and-lens", skillVersionId: null, settings, pins: loaded, approvedOverride: false });
  return gated.ok ? null : gated.error;
}

// deno-lint-ignore no-explicit-any
async function readShot(user: any, id: string) {
  const { data, error } = await user.from("shots").select("id, project_id, shot_number, crane_json").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("shot not found");
  return data as { id: string; project_id: string; shot_number: number; crane_json: unknown };
}

// deno-lint-ignore no-explicit-any
export async function runCraneTool(user: any, name: string, args: Record<string, unknown>) {
  if (name === "get_shot_crane") {
    const row = await readShot(user, shotId(args));
    const parsed = parseCrane(row.crane_json);
    return { shot_id: row.id, project_id: row.project_id, shot_number: row.shot_number, move: parsed.move, errors: parsed.errors, note: CLOSE_UP_NOTE, set_warning: setWarning(parsed.move), subject_note: subjectNote(parsed.move), camera_note: cameraSummary(parsed.move) };
  }
  if (name === "set_shot_crane") {
    const id = shotId(args);
    let move = moveFromArgs(args);
    const wouldChange = args.keep_inside_set === true ? withInsideSet(move).insideReport : null;
    if (args.carry_entry === true) {
      const fromId = String(args.entry_from_shot ?? move.entryFromShot ?? "").trim();
      if (!fromId) throw new Error("entry_from_shot is required to carry an exit");
      if (fromId === id) throw new Error("a shot cannot carry its own exit");
      const other = await readShot(user, fromId);
      const source = parseCrane(other.crane_json);
      if (!source.ok) throw new Error(source.errors.join("; "));
      move = withCarriedEntry(source.move, { ...move, entryFromShot: fromId });
    }
    const { data, error } = await user.from("shots").update({ crane_json: move }).eq("id", id).select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("shot not found");
    const subject = move.subjectAuto
      ? "subject_auto is on. The Studio measures the face centre on the card when the job runs and writes it in the job log. A lock target, if set, is the point the aim uses. The camera is not aimed by the measurement."
      : subjectNote(move);
    return {
      shot_id: id,
      saved: true,
      move,
      lock_on: move.lockOn === true,
      note: CLOSE_UP_NOTE,
      set_warning: setWarning(move),
      subject_note: subject,
      camera_note: cameraSummary(move),
      would_change: wouldChange,
      inside_set_applied: false,
      carry_report: move.carryReport ?? null,
    };
  }
  if (name === "queue_crane_preview" || name === "queue_crane_render") {
    const id = shotId(args);
    const projectId = typeof args.project_id === "string" ? args.project_id.trim() : "";
    if (!projectId) throw new Error("project_id is required");
    const row = await readShot(user, id);
    const parsed = parseCrane(row.crane_json);
    if (!parsed.ok) throw new Error(parsed.errors.join("; "));
    const move = appliedMove(parsed.move);
    const preview = name === "queue_crane_preview";
    const problems = queueErrors(move, { preview });
    if (problems.length) throw new Error(problems.join("; "));
    const inputs = jobInputs(move, { preview, quickCheck: preview && args.quick_check === true });
    const refusal = await craneRefusal(user, projectId, id, inputs as Record<string, unknown>);
    if (refusal) throw new Error(refusal);
    const target = blenderWorkerIdOf(args.target_worker_id);
    const rpcArgs: Record<string, unknown> = {
      p_project_id: projectId,
      p_shot_id: id,
      p_method_id: "meditate-crane",
      p_preflight: { acknowledged: true, expectedUsd: 0, preview, note: CLOSE_UP_NOTE },
      p_inputs: inputs,
    };
    if (target) rpcArgs.p_target_worker_id = target;
    const { data, error } = await user.rpc("queue_blender_job", rpcArgs);
    if (error) throw new Error(error.message);
    return { job_id: data, preview, cost_usd: 0, shot_id: id, note: CLOSE_UP_NOTE, set_warning: setWarning(move), subject_note: subjectNote(move), camera_note: cameraSummary(move) };
  }
  throw new Error(`unknown tool ${name}`);
}
