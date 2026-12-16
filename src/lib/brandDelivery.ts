// Project-scoped archive recovery. No provider, remote URL, approval or billing calls.
export type Entry = { filename: string; file_role: string; sha256: string; bytes: number; file_state: string }
export type Archive = { sha256: string; size_bytes: number }

/** Max archive size accepted by the browser assembler and by the DB CHECK (A2). */
export const ARCHIVE_MAX_BYTES = 200 * 1024 * 1024

export const roles: Record<string, string> = {
  master: "edited_clip",
  alternate: "social_cutdown",
  source: "generated_clip",
  audio: "sfx",
  captions: "lyrics_doc",
  logo: "reference_image",
  derived_logo: "reference_image",
}

const formats: Record<string, string[]> = {
  edited_clip: ["mp4", "mov", "webm"],
  social_cutdown: ["mp4", "mov", "webm"],
  generated_clip: ["mp4", "mov", "webm", "png", "jpg", "jpeg", "webp"],
  reference_image: ["png", "jpg", "jpeg", "webp", "pdf"],
  sfx: ["wav", "mp3", "m4a"],
  lyrics_doc: ["srt", "vtt"],
}

/** Matches the SQL extension rule: a real dotted suffix, not a bare token. */
export function extensionOf(filename: string): string {
  const m = filename.match(/\.([a-zA-Z0-9]+)$/)
  return m ? m[1].toLowerCase() : ""
}

export function contentTypeFor(ext: string): string {
  const types: Record<string, string> = {
    mp4: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    pdf: "application/pdf",
    wav: "audio/wav",
    mp3: "audio/mpeg",
    m4a: "audio/mp4",
    srt: "application/x-subrip",
    vtt: "text/vtt",
  }
  const type = types[ext]
  if (!type) throw Error("Unsupported media format")
  return type
}

export function classify(item: Entry) {
  const ext = extensionOf(item.filename)
  const type = roles[item.file_role]
  if (
    !Object.hasOwn(roles, item.file_role) ||
    !ext ||
    !formats[type]?.includes(ext) ||
    !/^[0-9a-f]{64}$/.test(item.sha256) ||
    !Number.isSafeInteger(item.bytes) ||
    item.bytes <= 0 ||
    item.filename.includes("\\") ||
    item.filename.split("/").some((x) => !x || x === ".." || x === ".")
  ) {
    throw Error("Invalid media entry")
  }
  return {
    type: type === "generated_clip" && ["png", "jpg", "jpeg", "webp"].includes(ext) ? "generated_still" : type,
    ext,
    contentType: contentTypeFor(ext),
  }
}

export async function digest(data: Uint8Array) {
  const bytes = await crypto.subtle.digest("SHA-256", new Uint8Array(data))
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, "0")).join("")
}

export async function verify(bytes: Uint8Array, entry: { bytes: number; sha256: string }) {
  if (bytes.length !== entry.bytes || (await digest(bytes)) !== entry.sha256) throw Error("File verification failed")
}

export async function assemble(archive: Archive, read: (offset: number, length: number) => Promise<Uint8Array>) {
  if (!Number.isSafeInteger(archive.size_bytes) || archive.size_bytes < 1 || archive.size_bytes > ARCHIVE_MAX_BYTES) {
    throw Error("Use direct storage upload for large deliveries")
  }
  const buffer = new Uint8Array(archive.size_bytes)
  for (let start = 0; start < buffer.length; ) {
    const n = Math.min(393216, buffer.length - start)
    const chunk = await read(start, n)
    if (chunk.length !== n) throw Error("Incomplete download. Retry the missing files.")
    buffer.set(chunk, start)
    start += n
  }
  await verify(buffer, { bytes: archive.size_bytes, sha256: archive.sha256 })
  return buffer
}

/**
 * Recover archived media. Skips unsupported or failing entries so a later good file
 * can still be filed (A4). Returns how many were saved and which names were skipped.
 */
export async function restore(
  entries: Entry[],
  extract: (e: Entry) => Promise<Uint8Array>,
  save: (e: Entry, b: Uint8Array) => Promise<void>,
): Promise<{ saved: number; skipped: string[] }> {
  const done = new Set<string>()
  const skipped: string[] = []
  for (const e of entries) {
    if (e.file_state !== "archived_only" || !Object.hasOwn(roles, e.file_role) || done.has(e.sha256)) continue
    try {
      classify(e)
      const bytes = await extract(e)
      await verify(bytes, e)
      await save(e, bytes)
      done.add(e.sha256)
    } catch {
      skipped.push(e.filename)
    }
  }
  return { saved: done.size, skipped }
}
