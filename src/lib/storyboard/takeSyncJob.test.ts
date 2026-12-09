import { describe, expect, it } from "vitest";
import { studioSyncState } from "./takeSyncJob";

const result = { offsetSeconds: -23.4567, confident: true, confidence: { windowsTotal: 8, windowsConsistent: 8 }, stored: true, takeVerified: true };

describe("a take measured on the Studio", () => {
  it("waits, then reports progress", () => {
    expect(studioSyncState(null)).toEqual({ done: false, busy: "Waiting for the Studio worker…" });
    expect(studioSyncState({ status: "queued" })).toEqual({ done: false, busy: "Waiting for the Studio worker…" });
    expect(studioSyncState({ status: "rendering", progress: 0.6 })).toEqual({ done: false, busy: "The Studio is measuring this take (60%)…" });
    expect(studioSyncState({ status: "rendering", progress: null })).toEqual({ done: false, busy: "The Studio is measuring this take…" });
  });

  it("says what was measured and asks for the confirm", () => {
    expect(studioSyncState({ status: "complete", settings: { result } })).toEqual({
      done: true,
      ok: true,
      note: "Measured on the Studio: 8 of 8 parts of the take agree. Check the preview, then confirm.",
      offsetSeconds: -23.4567,
    });
    const shaky = studioSyncState({ status: "complete", settings: { result: { ...result, confident: false, confidence: { windowsTotal: 8, windowsConsistent: 3 } } } });
    expect(shaky).toMatchObject({ done: true, ok: true, note: expect.stringMatching(/only 3 of 8 parts.*carefully/) });
  });

  it("says when a take lined up by rhythm, in words he can act on", () => {
    // IMG_6548 on Meditate: a close-up, his voice over the playback
    const both = studioSyncState({ status: "complete", settings: { result: { ...result, offsetSeconds: -12.1203, confident: false, confidence: { windowsTotal: 10, windowsConsistent: 1, rhythmWindowsTotal: 9, rhythmWindowsConsistent: 6 } } } });
    expect(both).toMatchObject({ ok: true, offsetSeconds: -12.1203, note: "Measured on the Studio, but only 1 of 10 parts of the take agree exactly and 6 of 9 parts agree by rhythm. Check the preview carefully before confirming." });
    // a rhythm vote that points somewhere else is said to disagree, never listed as support
    const apart = studioSyncState({
      status: "complete",
      settings: { result: { ...result, offsetSeconds: -12.1203, confident: false, confidence: { windowsTotal: 10, windowsConsistent: 2, rhythmWindowsTotal: 9, rhythmWindowsConsistent: 6, rhythmMedianOffsetSeconds: -12.2 } } },
    });
    expect(apart).toMatchObject({ ok: true, note: expect.stringMatching(/only 2 of 10 parts of the take agree exactly, but the rhythm of the take points 0\.08 s away \(6 of 9 parts\)/) });
    const only = studioSyncState({
      status: "complete",
      settings: { result: { ...result, method: "server_bandpass_envelope_gcc_phat_rhythm", confident: false, confidence: { windowsTotal: 10, windowsConsistent: 0, rhythmWindowsTotal: 9, rhythmWindowsConsistent: 6 } } },
    });
    expect(only).toMatchObject({ ok: true, note: expect.stringMatching(/lined up by rhythm, 6 of 9 parts agree by rhythm, good to about a frame\. His voice on set covers the playback.*carefully/) });
  });

  it("says when the file could not be checked, and when nothing was saved", () => {
    expect(studioSyncState({ status: "complete", settings: { result: { ...result, takeVerified: false } } })).toMatchObject({ note: expect.stringMatching(/no stored checksum/) });
    const kept = studioSyncState({ status: "complete", settings: { result: { ...result, stored: false, not_stored_reason: "this take already has a confirmed sync (manual)" } } });
    expect(kept).toMatchObject({ done: true, ok: false, offsetSeconds: -23.4567, note: expect.stringMatching(/not saved: this take already has a confirmed sync/) });
  });

  it("passes a failure on in the worker's own words", () => {
    expect(studioSyncState({ status: "failed", error: "Failed. the take file from AVT does not match the sha256 on its asset row" })).toMatchObject({ done: true, ok: false, note: expect.stringMatching(/does not match the sha256/) });
    expect(studioSyncState({ status: "failed", error: "" })).toMatchObject({ note: "The Studio job failed." });
    expect(studioSyncState({ status: "complete", settings: {} })).toMatchObject({ done: true, ok: false });
    expect(studioSyncState({ status: "cancelled" })).toMatchObject({ done: true, ok: false });
  });
});
