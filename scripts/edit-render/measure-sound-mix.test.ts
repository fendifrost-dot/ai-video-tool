// @vitest-environment node
// The mix measured on a real render (ffmpeg, test tones, $0): see measure-sound-mix.mjs. CI installs ffmpeg.
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { SETUP, measure } from "./measure-sound-mix.mjs";

const canMix =
  spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8" }).stdout?.includes(
    "alimiter",
  ) &&
  spawnSync("ffmpeg", ["-hide_banner", "-encoders"], { encoding: "utf8" }).stdout?.includes(
    "libmp3lame",
  );

describe("a real render with a placed voiceover (ffmpeg, test tones)", () => {
  it.skipIf(!canMix)(
    "puts it at its start and level, lowers the song by the set amount under it, and does not move the song",
    () => {
      const m = measure();
      // the song-only render is the old command, untouched
      expect(m.songOnly.audioChain).toBe(
        "[1:a]atrim=start=1.000000:end=11.000000,asetpts=PTS-STARTPTS[a]",
      );
      expect(m.mixed.probe.format.duration).toBe(m.songOnly.probe.format.duration);
      expect(m.mixed.sounds).toBe(1);
      // on the frame it was placed on (4 s), within 2.5 ms
      expect(Math.abs(m.voiceOnsetSeconds! - SETUP.voiceStart)).toBeLessThanOrEqual(0.0025);
      // the MP3 encoder makes the 0.5 tone about 0.476; at -6 dB that is about 0.239, on both sides
      const expected = m.voiceInFile * Math.pow(10, SETUP.voiceGainDb / 20);
      expect(m.voiceAmplitude.left).toBeCloseTo(expected, 2);
      expect(m.voiceAmplitude.right).toBeCloseTo(expected, 2);
      expect(m.voiceInSongOnly).toBeLessThan(1e-4);
      // the song: untouched before and after, 12 dB down under the voice, not shifted by one sample
      expect(m.song220.mixedBefore).toBeCloseTo(m.song220.songOnlyBefore, 3);
      expect(m.song220.mixedAfter).toBeCloseTo(m.song220.songOnlyBefore, 3);
      expect(m.lowerDb).toBeCloseTo(-SETUP.duckDb, 1);
      expect(m.song330Right.mixedBefore).toBeCloseTo(m.song330Right.songOnlyBefore, 3);
      expect(m.songLagSamples).toEqual({ before: 0, after: 0 });
    },
    60_000,
  );
});
