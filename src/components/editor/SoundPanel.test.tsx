/**
 * Placed voiceovers and effects on the Timeline: the monitor plays each one over its stretch at its level and lowers the
 * song under it, and leaves the song's element as it always was on a cut with none. The panel places a saved one at
 * the playhead and changes nothing on a locked cut.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ProjectAsset } from "@/integrations/supabase/aliases";
import { usableAudioOf } from "@/lib/audio/elevenlabs";
import {
  addSound,
  emptySequence,
  type EditSequence,
} from "../../../supabase/functions/edit-render/model";
import { SequencePreview } from "./SequencePreview";
import { SoundLane, SoundPanel } from "./SoundPanel";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));

const PROJECT = "22222222-2222-4222-8222-222222222222";
const VOICE = "44444444-4444-4444-8444-444444444444";

function cut(): EditSequence {
  const seq = emptySequence({ projectId: PROJECT, name: "cut", id: "s1" });
  seq.songAssetId = "song";
  seq.clips = [
    {
      id: "v1",
      track: "V1",
      order: 1,
      shotId: null,
      shotKey: "c1",
      assetId: null,
      name: "c1",
      fileName: null,
      sourceIn: 0,
      sourceOut: 20,
      timelineIn: 0,
      timelineOut: 20,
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
  return seq;
}
const withVoice = (duck = 9, gainDb = -6) =>
  addSound(cut(), {
    id: "snd",
    kind: "voiceover",
    assetId: VOICE,
    name: "Intro",
    fileName: "x_intro.mp3",
    durationSeconds: 3,
    start: 5,
    songDuckDb: duck,
    gainDb,
  });

const monitor = (sequence: EditSequence, playhead: number) =>
  render(
    <SequencePreview
      sequence={sequence}
      playhead={playhead}
      playing={false}
      playbackRate={1}
      mediaByAsset={{ [VOICE]: "https://signed/voice.mp3" }}
      songUrl="https://signed/song.wav"
    />,
  );

describe("the monitor with placed sounds", () => {
  it("leaves the song's element plain, at full level, when the cut has no sound", () => {
    monitor(cut(), 6);
    const song = screen.getByTestId("preview-song");
    expect(song.getAttribute("crossorigin")).toBeNull();
    expect(song.dataset.gain).toBe("1.000");
    expect(screen.queryByTestId("preview-sound")).toBeNull();
  });

  it("plays the voiceover only over its own stretch, at its level, and lowers the song under it", async () => {
    const { rerender } = monitor(withVoice(), 6);
    const sound = screen.getByTestId("preview-sound") as HTMLAudioElement;
    const song = screen.getByTestId("preview-song") as HTMLAudioElement;
    expect(sound.dataset.heard).toBe("true");
    expect(song.dataset.gain).toBe(Math.pow(10, -9 / 20).toFixed(3));
    await waitFor(() => expect(sound.dataset.src).toBe("https://signed/voice.mp3"));
    // no Web Audio in the test browser: the level falls back to the element's volume
    await waitFor(() => expect(sound.volume).toBeCloseTo(Math.pow(10, -6 / 20), 5));
    rerender(
      <SequencePreview
        sequence={withVoice()}
        playhead={2}
        playing={false}
        playbackRate={1}
        mediaByAsset={{ [VOICE]: "https://signed/voice.mp3" }}
        songUrl="https://signed/song.wav"
      />,
    );
    expect(sound.dataset.heard).toBe("false");
    expect(screen.getByTestId("preview-song").dataset.gain).toBe("1.000");
  });

  it("does not route the song through a gain when the voiceover leaves it alone", () => {
    monitor(withVoice(0), 6);
    expect(screen.getByTestId("preview-song").getAttribute("crossorigin")).toBeNull();
  });
});

describe("the Voiceover & FX panel", () => {
  const saved = usableAudioOf([
    {
      id: VOICE,
      asset_type: "sfx",
      approval_status: "pending",
      metadata_json: {
        audio_kind: "voiceover",
        label: "Intro",
        original_filename: "intro.mp3",
        duration_seconds: 3,
      },
    },
    {
      id: "gone",
      asset_type: "sfx",
      approval_status: "rejected",
      metadata_json: { audio_kind: "sound_effect", label: "Old hit" },
    },
    {
      id: "song",
      asset_type: "audio",
      approval_status: "pending",
      metadata_json: { label: "Song" },
    },
  ] as unknown as ProjectAsset[]);
  const panel = (
    sequence: EditSequence,
    onPlace = vi.fn(async (): Promise<string | null> => null),
    onChange = vi.fn(),
    onRemove = vi.fn(),
  ) => {
    render(
      <SoundPanel
        projectId={PROJECT}
        sequence={sequence}
        saved={saved}
        playhead={4}
        onPlace={onPlace}
        onChange={onChange}
        onRemove={onRemove}
      />,
    );
    return { onPlace, onChange, onRemove };
  };

  it("lists the saved voiceovers and effects that can still be used, and places one", async () => {
    const { onPlace } = panel(cut());
    expect(screen.queryByText("Old hit")).toBeNull();
    expect(screen.queryByText("Song")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Place Intro at the playhead" }));
    await waitFor(() => expect(onPlace).toHaveBeenCalledWith(saved[0]));
  });

  it("shows why a sound was not placed", async () => {
    panel(
      cut(),
      vi.fn(
        async (): Promise<string | null> =>
          "The length of Intro could not be read, so it was not placed.",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Place Intro at the playhead" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be read");
  });

  it("changes a placed sound's start, level and the song under it", () => {
    const { onChange, onRemove } = panel(withVoice());
    const level = screen.getByLabelText("Level (dB)");
    fireEvent.change(level, { target: { value: "-3" } });
    fireEvent.blur(level);
    expect(onChange).toHaveBeenLastCalledWith("snd", { gainDb: -3 });
    const lower = screen.getByLabelText("Lower song (dB)");
    fireEvent.change(lower, { target: { value: "99" } });
    fireEvent.keyDown(lower, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith("snd", { songDuckDb: 40 });
    fireEvent.click(screen.getByRole("button", { name: "Start at playhead" }));
    expect(onChange).toHaveBeenLastCalledWith("snd", { start: 4 });
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(onRemove).toHaveBeenCalledWith("snd");
  });

  it("changes nothing on a locked cut", () => {
    panel({ ...withVoice(), locked: true });
    expect(screen.getByText("This cut is locked, so its sounds cannot be changed.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Place Intro at the playhead" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove" })).toBeDisabled();
    expect(screen.getByLabelText("Level (dB)")).toBeDisabled();
  });

  it("draws the placed sound on its own lane, where it plays", () => {
    render(
      <SoundLane
        sequence={withVoice()}
        pxPerSecond={10}
        playhead={0}
        onSeek={() => undefined}
        onMove={() => undefined}
      />,
    );
    const block = screen.getByTestId("sound-clip");
    expect([block.style.left, block.style.width]).toEqual(["50px", "30px"]);
  });
});
