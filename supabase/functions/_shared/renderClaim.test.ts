import { describe, expect, it } from "vitest";
import { sameWorkerStillOwns } from "./renderClaim.ts";

describe("a crane worker can finish after the reaper", () => {
  it("accepts the same worker while it is rendering, and after a requeue until someone else claims it", () => {
    expect(sameWorkerStillOwns({ status: "rendering", worker_id: "mac" }, "mac")).toBe(true);
    expect(sameWorkerStillOwns({ status: "queued", worker_id: null, last_worker_id: "mac" }, "mac")).toBe(true);
    expect(sameWorkerStillOwns({ status: "rendering", worker_id: "other", last_worker_id: "mac" }, "mac")).toBe(false);
    expect(sameWorkerStillOwns({ status: "cancelled", worker_id: null, last_worker_id: "mac" }, "mac")).toBe(false);
  });
});
