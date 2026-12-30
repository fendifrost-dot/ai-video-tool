import { z } from "zod";
import { COLOR_PRESETS, GRAIN_PRESETS } from "./engine";
import type { Look, Profile } from "./types";

export const controls = {
  colorStrength: ["Color match", 0, 1, 0.01, 1],
  exposure: ["Exposure", -2, 2, 0.05, 0],
  contrast: ["Contrast", 0.5, 1.5, 0.01, 1],
  temperature: ["Warmth", -30, 30, 1, 0],
  tint: ["Tint", -30, 30, 1, 0],
  saturation: ["Saturation", 0, 2, 0.01, 1],
  grainStrength: ["Grain match", 0, 1, 0.01, 1],
  grainAmount: ["Amount", -10, 10, 0.1, 0],
  grainSize: ["Grain size", 0.5, 2, 0.05, 1],
} as const;

export type Control = keyof typeof controls;
export const keys = Object.keys(controls) as Control[];
export const defaults = Object.fromEntries(keys.map((k) => [k, controls[k][4]])) as Record<
  Control,
  number
>;
const settings = z.object(
  Object.fromEntries(
    keys.map((k) => [k, z.number().finite().min(controls[k][1]).max(controls[k][2])]),
  ) as Record<Control, z.ZodNumber>,
);
const choice = z
  .string()
  .max(200)
  .regex(/^(keep|preset:.+|clip:.+)$/);
const groupSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(56),
  members: z.array(z.string().min(1).max(200)),
  color: choice,
  grain: choice,
  trims: settings,
});
export type Group = z.infer<typeof groupSchema>;

export const documentSchema = z
  .object({
    version: z.literal(1),
    revision: z.string().uuid(),
    groups: z.array(groupSchema).min(1),
  })
  .refine(({ groups }) => {
    const members = groups.flatMap((g) => g.members);
    return (
      new Set(groups.map((g) => g.id)).size === groups.length &&
      new Set(members).size === members.length
    );
  }, "A clip can belong to only one group.");
export type MatchDocument = z.infer<typeof documentSchema>;

export function createGroup(n: number): Group {
  return {
    id: crypto.randomUUID(),
    name: "Look " + n,
    members: [],
    color: "preset:" + Object.keys(COLOR_PRESETS)[0],
    grain: "preset:" + Object.keys(GRAIN_PRESETS)[0],
    trims: { ...defaults },
  };
}

// Membership changes are exclusive, never a stack of repeated corrections.
export function assign(groups: Group[], groupId: string | null, ids: string[]): Group[] {
  if (groupId && !groups.some((g) => g.id === groupId)) throw new Error("Unknown look");
  const moved = new Set(ids);
  return groups.map((g) => ({
    ...g,
    members:
      g.id === groupId
        ? [...new Set([...g.members, ...ids])]
        : g.members.filter((id) => !moved.has(id)),
  }));
}

export function enabled(g: Group, channel: "color" | "grain") {
  return (
    g[channel] !== "keep" && g.trims[channel === "color" ? "colorStrength" : "grainStrength"] > 0
  );
}

export function referenceIds(g: Group): string[] {
  return [
    ...new Set(
      (["color", "grain"] as const)
        .filter((c) => enabled(g, c) && g[c].startsWith("clip:"))
        .map((c) => g[c].slice(5)),
    ),
  ];
}

export function resolveLook(g: Group, measured: ReadonlyMap<string, Profile>): Look {
  function target(channel: "color" | "grain") {
    if (!enabled(g, channel)) return null;
    const value = g[channel];
    const presets = channel === "color" ? COLOR_PRESETS : GRAIN_PRESETS;
    const key = value.slice(7);
    const profile = value.startsWith("clip:")
      ? measured.get(value.slice(5))
      : Object.hasOwn(presets, key)
        ? presets[key]
        : null;
    if (!profile)
      throw new Error("Choose an available " + channel + " target and measure its reference.");
    return profile;
  }
  const color = target("color"),
    grain = target("grain");
  if (!color && !grain) throw new Error("Turn on color or grain matching.");
  return { color, grain, ...g.trims };
}

export function recipeKey(g: Group) {
  return JSON.stringify([g.color, g.grain, ...keys.map((k) => g.trims[k])]);
}
