// Test-only rows for testHarness.ts: one project with a performance shot, two shots he is not in, their scenes,
// plates, a dressed take, a silent clip, a guide clip, a picture, and another project's clip. All ids are made up.

export const P = "764a63d2-93cd-44f3-905f-292f14ab2f51";
export const OTHER_P = "11111111-1111-4111-8111-111111111111";
export const U = "3ca10935-8c3d-4479-9a0c-8bfe8050840c";
export const V = "358363e6-0000-4000-8000-000000000001";
export const ARTIST = "aaaaaaaa-0000-4000-8000-00000000000a";

export const SHOT_PERF = "928ff526-26d3-44cd-b9c9-299590524b9a";
export const SHOT_PLACE = "50505050-0000-4000-8000-000000000050";
export const SHOT_PLACE_NO_LIGHT = "51515151-0000-4000-8000-000000000051";
export const SHOT_PLACE_RACKS = "52525252-0000-4000-8000-000000000052";
export const RACKS_ANCHOR = "1a6e0000-0000-4000-8000-0000000000a1";
export const TERRACE_REF = "1a6e0000-0000-4000-8000-0000000000a2";
export const SHOT_PLACE_CAST = "53535353-0000-4000-8000-000000000053";
export const CAPTAIN_ANCHOR = "1a6e0000-0000-4000-8000-0000000000a3";
export const ARCHER_REF = "1a6e0000-0000-4000-8000-0000000000a4";

export const TAKE = "6eea726d-a243-478a-8f4e-09f5b5665b77";
export const SILENT = "5151e000-0000-4000-8000-0000000000f1";
export const GUIDE = "9a1de000-0000-4000-8000-000000000001";
export const GUIDE_BARE = "9a1de000-0000-4000-8000-000000000002";
export const GUIDE_LONG = "9a1de000-0000-4000-8000-000000000003";
export const GUIDE_REJECTED = "9a1de000-0000-4000-8000-000000000004";
export const GUIDE_NO_LENGTH = "9a1de000-0000-4000-8000-000000000005";
export const PICTURE = "1a6e0000-0000-4000-8000-000000000001";
export const NOT_MINE = "0bad0000-0000-4000-8000-000000000001";
export const SET = "5e700000-0000-4000-8000-000000000001";
export const GUIDE_SHA = "ab".repeat(32);

const at = (n: number) => `2026-12-0${n}T00:00:00.000Z`;

