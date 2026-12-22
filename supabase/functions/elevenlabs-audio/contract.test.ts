import { describe, expect, it } from "vitest";
import {
  elevenError,
  MAX_SPEECH_CHARS,
  planAudio,
  secondsOf,
  speechModelsFrom,
  voicesFrom,
} from "./contract.ts";

const projectId = "11111111-2222-4333-8444-555555555555";
const speak = {
  action: "speak",
  projectId,
  text: "Welcome to the palace.",
  voiceId: "JBFqnCBsd6RMkjVDRZzb",
};
const planOf = (body: unknown) => {
  const p = planAudio(body);
  if (!p.ok) throw new Error(p.error);
  return p.plan;
};
const errorOf = (body: unknown) => {
  const p = planAudio(body);
  return p.ok ? null : p.error;
};

describe("a voiceover request", () => {
  it("sends the words, the model and the voice, and leaves the voice's own settings alone", () => {
    const plan = planOf({ ...speak, modelId: "eleven_v4" });
    expect(plan.path).toBe("/v1/text-to-speech/JBFqnCBsd6RMkjVDRZzb?output_format=mp3_44100_128");
    expect(plan.request).toEqual({ text: "Welcome to the palace.", model_id: "eleven_v4" });
    expect(plan.kind).toBe("voiceover");
  });
  it("sends only the settings that were given, a zero included", () => {
    expect(planOf({ ...speak, stability: 0 }).request.voice_settings).toEqual({ stability: 0 });
  });
  it("refuses a voice or model id that could change the URL", () => {
    expect(errorOf({ ...speak, voiceId: "../user" })).toBe("bad_voice");
    expect(errorOf({ ...speak, voiceId: "abc?x=1" })).toBe("bad_voice");
    expect(errorOf({ ...speak, modelId: "a/b" })).toBe("bad_model");
  });
  it("refuses what would be a wasted call", () => {
    expect(errorOf({ ...speak, text: "  " })).toBe("no_text");
    expect(errorOf({ ...speak, text: "a".repeat(MAX_SPEECH_CHARS + 1) })).toBe("text_too_long");
    expect(errorOf({ ...speak, speed: 3 })).toBe("bad_speed");
    expect(errorOf({ ...speak, projectId: "p1" })).toBe("bad_project_id");
    expect(errorOf({ ...speak, outputFormat: "toString" })).toBe("bad_format");
    expect(errorOf({ action: "clone" })).toBe("unknown_action");
    expect(errorOf(null)).toBe("unknown_action");
  });
});

describe("a sound effect request", () => {
  it("names v3, since the API's default model is being removed", () => {
    const plan = planOf({ action: "sound", projectId, text: "door slam" });
    expect(plan.path).toBe("/v1/sound-generation?output_format=mp3_44100_128");
    expect(plan.request).toEqual({
      text: "door slam",
      model_id: "eleven_text_to_sound_v3",
      loop: false,
    });
  });
  it("keeps the length inside what ElevenLabs takes", () => {
    expect(
      planOf({ action: "sound", projectId, text: "rain", durationSeconds: 30, loop: true }).request,
    ).toMatchObject({ duration_seconds: 30, loop: true });
    expect(errorOf({ action: "sound", projectId, text: "rain", durationSeconds: 31 })).toBe(
      "bad_duration",
    );
    expect(errorOf({ action: "sound", projectId, text: "rain", durationSeconds: "5" })).toBe(
      "bad_duration",
    );
  });
});

describe("reading ElevenLabs", () => {
  it("says why a call was refused, whatever shape the reason has", () => {
    expect(
      elevenError(401, '{"detail":{"status":"invalid_api_key","message":"Invalid API key"}}'),
    ).toMatchObject({
      error: "elevenlabs_key_refused",
      detail: expect.stringContaining("Invalid API key"),
    });
    expect(
      elevenError(401, '{"detail":{"status":"quota_exceeded","message":"0 left"}}').error,
    ).toBe("elevenlabs_out_of_credits");
    expect(
      elevenError(422, '{"detail":[{"loc":["body"],"msg":"field required","type":"x"}]}').detail,
    ).toContain("field required");
    expect(elevenError(500, "<html>").detail).toBe("ElevenLabs answered HTTP 500.");
  });
  it("lists voices and only the models that can speak", () => {
    expect(
      voicesFrom({
        voices: [
          {
            voice_id: "v1",
            name: "George",
            labels: { gender: "male" },
            preview_url: "javascript:x",
          },
          {},
        ],
      }),
    ).toEqual([
      {
        id: "v1",
        name: "George",
        category: null,
        description: null,
        labels: { gender: "male" },
        previewUrl: null,
      },
    ]);
    expect(
      speechModelsFrom([
        { model_id: "a", name: "A", can_do_text_to_speech: true },
        { model_id: "b", can_do_text_to_speech: false },
      ]),
    ).toEqual([{ id: "a", name: "A" }]);
    expect(voicesFrom(null)).toEqual([]);
  });
  it("reads a constant-bitrate MP3's length and no other's", () => {
    expect(secondsOf("mp3_44100_128", 16000)).toBe(1);
    expect(secondsOf("wav_48000", 16000)).toBeNull();
  });
});
