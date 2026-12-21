# AVT tool catalog

Read from the code on 8 Dec 2026, no tool called. Keys: **MCP** = `supabase/functions/avt-mcp/contract.ts` unless
named; **EF** = `supabase/functions/<name>/index.ts` (header at :1); **CC** = Control Center; **DR** = dry run. Every
`avt_*` store/read tool is $0 and calls no provider unless the row says so. When a tool is added or changes, update its
row in the same PR.

**Model choice (Fendi, 8 Dec 2026):** every model stays available; pick by the look (realism: Gemini stills,
Seedance/Genjutsu motion; fantasy, VR, surreal: Grok), chosen with Fendi per shot while the video is mapped; no tool
hard-codes it (8 Dec 2026). **Guards on paid work (VERIFIED):** Blocked to agents: `avt-mcp`, `batch-token-proxy`, every `*-callback`,
`grok-resolution-test`, `grok-video-research-proxy` (`contract.ts:168-174`). Allowed RPCs: `duplicate_variation`,
`lyric_lines_in_window` (`contract.ts:93`).

## A. Song and beat analysis

| Tool | What it does | Cost / provider | DR | Source |
|---|---|---|---|---|
| `avt_beat_grid_get` / `avt_beat_grid_save` | Read, or validate and version, avt.beat_grid (BPM, beat and downbeat frames, sections) | $0 | n/a | MCP:1102, 1107 |
| `avt_rpc lyric_lines_in_window` | Lyric lines inside a time window | $0 | n/a | MCP:93 |
| `lyric-align-proxy` | Setup's "Time the lyrics to the song": 30 s windows to whisper with word timestamps; stores nothing | OpenAI whisper-1 (cents) | no | EF |
| `performance-sync` | Where a take's audio sits on the song master (onset envelope + FFT cross-correlation, drift) | $0 | default true | EF |
| Song analyzer (Setup page) | In-browser BPM, beat phase, energy curve | $0 | n/a | `src/lib/songAnalysis/analyzer.ts:1` |
| Setup page | Song, lyrics, takes, b-roll and looks in; beat, lyric times and take sync worked out | n/a | n/a | `src/pages/SetupPage.tsx:1` |
| `scripts/lyrics/align_lyrics.py` | Every lyric line and word on the song clock | $0 | n/a | :1 |
| `scripts/sync/align_song_performance.py` | Aligns a continuous performance recording to the song | $0 | n/a | :1 |
| `scripts/performance-sync.mjs` | Extracts PCM and posts it to performance-sync | $0 | n/a | file |
| `queue_take_sync`, `get_take_sync` (MCP); Setup page, "Measure on the Studio" | The same measurement as a job on the Studio worker, for a take too large for the browser: the worker takes the take and the song from AVT Storage, checks each against the sha256 on its asset row, runs `scripts/performance-sync.mjs` unchanged, and one `performance_syncs` row (status `auto`) is written. A sync a person set or confirmed is not replaced | $0 | n/a | `takeSyncHandlers.ts`, SQL `queue_take_sync`, `workers/blender/takeSync.mjs` |
| `set_plan_save`, `set_plan_get`, `queue_set_build` (MCP); Setup page, "Built set" | A set modelled as real geometry from a stored plan (JSON, format version 1: materials, objects, sky, ground, views, orbits). The Studio worker builds every object in Blender, saves the scene file, renders a check still per named view and a silent check clip per orbit, and counts on every frame the pixels where the camera saw no object and no sky (void). A set with any void, or with a frame taken from inside an object, is stored as incomplete with the frames named. No generation, no download. A crane job does not read a built set yet. Not run live yet, and not judged by him | $0 | n/a | `workers/blender/README.md` ("A built set"), `builtSetHandlers.ts`, SQL `save_built_set_plan` and `queue_set_build`, `workers/blender/set_build.py`, `setBuild.mjs`, `setPlan.mjs` |
| `shot_guide_save`, `shot_guide_get`, `queue_shot_guide` (MCP); Setup page, "Shot guides" | A shot guide: one shot's camera move and blocking, rendered from a built set's plan as a guide clip. The spec is JSON, format version 1: the built set and its plan revision, the shot, frames (480 at most, 24 fps), size (720x1280 or 1080x1920), camera keys (place, look-at or heading and tilt, lens) with linear or smooth interpolation and an optional seeded shake, and people. A person is a `stand_in` (a plain figure of closed solids, standing or seated cross-legged, that may slide along a path; its limbs do not animate) or a `take_card` (the performer's real take with its matte on an upright flat card, shown unlit, one take frame a guide frame). A card's take and matte are two video assets of the project, named by id (`take_asset_id`, `matte_asset_id`, with `start_frame` and `count`): that is the only way his take reaches a guide, and no folder or drive is read. The two must have the same count of frames or the job stops with the two numbers. The Studio worker draws the set from the plan with every `pbr` material as its flat colour, renders every frame in Eevee, and writes a report: the camera on every frame, each person's place, void per frame counted on the set alone, frames where the camera is inside an object or under the ground, and for a card the take frame shown, the angle it was seen from and the face's width in pixels. A card is one flat view, never 3D: frames seen from more than 20 degrees off its front and frames where the face is under 96 pixels are listed as warnings that change nothing. The camera is free: no framing rule or cap on a move. A guide may leave top-level objects of the set's plan out of its own render: `set.leave_out`, a list of at most 20 names, off unless the guide gives it. What it is for: a plate guide for a shot where the performer is masked in leaves out the set's own copy of what his take brings (his cushion), so the plate is not generated with a second one under him. Only that guide's render changes (the picture, the void count, the inside-an-object test); the plan is not changed and no other guide, set build or mask-in reads the list. A name the plan does not have stops the job and is listed; the names are checked when the render is claimed, not at the save. The report says which objects were left out and how many drawn objects that removed (built 12 Dec 2026, tests on synthetic plans only; not live until `avt-mcp` and `edit-render-worker-api` are redeployed and the Studio worker is pulled and restarted; not run live). The clip, a song review copy and three stills are filed on the shot as reference, not selected, not judged. It is a guide for a later generation, not the final picture; the Seedance send is not part of this tool. Live since 10 Dec 2026 (first guides rendered on Meditate B1), and not judged by him | $0 | n/a | `workers/blender/README.md` ("A shot guide"), `shotGuideHandlers.ts`, SQL `save_shot_guide` and `queue_shot_guide`, `workers/blender/shot_guide.py`, `guide_geometry.py`, `shotGuideJob.mjs`, `shotGuide.mjs`, `src/components/setup/ShotGuideCard.tsx` |
| `queue_mask_in`, `mask_in_get` (MCP); Setup page, "Mask him in" on a guide's row | A mask-in: his real take, on a shot guide's one flat take card, laid over a plate (a video asset of the project, named by id) frame by frame through the guide's camera. No model touches him and nothing of him is generated; his take is resampled once (the card pass sizes and positions it to follow the camera: at 1:1 on the pixel grid it keeps 99% of detail 1 pixel wide, half a pixel off it 0% of 1 pixel, 71% of 2 and 87% of 4; the picture is the guide's size and no larger). The guide must have exactly one `take_card`. A take or matte that is not 24 fps stops the job unless `take_frame_map` is `index`. A file that names no colour matrix is decoded as BT.709 at 720 high or more, and the report says so. The plate is paired by frame number, never by clock: resized once with ffmpeg's bicubic scaler when it is another size (no model), refused when it is shorter than the guide or another shape, and refused when it is not 24 fps unless `frame_map` (`index` or `nearest`) says how to pair it. Then the outline finish with the chain's numbers unless set (edge colour 3: edge pixels take the colour of his own neighbouring pixels; wrap 0.15; grain 1.7 once, last; the edge tween is written down and not applied; nothing is done to the matte across time). Two more numbers, `matte_floor` (off at 0) and `matte_ceiling` (off at 1), firm the soft edge of his whole matte on every frame, only when asked: a broad refine for a take shown larger than its own size (an ear rim or earring fading into the plate), not a touch-up of one place; a strong setting can bring out a fringe of the room he was filmed in; a result made with them is a test until he judges it (built 11 Dec 2026, live 11 Dec 2026, one run on B1, not judged). Five more numbers change the PLATE only, off unless asked: `scene_gain_r/g/b` (off at 1) bring the plate to his white in linear light (the chain's 0.701, 0.724, 0.679 were read off the Blender terrace plate, no rule); `shadow` (off at 0) and `shadow_soft` (4 degrees) lay his shadow on the plate, from one more Blender pass on ONE flat ground plane at the height of his contact (the lowest solid row of his matte on his card, the median over the shot; the guide's set and its stand-ins are not built in that pass) lit by the set plan's sun, cast by his front outline turned to face the sun (an approximation of his shape from the sun's side, not his true side outline), turned at most 90 degrees about the middle of the lowest band of his matte; it climbs no wall or step and does not know what the plate drew on its floor, and can sit slightly off the plate's floor; the plate's own shadows can point another way; nothing of the plate casts onto him; about 0.9 s a frame at 1080x1920 on synthetic media; a test until he judges it (live 11 Dec 2026 cast on the guide's set: on B1 that shadow lay on the set's slabs with bright lines and stood 70 px off him, job `5936221c`; the ground plane replaces it and is not yet run on his footage). Five further numbers bring the PLATE's sky toward a given colour, off unless given (built 11 Dec 2026, not live until its migration, the two functions and the worker go up together; run on synthetic pictures only; a test until he judges it): `sky_r/g/b` (0 to 1, sRGB, all three or none) are the colour, `sky_amount` (0 to 1; 1 when a colour is given and it is left out) is how much of the shift is applied, `sky_reach` (8 to 60, 26 when left out) is how far from the plate's own sky colour it reaches; the plate's own sky colour is measured once for the render from the smooth part of the top 30% of the plate, and every plate pixel is moved toward the target by how near its colour is to it, the same on every frame, before the gains, his shadow and him; it shifts colour and does not draw clouds; it finds the sky by colour, so water or pale blue cloth of a near colour moves with it, and with a pale or grey sky, pale stone, white cloth and cloud are within the reach and move too; parts of the sky further than the reach from its middle colour are not moved, so a band can show where the sky grades out of the reach (the report warns when the shift is large enough for that, and when the plate's sky is pale; neither stops the job); with a scene gain on, the finished sky is the target times the gain; the light on the ground stays the plate's; a plate with under 2% of smooth area at its top has no sky to read and is left as it is, said in the report. These numbers change the plate: nothing is done to his take's pixels inside his matte's core (the proof), and at his soft edge and in the wrap band the picture mixes him with the plate as finished. `matte_shapes` (off unless given; built 11 Dec 2026, run on synthetic takes only, a test until he judges it): up to 8 polygons in pixels of his take's own picture, each a cut or an add with a feather of 0 to 8 px, on the whole shot or a range of guide frames, laid on his take's MATTE before the card pass so every later step reads one matte; his take's colour pixels are not changed; the shapes are NOT tracked (the same polygon on every frame it names: for a thing that does not move in the take, not his ear); typed as numbers through `queue_mask_in`, drawing them in the app is not built; the report gives each shape's pixels over alpha 0.5 before and after on its first, middle and last frame. The proof is in the report and the log, and is exactly this: the pre-grain frames as written, read back from disk, differ from the card pass's frames by 0 of 255 levels on the deep core of his matte (alpha 1, eroded past the reach of the outline finish; the erosion used is in the report), or nothing is filed. It does not cover the card pass, the band at his outline the finish changes (measured apart, a warning with levels, pixel count and depth), or the grain and encode that follow. Files a clip, a song review copy, three stills, his head at the closest frame cut out and not resized (the outline check), that same crop with every pixel the outline step touched marked, and a report, on the guide's shot as reference. One flat view, never 3D: it reads only near the card's front. Nothing of the plate stands in front of him, and he is not relit or graded to the plate (the plate can be gained to his white and take his shadow, above). Three more things only when a render asks, each built 11 Dec 2026, run on synthetic pictures only and a test until he judges it: `finish.contact` (off at 0) lays a soft dark band on the plate under his lower outline; `options.relight` (two passes made from his take by a separate tool, where their crop sits and his take's lens) multiplies his own pixels by a smooth light ratio before the card pass, the sun computed from the set plan and the guide's camera and never typed, nothing of him generated; `options.match: true` takes every look number the render does not give from the set's light record, shifts the plate's sky only when it is far from the record's and strongly coloured, and works the scene gain out for each plate from its own sky (never brightening). It does not measure which side a generated plate is lit from: that is checked by eye. One more number only when a render asks, and only with a shadow (built 12 Dec 2026, NOT live until its migration `20261212120000_mask_in_shadow_base.sql`, the two functions and the worker go up together; run on synthetic pictures only; a test until he judges it): `finish.shadow_base` (off at 0, up to 0.25) carries his shadow up to his base where his base is not level in his take (a wide seat seen in perspective: the shadow pass's plane stands at the lowest row of his matte, so lit floor shows under the higher part of his base). In each column of his base where his shadow starts under it, the floor between the two is given the darkest level his shadow reaches under it, and the first rows of his shadow lighter than that are darkened to it too; the number is the most rows it is carried, as a share of his shown width, which is the width of his whole matte on that frame, arms included (size it for the frame on which his matte is least wide); it changes his shadow's factor under the lowest pixel of his matte in a column, at no pixel where his matte is 0.5 or more, and nothing above his base (in the written picture his soft edge and the wrap band show the darker plate, as with his shadow itself); a hand or hem hanging that near the floor counts as his base; it follows his matte frame by frame, and a solid patch of matte under him on a frame switches it off for that frame; it is not part of the set's light record. The report (`shadow.base`) says the frames, the most rows and pixels, and three warnings: where his shadow starts further under his base than the number allows (`beyond`), where part of his lower outline ends higher above his lowest row than the number allows and was not taken for his base (`higher`), and the frames on which nothing was carried between frames on which it was (`gaps`). Live since 11 Dec 2026; first run on his footage on Meditate B1 (three jobs; at a close framing set edge colour and wrap to 0, `docs/recipes/GUIDE_TO_SEEDANCE.md` "The first run"); not judged by him | $0 | n/a | `workers/blender/README.md` ("Mask him in over a plate"), `docs/recipes/GUIDE_TO_SEEDANCE.md` ("Mask him in over the plate"), `maskInHandlers.ts`, SQL `queue_mask_in`, `workers/blender/mask_in.py`, `mask_in_shapes.py`, `mask_in_shadow.py`, `mask_in_comp.py`, `mask_in_relight.py`, `relight_take.py`, `maskInJob.mjs`, `maskIn.mjs`; `docs/recipes/GUIDE_TO_SEEDANCE.md` ("Match to the scene") |
| `set_light_get`, `set_light_save` (MCP) | A built set's light record: the scene's look numbers that a mask-in asking to match the scene (`queue_mask_in` with `options.match: true`) takes when the render gives none. One record per set, kept beside the plan and not part of it (saving it changes no plan, revision or build). Fields, all optional and held to bounds: the relight's look (`ratio`, `face_level`, `saturation`, `bounce`, `rim`, `rim_px`, `sky_colour`, `sun_colour`, `bounce_colour`), `sky_rgb` (the scene's sky as it should read in the finished frame; a matched render works its scene gain out for each plate from it), `sky_reach`, `scene_gain_r/g/b` (used only for a plate with no sky to read), `shadow`, `shadow_soft`, `contact`, `note`. `set_light_save` replaces the whole record (null clears it). The owner's numbers for one scene, not rules. Built 11 Dec 2026; not live until its migration and the edge functions are up; nothing made with it has been judged by him | $0 | n/a | `builtSetHandlers.ts`, SQL `set_light_save`, `maskIn.mjs` (`maskInLightOf`, `maskInMatched`), `workers/blender/README.md` ("Contact shadow, relight and match to the scene") |
| The crane's "Soft edge on the set's outline" (`set_shot_crane` `soft_edge`, Advanced in the crane box) | Draws the set's cut-out outline soft, in pixels of the set's still, so a close lens zoom does not show the cut as stair-steps behind him. Empty or 0 is the hard cut; off unless the shot names an amount. Does not move the camera or change him. Not judged by him yet | $0 | n/a | `workers/blender/soft_edge.py`, `terrace_set2.py --soft-edge`, `allowlist.mjs` |
| The crane's "Camera this shot was filmed with" and "His size, optional" (`set_shot_crane` `prow`, `camera_focal`, `camera_height`, `camera_tilt`, `fg_scale` with `fg_pivot_x`, `fg_pivot_y`, `fg_pivot_z`) | The still camera the set is built with, per shot: its row, focal length (pixels of the 1080-wide frame), lens height and tilt, and his card's size about a floor point. For a shot filmed on another take than 6547 (A2 is take 6550). Focal, height, tilt and size are optional and empty unless set; an empty one is the set's own. The camera row has no stand-in: a shot with no row is not queued. The box and `camera_note` say the numbers a job will use. No framing rule. Not rendered yet with another camera | $0 | n/a | `workers/blender/README.md` ("The camera a shot was filmed with"), `allowlist.mjs`, `crane_launch.py`, `upright_card.py` |
| The crane's "Finish, optional" (`set_shot_crane` `finish_on`, and `finish_f_stop`, `finish_grain`, `finish_vignette`, `finish_wrap`, `finish_edge_tween`, `finish_edge_colour`, `finish_edge_choke`, `finish_ppm`, `finish_scene_gain`) | The chain's step 11 on a crane shot's full render: the scene to his white, the phone's lens blur focused on him (more on a lens zoom), his outline cleaned, one film grain. Off unless the shot switches it on; needs his card and picture size 200; a preview stays unfinished. An empty number is the one c16 was finished with. Does not relight or grade him, never takes the song, his pixels are not redrawn. Not judged by him yet | $0 | n/a | `workers/blender/README.md` "The finish"; `workers/blender/crane_finish.py`; `docs/videos/meditate/build/08_FINISH.md` |
| `queue_subject_3d_build`, `get_subject_3d` (MCP); Setup page, "Front-view relief"; the crane's "Front-view relief, optional" (`set_shot_crane` `subject3d_on`, `subject3d_id`, `subject3d_depth`, `subject3d_smooth`, `subject3d_setback`, `subject3d_head`, `subject3d_head_blend`, a keyframe's `depth`) | A front-view relief (named a "3D subject" until 10 Dec 2026; the tool and field names keep that name). His front take with depth. Not a full 3D model: there is nothing of his sides or back, so the camera cannot go around him. On Meditate B1 it held to about 12° of sideways travel and his robe smeared from about 17°. His depth is measured once from his own takes (a front take and one to six other views, each lined up to the song), then his front take is laid on it per shot, so a camera moving near the front view sees depth in him and not a flat card. His pixels are not redrawn; frame 1 is the same picture; off unless the shot switches it on. Report: which view the depth was read from, how far two side views disagree, his hands and mouth against the front take, and that no view from behind exists | $0 | n/a | `subject3dHandlers.ts`, SQL `queue_subject_3d_build`, `workers/blender/subject3d*.py`, `terrace_set2.py --fg-relief` |

