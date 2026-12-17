# HANDOFF: voiceovers and sound effects on the Timeline (2026-12-17)

For: whoever deploys this after Fendi says yes. Fendi wants voiceovers as the main use of ElevenLabs in AVT, with sound
effects alongside (PR #688). This change lets a saved one be placed in a cut, heard in the preview, mixed into the render
and carried into the Premiere XML. Recipe: [`../recipes/IN_APP_EDITOR.md`](../recipes/IN_APP_EDITOR.md), "Voiceovers and
sound effects in a cut".

## 0. Start state

| | |
|---|---|
| Repo, branch | `fendifrost-dot/ai-video-tool`, branch `timeline-sound-clips`, from `main` at `02522977` (#688 merged) |
| Open PRs | The PR for this branch. Nothing is merged or deployed. |
| Backend | Lovable-managed only. Project ref is `database.project_ref` in `.deployment/manifest.yml`. Pre-flight: `docs/AGENT_BOOTSTRAP.md` |
| Money | $0. No provider is called by anything here. |

## 1. Done

| What | Id / hash | State |
|---|---|---|
| Tracks A3/A4, levels, mix, preview, panel, XML, locks, worker guard | the PR's commit | CODED |
| Song-only cut unchanged (render argv, XML, rows, read-back) | `src/lib/editor/soundClips.test.ts`, hashes from `02522977` | VERIFIED locally (vitest) |
| Real render with a placed voiceover measured | `scripts/edit-render/measure-sound-mix.test.ts` | VERIFIED locally, ffmpeg 9.1, test tones |

## 2. Not done (each needs Fendi's yes)

| What | Exact step |
|---|---|
| SQL | Lovable SQL editor: run `supabase/migrations/20261217220000_edit_clip_sounds.sql`. FIRST. |
| Edge functions | Lovable → Edge Functions → redeploy `edit-render`, `edit-render-worker-api`, `avt-mcp`. Name each one done. |
| Render worker | On the machine running `workers/edit-render/worker.mjs` (Docker image or the Studio): pull `main`, restart. Until then a cut with sounds fails with "the render worker is older than that"; song-only cuts render as before. |
| Frontend | Lovable Publish. LAST: an old edge function reads an A3/A4 row as a picture clip. |
| Premiere | Import one exported XML with a ducked voiceover; check the song dips at the voice, and a stereo effect. Not done here (no Premiere). |
| On the live app | Place one saved voiceover in a test cut, play it, export a preview, listen. Not done here (no signed-in browser). |

## 3. Expected values

| Check | Expected | Where |
|---|---|---|
| Columns after the SQL | `gain_db` and `song_duck_db`, double precision, not null, default 0 | `select column_name, data_type, is_nullable, column_default from information_schema.columns where table_name = 'edit_clips' and column_name in ('gain_db','song_duck_db');` → 2 rows |
| Track check after the SQL | `CHECK ((track = ANY (ARRAY['V1'::text, 'A1'::text, 'A2'::text, 'A3'::text, 'A4'::text])))` | `select pg_get_constraintdef(oid) from pg_constraint where conname = 'edit_clips_track_check';` → 1 row |
| Rows changed by the SQL | 0 rows rewritten; every existing clip reads `gain_db = 0`, `song_duck_db = 0` | `select count(*) from edit_clips where gain_db <> 0 or song_duck_db <> 0;` → 0 |
| Test render, voice | starts at 4.000 s; 0.2379 (expected 0.2381) on both sides; song 12.00 dB down under it; 0 samples of song lag | `node --experimental-strip-types scripts/edit-render/measure-sound-mix.mjs` |

## 4. A cheap command that tells the outcomes apart

```bash
# Is the new edit-render live? A dry run of a locked cut (no unlock), as the signed-in owner, through avt_call or the app:
#   409 {"error":"cut_locked"}  → new edit-render is deployed
#   200 with a plan             → old edit-render is still live
```

The SQL ran if the track-check query in §3 shows `'A3'`. If it shows only V1, A1, A2, the SQL has not run.

## 5. Do not

- Do not edit the migration to make it run. If it errors, the live table differs from the repo: that is the finding,
  report it.
- Do not Publish before the SQL and the three redeploys.
- Do not mark the Premiere import or the in-app playback as checked: neither was run.

## 6. Report back

Which functions were redeployed and when; the two §3 SQL results pasted whole; whether the worker was restarted; the
first real export with a placed sound (render id) and what was heard.
