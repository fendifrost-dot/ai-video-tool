// Runners for vfx, beat_cut, lens_look, qc, and cinetic on the edit-render worker.
// Each one shells out to scripts/jobs/native_dispatch.py. The script path is fixed.
// Settings are the shot's. A path in the job is refused before anything is downloaded.
import { createHash } from "node:crypto";
import { spawn as nodeSpawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalJson, planNativeJob } from "../../supabase/functions/_shared/nativeJobs.ts";
import { download, run, tidy } from "./putback.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DISPATCH = join(REPO_ROOT, "scripts", "jobs", "native_dispatch.py");
const MAX_BYTES = 1024 * 1024 * 1024;
const TIMEOUT_MS = 20 * 60 * 1000;
// a gas simulation bakes and renders every frame in Cycles on the CPU: it is given longer, and it heartbeats so the
// door's stale reaper (which reads heartbeat_at) does not hand it to another worker while it runs
const FIRE_SIM_TIMEOUT_MS = 3 * 60 * 60 * 1000;
const HEARTBEAT_MS = 30 * 1000;

const MIN_ENV = () => ({ PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", LANG: process.env.LANG ?? "C.UTF-8" });

export async function nativeCapability({ python = process.env.AVT_NATIVE_PYTHON || process.env.AVT_PUTBACK_PYTHON || "python3", spawn = nodeSpawn } = {}) {
  try {
    const probe = await run(python, ["-I", "-c", "import numpy; print('ok')"], { env: MIN_ENV(), timeoutMs: 60_000, spawn });
    if (probe.code !== 0) return { ok: false, kinds: [], problems: ["python cannot import numpy"] };
    const kinds = ["vfx", "beat_cut", "lens_look", "qc"];
    const cinetic = await run(python, ["-I", "-c", "import numpy, skia, uharfbuzz, cv2; print('ok')"], { env: MIN_ENV(), timeoutMs: 60_000, spawn });
    if (cinetic.code === 0) kinds.push("cinetic");
    return { ok: true, kinds, problems: cinetic.code === 0 ? [] : ["python cannot import skia, uharfbuzz, and cv2 for cinetic"] };
  } catch (error) {
    return { ok: false, kinds: [], problems: [error instanceof Error ? error.message : String(error)] };
  }
}

function hashText(text) {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * One native job. `claim.inputs` is a list of `{ role, assetId, signedUrl }` in the plan's role order.
 * A report job (beat_cut, qc, a shoot guide) returns reportOnly and does not upload a picture.
 */
export async function runNative(render, dir, { claim, out, fetchImpl = fetch, spawn = nodeSpawn, python = process.env.AVT_NATIVE_PYTHON || process.env.AVT_PUTBACK_PYTHON || "python3", log = () => {}, heartbeat = null, checkHost = true } = {}) {
  const planned = planNativeJob(render.job_kind, render.settings ?? {}, render.input_asset_ids ?? []);
  if (!planned.ok) throw new Error(planned.error);
  const plan = planned.value;
  const handed = Array.isArray(claim?.inputs) ? claim.inputs : [];
  if (handed.length !== plan.roles.length) throw new Error(`the worker was handed ${handed.length} inputs and this job needs ${plan.roles.length}`);
  const inputs = {};
  for (let index = 0; index < plan.roles.length; index++) {
    const role = plan.roles[index];
    const item = handed[index];
    if (!item?.signedUrl || item.role !== role) throw new Error(`the worker was not handed the ${role}`);
    const file = join(dir, `${role}${role === "bank" || role === "shotspecs" ? ".json" : role === "run" || role === "song" ? "" : ".mp4"}`);
    if (role !== "run") await download(item.signedUrl, file, fetchImpl, MAX_BYTES, { checkHost });
    inputs[role] = file;
  }
  const work = join(dir, "native");
  mkdirSync(work, { recursive: true });
  const outFile = join(work, "out.mp4");
  const jobPath = join(work, "job.json");
  const job = { kind: plan.kind, project_id: render.project_id ?? null, settings: render.settings ?? {}, inputs, out: outFile };
  writeFileSync(jobPath, JSON.stringify(job));
  const fireSim = plan.kind === "vfx" && render.settings?.effect === "fire_sim";
  const env = MIN_ENV();
  // the Blender a gas simulation runs in; nothing else from the host's environment is passed
  if (fireSim && process.env.AVT_BLENDER) env.AVT_BLENDER = process.env.AVT_BLENDER;
  const beat = fireSim && typeof heartbeat === "function" ? setInterval(() => { Promise.resolve().then(() => heartbeat()).catch(() => {}); }, HEARTBEAT_MS) : null;
  let ran;
  try {
    ran = await run(python, ["-I", DISPATCH, "--job", jobPath, "--work", work], {
      env,
      timeoutMs: fireSim ? FIRE_SIM_TIMEOUT_MS : TIMEOUT_MS,
      spawn,
      onLine: (line) => log(tidy(line, dir)),
    });
  } finally {
    if (beat) clearInterval(beat);
  }
  if (ran.code !== 0) throw new Error(tidy(ran.err || ran.out || `stopped with code ${ran.code}`, dir));
  const resultPath = join(work, "result.json");
  const result = JSON.parse(readFileSync(resultPath, "utf8"));
  if (plan.reportOnly || result.reportOnly) {
    const body = plan.kind === "qc" ? result.qc : plan.kind === "beat_cut" ? result.document : plan.kind === "cinetic" ? result.pace : { kind: plan.kind, steps: result.steps ?? [], shoot_guide: result.shoot_guide ?? null, audio: result.audio ?? "untouched", grain_passes: result.grain_passes ?? 0 };
    const sha256 = hashText(canonicalJson(body));
    return {
      reportOnly: true,
      sha256,
      bytes: Buffer.byteLength(canonicalJson(body)),
      durationSeconds: null,
      probe: { audio: result.audio ?? plan.audio, grain_passes: result.grain_passes ?? plan.grainPasses, reportOnly: true },
      ...(plan.kind === "qc" ? { qc: body } : {}),
      ...(plan.kind === "beat_cut" ? { document: body } : {}),
      ...(plan.kind === "lens_look" ? { report: body } : {}),
      ...(plan.kind === "cinetic" && plan.reportOnly ? { report: body, pace: body } : {}),
    };
  }
  if (!existsSync(outFile)) throw new Error("the job wrote no picture");
  if (out && out !== outFile) {
    mkdirSync(dirname(out), { recursive: true });
    copyFileSync(outFile, out);
  }
  const stored = out && out !== outFile ? out : outFile;
  const sha256 = hashText(readFileSync(stored));
  return {
    sha256,
    bytes: statSync(stored).size,
    durationSeconds: null,
    probe: { audio: result.audio ?? plan.audio, grain_passes: result.grain_passes ?? plan.grainPasses, effect: result.effect ?? null, recipe: result.recipe ?? null, steps: result.steps ?? null },
  };
}
