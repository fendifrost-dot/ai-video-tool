import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryObserver } from "@tanstack/react-query";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { projectsKeys } from "./projects";
import { refreshAfterSwitch } from "./variations";

/** A project row read that takes a tick, from a "database" the test can change under it. */
function slowRead(db: { active: string }, reads: string[]) {
  return async () => {
    const seen = db.active; // what the database held when this read started
    await new Promise((r) => setTimeout(r, 20));
    reads.push(seen);
    return { id: "p1", active_variation_id: seen };
  };
}

describe("refreshAfterSwitch", () => {
  it("ends on the new working video when an older first read of the project row is still running", async () => {
    const db = { active: "old" };
    const reads: string[] = [];
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const observer = new QueryObserver(qc, {
      queryKey: projectsKeys.detail("p1"),
      queryFn: slowRead(db, reads),
    });
    const stop = observer.subscribe(() => {});
    // the page has never read the row (the cache was just dropped) and a read is in flight when the write lands
    expect(observer.getCurrentResult().data).toBeUndefined();
    db.active = "new";
    await refreshAfterSwitch(qc, "p1");
    await vi.waitFor(() =>
      expect(observer.getCurrentResult().data).toEqual({ id: "p1", active_variation_id: "new" }),
    );
    stop();
  });

  it("without stopping the older read, the refresh is folded into it and the page keeps the old video", async () => {
    // the failure this guards: what the app did before (invalidate alone), kept here so the guard is not removed by accident
    const db = { active: "old" };
    const reads: string[] = [];
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const observer = new QueryObserver(qc, {
      queryKey: projectsKeys.detail("p1"),
      queryFn: slowRead(db, reads),
    });
    const stop = observer.subscribe(() => {});
    db.active = "new";
    await qc.invalidateQueries({ queryKey: projectsKeys.detail("p1") });
    await new Promise((r) => setTimeout(r, 60));
    expect(observer.getCurrentResult().data).toEqual({ id: "p1", active_variation_id: "old" });
    expect(reads).toEqual(["old"]);
    stop();
  });
});
