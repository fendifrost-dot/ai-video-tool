import { expect, it } from "vitest"
import {
  assemble,
  restore,
  digest,
  classify,
  contentTypeFor,
  extensionOf,
  type Entry,
} from "./brandDelivery"

const bytes = new Uint8Array([1, 2, 3])
const entry = async (): Promise<Entry> => ({
  filename: "master.mp4",
  file_role: "master",
  sha256: await digest(bytes),
  bytes: 3,
  file_state: "archived_only",
})

it("resumes only the missing items and ignores support, rehearsal and motion references", async () => {
  const row = await entry()
  const rows = [row, ...["support", "rehearsal", "reference_only"].map((file_role) => ({ ...row, file_role }))]
  let count = 0
  const save = async (e: Entry) => {
    count++
    e.file_state = "asset_record_matched"
  }
  expect((await restore(rows, async () => bytes, save)).saved).toBe(1)
  expect((await restore(rows, async () => bytes, save)).saved).toBe(0)
  expect(count).toBe(1)
})

it("refuses corrupt or partial archives", async () => {
  const a = { size_bytes: 3, sha256: await digest(bytes) }
  await expect(assemble(a, async () => bytes.slice(0, 2))).rejects.toThrow()
  await expect(assemble(a, async () => new Uint8Array(3))).rejects.toThrow()
})

it("checks names, content and format before filing", async () => {
  const e = await entry()
  expect(() => classify({ ...e, filename: "../bad.mp4" })).toThrow()
  expect(() => classify({ ...e, filename: "bad.exe" })).toThrow()
  expect(() => classify({ ...e, filename: "mp4" })).toThrow()
  expect(extensionOf("inputs/logo.PDF")).toBe("pdf")
  expect((await restore([e], async () => new Uint8Array(3), async () => {})).skipped).toEqual(["master.mp4"])
})

it("pins upload content types from the extension (A1)", () => {
  expect(contentTypeFor("mp4")).toBe("video/mp4")
  expect(contentTypeFor("png")).toBe("image/png")
  expect(contentTypeFor("wav")).toBe("audio/wav")
  expect(contentTypeFor("pdf")).toBe("application/pdf")
  expect(classify({ filename: "cut.mov", file_role: "master", sha256: "a".repeat(64), bytes: 1, file_state: "archived_only" }).contentType).toBe(
    "video/quicktime",
  )
})

it("skips a bad entry and still files a later good one (A4)", async () => {
  const good = await entry()
  const bad: Entry = { ...good, filename: "bad.mxf", file_role: "master" }
  const logoBytes = new Uint8Array([9, 9])
  const logo: Entry = {
    filename: "mark.png",
    file_role: "logo",
    sha256: await digest(logoBytes),
    bytes: 2,
    file_state: "archived_only",
  }
  const saved: string[] = []
  const result = await restore([bad, good, logo], async (e) => (e.filename === "mark.png" ? logoBytes : bytes), async (e) => {
    saved.push(e.filename)
  })
  expect(result.saved).toBe(2)
  expect(result.skipped).toEqual(["bad.mxf"])
  expect(saved).toEqual(["master.mp4", "mark.png"])
})
