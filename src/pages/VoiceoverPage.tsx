import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Loader2, Play } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  defaultSpeechModel,
  elevenStatus,
  elevenVoices,
  generateAudio,
  generatedAudioOf,
  type GeneratedAudio,
} from "@/lib/audio/elevenlabs";
import { projectAssetsKeys, useProjectAssets } from "@/lib/queries/projectAssets";
import { signedUrls } from "@/lib/storage";
import {
  MAX_SOUND_CHARS,
  MAX_SPEECH_CHARS,
  type OutputFormat,
} from "../../supabase/functions/elevenlabs-audio/contract";

const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";
const QUALITY: { id: OutputFormat; label: string }[] = [
  { id: "mp3_44100_128", label: "MP3 128 (any plan)" },
  { id: "mp3_44100_192", label: "MP3 192 (Creator plan or above)" },
  { id: "wav_48000", label: "WAV 48 kHz (may need a higher plan)" },
];

function useAudioUrls(items: GeneratedAudio[]) {
  const paths = items.map((i) => i.asset.file_url);
  return useQuery({
    queryKey: ["generated-audio-urls", paths.join("|")],
    enabled: paths.length > 0,
    staleTime: 30 * 60_000,
    queryFn: () => signedUrls("project-clips", paths, 3600),
  });
}

