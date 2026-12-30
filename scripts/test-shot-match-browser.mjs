#!/usr/bin/env node
// Run from the repo root with node scripts/test-shot-match-browser.mjs [--1080p|--4k].
// Requires desktop Chrome with H.264 and AAC. Override its path with CHROME_BIN.
// Local, synthetic, and independent of the user's browser profile and AVT account.
import { build } from "esbuild";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { join } from "node:path";

const width = process.argv.includes("--4k") ? 3840 : process.argv.includes("--1080p") ? 1920 : 640;
const fixture = `
import { AudioSample, AudioSampleSource, BlobSource, BufferTarget, CanvasSource, Input, MP4,
  Mp4OutputFormat, Output, Quality, VideoSampleSink } from "mediabunny";
import { analyzeClip, renderClip } from "./src/lib/shotMatch/video";
import { prepareMatch, COLOR_PRESETS, GRAIN_PRESETS } from "./src/lib/shotMatch/engine";
import { defaults } from "./src/lib/shotMatch/groups";

async function inspect(blob) {
  const input = new Input({ source: new BlobSource(blob), formats: [MP4] });
  try {
    const sink = new VideoSampleSink(await input.getPrimaryVideoTrack());
    const times = [];
    for await (const sample of sink.samples()) {
      times.push(sample.microsecondTimestamp);
      sample.close();
    }
    const audio = await input.getAudioTracks();
    if (audio.length !== 1 || await audio[0].getCodec() !== "aac") throw Error("Missing AAC");
    return { times, audioDuration: await audio[0].computeDuration() };
  } finally {
    input.dispose();
  }
}
async function test() {
  const width = ${width}, height = width * 9 / 16;
  const count = width === 3840 ? 10 : 24;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: "avc", quality: new Quality("high") });
  const audio = new AudioSampleSource({ codec: "aac", quality: new Quality("high") });
  output.addVideoTrack(video, { rotation: width === 640 ? 90 : 0 });
  output.addAudioTrack(audio);
  await output.start();
  const silence = new AudioSample({ data: new Float32Array(48000), format: "f32",
    numberOfChannels: 1, sampleRate: 48000, timestamp: 0 });
  const sound = audio.add(silence).then(() => { audio.close(); silence.close(); });
  let t = 0;
  for (let frame = 0; frame < count; frame++) {
    for (let x = 0; x < 16; x++) {
      const c = x * 10 + 15;
      ctx.fillStyle = "rgb(" + c + "," + (c+5) + "," + c + ")";
      ctx.fillRect(x * width/16, 0, width/16, height);
    }
    ctx.fillStyle = "red";
    ctx.fillRect(frame * 5, 115, 80, 120);
    const duration = (frame % 2 ? 1.2 : 0.8) / count;
    await video.add(t, duration);
    t += duration;
  }
  video.close();
  await sound;
  await output.finalize();
  const original = new Blob([output.target.buffer], { type: "video/mp4" });
  const { signal } = new AbortController();
  const before = await analyzeClip(original, signal, () => {});
  const plan = prepareMatch(before.profile, { ...defaults,
    color: COLOR_PRESETS["Soft daylight"], grain: GRAIN_PRESETS["Medium film"],
    exposure: 0.1, temperature: 3, grainAmount: 1 });
  const result = await renderClip(original, plan, signal, () => {});
  const after = await analyzeClip(result, signal, () => {});
  const src = await inspect(original), dest = await inspect(result);
  if (src.times.length !== count || dest.times.length !== count ||
      src.times.some((t,i) => Math.abs(t - dest.times[i]) > 20) ||
      Math.abs(src.audioDuration - dest.audioDuration) > 0.001) throw Error("Timing changed");
  if (after.width !== (width === 640 ? height : width) || after.height !== (width === 640 ? width : height))
    throw Error("Presentation dimensions changed");
  if (after.profile.samples !== 9 || after.profile.grain < 2 ||
      after.profile.mid - before.profile.mid < 20) throw Error("Look missing on re-encoded clip");
  return { width: after.width, height: after.height, frames: count, audio: dest.audioDuration,
    original: before.profile, target: plan.target, measured: after.profile };
}
test().catch(e => ({error:e.stack || String(e)}))
  .then(result => fetch("/result", { method:"POST", body: JSON.stringify(result) }));
`;

async function bundle(options) {
  return (await build({ ...options, bundle: true, write: false, format: "esm", target: "es2022" }))
    .outputFiles[0].contents;
}
const main = await bundle({ stdin: { contents: fixture, resolveDir: process.cwd() } });
const worker = await bundle({ entryPoints: ["src/lib/shotMatch/video.worker.ts"] });
const report = Promise.withResolvers();
const server = createServer(async (req, res) => {
  if (req.url === "/result" && req.method === "POST") {
    if (
      req.headers.origin !== "http://127.0.0.1:" + server.address().port ||
      Number(req.headers["content-length"] ?? Infinity) > 16384
    ) {
      res.writeHead(400).end();
      return;
    }
    let json = "";
    for await (const chunk of req) json += chunk;
    res.end();
    report.resolve(json);
  } else if (req.url === "/") {
    res.end('<html><script type="module" src="/main.js"></script></html>');
  } else {
    res.setHeader("Content-Type", "application/javascript");
    res.end(req.url === "/main.js" ? main : req.url === "/video.worker.ts" ? worker : "");
  }
});
const chromeBin =
  process.env.CHROME_BIN ||
  (process.platform === "darwin"
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : "google-chrome");
const profile = mkdtempSync(join(tmpdir(), "avt-shot-match-"));
server.listen(0, "127.0.0.1");
await once(server, "listening");
const chrome = spawn(
  chromeBin,
  [
    "--headless",
    "--disable-background-networking",
    "--no-first-run",
    "--disable-extensions",
    "--user-data-dir=" + profile,
    "http://127.0.0.1:" + server.address().port + "/",
  ],
  { stdio: "ignore" },
);
chrome.once("error", report.reject);
const timer = setTimeout(() => report.reject(new Error("Chrome smoke test timed out")), 120000);
try {
  const result = JSON.parse(await report.promise);
  if (result.error) throw new Error(result.error);
  console.log(result);
} finally {
  clearTimeout(timer);
  server.close();
  if (chrome.pid && chrome.kill()) await once(chrome, "close");
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}
