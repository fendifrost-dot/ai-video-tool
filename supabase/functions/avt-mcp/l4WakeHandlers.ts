// Wake cmew-blender-l4 before a headless render is queued. $0 besides the VM's own runtime.
import {
  HEARTBEAT_FRESH_MS,
  L4_WORKER,
  WAKE_WAIT_MS,
  findL4Instance,
  heartbeatFresh,
  launcherKeyFromVertex,
  launcherToken,
  startL4Instance,
} from "../_shared/l4Wake.ts";

type User = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        order: (column: string, opts: { ascending: boolean }) => {
          limit: (n: number) => Promise<{ data: Record<string, unknown>[] | null; error: { message: string } | null }>;
        };
      };
    };
  };
};

async function l4Heartbeat(user: User): Promise<string | null> {
  // The shared worker row labelled "box" stays fresh while the L4 VM is stopped.
  // Only a claim whose worker_id ends in gcp-l4-blender is that worker's own heartbeat.
  const recent = await user.from("edit_renders").select("worker_id, heartbeat_at, status").eq("target_worker_id", L4_WORKER).order("created_at", { ascending: false }).limit(8);
  if (recent.error) throw new Error(recent.error.message);
  let latest: string | null = null;
  for (const row of recent.data ?? []) {
    if (typeof row.worker_id !== "string" || !row.worker_id.endsWith(`:${L4_WORKER}`)) continue;
    if (typeof row.heartbeat_at !== "string") continue;
    if (!latest || Date.parse(row.heartbeat_at) > Date.parse(latest)) latest = row.heartbeat_at;
  }
  return latest;
}

export async function ensureL4WorkerReady(user: User, opts: { keyJson?: string; fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>; now?: () => number } = {}) {
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const seen = await l4Heartbeat(user);
  const env = (globalThis as { Deno?: { env: { get(name: string): string | undefined } } }).Deno?.env;
  const envKey = opts.keyJson ?? env?.get("AVT_RENDER_LAUNCHER_JSON") ?? launcherKeyFromVertex(env?.get("VERTEX_SERVICE_ACCOUNT_JSON"));
  if (!envKey) {
    if (heartbeatFresh(seen, now())) return "gcp-l4-blender heartbeat is fresh";
    return "no edge launcher secret; the Mac gcloud launcher starts the VM";
  }
  const token = await launcherToken(envKey, opts.fetchImpl ?? fetch);
  const instance = await findL4Instance(token, opts.fetchImpl ?? fetch);
  if (instance.status === "RUNNING" && heartbeatFresh(seen, now())) return "gcp-l4-blender is already running";
  if (instance.status === "RUNNING") {
    // The VM is up. An idle worker does not refresh a finished job heartbeat, so RUNNING is enough to queue.
    return "cmew-blender-l4 is RUNNING";
  }
  if (instance.status === "TERMINATED" || instance.status === "STOPPED") {
    if (!instance.zone) throw new Error("the L4 VM zone is unknown");
    await startL4Instance(token, instance.zone, opts.fetchImpl ?? fetch);
  } else if (instance.status !== "RUNNING" && instance.status !== "STAGING" && instance.status !== "PROVISIONING") {
    throw new Error(`cmew-blender-l4 is ${instance.status || "in an unknown state"} and was not started`);
  }

  const deadline = now() + WAKE_WAIT_MS;
  while (now() < deadline) {
    await sleep(3000);
    const again = await l4Heartbeat(user);
    if (heartbeatFresh(again, now())) return "gcp-l4-blender booted and its worker heartbeat is fresh";
  }
  throw new Error("gcp-l4-blender is still booting; the worker heartbeat is not fresh yet");
}

export { HEARTBEAT_FRESH_MS };