## B. Treatment, storyboard and shot list

| Tool | What it does | Cost / provider | DR | Source |
|---|---|---|---|---|
| `treatment-writer-proxy` | Writes the treatment plus each storyboard shot's scene; the grid owns timing | picked by the user: Grok 4 Fast / 4.6 (xAI), Gemini 3.1 Pro / 3 Flash, GPT-5.5 (Lovable AI gateway); `src/lib/treatment/writerModels.ts` | no | EF |
| `lyric-visualizer-proxy` | Each lyric line to literal, surreal and performance concepts + i2v prompts | picked by the user (same list as the treatment writer) | yes | EF |
| `avt_shot_list_get` / `avt_shot_list_save` | Versioned avt.shot_list with slot fields (in/out frame, section, story, camera, move, source, made_by) | $0, audited | n/a | MCP:1072, 1077 |
| `avt_shot_list_apply` | One board shot per slot into a named variation; old variation archived | $0; redeployed 8 Dec 2026 | n/a | MCP:1086 |
| `avt_project_rules_get` / `_save` | avt.project_rules that QC reads (face fixed; mouth and likeness in the first or the scoped wording; `standing_rules` in his words; preview 1080x1920) | $0 | n/a | MCP:1194, 1199 |
| `avt_rpc duplicate_variation` | Copy a board variation | $0 | n/a | MCP:93 |
| `grok-voice-director-proxy` | Read-only voice director: STT, project briefing, phrasing, TTS | xAI | n/a | EF |
| Treatment page | The one editable brief | n/a | n/a | `src/pages/TreatmentPage.tsx:1` |
| Format Remake page | A reference reel's structure (hook, build, turn, ending) rewritten as his avt.shot_list | $0 | n/a | `src/routes/projects.$id.format-remake.tsx:9` |
| Storyboard ("Shots") | The production desk: per-box window, lyrics, scene; Rewrite, Generate image, Generate clip, Montage, Dress this shot, Composite, Animate the plate, Swap in a box | see C-E | n/a | `src/pages/StoryboardPage.tsx:1`; `src/components/storyboard/FocusView.tsx:180-380` |
| Shot List / Shot detail pages | Shot records | n/a | n/a | `src/pages/ShotListPage.tsx`, `ShotDetailPage.tsx` |
| Creative Director panel | HYPOTHESIS: prompt and creative assist | unknown | n/a | `src/components/creativeDirector/CreativeDirectorPanel.tsx` |

