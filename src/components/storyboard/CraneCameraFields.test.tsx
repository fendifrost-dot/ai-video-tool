import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BlenderJobPanel } from "./BlenderJobPanel";
import { CAMERA_ROW_EMPTY, HIS_SIZE_PARTIAL } from "../../../supabase/functions/_shared/crane/move";

const db = vi.hoisted(() => ({ crane: null as unknown, saved: [] as unknown[], queued: [] as { p_inputs: Record<string, unknown> }[] }));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { crane_json: db.crane, id: "s1", shot_number: 1 }, error: null }),
        }),
      }),
      update: (values: { crane_json: unknown }) => {
        db.crane = values.crane_json;
        db.saved.push(values.crane_json);
        return { eq: async () => ({ error: null }) };
      },
    }),
    rpc: async (_name: string, args: { p_inputs: Record<string, unknown> }) => {
      db.queued.push(args);
      return { data: "job-1", error: null };
    },
  },
}));

const BOXES = ["crane-prow", "crane-camera-focal", "crane-camera-height", "crane-camera-tilt", "crane-fg-scale", "crane-fg-pivot-x", "crane-fg-pivot-y", "crane-fg-pivot-z"];
const box = (id: string) => screen.getByTestId(id) as HTMLInputElement;
const type = (id: string, value: string) => fireEvent.change(box(id), { target: { value } });

async function open() {
  render(<BlenderJobPanel projectId="p1" shotId="s1" shotType="performance" />);
  fireEvent.change(screen.getByTestId("blender-job-method"), { target: { value: "meditate-crane" } });
  expect(await screen.findByTestId("crane-camera-group")).toBeTruthy();
}

function fillMove() {
  for (const [id, value] of [["crane-plate", "set/plate.png"], ["crane-clean", "set/clean.png"], ["crane-layers", "set/layers"], ["crane-frames", "8"], ["crane-rise", "0"], ["crane-push", "0"], ["crane-side", "0"], ["crane-tilt", "0"], ["crane-pan", "0"]]) type(id, value);
}

