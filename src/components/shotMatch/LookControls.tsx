import { useState } from "react";
import { Input } from "@/components/ui/input";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { controls, defaults, keys, type Control, type Group } from "@/lib/shotMatch/groups";
import { COLOR_PRESETS, GRAIN_PRESETS } from "@/lib/shotMatch/engine";
import type { MatchSource } from "@/lib/shotMatch/sources";

function display(k: Control, value: number) {
  if (k === "grainSize") return value.toFixed(2) + "×";
  if (["colorStrength", "grainStrength", "saturation", "contrast"].includes(k))
    return Math.round(value * 100) + "%";
  return (value > 0 ? "+" : "") + (k === "exposure" ? value.toFixed(2) + " EV" : value);
}

export function LookControls({
  group,
  refs,
  change,
  inspect,
}: {
  group: Group;
  refs: MatchSource[];
  change: (patch: Partial<Group>) => void;
  inspect: (ref: MatchSource) => void;
}) {
  const [filter, setFilter] = useState("");
  const needle = filter.trim().toLocaleLowerCase();
  const found = needle ? refs.filter((r) => r.label.toLocaleLowerCase().includes(needle)) : refs;
  return (
    <div className="min-w-0 space-y-3">
      {refs.length > 20 && (
        <div className="space-y-1.5">
          <Input
            type="search"
            aria-label="Filter reference choices"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Find a reference or performance"
            className="h-8 text-xs"
          />
          <div className="text-xs text-muted-foreground">
            {found.length} matching clips in the color and grain menus
          </div>
        </div>
      )}
      {(["color", "grain"] as const).map((channel) => {
        const color = channel === "color";
        const title = color ? "Color" : "Grain";
        const presets = color ? COLOR_PRESETS : GRAIN_PRESETS;
        const value = group[channel];
        const selected = refs.find((r) => "clip:" + r.assetId === value);
        const sliders = keys.filter((k) => k.startsWith("grain") !== color);
        const off = value === "keep";
        return (
          <section key={channel} className="space-y-3 rounded-xl border bg-card/60 p-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium">{title}</h2>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 px-1 text-muted-foreground"
                onClick={() =>
                  change({
                    trims: {
                      ...group.trims,
                      ...Object.fromEntries(sliders.map((k) => [k, defaults[k]])),
                    },
                  })
                }
              >
                <RotateCcw />
                Reset trims
              </Button>
            </div>
            <select
              aria-label={title + " target"}
              className="h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={value}
              onChange={(e) => change({ [channel]: e.target.value })}
            >
              <option value="keep">Keep original {channel}</option>
              {value.startsWith("clip:") && !selected && (
                <option value={value} disabled>
                  Reference unavailable
                </option>
              )}
              <optgroup label="Presets">
                {Object.keys(presets).map((name) => (
                  <option key={name} value={"preset:" + name}>
                    {name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Project clips">
                {selected && !found.includes(selected) && (
                  <option value={value}>{selected.label}</option>
                )}
                {found.map((r) => (
                  <option key={r.assetId} value={"clip:" + r.assetId}>
                    {r.label}
                  </option>
                ))}
              </optgroup>
            </select>
            {selected && (
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-primary">
                <button onClick={() => inspect(selected)}>Preview reference</button>
                {group.color !== group.grain && (
                  <button onClick={() => change({ color: value, grain: value })}>
                    Use for both
                  </button>
                )}
              </div>
            )}
            {!off &&
              sliders.map((k) => {
                const [label, min, max, step] = controls[k];
                const val = group.trims[k];
                return (
                  <label
                    className="grid grid-cols-[6rem_1fr_3.8rem] items-center gap-2 text-xs"
                    key={k}
                  >
                    <span className="text-muted-foreground">{label}</span>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={step}
                      value={val}
                      aria-label={label}
                      aria-valuetext={display(k, val)}
                      className="h-1.5 w-full min-w-0 cursor-pointer accent-primary"
                      onChange={(e) =>
                        change({ trims: { ...group.trims, [k]: Number(e.target.value) } })
                      }
                    />
                    <span className="text-right font-mono">{display(k, val)}</span>
                  </label>
                );
              })}
          </section>
        );
      })}
    </div>
  );
}
