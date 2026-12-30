import { useEffect, useMemo, useRef, useState } from "react";
import { ScanLine, ScanSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ClipAnalysis } from "@/lib/shotMatch/video";
import { applyMatch, prepareMatch } from "@/lib/shotMatch/engine";
import { resolveLook, type Group } from "@/lib/shotMatch/groups";
import type { Profile } from "@/lib/shotMatch/types";
import { reason } from "@/lib/shotMatch/session";
import { cn } from "@/lib/utils";

const readings = [
  ["black", "Shadows · P5"],
  ["mid", "Midtones · P50"],
  ["white", "Highlights · P95"],
  ["warmth", "Warmth"],
  ["tint", "Tint"],
  ["saturation", "Chroma"],
  ["grain", "Grain RMS"],
  ["size", "Grain size · px"],
] as const;

export function Measurements({
  before,
  aim,
  after,
}: {
  before: Profile;
  aim?: Profile;
  after?: Profile;
}) {
  return (
    <table className="w-full text-right text-xs tabular-nums">
      <thead className="text-muted-foreground">
        <tr>
          <th className="text-left font-normal">
            {before.samples} frame{before.samples === 1 ? "" : "s"}
          </th>
          <th className="font-normal">Source</th>
          {aim && <th className="font-normal">Target</th>}
          {after && <th className="font-normal">Encoded</th>}
        </tr>
      </thead>
      <tbody>
        {readings.map(([key, label]) => (
          <tr key={key} className="border-b border-border/50 last:border-0">
            <th className="py-1 text-left font-normal text-muted-foreground">{label}</th>
            {[before, aim, after].map(
              (p, i) =>
                p && (
                  <td key={i} className={cn("font-mono", i === 1 && "text-primary")}>
                    {p[key].toFixed(key === "size" || key === "grain" ? 2 : 1)}
                  </td>
                ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Frame({ data }: { data: ImageData }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    ref.current?.getContext("2d")?.putImageData(data, 0, 0);
  }, [data]);
  return (
    <canvas
      width={data.width}
      height={data.height}
      ref={ref}
      className="block h-auto max-h-[46vh] w-auto max-w-full"
    />
  );
}

export function Viewer({
  name,
  analysis,
  profiles,
  group,
  load,
  disabled,
}: {
  name: string;
  analysis?: ClipAnalysis;
  profiles: Map<string, Profile>;
  group: Group;
  load: () => void;
  disabled: boolean;
}) {
  const [split, setSplit] = useState(50);
  const [detail, setDetail] = useState(false);
  const picture = detail ? analysis?.crop : analysis?.frame;
  const plan = useMemo(() => {
    if (!analysis) return null;
    try {
      const look = resolveLook(group, profiles);
      const match = prepareMatch(analysis.profile, look);
      return {
        match,
        aim: match.target,
        notes: [
          ...new Set([
            ...analysis.profile.warnings,
            ...(look.color?.warnings ?? []),
            ...(look.grain?.warnings ?? []),
            ...match.warnings,
          ]),
        ],
      };
    } catch (error) {
      return { notes: [reason(error)] };
    }
  }, [analysis, group, profiles]);
  const [adjusted, setAdjusted] = useState<{ source: ImageData; image: ImageData } | null>(null);
  useEffect(() => {
    if (!picture || !plan?.match || !analysis) {
      setAdjusted(null);
      return;
    }
    const match = plan.match;
    const timer = setTimeout(() => {
      const image = new ImageData(
        new Uint8ClampedArray(picture.data),
        picture.width,
        picture.height,
      );
      applyMatch(image, match, analysis.frameNumber);
      setAdjusted({ source: picture, image });
    }, 70);
    return () => clearTimeout(timer);
  }, [picture, plan, analysis]);

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border bg-card/70">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <h2 className="truncate text-sm font-medium" title={name}>
          {name}
        </h2>
        <Button
          size="sm"
          variant={detail ? "secondary" : "ghost"}
          disabled={!analysis}
          aria-pressed={detail}
          onClick={() => setDetail(!detail)}
        >
          <ScanSearch />
          {detail ? "Full frame" : "Grain detail"}
        </Button>
      </div>
      <div className="relative grid min-h-56 place-items-center bg-black/70">
        {picture ? (
          <div className={cn("relative min-w-0 max-w-full", detail && "overflow-auto")}>
            <Frame data={picture} />
            {plan?.match && adjusted?.source === picture && (
              <>
                <div
                  className="absolute inset-0"
                  style={{ clipPath: "inset(0 0 0 " + split + "%)" }}
                >
                  <Frame data={adjusted.image} />
                </div>
                <div
                  className="pointer-events-none absolute inset-y-0 w-px bg-white/90 shadow"
                  style={{ left: split + "%" }}
                />
                <input
                  className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
                  aria-label="Before and after divider"
                  type="range"
                  min={0}
                  max={100}
                  value={split}
                  onChange={(e) => setSplit(Number(e.target.value))}
                />
              </>
            )}
          </div>
        ) : (
          <div className="max-w-xs space-y-3 p-5 text-center">
            <ScanLine className="mx-auto size-9 text-primary" />
            <div className="text-sm">
              Measure the selected clip and its references to preview this look.
            </div>
            <Button disabled={disabled} onClick={load}>
              Measure &amp; preview
            </Button>
          </div>
        )}
      </div>
      {analysis && (
        <div className="space-y-3 p-3">
          {plan?.match ? (
            <div className="flex items-center gap-3 text-xs">
              <button onClick={() => setSplit(100)}>Before</button>
              <input
                className="h-1 min-w-0 flex-1 accent-primary"
                aria-label="Compare original and matched preview"
                type="range"
                value={split}
                onChange={(e) => setSplit(Number(e.target.value))}
              />
              <button className="text-primary" onClick={() => setSplit(0)}>
                After
              </button>
            </div>
          ) : (
            <Button disabled={disabled} onClick={load} size="sm" variant="outline">
              Measure references
            </Button>
          )}
          <p className="text-xs text-muted-foreground">
            {analysis.width} × {analysis.height} ·{" "}
            {detail ? "Native center crop" : "Scaled preview · use Grain detail for texture"}
          </p>
          <Measurements before={analysis.profile} aim={plan?.aim} />
          {plan?.notes.map((note) => (
            <p key={note} className="text-xs text-primary">
              {note}
            </p>
          ))}
          <p className="text-xs text-muted-foreground">
            These targets include your adjustments. AVT measures the encoded file again after
            rendering.
          </p>
        </div>
      )}
    </section>
  );
}
