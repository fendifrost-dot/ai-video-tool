import { useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { Upload, X } from "lucide-react";
import type {
  Json,
  ProjectAssetType,
} from "@/integrations/supabase/aliases";
import {
  bucketForAssetType,
  guessAssetType,
  PROJECT_ASSET_TYPE_OPTIONS,
  readVideoDuration,
  useCreateProjectAsset,
} from "@/lib/queries/projectAssets";
import {
  buildStoragePath,
  makeUploadFilename,
  uploadResumableToBucket,
  uploadToBucket,
} from "@/lib/storage";
import {
  MAX_UPLOAD_LABEL,
  STREAM_THRESHOLD_BYTES,
} from "@/lib/uploadLimits";
import { normalizeImageForUpload } from "@/lib/image-normalize";
import { dispatchScrubProxy } from "@/lib/video/dispatchScrubProxy";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type StagedFile = {
  file: File;
  assetType: ProjectAssetType;
  uploadStatus?: "pending" | "uploading" | "done" | "error";
  /** 0..1 upload progress, populated for large (resumable) uploads. */
  progress?: number;
};

/** What real footage is: a performance take, the director's own B-roll, or a look/location reference. */
export type UploadFootageRole = "performance" | "b_roll" | "reference";

/** The asset type a piece of real footage is filed under (it is an input to the video, never a generated clip). */
function typeForFootage(file: File): ProjectAssetType {
  return file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v|mkv)$/i.test(file.name) ? "reference_video" : "reference_image";
}