## C. Stills and plates

| Tool | What it does | Cost / provider | DR | Source |
|---|---|---|---|---|
| `world-still-proxy` | Photoreal scene/plate still, filed under worlds/ | **Gemini `gemini-nano-banana-2.1` named** (about $0.27); default is Grok (fantasy/surreal looks) | yes | EF:29, :55 |
| Gemini in the browser | Stills on Fendi's Gemini plan (Meditate rule, 5 Dec 2026) | his subscription | n/a | memory `gemini-subscription-via-browser` |
| `asset-derivative` | Server-side crop of an own image into a new linked asset | $0 | n/a | EF |
| `fetch-reference-image` | SSRF-safe fetch of a reference image URL into a bucket | $0 | n/a | EF |
| `compose-look-proxy` (+ callback) | Look composite: LoRA, Leffa-VTON, Seedream polish via CC/Fal | Fal | no | EF |
| `train-style-lora-proxy` (+ callback) | Personal style LoRA (flux-lora-fast-training) | Fal | no | EF |
| `grok-image-look-composite`, `grok-image-garment-proxy` | Generative look / garment hero stills | xAI Grok: fantasy/surreal looks, not realism | yes / n/a | EF |
| `faceswap-proxy` (+ callback) | Fal advanced face swap onto a scene image | Fal; a redraw of him is judged by the result (HARD_RULES) | no | EF |
| Hero Frame / Prompt Lab / Cover Flight pages | Hero-frame studio; prompt builder; cover camera-flight guides | n/a | n/a | `src/pages/HeroFrameStudioPage.tsx`; `src/lib/coverFlight/types.ts:1` |
| Library pages | Locations and props | $0 | n/a | `src/routes/library.locations.tsx`, `library.props.tsx` |
| `scripts/broll/world_around.py`, `run_world_batch.py` | Environment around a real frame; shot list to stills, motion and gate | provider lane | n/a | :1 |
| `docs/recipes/PLATE_REALISM_PROMPT.md` | Prompt rules for plates | n/a | n/a | file |

