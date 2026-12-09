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
    expect(tool!.description).toMatch(/Schema 2026-12-09d/);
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

  it("reads an empty shot without filling c16", async () => {
    const user = fakeUser({ id: "shot-1", project_id: "proj-1", shot_number: 4, crane_json: null });
    const got = await runCraneTool(user, "get_shot_crane", { shot_id: "shot-1" });
    expect(got.move.rise).toBeNull();
    expect(got.move.push).toBeNull();
  });
});
