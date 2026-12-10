import { Button } from "@/components/ui/button";
import type { SkillAuditView } from "@/lib/skills/skillAuditView";

export function SkillAuditPanel({
  views,
  compact = false,
  projectId,
  pending = false,
  error,
  onApprove,
}: {
  views: SkillAuditView[];
  compact?: boolean;
  projectId: string;
  pending?: boolean;
  error?: string | null;
  onApprove: (versionId: string) => void;
}) {
  const shown = compact ? views.filter((view) => view.canApprove) : views;
  return (
    <div className="space-y-3 text-sm" data-testid="skill-audit-panel">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-medium">Skills</p>
        {compact && (
          <a className="text-muted-foreground underline" href={`/projects/${projectId}/methods`}>
            Skill page
          </a>
        )}
      </div>
      {error && <p className="text-destructive">{error}</p>}
      {shown.length === 0 && (
        <p className="text-muted-foreground">
          {compact ? "No skill is waiting for you to approve." : "No skill versions yet."}
        </p>
      )}
      <ul className="space-y-3">
        {shown.map((view) => (
          <li key={view.id} className="space-y-1 rounded-md border border-border p-3" data-testid={`skill-${view.id}`}>
            <p>
              <span className="font-medium">{view.name}</span>
              <span className="text-muted-foreground">
                {" "}
                · {view.slug} · v{view.versionNumber} · {view.statusLabel}
              </span>
            </p>
            {view.legacy && (
              <p className="text-muted-foreground">Published before audits. It stays the current method.</p>
            )}
            {!compact && (
              <>
                <p data-testid="skill-evidence">{view.evidenceText}</p>
                <p className="text-muted-foreground">Method: {view.methodText}</p>
                <p className="text-muted-foreground">Per shot, not part of the method: {view.freeText}</p>
                {view.instructions && <p className="whitespace-pre-wrap">{view.instructions}</p>}
              </>
            )}
            {view.summary && (
              <p data-testid="skill-summary">
                {view.auditResult === "fail" ? "The review found a problem. " : "Review for you: "}
                {view.summary}
              </p>
            )}
            {!compact && (view.matched.length > 0 || view.differed.length > 0 || view.missing.length > 0) && (
              <div data-testid="skill-diff" className="space-y-1 text-muted-foreground">
                {view.matched.length > 0 && <p>Matched: {view.matched.map((row) => row.item).join(", ")}</p>}
                {view.differed.map((row) => (
                  <p key={row.item}>
                    Differed: {row.item} — draft says {row.draft || "nothing"}, the job says {row.recorded || "nothing"}
                  </p>
                ))}
                {view.missing.map((row) => (
                  <p key={row.item}>Missing: {row.item}{row.detail ? ` — ${row.detail}` : ""}</p>
                ))}
              </div>
            )}
            {view.canApprove && (
              <Button type="button" size="sm" disabled={pending} onClick={() => onApprove(view.id)}>
                Approve
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
