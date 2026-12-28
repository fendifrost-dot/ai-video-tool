# Verified methods

The registry of methods the repo shows as verified or approved. Keyed by shot type and task. It overrides older handoffs where they name a different tool. A video's current state stays in [`../videos/_index.md`](../videos/_index.md). Symptom fixes stay in [`../PROBLEM_INDEX.md`](../PROBLEM_INDEX.md). The order of steps for a shot with him in a generated place stays in [`../PERFORMANCE_SHOT_ORDER.md`](../PERFORMANCE_SHOT_ORDER.md).

A row is here only with a handoff, ledger, recipe, PR, the problem index, or a confirmation Fendi gave in his own words. Anything not settled is under [Needs confirmation](#needs-confirmation). A direction he gave, with no approved result yet, is under [Approved direction](#approved-direction). Nothing here is a new method.

Labels mean what [`HARD_RULES.md`](HARD_RULES.md) says they mean: **VERIFIED** (cited), **DECISION** (his words), **OBSERVED** (seen, not a pass).

## How to record an approval

Append one record. Do not mark a result approved without his words. Times are America/Chicago.

| Field | What to write |
|---|---|
| Method id | A stable slug, used as the heading anchor. |
| Status | `verified`, `approved-direction`, `needs-confirmation`, or `retired`. |
| When | Date and time CT. If the clock time was not recorded, say so. |
| His words | The exact sentence. Do not paraphrase it into a pass. |
| Where | Chat or call, and which agent heard it. |
| Assets | Clip or asset ids. If none were named, write "none named". |
| Steps and settings | Only settings from the approval or a file it cites. |
| Don'ts | What that approval forbids. |
| Proof | A repo path or a PR URL. Do not invent a path. |

Older rows below use a shorter table. A new approval uses this record, then the index count is updated in the same change.

## Before a paid call

**DECISION, Fendi, 8 Dec 2026.** Do not put a permission or a refusal in front of a paid call. No server refusal when the call does not match a row here. No required dry run. No price ceiling. No extra approval step. A hard gate stalls a directive he has already given Claude or Grok Bot.

The caller, whether the site, `avt-mcp`, or an agent, shows a checklist and then proceeds:

1. Which row in this file matches the shot type, and which method id is about to run.
2. Whether model, resolution, duration, and reference length match that row. List every difference.
3. The expected list cost for that length, including a longer reference. For Recipe F at 720p the ladder is $2.219 (4 s), $2.773 (5 s), $3.328 (6 s), $4.438 (8 s), $6.656 (12 s), from `seedanceUsd` in `supabase/functions/_shared/montagePrompt.ts`. A place montage with no reference is $1.849 at 4 s (`plan.test.ts`).

If the call is off the row, the checklist says so in words. Example: the verified method for a `b_roll` shot is the place montage, and this call is Recipe F. The caller acknowledges that, the call still goes, and the acknowledgement plus the differences are stored on the job. In `avt-mcp` those are fields or an advisory, not an error. On the site they are a card that does not disable Run.

Recipe F (`broll-with-him`) applies when the shot type is performance and a silent reference is sent. The Montage button, and `montage-shot` with no reference, are the in-sync re-shoot. `montage-shot` on `b_roll` is the place with no him, and a reference sent on that type is ignored by the function as it works today. The checklist names that. It does not add a refusal. The design is [`../proposals/VERIFIED_METHODS_IN_APP.md`](../proposals/VERIFIED_METHODS_IN_APP.md).

## Index

| Category | Entries |
|---|---|
| [Performance wardrobe](#performance-wardrobe) | 2 |
| [Creature or prop on his take](#creature-or-prop) | 1 |
| [Him placed in a scene](#him-in-a-scene) | 2 |
| [Action added while he raps](#alter-action) | 1 |
| [B-roll with him](#broll-with-him) | 1 |
| [B-roll without him](#broll-without-him) | 1 |
| [New generation](#new-generation) | 3 |
| [Camera moves](#camera-moves) | 2 (one is a front-view relief, not 3D) |
| [Recut from raw renders](#recut) | 1 |
| [Lens look](#lens-look) | 1 |
| [Someone else's likeness](#allen) | 1 |
| [Lip-sync](#lip-sync) | 1 (rejected) |
| [Upscale](#upscale) | 1 (rejected) |
| [Checks before a post](#checks) | 1 |
| [End card](#end-card) | 1 |
| [Post grade and grain](#post-grade-grain) | 1 (approved result; methods pending non-author audit) |
| [Approved direction](#approved-direction) | 3 (no result approved) |

<a id="performance-wardrobe"></a>

## Performance wardrobe

### Face-preserving clothing swap

| | |
|---|---|
| Status | VERIFIED. Approved by Fendi, 18 Oct 2026, on c033 ("make it the canonical reference for preserving my real facial performance during clothing swaps"). Second approval: c041 TENTH, 4 Nov 2026 ("C041 can pass"). |
| Tool | Higgsfield **Genjutsu** object-swap, then the offline put-back. In the tool the paid call is `avt_call` `dress-clip` (`dryRun: true`, then `false`). The final picture is `scripts/edit/body_only_swap.py`. |
| Run | [`../recipes/FACE_PRESERVING_CLOTHING_SWAP.md`](../recipes/FACE_PRESERVING_CLOTHING_SWAP.md) ("Run on a new take"). Skill: [`../../.claude/skills/avt-clothing-swap/SKILL.md`](../../.claude/skills/avt-clothing-swap/SKILL.md). |
| Settings | Conform the swap to the source, then `swap_rate.py` interpolates it to the source rate (24 Oct 2026). MediaPipe is the approved segmenter. `AVT_HEAD_ZOOM=4` when he fills the frame. Head fit off (`AVT_HEAD_FIT` is not the approved path). Leave the glasses piece out. Proof printed before encode: `max \|out-original\| on face/hair/skin: 0`. Encode libx264 CRF 16. About $0.68 per source second, 4 s minimum, then $0. |
| Verified | c033 final `5482b35b` (18 Oct; reproduce script matched it). c041 final `6f4edd50` (4 Nov). Test write-up: [`../research/results/2026-10-18-body-only-swap/BODY_ONLY_SWAP_TEST_2026-10-18.md`](../research/results/2026-10-18-body-only-swap/BODY_ONLY_SWAP_TEST_2026-10-18.md). |
| Don't | File a whole-frame Dress output as the performance picture. Region swap (the box includes his face). Face paste-back with alignment. `AVT_HEAD_FIT=1` (it morphed the hat on c041 v2). SAM 3 as the segmenter until he approves a SAM 3 put-back ([`../research/results/2026-10-23-sam3-person-masks/SAM3_PERSON_MASKS_2026-10-23.md`](../research/results/2026-10-23-sam3-person-masks/SAM3_PERSON_MASKS_2026-10-23.md)). Grok garment lanes (retired 9 and 12 Nov; [`../recipes/WARDROBE_SWAP_RECIPE.md`](../recipes/WARDROBE_SWAP_RECIPE.md)). Per-frame VTON / `switchx-restyle` as the full-length path ([`../VIDEO_SWAP_ARCHITECTURE.md`](../VIDEO_SWAP_ARCHITECTURE.md)). For a wardrobe or scene swap on a performance take, his 27 Nov split names [Scenario Alter Swap](#scenario-alter-swap) first. |

<a id="scenario-alter-swap"></a>

### Scenario (Alter) Swap mode

| Field | Record |
|---|---|
| Method id | `scenario-alter-swap` |
| Status | verified |
| When | 2026-11-26, 8:56 PM CT. The platform split is 2026-11-27; no clock time was in the confirmation. Recorded in this registry 2026-12-08 after he confirmed it. |
| His words | "Yes" and "100%" on the sweater test (face passed at 100%, wardrobe swap passed). On 27 Nov he set the split: Alter Swap for wardrobe and scene swaps on performance shots, Higgsfield for new Seedance generations and Genjutsu. |
| Where | His AVT chat. The AVT Execution Manager supplied the record; he confirmed it on 2026-12-08. |
| Assets | None named. The test was a black tee to a cream cable-knit sweater. |
| Steps and settings | Seedance 2.5 via Alter (Scenario) Swap mode, on the source take. 480p draft first. The test was 6 s at 480p, 198 credits. The draft came back about 5% fast (137 frames for 144). Retime it evenly to the source frame count before the original audio goes on, and before any 1080p or 4K render. Mouth-sync must pass: the test scored 0.90 against a 0.60 pass mark. He confirms a 100% face identity check. A rapping shot runs only when both checks pass. |
| Don'ts | Do not alter his footage, his cuts, or the song audio. Do not AI-upscale him. If the face identity check fails, composite his original face pixels back. Do not use this as the action-edit route: that pass is Higgsfield `seedance-2.5-edit` ([Alter action](#alter-action)). `docs/alter/METHOD.md` still says AVT does not call the Scenario MCP. This approval is of the Scenario tool, not of an AVT button. |
| Proof | [PR #534](https://github.com/fendifrost-dot/ai-video-tool/pull/534), the Alter handoff. The 30 Nov reference page is not the proof: [`../recipes/AVT_METHOD_Seedance_V2V_lipsync_and_50mm_lens_match.md`](../recipes/AVT_METHOD_Seedance_V2V_lipsync_and_50mm_lens_match.md). |

<a id="creature-or-prop"></a>

## Creature or prop on his take

### Genjutsu object-swap, swap frame as the base, only his face put back

| | |
|---|---|
| Status | VERIFIED for the steps. Fendi, 12 Nov 2026: "Just like in the clothing swap we only replace my face pixels and not the body" and "we know that the pipeline works". The recipe header still says his verdict on the Hyenas result is to come. A "Perfect" the next morning is the dark-key leg fix, and a later line the same morning still saw flicker on the edges and shoes. See [Needs confirmation](#needs-confirmation). |
| Tool | `avt_call` `proxy-provider-call` → Control Center `video-providers-higgsfield-model`, `mode: "video_to_video"`, `modelVariant: "genjutsu-object-swap"`, `resolution: "720p"`. Put-back: `body_only_swap.py --base swap`. |
| Run | [`../recipes/CREATURE_OR_PROP_SWAP_ON_HIS_TAKE.md`](../recipes/CREATURE_OR_PROP_SWAP_ON_HIS_TAKE.md). |
| Settings | Window at least 4 s, cut once, 720p send and the working copy from the same frames. `AVT_HEAD_ZOOM=3` on a full-body frame (2 of 96 faces found without it; 96 of 96 with it). The in-set build also passed `--hat-gap-fill off` ([`../handoffs/HANDOFF_GROKBOT_HYENAS_PERFORMANCE_IN_SET_2026-11-13.md`](../handoffs/HANDOFF_GROKBOT_HYENAS_PERFORMANCE_IN_SET_2026-11-13.md)). One Gemini reference still of the creature in the pose and size it holds in the take. $0.681 per second. He approves the swap before the put-back. |
| Verified | Hyenas verse, 12 Nov 2026, poodle on a rope → hyena on a chain, steps 1 to 4. The pose gate is his 13 Nov line: the swap must move like the animal it replaces, checked side by side before any put-back. |
| Don't | Composite the original him over the swap (two ropes). Cut the creature out and lay it on the take. Judge the swap from stills. A bigger creature covering him (legs flickered). Hold, freeze, or flow-carry the matte. |

<a id="him-in-a-scene"></a>

## Him placed in a scene

Two placements that keep his real pixels. A wardrobe or scene swap that redraws a performance take is [Scenario Alter Swap](#scenario-alter-swap), not restage. Restage is not an approved production method ([`../recipes/DRESS_AND_INSERT_WORKFLOW.md`](../recipes/DRESS_AND_INSERT_WORKFLOW.md)).

### His real take in a built, moving plate

| | |
|---|---|
| Status | VERIFIED on one shot. Fendi, 3 Dec 2026, Meditate shot 1 c16: "from my eye this is ready." |
| Tool | Offline on the Mac Studio (Blender 5.3 and the `integrate` scripts). Not in this repo yet. The plate's people are a Seedance video of the approved still. His pixels are relit, not redrawn. The shot screen can queue the relight and grade as a $0 silent review draft: [`../../workers/blender/README.md`](../../workers/blender/README.md). |
| Run | [`../recipes/HIS_TAKE_IN_A_BUILT_PLATE.md`](../recipes/HIS_TAKE_IN_A_BUILT_PLATE.md). Meditate detail, read before any step: [`../videos/meditate/build/README.md`](../videos/meditate/build/README.md) and [`../videos/meditate/build/01_THE_CHAIN.md`](../videos/meditate/build/01_THE_CHAIN.md). |
| Settings | Read every target off the plate. Scale 0.9 on that shot (his number). Lens blur f/11 in `comp_scene.py`, not a look f-stop (f/4). Light wrap 0.15. One grain pass, last, from his take. Sun 4 degrees wide, shadow at 0.28 of lit (his Director's look on that shot). Re-read the plate for the next shot; do not copy the numbers blindly. |
| Verified | Asset `51480f42`, 8 s, 2160×3840, song 16.886–24.886. Handoff [`../handoffs/HANDOFF_MEDITATE_AFTER_C16_LOCK_2026-12-03.md`](../handoffs/HANDOFF_MEDITATE_AFTER_C16_LOCK_2026-12-03.md). |
| Don't | A redraw of his face. AI upscale of him or of the composite. A 2D blend over a stretched 1080p plate (the 8 Dec miss on cameras 6550 A2 and B4/B5). Post the `face_check.py` sheet when the picture is his real take (Fendi, 7 Dec: "Why are you checking for my face this is my actual footage"; [`../videos/meditate/build/09_CHECKS_AND_POSTING.md`](../videos/meditate/build/09_CHECKS_AND_POSTING.md)). |

### His real take in place of a generated him

| | |
|---|---|
| Status | VERIFIED as the route he asked for on c044, 23 Oct 2026: "just use my leg on wall performance shot in place of seedance generated performance shot." |
| Tool | Matte both (Fal through Control Center), then `scripts/edit/replace_him_in_clip.py`. |
| Run | [`../recipes/FACE_PRESERVING_CLOTHING_SWAP.md`](../recipes/FACE_PRESERVING_CLOTHING_SWAP.md) ("Putting the dressed real him into a generated scene"). |
| Settings | Segments name the frame ranges and anchors. Cutaways stay the montage's. |
| Verified | Result `21b9b341` on c044. Ledger rows 164–175, cited by that recipe. |
| Don't | Treat the YSL showroom composite `8a527bab` as approved. The recipe says it awaits his eye. Kling image-to-video room motion was rejected 19 Oct ("looks AI generated and antithetical to our whole approach"). |

<a id="alter-action"></a>

## Action added while he raps

### Seedance 2.5 video edit, draft conformed, face judged by him

| | |
|---|---|
| Status | Passed once. Not a blanket approval. Fendi, 26 Nov 2026: "the face redraw as generated looked clean. That's definitely a pass." 27 Nov: the wording timing was accurate. His limit: "This is a short clip." |
| Tool | Higgsfield `seedance-2.5-edit` (`bytedance/seedance-2.5/video-edit`) via `avt_alter_plan` then `avt_call`. AVT does not call the Scenario MCP. Conform and score: `scripts/alter/run_draft.py`. |
| Run | [`../recipes/ALTER_ACTION_ON_A_RAPPING_TAKE.md`](../recipes/ALTER_ACTION_ON_A_RAPPING_TAKE.md). Design: [`../alter/METHOD.md`](../alter/METHOD.md). Record: [`../alter/TEST_2026-11-26.md`](../alter/TEST_2026-11-26.md). |
| Settings | Preset `action`. Cut from the 4K original, constant 24 or 30 fps. Draft at 480p. The clip comes back about 7% fast: conform before scoring. Mouth timing at least 0.65 within 1 frame. Full resolution (720p or 1080p) is a new render after his pass, not an upscale. List about $0.14/s at 480p and $0.79/s at 1080p ([`../recipes/README.md`](../recipes/README.md)); the test page has the per-second readings. |
| Verified | Meditate `IMG_6550` 0:40–0:44. Assets `f87ceffe` (raw draft), `d252fa41` (comparison). |
| Don't | The edit wording on `seedance-2.5-reference`, `montage-shot`, or any reference-to-video endpoint (refused, request `01a21ac7`, 26 Nov). Lay his face back on this action redraw (`track_mouth.py putback`): "The face was warping on clip 3." That failure is this action draft, not the Scenario Swap identity rule. Score the draft as delivered. A side-on or low take (the tracker cannot read it). fal for this edit. Scenario Swap is a different verified method (wardrobe or scene). This action pass was rendered on Higgsfield. |

<a id="broll-with-him"></a>

## B-roll with him

### Recipe F: silent real footage, face exact, mouth at rest

| | |
|---|---|
| Status | VERIFIED. Fendi, 27 Oct 2026, on stiffness tests A–F: "F is the best", then "Proceed". Generating him in actions he never filmed is approved: c026 `081a4ddf`, c033 `20b8c185`, c039 `d90d6f29`, all "PERFECT!" (6 Nov). |
| Tool | `avt_call` `montage-shot`. Seedance 2.5 reference-to-video through Control Center, Higgsfield. |
| Run | [`../recipes/BROLL_WITH_HIM_STILL_MOUTH.md`](../recipes/BROLL_WITH_HIM_STILL_MOUTH.md). |
| Settings | 720×1280, 4 s minimum. `sync: "loose"`. `motion: "calm"` or `"lively"`. `mouth` omitted (a silent reference sets `mouth: "silent"`; `mouth: "still"` is refused with `sync: "loose"`). Face pictures are the default `@Image2…`. `@Video1` is a silent window of him not rapping. `dryRun: true` first. Lines at most 1,200 characters. $2.219 list per 4 s at 720p with a reference clip. Check with `mouth_scan.py` before anyone looks. |
| Verified | Ledger 198 (the F approval). Windows and shot ids are in the recipe. `whole_body` framing is in the tool and has not been run on a paid render. |
| Don't | A rapping take as `@Video1`. A generated still of him, or text-to-video, as the face. A written face beat (smile, word, glance). Generated lip-sync. `grok-broll-proxy` and `grok-imagine-video*` for this job. |

<a id="broll-without-him"></a>

## B-roll without him

### Montage of the place and its people

| | |
|---|---|
| Status | DECISION, Fendi, 17 Oct 2026, after the Oak Street intro ("The intro is perfect"). The workflow page is the method for a shot he is not in. |
| Tool | `montage-shot` / `avt_montage`. Seedance. |
| Run | [`../recipes/MONTAGE_MUSIC_VIDEO_WORKFLOW.md`](../recipes/MONTAGE_MUSIC_VIDEO_WORKFLOW.md) step 7, b-roll row. |
| Settings | Lines required. No close-up of shoes or feet. About $1.85 per 4 s. One render per shot, at least 4 s. Cuts on the song's beats. |
| Verified | The 17 Oct decision and the first-half boards that used it. The performance row of that same step (a generated him, mouth in sync) is superseded (5 Nov). |
| Don't | One render across several shots. The in-sync performance montage. |

<a id="new-generation"></a>

## New generation

The model is picked with him while the video is mapped (Fendi, 8 Dec 2026). Sends on an approved map do not wait for a per-generation ask. A shot whose model is not on the map goes back to him. No tool hard-codes the choice. Policy home: [`HARD_RULES.md`](HARD_RULES.md).

### Photoreal still

| | |
|---|---|
| Status | DECISION, two scopes. Do not collapse them. |
| Meditate | Gemini in his Chrome, on his plan. Fendi, 5 Dec 2026: "You should be using higgsfield api and all image generations get built in browser using my Gemini subscription." Recorded as the route in use: [`../videos/meditate/build/10_GENERATED_SHOTS_AND_SENDS.md`](../videos/meditate/build/10_GENERATED_SHOTS_AND_SENDS.md). |
| Any other video, until its map says otherwise | Gemini `gemini-nano-banana-2.1` via `world-still-proxy`, `model` named on every request. That is the row [`HARD_RULES.md`](HARD_RULES.md) still carries, including after the 8 Dec mapping edit. Omitting `model` runs Grok. |
| Don't | Grok for a still that must look like a photograph. A still with people standing where he will stand. The plate-realism prompt's second set was not posted for his judgement ([`../recipes/PLATE_REALISM_PROMPT.md`](../recipes/PLATE_REALISM_PROMPT.md)). |

### Animate a still, or a generated clip of a place or a fight

| | |
|---|---|
| Status | VERIFIED in use on YSL and on Meditate (build book, 7–8 Dec). |
| Tool | Seedance through `avt_call` `montage-shot` → Control Center → Higgsfield. "Animate the plate" is the storyboard control for a plate. |
| Run | [`../videos/meditate/build/10_GENERATED_SHOTS_AND_SENDS.md`](../videos/meditate/build/10_GENERATED_SHOTS_AND_SENDS.md). Order step 3: [`../PERFORMANCE_SHOT_ORDER.md`](../PERFORMANCE_SHOT_ORDER.md). |
| Settings | Dry run, read to the last word. On Meditate every send writes the light in the action text. `continuous` mode otherwise appends YSL's dusk line (`continuousPrompt.ts`). Fights: a verb per figure, no lockstep, no blood, under 1,200 characters. The connector balance is not the gate. |
| Don't | `grok-broll-proxy` and `grok-imagine-video*` for a photoreal clip. A still used as the plate (Hyenas; Meditate's eight paid generations). Kling as a production route since 12 Nov: the storyboard's Animate control still sends `kling-2.5-turbo-pro-i2v`, and using it is his call ([`../PERFORMANCE_SHOT_ORDER.md`](../PERFORMANCE_SHOT_ORDER.md) tool-gap note). |

### Fantasy, virtual reality, surreal

| | |
|---|---|
| Status | DECISION, Fendi, 8 Dec 2026: Grok is the tool for that look, and is not the tool for realism. No recipe records a delivered fantasy shot as approved, so there is no model id or setting to copy. The map for that video names the Imagine surface. Billing: [`GROK_LANES.md`](GROK_LANES.md). |
| Don't | Treat the May 2026 production-media page as permission to ship a photoreal Grok clip ([`../grok_api_status.md`](../grok_api_status.md)). |

<a id="camera-moves"></a>

## Camera moves

### Crane and lens inside the Meditate set

| | |
|---|---|
| Status | VERIFIED on the locked Meditate shots. A rap shot is not a static frame and not only a flat zoom. |
| Tool | Blender, `terrace_set2.py`: `--rise --push --side` in metres, `--tilt` in degrees, `--pan`, sine ease, or `--ease linear`. The same move on the scene pass, the depth pass, and his card. The shot screen can queue the scene and depth passes as a $0 silent review draft: [`../../workers/blender/README.md`](../../workers/blender/README.md). |
| Run | [`../videos/meditate/build/06_CAMERA_MOVES.md`](../videos/meditate/build/06_CAMERA_MOVES.md). |
| Settings | Locked examples: shot 1 c16, rise 0.30, push 0.22, side 0.05, tilt −6, pan 0.6, sine, 192 frames, 4K. S05, lens zoom 1.12 to 1.07. Ending Z1, push 0.08, side 0.025, linear. Proven range: rise or drop about 0.3 m, push 0.22 m, side 0.05 m, tilt 6°. A bigger change of view is a cut. Lens zoom 1×–2.2×. Punch-in is a lens zoom with no travel. |
| Verified | Those locked shots, 3–4 Dec 2026, and his crane directions of 28 Nov–5 Dec, quoted on that page. |
| Don't | The 5 Dec rap chain that passed no crane flags (he called the frames tiny). A layered still that travels at 2× (it tears). The fal Seedance camera-move planner as a send: it builds a body and sets `submit: false` ([`../camera-moves/FAL_SEEDANCE.md`](../camera-moves/FAL_SEEDANCE.md)). The ranges in this row are what those locked shots used. They are not a cap on a later shot. See [no baked crane rules](#no-baked-crane-rules). |

<a id="subject-3d-on-crane"></a>

### His front-view relief on a crane move (recorded on 9 Dec 2026 as a '3D subject')

**Correction, 10 Dec 2026.** This record was written on 9 Dec 2026 under the heading "Him as a 3D subject on a crane move", and the tool was named a "3D subject". It is not 3D. It is his front take laid on a measured depth profile, with his head one flat plane. It has no pixels for his sides or back, so the camera cannot go around him. An arc test on Meditate shot B1 (AVT job `1399e6ea`, a $0 preview, 10 Dec 2026) measured the limit: clean to about 12° of sideways camera travel (0.30 m at 1.37 m); his robe smears from about 17° (0.40 m); the terrace set, which is one still on a depth mesh, ends at about 25° (grey from 0.55 to 0.60 m of side travel with the aim lock on). Fendi, the same hour: "If im a 3D model we should be able to go around my head completely without anything giving." Then, 10 Dec 2026, about 2:45 AM CT (the clock is approximate): "We need to stop taking the quick approach and do things right. We should be building out the entire 3D set for the entire palace and terrace and it probably didn't warn about the move leaving the set because the set should be complete. No more shortcuts or halfway renders. We need full 3D performance built. I never asked for just a front view with depth I asked for 3D and was told we had 3D. Whatever was recorded as 3D build inside AVT skill needs to be labeled something else and when we build out full 3D render that skill needs to be recorded and the standard workflow going forward. A director would not settle for front with depth for a movie shot and the regular practice for blender builds is building the entire set out in actual 3D with character and camera motion and then Generating what needs to be generated if anything." The tool is now named a front-view relief wherever a person or an agent reads its name. The identifiers keep the old name (the method `subject-3d-build`, the table `subjects_3d`, the `subject3d_*` fields, the tool `queue_subject_3d_build`, and this record's own id), because saved shots and job rows depend on them. His words of 9 Dec in the table below are kept exactly as he said them; where he says "the 3D card" he is speaking of this relief. The standard he set is the full 3D build: [`full-3d-set-and-performer`](#full-3d-set-and-performer) under Approved direction.

| Field | Record |
|---|---|
| Method id | `subject-3d-on-crane` |
| Status | verified on one shot on previews AS A RELIEF, for moves that stay near the front view. It is not the standard for performance shots: the standard is the full 3D build, see [Approved direction](#full-3d-set-and-performer). The full-size file of the move he picked had not been judged when this was written. |
| When | 2026-12-09. 6:36 PM CT on the first full-size render: "The motion is good", with one fault (the floor behind his head). 7:29 PM CT on a corrected preview: "That crane close up looks amazing". 7:32 PM CT, asked which of two previews: "Small rise". 7:41 PM CT: the last sentence under His words. |
| His words | "That crane close up looks amazing." Then, on the flat card against the relief (named the 3D subject at the time): "I don't think the 2D card did not look good. We had to do so much to get it to actually look halfway correct, but it still never looked fully right. And the only render that actually looked perfect like my actual footage was the 3D card." Earlier the same day, on the first preview of the relief: "There shouldn't be any warping of my head." |
| Where | Chat with Claude, the session that built the tool. |
| Assets | Meditate shot T1 `438c8d59` (song 24.9 to 32.9 s), in the archived video "The hall fight". Front-view relief `8bfd443f` (a row of `subjects_3d`). Jobs on `edit_renders`: preview `e1da1358` (the small rise he picked), preview `71667656` (low start; "The other one was good too but it had pixelation above my head"), full-size `388dbfb6` (the first move, floor behind his head), full-size `077ea468` (the small rise, not judged). Each job row holds the move it rendered. |
| Steps and settings | Build the relief once per performer per video (Setup page, "Front-view relief", or `queue_subject_3d_build`; the section was labelled "3D subject" until 10 Dec 2026). On the shot's crane switch on "Front-view relief, optional" and name the one to use. His head is one flat plane (`subject3d_head`, [PR #619](https://github.com/fendifrost-dot/ai-video-tool/pull/619) and [PR #620](https://github.com/fendifrost-dot/ai-video-tool/pull/620)). The move he picked on T1: push 1.3 m, lens zoom 1 to 2, rise peaking at 0.099 m at frame 94 and ending at −0.012 m, the aim lock was saved on at x 0.5, y 0.45 and did not act on this keyed move's renders (measured on job `b8a96ee0`, the same move: his face at 0.46 across, 0.55 down on frame 1 and 0.42, 0.64 on frame 100, while that job's log printed `LOCK_VIEW frame 100 x 0.5000 y 0.4500`; a keyed move discarded the lock until the fix of 10 Dec 2026, `WORKER-LOCK-1`). To get the picture he judged, render that move with the lock off. His picture stays the take's own pixels. Run: [`../../workers/blender/README.md`](../../workers/blender/README.md), "A front-view relief". |
| Don'ts | Do not lift the camera far above the height his take was filmed from while it is close to him. On T1 the first move rose 0.66 m at about 1.85 m from him, and the paving sat behind his head ("the floor looks like it's right behind my head, and that shouldn't be the case"). Do not let his head bend with the depth. Do not call this 3D, and do not plan a move that goes round him on it: on B1 it was clean to about 12° of sideways travel and his robe smeared from about 17° (job `1399e6ea`). Do not read this as a pass of the finished shot: the files are silent crane drafts, not through relight, grade, lens or grain. The switch stays per shot and off by default in the tool; no framing rule is baked ([no baked crane rules](#no-baked-crane-rules)). |
| Proof | This record, his words in chat on 9 Dec 2026, and the job rows named above. The correction: his words in chat on 10 Dec 2026 and job `1399e6ea`. |

**Second shot, 11 Dec 2026: the two wide slots of Meditate scene 1 as one shot.**

| Field | Record |
|---|---|
| Method id | `subject-3d-on-crane` (the same method, a second shot) |
| Status | verified, as a relief, for a move that stays in front of him: on the preview, and then on the full-size file (job `6be49520`). |
| When | 2026-12-11, 7:40 PM CT (the preview). 2026-12-11, 8:39 PM CT (after the full-size file was posted). |
| His words | "I like it" (the preview). "I said I like it" (after the full-size file was posted and the agent asked again whether it should replace the two wide slots). |
| Where | Chat with Claude, on the preview posted with the song, alone and inside the scene 1 review cut. Earlier the same evening, on the two locked wide slots: "there shouldn't be two cuts for the same wide shot ... Make it just one shot and use the camera crane to create the movement" ([`../rules/NEVER_SMALL_IN_FRAME.md`](../rules/NEVER_SMALL_IN_FRAME.md)). |
| Assets | Shot B6 `4b012985` of "Official treatment 2026-12-07", song 14.38 to 22.79 s, 202 frames. Preview job `e0469a28` (silent file asset `0607aead`, song copy `10f98f4d`). Review cut `8aa92a90`. Front-view relief `8bfd443f`. Full-size job `6be49520`: silent file asset `632e6a32` (2160 by 3840, 202 frames), song copy `08e45ebe`. In the official cut `c2c518f8` it is the B6 clip, frames 345 to 547; the C1 clip is switched off, not deleted. |
| Steps and settings | The T1 move above, its 65 keys stretched from 192 to 202 frames, aim lock off, camera row 926. His foreground frames are the locked shots' own (S05 frames 1 to 60, then c16 frames 1 to 142, one continuous take), and the moving scene frames are joined the same way. The move is saved on the shot row. |
| Don'ts | Do not ask him again once he has approved a draft: the full-size render of the same thing goes into the cut and the record (his second line answers a question that should not have been asked). The agent's notes on the full-size file, which he did not ask to change: his face is soft and his left ear smudged at the close ending (his take shown at about twice its size), a monk's head sits above his on the last frames, and the cushion has a pale gap above its shadow on the first frames. The locked files `e712164e` and `51480f42` are kept. Do not copy the move's numbers onto another shot as a rule ([no baked crane rules](#no-baked-crane-rules)). |
| Proof | This record, his words in chat on 11 Dec 2026, and the job rows named above. Ledger: [`../LEDGER_MEDITATE_2026-11-26.md`](../LEDGER_MEDITATE_2026-11-26.md), 11 Dec rows. |

<a id="recut"></a>

## Recut from raw renders

### One encode from the raw renders; copy a locked shot's packets

| | |
|---|---|
| Status | VERIFIED. Meditate ending, build 3 draft 2, 4 Dec 2026. Fendi: "It's perfect." |
| Tool | ffmpeg and the Studio scripts in `ending_b3/` (`build_b3_frames.py`, `build_b3_grade.py`, `build_b3_encode.py`, `check_b3.py`). Not in this repo. |
| Run | [`../recipes/RECUT_FROM_RAW_RENDERS.md`](../recipes/RECUT_FROM_RAW_RENDERS.md). |
| Settings | Decode and encode with ffmpeg, `-sws_flags accurate_rnd+full_chroma_int+bicubic`, once. Locked stretch: concat demuxer, `-c copy`, inpoint on a keyframe. Proof: decoded frames differ by 0, audio packet md5 equal. In-between frames (`minterpolate`) only on slow stretches. A prop key is one fixed hue, chroma, and lightness per shot, and it never touches him. |
| Verified | Build 3 colour offset 0.10 / 0.02 / 0.09. Repeated frames 41 before, 0 after. |
| Don't | A second read-then-encode. Re-encoding a locked shot "at high quality". Grading the drift away. Frame repeats. In-between frames on fast action (the arm smeared, the staff ghosted). |

<a id="lens-look"></a>

## Lens look

### Phone shoot card, then a deterministic lens on a finished clip

| | |
|---|---|
| Status | VERIFIED as a look he accepted. Fendi, 25 Nov 2026, Hyenas close-up, 85 mm f/1.8: the one-plane blur "looks right"; the depth map "looks right and it's not a matter of preference". |
| Tool | `scripts/edit/shoot_guide.py` before the shoot. `scripts/edit/lens_look.py` last on a finished clip. $0. |
| Run | [`../recipes/LENS_LOOK.md`](../recipes/LENS_LOOK.md). |
| Settings | Both modes stay available. Pick per song. This does not change perspective. It is not a Seedance re-photograph. |
| Don't | Spend credits on METHOD A or METHOD B in [`../recipes/AVT_METHOD_Seedance_V2V_lipsync_and_50mm_lens_match.md`](../recipes/AVT_METHOD_Seedance_V2V_lipsync_and_50mm_lens_match.md). That page is a reference. It is not proven on his footage. |

<a id="allen"></a>

## Someone else's likeness

### Allen

| | |
|---|---|
| Status | Listed as proven in [`../PROBLEM_INDEX.md`](../PROBLEM_INDEX.md). |
| Tool | A still from his photo: clothes-only Gemini edit, then `scripts/edit/still_face_putback.py`. In a scene: the whole head, `AVT_FACE_EXACT`. |
| Verified | Assets `34bd95ac`, `077a3515`, as named in that row. |
| Don't | The default face mode. |

<a id="lip-sync"></a>

## Lip-sync

### The lip-sync tool that failed is not a method

The rule on one page: [`../rules/LIP_SYNC.md`](../rules/LIP_SYNC.md).

| | |
|---|---|
| Status | Rejected: `lipsync-shot` (`fal-ai/sync-lipsync/v2`, a mouth repainted from the song's audio). Fendi, 17 Oct 2026: "a lot of the lip sync footage alters my face and looks crazy" (all 21 clips marked unusable). Amended 25 Nov 2026: a redraw is judged by the result. **Scoped by Fendi, 10 Dec 2026, about 7:30 AM CT, chat with Claude:** "My lip rule should be specifically to lip sync tool that doesn't work not a vague rule. We use scenario lip sync which works and face put back on generated performance shots already". So the rejection is of that tool, not of every lip sync: [Scenario Alter Swap](#scenario-alter-swap) and the face put-back on a generated performance shot are in use. |
| Don't | Run `lipsync-shot`. Invent mouth shapes from a still plus the song with that tool. Read this row as a ban on Scenario's lip sync or on a generated performance shot with his face put back. METHOD A (Seedance video-to-video "lip-sync hold") until he says go in his own words. The 28 Nov public X example is not a test on his footage. Call the Alter pass "lip-sync" and then lay his face back on it. |
| Where a mouth is allowed | His real take. Recipe F with the mouth at rest. A generated performance shot through Scenario's lip sync or with his face put back, judged by him on a draft. `mouth_scan.py` on every generated clip of him that is meant to be at rest. A talking lookalike is a reject (c013). |

<a id="upscale"></a>

## Upscale

### Do not AI-upscale him

| | |
|---|---|
| Status | Rejected as a finishing step. Repeated in the Meditate standing rules (6 and 7 Dec handoffs), in [`../recipes/HIS_TAKE_IN_A_BUILT_PLATE.md`](../recipes/HIS_TAKE_IN_A_BUILT_PLATE.md), and in the problem index ("AI upscaling of him"). |
| What to do instead | Shoot and composite at the plate's real size. Bring a soft scene up by carrying detail from the sharp still (built-plate step 6), not by an upscaler. A higher Alter resolution is a new render. |
| Don't | An AI upscaler on him or on the finished composite. `cv2.resize` of a 1080p plate to 4K as a stand-in for the built set (8 Dec). Treat Lanczos upscales inside `plate4k_v1` as an approved method; the grade handoff only notes that G3, G5, and P_pickup were upscaled that way. |

<a id="checks"></a>

## Checks before a post

| Check | Script | When |
|---|---|---|
| Face next to his pictures | `scripts/edit/face_check.py` | A generated face, or a redraw. Not posted for his real Meditate take (7 Dec). |
| Mouth moving | `scripts/edit/mouth_scan.py` | Every generated clip of him. Moving means mean > 0.08 and spread > 0.03. |
| Put-back proof | `body_only_swap.py` printout | Must be 0 on face, hair, and skin. |
| Seam and hat | `ring_flicker.py`, `hat_geometry.py` | Every put-back, against the original's own numbers. |
| Matte | `matte_stability.py` | Any changed matte, bottom region included. |
| Shot rules | [`../SHOT_RULES.md`](../SHOT_RULES.md) | Said in the post. |
| Delivered cut | build skill §6 | Frames, audio, PSNR, mouth scan. [`../../.claude/skills/avt-music-video-build/SKILL.md`](../../.claude/skills/avt-music-video-build/SKILL.md). |

One change per pass. The symptom row's tool is used unchanged ([`../PROBLEM_INDEX.md`](../PROBLEM_INDEX.md)).

<a id="end-card"></a>

## End card

### Ursa Hause animated logo card v1

| Field | Record |
|---|---|
| Method id | `ursa-hause-card-v1` |
| Status | verified |
| When | 2026-12-04, 11:32 PM CT ("I love it"). 2026-12-07 he said to add it at the end of Meditate; no clock time was in that sentence. Recorded here 2026-12-08 after he confirmed the approval. |
| His words | "I love it." On 7 Dec: add it at the end of Meditate. |
| Where | The 4 Dec line and the 7 Dec line were supplied by the AVT Execution Manager. He confirmed the approval on 2026-12-08. The 7 Dec handoff already names the card: [`../handoffs/HANDOFF_MEDITATE_OFFICIAL_TREATMENT_IN_AVT_2026-12-07.md`](../handoffs/HANDOFF_MEDITATE_OFFICIAL_TREATMENT_IN_AVT_2026-12-07.md). |
| Assets | None in this repo. Built by `render_ursa_card.py`, from the logo's own pixels, at $0. The script is not in this repo. Files are on the bot box at `/workspace/brand/ursa_hause/animated_v1/`, with backups on the Mac and the T7. Do not invent a repo path. |
| Steps and settings | Variants: 9:16 at 720×1280 and 1080×1920, plus 16:9 at 1920×1080. Each has a hit version and a quiet version. Every file is 3.5 s, 84 frames at 24 fps, H.264. Mosaic tiles lock at about 1.3 s, then a gold glint, a blur-to-sharp wordmark, about a 1 s hold, and a fade to black. The hit version has a whoosh and a soft hit at 1.32 s, at −18 LUFS. The quiet version has a silent track. |
| Don'ts | End of every new video. Hit by default. Quiet where the audio does not fit. Meditate uses quiet, after the last shot, with no song under it. Already-locked videos stay as they are unless he says otherwise. |
| Proof | His 8 Dec confirmation of the 4 Dec and 7 Dec lines. The standing mention is the 7 Dec handoff above. |

<a id="post-grade-grain"></a>

## Post grade and grain

### Meditate cut 16: v3d vintage HK grade with balanced HK grain, cards clean over the grain

| Field | Record |
|---|---|
| Method id | `meditate-cut16-v3d-grain-final` |
| Status | approved result (the finished cut 16). The methods used are **pending non-author audit** and are not approved skills; see below. |
| When | 2026-12-15, 11:55 AM CT. |
| His words | "love it just watched in on the big screen it's perfect" |
| Where | AVT Execution Manager chat, sent from the Mac Studio. |
| Assets | AVT project_assets: 1080x1920 review `1128b39b-4f16-4375-8836-015e5f7699d2` (uploaded to Storage, sha256 `09b31f8e3c4134c203c2c50574d4778ced613b5e18a418e6aaf45954dc624032`); 4K master `7b402f20-666c-4640-86ed-cd361b107aa1` (record only: Storage refused the 2.57 GB upload with 413). Files: `MEDITATE_cut16_v3d_grain_cards_clean_master_4K.mp4` (sha256 `c4c80ae1d59aff2a6b2e806c9943959a05457a9e32efcb13bce567ad8fa17294`) and `MEDITATE_cut16_v3d_grain_cards_clean_review_1080x1920.mp4`, on the Mac Studio in `~/meditate_v7/final_grain_v3d/`, copied to iCloud `Ursa Hause/Fendi Frost/Meditate/Final/` (size and sha256 matched). 3928 frames, 163.667 s, song from 0. |
| Steps and settings | Grade: locked v3d (`graded_v3d_bal`), vintage 1970s HK look, no further edits (his 9:04 AM CT: "No more edits on the video just focus on grain"). Grain: `hk_grain_balanced.py` as the last pass, picture frames only, seeded by timeline frame. Main segment A3.0 (his pick, 15 Dec 12:46 AM CT: "Light is the grain strength I picked I think it was 3.0 I believe"); c003 at A1.45; frames 0-119 under Title B at A3.0. Target about 0.72 hp_Y (720p-equivalent); measured on the master, main segment 0.721, c003 0.776. Cards composited over the grain through their own alpha, so they stay clean: Title B v1 (frames 0-119), ink D1 侵 INVASION (tl 1714-1740), ink F1 圍 THE RING (tl 2709-2761). Ursa Hause card c074 byte-identical, no grain. |
| Don'ts | Do not change the locked v3d grade, joins, cuts, audio or punch haze of this final. Do not grain the Ursa Hause card. Do not treat the methods below as approved skills until a non-author audit passes. |
| Proof | His words above; the AVT asset rows above. |

**Pending non-author audit** (not registered as approved skills):

- NLM balance (title-card denoise / c003 balance)
- HK grain (`hk_grain_balanced.py`)
- Look (vintage HK look, v3d grade)
- Luma toe
- Neighbour cap
- Cards-over-grain composite (cards restored over the grain through their own alpha)

<a id="approved-direction"></a>

## Approved direction

He set the direction. No result has been approved. Do not file a grade, a LUT, a master, or a 3D build as passed.

<a id="no-baked-crane-rules"></a>

### No baked rules on a crane move

| Field | Record |
|---|---|
| Method id | `no-baked-crane-rules` |
| Status | approved-direction |
| When | 9 Dec 2026, about 1:39 AM CT. The clock is the chat timestamp converted from UTC. |
| His words | "Are you hard coding specific rules to lock my face on zoom ins? Because we want maximum flexibility with camera moves and tools every video and scene is dynamic and calls for different moves." Then: "Yea because I may want the camera to move past my face and move around to transition into the next scene." Then: "Just make sure we don't hard code specific rules for dynamic instances." |
| Where | Chat, turns t806u, t807u, and t808u. |
| Assets | None named. The note was about the crane on shot T1, not an approval of a clip. |
| Steps and settings | An aim lock, a keep-inside-the-set report, a measured card point, and an exit carried into the next shot's start are optional and off until that shot asks. A leaves-the-set line is a warning. It does not change the move and it does not stop the job. |
| Don'ts | Do not bake a framing target, a zoom, a rise cap, or a distance. Do not pull the camera back onto him. Do not treat the locked c16 ranges as a limit on another shot. Do not turn an aid on because a close-up is on. |
| Proof | This record. The code change is the PR that adds it. |

### Plate grade, Blender plate to the fight B-roll

| Field | Record |
|---|---|
| Method id | `plate-grade-fight-broll` |
| Status | approved-direction |
| When | 2026-12-06, voice call, about 5:07 PM CT (the handoff's clock). |
| His words | Grade the Blender background plate down to the fight B-roll's soft, natural palette. The handoff is the written order. No sentence of his was recorded as a pass on a graded file. |
| Where | Voice call. Written up by the AVT Execution Manager in [PR #568](https://github.com/fendifrost-dot/ai-video-tool/pull/568). |
| Assets | None for a graded result. The anchor is the fight B-roll. The current 4K build named in the handoff is `plate4k_v1`. |
| Steps and settings | Lower saturation and brightness, including black level and highlight roll-off. Match colour balance and hue to the fight clip. Softening the plate slightly is allowed. No sharpening, no local contrast, no clarity. Apply the grade to the plate layer before the comp, never after it lands on him. |
| Don'ts | Do not touch his performance footage. No sharpen, no AI upscale, no relight, no re-grade of him in this pass. B-roll selection is his. No graded result has been approved. |
| Proof | [`../handoffs/HANDOFF_MEDITATE_PLATE_GRADE_TO_FIGHT_BROLL_2026-12-06.md`](../handoffs/HANDOFF_MEDITATE_PLATE_GRADE_TO_FIGHT_BROLL_2026-12-06.md). [PR #568](https://github.com/fendifrost-dot/ai-video-tool/pull/568). |

<a id="full-3d-set-and-performer"></a>

### Full 3D set and full 3D performer

| Field | Record |
|---|---|
| Method id | `full-3d-set-and-performer` |
| Status | approved-direction |
| When | 2026-12-10, about 2:45 AM CT. The clock is the chat timestamp and is approximate. |
| His words | "We need to stop taking the quick approach and do things right. We should be building out the entire 3D set for the entire palace and terrace and it probably didn't warn about the move leaving the set because the set should be complete. No more shortcuts or halfway renders. We need full 3D performance built. I never asked for just a front view with depth I asked for 3D and was told we had 3D. Whatever was recorded as 3D build inside AVT skill needs to be labeled something else and when we build out full 3D render that skill needs to be recorded and the standard workflow going forward. A director would not settle for front with depth for a movie shot and the regular practice for blender builds is building the entire set out in actual 3D with character and camera motion and then Generating what needs to be generated if anything." Earlier the same hour: "If im a 3D model we should be able to go around my head completely without anything giving." |
| Where | Chat with Claude. |
| Assets | None. The arc test on Meditate shot B1 (AVT job `1399e6ea`, a $0 preview) is the evidence of the limit of what exists today. It is not an approved result. |
| Steps and settings | The whole set modelled as real geometry that is usable from any camera position. For Meditate that is the entire palace and terrace. The performer as a real 3D character. Camera motion and character motion in the scene. Generation only for what still needs it afterwards. No result has been approved and no method has been chosen. What the build needs from him (a scan, a shoot, a paid generation) is said up front, before he plans on it. |
| What the build is for, his correction | 10 Dec 2026, about 1:20 PM CT (approximate), chat with Claude, on the built palace posted beside his approved pictures with a list of further photoreal passes: "Before we commit to the workflow you have been building to my knowledge we were supposed to build thr 3D scene out with the movements and then generate it inside higgsfield seedance to get precise movements, character and scene continuity. It looks like you are building a full virtual reality cgi set and placing me in that world when that was never the workflow or requested workflow." So the 3D scene with its movements is the guide, and Seedance on Higgsfield generates the picture from it. The Blender render is not the final picture, the set is not polished toward a photograph, and a carved performer is not built for a Blender final. "Generation only for what still needs it afterwards" in the row above was the agent's reading and is withdrawn. One guide has been sent to Seedance from the built set (Meditate B1 plate, 11 Dec 2026, OBSERVED: see `guide-to-seedance` under Needs confirmation); no result approved. One page: [`../rules/BLENDER_SCENE_THEN_SEEDANCE.md`](../rules/BLENDER_SCENE_THEN_SEEDANCE.md). |
| The performer, his words | 10 Dec 2026, about 7:30 AM CT, chat with Claude, on the agent's offer of a multi-phone reshoot or a scan: "I feel like what you are trying to do is unnecessary when you have me already at every angle and my performance is already done. I can't perform the song at the back of my head so what is the dilemma. You have me from the front and both sides and you have footage of my back side as well as images so what is the problem. A rescan would be me exactly wouldn't it?" So the performer is built from the footage and pictures that exist; no reshoot is asked of him. A scan is not required; it stays his to offer. The limit that is real: his four cameras are four run-throughs filmed one after another ([`../videos/meditate/build/11_CAMERAS_AND_PORTING.md`](../videos/meditate/build/11_CAMERAS_AND_PORTING.md)). No result approved. |
| What a 3D figure of him means, his words | 10 Dec 2026, evening CT, chat with Claude: "my front side stays my exact performance shot, and if the camera moves to the back of me or the side of me, you have my side view and my back view already from other takes, and that needs to be placed into the shot to whereas it looks like a continuity of me as opposed to a 2D image that stretches ... this is not you redrawing my performance shot. You're only redrawing the side of me if needed, or the back of me if needed. And that's only if the camera crane pushes to the side or around the back of me." Full words: [`../rules/MASK_HIM_IN.md`](../rules/MASK_HIM_IN.md). No joined result approved. |
| Don'ts | Do not build a photoreal CGI world in Blender and place him in it as the final picture. Do not call a single view with depth "3D". Do not post a halfway render as progress. Do not treat the front-view relief ([`subject-3d-on-crane`](#subject-3d-on-crane)) or the still-on-depth set (`terrace_set2.py`) as this. |
| Proof | This record and the PR that adds it. The rule: [`HARD_RULES.md`](HARD_RULES.md), "Full 3D means full 3D". The gap: [`../capability/GAPS.md`](../capability/GAPS.md), G8. |

<a id="needs-confirmation"></a>

## Needs confirmation

These are named in the repo and are not a verified method. Do not spend on them, and do not describe them as approved.

| Item | What the files actually say |
|---|---|
| Garment logo composite as the performance final | `logoComposite.ts` is the locked Architecture C stripe/logo step. It is not the Ursa Hause end card. On his real takes the approved finals are the Genjutsu put-back and Scenario Alter Swap. The single-frame composite's "working" note lives in an archived June handoff. |
| White-guard recolor | needs-confirmation. Method: $0 masked recolor, Mask R-CNN plus SAM 2.1 masks, then a Lab recolor at 720×1280. Run on clips `ceb2051f` and `134e82e8`. Guard ref `6a077c44`. v2 keeps dust out of the mask (assets `a47a83cf`, `3ca8153c`). [PR #572](https://github.com/fendifrost-dot/ai-video-tool/pull/572) says do not set them primary until he signs off. He has not. Proof that would confirm it: his own words on v2, with the time CT and which clip. Handoff: [`../handoffs/HANDOFF_BLENDER_MCP_LIVE_AND_MEDITATE_WHITE_GUARDS_2026-12-07.md`](../handoffs/HANDOFF_BLENDER_MCP_LIVE_AND_MEDITATE_WHITE_GUARDS_2026-12-07.md). |
| Hyenas creature picture as a finished approval | Steps 1–4 are verified. The recipe header says his verdict on the result is still to come. "Perfect" on 13 Nov is the dark-key leg fix (flicker 9.84 → 5.28). Later the same morning: the 11.1 s test still flickered on the edges and shoes. |
| Gemini video on a non-fight Meditate shot | Fendi, 6 Dec: "it can be used for both but just not in fighting it seems." The build skill still says Gemini video is not a production route. No approved clip, model id, or settings. |
| Camera-move library as a generation | 137 moves. The planner was checked against fal's schema on 26 Nov 2026 and does not submit. No approved shot was made from a pill. [`../camera-moves/FAL_SEEDANCE.md`](../camera-moves/FAL_SEEDANCE.md). |
| METHOD A re-photograph | Still a reference, not a verified method. Scenario Swap mode is verified separately. METHOD A (new angles, mouth held from the take) has no "go" from him. [`../recipes/AVT_METHOD_Seedance_V2V_lipsync_and_50mm_lens_match.md`](../recipes/AVT_METHOD_Seedance_V2V_lipsync_and_50mm_lens_match.md). |
| YSL showroom composite and its Blender placement | Composite `8a527bab` and the Blender versions await his eye. Kling room motion is rejected. |
| Forest still-to-motion | The 13 Oct page says nothing there is a production selection. Assets are TEST ONLY. [`../handoffs/FOREST_STILL_TO_MOTION_RECIPE_2026-10-13.md`](../handoffs/FOREST_STILL_TO_MOTION_RECIPE_2026-10-13.md). |
| Plate prompt `plate-real-v2-2026-10-15` | The agent thought the second set read as phone photos. He had not judged it when the page was written. |
| Alter above 480p, or longer than 4 s | The pass is 480p, 4 s. Higher tiers are a new render after a pass, and a longer draft is judged again. |
| SAM 3 put-back | Opt-in. The approved recipe stays MediaPipe. |
| Seedance multi-angle restage of a sung line | 2 Oct tests scored a judge pass. Later: a generated him moving his mouth is not usable (5 Nov), and restage is not an approved production method. |
| `whole_body` on recipe F | The switch exists. The recipe says it has not been run on a paid render. |
| Guide to Seedance (`guide-to-seedance`) | needs-confirmation: one paid draft, not judged by him. His direction, 10 Dec 2026: "we were supposed to build thr 3D scene out with the movements and then generate it inside higgsfield seedance to get precise movements, character and scene continuity." `montage-shot` takes `guide: { assetId }` with `continuous` for a shot he is not in: the guide clip is the one reference video (camera path, framing, blocking), the place still is the look. One paid draft has been run and no result is approved. OBSERVED, 11 Dec 2026 (Meditate B1 plate, job `b051cfbd`, asset `a5b700b6`, 720p, 6 s, list estimate $3.328, final charge not reported on the job): the clip followed the guide's push-in to within about 2.5% of its zoom at the last frame, took the place still's look and not the guide's flat colours, and came back 720 by 1280, 145 frames, colour untagged. He has not judged it. Not known: the charge as billed, 480p and 1080p on this route, whether a faster or longer move holds. Rule: [`../rules/BLENDER_SCENE_THEN_SEEDANCE.md`](../rules/BLENDER_SCENE_THEN_SEEDANCE.md). Run sheet: [`../recipes/GUIDE_TO_SEEDANCE.md`](../recipes/GUIDE_TO_SEEDANCE.md). Proof that would confirm it: his own words on a draft, with the time CT and the asset. |
| Fire, smoke and explosions as a gas simulation (`fire_sim`) | needs-confirmation: built 21 Dec 2026 on his ask ("we need a way to get to 100%" on Grok Bot's code VFX, chat with Claude; he chose to try the free route, Blender only, first). A native `vfx` job: Blender Mantaflow bake, Cycles render through the shot's camera, then a comp in linear light with the floor's shadow and the fire's own light. Proven only on a synthetic grey plate (tests `workers/blender/vfx_fire_test.py`). It has not been run on his footage or judged by him. The fire's light does not fall on him. A handheld plate has no camera solve. Run sheet: [`../recipes/FIRE_SIM.md`](../recipes/FIRE_SIM.md). Proof that would confirm it: his own words on a draft on one of his shots, with the time CT and the asset. |
| Guide to ALTER on a shot he is in (`new-location` on a guide clip) | **Withdrawn for a shot he has performed.** Fendi, 10 Dec 2026, evening CT, on the B1 dry run: "I should be masked into the shot, not redrawn ... This is not the verified method." His filmed performance is masked in over the generated place ([`../rules/MASK_HIM_IN.md`](../rules/MASK_HIM_IN.md)). Nothing was sent. What follows describes the untested tool only. Earlier text: untested. The guide clip, with his real take on its card, as the clip an ALTER `new-location` pass edits (`performance: true` when he raps in it, `false` when his mouth is at rest). `new-location` has not been run on his footage: the passes on record are the Scenario Swap sweater test (26 Nov) and the `action` draft (26 and 27 Nov). The first guide draft is judged by him like any redraw. The mouth score is valid only with his face about 96 px wide or more in the draft. His face put back onto a guide draft is tried and shown to him, never assumed (the one failure on record is the 27 Nov action draft). Rule: [`../rules/BLENDER_SCENE_THEN_SEEDANCE.md`](../rules/BLENDER_SCENE_THEN_SEEDANCE.md). Run sheet: [`../recipes/GUIDE_TO_SEEDANCE.md`](../recipes/GUIDE_TO_SEEDANCE.md), "Guide to ALTER". |

## Conflicts this registry settles

Kept wording, and why. The longer table is the PR that added this file.

| Fact | Kept | Why |
|---|---|---|
| What the final wardrobe picture is | Two verified routes, and his 27 Nov split picks between them. Genjutsu output is still an intermediate: the put-back is that picture (`5482b35b`, 18 Oct). A wardrobe or scene swap on a performance take is Scenario Alter Swap (26 Nov, "Yes" and "100%"). Higgsfield stays the route for new Seedance generations and for Genjutsu. | He said the split on 27 Nov. Whole-frame Dress, the July keyframe lane, and the Grok garment tests stay out. |
| Photoreal stills | Meditate: Gemini in his browser, on his plan. Elsewhere: `world-still-proxy` with `gemini-nano-banana-2.1` named, until that video's map says otherwise. | Both sentences are his, and both are dated in files that were current on 8 Dec. The map is the override he asked for the same day. |
| A generated him on a lyric | Recipe F, mouth at rest, or his real take. | 5 Nov mouth rule. The 17 Oct montage step that re-shot him in sync is the older row, and that page already marks it superseded. |
| Grok | Realism: not the tool. Fantasy, VR, surreal: the tool. | His 8 Dec words. The May 2026 API status page and the "no Grok on anything that ships" line are older. |
| Lip-sync | Out: the tool that failed, `lipsync-shot` (`fal-ai/sync-lipsync/v2`, 17 Oct). In use: Scenario's lip sync (mouth-sync check, 0.90 against a 0.60 mark on the sweater test) and the face put-back on a generated performance shot. Laying his face back on the 27 Nov action redraw failed on that draft. | His words of 10 Dec: the rule is that tool, "not a vague rule". Any other lip-sync tool is untested, not banned (the agent's reading). |
| Ledger for a paid call | The ledger named on that video's record. Append a row. | One ledger per video. The recipes index used to send every call to the YSL ledger. |
