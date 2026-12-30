import {
  BlobSource,
  Conversion,
  Input,
  MATROSKA,
  MP4,
  Mp4OutputFormat,
  Output,
  QTFF,
  Quality,
  StreamTarget,
  VideoSampleSink,
  WEBM,
  type InputVideoTrack,
  type StreamTargetChunk,
  type VideoSample,
} from "mediabunny";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "../uploadLimits";
import { applyMatch, combineProfiles, measureFrame, type Match } from "./engine";
import type { Profile } from "./types";
import type { ClipAnalysis, VideoJob, VideoMessage } from "./video";

function send(data: VideoMessage) {
  self.postMessage(data);
}

function canvas(width: number, height: number) {
  const ctx = new OffscreenCanvas(width, height).getContext("2d", {
    alpha: false,
    willReadFrequently: true,
  });
  if (!ctx) throw new Error("Could not allocate the frame canvas.");
  return ctx;
}

export function requireSDR(space: VideoColorSpaceInit) {
  // Some browsers only supply the colour tags on decoded frames.
  if (
    ["pq", "hlg", "smpte2084", "arib-std-b67"].includes(String(space.transfer)) ||
    ["bt2020", "smpte432", "smpte431"].includes(String(space.primaries)) ||
    String(space.matrix).startsWith("bt2020")
  ) {
    throw new Error("Convert this HDR or wide-gamut clip to Rec.709 SDR before matching.");
  }
}

function readFrame(ctx: OffscreenCanvasRenderingContext2D, sample: VideoSample) {
  requireSDR(sample.colorSpace);
  const { width, height } = ctx.canvas;
  if (sample.displayWidth !== width || sample.displayHeight !== height) {
    throw new Error("The clip changes frame size. Convert it to a constant size before matching.");
  }
  sample.draw(ctx, 0, 0);
  return ctx.getImageData(0, 0, width, height);
}

async function analyze(
  track: InputVideoTrack,
  ctx: OffscreenCanvasRenderingContext2D,
): Promise<ClipAnalysis> {
  const start = Math.max(0, await track.getFirstTimestamp());
  const end = await track.computeDuration();
  if (!Number.isFinite(end) || end <= start) throw new Error("No playable duration found.");
  const { width, height } = ctx.canvas;
  const ratio = Math.min(1, 1100 / Math.max(width, height));
  const thumb = canvas(
    Math.max(1, Math.round(width * ratio)),
    Math.max(1, Math.round(height * ratio)),
  );
  thumb.imageSmoothingQuality = "high";
  const times = Array.from({ length: 9 }, (_, i) => start + (end - start) * (0.05 + (0.9 * i) / 8));
  const sink = new VideoSampleSink(track);
  const seen = new Set<number>();
  const profiles: Profile[] = [];
  let index = 0;
  let nearest = Infinity;
  let crop: ImageData | null = null;
  let frameNumber = 0;
  for await (const sample of sink.samplesAtTimestamps(times)) {
    send({ ratio: ++index / times.length });
    if (!sample) continue;
    try {
      // A short clip can show the same frame at several sample times.
      if (seen.has(sample.timestamp)) continue;
      seen.add(sample.timestamp);
      const measured = measureFrame(readFrame(ctx, sample));
      profiles.push(measured);
      // Avoid using a black transition or white flash as the look preview
      // when a nearby sample contributed to the aggregate measurements.
      const flash = measured.white <= 10 || measured.black >= 245;
      const distance = Math.abs(sample.timestamp - times[4]) + (flash ? end - start : 0);
      if (distance < nearest) {
        nearest = distance;
        const w = Math.min(width, 480),
          h = Math.min(height, 270);
        crop = ctx.getImageData(Math.floor((width - w) / 2), Math.floor((height - h) / 2), w, h);
        frameNumber = sample.microsecondTimestamp;
        thumb.drawImage(ctx.canvas, 0, 0, thumb.canvas.width, thumb.canvas.height);
      }
    } finally {
      sample.close();
    }
  }
  if (!crop || !profiles.length) throw new Error("Could not decode any frames to measure.");
  return {
    profile: combineProfiles(profiles),
    frame: thumb.getImageData(0, 0, thumb.canvas.width, thumb.canvas.height),
    crop,
    frameNumber,
    width,
    height,
    duration: end,
  };
}

// The muxer can seek back to fill in the MP4 header. Use Blob slices for
// random writes so a 4K clip never needs one contiguous output ArrayBuffer.
export function writeChunk(file: Blob, { data, position }: StreamTargetChunk) {
  const end = position + data.length;
  if (end > MAX_UPLOAD_BYTES)
    throw new Error(`The matched clip exceeds the ${MAX_UPLOAD_LABEL} upload limit.`);
  const padding = Math.max(0, position - file.size);
  if (padding > 64 * 1024 * 1024) throw new Error("MP4 index too large.");
  return new Blob([file.slice(0, position), new Uint8Array(padding), data, file.slice(end)], {
    type: "video/mp4",
  });
}

