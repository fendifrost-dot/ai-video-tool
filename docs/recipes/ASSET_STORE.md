# Asset store extensions

Class C (storage, timelines, auth). Sign-off before merge. SQL runs in the Lovable SQL editor on `qoyxgnkvjukovkrvdaiq`. This change does not Publish and does not redeploy.

Migration: `supabase/migrations/20261113120000_asset_store_extensions.sql`.

## What was extended

`project_assets` keeps the file. New columns sit beside `metadata_json`: fps, sar, width, height, frame_count, duration_seconds, codec, sha256, size_bytes, source_take_asset_id, song_zero_offset_seconds, provenance, tags, origin, license_id.

Tags are `locked`, `superseded`, `review`, `approved`. A row tagged `locked` cannot be deleted. `public.project_assets` has a before-delete trigger. `avt_delete` on `project_assets` and `avt_delete_object` check the tag before they delete. A restrictive storage policy `locked_objects_no_delete` blocks an authenticated storage delete of that path. `avt_asset_delete_guard` only reports the status. There is no delete tool that skips the guard, and nothing here deletes a file on the T7.

`origin` of `element` or `stock` requires `license_id`. Generated, camera, and edit rows do not.

The migration does not set storage limits. Lovable's storage control must set each of these to **4294967296 bytes (4 GiB)**, which covers a 245 MB master and a 1.7 GB camera take:

| Setting | Limit |
|---|---|
| Bucket `project-exports` | 4294967296 |
| Bucket `project-clips` | 4294967296 |
| Bucket `project-references` | 4294967296 |
| Bucket `project-audio` | 4294967296 |
| Project-wide upload file size | 4294967296 |

The project-wide cap overrides the buckets. A lower cap still returns HTTP 413.

## Uploads

`avt_upload_asset` modes:

| mode | what it does | what it does not do |
|---|---|---|
| `signed_url` | short-lived PUT URL | upload the bytes |
| `tus` | tus 1.0.0 plan (the signed resumable endpoint, token in `x-signature`, 6 MB chunks) for up to 4 GB. Pass `expected_sha256` (required over 200 MB): it is stored with the object, so `finalize` compares it and the stored size without reading the object back | upload the bytes |
| `base64` | stores up to 50 MB | |
| `finalize` | reads the object back, or trusts metadata when `expected_sha256` matches | |
| `verify` | compares `local_sha256` to the stored hash | delete anything |

`verify` returns `{ match, clear_scratch, deleted: false }`. Delete local scratch only when `clear_scratch` is true, and only the local file. The server does not delete it.

## Catalog

A skill or an effect row does not run anything. `production_skill_versions.dependencies` says which binary versions a worker must have (`blender>=5.2`, `ffmpeg>=6`). A skill version cannot be edited; a change is a new draft, and its audit and approval start over. `avt_skill_publish` refuses unless that exact version has a passing `skill_validations` row, a passing `skill_method_audits` row by someone other than the author, and Fendi's approval (`skill_method_approvals`). `avt_effect_publish` still refuses unless a passing validation exists. Only then does publish move `is_current`. Versions already published before the audit gate stay published (`published_before_audit`). Projects pin a version with `avt_skill_pin`. Jobs pin `skill_version_id` on `edit_renders`. Per-shot creative settings named in `free_settings` are not part of the method check.

`effect_presets` holds `code_ref`, a JSON Schema (`type: object`) with defaults, a preview asset, and the skill version.

`skill_validations` records the worker label, OS, tool versions, input asset ids, pass/fail, and an optional QC asset.

Every write tool records `mcp_write_events` through `record_mcp_write`. The table is readable and not writable from `avt_insert`.

## Cut

`edit_sequences.locked` and `edit_clips.locked` refuse `avt_edit_render` unless `unlock: true`. That flag authorizes one render. It does not clear the lock. Clearing a lock is `avt_edit_lock` with `unlock: true`.

Each clip can carry `asset_version`, `song_zero_offset_seconds`, `timeline_in_frame`, `timeline_out_frame`, `layer_stack`, and `grade`. `time_remap_allowed: false` refuses a speed other than 1. Existing rows default the flag to true so a cut that already uses speed still saves.

Shot list, beat grid, and project rules are versioned assets. Saving inserts the `project_assets` row first, then uploads `vN.json`. A failed insert leaves no file. An existing `vN.json` is not overwritten: the same bytes are reused, and different bytes go to the next free version. The previous row is tagged `superseded` and `parent_asset_id` points at it. Nothing is deleted.

A shot list may also carry optional slot fields (`in_frame`, `out_frame`, `section`, `story`, `on_screen`, `camera`, `move`, `source`, `made_by`, `built_asset_id`) and a document `treatment_asset_id`. Older documents that pack those words into `rules` still parse. `avt_shot_list_apply` upserts one `shots` row per slot into a named variation. `video_variations` has `archived`, not a superseded state, so the previous variation is archived and its notes gain one sentence naming the successor. Its rows stay.

## Jobs, workers, cache

`avt_job_submit` queues an `edit_renders` row (`edit`, `vfx`, `qc`, `blender`, `beat_cut`). `dry_run` defaults to true and writes nothing. `cost_usd` stays 0. The worker is the existing edit-render process: one job at a time, a disk check first, and only the asset ids the job names. Blender is `AVT_BLENDER` (default `/workspace/tools/blender/current/blender`, the 5.2.4 executable). The worker fills `tool_versions.blender` from `blender --version`. Cycles on CPU, frames in chunks.

`avt_worker_register` stores a hash of the secret plus the tool manifest. `avt_worker_check` compares that manifest to the pinned skill's dependencies before a non-dry-run submit will accept the worker.

`avt_cache_report` records usage against a 20 GB default cap. It returns disposable keys the box may delete locally after 7 days or when over the cap. Locked, approved, camera, original, and unverified files are not in that list. The tool does not delete them. Scratch for a finished job is removed only after the uploaded sha256 matches.
