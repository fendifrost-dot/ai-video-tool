import { describe, expect, it } from "vitest";
import { CRANE_TOOLS, runCraneTool } from "./craneHandlers.ts";

function fakeUser(row: { id: string; project_id: string; shot_number: number; crane_json: unknown }) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const user = {
    calls,
    from(table: string) {
      return {
        select() {
          return {
            eq() {
              return { maybeSingle: async () => ({ data: table === "shots" ? row : null, error: null }) };
            },
          };
        },
        update(values: unknown) {
          row.crane_json = (values as { crane_json: unknown }).crane_json;
          return {
            eq() {
              return { select: () => ({ maybeSingle: async () => ({ data: { id: row.id }, error: null }) }) };
            },
          };
        },
      };
    },
    async rpc(fn: string, args: Record<string, unknown>) {
      calls.push({ fn, args });
      return { data: "job-1", error: null };
    },
  };
  return user;
}

describe("crane mcp tools", () => {
  it("names the four shot tools and no preset tools", () => {
    expect(CRANE_TOOLS.map((t) => t.name)).toEqual(["get_shot_crane", "set_shot_crane", "queue_crane_preview", "queue_crane_render"]);
  });

  it("lists keep_inside_set on set_shot_crane, with a description", () => {
    const tool = CRANE_TOOLS.find((t) => t.name === "set_shot_crane");
    expect(tool).toBeTruthy();
    const props = tool!.inputSchema.properties as Record<string, { description?: string }>;
    expect(Object.keys(props)[1]).toBe("keep_inside_set");
    expect(props.keep_inside_set.description).toMatch(/does not change the move/i);
    expect(tool!.description).toMatch(/keep_inside_set/);
    expect(props.lock_on).toBeTruthy();
    expect(props.lock_x).toBeTruthy();
    expect(props.lock_y).toBeTruthy();
    expect(props.lock_follow).toBeTruthy();
    expect(props.lock_from).toBeTruthy();
    expect(props.lock_to).toBeTruthy();
    expect(props.lock_keys).toBeTruthy();
    expect(props.lock_blend_in).toBeTruthy();
    expect(props.lock_blend_out).toBeTruthy();
    expect(props.lock_angle_cap).toBeTruthy();
    expect(props.lock_target_row).toBeTruthy();
    expect(props.lock_target_col).toBeTruthy();
    expect(props.lock_target_u).toBeTruthy();
    expect(props.lock_target_v).toBeTruthy();
    expect(props.subject_auto).toBeTruthy();
    expect(tool!.description).toMatch(/Schema 2026-12-10a/);
    expect(tool!.description).toMatch(/face centre/);
  });

  it("saves a deep push and a close-up, and queues that move", async () => {
    const user = fakeUser({ id: "shot-1", project_id: "proj-1", shot_number: 4, crane_json: null });
    const saved = await runCraneTool(user, "set_shot_crane", {
      shot_id: "shot-1",
      push: 4,
      rise: 2,
      side: 0.4,
      tilt: -30,
      pan: 20,
      frames: 48,
      pct: 200,
      ease: "snap",
      close_up: true,
      prow: 926,
      plate: "STUDIO/terrace/plates/c16.png",
      clean: "STUDIO/terrace/plates/c16_clean.png",
      layers: "STUDIO/terrace/layers_6547_c16",
    });
    expect(saved.move.push).toBe(4);
    expect(saved.move.zoomEnd).toBeNull();
    expect(saved.note).toMatch(/soft close-up/);
    const queued = await runCraneTool(user, "queue_crane_render", { project_id: "proj-1", shot_id: "shot-1" });
    expect(queued.job_id).toBe("job-1");
    expect(queued.cost_usd).toBe(0);
    const inputs = user.calls[0].args.p_inputs as { push: number; zoom_end: number; preview?: boolean };
    expect(inputs.push).toBe(4);
    expect(inputs.zoom_end).toBeUndefined();
    expect(inputs.preview).toBeUndefined();
    const preview = await runCraneTool(user, "queue_crane_preview", { project_id: "proj-1", shot_id: "shot-1" });
    expect(preview.preview).toBe(true);
    const previewInputs = user.calls[1].args.p_inputs as { preview: boolean; quick_check?: boolean };
    expect(previewInputs.preview).toBe(true);
    expect(previewInputs.quick_check).toBeUndefined();
    const tool = CRANE_TOOLS.find((t) => t.name === "queue_crane_preview");
    expect(tool?.description).not.toMatch(/4th/);
    expect(tool?.description).toMatch(/every frame/);
  });

  it("takes a shot's own camera and his size, says what a job will use, and does not queue without a camera row", async () => {
    const props = (CRANE_TOOLS.find((t) => t.name === "set_shot_crane")!.inputSchema.properties ?? {}) as Record<string, { description?: string }>;
    for (const key of ["camera_focal", "camera_height", "camera_tilt", "fg_scale", "fg_pivot_x", "fg_pivot_y", "fg_pivot_z"]) expect(props[key]?.description, key).toBeTruthy();
    expect(props.camera_focal.description).toMatch(/Optional/);
    expect(props.fg_scale.description).toMatch(/all four or none/);
    expect(props.prow.description).toMatch(/no stand-in/);
    const user = fakeUser({ id: "shot-1", project_id: "proj-1", shot_number: 4, crane_json: null });
    const base = { shot_id: "shot-1", frames: 48, pct: 200, rise: 0, push: 0, side: 0, tilt: 0, pan: 0, plate: "set/p.png", clean: "set/c.png", layers: "set/layers" };
    // no row: saved as a draft, and the note says the job will not be queued; nothing is filled in
    const draft = await runCraneTool(user, "set_shot_crane", base);
    expect(draft.saved).toBe(true);
    expect(draft.move.prow).toBeNull();
    expect(draft.camera_note).toContain("camera row EMPTY, so the job will not be queued");
    for (const tool of ["queue_crane_preview", "queue_crane_render"]) {
      await expect(runCraneTool(user, tool, { project_id: "proj-1", shot_id: "shot-1" })).rejects.toThrow(/Camera row is empty/);
    }
    expect(user.calls).toEqual([]);
    // a part of his size is refused at the save
    await expect(runCraneTool(user, "set_shot_crane", { ...base, prow: 948, fg_scale: 0.9 })).rejects.toThrow(/all four numbers/);
    const saved = await runCraneTool(user, "set_shot_crane", {
      ...base, prow: 948, camera_focal: 782.225, camera_height: 0.2713, camera_tilt: -0.681, fg_scale: 0.9, fg_pivot_x: -0.0402, fg_pivot_y: -0.2713, fg_pivot_z: -2.5414,
    });
    expect(saved.move).toMatchObject({ prow: 948, cameraFocal: 782.225, cameraHeight: 0.2713, cameraTilt: -0.681, fgScale: 0.9, fgPivotX: -0.0402, fgPivotY: -0.2713, fgPivotZ: -2.5414 });
    expect(saved.camera_note).toBe(
      "A job from this shot uses: camera row 948; focal 782.225 px of 1080 (this shot's); height 0.2713 m (this shot's); tilt -0.681° (this shot's); his size 0.9 about the floor point -0.0402, -0.2713, -2.5414.",
    );
    expect(saved.set_warning).toContain("no estimate is given for this shot");
    const got = await runCraneTool(user, "get_shot_crane", { shot_id: "shot-1" });
    expect(got.camera_note).toBe(saved.camera_note);
    const queued = await runCraneTool(user, "queue_crane_preview", { project_id: "proj-1", shot_id: "shot-1" });
    expect(queued.camera_note).toBe(saved.camera_note);
    expect(user.calls[0].args.p_inputs).toMatchObject({ prow: 948, camera_focal: 782.225, camera_height: 0.2713, camera_tilt: -0.681, fg_scale: 0.9, fg_pivot_x: -0.0402, fg_pivot_y: -0.2713, fg_pivot_z: -2.5414 });
    // a shot that names none sends none
    await runCraneTool(user, "set_shot_crane", { ...base, prow: 926 });
    await runCraneTool(user, "queue_crane_preview", { project_id: "proj-1", shot_id: "shot-1" });
    const plain = user.calls[1].args.p_inputs as Record<string, unknown>;
    expect(plain.prow).toBe(926);
    for (const key of ["camera_focal", "camera_height", "camera_tilt", "fg_scale", "fg_pivot_x", "fg_pivot_y", "fg_pivot_z"]) expect(plain).not.toHaveProperty(key);
  });

  it("does not save a camera row or a camera number that is not a plain number: false is not row 0 and 0x10 is not 16", async () => {
    const row = { id: "shot-1", project_id: "proj-1", shot_number: 4, crane_json: null as unknown };
    const user = fakeUser(row);
    const base = { shot_id: "shot-1", frames: 48, pct: 200, rise: 0, push: 0, side: 0, tilt: 0, pan: 0, plate: "set/p.png", clean: "set/c.png", layers: "set/layers" };
    for (const prow of [" ", false, true, [], {}, "0x10", "1e3"]) {
      await expect(runCraneTool(user, "set_shot_crane", { ...base, prow }), JSON.stringify(prow)).rejects.toThrow(/Camera row is empty/);
    }
    await expect(runCraneTool(user, "set_shot_crane", { ...base, prow: 926, camera_tilt: false })).rejects.toThrow(/Camera tilt must be a number/);
    await expect(runCraneTool(user, "set_shot_crane", { ...base, prow: 926, fg_scale: 0.9, fg_pivot_x: " ", fg_pivot_y: -1, fg_pivot_z: -2.5 })).rejects.toThrow(/His size, floor point x must be a number/);
    expect(row.crane_json).toBeNull();
    const saved = await runCraneTool(user, "set_shot_crane", { ...base, prow: "926 " });
    expect(saved.move.prow).toBe(926);
  });

  it("reads an empty shot without filling c16", async () => {
    const user = fakeUser({ id: "shot-1", project_id: "proj-1", shot_number: 4, crane_json: null });
    const got = await runCraneTool(user, "get_shot_crane", { shot_id: "shot-1" });
    expect(got.move.rise).toBeNull();
    expect(got.move.push).toBeNull();
  });
});
