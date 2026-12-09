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
