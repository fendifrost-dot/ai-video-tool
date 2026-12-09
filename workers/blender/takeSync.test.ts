import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { cacheFileName, fetchInput, judgeInput, measureArgv, readMeasurement, runTakeSync } from "./takeSync.mjs";
import { pollOnce } from "./worker.mjs";

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const TAKE_ID = "bed41367-3059-4433-b9b3-37e7799c8141";
const body = (text: string) => new Response(text).body;
const fetchOf = (text: string, status = 200) => vi.fn(async () => ({ ok: status === 200, status, body: body(text) }));

describe("a file from AVT", () => {
  it("is cached under its hash, never under a name from the row", () => {
    expect(cacheFileName({ sha256: sha("a"), name: "IMG_6547.MOV" })).toBe(`${sha("a")}.mov`);
    expect(cacheFileName({ sha256: sha("a"), name: "../../etc/passwd" })).toBe(sha("a"));
    expect(cacheFileName({ sha256: sha("a"), name: "x.sh; rm -rf" })).toBe(sha("a"));
    expect(cacheFileName({ assetId: TAKE_ID, name: "song.wav" })).toBe(`asset-${TAKE_ID}.wav`);
    expect(cacheFileName({ assetId: "../x", name: "song.wav" })).toBeNull();
  });

  it("is refused when it is not the file its asset row describes", () => {
    expect(judgeInput({ role: "take", sha256: sha("a"), bytes: 1 }, { bytes: 1, sha256: sha("a") })).toEqual({ ok: true, verified: true });
    expect(judgeInput({ role: "take", sha256: sha("a"), bytes: 1 }, { bytes: 1, sha256: sha("b") })).toMatchObject({ ok: false, error: expect.stringMatching(/does not match the sha256/) });
    expect(judgeInput({ role: "take", sha256: sha("a"), bytes: 2 }, { bytes: 1, sha256: sha("a") })).toMatchObject({ ok: false, error: expect.stringMatching(/1 bytes; its asset row says 2/) });
    // a row with no hash is used, and said to be unchecked
    expect(judgeInput({ role: "song", sha256: null, bytes: null }, { bytes: 9, sha256: sha("x") })).toEqual({ ok: true, verified: false });
  });

  it("downloads, checks and keeps a good file, and leaves nothing behind for a bad one", async () => {
    const dir = mkdtempSync(join(tmpdir(), "avt-takesync-"));
    const good = { role: "take", assetId: TAKE_ID, name: "t.mov", sha256: sha("hello"), bytes: 5, signedUrl: "https://x.test/t" };
    const first = await fetchInput(good, { dir, fetchImpl: fetchOf("hello") as never });
    expect(first).toMatchObject({ sha256: sha("hello"), verified: true, cached: false });
    expect(readFileSync(first.path, "utf8")).toBe("hello");
    // the second job reads the cache and still hashes it
    const again = vi.fn();
    const second = await fetchInput(good, { dir, fetchImpl: again as never });
    expect(second).toMatchObject({ cached: true, verified: true });
    expect(again).not.toHaveBeenCalled();
    // a cached copy that went bad is thrown away and fetched again
    writeFileSync(first.path, "hellx");
    const third = await fetchInput(good, { dir, fetchImpl: fetchOf("hello") as never });
    expect(third).toMatchObject({ cached: false, verified: true });

    const bad = { role: "take", assetId: TAKE_ID, name: "u.mov", sha256: sha("expected"), bytes: null, signedUrl: "https://x.test/u" };
    await expect(fetchInput(bad, { dir, fetchImpl: fetchOf("something else") as never })).rejects.toThrow(/does not match the sha256/);
    expect(existsSync(join(dir, `${sha("expected")}.mov`))).toBe(false);
    expect(existsSync(join(dir, `${sha("expected")}.mov.part`))).toBe(false);
    await expect(fetchInput({ ...good, name: "v.mov", sha256: sha("v") }, { dir, fetchImpl: fetchOf("", 403) as never })).rejects.toThrow(/could not be fetched from AVT \(403\)/);
    await expect(fetchInput({ ...good, signedUrl: "file:///etc/passwd" }, { dir: mkdtempSync(join(tmpdir(), "avt-takesync-")) })).rejects.toThrow(/did not sign/);
  });
});

