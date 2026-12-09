// Load the pins for one call and refuse it before a provider is contacted.
import { gateJob, parseSkillSchema, taskForCall, type SkillPin } from "./skillGate.ts";

type Db = {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: unknown) => DbQuery;
    };
  };
};

type DbQuery = {
  eq: (column: string, value: unknown) => DbQuery;
  then: (
    resolve: (value: { data: unknown; error: { message: string } | null }) => unknown,
  ) => unknown;
};

function rows(result: {
  data?: unknown;
  error?: { message: string } | null;
}): Record<string, unknown>[] {
  if (result.error) throw new Error(result.error.message);
  return Array.isArray(result.data) ? (result.data as Record<string, unknown>[]) : [];
}

export async function refusalForCall(
  db: Db,
  userId: string,
  functionName: string,
  body: Record<string, unknown>,
): Promise<string | null> {
  const projectId =
    typeof body.projectId === "string"
      ? body.projectId
      : typeof body.project_id === "string"
        ? body.project_id
        : "";
  if (!projectId) return null;
  const settings = { ...body, function: functionName };
  const task = taskForCall(functionName, settings);
  if (!task) return null;
  const pinRows = rows(
    await db
      .from("project_skill_pins")
      .select("skill_id, skill_version_id")
      .eq("user_id", userId)
      .eq("project_id", projectId),
  );
  if (!pinRows.length) return null;
  const skillRows = rows(
    await db.from("production_skills").select("id, slug").eq("user_id", userId),
  );
  const versionRows = rows(
    await db.from("production_skill_versions").select("id, parameter_schema").eq("user_id", userId),
  );
  const slugOf = new Map(skillRows.map((row) => [String(row.id), String(row.slug ?? "")]));
  const schemaOf = new Map(versionRows.map((row) => [String(row.id), row.parameter_schema]));
  const pins: SkillPin[] = pinRows.map((pin) => {
    const slug = slugOf.get(String(pin.skill_id)) ?? "";
    return {
      slug,
      skill_version_id: String(pin.skill_version_id),
      schema: parseSkillSchema(schemaOf.get(String(pin.skill_version_id)), slug),
    };
  });
  const pin = pins.find((item) => item.slug === task);
  const shotId =
    typeof body.shotId === "string"
      ? body.shotId
      : typeof body.shot_id === "string"
        ? body.shot_id
        : "";
  let approvedOverride = false;
  if (pin && shotId) {
    const requests = rows(
      await db
        .from("skill_override_requests")
        .select("status, skill_version_id")
        .eq("user_id", userId)
        .eq("shot_id", shotId),
    );
    approvedOverride = requests.some(
      (row) => row.status === "approved" && row.skill_version_id === pin.skill_version_id,
    );
  }
  const gated = gateJob({ task, skillVersionId: null, settings, pins, approvedOverride });
  return gated.ok ? null : gated.error;
}
