export type SkillAuditView = {
  id: string;
  name: string;
  slug: string;
  versionNumber: number;
  statusLabel: string;
  canApprove: boolean;
  legacy: boolean;
  instructions: string;
  evidenceText: string;
  methodText: string;
  freeText: string;
  summary: string | null;
  auditResult: string | null;
  matched: { item: string; detail: string }[];
  differed: { item: string; draft: string; recorded: string }[];
  missing: { item: string; detail: string }[];
};

type VersionRow = {
  id: string;
  skill_id: string;
  version_number?: number | null;
  status?: string | null;
  instructions?: string | null;
  evidence?: { render_ids?: string[]; job_ids?: string[]; asset_ids?: string[] } | null;
  method_settings?: Record<string, unknown> | null;
  free_settings?: string[] | null;
  published_before_audit?: boolean | null;
};

type AuditRow = {
  skill_version_id: string;
  result?: string | null;
  summary?: string | null;
  matched?: unknown;
  differed?: unknown;
  missing?: unknown;
  created_at?: string | null;
};

export function skillStatusLabel(version: { status?: string | null; published_before_audit?: boolean | null }): string {
  if (version.published_before_audit && version.status === "published") return "Published before audits";
  if (version.status === "published") return "Published";
  if (version.status === "approved") return "Approved";
  if (version.status === "audited") return "Audited";
  return "Draft";
}

function textList(value: unknown): string {
  if (!Array.isArray(value) || value.length === 0) return "none";
  return value.filter((item) => typeof item === "string").join(", ") || "none";
}

function entries(raw: unknown): { item: string; draft: string; recorded: string; detail: string }[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    if (typeof row.item !== "string") return [];
    return [{
      item: row.item,
      draft: row.draft === undefined || row.draft === null ? "" : String(row.draft),
      recorded: row.recorded === undefined || row.recorded === null ? "" : String(row.recorded),
      detail: typeof row.detail === "string" ? row.detail : "",
    }];
  });
}

function evidenceText(evidence: VersionRow["evidence"]): string {
  const renders = evidence?.render_ids ?? [];
  const jobs = evidence?.job_ids ?? [];
  const assets = evidence?.asset_ids ?? [];
  if (renders.length + jobs.length === 0 || assets.length === 0) {
    return "No evidence yet. This draft cannot be published.";
  }
  const parts = [`Assets: ${assets.join(", ")}`];
  if (renders.length) parts.unshift(`Renders: ${renders.join(", ")}`);
  if (jobs.length) parts.unshift(`Jobs: ${jobs.join(", ")}`);
  return parts.join(" · ");
}

function methodText(settings: Record<string, unknown> | null | undefined): string {
  if (!settings) return "No method settings.";
  const lines = Object.entries(settings).map(([key, value]) => `${key}: ${String(value)}`);
  return lines.length ? lines.join(", ") : "No method settings.";
}

export function buildSkillAuditViews(input: {
  skills: { id: string; slug: string; name: string }[];
  versions: VersionRow[];
  audits: AuditRow[];
}): SkillAuditView[] {
  const bySkill = new Map(input.skills.map((skill) => [skill.id, skill]));
  const views = input.versions.map((version) => {
    const skill = bySkill.get(version.skill_id);
    const audits = input.audits
      .filter((row) => row.skill_version_id === version.id)
      .sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
    const latest = audits.at(-1) ?? null;
    const statusLabel = skillStatusLabel(version);
    const legacy = statusLabel === "Published before audits";
    return {
      id: version.id,
      name: skill?.name ?? "Skill",
      slug: skill?.slug ?? "",
      versionNumber: version.version_number ?? 1,
      statusLabel,
      canApprove: statusLabel === "Audited",
      legacy,
      instructions: version.instructions ?? "",
      evidenceText: evidenceText(version.evidence),
      methodText: methodText(version.method_settings),
      freeText: textList(version.free_settings),
      summary: latest?.summary ?? null,
      auditResult: latest?.result ?? null,
      matched: entries(latest?.matched).map((row) => ({ item: row.item, detail: row.detail || row.recorded })),
      differed: entries(latest?.differed).map((row) => ({ item: row.item, draft: row.draft, recorded: row.recorded })),
      missing: entries(latest?.missing).map((row) => ({ item: row.item, detail: row.detail })),
    };
  });
  const rank = (label: string) => {
    if (label === "Audited") return 0;
    if (label === "Approved") return 1;
    if (label === "Draft") return 2;
    if (label === "Published") return 3;
    return 4;
  };
  return views.sort((a, b) => rank(a.statusLabel) - rank(b.statusLabel) || a.name.localeCompare(b.name));
}
