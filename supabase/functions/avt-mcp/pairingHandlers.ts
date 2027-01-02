// create_machine_pairing_code: a 10-minute, single-use code. Never a long-lived secret. $0.
import { PAIRING_TTL_SECONDS, formatPairingCode, pairingCodeFromBytes } from "../_shared/machinePairing.ts";

export const PAIRING_TOOLS = [
  {
    name: "create_machine_pairing_code",
    description:
      "Create a short-lived pairing code so the Mac Studio can receive a machine credential labelled mac-studio-cloud-render, limited to headless-render queue and get. The code lasts 10 minutes and works once. This returns the pairing code, never a long-lived secret. $0. Audited on the pairing row. A scoped Mac credential cannot call this.",
    inputSchema: { type: "object", properties: {} },
  },
] as const;

export const PAIRING_TOOL_NAMES = PAIRING_TOOLS.map((tool) => tool.name);

async function sha256Hex(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function runPairingTool(
  user: { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> },
  credentialId: string,
) {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const code = pairingCodeFromBytes(bytes);
  const { data, error } = await user.rpc("create_machine_pairing_code", {
    p_code_sha256: await sha256Hex(code),
    p_credential_id: credentialId || null,
  });
  if (error) throw new Error(error.message);
  const row = data && typeof data === "object" ? (data as { expires_at?: string }) : {};
  return {
    pairing_code: formatPairingCode(code),
    expires_at: row.expires_at ?? null,
    expires_in_seconds: PAIRING_TTL_SECONDS,
    single_use: true,
    label: "mac-studio-cloud-render",
    scope: "headless_render",
    note: "Run install-mac.sh --pair with this code within 10 minutes. The code is not a machine credential.",
  };
}
