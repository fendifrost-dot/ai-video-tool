// Pairing codes and the headless-render credential scope. $0. No secret is logged here.

export const PAIRING_TTL_SECONDS = 600;
export const PAIRING_LABEL = "mac-studio-cloud-render";
export const HEADLESS_RENDER_SCOPE = "headless_render";
export const PAIRING_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

const CODE = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/;

export function normalizePairingCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return CODE.test(code) ? code : null;
}

export function formatPairingCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8, 12)}`;
}

export function pairingCodeFromBytes(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < 12; i++) out += PAIRING_ALPHABET[bytes[i]! % PAIRING_ALPHABET.length];
  return out;
}

/** Tools a mac-studio-cloud-render credential may call. Everything else is refused. */
export const HEADLESS_RENDER_SCOPE_TOOLS = new Set([
  "avt_whoami",
  "avt_select",
  "avt_insert",
  "avt_upload_asset",
  "avt_signed_url",
  "avt_job_status",
  "queue_headless_render",
  "get_headless_render",
  "avt_job_cancel",
]);

export const HEADLESS_RENDER_SCOPE_TABLES = new Set(["video_projects", "project_assets", "edit_renders"]);

export function headlessScopeRefusal(scope: string | null | undefined, tool: string, args: Record<string, unknown> = {}): string | null {
  if (scope !== HEADLESS_RENDER_SCOPE) return null;
  if (!HEADLESS_RENDER_SCOPE_TOOLS.has(tool)) {
    return `this Mac credential is limited to headless-render queue and get, and cannot call ${tool}`;
  }
  if (tool === "avt_select" || tool === "avt_insert") {
    const table = typeof args.table === "string" ? args.table : "";
    if (!HEADLESS_RENDER_SCOPE_TABLES.has(table)) {
      return `this Mac credential cannot ${tool === "avt_select" ? "read" : "write"} ${table || "that table"}`;
    }
  }
  if (tool === "avt_whoami" && args.browser_session === true) {
    return "this Mac credential cannot open a browser session";
  }
  return null;
}
