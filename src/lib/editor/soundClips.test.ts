/**
 * Voiceovers and sound effects placed in a cut (supabase/functions/_shared/soundClips.ts): a cut without one is the same
 * as before, a placed one is in the plan, the mix, the preview's levels and the Premiere XML, and a locked cut keeps its own.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  DUCK_RAMP_SECONDS,
  addSound,
  durationFrames,
  durationSeconds,
  exportXmeml,
  importXmeml,
  lockedSoundReason,
  planRender,
  removeSound,
  sequenceFromRows,
  sequenceToRows,
  songGainAt,
  songGainExpression,
  songGainKeyframes,
  soundClips,
  soundProblem,
  updateSound,
  type EditSequence,
} from "../../../supabase/functions/edit-render/model";
import {
  assetIdsOf,
  renderPlanFor,
  resolveSequenceMedia,
  resolutionFromReport,
  type StoredAsset,
} from "../../../supabase/functions/_shared/editMedia";
import { songOnlyCut, songOnlyOutputs } from "./__fixtures__/songOnlyCut";

const sha = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const VOICE = "00000000-0000-4000-8000-00000000a001";
const FX = "00000000-0000-4000-8000-00000000a002";
const UID = "00000000-0000-4000-8000-000000000003";

/** The cold open with a 3 s voiceover at 10 s (song lowered 9 dB) and a 1.5 s effect at 11 s, 6 dB down. */
function withSounds(): EditSequence {
  let seq = songOnlyCut();
  seq = addSound(seq, {
    id: "00000000-0000-4000-8000-00000000b001",
    kind: "voiceover",
    assetId: VOICE,
    name: "Intro line",
    fileName: "00000000_intro.mp3",
    durationSeconds: 3,
    start: 10,
    songDuckDb: 9,
  });
  seq = addSound(seq, {
    id: "00000000-0000-4000-8000-00000000b002",
    kind: "sound_effect",
    assetId: FX,
    name: "Whoosh",
    fileName: "00000000_whoosh.mp3",
    durationSeconds: 1.5,
    start: 11,
    gainDb: -6,
  });
  return seq;
}

describe("a cut with no placed sound is unchanged", () => {
  // Taken from main at 02522977 (#688), before placed sounds existed, by hashing the same outputs there.
  it("renders, exports, saves and reads back exactly as it did before", () => {
    const now = songOnlyOutputs();
    expect(sha(now.render)).toBe(
      "7fc4c3ee1bec17d1267adce0d6bf454d4a7e132477e0d3e026994697b24ee72c",
    );
    expect(sha(now.renderSongRunsOut)).toBe(
      "ea876ec59123eff94d7e669845d2017b3a4d062a82a117406639cb4f46451e60",
    );
    expect(sha(now.renderNoSong)).toBe(
      "f9b2f3ad6ef7cb8363c89ec97a8cf5e2ba52492d3295460bc2bf80eb94740673",
    );
    expect(sha(now.xml)).toBe("447da0aec4e57ccd19b72b434b56d91c16f9d1f833e9fce7c618a8006b82e6fa");
    expect(sha(now.rows)).toBe("a99de3695262aa77bcc7706d48775cf32b2ca5caeb501c772e797d014ade0895");
    expect(sha(now.read)).toBe("c66b1e7a52868c6eefda5c6845952e9639e9b5cf08f2ee59d83a51f9d921091b");
  });

  it("writes no level columns, so it still saves on a database without them", () => {
    expect(Object.keys(songOnlyOutputs().rows.clips[0]!)).not.toContain("gain_db");
  });

  it("keeps the song a plain atrim to [a] with no mix", () => {
    const argv = songOnlyOutputs().render;
    const graph = argv[argv.indexOf("-filter_complex") + 1]!;
    expect(graph).toMatch(/atrim=start=13\.791666:end=61\.000000,asetpts=PTS-STARTPTS\[a\]$/);
    expect(graph).not.toMatch(/amix|volume|aresample/);
  });
});

