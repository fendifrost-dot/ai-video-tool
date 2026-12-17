// avt_edit_save and placed sounds: a locked cut keeps the voiceovers and effects it was locked with, unless the save
// passes unlock; a sound out of range is refused. Both are refused before anything is written.
import { describe, expect, it } from "vitest";
import { editSave } from "./editTools.ts";
import {
  emptySequence,
  sequenceFromRows,
  sequenceToRows,
  type EditSequence,
} from "../_shared/editModel.ts";
import { addSound } from "../_shared/soundClips.ts";

const USER = "11111111-1111-4111-8111-111111111111";
const PROJECT = "22222222-2222-4222-8222-222222222222";
const SEQ = "33333333-3333-4333-8333-333333333333";
const VOICE = "44444444-4444-4444-8444-444444444444";
const SOUND = "55555555-5555-4555-8555-555555555555";

function cut(locked: boolean): EditSequence {
  const seq = { ...emptySequence({ projectId: PROJECT, name: "cut", id: SEQ }), locked };
  seq.clips = [
    {
      id: "66666666-6666-4666-8666-666666666666",
      track: "V1",
      order: 1,
      shotId: null,
      shotKey: null,
      assetId: null,
      name: "c1",
      fileName: null,
      sourceIn: 0,
      sourceOut: 8,
      timelineIn: 0,
      timelineOut: 8,
      speed: 1,
      transition: "cut",
      transitionSeconds: 0,
      labelColor: null,
      placeholder: true,
      comment: "",
      enabled: true,
      mediaDuration: null,
      mouth: null,
    },
  ];
  return addSound(
    { ...seq, locked: false },
    {
      id: SOUND,
      kind: "voiceover",
      assetId: VOICE,
      name: "line",
      fileName: "line.mp3",
      durationSeconds: 2,
      start: 1,
      songDuckDb: 6,
    },
  );
}

/** The stored cut, and a log of every write. */
function db(stored: EditSequence) {
  const rows = sequenceToRows(stored, USER);
  const writes: string[] = [];
  const table: Record<string, unknown[]> = {
    edit_sequences: [rows.sequence],
    edit_clips: rows.clips,
    edit_markers: rows.markers,
  };
  return {
    writes,
    auth: { getUser: async () => ({ data: { user: { id: USER } } }) },
    storage: { from: () => ({ createSignedUrls: async () => ({ data: null, error: null }) }) },
    from: (name: string) => {
      const q: Record<string, unknown> = {
        select: () => q,
        eq: () => q,
        in: () => q,
        order: () => q,
        limit: () => q,
        maybeSingle: async () => ({ data: table[name]?.[0] ?? null, error: null }),
        upsert: async () => (writes.push(name), { error: null }),
        insert: () => (writes.push(name), q),
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve({ data: table[name] ?? [], error: null }).then(resolve),
      };
      return q;
    },
  };
}

describe("avt_edit_save and placed sounds", () => {
  const lockedStored = { ...cut(false), locked: true };
  const read = (s: EditSequence) => {
    const r = sequenceToRows(s, USER);
    return sequenceFromRows(r.sequence, r.clips, r.markers);
  };

  it("refuses a changed level on a locked cut and writes nothing", async () => {
    const d = db(lockedStored);
    const next = read(lockedStored);
    next.clips = next.clips.map((c) => (c.id === SOUND ? { ...c, gainDb: -12 } : c));
    // deno-lint-ignore no-explicit-any
    await expect(editSave(d as any, next, false)).rejects.toThrow(/locked/);
    expect(d.writes).toEqual([]);
  });

  it("refuses a new sound on a locked cut, even when the save leaves out the clips it already has", async () => {
    const d = db(lockedStored);
    const added = addSound(
      { ...read(lockedStored), locked: false },
      {
        kind: "sound_effect",
        assetId: VOICE,
        name: "hit",
        fileName: "hit.mp3",
        durationSeconds: 1,
        start: 3,
      },
    );
    // deno-lint-ignore no-explicit-any
    await expect(
      editSave(d as any, { ...added, locked: true, clips: added.clips.slice(-1) }, false),
    ).rejects.toThrow(/locked/);
    expect(d.writes).toEqual([]);
  });

  it("refuses a sound out of range on an unlocked cut", async () => {
    const d = db(cut(false));
    const next = read(cut(false));
    next.clips = next.clips.map((c) => (c.id === SOUND ? { ...c, speed: 2 } : c));
    // deno-lint-ignore no-explicit-any
    await expect(editSave(d as any, next, false)).rejects.toThrow(/speed 1/);
    expect(d.writes).toEqual([]);
  });
});
