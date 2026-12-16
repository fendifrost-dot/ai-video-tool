import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { SupabaseClient } from "@supabase/supabase-js"
import { supabase } from "@/lib/supabase"
import { projectAssetsKeys, bucketForAssetType } from "@/lib/queries/projectAssets"
import type { ProjectAssetType } from "@/integrations/supabase/aliases"
import { assemble, classify, restore, verify, type Entry } from "@/lib/brandDelivery"
import { Button } from "@/components/ui/button"

// New views are absent from the generated types until the schema refresh.
const client = supabase as unknown as SupabaseClient
type Receipt = {
  run_id: string
  archive_id: string | null
  expected_count: number
  missing_count: number
  media_to_file: string[]
}

async function recover(projectId: string, run: Receipt, progress: (s: string) => void) {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || !run.archive_id) throw Error("Sign in to access the archive.")
  const { data: a, error } = await client
    .from("avt_production_archives")
    .select("sha256,size_bytes")
    .eq("project_id", projectId)
    .eq("id", run.archive_id)
    .single()
  if (error || !a) throw Error("Archive unavailable.")
  const { data: entries, error: err } = await client
    .from("avt_brand_file_status")
    .select("filename,file_role,sha256,bytes,file_state")
    .eq("project_id", projectId)
    .eq("run_id", run.run_id)
  if (err || !entries) throw Error("Unable to load file list.")
  const bytes = await assemble(a, async (offset, length) => {
    progress("Checking archive " + Math.floor((100 * offset) / a.size_bytes) + "%")
    const result = await client.rpc("avt_read_production_archive", {
      p_project_id: projectId,
      p_archive_id: run.archive_id,
      p_offset: offset,
      p_length: length,
    })
    if (result.error || result.data?.offset !== offset || result.data?.sha256 !== a.sha256) {
      throw Error("Archive read failed.")
    }
    return Uint8Array.from(atob(result.data.data_base64), (c) => c.charCodeAt(0))
  })
  const zip = await (await import("jszip")).default.loadAsync(bytes)
  return restore(
    entries as Entry[],
    async (e) => {
      const file = zip.file(e.filename)
      if (!file || file.dir || e.bytes > 200 * 1024 * 1024 || file.unsafeOriginalName !== e.filename) {
        throw Error("Unexpected archive member.")
      }
      return new Promise<Uint8Array>((resolve, reject) => {
        const out = new Uint8Array(e.bytes)
        let cursor = 0
        type Stream = {
          on(k: "data", fn: (data: Uint8Array) => void): Stream
          on(k: "error", fn: (error: unknown) => void): Stream
          on(k: "end", fn: () => void): Stream
          resume(): void
          pause(): void
        }
        const stream = (file as unknown as { internalStream(k: "uint8array"): Stream }).internalStream("uint8array")
        stream
          .on("data", (part) => {
            if (cursor + part.length > out.length) {
              stream.pause()
              reject(Error("Invalid file size."))
              return
            }
            out.set(part, cursor)
            cursor += part.length
          })
          .on("error", reject)
          .on("end", () => (cursor === out.length ? resolve(out) : reject(Error("Incomplete file."))))
          .resume()
      })
    },
    async (e, b) => {
      progress("Verifying " + e.filename)
      const { type, ext, contentType } = classify(e)
      const bucket = bucketForAssetType(type as ProjectAssetType)
      const path = [user.id, projectId, "brand", e.sha256 + "." + ext].join("/")
      const storage = supabase.storage.from(bucket)
      // A1: always set contentType. storage-js defaults Uint8Array uploads to text/plain otherwise.
      const put = await storage.upload(path, new Uint8Array(b), { upsert: false, contentType })
      if (put.error && !/duplicate|already exists/i.test(put.error.message)) throw put.error
      const check = await storage.download(path)
      if (check.error || !check.data) throw Error("Could not verify " + e.filename)
      await verify(new Uint8Array(await check.data.arrayBuffer()), e)
      const result = await client.rpc("avt_file_archived_media_v1", {
        p_project: projectId,
        p_run: run.run_id,
        p_name: e.filename,
      })
      if (result.error || !result.data) throw Error(result.error?.message || "Filing failed.")
    },
  )
}

export function BrandDeliveries({ projectId }: { projectId: string }) {
  const qc = useQueryClient()
  const [progress, setProgress] = useState("")
  const [busy, setBusy] = useState(false)
  const queryKey = ["brand-deliveries", projectId]
  const runs = useQuery({
    queryKey,
    queryFn: async () => {
      const { data, error } = await client
        .from("avt_brand_run_status")
        .select("run_id,archive_id,expected_count,missing_count,media_to_file")
        .eq("project_id", projectId)
        .order("recorded_at", { ascending: false })
      if (error) throw error
      return data as Receipt[]
    },
  })
  if (runs.isError) return <p role="alert">Delivery status unavailable. Refresh to retry.</p>
  if (!runs.data?.length) return null
  async function start(run: Receipt) {
    setBusy(true)
    try {
      const { saved, skipped } = await recover(projectId, run, setProgress)
      const note = skipped.length ? ` Skipped ${skipped.length}: ${skipped.join(", ")}.` : ""
      setProgress("Verified and filed " + saved + " media files." + note)
    } catch (e) {
      setProgress((e instanceof Error ? e.message : "Transfer interrupted.") + " Retry to resume.")
    } finally {
      await Promise.all([
        qc.invalidateQueries({ queryKey }),
        qc.invalidateQueries({ queryKey: projectAssetsKeys.forProject(projectId) }),
      ])
      setBusy(false)
    }
  }
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="font-medium">Production deliveries</h2>
      {runs.data.map((run) => (
        <div key={run.run_id} className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>
            {run.expected_count} files · {run.missing_count} missing · {run.media_to_file.length} awaiting filing
          </span>
          {run.archive_id && run.media_to_file.length > 0 && (
            <Button disabled={busy} onClick={() => start(run)}>
              Save to AVT
            </Button>
          )}
        </div>
      ))}
      <p className="break-words text-sm" aria-live="polite">
        {progress}
      </p>
    </section>
  )
}