async function render(input: Input, ctx: OffscreenCanvasRenderingContext2D, match: Match) {
  if (typeof VideoEncoder === "undefined")
    throw new Error("This browser cannot encode H.264 video.");
  const { width, height } = ctx.canvas;
  if (width % 2 || height % 2) throw new Error("H.264 needs an even width and height.");
  let file = new Blob();
  const target = new StreamTarget(
    new WritableStream<StreamTargetChunk>({
      write(chunk) {
        file = writeChunk(file, chunk);
      },
    }),
    { chunked: true, chunkSize: 4 * 1024 * 1024 },
  );
  let processed = 0;
  const conversion = await Conversion.init({
    input,
    output: new Output({ format: new Mp4OutputFormat({ fastStart: "reserve" }), target }),
    tracks: "all",
    tags: {},
    trim: { start: 0 },
    showWarnings: false,
    // Keep the original presentation clock and all audio tracks. Conversion
    // remuxes compatible packets and transcodes if MP4 cannot carry them.
    video: {
      codec: "avc",
      allowTransformationMetadata: false,
      // Low QP for fine grain, with a high-bitrate fallback for hardware encoders.
      quality: new Quality({
        quantizer: 12,
        bitrate: Math.min(160_000_000, Math.max(2_500_000, width * height * 16)),
      }),
      keyFrameInterval: 2,
      process(sample) {
        const frame = readFrame(ctx, sample);
        applyMatch(frame, match, sample.microsecondTimestamp);
        processed++;
        ctx.putImageData(frame, 0, 0);
        return ctx.canvas;
      },
    },
  });
  const missing = conversion.discardedTracks[0];
  if (missing || !conversion.isValid) {
    throw new Error(
      missing?.track.isAudioTrack()
        ? "This browser cannot preserve every audio track. Convert the source to AAC before matching."
        : "This browser cannot encode this clip as H.264 at its original size.",
    );
  }
  conversion.onProgress = (ratio) => send({ ratio });
  await conversion.execute();
  if (!processed || !file.size) throw new Error("No frames were encoded.");
  await verifyTracks(input, file);
  return file;
}

// Fail closed if a browser codec reports success but emits a truncated track.
async function verifyTracks(source: Input, file: Blob) {
  const output = new Input({ source: new BlobSource(file), formats: [MP4] });
  try {
    const before = [...(await source.getVideoTracks()), ...(await source.getAudioTracks())];
    const after = [...(await output.getVideoTracks()), ...(await output.getAudioTracks())];
    if (before.length !== after.length) throw new Error("The MP4 omitted a track.");
    for (const [i, track] of before.entries()) {
      const [a, b, start, end] = await Promise.all([
        track.getFirstTimestamp(),
        track.computeDuration(),
        after[i].getFirstTimestamp(),
        after[i].computeDuration(),
      ]);
      // Allow one AAC packet of priming or padding at ordinary sample rates.
      const tolerance = track.isAudioTrack() ? 0.04 : 0.002;
      if (
        Math.abs(Math.max(0, a) - Math.max(0, start)) > tolerance ||
        Math.abs(b - end) > tolerance
      ) {
        throw new Error("The encoded track timing changed. No copy was saved.");
      }
    }
  } finally {
    output.dispose();
  }
}

async function run({ blob, match }: VideoJob) {
  if (typeof VideoDecoder === "undefined" || typeof OffscreenCanvas === "undefined") {
    throw new Error(
      "Video matching requires WebCodecs and OffscreenCanvas. Try a current desktop browser.",
    );
  }
  const input = new Input({ source: new BlobSource(blob), formats: [MP4, QTFF, WEBM, MATROSKA] });
  try {
    const tracks = await input.getVideoTracks();
    if (tracks.length !== 1) throw new Error("Matching requires a clip with one video track.");
    const track = tracks[0];
    requireSDR(await track.getColorSpace());
    if (!(await track.canDecode()))
      throw new Error("This browser cannot decode the clip. Use a Rec.709 H.264 copy.");
    const width = await track.getDisplayWidth();
    const height = await track.getDisplayHeight();
    if (width < 1 || height < 1 || width * height > 4096 * 2304) {
      throw new Error("Use a clip with a valid frame size up to 4K.");
    }
    const ctx = canvas(width, height);
    return match ? await render(input, ctx, match) : await analyze(track, ctx);
  } finally {
    input.dispose();
  }
}

if (typeof window === "undefined") {
  self.onmessage = ({ data }: MessageEvent<VideoJob>) => {
    void run(data).then(
      (result) => send({ result }),
      (error) =>
        send({ error: error instanceof Error ? error.message : "Could not process the clip." }),
    );
  };
}
