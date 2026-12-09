#!/usr/bin/env node
// Mac Studio Blender worker. Claims job_kind "blender" only. $0. No provider.
// Does not run a command from the job row. The allowlist in allowlist.mjs is the only argv.
// The review file is silent: ffmpeg is called with -an, so the song is not muxed.
//
//   AVT_WORKER_SECRET=... AVT_WORKER_API=.../functions/v1/edit-render-worker-api \
//   AVT_MEDITATE_ROOT="/Volumes/T7/STUDIO" \
//   AVT_SCRATCH_DIR="/Volumes/T7/avt-scratch" \
//   AVT_BLENDER="/Applications/Blender.app/Contents/MacOS/Blender" \
//   AVT_BLENDER_PYTHON="$HOME/.avt-venv/bin/python" \
//   node workers/blender/worker.mjs --once
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { planCommands } from "./allowlist.mjs";

export function spawnCommand(argv, { spawnImpl = spawn, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawnImpl(argv[0], argv.slice(1), { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    const take = (chunk) => {
      log += chunk;
    };
    child.stdout?.on("data", take);
    child.stderr?.on("data", take);
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) reject(new Error((log.trim() || `${argv[0]} exited ${code}`).slice(-2000)));
      else resolve(log);
    });
  });
}

export function sha256File(file, { createReadStreamImpl = createReadStream } = {}) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStreamImpl(file)
      .on("data", (chunk) => hash.update(chunk))
      .on("error", reject)
      .on("end", () => resolve(hash.digest("hex")));
  });
}

function walk(dir, depth, acc, readdir) {
  let entries = [];
  try {
    entries = readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    const path = join(dir, ent.name);
    if (ent.isDirectory() && depth < 2) walk(path, depth + 1, acc, readdir);
    else if (ent.isFile?.() && ent.name.endsWith(".mp4")) acc.mp4.push(path);
    else if (ent.isFile?.() && /f_\d{4}\.png$/.test(ent.name)) acc.png.push(path);
  }
}

/** The review picture the script wrote under the scratch folder. Nowhere else. */
export function findReviewFrames(dir, { readdir = readdirSync } = {}) {
  const acc = { mp4: [], png: [] };
  walk(dir, 0, acc, readdir);
  if (acc.mp4.length) return { kind: "mp4", file: acc.mp4[0] };
  if (!acc.png.length) return null;
  const folder = dirname(acc.png[0]);
  const same = acc.png.filter((p) => dirname(p) === folder);
  const start = Math.min(...same.map((p) => Number(p.match(/(\d+)\.png$/)[1])));
  return { kind: "png", dir: folder, pattern: "f_%04d.png", start };
}

/** A silent review. -an is fixed. No audio input is accepted. */
export function silentReviewArgv(ffmpeg, source, outMp4) {
  if (source.kind === "mp4") return [ffmpeg, "-y", "-i", source.file, "-an", "-c:v", "copy", outMp4];
  return [
    ffmpeg, "-y",
    "-framerate", "24",
    "-start_number", String(source.start),
    "-i", join(source.dir, source.pattern),
    "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18",
    outMp4,
  ];
}

export async function uploadSigned(signedUrl, file, fetchImpl = fetch, hashFile = sha256File) {
  const sha256 = await hashFile(file);
  const bytes = statSync(file).size;
  const res = await fetchImpl(signedUrl, {
    method: "PUT",
    headers: { "content-type": "video/mp4", "x-upsert": "true" },
    body: readFileSync(file),
  });
  if (!res.ok) throw new Error(`upload failed ${res.status} ${await res.text().catch(() => "")}`.trim());
  return { sha256, bytes, durationSeconds: null };
}

export function scratchDir() {
  const root = process.env.AVT_SCRATCH_DIR || tmpdir();
  mkdirSync(root, { recursive: true });
  return mkdtempSync(join(root, "avt-blender-"));
}

/** One claim. Returns the render id, or null when the queue is empty. */
export async function pollOnce({
  api,
  workerId,
  root = process.env.AVT_MEDITATE_ROOT || "",
  blender = process.env.AVT_BLENDER || "/Applications/Blender.app/Contents/MacOS/Blender",
  python = process.env.AVT_BLENDER_PYTHON || "python3",
  ffmpeg = process.env.AVT_FFMPEG || "ffmpeg",
  exists = existsSync,
  spawnImpl = spawn,
  outDir = null,
  findFrames = findReviewFrames,
  uploadFile = null,
} = {}) {
  if (!root) throw new Error("AVT_MEDITATE_ROOT is not set");
  const claim = await api({ action: "claim", workerId, kinds: ["blender"] });
  if (!claim.render) return null;
  const render = claim.render;
  const methodId = render.settings?.method_id;
  const workDir = outDir || scratchDir();
  try {
    const plan = planCommands(methodId, {
      root,
      blender,
      python,
      outDir: workDir,
      exists,
      settings: render.settings?.inputs ?? {},
    });
    if (!plan.ok) throw new Error(plan.error);
    for (const argv of plan.commands) await spawnCommand(argv, { spawnImpl, cwd: plan.cwd });
    const source = findFrames(plan.reviewDir || workDir) || findFrames(workDir);
    if (!source) throw new Error(`the script finished and wrote nothing in ${workDir}`);
    if (!uploadFile) throw new Error("the script finished but this worker has no upload step");
    if (!claim.upload?.signedUrl) throw new Error("the claim did not include an upload URL");
    const review = join(workDir, "review.mp4");
    const reviewArgv = silentReviewArgv(ffmpeg, source, review);
    if (!reviewArgv.includes("-an")) throw new Error("the review encode must be silent");
    await spawnCommand(reviewArgv, { spawnImpl, cwd: workDir });
    const uploaded = await uploadFile(claim.upload.signedUrl, review);
    await api({
      action: "complete",
      workerId,
      renderId: render.id,
      durationSeconds: uploaded.durationSeconds ?? null,
      bytes: uploaded.bytes ?? 0,
      sha256: uploaded.sha256,
      probe: {
        method_id: methodId,
        cost_usd: 0,
        review_draft: true,
        silent: true,
        commands: plan.commands.map((a) => a.join(" ")),
      },
    });
    return render.id;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await api({ action: "fail", workerId, renderId: render.id, error: message });
    return render.id;
  }
}

async function main() {
  const secret = process.env.AVT_WORKER_SECRET ?? "";
  const url = process.env.AVT_WORKER_API ?? "";
  if (!secret || !url) {
    console.error("AVT_WORKER_SECRET and AVT_WORKER_API are required");
    process.exit(2);
  }
  const api = async (body) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-worker-secret": secret },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(`api ${body.action} ${res.status} ${data.error ?? ""}`.trim());
    return data;
  };
  const workerId = process.env.AVT_WORKER_ID || `blender-${hostname()}`;
  const once = process.argv.includes("--once");
  do {
    const id = await pollOnce({ api, workerId, uploadFile: uploadSigned });
    console.log(JSON.stringify({ ts: new Date().toISOString(), event: id ? "done" : "idle", renderId: id }));
    if (once) break;
    await new Promise((r) => setTimeout(r, Math.max(2, Number(process.env.AVT_POLL_SECONDS) || 15) * 1000));
  } while (true);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
