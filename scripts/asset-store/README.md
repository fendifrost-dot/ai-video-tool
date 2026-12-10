# Asset store formats

Versioned production documents live as `project_assets` rows in Supabase (`qoyxgnkvjukovkrvdaiq`). They are not a second edit list. The cut stays `edit_sequences`.

| Document | `metadata_json.format` | Tool |
|---|---|---|
| Shot list | `avt.shot_list` | `avt_shot_list_get`, `avt_shot_list_save`, `avt_shot_list_apply` |
| Beat grid | `avt.beat_grid` | `avt_beat_grid_get`, `avt_beat_grid_save` |
| Project rules | `avt.project_rules` | `avt_project_rules_get`, `avt_project_rules_save` |

`scripts/asset-store/beat_grid.py` builds a beat grid from a wav. The default detector is the standard library. librosa is used when it is installed. ffmpeg decodes anything that is not a wav. The script prints JSON. It does not upload and it does not delete. Store the JSON with `avt_beat_grid_save`.

Review previews in the rules file are 1080×1920, SAR 1:1. The face field is fixed: real pixels. The mouth and likeness fields take the first wording (`no_alteration`, `no_generated_likeness`) or the owner's scope of 10 Dec 2026 (`failed_lip_sync_tool_out`, `his_sources_judged_by_him`). `standing_rules` holds his rules in his own words; a save that leaves it out while rules are stored is refused ([`docs/rules/`](../../docs/rules/README.md)).

Camera originals stay on the T7. Nothing in this folder deletes a T7 path.

Migrations, applied in the Lovable SQL editor (not by this repo's tests): `supabase/migrations/20261207140000_mcp_tool_columns.sql` (the columns the tools write) and `supabase/migrations/20261113120000_asset_store_extensions.sql` (the rest of the asset store). Both are idempotent.
