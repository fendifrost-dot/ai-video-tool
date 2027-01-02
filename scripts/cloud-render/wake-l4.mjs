// Start cmew-blender-l4 with the Mac's existing gcloud launcher identity.
// No new secret. Stockout creates one fallback L4 from a machine image, and idle fallbacks are deleted.
import { spawnSync } from "node:child_process";

const PROJECT = "avt-render";
const PRIMARY = "cmew-blender-l4";
const PRIMARY_ZONE = "us-central1-b";
const FALLBACK_ZONES = ["us-central1-a", "us-central1-c", "us-east4-a", "us-east4-b", "us-east1-b", "us-west1-a", "us-west1-b"];
const IMAGE = "cmew-blender-l4-image";

function gcloud(args) {
  const run = spawnSync("gcloud", ["--project", PROJECT, ...args], { encoding: "utf8" });
  return { status: run.status ?? 1, out: `${run.stdout ?? ""}${run.stderr ?? ""}` };
}

function stockout(text) {
  return /ZONE_RESOURCE_POOL_EXHAUSTED|STOCKOUT|does not have enough resources/i.test(text);
}

export function wakeL4({ say = (line) => console.error(line) } = {}) {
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
    if (!stockout(started.out)) {
      say(`avt-cloud-render: start failed: ${started.out.trim().split("\n").pop()}`);
      return { ok: false, reason: "start" };
    }
    say(`avt-cloud-render: ${PRIMARY_ZONE} has no L4 capacity; trying other zones`);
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
    const name = `gcp-l4-fb-${zone}`;
    const existing = gcloud(["compute", "instances", "describe", name, "--zone", zone, "--format=value(status)"]);
    if (existing.status === 0 && existing.out.trim() === "RUNNING") {
      say(`avt-cloud-render: fallback ${name} is already RUNNING`);
      return { ok: true, status: "RUNNING", fallback: name };
    }
    if (existing.status === 0 && (existing.out.trim() === "TERMINATED" || existing.out.trim() === "STOPPED")) {
      const started = gcloud(["compute", "instances", "start", name, "--zone", zone]);
      if (started.status === 0) return { ok: true, status: "STARTING", fallback: name };
      if (!stockout(started.out)) continue;
    }
    say(`avt-cloud-render: creating fallback L4 ${name} in ${zone}`);
    const created = gcloud(["compute", "instances", "create", name, "--zone", zone, "--source-machine-image", IMAGE]);
    if (created.status === 0) return { ok: true, status: "STARTING", fallback: name };
    if (!stockout(created.out)) say(`avt-cloud-render: ${zone} create failed: ${created.out.trim().split("\n").pop()}`);
  }
  return { ok: false, reason: "stockout" };
}

export function deleteIdleFallbacks({ say = (line) => console.error(line) } = {}) {
  for (const zone of FALLBACK_ZONES) {
    const name = `gcp-l4-fb-${zone}`;
    const existing = gcloud(["compute", "instances", "describe", name, "--zone", zone, "--format=value(status)"]);
    if (existing.status !== 0) continue;
    say(`avt-cloud-render: deleting idle fallback ${name}`);
    gcloud(["compute", "instances", "delete", name, "--zone", zone, "--delete-disks=all", "--quiet"]);
  }
}
