import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";

type Pin = { skill_id: string; skill_version_id: string; pinned_at: string };
type Skill = { id: string; slug: string; name: string; summary: string | null };
type Version = {
  id: string;
  skill_id: string;
  status: string;
  is_current: boolean;
  instructions: string | null;
};
type Shot = {
  id: string;
  shot_number: number | null;
  override_json: { skill_override?: { note?: string; at?: string } } | null;
};

async function loadMethods(projectId: string) {
  const [pins, skills, versions, assets, shots] = await Promise.all([
    supabase
      .from("project_skill_pins")
      .select("skill_id, skill_version_id, pinned_at")
      .eq("project_id", projectId),
    supabase.from("production_skills").select("id, slug, name, summary"),
    supabase
      .from("production_skill_versions")
      .select("id, skill_id, status, is_current, instructions"),
    supabase
      .from("project_assets")
      .select("metadata_json, tags, version_number")
      .eq("project_id", projectId)
      .contains("metadata_json", { format: "avt.project_rules" })
      .order("version_number", { ascending: false })
      .limit(8),
    supabase
      .from("shots")
      .select("id, shot_number, override_json")
      .eq("project_id", projectId)
      .order("shot_number", { ascending: true })
      .limit(200),
  ]);
  const rulesRow = (assets.data ?? []).find(
    (row) => !((row.tags as string[] | null) ?? []).includes("superseded"),
  );
  const document =
    (rulesRow?.metadata_json as { document?: Record<string, unknown> } | null)?.document ?? null;
  return {
    pins: (pins.data ?? []) as Pin[],
    skills: (skills.data ?? []) as Skill[],
    versions: (versions.data ?? []) as Version[],
    rules: document,
    shots: (shots.data ?? []) as Shot[],
  };
}

export function ApprovedMethodsPanel({
  projectId,
  compact = false,
}: {
  projectId: string;
  compact?: boolean;
}) {
  const query = useQuery({
    queryKey: ["approved-methods", projectId],
    queryFn: () => loadMethods(projectId),
  });
  const client = useQueryClient();
  const [shotId, setShotId] = useState("");
  const [note, setNote] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const shot = query.data?.shots.find((row) => row.id === shotId);
      if (!shot || note.trim() === "")
        throw new Error("Pick a shot and write why this one departs from the skill.");
      const prior =
        shot.override_json &&
        typeof shot.override_json === "object" &&
        !Array.isArray(shot.override_json)
          ? shot.override_json
          : {};
      const { error } = await supabase
        .from("shots")
        .update({
          override_json: {
            ...prior,
            skill_override: { at: new Date().toISOString(), note: note.trim(), by: "Fendi" },
          },
        })
        .eq("id", shot.id);
      if (error) throw error;
    },
    onSuccess: () => {
      setNote("");
      void client.invalidateQueries({ queryKey: ["approved-methods", projectId] });
    },
  });
  if (query.isLoading)
    return <p className="text-sm text-muted-foreground">Loading approved methods…</p>;
  if (query.error)
    return <p className="text-sm text-destructive">The approved methods could not be read.</p>;
  const data = query.data!;
  const byId = new Map(data.skills.map((skill) => [skill.id, skill]));
  const versionById = new Map(data.versions.map((version) => [version.id, version]));
  const pinnedIds = new Set(data.pins.map((pin) => pin.skill_id));
  const drafts = data.skills.filter(
    (skill) =>
      !pinnedIds.has(skill.id) &&
      data.versions.some((version) => version.skill_id === skill.id && version.status === "draft"),
  );
  const overrides = data.shots.filter((shot) => shot.override_json?.skill_override);
  const rule =
    typeof data.rules?.method_rule === "string"
      ? data.rules.method_rule
      : "When a task has a pinned skill, use that skill. Do not deviate. Creative numbers on a shot stay that shot's own.";
  return (
    <section className="space-y-4 rounded-md border border-border p-4">
      {!compact && (
        <PageHeader
          title="Approved methods"
          subtitle="A pinned skill is the method for that task. Shot numbers are not part of the skill."
        />
      )}
      {compact && <h2 className="text-sm font-medium">Approved methods</h2>}
      <p className="text-sm text-muted-foreground">{rule}</p>
      <ul className="space-y-2 text-sm">
        {data.pins.length === 0 && <li>No skill is pinned on this project yet.</li>}
        {data.pins.map((pin) => {
          const skill = byId.get(pin.skill_id);
          const version = versionById.get(pin.skill_version_id);
          return (
            <li key={pin.skill_version_id}>
              <span className="font-medium">{skill?.name ?? pin.skill_id}</span>
              <span className="text-muted-foreground">
                {" "}
                · {skill?.slug} · {version?.status ?? "pinned"}
              </span>
              {skill?.summary && (
                <span className="block text-muted-foreground">{skill.summary}</span>
              )}
            </li>
          );
        })}
      </ul>
      {drafts.length > 0 && (
        <div className="text-sm">
          <p className="font-medium">Drafts, not the method yet</p>
          <ul className="text-muted-foreground">
            {drafts.map((skill) => (
              <li key={skill.id}>{skill.name}</li>
            ))}
          </ul>
        </div>
      )}
      {overrides.length > 0 && (
        <div className="text-sm">
          <p className="font-medium">Overrides on this project</p>
          <ul>
            {overrides.map((shot) => (
              <li key={shot.id}>
                Shot {shot.shot_number ?? "?"}: {shot.override_json?.skill_override?.note}
              </li>
            ))}
          </ul>
        </div>
      )}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <label className="text-xs">
          Shot
          <select
            className="mt-1 block h-8 rounded-md border border-border bg-background px-2 text-xs"
            value={shotId}
            onChange={(event) => setShotId(event.target.value)}
          >
            <option value="">Choose</option>
            {data.shots.map((shot) => (
              <option key={shot.id} value={shot.id}>
                Shot {shot.shot_number ?? shot.id.slice(0, 8)}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-64 flex-1 text-xs">
          Why this shot leaves the skill
          <input
            className="mt-1 h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        <Button type="submit" size="sm" disabled={save.isPending}>
          Log override
        </Button>
      </form>
      {save.error && (
        <p className="text-xs text-destructive">
          {save.error instanceof Error ? save.error.message : "The override was not saved."}
        </p>
      )}
    </section>
  );
}

export default function ApprovedMethodsPage({ projectId }: { projectId: string }) {
  return <ApprovedMethodsPanel projectId={projectId} />;
}
