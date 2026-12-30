// Build per-cut shot specs from live AVT sources.
// Shot list rows, continuity, built sets, guides, treatment, rules, notes, skills,
// and owner corrections. Conflicts stay on the spec. Corrections win by timestamp.

import {
  UNSPECIFIED,
  applyCorrections,
  framesFromSong,
  parseShotSpec,
  songClockToSeconds,
  type CastMember,
  type ChecklistItem,
  type FieldConflict,
  type LocationRef,
  type OwnerCorrection,
  type ShotSpecDoc,
} from "./shotSpec.ts";
import { CMEW_PROJECT_ID, cmewOwnerCorrections } from "./cmewV1ShotSpecs.ts";

export type ShotListSlot = {
  slot: string;
  section?: string;
  story?: string;
  on_screen?: string;
  camera?: string;
  move?: string;
  source?: string;
  rules?: string[];
  in_frame?: number;
  out_frame?: number;
};

export type ContinuityRow = {
  id: string;
  kind: string;
  name: string;
  description?: string | null;
  constraints?: string | null;
};

export type BuiltSetRow = { id: string; name: string; plan_revision?: number; status?: string };
export type GuideRow = { id: string; shot_id: string; name: string; spec_revision?: number };
export type BoardShot = { id: string; shot_number?: number; spec_key?: string | null; scene_description?: string | null; notes?: string | null; generated_json?: Record<string, unknown> | null; variation_id?: string | null };

export type SpecSources = {
  project_id: string;
  shot_list_asset_id: string;
  slots: ShotListSlot[];
  continuity: ContinuityRow[];
  built_sets: BuiltSetRow[];
  guides: GuideRow[];
  board_shots: BoardShot[];
  active_variation_id?: string | null;
  treatment_text: string;
  project_rules_text: string;
  notes: string;
  skills_text: string;
  corrections: OwnerCorrection[];
};

export type ParsedCut = {
  cut_number: number;
  slot: string;
  section: string;
  song_in: string;
  song_out: string;
  move: string;
};

const CUT_RE = /cut\s+(\d+)(?:\s+[a-z]+){0,3}\s+(\d+:\d{2}(?:\.\d+)?|\d+\.\d+)\s*[-–]\s*(\d+:\d{2}(?:\.\d+)?|\d+\.\d+)([^]*?)(?=;\s*cut\s+\d+|$)/gi

