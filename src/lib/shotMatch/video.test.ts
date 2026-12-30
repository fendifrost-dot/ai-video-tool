import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_UPLOAD_BYTES } from "../uploadLimits";
import { analyzeClip, renderClip, type VideoMessage } from "./video";
import { requireSDR, writeChunk } from "./video.worker";
import type { Match } from "./engine";

describe("Matched MP4", () => {
  const write = (file: Blob, position: number, ...bytes: number[]) =>
    writeChunk(file, { type: "write", position, data: new Uint8Array(bytes) });

  it("fills in reserved headers without changing bytes already written", async () => {
    const payload = write(new Blob(), 4, 7, 8, 9);
    const header = write(payload, 0, 1, 2, 3, 4);
    const file = write(header, 7, 10, 11);
    expect(file.type).toBe("video/mp4");
    expect(payload.size).toBe(7);
    const reader = new FileReader();
    const bytes = new Promise<Uint8Array>((resolve, reject) => {
      reader.onerror = () => reject(reader.error);
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.readAsArrayBuffer(file);
    });
    expect(Array.from(await bytes)).toEqual([1, 2, 3, 4, 7, 8, 9, 10, 11]);
  });

  it("rejects an oversized file before allocating the chunk", () => {
    expect(() => write(new Blob(), MAX_UPLOAD_BYTES, 0)).toThrow(/upload limit/);
  });

  it("blocks high dynamic range or wide gamut before display-referred matching", () => {
    for (const space of [
      { transfer: "pq" },
      { transfer: "hlg" },
      { primaries: "bt2020" },
      { matrix: "bt2020-ncl" },
    ]) {
      expect(() => requireSDR(space as VideoColorSpaceInit)).toThrow(/Rec.709/);
    }
    expect(() => requireSDR({ primaries: "bt709", transfer: "bt709" })).not.toThrow();
  });
});

describe("Shot match worker", () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubWorker() {
    const postMessage = vi.fn(),
      terminate = vi.fn();
    let respond: (message: VideoMessage) => void = () => {};
    vi.stubGlobal(
      "Worker",
      class {
        postMessage = postMessage;
        terminate = terminate;
        onmessage?: (evt: { data: VideoMessage }) => void;
        constructor() {
          respond = (data) => this.onmessage?.({ data });
        }
      },
    );
    return { postMessage, terminate, respond: (data: VideoMessage) => respond(data) };
  }

  it("does no work when cancelled before decoding", async () => {
    const { postMessage } = stubWorker();
    const controller = new AbortController();
    controller.abort();
    await expect(analyzeClip(new Blob(), controller.signal, vi.fn())).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("reports progress and stops an in-flight operation on cancellation", async () => {
    const { terminate, respond } = stubWorker();
    const controller = new AbortController(),
      progress = vi.fn();
    const pending = analyzeClip(new Blob(), controller.signal, progress);
    respond({ ratio: 0.3 });
    expect(progress).toHaveBeenCalledWith(0.3);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(terminate).toHaveBeenCalledOnce();
  });

  it("propagates codec errors and rejects an empty result", async () => {
    const { terminate, respond } = stubWorker();
    const controller = new AbortController();
    const encode = () => renderClip(new Blob(), {} as Match, controller.signal, vi.fn());
    const failed = encode();
    respond({ error: "Unsupported audio track" });
    await expect(failed).rejects.toThrow(/audio track/);
    const empty = encode();
    respond({ result: new Blob() });
    await expect(empty).rejects.toThrow(/No MP4/);
    expect(terminate).toHaveBeenCalledTimes(2);
  });
});