describe("placing a sound", () => {
  it("puts a voiceover on A3 and an effect on A4, on whole frames, and the cut keeps its length", () => {
    const before = songOnlyCut();
    const seq = withSounds();
    expect(soundClips(seq).map((c) => [c.track, c.timelineIn, c.timelineOut])).toEqual([
      ["A3", 10, 13],
      ["A4", 11, 12.5],
    ]);
    expect(durationFrames(seq)).toBe(durationFrames(before));
    // the song's own clips are not touched
    expect(seq.clips.filter((c) => c.track !== "A3" && c.track !== "A4")).toEqual(before.clips);
  });

  it("rounds a sound's end up to a frame, so its last word is kept", () => {
    const seq = addSound(songOnlyCut(), {
      kind: "voiceover",
      assetId: VOICE,
      name: "v",
      fileName: "v.mp3",
      durationSeconds: 2.01,
      start: 0.5,
    });
    expect(soundClips(seq)[0]!.timelineOut * 24).toBe(12 + 49);
  });

  it("moves, sets the levels within their ranges, and removes", () => {
    let seq = withSounds();
    seq = updateSound(seq, "00000000-0000-4000-8000-00000000b001", {
      start: 20.01,
      gainDb: 99,
      songDuckDb: -3,
    });
    const voice = soundClips(seq).find((c) => c.track === "A3")!;
    expect([voice.timelineIn, voice.timelineOut, voice.gainDb, voice.songDuckDb]).toEqual([
      20, 23, 12, 0,
    ]);
    expect(voice.timelineInFrame).toBe(480);
    seq = removeSound(seq, voice.id);
    expect(soundClips(seq)).toHaveLength(1);
  });

  it("changes nothing on a locked cut or a locked sound", () => {
    const locked = { ...withSounds(), locked: true };
    expect(
      addSound(locked, {
        kind: "voiceover",
        assetId: VOICE,
        name: "v",
        fileName: "v.mp3",
        durationSeconds: 1,
        start: 0,
      }),
    ).toBe(locked);
    expect(updateSound(locked, soundClips(locked)[0]!.id, { start: 1 })).toBe(locked);
    expect(removeSound(locked, soundClips(locked)[0]!.id)).toBe(locked);
    const one = withSounds();
    one.clips = one.clips.map((c) => (c.track === "A4" ? { ...c, locked: true } : c));
    expect(removeSound(one, "00000000-0000-4000-8000-00000000b002")).toBe(one);
  });

  it("refuses a change to the sounds of a locked cut, and lets the rest of it through", () => {
    const stored = { ...withSounds(), locked: true };
    expect(lockedSoundReason(stored, stored)).toBeNull();
    const moved = {
      ...stored,
      clips: stored.clips.map((c) => (c.track === "A3" ? { ...c, gainDb: -3 } : c)),
    };
    expect(lockedSoundReason(stored, moved)).toMatch(/locked/);
    expect(
      lockedSoundReason(stored, { clips: stored.clips.filter((c) => c.track !== "A4") }),
    ).toMatch(/locked/);
    expect(lockedSoundReason(stored, moved, true)).toBeNull();
    expect(lockedSoundReason({ ...stored, locked: false }, moved)).toBeNull();
    // the same sounds in another row order are the same sounds
    expect(lockedSoundReason(stored, { clips: [...stored.clips].reverse() })).toBeNull();
  });

  it("names a sound that is out of range", () => {
    const c = soundClips(withSounds())[0]!;
    expect(soundProblem(c)).toBeNull();
    expect(soundProblem({ ...c, speed: 2 })).toMatch(/speed 1/);
    expect(soundProblem({ ...c, gainDb: 20 })).toMatch(/-60 to 12/);
    expect(soundProblem({ ...c, songDuckDb: 41 })).toMatch(/0 to 40/);
    expect(soundProblem({ ...c, assetId: null })).toMatch(/file/);
    expect(soundProblem(songOnlyCut().clips[0]!)).toBeNull();
  });

  it("saves its levels and reads them back", () => {
    const seq = withSounds();
    const rows = sequenceToRows(seq, UID);
    const voice = rows.clips.find((r) => r.track === "A3")!;
    expect([voice.gain_db, voice.song_duck_db]).toEqual([0, 9]);
    // every row of one save has the same columns
    expect(rows.clips.every((r) => "gain_db" in r && "song_duck_db" in r)).toBe(true);
    const back = sequenceFromRows(rows.sequence, rows.clips, rows.markers);
    expect(soundClips(back).map((c) => [c.track, c.gainDb, c.songDuckDb, c.timelineIn])).toEqual([
      ["A3", 0, 9, 10],
      ["A4", -6, 0, 11],
    ]);
    // a picture clip read back carries no level fields
    expect(back.clips.find((c) => c.track === "V1")).not.toHaveProperty("gainDb");
  });
});