async function download(url: string, filename: string) {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const local = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = local;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(local), 10_000);
  } catch (e) {
    toast.error(`Could not download: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Voiceovers and sound effects, made with ElevenLabs and saved in the project. */
export default function VoiceoverPage({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: ["elevenlabs", "status"],
    queryFn: elevenStatus,
    retry: false,
  });
  const voices = useQuery({
    queryKey: ["elevenlabs", "voices"],
    queryFn: elevenVoices,
    retry: false,
    staleTime: 10 * 60_000,
  });
  const assets = useProjectAssets(projectId);
  const items = useMemo(() => generatedAudioOf(assets.data ?? []), [assets.data]);
  const urls = useAudioUrls(items);

  const [script, setScript] = useState("");
  const [voiceId, setVoiceId] = useState("");
  const [modelPick, setModelPick] = useState("");
  const [stability, setStability] = useState(0.5);
  const [speed, setSpeed] = useState(1);
  const [ownSettings, setOwnSettings] = useState(false);
  const [quality, setQuality] = useState<OutputFormat>("mp3_44100_128");
  const [sound, setSound] = useState("");
  const [seconds, setSeconds] = useState("");
  const [loop, setLoop] = useState(false);
  const [busy, setBusy] = useState<"speak" | "sound" | null>(null);
  const sending = useRef(false);

  const list = voices.data?.voices ?? [];
  const voice = list.find((v) => v.id === voiceId) ?? null;
  const models = voices.data?.models ?? [];
  const model = modelPick || defaultSpeechModel(models);
  const secondsValue = seconds.trim() ? Number(seconds) : undefined;
  const secondsOk = secondsValue === undefined || (secondsValue >= 0.5 && secondsValue <= 30);
  const creditsLeft =
    status.data && status.data.creditsLimit != null && status.data.creditsUsed != null
      ? status.data.creditsLimit - status.data.creditsUsed
      : null;

  async function run(body: Parameters<typeof generateAudio>[0]) {
    if (sending.current) return; // a double click must not buy two
    sending.current = true;
    setBusy(body.action);
    try {
      await generateAudio(body);
      toast.success(body.action === "speak" ? "Voiceover saved" : "Sound effect saved");
      void qc.invalidateQueries({ queryKey: projectAssetsKeys.forProject(projectId) });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      sending.current = false;
      setBusy(null);
      void qc.invalidateQueries({ queryKey: ["elevenlabs", "status"] });
    }
  }

  const problem = voices.error ?? status.error;

  return (
    <div className="flex flex-col gap-6 p-4 md:p-8" data-testid="voiceover-page">
      <PageHeader
        title="Voiceover & sound FX"
        subtitle="Made with ElevenLabs and saved in this project."
      />

      {problem && (
        <p
          className="rounded-lg border border-destructive/50 p-3 text-sm text-destructive"
          data-testid="eleven-problem"
        >
          ElevenLabs is not ready: {problem.message}
        </p>
      )}
      {creditsLeft != null && (
        <p className="text-sm text-muted-foreground" data-testid="eleven-credits">
          {creditsLeft.toLocaleString()} credits left
          {status.data?.plan ? ` on the ${status.data.plan} plan` : ""}
        </p>
      )}

      <section className="flex flex-col gap-4 rounded-xl border border-border p-4">
        <h2 className="text-lg font-medium">Voiceover</h2>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="vo-script">Words to speak</Label>
          <Textarea
            id="vo-script"
            rows={5}
            maxLength={MAX_SPEECH_CHARS}
            value={script}
            onChange={(e) => setScript(e.target.value)}
          />
          <span className="text-xs text-muted-foreground">
            {script.length.toLocaleString()} / {MAX_SPEECH_CHARS.toLocaleString()} characters
          </span>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="vo-voice">Voice</Label>
            <select
              id="vo-voice"
              className={selectClass}
              value={voiceId}
              onChange={(e) => setVoiceId(e.target.value)}
              disabled={!list.length}
            >
              <option value="">{voices.isLoading ? "Loading voices…" : "Pick a voice"}</option>
              {list.map((v) => (
                <option key={v.id} value={v.id}>
                  {[
                    v.name,
                    v.labels.gender,
                    v.labels.accent,
                    v.category === "cloned" || v.category === "professional" ? "cloned" : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </option>
              ))}
            </select>
            {voice?.previewUrl && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="self-start"
                onClick={() =>
                  void new Audio(voice.previewUrl!)
                    .play()
                    .catch(() => toast.error("The sample could not be played"))
                }
              >
                <Play className="mr-1 h-3.5 w-3.5" /> Hear a sample (free)
              </Button>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="vo-model">Model</Label>
            <select
              id="vo-model"
              className={selectClass}
              value={model}
              onChange={(e) => setModelPick(e.target.value)}
              disabled={!models.length}
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="vo-quality">File quality (voiceover and FX)</Label>
            <select
              id="vo-quality"
              className={selectClass}
              value={quality}
              onChange={(e) => setQuality(e.target.value as OutputFormat)}
            >
              {QUALITY.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={ownSettings}
            onChange={(e) => setOwnSettings(e.target.checked)}
          />{" "}
          Adjust the delivery
        </label>
        {ownSettings && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="vo-stability">Expressive to even: {stability.toFixed(2)}</Label>
              <input
                id="vo-stability"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={stability}
                onChange={(e) => setStability(Number(e.target.value))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="vo-speed">Speed: {speed.toFixed(2)}×</Label>
              <input
                id="vo-speed"
                type="range"
                min={0.7}
                max={1.2}
                step={0.05}
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
              />
            </div>
          </div>
        )}
        <Button
          className="self-start"
          data-testid="make-voiceover"
          disabled={!!busy || !script.trim() || !voice || !model}
          onClick={() =>
            void run({
              action: "speak",
              projectId,
              text: script,
              voiceId,
              voiceName: voice?.name,
              modelId: model,
              outputFormat: quality,
              ...(ownSettings ? { stability, speed } : {}),
            })
          }
        >
          {busy === "speak" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Make voiceover
        </Button>
      </section>

      <section className="flex flex-col gap-4 rounded-xl border border-border p-4">
        <h2 className="text-lg font-medium">Sound FX</h2>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="fx-text">Describe the sound</Label>
          <Textarea
            id="fx-text"
            rows={2}
            maxLength={MAX_SOUND_CHARS}
            placeholder="Heavy palace door slams shut, long stone echo"
            value={sound}
            onChange={(e) => setSound(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="fx-seconds">Seconds (0.5 to 30)</Label>
            <Input
              id="fx-seconds"
              type="number"
              min={0.5}
              max={30}
              step={0.5}
              placeholder="Auto"
              className="w-32"
              value={seconds}
              onChange={(e) => setSeconds(e.target.value)}
            />
          </div>
          <label className="flex h-9 items-center gap-2 text-sm">
            <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />{" "}
            Seamless loop
          </label>
        </div>
        <Button
          className="self-start"
          data-testid="make-sound"
          disabled={!!busy || !sound.trim() || !secondsOk || !!problem}
          onClick={() =>
            void run({
              action: "sound",
              projectId,
              text: sound,
              durationSeconds: secondsValue,
              loop,
              outputFormat: quality,
            })
          }
        >
          {busy === "sound" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Make sound effect
        </Button>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Saved in this project</h2>
        <p className="text-sm text-muted-foreground">
          The Timeline plays the song only. Download these, or get them in the export package under
          audio/.
        </p>
        {assets.error && (
          <p className="text-sm text-destructive">
            Could not load the saved audio: {assets.error.message}
          </p>
        )}
        {!items.length && !assets.isLoading && !assets.error && (
          <p className="text-sm text-muted-foreground">Nothing yet.</p>
        )}
        {items.map((item) => {
          const url = urls.data?.[item.asset.file_url];
          return (
            <div
              key={item.asset.id}
              className="flex flex-col gap-2 rounded-lg border border-border p-3 sm:flex-row sm:items-center"
              data-testid="saved-audio"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={item.text}>
                  {item.label}
                </p>
                <p className="text-xs text-muted-foreground">
                  {item.kind === "voiceover"
                    ? `Voiceover${item.voiceName ? ` · ${item.voiceName}` : ""}`
                    : "Sound effect"}
                </p>
              </div>
              {url && (
                <audio controls preload="metadata" src={url} className="h-9 w-full sm:w-72" />
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={!url}
                onClick={() => url && void download(url, item.filename)}
                aria-label={`Download ${item.label}`}
              >
                <Download className="h-4 w-4" />
              </Button>
            </div>
          );
        })}
      </section>
    </div>
  );
}
