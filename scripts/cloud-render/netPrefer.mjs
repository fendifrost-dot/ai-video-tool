// Mac Studio IPv6 to Google and Supabase times out. Every CLI request uses IPv4.
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";

dns.setDefaultResultOrder("ipv4first");
if (typeof net.setDefaultAutoSelectFamily === "function") net.setDefaultAutoSelectFamily(false);

export const FETCH_TIMEOUT_MS = 20_000;
export const COMPUTE_TIMEOUT_MS = 10_000;

export function abortError(signal) {
  const error = new Error(signal?.reason instanceof Error ? signal.reason.message : "wake budget exceeded");
  error.code = "L4_UNAVAILABLE";
  return error;
}

export function ipv4Fetch(url, init = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const lib = parsed.protocol === "http:" ? http : https;
    const headers = { ...(init.headers ?? {}) };
    const req = lib.request({
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port || undefined,
      path: `${parsed.pathname}${parsed.search}`,
      method: init.method || "GET",
      headers,
      family: 4,
      autoSelectFamily: false,
      lookup(hostname, options, callback) {
        dns.lookup(hostname, { family: 4 }, callback);
      },
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        resolve(new Response(Buffer.concat(chunks), { status: res.statusCode ?? 0, headers: res.headers }));
      });
    });
    const onAbort = () => {
      req.destroy(abortError(init.signal));
    };
    if (init.signal) {
      if (init.signal.aborted) {
        onAbort();
        return;
      }
      init.signal.addEventListener("abort", onAbort, { once: true });
    }
    req.on("error", reject);
    if (init.body) req.write(init.body);
    req.end();
  });
}

export async function fetchIpv4(url, init = {}, { fetchImpl = ipv4Fetch, timeoutMs = FETCH_TIMEOUT_MS, retries = 3, signal } = {}) {
  let last = null;
  for (let attempt = 1; attempt <= retries; attempt++) {
    if (signal?.aborted) throw abortError(signal);
    const timeout = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      return await fetchImpl(url, { ...init, signal: combined });
    } catch (error) {
      last = error;
      if (signal?.aborted) throw abortError(signal);
      if (attempt === retries) break;
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
    }
  }
  throw last instanceof Error ? last : new Error("fetch failed");
}
