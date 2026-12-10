import { describe, expect, it } from "vitest";
import { craneJobView, isPreviewJob, nextPollMs } from "./craneJob";

const done = {
  id: "388dbfb6-aae9",
  status: "complete",
  output_bucket: "project-exports",
  output_path: "u/p/renders/x.mp4",
  error: null,
};

describe("craneJobView", () => {
  it("shows a finished full render and says it is one", () => {
    const view = craneJobView({ ...done, settings: { preflight: { preview: false } } });
    expect(view).toMatchObject({
      kind: "ready",
      bucket: "project-exports",
      path: "u/p/renders/x.mp4",
    });
    expect(view.kind === "ready" && view.note).toMatch(/^Full render is ready/);
  });

  it("says when the full render was made with the finish, and never says so of a preview", () => {
    const full = craneJobView({ ...done, settings: { preflight: { preview: false }, inputs: { finish: {} } } });
    expect(full.kind === "ready" && full.note).toBe("Full render is ready, with the finish (scene to his white, lens, outline, vignette, grain; not relit or graded). Silent review draft. Not the selected take.");
    const plain = craneJobView({ ...done, settings: { preflight: { preview: false }, inputs: {} } });
    expect(plain.kind === "ready" && plain.note).toBe("Full render is ready. Silent review draft. Not the selected take.");
    const preview = craneJobView({ ...done, settings: { preflight: { preview: true }, inputs: { finish: { grain: 1 } } } });
    expect(preview.kind === "ready" && preview.note).toBe("Preview is ready. Silent review draft. Not the selected take.");
  });

  it("names the job when it was found on opening the shot", () => {
    const view = craneJobView({ ...done, settings: { preflight: { preview: true } } }, true);
    expect(view.kind === "ready" && view.note).toMatch(
      /last crane job, 388dbfb6\. Preview is ready/,
    );
  });

  it("keeps watching a job that has not ended, and says whether the Studio has started it", () => {
    // the statuses the table allows before an end: planned, queued, rendering
    for (const status of ["planned", "queued", "rendering"]) {
      expect(craneJobView({ ...done, status, output_path: null })).toMatchObject({
        kind: "waiting",
        jobId: "388dbfb6-aae9",
      });
    }
    const queued = craneJobView({ ...done, status: "queued", output_path: null }, true);
    const rendering = craneJobView({ ...done, status: "rendering", output_path: null }, true);
    expect(queued.kind === "waiting" && queued.note).toMatch(/is waiting for the Studio/);
    expect(rendering.kind === "waiting" && rendering.note).toMatch(
      /is still rendering on the Studio/,
    );
  });

  it("names the job on a failure found on opening the shot", () => {
    expect(craneJobView({ ...done, status: "failed", error: "Blender stopped" }, true)).toEqual({
      kind: "failed",
      note: "This shot's last crane job, 388dbfb6, failed: Blender stopped",
    });
  });

  it("reports a failure with the worker's words, and shows nothing for no job or a cancelled one", () => {
    expect(craneJobView({ ...done, status: "failed", error: "Blender stopped" })).toEqual({
      kind: "failed",
      note: "Blender stopped",
    });
    expect(craneJobView(null)).toEqual({ kind: "none" });
    expect(craneJobView({ ...done, status: "cancelled" })).toEqual({ kind: "none" });
  });

  it("does not show a job that says complete but has no file", () => {
    expect(craneJobView({ ...done, output_path: null })).toEqual({ kind: "none" });
  });
});

describe("isPreviewJob", () => {
  it("reads the preflight kept on the row, and takes anything else as a full render", () => {
    expect(isPreviewJob({ settings: { preflight: { preview: true } } })).toBe(true);
    expect(isPreviewJob({ settings: { preflight: {} } })).toBe(false);
    expect(isPreviewJob({ settings: null })).toBe(false);
  });
});

describe("nextPollMs", () => {
  it("outlasts a full render: T1 took 14 minutes and the old watch gave up at 6", () => {
    expect(nextPollMs(0)).toBe(4000);
    expect(nextPollMs(5 * 60 * 1000)).toBe(4000);
    expect(nextPollMs(14 * 60 * 1000)).toBe(15000);
    expect(nextPollMs(2 * 60 * 60 * 1000)).toBe(15000);
    expect(nextPollMs(3 * 60 * 60 * 1000)).toBeNull();
  });
});
