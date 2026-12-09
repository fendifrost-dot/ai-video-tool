// This shot's crane. No preset library. $0. The Mac Studio worker runs the job.
import { CLOSE_UP_NOTE, appliedMove, jobInputs, parseCrane, queueErrors, setWarning, subjectNote, withInsideSet } from "../_shared/crane/move.ts";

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
      "Save this shot's crane move. keep_inside_set true applies the storyboard control Keep this close-up inside the set and returns drama_kept. Other fields, top-level or inside move: fg_dir (his card folder), fg_distance (metres), subject_row, subject_col, rise, push, side, tilt, pan, ease, frames, pct, zoom_start, zoom_end, zoom_row, zoom_col, close_up, dolly_zoom, keyframes. Ranges are wide. A deep push-in is stored, not clamped. $0. Does not render.",
    inputSchema: {
      type: "object",
      properties: {
        shot_id: { type: "string" },
        keep_inside_set: {
          type: "boolean",
          description: "Apply the storyboard control Keep this close-up inside the set. Keeps the rise and the tilt, raises the zoom until the set fills every frame, and returns drama_kept. Does not render.",
        },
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
        prow: { type: "number" },
        interp: { type: "string" },
        cards: { type: "string" },
        cards_distance: { type: "number" },
        plate: { type: "string" },
        clean: { type: "string" },
        layers: { type: "string" },
        fg_dir: { type: "string", description: "Folder of his foreground card, a relative path under the Studio root." },
        fg_distance: { type: "number", description: "How far his card sits, in metres. 6547 is 2.2461." },
        subject_row: { type: "number", description: "His row on the plate, pixels from the top. Same grid as zoom_row. The 6547 plate is 3840 tall, principal row 1852." },
        subject_col: { type: "number", description: "His column on the plate, pixels from the left. Same grid as zoom_col. The 6547 plate is 2160 wide, principal column 1080." },
        keyframes: { type: "array", items: { type: "object" } },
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
      properties: { project_id: { type: "string" }, shot_id: { type: "string" } },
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
    return { shot_id: row.id, project_id: row.project_id, shot_number: row.shot_number, move: parsed.move, errors: parsed.errors, note: CLOSE_UP_NOTE, set_warning: setWarning(parsed.move), subject_note: subjectNote(parsed.move) };
  }
  if (name === "set_shot_crane") {
    const id = shotId(args);
    let move = moveFromArgs(args);
    if (args.keep_inside_set === true) move = withInsideSet(move);
    const { data, error } = await user.from("shots").update({ crane_json: move }).eq("id", id).select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("shot not found");
    return { shot_id: id, move, note: CLOSE_UP_NOTE, set_warning: setWarning(move), subject_note: subjectNote(move), drama_kept: move.insideReport ?? null };
  }
  if (name === "queue_crane_preview" || name === "queue_crane_render") {
    const id = shotId(args);
    const projectId = typeof args.project_id === "string" ? args.project_id.trim() : "";
    if (!projectId) throw new Error("project_id is required");
    const row = await readShot(user, id);
    const parsed = parseCrane(row.crane_json);
    if (!parsed.ok) throw new Error(parsed.errors.join("; "));
    const move = appliedMove(parsed.move);
    const problems = queueErrors(move);
    if (problems.length) throw new Error(problems.join("; "));
    const preview = name === "queue_crane_preview";
    const inputs = jobInputs(move, { preview, quickCheck: preview && args.quick_check === true });
    const { data, error } = await user.rpc("queue_blender_job", {
      p_project_id: projectId,
      p_shot_id: id,
      p_method_id: "meditate-crane",
      p_preflight: { acknowledged: true, expectedUsd: 0, preview, note: CLOSE_UP_NOTE },
      p_inputs: inputs,
    });
    if (error) throw new Error(error.message);
    return { job_id: data, preview, cost_usd: 0, shot_id: id, note: CLOSE_UP_NOTE, set_warning: setWarning(move), subject_note: subjectNote(move) };
  }
  throw new Error(`unknown tool ${name}`);
}
