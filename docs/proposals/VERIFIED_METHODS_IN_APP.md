# Proposal: verified methods inside AVT

Investigation and a design. This revision does not add product code, a migration, a deploy, or a paid call. First draft merged as PR #582 from `a7a450cd`. This revision is written from `main` at `5c2bbc6f`, after PR #581 put `docs/_shared/VERIFIED_METHODS.md` on `main`.

Labels follow `docs/_shared/HARD_RULES.md`: **VERIFIED** means the file was read and the path is cited. **OBSERVED** means seen in a file, not re-run. **DECISION** is his words. **RECOMMENDATION** is this proposal. Nothing here is a new method, and nothing here promotes a method to verified.

**DECISION, Fendi, 8 Dec 2026.** "What shot am I making?" is the front door for a **new** shot. Before anything is built, the design has to solve three problems: one record that Claude and the site both start from, a screen for a person making a video, and one path for every upgrade. The first build that proves the path is silent B-roll. That direction is sections 8–11 and the mockups in `docs/proposals/mockups/`. Sections 0–7 are the earlier investigation. They still hold. The registry they were waiting on is now the file PR #581 merged.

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
| Generate image | `world-still-proxy` via `previewStillRequest` in `src/lib/storyboard/generate.ts` (about lines 403–420) | IN UI | Focus view, "Generate image" / "Generate the place". The request body has no `model`. | **Correction.** Omitting `model` runs `grok-imagine-image-quality` (`supabase/functions/world-still-proxy/index.ts` line 51, `DEFAULT_MODEL`). The registry says Grok is the wrong tool for a photoreal still. Meditate stills are his Gemini plan in the browser. This silent default is a fallback (section 8). | The card must send the map's model. Until it does, the button is not the verified still. |
| Generate clip (performance take) | `restageBox` → `submitShot` → `proxy-provider-call` → Higgsfield `seedance_ref` (`src/lib/storyboard/restage.ts`) | IN UI | "Generate clip" / "Restage the take" | Restage of a sung line is not an approved production method (`docs/recipes/DRESS_AND_INSERT_WORKFLOW.md`, and the registry's Needs confirmation). | retire from the default path. Keep behind Advanced until he says otherwise. |
| Generate clip (no take) | `generateBoxClip` in `src/lib/storyboard/generate.ts` | IN UI | Same button when the shot is not a restage | B-roll of a place. The verified route for "the place and its people, without him" is the montage workflow's step 7, `montage-shot` (`docs/recipes/README.md`). This button is not that function. | guide should call the verified route, not this button, once a send exists |
| Storyboard Montage button | Same `restageBox` path, with a montage prompt variant (`useStoryboardController.tsx` around the `montageShot` callback). The string `montage-shot` does not appear under `src/`. | IN UI | "Montage" on a performance shot that has a take. The confirm text asks for his mouth in sync with the take. | Not recipe F. Recipe F is silent real footage, mouth at rest (`docs/recipes/BROLL_WITH_HIM_STILL_MOUTH.md`) and is the `montage-shot` edge function. | retire this label from the default path. The guide's "b-roll with him" card points at recipe F, which is not this button. |
| Dress this shot | `dress-clip` (Genjutsu) via `src/lib/storyboard/dress.ts` | PARTIAL | Focus view. Files the whole-frame redraw. | The paid half of the face-preserving clothing swap. The final picture is the put-back, which this button does not run (`docs/recipes/README.md` "Known gap"; `docs/recipes/FACE_PRESERVING_CLOTHING_SWAP.md`). | guide: show Dress as step 1 of 2, and say step 2 is not in the browser yet. Do not let a whole-frame Dress be filed as the performance picture. |
| Composite over plate | `src/lib/composite/plan.ts`; `matte-video-proxy` | IN UI | Focus view | Used after a dressed take. The verified "him over a generated him" path is `scripts/edit/replace_him_in_clip.py` (`docs/recipes/README.md`). The in-app composite is a related, not identical, step. | guide, labeled as the in-app matte, with the offline script named when that is the verified finish |
| Animate the plate | `proxy-provider-call` via `src/lib/composite/plateMotion.ts` | IN UI | Focus view, six models, user picks | A still made into video is step 3 of `docs/PERFORMANCE_SHOT_ORDER.md`. Model stays the map's choice. | guide |
| Swap in a box | `/projects/$id/swap` → `src/pages/RegionSwapPage.tsx`. Not in the sidebar. Opened from "Swap in a box…" on a performance clip. `putRegionBack` pastes the swapped crop into the box (`src/lib/regionSwap/submit.ts`). | DEEP LINK | About $3.41 on the button. "Put it back" is this paste, not `body_only_swap.py`. | The registry's Don't for the clothing swap includes region swap when the box includes his face. | advanced. Do not present it as the verified wardrobe method. |
| Timeline (CapCut-style cut) | `edit-render`; `src/pages/EditorPage.tsx` | IN UI | Sidebar "Timeline", `/projects/$id/editor` | Edit, not a generation method. | leave |
| Music Video Editor | `src/routes/projects.$id.timeline.tsx` | ADVANCED | A second timeline. | Easy to confuse with Timeline. | advanced, or retire the duplicate label after he picks one editor |
| Review | `src/pages/StoryboardReviewPage.tsx` | IN UI | Sidebar | Plays the board. "Ask Astra" calls `astra-visual-review-proxy` (paid, OpenAI). | leave the player. Put Astra behind an explicit confirm, which it already has. |
| Export | `src/pages/ExportPage.tsx` | IN UI | Sidebar | Delivery. | leave |
| Voice Director | `grok-voice-director-proxy`; `src/components/voiceDirector/VoiceDirector.tsx` mounted from `src/routes/projects.$id.tsx` | IN UI | On the project layout, so it is present beside the steps | Read-only director. Not a picture method. xAI. | advanced |
| Assets library | `src/pages/AssetLibraryPage.tsx` reads `project_assets` and filters by type and approval status | ADVANCED | `/projects/$id/assets`. Upload via `upload-asset`. | Does not show tags, origin, license, sha256, or skill pins from the asset-store migration. | guide uses assets as the proof clip on a method card. The column browser stays advanced. |
| Produce Video | `src/pages/VideoComposerPage.tsx` | ADVANCED | `/projects/$id/video` | A composer, not a verified recipe. | advanced |
| Shot list (the table, not the board) | `src/pages/ShotListPage.tsx`, `ShotDetailPage.tsx` | ADVANCED | `/projects/$id/shots` | `avt_shot_list_apply` writes this table from MCP. The page does not run that tool. | guide files through the tool only after he asks. The table stays advanced. |
| Cover Flight | `src/pages/CoverFlightPage.tsx` | ADVANCED | `/projects/$id/cover-flight` | Cover camera paths. Not a performance method. | advanced |
| Hero Frame Studio | `sam3-segment-proxy`, `jacket-inpaint-proxy`, `faceswap-proxy`, `grok-image-garment-proxy`, `wardrobe-video-*-proxy`, `temporal-propagate-proxy`, `grok-video-edit-proxy`, `architecture-c-still-repair-proxy` | ADVANCED | `/projects/$id/hero-frame`. Subtitle still says "Phase 1 — SAM-3 → Grok full-outfit". Runners mounted at the bottom of `HeroFrameStudioPage.tsx`. | The July keyframe lane. On his real takes the verified finals are the Genjutsu put-back and, on the registry, Scenario Alter Swap. Grok garment lanes are not the realism route (`docs/_shared/HARD_RULES.md`). | advanced. Do not put this studio on a verified card. |
| Prompt Lab | `src/routes/projects.$id.prompt.tsx` | ADVANCED | `/projects/$id/prompt` | Prompt engineering. | advanced |
| Continuity | `src/pages` continuity route | ADVANCED | `/projects/$id/continuity` | Locks. Useful, not a shot recipe. | advanced |
| Clip scorecards | `/projects/$id/scorecards` | ADVANCED | Review board | QA notes. The pass/fail scripts (`face_check.py`, `mouth_scan.py`) are not this page. | guide shows the check names. The scorecard page stays advanced. |
| Style Learn | `src/pages/StyleLearnPage.tsx`. Paste JSON from `scripts/style/extract_style.py`. "This page does not render." It does not call `avt_style_plan`. | PARTIAL | ADVANCED, `/projects/$id/style` | $0 planning. The MCP style tools are a second copy of the same idea. | advanced until one of the two is the writer |
| Camera moves | `src/lib/cameraMoves.ts`; `src/pages/CameraMovesPage.tsx`. 137 moves. "This page does not call fal." | PARTIAL | ADVANCED, `/projects/$id/camera-moves` | The registry's verified camera row is the crane and lens inside the Meditate set, built in Blender, not a pill. "Camera-move library as a generation" is under Needs confirmation. | advanced. The guide's camera card describes the Blender set and does not offer a fal send. |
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
| Recipe F, him in the scene, not rapping | Edge `montage-shot`, only when `shot_type` is `performance` **and** `reference` is sent. Agents call it through `avt_call`. `avt_verified_method_*` does not exist yet. | NOT IN UI | No `src/` caller. | VERIFIED in the registry and `docs/recipes/BROLL_WITH_HIM_STILL_MOUTH.md`. List $2.219 for 4 s with a 4 s reference (`plan.test.ts` expects 2.219). A `b_roll` shot ignores the reference and prices $1.849 (`plan.test.ts` line 494). | Show the card only on a performance shot. Section 8. |
| Face-preserving put-back | `avt_job_submit` `job_kind: "putback"` (`supabase/functions/avt-mcp/jobContract.ts`); worker `workers/edit-render`; script `scripts/edit/body_only_swap.py`. SQL `queue_putback_job` exists (`src/integrations/supabase/types.ts`). | NOT IN UI | No `putback` string under `src/` except the generated types and the unrelated region-swap paste. The 19 Nov handoff: the c033 job was queued and the script had not produced a picture. | This is the final picture of the clothing swap (c033 `5482b35b`, 18 Oct). | guide says "this step runs on the Mac worker". A status line on the shot is phase 3, not a new generator. |
| Server crop of an image | `asset-derivative` | NOT IN UI | No `src/` reference. | Utility. | leave until a guide step needs a crop |
| Worker door | `edit-render-worker-api` | WORKER | Claim/progress/finish for the Mac. | Put-back and edit renders. | leave |
| Grok b-roll function | `grok-broll-proxy` | NOT IN UI | No `src/` reference. Grok on Animate the plate goes through `proxy-provider-call`, not this function. | Fantasy / VR / surreal is the Grok lane (`HARD_RULES.md`, 8 Dec). This function is a second door. | advanced only if a guide card needs it; otherwise leave |
| Grok resolution test | `grok-resolution-test` | NOT IN UI | Blocked to agents (`docs/avt-toolset/AVT_TOOLS.md` guards). | Not a method. | leave |
| Lip-sync | `lipsync-shot` (Sync Lipsync 2.0) | BARRED | No `src/` reference. | Not a method. `docs/recipes/README.md`: never generated lip-sync on him. The registry has a rejected row. | retire from any picker. Do not delete the function in this proposal. |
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
| Camera-move MCP | `avt_camera_move_list/get/prompt/match/plan` in `_shared/cameraMoves/toolDefs.ts` | PARTIAL | The page browses the same catalog and does not submit the plan. | 137 moves. No approved shot was made from a pill (registry, Needs confirmation). | advanced |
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
| Blender job | `avt_job_submit` job kind `blender`; `scripts/vfx/blender_job.py`; `scripts/edit/blender/` | NOT IN UI | No page. The interactive Blender MCP is a separate process (7 Dec handoff). | The showroom composite is still awaiting his eye (registry, Needs confirmation). The Meditate set is the verified camera path. | leave the job door. guide describes the set. |
| Plate grade to the fight b-roll | `docs/handoffs/HANDOFF_MEDITATE_PLATE_GRADE_TO_FIGHT_BROLL_2026-12-06.md`, PR #568 | NOT IN UI | Direction, no graded file approved (registry, Approved direction). | Do not show as verified. | guide may list it as "direction, not a pass" only after the registry is the source |
| Ursa Hause end card | Script `render_ursa_card.py`, not in this repo (`docs/_shared/VERIFIED_METHODS.md`). | NOT IN UI | Files named on the bot box and the T7, not in AVT. | Verified there as a card he loved, 4 Dec. | guide. No generator in AVT. |
| Scenario (Alter) Swap | Not an AVT function. `docs/alter/METHOD.md` still says AVT does not call the Scenario MCP (cited by the registry). Format Remake's `commitScenarioSpend` has no caller (`docs/FORMAT_REMAKE.md`). | NOT IN UI | The toggles are an estimate. | The registry records his 26 Nov "Yes" and "100%" and the 27 Nov split: Alter Swap for wardrobe and scene swaps on a performance; Higgsfield for new Seedance generations and Genjutsu. That approval is of the Scenario tool, not of an AVT button. | guide says where to do it, in his words. Building a Scenario send is Class C and needs his approval. |

### 0.3 The ten gaps that block a verified method

These are the ones that matter if the site is supposed to show the proven way to make the shot. The rest of the table is real, and most of it can stay behind Advanced.

1. **The clothing swap's final picture is not a button.** Dress this shot pays Genjutsu and files the redraw. The picture he approved is the put-back (`body_only_swap.py` / the put-back worker).
2. **Scenario Swap, the route he split onto performance wardrobe on 27 Nov, is not in AVT.** The Alter page and the Format Remake checkboxes both stop before a send. The registry says the approval is of Scenario, not of an AVT button.
3. **The Montage button is not recipe F.** Recipe F (`montage-shot`, mouth at rest) has no page. The button re-shoots the take and asks for mouth sync.
4. **His take in the built Meditate plate has no screen,** and the scripts are not in this repo.
5. **Recut, lens look, and the end card have no screen.** They are finish steps he has already accepted in words, on the recipe pages or the registry.
6. **Format Remake does not file the shot list.** It copies a payload. That was deliberate in PR #577.
7. **The camera page is the 137-move library, which has not made an approved shot.** The verified camera path for his performance is the Blender set.
8. **The asset store, skills, effects, validations, and shot-list columns are agent-only.** The Assets page is a file browser and does not show them.
9. **The pass/fail checks are scripts.** The shot screen's analysis panels are not `face_check.py` or `mouth_scan.py`.
10. **The shot screen asks him to pick a tool** (image, clip, montage, dress, composite, plate model) **before anyone has said what kind of shot it is.**

### 0.4 Where it runs, and where the output lands

Same capabilities as section 0.2, with the two fields that were missing: the machine that runs the work, and the place a finished file or row is supposed to land. "Creator reaches it" repeats the UI status in one line so this table can be read alone.

| Capability | What it does | Where it runs | Creator reaches it | Output lands |
|---|---|---|---|---|
| Setup, lyric timing, take sync | Times the song and places a take on it | Browser (`src/lib/songAnalysis/analyzer.ts`); `lyric-align-proxy` and `performance-sync` on Supabase edge | IN UI, `/projects/$id/setup` | `song_analyses`, `lyric_lines`, `performance_syncs` |
| Treatment writer | Writes treatment text | Edge `treatment-writer-proxy` (model picked on the page) | IN UI, `/projects/$id/treatment` | The treatment version / storyboard text. Not a picture. |
| Format Remake | Turns a reel's structure into a shot-list document | Browser `src/lib/formatRemake/`. No edge function. | IN UI, `/projects/$id/format-remake`. Does not file it. | Nowhere until someone runs `avt_shot_list_apply`. The copy stays on the clipboard. |
| Generate image | Still of a place. The page does not send `model`, so the function uses `grok-imagine-image-quality` (`world-still-proxy/index.ts` line 51). | Edge `world-still-proxy` | IN UI, shot focus, "Generate image" | `project_assets` under worlds/, then the shot's media |
| Generate clip on a performance take | Re-shoots the take in the place | Browser cuts the take; edge `proxy-provider-call` to Higgsfield `seedance_ref` (`src/lib/storyboard/restage.ts`) | IN UI, "Generate clip" / "Restage the take" | `provider_jobs`, then a performance clip filed in sync on the shot |
| Storyboard button labeled Montage | Fast-cut re-shoot that asks for his mouth in sync with the take (`MONTAGE_SYNC` in `supabase/functions/_shared/montagePrompt.ts`) | Same restage path. It does **not** call `montage-shot`. | IN UI, "Montage" on a performance shot | Same as restage, `method: "montage"` on the asset (`src/lib/storyboard/restage.ts` `fileRestagedClip`) |
| Recipe F, silent B-roll with him | One Seedance reference clip, mouth at rest, face from his pictures and a silent window | Edge `montage-shot`, reached by agents as `avt_call` / `avt_montage`. Higgsfield through Control Center. | **NOT IN UI.** No `src/` reference to the name `montage-shot`. | `provider_jobs`; the tick runner files the clip on the shot **unselected** (`supabase/functions/montage-shot/index.ts` lines 28 and 681) |
| Dress this shot | Genjutsu object-swap of the whole frame | Edge `dress-clip` | IN UI, "Dress this shot" | Whole-frame redraw on the shot. Not the put-back. |
| Face-preserving put-back | Keeps his face pixels; clothes come from the swap | Mac worker via `avt_job_submit` `job_kind: "putback"`; script `scripts/edit/body_only_swap.py` | **NOT IN UI** | `edit_renders` job; asset filed only when the proof line is 0. Not selected as the shot primary by the job itself. |
| Swap in a box | Swaps inside a drawn box, then pastes that crop back | Edge `dress-clip` for the crop; paste in the browser (`putRegionBack`) | DEEP LINK `/projects/$id/swap` from "Swap in a box…" | A region result on the shot, unselected. This paste is not `body_only_swap.py`. |
| Composite over plate | Mattes a dressed take over the plate | Edge `matte-video-proxy`; composite planned in `src/lib/composite/plan.ts` | IN UI, "Composite over plate" | Shot media. The verified "real him over a generated him" script is `scripts/edit/replace_him_in_clip.py`, Mac, no page. |
| Animate the plate | Still of a place becomes a moving plate. Default model is Seedance 2.5 image-to-video at **1080p, 5 s, $3.259 list** (`0.6518 × 5`, `PLATE_MODELS` in `src/lib/composite/plateMotion.ts`). `montage-shot/index.ts` lines 33–34 say a 1080p Seedance price has never been charged and is not verified. | Edge `proxy-provider-call` | IN UI, shot focus, model dropdown plus the button | Scene plate video, not selected on a shot (`plateMotion.ts`) |
| Alter plan | One change on a take, 480p draft plan | Browser `src/lib/alter`. The paid send is `avt_alter_plan` then `avt_call` to Higgsfield `seedance-2.5-edit`. | ADVANCED `/projects/$id/alter`. The page does not send. | Nothing from the page. A real send would land as a provider job and a clip. |
| Scenario Swap | Wardrobe or scene swap on a performance, in Scenario | External. AVT does not call the Scenario MCP (`docs/_shared/VERIFIED_METHODS.md`, method `scenario-alter-swap`). | Format Remake toggles change an estimate only. | Not in AVT. |
| Camera-move library | 137 moves and an unsent Seedance body | Browser `src/lib/cameraMoves.ts`. MCP `avt_camera_move_*` reads the same catalog. | ADVANCED `/projects/$id/camera-moves`. "This page does not call fal." | Nothing. A pill file would be `project-references/…/camera-moves/<id>/pill.mp4` if someone renders it. |
| His take in a built plate | Relights his pixels into a Blender plate | Mac Studio, Blender. Terrace scripts are not in this repo (`docs/avt-toolset/AVT_TOOLS.md` section K). | **NOT IN UI** | Files on the studio machine. The shot list names a built token in the slot rules (B3: `b5003359`). That token is text in the fixture, not a `shots.id`. |
| Recut, lens look, end card | Finish steps he has already accepted in words | Mac ffmpeg / scripts. End-card script is not in the repo (registry). | **NOT IN UI** | Local files. Not a shot field. |
| Timeline cut | Edit the song picture | Browser editor; edge `edit-render`; worker `edit-render-worker-api` when a render is queued | IN UI `/projects/$id/editor`. A second editor is ADVANCED `/projects/$id/timeline`. | `edit_sequences`, `edit_clips`, export files in `project-exports` |
| Review player and Astra | Plays the board; Astra reads frames | Browser; Astra is edge `astra-visual-review-proxy` (OpenAI) | IN UI `/projects/$id/review` | Astra's note on the review. It does not change the board. |
| Assets library | Browse and upload files | Browser; upload edge `upload-asset` | ADVANCED `/projects/$id/assets` | `project_assets` plus the storage bucket on the row. Tags, origin, and license are written by MCP, not by this page. |
| Shot list table | Shot rows | Browser reads `shots` | ADVANCED `/projects/$id/shots` | `shots`. `avt_shot_list_apply` is the writer and has no button. |
| Hero Frame and the lanes on that page | SAM-3, jacket inpaint, Grok garment, wardrobe video, temporal propagate, Grok video edit, Architecture C repair | Those edge functions, Fal or xAI through Control Center or the function's own provider | ADVANCED `/projects/$id/hero-frame` | Hero stills and lane outputs on `project_assets` / provider jobs. Not the verified performance final. |
| Style Learn | Plans a cut from pasted JSON | Browser. Does not call `avt_style_plan`. | ADVANCED `/projects/$id/style` | A plan on the page. MCP style rows live in `style_learn_profiles` / `style_learn_effects` and are a second store. |
| Runs | Sends a compiled shot list | Browser `submitShot` → `proxy-provider-call` | ADVANCED `/projects/$id/runs` | `provider_jobs` and filed clips |
| Skills, effects, validations, pins | Records a proven chain. A row does not run. | MCP only. Tables from `supabase/migrations/20261113120000_asset_store_extensions.sql`. | **NOT IN UI** | `production_skills`, `production_skill_versions`, `project_skill_pins`, `effect_presets`, `skill_validations`, `mcp_write_events` |
| Lip-sync function | Invents a mouth from audio | Edge `lipsync-shot` | **NOT IN UI.** Barred on him. | Must not land on a shot of him. |
| Grok b-roll function, Runway Aleph edit, SwitchX background, `asset-derivative`, `grok-resolution-test` | Extra provider doors | Edge functions. No `src/` caller. | **NOT IN UI** | A job only if an agent calls them. |
| Voice Director | Spoken notes | Edge `grok-voice-director-proxy` | IN UI, mounted on every project layout (`src/routes/projects.$id.tsx`) | The chat on the page. Not a picture. |
| Looks, VTON, still face-swap, style LoRA | Garment line and a still of a look | Edges `compose-look-proxy`, `wardrobe-vton-proxy`, `faceswap-proxy`, `train-style-lora-proxy` | IN UI on Virtual Samples, look detail, and the artist page | `artist_looks` / look assets. Not a performance shot. |

**Misleading controls, called out.**

| What he sees | What he may think it is | What it actually calls |
|---|---|---|
| **Montage** on the shot | Recipe F | An in-sync restage (`restageBox`). `montage-shot` with no reference does that same in-sync job. `montage-shot` on `shot_type` `b_roll` makes a place montage with no him ($1.849). Recipe F is only `montage-shot` on a **performance** shot **with** a silent reference. Three different runs. The card must name which one. |
| **Dress this shot** | The finished clothes change | Genjutsu's whole frame. The finished picture is the put-back, which has no button. |
| **Put it back** on Swap in a box | The face-preserving put-back | A browser paste of the swapped crop (`src/lib/regionSwap/submit.ts`). |
| Format Remake Scenario checkboxes and the confirm | A generation | An estimate. `commitScenarioSpend` has no caller (`docs/FORMAT_REMAKE.md`). |
| Alter "prepare" | The verified action redraw, or Scenario Swap | A local plan. It does not send. Scenario Swap is not this form. |
| Camera moves "prepare" | A shot he approved | An unsent fal body. No approved shot was made from a pill (registry, Needs confirmation). |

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
| Registry | `docs/_shared/VERIFIED_METHODS.md` (PR #581, on `main`) | Shot-type index with status, tool, settings, Don'ts, proof. Statuses in that file: `verified`, `approved-direction`, `needs-confirmation`, and rejected lip-sync and upscale rows. | The human source. Section 8 says how it becomes the record the site and Claude both read, without a second list. |
| In-app plans that do not send | `src/lib/alter`, `src/lib/cameraMoves.ts`, `src/lib/formatRemake/` | Presets and payloads. | Plans. The Alter action recipe is the one with a pass. The camera library as a generation is not. Format Remake is a structure tool. |
| Provider config | `src/lib/providers/`, `provider_capabilities` table, `src/lib/composite/plateMotion.ts` `PLATE_MODELS` | What a button can call. | Capability, not approval. |
| MCP skill catalog | `production_skills` and `effect_presets` | Versioned rows an agent can pin. Empty of the recipe index. A row does not run. | Not verified methods. |

**Do not invent a status.** Where the recipe index or `docs/_shared/VERIFIED_METHODS.md` says approved, this proposal says that. Where the registry says needs-confirmation, this proposal does not upgrade it. Lip-sync and AI upscale of him stay out.

## 2. What a person faces when making a shot

Primary, always visible: Setup → Treatment → Format Remake → Shots → Timeline → Review → Export.

On a shot, the buttons in section 0.1 rank 1. Prices are printed on the buttons (Dress, Composite, Animate the plate, Montage, Generate image, Generate clip). Dry runs exist for Dress and Montage and write to the browser console (`useStoryboardController.tsx`). That is an engineer's dry run, not a checklist.

Hidden until Show Advanced: Assets, Produce Video, Shot List, Cover Flight, Hero Frame, Prompt Lab, Music Video Editor, Continuity, Clip Scorecards, Style Learn, Camera moves, Alter, Runs.

Also on screen, and not a shot method: Voice Director on the project layout; Virtual Samples and the product catalog in the app shell.

**What can stay behind Advanced,** once a guide exists: Hero Frame, Prompt Lab, Cover Flight, Runs, Produce Video, the second timeline, scorecards, Style Learn, the 137-move library, the Alter form as a free preset picker, region swap, the batch shot compiler, LoRA training, Architecture C repair, Grok video edit.

**What should be the obvious path:** one question, then the steps of the one method that matches, with settings already filled and the Don'ts visible. The current shot buttons remain one click away under Advanced, so nothing he uses today is deleted. `engineeringMode.ts` already states the principle: hide complexity, do not remove capability.

**Default the model from the map, do not add another picker** on the guide. Animate the plate already has a picker because he asked for every model on that button (8 Dec, PR #579). The guide should not grow a seventh way to choose a model. If the video's map names the model, the card shows that name and the price. If the map is missing, the card stops and says so.

## 3. Data model

**RECOMMENDATION.** One versioned JSON document in the repo is the source of truth. The site and the MCP tool both read that file. Section 8 is the record after his 8 Dec direction: required inputs, order, settings, known mistakes, finished output, the project diff, and the soft preflight. The markdown registry stays the human page. A check keeps the two from drifting. The JSON is not rendered over his quoted words.

Do not add a `verified_methods` table in the first build. A table is a second copy the moment someone edits the markdown, the JSON, or a row and forgets the others. Git already holds the approval history he uses. A table also needs Lovable SQL and his approval (`docs/AGENT_BOOTSTRAP.md`). That can wait until he wants to approve a method from the site without a pull request.

### Where the file lives

`docs/_shared/verified_methods.json`, imported by the frontend and copied into `supabase/functions/_shared/` for `avt-mcp` (Lovable deploys a function with its `_shared` folder; `.github/workflows/ci.yml` already checks that edge imports stay inside the function or `_shared`).

Phase 1 can ship the page from the frontend bundle alone. Phase 2 copies the same file into `_shared` and redeploys `avt-mcp`. A check, the same shape as `scripts/edit/tests/test_verified_methods_links.py` on the registry branch, fails CI if the two copies differ.

### Record

Match the "How to record an approval" table at the top of `docs/_shared/VERIFIED_METHODS.md`. One object per method:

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

Section 7 was the first proposal's order: a read-only page, then the MCP tool, then a send. His later direction, the same day, replaces a blocking check with a soft preflight (section 8). The call proceeds after the caller acknowledges the checklist. The first build is still silent B-roll on a performance shot (section 11).

**Risks**

- A second registry. `VERIFIED_METHODS.md` is now the human source. A JSON copy drifts the day someone edits one and not the other. Section 8's check is the guard.
- The Montage button and `montage-shot` stay confused if the guide uses the word "montage" for recipe F.
- A Run button on Dress that does not say "this is not the final picture" spends Genjutsu money and files the wrong frame.
- Hard-coding a model on the card would cross his 8 Dec rule. The card shows the tool the record names and yields to the video's map.
- Publishing. A page on `main` is not on `aivideotool.lovable.app` until Publish. An MCP tool on `main` is not live until `avt-mcp` is redeployed.
- The put-back worker can run a command from the owner's job (`RISK_REGISTER.md` SEC-6, closed at the database, runner still noted in the 19 Nov handoff). A status line must not grow a free-form command field.
- `20261113120000_asset_store_extensions.sql` and `20261207140000_mcp_tool_columns.sql` are the columns the MCP tools write. This proposal does not apply them. Whether they are fully applied on the live database was not re-queried here. The 7 Dec migration comment says the columns were missing that day; `docs/avt-toolset/README.md` says the style-library tables were applied on 8 Dec. Those are different statements. Do not infer the rest.

## 8. One record for Claude and the site

**DECISION.** When he asks Claude to make a shot, and when he makes that shot on the site, both start from the same verified method record.

**Where it lives.** The human page stays `docs/_shared/VERIFIED_METHODS.md`. That file is already what `CLAUDE.md` loads, and `AGENTS.md` already sends a tool choice there first. It is prose. The site and `avt-mcp` cannot safely parse a markdown table that was written to be read.

**RECOMMENDATION.** Add `docs/_shared/verified_methods.json` as the only machine copy. The page, `avt_verified_method_get`, and `avt_verified_method_list` import that file (the edge copy lives in `supabase/functions/_shared/` because a function deploys with `_shared` only). A check, next to `scripts/edit/tests/test_verified_methods_links.py`, fails if a method id or a status in the markdown is missing from the JSON, or the other way around. Settings the card shows are written in the JSON only. The markdown settings cell for that id is generated from the JSON in the same change. His words, the date, and the proof links stay in the markdown, which the JSON points at. Nobody keeps a third list in a skill or in this proposal.

Do not put the record in a new table for the first build. `provider_jobs.request_payload_json` and `project_assets.metadata_json` already exist. A run writes the method id, the version, and the settings it actually used into those JSON fields. A new column or a `verified_methods` table is a later choice and needs his SQL approval.

### Record schema

One object per method. Recipe F is the shape, transcribed from `docs/_shared/VERIFIED_METHODS.md` (B-roll with him) and `docs/recipes/BROLL_WITH_HIM_STILL_MOUTH.md`. This is not a second approval.

| Field | Recipe F, as the files state it |
|---|---|
| `id` | `recipe-f-silent-broll` (the registry anchor is `broll-with-him`) |
| `version` | Integer. Starts at 1 the day the JSON is cut from the markdown. A settings change he approves bumps it. |
| `shot_question` | `Him in the scene, not rapping` |
| `status` | `verified` |
| `required_inputs` | `shot_type` must already be `performance`. A silent window marked on the asset (section 8): video, not rejected, `silent: true`, length, outfit. His face pictures, default. Two to four scene lines, at most 1,200 characters. |
| `order` | 1. Soft preflight (method id, settings diff, expected cost). 2. The caller acknowledges it. 3. `montage-shot` runs. 4. The tick files the clip. 5. `mouth_scan.py` before anyone looks. |
| `approved_settings` | 720×1280. 4 s minimum. `sync: "loose"`. `motion: "calm"` or `"lively"`. `mouth` omitted. `framing` omitted (waist up). `whole_body` exists and has not been run on a paid render. |
| `known_mistakes` | A rapping take as `@Video1` (the A–E tests, ledger 184–196, came out stiff). `mouth: "still"` together with `sync: "loose"` is refused. A generated still of him, or text-to-video, as the face. A written face beat. Generated lip-sync. `grok-broll-proxy` and `grok-imagine-video*` for this job. The storyboard button labeled Montage, which asks for mouth sync. |
| `finished_output` | A clip on that shot, unselected, `derived_from.method` `silent_broll`, not filed as a performance take and not given a confirmed sync row until he selects it. Mouth scan says the mouth is at rest. He decides if the face is him. |
| `proof` | Registry row. Recipe page. Ledger 198 ("F is the best", then "Proceed", 27 Oct 2026). Passed examples named there: c026 `081a4ddf`, c033 `20b8c185`, c039 `d90d6f29`. |

`status` also allows `approved-direction`, `needs-confirmation`, `experimental`, `candidate`, and `retired`. The new-shot door lists `verified` only. `candidate` is section 10. `retired` still returns from the get tool so an agent cannot treat it as new.

### Three runs that share the word montage

| Run | When the code does it | What he should see |
|---|---|---|
| In-sync restage | The shot button **Montage**, and `montage-shot` with **no** `reference` on a performance shot. The prompt asks for his mouth in sync with the take (`MONTAGE_SYNC`). | "Re-shoot this performance, mouth in sync." Not Recipe F. |
| Place, no him | `shot_type` is not `performance` (`storeContract.ts` lines 432–434 map `ai_broll` and `no_fendi` to `b_roll`). `montage-shot` sets `broll` (`index.ts` line 254), skips the reference (`index.ts` lines 287–293), and calls `planBrollMontage`. List **$1.849** for 4 s (`plan.test.ts` line 494). | "The place, without me." |
| Recipe F | `shot_type` is `performance` **and** a silent `reference` is sent. `sync: "loose"`. Mouth left off the request so the function sets silent from that clip. | "Him in the scene, not rapping." |

The outcome card uses the third sentence, and the door suggests it when `shot_type` is `performance`. On `b_roll` the suggested card is the place montage. He can still pick the other outcome. The preflight then says which verified method matches the shot type and which one the call is using. It does not refuse the call. As the function works today, a reference on a `b_roll` shot is ignored and `planBrollMontage` runs at $1.849. That silent change is a deviation the checklist names before the call. Acknowledging it is what gets recorded. No new refusal is added.

### Per-project overrides, and silent defaults already in the code

A project may override a field. The record stores the default. The project stores only the diff. The card shows the default, the line that changed, and the value now.

Two defaults already fire when a caller omits the model or the resolution. They are fallbacks, not the verified settings. The card shows them as such.

| Silent default | What the code does | Verified setting |
|---|---|---|
| Generate image | `previewStillRequest` sends no `model` (`src/lib/storyboard/generate.ts` about 403–420). `world-still-proxy` then uses `grok-imagine-image-quality` (`index.ts` line 51). | Gemini for a photoreal still. Meditate: Gemini in his browser. Grok is the fantasy tool. |
| Animate the plate | `DEFAULT_PLATE_MODEL_ID` is Seedance 2.5 image-to-video at 1080p for 5 s, list **$3.259** (`0.6518 × 5` in `src/lib/composite/plateMotion.ts`). | `montage-shot/index.ts` lines 33–34: a 1080p Seedance price has never been charged and is not verified. |

An override that changes the tool, the provider, or the price is a deviation. The checklist lists it. The caller acknowledges it, and the call proceeds. There is no extra approval step. The acknowledgement and the deviation list are stored on the job.

### Soft preflight, not a gate

**DECISION, Fendi, 8 Dec 2026.** Do not hard-code a permission or a refusal before spend. No server refusal when the call does not match the record. No required dry run. No hard price ceiling. No approval step in front of a directive he already gave Claude or Grok Bot. A hard gate stalls that work.

**RECOMMENDATION.** Before `montage-shot`, Animate the plate, or Generate image, from the page, from `avt-mcp`, or from an agent, show this checklist. The caller acknowledges it. The call proceeds.

| Question | What the answer contains |
|---|---|
| 1. Which method? | Whether `docs/_shared/VERIFIED_METHODS.md` was read for this shot type, and the method id in use. |
| 2. Do the settings match? | Model, resolution, duration, and reference length against that record. Every difference is listed. |
| 3. What will it cost? | The list price from the ladder below, scaled by the reference length. |

If the call is off the verified path, the answer includes an advisory, for example "the verified method for `b_roll` is the place montage, and this call is Recipe F." It is a redirect in words, not a block. Proceeding records the acknowledgement and the deviations on the job stamp.

On the site the checklist is a card. It does not disable Run. In `avt-mcp` the same three answers are fields on the tool result, or an advisory alongside a successful call. They are not an error. `avt_verified_method_get` does not exist yet. `avt-mcp` still has no spend cap (`index.ts` line 10). This proposal does not add one.

The expected cost is computed in the open, not left in the browser console. Today's Dress and Montage dry runs only `console.info` (`useStoryboardController.tsx`). A dry run remains available. It is not required.

List prices from `seedanceUsd("720p", seconds, seconds)`, the same function `plan.test.ts` locks at 2.219 for 4 s. A longer reference uses that longer length in the formula. These are list figures, not a promise of the invoice, and not a ceiling that stops the call.

| Output and reference | List |
|---|---|
| 4 s | $2.219 |
| 5 s | $2.773 |
| 6 s | $3.328 |
| 8 s | $4.438 |
| 12 s | $6.656 |

A place montage with no reference stays $1.849 at 4 s. That is a different run. The checklist names it when the shot type and the method id disagree.

**OBSERVED, two different "what we were charged" notes, neither re-measured here.** `docs/handoffs/HANDOFF_YSL_CLOSET_SHOTS_FIX_2026-11-07.md` line 51: list $2.219, "the API has charged ≈ $1.85". `supabase/functions/montage-shot/index.ts` lines 31–32: "the API has charged ≈ $1.55". The card shows the list figure for the length in use. It does not pick between those two notes, and it does not block on them.

### A silent clip has to be marked

"Choose the silent clip" and "this is a rapping take" cannot be checked until the asset says so. Add on `project_assets.metadata_json`, which already exists:

```json
{ "silent_window": { "silent": true, "duration_seconds": 4, "outfit": "the outfit name on the asset" } }
```

No new column. `referenceClipOf` today only checks that the file is a video and is not rejected (`montage-shot/index.ts` lines 762–785). Until a clip is marked, the checklist cannot tell a rapping take from a silent one, so it lists "silent marker missing" as a deviation. The call still proceeds after acknowledgement.

### What a run saves

The stamp is written in one server place for both paths.

| Where | Who writes it | Why both |
|---|---|---|
| `provider_jobs` settings, at insert | `montage-shot` | The job exists before the file. Claude and the page both hit this function. |
| `project_assets.metadata_json` | `provider-jobs-tick` → `fileRestagedClip` in `supabase/functions/_shared/jobProgress.ts` | Today the asset only receives `derived_from` (line 474) with `method` `montage` when the variant version starts with `montage` (lines 471–473), then `footage_role: "performance"` and a confirmed sync row (lines 482–498). That is the same filing as the Montage button. |

Recipe F's asset stamp uses `derived_from.method: "silent_broll"`. It does not set `footage_role` to `performance` and it does not insert a confirmed sync row. The clip stays off the performance-take pool until he selects it.

A candidate run writes the same fields plus `status: "candidate"` and `compared_to: "<verified method id>"`, so the two files can be compared.

Fields: `method_id`, `method_version`, settings sent, override diff, the preflight acknowledgement, the deviation list, the expected cost that was shown, project id, shot id, slot, output asset id when the tick finishes. A candidate run adds `status: "candidate"` and `compared_to`.

## 9. Design for someone making a video

Mockups, desktop and phone together in each file. They use Meditate's shot list fixture `supabase/functions/_shared/fixtures/meditate-shot-list-8a8e7170.json`. Project `295ebf3f-3d92-449c-be13-e2b0f8b3fbc3`. Shot list asset `8a8e7170-33cf-463b-b62e-e66dfb01ffbd` (the id in `supabase/functions/avt-mcp/store.test.ts` and in `docs/handoffs/HANDOFF_MEDITATE_OFFICIAL_TREATMENT_IN_AVT_2026-12-07.md`). The fixture has no image bytes and no per-slot `shots.id`. The poster is the slot's own screen line. It is not a generated picture of him.

| Screen | File |
|---|---|
| New shot, outcome picker | `docs/proposals/mockups/01-new-shot.html` |
| Silent B-roll checklist, cost, one next action | `docs/proposals/mockups/02-silent-broll.html` |
| Shot reopened: latest result, processing pattern, where he left off | `docs/proposals/mockups/03-reopened-shot.html` |
| All tools, search | `docs/proposals/mockups/04-all-tools.html` |

**New shot.** Slot **A1**, status `open`, subject `fendi_performance` (that maps to `shot_type` `performance`), story "Meditating performer (intercut)", screen "He sits on the terrace, eyes closed, calm", source "take 6547 (seated)", song 0.000–1.583 s, 38 frames. He is seated, so the suggested motion is calm. Motion is a choice, not a lock. The card "Him in the scene, not rapping" is shown because the type is performance. "Change my outfit" keeps his filmed take and changes clothes. It does not generate a new picture of him. On slot X1 the suggested card is the place montage, not this one. X1 is `ai_broll`, a fight. Choosing this card there is allowed, and the checklist says the function as it works today would drop the silent clip and price $1.849.

**The checklist.** A1 has no asset marked `silent_window` in the fixture, so the card lists that as a deviation and still offers Run. Choosing the silent clip is the suggested action. Proceeding without it records the gap and continues. The price block shows the ladder, $2.219 at 4 s through $6.656 at 12 s, scaled to the reference length once one is chosen. The card is not a lock.

**Reopened shot.** Slot **B3**, status `review`, screen "Back to him chanting, a touch tighter.", built line in the fixture: `b5003359 rap_b3_v1 (6547 terrace comp, 5 Dec)`. That token is text in the list. It is not a `project_assets` id in the fixture, and the fixture has no image. The mockup says "No playable file in the fixture" instead of a play button. The processing row is the pattern for `provider-jobs-tick`. The fixture records no live job. Where he left off is status `review`.

**All tools.** Search. Unavailable tools are grey, still listed. "Him in the scene, not rapping" is available only on a performance shot. On this mockup the shot is A1, so that row is available and the Montage button is available but marked as the in-sync run. "Change my outfit" says it keeps the filmed take. Model names open on the row.

**What stays on demand.** Picture size, calm versus lively, whole body, the raw request, and the job id. The front of the card is the outcome, the deviations, the expected cost, and Run. Words like "sync loose" stay inside that details block, in a sentence: "His movement follows the silent clip loosely. His mouth is not given a separate instruction."

## 10. One path for every upgrade

**RECOMMENDATION.** A new tool or a new method enters in this order. Skipping a step is how a function ships with no page.

| Step | Where it belongs | What "done" means for that step |
|---|---|---|
| 1. Registry | A record in `VERIFIED_METHODS.md` and the same id in `verified_methods.json`. New work starts as `candidate` or `needs-confirmation`, not `verified`. | His words are quoted only if he said them. A candidate names the method it is being tested against. |
| 2. MCP | `avt_verified_method_get` returns it. If it can run, the existing caller is named (`montage-shot`, `dress-clip`, a Mac script). A new paid function is a separate Class C change. | Claude can ask for the id and get the inputs, the order, the settings, the mistakes, and the check. |
| 3. UI card | One outcome sentence on the new-shot door, or a row in All tools. | A person can open it from a project without a deep link. |
| 4. Action | The card's one next action calls that caller, or it says the step is on the Mac or in Scenario and does not pretend. | Dry run first when the function has one. |
| 5. Proof | `montage-shot` stamps the job. `provider-jobs-tick` stamps the asset with `method_id`, `method_version`, and `silent_broll` or `candidate`. | The file is on that project and that shot. Unselected. A Recipe F clip is not in the performance-take pool until he selects it. |

**Three statuses, kept separate.**

| Status | Means | Recipe F today |
|---|---|---|
| Merged | The change is on `main` | The edge function and the registry are on `main`. The card is not. |
| Deployed | Lovable **Publish** for the site, and a named edge redeploy if a function changed. Publish does not redeploy functions. | Not checked against `aivideotool.lovable.app` in this revision. |
| Verified on the live site | Someone signed in, opened the screen, and the result played from that shot. | Not done. Section 11 is the test. |

**A new model or workflow, quickly.** Add a `candidate` record that points at the current verified id (`replaces_candidate_for`). All tools shows both. The new-shot door still opens the verified card. A compare control dry-runs the same inputs through both and shows both prices on the card before anything is sent. Each candidate run carries the same stamp as a verified run, plus `status: "candidate"` and `compared_to`. He decides when the candidate becomes the default. Until that sentence is in the record, the verified card does not move.

**Where future code goes.**

| Kind | Path |
|---|---|
| Human method | `docs/_shared/VERIFIED_METHODS.md` |
| Machine method | `docs/_shared/verified_methods.json`, copied to `supabase/functions/_shared/verified_methods.json` |
| Drift check | `scripts/edit/tests/`, beside the link test |
| MCP read | `supabase/functions/avt-mcp/contract.ts` |
| Screen | `src/pages/MakeShotPage.tsx`, route `/projects/$id/make`, primary sidebar for a new shot |
| All tools | `src/pages/AllToolsPage.tsx`, route `/projects/$id/tools` |
| Caller that already exists | Left where it is. The card calls it. It is not rewritten into a new function. |

## 11. First delivery: him in the scene, not rapping

The shot screen now has the action. A press asks `montage-shot` for the plan (`dryRun: true`) and does not spend. The paid send stays off until a test budget is chosen. Publish and the edge redeploys below are still required before the published site shows it.

**The shot.** Meditate, project `295ebf3f-3d92-449c-be13-e2b0f8b3fbc3`, shot list `8a8e7170-33cf-463b-b62e-e66dfb01ffbd`, slot **A1**. Subject `fendi_performance`, which `shotTypeOf` maps to `performance`. He sits, eyes closed, take 6547, song 0–1.583 s, 38 frames, status open, nothing built. Slot X1 is the wrong proof: `ai_broll` becomes `b_roll`, the silent clip is ignored, and the price becomes $1.849. A1's own "made" line is his real seated take. Generating him there instead of placing that take is a fallback from the built-plate method. The test does not start until he says A1 is the slot, or names another performance slot that is a seated or standing hold.

**Steps, after he says to build it.** The slot and the budget below are still his to name. The preflight does not wait on a second approval once he has told the agent to run.

1. Publish the site. Redeploy `avt-mcp`, `montage-shot`, and `provider-jobs-tick`. Open the published site, signed in, Meditate, slot A1.
2. The door suggests "Him in the scene, not rapping" because A1 is performance. The card says this run is `montage-shot` with a silent reference. It is not the Montage button and it is not a place with no him. Other outcomes stay choosable.
3. The checklist names the method id, any setting that differs, and the expected cost. A missing silent marker is a deviation, not a stop. `referenceClipOf` as it works today cannot tell a rapping take from a silent one.
4. He reads the picture size, and he chooses calm or lively. Calm is suggested because he is seated.
5. He acknowledges the checklist. The call proceeds. The job stamp stores that acknowledgement and the deviation list.
6. `provider-jobs-tick` files the clip on A1, unselected, method `silent_broll`, not as a performance take. He plays it from that shot. There is no playable file for A1 in the fixture today.
7. Claude calls `avt_verified_method_get` (this tool has to be built; it is not in `avt-mcp` now) with `recipe-f-silent-broll` and the project. The tool returns the same version, the same settings, and the same advisory fields. It does not return an error that blocks `avt_call`.

**Cost to expect.** Not spent here. List from `seedanceUsd` at 720p with a reference as long as the output: **$2.219 at 4 s, $6.656 at 12 s**. About **$7** is the 12 s case. **$2.22 plus one re-roll** is a 4 s reference run twice. The invoices in the repo do not match each other (about $1.85 in the closet handoff, about $1.55 in `montage-shot/index.ts`). Showing the list figure is part of the checklist. It is not a ceiling that stops the call.

**Production changes. Each waits for him.**

| Change | Why | Class |
|---|---|---|
| Lovable **Publish** | The new-shot page, the checklist, the reopened shot, and All tools. | B |
| Redeploy **`avt-mcp`** | Add `avt_verified_method_get` and `avt_verified_method_list`. They do not exist. Their result carries the three preflight fields and an advisory. It does not refuse the later `avt_call`. The function still has no spend cap (`index.ts` line 10). This delivery does not add one. | B |
| Redeploy **`montage-shot`** | Attach the preflight (method id, deviations, expected cost) and write the acknowledgement onto the job. Do not add a refusal, a required dry run, or a price ceiling. | B |
| Redeploy **`provider-jobs-tick`** | `fileRestagedClip` must write `silent_broll` and must not file Recipe F as a performance take with a confirmed sync. | B |
| No new table | The silent-window marker and the stamp use `metadata_json` and the job settings JSON that already exist. | — |
| A new table or column | Only if he wants the stamp outside those JSON fields. | C, Lovable SQL |
| The paid call | One render. The checklist shows the list price for its length before it goes. | His budget |

`mouth_scan.py` stays a Mac check after the clip exists. The card says the clip is not finished until that scan is posted.

## Plain-language summary

He wants one way to make a shot, whether he asks Claude or opens the site. The suggested card for a performance shot is "him in the scene, not rapping." The fight slot X1 is the wrong test, because today's function would ignore a silent clip there and run the cheaper place-only job. The Montage button is a different job, one that keeps his mouth in sync. Before any paid call the site and the agent show which method they are using, what does not match the record, and what it should cost. He, or the agent he already directed, acknowledges that and the call goes ahead. Nothing in the tool refuses the call for being off the record. The note of what was acknowledged is saved with the job. The finished clip is filed on that shot and is not treated as his performance take until he picks it. A 12 second render lists at about $7. A 4 second one lists at $2.22. Putting this on the live site needs a publish and three function updates. It does not need a new database table.

## Decisions for Fendi

1. The first test shot is **A1** (seated, eyes closed, performance). X1 is a fight and the wrong type. Say A1, or name another performance slot that is a seated or standing hold. A1's list says the picture should be his real take, so say if this test is allowed to generate him there.
2. Test budget, as a number to expect, not as a gate. About **$7** is a 12 second case ($6.656 list). **$2.22 plus one re-roll** is a 4 second reference ($2.219 list, twice). The checklist shows whichever length is about to be sent. Past invoices in the repo say about $1.85 and about $1.55 for a $2.219 list price. Those two notes disagree.
3. The machine copy of the registry is a JSON file checked against `VERIFIED_METHODS.md`, not a new database table. Confirm that.
4. The job stamp is written by `montage-shot`. The file stamp is written by `provider-jobs-tick`. Recipe F is stored as `silent_broll` and stays out of the performance-take pool until you select it.
5. "What shot am I making?" is the front door for a new shot. The three montage runs are labeled as three different jobs.
6. Hero Frame, Prompt Lab, Runs, and the camera library stay in All tools. Tools that cannot run on this shot are grey.
7. A new model can sit beside the current method as a candidate, with the same stamp, until you make it the default.
8. Only you, in your own words, can mark a method verified, retired, or the new default. A call that leaves the record, including Generate image using Grok because no model was sent, or Animate the plate at 1080p, is listed as a deviation and still goes through. It is not a second approval.


