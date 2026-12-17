#!/usr/bin/env node
// Renders a cut with a placed voiceover through the real plan (planRender) and ffmpeg, renders the same cut without it,
// and measures both outputs. $0: test tones made here, no stored media, no provider.
//
//   node --experimental-strip-types scripts/edit-render/measure-sound-mix.mjs [workdir]
//
// The song is a 220 Hz tone on the left and 330 Hz on the right at 0.25 (-12 dBFS), 30 s, 44.1 kHz WAV. The voiceover
// is a 1 kHz tone at 0.5 (-6 dBFS), 2 s, mono 128 kbps MP3 at 44.1 kHz (the shape ElevenLabs sends). The cut is 10 s
// starting 1 s into the song; the voiceover is placed at 4 s, at -6 dB, with the song lowered 12 dB under it.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emptySequence, planRender } from "../../supabase/functions/_shared/editModel.ts";
import { addSound } from "../../supabase/functions/_shared/soundClips.ts";

const RATE = 48000;
export const SETUP = {
  songOffset: 1,
  cutSeconds: 10,
  voiceStart: 4,
  voiceSeconds: 2,
  voiceGainDb: -6,
  duckDb: 12,
  songAmp: 0.25,
  voiceAmp: 0.5,
};

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: 120_000 });
  if (r.status !== 0)
    throw new Error(`${cmd} failed: ${String(r.stderr).trim().split("\n").slice(-3).join(" | ")}`);
  return r.stdout;
}

function cut() {
  const seq = emptySequence({
    projectId: "00000000-0000-4000-8000-000000000001",
    name: "measure",
    id: "00000000-0000-4000-8000-000000000002",
  });
  seq.songOffset = SETUP.songOffset;
  seq.songAssetId = "song";
  seq.clips = [
    {
      id: "v1",
      track: "V1",
      order: 1,
      shotId: null,
      shotKey: "c1",
      assetId: null,
      name: "c1",
      fileName: null,
      sourceIn: 0,
      sourceOut: SETUP.cutSeconds,
      timelineIn: 0,
      timelineOut: SETUP.cutSeconds,
      speed: 1,
      transition: "cut",
      transitionSeconds: 0,
      labelColor: null,
      placeholder: false,
      comment: "",
      enabled: true,
      mediaDuration: null,
      mouth: null,
    },
  ];
  return seq;
}

/** Decoded stereo float samples at 48 kHz. */
function decode(file, channels = 2) {
  const raw = spawnSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-i",
      file,
      "-map",
      "0:a",
      "-ac",
      String(channels),
      "-ar",
      String(RATE),
      "-f",
      "f32le",
      "-",
    ],
    { maxBuffer: 1 << 28 },
  );
  if (raw.status !== 0) throw new Error(`decode failed: ${raw.stderr}`);
  const all = new Float32Array(raw.stdout.buffer, raw.stdout.byteOffset, raw.stdout.byteLength / 4);
  if (channels === 1) return { left: all, right: all };
  const left = new Float32Array(all.length / 2);
  const right = new Float32Array(all.length / 2);
  for (let i = 0; i < left.length; i++) {
    left[i] = all[2 * i];
    right[i] = all[2 * i + 1];
  }
  return { left, right };
}

/** The amplitude of one frequency over a stretch, by correlating with a sine and a cosine. */
function amplitude(x, hz, from, to) {
  const a = Math.round(from * RATE);
  const b = Math.round(to * RATE);
  let s = 0;
  let c = 0;
  for (let i = a; i < b; i++) {
    const w = (2 * Math.PI * hz * i) / RATE;
    s += x[i] * Math.sin(w);
    c += x[i] * Math.cos(w);
  }
  return (2 * Math.hypot(s, c)) / (b - a);
}

/** The first 5 ms step where the 1 kHz tone is above half its level. */
function onset(x, hz, level) {
  for (let t = 0; t < x.length / RATE - 0.005; t += 0.0025)
    if (amplitude(x, hz, t, t + 0.005) > level / 2) return t;
  return null;
}

