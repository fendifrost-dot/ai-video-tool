# Proposal: verified methods inside AVT

Investigation only. No product code, no migration, no deploy, no paid call. Written 8 Dec 2026 from `main` at `a7a450cd`.

Labels follow `docs/_shared/HARD_RULES.md`: **VERIFIED** means the file was read and the path is cited. **OBSERVED** means seen in a file, not re-run. **RECOMMENDATION** is this proposal. Nothing in this file is a new method, and nothing here promotes a method to verified.

The seed this design waits on is not on `main`. A separate branch, `cursor/verified-methods-registry-668d` at `551d515` ("docs: record Fendi's Scenario Swap and Ursa Hause approvals"), adds `docs/_shared/VERIFIED_METHODS.md`. GitHub code search for `VERIFIED_METHODS` on the default branch returned nothing on 8 Dec 2026. Open pull requests at that time did not include it (21 open; none titled as that registry). Treat that file as the likely seed. If it changes before it merges, phase 1 re-reads it. This proposal does not copy its method bodies into a second list.

## 0. Backend-to-frontend reachability audit

**How this was checked.** Every project route is in `src/routeTree.gen.ts` and `src/routes/`. The project sidebar split is `src/components/ProjectSidebar.tsx` (`primaryItems` lines 52–60, `advancedItems` lines 66–85). Engineering mode defaults to `creative`, which hides Advanced (`src/lib/ux/engineeringMode.ts` lines 17–20 and 43–60). Each edge function under `supabase/functions/*/index.ts` was searched for by name under `src/`. A name that appears only in a query module was then traced to the page that mounts it. "In the UI" means a signed-in user can reach the control from the code on `main`. This pass did not sign in to `aivideotool.lovable.app`. `docs/FORMAT_REMAKE.md` says that screen is on the live site only after a Lovable Publish. Code on `main` and the published app can differ until that Publish.

**How a person walks the site today.** The app shell (`src/components/AppShell.tsx`) shows Projects, Artists, Virtual Samples, and More (Library, Account, Settings, and the product catalog when that flag is on). Inside a project the always-visible steps are Setup, Treatment, Format Remake, Shots, Timeline, Review, Export. Thirteen more destinations sit under **Show Advanced**. The shot itself is Shots → a shot → `src/components/storyboard/FocusView.tsx`, which is where the paid buttons live.

### 0.1 What is overwhelming

Ranked by how often a person or an agent has to choose a tool name before the picture exists.

| Rank | Surface | Why it overwhelms | Where |
|---|---|---|---|
| 1 | The shot screen | One shot offers Regenerate scene, Generate image, Generate clip, Montage, Dress this shot, Composite over plate, a six-model dropdown, and Animate the plate. Media on that shot adds Swap in a box, footage analysis, lyric sync, beat check, take check, and acceptance. None of these is labeled with the shot type it is proven for. | `src/components/storyboard/FocusView.tsx` lines 208–265 and 372–391. Route `/projects/$id/storyboard`. |
| 2 | Advanced | Thirteen specialist studios, hidden until Show Advanced, with names an artist does not use (Hero Frame, Prompt Lab, Cover Flight, Runs, Alter, Camera moves). The verified finish steps are not in this list either. They are mostly not in the app. | `src/components/ProjectSidebar.tsx` lines 66–85. |
| 3 | Two different things called montage | The button labeled Montage does not call the `montage-shot` edge function. See row "Storyboard Montage button" below. | `useStoryboardController.tsx` `montageShot`; `supabase/functions/montage-shot/index.ts`. |
| 4 | Format Remake's Scenario checkboxes | They look like a generation choice. Confirming them sends nothing. | `src/pages/FormatRemakePage.tsx`; `docs/FORMAT_REMAKE.md`. |
| 5 | Alter's three modes | Swap, Motion transfer, Restyle, 36 presets, a plan that does not send. The verified Scenario Swap is not this button. | `src/pages/AlterPage.tsx` lines 16–32 and 74–76. Behind Advanced. |
| 6 | Hero Frame Studio | SAM-3, Grok outfit, wardrobe video lane, Grok video edit, and Architecture C repair on one page. | `src/pages/HeroFrameStudioPage.tsx`. Behind Advanced. |
| 7 | App shell vs project | Virtual Samples, Design Studio, Products, and Collections sit beside the film. They are a garment line, not a shot. | `src/components/AppShell.tsx`. |

The model dropdown on the shot is only for **Animate the plate** (`PLATE_MODELS` in `src/lib/composite/plateMotion.ts`: Seedance 2.5, Wan 3.0, Kling 4.0, Kling 2.5, plus Veo and Grok further in that array). Generate clip on a performance take is hard-routed to `seedance_ref` (`src/lib/storyboard/restage.ts`). Dress this shot is hard-routed to Genjutsu (`src/lib/storyboard/dress.ts`). That matches "the button offers every model" for the plate only. It does not match it for the other buttons on the same card. His 8 Dec rule is that the model is chosen with him while the video is mapped, not hard-coded (`docs/_shared/HARD_RULES.md`). A guided flow should show the tool the verified method names, and send him back to the map when this video's look is different. It should not add a second model menu.

### 0.2 Reachability table

Status words: **IN UI** (in the primary project steps or the app shell), **ADVANCED** (in the project sidebar only after Show Advanced), **DEEP LINK** (route or button exists, not in the sidebar), **PARTIAL** (a screen exists and does not perform the action, or a caller exists and no screen mounts it), **NOT IN UI**, **WORKER** (a door for a machine, not a page), **BARRED** (must stay off his shots).

Recommended fix, for later, not this PR: **guide** (show it inside the plain-language shot flow), **advanced** (keep it behind Advanced), **retire** (leave the code, stop offering it as a way to make a shot), **leave** (correctly not a page).

#### Project screens

