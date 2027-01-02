import { describe, expect, it } from "vitest";
import {
  formatPairingCode,
  headlessScopeRefusal,
  normalizePairingCode,
  pairingCodeFromBytes,
} from "./machinePairing.ts";

describe("machine pairing", () => {
  it("normalizes a dashed code and refuses a short one", () => {
    expect(normalizePairingCode("abcd-efgh-jklm")).toBe("ABCDEFGHJKLM");
    expect(normalizePairingCode("short")).toBeNull();
    expect(formatPairingCode("ABCDEFGHJKLM")).toBe("ABCD-EFGH-JKLM");
    expect(pairingCodeFromBytes(new Uint8Array(12).fill(1))).toHaveLength(12);
  });

  it("lets a headless-render credential queue and refuses everything else", () => {
    expect(headlessScopeRefusal("headless_render", "queue_headless_render")).toBeNull();
    expect(headlessScopeRefusal("headless_render", "get_headless_render")).toBeNull();
    expect(headlessScopeRefusal("headless_render", "avt_select", { table: "video_projects" })).toBeNull();
    expect(headlessScopeRefusal("headless_render", "avt_call")).toMatch(/cannot call avt_call/);
    expect(headlessScopeRefusal("headless_render", "create_machine_pairing_code")).toMatch(/pairing/);
    expect(headlessScopeRefusal("headless_render", "avt_select", { table: "shots" })).toMatch(/cannot read shots/);
    expect(headlessScopeRefusal(null, "avt_call")).toBeNull();
  });
});