describe("the camera a shot was filmed with, and his size", () => {
  beforeEach(() => {
    db.crane = null;
    db.saved.length = 0;
    db.queued.length = 0;
  });

  it("starts with every box empty and says what a job would use, with no hidden row", async () => {
    await open();
    for (const id of BOXES) expect(box(id).value, id).toBe("");
    const summary = screen.getByTestId("crane-camera-summary").textContent ?? "";
    expect(summary).toContain("camera row EMPTY, so the job will not be queued");
    expect(summary).toContain("focal 1564.45 px of 1080 (the set's own, camera 6547's)");
    expect(summary).toContain("height 1 m (the set's own, camera 6547's)");
    expect(summary).toContain("his card unscaled");
    expect(summary).not.toContain("960");
    expect(screen.getByTestId("crane-camera-row-empty").textContent).toBe(CAMERA_ROW_EMPTY);
    expect(document.body.textContent).toMatch(/Focal length, pixels of the 1080-wide frame, optional/);
    expect(document.body.textContent).toMatch(/His size, optional/);
    // no framing rule and nothing that switches itself on
    expect(screen.queryByTestId("crane-his-size-partial")).toBeNull();
  });

  it("does not queue a preview or a render while the camera row is empty, and fills none in", async () => {
    await open();
    fillMove();
    fireEvent.click(screen.getByTestId("crane-preview"));
    await waitFor(() => expect(screen.getByTestId("crane-note").textContent).toContain(CAMERA_ROW_EMPTY));
    fireEvent.click(screen.getByTestId("crane-render"));
    await waitFor(() => expect(screen.getByTestId("crane-note").textContent).toContain(CAMERA_ROW_EMPTY));
    expect(db.queued).toEqual([]);
    expect(box("crane-prow").value).toBe("");
    type("crane-prow", "926");
    expect(screen.queryByTestId("crane-camera-row-empty")).toBeNull();
    expect(screen.getByTestId("crane-camera-summary").textContent).toContain("camera row 926;");
    fireEvent.click(screen.getByTestId("crane-preview"));
    await waitFor(() => expect(db.queued.length).toBe(1));
    expect(db.queued[0].p_inputs.prow).toBe(926);
    for (const key of ["camera_focal", "camera_height", "camera_tilt", "fg_scale", "fg_pivot_x"]) expect(db.queued[0].p_inputs).not.toHaveProperty(key);
  });

  it("saves the shot's own camera and his size, sends them to the job, and loads them back", async () => {
    await open();
    fillMove();
    for (const [id, value] of [["crane-prow", "948"], ["crane-camera-focal", "782.225"], ["crane-camera-height", "0.2713"], ["crane-camera-tilt", "-0.681"], ["crane-fg-scale", "0.9"], ["crane-fg-pivot-x", "-0.0402"], ["crane-fg-pivot-y", "-0.2713"], ["crane-fg-pivot-z", "-2.5414"]]) type(id, value);
    expect(screen.getByTestId("crane-camera-summary").textContent).toBe(
      "A job from this shot uses: camera row 948; focal 782.225 px of 1080 (this shot's); height 0.2713 m (this shot's); tilt -0.681° (this shot's); his size 0.9 about the floor point -0.0402, -0.2713, -2.5414.",
    );
    // a camera of its own: 6547's leaves-the-set estimate is not shown as if it were this camera's
    expect(screen.getByTestId("crane-set-warning").textContent).toContain("no estimate is given for this shot");
    fireEvent.click(screen.getByTestId("crane-preview"));
    await waitFor(() => expect(db.queued.length).toBe(1));
    expect(db.saved[0]).toMatchObject({ prow: 948, cameraFocal: 782.225, cameraHeight: 0.2713, cameraTilt: -0.681, fgScale: 0.9, fgPivotX: -0.0402, fgPivotY: -0.2713, fgPivotZ: -2.5414 });
    expect(db.queued[0].p_inputs).toMatchObject({ prow: 948, camera_focal: 782.225, camera_height: 0.2713, camera_tilt: -0.681, fg_scale: 0.9, fg_pivot_x: -0.0402, fg_pivot_y: -0.2713, fg_pivot_z: -2.5414 });
  });

  it("loads a saved shot's numbers into the boxes", async () => {
    db.crane = { prow: 948, cameraFocal: 782.225, cameraHeight: 0.2713, cameraTilt: -0.681, fgScale: 0.9, fgPivotX: -0.0402, fgPivotY: -0.2713, fgPivotZ: -2.5414 };
    await open();
    await waitFor(() => expect(box("crane-camera-focal").value).toBe("782.225"));
    expect(BOXES.map((id) => box(id).value)).toEqual(["948", "782.225", "0.2713", "-0.681", "0.9", "-0.0402", "-0.2713", "-2.5414"]);
  });

  it("refuses a part of his size, on the page and on save, and assumes no floor point", async () => {
    await open();
    fillMove();
    type("crane-prow", "926");
    type("crane-fg-scale", "0.9");
    expect(screen.getByTestId("crane-his-size-partial").textContent).toBe(HIS_SIZE_PARTIAL);
    for (const id of ["crane-fg-pivot-x", "crane-fg-pivot-y", "crane-fg-pivot-z"]) expect(box(id).value).toBe("");
    fireEvent.click(screen.getByTestId("crane-save"));
    await waitFor(() => expect(screen.getByTestId("crane-note").textContent).toContain(HIS_SIZE_PARTIAL));
    fireEvent.click(screen.getByTestId("crane-preview"));
    await waitFor(() => expect(screen.getByTestId("crane-note").textContent).toContain(HIS_SIZE_PARTIAL));
    expect(db.saved).toEqual([]);
    expect(db.queued).toEqual([]);
  });

  it("reads the row and the numbers beside it as typed: 0x10 is not row 16, and nothing is saved or queued", async () => {
    await open();
    fillMove();
    for (const typedRow of ["0x10", "1e3", "9 26"]) {
      type("crane-prow", typedRow);
      expect(screen.getByTestId("crane-camera-summary").textContent, typedRow).toContain("camera row EMPTY, so the job will not be queued");
      expect(screen.getByTestId("crane-camera-row-empty").textContent, typedRow).toBe(CAMERA_ROW_EMPTY);
      fireEvent.click(screen.getByTestId("crane-save"));
      await waitFor(() => expect(screen.getByTestId("crane-note").textContent).toContain(CAMERA_ROW_EMPTY));
    }
    type("crane-prow", "926 ");
    expect(screen.queryByTestId("crane-camera-row-empty")).toBeNull();
    expect(screen.getByTestId("crane-camera-summary").textContent).toContain("camera row 926;");
    type("crane-camera-focal", "0x10");
    expect(screen.getByTestId("crane-camera-summary").textContent).toContain("focal 1564.45 px of 1080 (the set's own, camera 6547's)");
    fireEvent.click(screen.getByTestId("crane-preview"));
    await waitFor(() => expect(screen.getByTestId("crane-note").textContent).toContain("Camera focal length must be a number"));
    expect(db.saved).toEqual([]);
    expect(db.queued).toEqual([]);
    type("crane-camera-focal", " 782.225 ");
    fireEvent.click(screen.getByTestId("crane-preview"));
    await waitFor(() => expect(db.queued.length).toBe(1));
    expect(db.queued[0].p_inputs).toMatchObject({ prow: 926, camera_focal: 782.225 });
    expect(db.saved[0]).toMatchObject({ prow: 926, cameraFocal: 782.225 });
  });
});
