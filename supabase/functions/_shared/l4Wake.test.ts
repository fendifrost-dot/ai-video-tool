import { describe, expect, it } from "vitest";
import { heartbeatFresh, launcherKeyFromVertex, parseLauncherKey, workerIdFromClaim } from "./l4Wake.ts";

describe("L4 wake", () => {
  it("treats a recent heartbeat as fresh and reads the worker id from a claim", () => {
    const now = Date.parse("2027-01-02T05:00:00Z");
    expect(heartbeatFresh("2027-01-02T04:59:30Z", now)).toBe(true);
    expect(heartbeatFresh("2027-01-02T04:50:00Z", now)).toBe(false);
    expect(workerIdFromClaim("box:30548c63-ddaf-4dce-b07c-b99382ec5aa4:gcp-l4-blender")).toBe("30548c63-ddaf-4dce-b07c-b99382ec5aa4");
  });

  it("refuses a launcher key that is not avt-render-launcher", () => {
    expect(() => parseLauncherKey(undefined)).toThrow(/not set/);
    expect(() => parseLauncherKey(JSON.stringify({ client_email: "other@example.com", private_key: "k" }))).toThrow(/avt-render-launcher/);
    expect(launcherKeyFromVertex(JSON.stringify({ client_email: "other@example.com" }))).toBeUndefined();
    expect(launcherKeyFromVertex(JSON.stringify({ client_email: "avt-render-launcher@avt-render.iam.gserviceaccount.com" }))).toContain("avt-render-launcher");
  });
});
