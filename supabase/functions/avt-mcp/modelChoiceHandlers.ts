// Read and record the model Fendi confirmed. Recording from an agent always
// requires his words and the time. The database function rejects an agent
// session that omits them. The owner's app session confirms without a quote.

import { OFFERED_GENERATION_MODELS, planModelChoiceRecord } from "../_shared/modelChoice.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type UserDb = {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        is: (column: string, value: null) => {
          order: (column: string, options: { ascending: boolean }) => Promise<{ data: unknown; error: { message: string } | null }>;
        };
      };
    };
  };
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
};

export const MODEL_CHOICE_TOOL_NAMES = ["avt_model_choice_get", "avt_model_choice_record"] as const;

export async function runModelChoiceTool(db: UserDb, name: string, args: Record<string, unknown>): Promise<unknown> {
  const projectId = typeof args.project_id === "string" ? args.project_id : "";
  if (!UUID.test(projectId)) throw new Error("project_id is required");
  if (name === "avt_model_choice_get") {
    const { data, error } = await db
      .from("generation_model_choices")
      .select("id, project_id, shot_id, model, job_kind, fendi_words, instructed_at, confirmed_by, created_at")
      .eq("project_id", projectId)
      .is("superseded_at", null)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const rows = Array.isArray(data) ? data : [];
    const shotId = typeof args.shot_id === "string" && UUID.test(args.shot_id) ? args.shot_id : null;
    const forShot = shotId ? rows.filter((row) => (row as { shot_id?: string | null }).shot_id === shotId) : [];
    return {
      project_id: projectId,
      shot_id: shotId,
      choices: rows,
      for_shot: forShot,
      offered: OFFERED_GENERATION_MODELS,
      ask: rows.length
        ? "A paid call must use one of these confirmed models. A different model goes back to Fendi first."
        : "No model is confirmed for this project. Ask Fendi which model to use before any paid generation, then record his words and the time.",
    };
  }
  if (name === "avt_model_choice_record") {
    const planned = planModelChoiceRecord({
      actor: "agent",
      model: args.model,
      jobKind: args.job_kind,
      fendiWords: args.fendi_words,
      instructedAt: args.instructed_at,
    });
    if (!planned.ok) throw new Error(planned.error);
    const shotId = args.shot_id == null || args.shot_id === "" ? null : args.shot_id;
    if (shotId != null && (typeof shotId !== "string" || !UUID.test(shotId))) throw new Error("shot_id, when sent, is a shots id");
    const { data, error } = await db.rpc("avt_record_generation_model", {
      p_project_id: projectId,
      p_model: planned.model,
      p_shot_id: shotId,
      p_job_kind: planned.jobKind,
      p_fendi_words: planned.fendiWords,
      p_instructed_at: planned.instructedAt,
      p_supersede: args.supersede === true,
    });
    if (error) throw new Error(error.message);
    return data;
  }
  throw new Error(`unknown tool ${name}`);
}
