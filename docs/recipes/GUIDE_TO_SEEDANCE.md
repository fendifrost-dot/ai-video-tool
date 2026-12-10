# A guide clip, then Seedance makes the picture

**Status: untested. No result made this way has been approved.** Both routes on this page are under "Needs
confirmation" in [`../_shared/VERIFIED_METHODS.md`](../_shared/VERIFIED_METHODS.md). The first draft of each is a test,
and the post says so.

Fendi, 10 Dec 2026: "we were supposed to build thr 3D scene out with the movements and then generate it inside
higgsfield seedance to get precise movements, character and scene continuity."

The Blender scene's render of a shot is a **guide clip**: where things are, how the camera travels, where people stand
and how they move. It is not the picture. Seedance on Higgsfield generates the picture from it. The guide clip is
rendered by an AVT job on the worker and filed as a video asset of the project (a separate change; this page starts
from that asset's id).

## Which route

| The shot | Route | Section |
|---|---|---|
| He does not perform in it: the place, a fight, people from stand-ins | `montage-shot` with `guide` (Seedance 2.5 reference-to-video; the guide is the one reference video) | [Guide to Seedance](#guide-to-seedance) |
| He performs in it (his real take is on its card in the guide) | ALTER, preset `new-location`, `performance: true`, the guide clip as the clip that is edited (Seedance 2.5 video edit) | [Guide to ALTER](#guide-to-alter-performance-shots) |

A performance shot given a `guide` on `montage-shot` is refused in words and pointed at the second row
(`guide_performance_goes_to_alter`). How he appears in a generated performance shot already has a method in AVT, so no
second one was built.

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
- `continuous.action` is required. `camera` and `endMotion` are optional: the guide carries the move. `seconds`
  defaults to the guide's length, in whole seconds, 4 to 15. `resolution` is `480p`, `720p` (the default) or `1080p`:
  the caller picks. `images` are the pictures after the place (`@Image2` …), each with what it is.
- The model is the one this lane sends (`seedance-2.5-reference`). No framing rule, lens or move is added.

### What is sent

| Label | What | Its role in the prompt |
|---|---|---|
| `@Video1` | the guide clip, the only reference video | the camera path, the framing through the move, where each figure is and how it travels, the timing. Nothing of its look |
| `@Image1` | the scene's place still (the newest usable plate of the scene the shot falls in) | the look of every frame |
| `@Image2` … | `continuous.images`, in order | what the caller says each is |

No audio is sent. The request is `mode: "reference_to_video"`, `generate_audio: false`, the project's frame.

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

- **Write the light in the action text.** Nothing appends one on this path. The continuous take's winter-dusk line is
  never added here, and "The light:" appears only when the shot row names a lighting entity.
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
- `preflight`: method `guide-to-seedance`, where it stands in the registry, and every difference (seconds asked
  against the guide's length, a size never yet charged, a method or a price the caller named that does not match).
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
- No `sourceAssetId`: the clip is filed on its shot, unselected, as a generated clip, never as his take.

### Refusals

| Answer | When |
|---|---|
| `guide_needs_continuous` (400) | a guide without `continuous` |
| `guide_performance_goes_to_alter` (422) | a guide on a shot he is in (a performance shot without `withHim: false`, or `withHim: true`), or with `reference` |
| `bad_guide` (400) | `guide` is not `{ assetId }` with an asset id |
| `guide_not_found` (404) | no asset of this project has that id. Someone else's asset answers the same |
| `guide_not_video` (422) | a picture, or any file that is not a video |
| `guide_rejected` (422) | the clip is marked rejected |
| `guide_length_unknown` (422) | no length on the clip's record |
| `guide_too_long` (422) | longer than 15 s: every second of the guide is billed |
| `missing_action`, `line_too_long`, `bad_resolution` (400) | the words or the size |

The guide is read as the caller, by id and project, the way `reference.assetId` is.

<a id="guide-to-alter-performance-shots"></a>

## Guide to ALTER (performance shots)

For a shot he performs in. The guide clip already holds his real take on its card, the set's layout and the camera
move. ALTER's `new-location` preset is a motion pass: it keeps his performance and the camera frame for frame and
changes the place. So the guide clip is the clip that is edited, and the redraw follows his real take.

**Plain facts first.**

- `new-location` has **not been run on his footage**. The passes on record are the Scenario Swap sweater test (26 Nov
  2026, [`scenario-alter-swap`](../_shared/VERIFIED_METHODS.md#scenario-alter-swap)) and the `action` preset draft
  (26 and 27 Nov 2026, [`alter-action`](../_shared/VERIFIED_METHODS.md#alter-action)). The first guide draft is judged
  by him like any redraw.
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

- At least 4 s, in whole seconds. The edit takes its length and frame from the clip and is billed on its seconds.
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
   link). `avt_alter_plan` with `preset: "new-location"`, `who`, `slots.location`, `performance: true`, `video_url` =
   the guide clip, `target_frame_url`, `face_image_urls`, `project_id`. Read the prompt. `ready` must be true.
   It reads, for example:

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

4. **Draft: the paid step.** `avt_call` with the plan's `draft.function` and `draft.body`, unchanged: 480p,
   `seedance-2.5-edit`. Write the ledger row and the `provider_jobs` record row. Put the trace in that row's
   `request_payload_json.settings.guide`, in the shape `montage-shot` writes it (`assetId`, `path`, `sha256`, `setId`,
   `planRevision`): the row is written by the caller, so it holds what the caller writes.
5. **Conform.** `python -I scripts/alter/run_draft.py --take guide.mp4 --raw raw.mp4 --out work/ --mode motion --face …`
   The guide clip is the take here. The draft comes back about 7% fast and is never scored as delivered.
6. **Check.** `avt_alter_check` with the contents of `report.json`. In `motion` mode the motion correlation is gated
   (0.60) with the mouth timing (0.65, within 1 frame) and the face read (80%). Read his face width in the draft's
   pixels before quoting the mouth number.
7. **His verdict.** Post `compare.mp4` and `face_sheet.jpg` with the numbers and with the song under the clip. He
   judges the face and the mouth. Record his words the same turn (`scripts/alter/face_evidence.py`).
8. **Full resolution, only after his pass.** `avt_alter_plan` again with `draft_check`, `face_approval` (his words,
   quoted) and `resolution`. It is a new render, not an upscale of the draft he saw, and he sees it again.

Never lay his original face back onto the redraw (27 Nov 2026: "The face was warping on clip 3"). Stop after three
paid tries on one shot and tell him which step failed.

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
- A performance shot through ALTER is a draft and then one full-resolution render: $0.832 + $1.958 = $2.790 at 720p,
  $0.832 + $4.715 = $5.547 at 1080p, when each passes first time.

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

- Whether Seedance follows the guide's camera path, framing and blocking and takes nothing of its look.
- What Higgsfield charges with a guide as the one reference video, and at 480p or 1080p.
- Whether Control Center forwards 480p on `seedance-2.5-reference`.
- The size and frame count of the clip that comes back: probe the first file.
- For ALTER: whether `new-location` holds his face and mouth on a guide clip, whether the place comes back as the
  target frame shows it with the camera moving, what the motion gate reads on a whole-background change, and what the
  edit does with stand-in figures left in a guide (a guide for this route should hold him and the set).