describe("the song under a sound", () => {
  const seq = withSounds();
  const cut = durationSeconds(seq);

  it("is lowered by the voiceover's 9 dB, ramped over 0.2 s each side, and left alone elsewhere", () => {
    const low = Math.pow(10, -9 / 20);
    expect(songGainAt(seq, cut, 5)).toBe(1);
    expect(songGainAt(seq, cut, 10 - DUCK_RAMP_SECONDS)).toBeCloseTo(1, 12);
    expect(songGainAt(seq, cut, 9.9)).toBeCloseTo(1 - (1 - low) / 2, 6);
    expect(songGainAt(seq, cut, 11)).toBeCloseTo(low, 9);
    expect(songGainAt(seq, cut, 13.1)).toBeCloseTo(1 - (1 - low) / 2, 6);
    expect(songGainAt(seq, cut, 13.3)).toBe(1);
  });

  it("takes the lower level where two sounds overlap; they do not add", () => {
    const both = updateSound(seq, "00000000-0000-4000-8000-00000000b002", { songDuckDb: 3 });
    expect(songGainAt(both, cut, 11.5)).toBeCloseTo(Math.pow(10, -9 / 20), 9);
  });

  it("is the same in the render's expression as in the preview, at every frame", () => {
    const both = updateSound(seq, "00000000-0000-4000-8000-00000000b002", {
      songDuckDb: 14,
      start: 12.9,
    });
    const expr = songGainExpression(both, cut)!;
    const evaluate = new Function("t", "min", "clip", `return ${expr};`) as (
      t: number,
      m: typeof Math.min,
      c: (x: number, a: number, b: number) => number,
    ) => number;
    const clip = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
    for (let f = 0; f <= Math.round(cut * 48); f++) {
      const t = f / 48;
      expect(evaluate(t, Math.min, clip)).toBeCloseTo(songGainAt(both, cut, t), 5);
    }
  });

  it("has no expression and no keyframes when nothing lowers it", () => {
    const flat = updateSound(seq, "00000000-0000-4000-8000-00000000b001", { songDuckDb: 0 });
    expect(songGainExpression(flat, cut)).toBeNull();
    expect(songGainKeyframes(flat, cut, 24)).toEqual([]);
  });
});

