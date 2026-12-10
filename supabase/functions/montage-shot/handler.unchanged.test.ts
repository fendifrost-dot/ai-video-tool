// @vitest-environment node
/**
 * What montage-shot answered BEFORE the `guide` input existed, pinned.
 *
 * The snapshot beside this file was written by the function as it stood on main (commit a3451e97) and committed
 * before any line of the guide change: each case below is the whole dry-run answer (prompt to the last word, request,
 * job settings, estimate) or the whole send (the body handed to proxy-provider-call, the job row). A call without
 * `guide` must keep answering exactly this. Never update this snapshot to make a guide change pass.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { bootMontageShot, call, world, type Handler } from "./testHarness.ts";
import { P, PICTURE, SHOT_PERF, SHOT_PLACE, SHOT_PLACE_NO_LIGHT, SILENT, USER, seed } from "./testWorld.ts";

let handler: Handler;
beforeAll(async () => {
  handler = await bootMontageShot();
}, 60_000);

const LINES = [
  "0-1.4 s: the orcas surface outside the window; he is not in it",
  "HARD CUT to him in profile by the window, rapping",
  "HARD CUT to a tight shot of one orca's eye",
  "3.2-4.0 s: HARD CUT to a low angle from the seats",
].join("\n");

const CASES: Record<string, Record<string, unknown>> = {
  "1 montage of a performance shot from its dressed take": { projectId: P, shotId: SHOT_PERF, lines: LINES },
  "2 recipe F: a silent clip copied loosely, calm, with the checklist": {
    projectId: P, shotKey: "c042", reference: { assetId: SILENT }, sync: "loose", motion: "calm",
    lines: "he leans on the rail and looks down the platform",
    methodId: "recipe-f-silent-broll",
    preflight: { acknowledged: true, methodId: "recipe-f-silent-broll", deviations: [], expectedUsd: 2.219, advisory: null },
  },
  "3 b-roll montage of the place": { projectId: P, shotId: SHOT_PLACE, lines: "guards run in from the left\nHARD CUT to hands taking staffs off the rack" },
  "4 b-roll as one shot (broll-without-him)": { projectId: P, shotId: SHOT_PLACE, methodId: "broll-without-him" },
  "5 continuous take with him: lyrics and vocals": {
    projectId: P, shotId: SHOT_PERF,
    continuous: { camera: "a slow push-in", action: "He raps at the window as the train pulls in", endMotion: "the camera drifting right", seconds: 8 },
  },
  "6 continuous take of the place, a picture after it, 1080p, the shot's own light": {
    projectId: P, shotId: SHOT_PLACE,
    continuous: { camera: "a slow crane down", action: "Guards run in and take the staffs off the racks", endMotion: "the last guard running out left", seconds: 6, resolution: "1080p", images: [{ assetId: PICTURE, as: "the guards: they are these men" }] },
  },
  "7 continuous take of a place with no light of its own: the winter hour": {
    projectId: P, shotId: SHOT_PLACE_NO_LIGHT,
    continuous: { camera: "locked off", action: "Snow blows across the empty terrace", endMotion: "the snow still blowing left" },
  },
  "8 continuous take with him, mouth still": {
    projectId: P, shotId: SHOT_PERF,
    continuous: { camera: "a slow orbit left", action: "He stands at the window and watches the platform", endMotion: "the camera still orbiting left", mouth: "still", seconds: 5 },
  },
};

describe("montage-shot without a guide answers what it answered on main", () => {
  for (const [name, body] of Object.entries(CASES)) {
    it(`dry run: ${name}`, async () => {
      const w = world(seed(), USER);
      const r = await call(handler, { ...body, dryRun: true });
      expect(r.status).toBe(200);
      expect(r.json).toMatchSnapshot();
      // a dry run signs nothing, writes nothing, sends nothing
      expect(w.signed).toEqual([]);
      expect(w.writes).toEqual([]);
      expect(w.sent).toEqual([]);
    });
  }

  it("send: the montage's request to proxy-provider-call and its job row", async () => {
    const w = world(seed(), USER);
    const r = await call(handler, CASES["1 montage of a performance shot from its dressed take"]);
    expect(r.status).toBe(200);
    expect({ answer: r.json, sent: w.sent, writes: w.writes, signed: w.signed }).toMatchSnapshot();
  });

  it("send: a continuous take of the place sends no video", async () => {
    const w = world(seed(), USER);
    const r = await call(handler, CASES["6 continuous take of the place, a picture after it, 1080p, the shot's own light"]);
    expect(r.status).toBe(200);
    expect({ answer: r.json, sent: w.sent, writes: w.writes, signed: w.signed }).toMatchSnapshot();
  });

  it("refusals that stood before the guide", async () => {
    world(seed(), USER);
    const answers: Record<string, unknown> = {};
    answers.unsigned = await call(handler, { projectId: P, shotId: SHOT_PERF, dryRun: true }, false);
    answers.noShot = await call(handler, { projectId: P, dryRun: true });
    answers.framingOnContinuous = await call(handler, { projectId: P, shotId: SHOT_PERF, framing: "whole_body", dryRun: true, continuous: { camera: "a", action: "b", endMotion: "c" } });
    answers.badResolution = await call(handler, { projectId: P, shotId: SHOT_PLACE, dryRun: true, continuous: { camera: "a", action: "b", endMotion: "c", resolution: "480p" } });
    answers.brollNoLines = await call(handler, { projectId: P, shotId: SHOT_PLACE_NO_LIGHT, dryRun: true });
    expect(answers).toMatchSnapshot();
  });
});
