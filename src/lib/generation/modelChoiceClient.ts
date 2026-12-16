import { supabase } from "@/lib/supabase";

export type ConfirmedModel = {
  id: string;
  shot_id: string | null;
  model: string;
  job_kind: string | null;
  confirmed_by: string;
  fendi_words: string | null;
};

type RowQuery = {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        is: (column: string, value: null) => Promise<{ data: ConfirmedModel[] | null; error: { message: string } | null }>;
      };
    };
  };
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
};

const db = supabase as unknown as RowQuery;

export async function loadConfirmedModels(projectId: string): Promise<{ ok: true; rows: ConfirmedModel[] } | { ok: false; error: string }> {
  if (import.meta.env.MODE === "test") return { ok: true, rows: [] };
  try {
    const { data, error } = await db
      .from("generation_model_choices")
      .select("id, shot_id, model, job_kind, confirmed_by, fendi_words")
      .eq("project_id", projectId)
      .is("superseded_at", null);
    if (error) return { ok: false, error: error.message };
    return { ok: true, rows: data ?? [] };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** The signed-in owner confirms. An agent session is refused by the database unless his words are sent, and this button does not send words. */
export async function confirmModelInApp(input: {
  projectId: string;
  shotId: string | null;
  model: string;
  jobKind: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (import.meta.env.MODE === "test") return { ok: false, error: "model confirmation is not sent from a unit test" };
  try {
    const { error } = await db.rpc("avt_record_generation_model", {
      p_project_id: input.projectId,
      p_model: input.model,
      p_shot_id: input.shotId,
      p_job_kind: input.jobKind,
      p_supersede: false,
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
