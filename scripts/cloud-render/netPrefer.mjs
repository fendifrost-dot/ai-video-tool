// Mac Studio IPv6 to Google and Supabase times out. Prefer IPv4 for every CLI network call.
import dns from "node:dns";
import net from "node:net";

dns.setDefaultResultOrder("ipv4first");
if (typeof net.setDefaultAutoSelectFamily === "function") net.setDefaultAutoSelectFamily(false);

export const FETCH_TIMEOUT_MS = 20_000;

export async function fetchIpv4(url, init = {}, { fetchImpl = fetch, timeoutMs = FETCH_TIMEOUT_MS, retries = 3 } = {}) {
  let last = null;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      last = error;
      if (attempt === retries) break;
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }
  throw last instanceof Error ? last : new Error("fetch failed");
}
