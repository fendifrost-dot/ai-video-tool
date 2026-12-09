// A pinned skill is the method for that task. Locked settings must match.
// Free settings (a crane number, a frame, a lock aid) are not compared.
// An agent flag on the job is not an override. Only an approved request is.

export type SkillSchema = {
  method: string;
  locked: Record<string, string>;
  free: string[];
  required_checks: string[];
};

export type SkillPin = {
  slug: string;
  skill_version_id: string;
  schema: SkillSchema;
};

const ENTRY_TASK: Record<string, string> = {
  "meditate-crane": "crane-and-lens",
  "dress-clip": "face-preserving-clothing-swap",
  "his-take-in-a-built-plate": "his-take-in-built-plate",
  "lens_look.py": "lens-look",
  "replace_him_in_clip.py": "real-take-replaces-generated",
  "render_ursa_card.py": "ursa-hause-card",
};

export function parseSkillSchema(raw: unknown, slug: string): SkillSchema {
  const rec =
    raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const locked: Record<string, string> = {};
  const lockedRaw = rec.locked;
  if (lockedRaw && typeof lockedRaw === "object" && !Array.isArray(lockedRaw)) {
    for (const [key, value] of Object.entries(lockedRaw as Record<string, unknown>)) {
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean")
        locked[key] = String(value);
    }
  }
  const free = Array.isArray(rec.free)
    ? rec.free.filter((item): item is string => typeof item === "string")
    : [];
  const required = Array.isArray(rec.required_checks)
    ? rec.required_checks.filter((item): item is string => typeof item === "string")
    : [];
  return {
    method: typeof rec.method === "string" && rec.method.length > 0 ? rec.method : slug,
    locked,
    free,
    required_checks: required,
  };
}

export function taskForCall(
  functionName: string | null,
  settings: Record<string, unknown>,
): string | null {
  const named =
    typeof settings.task === "string" && settings.task.length > 0 ? settings.task : null;
  if (named) return named;
  const key = [settings.method_id, settings.function, settings.tool, functionName].find(
    (item) => typeof item === "string" && item.length > 0,
  ) as string | undefined;
  if (key && ENTRY_TASK[key]) return ENTRY_TASK[key];
  if (key === "montage-shot" && (settings.sync === "loose" || settings.mouth === "silent"))
    return "recipe-f-silent-broll";
  return null;
}

export function skillRefusal(slug: string, version: string, detail: string): string {
  return `This job leaves the pinned skill ${slug} (version ${version}). The rule is to use that skill and not change a locked setting. ${detail}`;
}

export function gateJob(input: {
  task: string | null;
  skillVersionId: string | null;
  settings: Record<string, unknown>;
  pins: readonly SkillPin[];
  approvedOverride: boolean;
}):
  | { ok: true; skill_version_id: string | null; settings: Record<string, unknown> }
  | { ok: false; error: string } {
  const task = input.task ?? taskForCall(null, input.settings);
  const pin = task ? input.pins.find((item) => item.slug === task) : undefined;
  if (!pin) return { ok: true, skill_version_id: input.skillVersionId, settings: input.settings };
  if (input.approvedOverride) {
    return {
      ok: true,
      skill_version_id: input.skillVersionId ?? pin.skill_version_id,
      settings: { ...input.settings, approved_override: pin.slug },
    };
  }
  if (input.skillVersionId && input.skillVersionId !== pin.skill_version_id) {
    return {
      ok: false,
      error: skillRefusal(
        pin.slug,
        pin.skill_version_id,
        `This job names skill version ${input.skillVersionId} instead of ${pin.skill_version_id}.`,
      ),
    };
  }
  for (const [key, expected] of Object.entries(pin.schema.locked)) {
    if (pin.schema.free.includes(key)) continue;
    if (!Object.prototype.hasOwnProperty.call(input.settings, key)) continue;
    const actual = input.settings[key];
    if (actual == null || actual === "") continue;
    if (String(actual) !== expected) {
      return {
        ok: false,
        error: skillRefusal(
          pin.slug,
          pin.skill_version_id,
          `Locked setting ${key} is ${expected}. This job says ${String(actual)}.`,
        ),
      };
    }
  }
  return {
    ok: true,
    skill_version_id: pin.skill_version_id,
    settings: { ...input.settings, pinned_skill_applied: pin.slug },
  };
}

export function missingChecks(
  required: readonly string[],
  passes: readonly { check_key: string; passed: boolean }[],
): string[] {
  return required.filter((key) => !passes.some((row) => row.check_key === key && row.passed));
}

export function approvalBlock(input: {
  slug: string;
  version: string;
  missing: readonly string[];
  requesterId: string | null;
  approverId: string;
}): string | null {
  if (input.requesterId && input.requesterId === input.approverId)
    return "The identity that did this work cannot approve it.";
  if (input.missing.length > 0) {
    return `This shot cannot be approved. The skill ${input.slug} (version ${input.version}) still needs a recorded pass for: ${input.missing.join(", ")}.`;
  }
  return null;
}