describe("the render", () => {
  const seq = withSounds();
  const media = Object.fromEntries(
    seq.clips
      .filter((c) => c.track === "V1" && c.assetId)
      .map((c) => [c.assetId!, `/tmp/${c.shotKey}.mp4`]),
  );
  const sounds = {
    "00000000-0000-4000-8000-00000000b001": { path: "/tmp/voice.mp3", durationSeconds: 2.9 },
    "00000000-0000-4000-8000-00000000b002": { path: "/tmp/fx.mp3", durationSeconds: null },
  };
  const plan = planRender(seq, {
    kind: "final",
    media,
    songPath: "/tmp/song.wav",
    songDurationSeconds: 201.874313,
    sounds,
  });
  const graph = plan.filterComplex;

  it("keeps the picture and the song's own trim exactly as a song-only cut has them", () => {
    const before = songOnlyOutputs().render;
    const old = before[before.indexOf("-filter_complex") + 1]!;
    const songTrim = "atrim=start=13.791666:end=61.000000,asetpts=PTS-STARTPTS";
    expect(old.endsWith(`${songTrim}[a]`)).toBe(true);
    expect(graph.startsWith(old.slice(0, old.length - "[a]".length))).toBe(true);
    expect(plan.argv.slice(0, plan.argv.indexOf("/tmp/song.wav") + 1)).toEqual(
      before.slice(0, before.indexOf("/tmp/song.wav") + 1),
    );
  });

  it("adds each file once, trims it to the measured length, sets its level and its start in samples", () => {
    expect(
      plan.argv.slice(plan.argv.indexOf("/tmp/song.wav") + 1, plan.argv.indexOf("-filter_complex")),
    ).toEqual(["-i", "/tmp/voice.mp3", "-i", "/tmp/fx.mp3"]);
    expect(graph).toContain(
      "atrim=start=0.000000:end=2.900000,asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp,pan=stereo|FL=FL+FC|FR=FR+FC,volume=0.000dB,adelay=delays=480000S:all=1[s0]",
    );
    expect(graph).toContain(
      "end=1.500000,asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp,pan=stereo|FL=FL+FC|FR=FR+FC,volume=-6.000dB,adelay=delays=528000S:all=1[s1]",
    );
    expect(graph).toContain(
      `volume=volume='${songGainExpression(seq, durationSeconds(seq))}':eval=frame`,
    );
    expect(graph).toMatch(/apad=whole_dur=47\.208333\[song\];/);
    expect(
      graph.endsWith(
        "[song][s0][s1]amix=inputs=3:duration=first:normalize=0,alimiter=limit=1:level=0:latency=1[a]",
      ),
    ).toBe(true);
    expect(plan.inputs.sounds).toBe(2);
    expect(plan.costUsd).toBe(0);
  });

  it("says what it leaves out, and leaves the song alone when nothing is mixed", () => {
    const late = addSound(songOnlyCut(), {
      id: "late",
      kind: "voiceover",
      assetId: VOICE,
      name: "Late",
      fileName: "l.mp3",
      durationSeconds: 3,
      start: 46,
      songDuckDb: 6,
    });
    const p = planRender(late, {
      kind: "final",
      media,
      songPath: "/tmp/song.wav",
      songDurationSeconds: 201.874313,
      sounds: {},
    });
    expect(p.warnings).toContain("Late: no sound file, so it is not in the mix");
    expect(p.argv).toEqual(songOnlyOutputs().render);
    const q = planRender(late, {
      kind: "final",
      media,
      songPath: "/tmp/song.wav",
      songDurationSeconds: 201.874313,
      sounds: { late: { path: "/tmp/l.mp3", durationSeconds: 3 } },
    });
    expect(q.warnings.some((w) => /^Late: runs 1\.79 s past the end of the cut/.test(w))).toBe(
      true,
    );
  });
});

