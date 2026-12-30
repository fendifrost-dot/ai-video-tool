import { useEffect, useRef, useState } from "react";
import { prepareMatch } from "./engine";
import { recipeKey, referenceIds, resolveLook, type Group } from "./groups";
import { fetchMatchSource, useFileMatch, type MatchSource } from "./sources";
import type { Profile } from "./types";
import { analyzeClip, renderClip, type ClipAnalysis } from "./video";

export type Task = { group: Group; source: MatchSource };
export type Result = {
  id: string;
  label: string;
  groupName: string;
  key: string;
  mode: "measure" | "render";
  error?: string;
  output?: string;
  detached?: boolean;
  before?: Profile;
  aim?: Profile;
  after?: Profile;
  warnings?: string[];
};

type Status = { name: string; action: string; ratio: number; index: number; total: number };
export function reason(error: unknown) {
  return error instanceof Error ? error.message : "Could not process this clip.";
}

export function useMatchSession(projectId: string, variationId: string, references: MatchSource[]) {
  const file = useFileMatch(projectId);
  const [busy, setBusy] = useState<Status | null>(null);
  const [notice, setNotice] = useState("");
  const [results, setResults] = useState<Map<string, Result>>(new Map());
  const [profiles, setProfiles] = useState<Map<string, Profile>>(new Map());
  const [frames, setFrames] = useState<Map<string, ClipAnalysis>>(new Map());
  const mediaKeys = useRef(new Map<string, string>());
  // An asset can be replaced in another tab. Invalidate thumbnails and statistics together.
  useEffect(() => {
    const changed = new Set<string>();
    const next = new Map(references.map((s) => [s.assetId, JSON.stringify([s.bucket, s.path])]));
    mediaKeys.current.forEach((key, id) => {
      if (next.get(id) !== key) changed.add(id);
    });
    mediaKeys.current = next;
    if (!changed.size) return;
    controller.current?.abort();
    setProfiles((prev) => new Map([...prev].filter(([id]) => !changed.has(id))));
    setFrames((prev) => new Map([...prev].filter(([id]) => !changed.has(id))));
  }, [references]);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  // Keep the measurements for the whole batch but only a few preview frames.
  // No signed URLs, footage, or frame data enter a group document.
  async function run(tasks: Task[], mode: "preview" | "measure" | "render", pinned?: string) {
    if (!tasks.length || controller.current) return;
    const control = new AbortController();
    const { signal } = control;
    controller.current = control;
    const measured = new Map(profiles);
    const recent = new Map(frames);
    const refs = new Map(references.map((r) => [r.assetId, r]));
    const verified = new Set<string>();
    const failedRefs = new Map<string, string>();
    setNotice("");
    let done = 0,
      errors = 0;
    const record = (result: Result) =>
      setResults((prev) => new Map(prev).set(result.mode + ":" + result.id, result));
    try {
      for (const [i, { source, group }] of tasks.entries()) {
        if (signal.aborted) break;
        function status(action: string, name = source.label) {
          const update = (ratio: number) => {
            if (!signal.aborted)
              setBusy({ name, action, ratio, index: i + 1, total: tasks.length });
          };
          update(0);
          return update;
        }
        function remember(s: MatchSource, analysis: ClipAnalysis) {
          signal.throwIfAborted();
          verified.add(s.assetId);
          measured.set(s.assetId, analysis.profile);
          recent.delete(s.assetId);
          recent.set(s.assetId, analysis);
          if (recent.size > 6) recent.delete([...recent.keys()].find((id) => id !== pinned)!);
          setProfiles(new Map(measured));
          setFrames(new Map(recent));
        }
        const result: Result = {
          mode: mode === "render" ? "render" : "measure",
          id: source.id,
          label: source.label,
          groupName: group.name,
          key: recipeKey(group),
        };
        try {
          let original: Blob | undefined;
          if (!recent.has(source.assetId) || mode === "render") {
            status("Reading original");
            original = await fetchMatchSource(source, signal);
            remember(source, await analyzeClip(original, signal, status("Measuring")));
          }
          for (const id of referenceIds(group)) {
            const ref = refs.get(id);
            if (!ref) throw new Error("A reference clip is unavailable. Choose another reference.");
            if (measured.has(id) && (mode !== "render" || verified.has(id))) continue;
            if (failedRefs.has(id)) throw new Error(failedRefs.get(id));
            try {
              status("Reading reference", ref.label);
              const blob = await fetchMatchSource(ref, signal);
              remember(
                ref,
                await analyzeClip(blob, signal, status("Measuring reference", ref.label)),
              );
            } catch (error) {
              const message = "Reference “" + ref.label + "” — " + reason(error);
              failedRefs.set(id, message);
              throw new Error(message);
            }
          }
          const look = resolveLook(group, measured);
          const before = measured.get(source.assetId)!;
          const match = prepareMatch(before, look);
          const aim = match.target;
          if (mode === "measure") {
            record({
              ...result,
              before,
              aim,
              warnings: [...new Set([...before.warnings, ...match.warnings])],
            });
          }
          if (mode === "render") {
            if (match.unchanged && match.warnings.length) throw new Error(match.warnings.join(" "));
            const blob = await renderClip(original!, match, signal, status("Rendering"));
            original = undefined;
            const {
              profile: after,
              width,
              height,
              duration,
            } = await analyzeClip(blob, signal, status("Checking encoded copy"));
            const warnings = [
              ...new Set([
                ...before.warnings,
                ...(look.color?.warnings ?? []),
                ...(look.grain?.warnings ?? []),
                ...match.warnings,
                ...after.warnings,
              ]),
            ];
            if (
              look.color &&
              (Math.abs(aim.mid - after.mid) > 8 ||
                Math.max(Math.abs(aim.white - after.white), Math.abs(aim.black - after.black)) > 14)
            )
              warnings.push(
                "Tone levels differ from the target. Review the lighting and contrast.",
              );
            if (
              look.color &&
              (Math.abs(aim.warmth - after.warmth) > 5 ||
                Math.abs(aim.tint - after.tint) > 5 ||
                Math.abs(aim.saturation - after.saturation) > 12)
            )
              warnings.push("Check color balance and saturation against the reference.");
            if (look.grain && aim.grain > 1 && Math.abs(aim.size - after.size) > 0.6)
              warnings.push("The measured grain size differs from the target.");
            if (look.grain && Math.abs(aim.grain - after.grain) > Math.max(0.75, aim.grain * 0.25))
              warnings.push(
                "Grain differs from the target after encoding. Check the detail at full size.",
              );
            signal.throwIfAborted();
            const output = await file.mutateAsync({
              source,
              blob,
              signal,
              groupName: group.name,
              media: { width, height, duration },
              onProgress: status("Saving review copy"),
              recipe: {
                variationId,
                groupId: group.id,
                color: group.color,
                grain: group.grain,
                trims: group.trims,
                before,
                aim,
                after,
                warnings,
              },
            });
            record({
              ...result,
              output: output.id,
              detached: !!source.shotId && !output.shot_id,
              before,
              aim,
              after,
              warnings,
            });
          }
          done++;
        } catch (error) {
          if (signal.aborted) break;
          errors++;
          if (mode === "preview") setNotice(reason(error));
          else record({ ...result, error: reason(error) });
        }
      }
      if (mode !== "preview")
        setNotice(
          [
            signal.aborted ? "Stopped." : "",
            done + (mode === "render" ? " saved for review." : " measured."),
            errors ? errors + " failed. See results below." : "",
          ]
            .filter(Boolean)
            .join(" "),
        );
    } finally {
      controller.current = null;
      setBusy(null);
    }
  }
  return {
    busy,
    run,
    cancel: () => controller.current?.abort(),
    frames,
    profiles,
    notice,
    results,
  };
}