export function seed(): Record<string, Record<string, unknown>[]> {
  return {
    video_projects: [
      { id: P, aspect_ratio: "9:16", active_variation_id: V },
      { id: OTHER_P, aspect_ratio: "9:16", active_variation_id: null },
    ],
    shots: [
      {
        id: SHOT_PERF, project_id: P, variation_id: V, spec_key: "c042", shot_type: "performance",
        timestamp_start: 73.8, timestamp_end: 75.28, updated_at: at(1),
        spec_json: { events: [] },
        generated_json: { provenance: { treatment: "6826:kyok8p", createdAt: "2026-10-15T03:43:41.979Z" } },
      },
      {
        id: SHOT_PLACE, project_id: P, variation_id: V, spec_key: "c050", shot_type: "b_roll",
        timestamp_start: 80, timestamp_end: 86, updated_at: at(1),
        spec_json: {
          events: [],
          purpose: "The guards rush the terrace",
          cameraMotion: { description: "a slow crane down over the racks" },
          performanceDirection: "Guards run in and take the staffs off the racks",
          continuity: { lighting: "TERRACE_DAYLIGHT" },
        },
        generated_json: null,
      },
      {
        id: SHOT_PLACE_NO_LIGHT, project_id: P, variation_id: V, spec_key: "c051", shot_type: "b_roll",
        timestamp_start: 86, timestamp_end: 92, updated_at: at(1),
        spec_json: { events: [] },
        generated_json: null,
      },
      {
        // a terrace shot that points at the place and its props (the board's override names the racks first)
        id: SHOT_PLACE_RACKS, project_id: P, variation_id: V, spec_key: "c052", shot_type: "b_roll",
        timestamp_start: 92, timestamp_end: 98, updated_at: at(1),
        spec_json: { events: [], continuity: { location: "TERRACE", props: ["GONG"] } },
        override_json: { continuity: { props: ["WEAPON_RACKS", "GONG", "WEAPON_RACKS"] } },
        generated_json: null,
      },
      {
        // a terrace shot with recurring people: the board's override names the captain (and, by mistake, him and the
        // light); the spec's own characters list (the archer) is replaced by it, its props are kept
        id: SHOT_PLACE_CAST, project_id: P, variation_id: V, spec_key: "c053", shot_type: "b_roll",
        timestamp_start: 98, timestamp_end: 104, updated_at: at(1),
        spec_json: { events: [], continuity: { location: "TERRACE", props: ["WEAPON_RACKS"], characters: ["ARCHER"] } },
        override_json: { continuity: { characters: ["CAPTAIN", "FENDI", "TERRACE_DAYLIGHT", "CAPTAIN"] } },
        generated_json: null,
      },
    ],
    variation_scenes: [
      { id: "5ce00000-0000-4000-8000-000000000001", project_id: P, variation_id: V, name: "Chicago, the corner", start_seconds: 70, end_seconds: 80, outfit_key: null, updated_at: at(1) },
      { id: "5ce00000-0000-4000-8000-000000000002", project_id: P, variation_id: V, name: "The terrace", start_seconds: 80, end_seconds: 100, outfit_key: null, updated_at: at(1) },
    ],
    project_assets: [
      {
        id: "0fe81de8-543b-40f7-9414-13a54537dd12", project_id: P, user_id: U, asset_type: "generated_still", created_at: at(1),
        file_url: "u/p/worlds/plate_redline_orcas_mvb5otjm_2.png",
        metadata_json: { lane: "world_still", scene_title: "Chicago, the corner", shot_label: "plate_redline_orcas", bucket: "project-references" },
      },
      {
        id: "ca570000-0000-4000-8000-000000000001", project_id: P, user_id: U, asset_type: "generated_still", created_at: at(2),
        file_url: "u/p/worlds/scene_corner_people.png",
        metadata_json: { lane: "world_still", scene_title: "Chicago, the corner", bucket: "project-references" },
      },
      {
        id: "71a7e000-0000-4000-8000-000000000002", project_id: P, user_id: U, asset_type: "generated_still", created_at: at(1),
        file_url: "u/p/worlds/plate_terrace.png",
        metadata_json: { lane: "world_still", scene_title: "The terrace", shot_label: "plate_terrace", bucket: "project-references" },
      },
      {
        id: TAKE, project_id: P, user_id: U, shot_id: SHOT_PERF, asset_type: "generated_clip", approval_status: "pending", created_at: at(1),
        file_url: "u/p/c07c8dc6/generated_higgsfield_71ff19f4-094.mp4",
        metadata_json: { derived_from: { method: "dressed" }, duration_seconds: 4.003866, bucket: "project-clips" },
      },
      {
        id: SILENT, project_id: P, user_id: U, asset_type: "edited_clip", approval_status: "pending", created_at: at(1),
        file_url: "u/p/silent/c042_window.mp4",
        metadata_json: { duration_seconds: 4, mime_type: "video/mp4", shows: "the teal robe with the gold cuffs", bucket: "project-clips" },
      },
      {
        // a guide as a built-set job files its clips: the set and the plan revision on the record
        id: GUIDE, project_id: P, user_id: U, asset_type: "edited_clip", approval_status: "pending", created_at: at(3),
        file_url: "u/p/guides/c050_guide.mp4", sha256: GUIDE_SHA, duration_seconds: 6.0417,
        metadata_json: {
          bucket: "edit-renders", mime_type: "video/mp4", duration_seconds: 6.0417, sha256: GUIDE_SHA,
          set_id: SET, plan_revision: 7, edit_render_id: "e0000000-0000-4000-8000-000000000001", method_id: "shot-guide",
        },
      },
      {
        // a guide with nothing but its file and length on the record (a hand-made previs)
        id: GUIDE_BARE, project_id: P, user_id: U, asset_type: "reference_video", created_at: at(3),
        file_url: "u/p/guides/hand_previs.mov",
        metadata_json: { duration_seconds: 6 },
      },
      {
        id: GUIDE_LONG, project_id: P, user_id: U, asset_type: "edited_clip", created_at: at(3),
        file_url: "u/p/guides/long.mp4", metadata_json: { duration_seconds: 22.5 },
      },
      {
        id: GUIDE_REJECTED, project_id: P, user_id: U, asset_type: "edited_clip", approval_status: "rejected", created_at: at(3),
        file_url: "u/p/guides/rejected.mp4", metadata_json: { duration_seconds: 6 },
      },
      {
        id: GUIDE_NO_LENGTH, project_id: P, user_id: U, asset_type: "edited_clip", created_at: at(3),
        file_url: "u/p/guides/no_length.mp4", metadata_json: {},
      },
      {
        id: PICTURE, project_id: P, user_id: U, asset_type: "reference_image", created_at: at(3),
        file_url: "u/p/refs/guards.png", metadata_json: { mime_type: "image/png", bucket: "project-references" },
      },
      {
        id: RACKS_ANCHOR, project_id: P, user_id: U, asset_type: "generated_still", created_at: at(3),
        file_url: "u/p/stills/racks_anchor.jpg", metadata_json: { mime_type: "image/jpeg", bucket: "project-references" },
      },
      {
        id: TERRACE_REF, project_id: P, user_id: U, asset_type: "reference_image", created_at: at(3),
        file_url: "u/p/stills/terrace_wide.jpg", metadata_json: { mime_type: "image/jpeg" },
      },
      {
        id: CAPTAIN_ANCHOR, project_id: P, user_id: U, asset_type: "generated_still", created_at: at(3),
        file_url: "u/p/stills/captain_anchor.jpg", metadata_json: { mime_type: "image/jpeg", bucket: "project-references" },
      },
      {
        id: ARCHER_REF, project_id: P, user_id: U, asset_type: "generated_still", created_at: at(3),
        file_url: "u/p/stills/archer.jpg", metadata_json: { mime_type: "image/jpeg", bucket: "project-references" },
      },
      {
        // another project's clip: under the caller's row policy and the project filter it is never returned
        id: NOT_MINE, project_id: OTHER_P, user_id: "99999999-0000-4000-8000-000000000009", asset_type: "edited_clip", created_at: at(3),
        file_url: "x/q/guides/theirs.mp4", metadata_json: { duration_seconds: 6, mime_type: "video/mp4" },
      },
      {
        id: "57e00000-0000-4000-8000-000000000001", project_id: P, user_id: U, asset_type: "other", created_at: at(1),
        file_url: "u/p/stems/vocals.wav", metadata_json: { stem: "vocals", bucket: "project-audio", size_bytes: 1000 },
      },
    ],
    performance_syncs: [
      { id: "5c000000-0000-4000-8000-000000000001", project_id: P, performance_asset_id: TAKE, offset_seconds: 73.5268, drift_ppm: 0, status: "confirmed", updated_at: at(1) },
    ],
    shot_asset_assignments: [],
    continuity_entities: [
      { id: "ce000000-0000-4000-8000-000000000001", project_id: P, variation_id: V, kind: "character", key: "FENDI", name: "Fendi", cast_role: "primary_artist", identity_mode: "preserve", artist_id: ARTIST, approved_asset_id: PICTURE },
      { id: "ce000000-0000-4000-8000-000000000002", project_id: P, variation_id: V, kind: "lighting", key: "TERRACE_DAYLIGHT", description: "Bright hard morning sun on a mountain terrace", constraints: "no dusk, no snow falling, no frost, no lamps" },
      { id: "ce000000-0000-4000-8000-000000000003", project_id: P, variation_id: V, kind: "prop", key: "WEAPON_RACKS", name: "two wooden weapon racks", description: "Thin spears, crescent-blade halberds, glaives and one trident.", constraints: "Always full.", approved_asset_id: null, reference_asset_ids: [RACKS_ANCHOR] },
      { id: "ce000000-0000-4000-8000-000000000004", project_id: P, variation_id: null, kind: "location", key: "TERRACE", name: "the monastery terrace", description: "Pale flagstones, a carved balustrade, prayer flags", constraints: null, approved_asset_id: TERRACE_REF, reference_asset_ids: [] },
      { id: "ce000000-0000-4000-8000-000000000005", project_id: P, variation_id: V, kind: "prop", key: "GONG", name: "the gong", description: "A bronze gong", constraints: null, approved_asset_id: null, reference_asset_ids: [] },
      { id: "ce000000-0000-4000-8000-000000000006", project_id: P, variation_id: V, kind: "prop", key: "WEAPON_RACKS_OLD", name: "old racks", archived: true, reference_asset_ids: [RACKS_ANCHOR] },
      { id: "ce000000-0000-4000-8000-000000000007", project_id: P, variation_id: V, kind: "character", key: "CAPTAIN", name: "the guard captain", cast_role: "recurring", identity_mode: "recurring", description: "A tall lean man, dark brown skin, a shaved head, a grey robe with a red sash.", constraints: "Carries one long straight-blade spear", approved_asset_id: CAPTAIN_ANCHOR, reference_asset_ids: [] },
      { id: "ce000000-0000-4000-8000-000000000008", project_id: P, variation_id: V, kind: "character", key: "ARCHER", name: "the monk archer", cast_role: "fictional", identity_mode: "invent", description: "A short broad monk in saffron", constraints: null, approved_asset_id: null, reference_asset_ids: [ARCHER_REF] },
    ],
    character_features: [
      { id: "face0000-0000-4000-8000-000000000001", artist_id: ARTIST, feature_type: "face", label: "neutral", storage_path: "a/faces/neutral.jpg", is_primary: true },
      { id: "face0000-0000-4000-8000-000000000002", artist_id: ARTIST, feature_type: "face", label: "three_quarter_left", storage_path: "a/faces/three_quarter_left.jpg", is_primary: true },
      { id: "face0000-0000-4000-8000-000000000003", artist_id: ARTIST, feature_type: "face", label: "three_quarter_right", storage_path: "a/faces/three_quarter_right.jpg", is_primary: true },
    ],
    artists: [
      { id: ARTIST, identity_profile_json: { face: "a full beard, a shaved head", eyewear: "clear octagonal frames" }, continuity_rules: "the beard stays full\nthe frames stay clear" },
    ],
    song_analyses: [
      { id: "50a00000-0000-4000-8000-000000000001", project_id: P, analyzed_at: at(1), beat_map_json: [73.6, 74.1, 74.6, 75.1, 75.6, 76.1, 80.5, 81, 81.5, 82, 82.5, 83].map((t) => ({ t })) },
    ],
    lyric_lines: [
      { id: "11000000-0000-4000-8000-000000000001", project_id: P, start_seconds: 70.2, end_seconds: 72.9, text: "the first line of the verse" },
      { id: "11000000-0000-4000-8000-000000000002", project_id: P, start_seconds: 73.9, end_seconds: 75.2, text: "the second line, said twice" },
    ],
    provider_jobs: [],
  };
}

export const USER = { id: U };
