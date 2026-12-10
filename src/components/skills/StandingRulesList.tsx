import { parseStandingRules, type StandingRule } from "../../../supabase/functions/_shared/assetFormats.ts";

/**
 * The owner's standing rules, read from the project rules document. A rule is shown whole:
 * what is out, what is in use, his sentence, the day he said it, and the page that keeps the record.
 * A list that does not read is said, never shown half.
 */
export function StandingRulesList({ raw }: { raw: unknown }) {
  if (raw === undefined || raw === null) return null;
  const parsed = parseStandingRules(raw);
  if (!parsed.ok) {
    return (
      <p className="text-sm text-destructive" data-testid="standing-rules-error">
        The standing rules stored for this project do not read: {parsed.error}.
      </p>
    );
  }
  if (parsed.value.length === 0) return null;
  return (
    <div className="space-y-3" data-testid="standing-rules">
      <h3 className="text-sm font-medium">Standing rules, in his words</h3>
      <ul className="space-y-3">
        {parsed.value.map((rule) => (
          <StandingRuleItem key={rule.id} rule={rule} />
        ))}
      </ul>
    </div>
  );
}

function StandingRuleItem({ rule }: { rule: StandingRule }) {
  return (
    <li className="rounded-md border border-border p-3 text-sm" data-testid="standing-rule" data-rule-id={rule.id}>
      <p className="font-medium">{rule.title}</p>
      <p className="mt-1">{rule.rule}</p>
      {rule.out.length > 0 && (
        <div className="mt-2" data-testid="standing-rule-out">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Not used</p>
          <ul className="list-disc pl-5">
            {rule.out.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}
      {rule.in_use.length > 0 && (
        <div className="mt-2" data-testid="standing-rule-in-use">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">In use</p>
          <ul className="list-disc pl-5">
            {rule.in_use.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}
      <blockquote className="mt-2 border-l-2 border-border pl-3 text-muted-foreground" data-testid="standing-rule-words">
        “{rule.his_words}”
      </blockquote>
      <p className="mt-1 text-xs text-muted-foreground">
        Said on {rule.said_on}
        {rule.page ? (
          <>
            . Record: <code>{rule.page}</code>
          </>
        ) : null}
      </p>
    </li>
  );
}
