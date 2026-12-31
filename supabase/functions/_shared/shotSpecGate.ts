// Hard gate: a generation, edit, extend, i2v, fire_sim or provider call for a
// shot runs only when the caller passes the current shot spec id and hash.
// Regenerations and retries are included. Dry runs are included.

import { specGateMessage, SPEC_GATE_ERROR } from "./shotSpec.ts";

export type SpecGateCall = {
  projectId: string | null;
  shotId: string | null;
  specId: string | null;
  specHash: string | null;
  dryRun: boolean;
};

export type CurrentSpec = {
  id: string;
  spec_hash: string;
  spec_revision: number;
  stale: boolean;
  shot_id: string | null;
  cut_number: number;
};

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const t = value.trim();
  return t ? t : null;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Spec fields may sit on the call, inside settings, or inside metadata_json. */
function specSources(body: Record<string, unknown> | null): Record<string, unknown>[] {
  const b = body ?? {};
  return [b, record(b.settings), record(b.metadata_json)];
}

function firstText(sources: Record<string, unknown>[], keys: string[]): string | null {
  for (const source of sources) {
    for (const key of keys) {
      const value = text(source[key]);
      if (value) return value;
    }
  }
  return null;
}

export function specGateCallFromBody(body: Record<string, unknown> | null, projectId: string | null, shotId: string | null): SpecGateCall {
  const b = body ?? {};
  const sources = specSources(body);
  return {
    projectId: projectId ?? text(b.projectId) ?? text(b.project_id) ?? text(b.avt_project_id),
    shotId: shotId ?? text(b.shotId) ?? text(b.shot_id) ?? text(b.avt_shot_id),
    specId: firstText(sources, ["shot_spec_id", "shotSpecId"]),
    specHash: firstText(sources, ["shot_spec_hash", "shotSpecHash"]),
    dryRun: b.dryRun === true || b.dry_run === true,
  };
}

export function preflightIdFrom(body: Record<string, unknown> | null): string | null {
  return firstText(specSources(body), ["preflight_id", "shot_spec_preflight_id", "preflightId"]);
}

/** An import may land only with the current spec. A missing preflight is allowed through and flagged. */
export function decideImportGate(
  call: SpecGateCall,
  current: CurrentSpec | null,
  preflight: { id: string; spec_hash: string; shot_spec_id: string } | null,
  preflightId: string | null,
): { ok: true; flagged: boolean; flag: string | null } | { ok: false; detail: string } {
  const decided = decideSpecGate(call, current);
  if (!decided.ok) return decided;
  if (!preflightId) {
    return { ok: true, flagged: true, flag: "import has no shot spec preflight; call avt_shot_spec_preflight before an external generation" };
  }
  if (!preflight || preflight.id !== preflightId) {
    return { ok: true, flagged: true, flag: "preflight id was not found" };
  }
  if (preflight.spec_hash !== call.specHash || preflight.shot_spec_id !== call.specId) {
    return { ok: true, flagged: true, flag: "preflight does not match the current shot spec hash" };
  }
  return { ok: true, flagged: false, flag: null };
}

export function clipImportNeedsGate(bucket: unknown, shotId: unknown, contentType?: unknown, path?: unknown): boolean {
  if (typeof shotId === "string" && shotId.length > 0) return true;
  if (bucket !== "project-clips") return false;
  const type = typeof contentType === "string" ? contentType : "";
  const name = typeof path === "string" ? path : "";
  return type.startsWith("video/") || /\.(mp4|mov|webm|mkv)$/i.test(name);
}

export function specFieldsFromBody(body: Record<string, unknown> | null | undefined): { shot_spec_id: string | null; shot_spec_hash: string | null; preflight_id: string | null } {
  return specFromPayload(body);
}

export function specFromPayload(payload: Record<string, unknown> | null | undefined): { shot_spec_id: string | null; shot_spec_hash: string | null; preflight_id: string | null } {
  const sources = specSources(payload ?? {});
  return {
    shot_spec_id: firstText(sources, ["shot_spec_id", "shotSpecId"]),
    shot_spec_hash: firstText(sources, ["shot_spec_hash", "shotSpecHash"]),
    preflight_id: firstText(sources, ["preflight_id", "shot_spec_preflight_id", "preflightId"]),
  };
}

export function decideSpecGate(call: SpecGateCall, current: CurrentSpec | null): { ok: true } | { ok: false; detail: string } {
  if (!call.shotId && !call.specId) {
    return { ok: false, detail: specGateMessage("This generation names no shot spec.") };
  }
  if (!call.specId || !call.specHash) {
    return { ok: false, detail: specGateMessage("This generation did not pass the shot spec it read.") };
  }
  if (!current) {
    return { ok: false, detail: specGateMessage("No current shot spec was found for that id.") };
  }
  if (current.stale) {
    return { ok: false, detail: specGateMessage("That shot spec is stale.") };
  }
  if (current.id !== call.specId) {
    return { ok: false, detail: specGateMessage("shot_spec_id does not match the current spec.") };
  }
  if (current.spec_hash !== call.specHash) {
    return { ok: false, detail: specGateMessage("shot_spec_hash is stale or does not match the current spec.") };
  }
  if (call.shotId && current.shot_id && current.shot_id !== call.shotId) {
    return { ok: false, detail: specGateMessage("That spec is not for this shot.") };
  }
  return { ok: true };
}

export function specGateRefusalBody(detail: string): Record<string, unknown> {
  return {
    ok: false,
    error: SPEC_GATE_ERROR,
    errorCode: "SHOT_SPEC_REQUIRED",
    errorMessage: detail,
    detail,
    billed: false,
    spec_tool: "avt_shot_spec_get",
  };
}

type SpecQuery = {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        maybeSingle: () => Promise<{ data: unknown; error: { message: string } | null }>;
      };
    };
  };
};

export async function blockWithoutCurrentSpec(
  db: SpecQuery,
  call: SpecGateCall,
): Promise<{ status: number; body: Record<string, unknown> } | null> {
  const decidedMissing = decideSpecGate(call, call.specId ? { id: call.specId, spec_hash: call.specHash ?? "", spec_revision: 0, stale: false, shot_id: call.shotId, cut_number: 0 } : null);
  if (!call.specId || !call.specHash) {
    return { status: 409, body: specGateRefusalBody(decidedMissing.ok ? specGateMessage("missing spec") : decidedMissing.detail) };
  }
  const { data, error } = await db.from("shot_specs").select("id, spec_hash, spec_revision, stale, shot_id, cut_number").eq("id", call.specId).maybeSingle();
  if (error) {
    return {
      status: 503,
      body: specGateRefusalBody(specGateMessage(`AVT could not read the shot spec (${error.message}).`)),
    };
  }
  const row = data as CurrentSpec | null;
  const decided = decideSpecGate(call, row);
  if (!decided.ok) return { status: 409, body: specGateRefusalBody(decided.detail) };
  return null;
}
