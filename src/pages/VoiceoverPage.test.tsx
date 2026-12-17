import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { audioExportFiles, defaultSpeechModel, generatedAudioOf } from "@/lib/audio/elevenlabs";

const invoke = vi.hoisted(() => vi.fn());
const assets = vi.hoisted(() => ({ data: [] as unknown[] }));
vi.mock("@/lib/supabase", () => ({ supabase: { functions: { invoke } } }));
vi.mock("@/lib/storage", () => ({
  signedUrls: async (_b: string, paths: string[]) =>
    Object.fromEntries(paths.map((p) => [p, `https://x/${p}`])),
}));
vi.mock("@/lib/queries/projectAssets", () => ({
  projectAssetsKeys: { forProject: (id: string) => ["project_assets", id] },
  useProjectAssets: () => ({ data: assets.data, isLoading: false, error: null }),
}));
import VoiceoverPage from "./VoiceoverPage";

const asset = (id: string, type: string, meta: Record<string, unknown>, approval = "pending") =>
  ({
    id,
    asset_type: type,
    file_url: `u/${id}.mp3`,
    approval_status: approval,
    metadata_json: meta,
  }) as never;
const vo = asset("aaaaaaaa-1", "sfx", {
  audio_kind: "voiceover",
  label: "Intro",
  voice_name: "George",
  original_filename: "Intro.mp3",
});
const fx = asset("bbbbbbbb-1", "sfx", {
  audio_kind: "sound_effect",
  label: "Door",
  original_filename: "Door.mp3",
});

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <VoiceoverPage projectId="p1" />
    </QueryClientProvider>,
  );

beforeEach(() => {
  assets.data = [];
  invoke.mockReset();
  invoke.mockImplementation(async (_fn: string, { body }: { body: { action: string } }) => {
    if (body.action === "status")
      return {
        data: { ok: true, plan: "creator", creditsUsed: 1000, creditsLimit: 121000 },
        error: null,
      };
    if (body.action === "voices")
      return {
        data: {
          ok: true,
          voicesTruncated: false,
          voices: [
            {
              id: "v1",
              name: "George",
              category: "premade",
              description: null,
              labels: {},
              previewUrl: null,
            },
          ],
          models: [
            { id: "eleven_flash_v2_5", name: "Flash" },
            { id: "eleven_v4", name: "v4" },
          ],
        },
        error: null,
      };
    return { data: { ok: true, asset: vo, credits: null }, error: null };
  });
});

describe("VoiceoverPage", () => {
  it("makes one voiceover with the picked voice, and a double click does not buy two", async () => {
    show();
    await screen.findByRole("option", { name: /George/ });
    expect((await screen.findByTestId("eleven-credits")).textContent).toContain("120,000");
    const button = screen.getByTestId("make-voiceover") as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText("Words to speak"), { target: { value: "Hello" } });
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "v1" } });
    fireEvent.click(button);
    fireEvent.click(button);
    const sent = () => invoke.mock.calls.map((c) => c[1].body).filter((b) => b.action === "speak");
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toEqual({
      action: "speak",
      projectId: "p1",
      text: "Hello",
      voiceId: "v1",
      voiceName: "George",
      modelId: "eleven_v4",
      outputFormat: "mp3_44100_128",
    });
  });

  it("says why when the key is not set, and sends nothing", async () => {
    invoke.mockResolvedValue({
      data: null,
      error: {
        message: "non-2xx",
        context: new Response(
          JSON.stringify({
            ok: false,
            error: "elevenlabs_key_missing",
            detail: "ELEVENLABS_API_KEY is not set",
          }),
          { status: 503 },
        ),
      },
    });
    show();
    expect((await screen.findByTestId("eleven-problem")).textContent).toContain(
      "ELEVENLABS_API_KEY is not set",
    );
    fireEvent.change(screen.getByLabelText("Describe the sound"), { target: { value: "boom" } });
    expect((screen.getByTestId("make-sound") as HTMLButtonElement).disabled).toBe(true);
  });

  it("lists what was made here", () => {
    assets.data = [vo, fx];
    show();
    expect(screen.getAllByTestId("saved-audio")).toHaveLength(2);
  });
});

describe("generated audio in a project", () => {
  it("leaves out the song and audio uploaded by hand", () => {
    expect(
      generatedAudioOf([vo, fx, asset("c", "audio", {}), asset("d", "sfx", {})]).map(
        (a) => a.label,
      ),
    ).toEqual(["Intro", "Door"]);
  });
  it("exports voiceovers and effects to their own folders, without the rejected ones", () => {
    const no = asset("cccccccc-1", "sfx", { audio_kind: "voiceover" }, "rejected");
    expect(audioExportFiles([vo, fx, no]).map((f) => `${f.folder}/${f.filename}`)).toEqual([
      "audio/voiceover/aaaaaaaa_Intro.mp3",
      "audio/sound_fx/bbbbbbbb_Door.mp3",
    ]);
  });
  it("falls back to whatever speech model the account has", () => {
    expect(defaultSpeechModel([{ id: "x", name: "X" }])).toBe("x");
    expect(defaultSpeechModel([])).toBe("");
  });
});
