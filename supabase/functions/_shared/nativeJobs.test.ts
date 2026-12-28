// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  acceptNativeReport,
  canonicalJson,
  effectPresetInserts,
  locateNativeInput,
  nativeOutputPath,
  planNativeJob,
  settleQcReport,
  type CatalogRow,
} from "./nativeJobs.ts";

const PROJECT = "764a63d2-93cd-44f3-905f-292f14ab2f51";
const CLIP = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const MATTE = "33333333-3333-4333-8333-333333333333";

const catalog = JSON.parse(
  readFileSync(new URL("../../../scripts/vfx/effect_catalog.json", import.meta.url), "utf8"),
) as CatalogRow[];

describe("native job plans", () => {
  it("accepts one named effect and refuses a look the shot did not set", () => {
    const plan = planNativeJob("vfx", { effect: "flash_frame" }, [CLIP]);
    expect(plan.ok).toBe(true);
    if (plan.ok)
      expect(plan.value).toMatchObject({
        video: true,
        roles: ["clip"],
        grainPasses: 0,
        audio: "copied",
      });
    expect(planNativeJob("vfx", {}, [CLIP]).ok).toBe(false);
    expect(planNativeJob("vfx", { effect: "light_wrap" }, [CLIP]).ok).toBe(false);
    const wrap = planNativeJob(
      "vfx",
      { effect: "light_wrap", params: { side: "left", color: [255, 180, 80] } },
      [CLIP],
    );
    expect(wrap.ok).toBe(true);
  });

  it("refuses blood on the performer, a shifted song, a path, and an overwrite", () => {
    expect(
      planNativeJob("vfx", { effect: "light_leak", on_performer: true, params: { strength: 8 } }, [
        CLIP,
      ]).ok,
    ).toBe(false);
    expect(
      planNativeJob(
        "vfx",
        {
          effect: "light_wrap",
          subject: "fendi_performance",
          params: { side: "left", color: [200, 0, 0] },
        },
        [CLIP],
      ).ok,
    ).toBe(false);
    const warm = planNativeJob(
      "vfx",
      {
        effect: "light_wrap",
        subject: "fendi_performance",
        params: { side: "left", color: [255, 180, 80] },
      },
      [CLIP],
    );
    expect(warm.ok).toBe(true);
    expect(planNativeJob("vfx", { effect: "flash_frame", shift_audio: 0.2 }, [CLIP]).ok).toBe(
      false,
    );
    expect(planNativeJob("vfx", { effect: "flash_frame", src: "/tmp/take.mp4" }, [CLIP]).ok).toBe(
      false,
    );
    expect(planNativeJob("vfx", { effect: "flash_frame", overwrite: true }, [CLIP]).ok).toBe(false);
    expect(
      planNativeJob("vfx", { effect: "speed_ramp", params: { subject: "fendi_performance" } }, [
        CLIP,
      ]).ok,
    ).toBe(false);
  });

  it("keeps a locked beat cut where it is and does not take a file path", () => {
    const settings = {
      shot_list: {
        slots: [
          {
            slot: "a",
            length_frames: 12,
            subject: "fendi_performance",
            locked: true,
            timelineIn: 1.5,
            timelineOut: 2,
            timelineInFrame: 36,
            timelineOutFrame: 48,
          },
          { slot: "b", length_frames: 12, subject: "no_fendi" },
        ],
      },
      beat_grid: { fps: 24, beats: [{ frame: 0, downbeat: true }] },
      assets: { a: { asset_id: CLIP, locked: true }, b: { asset_id: OTHER } },
      transition: "whip_left",
    };
    const plan = planNativeJob("beat_cut", settings, []);
    expect(plan.ok).toBe(true);
    if (plan.ok)
      expect(plan.value).toMatchObject({ reportOnly: true, audio: "untouched", roles: [] });
    expect(planNativeJob("beat_cut", { ...settings, shift_cuts: true }, []).ok).toBe(false);
    expect(planNativeJob("beat_cut", { ...settings, transition: "film_burn" }, []).ok).toBe(false);
    expect(planNativeJob("beat_cut", settings, [CLIP]).ok).toBe(false);
  });

  it("plans a lens look without a default preset or a second grain pass", () => {
    const optical = planNativeJob(
      "lens_look",
      { focal_mm: 85, f_stop: 1.8, subject_m: 2, background_m: 6 },
      [CLIP],
    );
    expect(optical.ok).toBe(true);
    if (optical.ok) expect(optical.value.grainPasses).toBe(0);
    expect(
      planNativeJob("lens_look", { lens: "portrait_85", grain: { strength: 1.7 } }, [CLIP]).ok,
    ).toBe(false);
    const graded = planNativeJob(
      "lens_look",
      { grade: { strength: 0.4 }, grain: { strength: 1.7 } },
      [CLIP, OTHER],
    );
    expect(graded.ok).toBe(true);
    if (graded.ok) {
      expect(graded.value.roles).toEqual(["clip", "bank"]);
      expect(graded.value.grainPasses).toBe(1);
    }
    const guide = planNativeJob("lens_look", { shoot_guide: { lens: "85" } }, []);
    expect(guide.ok).toBe(true);
    if (guide.ok) expect(guide.value).toMatchObject({ video: false, reportOnly: true, roles: [] });
    expect(planNativeJob("lens_look", { focal_mm: 50, start: 1.2 }, [CLIP]).ok).toBe(false);
  });

  it("plans a cinetic titles film and a pace review without filling in copy", () => {
    const titles = planNativeJob(
      "cinetic",
      {
        mode: "titles",
        seconds: 20,
        width: 1080,
        height: 1920,
        fps: 30,
        bpm: 100,
        lines: [{ t: 0, text: "HOLD THE LINE" }],
      },
      [],
    );
    expect(titles.ok).toBe(true);
    if (titles.ok) expect(titles.value).toMatchObject({ video: true, reportOnly: false, roles: [] });
    expect(planNativeJob("cinetic", { mode: "titles", seconds: 20 }, []).ok).toBe(false);
    const withSong = planNativeJob(
      "cinetic",
      {
        mode: "titles",
        seconds: 20,
        width: 1080,
        height: 1920,
        fps: 30,
        bpm: 100,
        lines: [{ t: 0, text: "HOLD THE LINE" }],
      },
      [CLIP],
    );
    expect(withSong.ok).toBe(true);
    if (withSong.ok) expect(withSong.value.roles).toEqual(["song"]);
    const pace = planNativeJob("cinetic", { mode: "pace" }, [CLIP]);
    expect(pace.ok).toBe(true);
    if (pace.ok) expect(pace.value).toMatchObject({ reportOnly: true, roles: ["clip"], audio: "untouched" });
    expect(planNativeJob("cinetic", { mode: "pace" }, []).ok).toBe(false);
    expect(planNativeJob("cinetic", { mode: "titles", seconds: 20, width: 1080, height: 1920, fps: 30, bpm: 100, lines: [{ t: 0, text: "HOLD" }], song: "/tmp/x.wav" }, []).ok).toBe(false);
  });

  it("records framing drift and a soft close-up without failing the report", () => {
    const settled = settleQcReport([
      { name: "drift_1s", pass: false, detail: "scene redraw" },
      { name: "soft_close_up", pass: false, detail: "soft" },
      { name: "face_pixels", pass: true, detail: "0" },
    ]);
    expect(settled.pass).toBe(true);
    expect(settled.noted.map((item) => item.name).sort()).toEqual(["drift_1s", "soft_close_up"]);
    const failed = settleQcReport([
      { name: "drift_1s", pass: false },
      { name: "face_pixels", pass: false, detail: "diff 4" },
    ]);
    expect(failed.pass).toBe(false);
    expect(failed.checks.map((item) => item.name)).toEqual(["face_pixels"]);
    const probe = planNativeJob("qc", { probe: { width: 1080 } }, []);
    expect(probe.ok).toBe(true);
    expect(planNativeJob("qc", { probe: { width: 1080 }, reject_framing_drift: true }, []).ok).toBe(
      false,
    );
    expect(planNativeJob("qc", { gates: ["realism"] }, [CLIP]).ok).toBe(true);
    expect(planNativeJob("qc", { gates: ["hero"] }, [CLIP]).ok).toBe(false);
  });

  it("hashes a settled report the same way the worker does", () => {
    const body = {
      checks: [{ detail: "0", name: "face_pixels", pass: true }],
      noted: [{ detail: "scene", informational: true, name: "drift_1s", pass: true }],
      pass: true,
    };
    const hash = createHash("sha256").update(canonicalJson(body)).digest("hex");
    expect(hash).toBe("de63e2e44beebfeadc41207b5cbb4616c1b4bcd4157bec55c802ae4f6f0e23a7");
    const accepted = acceptNativeReport("qc", {
      sha256: hash,
      qc: { checks: body.checks, noted: [{ name: "drift_1s", pass: false, detail: "scene" }] },
    });
    expect(accepted.ok).toBe(true);
    if (accepted.ok) expect(accepted.value.result.pass).toBe(true);
    expect(
      acceptNativeReport("beat_cut", {
        sha256: hash,
        document: {
          clips: [{ speed: 2, timeRemapAllowed: false, transitionSeconds: 0 }],
          audio: "untouched",
        },
      }).ok,
    ).toBe(false);
  });

  it("signs only a file in this project's folder and does not treat a read of a locked take as an overwrite", () => {
    const owner = { userId: "user", projectId: PROJECT };
    const row = {
      id: CLIP,
      user_id: "user",
      project_id: PROJECT,
      asset_type: "reference_video",
      file_url: `user/${PROJECT}/takes/a.mp4`,
      metadata_json: { locked: true },
    };
    const located = locateNativeInput("clip", row, owner, () => "project-clips", ["project-clips"]);
    expect(located.ok).toBe(true);
    if (located.ok) expect(located.value.locked).toBe(true);
    expect(
      locateNativeInput("clip", { ...row, file_url: "/tmp/a.mp4" }, owner, () => "project-clips", [
        "project-clips",
      ]).ok,
    ).toBe(false);
    expect(nativeOutputPath("user", PROJECT, "job", 2)).toBe(`user/${PROJECT}/renders/job_a2.mp4`);
  });

  it("plans a fire sim on the clip, with a matte only when the shot keeps something in front", () => {
    const params = {
      camera: { kind: "static", location: [0, -6, 1.6], rotation_deg: [85, 0, 0], lens_mm: 30 },
      emitters: [{ kind: "fire_smoke", at_px: [360, 1050] }],
    };
    const plain = planNativeJob("vfx", { effect: "fire_sim", params }, [CLIP]);
    expect(plain.ok).toBe(true);
    if (plain.ok) expect(plain.value).toMatchObject({ video: true, roles: ["clip"], audio: "copied", grainPasses: 0 });
    const kept = planNativeJob("vfx", { effect: "fire_sim", params: { ...params, matte: true } }, [CLIP, MATTE]);
    expect(kept.ok).toBe(true);
    if (kept.ok) expect(kept.value.roles).toEqual(["clip", "matte"]);
    expect(planNativeJob("vfx", { effect: "fire_sim", params: { ...params, matte: "yes" } }, [CLIP]).ok).toBe(false);
    expect(planNativeJob("vfx", { effect: "fire_sim", params: { camera: params.camera } }, [CLIP]).ok).toBe(false);
    expect(planNativeJob("vfx", { effect: "fire_sim", params: { emitters: params.emitters } }, [CLIP]).ok).toBe(false);
  });

  it("syncs the catalog once", () => {
    expect(catalog.length).toBeGreaterThan(30);
    expect(catalog.every((row) => Object.keys(row.params_defaults).length === 0)).toBe(true);
    const first = effectPresetInserts([], catalog);
    expect(first).toHaveLength(catalog.length);
    expect(
      effectPresetInserts(
        first.map((row) => row.slug),
        catalog,
      ),
    ).toEqual([]);
    const params = {
      progress: 1,
      side: "left",
      color: [1, 2, 3],
      floor_row: 8,
      density: 0.2,
      sigma: 1,
      seed: 1,
      plate_black: 16,
      amount: 2,
      direction: "left",
      threshold: 8,
      pieces: 4,
      strength: 4,
      subject: "ai_broll",
      camera: { kind: "static", location: [0, -6, 1.6], rotation_deg: [85, 0, 0], lens_mm: 30 },
      emitters: [{ kind: "fire", at: [0, 0, 0] }],
    };
    for (const row of catalog.filter((item) => item.family === "effect")) {
      const roles = planNativeJob(
        "vfx",
        { effect: row.slug, params },
        row.slug === "fog_haze" || row.slug === "mask_reveal" || row.slug === "match_cut"
          ? [CLIP, OTHER, MATTE]
          : row.slug === "smoke_ember_burst" ||
              row.slug === "page_turn" ||
              row.slug === "luma_wipe" ||
              row.slug === "split_screen"
            ? [CLIP, OTHER]
            : [CLIP],
      );
      expect(roles.ok, row.slug).toBe(true);
    }
  });
});