## D. Animation and video generation

| Tool | What it does | Cost / provider | DR | Source |
|---|---|---|---|---|
| `avt_montage` / `montage-shot` | Performance or b-roll shot as a fast-cut montage in one Seedance 2.5 reference call, filed unselected; `continuous` single-take mode; waist-up or closer; `guide: { assetId }` with `continuous` = a shot he is not in, generated from the 3D scene's guide clip (untested, [`../recipes/GUIDE_TO_SEEDANCE.md`](../recipes/GUIDE_TO_SEEDANCE.md)) | Seedance 2.5 via Higgsfield through CC: about $2.22 / 4 s with him, $1.85 b-roll, $2.31 continuous 5 s | yes | MCP:731; EF:31 |
| `avt_alter_presets` | 36 alter presets (14 swap, 14 motion, 8 restyle) + AVT `action` | $0 | n/a | `_shared/alter/toolDefs.ts:3` |
| `avt_alter_prompt` | ALTER prompt with the mouth rule on | $0 | n/a | :9 |
| `avt_alter_plan` | Exact `avt_call` args for a 480p ALTER draft (seedance-2.5-edit); full res needs draft_check + face_approval | plan $0; send $0.14/s at 480p, $0.79/s at 1080p | it is the plan | :25 |
| `avt_alter_check` | Judges a conformed draft's report.json against the gates | $0 | n/a | :56 |
| ALTER page | Draft and check one change on a take; does not send | $0 | n/a | `src/routes/projects.$id.alter.tsx:9` |
| Storyboard "Animate the plate" | Plate still to moving plate | picked by the user beside the button: Seedance 2.5 (default), Wan 3.0, Kling 4.0, Kling 2.5, Gemini Veo 3.1, Grok Imagine | quoted per model | `src/lib/composite/plateMotion.ts` `PLATE_MODELS` |
| `proxy-provider-call` ("Generate clip") | Wrapper to CC video providers: runway-generate, runway-video-edit, veo, pika, fal, grok, higgsfield-generate, higgsfield-model, job-status, job-result | varies; pick by the look | per endpoint | EF:16-61 |
| `grok-broll-proxy`, `grok-video-edit-proxy` | Grok i2v b-roll; Grok video edit | xAI Grok: fantasy/surreal looks, not realism | yes | EF |
| `runway-video-edit-proxy` | Runway Aleph v2v on a take with Look references | Runway, cost-gated; candidate | yes | EF |
| `switchx-background-proxy` | Beeble SwitchX background regen + relight; benchmark only | Beeble via CC | yes | EF |
| `wardrobe-video-lucy-proxy` | Decart Lucy v2v, benchmark lane C | Fal | n/a | EF |
| `scripts/broll/run_broll_batch.py` | Lyric concepts to renders to realism gate to manifest | provider lane | n/a | :1 |

