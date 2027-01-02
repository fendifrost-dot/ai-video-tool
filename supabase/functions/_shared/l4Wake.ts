// Start the idle L4 VM when a headless render is queued and the worker heartbeat is stale.
// Uses the avt-render-launcher service account. The key is never logged.

import { vertexAccessToken } from "./vertexVeoClient.ts";
import type { ServiceAccountKey } from "./vertexVeo.ts";

export const L4_PROJECT = "avt-render";
export const L4_INSTANCE = "cmew-blender-l4";
export const L4_WORKER = "gcp-l4-blender";
export const L4_LAUNCHER_EMAIL = "avt-render-launcher@avt-render.iam.gserviceaccount.com";
export const HEARTBEAT_FRESH_MS = 90_000;
export const WAKE_WAIT_MS = 80_000;

export function heartbeatFresh(lastSeenAt: string | null | undefined, nowMs = Date.now()): boolean {
  if (!lastSeenAt) return false;
  const seen = Date.parse(lastSeenAt);
  return Number.isFinite(seen) && nowMs - seen <= HEARTBEAT_FRESH_MS;
}

export function workerIdFromClaim(workerId: unknown): string | null {
  if (typeof workerId !== "string") return null;
  const match = /:([0-9a-f-]{36}):gcp-l4-blender$/i.exec(workerId) ?? /^([0-9a-f-]{36})$/i.exec(workerId);
  return match ? match[1]!.toLowerCase() : null;
}

/** Reuse VERTEX_SERVICE_ACCOUNT_JSON only when it is already the launcher account. */
export function launcherKeyFromVertex(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as { client_email?: string };
    return parsed.client_email === L4_LAUNCHER_EMAIL ? raw : undefined;
  } catch {
    return undefined;
  }
}

export function parseLauncherKey(raw: string | undefined): ServiceAccountKey {
  if (!raw) throw new Error("AVT_RENDER_LAUNCHER_JSON is not set, so the stopped L4 VM cannot be started.");
  let parsed: { client_email?: unknown; private_key?: unknown };
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("AVT_RENDER_LAUNCHER_JSON is not JSON.");
  }
  if (parsed.client_email !== L4_LAUNCHER_EMAIL || typeof parsed.private_key !== "string") {
    throw new Error("AVT_RENDER_LAUNCHER_JSON is not the avt-render-launcher service account.");
  }
  return { client_email: parsed.client_email, private_key: parsed.private_key };
}

type FetchLike = typeof fetch;

async function computeJson(url: string, token: string, fetchImpl: FetchLike, method = "GET") {
  const res = await fetchImpl(url, { method, headers: { Authorization: `Bearer ${token}` } });
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Compute API returned non-JSON (HTTP ${res.status})`);
  }
  if (!res.ok) throw new Error(`Compute API HTTP ${res.status}`);
  return body;
}

export async function findL4Instance(token: string, fetchImpl: FetchLike = fetch) {
  const body = await computeJson(
    `https://compute.googleapis.com/compute/v1/projects/${L4_PROJECT}/aggregated/instances`,
    token,
    fetchImpl,
  );
  const items = body.items && typeof body.items === "object" ? body.items as Record<string, { instances?: { name?: string; status?: string; zone?: string }[] }> : {};
  for (const scope of Object.values(items)) {
    for (const instance of scope.instances ?? []) {
      if (instance.name === L4_INSTANCE) {
        const zone = String(instance.zone ?? "").split("/").pop() ?? "";
        return { status: String(instance.status ?? ""), zone };
      }
    }
  }
  throw new Error(`VM ${L4_INSTANCE} was not found in project ${L4_PROJECT}.`);
}

export async function startL4Instance(token: string, zone: string, fetchImpl: FetchLike = fetch) {
  await computeJson(
    `https://compute.googleapis.com/compute/v1/projects/${L4_PROJECT}/zones/${zone}/instances/${L4_INSTANCE}/start`,
    token,
    fetchImpl,
    "POST",
  );
}

export async function launcherToken(rawKey: string | undefined, fetchImpl: FetchLike = fetch) {
  return vertexAccessToken(parseLauncherKey(rawKey), fetchImpl);
}
