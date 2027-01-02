// Start cmew-blender-l4 with the Mac's existing gcloud launcher identity.
// Prefer IPv4, reuse a running fallback, and remember fallbacks this run created.
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT = "avt-render";
const PRIMARY = "cmew-blender-l4";
const PRIMARY_ZONE = "us-central1-b";
const FALLBACK_ZONES = ["us-central1-a", "us-central1-c", "us-east4-a", "us-east4-b", "us-east1-b", "us-west1-a", "us-west1-b"];
const IMAGE = "cmew-blender-l4-image";
const SITE = join(dirname(fileURLToPath(import.meta.url)), "ipv4-sitecustomize");
const created = [];

function gcloud(args) {
  let last = { status: 1, out: "" };
  for (let attempt = 1; attempt <= 3; attempt++) {
    const run = spawnSync("gcloud", ["--project", PROJECT, ...args], {
      encoding: "utf8",
      timeout: 90_000,
      env: {
        ...process.env,
        PYTHONPATH: `${SITE}${process.env.PYTHONPATH ? `:${process.env.PYTHONPATH}` : ""}`,
        CLOUDSDK_CORE_HTTP_TIMEOUT: "30",
      },
    });
    last = { status: run.status ?? 1, out: `${run.stdout ?? ""}${run.stderr ?? ""}${run.error ? `\n${run.error.message}` : ""}` };
    if (last.status === 0) return last;
    const transient = run.error || /timed out|timeout|ETIMEDOUT|ECONNRESET|ECONNREFUSED|Could not connect|UNAVAILABLE|HTTP 50[0-9]|fetch failed/i.test(last.out);
    if (!transient || attempt === 3) return last;
    spawnSync("sleep", ["1"]);
  }
  return last;
}

function stockout(text) {
  return /ZONE_RESOURCE_POOL_EXHAUSTED|STOCKOUT|does not have enough resources/i.test(text);
}

function quota(text) {
  return /GPUS_ALL_REGIONS|QUOTA_EXCEEDED|Quota .* exceeded/i.test(text);
}

function fallbackName(zone) {
  return `gcp-l4-fb-${zone}`;
}

export function findRunningFallback({ say = () => {} } = {}) {
  for (const zone of FALLBACK_ZONES) {
    const name = fallbackName(zone);
    const existing = gcloud(["compute", "instances", "describe", name, "--zone", zone, "--format=value(status)"]);
    if (existing.status === 0 && existing.out.trim() === "RUNNING") {
      say(`avt-cloud-render: reusing running fallback ${name}`);
      return { name, zone };
    }
  }
  return null;
}

export function wakeL4({ say = (line) => console.error(line) } = {}) {
  const reused = findRunningFallback({ say });
  if (reused) return { ok: true, status: "RUNNING", fallback: reused.name };

  const described = gcloud(["compute", "instances", "describe", PRIMARY, "--zone", PRIMARY_ZONE, "--format=value(status)"]);
  if (described.status !== 0) {
    say(`avt-cloud-render: could not read ${PRIMARY} with the existing gcloud launcher (${described.out.trim().split("\n").pop()})`);
    return { ok: false, reason: "gcloud" };
  }
  const status = described.out.trim();
  say(`avt-cloud-render: ${PRIMARY} is ${status}`);
  if (status === "RUNNING") return { ok: true, status };

  if (status === "TERMINATED" || status === "STOPPED") {
    say(`avt-cloud-render: starting ${PRIMARY} in ${PRIMARY_ZONE}`);
    const started = gcloud(["compute", "instances", "start", PRIMARY, "--zone", PRIMARY_ZONE]);
    if (started.status === 0) return { ok: true, status: "STARTING" };
    if (quota(started.out)) {
      const again = findRunningFallback({ say });
      if (again) return { ok: true, status: "RUNNING", fallback: again.name };
    }
    if (!stockout(started.out) && !quota(started.out)) {
      say(`avt-cloud-render: start failed: ${started.out.trim().split("\n").pop()}`);
      return { ok: false, reason: "start" };
    }
    say(`avt-cloud-render: ${PRIMARY_ZONE} cannot start the L4; trying other zones`);
  }

  const image = gcloud(["compute", "machine-images", "describe", IMAGE, "--format=value(name)"]);
  if (image.status !== 0) {
    say(`avt-cloud-render: creating machine image ${IMAGE} from ${PRIMARY}`);
    const made = gcloud(["compute", "machine-images", "create", IMAGE, "--source-instance", PRIMARY, "--source-instance-zone", PRIMARY_ZONE]);
    if (made.status !== 0) {
      say(`avt-cloud-render: machine image failed: ${made.out.trim().split("\n").pop()}`);
      return { ok: false, reason: "image" };
    }
  }

  for (const zone of FALLBACK_ZONES) {
    const name = fallbackName(zone);
    const existing = gcloud(["compute", "instances", "describe", name, "--zone", zone, "--format=value(status)"]);
    if (existing.status === 0 && existing.out.trim() === "RUNNING") {
      say(`avt-cloud-render: fallback ${name} is already RUNNING`);
      return { ok: true, status: "RUNNING", fallback: name };
    }
    if (existing.status === 0 && (existing.out.trim() === "TERMINATED" || existing.out.trim() === "STOPPED")) {
      const started = gcloud(["compute", "instances", "start", name, "--zone", zone]);
      if (started.status === 0) return { ok: true, status: "STARTING", fallback: name };
      if (quota(started.out)) {
        const again = findRunningFallback({ say });
        if (again) return { ok: true, status: "RUNNING", fallback: again.name };
      }
      if (!stockout(started.out) && !quota(started.out)) continue;
    }
    say(`avt-cloud-render: creating fallback L4 ${name} in ${zone}`);
    const made = gcloud(["compute", "instances", "create", name, "--zone", zone, "--source-machine-image", IMAGE]);
    if (made.status === 0) {
      created.push({ name, zone });
      return { ok: true, status: "STARTING", fallback: name };
    }
    if (quota(made.out)) {
      const again = findRunningFallback({ say });
      if (again) return { ok: true, status: "RUNNING", fallback: again.name };
    }
    if (!stockout(made.out) && !quota(made.out)) say(`avt-cloud-render: ${zone} create failed: ${made.out.trim().split("\n").pop()}`);
  }
  return { ok: false, reason: "stockout" };
}

export function deleteCreatedFallbacks({ say = (line) => console.error(line) } = {}) {
  while (created.length) {
    const item = created.pop();
    say(`avt-cloud-render: deleting fallback ${item.name} created by this run`);
    gcloud(["compute", "instances", "delete", item.name, "--zone", item.zone, "--delete-disks=all", "--quiet"]);
  }
}

export function deleteIdleFallbacks({ say = (line) => console.error(line) } = {}) {
  for (const zone of FALLBACK_ZONES) {
    const name = fallbackName(zone);
    const existing = gcloud(["compute", "instances", "describe", name, "--zone", zone, "--format=value(status)"]);
    if (existing.status !== 0) continue;
    say(`avt-cloud-render: deleting idle fallback ${name}`);
    gcloud(["compute", "instances", "delete", name, "--zone", zone, "--delete-disks=all", "--quiet"]);
  }
  created.length = 0;
}
