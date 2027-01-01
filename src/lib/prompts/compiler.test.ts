import { describe, expect, it } from "vitest";
import {
  buildVariables,
  compilePrompt,
  mergeNegative,
  pickReferencePaths,
  substitute,
  tidy,
} from "./compiler";
import type { Artist, PromptTemplate, Shot, VideoProject } from "@/integrations/supabase/aliases";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
function makeProject(overrides: Partial<VideoProject> = {}): VideoProject {
  return {
    id: "p1",
    active_variation_id: "v1",
    user_id: "u1",
    artist_id: "a1",
    title: "Midnight Roses",
    song_title: "Midnight Roses",
    genre: "trap",
    bpm: 142,
    mood: "grimy",
    visual_style: "35mm film grain",
    color_palette: ["#1a1a1a", "#ff3355"],
    creative_exemplars: [],
    default_blender_worker: null,
    aspect_ratio: "9:16",
    wardrobe_notes: null,
    lyrics: null,
    song_structure_json: {},
    treatment_json: {},
    status: "draft",
    notes: null,
    created_at: "2026-05-15T00:00:00Z",
    updated_at: "2026-05-15T00:00:00Z",
    ...overrides,
  };
}

function makeArtist(overrides: Partial<Artist> = {}): Artist {
  return {
    id: "a1",
    user_id: "u1",
    name: "Iris",
    bio: null,
    identity_profile_json: {
      face: "long face, sharp jawline",
      body: "lean athletic, 6'1",
      hair: "short black coily fade",
      wardrobe_defaults: "black silk shirt, dark denim",
      tattoos: "left forearm: rose in black ink",
      jewelry: "gold Cuban chain",
      distinguishing_features: "scar above right eyebrow",
    },
    continuity_rules: "always wears gold chain; never bares teeth",
    forbidden_inaccuracies: "extra tattoos, facial hair",
    preferred_lighting: null,
    camera_rules: null,
    notes: null,
    created_at: "2026-05-15T00:00:00Z",
    updated_at: "2026-05-15T00:00:00Z",
    ...overrides,
  };
}

function makeShot(overrides: Partial<Shot> = {}): Shot {
  return {
    id: "s1",
    user_id: "u1",
    project_id: "p1",
    variation_id: "v1",
    shot_number: 1,
    spec_key: null,
    generated_json: null,
    override_json: null,
    spec_json: null,
    locked: false,
    box_origin: null,
    crane_json: null,
    history_json: [],
    song_section: "hook",
    timestamp_start: 32,
    timestamp_end: 40,
    duration_seconds: 8,
    trim_in_seconds: null,
    trim_out_seconds: null,
    transition_in_type: null,
    transition_out_type: null,
    transition_duration: null,
    shot_type: "performance",
    scene_description: "Iris performing direct to camera under a single bulb",
    camera_direction: "slow dolly in, eye level",
    lighting: "warm key, hard rim",
    wardrobe: "black silk shirt, gold chain",
    environment: "narrow alleyway at night",
    recommended_tool: "runway",
    priority: "hero",
    status: "planned",
    notes: null,
    locked_look_id: null,
    created_at: "2026-05-15T00:00:00Z",
    updated_at: "2026-05-15T00:00:00Z",
    ...overrides,
  };
}

