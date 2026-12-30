import { describe, expect, it, vi } from "vitest";
import { createGroup } from "@/lib/shotMatch/groups";
import { saveLooks } from "./shotMatch";

const db = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  maybeSingle: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({ supabase: db }));

describe("Look storage", () => {
  it("updates only one project variation and refuses stale edits", async () => {
    db.maybeSingle
      .mockResolvedValueOnce({ data: { id: "v" } })
      .mockResolvedValueOnce({ data: null });
    const groups = [createGroup(1)];
    const saved = await saveLooks("p", "v", null, groups);
    expect(db.from).toHaveBeenCalledWith("video_variations");
    expect(db.update).toHaveBeenCalledWith({ shot_match_json: saved });
    expect(db.eq).toHaveBeenCalledWith("project_id", "p");
    expect(db.eq).toHaveBeenCalledWith("id", "v");
    expect(db.is).toHaveBeenCalledWith("shot_match_json", null);
    await expect(saveLooks("p", "v", saved.revision, groups)).rejects.toThrow(/changed/);
    expect(db.eq).toHaveBeenCalledWith("shot_match_json->>revision", saved.revision);
  });
});