## E. Him in shots: clothing swap, put-back, matte, likeness

| Tool | What it does | Cost / provider | DR | Source |
|---|---|---|---|---|
| `dress-clip` ("Dress this shot") | Genjutsu object swap on a shot's clip; lane B takes a crop | Higgsfield via CC, $0.681 per started second | yes | EF:20 |
| Region swap page ("Swap in a box") | Swap inside a drawn box; paste back with `paste_region_swap.py` | dress-clip price | n/a | `src/pages/RegionSwapPage.tsx:1` |
| `avt_job_submit job_kind:"putback"` | Face-preserving put-back (`body_only_swap.py`) on a worker; presets `c033_showroom`, `hyenas_verse_creature`; filed only on proof 0 | $0; needs the putback worker | default true | `jobContract.ts:140` |
| `matte-video-proxy` | Alpha matte of a take (veed); keeps him + a creature or chain together | Fal via CC, per 30 frames | no | EF:9 |
| `sam3-segment-proxy` | SAM-3 image mask by word | Fal via CC | n/a | EF |
| `lipsync-shot` | Re-sync a montage clip's mouth | Sync Lipsync 2.0: **barred on Fendi** | yes | EF:17-20 |
| `wardrobe-vton-proxy`, `jacket-inpaint-proxy`, `architecture-c-still-repair-proxy` | Still garment VTON; jacket inpaint; logo/sleeve repair | Fal; repair deterministic | n/a | EF |
| `wardrobe-video-frame-extract/-propagate/-reassemble/-swap-proxy`, `temporal-propagate-proxy` | Keyframe + propagation lane; per-frame swap is Phase 2b baseline only | Fal via CC | n/a | EF |
| Storyboard "Composite" | Dressed take matted over the scene's (moving) plate | matte cost | quoted | `src/lib/composite/plan.ts:1` |
| Recipes | FACE_PRESERVING_CLOTHING_SWAP, HIS_FACE_IN_ANY_SCENE, BROLL_WITH_HIM_STILL_MOUTH (recipe F), CREATURE_OR_PROP_SWAP, ALTER_ACTION_ON_A_RAPPING_TAKE, HIS_TAKE_IN_A_BUILT_PLATE, DRESS_AND_INSERT_WORKFLOW | see rows | n/a | `docs/recipes/README.md` |