export function AssetUploadDropzone({
  projectId,
  shotId,
  onUploaded,
  footageRole,
  hint,
  accept,
  testId,
}: {
  projectId: string;
  shotId?: string;
  onUploaded?: () => void;
  /**
   * Set when this drop zone takes one kind of REAL footage (Setup). Every file dropped here is filed as that kind —
   * no type to pick, and never guessed to be a generated clip.
   */
  footageRole?: UploadFootageRole;
  /** The line under "Drop files here" (what belongs in this zone). */
  hint?: string;
  accept?: string;
  testId?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [staged, setStaged] = useState<StagedFile[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const create = useCreateProjectAsset();

  async function stageFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    // For SMALL files (<= STREAM_THRESHOLD_BYTES) we materialise each File into an
    // in-memory copy (fresh File backed by an ArrayBuffer) inside the same async
    // tick. The input's `value=""` reset that follows the change event can detach
    // the underlying file source for File objects injected by browser-automation
    // tools — once detached, file.arrayBuffer() at upload time hangs forever with
    // no error. Reading bytes here, while the source is still live, sidesteps it.
    //
    // For LARGE files (multi-GB 4K masters) we MUST NOT materialise — a 1.67 GB
    // arrayBuffer() copy OOMs the tab. We keep the raw File reference; the
    // resumable (TUS) upload path streams it in 6 MB chunks without ever holding
    // the whole file in RAM.
    const incoming = Array.from(files);
    const captured: StagedFile[] = await Promise.all(
      incoming.map(async (file) => {
        const assetType = footageRole ? typeForFootage(file) : guessAssetType(file);
        if (file.size > STREAM_THRESHOLD_BYTES) {
          return { file, assetType };
        }
        const bytes = await file.arrayBuffer();
        return {
          file: new File([bytes], file.name, { type: file.type }),
          assetType,
        };
      }),
    );
    setStaged((prev) => [...prev, ...captured]);
  }

  function updateType(index: number, type: ProjectAssetType) {
    setStaged((prev) => prev.map((s, i) => (i === index ? { ...s, assetType: type } : s)));
  }

  function removeStaged(index: number) {
    setStaged((prev) => prev.filter((_, i) => i !== index));
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    void stageFiles(e.dataTransfer.files);
  }

  async function handleUpload() {
    if (staged.length === 0) return;
    setUploading(true);

    try {
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;
      if (!user) throw new Error("Not signed in");

      let succeeded = 0;
      let failed = 0;

      for (let i = 0; i < staged.length; i++) {
        const item = staged[i]!;
        setStaged((prev) =>
          prev.map((s, idx) =>
            idx === i ? { ...s, uploadStatus: "uploading" } : s,
          ),
        );
        try {
          // normalizeImageForUpload only transcodes images; large videos pass
          // through untouched (and must — we never want to buffer a 4K master).
          const file =
            item.file.size > STREAM_THRESHOLD_BYTES
              ? item.file
              : await normalizeImageForUpload(item.file);
          const bucket = bucketForAssetType(item.assetType);
          const filename = makeUploadFilename(file.name);
          const path = shotId
            ? buildStoragePath(user.id, projectId, shotId, filename)
            : buildStoragePath(user.id, projectId, filename);

          if (file.size > STREAM_THRESHOLD_BYTES) {
            // Large file: resumable, chunked, direct-to-Storage (bypasses the
            // upload-asset edge body cap). Real progress drives the bar.
            await uploadResumableToBucket(bucket, path, file, {
              onProgress: (fraction) => {
                const idx = i;
                setStaged((prev) =>
                  prev.map((s, j) =>
                    j === idx ? { ...s, progress: fraction } : s,
                  ),
                );
              },
            });
          } else {
            await uploadToBucket(bucket, path, file);
          }

          const metadata: Record<string, unknown> = {
            original_filename: file.name,
            size_bytes: file.size,
            mime_type: file.type,
          };

          if (file.type.startsWith("video/")) {
            try {
              metadata.duration_seconds = await readVideoDuration(file);
            } catch {
              /* duration unread — non-fatal */
            }
          }

          const created = await create.mutateAsync({
            project_id: projectId,
            shot_id: shotId ?? undefined,
            asset_type: item.assetType,
            file_url: path,
            source_tool: "manual",
            approval_status: "pending",
            metadata_json: metadata as NonNullable<Json>,
            ...(footageRole ? { footage_role: footageRole } : {}),
          });

          // Kick off the ~720p scrub-proxy transcode for videos so the Hero
          // Frame Studio scrubber never has to decode the full master. The
          // master is untouched; capture stays full-res. Best-effort — a
          // dispatch failure must not fail the upload (scrubber falls back to
          // the master until a proxy is ready).
          if (file.type.startsWith("video/")) {
            void dispatchScrubProxy(created.id, {
              mimeType: file.type,
              fileUrl: path,
              metadata,
            });
          }

          succeeded++;
          setStaged((prev) =>
            prev.map((s, idx) =>
              idx === i ? { ...s, uploadStatus: "done" } : s,
            ),
          );
        } catch (err) {
          failed++;
          setStaged((prev) =>
            prev.map((s, idx) =>
              idx === i ? { ...s, uploadStatus: "error" } : s,
            ),
          );
          console.error("Asset upload failed:", err);
        }
      }

      if (succeeded > 0) {
        toast.success(`Uploaded ${succeeded} ${succeeded === 1 ? "asset" : "assets"}`);
      }
      if (failed > 0) {
        toast.error(`${failed} upload${failed === 1 ? "" : "s"} failed`);
      }
      setStaged([]);
      onUploaded?.();
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-md border-2 border-dashed p-8 text-center transition-colors ${
          dragOver
            ? "border-primary bg-primary/5"
            : "border-border bg-card/30 hover:border-border/70"
        }`}
      >
        <Upload className="mx-auto h-6 w-6 text-muted-foreground" />
        <p className="mt-2 text-sm">
          Drop files here, or <span className="text-primary">click to choose</span>
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {hint ?? "Images, videos, LUTs, overlays, exports."} Up to {MAX_UPLOAD_LABEL} per file.
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={accept}
          data-testid={testId}
          className="hidden"
          onChange={async (e) => {
            // Stage (which materialises bytes) MUST complete before we clear
            // the input value, otherwise the File's backing source can detach
            // and later .arrayBuffer() calls will hang.
            await stageFiles(e.target.files);
            if (inputRef.current) inputRef.current.value = "";
          }}
        />
      </div>

      {staged.length > 0 && (
        <div className="space-y-2 rounded-md border border-border bg-card/30 p-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {staged.length} ready to upload
            </h3>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setStaged([])}
                disabled={uploading}
              >
                Clear
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleUpload}
                disabled={uploading}
              >
                {uploading ? "Uploading..." : `Upload ${staged.length}`}
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            {staged.map((s, i) => (
              <div
                key={i}
                className="space-y-1.5 rounded-md bg-muted/20 px-2 py-1.5 text-sm"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">{s.file.name}</span>
                  <span className="whitespace-nowrap text-[10px] text-muted-foreground">
                    {formatSize(s.file.size)}
                  </span>
                  {!footageRole && (
                    <div className="flex min-w-[11rem] flex-col gap-1">
                      <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        Asset type
                      </Label>
                      <AssetTypeSelect
                        value={s.assetType}
                        onChange={(v) => updateType(i, v)}
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => removeStaged(i)}
                    disabled={uploading}
                    className="rounded-sm p-1 text-muted-foreground hover:bg-destructive/20 hover:text-destructive"
                    aria-label="Remove"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                {s.uploadStatus === "uploading" && (
                  <div className="space-y-0.5">
                    <Progress
                      value={s.progress != null ? Math.round(s.progress * 100) : 50}
                      className="h-1"
                    />
                    {s.progress != null && (
                      <p className="text-[10px] text-muted-foreground">
                        {Math.round(s.progress * 100)}%
                      </p>
                    )}
                  </div>
                )}
                {s.uploadStatus === "done" && (
                  <p className="text-[10px] text-emerald-400">Uploaded</p>
                )}
                {s.uploadStatus === "error" && (
                  <p className="text-[10px] text-destructive">Upload failed</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AssetTypeSelect({
  value,
  onChange,
}: {
  value: ProjectAssetType;
  onChange: (next: ProjectAssetType) => void;
}) {
  const groups: Record<string, typeof PROJECT_ASSET_TYPE_OPTIONS> = {};
  for (const opt of PROJECT_ASSET_TYPE_OPTIONS) {
    (groups[opt.group] ??= []).push(opt);
  }
  const labels: Record<string, string> = {
    input: "Inputs",
    generated: "Generated",
    edit: "Edit assets",
    export: "Exports",
  };

  return (
    <Select value={value} onValueChange={(v) => onChange(v as ProjectAssetType)}>
      <SelectTrigger className="h-7 text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(groups).map(([groupKey, options]) => (
          <SelectGroup key={groupKey}>
            <SelectLabel>{labels[groupKey] ?? groupKey}</SelectLabel>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
