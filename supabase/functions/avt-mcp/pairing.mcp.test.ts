import { describe, expect, it } from "vitest";
import { TOOLS } from "./contract.ts";
import { PAIRING_TOOLS, runPairingTool } from "./pairingHandlers.ts";

describe("machine pairing mcp tool", () => {
  it("is listed, costs nothing, and returns a code rather than a credential", async () => {
    expect(TOOLS.map((t) => t.name)).toContain("create_machine_pairing_code");
    expect(PAIRING_TOOLS[0].description).toMatch(/\$0/);
    expect(PAIRING_TOOLS[0].description).toMatch(/never a long-lived secret/);
    const user = {
      rpc: async (_fn: string, args: Record<string, unknown>) => {
        expect(String(args.p_code_sha256)).toMatch(/^[0-9a-f]{64}$/);
        return { data: { expires_at: "2027-01-02T05:00:00Z" }, error: null };
      },
    };
    const out = await runPairingTool(user, "82a40690-4c5c-4c14-8b75-a17d688ac632");
    expect(out.pairing_code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(out).not.toHaveProperty("secret");
    expect(out.expires_in_seconds).toBe(600);
    expect(out.single_use).toBe(true);
  });
});