## F. Camera moves

| Tool | What it does | Cost | Source |
|---|---|---|---|
| `avt_camera_move_list` | 137 moves: ACT 8, ANG 36, CAM 48, FAM 6, OBJ 16, ONE 4, PRD 6, SC 10, SHOW 1, STORY 2 | $0 | `_shared/cameraMoves/toolDefs.ts:5`; `catalog.data.ts` |
| `avt_camera_move_get` | Description, camera numbers, duration, pill sha | $0 | :18 |
| `avt_camera_move_prompt` | Five-part Seedance prompt; modes environment, performance_plate, non_performance | $0 | :24 |
| `avt_camera_move_match` | Ranks moves against a pan/tilt/dolly/zoom/rise/orbit/roll/shake signature | $0 | :39 |
| `avt_camera_move_plan` | Fal Seedance reference-to-video body (`@Video1` = the move's pill); does not submit | $0 (a send costs about 2x the Higgsfield price) | :59; `docs/camera-moves/FAL_SEEDANCE.md` |
| Camera moves page | Browse and preview moves | $0 | `src/routes/projects.$id.camera-moves.tsx:9` |
| `scripts/camera-moves/extract_catalog.py`, `render-references.ts` | Build the catalog; stage the pill mp4s | $0 | file |
| `scripts/edit/camera_engine.py`, `camera_coverage.py` | Virtual camera over a matted performer and depth plate; coverage set from one take | $0 | :1 |

## G. Style, look, effects and grade

| Tool | What it does | Cost | Source |
|---|---|---|---|
| `avt_style_profile_get` / `_save` | avt.style_profile: shot rhythm, grade, transitions, FX flags | $0 | MCP:1116, 1121 |
| `avt_style_plan` | Profile + clips + beat grid to an EDL, a .cube LUT and an ffmpeg command; performance speed stays 1, glitch/heavy shake withheld on his takes | $0, no render | MCP:1130 |
| `avt_style_library_list/_search/_get/_save/_apply` | Learned effects library; search by words or timestamp; apply a stored rhythm | $0; tables applied 8 Dec 2026 | MCP:1149-1177 |
| `avt_effect_list/_get/_draft/_publish` | Versioned effect presets; publish needs a passing validation | $0 | MCP:1007-1035 |
| `avt_job_submit` vfx, effect `fire_sim` | Fire, smoke, fire with smoke, or a burst as a real gas simulation (Blender Mantaflow), rendered through the shot's camera and laid over the clip. The floor takes the smoke's shadow and the fire's own light. A matte keeps him in front, his pixels unchanged. Built 21 Dec 2026, not judged. Run sheet: `docs/recipes/FIRE_SIM.md` | $0 (worker CPU; preview about 3 min for 2 s) | `scripts/vfx/fire_sim_job.py`, `workers/blender/vfx_fire.py`, `vfx_comp.py` |
| Style Learn page | Paste extract_style JSON and plan a cut | $0 | `src/routes/projects.$id.style.tsx:9` |
| `scripts/style/extract_style.py`, `recipes.py`, `apply_style.ts` | Learn cuts, beats, grade from a reference video; recipes pixel_sort, row_glitch, chromatic, mirror, kaleidoscope, halation, light_leak, vhs, lens, motion_blur, signal_replay | $0 | :1 |
| `scripts/vfx/library.py` | zoom envelopes, smoke_ember_burst, page_turn, light_wrap, contact_shadow, ambient_occlusion, fog_between, grain_match, match_black, whip_smear, luma_wipe, mask_reveal, split_screen, freeze_shatter, light_leak, flash_frame, speed_ramp_indexes, match_cut_shift | $0 | :268 |
| `scripts/vfx/chain.py`, `limits.py`, `qc.py` | Rope to chain; creative limits; array QC | $0 | :1 |
| `scripts/edit/transitions.py` | cut, crossfade, dip black/white, flash, whip_pan, zoom_punch, speed_ramp, strobe, luma_wipe, glitch, light_leak, film_burn | $0 | :89-211 |
| `scripts/edit/lens_look.py`, `shoot_guide.py` | Lens/f-stop/distance look; where the phone goes for a lens look | $0 | :1 |
| `scripts/edit/grade_to_bank.py`, `match_grade.py` | Push a clip toward a reference bank's look; restore a source grade | $0 | :1 |
| Recipes | LENS_LOOK.md, EFFECTS_PREVIEW.md, `docs/style/STYLE_LEARN.md` | | |

## H. Edit, timeline, render and review

| Tool | What it does | Cost / provider | DR | Source |
|---|---|---|---|---|
| `avt_edit_list/_get/_save` | Cut sequences with clips and markers; `commit` snapshots a version | $0 | n/a | MCP:830-840 |
| `avt_edit_render` / `edit-render` | ffmpeg proxy or final plan (9:16, 1:1, 16:9; grain, captions); real runs queue for `scripts/edit-render.mjs` or the worker | $0 | default true | MCP:853 |
| `avt_edit_lock` | Lock/unlock a sequence and its clips; a lock refuses re-render | $0 | n/a | MCP:1208 |
| `edit-render-worker-api` | Worker door: claim, progress, finish | $0 | n/a | EF |
| Timeline ("Editor") page | Cut over edit_sequences, waveform, sync panel | $0 | n/a | `src/pages/EditorPage.tsx:1` |
| Review page | Plays the storyboard in song order over the song | $0 | n/a | `src/pages/StoryboardReviewPage.tsx:1` |
| Clip Scorecards / Continuity / Export pages | Per-clip scorecards; drift and lint across approved clips; export | $0 | n/a | `ReviewBoardPage`, `ContinuityOverviewPage`, `ExportPage` |
| `astra-visual-review-proxy` | Frame strips of a draft reviewed against treatment and ShotSpec | OpenAI, $10/$50 per 1M tokens, cost gate | n/a | EF:3, :29-31 |
| `make-scrub-proxy-proxy` | 720p scrub proxy beside a 4K master | Fal via CC | n/a | EF |
| `scripts/vfx/beat_to_cut.py` | First cut from shot list + beat grid as an edit_sequences doc | $0 | n/a | :1 |
| `scripts/render/render_contract.py` | Review's storyboard_timeline.json rendered to one file | $0 | n/a | :1 |
| `scripts/edit/review_reel.py`, `assemble_section.py`, `insert_broll.py` | Labelled review reel; section assembly on the song clock; gated b-roll on the bar grid | $0 | n/a | :1 |
| Recipes | IN_APP_EDITOR.md, RECUT_FROM_RAW_RENDERS.md | | | |
| `omni-video` (`avt_call`); the Video composer, model "Gemini Omni 1.2 Flash" | Google Gemini Omni 1.2 Flash video (`gemini-omni-1.2-flash`) through Control Center (`Frost_Gemini`). Text-to-video, image-to-video from a project image or a look (`startAssetId` / `lookId`), start and end frame (`endAssetId` / `endLookId`, 3 to 10 s), up to 6 reference images, extension of an earlier Omni job (`continueFromJobId`, 3 to 10 s a turn, 30 s in all), and video-to-video edit of a project clip (`videoAssetId`, 3 to 15 s; source at most 15 s and 15 MB; optional reference images). 3 to 15 s, 9:16 or 16:9, 360p, 720p, 1080p or 4k (the last two upsampled). Sound is on by default (say "no audio" in the prompt). `dryRun` shows the exact request, the price, whether Control Center and `Frost_Gemini` are set, and the model confirmation. The server files the clip on its shot, unselected. Not Runway's `gemini_omni_flash_1.1`, not Veo, never a fallback for either. Not run live yet | about $0.07 a second at 720p (Google's list); a video edit also counts the source clip at $1.50 per 1M input tokens | yes | `omni-video/index.ts`, `_shared/geminiOmni.ts`, `_shared/geminiOmniClient.ts` |
| `elevenlabs-audio` (`avt_call`); the project's "Voiceover & FX" page | ElevenLabs. `voices` lists the account's voices and speech models, `speak` makes a voiceover (5,000 characters a read), `sound` makes a sound effect (0.5 to 30 s, optional loop), `status` reads the credits left. Saved as an `sfx` asset with `audio_kind` `voiceover` or `sound_effect`, never as `audio` (the newest `audio` asset is the song). The Timeline renders the song only: the files are downloaded or taken from the export package's `audio/`. Not a lip sync; does not touch his picture or his vocal. Ask him for the voice and the words first. Not run live yet | the ElevenLabs account's credits | yes | `elevenlabs-audio/index.ts`, `contract.ts`, `src/pages/VoiceoverPage.tsx` |

