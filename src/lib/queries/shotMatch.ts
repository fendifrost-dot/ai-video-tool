import { supabase } from "@/lib/supabase";
import { documentSchema, type Group } from "@/lib/shotMatch/groups";

// Only replace the matching document the editor opened. A second tab, or a
// collaborator with a newer revision, must never silently lose their groups.
export async function saveLooks(
  projectId: string,
  variationId: string,
  previous: string | null,
  groups: Group[],
) {
  const doc = documentSchema.parse({ version: 1, revision: crypto.randomUUID(), groups });
  const query = supabase
    .from("video_variations")
    .update({ shot_match_json: doc })
    .eq("project_id", projectId)
    .eq("id", variationId);
  const { data, error } = await (
    previous ? query.eq("shot_match_json->>revision", previous) : query.is("shot_match_json", null)
  )
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data)
    throw new Error(
      "This variation changed in another tab or is unavailable. Reload before saving again.",
    );
  return doc;
}