describe("files for the render", () => {
  const PROJECT = songOnlyCut().projectId;
  const sound = (id: string, over: Partial<StoredAsset> = {}): StoredAsset => ({
    id,
    project_id: PROJECT,
    asset_type: "sfx",
    file_url: `${UID}/${PROJECT}/audio/${id}.mp3`,
    metadata_json: { bucket: "project-clips", audio_kind: "voiceover", duration_seconds: 4 },
    ...over,
  });
  const sign = (bucket: string, path: string) =>
    `https://qoyxgnkvjukovkrvdaiq.supabase.co/storage/v1/object/sign/${bucket}/${path}?token=t`;

  it("asks for each placed sound's asset", () => {
    expect(assetIdsOf(withSounds())).toEqual(expect.arrayContaining([VOICE, FX]));
    expect(assetIdsOf(songOnlyCut())).not.toContain(VOICE);
  });

  it("takes a saved voiceover or effect, and not the song or another project's file", () => {
    const resolved = resolveSequenceMedia(withSounds(), [
      sound(VOICE),
      sound(FX, { asset_type: "audio" }),
    ]);
    expect(resolved.sounds.map((s) => [s.assetId, s.bucket, s.durationSeconds])).toEqual([
      [VOICE, "project-clips", null],
    ]);
    expect(resolved.missing).toContainEqual(
      expect.objectContaining({ assetId: FX, reason: "not_a_sound" }),
    );
    const elsewhere = resolveSequenceMedia(withSounds(), [
      sound(VOICE, { project_id: UID }),
      sound(FX),
    ]);
    expect(elsewhere.missing).toContainEqual(
      expect.objectContaining({ assetId: VOICE, reason: "wrong_project" }),
    );
  });

  it("signs the sounds, never puts the link on the command line, and rebuilds the same plan from the report", () => {
    const seq = withSounds();
    const resolution = resolveSequenceMedia(seq, [sound(VOICE), sound(FX)]);
    const urls = Object.fromEntries(
      resolution.sounds.map((s) => [s.assetId, sign(s.bucket, s.path)]),
    );
    const plan = renderPlanFor(seq, resolution, urls, { kind: "final" });
    expect(plan.inputs.items.filter((i) => i.role === "sound")).toHaveLength(2);
    expect(plan.argv.join(" ")).not.toMatch(/https?:/);
    expect(plan.argv).toContain(`avt-sound/${VOICE}.bin`);
    expect(plan.inputs.sounds).toBe(2);
    const again = renderPlanFor(
      seq,
      resolutionFromReport(plan.inputs),
      {},
      {
        kind: "final",
        locals: { [VOICE]: "/w/v.mp3", [FX]: "/w/f.mp3" },
        probes: { [VOICE]: 2.5 },
      },
    );
    expect(again.filterComplex).toContain("end=2.500000");
    expect(again.argv).toContain("/w/f.mp3");
  });
});

describe("the Premiere XML", () => {
  const seq = withSounds();
  const xml = exportXmeml([seq]);

  it("puts the sounds on tracks of their own after the song's two, with their level", () => {
    const audio = xml.slice(xml.indexOf("<audio><numOutputChannels>"));
    expect(audio.match(/<track>/g)).toHaveLength(6);
    expect(xml).toContain("<name>00000000_intro.mp3</name>");
    expect(xml).toContain("<start>240</start><end>312</end><in>0</in><out>72</out>");
    expect(xml).toContain("<value>0.50119</value>");
    expect(xml).toContain(
      "voiceover | asset 00000000-0000-4000-8000-00000000a001 | level 0 dB | song lowered 9 dB",
    );
  });

  it("lowers the song with keyframes on the song file's own frames", () => {
    // the cut starts 331 frames into the song; the dip starts at cut frame 235 (9.8 s)
    expect(xml).toContain(
      "<keyframe><when>566</when><value>1.00000</value></keyframe><keyframe><when>571</when><value>0.35481</value></keyframe>",
    );
  });

  it("reads back as the same placed sounds", () => {
    const back = importXmeml(xml, { projectId: seq.projectId })[0]!;
    expect(
      soundClips(back).map((c) => [
        c.track,
        c.name,
        c.timelineIn,
        c.timelineOut,
        c.gainDb,
        c.songDuckDb,
        c.assetId,
      ]),
    ).toEqual([
      ["A3", "Intro line", 10, 13, 0, 9, VOICE],
      ["A4", "Whoosh", 11, 12.5, -6, 0, FX],
    ]);
    expect(back.clips.filter((c) => c.track === "A1" || c.track === "A2")).toHaveLength(2);
  });
});