## I. Assets, jobs, validation, workers, skills

| Tool | What it does | Source |
|---|---|---|
| `avt_whoami`, `avt_browser_session`, `avt_tables` | Identity; one-hour browser token (audited); table list | MCP:644-656 |
| `avt_select/_insert/_update/_delete` | RLS reads and writes; update/delete name ids; delete needs `confirm` | MCP:661-694 |
| `avt_functions`, `avt_call` | List edge functions; call one (Grok gate) | MCP:708, 714 |
| `avt_signed_url`, `avt_list_files` | Read a file; list a folder (never print a signed URL) | MCP:748, 757 |
| `avt_upload_asset` | signed_url, base64 (50 MB), tus (4 GB), finalize (sha256), verify | MCP:766 |
| `avt_file_asset` | Insert an asset and make it the shot's primary in one transaction (only on his word) | MCP:787 |
| `avt_delete_object` | Delete a storage object; refuses a locked asset | MCP:817 |
| `avt_asset_list/_tag/_supersede/_describe/_attach_license/_get_license/_delete_guard` | Tags (locked, superseded, review, approved), versions, metadata, licenses | MCP:869-947 |
| `avt_skill_list/_get/_draft/_audit_read/_audit_record/_approve/_publish/_pin/_pin_get` | Versioned production skills. Publish needs a passing validation, a passing audit by someone other than the author, and Fendi's approval. Pin a version on a project | MCP skill tools |
| `avt_validation_record/_list/_get` | Pass/fail of a skill or effect on a named worker | MCP:1040-1067 |
| `avt_job_submit/_status/_logs/_outputs/_cancel/_list` | Render jobs: edit, vfx, qc, blender, beat_cut, putback | `jobContract.ts:140-179` |
| `avt_worker_register/_list/_check`, `avt_cache_report` | Worker manifest; tool versions vs a skill's needs; cache eviction that never evicts originals or locked masters | `jobContract.ts:188-218` |
| `upload-asset`, `ingest-provider-job`, `provider-jobs-tick`, `fal-queue-poll-proxy` | Raw upload; server-side result ingest; job runner; Fal poll | EF |
| Runs / Assets / Produce Video pages | Batch runner; asset library; video composer | `src/pages/BatchRunsPage.tsx` etc. |
| `workers/edit-render` | worker.mjs, putback.mjs, run-once-putback.sh, blenderProbe | folder |

