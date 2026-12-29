# AVT toolset: check here before building anything by hand

Fendi, 8 Dec 2026: "We have this amazing tool built and we barely scratch the surface on the toolset inside AVT and it
should be referenced constantly during the video creation process to enhance the overall production of the video".

The full catalog is [`AVT_TOOLS.md`](AVT_TOOLS.md): every MCP tool, edge function, app page, offline script and
Blender script, grouped by production stage, each with cost, dry run and source. It was read from the code on 8 Dec
2026 (labels: VERIFIED = read in the source; HYPOTHESIS = inferred).

## How to use it, at every stage of a video

1. **Before each stage**, open the stage's section in `AVT_TOOLS.md` and name in the chat the AVT tools you will use
   for it. A scratch script for something an AVT tool or a repo script already does is a miss
   (`docs/PROBLEM_INDEX.md` rule 2).
2. **Before a paid call**, the tool's dry run (where it has one) and the video's send ritual (for Meditate:
   `docs/videos/meditate/build/10_GENERATED_SHOTS_AND_SENDS.md`).
3. **Pick the model by the look** (`docs/_shared/HARD_RULES.md`): for realism Gemini stills and Seedance/Genjutsu
   motion; for fantasy, virtual reality or surreal looks Grok is the tool (Fendi, 8 Dec 2026: "I never said no Grok.
   That's not a rule."). Every model stays available. Still fixed: no generated lip-sync on him; his face stays his.
4. **After a stage**, file the result through the store tools (assets, shot list, edit sequence, locks) so the next
   agent finds it, and record a pass/fail with `avt_validation_record` when a skill or effect was proven.
5. A tool you find missing or broken goes to `docs/capability/GAPS.md`, not into a workaround.

## Stage checklist (the short form)

| Stage | Reach for first |
|---|---|
| Song | `avt_beat_grid_get/save`, `lyric-align-proxy`, `performance-sync`, `queue_take_sync` / `get_take_sync` (a 4K take, on the Studio), `avt_rpc lyric_lines_in_window` |
| Treatment, board, shot list | Treatment page, `avt_shot_list_get/save/apply`, Format Remake, `avt_project_rules_save`, `avt_shot_spec_get` before any generation |
| Stills and plates | Gemini (his plan in the browser on Meditate; `world-still-proxy` with the Gemini model named elsewhere), `asset-derivative` |
| Motion | `avt_montage` / `montage-shot` (Seedance), `avt_alter_*` (480p drafts), `dress-clip` (Genjutsu) |
| A shot generated from the 3D scene's guide clip (untested, no result approved) | He is not in it: `avt_call` `montage-shot` with `guide: { assetId }` and `continuous: { action }` (the guide is `@Video1`: camera path and blocking; the place still is the look; `dryRun` shows the prompt, every reference and the cost). He is in it: `avt_alter_plan` preset `new-location`, the guide clip as `video_url`, `performance: true` when he raps in it and `false` when his mouth is at rest. Run sheet: [`../recipes/GUIDE_TO_SEEDANCE.md`](../recipes/GUIDE_TO_SEEDANCE.md) |
| Him with depth near the front view (a front-view relief, not 3D) | Setup page "Front-view relief" / `queue_subject_3d_build`, `get_subject_3d` (once per performer per video, $0, on the Studio), then the shot's crane: "Front-view relief, optional" / `set_shot_crane` `subject3d_*`. His front take with depth. Not a full 3D model: there is nothing of his sides or back, so the camera cannot go around him. On Meditate B1 it held to about 12° of sideways travel and his robe smeared from about 17°. The names `subject_3d` and `subject3d_*` are historical. The full 3D build he asked for does not exist yet (`docs/capability/GAPS.md`, G8) |
| The set as real geometry | Setup page "Built set" / `set_plan_save`, `set_plan_get`, `queue_set_build` (a set modelled as real geometry from a stored plan; $0, on the Studio; check stills, an orbit clip and a void count per frame). The plan format: `workers/blender/README.md`, "A built set". A crane job does not read it yet |
| A shot's camera move and blocking as a guide clip | Setup page "Shot guides" / `shot_guide_save`, `shot_guide_get`, `queue_shot_guide` (a shot guide: one shot's keyed camera move and the people in place, rendered from a built set's plan; $0, on the Studio, Eevee, 24 fps, 720x1280 or 1080x1920; a silent clip, a song review copy, three stills and a report). It is a guide for a later generation in Seedance, not the final picture, and the send is not part of it. People are a plain stand-in figure, or his real take on an upright flat card shown unlit, the take and its matte named as two video assets of the project and never as a folder (one flat view, never 3D: the report lists frames seen from more than 20° off its front and frames where his face is under 96 px). A plate guide for a shot where he is masked in can leave out the set's own copy of what his take brings (his cushion): `set.leave_out`, names of top-level objects of the plan, for that guide's render only, off unless the guide gives it (built 12 Dec 2026, not run live). The format: `workers/blender/README.md`, "A shot guide". On the card the spec is pasted as JSON; the shot screen does not show a guide |
| His filmed take laid over a generated plate | Setup page "Shot guides", "Mask him in" on a guide's row / `queue_mask_in`, `mask_in_get` (a mask-in: his real take on a guide's one flat take card, laid over a plate through the guide's camera; $0, on the Studio; no model touches him and nothing of him is generated; his take is resampled once, by the card pass; the proof printed: the written pre-grain frames, read back from disk, 0 of 255 levels from the card pass's frames deep inside his matte, past the outline finish's reach; a clip, a song review copy, three stills, his head at the closest frame, that crop with the outline step's pixels marked, and a report). One flat view, never 3D: it reads only near the card's front. It does not relight or grade him to the plate. Run sheet: `docs/recipes/GUIDE_TO_SEEDANCE.md`, "Mask him in over the plate". Not run live yet |
| Camera moves | `avt_camera_move_list/match/prompt/plan` (137 moves), the Camera moves page; for his shots the move is built in the video's Blender set |
| Him in shots | `dress-clip` + put-back (`avt_job_submit putback`), `matte-video-proxy`, `queue_take_matte` / `get_take_matte` (a take's matte on the Studio, SAM 3 + MatAnyone2, $0, not judged yet), `queue_clip_retime` / `get_clip_retime` (a plate slowed down on the Studio, ffmpeg in-betweens, $0, not judged yet), the recipes in `docs/recipes/README.md` |
| Look, effects, grade | `avt_style_plan`, `avt_style_library_*`, `avt_effect_*`, `scripts/vfx/library.py`, `fire_sim` (a real fire or smoke sim, `docs/recipes/FIRE_SIM.md`), `scripts/edit/transitions.py`, `grade_to_bank.py`, `lens_look.py`, `scripts/cinetic/` (titles and pace; $0) |
| Edit, review, render | `avt_edit_save/render/lock`, Review page, Timeline page, `beat_to_cut.py`, `review_reel.py`, `make-scrub-proxy-proxy` |
| Filing, versions, locks | `avt_upload_asset`, `avt_file_asset`, `avt_asset_tag/supersede`, `avt_edit_lock` |
| Reuse | `avt_skill_*` (a proven chain is published only after a validation, an independent audit, and Fendi's approval, then pinned), `avt_validation_record`, `avt_worker_register/check` |

## Problems found while cataloguing (8 Dec 2026)

1. **Animate the plate was Kling-only in the code** (`src/lib/composite/plateMotion.ts:24-26`:
   `kling-2.5-turbo-pro-i2v`), while HARD_RULES lists the storyboard's Animate the plate as a Seedance route. VERIFIED. Fendi, 8 Dec: the button
   offers every model (Seedance, Wan 3, Kling, Gemini/Veo, Grok) and the user picks (being added).
2. **`avt_shot_list_apply`** (`supabase/functions/avt-mcp/contract.ts:1086`) was missing from this session's live tool
   list; avt-mcp is redeployed from main on 8 Dec.
3. **The style library tables** were applied on 8 Dec 2026 on Fendi's word ("Do the pending database change for the
   style library"): `style_learn_profiles`, `style_learn_effects`, owner-only RLS (VERIFIED by query).
4. **`lipsync-shot` exists** (Sync Lipsync 2.0): barred on Fendi.
5. **`treatment-writer-proxy` and `lyric-visualizer-proxy` were Grok-only.** Fendi, 8 Dec: they "should have all options
   available, not just Grok" (being added).
6. **Most of the Meditate Blender chain is not in this repo** (`carry_still.py` and the rap scripts live on the
   Studio/T7; `docs/videos/meditate/build/`). `terrace_set2.py` moved in on 9 Dec 2026 (`workers/blender/terrace_set2.py`,
   the crane job runs that copy; the Studio file is a fallback the job names). Encoding the rest as a pinned AVT skill
   with a validation would close it.

## Underused on Meditate (RECOMMENDATIONS; all $0 to plan)

1. **Camera-move library** for the fight and rush sends: ACT07 Fight coverage, ACT03 Crash zoom and whip, ACT01
   Bullet-time orbit (once, on the climax hit), ACT06 Hero low arc, SC09 Stand-off, CAM07 Crane up, CAM14 Handheld,
   CAM29 Low angle power shot, ANG21 Ultra-wide close-up, ANG12 Worm's-eye, ANG37 Symmetrical. `avt_camera_move_match`
   names the move behind a reference clip. His rap shots still get their move in the terrace set.
2. **Beat grid and first cut**: check `avt_beat_grid_get` for Meditate; `beat_to_cut.py` to an edit sequence so moves
   and cuts land on the beat.
3. **Shot list in the store**: the scene map with camera, move, source and built asset per slot.
4. **Style Learn** on a Hype Williams or fight reference: rhythm and grade planned on his clips (performance speed stays
   1, glitch withheld on his takes automatically).
5. **Effects**: `fog_between`, `smoke_ember_burst` (incense, mist); `flash_frame`, `whip_smear`, `zoom_punch`,
   `speed_ramp_indexes` (impacts in the fight); `contact_shadow`, `ambient_occlusion` (seating figures); `grain_match`.
   Publish the ones Fendi likes as `avt_effect_*` versions.
6. **Locks**: `avt_edit_lock` and `avt_asset_tag locked` on B6 and C1 and each scene as he locks it.
7. **Skills**: the terrace chain as a pinned `avt_skill_*` version with its Blender/ffmpeg dependencies, validated on the
   Studio worker.
8. **Project rules**: no lockstep crowds, medium-or-closer framing, white guards, racks full, recorded where QC reads.
   His standing rules in his own words (`standing_rules`: what is out, what is in use, his sentence, the day) are
   stored in the same document and shown on the Approved methods page; one page each in [`../rules/`](../rules/README.md).
9. **Format Remake**: a reference fight reel's hook/build/turn/ending as his shot list before the next paid shot.
