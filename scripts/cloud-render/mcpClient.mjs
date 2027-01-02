// AVT MCP client for the Mac cloud-render command. Machine credential only. No Anthropic key.
import { fetchIpv4 } from "./netPrefer.mjs";

export const DEFAULT_MCP_URL = "https://qoyxgnkvjukovkrvdaiq.supabase.co/functions/v1/avt-mcp";

export function parseToolResult(payload) {
  if (payload?.error) throw new Error(payload.error.message || JSON.stringify(payload.error));
  const result = payload?.result ?? payload;
  if (result?.isError) {
    const text = result?.content?.[0]?.text ?? "the AVT tool failed";
    try {
      const parsed = JSON.parse(text);
      throw new Error(parsed.error || parsed.detail || text);
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error(text);
      throw error;
    }
  }
  const text = result?.content?.[0]?.text;
  if (typeof text === "string") {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  return result;
}

export function createMcpClient({ url = process.env.AVT_MCP_URL || DEFAULT_MCP_URL, secret, fetchImpl = fetchIpv4 } = {}) {
  if (!secret || !/^[0-9a-f]{64}$/.test(secret)) {
    throw new Error("AVT machine credential missing. Put the 64-character secret in AVT_BATCH_SECRET or ~/.config/avt/cloud-render.env. Create one in AVT Settings → Machine credentials.");
  }
  let nextId = 1;
  async function rpc(method, params) {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${secret}`,
        "x-batch-secret": secret,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(payload?.error?.message || `AVT MCP HTTP ${res.status}`);
    return payload;
  }
  return {
    async call(name, args = {}) {
      return parseToolResult(await rpc("tools/call", { name, arguments: args }));
    },
  };
}
