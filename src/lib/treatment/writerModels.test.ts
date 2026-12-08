import { describe, expect, it } from "vitest";
import {
  TEXT_MODELS,
  priceOf,
  textModelOf,
} from "../../../supabase/functions/_shared/textModelList";
import { DEFAULT_WRITER_MODEL, WRITER_MODELS, readWriterModel, readWriterPick } from "./writerModels";

describe("writer models (Fendi, 8 Dec 2026: every model, the user picks)", () => {
  it("lists the same models as the server, Grok and Gemini and GPT among them", () => {
    expect(WRITER_MODELS.map((m) => m.id)).toEqual(TEXT_MODELS.map((m) => m.id));
    expect(WRITER_MODELS.map((m) => m.label)).toEqual(TEXT_MODELS.map((m) => m.label));
    const labels = WRITER_MODELS.map((m) => m.label).join(" | ");
    for (const name of ["Grok", "Gemini", "GPT"]) expect(labels).toContain(name);
    expect(WRITER_MODELS.some((m) => m.id === DEFAULT_WRITER_MODEL)).toBe(true);
  });

  it("routes Grok to xAI and Gemini/GPT through the gateway; an unlisted non-Grok name is refused", () => {
    expect(textModelOf("grok-4-fast")?.via).toBe("xai");
    expect(textModelOf("gemini-3.1-pro")?.via).toBe("gateway");
    expect(textModelOf("gemini-3.1-pro")?.upstream).toBe("google/gemini-3.1-pro-preview");
    expect(textModelOf("gpt-5.5")?.upstream).toBe("openai/gpt-5.5");
    expect(textModelOf("grok-9")?.via).toBe("xai");
    expect(textModelOf("claude-x")).toBeNull();
    expect(priceOf("grok-4-fast")).toEqual({ input: 0.2, output: 0.5 });
  });

  it("falls back to the default when nothing (or something unknown) was picked", () => {
    localStorage.removeItem("avt.writerModel");
    expect(readWriterModel()).toBe(DEFAULT_WRITER_MODEL);
    // nothing picked: nothing is sent, so the server's own default applies
    expect(readWriterPick()).toBeNull();
    localStorage.setItem("avt.writerModel", "nope");
    expect(readWriterModel()).toBe(DEFAULT_WRITER_MODEL);
    localStorage.setItem("avt.writerModel", "gemini-3.1-pro");
    expect(readWriterModel()).toBe("gemini-3.1-pro");
    localStorage.removeItem("avt.writerModel");
  });
});
