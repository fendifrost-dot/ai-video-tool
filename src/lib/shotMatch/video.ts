import type { Match } from "./engine";
import type { Profile } from "./types";

export type ClipAnalysis = {
  profile: Profile;
  /** A display-sized preview. Measurements always use the native frame. */
  frame: ImageData;
  /** Native center detail, for a 1:1 grain check. */
  crop: ImageData;
  /** Stable grain seed (presentation time in µs, also for variable-rate clips). */
  frameNumber: number;
  width: number;
  height: number;
  duration: number;
};

type Progress = (ratio: number) => void;
export type VideoJob = { blob: Blob; match?: Match };
export type VideoMessage = { ratio: number } | { error: string } | { result: ClipAnalysis | Blob };

// One worker per operation. Terminating releases the decoder, queued frames and
// video buffers even if the user cancels while a codec is still initializing.
function processClip(job: VideoJob, signal: AbortSignal, progress: Progress) {
  return new Promise<ClipAnalysis | Blob>((resolve, reject) => {
    signal.throwIfAborted();
    if (typeof Worker === "undefined")
      throw new Error("Video matching needs a browser with Web Workers.");
    const worker = new Worker(new URL("./video.worker.ts", import.meta.url), { type: "module" });
    function stop() {
      worker.terminate();
      signal.removeEventListener("abort", cancel);
    }
    function cancel() {
      stop();
      reject(signal.reason);
    }
    function failed() {
      stop();
      reject(
        new Error(
          "Could not run the video processor. Try reloading AVT in a current desktop browser.",
        ),
      );
    }
    signal.addEventListener("abort", cancel, { once: true });
    worker.onerror = worker.onmessageerror = failed;
    worker.onmessage = ({ data }: MessageEvent<VideoMessage>) => {
      if ("ratio" in data) return progress(data.ratio);
      stop();
      if ("error" in data) reject(new Error(data.error));
      else resolve(data.result);
    };
    try {
      worker.postMessage(job);
    } catch (error) {
      stop();
      reject(error);
    }
  });
}

export async function analyzeClip(
  blob: Blob,
  signal: AbortSignal,
  progress: Progress,
): Promise<ClipAnalysis> {
  const result = await processClip({ blob }, signal, progress);
  if (result instanceof Blob) throw new Error("No clip measurements returned.");
  return result;
}

export async function renderClip(
  blob: Blob,
  match: Match,
  signal: AbortSignal,
  progress: Progress,
): Promise<Blob> {
  const result = await processClip({ blob, match }, signal, progress);
  if (!(result instanceof Blob) || !result.size) throw new Error("No MP4 returned.");
  return result;
}