/** The lag, in samples, at which `b` best matches `a` over a stretch. */
function lag(a, b, from, to, span = 200) {
  let best = 0;
  let bestScore = -Infinity;
  const i0 = Math.round(from * RATE);
  const i1 = Math.round(to * RATE);
  for (let d = -span; d <= span; d++) {
    let score = 0;
    for (let i = i0; i < i1; i++) score += a[i] * b[i + d];
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

export function measure(dir = mkdtempSync(join(tmpdir(), "avt-mix-"))) {
  const song = join(dir, "song.wav");
  const voice = join(dir, "voice.mp3");
  run("ffmpeg", [
    "-y",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    `aevalsrc=${SETUP.songAmp}*sin(2*PI*220*t)|${SETUP.songAmp}*sin(2*PI*330*t):s=44100:d=30`,
    "-c:a",
    "pcm_s16le",
    song,
  ]);
  run("ffmpeg", [
    "-y",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    `aevalsrc=${SETUP.voiceAmp}*sin(2*PI*1000*t):s=44100:d=${SETUP.voiceSeconds}`,
    "-ac",
    "1",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "128k",
    voice,
  ]);
  const voiceSeconds = Number(
    run("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "csv=p=0",
      voice,
    ]).trim(),
  );

  const plain = cut();
  const placed = addSound(plain, {
    id: "vo",
    kind: "voiceover",
    assetId: "voice",
    name: "tone",
    fileName: "voice.mp3",
    durationSeconds: voiceSeconds,
    start: SETUP.voiceStart,
    gainDb: SETUP.voiceGainDb,
    songDuckDb: SETUP.duckDb,
  });
  const outs = {};
  for (const [name, seq] of [
    ["songOnly", plain],
    ["mixed", placed],
  ]) {
    const plan = planRender(seq, {
      kind: "proxy",
      songPath: song,
      songDurationSeconds: 30,
      sounds: { vo: { path: voice, durationSeconds: voiceSeconds } },
    });
    const out = join(dir, `${name}.mp4`);
    run(
      plan.argv[0],
      plan.argv.slice(1).map((a) => (a === "OUTPUT" ? out : a)),
    );
    outs[name] = { file: out, plan };
  }
  const probe = (file) =>
    JSON.parse(
      run("ffprobe", [
        "-v",
        "error",
        "-select_streams",
        "a:0",
        "-show_entries",
        "stream=sample_rate,channels:format=duration",
        "-of",
        "json",
        file,
      ]),
    );
  const a = decode(outs.songOnly.file);
  const b = decode(outs.mixed.file);
  const v0 = SETUP.voiceStart;
  const v1 = SETUP.voiceStart + SETUP.voiceSeconds;
  return {
    dir,
    voiceSecondsProbed: voiceSeconds,
    songOnly: {
      probe: probe(outs.songOnly.file),
      audioChain: outs.songOnly.plan.filterComplex.split(";").pop(),
    },
    mixed: { probe: probe(outs.mixed.file), sounds: outs.mixed.plan.inputs.sounds },
    voiceOnsetSeconds: onset(b.left, 1000, SETUP.voiceAmp * Math.pow(10, SETUP.voiceGainDb / 20)),
    voiceAmplitude: {
      left: amplitude(b.left, 1000, v0 + 0.3, v1 - 0.3),
      right: amplitude(b.right, 1000, v0 + 0.3, v1 - 0.3),
    },
    // the file's own level, read as the one channel it has
    voiceInFile: amplitude(decode(voice, 1).left, 1000, 0.3, SETUP.voiceSeconds - 0.3),
    voiceInSongOnly: amplitude(a.left, 1000, v0 + 0.3, v1 - 0.3),
    song220: {
      songOnlyBefore: amplitude(a.left, 220, 1, 3),
      mixedBefore: amplitude(b.left, 220, 1, 3),
      mixedUnderVoice: amplitude(b.left, 220, v0 + 0.3, v1 - 0.3),
      mixedAfter: amplitude(b.left, 220, v1 + 0.5, 9),
    },
    song330Right: {
      songOnlyBefore: amplitude(a.right, 330, 1, 3),
      mixedBefore: amplitude(b.right, 330, 1, 3),
    },
    songLagSamples: { before: lag(a.left, b.left, 1, 3), after: lag(a.left, b.left, v1 + 0.5, 9) },
    lowerDb:
      20 * Math.log10(amplitude(b.left, 220, v0 + 0.3, v1 - 0.3) / amplitude(b.left, 220, 1, 3)),
    peak: b.left.reduce((m, x) => Math.max(m, Math.abs(x)), 0),
  };
}

if (import.meta.url === `file://${process.argv[1]}`)
  console.log(JSON.stringify(measure(process.argv[2]), null, 2));