| Capability | Backend location | UI status | UI location or gap | Verified-method relevance | Recommended fix |
|---|---|---|---|---|---|
| Setup: song, lyrics, takes, beat, lyric timing | `src/pages/SetupPage.tsx`; `lyric-align-proxy`; `performance-sync`; in-browser `src/lib/songAnalysis/analyzer.ts` | IN UI | Project sidebar step 1, `/projects/$id/setup` | Feeds Format Remake and the shot clock. Not itself a picture method. | leave |
| Treatment writer | `treatment-writer-proxy`; `src/pages/TreatmentPage.tsx` | IN UI | Sidebar step 2 | Writes words. Not a verified picture method. The 19 Nov live runs were not judged (`docs/handoffs/HANDOFF_AVT_BUILT_IN_METHODS_STATUS_2026-11-19.md`). | advanced for the AI writer; keep hand-written treatment in the primary step |
| Format Remake | `src/lib/formatRemake/`; no edge function (PR #577, merged) | PARTIAL | Sidebar step 3, `/projects/$id/format-remake`. Builds a shot list in the browser and copies an `avt_shot_list_apply` payload. Does not call the tool. Scenario image/clip/sound toggles change an estimate only (`docs/FORMAT_REMAKE.md`). | The structure of a reel. The verified picture methods are not chosen here. | guide: "his own footage" stays the default. Do not add a send button for Scenario in this phase. Filing the shot list is a decision (it archives the previous variation). |
| Shots / storyboard | `src/pages/StoryboardPage.tsx`; `FocusView.tsx` | IN UI | Sidebar step 4. This is the production desk. | Where every paid button is, with no shot-type question in front. | guide sits in front of this grid |
| Generate image | `world-still-proxy` via `src/lib/storyboard/generate.ts` | IN UI | Focus view, "Generate image" / "Generate the place" | Photoreal stills: Gemini named on that proxy; Meditate stills are his Gemini plan in the browser (`docs/avt-toolset/AVT_TOOLS.md` section C). | guide, with the model the map already chose |
| Generate clip (performance take) | `restageBox` → `submitShot` → `proxy-provider-call` → Higgsfield `seedance_ref` (`src/lib/storyboard/restage.ts`) | IN UI | "Generate clip" / "Restage the take" | Restage of a sung line is not an approved production method (`docs/recipes/DRESS_AND_INSERT_WORKFLOW.md`, and the unmerged registry's Needs confirmation). | retire from the default path. Keep behind Advanced until he says otherwise. |
| Generate clip (no take) | `generateBoxClip` in `src/lib/storyboard/generate.ts` | IN UI | Same button when the shot is not a restage | B-roll of a place. The verified route for "the place and its people, without him" is the montage workflow's step 7, `montage-shot` (`docs/recipes/README.md`). This button is not that function. | guide should call the verified route, not this button, once a send exists |
| Storyboard Montage button | Same `restageBox` path, with a montage prompt variant (`useStoryboardController.tsx` around the `montageShot` callback). The string `montage-shot` does not appear under `src/`. | IN UI | "Montage" on a performance shot that has a take. The confirm text asks for his mouth in sync with the take. | Not recipe F. Recipe F is silent real footage, mouth at rest (`docs/recipes/BROLL_WITH_HIM_STILL_MOUTH.md`) and is the `montage-shot` edge function. | retire this label from the default path. The guide's "b-roll with him" card points at recipe F, which is not this button. |
| Dress this shot | `dress-clip` (Genjutsu) via `src/lib/storyboard/dress.ts` | PARTIAL | Focus view. Files the whole-frame redraw. | The paid half of the face-preserving clothing swap. The final picture is the put-back, which this button does not run (`docs/recipes/README.md` "Known gap"; `docs/recipes/FACE_PRESERVING_CLOTHING_SWAP.md`). | guide: show Dress as step 1 of 2, and say step 2 is not in the browser yet. Do not let a whole-frame Dress be filed as the performance picture. |
| Composite over plate | `src/lib/composite/plan.ts`; `matte-video-proxy` | IN UI | Focus view | Used after a dressed take. The verified "him over a generated him" path is `scripts/edit/replace_him_in_clip.py` (`docs/recipes/README.md`). The in-app composite is a related, not identical, step. | guide, labeled as the in-app matte, with the offline script named when that is the verified finish |
| Animate the plate | `proxy-provider-call` via `src/lib/composite/plateMotion.ts` | IN UI | Focus view, six models, user picks | A still made into video is step 3 of `docs/PERFORMANCE_SHOT_ORDER.md`. Model stays the map's choice. | guide |
| Swap in a box | `/projects/$id/swap` → `src/pages/RegionSwapPage.tsx`. Not in the sidebar. Opened from "Swap in a box…" on a performance clip. `putRegionBack` pastes the swapped crop into the box (`src/lib/regionSwap/submit.ts`). | DEEP LINK | About $3.41 on the button. "Put it back" is this paste, not `body_only_swap.py`. | The unmerged registry's Don't for the clothing swap includes region swap when the box includes his face. | advanced. Do not present it as the verified wardrobe method. |
| Timeline (CapCut-style cut) | `edit-render`; `src/pages/EditorPage.tsx` | IN UI | Sidebar "Timeline", `/projects/$id/editor` | Edit, not a generation method. | leave |
| Music Video Editor | `src/routes/projects.$id.timeline.tsx` | ADVANCED | A second timeline. | Easy to confuse with Timeline. | advanced, or retire the duplicate label after he picks one editor |
| Review | `src/pages/StoryboardReviewPage.tsx` | IN UI | Sidebar | Plays the board. "Ask Astra" calls `astra-visual-review-proxy` (paid, OpenAI). | leave the player. Put Astra behind an explicit confirm, which it already has. |
| Export | `src/pages/ExportPage.tsx` | IN UI | Sidebar | Delivery. | leave |
| Voice Director | `grok-voice-director-proxy`; `src/components/voiceDirector/VoiceDirector.tsx` mounted from `src/routes/projects.$id.tsx` | IN UI | On the project layout, so it is present beside the steps | Read-only director. Not a picture method. xAI. | advanced |
| Assets library | `src/pages/AssetLibraryPage.tsx` reads `project_assets` and filters by type and approval status | ADVANCED | `/projects/$id/assets`. Upload via `upload-asset`. | Does not show tags, origin, license, sha256, or skill pins from the asset-store migration. | guide uses assets as the proof clip on a method card. The column browser stays advanced. |
| Produce Video | `src/pages/VideoComposerPage.tsx` | ADVANCED | `/projects/$id/video` | A composer, not a verified recipe. | advanced |
| Shot list (the table, not the board) | `src/pages/ShotListPage.tsx`, `ShotDetailPage.tsx` | ADVANCED | `/projects/$id/shots` | `avt_shot_list_apply` writes this table from MCP. The page does not run that tool. | guide files through the tool only after he asks. The table stays advanced. |
| Cover Flight | `src/pages/CoverFlightPage.tsx` | ADVANCED | `/projects/$id/cover-flight` | Cover camera paths. Not a performance method. | advanced |
| Hero Frame Studio | `sam3-segment-proxy`, `jacket-inpaint-proxy`, `faceswap-proxy`, `grok-image-garment-proxy`, `wardrobe-video-*-proxy`, `temporal-propagate-proxy`, `grok-video-edit-proxy`, `architecture-c-still-repair-proxy` | ADVANCED | `/projects/$id/hero-frame`. Subtitle still says "Phase 1 — SAM-3 → Grok full-outfit". Runners mounted at the bottom of `HeroFrameStudioPage.tsx`. | The July keyframe lane. On his real takes the verified finals are the Genjutsu put-back and, on the unmerged registry, Scenario Alter Swap. Grok garment lanes are not the realism route (`docs/_shared/HARD_RULES.md`). | advanced. Do not put this studio on a verified card. |
| Prompt Lab | `src/routes/projects.$id.prompt.tsx` | ADVANCED | `/projects/$id/prompt` | Prompt engineering. | advanced |
| Continuity | `src/pages` continuity route | ADVANCED | `/projects/$id/continuity` | Locks. Useful, not a shot recipe. | advanced |
| Clip scorecards | `/projects/$id/scorecards` | ADVANCED | Review board | QA notes. The pass/fail scripts (`face_check.py`, `mouth_scan.py`) are not this page. | guide shows the check names. The scorecard page stays advanced. |
| Style Learn | `src/pages/StyleLearnPage.tsx`. Paste JSON from `scripts/style/extract_style.py`. "This page does not render." It does not call `avt_style_plan`. | PARTIAL | ADVANCED, `/projects/$id/style` | $0 planning. The MCP style tools are a second copy of the same idea. | advanced until one of the two is the writer |
| Camera moves | `src/lib/cameraMoves.ts`; `src/pages/CameraMovesPage.tsx`. 137 moves. "This page does not call fal." | PARTIAL | ADVANCED, `/projects/$id/camera-moves` | The unmerged registry's verified camera row is the crane and lens inside the Meditate set, built in Blender, not a pill. "Camera-move library as a generation" is under Needs confirmation. | advanced. The guide's camera card describes the Blender set and does not offer a fal send. |
| Alter | `src/lib/alter`; `src/pages/AlterPage.tsx` | PARTIAL | ADVANCED. Prepares a 480p plan and does not send. | The verified action-on-a-rap redraw is `avt_alter_plan` then a paid `avt_call` (`docs/recipes/ALTER_ACTION_ON_A_RAPPING_TAKE.md`). The page stops before the send. Scenario Swap is a different approval and is not this form. | guide shows the checklist and the Don'ts. The send stays a later decision. |
| Runs | `src/pages/BatchRunsPage.tsx` compiles a shot list to `submitShot` | ADVANCED | `/projects/$id/runs` | Batch send. Easy to spend a board in one action. | advanced. Not on the guided path. |
| Style LoRA training | `train-style-lora-proxy` from `StyleReferencesTab` | IN UI | Artist page, not the project (`src/pages/ArtistDetail.tsx`) | Not a verified shot method. Fal. | advanced |
| Looks / VTON / face swap on a still | `compose-look-proxy`, `wardrobe-vton-proxy`, `faceswap-proxy` | IN UI | Virtual Samples and look detail (`src/pages/LookDetailPage.tsx`); "Apply my face" on an asset card | A redraw of him is judged by the result. Not the performance-take method. | advanced relative to a shot. Leave the garment line where it is. |
| Library: locations and props | tables via `src/lib/queries/locations.ts`, `props.ts` | IN UI | More → Library | Reference, not a method. | leave |
| Settings / machine credentials | `batch-token-proxy` | IN UI | `/settings` | Credentials for batch runs. | leave |
| Design Studio, Products, Collections | product catalog tables | IN UI | App shell, behind `isProductCatalogEnabled()` | A clothing line. Not a shot. | leave |

#### Edge functions with no page

| Capability | Backend location | UI status | UI location or gap | Verified-method relevance | Recommended fix |
|---|---|---|---|---|---|
| Recipe F / b-roll with him, mouth at rest | `supabase/functions/montage-shot/index.ts`. Agents call it as `avt_montage` (`supabase/functions/avt-mcp/contract.ts`). | NOT IN UI | No `src/` reference to the name `montage-shot`. | VERIFIED route in `docs/recipes/README.md` and `BROLL_WITH_HIM_STILL_MOUTH.md`. About $2.219 per 4 s. | guide names it. A send button is a later, quoted step, not phase 1. |
| Face-preserving put-back | `avt_job_submit` `job_kind: "putback"` (`supabase/functions/avt-mcp/jobContract.ts`); worker `workers/edit-render`; script `scripts/edit/body_only_swap.py`. SQL `queue_putback_job` exists (`src/integrations/supabase/types.ts`). | NOT IN UI | No `putback` string under `src/` except the generated types and the unrelated region-swap paste. The 19 Nov handoff: the c033 job was queued and the script had not produced a picture. | This is the final picture of the clothing swap (c033 `5482b35b`, 18 Oct). | guide says "this step runs on the Mac worker". A status line on the shot is phase 3, not a new generator. |
| Server crop of an image | `asset-derivative` | NOT IN UI | No `src/` reference. | Utility. | leave until a guide step needs a crop |
| Worker door | `edit-render-worker-api` | WORKER | Claim/progress/finish for the Mac. | Put-back and edit renders. | leave |
| Grok b-roll function | `grok-broll-proxy` | NOT IN UI | No `src/` reference. Grok on Animate the plate goes through `proxy-provider-call`, not this function. | Fantasy / VR / surreal is the Grok lane (`HARD_RULES.md`, 8 Dec). This function is a second door. | advanced only if a guide card needs it; otherwise leave |
| Grok resolution test | `grok-resolution-test` | NOT IN UI | Blocked to agents (`docs/avt-toolset/AVT_TOOLS.md` guards). | Not a method. | leave |
| Lip-sync | `lipsync-shot` (Sync Lipsync 2.0) | BARRED | No `src/` reference. | Not a method. `docs/recipes/README.md`: never generated lip-sync on him. The unmerged registry has a rejected row. | retire from any picker. Do not delete the function in this proposal. |
| Runway Aleph video edit | `runway-video-edit-proxy` | NOT IN UI | No `src/` reference. Runway can still be reached inside `proxy-provider-call` from batch routes. | Not a verified performance method. | advanced |
| Beeble SwitchX background | `switchx-background-proxy` | NOT IN UI | No `src/` reference. | Problem index: paid light-match attempts. Not the approved light path (the approved tools are named in the 19 Nov handoff: `place_him_over_plate.py --gain --contrast`, `cover_regrade_figure.py`). | leave. Do not offer it on a card. |
| LoRA training callback | `train-style-lora-callback` | WORKER | Callback. The start is the artist page. | Not a shot method. | leave |
| Provider plumbing | `provider-jobs-tick`, `ingest-provider-job`, `fal-queue-poll-proxy`, `upload-asset` | IN UI as plumbing | Called while a job runs or a file uploads. No screen of their own. | Every paid button depends on them. | leave |

#### MCP tools and tables with no screen

These are real, on `main`, in `supabase/functions/avt-mcp/contract.ts` and `jobContract.ts`. The site does not call them. Agents do.

| Capability | Backend location | UI status | Gap | Verified-method relevance | Recommended fix |
|---|---|---|---|---|---|
| Shot list get / save / apply | `avt_shot_list_*`. Columns and versioned JSON described in `docs/recipes/ASSET_STORE.md`. | PARTIAL | Format Remake copies the apply payload and does not run it (PR #577, on purpose: apply archives the previous variation). | How a format becomes shots on the board. | guide explains the copy. A button is his decision. |
| Beat grid get / save | `avt_beat_grid_*` | NOT IN UI | Setup writes `song_analyses` in the browser. The MCP document is a second store. `scripts/asset-store/beat_grid.py` is the offline twin. | Timing for Format Remake and cuts. | one store, later. Do not add a third. |
| Project rules | `avt_project_rules_*` | NOT IN UI | QC is supposed to read them (`docs/avt-toolset/README.md`). | The Don'ts of a video. A method card should show them. | guide reads the same JSON the tool would return, after phase 2 |
| Style profile, plan, library | `avt_style_*`. Tables `style_learn_profiles`, `style_learn_effects` (applied 8 Dec, per `docs/avt-toolset/README.md`). | PARTIAL | Style Learn page plans locally and does not call these tools. | $0 grade and rhythm. Not a likeness method. | advanced. Pick one writer before building UI for both. |
| Skills, effects, validations, pins | Tables in `supabase/migrations/20261113120000_asset_store_extensions.sql`: `production_skills`, `production_skill_versions`, `project_skill_pins`, `effect_presets`, `skill_validations`. Tools `avt_skill_*`, `avt_effect_*`, `avt_validation_*`. | NOT IN UI | No page imports those tables. A skill row does not run anything (`docs/recipes/ASSET_STORE.md`). | This is the closest existing shape to a method record, and it is empty of the verified shot recipes. Do not overload it. A verified method is not an effect preset. | leave the catalog. The new record is separate (section 3). |
| Asset tags, origin, license | `project_assets.tags`, `origin`, `license_id`; `asset_licenses`. Repeated for the live database in `supabase/migrations/20261207140000_mcp_tool_columns.sql` because those columns were missing on 7 Dec. | NOT IN UI | Assets page filters `approval_status`, not `tags`. | Proof and lock of a filed clip. | guide can show a locked tag later. Not phase 1. |
| Edit lock and clip time-remap columns | `edit_sequences.locked`, `edit_clips` lock / grade / layer stack. Tools `avt_edit_save`, `avt_edit_lock`, `avt_edit_render`. | PARTIAL | The Timeline page calls `edit-render`. It does not speak the MCP lock tools. | A locked cut. | leave |
| Jobs and workers | `avt_job_*`, `avt_worker_*`, `avt_cache_report` | NOT IN UI | The Mac worker is registered out of band (19 Nov handoff). | Put-back, blender, beat_cut, qc, vfx. | a status line later. Not a new studio. |
| Camera-move MCP | `avt_camera_move_list/get/prompt/match/plan` in `_shared/cameraMoves/toolDefs.ts` | PARTIAL | The page browses the same catalog and does not submit the plan. | 137 moves. No approved shot was made from a pill (unmerged registry, Needs confirmation). | advanced |
| Alter MCP | `avt_alter_presets/prompt/plan/check` | PARTIAL | The page plans. The paid send is `avt_call`, which the page does not make. | The one passed action redraw (26–27 Nov, 4 s, 480p). | guide checklist. Send is later. |
| Generic data and call tools | `avt_select/insert/update/delete/rpc/call/functions` | NOT IN UI | Agent-only. `avt_call` is how agents spend money. | The guide must not become a second `avt_call` with the Don'ts stripped off. | leave |

#### Offline work the verified recipes actually finish with

| Capability | Backend location | UI status | Gap | Verified-method relevance | Recommended fix |
|---|---|---|---|---|---|
| Put-back script | `scripts/edit/body_only_swap.py` | NOT IN UI | Known gap in `docs/recipes/README.md`. | The clothing-swap final. Proof line `max \|out-original\| on face/hair/skin: 0`. | guide names the script. Do not pretend the browser runs it. |
| Checks | `scripts/edit/face_check.py`, `mouth_scan.py`, `ring_flicker.py`, `hat_geometry.py`, `matte_stability.py` | NOT IN UI | Storyboard panels (footage analysis, beat check, take check, acceptance) are different checks. | Required before a post (`docs/recipes/README.md`). | guide lists them as steps with no Run button |
| Him in a built plate | `docs/recipes/HIS_TAKE_IN_A_BUILT_PLATE.md`. Scripts on the Mac Studio, not in this repo. Meditate chain `docs/videos/meditate/build/`. | NOT IN UI | Blender files in `scripts/edit/blender/` cover showroom, Hyenas, and the storm set. The terrace set is named as not in the repo (`docs/avt-toolset/AVT_TOOLS.md` section K). | VERIFIED on one shot: Meditate shot 1, 3 Dec 2026, "from my eye this is ready." | guide. Do not rebuild the set as a web form. |
| Recut from raw renders | `docs/recipes/RECUT_FROM_RAW_RENDERS.md`. ffmpeg on the Mac. | NOT IN UI | Approved once: Meditate ending build 3, 4 Dec 2026. | A finish method. | guide |
| Lens look | `scripts/edit/lens_look.py`, `shoot_guide.py`; `docs/recipes/LENS_LOOK.md` | NOT IN UI | Both 85 mm looks judged right, 25 Nov 2026 (recipe index). | A finish on a clip already made. | guide |
| Blender job | `avt_job_submit` job kind `blender`; `scripts/vfx/blender_job.py`; `scripts/edit/blender/` | NOT IN UI | No page. The interactive Blender MCP is a separate process (7 Dec handoff). | The showroom composite is still awaiting his eye (unmerged registry, Needs confirmation). The Meditate set is the verified camera path. | leave the job door. guide describes the set. |
| Plate grade to the fight b-roll | `docs/handoffs/HANDOFF_MEDITATE_PLATE_GRADE_TO_FIGHT_BROLL_2026-12-06.md`, PR #568 | NOT IN UI | Direction, no graded file approved (unmerged registry, Approved direction). | Do not show as verified. | guide may list it as "direction, not a pass" only after the registry is the source |
| Ursa Hause end card | Script `render_ursa_card.py`, not in this repo (unmerged registry). | NOT IN UI | Files named on the bot box and the T7, not in AVT. | Verified on that registry as a card he loved, 4 Dec. | guide, after the registry merges. No generator in AVT. |
| Scenario (Alter) Swap | Not an AVT function. `docs/alter/METHOD.md` still says AVT does not call the Scenario MCP (cited by the unmerged registry). Format Remake's `commitScenarioSpend` has no caller (`docs/FORMAT_REMAKE.md`). | NOT IN UI | The toggles are an estimate. | The unmerged registry records his 26 Nov "Yes" and "100%" and the 27 Nov split: Alter Swap for wardrobe and scene swaps on a performance; Higgsfield for new Seedance generations and Genjutsu. That approval is of the Scenario tool, not of an AVT button. | guide says where to do it, in his words. Building a Scenario send is Class C and needs his approval. |

### 0.3 The ten gaps that block a verified method

These are the ones that matter if the site is supposed to show the proven way to make the shot. The rest of the table is real, and most of it can stay behind Advanced.

1. **The clothing swap's final picture is not a button.** Dress this shot pays Genjutsu and files the redraw. The picture he approved is the put-back (`body_only_swap.py` / the put-back worker).
2. **Scenario Swap, the route he split onto performance wardrobe on 27 Nov, is not in AVT.** The Alter page and the Format Remake checkboxes both stop before a send. The registry says the approval is of Scenario, not of an AVT button.
3. **The Montage button is not recipe F.** Recipe F (`montage-shot`, mouth at rest) has no page. The button re-shoots the take and asks for mouth sync.
4. **His take in the built Meditate plate has no screen,** and the scripts are not in this repo.
5. **Recut, lens look, and the end card have no screen.** They are finish steps he has already accepted in words, on the recipe pages or the unmerged registry.
6. **Format Remake does not file the shot list.** It copies a payload. That was deliberate in PR #577.
7. **The camera page is the 137-move library, which has not made an approved shot.** The verified camera path for his performance is the Blender set.
8. **The asset store, skills, effects, validations, and shot-list columns are agent-only.** The Assets page is a file browser and does not show them.
9. **The pass/fail checks are scripts.** The shot screen's analysis panels are not `face_check.py` or `mouth_scan.py`.
10. **The shot screen asks him to pick a tool** (image, clip, montage, dress, composite, plate model) **before anyone has said what kind of shot it is.**

## 1. Where a method lives today

There is no single record. The same method is a recipe page, a skill, a problem-index row, a ledger row, a handoff, an edge function, and sometimes a button that does a different job.

| Shelf | Path | What it is | Verified or not |
|---|---|---|---|
| Recipe index | `docs/recipes/README.md` | The table "Is he in the shot?". This is the plain-language index that already exists, for agents. | The rows in that table are the methods the repo calls approved. The page `AVT_METHOD_Seedance_V2V_lipsync_and_50mm_lens_match.md` is marked "Reference only (not an approved paid recipe)". |
| One recipe per method | `docs/recipes/*.md` (18 files) | Steps, settings, cost, where it runs. | Approved pages are the index rows. `WARDROBE_SWAP_RECIPE.md` is "superseded in part". `HIS_TAKE_IN_A_BUILT_PLATE.md` and `RECUT_FROM_RAW_RENDERS.md` name one approval each. |
| Order of steps | `docs/PERFORMANCE_SHOT_ORDER.md` | The tick list before a paid call on a shot with him in a generated place. | Binding (`HARD_RULES.md`). Not a method catalog. |
| Symptom → tool | `docs/PROBLEM_INDEX.md` | Proven fix and a Never column. | Proven per row, on the shot named in the row. |
| Hard rules | `docs/_shared/HARD_RULES.md` | Likeness, model-by-look, wardrobe, lip-sync. | Decisions, dated. |
| Tool catalog | `docs/avt-toolset/AVT_TOOLS.md`, `docs/avt-toolset/README.md` | Every MCP tool, edge function, page, and script, read from code on 8 Dec 2026. | A catalog of what exists. Not a pass/fail list. |
| Skills | `.claude/skills/avt-music-video-build/SKILL.md`, `avt-clothing-swap/SKILL.md`, `avt-capability-scan/SKILL.md` | Run-books agents load. | They point at the recipes. They are not in the site. |
| Handoffs | `docs/handoffs/` (dozens of dated files) | One session's state. | A handoff is not a method unless a recipe or the registry cites it. |
| Ledgers | `docs/LEDGER_*.md` | What was spent. | Money, not a procedure. `docs/audit/METHODS_ACCOUNTING_2026-11.md` is the Nov accounting. |
| Unmerged registry | branch `cursor/verified-methods-registry-668d` @ `551d515`, file `docs/_shared/VERIFIED_METHODS.md` | Shot-type index with status, tool, settings, Don'ts, proof. Statuses used there: `verified`, `approved-direction`, `needs-confirmation`, and a rejected lip-sync and upscale. | Not on `main`. This is the seed. Do not treat this proposal as a second approval. |
| In-app plans that do not send | `src/lib/alter`, `src/lib/cameraMoves.ts`, `src/lib/formatRemake/` | Presets and payloads. | Plans. The Alter action recipe is the one with a pass. The camera library as a generation is not. Format Remake is a structure tool. |
| Provider config | `src/lib/providers/`, `provider_capabilities` table, `src/lib/composite/plateMotion.ts` `PLATE_MODELS` | What a button can call. | Capability, not approval. |
| MCP skill catalog | `production_skills` and `effect_presets` | Versioned rows an agent can pin. Empty of the recipe index. A row does not run. | Not verified methods. |

**Do not invent a status.** Where the recipe index says approved, this proposal says the repo says approved. Where the unmerged registry says needs-confirmation, this proposal does not upgrade it. Lip-sync and AI upscale of him stay out.

## 2. What a person faces when making a shot

Primary, always visible: Setup → Treatment → Format Remake → Shots → Timeline → Review → Export.

On a shot, the buttons in section 0.1 rank 1. Prices are printed on the buttons (Dress, Composite, Animate the plate, Montage, Generate image, Generate clip). Dry runs exist for Dress and Montage and write to the browser console (`useStoryboardController.tsx`). That is an engineer's dry run, not a checklist.

Hidden until Show Advanced: Assets, Produce Video, Shot List, Cover Flight, Hero Frame, Prompt Lab, Music Video Editor, Continuity, Clip Scorecards, Style Learn, Camera moves, Alter, Runs.

Also on screen, and not a shot method: Voice Director on the project layout; Virtual Samples and the product catalog in the app shell.

**What can stay behind Advanced,** once a guide exists: Hero Frame, Prompt Lab, Cover Flight, Runs, Produce Video, the second timeline, scorecards, Style Learn, the 137-move library, the Alter form as a free preset picker, region swap, the batch shot compiler, LoRA training, Architecture C repair, Grok video edit.

**What should be the obvious path:** one question, then the steps of the one method that matches, with settings already filled and the Don'ts visible. The current shot buttons remain one click away under Advanced, so nothing he uses today is deleted. `engineeringMode.ts` already states the principle: hide complexity, do not remove capability.

**Default the model from the map, do not add another picker** on the guide. Animate the plate already has a picker because he asked for every model on that button (8 Dec, PR #579). The guide should not grow a seventh way to choose a model. If the video's map names the model, the card shows that name and the price. If the map is missing, the card stops and says so.

## 3. Data model

**RECOMMENDATION.** One versioned JSON document in the repo is the source of truth. The site and the MCP tool both read that file. The markdown registry is rendered from it, so a prose edit cannot drift from the card.

Do not add a `verified_methods` table in the first build. A table is a second copy the moment someone edits the markdown, the JSON, or a row and forgets the others. Git already holds the approval history he uses. A table also needs Lovable SQL and his approval (`docs/AGENT_BOOTSTRAP.md`). That can wait until he wants to approve a method from the site without a pull request.

### Where the file lives

`docs/_shared/verified_methods.json`, imported by the frontend and copied into `supabase/functions/_shared/` for `avt-mcp` (Lovable deploys a function with its `_shared` folder; `.github/workflows/ci.yml` already checks that edge imports stay inside the function or `_shared`).

Phase 1 can ship the page from the frontend bundle alone. Phase 2 copies the same file into `_shared` and redeploys `avt-mcp`. A check, the same shape as `scripts/edit/tests/test_verified_methods_links.py` on the registry branch, fails CI if the two copies differ.

### Record

Match the registry's "How to record an approval" table (on that branch, not yet on `main`). One object per method:

| Field | Use |
|---|---|
| `id` | Stable slug. The registry's heading anchor (`scenario-alter-swap`, and the same kind of slug for the older rows). |
| `shot_question` | The plain question. "Change what he wears while he is performing." No effect name. |
| `status` | `verified`, `approved-direction`, `needs-confirmation`, `experimental`, `retired`. The guide's default list is `verified` only. |
| `when`, `his_words`, `where_heard` | The approval. Empty his_words means it cannot be `verified`. |
| `steps` | Ordered. Each step: `do` (a sentence), `where` (`in_app`, `scenario`, `mac`, `check_only`), `tool` (function or script, when one exists), `settings` (only values copied from the recipe or the approval), `sends` (true only when a later phase is allowed to call it). |
| `donts` | The Never list, in sentences. |
| `proof` | Repo path or PR URL. Asset ids when the approval named them. |
| `example_asset_ids` | Optional. Never invented. |
| `cost_note` | The recipe's own figure, labeled as a list price. |

`experimental` is for a recipe the index has not approved. `needs-confirmation` is the registry's word for "named in the repo, not a verified method". `approved-direction` is his order with no passed file yet. `retired` stays in the file and is shown only under "Do not use".

### Migration from the registry

1. Wait until `docs/_shared/VERIFIED_METHODS.md` is on `main`.
2. Transcribe each record into JSON. Do not add a method the markdown does not contain.
3. Generate the markdown from the JSON in the same change, or keep the markdown as the human page and fail CI when a heading in the markdown has no JSON id.
4. Leave `docs/recipes/` as the long form a step links to. The JSON `steps` are the short form. The recipe page remains the procedure. The JSON does not paraphrase a setting that the recipe does not state.
5. Do not fold methods into `production_skills`. That catalog is a worker pin (binary versions, a passing `skill_validations` row). A verified method is the shot question plus the steps. A skill may later point at a method id. It does not replace it.

### What the UI and Claude both read

```text
verified_methods.json
    ├─ Shots page, "What shot am I making?" (bundled)
    └─ avt_verified_method_get / _list (edge _shared copy)
docs/recipes/<page>.md          ← linked, not copied
docs/_shared/VERIFIED_METHODS.md ← rendered from the JSON after cutover
```

Until the JSON exists, agents keep reading the markdown registry once it has merged. This proposal does not tell anyone to read this file as the method list.

## 4. The screen

**RECOMMENDATION.** A step in the primary sidebar, between Format Remake and Shots, titled in plain language: **Make a shot**. Route `/projects/$id/make`. Class B when it is built (a new screen, no provider call in phase 1). Not this PR.

Flow:

1. **What shot are you making?** Cards, one per `verified` record, using `shot_question`. Examples of the questions, taken from the recipe index, not invented as new methods: he is performing and the clothes change; something in his hands becomes something else; something happens around him while he raps; he is in the scene and not rapping; the place and its people, without him; his real take sits in a scene that was built; a still of a place; a still that has to move; a fantasy or surreal look. Direction-only and needs-confirmation records are not cards. A "Show other work" control opens Advanced.
2. **The card.** His words, the date, the proof link, the cost note, and the Don'ts before any step that spends money. A step whose `where` is `mac` or `scenario` says that in the sentence ("This step runs on the studio Mac", "This step is in Scenario, not in this app"). No Run button on those steps in phase 1.
3. **Settings.** Shown as filled values from `settings`, not as empty fields. Changing a locked value is Advanced, and the card says the approved value first.
4. **Checks.** The last steps are the scripts from the recipe index's check table, each with "not run from this page".
5. **Tie to the board.** The card can name the current shot on the storyboard (read-only) so the steps sit next to that window. It does not generate. Format Remake stays the place a reel's structure becomes a shot list. Scenario per-beat toggles stay off and unwired. Camera moves stay the Advanced library. The shot's existing buttons stay on the shot, behind the guide rather than deleted.

Empty state: no project yet, the page still lists the methods, because the methods are not per-project. A project rule that contradicts a Don't is shown, not silently overridden.

Error state: if the JSON fails to parse, the page says the guide is unavailable and links the recipe index. It does not fall back to the full button grid without saying so.

## 5. Agent access

**RECOMMENDATION.** Two read-only tools on `avt-mcp`, $0, no provider:

- `avt_verified_method_list` → `{ id, shot_question, status }[]` for `verified` plus, when asked, the other statuses.
- `avt_verified_method_get` → one record, including steps, settings, donts, proof. Argument: `id` or `shot_question`. Unknown id returns the list, not a guess.

`avt_call` stays the only way to spend money. The new tools do not submit a job.

**After those tools are deployed,** `AGENTS.md` and the pointer in `CLAUDE.md` (which loads `docs/_shared/HARD_RULES.md`) should gain one paragraph, not a second copy of the methods:

> Before a paid call, call `avt_verified_method_get` with the shot question. Follow that record's steps and Don'ts. The recipe page linked from the record is the long form. Do not assemble an order from handoffs. If the tool has no verified record for the shot, stop and ask. The model for the video is still the map he approved. This tool does not replace that.

Do not add that paragraph in the registry PR and again here with different wording. One paragraph, written when the tool exists, so it does not point at a tool that 404s.

Until the tool exists, the registry file (once merged) is what agents read. `docs/avt-toolset/README.md` already tells agents to name the AVT tool before each stage. The gap is that the tool catalog lists everything that exists, and the verified list is the short one.

## 6. Governance

Promotion and retirement stay his. An agent may draft a record. An agent may not set `status: verified`.

| Move | Who | What has to be true |
|---|---|---|
| New record as `needs-confirmation` or `experimental` | The person writing the PR | A repo path that already describes it. No paid call is justified by adding the row. |
| `approved-direction` | Him, in a sentence the record quotes | The order is his. No file has been called a pass. |
| `verified` | Him, in his words, quoted in `his_words`, with a time | A `proof` path or PR, and asset ids when a clip was named. Settings only from that approval or the file it cites. The registry branch already states this rule. |
| `retired` | Him, in his words | The row stays. Cards hide it. `avt_verified_method_get` still returns it, with `status: retired`, so an agent cannot "rediscover" it as new. |
| Edit a locked setting on a `verified` row | A PR that quotes him | Silent edits fail review. The CI link check is not a substitute for his sentence. |

The Nov accounting (`docs/audit/METHODS_ACCOUNTING_2026-11.md`) is why this gate exists: YSL rework the rows support was $159.78, and a further $230.57 of YSL rows have no outcome written down. The rule he stated on 27 Nov, in `docs/LEDGER_MEDITATE_2026-11-26.md`, is that skipping a verified method is the preventable mistake.

No one else approves a face. The record can say the check passed a number. It cannot say the face is him unless his words say so (`HARD_RULES.md`).

## 7. Phases

Calendar estimates are omitted. Effort is the surface that changes. Class is from `docs/ARCHITECTURE_REVIEW.md`.

| Phase | What ships | Effort | Class | Database or deploy |
|---|---|---|---|---|
| 0 | This proposal. | One markdown file. | A | None. |
| 1 | The smallest useful slice. After the registry is on `main`, add `verified_methods.json` transcribed from it, and the read-only Make a shot page. No Run button. No Scenario send. Tests: every `verified` id in the JSON is a card; every card's `where: mac` or `scenario` step has no submit control; a retired id is not a card. | One JSON file, one page, one route, one sidebar item, tests. Recipes stay the long form. | B (new screen, no endpoint and no provider) | No SQL. Live site shows it only after a Lovable **Publish**. No edge redeploy. |
| 2 | `avt_verified_method_list` and `avt_verified_method_get` reading the same JSON. Then the one paragraph in `AGENTS.md` / `CLAUDE.md`. | Two tool definitions in `avt-mcp`, a shared JSON copy, a drift test, a docs paragraph. | B | No SQL. **Edge redeploy of `avt-mcp`** (Publish does not redeploy functions). His go-ahead before that redeploy. |
| 3 | On a card, a Run control only where the app already has a caller and the step is the verified one (Generate the place, Animate the plate). Prefill the recorded settings. Offline and Scenario steps stay sentences. Optional: show put-back job status if a job already exists. Do not add a browser put-back. | Wire existing callers. Easy to get wrong: Dress must not be labeled as the final picture. | B, and C if a new send path is added | No SQL. A new send path needs his approval because it spends money. |
| 4 | Only if he wants to approve a method in the site without a PR. A table the JSON is exported from, or the reverse. Not both as writers. | Migration, RLS, an editor, a dump back to the repo. | C | **Lovable SQL.** His approval. Not the recommended source. |
| 5 | Close a finish gap he asks for, one at a time: a put-back status on the shot; a Format Remake button that runs `avt_shot_list_apply`; a Scenario lane. Each is its own PR. | The Scenario lane is a new provider. The apply button archives a variation. | C for Scenario and for any new storage. B for a status line that only reads. | Scenario: provider work, his approval, no spend until he confirms a CU total. Apply button: no SQL, his approval because it archives. |

**Phase 1 is the smallest slice that helps him on the site:** open the project, answer "what shot am I making?", read the steps and the Don'ts, and not be offered the other thirteen studios first. It does not make the picture. The picture still uses today's tools. The win is that the proven order is the thing on screen.

**Risks**

- A second registry. This file, the recipe index, `AVT_TOOLS.md`, and the unmerged `VERIFIED_METHODS.md` will disagree if phase 1 starts before that branch merges, or if phase 1 copies prose instead of ids.
- The Montage button and `montage-shot` stay confused if the guide uses the word "montage" for recipe F.
- A Run button on Dress that does not say "this is not the final picture" spends Genjutsu money and files the wrong frame.
- Hard-coding a model on the card would cross his 8 Dec rule. The card shows the tool the record names and yields to the video's map.
- Publishing. A page on `main` is not on `aivideotool.lovable.app` until Publish. An MCP tool on `main` is not live until `avt-mcp` is redeployed.
- The put-back worker can run a command from the owner's job (`RISK_REGISTER.md` SEC-6, closed at the database, runner still noted in the 19 Nov handoff). A status line must not grow a free-form command field.
- `20261113120000_asset_store_extensions.sql` and `20261207140000_mcp_tool_columns.sql` are the columns the MCP tools write. This proposal does not apply them. Whether they are fully applied on the live database was not re-queried here. The 7 Dec migration comment says the columns were missing that day; `docs/avt-toolset/README.md` says the style-library tables were applied on 8 Dec. Those are different statements. Do not infer the rest.

## Plain-language summary

AVT already knows, in notes and scripts, the ways of making a shot that have worked. The website does not lead with those ways. It leads with a long row of buttons on each shot, and it hides another thirteen tools under Advanced. Several of the proven finish steps were built and never given a button at all: the step that puts his real face back after a clothes change, the silent b-roll method, the built-plate composite that lives on the studio Mac, and the Scenario clothes swap he already approved, which the site can describe and cannot run. The proposal is a single list both the site and Claude read. He picks the kind of shot in ordinary words, then follows a short checklist with the settings already filled in and the things not to do written on the card. The first version only shows that checklist. It does not spend money and it does not add a database. The ten gaps that matter most are: the face put-back is not a button; Scenario Swap is not a button; the Montage button is a different, riskier job than the silent b-roll method; the built plate, the recut, the lens look, and the end card are not on the site; Format Remake does not file its shot list; the camera page is a library that has not produced an approved shot; the asset store and the skill catalog are only visible to agents; the real pass/fail checks are scripts; and the shot screen asks for a tool before anyone has said what the shot is.

## Decisions for Fendi

1. Is the unmerged registry (`docs/_shared/VERIFIED_METHODS.md` on `cursor/verified-methods-registry-668d`) the list this screen should show, once that work is merged?
2. Is a read-only checklist the right first version, with no new button that spends money?
3. Should "What shot am I making?" be the front door of Shots, with today's buttons kept under Advanced?
4. Should Hero Frame, Prompt Lab, Runs, and the camera-move library stay under Advanced?
5. Do you want a button that files the Format Remake shot list onto the board? It archives the previous version of the board.
6. Should Scenario Swap stay a checklist line ("do this in Scenario") until you ask for it as a button inside AVT?
7. Do you want the clothes-swap card to show whether the Mac put-back job has finished, without trying to run that job in the browser?
8. Confirm that only you, in your own words, can mark a method verified or retired.
