import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Play,
  Loader2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  CloudDownload,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import type { ProviderName } from "@/integrations/supabase/aliases";
import type { CompiledPrompt, FormattedPrompt } from "@/lib/prompts/types";
import {
  useGenerateClip,
  useProviderJob,
  useJobPoller,
  useIngestOnSuccess,
} from "@/lib/providerJobs/queries";
import {
  GROK_DEFAULT_MODEL,
  inferGenerationMode,
  pickReferencePathsForProvider,
} from "@/lib/providerJobs/api";
import { VEO_STANDARD_MODEL } from "../../../supabase/functions/_shared/vertexVeo.ts";
import { Button } from "@/components/ui/button";

/**
 * Per-provider Generate button.
 *
 * - First click: creates a provider_jobs row, calls Control Center.
 * - While running: shows a spinner with the live status (queued/running).
 * - On upstream success: spins as "Saving clip" while server-side ingest
 *   fetches the bytes into project_assets.
 * - When the clip is fully landed: button becomes a "Done — open in Assets"
 *   link so users know the clip is reachable, not just that the job finished.
 * - On failure: shows the error + a Retry button.
 *
 * Ingest is driven by a separate hook (`useIngestOnSuccess`) that watches the
 * row and fires the server-side `ingest-provider-job` edge function. So even
 * if the user refreshes after the row hits succeeded, the asset still lands.
 *
 * Only providers with apiReady=true (or that have a CC proxy endpoint)
 * accept clicks. Manual-only providers (and providers we don't yet have
 * a CC endpoint for) show a disabled button with a tooltip.
 */
export function GenerateButton({
  compiled,
  formatted,
  provider,
  providerDisplay,
  apiReady,
}: {
  compiled: CompiledPrompt | null;
  formatted: FormattedPrompt | null;
  provider: ProviderName;
  providerDisplay: string;
  apiReady: boolean;
}) {
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const generate = useGenerateClip();
  const jobQuery = useProviderJob(activeJobId ?? undefined);
  useJobPoller(activeJobId ?? undefined, jobQuery.data);
  const { ingesting, error: ingestError } = useIngestOnSuccess(
    activeJobId ?? undefined,
    jobQuery.data,
  );

  const SUPPORTED: ProviderName[] = ["runway", "veo", "gemini", "pika", "fal", "grok", "higgsfield"];
  const supported = SUPPORTED.includes(provider);

  async function handleGenerate() {
    if (!compiled || !formatted) {
      toast.error("Compile a prompt first");
      return;
    }
    try {
      const referencePaths = pickReferencePathsForProvider(provider, {
        referenceImagePath: compiled.referenceImagePath,
        referenceImagePaths: compiled.referenceImagePaths,
      });
      const mode = inferGenerationMode(provider, referencePaths.length);
      const defaultModel =
        provider === "grok"
          ? GROK_DEFAULT_MODEL
          : provider === "veo" || provider === "gemini"
            ? VEO_STANDARD_MODEL
            : undefined;
      const modelFromSettings =
        typeof formatted.settings.modelVariant === "string"
          ? (formatted.settings.modelVariant as string)
          : undefined;

      const { providerJobRowId, envelope } = await generate.mutateAsync({
        provider,
        projectId: compiled.context.projectId,
        promptId: null,
        shotId: compiled.context.shotId ?? null,
        promptText: formatted.promptText,
        mode,
        referenceImagePath: referencePaths[0] ?? null,
        referenceImagePaths:
          referencePaths.length > 1 ? referencePaths : undefined,
        modelVariant: modelFromSettings ?? defaultModel,
        duration: typeof formatted.settings.duration === "number"
          ? (formatted.settings.duration as number)
          : undefined,
        aspectRatio: typeof formatted.settings.aspectRatio === "string"
          ? (formatted.settings.aspectRatio as string)
          : undefined,
        settings:
          provider === "grok" &&
          typeof formatted.settings.resolution === "string"
            ? { resolution: formatted.settings.resolution }
            : undefined,
      });
      setActiveJobId(providerJobRowId);
      const costHint =
        envelope.costEstimateCents != null
          ? ` (~$${(envelope.costEstimateCents / 100).toFixed(2)})`
          : "";
      toast.success(`${providerDisplay}: job ${envelope.status}${costHint}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`${providerDisplay}: ${msg}`);
    }
  }

  const job = jobQuery.data;
  const status = job?.status;
  const hasAsset = !!job?.result_asset_id;
  const isRunning = generate.isPending || status === "queued" || status === "running";
  // "succeeded" without an asset yet means the ingest hook is fetching the
  // bytes server-side — surface that as its own state so users don't think
  // Done means saved.
  const isIngesting = ingesting || (status === "succeeded" && !hasAsset);
  const isDone = status === "succeeded" && hasAsset;
  const isFailed = status === "failed";
  const projectId = compiled?.context.projectId ?? job?.project_id ?? null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant={isDone ? "secondary" : "default"}
        onClick={handleGenerate}
        disabled={!supported || !compiled || isRunning || isIngesting}
        className="h-7 text-xs"
        title={!supported ? `${providerDisplay} doesn't have a Control Center proxy endpoint yet — Copy Prompt and run manually.` : undefined}
      >
        {isRunning ? (
          <>
            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
            {status === "queued" ? "Queued" : status === "running" ? "Generating" : "Sending"}
          </>
        ) : isIngesting ? (
          <>
            <CloudDownload className="mr-1 h-3 w-3 animate-pulse" />
            Saving clip
          </>
        ) : isDone ? (
          <>
            <CheckCircle2 className="mr-1 h-3 w-3" />
            Done — generate again
          </>
        ) : isFailed ? (
          <>
            <RefreshCw className="mr-1 h-3 w-3" />
            Retry
          </>
        ) : (
          <>
            <Play className="mr-1 h-3 w-3" />
            Generate
          </>
        )}
      </Button>
      {isDone && projectId && (
        <Link
          to="/projects/$id/assets"
          params={{ id: projectId }}
          className="flex items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-400/10 px-2 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-400/20 hover:text-emerald-100 transition-colors"
          title="Jump to this clip in the project's Assets tab"
        >
          Open in Assets
          <ExternalLink className="h-3 w-3" />
        </Link>
      )}
      {isFailed && job?.error_text && (
        <span className="flex items-center gap-1 text-xs text-amber-300" title={job.error_text}>
          <AlertCircle className="h-3 w-3" />
          {truncate(job.error_text, 60)}
        </span>
      )}
      {ingestError && !isDone && (
        <span className="flex items-center gap-1 text-xs text-rose-300" title={ingestError}>
          <AlertCircle className="h-3 w-3" />
          Ingest failed — retry
        </span>
      )}
      {!apiReady && supported && !isRunning && !isDone && !isFailed && !isIngesting && (
        <span className="text-[10px] text-muted-foreground" title="Provider not marked apiReady — proxy may still work if CC is configured.">
          (manual workflow)
        </span>
      )}
    </div>
  );
}

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1) + "…";
}
