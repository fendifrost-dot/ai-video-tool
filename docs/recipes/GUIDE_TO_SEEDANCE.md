# A guide clip, then Seedance makes the picture

**Status: one draft made, none judged by him. No result made this way has been approved.** OBSERVED, 11 Dec 2026: one
plate was generated from a guide (Meditate B1) and his real take was masked in over it; see
[The first run](#mask-in-first-run). The routes on this page are under "Needs confirmation" in
[`../_shared/VERIFIED_METHODS.md`](../_shared/VERIFIED_METHODS.md). A draft is a test, and the post says so.

Fendi, 10 Dec 2026: "we were supposed to build thr 3D scene out with the movements and then generate it inside
higgsfield seedance to get precise movements, character and scene continuity." The rule, on one page:
[`../rules/BLENDER_SCENE_THEN_SEEDANCE.md`](../rules/BLENDER_SCENE_THEN_SEEDANCE.md).

The Blender scene's render of a shot is a **guide clip**: where things are, how the camera travels, where people stand
and how they move. It is not the picture. Seedance on Higgsfield generates the picture from it. The guide clip is
rendered by an AVT job on the worker and filed as a video asset of the project (a separate change; this page starts
from that asset's id).

## Which route

| The shot | Route | Section |
|---|---|---|
| He is not in it: the place, a fight, people from stand-ins | `montage-shot` with `guide` (Seedance 2.5 reference-to-video; the guide is the one reference video) | [Guide to Seedance](#guide-to-seedance) |
| He is in it and has **filmed the performance** | The guide is rendered **without him** and goes to `montage-shot` with `guide` (the place and its people). His real take is then **masked in** over that plate with the same camera move. No model touches him and nothing of him is generated ([`../rules/MASK_HIM_IN.md`](../rules/MASK_HIM_IN.md), 10 Dec 2026) | [Guide to Seedance](#guide-to-seedance), then [Mask him in over the plate](#mask-him-in) |
| He is in it and **never filmed** the action | recipe F, or an ALTER pass he asks for. Not decided by this page | [`BROLL_WITH_HIM_STILL_MOUTH.md`](BROLL_WITH_HIM_STILL_MOUTH.md) |

A shot he is in, given a `guide` on `montage-shot`, is refused in words (`guide_with_him_is_masked_in`) and pointed
at the mask-in: the plate guide goes to Seedance without him, and his real take is laid over that plate. The answer
is the same whatever the call says of his mouth, because nothing of him is generated on this route
([`../rules/MASK_HIM_IN.md`](../rules/MASK_HIM_IN.md)). Until 11 Dec 2026 the answer pointed at an ALTER pass
(`guide_with_him_goes_to_alter`); that wording is gone.

<a id="guide-to-seedance"></a>

## Guide to Seedance

For a shot he is not in. One call, `avt_call` `montage-shot`:

```json
{
  "projectId": "<project>",
  "shotId": "<shot>",
  "guide": { "assetId": "<the guide clip's asset id>" },
  "continuous": {
    "action": "<what is in the shot, what each figure does, and the light>",
    "resolution": "720p"
  },
  "dryRun": true
}
```

- `guide` goes with `continuous`. A montage cuts between angles, so it cannot follow one camera path
  (`guide_needs_continuous`). On a performance shot, say `continuous.withHim: false` for a shot of the place.
- `continuous.action` is required. `camera` and `endMotion` are optional: the guide carries the move.
- `seconds` is a number and defaults to the guide's length. It is sent whole, 4 to 15. Asked outside that, it is sent
  at the nearest of the two and the dry run says both ("20 s was asked; 15 s is sent"). Text (`"9"`) is refused
  (`bad_seconds`), never read as a number and never dropped in silence.
- `resolution` is `480p`, `720p` (the default) or `1080p`: the caller picks. `images` are the pictures after the
  place (`@Image2` …), each with what it is.
- The model is the one this lane sends (`seedance-2.5-reference`). No framing rule, lens or move is added.

### What is sent

| Label | What | Its role in the prompt |
|---|---|---|
| `@Video1` | the guide clip, the only reference video | the camera path, the framing through the move, where each figure is and how it travels, the timing. Nothing of its look |
| `@Image1` | the scene's place still (the newest usable plate of the scene the shot falls in) | the look of every frame |
| `@Image2` … | `continuous.images`, in order | what the caller says each is |

No audio is sent. The request is `mode: "reference_to_video"`, `generate_audio: false`, the project's frame.

**A reference linked to the shot outranks the scene's newest still.** OBSERVED, 11 Dec 2026 (Meditate C2): the
shot still carried a link (`shot_asset_assignments`, role reference) to the stair plate he had rejected, and the
first dry run named that picture as `@Image1`, not the new lookout still filed on the scene. A link to the new still
with a lower `sort_order` than the old one put it first; the old link is kept. Read `@Image1`'s path in the dry run
on every send, and link the new still on the shot when the shot's scene has been rebuilt.

**A fall drew a wound.** OBSERVED, 11 Dec 2026 (C2, job `99d6706a`): the action said the guard falls to an arrow and
named no blood; the clip drew a red wound on his chest once he lay face up (frames 51 to 97 of 97). The re-roll
turns him away from the camera as he falls and says "His robe stays clean white: no red, no stain, no blood, no
wound". Say it in the action text of every shot where someone is struck.

**A guide may be 16:9.** `size` is `720x1280` or `1080x1920` (9:16), or `1280x720` or `1920x1080` (16:9, added
19 Dec 2026 for Choose My Enemies Wisely, a widescreen video). The focal stays on the frame's height in both, so on a
16:9 guide a given `focal` shows more width than the same number on a full-frame stills camera: 24 mm here is about
as wide across as 13.5 mm on full frame.

**The guide camera's focal is on the frame's HEIGHT.** A guide's `focal` is millimetres on a 36 mm sensor fitted
to the frame's height (`workers/blender/shot_guide.py`, sensor fit vertical), also for a 9:16 frame. A take
camera's own lens in guide terms is `focal_px / take_height_px x 36`: camera 6547 is 29.3 mm and camera 6550 is
14.67 mm (from the focals in [`../videos/meditate/build/11_CAMERAS_AND_PORTING.md`](../videos/meditate/build/11_CAMERAS_AND_PORTING.md)).
A lens zoom of z times a take's own lens is z times that. OBSERVED, 11 Dec 2026: A2's first guides were saved
with the width in that sum (16/9 too long) and rendered almost twice as tight as meant; the mask-in report's
`shown_px_per_take_px` (1.32 where 0.72 was meant) showed it on a $0 render, before anything paid was sent from
them. Read that number on the first $0 render of a new guide.

### The prompt

Built by `supabase/functions/_shared/guidePrompt.ts` (`guide-v1-2026-12-10`). For a 6 s shot of the terrace:

> @Video1 is a previs of this shot, rendered from a rough 3D scene. It is the layout, not the picture: follow it for
> the camera path from the first frame to the last, the framing at every moment of the move, where each figure is and
> how each one travels, and the timing of all of it. One continuous take, 6 seconds: a single unbroken shot — no cuts,
> no edits, no scene change, no fade, no flash, no second angle, from the first frame to the last. Copy nothing of how
> @Video1 looks: its plain surfaces, flat colours, stand-in figures and flat lighting are placeholders, and none of
> them is in the result. The look of the place is @Image1's: its architecture, materials, colours, weather and light,
> in every frame. What is in the shot, and who each stand-in figure of @Video1 is and what each one does, is this:
> *{action}*. The light: *{the shot's lighting entity, when it names one}* Every frame is the same kind of picture as
> @Image1: never a previs, a 3D render or an animatic.

- **The light.** When the shot row names a lighting entity, its words are added as "The light: …". That is the only
  light the tool adds on this path. The continuous take's winter-dusk line is never added here, so a shot with no
  lighting entity gets a light only if the action text says it. On Meditate the light is written in the action text
  on every send, entity or not.
- A verb per figure, each on his own timing, never a column in step; no blood, gore or wounds; a staff is a plain
  wooden staff (the Meditate prompt rules, [`../videos/meditate/build/10_GENERATED_SHOTS_AND_SENDS.md`](../videos/meditate/build/10_GENERATED_SHOTS_AND_SENDS.md)).
- Each of `action`, `camera`, `endMotion` and a picture's words is at most 1,200 characters. A longer one is refused,
  never cut.
- It is a generation goal. It never says "Edit @Video1": the provider refuses edit wording on reference-to-video
  (request `01a21ac7`, 26 Nov 2026).

### The dry run

`dryRun: true` sends nothing, signs nothing and writes nothing. It answers with:

- `prompt` and `request`: the prompt to its last word, `mode`, `modelVariant`, `duration`, `resolution`, `aspectRatio`.
- `labels`: every reference by its label, with its role, asset id and path; the guide's length and the seconds billed.
- `cost`: the estimate's arithmetic (pixels, seconds in and out, tokens, the rate, the video-input factor).
- `guide`: the trace read off the guide's record (below).
- `preflight`: method `guide-to-seedance`, where it stands in the registry, and every difference: seconds asked
  against seconds sent, seconds sent against the guide's length, a guide longer than 12 s, a size never yet charged,
  a guide whose record has no built set id, plan revision or sha256, a method or a price the caller named that does
  not match.
- `unproven`: what no test in the repo can show (the last section of this page).

Read it to the last word, tick [`../PERFORMANCE_SHOT_ORDER.md`](../PERFORMANCE_SHOT_ORDER.md) where the shot is one of
his places, then send the same body without `dryRun`. The model for the shot is the one on the video's approved map.

### What the job records

The `provider_jobs` row is written before the spend. `request_payload_json.settings` carries:

- `method_id: "guide-to-seedance"` and `preflight` (recorded, never a gate; nothing is refused for being off a
  registry row).
- `guide`: `assetId`, `bucket`, `path`, `seconds`, `billedSeconds`, `sha256`, `setId`, `planRevision`, `editRenderId`,
  `madeBy`. The sha256 is the asset row's `sha256` column, else `metadata_json.sha256`. The built set id and the plan
  revision are `metadata_json.set_id` and `metadata_json.plan_revision`, the keys the worker's built-set outputs are
  filed with today. A record without them is still sent; the trace is then the id and the path (`null` for the rest).
  **Any project video passes as a guide**: nothing checks that the clip is a guide render. When the record has no
  built set id, plan revision or sha256, the checklist says so on the job and in the dry run. It is a remark, not a
  refusal: read it, and check the clip is the shot's guide.
- No `sourceAssetId`: the clip is filed on its shot, unselected, as a generated clip, never as his take.

### Refusals

| Answer | When |
|---|---|
| `guide_needs_continuous` (400) | a guide without `continuous` |
| `guide_with_him_is_masked_in` (422) | a guide on a shot he is in (a performance shot without `withHim: false`, or `withHim: true`), or with `reference`. One answer whatever his mouth does: send the plate guide with `continuous.withHim: false` and no reference, then lay his real take over the plate with the mask-in |
| `bad_guide` (400) | `guide` is not `{ assetId }` with an asset id (`false`, `""` and `{}` included) |
| `guide_not_found` (404) | no asset of this project has that id. Someone else's asset answers the same |
| `guide_not_video` (422) | a picture, or any file that is not a video |
| `guide_rejected` (422) | the clip is marked rejected |
| `guide_length_unknown` (422) | no length on the clip's record |
| `guide_too_long` (422) | longer than 15 s: every second of the guide is billed |
| `missing_action`, `line_too_long`, `bad_resolution`, `bad_seconds` (400) | the words, the size, or `seconds` given as text (the value is repeated back cut to 40 characters) |

The guide is read as the caller, by id and project, the way `reference.assetId` is.

<a id="guide-to-alter-performance-shots"></a>

<a id="mask-him-in"></a>

## Mask him in over the plate

**Status: first run on his footage on Meditate B1 (11 Dec 2026, three jobs), not judged by him.** OBSERVED, not a pass: the first
result was posted to him as a draft and his verdict is not in. What that run showed is under
[The first run](#mask-in-first-run). It is a $0 AVT job on the Studio (`queue_mask_in`; the worker's method `mask-in`). The
rule it serves: [`../rules/MASK_HIM_IN.md`](../rules/MASK_HIM_IN.md). The job in full:
[`../../workers/blender/README.md`](../../workers/blender/README.md), "Mask him in over a plate".

For a shot he has **filmed the performance** of. His real take is laid over the generated plate, frame by frame,
through the guide's camera. No model touches him and nothing of him is generated. His take is resampled once by
this job (the card pass: his take is sized and positioned to follow the camera); the outline step then changes only
a band at his outline, where edge pixels take the colour of his own neighbouring pixels and a light wrap of the
plate goes on. The report gives the levels and the depth measured.

**What it is.** His take on one flat card. It reads only while the camera stays near the card's front. It is not a 3D
figure. A move that goes to his side is a cut to his side take, or a question for him; it is not this job stretched.

**What it does not do.** It does not relight or grade him to the plate unless a render asks for a relight
([Match to the scene](#mask-in-match): his own pixels multiplied by a smooth light ratio, nothing of him generated;
a test). It puts nothing of the plate in front of him. It does not make or repair his matte (it can firm the soft edge of the whole matte when a render asks:
[Firming the soft edge](#mask-in-matte-edge)), and it can change his matte in fixed places a caller types
([Hand-given shapes](#mask-in-matte-shapes)). When a render asks, it brings the PLATE to his white and lays his
shadow on the plate ([The plate to his white, and his shadow](#mask-in-shadow)); both change the plate, and so what
shows through his soft edge.
A result is a draft of the placing and the outline.

**How sharp he comes through.** The picture is the guide's size and no larger, and his take is resampled once to
fit it. Measured on stripes at 1:1: on the pixel grid the card pass keeps 99% of detail 1 pixel wide; half a pixel
off the grid it keeps 0% of detail 1 pixel wide, 71% of 2 pixels and 87% of 4. Shown between 0.75 and 1 of its
own size, detail finer than the frame's pixels can shimmer as the card moves, and sharpness can breathe as a move
crosses 1:1. Shown smaller than that, his take is averaged down to the frame. The report says at what scale he is shown on the first frame, the last and the
frame where his face is widest (`render.card_resample.shown_px_per_take_px`).

### The order

Tick each line in the chat with its evidence. A line that cannot be ticked: stop and tell him.

1. **Two guides, one camera.** The plate's guide has **no take card** (the place and its stand-ins); it is what goes
   to Seedance ([Guide to Seedance](#guide-to-seedance)). The mask-in's guide has **his take on one take card** and
   the **same** `frames`, `size` and `camera` (keys, interpolation, shake). Save the second from the first's spec with
   the card added; read both back with `shot_guide_get` and compare the camera blocks. Nothing in AVT ties the two.
   **The plate's guide leaves out the set's copy of what his take brings.** His take carries his own cushion. If
   the plate's guide draws the set's cushion too, Seedance draws one in the plate, and it shows under and beside
   his (OBSERVED, 12 Dec 2026, Meditate C3, B1 and C6). So name it in the plate's guide:
   `"set": { "id": "...", "plan_revision": N, "leave_out": ["cushion"] }`. A name is a top-level object of the
   set's plan, as `set_plan_get` shows it. Only that guide's render changes; the plan is not changed. A name the
   plan does not have stops the render and is listed. Read `render.set.left_out` in `shot_guide_get` and look at
   the guide's first still before anything is sent: the object must be gone, and nothing behind it may show void.
   Nothing is left out unless the guide asks. Built 12 Dec 2026; not run live, and no plate has been generated
   from such a guide yet. Format: [`../../workers/blender/README.md`](../../workers/blender/README.md), "The spec".
2. **His take and its matte are in the project** as two video assets with the same count of frames, **both at 24
   frames a second** (23.976 counts): a take or a matte at another rate stops the job in words, unless
   `options.take_frame_map` is `"index"`, which pairs them by frame number as they are and changes his speed
   against the song. Use the original take where there is one: a take that is already a placed or derived copy is
   resampled once more by this job, and the report warns when the asset's row says so.
   **The take keeps its own colour outside his outline** (his room, or the placement's own edge colour): the matte
   does the cut. A take already cut or multiplied to black by a soft matte carries black in his soft edge, the
   mask-in multiplies it by the matte once more, and a dark hairline shows round him on a bright plate. OBSERVED on
   Meditate A2, 11 Dec 2026: jobs `38222bb3` and `578f85e3` (take `851b599a`, cut to black) drew the line round his
   scalp, shoulder and robe; `c751cbb1`, `1d5c3754` and `0ed8bd3d` (take `82d76603`, his room kept, same matte) did
   not. The report's `matte.cut_to_black` count read 0 on both: it finds a hard cut to black, not a take darkened in
   proportion to a soft matte, so it does not catch this. Look at the head still.
   (`avt_upload_asset` / `avt_file_asset`; the matte from `matte-video-proxy`, as delivered). The card's
   `start_frame` and `count` put the right take frames on the guide's frames: his mouth on the song is the take's own
   sync, so the card's first take frame is the take frame at the shot's song time (`performance_syncs`).
3. **The plate is in the project** as a video asset: the clip Seedance made from the plate's guide. Note its id, its
   frame count, its rate and its size (`avt_asset_describe`).
4. **Read the plate against the guide before queueing.**

   | The plate | What the job will do |
   |---|---|
   | 24 fps, the guide's shape, at least `frames` long | Run. Another size is resized once (bicubic, no model). |
   | Shorter than the guide | Stop, in words. Save both guides with fewer frames, or generate a longer plate. It is never held or looped. |
   | Another shape | Stop, in words. |
   | Not 24 fps | Stop, in words, unless `options.frame_map` is given. `"index"` changes the plate's speed; `"nearest"` drops or repeats plate frames. Say which was used in the post, with the report's sentence. |
   | Names no colour matrix | Decoded as BT.709 when it is 720 pixels high or more, with ffmpeg's own reading under that. The report and a warning say which. The same holds for his take. |

5. **Queue.** `queue_mask_in` with `project_id`, `guide_id` (the guide with his card), `plate_asset_id`. Leave
   `options.finish` out for the chain's numbers (edge colour 3, wrap 0.15, grain 1.7 once, last; the edge tween is
   written down and not applied). Change one number per pass, and say which.
6. **Read the result** with `mask_in_get` (`mask_in_id`).
   - **The proof is 0** (`render.proof.levels`, in words in `render.proof_line`). What it is: the pre-grain frames
     as written, read back from disk, equal the card pass's frames to the level on the deep core of his matte
     (alpha 1, eroded past the reach of the outline finish; `render.proof.erode_px_least` to `erode_px_most` px). A
     job whose proof is not 0 is not filed. What it is not: it does not cover the card pass, which resamples his
     take once; it does not cover the band at his outline, which the finish changes; grain and one encode follow.
   - **What the finish changed nearer his outline** (`render.finish.core_change`): levels, how many pixels, how
     deep in px. It is a warning line when it is not 0. With the wrap at 0.15 it is the wrap's band.
   - **What the job did to his pixels** (`render.his_pixels`): no model, resampled once, the outline band.
   - **The plate's sentences** (`render.plate.said`): what was paired to what, what was resized, what was unused.
   - **The warnings**, each in his words if it matters: the card seen from the side; the matte not solid inside him
     (the plate shows through his body); his card out of frame; a take that looks cut to black outside a hard
     outline while its matte is soft (with `edge_colour` at 0 a dark rim shows); pixels the outline step touched
     inside him at his head; a file decoded by the untagged rule; a take that is already a placed copy.
   - **His face's width** in pixels, first, last and widest.
7. **Look at `still_head_closest.png` at full size before anything is posted.** His ear, his earring, his cap edge,
   his beard line, against the plate. Beside it, `still_head_closest_outline_touched.png` is the same crop with
   every pixel the outline step touched marked magenta: marks belong at his outer edge, and marks inside him (a
   hole in the matte, a soft patch on his face) are counted in the report and are the matte's to fix. A halo, a strip of the take's wall, or a hole is the matte's, and the fix is the
   matte's row in [`../PROBLEM_INDEX.md`](../PROBLEM_INDEX.md), measured first; never a hold, a choke or a re-key.
8. **Watch the clip in motion, with the song** (the song review copy), start to end, before posting: does he slide
   against the floor, does the plate's move match the card's, do stationary things stay put.
9. **Post it as what it is:** a draft of his take laid over the plate, not relit, not graded, not judged; the proof
   in the report's own sentence and what it does not cover; the scale he is shown at; the warnings; the head still; the steps run against the chain
   ([`../videos/meditate/build/01_THE_CHAIN.md`](../videos/meditate/build/01_THE_CHAIN.md)) and the steps not run.

<a id="mask-in-first-run"></a>

### The first run (Meditate B1, 11 Dec 2026). OBSERVED, not judged by him

Guide `b48d6786` (revision 2, take 6547 frames 500 to 630 on its card) over the Seedance plate `a5b700b6` (720 by
1280, 145 frames, made from the plate guide `b749ce01`). Three $0 jobs, each with the proof at 0.

| Job | Outline finish | What the closest frame showed (his take shown at 1.82 of its own size) |
|---|---|---|
| `e1d91fe2` | the chain's numbers: edge colour 3, wrap 0.15 | a pale flat band about 13 frame pixels wide round his scalp, with a contour line inside it, and his left ear smudged. The edge colour step gave the whole soft edge of his matte (7 take pixels, so 13 on screen) one flat colour |
| `77942cf6` | edge colour 0, wrap 0 | the band gone; the rim of his ear soft, because the matte's soft edge crosses it. This one was posted |
| `98d88340` | edge colour 1.5, wrap 0 | a faint contour line back on the scalp; the ear as in the second |

- **The chain's outline numbers do not carry to a close framing.** They were approved with him at 0.9 of his size on
  a 4K frame, where the same band is about 6 pixels of 3840. Shown larger than his take's own size, look at
  `still_head_closest.png` before anything else, and try edge colour 0 and wrap 0 first.
- **The matte on this take is about 3 take pixels inside his real edge**, and the take's own picture holds his real
  pixels out to the matte's outer limit. So the soft edge is him, not the room behind him, on most of his outline.
  His ear rim and earring are the exception: thin parts the soft edge crosses. A cleaner ear at a close framing is
  a matte question; this job does not make or repair a matte. It can firm the matte's soft edge when asked
  ([below](#mask-in-matte-edge)).
- **He did not slide.** His cushion against the plate's flagstones, tracked on the finished frames: within 3.5 px
  of 1920 through frame 37 and 4.4 px at frame 43, after which the floor leaves the frame. The plate's push-in
  drifts from the guide's by about 2.5% at the end, where no floor is in frame.
- **Not done on that draft:** no relight or grade to this plate (his light is the 5 Dec relight to the earlier
  terrace still), no shadow of him on the floor (an option since, [below](#mask-in-shadow)), no lens match, no performance match, and it was judged from frame
  sheets and measurements, not played. The plate is 720p shown at 1080 by 1920.

<a id="mask-in-matte-edge"></a>

### Firming the soft edge of his matte (built 11 Dec 2026; a test, not judged by him)

Fendi, 10 Dec 2026, on the B1 draft: "Please fix the mask on my ear as well". Then, 11 Dec 2026: "Is a mask touch up
built in or a broad refine? Because I'm confused how this would be built in that it is broad enough that it is
practical". The answer, as built:

- **It is a broad refine, not a touch-up.** Two numbers of a mask-in's finish, `matte_floor` (0 to 0.4, off at 0)
  and `matte_ceiling` (0.5 to 1, off at 1). With either moved, matte values at or under the floor become clear and
  values at or over the ceiling become solid, on his whole outline and on every frame. Nothing is marked at the ear
  and nothing is painted. No model touches him.
- **Why broad is the practical form.** The ear is a symptom. The cause is general: a soft edge a few take pixels
  wide, shown larger than the take's own size, spreads over any thin part. That happens on any close framing of any
  take, so one setting per render covers it with nothing to mark.
- **What it costs.** It firms his collar, beard and shoulders with his ear. A strong setting brings out a fringe of
  the room he was filmed in. It does not repair a matte that is wrong in shape.
- **What a touch-up would be.** A region marked on one frame and followed through the shot, with the correction
  only there. It is a separate, larger tool and is not built. It earns its place only if the broad setting cannot
  fix his ear without hurting his collar.
- **How to run it.** Queue the same mask-in with `finish: { matte_floor, matte_ceiling }` (Setup, "Mask him in",
  "Outline finish"; or `queue_mask_in`). First numbers to try on a close framing: floor 0.15, ceiling 0.6, with edge
  colour 0 and wrap 0. Look at `still_head_closest.png` for his ear and for a fringe along his collar. Post it
  beside the same shot with the two numbers off, as a test (`docs/PROBLEM_INDEX.md`: "a matte fix only as a test
  shown to Fendi").

**Live, 11 Dec 2026.** The matte edge option went live that day: the migration applied through Lovable and the
live function read back with both rows; `edit-render-worker-api` and `avt-mcp` redeployed; the front end
published; the Studio worker pulled and restarted with no mask-in in flight.

**First run on his footage, 11 Dec 2026. OBSERVED, not judged by him.** Meditate B1, mask-in `f0696a45`, job
`834df378`, finish `matte_floor` 0.15, `matte_ceiling` 0.6, `edge_colour` 0, `wrap` 0.

- Proof 0 on 128,007,952 pixels on 131 of 131 frames.
- In the head crop of frame 131, of 27,802 part-clear pixels, 12,144 went solid and 8,232 went clear.
- The soft edge at his head measured 2.2 take pixels (4 on screen) on the matte as used.
- Beside the same shot with the matte as it came (job `77942cf6`), the rim of his ear and his earring are defined.
- Seen on stills by the agent: a faint pale line on the lower rim of his ear and pale specks at his beard edge on
  the other side; none seen at his collar or shoulders.
- The count of pixels differing between the two clips rises smoothly through the shot (no single-frame jump).
- Not watched in motion. His words on it: none yet.

The job in full: [`../../workers/blender/README.md`](../../workers/blender/README.md), "Firming the soft edge of his
matte".

<a id="mask-in-matte-shapes"></a>

### Hand-given shapes on his matte (built 11 Dec 2026; a test, not judged by him)

- **What it is.** Up to 8 polygons in `options.matte_shapes`, typed in pixels of his take's own picture. Each is a
  cut (his matte is taken away inside it) or an add (his matte is made solid inside it), with a feather of 0 to 8
  px, on the whole shot or on a range of guide frames. They change his take's MATTE only. Every colour pixel of his
  take stays as decoded, and no model touches him.
- **Where it acts.** On the decoded take frames, before the card pass, in the order given. Every later step reads
  the one matte the shapes leave: the card pass, the matte numbers above, the outline finish, the proof's core, the
  stills and his shadow's caster and contact row.
- **What it is not.** The shapes are not tracked. Each is the same polygon on every frame it names. It suits a thing
  that does not move in the take, such as a cushion or a floor line under him. It is not the touch-up of his ear
  described above: an ear moves, and a fixed polygon does not follow it. A cut can take away part of him as well as
  part of the room.
- **How to run it.** `queue_mask_in` with `matte_shapes: [{ op, polygon, feather, frames }]`. Read the points off a
  frame of his take at its own size (x right, y down). Look at the first, middle and last stills and the head still.
  Post it beside the same shot with no shapes, as a test. Drawing the shapes on the take in the app is the
  follow-up; today they are typed.
- **What the report says.** For each shape: the op, points, feather and frames, the matte pixels over alpha 0.5
  before and after it on the first, middle and last frame it covers, and the most it changed on any frame. A shape
  that changes nothing is a warning, not a refusal.
- **Run on his footage:** once. OBSERVED, 11 Dec 2026, not judged by him. Meditate A2's take on camera 6550
  (take `851b599a`, matte `d085c79f`, 27 frames at 2160 by 3840). The 7 Dec matte ran past his cushion by a
  median 10 px under it and up to about 30 px at its lower-left corner, the same on every frame (the cushion does
  not move in that take). One cut of 27 points, feather 1, traced from the cushion's own red edge over all 27
  frames. Job `4ff004d8` with the cut, job `f335adad` with the matte as it came, on a guide made only for the
  check (`0fbdba2a`, "A2 matte check, cushion (not a shot)"; the picture behind is B1's plate, used as a real
  background). With the cut: proof 0 on 32,181,743 pixels; the cut changed 20,113 to 20,143 matte pixels a frame;
  pixels over alpha 0.5 on frame 1 went from 1,312,531 to 1,299,794. The step took 6.52 s for the 27 frames at 4K.
  On the last still, at 2.56 times his take's size, the pale strip of his room under the cushion's corner is gone.
  A thin pale edge is left along the cushion's side nearest the corner. Every mask-in on that matte (A2, B4/B5)
  carries this cut.

The job in full: [`../../workers/blender/README.md`](../../workers/blender/README.md), "Hand-given shapes on his
matte".

<a id="mask-in-shadow"></a>

### The plate to his white, and his shadow (built 11 Dec 2026; a test, not judged by him)

Why: he must belong to the room ([`../SHOT_RULES.md`](../SHOT_RULES.md) rule 5), and he is masked in, never redrawn
([`../rules/MASK_HIM_IN.md`](../rules/MASK_HIM_IN.md)). On the B1 draft he sits on the paving with no shadow, and
the plate is bright beside him (luma p50 about 190, p99 about 233; OBSERVED). Both of these steps change the plate.
Nothing is done to his take's pixels inside the core of his matte: the proof is taken with them on. At his soft edge
and in the wrap band the picture is a mix of him and the plate as finished, as it always is, so a darker or warmer
plate makes that band darker or warmer.

- **The plate to his white** (`scene_gain_r`, `scene_gain_g`, `scene_gain_b`, 0.2 to 2, off at 1). The chain's step
  1 of the finish, the scene to his white, moved onto the plate: each plate channel multiplied in linear light
  before he is laid over it. The chain's own numbers (0.701, 0.724, 0.679) were read off the Blender terrace plate,
  not off a generated plate. No number is a rule. Read the gains off this plate beside his take before using them
  (RECOMMENDATION).
- **His shadow** (`shadow`, 0 to 0.9, off at 0; `shadow_soft`, the sun's width, 0 to 12 degrees, 4 when left out).
  One more Blender pass, through the guide's camera, on ONE flat ground plane at the height of his contact: the
  bottom of the lowest solid row of his matte on his card, the median over the shot, as a height through his card's
  own place (not an assumed 0). Only the sun of the set's plan (`sky.sun`; a plan with no sun stops the job in
  words), the plane and his caster are in that pass: the guide's set and its stand-ins are not built. The caster is
  his take's matte on a copy of his card, turned square to the sun: **his front outline turned to face the sun, an
  approximation of his shape from the sun's side, not his true side outline.** It turns at most 90 degrees (the
  nearer of the two ways square to the sun), so his left stays his left. The turn grows with height about the upright line through the
  middle of the lowest band of his matte: the row of his contact is not turned, so his base stays on his card's own
  line along its whole width and his shadow starts there, and the top of his outline takes all of the turn (turned
  whole, the ends of a wide seated base swung off his base: 13 px in the test). The pass gives a factor (lit with him over lit without him, 32
  samples, 4 shadow rays, not blurred); the plate is multiplied by `1 - shadow x (1 - factor)` in linear light. 0.72
  (shadow at 0.28 of lit, a sun 4 degrees wide) was the look on the earlier c16 shot
  ([`HIS_TAKE_IN_A_BUILT_PLATE.md`](HIS_TAKE_IN_A_BUILT_PLATE.md)); it is that shot's number, not a rule and not the
  default. That shot also had a thin contact line under him; this job does not draw one.
- **Its limits, said with every post.** (1) It falls on one flat ground plane at the height of his contact, seen
  through the guide's camera. It does not climb a wall, a step or anything else, and it does not know what the plate
  drew on its floor. The plate followed the guide's camera only approximately, so it can sit slightly off the
  plate's floor. (2) The caster is his front outline turned to face the sun, turned at most 90 degrees so that his
  left stays his left. (3) The plate's own light is whatever the generator drew and can disagree with the set plan's
  sun, so his shadow can point another way than the plate's own shadows: look at it. (4) The guide's set and its
  stand-in people are not in this pass: nothing of them receives his shadow or casts one. So under a roof or inside
  a hall, where the plan's sun would not reach, his shadow is still drawn: leave the shadow off for a shot there.
  (5) Nothing else of the plate casts onto him and he takes no light from it. (6) It is a draft step, a test until he
  judges it.
- **What the report says.** The numbers, the sun used and where it was read from, the ground plane's height and how
  it was found, the caster's turn and pivot, on how many frames the shadow is in the picture, its pixel count on the
  first, middle and last frame, and the pass's seconds. OBSERVED on this machine with the ground plane: 3.9 s on the
  synthetic run (6 frames at 720 by 1280); 0.93 s a frame at 1080 by 1920, so about 2 minutes for a 131-frame shot.
- **How to run it.** Queue the same mask-in with `finish: { shadow, shadow_soft }` and, apart, the three gains. One
  change per pass: post it beside the same shot with the numbers off. Look at which way the plate's own shadows
  fall before anything else. Watch the clip in motion with the song for the shadow sliding against the plate's
  floor.

#### The first runs on his footage (Meditate B1, 11 Dec 2026). OBSERVED, not judged by him

- **The plate to his white.** Job `179d2668`: the plate's highlights (luma p99) went from about 235 to about 200;
  him unchanged; proof 0.
- **His shadow, cast on the guide's set** (the pass as it was merged in #653, before this fix). Job `5936221c`,
  shadow 0.72, shadow_soft 4, sun at elevation 45 and azimuth 264, card heading 180, caster turned -6 degrees. The
  fault, in the tool: the shadow followed the guide set's fine geometry, which the generated plate never matches.
  - It landed on the tops of the palace set's individual paving slabs, so its outline was slab-shaped polygons with
    lighter grout gaps, and thin bright lines ran through it where slab risers faced away from the sun (factor 1
    inside his shadow).
  - It was detached from him: about 70 pixels of fully lit plate sat between the bottom of his cushion and the start
    of the shadow (frame 1, 1080 by 1920). The guide has a cushion block under his card; its front face was turned
    from the sun and took none, and the floor shadow only started beyond it. His take's matte already holds his
    cushion, so that block stands in for something his card holds.
  - `in_shadow.px` fell from 249,491 on frame 1 to 0 by frame 86 as the push-in framed the floor out. That part is
    expected.
  - The pass took 237.7 s for 131 frames on the palace set (1.8 s a frame, against 1.28 s measured on the terrace).
- **The fix** (this change, on the brief of the agent that runs the build; not his words): the receiver is one flat ground plane at the height
  of his contact, and the set is not built in that pass (above). In Blender tests the shadow starts at his base
  within 2 pixels and no lit pixel is enclosed in it. It has not been run on his footage yet.

- **Lit floor between part of his base and his shadow** (seen on a mask-in of Meditate C3, 12 Dec 2026, on the ground plane, as reported by the session that ran it;
  the plane's own render was measured on synthetic media and puts a level base's shadow at the base to the
  millimetre). His cushion is not level in his take: its left end ends 67 take rows above its lowest row (about
  45 mm), and the plane stands at the lowest row, so his flat card floats over the plane under the higher part.
  `finish.shadow_base` (off at 0, up to 0.25; built 12 Dec 2026, NOT live yet, run on synthetic media only, a test
  until he judges it) carries his shadow up to his base there, in the picture: in each column of his base where
  his shadow starts under it, the floor between the two is given the darkest level his shadow reaches under it,
  and the first rows of his shadow lighter than that are darkened to it too. The number is the most rows it is
  carried, as a share of his shown width, which is the width of his WHOLE matte on that frame, arms included: size
  it for the frame on which his matte is least wide, give it the height of the strip and no more (on a synthetic
  base shaped as that cushion's, 0.1 closed it and 0.07 left its high end lit). It changes his shadow's factor
  under the lowest pixel of his matte in a column, at no pixel where his matte is 0.5 or more, and light between an
  arm and his body stays; in the written picture his soft edge and the wrap band show the darker plate, as with
  his shadow itself. A hand or a hem hanging that near the floor is taken for his base: check them on the stills.
  Read the report's three warnings before posting: `beyond` and `higher` (lit floor left under part of his base
  because the number was too small for that frame) and `gaps` (frames on which nothing was carried between frames
  on which it was; a stray patch of matte under him does that). It is not in the set's light record. The contact
  shadow is another thing (a band under his outline
  whether or not a shadow starts there) and did not close this strip.

The job in full: [`../../workers/blender/README.md`](../../workers/blender/README.md), "His shadow" and "His shadow
carried up to his base".

<a id="mask-in-sky"></a>

### The plate's sky brought to a colour (built 11 Dec 2026; a test, not judged by him)

Why: the plates of one scene must read as one place and one hour. On Meditate scene 1 one plate came back with a
deep blue sky (CIE Lab about lightness 50, green-to-red +2, blue-to-yellow -36) while the others are a pale haze
(about 80, -1, -6); OBSERVED by the agent that runs the build. He asked for a sky and colour match. This step is
the sky part of that, on the plate only.

- **What it is.** Five numbers of `options.finish`, off unless given. `sky_r`, `sky_g`, `sky_b` (0 to 1, sRGB; all
  three or none) are the colour the plate's sky is brought toward. `sky_amount` (0 to 1) is how much of the shift
  is applied: 1 when a colour is given and it is left out. `sky_reach` (8 to 60, 26 when left out) is how far from
  the plate's own sky colour the shift reaches.
- **What it does.** Once for the render the job measures the plate's own sky colour: the middle colour of the
  smooth part of the top 30% of the plate, on up to five plate frames. Then every plate pixel is moved toward the
  target by how near its colour is to that measured colour: wholly within 0.4 of the reach, falling smoothly to
  nothing at the reach. The same measured colour and the same target on every frame: it is not an outline found
  frame by frame. The key does have an edge, in colour: where the plate's colour passes out of the reach the shift
  stops. It runs first, before the gains, his shadow and him: with a scene gain on, the finished sky is the target
  times the gain, not the target.
- **What it does not do.** It shifts colour. It does not draw clouds, and it does not change the shape of the sky.
  It finds the sky by its colour: water, a reflection or pale blue cloth of a near colour moves with it, and with
  a pale or grey sky, pale stone, white cloth and cloud are within the reach and move with it. Parts of the sky
  further than the reach from its middle colour are not moved, and where the sky grades out of the reach a band
  can show: look at the sky from top to horizon. It does
  not change the light on the ground or the walls, which can then disagree with the new sky. It does not match the
  rest of the plate's colour to another shot.
- **No sky to read.** If under 2% of the pixels looked at are smooth, nothing of the plate is changed, the job goes
  on, and the report says so. A plate with a smooth wall or ceiling at its top and no sky would have that read as
  its sky: leave the numbers out for a shot with no sky.
- **What it does to him.** It changes the plate. Nothing is done to his take's pixels inside the core of his matte
  (the proof, taken with it on). At his soft edge and in the wrap band the picture is a mix of him and the plate
  as finished, as it always is.
- **How to run it.** The target is the middle colour of the other sky, as this step's own report prints it for a
  plate (`sky.measured_rgb`, sRGB 0 to 1): a mask-in on a plate whose sky the others should match, run with a sky
  colour asked, reports that plate's own sky colour as measured. Queue the mask-in on the odd plate with `finish: { sky_r, sky_g, sky_b }`. One
  change per pass: post it beside the same shot with the numbers off. Read the report's `sky`: the colour it
  measured, and the share of the plate's pixels the key touched on the first, middle and last frame. If the share
  is far more than the sky's share of the picture, or cloth or water moved on the stills, lower `sky_reach` (a try
  on one frame outside the job left his robe and the stone untouched at 26 and began to touch teal cloth at 34).
  If a rim of the old colour is left where the sky meets the roofline, raise it a little, or lower `sky_amount`.
  The report warns of two things, and neither stops the job: a shift that is large beside the key's falloff (a
  band can show where the sky grades out of the reach, toward the horizon or a cloud: lower `sky_amount`, or raise
  the reach and check what else it takes in), and a plate whose own sky is pale (stone, white cloth and cloud of
  about its lightness are then within the reach: lower the reach, or expect them to move).
  Watch the clip in motion with the song before posting.
- **Live since 11 Dec 2026** (PR 659: the migration `20261211220000_mask_in_sky.sql`, `edit-render-worker-api`,
  `avt-mcp`, the Studio worker and the Setup page went up in one window).
- **The first runs on his footage (Meditate scene 1, 11 Dec 2026). OBSERVED, not judged by him.** The scene's
  reference is the ending he approved (job `6be49520`): its sky in the finished frame reads Lab 74.3, -2.9, -6.4.
  - **A large shift on a graded sky does not hold.** B3's first plate had a deep blue sky that grades lighter
    toward the horizon. The shift (job `2812ea61`, reach 26, amount 1) brought the top of the sky from a distance
    of 40.0 to 0.6, and left a green tint at the horizon and on the snow peaks; the report's band warning fired
    (shift 33.4 against a falloff of 15.6). That render is not usable. The fix that worked was a new plate from
    a place still with the right sky (the still remade on his Gemini plan, linked as the shot's reference, the
    guided send repeated: job `7f6530c1`, 2.219 USD list). So: the sky step is for a small shift on an even sky.
    A plate whose sky is far off and graded is re-plated from a corrected still.
  - **One fixed scene gain does not fit every plate.** The ending's gain (0.701, 0.724, 0.679) put A2's plate
    (own sky lightness 85) at 74.4, right; B4/B5's (81) at 70.5; and the second B3 plate (71) at 61.0, 13 too dark.
    B3 was re-run with the plate as it came (job `fc667619`: 70.1, -0.7, -10.4, distance 6.2). The gain has to be
    worked out per plate from its own sky against the scene's. That is what the match step does (in build).
  - Sky distances from the ending after the pass: B1 3.9, A2 6.8, B4/B5 5.7, B3 6.2. Before it: A2 12.2, B4/B5
    7.1, B3 40.0.

<a id="mask-in-match"></a>

### Match to the scene: contact, relight, sky, gain and shadow in one call (built 11 Dec 2026; a test, not judged by him)

Why: he asked for the colour, shadow and light matching to be worked out inside AVT and repeatable from scene to
scene (11 Dec 2026). The numbers of a scene are saved once on its built set; each shot then asks to match.

1. **Save the scene's light record once** (`set_light_save` on the guide's built set). All fields optional:
   `sky_rgb` (the scene's sky **as it should read in the finished frame**, sRGB 0 to 1: read it off the approved
   shot's finished frame), `sky_reach`, `shadow`, `shadow_soft`, `contact`, the relight's look, and
   `scene_gain_r/g/b` (used only for a plate with no sky to read). `set_light_get` reads it back.
2. **Queue each shot** with `queue_mask_in`: `guide_id`, `plate_asset_id`, `options: { match: true }`. When his
   take is not yet lit for the scene, add `relight: { normal_asset_id, base_colour_asset_id, crop_x, crop_y,
   take_focal_px }` (the two passes made from his take, filed as video assets of the project). On Setup: "Mask him
   in", the "Match to the scene" switch and the "Relight" fields.
3. **What the job then does, in order.** The relight on his own pixels (only with the passes): a smooth ratio,
   nothing of him generated, the sun computed from the set plan and the guide's camera and never typed. On the
   plate: the sky shift (only when the plate's sky is further than 12 from the record's AND strongly coloured
   enough to key; a sky given on the render is always applied), then the gain (one number worked out for this
   plate, the record's sky brightness over the plate's, between 0.6 and 1, never brightening), then his shadow,
   then the contact shadow.
4. **Read `mask_in_get`.** `match` says each number and where it came from, the gain's working (the plate's
   measured sky, the record's, the ratio before and after the limits), the sun in words, and warnings. `relight`
   says the proof (0 levels) and its limits. A number given on the render always wins over the record.

What it does not do. It reads the plate's sky colour and nothing else of the plate: **which side a generated
plate is lit from, and how hard its light is, are still checked by eye.** His own shade in the relight is an
outline rule, not geometry: look at his lap, his hands and his shoulders. The contact shadow does not know the
floor. A plate already darker than the scene is not brightened; the report says so. A match with no passes does
not relight him. The first picture from it is judged by him like any draft.

**The first runs on his footage (Meditate scene 1, A2, B3 and B4/B5, 11 Dec 2026). OBSERVED, not judged by him.**
One call each: `match: true` and `relight` with the take's two Beeble passes. Proof 0 on all three. The relight's
ratio on him ran 0.40 to 2.60 (mean 0.75 to 0.85), changed by under 1% from one frame to the next, and clipped
almost nothing. The gain came out different on each plate, which is the point of working it out: 0.709 on A2
(sky lightness 85.3), 0.806 on B4/B5 (81.0), and 1 on B3 (71.9, already darker than the scene's 74.3: the tool
does not brighten a plate, and says so). No sky was shifted (all three within 12). Seen on sheets, not in motion:
his face goes into shade and his crown takes the light, as on the approved ending; his robe is darker and less
strong in colour (saturation 0.8); his trousers shade unevenly where the outline rule ends. On B4/B5 contact 0.5
darkened the pale strip under his cushion (163 to 130) and did not close it. A second run at contact 0.85
brought it to 80 to 109, level with the slab below (job `d2376eca`). The process is saved in AVT as the draft skill
`match-to-the-scene` (not published).

**The light record was written by a direct update** on that day (through Lovable SQL, inside the door's bounds),
because the agent session's tool list was older than `set_light_save`. A session started after the redeploy has
the tool; use it. Detail and going live: [`../../workers/blender/README.md`](../../workers/blender/README.md), "Contact
shadow, relight and match to the scene".

### What is not known

- Whether firming the matte's soft edge gives him a clean ear on B1 in motion. One render was made (above) and has
  not been watched in motion or judged by him.
- Whether a hand-given shape helps on his footage at all. It has run on synthetic takes only, and it is not tracked.
- Whether the sky step reads a real plate's sky. Its smoothness numbers were chosen on synthetic pictures; a hazy
  or cloudy sky may give a small smooth share, and a sky with strong clouds may be keyed in part only. Whether a
  band shows where a real sky grades out of the reach (it does on a synthetic graded sky with a large shift, and
  the report warns of it). Whether the
  shifted sky sits with the plate's unchanged light on the ground. Not run on a plate of his.
- Whether his shadow, on one flat plane at his contact, sits on a generated plate's floor closely enough to read.
  The one render on his footage was cast on the guide's set and showed the fault above; the ground plane has not
  been run on his footage.
- Whether `shadow_base` reads right on his footage: whether the carried shadow under the high end of his cushion
  sits with the plate's floor, whether a hand or hem near the floor is wrongly taken for his base, and whether his
  matte's lower outline is steady enough from frame to frame that what is added does not flicker. Synthetic media
  only so far.
- Whether a longer or faster Seedance plate keeps the guide's camera as closely as B1's did. If a plate's move
  drifts from the guide's while the floor is in frame, he slides; nothing in this job measures or corrects that.
  OBSERVED, 11 Dec 2026, Meditate B4/B5 (plate `c087adc4`, a lens push with a tilt up, camera not travelling): by
  frame 45 the plate had zoomed 1.3125 against its own frame 1 where the guide has 1.4252, and its frame centre had
  moved 112 px down where the guide's moves 251 (1080 by 1920). Measured outside the job, by a similarity fitted to
  matched features against frame 1. Three re-keys of the mask-in's guide were tried, each a $0 render, his cushion
  measured against the plate's floor under it (frames 6 to 28):
  1. Keyed to the whole frame's zoom and tilt (focal = the first key's focal times the zoom; the tilt from the
     centre's shift over the focal in pixels). His cushion drifted 11 px down the floor by frame 23. A tilt up
     magnifies the bottom of the frame more than its centre, so the whole-frame number is wrong at his contact.
  2. Keyed to the plate's floor at his contact: a box on the floor round his cushion, fitted on the plate alone
     (frames 2 to 44), and each key solved so the front of his cushion lands where that floor goes and at its size.
     Place held to 4 px; his cushion ran 2% narrower than the floor (one scale for across and down).
  3. As 2, with the floor's across scale used for his width. Place within 3 px, width within 0.8% (job `4395e1fd`).
  So his card follows the plate's floor where he touches it, and not the move that was asked for. That only works
  for a camera that does not travel. The measurement and the re-key are done outside AVT, by hand; they are not in
  the tool yet. He has not judged the result.
- Whether the chain's outline numbers suit a 720p or 1080p plate. They were approved at 4K on the built Blender set.
- How his light and colour sit on a generated plate with no relight and no grade.

## Guide to ALTER (performance shots)

**Withdrawn as the route for a shot he has performed (Fendi, 10 Dec 2026, evening CT): "I should be masked into the
shot, not redrawn ... This is not the verified method."** [`../rules/MASK_HIM_IN.md`](../rules/MASK_HIM_IN.md). The
section below is kept as a record of the tool. It is not run on his filmed performance; an ALTER pass on a guide is
only for a redraw he asks for. The refusal in `montage-shot` no longer points here (11 Dec 2026: it is
`guide_with_him_is_masked_in` and points at the mask-in).

For a shot he is in. The guide clip already holds his real take on its card, the set's layout and the camera move.
ALTER's `new-location` preset is a motion pass: it keeps his performance and the camera frame for frame and changes
the place. So the guide clip is the clip that is edited, and the redraw follows his real take. This is the method the
rule page names ([`../rules/BLENDER_SCENE_THEN_SEEDANCE.md`](../rules/BLENDER_SCENE_THEN_SEEDANCE.md), "How he
appears: the proven method, not a new one"), used unchanged.

**Plain facts first.**

- `new-location` has **not been run on his footage**, and no guide has been through an ALTER pass. The passes on
  record are the Scenario Swap sweater test (26 Nov 2026,
  [`scenario-alter-swap`](../_shared/VERIFIED_METHODS.md#scenario-alter-swap)) and the `action` preset draft (26 and
  27 Nov 2026, [`alter-action`](../_shared/VERIFIED_METHODS.md#alter-action)). The first guide draft is judged by him
  like any redraw.
- **`performance` is about his mouth.** `performance: true` when he raps in the shot: the prompt carries the mouth
  rule and the mouth gate judges the draft. `performance: false` when he is in the shot with his mouth at rest: no
  mouth rule, no mouth gate, and `mouth_scan.py` checks the result is at rest. His face is judged either way. A pass
  with `performance: false` has not been run on his footage either. **Say `performance: false` in the call**: left
  out, the planner reads it as `true`. The shot's type does not decide it: look at the take on the guide's card.
- His face and mouth in the result are a redraw that follows his take. It is not a mouth made from audio, and
  `lipsync-shot` is not part of this ([`../rules/LIP_SYNC.md`](../rules/LIP_SYNC.md)).
- **The mouth score is valid only when his face is about 96 pixels wide or more in the draft.** The 0.65 line was
  measured with his face that size (15% of a 640-wide draft, [`../alter/TEST_2026-11-26.md`](../alter/TEST_2026-11-26.md)).
  A 9:16 draft at 480p is 480 wide, so his face must be about 20% of the frame's width. Under that, say the number is
  outside its calibration and show him the side by side: his eye decides.
- The planner was read for this and nothing in it stands in the way: it does not look inside the clip, so a render
  with his take in it is planned like any take (`src/lib/alter.test.ts`, "a guide clip as the source of a
  new-location pass"). Nothing was changed in ALTER.

**What the guide clip must be** (the limits are ALTER's own, [`ALTER_ACTION_ON_A_RAPPING_TAKE.md`](ALTER_ACTION_ON_A_RAPPING_TAKE.md)):

- At least 4 s. The edit takes its length and frame from the clip and bills its seconds **rounded up to a whole
  second**: render the guide to a whole number of seconds, or pay for the next one (6.04 s bills 7 s).
- A constant 24 or 30 fps. The timing fix refuses a variable-rate file.
- He faces the camera, his head whole, nothing crossing his face. The tracker must find his face on at least 80% of
  the frames, or nothing about the mouth can be scored.
- Him medium or closer, for the face size above.

**The order.**

1. **The guide job.** Render the shot's guide clip from the built set through AVT and note its asset id, its sha256,
   the built set id and the plan revision.
2. **The target frame.** `new-location` needs one: the guide's first frame with the real place around him, as an
   https image. On Meditate it is made in Gemini in his browser, on his plan, from that frame, and filed in the
   project. Without it the plan is blocked.
3. **Plan.** `avt_signed_url` the guide clip, the target frame and three of his face photographs (never print a signed
   link). `avt_alter_plan` with `preset: "new-location"`, `who`, `slots.location`, `performance` (`true` when he raps
   in the shot, `false` when his mouth is at rest), `video_url` = the guide clip, `target_frame_url`,
   `face_image_urls`, `project_id`. Read the prompt. `ready` must be true. With `performance: true` it reads, for
   example:

   > Edit @Video1. Keep exactly the same camera movement, framing, timing and every movement, gesture and expression
   > of the man with the beard, frame for frame.
   >
   > Move the whole scene to the stone terrace of a mountain palace in hard morning sun as in @Image1, which is a
   > frame of this same shot in the new place: new ground, walls, sky and background; same performer, same clothes,
   > same movements and camera path, light motivated by the new place.
   >
   > Nothing else changes. No text, no letters, no logos, no watermarks.
   >
   > This is a performance. Keep the mouth's open and close timing identical to @Video1. Do not invent words, a new
   > mouth shape, or generated speech. The original audio is put back afterwards.
   >
   > The man with the beard is the person in the photographs @Image2, @Image3 and @Image4: the same face, unchanged.

   With `performance: false` the fourth paragraph ("This is a performance …") is not there; the rest is the same.
4. **Draft: the paid step.** `avt_call` with the plan's `draft.function` and `draft.body`, unchanged: 480p,
   `seedance-2.5-edit`. One generation per call. Keep the `providerJobId`. Write the ledger row and the
   `provider_jobs` record row. Put the trace in that row's `request_payload_json.settings.guide`, in the shape
   `montage-shot` writes it (`assetId`, `path`, `sha256`, `setId`, `planRevision`): the row is written by the caller,
   so it holds what the caller writes.
5. **Poll** with the plan's `poll` call (`id` = the `providerJobId`) from a background timer, never a foreground
   sleep. Download `resultUrl` as `raw.mp4`; never print the link. A failed request is not billed: read its message
   before re-sending.
6. **Conform.** `python -I scripts/alter/run_draft.py --take guide.mp4 --raw raw.mp4 --out work/ --mode motion --face …`
   The guide clip is the take here. The draft comes back about 7% fast and is never scored as delivered.
7. **Check.** `avt_alter_check` with the contents of `report.json`. In `motion` mode the motion correlation is gated
   (0.60) with the face read (80%); on a rapping shot the mouth timing too (0.65, within 1 frame). Read his face
   width in the draft's pixels before quoting the mouth number. On a shot with his mouth at rest, run
   `scripts/edit/mouth_scan.py` on the conformed draft instead.
8. **His verdict.** Watch `compare.mp4` and open `face_sheet.jpg` yourself, then post both with the numbers and with
   the song under the clip. He judges the face and the mouth. Record his words the same turn
   (`scripts/alter/face_evidence.py`).
9. **His face put back, when the draft's face is not him: tried and shown, never assumed, never forbidden.** His
   words of 10 Dec 2026 say the face put-back on a generated performance shot is in use
   ([`../rules/LIP_SYNC.md`](../rules/LIP_SYNC.md)). On record there is one failure, on one draft: his face laid back
   onto the 27 Nov 2026 `action` redraw ("Clip 3 is the putback. That's the fail. The face was warping on clip 3.").
   That is a result on that draft, not a ban. So a put-back on a guide draft is made as its own version, watched in
   motion, and shown to him beside the redraw; it is never filed as the picture without his word.
10. **Full resolution, only after his pass.** `avt_alter_plan` again with `draft_check`, `face_approval` (his words,
    quoted) and `resolution`. It is a new render, not an upscale of the draft he saw: send it (step 4), then steps 5
    to 8 again, and he sees it again.
11. **On the board.** The conformed file with the take's audio (the plan's `audio.argv`; the guide render is silent,
    so the audio is the song at the shot's slot, from his take), filed like any shot
    ([`MCP_UPLOAD_AND_FILE.md`](MCP_UPLOAD_AND_FILE.md)), `metadata_json.derived_from` naming this page, the guide
    clip's asset id, the built set id and plan revision, the job and the scores.

Stop after three paid tries on one shot and tell him which step failed and what you measured.

## Cost for a 6 s guide (list, estimates)

| Call | Size | Arithmetic | List |
|---|---|---|---|
| Guide to Seedance | 480p | 409,920 px × (6 s guide + 6 s out) × 24 ÷ 1024 = 115,290 tokens; × $0.0214 per 1,000 × 0.6 | **$1.480** |
| Guide to Seedance | 720p | 921,600 px × 12 s × 24 ÷ 1024 = 259,200 tokens; × $0.0214 per 1,000 × 0.6 | **$3.328** |
| Guide to Seedance | 1080p | 2,073,600 px × 12 s × 24 ÷ 1024 = 583,200 tokens; × $0.0234 per 1,000 × 0.6 | **$8.188** |
| Guide to ALTER, draft | 480p | 6 s × $0.1387 | **$0.832** |
| Guide to ALTER, full resolution | 720p | 6 s × $0.3264 | **$1.958** |
| Guide to ALTER, full resolution | 1080p | 6 s × $0.7858 | **$4.715** |

- Guide to Seedance is `seedanceUsd` in `supabase/functions/_shared/montagePrompt.ts`, unchanged: the guide's whole
  seconds are counted as a video input, the way a take's are. Only 720p with a take as long as the output has ever
  been charged; the 4 s call listed at $2.219 was charged about $1.55.
- The ALTER planner holds no price. The rates are the provider's published ones, read on 27 Nov 2026
  ([`../alter/TEST_2026-11-26.md`](../alter/TEST_2026-11-26.md), "Spend"): the edit is billed on the source clip's
  seconds, rounded up, 4 s minimum, and the input is not added again. The amount billed for the one draft was not read.
- **The two routes round a guide's seconds differently.** The ALTER rows above are for a guide of exactly 6 s. The
  edit rounds **up**: a guide of 6.04 s (145 frames at 24 fps) bills 7 s, so $0.971 at 480p, $2.285 at 720p and
  $5.501 at 1080p. Guide to Seedance counts the guide to the **nearest** whole second, as a take's are counted: 6.04 s
  is 6 s, 6.5 s is 7 s.
- A shot he is in, through ALTER, is a draft and then one full-resolution render: $0.832 + $1.958 = $2.790 at 720p,
  $0.832 + $4.715 = $5.547 at 1080p for an exact 6 s guide, when each passes first time.
- **A guide of 13 to 15 s** is accepted on Guide to Seedance and is longer than any reference video this repo has
  sent: his take is refused as a reference video over 12 s (`RESTAGE_MAX_SECONDS`). The checklist says so on the job
  and in the dry run. It is untested, and it is the dearest call on this path: 15 s out with a 15 s guide lists at
  $8.320 at 720p ($3.701 at 480p, $20.470 at 1080p).

## What Control Center is shown to accept (from this repo only)

Control Center's source is not in this repo. Nothing here was learned by calling it.

- VERIFIED: `mode: "reference_to_video"`, `modelVariant: "seedance-2.5-reference"`, `referenceVideoUrls` as an array
  of **one** video, `referenceImageUrls` as an array. Every call in the repo sends exactly one video
  (`supabase/functions/montage-shot/index.ts`, `src/lib/worldBatch/requests.ts`, `scripts/broll/run_world_batch.py`).
  The guide path sends the same shape, with the guide where the take was.
- VERIFIED: the edit route is `modelVariant: "seedance-2.5-edit"`, `mode: "video_to_video"`, one `referenceVideoUrl`
  (`supabase/functions/_shared/alter/plan.ts`; one live draft, 26 Nov 2026).
- OBSERVED: 1080p is forwarded for `seedance-2.5-reference` (read on GitHub, 27 Nov 2026, `RISK_REGISTER.md`
  MONTAGE-1). 480p on that variant is not shown anywhere in this repo; 480p is proven only on the edit route.
- NOT SHOWN: a second reference video. The provider documents several, but no call from AVT has sent more than one
  and none was ever charged. That is one reason the take and the guide are not sent together.

## What only a paid draft can show

- Whether Seedance follows the guide's camera path, framing and blocking and takes nothing of its look. One draft
  says yes (OBSERVED, Meditate B1 plate, 11 Dec 2026: the push-in within about 2.5% of the guide's zoom at the last
  frame, the look from the place still). One draft is not a rule: a faster or longer move is not shown.
- What Higgsfield charges with a guide as the one reference video, and at 480p or 1080p. The B1 draft's final charge
  was not reported on the job (list estimate $3.328 at 720p, 6 s).
- Whether Control Center forwards 480p on `seedance-2.5-reference`.
- The size and frame count of the clip that comes back: probe the first file. The B1 draft came back 720 by 1280,
  145 frames for a 131-frame guide, colour untagged.
- For ALTER: whether `new-location` holds his face and mouth on a guide clip, whether the place comes back as the
  target frame shows it with the camera moving, what the motion gate reads on a whole-background change, whether his
  face put back onto a guide draft holds in motion, and what the edit does with stand-in figures left in a guide (a
  guide for this route should hold him and the set).
