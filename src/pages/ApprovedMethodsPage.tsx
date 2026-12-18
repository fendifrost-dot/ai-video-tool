import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/AppShell";
import { SkillAuditPanel } from "@/components/skills/SkillAuditPanel";
import { Button } from "@/components/ui/button";
import { buildSkillAuditViews } from "@/lib/skills/skillAuditView";
import { supabase } from "@/lib/supabase";
import { StandingRulesList } from "@/components/skills/StandingRulesList";

type Pin = { skill_id: string; skill_version_id: string; pinned_at: string };
type Skill = { id: string; slug: string; name: string; summary: string | null };
type Version = {
  id: string;
  skill_id: string;
  status: string;
  is_current: boolean;
  instructions: string | null;
};
type Shot = { id: string; shot_number: number | null };
type RequestRow = {
  id: string;
  shot_id: string;
  status: string;
  reason: string;
  display: string | null;
  requester_label: string;
};
type Credential = { id: string; label: string };

type LooseFrom = {
  select: (columns: string) => {
    eq: (
      column: string,
      value: string,
    ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  };
  insert: (row: object) => PromiseLike<{ error: { message: string } | null }>;
  delete: () => {
    eq: (column: string, value: string) => PromiseLike<{ error: { message: string } | null }>;
  };
};

const loose = supabase as unknown as {
  from: (table: string) => LooseFrom;
  rpc: (fn: string, args: object) => Promise<{ error: { message: string } | null }>;
};

async function loadMethods(projectId: string) {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id ?? "";
  const [pins, skills, versions, assets, shots, requests, approvers, credentials] =
    await Promise.all([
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
        .select("id, shot_number")
        .eq("project_id", projectId)
        .order("shot_number", { ascending: true })
        .limit(200),
      loose
        .from("skill_override_requests")
        .select("id, shot_id, status, reason, display, requester_label")
        .eq("project_id", projectId),
      loose.from("skill_approvers").select("credential_id").eq("owner_user_id", userId),
      loose.from("batch_credentials").select("id, label").eq("owner_user_id", userId),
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
    requests: requests.error ? [] : ((requests.data ?? []) as RequestRow[]),
    approverIds: approvers.error
      ? []
      : ((approvers.data ?? []) as { credential_id: string }[]).map((row) => row.credential_id),
    credentials: credentials.error ? [] : ((credentials.data ?? []) as Credential[]),
    userId,
    review: await loadSkillReview(userId, (skills.data ?? []) as Skill[]),
  };
}

async function loadSkillReview(userId: string, skills: Skill[]) {
  if (!userId) return { views: [], error: null as string | null };
  const [versions, audits] = await Promise.all([
    loose
      .from("production_skill_versions")
      .select("id, skill_id, version_number, status, instructions, evidence, method_settings, free_settings, published_before_audit")
      .eq("user_id", userId),
    loose
      .from("skill_method_audits")
      .select("skill_version_id, result, matched, differed, missing, summary, created_at")
      .eq("user_id", userId),
  ]);
  if (versions.error || audits.error) {
    return { views: [], error: "The skill review could not be read." };
  }
  return {
    views: buildSkillAuditViews({
      skills,
      versions: (versions.data ?? []) as Parameters<typeof buildSkillAuditViews>[0]["versions"],
      audits: (audits.data ?? []) as Parameters<typeof buildSkillAuditViews>[0]["audits"],
    }),
    error: null as string | null,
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
  const approve = useMutation({
    mutationFn: async (requestId: string) => {
      const { error } = await loose.rpc("approve_skill_override", {
        p_request_id: requestId,
        p_fendi_words: null,
        p_instructed_at: null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: ["approved-methods", projectId] }),
  });
  const approveSkill = useMutation({
    mutationFn: async (versionId: string) => {
      const { error } = await loose.rpc("approve_skill_method", {
        p_version_id: versionId,
        p_fendi_words: null,
        p_instructed_at: null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: ["approved-methods", projectId] }),
  });
  const toggleApprover = useMutation({
    mutationFn: async (credential: Credential) => {
      const on = query.data?.approverIds.includes(credential.id);
      const result = on
        ? await loose.from("skill_approvers").delete().eq("credential_id", credential.id)
        : await loose
            .from("skill_approvers")
            .insert({ owner_user_id: query.data?.userId, credential_id: credential.id });
      if (result.error) throw new Error(result.error.message);
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: ["approved-methods", projectId] }),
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
      <StandingRulesList raw={data.rules?.standing_rules} />
      <SkillAuditPanel
        views={data.review.views}
        compact={compact}
        projectId={projectId}
        pending={approveSkill.isPending}
        error={
          approveSkill.error instanceof Error
            ? approveSkill.error.message
            : data.review.error
        }
        onApprove={(versionId) => approveSkill.mutate(versionId)}
      />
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
      <div className="text-sm">
        <p className="font-medium">Overrides</p>
        {data.requests.length === 0 && (
          <p className="text-muted-foreground">No one has asked to leave a skill on a shot.</p>
        )}
        <ul className="space-y-2">
          {data.requests.map((request) => {
            const shot = data.shots.find((row) => row.id === request.shot_id);
            return (
              <li key={request.id}>
                <span>
                  Shot {shot?.shot_number ?? "?"}:{" "}
                  {request.status === "approved"
                    ? request.display
                    : `${request.requester_label} asked — ${request.reason}`}
                </span>
                {request.status === "requested" && (
                  <Button
                    type="button"
                    size="sm"
                    className="ml-2"
                    disabled={approve.isPending}
                    onClick={() => approve.mutate(request.id)}
                  >
                    Approve
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {approve.error && (
          <p className="text-xs text-destructive">
            {approve.error instanceof Error ? approve.error.message : "The approval was not saved."}
          </p>
        )}
      </div>
      {!compact && (
        <div className="text-sm">
          <p className="font-medium">Designated approvers</p>
          <p className="text-muted-foreground">
            Fendi chooses these. An agent cannot add itself. A designated approver may approve an
            audited skill (including one they audited) only with his exact words. The author of a
            draft still cannot approve it.
          </p>
          <ul>
            {data.credentials.map((credential) => (
              <li key={credential.id}>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={data.approverIds.includes(credential.id)}
                    onChange={() => toggleApprover.mutate(credential)}
                  />
                  {credential.label}
                </label>
              </li>
            ))}
          </ul>
          {toggleApprover.error && (
            <p className="text-xs text-destructive">
              {toggleApprover.error instanceof Error
                ? toggleApprover.error.message
                : "The list was not saved."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export default function ApprovedMethodsPage({ projectId }: { projectId: string }) {
  return <ApprovedMethodsPanel projectId={projectId} />;
}