describe("the measurement", () => {
  it("is the repo's own script with two local paths and nothing from the job row", () => {
    const argv = measureArgv("/usr/bin/node", "/c/song.wav", "/c/take.mov", "/repo");
    expect(argv).toEqual(["/usr/bin/node", "--experimental-strip-types", "/repo/scripts/performance-sync.mjs", "--song", "/c/song.wav", "--take", "/c/take.mov"]);
  });

  it("reads the script's result line, and its refusal", () => {
    const match = { offsetSeconds: -23.5, driftPpm: 3, method: "browser_envelope_gcc_phat", confidence: { windowsTotal: 8, windowsConsistent: 8 } };
    expect(readMeasurement(`noise\n${JSON.stringify({ ok: true, match, confident: true })}\n`)).toEqual({ ok: true, match, confident: true });
    expect(readMeasurement(JSON.stringify({ ok: false, error: "no_match", message: "the take's audio does not line up with the song. Nothing was written." }))).toMatchObject({ ok: false, error: expect.stringMatching(/does not line up/) });
    expect(readMeasurement("")).toMatchObject({ ok: false });
    expect(readMeasurement("{not json")).toMatchObject({ ok: false });
  });

  it("stops before measuring when the claim has no song", async () => {
    await expect(runTakeSync({ inputs: [{ role: "take" }] })).rejects.toThrow(/did not include the take and the song/);
  });
});

describe("the worker loop", () => {
  it("finishes a sync job with the measurement and no upload", async () => {
    const calls: Record<string, unknown>[] = [];
    const api = vi.fn(async (b: Record<string, unknown>) => {
      calls.push(b);
      if (b.action === "claim") return { render: { id: "r1", settings: { method_id: "take-song-sync" } }, inputs: [], upload: null };
      if (b.action === "complete") return { ok: true, stored: true };
      return { ok: true };
    });
    const sync = { offsetSeconds: -23.5, driftPpm: 0, method: "m", confidence: {}, confident: true, takeSha256: null, songSha256: null, takeVerified: false, songVerified: false };
    const takeSync = vi.fn(async () => ({ sync }));
    const uploadFile = vi.fn();
    const result = await pollOnce({ api: api as never, workerId: "w", root: "/root", blender: "/b", takeSync: takeSync as never, uploadFile: uploadFile as never });
    expect(result).toEqual({ id: "r1", ok: true });
    expect(takeSync).toHaveBeenCalledOnce();
    expect(uploadFile).not.toHaveBeenCalled();
    expect(calls.find((c) => c.action === "complete")).toMatchObject({ renderId: "r1", sync });
  });

  it("fails the job with the reason when a file does not match its row", async () => {
    const calls: Record<string, unknown>[] = [];
    const api = vi.fn(async (b: Record<string, unknown>) => {
      calls.push(b);
      if (b.action === "claim") return { render: { id: "r2", settings: { method_id: "take-song-sync" } }, inputs: [] };
      return { ok: true };
    });
    const takeSync = vi.fn(async () => {
      throw new Error("the take file from AVT does not match the sha256 on its asset row");
    });
    const result = await pollOnce({ api: api as never, workerId: "w", root: "/root", blender: "/b", takeSync: takeSync as never });
    expect(result).toEqual({ id: "r2", ok: false });
    expect(calls.find((c) => c.action === "fail")).toMatchObject({ error: expect.stringMatching(/^Failed\. the take file from AVT does not match/) });
    expect(calls.some((c) => c.action === "complete")).toBe(false);
  });
});