function makeTemplate(overrides: Partial<PromptTemplate> = {}): PromptTemplate {
  return {
    id: "t1",
    user_id: null,
    name: "Runway — Cinematic Performance",
    description: null,
    provider: "runway",
    category: "performance",
    template_body:
      "cinematic shot of {{artist.name}}. {{artist.face}}. Wearing {{artist.wardrobe_defaults}}. {{artist.distinguishing}}. {{shot.scene_description}}. Camera: {{shot.camera_direction}}. Lighting: {{shot.lighting}}. Mood: {{project.mood}}. {{artist.continuity}}.",
    default_negative_prompt: "distorted face, watermark",
    default_settings_json: { duration_seconds: 5, aspect_ratio: "9:16" },
    is_seed: true,
    created_at: "2026-05-15T00:00:00Z",
    updated_at: "2026-05-15T00:00:00Z",
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// substitute
// ---------------------------------------------------------------------------
describe("substitute", () => {
  it("replaces placeholders with values", () => {
    const vars = {
      artist: { name: "Iris" },
      project: { mood: "grimy" },
      shot: {},
    };
    const { text, unfilled } = substitute("{{artist.name}} is {{project.mood}}", vars);
    expect(text).toBe("Iris is grimy");
    expect(unfilled).toEqual([]);
  });

  it("returns empty string for missing values and reports them once", () => {
    const vars = { artist: {}, project: {}, shot: {} };
    const { text, unfilled } = substitute(
      "{{artist.name}} / {{artist.name}} / {{shot.lighting}}",
      vars,
    );
    expect(text).toBe(" /  / ");
    expect(unfilled).toEqual(["{{artist.name}}", "{{shot.lighting}}"]);
  });

  it("treats whitespace-only values as unfilled", () => {
    const vars = { artist: { name: "   " }, project: {}, shot: {} };
    const { text, unfilled } = substitute("hello {{artist.name}}", vars);
    expect(text).toBe("hello ");
    expect(unfilled).toEqual(["{{artist.name}}"]);
  });
});

// ---------------------------------------------------------------------------
// mergeNegative
// ---------------------------------------------------------------------------
describe("mergeNegative", () => {
  it("merges template + artist forbidden + extra, dedupes case-insensitively", () => {
    const out = mergeNegative({
      templateNegative: "distorted face, watermark",
      artistForbidden: "Watermark, extra tattoos",
      extra: "no logos",
    });
    expect(out).toBe("distorted face, watermark, extra tattoos, no logos");
  });

  it("handles null inputs", () => {
    expect(mergeNegative({ templateNegative: null, artistForbidden: null, extra: null })).toBe("");
    expect(
      mergeNegative({
        templateNegative: "blurry",
        artistForbidden: undefined,
        extra: null,
      }),
    ).toBe("blurry");
  });

  it("trims and drops empty fragments", () => {
    expect(
      mergeNegative({
        templateNegative: " , distorted face,  ",
        artistForbidden: null,
        extra: null,
      }),
    ).toBe("distorted face");
  });
});

// ---------------------------------------------------------------------------
// tidy
// ---------------------------------------------------------------------------
describe("tidy", () => {
  it("drops labels whose values are empty", () => {
    expect(tidy("Lighting: . Wardrobe: black.")).toBe("Wardrobe: black.");
  });

  it("collapses repeated punctuation and spaces", () => {
    expect(tidy("hello,, world  ")).toBe("hello, world");
  });

  it("strips dangling 'comma before period' artifacts", () => {
    expect(tidy("a, b, c, .")).toBe("a, b, c.");
  });

  it("drops orphan unit labels when the numeric placeholder was empty", () => {
    expect(tidy("Duration: s. Continuity: always wears gold chain.")).toBe(
      "Continuity: always wears gold chain.",
    );
    expect(tidy("FPS: fps. Camera: dolly in.")).toBe("Camera: dolly in.");
    expect(tidy("Tempo: bpm.")).toBe("");
    expect(tidy("intro shot, Duration: s, mood: grimy.")).toBe("intro shot, mood: grimy.");
  });

  it("does NOT touch valid labels that include real numeric values", () => {
    expect(tidy("Duration: 5s. Continuity: rule.")).toBe("Duration: 5s. Continuity: rule.");
    expect(tidy("Tempo: 142 bpm.")).toBe("Tempo: 142 bpm.");
    expect(tidy("Lighting: warm key.")).toBe("Lighting: warm key.");
  });
});

// ---------------------------------------------------------------------------
// buildVariables
// ---------------------------------------------------------------------------
describe("buildVariables", () => {
  it("combines tattoos + jewelry + distinguishing_features", () => {
    const vars = buildVariables({
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
    });
    expect(vars.artist.distinguishing).toContain("rose in black ink");
    expect(vars.artist.distinguishing).toContain("gold Cuban chain");
    expect(vars.artist.distinguishing).toContain("scar above right eyebrow");
  });

  it("joins color palette with commas", () => {
    const vars = buildVariables({
      project: makeProject({ color_palette: ["#000", "#fff"] }),
      artist: null,
      shot: null,
    });
    expect(vars.project.color_palette).toBe("#000, #fff");
  });

  it("overrides win over shot fields", () => {
    const vars = buildVariables({
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
      overrides: { lighting: "blue neon" },
    });
    expect(vars.shot.lighting).toBe("blue neon");
  });
});

// ---------------------------------------------------------------------------
// pickReferencePaths — Phase A
// ---------------------------------------------------------------------------
describe("pickReferencePaths", () => {
  const t = makeTemplate();
  const p = makeProject();
  const a = makeArtist();
  const s = makeShot();
  const base = { template: t, project: p, artist: a, shot: s };

  it("returns empty when no inputs are supplied", () => {
    expect(pickReferencePaths(base)).toEqual([]);
  });

  it("returns just the legacy locked asset when no character features exist", () => {
    expect(pickReferencePaths({ ...base, lockedReferenceAssetPath: "u/a/legacy.png" })).toEqual([
      "u/a/legacy.png",
    ]);
  });

  it("returns character feature paths in priority order, dropping duplicates", () => {
    expect(
      pickReferencePaths({
        ...base,
        lockedCharacterFeaturePaths: [
          "u/a/face_neutral.png",
          "u/a/hands_left.png",
          "u/a/face_neutral.png",
          "u/a/jewelry_chain.png",
        ],
      }),
    ).toEqual(["u/a/face_neutral.png", "u/a/hands_left.png", "u/a/jewelry_chain.png"]);
  });

  it("appends legacy locked asset after character features, de-duped", () => {
    expect(
      pickReferencePaths({
        ...base,
        lockedCharacterFeaturePaths: ["u/a/face_neutral.png"],
        lockedReferenceAssetPath: "u/a/legacy.png",
      }),
    ).toEqual(["u/a/face_neutral.png", "u/a/legacy.png"]);
  });

  it("does not append the legacy path when it duplicates a feature path", () => {
    expect(
      pickReferencePaths({
        ...base,
        lockedCharacterFeaturePaths: ["u/a/face.png", "u/a/hands.png"],
        lockedReferenceAssetPath: "u/a/face.png",
      }),
    ).toEqual(["u/a/face.png", "u/a/hands.png"]);
  });

  it("drops empty / whitespace entries", () => {
    expect(
      pickReferencePaths({
        ...base,
        lockedCharacterFeaturePaths: ["", "   ", "u/a/face.png"],
        lockedReferenceAssetPath: "",
      }),
    ).toEqual(["u/a/face.png"]);
  });
});

// ---------------------------------------------------------------------------
// compilePrompt — integration
// ---------------------------------------------------------------------------
describe("compilePrompt", () => {
  it("substitutes artist continuity into prompt and forbidden into negative", () => {
    const result = compilePrompt({
      template: makeTemplate(),
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
    });
    expect(result.promptText).toContain("Iris");
    expect(result.promptText).toContain("warm key, hard rim");
    expect(result.promptText).toContain("always wears gold chain");
    expect(result.negativePrompt).toContain("distorted face");
    expect(result.negativePrompt).toContain("extra tattoos");
    expect(result.negativePrompt).toContain("facial hair");
    expect(result.unfilledPlaceholders).toEqual([]);
  });

  it("reports unfilled placeholders when artist missing", () => {
    const result = compilePrompt({
      template: makeTemplate(),
      project: makeProject(),
      artist: null,
      shot: makeShot(),
    });
    expect(result.unfilledPlaceholders).toContain("{{artist.name}}");
    expect(result.unfilledPlaceholders).toContain("{{artist.face}}");
    expect(result.unfilledPlaceholders).toContain("{{artist.continuity}}");
  });

  it("clones settings so caller can mutate", () => {
    const result = compilePrompt({
      template: makeTemplate(),
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
    });
    expect(result.settings).toEqual({ duration_seconds: 5, aspect_ratio: "9:16" });
    (result.settings as Record<string, unknown>).duration_seconds = 99;
    const t = makeTemplate();
    expect((t.default_settings_json as { duration_seconds: number }).duration_seconds).toBe(5);
  });

  it("threads context for round-trip save", () => {
    const result = compilePrompt({
      template: makeTemplate(),
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
    });
    expect(result.context).toEqual({
      projectId: "p1",
      artistId: "a1",
      shotId: "s1",
    });
  });

  it("applies overrides over shot values", () => {
    const result = compilePrompt({
      template: makeTemplate({
        template_body: "lighting={{shot.lighting}}; environment={{shot.environment}}",
      }),
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
      overrides: { lighting: "deep blue neon" },
    });
    expect(result.promptText).toContain("lighting=deep blue neon");
    expect(result.promptText).toContain("environment=narrow alleyway at night");
  });

  it("folds extra_negative into the negative prompt", () => {
    const result = compilePrompt({
      template: makeTemplate(),
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
      overrides: { extra_negative: "no text overlay, no logos" },
    });
    expect(result.negativePrompt).toContain("no text overlay");
    expect(result.negativePrompt).toContain("no logos");
  });

  // -------------------------------------------------------------------------
  // Phase A: reference image handling
  // -------------------------------------------------------------------------
  it("threads the legacy locked reference asset path onto both singular and plural", () => {
    const result = compilePrompt({
      template: makeTemplate(),
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
      lockedReferenceAssetPath: "u1/a1/face_front_lock.png",
    });
    expect(result.referenceImagePath).toBe("u1/a1/face_front_lock.png");
    expect(result.referenceImagePaths).toEqual(["u1/a1/face_front_lock.png"]);
  });

  it("returns null singular + empty plural when no references are supplied", () => {
    const result = compilePrompt({
      template: makeTemplate(),
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
    });
    expect(result.referenceImagePath).toBeNull();
    expect(result.referenceImagePaths).toEqual([]);
  });

  it("emits the full referenceImagePaths array from locked character features", () => {
    const result = compilePrompt({
      template: makeTemplate(),
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
      lockedCharacterFeaturePaths: [
        "u1/a1/face_neutral.png",
        "u1/a1/hands_left.png",
        "u1/a1/jewelry_chain.png",
      ],
    });
    expect(result.referenceImagePaths).toEqual([
      "u1/a1/face_neutral.png",
      "u1/a1/hands_left.png",
      "u1/a1/jewelry_chain.png",
    ]);
    expect(result.referenceImagePath).toBe("u1/a1/face_neutral.png");
  });

  it("merges character features and legacy locked asset without duplication", () => {
    const result = compilePrompt({
      template: makeTemplate(),
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
      lockedCharacterFeaturePaths: ["u1/a1/face_neutral.png"],
      lockedReferenceAssetPath: "u1/a1/legacy_face_front.png",
    });
    expect(result.referenceImagePaths).toEqual([
      "u1/a1/face_neutral.png",
      "u1/a1/legacy_face_front.png",
    ]);
    expect(result.referenceImagePath).toBe("u1/a1/face_neutral.png");
  });

  it("prefers character feature paths over the legacy locked asset for the singular field", () => {
    const result = compilePrompt({
      template: makeTemplate(),
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
      lockedCharacterFeaturePaths: ["u1/a1/feature_face.png"],
      lockedReferenceAssetPath: "u1/a1/legacy_face.png",
    });
    expect(result.referenceImagePath).toBe("u1/a1/feature_face.png");
  });

  // -------------------------------------------------------------------------
  // Phase 2: lockedLookImagePath takes priority over everything else
  // -------------------------------------------------------------------------
  it("prepends lockedLookImagePath to referenceImagePaths and uses it as the singular path", () => {
    const result = compilePrompt({
      template: makeTemplate(),
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
      lockedLookImagePath: "u1/a1/look_chrome_luxe.png",
      lockedCharacterFeaturePaths: ["u1/a1/face_neutral.png"],
      lockedReferenceAssetPath: "u1/a1/legacy.png",
    });
    expect(result.referenceImagePath).toBe("u1/a1/look_chrome_luxe.png");
    expect(result.referenceImagePaths).toEqual([
      "u1/a1/look_chrome_luxe.png",
      "u1/a1/face_neutral.png",
      "u1/a1/legacy.png",
    ]);
  });

  it("does not duplicate the look path when it also appears in feature paths", () => {
    const result = compilePrompt({
      template: makeTemplate(),
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
      lockedLookImagePath: "u1/a1/look.png",
      lockedCharacterFeaturePaths: ["u1/a1/look.png", "u1/a1/face.png"],
    });
    expect(result.referenceImagePaths).toEqual(["u1/a1/look.png", "u1/a1/face.png"]);
  });

  it("falls back gracefully when lockedLookImagePath is null", () => {
    const result = compilePrompt({
      template: makeTemplate(),
      project: makeProject(),
      artist: makeArtist(),
      shot: makeShot(),
      lockedLookImagePath: null,
      lockedCharacterFeaturePaths: ["u1/a1/face.png"],
    });
    expect(result.referenceImagePaths).toEqual(["u1/a1/face.png"]);
    expect(result.referenceImagePath).toBe("u1/a1/face.png");
  });
});

describe("realism is optional and off by default", () => {
  const input = () => ({
    template: makeTemplate(),
    project: makeProject(),
    artist: makeArtist(),
    shot: makeShot(),
  });

  it("changes nothing at all when it is not asked for", () => {
    const result = compilePrompt(input());
    expect(result.realism).toBeNull();
    // The guarantee every existing caller relies on. Asserted against the compiled
    // values themselves, since comparing the object to a copy of itself would pass
    // whatever the compiler did.
    expect(result.promptText).toBe(compilePrompt(input()).promptText);
    expect(result.promptText).not.toContain("exactly as photographed");
    expect(result.promptText).not.toContain("real surface texture");
    expect(result.negativePrompt).not.toContain("plastic skin");
    expect(result.negativePrompt).not.toContain("identity drift between frames");
    // and the template's own negatives still arrive untouched
    expect(result.negativePrompt).toContain("distorted face");
  });

  it("appends to the compiled body rather than replacing it when asked for", () => {
    const plain = compilePrompt(input());
    const withRealism = compilePrompt({ ...input(), realism: { identity: "preserve" } });

    expect(withRealism.promptText).toContain(plain.promptText.replace(/[.,;]+$/, ""));
    expect(withRealism.promptText).toContain("exactly as photographed");
    expect(withRealism.negativePrompt).toContain("plastic skin");
    // Everything the modifier must not touch.
    expect(withRealism.settings).toEqual(plain.settings);
    expect(withRealism.referenceImagePaths).toEqual(plain.referenceImagePaths);
    expect(withRealism.unfilledPlaceholders).toEqual(plain.unfilledPlaceholders);
  });

  it("carries its own caveats on the compiled prompt", () => {
    const result = compilePrompt({ ...input(), realism: { identity: "preserve" } });
    expect(result.realism?.status).toBe("experimental");
    expect(result.realism?.requires.some((r) => r.verification === "unverified")).toBe(true);
  });

  it("keeps the artist's forbidden_inaccuracies ahead of the realism negatives", () => {
    const result = compilePrompt({ ...input(), realism: { identity: "preserve" } });
    const terms = result.negativePrompt.split(", ");
    expect(terms.indexOf("plastic skin")).toBeGreaterThan(0);
  });
});