## J. Offline scripts, `scripts/edit/*.py` ($0)

| Script | Purpose |
|---|---|
| `body_only_swap.py` | Clothes from the Genjutsu output, everything else original pixels (proof 0) |
| `face_track.py`, `head_fit.py`, `silhouette.py`, `segmenters.py` | Put-back helpers: face tracking, head fit, mask tightening, MediaPipe/SAM3 matte |
| `sam3_matte.py`, `sam3_matte_runner.py`, `segmenter_compare.py`, `ysl_mask_benchmark.py` | SAM 3 matte (runner uses a paid GPU only with credentials); compare masks |
| `swap_rate.py`, `dressed_4k.py`, `paste_region_swap.py`, `recolor_cap_jeans.py` | Swap to source frame rate; dressed take at 4K; region paste-back; recolour his own cap/jeans |
| `face_check.py` | Generated face beside his real face (only for generated/redrawn faces) |
| `mouth_scan.py`, `silent_runs.py` | Lip gap over a take; silent moving stretches for b-roll windows |
| `ring_flicker.py`, `hat_geometry.py`, `matte_stability.py` | Seam flicker, hat shape, matte steadiness |
| `matte_repair.py`, `matte_minus_green_backdrop.py`, `key_green_screen.py` | Restore a dropped dark garment; remove green backdrop |
| `place_him_over_plate.py`, `composite_over_plate.py`, `composite_environment.py` | His real clip over a (moving) plate |
| `replace_him_in_clip.py`, `still_mouth_in_clip.py` | His real take in place of a generated him; close a generated mouth |
| `figure_over_plate_still.py`, `place_still_figure_on_plate.py`, `photo_people_cutout.py`, `clip_in_wall_frame.py` | Figures on plates; people-only cutout; clip in a wall frame |
| `still_face_putback.py`, `still_face_from_photo.py`, `still_head_pasteup.py`, `head_mask_no_collar.py`, `neck_to_face_tone.py`, `neck_match_clip.py` | Still face put-back and neck tone |
| `wan_face_putback.py`, `wan_face_putback_track.py` | TEST only |
| `compose_cover_still.py`, `compose_cover_from_still.py`, `cover_cutpaste_smaller.py`, `cover_regrade_figure.py` | Cover composites |
| `garment_*.py`, `hem_repair.py`, `source_silhouette_condition.py` | Deterministic garment fixes and tracking |
| `propagate_keyframe.py`, `hero_schedule.py`, `hero_stills_qa.py` | Keyframe propagation lane |
| `render_broll_slots.py` | b-roll slots render |

Also: `scripts/alter/` (run_draft, conform_draft, track_mouth, face_evidence), `scripts/qa/` (realism_gate,
hero_gate, composite_verify, coverage_qa, look_consistency), `scripts/vfx/blender_job.py` (headless Blender argv).

## K. Blender, `scripts/edit/blender/*.py` ($0)

| Group | Scripts |
|---|---|
| Camera measurement | `measure_camera_vps.py`, `solve_camera_height.py`, `storm_lasalle_measure_plate_camera.py` |
| Placing him | `level_and_place.py`, `prep_performer.py`, `feet_from_placed.py`, `setup_comp_inputs.py`, `measure_plate_light.py` |
| Showroom (YSL c033) | `build_scene.py`, `comp_scene.py`, `room_layers.py`, `room_layers_still.py`, `room_motion.py`, `snow.py`, `verify_scene.py`, `review_clips.py` |
| Gallery (Allen) | `gallery_rebuild_allen.py`, `gallery_bench_rejected.py` |
| Hyenas set | `hyenas_set_build.py`, `hyenas_set_layers.py`, `hyenas_set_matte.py`, `hyenas_set_comp.py`, `hyenas_performer_depth.py` |
| Storm set (Partnership) | `storm_set_build.py`, `storm_set_comp.py`, `storm_him_comp.py` |
| Meditate terrace | `workers/blender/terrace_set2.py` (in the repo since 9 Dec 2026; the crane job runs it). The rest of its chain is on the Studio (`docs/videos/meditate/build/05_BLENDER_SET.md`) |

The Blender MCP (`mcp__blender__*`) drives a running Blender interactively (scene, inspect, look, render): use it to
look at and check a set, not in place of the scripted chain (`HANDOFF_BLENDER_MCP_LIVE_AND_MEDITATE_WHITE_GUARDS_2026-12-07.md`).
