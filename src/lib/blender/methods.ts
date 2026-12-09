/**
 * Verified Blender methods the shot screen can queue. The scripts are not in this repo.
 * They live on the Mac Studio. Cost is $0. A mismatch is an advisory, not a refusal.
 */
export const BLENDER_METHODS = [
  {
    id: "his-take-in-a-built-plate",
    label: "Put his real take in a built scene",
    shotQuestion: "His real take, relit into the plate. His face pixels stay his.",
    where: "Mac Studio, Blender 5.3. Scripts INT/relight_plate.py and INT/apply_grade_placed.py under AVT_MEDITATE_ROOT.",
  },
  {
    id: "meditate-crane",
    label: "Crane and lens inside the Meditate set",
    shotQuestion: "The same camera move on the scene, the depth, and his card.",
    where: "Mac Studio. STUDIO/terrace/terrace_set2.py under AVT_MEDITATE_ROOT.",
  },
] as const;

export type BlenderMethodId = (typeof BLENDER_METHODS)[number]["id"];

export function blenderMethod(id: string) {
  return BLENDER_METHODS.find((m) => m.id === id) ?? null;
}

/** Locked c16 crane. A number past the proven range is named on the checklist and still queued. */
export const CRANE_LOCKED = {
  frames: "192",
  pct: "200",
  rise: "0.30",
  push: "0.22",
  side: "0.05",
  tilt: "-6",
  pan: "0.6",
  ease: "sine",
} as const;

export const RELIGHT_INPUTS = [
  ["model", "Room light model"],
  ["passes", "Beeble passes"],
  ["take_frames", "Take frames"],
  ["placed_frames", "Placed frames"],
  ["homography", "Homography file"],
  ["fold", "Fold file"],
  ["first", "First frame"],
  ["last", "Last frame"],
] as const;

export type BlenderPreflight = {
  methodId: string;
  expectedUsd: 0;
  deviations: string[];
  advisory: string | null;
};

function missing(inputs: Record<string, string>, key: string, label: string, deviations: string[]) {
  if (!inputs[key]?.trim()) deviations.push(`${label} is not set.`);
}

/** Soft checklist. Never a reason to stop the queue. */
export function blenderPreflight(input: {
  methodId: string;
  shotType: string | null | undefined;
  inputs?: Record<string, string>;
}): BlenderPreflight {
  const known = blenderMethod(input.methodId);
  const inputs = input.inputs ?? {};
  const deviations: string[] = [];
  if (!known) deviations.push(`method ${input.methodId || "unset"} is not a verified Blender method`);
  if (input.shotType && input.shotType !== "performance") {
    deviations.push(`shot type is ${input.shotType}; these methods keep his real performance take`);
  }
  if (known?.id === "meditate-crane") {
    missing(inputs, "plate", "Plate", deviations);
    missing(inputs, "clean", "Clean plate", deviations);
    missing(inputs, "layers", "Layers folder", deviations);
    const rise = Number(inputs.rise ?? CRANE_LOCKED.rise);
    const push = Number(inputs.push ?? CRANE_LOCKED.push);
    const side = Number(inputs.side ?? CRANE_LOCKED.side);
    const tilt = Number(inputs.tilt ?? CRANE_LOCKED.tilt);
    if (Number.isFinite(rise) && Math.abs(rise) > 0.35) deviations.push(`rise ${rise} m is past the proven range of about 0.3 m`);
    if (Number.isFinite(push) && Math.abs(push) > 0.25) deviations.push(`push ${push} m is past the proven range of about 0.22 m`);
    if (Number.isFinite(side) && Math.abs(side) > 0.08) deviations.push(`side ${side} m is past the proven range of about 0.05 m`);
    if (Number.isFinite(tilt) && Math.abs(tilt) > 6) deviations.push(`tilt ${tilt}° is past the proven range of 6°`);
  }
  if (known?.id === "his-take-in-a-built-plate") {
    for (const [key, label] of RELIGHT_INPUTS) missing(inputs, key, label, deviations);
  }
  const notes: string[] = [];
  if (!known) notes.push("This id is not a verified Blender method. The worker will not invent a script for it.");
  else if (input.shotType && input.shotType !== "performance") {
    notes.push(`The verified Blender methods keep his real take. This shot is ${input.shotType}. The job is still queued.`);
  }
  if (deviations.some((d) => d.includes("not set"))) {
    notes.push("The worker will not invent a path. A missing input fails the job and names the path.");
  }
  return { methodId: input.methodId, expectedUsd: 0, deviations, advisory: notes.length ? notes.join(" ") : null };
}