function asClock(raw: string): string {
  if (raw.includes(":")) return raw;
  const seconds = Number(raw);
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

export function parseCutsFromSlots(slots: ShotListSlot[]): ParsedCut[] {
  const cuts: ParsedCut[] = [];
  for (const slot of slots) {
    const move = slot.move ?? "";
    CUT_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    let found = 0;
    while ((match = CUT_RE.exec(move))) {
      found += 1;
      cuts.push({
        cut_number: Number(match[1]),
        slot: slot.slot,
        section: slot.section ?? UNSPECIFIED,
        song_in: asClock(match[2]),
        song_out: asClock(match[3]),
        move: match[4].replace(/^[\s,;:]+/, "").replace(/[.\s]+$/, "").trim() || UNSPECIFIED,
      });
    }
    if (!found && slot.in_frame != null && slot.out_frame != null) {
      cuts.push({
        cut_number: cuts.length + 1,
        slot: slot.slot,
        section: slot.section ?? UNSPECIFIED,
        song_in: secondsToClock(slot.in_frame / 24),
        song_out: secondsToClock(slot.out_frame / 24),
        move: move || UNSPECIFIED,
      });
    }
  }
  return cuts.sort((a, b) => a.cut_number - b.cut_number);
}

function secondsToClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

function raceFrom(text: string): string {
  const t = text.toLowerCase();
  if (/\bwhite\b/.test(t)) return "white";
  if (/\bblack\b/.test(t)) return "Black";
  return UNSPECIFIED;
}

function ageFrom(text: string): string {
  const m = text.match(/about\s+(\d+)|(\d+)\s*(?:years|yo)|middle-aged|thirties|twenties/i);
  return m ? m[0] : UNSPECIFIED;
}

function castFromContinuity(rows: ContinuityRow[], slot: ShotListSlot): CastMember[] {
  const blob = `${slot.on_screen ?? ""} ${slot.story ?? ""} ${slot.move ?? ""}`.toLowerCase();
  const out: CastMember[] = [];
  for (const row of rows.filter((r) => r.kind === "character")) {
    const name = row.name.toLowerCase();
    const key = name.includes("blond") || name.includes("grey hoodie") ? "kid1"
      : name.includes("red-haired") ? "kid2"
      : name.includes("backwards") ? "kid3"
      : name.includes("puffer") ? "kid4"
      : name.includes("green hoodie") ? "kid5"
      : name.includes("interviewer") ? "interviewer"
      : name.includes("stream host") || name.includes("blow torch") ? "host"
      : "";
    const mentioned =
      (key === "kid1" && /kid1|blond|five teens|kids/.test(blob)) ||
      (key.startsWith("kid") && /kid|teens|kids|stream/.test(blob)) ||
      (key === "interviewer" && /interviewer|gas|vlad/.test(blob)) ||
      (key === "host" && /host|torch|akademiks/.test(blob));
    if (!mentioned) continue;
    const desc = `${row.description ?? ""} ${row.constraints ?? ""}`;
    out.push({
      entity_id: row.id,
      name: key ? key.toUpperCase().replace("INTERVIEWER", "INTERVIEWER").replace("HOST", "STREAMER_HOST") : row.name,
      race: raceFrom(desc),
      age: ageFrom(desc),
      wardrobe: row.description?.trim() || UNSPECIFIED,
      count: 1,
      notes: row.constraints?.trim() || UNSPECIFIED,
    });
  }
  if (/fendi|him |his /.test(blob) || slot.slot.startsWith("V1-")) {
    if (/him|fendi|raps|hood/.test(blob) || /his camera/.test(slot.camera ?? "")) {
      out.unshift({
        entity_id: UNSPECIFIED,
        name: "Fendi",
        race: UNSPECIFIED,
        age: UNSPECIFIED,
        wardrobe: "hood up, seated; other wardrobe UNSPECIFIED beyond the real takes",
        count: 1,
        notes: slot.source ?? UNSPECIFIED,
      });
    }
  }
  return out;
}

function locationFrom(sources: SpecSources, slot: ShotListSlot): LocationRef[] {
  const room = sources.continuity.find((c) => c.kind === "location" && /three-flat|warzone|collapsed/i.test(`${c.name} ${c.description ?? ""}`));
  const set = sources.built_sets.find((s) => /war-zone|warzone|flat/i.test(s.name));
  const refs: LocationRef[] = [];
  if (room || set) {
    refs.push({
      entity_id: room?.id ?? UNSPECIFIED,
      set_id: set?.id ?? UNSPECIFIED,
      name: room?.name ?? set?.name ?? UNSPECIFIED,
      notes: room?.description?.slice(0, 400) || UNSPECIFIED,
    });
  }
  if (/graveyard|cemetery/.test(`${slot.on_screen ?? ""} ${slot.rules?.join(" ") ?? ""}`)) {
    refs.push({
      entity_id: UNSPECIFIED,
      set_id: sources.built_sets.find((s) => /graveyard/i.test(s.name))?.id ?? UNSPECIFIED,
      name: "cemetery / graveyard",
      notes: "Shot list places the graveyard behind him. Owner corrections decide whether that is the window only.",
    });
  }
  return refs.length ? refs : [{ entity_id: UNSPECIFIED, set_id: UNSPECIFIED, name: UNSPECIFIED, notes: UNSPECIFIED }];
}

function conflictsFor(slot: ShotListSlot, sources: SpecSources): FieldConflict[] {
  const conflicts: FieldConflict[] = [];
  const rules = (slot.rules ?? []).join(" ");
  if (/kids only in the street, never in the room/i.test(rules) && /walk in/i.test(slot.story ?? "")) {
    conflicts.push({
      field: "action",
      entries: [
        { source: "shot list rules", value: "kids only in the street, never in the room" },
        { source: "shot list story", value: slot.story ?? "" },
      ],
      winner: "kids only in the street, never in the room",
      reason: "The rule is the later standing constraint; the story line is kept as a conflict, not silently dropped.",
    });
  }
  if (/C019-C024/.test(slot.source ?? "")) {
    conflicts.push({
      field: "cast",
      entries: [
        { source: "shot list source", value: slot.source ?? "" },
        { source: "owner correction", value: "front takes C020/C021 only" },
      ],
      winner: "front takes C020/C021 only",
      reason: "A later owner correction wins over the older shot-list take range.",
    });
  }
  if (/Gemini Omni/.test(slot.source ?? "")) {
    conflicts.push({
      field: "model_route",
      entries: [
        { source: "shot list source", value: slot.source ?? "" },
        { source: "owner correction", value: "Fire: Kling primary, Seedance backup, never Gemini" },
      ],
      winner: "Fire: Kling primary, Seedance backup, never Gemini",
      reason: "A later owner correction wins for fire. Non-fire model stays as the conflict records it.",
    });
  }
  if (sources.project_rules_text && /1080x1920|1080×1920/.test(sources.project_rules_text) && /16:9/.test(sources.notes + sources.treatment_text)) {
    conflicts.push({
      field: "camera",
      entries: [
        { source: "project rules preview", value: "1080x1920" },
        { source: "project notes / treatment", value: "16:9" },
      ],
      winner: UNSPECIFIED,
      reason: "Format conflict is shown. Neither source is dropped.",
    });
  }
  return conflicts;
}

export function checklistFromResolved(spec: ShotSpecDoc): ChecklistItem[] {
  const cast = spec.cast.map((member) => `${member.name}: ${member.race}, ${member.wardrobe}`).join("; ") || UNSPECIFIED;
  const place = spec.location.map((row) => row.name).join("; ") || UNSPECIFIED;
  return [
    { id: `c${spec.cut_number}-time`, text: `The cut occupies song time ${spec.song_time.in}-${spec.song_time.out}.` },
    { id: `c${spec.cut_number}-cast`, text: `Every visible person matches this spec's cast: ${cast}.` },
    { id: `c${spec.cut_number}-place`, text: `The location matches this spec: ${place}.` },
    { id: `c${spec.cut_number}-action`, text: spec.action },
    { id: `c${spec.cut_number}-motion`, text: spec.environment },
    ...(spec.owner_rules ?? []).map((rule, index) => ({
      id: `c${spec.cut_number}-owner-${index + 1}`,
      text: `Owner correction on ${rule.field}: ${rule.text}`,
      owner_correction: true,
    })),
  ];
}

function boardForSlot(sources: SpecSources, slot: string): BoardShot | undefined {
  const active = sources.active_variation_id
    ? sources.board_shots.filter((shot) => !shot.variation_id || shot.variation_id === sources.active_variation_id)
    : sources.board_shots;
  return active.find((shot) => (shot.spec_key ?? "") === slot);
}

export function buildShotSpecs(sources: SpecSources): ShotSpecDoc[] {
  const cuts = parseCutsFromSlots(sources.slots);
  const corrections = [
    ...(sources.project_id === CMEW_PROJECT_ID ? cmewOwnerCorrections() : []),
    ...sources.corrections,
  ];
  const docs: ShotSpecDoc[] = [];
  for (const cut of cuts) {
    const slot = sources.slots.find((s) => s.slot === cut.slot);
    if (!slot) continue;
    const board = boardForSlot(sources, cut.slot);
    const inSec = songClockToSeconds(cut.song_in);
    const outSec = songClockToSeconds(cut.song_out);
    if (!inSec.ok || !outSec.ok) continue;
    const action = [slot.on_screen, cut.move].filter(Boolean).join(" ");
    const environment = /room|flat|wallpaper/i.test(`${slot.on_screen ?? ""} ${cut.move}`)
      ? "Room motion is not stated on the shot list. UNSPECIFIED until a correction or set plan says otherwise."
      : UNSPECIFIED;
    const draft = {
      project_id: sources.project_id,
      shot_list_asset_id: sources.shot_list_asset_id,
      shot_id: board?.id ?? null,
      cut_number: cut.cut_number,
      slot: cut.slot,
      section: cut.section,
      song_time: { in: cut.song_in, out: cut.song_out },
      frames: framesFromSong(inSec.value, outSec.value, 24),
      location: locationFrom(sources, slot),
      cast: castFromContinuity(sources.continuity, slot),
      action: action || UNSPECIFIED,
      story_intent: slot.story ?? UNSPECIFIED,
      camera: {
        angle: /\bhim\b/.test(cut.move) ? (slot.camera ?? UNSPECIFIED) : UNSPECIFIED,
        lens: /\bhim\b/.test(cut.move) && /48\s*mm/.test(slot.camera ?? "") ? "iPhone 48 mm equivalent" : UNSPECIFIED,
        height: /\bhim\b/.test(cut.move) && /1\.03/.test(slot.camera ?? "") ? "about 1.03 m" : UNSPECIFIED,
        move: cut.move,
      },
      environment,
      lighting: sources.built_sets.some((s) => /war-zone/i.test(s.name))
        ? "Set notes: overcast daylight. Per-cut fire-light values UNSPECIFIED."
        : UNSPECIFIED,
      vfx_layer_order: [UNSPECIFIED],
      model_route: {
        primary: UNSPECIFIED,
        backup: UNSPECIFIED,
        never: [] as string[],
        notes: slot.source ?? UNSPECIFIED,
      },
      sources: {
        action: `shot list ${sources.shot_list_asset_id} ${cut.slot}`,
        cast: "continuity_entities",
        location: "continuity_entities + built_sets",
        camera: `shot list ${cut.slot}.camera / cut move`,
        treatment: sources.treatment_text ? "treatment" : UNSPECIFIED,
        rules: sources.project_rules_text ? "project rules" : UNSPECIFIED,
        skills: sources.skills_text ? "skills" : UNSPECIFIED,
        guides: sources.guides.length ? "shot guides" : UNSPECIFIED,
        notes: sources.notes || UNSPECIFIED,
      },
      field_sources: [
        { field: "action", source: `shot list ${cut.slot}`, value: action || UNSPECIFIED },
        { field: "camera.move", source: `shot list ${cut.slot}.move`, value: cut.move },
      ],
      conflicts: conflictsFor(slot, sources),
      checklist: [],
      owner_rules: [],
      status: "draft" as const,
    };
    const parsed = parseShotSpec(draft);
    if (!parsed.ok) continue;
    const resolved = applyCorrections(parsed.value, corrections);
    docs.push({ ...resolved, checklist: checklistFromResolved(resolved) });
  }
  return docs;
}

export function sourceFingerprint(sources: SpecSources): string {
  return JSON.stringify({
    shot_list_asset_id: sources.shot_list_asset_id,
    slots: sources.slots.map((s) => ({ slot: s.slot, move: s.move, on_screen: s.on_screen, source: s.source, rules: s.rules })),
    continuity: sources.continuity.map((c) => ({ id: c.id, description: c.description, constraints: c.constraints })),
    sets: sources.built_sets.map((s) => ({ id: s.id, plan_revision: s.plan_revision })),
    guides: sources.guides.map((g) => ({ id: g.id, spec_revision: g.spec_revision })),
    corrections: sources.corrections,
    treatment: sources.treatment_text,
    rules: sources.project_rules_text,
    notes: sources.notes,
    skills: sources.skills_text,
  });
}
