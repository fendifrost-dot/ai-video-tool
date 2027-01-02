// Wake cmew-blender-l4 before a headless render is queued. $0 besides the VM's own runtime.
import {
  HEARTBEAT_FRESH_MS,
  L4_WORKER,
  WAKE_WAIT_MS,
  findL4Instance,
  heartbeatFresh,
  launcherToken,
  startL4Instance,
  workerIdFromClaim,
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
  const workers = await user.rpc("list_edit_workers", {});
  if (workers.error) throw new Error(workers.error.message);
  const rows = Array.isArray(workers.data) ? workers.data as { id?: string; label?: string; last_seen_at?: string }[] : [];
  const named = rows.find((row) => row.label === L4_WORKER);
  if (named?.last_seen_at) return named.last_seen_at;
  const recent = await user.from("edit_renders").select("worker_id").eq("target_worker_id", L4_WORKER).order("created_at", { ascending: false }).limit(5);
  if (recent.error) throw new Error(recent.error.message);
  for (const row of recent.data ?? []) {
    const id = workerIdFromClaim(row.worker_id);
    const match = rows.find((worker) => worker.id === id);
    if (match?.last_seen_at) return match.last_seen_at;
  }
  return null;
}

export async function ensureL4WorkerReady(user: User, opts: { keyJson?: string; fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>; now?: () => number } = {}) {
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const seen = await l4Heartbeat(user);
  if (heartbeatFresh(seen, now())) return "gcp-l4-blender is already running";

  const envKey = (globalThis as { Deno?: { env: { get(name: string): string | undefined } } }).Deno?.env.get("AVT_RENDER_LAUNCHER_JSON");
  const token = await launcherToken(opts.keyJson ?? envKey, opts.fetchImpl ?? fetch);
  const instance = await findL4Instance(token, opts.fetchImpl ?? fetch);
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
