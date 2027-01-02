# Blender worker (Mac Studio)

The website does not run Blender. This process on the Studio claims `job_kind = blender` rows and runs only the allowlist in `allowlist.mjs`. Cost is $0. The review file is encoded with `-an`, so the song is not muxed into it. A crane job also writes a second file with the song under the same pictures (see "The song review copy"). `finish_rap.sh` and `perfmatch_rap.py` are not called. A job row cannot carry a shell command.

The Meditate scripts are not in this repo. They have to already be on the drive. If a script or an input path is missing, the job fails and names the path. Nothing else is substituted.

The file that comes back is a silent review draft (`footage_role = reference`). It is not selected as the performance take. Cuts, the song, and his face pixels are not inputs to the render of these two methods. The song is read in one place only, after a crane render: the song review copy.

## One time, on the Studio, as workhard

Blender 5.3 is already on this Mac (the 7 Dec 2026 check). The worker secret is the same one the put-back worker uses. Do not paste it into chat.

`AVT_MEDITATE_ROOT` is the folder that contains the scripts. The build book uses `INT/` and `STUDIO/terrace/`. The recipe also names `/Users/workhard/avt_work/meditate_2026-11-26` with `integrate/` and `terrace/`. Point the variable at the tree you actually have. The worker tries both layouts and stops if neither file is there.

Scratch goes on the T7, not the internal disk.

```bash
export AVT_MEDITATE_ROOT="/Volumes/T7/STUDIO"
export AVT_SCRATCH_DIR="/Volumes/T7/avt-scratch"
mkdir -p "$AVT_SCRATCH_DIR"
# Optional. Unset, the worker uses the highest versioned /Applications/Blender*.app
# (this Studio: /Applications/Blender 5.3.app). Set it to pin a binary.
# export AVT_BLENDER="/Applications/Blender 5.3.app/Contents/MacOS/Blender"
export AVT_BLENDER_PYTHON="$HOME/.avt-venv/bin/python"
export AVT_FFMPEG="$(command -v ffmpeg)"
export AVT_WORKER_API="https://qoyxgnkvjukovkrvdaiq.supabase.co/functions/v1/edit-render-worker-api"
export AVT_WORKER_SECRET="$(sed -n 's/^AVT_WORKER_SECRET=//p' ~/.secrets/avt_render_worker_mac.env)"
export AVT_WORKER_ID="mac-studio-blender"
# The L4 VM sets AVT_WORKER_ID="gcp-l4-blender". A job with target_worker_id is handed only to the
# worker whose claim sends that id. A worker that sends no id never takes a pinned job.
# Mac-side renders use avt-cloud-render, which pins headless jobs to gcp-l4-blender.
# See docs/rules/CLOUD_BLENDER.md. A headless-render job (queue_headless_render) is handed only to a
# worker whose claim lists headless_render in can. After this change, pull and restart gcp-l4-blender.

if [ -n "${AVT_BLENDER:-}" ]; then "$AVT_BLENDER" --version; else echo "AVT_BLENDER unset; the worker picks the highest Blender*.app"; fi
"$AVT_BLENDER_PYTHON" -c 'import numpy, cv2; print("python ok")'
"$AVT_FFMPEG" -version | head -n 1

test -f "$AVT_MEDITATE_ROOT/INT/relight_plate.py" -o -f "$AVT_MEDITATE_ROOT/integrate/relight_plate.py" && echo "relight present" || echo "relight NOT on this path"
test -f "$AVT_MEDITATE_ROOT/INT/apply_grade_placed.py" -o -f "$AVT_MEDITATE_ROOT/integrate/apply_grade_placed.py" && echo "grade present" || echo "grade NOT on this path"
test -f "$AVT_MEDITATE_ROOT/STUDIO/terrace/terrace_set2.py" -o -f "$AVT_MEDITATE_ROOT/terrace/terrace_set2.py" && echo "terrace set present" || echo "terrace set NOT on this path"
```

If a line says NOT, a job for that method fails with the path it looked for.

### Scratch is cleaned up (built 18 Dec 2026)

Fendi, 17 Dec 2026: the Mac holds applications and plugins; a build does not leave its working files behind. Under
`AVT_SCRATCH_DIR` the worker keeps two things, and keeps neither for long:

| What | Named | When it goes |
|---|---|---|
| One folder per job (passes, frames, `review.mp4`, the song copy) | `avt-blender-XXXXXX` | When the job is complete and its files are uploaded. A **failed crane** job keeps its folder so its frames can be looked at, stamped at the moment it failed, so it stays `AVT_SCRATCH_KEEP_HOURS` from the failure; every other job kind removes its folder even when it fails. A folder a stopped worker left behind goes with the sweep. A folder that cannot be removed when the job ends (a busy disk) is logged as `scratch` and left for the sweep; the job's result stands. |
| Files fetched from AVT Storage (takes, plates, the song) | `avt-input-cache/<sha256>.<ext>` (or `asset-<uuid>.<ext>`, and `.part` while downloading) | By the sweep, when unused for `AVT_INPUT_CACHE_DAYS` or when the cache passes `AVT_INPUT_CACHE_MAX_GB` (least recently used first). Each one is hashed again before reuse, so a pruned file costs only a new download. A cache hit marks the file as just used. A `.part` counts toward the cap, so pruning under the cap can drop a half-finished download, which then starts again. |

The sweep (`scratchCleanup.mjs`) runs when the worker starts and after every job, never during one. It removes only
folders named `avt-blender-*` older than `AVT_SCRATCH_KEEP_HOURS`, directly under the root the worker makes them in
(`AVT_SCRATCH_DIR`, or the system temp folder when that is unset), and files in the input cache whose names are ones the
cache writes (a sha256 or `asset-<uuid>`, a short extension, an optional `.part`). The cache folder is set by
`AVT_INPUT_CACHE` or `AVT_SCRATCH_DIR`: if it is ever pointed at a folder of media by mistake, a file like `IMG_6550.MOV`
there is never touched. With neither set there is no cache to sweep. It never follows a link and never reads or
removes anything else under the scratch folder (`meditate_root` and the rest are left alone). A job folder's age is its
own last change at the top level; one worker per scratch folder (two workers sharing one could sweep a job of the
other that has run longer than the keep time). A
sweep that removed something prints one `scratch_sweep` line with the count and the GB freed.

```bash
# the defaults; set only to change them
export AVT_SCRATCH_KEEP_HOURS=24   # a failed or abandoned job folder
export AVT_INPUT_CACHE_DAYS=14     # a cached file no job has used
export AVT_INPUT_CACHE_MAX_GB=20   # the cache's size cap
```

Before the first queue, two things that this PR does not do itself:

1. Apply `supabase/migrations/20261209010000_queue_blender_job.sql` in Lovable's SQL editor on project `qoyxgnkvjukovkrvdaiq`, then `supabase/migrations/20261209140000_queue_blender_job_crane_plates.sql` so a crane job's plate and clean plate are checked the same way as the layers path. Not with the Supabase CLI.
2. Redeploy the edge function `edit-render-worker-api`. Until that deploy, a claim asking for `blender` is ignored and the worker stays idle. Publishing the site is a separate step and does not redeploy the function.

The worker row also needs `owner_user_id` set, the same way the put-back worker does. A worker with no owner is handed nothing.

## Each session

After a git pull that changes this folder, stop the running worker and start it again. An old process keeps the old allowlist. A card path on `/Volumes/T7` that this process cannot read is taken from `~/avt_worker/meditate_root` instead, and the job log says so. The worker heartbeats about every 30 seconds so a long preview is not reaped.

From a checkout of this repo:

```bash
cd /path/to/ai-video-tool
node workers/blender/worker.mjs --once
# leave it up:
node workers/blender/worker.mjs
```

## Day one

| Method id | Runs when these files exist | Settings the shot screen sends | Does not run |
|---|---|---|---|
| `his-take-in-a-built-plate` | `relight_plate.py` and `apply_grade_placed.py` under `INT/` or `integrate/` | Room-light model, Beeble passes, take frames, placed frames, `take_to_placed_H.npy`, `fold_dump.npy`, first and last frame. Flags stay `--face 0.85`, `--ratio 6.7`, `--sat 0.8`, `--pillow-soft 2.0`, `--pillow-sat 0.85`. | `finish_rap.sh` (it muxes the song). `perfmatch_rap.py` (it grades his face and scalp). |
| `meditate-crane` | `terrace_set2.py` under `STUDIO/terrace/` or `terrace/` | This shot's own move, saved on `shots.crane_json`. It starts empty. Plate, clean plate, layers, and his card folder are relative paths. Positionals are `<plate> <clean> <out_dir>` per pass (`<scratch>/env`, `<scratch>/fg`, `<scratch>/depth`). `--step` is the mesh density: 2 on a preview, 1 on a full render, unless the shot sets `mesh_step`. A preview is one Blender launch per pass. `crane_launch.py` renders the frame list `1, 5, 9, …` plus the last frame, at 4 samples, and the review holds each frame. `--step` stays the mesh (2 on a preview, 1 on a full render). It skips the depth pass. His card is `--pass fg --fg-dir` and, when set, `--fg-s` for how far he sits. The review overlays that card on the set. `--keys` is `frame:side,push,rise,tilt,pan,zoom[,row,col]:ease`. | A preview with no card folder: the set only, and the log says he is not in it. `finish_rap.sh`. |

Both fail closed when the layers folder or the relight paths are empty. The checklist on the shot screen names that and still lets the queue happen.

Showroom, Hyenas, and storm scripts in `scripts/edit/blender/` are not on this allowlist. The registry does not call them a verified production method.

The whole approved chain is longer than these two jobs. Placement, the sharp 4K scene, `finish_rap`, and perfmatch stay on the Studio, run by hand, until each one has the same kind of allowlist. This worker does not pretend to run them.

## Lining a take up to the song (method `take-song-sync`)

Not a render. The worker also runs the job queued by `queue_take_sync` (the MCP tool, or "Measure on the Studio"
on the Setup page). $0.

1. The claim carries two signed files from AVT Storage: the take and the song. The job row names two asset ids
   and nothing else; `edit-render-worker-api` reads the rows again and signs only files in that account's folder
   for that project.
2. Each file is downloaded into the input cache (`AVT_INPUT_CACHE`, default `$AVT_SCRATCH_DIR/avt-input-cache`;
   with neither set the job stops), named by its sha256. A link that is not on this project's Storage host is
   refused. The bytes are hashed on the way in, and a cached copy is hashed again before it is used. A file that
   does not match the sha256 or the size on its asset row stops the job. A row with no sha256 is used, fetched
   again every time, and the log says it was not checked. A download that is cut off part way is carried on
   from the byte it reached (a `Range` request), up to six tries in one job; what arrived stays in the cache as
   `<sha256>.<ext>.part` and the next job for that file carries on from it. The finished file is still held to
   its sha256.
3. `scripts/performance-sync.mjs --song … --take …` runs unchanged. The job row cannot add an argument.
   The matcher (`supabase/functions/_shared/syncMatch.ts`) lines the take up sample for sample where it can. On
   a close-up his own voice covers the playback and few windows agree that way; it then also compares the same
   windows by rhythm (onsets at 1 kHz) and reports both votes. A take lined up by rhythm alone has a method
   ending `_rhythm`, is good to about a frame, and is never reported as confident.
4. The API range-checks the numbers and writes one `performance_syncs` row, status `auto`:
   `song_time = take_time * (1 + drift_ppm/1e6) + offset_seconds`. A sync a person set or confirmed stays; the
   new numbers are then only on the job (`settings.result`).

The cache holds originals (hundreds of MB each). It is on the scratch volume, never in the repo. Removing a file
from it is safe: the next job fetches it again.

## A take's matte (method `take-matte`)

Not a render. Built 21 Dec 2026; tests on synthetic clips only, not run on his footage, nothing judged by him. The
worker makes the grey matte a take card needs (`matte_asset_id`: white where he is, made from that very take file,
the take's count of frames) from one video asset of the project. $0: SAM 3 and MatAnyone2, both open source, run on
the Studio. No provider and no download: the run is offline (`HF_HUB_OFFLINE`, `TRANSFORMERS_OFFLINE`).

Queue it with `queue_take_matte` (MCP; SQL `queue_take_matte`): one take asset id and the matte's options. Read it
with `get_take_matte`.

| Option | Default | Range | What it is |
|---|---|---|---|
| `prompt` | `person` | 1 to 60 letters, spaces, `-`, `'` | SAM 3's text prompt on the take's first frame |
| `point` | none | `[x, y]`, shares 0 to 1 | a point on him in the first frame (x right, y down, as a player shows it): the instance that holds it is him |
| `box` | none | `[x0, y0, x1, y1]`, shares 0 to 1 | a box round him: the instance that best covers it (IoU) is him. Not with `point` |
| `max_size` | none (full size) | 256 to 4096 | MatAnyone2's own `max_size`: a shorter side over it is brought down to it for the matting ("area"), and the matte is brought back to the take's size (bicubic) at the encode. The result says the size used |
| `erode`, `dilate` | 10, 10 | 0 to 50 | MatAnyone2's kernels on the first-frame mask (its own defaults) |

With neither a point nor a box the largest instance is him. No instance stops the job in words.

1. The claim (`edit-render-worker-api`) reads the take's row again as the job's own user's in the job's own project,
   holds it to a video type and its file to that user's and project's folder (`syncInputOf`), signs it for this
   claim, and signs four uploads under `project-exports/<user>/<project>/mattes/<job>/`: `matte.mp4`,
   `still_first.jpg`, `still_middle.jpg`, `still_last.jpg`. A worker that does not say `take_matte` in `can` is
   handed nothing: the job fails asking for the worker to be updated.
2. The worker (`takeMatte.mjs`) fetches the take into the input cache (`fetchInput`, held to the sha256 and size on
   its row), then counts its frames twice with one command (`allowlist.mjs matteTakeProbeCommand`: packets and
   decoded frames). Not one picture stream (cover art aside), counts that cannot be read, or two counts that differ
   (an edit list) stop the job in words before a model is loaded: "Export the take again as a plain file".
3. `take_matte.py` runs in the matting venv, isolated (`python -I`). It hashes the weights (MatAnyone2's must be the
   file the worker expects, `AVT_MATANYONE2_SHA256`), decodes the take one frame at a time (never whole in memory),
   finds him on frame 1 with SAM 3, lets SAM 3 go, and runs MatAnyone2 over every frame exactly as its own
   `inference_matanyone2.py` does (dilate then erode the mask, 10 warm-up passes on frame 1). It writes one 8-bit
   alpha PNG a frame, not MatAnyone2's own lossy mp4.
4. The worker counts the PNGs (one per take frame), encodes them once (`matteEncodeCommand`: H.264 grey, full range,
   crf 4, the take's size and frame rate), and counts the matte's frames the same two ways. All four counts equal, or
   the job stops with the numbers. The mask-in's own decode (`takeDecodeCommand`) reads it exactly (measured 21 Dec 2026: a 0 to
   255 ramp comes back with 0 levels of error; a real soft-edged matte of 96 frames, at most 8 levels on 4 pixels in a
   million, mean 0.02).
5. Three stills: the take's first, middle and last frame with the matte's same frame beside it (`matteStillCommand`).
6. `complete` sends the record. The API holds it to the row (`_shared/takeMatte.ts acceptTakeMatte`: the take it
   names, the take's sha256 on its row, the options as queued, the four counts equal, the matte at the take's size),
   reads each file back from Storage for its size, and files the matte as a new `edited_clip` asset
   (`footage_role` reference, `source_take_asset_id` and `parent_asset_id` = the take, no shot, unselected,
   `approval_status` pending) and the stills as `reference_image` under it. The matte's `metadata_json` carries
   `matte_of`, the take's sha256, `frame_count` of both, the two models and their weights' sha256, the settings,
   the size the matting ran at and the seconds.

On the Studio (the defaults; set a variable only to point elsewhere):

```bash
export AVT_MATTING_PYTHON="$HOME/avt-tools/matting-venv/bin/python"   # torch with MPS, transformers with Sam3Model, matanyone2 installed editable
export AVT_MATANYONE2_DIR="$HOME/avt-tools/MatAnyone2"                # pretrained_models/matanyone2.pth
export AVT_SAM3_DIR="$HOME/avt-tools/models/sam3"                     # config.json, model.safetensors
# export AVT_MATANYONE2_SHA256=5e9821e4087231427376b437c85bb6e072b41e582314f06fd524f75bc4af5914   # the v1.0.0 weights (the default)
```

Speed: about 15 s a frame at 1536x2048 on MPS (measured by the owner's session); loading SAM 3 takes about a minute
the first time. A take of 96 frames at full 4K is about half an hour; `max_size` 1024 is much faster. The job has
30 minutes plus a minute a frame before it is stopped; the heartbeat keeps the row alive. At most 20,000 frames and
4096 px a side.

What it does not do: it is not an approved method. No problem-index row names MatAnyone2; a matte made here is a
draft until it is seen on a mask-in. Nothing is done to the matte across time (no hold, freeze or flow carry,
`docs/PROBLEM_INDEX.md`). One person: the matte is the one instance picked on frame 1, carried by MatAnyone2. The
browser may not play a grey (4:0:0) H.264 file; the stills show it.

## A clip slowed down (method `clip-retime`)

A $0 job that slows one clip from AVT down, for a plate in slow motion while his real take plays at its own speed
(Fendi, 21 Dec 2026, CMEW V1-01). The mask-in pairs a plate to the guide frame by frame and never retimes in silence,
so the slowed plate is made first as its own asset and then named as the mask-in's plate.

- Queue: MCP `queue_clip_retime` (`source_asset_id`, `speed` 0.1 to 1, `method` `mci` | `blend` | `repeat`, `out_fps`),
  or SQL `queue_clip_retime(project, asset, options)`. Read: `get_clip_retime`, `avt_job_status`.
- What runs: `clipRetime.mjs`, one ffmpeg command built by `allowlist.mjs clipRetimeCommand`:
  `setpts=(PTS-STARTPTS)*(1/speed)`, then `minterpolate` (mci: `mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`),
  `framerate` (blend) or `fps` (repeat) at `out_fps`, the last frame held, cut to exactly
  `round(frames / fps / speed * out_fps)` frames. H.264 crf 12, yuv420p, tagged BT.709, no audio.
- Checks: the source's frames counted twice (packets, decoded) and equal; the output counted the same two ways and
  equal to the expected count, at the source's size and `out_fps`. AVT holds the record to the row again at `complete`.
- Out: `project-exports/<user>/<project>/retimes/<job>/retimed.mp4` filed as an `edited_clip` (parent = the source,
  unselected, unapproved) and three stills (first, middle, last frame) as reference pictures.
- Speed: mci runs about 1 to 3 output frames a second at 1080p on the Studio (CPU); blend and repeat are near real time.
- Not judged: mci can tear or smear on fast crossing motion. Watch the slowed plate in motion before it is used.
- Tests: `workers/blender/clipRetime.test.ts` (runs all three methods on a synthetic clip), `_shared/clipRetime.test.ts`,
  `avt-mcp/clipRetime.mcp.test.ts`.
## A soft edge on the set's outline (per shot, on the crane)

Off unless the shot names an amount. $0. It does not move the camera and does not touch him.

The terrace is cut out of the set's still with an on/off mask on the still's own grid (1536 px wide on Meditate).
Behind it is the far card, and under it the clean floor. That cut is a staircase one still pixel tall. At the still's own framing in 4K a
step is about 1.4 px and does not read. At a 2x lens zoom it is about 3 px, and the outline of everything behind him
(stupa, flags, fence tops, the roof) reads as pixelation (Fendi, 9 Dec 2026, on T1: "pixelation above my head").

"Soft edge on the set's outline" in the crane box's Advanced fields (`soft_edge` on the connector) is the amount, in
pixels of the set's still, 0 to 6. Empty or 0 is the hard cut, and then the job's commands are the same as before.

1. `soft_edge.py` blurs the on/off mask by that amount. Half of the blur lies each side of the old cut, so a straight
   outline stays where it was (the half-way line sits about half a still pixel outside the old rendered cut).
2. The cells that are wholly inside stay the same opaque relief (`terrace_relief`).
3. A thin band round the outline (`terrace_edge`) is drawn with the blurred mask as its alpha, at the distance of the
   nearest thing inside, and Blender's alpha blend draws it. The job log carries the set's own line (`SOFT_EDGE …`).
4. The scene pass and the depth pass get the same flag (`terrace_set2.py --soft-edge`). His card's pass does not.

Limits, all HYPOTHESIS until the first render is looked at:

- It softens the outline against the far card. A monk's outline against the fence behind him is still the skirt of the
  relief, and where the outline faces nearer floor the outer half of the band is hidden by that floor.
- Thin things fade: at 1 a line one still pixel wide keeps about 40 % of its strength and one three wide about 88 %
  (measured on the maths, `soft_edge_test.py`). Flag lines and thin poles are that thin. A smaller amount fades less.
- The band is alpha-blended and writes no depth. A card in front of the outline is drawn right. A card BEHIND a nearer
  part of the terrace is drawn over the band's strip, so that stretch of outline stays hard.
- A worker that has not been restarted on this code ignores the amount and renders the hard cut without a word.
- It does not sharpen the still and it does not replace the finish (lens, grain). The frame's own border gets no soft
  edge. No amount has been judged by him.

## The camera a shot was filmed with, and his size (per shot, on the crane)

Until 10 Dec 2026 every crane shot was rendered with take 6547's camera: the worker passed `--prow` and nothing else,
so the set used its own focal 1564.45, height 1 m and a level lens, and his card was never scaled. A shot filmed on
another take (A2 is take 6550: focal 782.225, height 0.2713 m, tilt -0.681 degrees) could not be rendered right.

The crane box has a group "Camera this shot was filmed with". Over the connector the same numbers are on
`set_shot_crane`. Nothing in it frames him, and nothing is filled in.

| Box | `crane_json` | Job input | Set flag | Empty means |
|---|---|---|---|---|
| Camera row, rows of the 1080×1920 frame | `prow` | `prow` | `--prow` | the job is not queued and not run (below) |
| Focal length, pixels of the 1080-wide frame | `cameraFocal` | `camera_focal` | `--F` | the set's own, 1564.45 |
| Lens height above the floor, metres | `cameraHeight` | `camera_height` | `--H` | the set's own, 1 |
| Camera tilt, degrees below level | `cameraTilt` | `camera_tilt` | `--tilt-cam` | level |
| His size: scale, and the floor point x, y, z | `fgScale`, `fgPivotX`, `fgPivotY`, `fgPivotZ` | `fg_scale`, `fg_pivot_x`, `fg_pivot_y`, `fg_pivot_z` | `--fg-scale s,x,y,z` | his card unscaled |

- The focal length is in pixels of the 1080×1920 frame, the unit `--F` and `--prow` use. The plate the aim lock and
  the subject point are measured on is 2160×3840, so the launcher and `projectSubject` double it there. No field holds
  a focal in plate pixels.
- His size is all four numbers or none. The floor point is in the still camera's own axes, in metres: x to the right
  of the lens, y above it, z toward the camera (in front of the lens is negative). The locked shot c16 used
  `0.9,-0.0402,-1.0,-2.5414`: 1 m below a lens 1 m up, 2.54 m in front. No floor point is assumed, so a scale alone is
  refused.
- The ranges (focal 50 to 40000, height 0.01 to 50 m, tilt -89 to 89, scale 0.01 to 100, floor point ±1000 m) are
  checks against a slipped key. They are not limits on a shot.
- The camera row and these seven numbers are read strictly (`plainNumber` in `craneMove.mjs`; the crane box, the
  connector and `allowlist.mjs` all use it). A number is a finite number, or text that is a plain decimal once the
  spaces round it are cut: a sign, digits, a fraction. `" "`, `false`, `true`, `[]`, `{}`, `"0x10"` and `"1e3"` are
  not numbers. JavaScript's own `Number()` reads the first four as 0, 0, 1 and 0 and `"0x10"` as 16, so a row typed
  wrong would have built the set at row 0. A row that is not a number gets the empty row's refusal; any of the
  others gets "… must be a number". The fields that were on the crane before 10 Dec 2026 are read as they always
  were (`Number()`), so no saved shot changes; they are not tightened here.
- A line under the group says the numbers a job will use, each marked as the shot's or the set's own
  (`camera_note` over the connector). The job log carries the same (`This shot's own camera: …`).

**The camera row has no stand-in.** `terrace_set2.py`'s own fallback is 960, the middle of the frame, which is no
camera's measured row; camera 6547's terrace is 926 (`docs/videos/meditate/build/05_BLENDER_SET.md`). Until this
change a shot saved with an empty row was built at 960 while the aim lock aimed with 926 (shot B1; its log printed
`cy 1852.0`). Now a shot with no row is saved as a draft and is not queued (the crane box, `queue_crane_preview`,
`queue_crane_render`) and not run (`allowlist.mjs`): "Camera row is empty. …". 926 is not filled in either: the tool
takes any plate and layers, and 926 is right for 6547's still only. This is the one place where a shot that sets none
of the new numbers plans differently from before; `cameraFields.test.ts` pins both sides against the commands the
planner wrote before this change (`__fixtures__/crane_argv_before_camera_fields.json`).

**One camera, from one place.** `allowlist.mjs` writes `--prow`, and `--F`, `--H`, `--tilt-cam`, `--fg-scale` when
set, on every pass (scene, distance, his card). The aim lock has no camera of its own: `crane_launch.py` reads the
same command line the set is about to read (`read_set_arguments`), and for a flag that is not there it uses the set's
own fallback (1564.45, 960, 0). The plate camera's height and tilt reach the lock through `plate_cam` in the scene.

What had assumed camera 6547, and what each does now:

- **The aim lock's point** (`crane_launch.py`). The stand-in point on his flat card was worked out for a level
  camera. It now uses the tilt: his card stands upright at one distance measured level, so a point's depth along the
  lens is `distance / (cos t - y sin t)`. The ray cast at his mesh went through the pixel from the lens, which meets
  a SCALED card at another part of him; it now starts at the lens's own scaled position and keeps its direction, which
  meets the scaled card, flat or relief, at the pixel's own point of him. `--F` used to be taken for plate pixels when
  it was 2500 or more, and `--prow` when it was over 1920; both are always doubled now. `subject_lock_test.py`.
- **His flat card and the racks card on a camera that tilts** (`terrace_set2.py`). Each was four corners. Blender lays
  a picture across a face evenly in space, and a tilted camera sees an upright card at an angle, so the picture was
  bent: 16 rows of 1920 at -0.681 degrees on 6550's lens, 168 at 13.9 degrees. On a camera that tilts each is now a
  grid of small faces with every point on its own ray (`upright_card.py`; under 0.002 px on 6550). A level camera
  builds the same four corners as before. The front-view relief was already a grid.
- **His distance in the finish's track** (`terrace_set2.py --track`). The point it is read at ignored the tilt. It is
  now on his card. On a level camera the number is the same.
- **`--fg-fold`** asserts a level camera in the set. The crane tool never sends it (the planner has no fold), so there
  is nothing to refuse; a test pins that it is never in a command.
- **The front-view relief.** The build reads no focal: the profile is 96 numbers forward and 96 back in fractions of his
  height, so a built subject carries no camera. What did assume 6547 was the relief step, which turned his rows into
  metres with focal 1564.45: on take 6550 his height and so his depth would have been halved. It is now given the
  shot's `--focal`, and on a camera that tilts `--tilt-cam` and `--prow`, where his height is measured on his upright
  card and his depth is laid by where each row meets the card (`subject3d.card_drop`). Not checked: a shot whose take
  sees him from another side than the front take the subject was built from. The profile is front and back of him, so
  that is a question about the take, not about these numbers.
- **The finish's pixels per metre** (1190) are camera 6547's, and follow the focal length. A full render with the
  finish on, the shot's own focal length, and an empty "pixels per metre" is refused: the bands on his outline would
  be laid at the wrong width. Set the number for that camera. The finish reads the focal, the row, the tilt and the
  height from the track the set writes, so those follow the shot. The scene gain is the plate's, as before.
  DECISION (10 Dec 2026): his size alone does not trip this refusal, though it also changes how many pixels a metre
  of him covers. The Meditate chain finished its locked shot c16 with his size 0.9 and 1190, so that pair stays
  runnable with the box empty. A shot with another size can set its own number; the job's note says when the finish
  borrowed 1190. This is a choice, not something overlooked (`finishNeedsPpm` in `craneMove.mjs`).
- **The leaves-the-set line** (`SET_HOLD` in `craneMove.mjs`) was read off 6547's still. For a shot that names its own
  focal, height or tilt no estimate is given, and the line says so. It was never a block.
- **`projectSubject`** (in-app geometry, not called by any screen today) read fields nothing filled in. It now reads
  the shot's camera and his size.

Refused, each with its reason, before anything renders:

| When | Where |
|---|---|
| The camera row is empty | the crane box and the connector at the queue; `allowlist.mjs` |
| The camera row is there and is not a plain number (`" "`, `false`, `"0x10"`) | at the save, with the empty row's reason; `allowlist.mjs` |
| A camera number or one of his size's four is not a plain number | at the save ("… must be a number"); `allowlist.mjs` |
| His size has one to three of its four numbers | at the save and at the queue; `allowlist.mjs` |
| A number is outside its range | at the save; `allowlist.mjs` |
| The shot names a camera or his size and the worker is on the Studio's older `terrace_set2.py` | `allowlist.mjs` |
| The shot names a camera or his size and the worker is older than this change | `edit-render-worker-api` at the claim (`can` has no `camera`) |
| A full render with the finish on, its own focal length, and no pixels per metre | at the queue; `allowlist.mjs` |

Not rendered yet (HYPOTHESIS until a live run on A2): everything above is maths and unit tests. No picture has been
made with another camera, a tilt or a scale through this tool. In particular `tilted_card` in `terrace_set2.py`, the
card a tilted camera gets, has never been executed by any test: `upright_card_test.py` covers the points it is given
(`upright_card.py`), not the Blender mesh built from them.

## The aim lock on a keyframed move (fixed 10 Dec 2026)

The aim lock is a lens shift the launcher solves before each frame renders. A move with keyframes writes the lens shift
as curves, and Blender reads a curve again at render time, so until 10 Dec 2026 the lock's shift was thrown away on any
move with keyframes while the job log said the aim was held (`WORKER-LOCK-1` in `RISK_REGISTER.md`). With a lock on, the
launcher now samples the shift's curves once, removes them, and sets the shift by hand. The job log says so:
`LOCK_CHECK keyed lens shift taken over on N frames`. A move with keys and no shift curve to take over fails with
`LOCK_FAIL` instead of rendering unlocked. A `LOCK_VIEW` line is a measurement taken before the render; check a locked
shot's framing in the file as well. Outside the lock's frames, and at the first frame of a blend in, the picture is the
move's own. A move saved with a lock and keyframes before that date renders differently now: it does what the box says.
`lock_keyed_probe.py` is the proof, run by hand in Blender (its first lines say how).

## The finish (per shot, on the crane's full render)

The Meditate chain's step 11 ([`08_FINISH.md`](../../docs/videos/meditate/build/08_FINISH.md)) as a step of the crane
job, so a shot goes through it inside AVT. It is off unless the shot switches it on: "Finish, optional" in the crane
box, or `finish_on` on `set_shot_crane`. It needs his card (`fg_dir`) and a picture size of 200 (2160x3840): the
numbers are measured at 4K and the script refuses another size. A preview with it on stays unfinished and says so.

What the job does when it is on:

1. The three passes as always: the scene, the distance, his card. His card's pass also writes `track.json` (his
   distance and the lens zoom on every frame, and the set's lens).
2. `crane_finish.py`, in the order `rap/finish_rap.sh` ran on the Studio:
   - the scene to his white: a gain per channel in linear light, kept at 16 bits;
   - the compositor's settings, the ones `setup_comp_inputs.py` writes and `finish_rap.sh` then edits
     (`crane_finish_test.py` runs that script and compares);
   - the distance frames with nothing nearer than him;
   - `scripts/edit/blender/comp_scene.py` with its own grain off: lens blur focused on him, his outline blended
     between pictures and coloured from inside, light wrap, no softening of him, no gain on his colour;
   - `film_grain.py` once, after the vignette. The vignette and the grain cover the whole picture, him included
     (about 5% darker at the top and bottom centre and 14% at the corners at 0.15).
   - The script then counts the finished file's pictures against the shot and fails the job on a difference.
3. The finished file is uploaded as it is: its pictures are copied, not encoded again, and it has no sound.

A lens zoom is a crop of his phone's picture, so the blur grows with it (f/11 at a 2x zoom is f/5.5 in the model).
`comp_scene.py` reads the zoom on each frame from the track; with no zoom it makes the picture it always made.
Checked against the Studio on six frames of rap shot A1 (9 Dec 2026): the frames the port feeds the compositor are
identical to the Studio's, the settings are equal, and the picture is 46 dB against the Studio's encoded comp.
The f-stop field is the lens's own: do not divide it by the zoom as well. This scaling is new in AVT: the Studio's
run passed the zoom to the set and did not scale the compositor's blur, so a zoomed shot finished here is not
the same picture as one finished there (HYPOTHESIS that it is the better one; he has not seen it).

The compositor's blur has a ceiling: a circle of 6 px at 4K. The far scene on the locked 6547 framing asks for
about 3.8 px, under it. A close, zoomed frame asks for more and gets 6 (T1's close end asks for about 18). The
first `FINISH` line in the job log says on how many frames. Raising the ceiling is a change of the look and is not
done here.

Numbers: an empty field is the number the Meditate chain's finish ran with (`FINISH_CHAIN` in `craneMove.mjs`:
f/11, wrap 0.15, outline blend 6 px, outline colour 3 px, choke 0.15, grain 1.7, vignette 0.15, scene gains
0.701, 0.724, 0.679 red green blue, 1190 px per metre). Each can be set per shot. The scene gains and the pixels
per metre are measurements of the terrace plate and camera 6547, not choices: a shot on another plate or camera
needs its own, and the job log says when a shot used these. Wrap stops at 0.15 (above it his outline takes a pale
rim). His softening, his exposure and his white are not fields: the finish never softens him and puts no gain on
his colour.

A job with the finish on is only handed to a worker that says it can finish (`WORKER_CAN` in `worker.mjs`, checked
by `edit-render-worker-api` at the claim). An older worker gets nothing and the job fails with the reason, so a
file is never called finished when it is not. A move that reaches or passes him fails the finish in plain words
(there is no frame to composite with him behind the lens): switch the finish off for that move.

What it is not:

- It is not the whole chain. It does not relight or grade him (steps 9 and 10, the method
  `his-take-in-a-built-plate`), and it does not run the fight-clip grade (step 12, `perfmatch`). A shot whose card was not relit is
  finished with an unrelit card, and the crane box says "not relit or graded".
- It does not lay him on the cushion the way c16's own render did (fold, foot line, 0.9 scale): that is the card's
  pass, not the finish.
- It never takes the song and makes no face sheet: his real take needs none.
- HYPOTHESIS until its first render is looked at; no result has been judged by him.

Colour of the files (9 Dec 2026). Every review file the worker encodes, and the finished file, is BT.709 and
carries that tag (`REVIEW_COLOUR_FILTER` in `worker.mjs`, the same filter in `film_grain.py`). Before this the
encodes named no matrix: ffmpeg wrote BT.601 with no tag, and a browser assumes BT.709 for an untagged file about
720 px high or more. That is every full-size review and every default preview (540x960) made before this change.
VERIFIED on T1, frame 1, a flat patch of his robe, ffmpeg decodes: his card reads 23 green of 255; the untagged
file from job `6392fca2` decoded with the BT.709 matrix reads 27 to 28; a file made by hand with the fixed encoders
from a few frames of that job (a check, not kept) reads 22 to 23 whether its tag is honoured or BT.709 is forced.
His mid-tones moved by about 3% (80 to 83 green, 113 to 117 red). The reviewer of the change read the same in
Chromium 156 on a flat colour: 23 green shows as 27 untagged at 540x960 and as 24 tagged. It was the file's label,
not his pixels. His card is laid over the set in RGB (`overlay=format=rgb`), so the filter does the only RGB to
YUV step; on T1's frames that file is identical to the one `format=auto` made (difference 0).
OBSERVED: the Studio's own finished files of the rap shots (`A1_terrace_d1.mp4`) are untagged at 4K too, the same
script. They are locked and are not touched, so in a browser a locked shot keeps the shift he approved it under
and a shot finished here does not: side by side they differ by about that 3%. Whether to match is his call.

First run at 4K (T1, job `6392fca2`, 9 Dec 2026): 37 minutes for the whole job against 14 unfinished, free disk 83
to 79 GB, 3.8 GB left in the job folder. The far scene's blur was held at the 6 px ceiling on 120 of 192 frames.

A known fault at a lens zoom (10 Dec 2026, T1): the outline-colour step switches from his own pixels to the fill
at alpha 0.98. At a 2x zoom his matte's soft edge is twice as wide, and the switch shows as a 1 to 2 px line where
his body has contrast (glasses hinge, beard against robe). "Outline colour from inside" at 0 removes the line and
lets the take's background show on his outline on a few frames (his knee, 10 frames early in T1's move). Neither is
clean; see WORKER-FINISH-1 in `RISK_REGISTER.md`.

The job folder keeps `finish/comp.mp4` (no grain, for a later grade) and drops the 16-bit copies (several GB).
Run the tests by hand (they are not in CI):
`cd workers/blender && ~/.avt-venv/bin/python -W ignore -m unittest subject_lock_test crane_finish_test soft_edge_test upright_card_test subject3d_test`.
`detect_subject_test` runs the same way. `subject3d_test.py` is plain functions that pytest also collects; its
`load_tests` hands every one of them to unittest, so it needs no pytest (the Studio's venv has none).

## The song review copy (every crane job)

Not a render and not a generation. $0. NOT RUN LIVE yet (see WORKER-SONG-COPY-1 in `RISK_REGISTER.md`).

A crane job's review file, `review.mp4`, is silent. That does not change: it is encoded and uploaded as before, it
is the job's output, and the shot panel plays it. After it is uploaded the worker writes a second file beside it in
the job folder, `review_song.mp4`: the same pictures with the project's song under them, starting at the shot's own
start on the song. It is the copy to post to Fendi, who wants every clip he is shown to carry the song.

1. The song comes from AVT, not from a path on the Studio. At the claim `edit-render-worker-api` reads the shot's row
   (`shots.timestamp_start`) and the project's newest audio asset, the same two things the shot panel plays the draft
   with. It hands the worker that song as a signed file with the song time, and a second upload link
   (`_shared/craneSong.ts`). The job row names neither the song nor the time.
2. The worker downloads the song before Blender starts (a signed link lasts two hours) into the input cache, and
   checks it against the sha256 on its asset row, the same way as for `take-song-sync`.
3. One ffmpeg command (`songCopy.mjs`): the picture stream is copied (`-c:v copy`), never encoded again. The song is
   cut from the shot's start for as long as the review file itself runs and encoded AAC at 192k. No fade, no gain, no
   filter. A preview at a smaller size, or one that holds painted frames, is treated the same way. The copy is then
   checked for a sound stream: a shot that starts after the song has ended gets no copy.
4. The copy is uploaded to its own path (`renders/<job id>_song.mp4`). `complete` files it as a second asset with
   its shot's id, as the silent draft is filed: a review draft, `footage_role = reference`, with the note "Crane
   draft with the song (review copy)". It gets no row on the shot. The job's `output_asset_ids` lists both files.
5. The job log gets one line: `SONG_COPY wrote review_song.mp4: song 24.900 to 32.900 s under 192 pictures`.

The song file is only read. It is never an output of any command and it is never uploaded. The silent review is only
read once it is written.

The copy can never fail a job. With no song in the project, no shot on the job, a download that fails, an ffmpeg
that fails or does not finish in two minutes, a copy step still running after six minutes, or an upload that fails,
the job completes with its silent file as
before and the log says `SONG_COPY not made: …` (or `not filed: …`) with the reason. A worker that has not been
restarted on this code is handed no song (`WORKER_CAN` carries `song_copy`).

Limits. The shot's start is read when the job is claimed, so a shot moved on the song afterwards needs a new render
for a new copy. The audio ends at the shot's own length even where a quick check's last held frame runs a few
frames longer. A shot with no start time on the song gets no copy.

## A front-view relief (method `subject-3d-build`, and the per-shot switch on the crane)

Named a "3D subject" until 10 Dec 2026. The method id, the table `subjects_3d`, the `subject3d_*` fields, the tool
names and the file names keep that name, because saved shots, job rows and the worker depend on them.

**What it is, and its limit.** His front take with depth. Not a full 3D model: there is nothing of his sides or back, so the camera cannot go around him. On Meditate B1 it held to about 12° of sideways travel and his robe smeared from about 17°.
The measurement is the arc test on Meditate shot B1 (AVT job `1399e6ea`, a $0 preview, 10 Dec 2026): clean to about 12°
of sideways camera travel (0.30 m at 1.37 m), his robe smears from about 17° (0.40 m), and the terrace set, which is
one still on a depth mesh, ends at about 25° (grey from 0.55 to 0.60 m of side travel with the aim lock on). The
standard he set is the full 3D build: [`HARD_RULES.md`](../../docs/_shared/HARD_RULES.md), "Full 3D means full 3D".

Not a render and not a generation. $0. His picture in a shot is always the front take's own pixels.

**Build it once per performer per video** (`queue_subject_3d_build`: the MCP tool, or "Build front-view relief" on the Setup
page). The job row names one front take and one to six other views by asset id, and nothing else. Every take has to be
lined up to the song first.

1. The claim carries the signed takes from AVT Storage with each take's offset on the song. The worker downloads them
   the same way as for `take-song-sync` (the input cache, checked against the sha256 on each row).
2. `subject3d_build.py` runs in `AVT_BLENDER_PYTHON`. At 24 moments of the song that every take covers it finds him in
   each take (`selfie_multiclass_256x256.tflite`), and reads how far each height of him reaches forward and back from
   the view that stands most to his side. The middle of all the moments is kept, so one gesture does not move it.
3. It measures how far the takes disagree: one side view against another, his hands' height and his mouth against the
   front take at the same song moment. The takes are separate performances, so only his shape is taken from a side view.
4. The worker uploads the report sheet (a JPEG) and sends the profile (96 numbers forward, 96 back, in fractions of his
   height) and the report. `edit-render-worker-api` range-checks them and writes the `subjects_3d` row.

**Use it on a shot** (`subject3d_on`, `subject3d_id`, `subject3d_depth`, `subject3d_smooth`, `subject3d_setback` on the
crane; a keyframe may carry `depth`). Off unless the shot switches it on. Nothing in it frames him or moves the camera.

1. At the claim the API hands the worker that subject's profile, read from the owner's own row. A path in the job is
   never read.
2. `subject3d_relief.py` lays the profile over THIS shot's foreground frames: his outline from their alpha, his size in
   metres from where the shot placed him. It writes `fg_relief.npy` in the job folder.
3. `terrace_set2.py --fg-relief` builds his card as a relief instead of a sheet. Every point stays on its own ray from
   the still camera, so frame 1 is the same picture as the flat card. The mesh is still named `him`, so the aim lock's
   ray hits his face where it really is. `--fg-relief-gain` 0 is the flat card.

**His head is one flat plane.** The relief step finds where his head ends (the lowest face skin over the shot's
frames, plus 3 % of his height) and holds everything above it at his face's own distance, parallel to the card. A plane
seen from any camera is only perspective, as on the flat card. His body below keeps its measured depth, and the plane
eases into it over 16 % of his height (the step under his chin is about 5 cm; a shorter ease squeezes his collar when
the camera is above him). Both are the shot's own: "His head is flat down to" and "Head eases into his chest over"
in the crane box (`subject3d_head`, `subject3d_head_blend` on the connector). Empty finds his chin and uses 16 %;
0 leaves his head rounded, as his body is, for a shot that wants it. The job's `subject3d` log line says where the head ended (`head_flat_to`), how far
back it sits (`head_m`) and how much it bows (`head_bow_mm`, which is 0). Why: the first T1 preview gave his head the
same rounded cross-section as his body, which put the sides of his face 8 cm behind the middle of it, and the close end
of the crane showed that as a warped face (Fendi, 9 Dec 2026: "There shouldn't be any warping of my head").

**What the first run on a shot showed** (T1, 9 Dec 2026). Depth 0 gives the flat card's picture on every frame. With the
measured depth his face sits about 0.27 m behind the card's plane (his shins are the front of him, plus the 0.08 m
setback), so a push that ends close to the card ends less tight on his face than the flat card did: the card had his
face 0.27 m nearer the camera than it was. That is the depth working, not a framing rule. To keep an old end framing,
push further, or lower `subject3d_setback` (0 to 1 today; at 0 his face is still about 0.19 m behind the plane, so the
setback alone does not bring it back). Nothing does this for the shot.

**Watching a draft.** The file is silent. In the shot panel the crane's finished draft plays with the song's own stretch
for that shot under it (`ClipWithSong.tsx`): the player runs the song beside the picture and changes neither file.
The panel plays the job's own silent file, never the song review copy, so the song is not heard twice.
The crane box reads the shot's latest crane job each time the shot is opened (`craneJob.ts`): a finished preview or
full render shows there after a reload, and a job that is still going is watched to its end. Before 9 Dec 2026 the
box stopped asking after six minutes, so a full render (T1 at 4K took 14 minutes) never appeared in it.

The two models live in `AVT_MODELS_DIR` (on the Studio `~/avt_worker/models`): `selfie_multiclass_256x256.tflite` and
`face_landmarker.task` (MediaPipe, Apache-2.0), with MediaPipe installed in `AVT_BLENDER_PYTHON`. They are not in the
repo. Without either model the build stops and says which is missing; without the first a shot's relief step stops
too. A shot is never rendered flat without saying so: a subject that is gone, a worker older than this feature, or
the Studio's older copy of the set script each stop the job with the reason. A take whose sync he rejected is not
used; one nobody confirmed yet is used and the report says so. A view whose face cannot be read is taken as a side
view, and the report names it. A side take's angle is not taken from his face unless his face reads in most of the moments: from his side it
reads only when he turns his head to the camera, and that is his head's angle, not the camera's (the first build
through AVT read IMG_6548 as 45 degrees that way and left his chest with no thickness). Of the side takes, the one
that shows his torso narrowest front to back is taken as square-on to his side; the others get their angle from
how much more they show. A take where he runs off the side of the frame is not used for his depth while another
side take exists. His card keeps the flat card's own material; the relief's faces are stored far to
near so a nearer part of him is drawn over a further one. Limits, stated in every report: no view from behind him means a
camera that passes behind him has no real pixels to show; a side camera that sat low and close bends the profile a
little, and the report's cross-check between two side views says by how much.

## A built set (method `set-build`)

A film set modelled as real geometry from a plan stored in AVT. Every wall, post, flag and mountain is an object, so a
camera can stand anywhere. $0. Blender on the Studio, headless. Nothing is generated. The only files downloaded are
the texture files a plan's `pbr` materials name, from this project's own folder in AVT's Storage (see "Texture files").
Everything about a set is data: the plan, on the project's `built_sets` row. The first plan is the Meditate terrace
(`__fixtures__/meditate_terrace_plan.json`), written from the measured numbers; its `notes` say what was measured and
what was placed by eye.

This is a different tool from the still on a depth mesh that `terrace_set2.py` renders. A crane job does not read a
built set yet (see "Not yet" at the end).

**Store a plan** (`set_plan_save`, or "Add a set" and "Edit plan" on the Setup page). The plan is checked in four
places with the same rules: as it is typed, before it is stored, when the worker claims the job, and again on the
worker (`setPlan.mjs`, copied word for word to `supabase/functions/_shared/setPlan.ts`; `set_geometry.py check_plan`
holds the same size limits inside Blender).

**What one plan may ask for.** 600 objects written and 6,000 placed once every repeat is laid out, nested 6 deep. A
repeat is held by its own number of places, whatever its child is, and a repeat that lays out nothing is refused. A
paving is held by the box its region fills in the courses' own axes, cut into its smallest flags: 40,000 at most, so
a long thin floor on a slant is split into shorter pavings, and a floor that passes the check is one the layout lays. All pavings together lay at most 60,000 flags (a flag of an `irregular` paving counts as 4 toward both numbers) and all
terrains together 200,000 cells, repeats counted. 12 views, 4 orbits, 480 frames an orbit and 960 in all, and 2,500
million pixels in all at full size. A plan has to build at least one object. A camera stands above `ground.level`,
its lens is 1 mm or longer on a 36 mm frame, and two cameras cannot have names that differ only by capitals or end
like a file name (`.mp4`, `.png`, `.json`, `.blend`). A plan
that does not pass comes back as plain sentences that name each field. Every save raises `plan_revision` by one.

**Build it** (`queue_set_build`, or "Build" on the Setup page). The job row names the set, the plan revision and
"preview or not", and nothing else. Optional `target_worker_id` pins the job to the worker whose claim sends that
id (`AVT_WORKER_ID`). Left out, the set's `default_blender_worker` is used, then the project's.

1. At the claim `edit-render-worker-api` reads the plan from the set's own row, checks it again, and hands it over with
   one signed upload link per file. A plan saved again since the job was queued stops the job with the reason. For
   each texture file the plan names it signs a read link, and only for a file in the job's own user's folder for the
   job's own project; any other path, or a file that is not there, stops the job and is named.
2. The worker downloads the texture files into its job folder, writes the plan there and runs one command
   (`allowlist.mjs setBuildCommand`): Blender with
   `--factory-startup` on `set_build.py`, with `--plan`, `--out`, `--textures` (the record of where each texture file
   was put, only when the plan names any), and one of two fixed sizes: a preview is half the
   plan's frame at 16 samples, a full build is the whole frame at 32. The job cannot name a size, an engine or a
   device. The engine is Eevee and no device is set (Cycles on Metal hangs on the Studio).
3. `set_build.py` makes the materials, builds every object, the ground and the sky, saves `set.blend`, then renders a
   still from each named view and every frame of each orbit. Each frame is rendered twice: the picture, then the same
   frame with the sky left out, whose alpha is read to count the frame.
4. The worker makes one silent clip per orbit from its frames (the same `silentReviewArgv` every review file uses, 24
   fps) and uploads the scene file, `report.json`, the stills and the clips.
5. `edit-render-worker-api` checks the report's counts against the plan (`_shared/builtSet.ts acceptSetBuild`), reads
   each uploaded file's size back from Storage, files the stills and clips as project assets (reference, not selected,
   not judged), and writes `blend_path`, the report and the status on the set's row.

**Void, and what "complete" means.** Void is a pixel where the camera saw no object and no sky: its ray points below
the horizon and hits nothing. It is counted exactly on every rendered frame. A set is stored as `incomplete` when any
frame shows void, and the row names the views and the orbit frames. A frame taken from inside an object shows that
object's inside and not the set, so it proves nothing: a build with such a frame is `incomplete` too, and the object
is named. "Inside" means: the camera stands in a closed solid, or under a terrain's surface, or its near plane (0.05 m ahead)
reaches into a solid, as it does a few millimetres in front of a wall it is looking at. A camera that is merely close
and looks another way is not named. A count that cannot be made reads as inside. An object the plan asks for and the
build left out (`skipped`) makes the set `incomplete` as well.

The measurement is proven before any frame is counted: a camera is stood above everything that was built and pointed
at open sky, and every pixel of its coverage picture has to read empty. A pass that came back opaque would make every
frame read "no void", so the job fails there instead. Each frame's coverage picture is also checked: a value that is
not a number, or more than 1 pixel in 100 that is neither covered nor empty, fails the job.

`complete` is a weak word, and the app shows it as "no void seen". The plan's ground and far band count as objects
and close most views, so a set with little in it can still show no void. A count of bare far ground seen per frame is
not made yet (see "Not yet"). `complete` means only that neither happened on the frames that were rendered. Neither word says the set looks
right. That is the owner's call. The verdict is worked out by AVT from the counts (`voidVerdict`), never taken from
the worker's words.

### The plan, format version 1

JSON. Metres. Z is up. Angles are degrees. Colours are three numbers from 0 to 1 (sRGB, as picked on a screen). A
field that is not listed below is refused, so a typo is found at the save. `note` (on anything) and `notes` (at the
top) are for people; the build does not read them.

| Top-level field | What it is |
|---|---|
| `version` | `1`. The only format the build reads. |
| `name` | 1 to 80 characters. |
| `notes` | Optional. Any JSON, at most 8,000 characters. Where the numbers came from. |
| `materials` | A record of 1 to 64 materials by name. |
| `objects` | A list of objects. At most 600 written, 6,000 once every repeat is placed, nested 6 deep. |
| `sky` | The sun, and the sky: two colours, or one worked out from the sun and the air (`kind: "physical"`). |
| `look` | Optional. How the frames are developed (`film`, `contrast`, `exposure`) and whether light bounces (`bounce`). |
| `ground` | What lies under and beyond the set, so no view looks into nothing. |
| `views` | Optional. Up to 12 named cameras. Each is rendered as a check still. |
| `orbits` | Optional. Up to 4 cameras that circle a point, 960 frames in all. Each is rendered as a check clip. |
| `cameras` | Optional. Up to 12 named projectors: `at`, `rotate`, `focal` (mm), `sensor` (mm, default 36). A piece projects a picture from one of these. The projector is fitted to that picture's pixel aspect (horizontal fit when the picture is landscape). They are not check stills. |
| `marks` | Optional. Up to 32 named seat or subject markers: `at` [x, y, z] and `facing` (degrees about Z). A shot guide person or a mask-in take card may name a `mark` and take its place and facing from it. `set_plan_get` returns them. |

Names (of materials, objects, views and orbits) are 1 to 40 letters, digits, dots, dashes or underscores. Every object
has its own name; a view's or orbit's name is the name of its picture.

**Materials.** Every material takes `kind`, `colour`, `roughness` (default 0.7), `scale` (the size of its pattern in
metres, default 1), `seed` (default 0). All but `pbr` are made of Blender's own nodes and read no picture file.

| `kind` | Also takes (default) | What it draws |
|---|---|---|
| `stone_flags` | `colour2`, `variation` (0.5) | Cut stone: each flag its own tone, with fine grain. |
| `whitewash` | `stain` (0.3) | Limewashed wall with soft staining. |
| `aged_wood` | `grain` (0.6) | Weathered timber. |
| `painted_wood` | `colour2` (the wood under the paint), `wear` (0.3) | Paint worn through in patches. |
| `cloth` | `sheen` (0.3) | Woven cloth. |
| `rock_snow` | `snow_colour`, `snow_line` (Z in metres, 1000), `snow_blend` (200), `snow_slope` (0.5) | Rock with snow above a height and off the steep faces. |
| `metal` | `metallic` (1) | Metal. |
| `plain` | `metallic` (0), `emission` (0) | One flat colour. Added beyond the seven asked for: joints, window glass, haze. |
| `pbr` | `base_colour`, `roughness_map`, `normal`, `displacement` (Storage paths), `tint` (white), `bump` (1) | A surface from picture files: a scanned texture. See "Texture files" below. With no `base_colour` it is drawn as its flat `colour` and the report lists it under `flat_materials`. |
| `image` | `asset_id` (a project image asset), `mapping` (`uv`, `box` or `planar`; default `box`), `offset` ([u, v], default [0, 0]), `rotation` (degrees, default 0), `roughness_asset_id`, `normal_from_image` (0 to 2, default 0) | A photograph laid on as base colour. The worker downloads the asset. `scale` is the metres one repeat covers. Optional roughness from a second asset, and a bump taken from the colour picture. The asset must be owned by the same user; its storage path may sit outside this project's folder. |

**Texture files (`pbr`).** A `pbr` material is drawn from picture files, for example a scanned texture set from Poly
Haven:

```json
"paving": {
  "kind": "pbr",
  "base_colour": "<user id>/<project id>/textures/paving_diff_4k.jpg",
  "roughness_map": "<user id>/<project id>/textures/paving_rough_4k.jpg",
  "normal": "<user id>/<project id>/textures/paving_nor_gl_4k.jpg",
  "displacement": "<user id>/<project id>/textures/paving_disp_4k.png",
  "scale": 2.0,
  "tint": [1, 1, 1],
  "bump": 1.0
}
```

- **Where the files go.** Bucket `project-references`, in this project's own folder: the plan names the path inside
  the bucket, `<user id>/<project id>/...`, with no bucket name (the examples use a `textures` folder; any folder
  under the project's works). Upload with `avt_upload_asset` (bucket `project-references`). **Setup has no texture
  upload yet**: the files go in with `avt_upload_asset`, and the path written in the plan starts with the user id
  folder, as that tool answers it. JPEG or PNG, by the file's ending (`.jpg`, `.jpeg`, `.png`) and again by its
  first bytes on the worker. EXR is not read: take the JPG or PNG of each map. A path is written with letters,
  digits and `_ . / + -` only, starting with a letter or a digit, at most 240 characters: a file named
  `paving (1).jpg` or `paving diff.jpg` is refused, and the sentence gives this rule and the path. Rename the file
  before it is uploaded.
- **Which files.** `base_colour` is the picture and is what makes the material textured. `roughness_map`, `normal`
  and `displacement` are optional and are refused without a `base_colour`. `normal` is an OpenGL normal map (Poly
  Haven's `nor_gl`; a DirectX map would light the relief upside down). `displacement` is read as a bump: it shades
  the surface and moves no point. With no `roughness_map` the material's `roughness` number is used. **A picture's
  alpha channel is not read**, in any of the four: a `base_colour` PNG with see-through pixels is drawn as its
  colour everywhere (it used to render black where it was see-through). No material is made see-through by a file.
- **`scale`** is the metres one repeat of the picture covers, 0.01 to 1000, default 1. A scan photographed over 2 m of
  ground takes `"scale": 2`. **`tint`** multiplies the picture (white changes nothing). **`bump`**, 0 to 2, default
  1, is how strong the relief is, over its whole range and for both files. It multiplies how far a `normal` map
  leans the surface. A `displacement` file shades the surface as if it rose and fell by up to 2 cm for each metre of
  `scale`, times `bump`: at 2 the relief is twice that of 1 (measured on a wave picture: the light's unevenness
  17 at 1 and 34 at 2), at 0 there is none. `colour` is what the viewport shows and what a `pbr` with no file is
  drawn as.
- **How it is laid on.** No object has a UV map. The picture is projected from three sides (a box projection) in the
  object's own axes, in metres whatever size a group gives the object, with the sides fading into each other over a
  narrow band at an edge. Each object starts the picture at its own place in the repeat, a part of one repeat on
  each axis worked out from the object's name (`set_geometry.picture_shift`, the same every build). So two objects
  of one material do not show the same patch, however far apart they stand: the start is not the object's place in
  the set, which would give two posts a whole number of repeats apart the identical patch. The start is fixed to
  the object, so the picture does not move when the camera or the object does. **What this costs:** two objects that
  touch do not carry one unbroken picture across the join. A wall that must read as one surface is one object (one
  `box` or one `extrude`), not two boxes side by side. Each flag of a paving is moved again, so neighbouring flags
  do not show the same patch: a paving wants a picture of plain stone. A picture that has its own joints (a brick or
  cobble scan) belongs on a `box` or an `extrude`.
- **Repeats show on a wide surface.** One object repeats its picture every `scale` metres with nothing to break it
  up: a 30 m wall with a 2 m picture shows the same stain fifteen times in a row. A larger `scale` gives fewer,
  larger repeats (and larger stones: it is the metres the photographed patch covers, so past the scan's real size
  the stones are too big); a smaller one gives more. Use a scan of a larger patch for a wide wall, or split the wall
  where a pier or a door breaks it anyway.
- **An unevenly scaled object weakens its normal map along the stretched axis.** The picture is not stretched (it
  is laid on in metres), but the lean a normal map gives is. The review of this change measured a lit tile at 173
  against 193 for the same map on an object that is not scaled. Give an object its size in `size`, not by an uneven
  `scale`, where its relief matters.
- **Caps.** 64 different files a plan (a file two materials share counts once), held by the validator and again at
  the claim. **The files' total size is checked at the claim, before any link is signed and so before anything is
  downloaded** (`textureBudget`, from the size Storage records for each file): a plan whose files come to more than
  768 MB as the scene file packs them is stopped there, with the largest files named, and not after a whole build.
  The rest is held by the worker before Blender starts, and again by `set_build.py` as it loads each picture:

  | Cap | Value | Why |
  |---|---|---|
  | One file | 32 MB | The download stops when it passes it. |
  | One picture's longer side | 16,384 pixels | Read from the file's own header (PNG `IHDR`, JPEG frame header) with nothing decoded. A file of a few bytes can declare 60,000 by 60,000 pixels, which is about 14 GB once opened. A header that cannot be read is refused. |
  | All of one build's pictures together | 1,073,741,824 pixels (64 pictures of 4096 by 4096; 16 of 8192 by 8192; 4 of 16,384 by 16,384). **A picture of 16 bits a channel counts four times** (16 such pictures of 4096 by 4096). | Blender holds every pixel in memory: 4 bytes a pixel at 8 bits a channel, and 16 bytes a pixel for a 16-bit PNG, which it opens as floats. The worker reads the bit depth from the PNG's header; `set_build.py` reads it from the header, from the picture library, and from how Blender holds the picture. |
  | All of one build's files together, as packed | 768 MB | They are packed into `set.blend`, and AVT takes a scene file up to 1 GB (see "In the scene file"). Checked at the claim, again as the worker downloads, and again in `set_build.py`. |
  | All of one build's downloads together | 20 minutes (and 10 minutes for any one file) | Slow files cannot hold the worker for hours. |

  A file used both as `base_colour` and as a data map (`roughness_map`, `normal`, `displacement`) is one download and
  two pictures in Blender, which keeps one colour space a picture, and **Blender packs the file's bytes with each
  of the two** (measured on Blender 5.3: one 939,088-byte file loaded twice, or loaded once and copied, adds
  1,878,176 bytes to the scene file; a packed file cannot serve two pictures). So such a file counts twice against
  the 768 MB and the pixel total, at the claim, on the worker and in `set_build.py`, and the report says so
  (`loads: 2`). A file used as two data maps, or by two materials, is one picture and counts once.
- **Path.** No folder of the path may be `.` or `..`, and it has no `//`: Storage's web address drops a `.` folder,
  so such a path would name a different file from the one written.
- **Who may read what.** A build reads only files in the job's own user's folder for the job's own project. That is
  decided at the claim, on the job row's user and project (`_shared/builtSet.ts setTextureFiles`), where the links
  are signed; the validator's path rule is only the first word. A link is for one file, read only, and is never
  written to a log or an error. The worker fetches the link as it was signed and refuses a redirect: only the
  signed address was checked to be this project's Storage.
- **When a file is wrong.** A file in another folder, a file that is not in Storage, one that does not download, one
  past a cap above, or one that is not a JPEG or PNG fails the build and names the material or the file. No flat
  colour is drawn in its place. AVT also refuses to file a build whose report does not say each textured material was drawn
  from its files (an older worker would have drawn them flat).
- **A header written to mislead.** The size in the header is read strictly. In a JPEG, only tables, application
  blocks and a comment may stand before the frame header, each with its length; `FF 00` there, a reserved code, a
  restart, a second start, a stray byte between blocks or a length past the file's end make the header unreadable,
  and the file is refused by name (worker and `set_build.py`, the same reading). Those are the places where a
  reader that steps by lengths and Blender's, which hunts for the next marker, find different frame headers: the
  review made a file that read 16 by 16 here and opened as 17,000 by 64 in Blender. A plain JPEG from a camera or an
  editor has none of them; one that does is saved again as a plain JPEG. Then `set_build.py` asks the picture
  library what the file is **before it reads a row**: the size it opens at is held to the longest side and to the
  build's pixels, and it has to be the size the header declared, or the file is refused. The same is asked of what
  Blender opened, before the picture is packed.
- **A file that was cut short.** Every picture is read to its last row before the build takes it (OpenImageIO, which
  Blender's own Python carries; a build without it checks that the file ends the way its kind ends). Half a JPEG
  stops the build by name: Blender alone opens it, draws the missing part grey and says nothing. **Not caught:** a
  file whose end is whole and whose middle is damaged. The JPEG reader only warns about it and gives the rows it
  could make out, so such a file builds (measured, 10 Dec 2026, on a JPEG with a stretch of its middle zeroed).
- **Which file it was.** The report lists each texture file with its `bytes` and `sha256` as the build read it. The
  worker checks them against what it downloaded and sends nothing if they differ; AVT keeps them on the set and
  does not file a build that lacks them. A file written over in Storage later no longer matches the kept sha256.
- **In the scene file.** The pictures are packed into `set.blend`. This was chosen over leaving them beside the
  file because the saved set has to stay usable when it is moved: the job's folder is removed once the files are
  uploaded, and a `set.blend` that pointed at pictures on the Studio's disk would open pink anywhere else. The cost
  is size. A packed picture takes its file's own bytes (a 6 MB JPEG adds 6 MB; it is not stored opened up), so
  `set.blend` is about the geometry plus the sum of the texture files, a file used as colour and as data counted
  twice. **AVT takes a scene file up to 1 GB** (1,073,741,824 bytes: `BLEND_MAX_BYTES` in `_shared/builtSet.ts`,
  the same number in `setBuild.mjs`, and the `project-exports` bucket's own limit in the migrations). So one build's
  texture files may come to 768 MB together, which leaves 256 MB for the geometry; the worker stops a build that
  passes it while it is still downloading, and names the file that took it past. If `set.blend` still comes out
  over 1 GB, the worker stops before anything is uploaded and says its size; nothing is saved. A 4K JPEG set of
  four maps is about 20 to 40 MB, so 768 MB is about twenty such sets.

**Objects.** Every object takes `name`, `kind`, and optionally `at` ([x, y, z], default the origin of its parent),
`rotate` ([x, y, z] in degrees) and `scale` (one number or three). A box, cylinder, lathe and extrude stand on Z 0 of
their own position; a box is centred on X and Y; a sphere is centred on its position.

| `kind` | Fields (default) | What it builds |
|---|---|---|
| `box` | `size` [x, y, z], `material`, `bevel` (0), optional `project`, `cutters`, `cut_outline` | A box. `project` `{camera, asset_id}` textures it by projecting that picture from the named plan camera. The projector is framed from the picture's pixel aspect, the plan camera's focal and sensor: horizontal fit for a landscape picture, vertical fit for a portrait one. Visibility is sampled at each corner, each edge midpoint and a coarse grid on the face, so a backdrop card whose centre is behind a wall still shows the picture through a cutter hole. A face the camera cannot see at any sample, and areas outside the picture, keep the piece's own material. `cutters` are box, cylinder or sphere shapes subtracted from it. `cut_outline` `{points, through, depth}` cuts a polygon through it, so a jagged hole is one wall with a hole. The same three fields sit on a cylinder, sphere, lathe, extrude or group. |
| `cylinder` | `radius`, `height`, `material`, `radius_top`, `segments` (24) | A cylinder or a cone frustum. |
| `sphere` | `radius`, `material`, `segments` (24) | A sphere. |
| `lathe` | `profile` (2 to 64 points [radius, z], bottom to top), `material`, `segments` (24) | A profile turned about Z: a finial, a dome, a hillside. |
| `extrude` | `footprint` (3 to 256 points [x, y]), `height`, `material` | A floor plan raised to a height: a building, a wall. |
| `paving` | `region` (a convex outline, 3 to 64 points), `flag` [smallest, largest], `joint`, `thickness`, `material`, `joint_material`, `height_jitter` (0), `bevel` (0), `seed` (0), `angle` (0), `irregular` (0), `joint_depth` (a fifth of `thickness`) | Stone flags laid in courses, each one its own piece with its own height, over a bed in the joint material. At most 40,000 flags. With `irregular` above 0 the floor is hand-laid stones in a pattern of their own (below), and each counts as 4. |
| `repeat` | `child` (one object), `from`, `to`, and `count` or `spacing`, `ends` (`both`, `start`, `end`, `none`; default `both`) | The child placed along a line: railing posts, balusters, windows. |
| `flagline` | `from`, `to`, `sag`, `pennants` (0 to 200), `pennant` [width, height], `colours` (1 to 12 materials, in order), `line_material`, `line_radius` (0.004) | A line that hangs in a catenary, with pennants along it. |
| `terrain` | `distance` [near, far], `height` [low, high], `arc` [from, to], `material`, `centre` ([0, 0]), `seed` (0), `ridge` (2500), `segments` ([96, 24]) | A ring of mountains. Placed by its own fields, so it takes no `at`, `rotate` or `scale`. `arc` is in map degrees: 0 is +X, 90 is +Y. |
| `group` | `children` | Objects that move together. |
| `mesh` | `path` (a GLB in AVT Storage) | For later. Accepted and checked; not loaded, and the report lists it under `skipped`. |

**Irregular paving.** `irregular` (0 to 1) on a `paving` lays hand-laid stones in place of cut flags. Left out or
0, the paving is the cut flags it always was, point for point (a test holds a digest of them taken before this
option existed). Above 0 the floor is laid in a pattern of its own: not the cut flags worn down, a different
layout, and any value above 0 lays it. The number sets how far its lines move, how far its joints open and how many
corners are cut or broken. The same `seed` lays the same floor. The numbers below are for `irregular` 1 and were
measured on six test floors (flags 0.28 to 0.75 m, `joint` 12 mm; `set_geometry_test.py IrregularPaving`).

- **Courses with stones two courses deep.** The stones lie in courses along `angle`, each course between
  `flag[0]` and 0.6 x `flag[1]` deep. About a quarter of the stones (23 in 100) are two courses deep. Along a
  course line there are 3 or 4 stones between two of those, and past one the line carries on higher or lower, by at
  least 10% of `flag[0]` and with its own slight tilt. Measured: no joint runs straight past more than 4 stones (2.5
  m at most); on a cut floor of the same flags a course runs 25 stones, 11.8 m. Counting a line that carries on
  beyond a stone that interrupts it, within 15 mm of the same line: 5 stones at most (2.2 m).
- **Upright joints do not carry on.** The stones above a stretch of course line are laid afresh, their lengths
  between `flag[0]` and `flag[1]`, and drawn again (up to 12 times) until no upright joint is within 0.45 x
  `flag[0]` of one in the course below. Each upright joint leans, by up to 11 degrees.
- **Angular stones.** A stone's sides are straight lines; about half of them have one slight outward kink (half
  of the kinks under 2.4 degrees, none over 7). Every corner is cut off by one straight line of its own length:
  short on most (half of the cuts under 23 mm), and about one corner in five is a broken corner of 50 mm or more
  (up to 218 mm). The two ends of a cut differ, so it is seldom at 45 degrees. Nothing is round: no corner is an
  arc. At a low `irregular` a cut that would be under 4 mm is not made and the corner stays sharp (more than half
  of them at 0.3).
- **Joints.** `joint` is the narrowest a joint gets, anywhere, not its usual width: each stone is drawn at least
  half of `joint` inside every side of its own cell, and this is checked on the finished stone, so no two stones
  overlap and none is nearer another than `joint`. Each side is then set in a little more at each end by its own
  amount, so a joint opens and closes along its length, and about one side in eight is set in by a further 15 to 45
  mm at one end: a patch of earth. Measured at 18,003 places along the joints: a quarter under 17 mm, half under 20
  mm, three quarters under 30 mm, nine tenths under 42 mm, the widest 119 mm. A quarter of the places are over 30
  mm; they are beside a cut corner or a wide patch.
- **Sizes.** Lengths along the course run over the whole of `flag` (0.25 to 0.78 m measured, a lean adding or
  taking a little); areas from 0.064 to 0.587 square metres, 9 times; a tenth of the stones under 0.10 and a tenth
  over 0.35. A two-course stone is up to 0.89 m deep. Give a wide `flag` for sizes that vary a lot.
- `bevel` is read as the radius of a rolled edge, not a cut one: each stone takes 0.6 to 1.4 times `bevel` (at most
  0.4 of `thickness`), carried round in two bands and shaded with the stone's own normals. Keep it to a few
  millimetres: a large one makes a cushion of a stone.
- Each stone has the lift a cut flag has (0 to `height_jitter`) and its own tilt: its top is one flat face that leans
  one way, its high and low points no more than `irregular` x 4 mm from its own middle. So every point of every top
  lies between `thickness` - `irregular` x 0.004 and `thickness` + `height_jitter` + `irregular` x 0.004 above the
  paving's base. `height_jitter` above 0.02 is refused on an irregular paving: at the most the plan allows, a top is
  4 mm under the plan's top or 24 mm over it. A `thickness` of `irregular` x 0.004 or less is refused too, by the
  validator and by the build, with the field named: a stone's low side would be under its base.
- The joint is filled by the bed, which is its own object in `joint_material`. `joint_depth` is how far its top lies
  under the plan's top, in metres: left out, a fifth of `thickness` (what it always was); 0.005 or so is nearly
  flush. It is read on a cut paving too, is refused without `joint_material`, and has to be less than `thickness`.
  With no `joint_material` there is no bed and the joints are open, as on a cut paving.

What it costs: a stone's outline has 8 to 12 points (10 on average), so the stone is 32 to 48 points (35 on average)
and 26 to 38 faces, against 12 and 10 for a bevelled flag, and the mesh carries one normal a point. So an irregular
flag counts as 4: one irregular paving may fill a box of 10,000 smallest flags, and a plan holds 15,000 irregular
flags in all where it would hold 60,000 cut ones. At that weight the largest irregular paving has no more points
than the largest bevelled one may have (10,000 x 48 against 40,000 x 12). The count is of places, as for a cut
floor, and an irregular floor lays fewer stones than places (0.77 of them at the most, over 500 floors
tried; a fifth on the test floor). The validator, `set_geometry.py check_plan` and the layout hold the same number.

Its limits. It is coursed paving, not crazy paving: a reader still sees rows, stepped and interrupted, running in
the direction of `angle`. Every stone is convex with straight clean sides: nothing is broken out of the middle of a
side, no edge is ragged, nothing is cracked, and a top is flat, not dished. The filling is one material at one
height. The region still has to be convex. The picture on the stones is the material's (a `pbr` scan or the
procedural stone); this option shapes the stones and draws nothing on them. OBSERVED once by the agent (10 Dec 2026,
the Meditate palace's camera 6547 at half size through the test harness, plain materials in place of the scans,
beside the approved picture): it reads as hand-laid coursed paving with earth joints; the picture's stones are
rougher in outline and in surface, and its joints vary more. No picture of it has been judged by the owner.

**Sky.** `sun`: `elevation` (degrees above the horizon), `azimuth` (the map direction the sun stands in: 0 is +X, 90 is
+Y), `strength`, `angle` (how wide the sun is; a wider sun gives softer shadows), `colour`. Then `strength`, `colour`
(overhead) and `horizon_colour`. With no `kind`, or `kind: "gradient"`, the sky is those two colours and the light it
gives is one flat tone, which is why shadows under it are a saturated blue.

`kind: "physical"` works the sky out from the sun's height and the air: `air`, `dust` and `ozone` (each 0 to 10, 1 is a
clear day at sea level; more `dust` is more haze) and `altitude` in metres. It reads no `colour` or `horizon_colour`,
and the plan is refused if it gives them. The sun's own disc is left to the lamp, which casts the shadows. A physical
sky is far brighter than the two-colour one: start from `strength` 0.2 with `look.film` `"agx"`. At `strength` 1 with
the standard film every frame is white (measured on the test set, 10 Dec 2026).

**Haze by distance** (`sky.haze`, optional): `start` and `full` (metres from the camera; `start` 0 to 200 km, `full`
above 0, further than `start` and at most 2,000 km), `strength` (0 to 1) and optionally `colour`. Every object fades toward the haze's colour by how far it is
from the camera that is looking: nothing nearer than `start`, then
`strength` x (1 - e^(-3 x (distance - `start`) / (`full` - `start`))), which is 95% of `strength` at `full` and never
quite all of it. The distance is the straight line from the camera to the point, not the depth along the lens: a
flat wall square to a wide lens is hazed more at its ends than at its middle (a test holds this).

The haze is ONE colour for the whole build. With a `colour` it is that colour. With none it is the sky as a camera
sees it 2 degrees above the horizon, averaged all the way round (72 directions), with `sky.strength` and the sun's
glow in it. It is not the sky behind each object: a ridge toward the sun and a ridge away from it fade toward the
same colour. That colour is worked out once, before any material is made: for a two-colour sky from the plan's
numbers; for a physical sky by reading it off one render of the sky alone (128 pixels a side, looking straight up
through a lens wide enough to hold that ring, about 0.1 s, removed afterwards). The same reading, made on two-colour
skies where the answer is known, is within 1% of it (a test holds this on 12 skies). The report's `air.haze` gives
the colour as light (`light`) and where it came from (`colour`).

It is under `sky` and not under `look` because it is the air of the set: it is in the scene file (`set.blend`), any
camera put into that scene sees it, and its colour comes from the sky. `look` is how a frame is developed. How it is
made: every material's surface is mixed with plain light of the haze's colour, by the camera's distance to the point
(Camera Data, View Distance). That works for a `pbr` material and a procedural one alike, in a still and in an orbit
frame. It adds no geometry and makes nothing see-through, so the coverage picture that is counted, the two-pass
render and the check of the measurement read the same with it as without (a test holds the counts equal). Three other
ways were weighed and not taken; none of them was tried, so these are reasons and not measurements. A mist pass
mixed in the compositor is not in the scene file, would also run on the coverage pass unless it were taken out for it, cannot tell the sky from a far object on a frame whose film is not
see-through, and mixes after the pixel filter, which leaves a fringe where a near edge crosses a far one. A volume
(real fog) reaches only as far as Eevee's volume range, costs the most render time, and would be an object the
coverage picture has to leave out or count.

What it costs: four nodes in every material (the distance, the sum, the light, the mix) and one plain value for the
colour; nothing of the sky is in a material. OBSERVED on the Studio, Blender 5.3, 10 Dec 2026 (`set_build.py` run by
the test harness, 4 samples, the least of 3 runs; seconds for each further still, from builds of 2 and of 12):

| Sky, haze | 10 materials, 160 x 90 | the palace's 43 materials, 160 x 90 | the palace, 960 x 540 (least of 2) |
|---|---|---|---|
| two-colour, none | 0.15 | 0.52 | |
| two-colour, haze (with a `colour` or without) | 0.16 | 0.55 | |
| physical, none | 0.29 | 0.66 | 0.750 |
| physical, haze with a `colour` | 0.29 | 0.68 | 0.775 |
| physical, haze with no `colour` | 0.29 | 0.68 | 0.800 |
| physical, haze with no `colour`, a glow | 0.29 | 0.68 | 0.775 |

So haze adds 0.01 to 0.05 s a still (about 4%, 7% at the most read), the same with a `colour` or without and under
either sky, and reading a physical sky's colour adds about 0.1 s once a build. Before this was so (commit
`8a8f698c`, where every material held its own copy of the sky), a physical sky with no `colour` cost 2.22 s a
further still at 10 materials and 9.15 s at 43, on the same runs. At what is left, haze cannot take a plan past the
worker's 90-minute stop that would have finished without it: 960 frames of 64 materials gain under a minute. Not
measured: the Studio's full frame (1080 x 1920), the worker's own sample count, a plan with scanned textures.

Its limits. It is not fog: it has no height (a valley floor and a peak at one distance get the same haze), casts and
takes no shadow, shows no shafts of light, and does not dim the sun on a far object; the hazed part of a surface is
plain light that the lamp does not shade. It is one colour: the air toward the sun is not brighter than the air away
from it, and the colour is read 2 degrees up whatever the object's height. The sky itself is not hazed (a physical
sky's own `dust` does that), but the far ground and the horizon band are, as objects.

With `bounce` on, haze can brighten near things. The haze on a far surface is light in the picture, and Eevee's
bounce light is taken from the picture, so where the haze is brighter than what it covers, some of that reaches
the near ground and near faces. Measured on the test set (near faces 10 m off and the floor to 11 m, levels of 255,
against the same plan with no haze): 0 with `bounce` off, in every case; with `bounce` on, 1 with no glow and with a
glow of strength 0.5; 3 with a glow of strength 5; 9 with a glow of strength 20 (a glow adds to the haze's colour:
1.9 and 7.4 at those strengths, size 60). A test holds the 0 and the 3. Making the haze light the camera alone
(Light Path, Is Camera Ray) was tried and changes none of these numbers. To keep it down: give the haze a `colour`
no brighter than the far things, or a glow of modest strength. No picture of it has been judged by the owner.

**The sun's glow** (`sky.sun.glow`, optional): `size` (degrees, 1 to 90), `strength` (0 to 50) and optionally
`colour` (the sun's when left out). It is the bright sky round the sun as the camera sees it: light of
`strength` / (1 + (angle from the sun / `size`)^2) is added to the sky, so the glow is `strength` at the sun, a half
of it at `size` degrees away, a fifth at twice that and a tenth at three times. `strength` is in the units of the
sky after `sky.strength`, and `sky.strength` does not scale it. A physical sky at `strength` 0.2 is roughly 4 to 9 of
those units toward a sun 40 degrees up (worked out from where the test frames burn out, not read directly), so a
glow under 1 will hardly show against it.

It is a second background in the world, added only on the rays the camera looks along. So it lights nothing (a test
holds the floor, the crate and the crate's shadow unchanged to the last level with it on, and within 1 level of 255
with `bounce` on and a glow of strength 5), the sun lamp and its
shadows are untouched, and it is sky to the count: the coverage picture is rendered with the world left out. It costs
a dozen nodes in the world and no measured time (0.7 s with and without on the test set).

Its limits. The camera still sees no disc of the sun: the lamp is not drawn in the sky, and the glow is one smooth
bump with one fall-off. It is made not to show in a reflection (a wet floor should not mirror it; no test holds
that) and, lighting nothing, it
puts no flare, bloom or veil over objects in front of the sun: a railing against the glow keeps its own exposure. It
does reach far objects when the plan also has haze with no `colour`, because that haze's one colour is the sky's all
the way round with the glow's share in it (the same on every side, not brighter toward the sun). No picture of it has been judged by the owner.

**Look.** Optional, and it changes no object and nothing that is counted. `film`: `"standard"` (the default, the
display's own curve), `"agx"` or `"filmic"` (bright light rolls off as on film). `contrast`: `"none"`, `"low"`,
`"medium"`, `"high"`, read only with `agx` or `filmic`. `exposure`: stops, -10 to 10. `bounce`: `true` turns on Eevee's
ray tracing, its fast bounce light and a soft edge on the sun's shadows; it costs render time. It is screen-space: only
what a frame can see bounces light, so it is not a path tracer's light. A Blender whose Eevee has no ray tracing
refuses the plan. No test holds what bounce does to a picture; only that it renders and that the report says it was on.

The sun lamp's `strength` and `colour` are still the plan's own numbers. A physical sky does not set them, so a sky and
a sun that disagree are possible: keep the sun near white and tune `sky.strength` against it.

The report's `look` says what a build used: the film, the contrast, the exposure, what `bounce` turned on, and the sky
(`"gradient"` or the sky model's name). The report's `air` says what was done about the haze and the glow:
`{"haze": null, "glow": null}` for a plan that asks for neither, else the numbers used, the haze's one colour as
light (`light`) and where it came from (`colour`: `"the plan's"`, `"the sky at the horizon, worked out"` for a
two-colour sky, `"the sky at the horizon, measured once"` for a physical one).

**Ground.** `level` (Z of the far floor), `radius` (how far it runs, 100 m to 200 km), `material`, `horizon_material`
and `horizon_top` (the far band rises from `level` to this height, above every camera). The report gives the lowest
point that was built (`scene.lowest_z`), to be read against `level`.

**Views.** `name`, `at` [x, y, z], and either `look_at` [x, y, z] or `heading` and `tilt`. Heading turns about Z: 0
looks toward -Y, and a positive heading turns toward +X. A positive tilt looks down. `focal` is the focal length in
pixels of a frame `focal_width` wide (default the plan frame's width), `frame` is [width, height] (default
[1080, 1920]), and `horizon_row` is the row the lens axis falls on, counted from the top (default the middle).

**Orbits.** `name`, `centre` [x, y], `radius`, `height`, `look_at_height`, `frames` (at most 480 each), `focal`, and
optionally `start` (degrees, 0), `arc` (360; negative turns the other way), `focal_width`, `frame`.

### The report

`report.json` is stored on the row with the outputs added. The counted parts: `views[]` (`pixels`, `object`, `sky`,
`void`, `inside`), `orbits[]` (`frames`, `pixels`, `void_frames[{frame, void}]`, `inside_frames[{frame, object}]`),
`skipped[]` and `flat_materials[]`. `textured_materials[]` lists each `pbr` material drawn from files (`name`,
`scale`, `files` by field); what is stored on the row is the plan's own list, kept only when the worker's report names
every one. `textures[]` lists each file read (`path`, `width`, `height`, `bytes`, `sha256`, and `loads`: 1, or 2
for a file used both as colour and as data); what is stored on the row is one entry for each path the plan names,
kept only when the worker's report gives every one with its size and sha256. `texture_loads` is the pictures
Blender holds and `texture_bytes_packed` the bytes of them packed into `set.blend`, as the worker reported them. It also holds what was built (`scene`: objects by kind, bounds, the lowest point),
and for every camera its lens and whether it stands inside an object (`checks`), which is written even when nothing is
rendered. After a render an orbit's `checks` row carries `inside_count` and the frames are listed once, in `orbits[]`.

### Tests, and what they do not cover

`set_geometry_test.py` (plain `unittest`, no Blender) proves the maths: the flag layout, the lathe, the catenary, the
repeat spacing, the cameras, the void count. `setPlan.test.ts` holds the worker's and the edge's validator to the same
text and the same limits as Python's. `set_build_test.py` runs Blender headless with `--no-render` on the fixture,
reopens the saved scene and asserts on its data; it skips when Blender is not installed.

Three tests render. `RendersATexturedSet` (first run 10 Dec 2026 on Blender 5.3) builds floors and walls from
pictures made in the test, 64 pixels a side: red and green stripes, four normal maps that each lean the surface one
known way, a height picture of waves, and a grey picture that is see-through all over. It reads the saved scene's
node trees back and holds that the roughness file is linked to the shader's roughness, that the shader's normal
comes from the height file's node with the normal map feeding that node (neither replaces the other), that `bump`
is in the normal map's lean and in the height's reach, that every picture is placed by the object's own start and
the flag's own tone, and that two objects, and two flags, do not share a start. In pictures it holds that two floors
of one material a whole number of repeats apart do not show the same patch, that `bump` 0, 1 and 2 give no relief,
relief, and twice the relief on a height file, that `bump` 0 flattens a normal map, and that a see-through base
colour is drawn as its colour. Each of these was checked by taking the fix out and seeing the test fail. It also holds that the picture reaches the render (stripes on the textured floor, one colour on a `pbr` with no
file), that `scale` is the metres one repeat covers (a 2 m picture changes twice as often as a 4 m one over the same
floor), that a group which scales an object does not stretch its picture, that a tint multiplies the picture, that a normal map leans a floor, a +X wall
and a -Y wall the way the box projection lays the picture (lit from a known side), that the report names each
material and file, and that the saved scene holds the pictures packed, colour as sRGB and data as Non-Color.
`RefusesATextureItCannotRead` holds that a file not handed to the build, not on disk or not a picture stops the build
by name and saves no scene, that half a JPEG does too, and that 33 bytes declaring a 60,000 by 60,000 picture are
refused by name before Blender opens them, and that a real JPEG arranged to read 16 by 16 to a reader that steps by
block lengths (it is 300 by 40) is refused by name. `HoldsPicturesToWhatABuildCanHold` runs the picture loader inside
Blender with the limits set small: a file used as colour and as data is counted twice, the pixel and file totals stop
a build, that same arranged JPEG is refused on the size the picture library opens it at before a row is read (the
rows asked for are counted: none) and again on what Blender opened, and a PNG of 16 bits a channel counts four times
from its header, from the picture library and from how Blender holds it. `setBuild.test.ts` holds the worker's side: the header reading (the arranged
JPEG and seventeen other malformed walks are unreadable), the 16-bit count, the side cap, the totals,
the refused redirect, the one clock for all downloads, a file packed twice counted twice, the report's sizes and
sha256 against the downloads, and the scene file's size before upload. `builtSet.test.ts` holds `textureBudget`
(one file, the total, a file packed twice) and that a build is not filed without each file's size and sha256. No test
opens a real picture of 16,384 pixels a side or a real 1 GB scene file: the limits are tested by setting them small.
The size check at the claim reads Storage's own record of each file; that read is in `edit-render-worker-api` and
has not run against live Storage. It does not hold: a real scanned texture at 4K, the roughness map's effect in a
picture (its link is held), a rotated or unevenly scaled object's normal map, a file damaged in its middle, or how
the fade at a box edge looks.
`RendersAPhysicalSkyAndALook` holds that a physical sky is brightest on the side the sun stands in
(for a sun in +X, +Y and -X), is neither burnt out nor black at the strength named above, that the film alone changes
the picture, that the report names the sky and look used, and that every one of its plans counts the same object, sky
and void as the two-colour sky. It does not hold what `bounce` looks like. The other is
`RendersAndCountsATinySet` (first run 10 Dec 2026 on Blender 5.3): a crate on a floor, 64 pixels a
side, six views and a three-frame orbit, through the two-pass render, the check of the measurement, the alpha read and
the count. It holds that open sky reads as sky, that looking past the floor's edge reads as void, that a camera in the
crate or cutting into its face is named, and that a camera close to a surface and looking away, or low over the
floor, is not. It does not run in CI (no Blender there). Not proven by any test: a frame at the Studio job's size, the
look of any material, and the worker's clip encode. Those are proven only by a live job.

Six more classes run Blender, for the three options a plan may ask for (first run 10 Dec 2026 on Blender 5.3).
`RendersHazeByDistance`: a dark and a light face 10 m off and the same two faces 200 times the size 2 km off, so both
pairs fill the same pixels, and a two-frame orbit. With haze the near faces and the near floor differ from the clear frame by at most 1
level of 255; the far faces land within 0.02 (linear light) of (1 - share) x clear + share x the haze's colour, with
the share the rule gives (0.79); the contrast between the far pair falls to 0.21 of what it was; the plan's own
colour is used when given; with a glow the colour is the horizon's plus the glow averaged all the way round (0.186
here, not the 0.087 the glow is in the far faces' own direction), and the orbit frame that faces the other way is
hazed toward the same colour; a `pbr` wall loses the same share of its contrast, and so do both frames of the orbit;
under a physical sky with AgX the far faces move to within half the distance of the sky beside them; the counts of
object, sky and void are the same in every plan, on a view that has all three; the saved scene has the haze nodes in
every material with haze and in none without; under either sky the colour is one plain value in every material, the
one the report gives, with nothing wired into it and no sky in any material; and with `bounce` on, haze under a glow
of strength 5 changes the near faces and floor by 1 to 4 levels (3 measured) where it changes nothing with `bounce`
off. `HazeGoesByTheStraightLine`: one flat wall square to a lens 127 degrees wide, 300 m off. Its middle is hazed by
0.28 and its ends, 621 m from the camera at the same depth, by 0.54, each within 0.03 of the rule.
`WorksTheHazesColourOutOnce`: the one render a physical sky's colour is read off, made on 12 two-colour skies whose
answer is known (two suns, with and without a glow, two strengths): within 1% of it every time; it leaves the scene's
settings, worlds, cameras, images and files as it found them, and refuses to run once anything is built.
`RendersTheSunsGlow`: two cameras look up at where the sun stands. The added light peaks within 2
degrees of the sun, matches the rule within 0.03 at every pixel, is a half at `size` and a fifth at twice `size`,
stands at the sun and not at the frame's middle (seen from a camera turned 90 degrees away), takes the sun's colour or
its own, is the same under a physical sky, and leaves the floor, the crate, the crate's shadow, the lamp and every
count unchanged. `BuildsAndRendersWornStones`: a floor seen from above with red stones, a blue filling and green
ground: no green shows, every pixel is stone or filling, the filling's top is `joint_depth` under the plan's top, the
stones' tops stay inside the stated height, and the mesh carries its own normals.
`APlanThatAsksForNoneOfThemRendersAsItDidBefore` builds two plans (a two-colour sky; a physical sky with AgX and
`bounce`), each with a procedural material, a `pbr` material, a paving and a terrain, with this build and with the
build as git holds it at commit `9c90b2df`, and holds the reports equal and every one of five frames equal pixel for
pixel. It is skipped where git cannot give that commit, and it is to be taken out by the first later change that
means to alter what an old plan renders. `set_geometry_test.py IrregularPaving` holds the stones themselves, each
measure first shown to tell a cut floor from an irregular one: no overlap and no joint under the plan's on 12 floors;
the spread of joint widths; the longest straight joint (4 stones against a cut floor's 25); every corner cut by one
straight line and none round (the measure calls a corner drawn as an arc round); the spread of areas and the
two-course stones; a seed repeating the floor; never more stones than places counted; the height bound; the rolled
edge's 30 and 60 degree bands and its hold at 0.4 of the thickness; the cost; and the refusal of a paving no thicker
than its tilt. None of these holds how any of the three looks: that a hazed mountain, a glow or a hand-laid floor
reads as real is for the owner's eye on a live job. Not held: haze at the Studio's frame size, a mirror-like floor
under a glow, what `bounce` does with haze on a real set. None of the six runs in CI (no Blender there).

### Not yet

- A crane job does not read a built set. A shot's move is still rendered from `terrace_set2.py`.
- The report does not count the bare far ground a frame shows, so "no void seen" cannot tell a full set from a thin one.
- The Meditate plan is the terrace and what is seen from it. The rest of the palace (the approach, the gatehouse, the
  courtyard, the guards' hall and the terrace steps of `docs/videos/meditate/CONTEXT.md`) is not in the plan.
- The performer is not in the set as a 3D character, and there are no monks.
- `mesh` objects are not loaded.
- A `pbr` material has not been through a live job yet, and no real scanned texture has been rendered with it: the
  render tests use small pictures made in the test.
- `displacement` shades the surface and moves no point: a deep relief (cobbles, roof tiles) stays flat at its edge.
- A texture is laid in the object's own axes with no turn of its own: a plank's grain runs the way the picture has
  it. There is no UV map and no per-material rotation or offset.
- On a round object (a post, a lathe) the picture is still projected from three sides: where two sides meet, about
  45 degrees round, the two fade into each other and a picture with strong lines shows the join (OBSERVED on a test
  post, 10 Dec 2026).
- Nothing checks at save that a texture file is in Storage: a missing file is first said when the build is claimed.
- EXR and 16-bit TIFF maps are not read. A 16-bit PNG is read by Blender; none has been tried.
- A paving region has to be convex.
- An irregular paving is coursed paving, not crazy paving: rows show, stepped and interrupted. Its stones are convex
  with straight clean sides and flat tops, and nothing is cracked, ragged or broken out of a side.
- Haze by distance is not fog: no height, no shadows, no shafts of light, and one colour on every side. With `bounce`
  on and a strong glow it brightens near things by a few levels. The sun's glow shows no disc, is not reflected, and
  puts no flare over objects. Neither has been through a live job, and no picture of irregular paving, haze or glow
  has been judged by the owner.
- Nothing is generated. No asset is downloaded from anywhere but this project's own Storage folder.

**What the Meditate plan shows before any render** (OBSERVED, 10 Dec 2026, `set_build.py --no-render` on Blender 5.3).
The orbit as written (radius 2.2 m about his seat) passes inside the monastery block on 32 of its 96 frames (31 to 62)
and through the left railing's top rail on frames 17 and 81: the seat is nearer the wall than 2.2 m, and the orbit's
height equals the rail's. Measured camera 6548 and approximate camera 6549 stand just behind the wall line as drawn.
So the first live build of this plan will come out `incomplete` by the rule above until the orbit and those two
cameras are settled. Which is right, the wall line or the camera positions, is not decided here. The fixture is a test
plan and not the set the video uses: review (10 Dec 2026) also found a 6 cm slot under its monastery block, railing
parts over the base's edge, the left rack standing through the railing, and two far buildings off the ground.

## A shot guide (method `shot-guide`)

One shot's camera move and blocking, rendered from a built set as a guide clip. $0. Blender on the Studio, headless,
Eevee, 24 frames a second. Nothing is generated. The worker downloads only what AVT signs for it at the claim: each
take card's take and matte, which are assets of the project, and the song for the review copy.

**A guide is a guide.** Fendi, 10 Dec 2026: "we were supposed to build thr 3D scene out with the movements and then
generate it inside higgsfield seedance to get precise movements, character and scene continuity. It looks like you
are building a full virtual reality cgi set and placing me in that world when that was never the workflow". So the
Blender scene is the layout: where things are, where the people are, how the camera moves. The final picture is
generated from the guide later, in Seedance, by a paid step that is not part of this job. Nothing here is made to
look real, and a guide is judged on geometry, position and motion. The job adds no material, sky, texture or look
option of its own, and reads none of a plan's texture files: every `pbr` material is drawn as its flat colour.

For a performance shot the guide does two jobs (his rule of 10 Dec 2026, `docs/rules/MASK_HIM_IN.md`). The plate
guide, the same camera move with no take card, goes to Seedance, which makes the place and its people without him.
The guide with his take card gives the mask-in job the camera that lays his real take over that plate. The guide
clip is not sent through a video edit, and he is not redrawn. So his take in the guide is his own pixels, his own
mouth, frame for frame: see "A take card" below. The plate guide can leave out the set's own copy of what his take
brings (his cushion), so the plate is not generated with a second one under him: `set.leave_out`, below.

**Store a guide** (`shot_guide_save`). The spec is checked in three places with the same rules: before it is stored,
when the worker claims the job (from the stored row), and again on the worker (`shotGuide.mjs`, copied word for word
to `supabase/functions/_shared/shotGuide.ts`; `guide_geometry.py check_guide` holds the same limits inside Blender).
A spec that does not pass comes back as plain sentences that name each field. An unknown field is refused, wherever
it is. Every save raises `spec_revision` by one.

**The screen** is the "Shot guides" card on the project's Setup page, under "Built set"
(`src/components/setup/ShotGuideCard.tsx`). It lists the project's guides, checks a pasted spec with this same
validator as it is typed, says before a save when a take card's take or matte is not a video of the project,
stores through `save_shot_guide`, queues through `queue_shot_guide`, plays the review clip (the song copy when the
render filed one, else the silent clip) and lists what the report warns about. It adds no rule to a move. It has
not been used signed in on the live app (see "Not yet").

**Render it** (`queue_shot_guide`). The job row names the guide, its spec revision, the shot, the set and the plan
revision, and nothing that is trusted.

1. `queue_shot_guide` (SQL) refuses when the set's plan has been saved again since the guide was written: a camera
   keyed through one plan is not rendered through another.
2. At the claim `edit-render-worker-api` reads the spec from the guide's own row and the plan from the set's own row,
   each as the job's own user's in the job's own project, checks both again, checks the plan revision again, and
   hands them over with one signed upload link per file, a signed read link for each take card's take and for its
   matte (both checked first to be video assets of the job's own user and project; "A take card" below) and, when
   the shot has a song time and the project a song, the song for the review copy.
3. For each take card the worker downloads the take and its matte (`takeSync.mjs fetchInput`, the way a
   take-song-sync job gets its take), counts the frames of both, stops when the two counts differ, and decodes only
   the frames the card shows into the job's own folder ("A take card" below). It reads the 32-byte header of every
   decoded frame (a PNG, RGBA, 8 or 16 bits, at most 3,840 a side, all one size) and stops there when one is
   missing. Then it runs one command (`allowlist.mjs shotGuideCommand`): Blender with
   `--factory-startup` on `shot_guide.py`, with `--plan`, `--guide`, `--out`, `--cards` (only when the guide has a
   card) and a fixed 16 samples. The job cannot name a size, an engine or a device. The engine is Eevee and no
   device is set (Cycles on Metal hangs on the Studio).
4. `shot_guide.py` builds the set through `set_build.build_set` (the builder a set build uses), puts the people in,
   and renders every frame: the picture; the same frame with the sky left out and the people hidden, counted for
   void exactly as a set build counts it; and, when there is a card, the cards alone, laid over the picture.
5. The worker makes the silent clip from the frames (the same `silentReviewArgv` every review file uses, 24 fps),
   uploads the clip, `report.json` and three stills (first, middle and last frame), then makes the song review copy
   the way a crane job does (`songCopy.mjs`; "The song review copy" above).
6. `edit-render-worker-api` checks the report against the stored spec (`_shared/shotGuideJob.ts acceptShotGuide`):
   it works the camera's path and each card's angle out again from the spec and holds the report to them ("The
   report" below). It reads each uploaded file's size back from Storage, files the clip, the song copy and the stills as project assets
   on the guide's shot (reference, not selected, not judged, with a note that a guide is not the final picture), and
   writes `clip_path`, the report and `complete` on the guide's row. Read it with `shot_guide_get`.

**The set is rebuilt from its plan, not opened from `set.blend`.** A set build stores a scene file, and a guide could
open it. It does not: the plan is data the worker has just checked, and a `.blend` is a program-shaped file from
Storage that Blender would have to parse (a scene file can carry scripts and drivers; running them on load is off
by default, and that is one switch). The rebuild is also cheap, because a guide reads no texture: 0.6 s for the Meditate
palace's 1,667 objects, of a 145 s job for 131 frames (measured 10 Dec 2026). Opening the stored file was not measured: there
is no palace `set.blend` on the machine that wrote this (a local build of that plan stops for its texture files).
If a later change opens a `.blend`, it should first hold that the path is the set row's own `blend_path` in the job's
own user's folder, that the file's size and sha256 are the ones the set build's report recorded, and that auto-run
stays off; none of that exists yet. The cost of rebuilding: a guide does not show a set's textures (it is not meant
to), and a set whose plan was saved after it was built is rendered as the plan says now, which is why the guide
names a plan revision.

### The spec, format version 1

JSON, in the set's metres, Z up. A heading is degrees about Z: 0 looks toward -Y and a positive heading turns toward
+X, as a built set's views do. Frames count from 1.

| Field | What it is |
|---|---|
| `version` | 1 |
| `name`, `note` | optional words: 80 and 400 characters |
| `set` | `{id, plan_revision, leave_out}`: the built set, the plan revision this move was written for, and (optional) the names of top-level objects of the plan this guide's own render leaves out |
| `shot_id` | the shot the guide is for |
| `frames` | 1 to 480 (20 seconds at 24 fps). The cap is one job's render time, about 17 minutes with a card |
| `size` | `720x1280` (when left out) or `1080x1920`. No other size |
| `camera` | `{keys, interpolation, shake}` |
| `people` | at most 12, each a `stand_in` or a `take_card` |
| `props` | optional: at most 12 plain solids, each standing still or moving along its own keys (below) |

**Leaving objects of the set out (`set.leave_out`, built 12 Dec 2026; not run live, not judged by him).** Optional:
a list of at most 20 names, each once. A name is the `name` of a **top-level** object of the set's plan, written
exactly as the plan writes it (capitals count). It is held to the rule a plan holds its own objects' names to: 1 to
40 letters, digits, dots, dashes or underscores, starting with a letter or a digit. Anything else (a space, a line
break, a bracket) is refused at the save, since no plan object could have that name. A `group` or a `repeat` goes
with everything it makes. An object inside a group is not a top-level object: name its group. A guide that names
an inner object is stopped, and the words say which top-level object to name ("cushion_body" is inside "cushion":
name that).

```json
"set": { "id": "<set id>", "plan_revision": 16, "leave_out": ["cushion"] }
```

What it is for: a plate guide for a shot where the performer is masked in leaves out the set's own copy of what his
take brings (his cushion). OBSERVED, 12 Dec 2026, Meditate C3, B1 and C6: the plate guide drew the plan's cushion,
Seedance drew a cushion from it, and it showed under and beside the real one his take carries.

- **Off unless a guide asks.** No rule is baked: a guide with no list, or an empty one, is checked, rendered and
  reported exactly as before.
- **It changes only this guide's render.** The plan is not changed. No other guide, no set build and no mask-in
  reads the list. The set's light record is untouched.
- **The worker draws the set without those objects everywhere in that render:** the picture, the void count on the
  set alone, and the test for a camera inside an object. `shot_guide.py` takes the named objects out of the plan
  before anything is built (`guide_geometry.plan_without`), so nothing of them is in the scene.
- **A name the plan does not have stops the job and is listed.** It is never passed over. The names are held to the
  plan three times: when the job is claimed (`edit-render-worker-api`, where the plan is read), by the worker
  before a take is fetched (`shotGuideJob.mjs`), and by the script in Blender. A list that names every object is
  refused too: there would be no set to draw.
- **Not checked at the save.** `shot_guide_save` and the Setup card check the list's shape only: they read the
  set's id, name and revision, not its plan. A wrong name is first heard when the render is claimed. The save's
  answer says so (`leaves_out.checked`).
- **Taking an object out can show what was behind it.** If the camera then sees past the set, those frames are
  counted as void and warned about, as for any guide.
- **A worker older than this field is not handed a guide whose spec carries it,** an empty list included, or a
  mask-in through such a guide: its check would refuse the field. The job stops with "Update the worker on the
  Studio (pull and restart)". The worker says `shot_guide_leave_out` in `can`.

**The camera.** `keys` is 1 to 120 keys in frame order, each `{frame, at [x, y, z], focal}` with either
`look_at [x, y, z]` or `heading` and `tilt` (degrees; a positive tilt looks down). `focal` is millimetres on a 36 mm
frame height, 4 to 2,000, the built set's own convention. Every key of one move aims the same way (all look at a
point, or all give a heading). `interpolation` is `linear` or `smooth` (a curve with no corner at a key; at a key the
camera is exactly on the key either way). Before the first key and after the last the camera holds. `shake` is
`{amplitude, seed}`: a handheld turn of up to `amplitude` degrees (5 at most) in pan and tilt and half that in roll,
three slow waves, the same for the same seed. The camera turns; it does not move.

The camera is free. It may go round a person, over a railing, through a doorway, under the floor. No framing rule,
no distance, no cap on a move: nothing but each number being a number in a range no real set reaches (200 km). A
frame where the camera stands inside an object or a stand-in, or under the ground, is listed in the report and the
job finishes.

**A stand-in** (`kind: "stand_in"`): a plain neutral figure built in code from closed solids (a head with a nose,
a neck, a torso, arms, legs or folded legs, feet), real geometry that reads from every side. `pose` is `standing` or
`seated_cross_legged`; `height` is the person's standing height, 0.3 to 3 m (1.7 when left out); `colour` is a flat
`[r, g, b]`; `heading` is the way it faces. `at [x, y, z]` is where its feet stand, or where it sits (a seated
figure's crown is 0.52 of its standing height above that point). A seated figure's `at` is under its hips and not under
the middle of its lap: measured on a 1.75 m figure, the folded legs reach 0.425 m in front of `at`, 0.105 m behind it
and 0.42 m to each side. To centre the whole figure on a cushion, put `at` 0.16 m (0.09 of the height) behind the
cushion's centre. Or `path`, 2 to 120 `{frame, at, heading}` keys it
slides along in straight lines. **Its limbs do not animate.** It is a figure to place, for other people and for a
shot he is not performing in. It is not him.

**A prop** (`props[]`, built 23 Dec 2026; not run live, not judged by him): a plain solid in a flat colour, for a
thing the shot's action moves. It is layout only: no material, texture or look. What it is for: CMEW CO-03, the
leather book that slides off the top of the stack he carries and falls to the pavement, which three Gemini rolls
drew as a second book out of nowhere; Fendi's rule of 23 Dec 2026 rebuilds such a shot in Blender
(`docs/rules/TIMED_PROMPT_SPEC.md`).

| Field | What it is |
|---|---|
| `name` | 1 to 40 letters, digits, dots, dashes or underscores, starting with a letter or a digit; each once (capitals do not count) |
| `kind` | `box` or `cylinder` |
| `size` | a box: `[x, y, z]` in metres, each 0.01 to 20 |
| `radius`, `height` | a cylinder: 0.005 to 10 m, and 0.01 to 20 m |
| `colour` | optional `[r, g, b]`, 0 to 1 (a neutral grey when left out) |
| `at`, `rotate` | a prop that stands still: where the centre of its bottom face is, `[x, y, z]`, and optionally its turn in degrees about X, Y and Z (Blender's XYZ order) |
| `path` | a prop that moves, in place of `at` and `rotate`: 2 to 240 keys `{frame, at, rotate}` in frame order (`rotate` is `[0, 0, 0]` when a key leaves it out) |
| `interpolation` | a path only: `linear` (when left out) or `smooth`, the camera's curve with no corner at a key |
| `note` | optional words, 400 characters |

`at` is the centre of the prop's bottom face, as a box of the set's plan stands (`set_geometry.box_mesh`), and the
prop turns about that point. Before the first key and after the last it holds. `shot_guide.py` keys it in Blender at
each path key (`location` and `rotation_euler`), linear or a bezier with free handles a third of the way to the
next key along the curve's slope, which is the same curve `guide_geometry.prop_track` draws; the report gives
where the scene held it on every frame. A prop is not part of the set: it is out of the void count, held out of the
card pass so it still hides a card it stands in front of, and a camera inside it is listed like a camera inside an
object.

```json
"props": [
  { "name": "book", "kind": "box", "size": [0.16, 0.24, 0.04], "colour": [0.35, 0.18, 0.08], "interpolation": "smooth",
    "path": [{ "frame": 60, "at": [0.2, 0.3, 1.25] }, { "frame": 66, "at": [0.35, 0.3, 1.2], "rotate": [0, 25, 0] },
             { "frame": 80, "at": [0.6, 0.1, 0], "rotate": [0, 0, 40] }] },
  { "name": "stack", "kind": "box", "size": [0.17, 0.25, 0.16], "at": [0.2, 0.3, 1.09] }
]
```

- **It is a solid, not a simulation.** It goes where its keys say: no gravity, no collision, no bounce. A fall is
  keyed by hand. A stand-in still does not move its arms, so a stack "in his hands" is a box placed where his hands
  would be.
- **A worker older than this field is not handed a guide whose spec carries it,** an empty list included, or a
  mask-in through such a guide (a mask-in draws no prop). The job stops with "Update the worker on the Studio (pull
  and restart)". The worker says `shot_guide_props` in `can`.

**A take card** (`kind: "take_card"`): the performer's real take on an upright flat card: the take's own pixels,
with its matte as the alpha.

**The take reaches a guide as two video assets of the project. That is the rule for his take, and there is no other
way in.** His media is a project asset, and a step does not read it straight off a drive
(`docs/_shared/HARD_RULES.md`, "Build through AVT, not around it"). A card names no folder, file, drive or link; a
spec that carries `frames_dir` or `start` (the fields of the first draft of this format) is refused as an unknown
field.

| Field | What it is |
|---|---|
| `take_asset_id` | the take: the id of a video asset of this project (`reference_video`, `edited_clip` or `generated_clip`), put there with `avt_upload_asset`, `avt_file_asset` or the app's upload |
| `matte_asset_id` | the take's matte: a second video asset of this project, a grey picture, white where he is. The convention `matte-video-proxy` and `queue_take_matte` write and `composite_over_plate.py` reads. It is made from this very take file, so it has the take's count of frames; it may be smaller than the take and stored at another frame rate |
| `start_frame` | the take frame that guide frame 1 shows, counted from 1 (1 to 99,999) |
| `count` | how many take frames the card runs through (1 to 99,999). Each guide frame shows the next take frame; the last is held when the guide is longer than `count` |
| `at [x, y, z]`, `anchor` | where the picture's `anchor` stands (`[0.5, 1]` when left out: the middle of its bottom edge) |
| `height`, `heading` | the card's own height in metres (the whole frame's, not his), and the way it faces |
| `face_width` | optional: the face's share of the card's width, when you have measured it |

One take frame a guide frame at 24 fps, so the mouth in the guide is the take's mouth frame for frame; the report
gives the take frame shown on every guide frame.

How the take gets from AVT to the card:

1. **Before a guide is stored** `shot_guide_save` reads the two assets in the guide's project and refuses one that
   is not there or is not a video, by name.
2. **At the claim** `edit-render-worker-api` reads the two rows from `project_assets` as the job's own user's in the
   job's own project (`id in (...)`, `user_id`, `project_id`), and stops the job, with a sentence that names the
   card and the asset, when one is not found, is not one of the three video types, has its file outside that user's
   and project's own folder, or sits in a bucket a worker is not handed (`_shared/shotGuideJob.ts guideTakeInputs`,
   which locates a file with `syncInputOf`, the function a take-song-sync job's take goes through). Then it signs a
   read link for each file (`createSignedUrl`, two hours) and hands the worker, per card:
   `{ card, take: { role, assetId, bucket, path, sha256, bytes, name, signedUrl }, matte: { ... } }`. The links
   are in the claim's answer and nowhere else: no row, log line, report or stored record holds one, and a test
   reads every table after a claim and after a `complete` for one.
3. **The worker** holds each entry to the spec (the card's name, the two asset ids, a link on the project's own
   Storage host), then downloads both files with `fetchInput`: into the worker's input cache
   (`AVT_INPUT_CACHE`, or `AVT_SCRATCH_DIR/avt-input-cache`), named by the file's sha256 (by the asset's id when
   the row has none), checked against the asset row's sha256 and size when the row has them, a cut-off download
   carried on from the byte it reached. A
   take is hundreds of megabytes; the cache is what keeps a second guide of the same take from downloading it
   again. With no cache folder set, the two files go into the job's own folder.
4. **It counts the frames** of each with one fixed command (`allowlist.mjs takeProbeCommand`), which decodes
   nothing:
   `ffprobe -v error -select_streams v:0 -count_packets -show_entries stream=codec_type,width,height,avg_frame_rate,nb_read_packets:stream_side_data=rotation -of json <file>`.
   A file that is not one picture stream stops the job. **A take and a matte with different counts stop the job
   with the two numbers** ("the take has 400 frames and its matte has 398"): a matte of another cut would put the
   wrong outline on him. So does a guide that shows a take frame past the take's end, and a take wider or taller
   than 3,840 pixels. **The take's own frame rate is read and never held to.** A card shows one take frame on each
   guide frame, so a take that is not 24 frames a second plays at another speed (a 30 fps take at 0.80 of its
   own). The job renders it, the rate goes to AVT with `complete`, and the guide's report says so in a plain line
   ("him: the take is 30 frames a second and a guide is 24. ..."). It is a warning: nothing is refused and nothing
   is retimed. A rate within 0.05 of 24 (23.976 is) says nothing; a rate the file does not give is kept as unknown.
5. **It decodes only the frames the card shows**, at the take's own size, into `takes/NN/` in the job's own folder,
   with one fixed command (`allowlist.mjs takeDecodeCommand`):

   ```
   ffmpeg -hide_banner -nostdin -v error -y -i <take> -i <matte> -filter_complex
     "sws_flags=accurate_rnd+full_chroma_int+bicubic;
      [0:v:0]select='between(n,A,B)',settb=1/1000,setpts=N*40,format=rgba[take];
      [1:v:0]select='between(n,A,B)',settb=1/1000,setpts=N*40,scale=W:H:in_range=auto:out_range=full,format=gray[matte];
      [take][matte]alphamerge=shortest=1[card]"
     -map "[card]" -an -sn -dn -fps_mode passthrough -frames:v K -start_number S -pix_fmt rgba <job>/takes/NN/f_%04d.png
   ```

   A is `start_frame` - 1 and B the last frame shown - 1 (ffmpeg counts from 0), K the count of frames shown (never
   more than the guide has), S is `start_frame`, so `f_0040.png` is take frame 40. W and H are the take's own size
   as the probe read it (a file that asks a player for a quarter turn has its sides swapped). The take is not
   resized: its pixels are converted once, with the flags a recut uses (`docs/recipes/RECUT_FROM_RAW_RENDERS.md`).
   The matte is brought to the take's size and becomes the alpha. The two are paired by frame index and never by
   the clock: each stream is given its own frame number as its time before the two are joined, so a matte stored
   at another frame rate cannot slide against its take. Every argument is built by the worker; the two inputs are
   files it fetched from AVT, and a job row supplies nothing.

   **The count in step 4 is a count of packets, and a file cut with an edit list counts frames it never plays.**
   Left to itself the join would repeat the take's last picture under a matte that goes on. So the join ends with
   the shorter of the two (`shortest=1`), the worker counts the pictures that were written, and fewer than the
   card shows stops the job with the numbers ("him: the card shows take frames 7 to 12 (6 frames) and only 3 of
   them decoded, to take frame 9. The take's file counts 12 frames and its matte 12, but fewer play ..."). The
   cure is the take exported again as a plain file, and its matte made from that file.
6. The job's folder is removed when the job ends, the decoded frames with it. `complete` tells AVT what the two
   files were (asset ids, sha256, the count of frames, the sizes); AVT refuses a `complete` without it and keeps
   the ids, the hashes and the count on the guide's report.

`frames_dir` was not kept. A crane job still reads his card from a folder (`fg_dir`); a guide does not, and
nothing in a guide reads a folder a spec names.

How the card is drawn:

- **Unlit by the set.** The card is emission: the take's own colour, with no shading, no shadow on it, no relight
  and no grade. It is rendered in a pass of its own under the Standard view (the set's look does not develop it)
  with the set and the stand-ins held out, so they still cover it where they stand in front, and laid over the
  picture. No depth of field and no motion blur are on in a guide's scene, and the report's `scene` says so from the
  scene itself. The card casts no shadow and takes no light, so it does not sit in the set. A guide is not a
  composite.
- **Sampled once.** The take frame is decoded at the take's own size and resampled once, by the render, with
  linear interpolation, to the guide's frame. Nothing is scaled before that. A take frame smaller than its size in the
  guide is enlarged by that one step; nothing sharpens it.
- **Measured (`shot_guide_test.py`, a synthetic take, 720x1280):** flat areas of the take reach the guide's frame
  within 1 level of 255 on every frame; the take frame shown is the spec's on every frame; with the set's sun
  turned and its look changed the card's pixels change by 0 levels while the floor changes by 30; nothing of the
  take's clear area shows.

**The card's limit: one flat view, never 3D.** There is nothing of his sides or back on it. Square-on it reads as
him standing there; as the camera goes round it thins, at 90 degrees it is a line, and from behind it is mirrored.
The report gives the angle between the card's facing and the camera on every frame and lists the frames past 20
degrees, and the frames from behind. That is a warning. It changes nothing: the camera goes where the keys say. For
a performance shot that will be redrawn from the guide, keep the camera near the card's front, or turn the card to
face where the camera will be.

**His face in pixels.** A mouth check on a redraw is only valid when his face is about 96 pixels wide or more. The
report gives the width of his face in the guide's frame on every frame, and lists the frames under 96. It is an
estimate, and the report's `from` says which: either the spec's own `face_width` (the face's share of the card's
width, when you have measured it), or the head's outline in that take frame's matte times 0.8. The outline is read
from the top down to where it narrows to 0.85 of its widest row (the neck); with no neck in its top half (a hood, a
beard on a collar) the head is taken as the top 0.15 of the outline, and a hand raised above the head is read as the
head. It is not a face detector. The two ends of the face are put through the frame's own camera, so the number
falls as the card turns away. A flag is a warning; it changes nothing. `1080x1920` gives a face one and a half
times as wide as `720x1280` for the same move.

### The report

`report.json` is stored on the guide's row with the outputs added. What AVT keeps is rebuilt from values it
checked; none of the worker's sentences is kept, and the frames that warn are worked out from the numbers.

- `camera`: `at`, `aim` (a unit vector) and `focal` on every frame, as the scene held them; `keys[]` with each key's
  distance from the spec (`at_error` in metres, `aim_error` in degrees, `focal_error` in mm).
- `props[]` (only when the guide has props): each prop's place and turn on frame 1, and for a moving one its
  interpolation, its count of keys and its `track`, `[x, y, z, rx, ry, rz]` on every frame as the scene held it.
- `people[]`: each person's place; a moving stand-in's `track` on every frame; a stand-in's `box`. For a card:
  `take.frames` (the take frame on every guide frame), `take.held_frames` and `take.source` (the two assets by id
  and sha256, the take's count of frames; no link and no path); `card` (its size and corners, and `lit: false`);
  `angle.degrees` on every frame with `warn_frames` and `behind_frames`; `face.px` on every frame with
  `under_frames`, `under_count`, `least`, `from`.
- `void`: per frame, the pixels where the camera saw no object and no sky, counted on the set alone with the people
  hidden, by the set build's own count (`coverage_pass`); a person never covers a hole in the set.
- `inside_frames` (the object or `person <name>` the camera is in) and `under_ground_frames`.
- `scene` (`motion_blur`, `depth_of_field`, `fps`), `set` (what was drawn, and which textures were left out),
  `timings`.
- `set.left_out`, **only when the guide left objects out**: `names` (the guide's own list), `objects` (how many
  drawn objects that removed: the scene's count of the set falls by exactly this) and `words`, one sentence, for
  example "Left out of this render, as the guide asks: cushion. That is 2 drawn objects fewer than the plan lays
  out. The plan is not changed." AVT keeps the names from the stored spec and builds the sentence itself; the
  count is the worker's. A report that does not name what the guide names, or names objects the guide does not,
  is refused as not a render of this guide. It is not a warning, and it is said apart from the warnings: in the
  job's log, in `shot_guide_get` (`render.set.left_out`) and under the warnings on the Setup card. A guide that
  leaves nothing out has no `left_out`: its report is the report it always was. `set.planned` still counts the
  whole plan. Three fields share the words and are three things: `report.set.left_out` is the set's objects a guide
  left out of its render; `report.set.textures_left_out` is the plan's materials whose texture files a guide does
  not read; and a mask-in's card record has its own `left_out`, the guide's other people, which a mask-in does not
  draw.

AVT refuses a report that is not of the stored spec: another frame count or size; the camera more than 2 mm, 0.02 mm
of lens or 0.1 degree of aim (plus 1.42 times the shake's amplitude) from where the spec's keys and interpolation
put it, **on every frame and not only at the keys** (`guideCameraTrack` works the path out again from the spec; it
agrees with `guide_geometry.camera_track` to 9 decimals in a parity test); a person missing, added, out of order or
somewhere else on frame 1; a moving stand-in off a path key; a take frame that is not the spec's on any guide frame;
a card of another height; no record that the worker decoded the two assets the guide names, or a take with fewer
frames than the guide shows.

Two numbers are AVT's own and not the worker's. **The card's angle** is worked out by AVT on every frame from the
rendered camera and the spec's own card (`cardAngle`); that is the angle kept, and the frames that warn come from it.
Where the worker's angle is more than 0.5 degrees from AVT's, the report keeps how many frames and by how much
(`differs_count`, `differs_most`) and the guide's words say so. It does not refuse: an angle is a warning, and a
warning never loses a render. **His face in pixels** cannot be worked out again without the matte, so the worker's
number is kept as an estimate. Any finite width from 0 up is accepted, however large: a camera 0.1 mm in front of a
card gives a face over a million pixels wide, the camera is allowed to pass through him, and a number that only
warns does not refuse a report.

### Measured (10 Dec 2026, Blender 5.3 on the Studio)

`shot_guide_test.py`, a small set at 720x1280, 4 frames, read from its own output:

| What | Number |
|---|---|
| Camera at each key: place, aim, lens against the spec | 0 m, 0.000004 degrees, 0 mm |
| Camera on every frame against the maths (`camera_track`) | 0.0000033 m, 0.0 degrees, 0.000033 mm |
| A marker post's edge in the picture against where the spec's camera puts it | within 1 pixel column, both key frames |
| A standing stand-in asked for at 1.8 m: feet, crown | Z 0.0, Z 1.8; its crown in the picture within 0 pixel rows |
| A seated stand-in of 1.7 m sitting at Z 0.25: its crown | Z 1.134 (0.25 + 0.52 x 1.7) |
| A card's four corners against the spec | 0 m; the head's top in the picture within 0 pixel rows |
| The take's flat colours in the guide's frame | within 1 level of 255, on the take frame the spec gives |
| The card under another sun and look | 0 levels changed (the floor: 30) |
| The face's width against a count of the head's pixels in the picture | within 0.3% |
| The same spec rendered twice, on this fixture at the test's 1 sample | the reports equal but for `timings`; 0 levels of 255 apart (the test's bar is 1 level). Not so at the job's 16 samples: see below |
| Void with a person covering 367,518 pixels of the frame | the same count as without the person |

**A guide's pictures do not repeat to the last level at the job's own settings.** The job renders at a fixed 16
samples. The same guide rendered twice on the Meditate palace plan at 16 samples (12 frames at 720x1280, a dev
harness, 10 Dec 2026):

| | The two reports | Pixels of a frame that differ | Largest difference | Most pixels of one frame 2 levels or more apart |
|---|---|---|---|---|
| A seated stand-in | equal but for `timings` | 2.22% to 5.33% | 3 of 255 | 21 of 921,600 |
| A take card | equal but for `timings` | 1.85% to 5.26% | 4 of 255 | 16 of 921,600 |

The independent review of this change measured 2.7 to 4.8% of pixels 1 level apart, and a few 2 or 3 apart, on the
same plan. So what repeats exactly is the report: the camera, the people, the take frame on every guide frame, the
void counts. The pictures repeat to within a few levels of 255 and not bit for bit, so a clip's sha256 is not to
be expected to match from one render of a guide to the next (the two clips were not hashed). Nothing in a report
says otherwise: it holds no hash of a frame and no word about repeating.

Time, the Meditate palace plan (534 objects written, 1,667 built), 131 frames at 720x1280, through a dev harness
(not an AVT job): a seated stand-in 145 s (1.09 s a frame); a take card 275 s (2.09 s a frame; the
card adds a third render to each frame). The set is built in 0.4 to 0.6 s of that. At that pace the cap of 480
frames is about 17 minutes with a card.

#### What a take card costs

A take is decoded at its own size and every frame the card shows becomes one RGBA PNG in the job's folder. His
takes are 2160 by 3840. `TAKE_SIDE_MAX` is 3,840 a side (it was 8,192): a larger take is refused before a frame of
it is decoded.

Measured on a synthetic 2160x3840 take with grain (48 frames, H.264) and a 1080x1920 matte, through the worker's
own decode command and a dev harness on the palace plan at 1080x1920 (10 Dec 2026, not an AVT job):

| What | Number |
|---|---|
| The decode, a frame | 0.42 s and 15.1 MB |
| One card for a whole 480-frame guide | about 3.3 minutes of decode and 7.2 GB of scratch, removed with the job |
| The render at 1080x1920 with one such card | 2.97 s a frame: about 23.8 minutes for 480 frames |
| The render at 1080x1920 with twelve such cards | 5.42 s a frame: about 43 minutes for 480 frames |

**The worst case the limits allow** is twelve cards of 2160x3840 for 480 frames at 1080x1920: about 40 minutes of
decode, 87 GB of scratch and 43 minutes of render. That is about 83 minutes before the twelve downloads and the
encode, which were not measured. The render is inside its 90-minute stop; the whole job is near enough to two hours
that slow downloads would put it past them. Two stops bound a job: the render is stopped at 90 minutes, and the
links the claim signed last two hours, so a job whose downloads, decode, render and encode together pass two hours
cannot upload. The decode has no stop of its own (the worker's command runner has none; the silent encode is the
same). The case this is built for, one card of his take, is the second and third rows. These are extrapolations
from 48 decoded frames and 6 rendered ones: no 480-frame job with a 2160x3840 take has been run, and the twelve
cards of the measurement all showed the same take.

That move was the brief's: from low and wide in front of the seat, in and about 60 degrees round the performer's
left side to head height. The two reports held it: the camera on its five keys within 0 m and 0.00001 degrees, no
void, no frame inside an object. On the take card it also showed the card's limit at work: the camera passed 20
degrees off the card's front on frame 44 and stayed past it to the end (88 of 131 frames, 60.4 degrees at the last),
and the face stayed under 96 pixels on all 131 frames (35 at the first, 90 at the last, for a 1.2 m card). So a move
of that size round him is a stand-in's move, or a move for a card turned to face its end; for a redraw whose mouth
is to be checked, the camera has to be closer, the lens longer, or the guide 1080x1920.

### Tests, and what they do not cover

`guide_geometry_test.py` (plain `unittest`, no Blender) holds the maths: the keys, the two interpolations, the aim,
the shake, the projection, the figure, the card, the head estimate and the face width. `shotGuide.test.ts` holds the
worker's and the edge's validator to one text and to Python's limits, and every refusal (a folder, a path or a link
where an asset's id belongs among them). `shot_guide_test.py` runs Blender headless on a small set at 1 sample and
reads the report and the pictures (the table above); one of its classes makes a synthetic take video and matte
video, decodes them with the worker's own two commands (ffprobe and ffmpeg real) and renders the decoded frames on
a card. It skips where Blender is not installed and does not run in CI.

The take's way in is held three times over:

- `shotGuideJob.test.ts` (worker), **everything faked** (the download, ffprobe, ffmpeg, Blender, the uploads): the
  claim's take entries against the spec, the probe and decode commands argument for argument, the count mismatch
  with its two numbers, a decode that wrote fewer frames than the card shows (stopped with the numbers), the
  take's frame rate read and carried, a take too short or too large, a file that is not a video, the silent clip, the uploads,
  the song copy's order, and that no link reaches a progress line, an error or the `complete` body.
- `shotGuideJob.real.test.ts`, **ffprobe, ffmpeg and Blender real** on the machine that wrote this (the ffmpeg parts
  run wherever ffmpeg is installed, CI included; the Blender part skips where Blender is not installed, so not in
  CI). A synthetic take (a test pattern, 270 by 480, 24 fps) and a synthetic matte of another size and frame rate
  (136 by 240, 30 fps) are made by ffmpeg, then probed, decoded, rendered on a card over three smooth keys and
  encoded through the job's own path, and the `complete` body is accepted by the edge's `acceptShotGuide`: the
  rendered camera within 0.0005 m of AVT's own path on every frame, the card's angle within 0.01 degrees of AVT's.
  A take cut by copy so that its file holds 12 packets and plays 9 is stopped with the numbers, and no picture is
  written for a frame that never played; a take at 30 frames a second is read as 30 and decoded.
  **Faked there:** the claim, the download (a local file stands in for the signed link) and the uploads.
- `edit-render-worker-api/shotGuide.handler.test.ts` runs the function's own handler (claim, `complete`, `fail`)
  over tables held in memory, with the server and the database client stood in for: a take or a matte that is
  another account's, another project's, outside the project's folder, in a bucket a worker is not handed, or not a
  video stops the job and signs nothing; both files are signed; no link is in any row afterwards.

`_shared/shotGuideJob.test.ts` holds what AVT refuses: a report whose counts disagree with the spec, a camera off
the spec's path between two keys, a guide whose row does not name the job, a set whose plan revision moved, a spec
for another shot or set than its row, a `complete` with no record of the take's two files; and what it does not
refuse: a face of any width, a worker's angle that differs from AVT's (kept, and said), a take at another frame
rate than the guide's (kept, and said in a line of the report). The handler tests hold the
same through the function: a worker that does not say it renders guides, a worker of another account, a project
that is not the job's user's, a report that is not accepted, a stored file of another size, a guide saved again or
handed to another job between a read and a write, and a `complete` sent twice (no second clip, still or song copy).
`shotGuide.mcp.test.ts` holds the three tools. `supabase/tests/shot_guides_test.sql` holds the SQL doors and has
NOT been run (no Postgres where it was written).

**`set.leave_out` (12 Dec 2026).** Every test is on a synthetic plan or the Meditate plan fixture; none is on his
footage.

- `shotGuide.test.ts`: the list's shape and each refusal sentence, in the worker's and the edge's copy; the limit
  of 20 held to Python's; the name rule held to one pattern in the plan's check, the guide's check (two copies
  each) and Python's (a line break, a name that ends in one, an angle bracket, a NUL, a space and 41 characters
  are each refused); `leaveOutFromPlan` (a top-level name passes, an inner name, a wrong capital and a name of no
  object are each listed, an inner name is told its top-level object however deep it sits, every object named is
  refused); the same lists through `guide_geometry.py`.
- `guide_geometry_test.py` and `set_geometry_test.py` (no Blender): `leave_out_of`, `plan_without`, and
  `drawn_objects`, the count of objects a build draws for a node (a paving with a joint material is 2, a flagline
  is 1 and its pennants, a group and a repeat are what they make).
- `shot_guide_test.py` (Blender, 720x1280, 1 sample): a set with a screen and a two-part cushion in front of a
  camera that looks past the floor, rendered as it is, with the guide leaving both out, and from a plan that never
  had them. Leaving them out gives the third render: the pictures differ by at most 1 of 255 levels, the void
  count is the same, and the report is the same but for `left_out` and `planned`. With `--no-render`: a camera
  inside a left-out crate is inside nothing; an empty list is no list; on the Meditate plan five names (the
  cushion, the floor with its bed, a flagline, a repeat and a rack) remove 46 drawn objects and the scene's own
  count falls by 46; an unknown name, two unknown names, every object named, a list that is one word and a name
  twice each stop the job in one sentence with no report.
- `shotGuideJob.test.ts` (worker, everything faked): a wrong name stops the job before a take is fetched or
  Blender starts; Blender is handed the whole plan and the guide with its list; the log line.
- `_shared/shotGuideJob.test.ts` and `shotGuide.handler.test.ts`: the claim's check against the plan and the
  worker's `can`; what is kept of `left_out`; the refusals; a report with no `left_out` for a guide that names
  some (an older worker's render) is refused and nothing is filed.
- **A mask-in ignores the list.** `mask_in_test.py` (Blender): the card pass and the shadow pass give the same
  pixels and the same record through a guide with a list, a name no plan has included. `maskInJob.test.ts`
  (worker and edge) and `maskIn.handler.test.ts`: such a guide is accepted, the claim hands the same things and
  reads no plan for the list, `complete` keeps the same report, and only a worker that says `shot_guide_leave_out`
  is handed it (an empty list too).

Not held by any test: a live job with `set.leave_out`; whether a plate generated from such a guide comes back
without the object (no send has been made from one); the SQL door with the field (it stores the spec's `set` as it
is given and reads only `set.id` and `set.plan_revision`: read in the migration, not run).

Not held by any test: a live AVT job; the edge function against a real database and Storage (the handler tests
answer its queries from tables in memory, by the filters it gives); a real download of a take from Storage; a
real take on the card (every take in a test is synthetic); a 2160x3840 take through a whole job (measured through
a dev harness only, above); a 1080x1920 render inside a test; the song copy on a guide with ffmpeg real; how any
guide looks. Whether a guide is a good source for a Seedance edit is not known: no send has been made from one.

**Mutation check (10 Dec 2026, a dev harness, one changed number, comparison or operator at a time).**
`guide_geometry.py`: 687 changed lines; `guide_geometry_test.py` catches 651 and the validator's parity test 3 more;
33 are left. Of those, 21 change nothing a caller can see (a comparison at an epsilon's own value, a vector that is
normalised afterwards, a fallback no guide reaches); 3 are the figure's look (the top of its nose, the top of each
arm); 9 are in the head estimate, for an outline under about 100 rows tall or two rows of equal width.
`shotGuide.mjs`: 270 changed lines; the four test files catch 260; 10 are left: 4 in a flag `frameKeys` returns and
no caller reads, 3 that change nothing for a guide that passes, the comparison at 0.000001 m of a camera on its
look-at, the 100,000-character cap at exactly 100,000, and a guard for a report row that is not a list. The first
run left 260 and 40; the tests added for them are marked in both test files. The changed lines were not put through
`shot_guide_test.py` (about a minute of Blender each).

**Named changes (10 Dec 2026, after the review).** `edit-render-worker-api/index.ts`, the guide's branches: 24
changes, each made alone, each caught by `shotGuide.handler.test.ts`: `serves()` dropped at the claim and at
`complete`; the worker's capability not required; `ownsProject` dropped at both; `acceptShotGuide`'s answer ignored;
the plan-revision stop removed at both; the stored-size compare removed; the user, job and revision pins removed
one at a time from the guide's two updates and from `failGuide`; the user and project pins removed from the reads
of the guide, the set and the take's assets. `shot_guide.py`: four changes the first check had left (the people
not held out of the card's pass, the set not held out, the card culled from behind, the report copying the camera
it was asked for in place of the one the scene held), each caught by a test added to `shot_guide_test.py`. The
one-change-at-a-time sweep was not run over `shot_guide.py`, `shotGuideJob.mjs`, `_shared/shotGuideJob.ts` or
`index.ts`.

### Not yet

- The screen is one card on Setup ("Shot guides", under "Built set"). The spec is pasted as JSON: there is no
  picker for the shot, the set or a take, and no drawing of the move. The shot screen does not show a guide. The
  card does not show the three stills or the per-frame rows; those are read with `shot_guide_get`. The card has
  been tested against a stand-in for the database only: nobody has saved or rendered a guide from it signed in.
- The Seedance send from a guide. The paid step is not built here, and no generation has been made from a guide.
- `set.leave_out` names top-level objects only: one part of a group cannot be left out by itself. The names are
  not checked at the save (it reads no plan), there is no picker for them on the Setup card (they are typed in the
  spec's JSON), and nothing ties a plate guide's list to the mask-in guide's take: it is the caller who knows what
  his take brings. Not run live.
- A stand-in's limbs do not animate, and it slides along its path without walking.
- A take card is one flat view. The performer as a 3D character is gap G8.
- The card casts no shadow and takes no light from the set.
- Nothing ties a card's take to the shot's own selected take: the guide names any two video assets of the project.
  The matte is not made by this job: it is made first (`queue_take_matte` on the Studio, or `matte-video-proxy`) and filed in the project.
- A take that is not 24 frames a second is not retimed: it plays at another speed and the report says so. A take
  with an edit list is stopped, not read through its edit list: frames are counted as packets, so such a take whose
  matte counts only the frames that play is stopped as a mismatch of the two counts before anything is decoded.
- His face's width in pixels is the worker's own number: AVT cannot work it out again without the matte, so it
  takes any width and only ever warns on it.
- The worker's input cache is keyed by the asset row's sha256: a cached copy is hashed again and used when it
  matches the row, and a download is held to the same hash. The hash is the row's own, so the check is only as
  good as the row. A row with no hash is cached under the asset's id, never trusted from the cache, and fetched
  again on every job (hundreds of megabytes for a take), with nothing to hold the download to.
- Nothing checks free disk before a decode: a 2160x3840 take is about 15 MB a frame in the job's folder (7.2 GB
  for one card of 480 frames), and a full disk fails the decode partway, with ffmpeg's own error.
- The guide's scene is not saved as a `.blend`.
- A guide does not show a set's texture files: a `pbr` material is its flat colour. What the plan asks for besides
  (its procedural materials, its sky, haze and glow) is drawn as a set build draws it; the guide adds none of it.
- Opening the set's stored `set.blend` in place of rebuilding was not measured.
- **Not live until someone makes it so.** The migration `supabase/migrations/20261210220000_shot_guides.sql` is
  NOT applied: the table `shot_guides` and the functions `save_shot_guide` and `queue_shot_guide` do not exist on
  the live database. The edge functions `edit-render-worker-api` and `avt-mcp` are NOT redeployed, so the live ones
  know no guide and no guide tool. The Studio worker has not been pulled and restarted on this code. Until all
  three are done (the migration through Lovable's SQL editor, each function through Lovable's redeploy, then the
  worker), a guide cannot be saved or rendered on the live project: the three guide tools are not on the live
  `avt-mcp`, and once it is redeployed they fail until the migration is applied. Merging does none of the three.
- Not run live: no `shot-guide` job has been queued through AVT (`RISK_REGISTER.md` WORKER-GUIDE-1).

## Mask him in over a plate (method `mask-in`)

His real take, on a shot guide's one flat take card, laid over a plate frame by frame through the guide's camera.
$0. Blender on the Studio for the card, then the worker's Python (numpy, OpenCV) for the composite.

**What it does to his pixels, said once.** No model touches him and nothing of him is generated. His take is
resampled **once** by this job: the card pass sizes and positions his take to follow the camera. The outline step
then changes only a band at his outline: edge pixels take the colour of his own neighbouring pixels, and a light
wrap of the plate goes on the edge band. The report gives the levels and the depth measured (`his_pixels`,
`finish.core_change`). One film grain and one encode follow.

**Why.** Fendi, 10 Dec 2026: "I should be masked into the shot, not redrawn ... We already have my performance
shot. I just need to be masked into the shot." The rule: [`docs/rules/MASK_HIM_IN.md`](../../docs/rules/MASK_HIM_IN.md).
The place and its people are generated from a guide rendered without him; this job lays his take over that clip
with the same camera move.

**What it is, and its limit.** One flat view of his take. It reads only while the camera stays near the card's
front. It is not a 3D figure and is never called one. The report lists the frames seen from more than 20 degrees off
the card's front. Nothing of the set is drawn in front of him: where the plate has something in front of where his
card stands, he is laid over it, unless a render names an occluder ("An object of the plate in front of him" below). Unless a render asks for a relight (`options.relight`, off by default: "Contact
shadow, relight and match to the scene" below), his take is laid as its asset holds it. With a relight on, his own
pixels are multiplied by a light ratio before the card pass and the report says so. The job never grades him to the
plate (the grade step of `docs/videos/meditate/build/01_THE_CHAIN.md` is not in it).

**What goes in.**

| | |
|---|---|
| A guide | A saved shot guide with **exactly one** `take_card` person (`shot_guide_save`). Its camera keys are the camera; its card's take and matte are what is laid. It need not have been rendered. Its other people are not drawn. |
| A plate | A video asset of the guide's project, named by id: `reference_video`, `edited_clip` or `generated_clip`. Never a path, a folder or a link. |
| Options | `frame_map` (only for a plate that is not 24 fps), `take_frame_map` (`"index"`, only for a take that is not 24 fps), `finish` (the outline finish's numbers), `note` (at most 500 characters, counted the same way at the SQL door and the edge). All optional. |

The plate is meant to be the clip generated from the same camera move, from a guide **without** him. Nothing ties
the two guides together: the mask-in's guide carries the same camera keys because whoever saved it copied them.

**Queue it** (`queue_mask_in`, or "Mask him in" on a guide's row on Setup). The job row names the mask-in, and
nothing that is trusted.

1. `queue_mask_in` (SQL) checks the guide is the caller's, has exactly one take card, the plate is a video asset of
   the guide's project, and the options are inside their bounds. It writes a `mask_ins` row bound to the guide's
   `spec_revision` and queues the job. The same guide revision, plate and options already waiting return that job.
2. At the claim `edit-render-worker-api` reads the mask-in's row (it has to name this job back), the guide's own row
   (it has to be at the revision the mask-in was queued for: a guide saved since stops the job, in words), the shot,
   and the three assets, each as the job's own user's in the job's own project. It signs three reads (take, matte,
   plate) and seven uploads. When the take's own asset row says it was made from another asset
   (`metadata_json.derived_from`, or a parent), the claim hands that fact over from the rows it already read; no
   other read is made for it, and nothing is said when the row says nothing. A worker that does not say `mask_in`
   is not handed the job.
3. The worker (`maskInJob.mjs`) downloads the three files, counts the take's and the matte's frames (they have to
   be equal), reads the take's, the matte's and the plate's rate, size and colour tags with ffprobe, and pairs the
   plate to the guide (`maskIn.mjs plateConform`, below). A take or a matte that is not 24 frames a second stops
   the job here, before anything is decoded (below). It decodes the take frames the card shows, and the plate
   frames the pairing reads, at the guide's size.
   Only when the options give `matte_shapes`: `mask_in_shapes.py` (Python, no Blender) lays the hand-given shapes on
   the alpha of those decoded take frames, before any pass reads them (below).
4. `mask_in.py` (Blender, Eevee, clear film) renders the card alone through the guide's keyed camera: his take
   unlit, the matte as alpha, 16-bit RGBA, one frame a guide frame. This is the one resample of his take (below).
5. Only when the finish asks for his shadow: `mask_in_shadow.py` (Blender, EEVEE) renders the shadow factor on one
   flat ground plane at the height of his contact, lit by the set plan's sun; the set is not built (below).
6. `mask_in_comp.py` (no Blender) brings the plate's sky toward a given colour when asked, brings the plate to his
   white and lays his shadow on it when asked, lays the card over the plate, runs the outline finish, writes each pre-grain
   frame to disk, **reads the written frames back and takes the proof on them**, writes the five stills, and then
   one film grain, last.
7. The worker encodes the clip (silent, 24 fps, libx264), makes the song review copy when the project has a song,
   uploads, and sends the report. `edit-render-worker-api` holds the report to the guide's spec and the row's
   options, reads the seven files' sizes back from Storage, writes to the `mask_ins` row first (and stops, filing
   nothing, when the row has been deleted or handed to another job since), then files the clip and the five
   stills on the guide's shot as **reference**, and fills in the row.

A failure's sentence, wherever it is stored or logged, goes through one scrubber first (`maskInJob.mjs
maskInPlain`): a link becomes `[link]`, `token=` loses its value, an absolute path becomes `[path]`.

**The plate is paired by frame number, never by clock** (`plateConform`, one function, run by the worker and worked
out again by the API from the worker's plate facts and the row's own `frame_map`):

| The plate | What happens |
|---|---|
| The guide's size, 24 fps (23.976 counts), at least as long | Plate frame n on guide frame n. Not resized. |
| Another size, the same shape (within 1%) | Resized **once**, by ffmpeg's bicubic scaler in the decode. No model, no upscaler. The report says from what to what. |
| Another shape | Stopped, in words. Nothing is cropped, padded or stretched. |
| Shorter than the guide needs | Stopped, in words, with both counts. A plate is never held, looped or stretched. |
| Longer | Its first frames are used. The report says how many are unused. |
| Not 24 fps, no `frame_map` | Stopped, in words, naming the two choices. |
| Not 24 fps, `frame_map: "index"` | Plate frame n on guide frame n: the plate changes speed, and the report says by how much. No frame dropped, repeated or blended. |
| Not 24 fps, `frame_map: "nearest"` | On each guide frame the plate frame nearest its time. The report counts the plate frames dropped and the guide frames that repeat. |

Each of these is in the report as numbers (`plate.frames`, the plate frame shown on each guide frame;
`plate.resize`, `plate.tail_unused`, `plate.speed`, `plate.dropped_count`, `plate.repeated_count`) and as sentences
(`plate.said`), and the sentences are in the job's log.

**The take is paired by frame number too, and is never retimed in silence.** A card shows one take frame on each
guide frame. A take (or a matte, read separately) whose rate is more than 0.05 from 24 (23.976 counts as 24) stops
the job with a sentence that says what would happen to his mouth and names the two ways on: export the take at 24
and make its matte from that very file, or queue again with `take_frame_map: "index"`, which pairs the take by
frame number as it is and says so as a warning with the speed.

**A file that names no colour matrix** (plate, take or matte) is decoded as BT.709 when it is 720 pixels high or
more, the rule `worker.mjs` already records for the review copy, and with ffmpeg's own reading (BT.601) under
that. The assumption is written into the conform facts (`plate.colour`, `inputs.take.colour`: `tagged`, `assumed`,
`height`), said in the log and carried as a warning line. The API works the assumption out again from the file's
own height.

**The card pass resamples his take once** (`card_resample` in the report). Linear interpolation on the card
image, never "Closest". The render's reconstruction filter is 0.01 px where one take pixel covers one frame pixel
or more, widening in a straight ramp to 1.5 px where it covers 0.75 or less. This is this job's own setting; the
shot guide's look is not changed. What was measured, and no more: at 1:1 on the pixel grid his pixels come through to within 1 of 255 levels. Between
0.75 and 1 the filter is still narrow while his take is being shrunk, so detail finer than the frame's pixels can
shimmer as the card moves, and sharpness can breathe as a move crosses 1:1 (the review of PR #649 measured 1 px
stripes kept at 30% at a scale of 0.84, 41% at 0.88 and 49 to 55% from 0.90 to 0.98; those numbers are the
review's and are not held by a test here). Measured in Blender on stripes of 80 and 180
(`mask_in_test.py`, RMS contrast kept; 1 is all of it):

| His take shown at | Stripes | On the pixel grid | Half a pixel off the grid |
|---|---|---|---|
| 1:1, filter 0.01 | 1 px wide | 99% | 0% |
| 1:1, filter 0.01 | 2 px wide | 99% | 71% |
| 1:1, filter 0.01 | 4 px wide | 99% | 87% |
| half size, filter 1.5 | 2 px wide | 38% | 0% |
| half size, filter 1.5 | 4 px wide | 66% | 65% |

So at 1:1 his take's pixels come through as they are only where the card's pixels fall on the frame's; half a pixel
off, two neighbours are averaged. Blender's "Cubic" was measured too and is not used: it is a smoothing spline and
kept 30% of 1 px stripes and 63% of 2 px stripes on the grid at 1:1, against 99% for Linear. The picture is the
guide's size and no larger, and the report says at what scale his take is shown on the first frame, the last and
the frame where his face is widest (`card_resample.shown_px_per_take_px`, frame pixels per take pixel).

**The proof, and exactly what it is.** After the outline finish each pre-grain frame is written to disk. The job
reads those written frames back and compares them with the card pass's frames (16-bit, rounded to 8) on the **deep
core** of his matte: alpha exactly 1, eroded past the reach of the outline finish. The reach is worked out from the
finish's numbers and the card's scale on that frame (`maskIn.mjs maskInFinishReach`, the same sum in
`mask_in_comp.py`); the erosion is the reach plus 1 px and never less than 3 px, and the report gives the erosion
used on every frame (`proof.erode_px`). With the chain's wrap of 0.15 that is 11 px at a scale of 0.2, 18 at 0.5,
30 at 1, 38 at 1.26 and 54 at 2; with the wrap at 0 it is 3. The most the frames differ is printed, carried to the
job's log (`proof: the written pre-grain frames, read back from disk, differ from the card pass's frames by at
most 0 of 255 levels on the deep core of his matte (alpha 1, eroded A to B px, past the reach of the outline
finish): N pixels checked on K of F frames`) and written as `proof.levels`. The headline sentence says the same
count ("N pixels on K of F frames"), and when K is less than F a separate line says on how many frames the proof
had nothing to check. Any number but 0 stops the job and nothing
is filed. A matte with no pixel that deep on any frame stops the job too, in words. The API works the least
erosion out again from the row's own finish and the reported scale and refuses a proof taken nearer his outline, a
proof that is not 0, one taken on no pixel, or one on another count than the deep cores the report gives.

What the proof does **not** say (`proof.does_not_cover`): it does not cover the card pass itself, which resamples
his take once; it does not cover the band nearer his outline, which the outline finish changes; and the film grain
and the one encode follow it. It is the worker's measurement on the frames it wrote and read back: AVT reads no
pixel.

**What the finish did nearer his outline** is a separate measurement, `finish.core_change`: on the written
pre-grain frames against the card pass's, inside the plain core (alpha exactly 1, eroded 3 px), the most levels
changed, on which frame, how many pixels of how many, and how far inside his outline they reach in px. Any number
but 0 there is a warning line with those four facts. On the synthetic run kept as the fixture it is 20 of 255
levels on 17,907 of 77,942 core pixels on frame 6, reaching 21.2 px inside his outline: that is the light wrap's
band at 0.15. With the wrap at 0 the finish changes no pixel inside the plain core.

**The outline finish** reuses the chain's own math (`scripts/edit/blender/comp_scene.py`; `film_grain.py`
unchanged). The numbers are the chain's approved ones when none is given (`maskIn.mjs MASK_IN_FINISH`), each can be
set per render, 0 switches a step off, and none is a rule:

| Number | When left out | Bounds | What it does |
|---|---|---|---|
| `edge_colour` | 3 | 0 to 12 | Edge pixels take the colour of his own neighbouring pixels, just inside his outline. A length on him, in pixels of his take: multiplied on each frame by his size on screen. The report gives the number used beside the number given. With 0, a take cut to black outside a hard outline shows a dark rim where its matte is soft (the report counts it and warns). |
| `edge_tween` | 6 | 0 to 24 | **Written down and not applied.** The chain's outline blend works across a held picture; a card shows a new take frame on every guide frame. Nothing across time is done to the matte. |
| `wrap` | 0.15 | 0 to 0.15 | A light wrap of the blurred plate on his edge band. 0.15 is the PROBLEM_INDEX limit and the most the job takes. |
| `grain` | 1.7 | 0 to 8 | One film grain over the whole frame, once, last. |
| `grain_size` | 0.9 | 0.3 to 3 | The grain's clump size, in pixels of a frame 3840 high, scaled to this frame. |
| `vignette` | 0 | 0 to 0.6 | Off: the plate is a picture with its own lens. |
| `matte_floor` | 0 | 0 to 0.4 | **Off at 0.** With `matte_ceiling`: firms the soft edge of his whole matte (below). Matte values at or under it become clear. |
| `matte_ceiling` | 1 | 0.5 to 1 | **Off at 1.** Matte values at or over it become solid. |
| `scene_gain_r`, `scene_gain_g`, `scene_gain_b` | 1 | 0.2 to 2 each | **Off at 1.** On the PLATE only: each plate channel multiplied in linear light, before he is laid over it (below). |
| `shadow` | 0 | 0 to 0.9 | **Off at 0.** On the PLATE only: his shadow, cast on one flat ground plane at the height of his contact, the share of the sun's light it takes at its darkest (below). |
| `shadow_soft` | 4 | 0 to 12 | The sun's width in degrees for the shadow: how soft its edge is. Read only when `shadow` is over 0. |
| `shadow_base` | 0 | 0 to 0.25 | **Off at 0.** On his shadow's factor only, and only when `shadow` is over 0: his shadow carried up to his base where his base is not level in his take. The most rows it is carried, as a share of his shown width ("His shadow carried up to his base", below). |
| `sky_r`, `sky_g`, `sky_b` | none (stored as 0) | 0 to 1 each | **Off unless given, all three or none.** On the PLATE only: the colour the plate's sky is brought toward, sRGB (below). It shifts colour; it draws no clouds. |
| `sky_amount` | 1 with a sky colour, 0 without | 0 to 1 | How much of the sky's shift is applied. **0 is off.** Refused when given with no sky colour. |
| `sky_reach` | 26 | 8 to 60 | How far from the plate's own sky colour the shift reaches, as a CIE Lab distance. Read only when a sky colour is given. |

There is no median, hold, freeze, dip-fill, flow-carry or re-key of the matte, and no per-frame colour gate
(`docs/PROBLEM_INDEX.md`, "Never"). The matte is used as it came, unless a render moves `matte_floor` or
`matte_ceiling` or gives `matte_shapes`.

**Hand-given shapes on his matte** (`options.matte_shapes`; built 11 Dec 2026; a test, not judged by him). The
matte numbers above act on his whole outline. A shape acts on one place: a polygon the caller types, in pixels of
his take's own picture (x right, y down), that changes the take's MATTE there and never its colour pixels.

| Field | Range | What |
|---|---|---|
| `op` | `"cut"` or `"add"` | A cut multiplies the matte by (1 - shape): the matte is taken away inside it. An add takes the larger of the matte and the shape: the matte is made solid inside it. |
| `polygon` | 3 to 64 points `[x, y]` | In take pixels. Points may lie outside the picture, by at most one picture's size (the door holds a static -3840 to 7680; the worker, the script and the edge function hold the take's own size). |
| `feather` | 0 to 8 px, 1 when left out | The polygon is filled by the share of each take pixel it covers (4 x 4 samples a pixel, by their centres), then blurred by a Gaussian of sigma feather/2 cut at 2 x feather px. 0 is the polygon's own edge, antialiased. |
| `frames` | `[first, last]` in guide frames from 1 | The whole shot when left out. Past the guide's frames is refused at the door, the claim and the script. |

At most 8 shapes, in the order given: a cut after an add takes the add away again, an add after a cut puts it back.
They are laid on the matte as it came, on the take frames the card shows on each guide frame of their range, by
`mask_in_shapes.py` at unpack, after the take frames are decoded and before the card pass. Only the alpha byte of a
pixel the shape reaches is written back; every colour byte of his take, and the PNG's colour tags (`cICP`, `cHRM`,
`gAMA`), stay as decoded (the script splices in a new image chunk and refuses a frame whose header would change).
So every step after it reads **one matte**: the card pass, the matte numbers, the outline finish, the proof's core,
the stills and the shadow pass (its caster's shape and his contact row). The proof is unchanged and is taken on
the matte the shapes leave. A take frame shown on several guide frames (the take's held last frame, when the take
is shorter than the guide) is one picture: a shape on any of those guide frames is on all of them, and the report
says where else it shows (`held_beyond`).

**The shapes are not tracked.** Each is the same polygon on every frame it names. It suits a thing that does not
move in the take, such as a cushion or a floor line under him; a thing that moves, such as his ear, needs tracking,
which this does not have. A cut can take away part of him as well as part of the room, and an add can bring part of
the room in: look at the stills.

The report (`matte.shapes`) gives, for each shape, its op, points, feather and frames, how many matte pixels were
over alpha 0.5 before and after it on the first, middle and last frame it covers (and which take frame each is),
the most pixels it changed on any frame, on how many frames it changed any, and the seconds the step took.
`matte.used` begins "CHANGED, not as it came". A warning says the shapes, their counts and that they are not
tracked and a test; a shape that changed no pixel on any frame it names gets its own warning (check its points are
in take pixels), not a refusal. `edit-render-worker-api` refuses a report whose shapes are not the ones the job gave
(given and not said, said and not given, another op, point, feather or range, counts of the wrong take frame).
With no shapes nothing runs and the written frames are byte for byte those of `main` at 5ac423a0
(`mask_in_comp_test.py`, `NoShapesIsMainAt5ac423a0`).

Shapes are typed as numbers through `queue_mask_in`. Drawing them on the take in the app is the follow-up; the Setup
panel only says what they are and shows a row's shapes in one line. `options` may be up to 16,000 characters with
shapes (it was 2,000).

**Firming the soft edge of his matte** (`matte_floor`, `matte_ceiling`; built 11 Dec 2026; a test, not judged by
him). When either is off its resting number the card pass's alpha is remapped,
`alpha' = clamp((alpha - floor) / (ceiling - floor), 0, 1)`, on every frame by itself, before the composite, the
edge colour, the wrap and the proof. It is a **broad refine**: it acts on his whole outline (scalp, ear, beard,
collar, shoulders) and on every frame of the render. It is **not a touch-up of one place**, nothing is marked or
painted, and nothing is done across time.

- *What it is for.* A take shown larger than its own size. On Meditate B1 the matte's soft edge is about 7 take
  pixels wide; at 1.82 of the take's size that is about 13 pixels on screen, and the rim of his ear and his earring
  sit inside it and fade. A narrower edge keeps thin parts solid.
- *Which way his outline moves.* The half-way line of his edge sits where the matte as it came was
  `(floor + ceiling) / 2`. Under 0.5 his outline grows a little; over 0.5 it shrinks, which is what a choke does. A
  floor over 0 clears the faintest part of his edge, which is what a choke does to that part. The report says both.
- *What it costs.* A firmed matte shows more of whatever the take holds in its soft edge. Where that is the room
  he was filmed in (a pale wall behind a collar), a fringe appears. On a checking sheet of B1's closest frame, floor
  0.15 with ceiling 0.6 gave a defined ear rim and little fringe; a plain gain of 3 brought a white fringe out along
  his collar. That sheet was an agent's check, not a render of this job.
- *What it does not do.* It does not repair a matte that is wrong in shape, and it cannot treat his ear without
  treating his collar. A touch-up of one place (a region marked on a frame and followed through the shot) is a
  separate tool and is not built.
- *The proof still holds.* Firming only ever keeps a solid pixel solid, so the proof's core holds the whole deep
  core of the matte as it came (`proof.pixels_as_it_came`), and more. A matte that is solid nowhere still stops the
  job: firming does not stand in for a solid matte.
- *What the report says.* `matte.used` starts "FIRMED, not as it came"; `matte.firmed` gives the two numbers, the
  rule, which way his outline moved, and in the head crop of the closest frame how many part-clear pixels became
  solid, became clear, or stayed part-clear; `matte.soft_edge` gives the width of his soft edge at his head in take
  pixels and in frame pixels at the most he is enlarged. A line under "things to know" says the same in words.
  `edit-render-worker-api` refuses a report that says anything else of the matte than the job asked.
- *Bringing it live.* A worker from before these two numbers refuses a job whose options name them, and
  `edit-render-worker-api` refuses a report whose finish has six settings. Neither order of the two deploys keeps
  mask-ins working in between, so the Studio worker is pulled and restarted and the function is redeployed in one
  window with no mask-in queued or running. Anything refused in that window cost $0 and is queued again.
- *Its status.* `docs/PROBLEM_INDEX.md` still says "Never: median, choke or re-key" for a fading part, and a matte fix is "only as a test shown to Fendi". Every result made with
  these numbers on is that test, posted beside the same shot with them off, until he judges it.

**The plate brought to his white** (`scene_gain_r`, `scene_gain_g`, `scene_gain_b`; built 11 Dec 2026; a test, not
judged by him). The chain's first finish step, the scene to his white (`crane_finish.py scene_to_his_white`), moved
onto the plate: here the plate IS the scene. When any of the three is off 1, each plate frame is taken to linear
light (the sRGB curve, as `crane_finish.py` writes it), each channel multiplied by its gain, and taken back, in
floating point from the decode until the frame is written. It is done before his shadow (when one is asked) and
before he is laid over the plate. All three at 1: the plate is the very array that was decoded and the frames are
the frames this job wrote before these numbers existed (tested byte for byte, against `origin/main`'s own
`mask_in_comp.py` on the same synthetic job, with the finish off, at the chain's numbers, and firmed).

**What the plate numbers do to him, said exactly.** They change the plate. They do nothing to his take's pixels
inside the core of his matte: that is the proof, taken as before. (When a relight ran in the same job, the report
says it this way instead: "This step does nothing to his pixels; the relight did, before the card pass.") At his soft edge (matte under 1) the plate as
finished shows through, and the light wrap blends a blurred copy of it into his edge band, so there the picture is
a mix of him and the plate as finished, as it always is. A darker or warmer plate makes that band darker or warmer.

- *Why.* On Meditate B1 the plate is bright (luma p50 about 190, p99 about 233, OBSERVED) and he reads dark beside
  it. The crane finish brings its scene to his white (`scene_gain_rgb` 0.701, 0.724, 0.679, linear); the mask-in had
  no such step.
- *The numbers.* The chain's own numbers (0.701, 0.724, 0.679) were read off the Blender terrace plate, not off a
  generated plate. None is a rule and the step is off unless a render asks. Read the gains off this plate beside his
  take before using them.

**His shadow** (`shadow`, `shadow_soft`; built 11 Dec 2026; a test, not judged by him). The
card casts nothing by itself, so he reads as laid onto the paving. When `shadow` is over 0 the job runs one more
Blender pass, `mask_in_shadow.py`, after the card pass and before the composite. With `shadow` at 0 that pass does not
run and the composite is handed no shadow.

- *The scene.* Three things and nothing else: one sun lamp, one flat ground plane and his caster. **The guide's set
  is not built in this pass and its stand-in people are not drawn.** The sun stands where the **plan's own sun**
  stands (`sky.sun.elevation` and `sky.sun.azimuth`, `set_build.sun_direction`), its angular width `shadow_soft`.
  The world is black. The claim hands the worker the set's id, name and plan revision and its sun, and nothing else
  of the plan (read from `built_sets` as the job's own user's in the job's project, for the set the guide names, at
  the revision the guide was written for; only when a shadow is asked). The worker passes the sun's elevation and
  azimuth to Blender as two numbers held to a set plan's own bounds (`allowlist.mjs MASK_IN_SUN_ELEVATION`,
  `MASK_IN_SUN_AZIMUTH`). A plan with no sun stops the job in words: no direction is made up.
- *The ground.* One flat horizontal plane at **the height of his contact**: the bottom edge of the lowest solid row
  of his matte (alpha 0.5 and up) on his card, the median over up to 24 take frames evenly through the shot, taken
  once for the shot, turned into a height in the world through his card's own place, height and anchor. It is not
  an assumed height of 0: a card's anchor can stand below the floor (on B1 the card's `at` was at z -0.3844 so that
  his feet line was at the floor). The plane is a square centred under his pivot (below), plain white, and only
  receives: it casts nothing, and nothing but his caster casts. Its half-width is his card's height and width cast
  at the sun's elevation, and as much again (`ground.reach`); for that size the elevation is taken as at least 5
  degrees. Under 5 degrees the record and the report say so (`ground.low_sun`), the pass still renders, and the far
  end of a very long shadow can end where the plane ends. Off the plane (the sky above the horizon, past its edge)
  there is no light to take away, so the factor is 1 there. The report gives the height (`ground.z`), how it was
  found (`ground.how`) and the share down his picture of his contact (`ground.contact_share_down`).
  Why not the set (11 Dec 2026, the first run on his footage, below): on the guide's set his shadow followed the
  set's fine geometry, which the plate never matches. It lay on the tops of the paving slabs with lighter grout
  gaps, thin bright lines ran through it where slab risers faced away from the sun, and it started beyond a cushion
  block under his card (his take's own matte already holds his cushion), about 70 pixels from him.
- *The caster.* A copy of his card, the same size, with his take's matte as its shape (alpha 0.5 and up is solid),
  the take frame the card pass shows on each guide frame. It is unseen by the camera. A card is one flat view, so a
  sun from the side would cast it as a sliver: the copy is turned square to the sun's direction across the ground.
  That is **his front outline turned to face the sun: an approximation of his shape from the sun's side, not his
  true side outline.**
  - *Which way it turns.* Of the two headings square to the sun (facing it, and facing away), the one nearer the
    card's own heading is used, so the turn is never more than 90 degrees. The caster is a two-sided silhouette: a
    turn of more than 90 degrees would mirror it and swap his left and right. The report gives the turn in degrees
    (`caster.turn_degrees`, signed). Tested in Blender with a matte whose upper right quarter is cleared, a sun
    behind him and a sun in front of him: the notch lands on the side it is on in his take.
  - *What it turns about.* The upright line through his **pivot**: the horizontal middle of the lowest 5% of his
    matte's height, the median over up to 24 take frames evenly through the shot, taken once for the shot so it does
    not move from frame to frame. His contact point stays where it is: turned about the card's anchor instead, a
    figure standing off the middle of the picture would have its shadow swing away from its base. The report gives
    the pivot as a share across the picture and as a point in the set (`caster.pivot`). Tested with a figure 0.3
    of the picture to the left and a turn of 85 degrees: its shadow starts within 0.05 m of its base.
- *The factor.* On every frame, through the guide's keyed camera, two EEVEE renders at **32 samples with 4 shadow
  rays** in linear light: the ground lit WITH the caster and WITHOUT it. The factor is the first over the second,
  clamped to 0..1, and 1 where the second has no light. It is not blurred. It is written as 16-bit grey
  (`shadow/f_####.png`). Nothing else of the pass reaches the clip. The sample count is fixed in `allowlist.mjs`
  (`MASK_IN_SHADOW_SAMPLES`) and the ray count in `mask_in_shadow.py`; no job sets either.
- *Attached, and whole.* Tested in Blender, seen straight down: an upright figure whose matte ends 0.15 of the card
  above the card's anchor, with the sun behind it. The plane stands at 0.24 m, and the first shadow row touches the
  figure's base row within 2 pixels across its width. With the plane at 0 instead the gap is 25 pixels (checked once
  by hand). On every test run no pixel at factor 1 is enclosed by pixels under 0.5 (no line, no hole), and above
  the horizon of a level camera the factor is 1.
- *Attached, in millimetres, through a guide's camera* (12 Dec 2026, synthetic media, this machine; VERIFIED by
  `mask_in_test.py HisShadowStartsAtHisBaseThroughTheGuidesCamera`). A block with a flat base on a card 1.2 m high,
  the camera 1.2 m and 3 m away looking slightly down at 1080 by 1920, the sun 45 degrees up, straight behind his
  card and 84 degrees off that. Two measures from the middle of his base to where the factor first takes half of its
  full darkening: along the ground in front of him 1.0 mm (sun behind) and 0.0 mm (84 degrees off), and down the
  picture under 1 pixel, at both distances. So the render itself puts his shadow at his base. The same on a take at
  2160 by 3840, with a soft matte edge, a card away from the origin on another heading, another anchor, a 14.67 mm
  lens from 0.6 m, a far plane of 100 km and a ground plane 50 times wider (OBSERVED, run by hand: 0 to 1.0 mm).
- *When his shadow does not start at his base* (the same test). The plane stands at ONE height for the shot: the
  median of the lowest solid row of his matte, anything solid anywhere in the picture counted. On a frame where the
  bottom of his outline stands above that row (he sits higher on that frame than on most, or something solid in his
  matte lies lower than his base), his caster floats that far over the plane. With the sun behind him his shadow then
  starts that far in front of his base at 45 degrees (37.5 mm above gave 37.5 mm, and 74.5 px down the picture). With
  the sun from the side his shadow lies along his card's own line on the plane, so the picture shows a strip of lit
  floor between his base and his shadow as tall as his base stands above the plane: 37.5 mm above gave 51.5 px at
  1435 px a metre, 35.9 mm at his card's scale, and next to nothing along the ground in front of him (4.5 mm). The
  same holds along a base that is not level in his picture, wherever his outline ends above its lowest row
  (OBSERVED by hand on a base curved up 36 mm at its ends: nothing at its middle, and 6 to 12 mm of lit floor
  halfway out, where it stands 9 mm up). On the
  render where this was seen (Meditate C3, about 50 px at about 1347 px a metre and 55 px at 1560, both about
  36 mm) the cause was this last one: his base is not level in his take. Read off that job's matte by the session
  that ran it (2160 by 3840, the same on the frames looked at; not by this test): the bottom of the solid matte by
  eighths of his box is at rows 3176, 3194, 3207, 3218, 3230, 3238, 3243 and 3238, and the plane stands at row 3244
  (`shadow.ground.contact_share_down` 0.8448). The left end of his cushion ends 67 take rows above the plane, about
  45 mm at about 1476 take pixels a metre. The check, on any render: compare the report's
  `shadow.ground.contact_share_down` with the row his base ends on, column by column, in that frame's matte.
  `finish.shadow_base` carries his shadow up to such a base ("His shadow carried up to his base", below).
- *Why 32 and 4.* At 8 samples the soft edge of the factor was stippled, and it would shimmer as the camera moved
  (the noise stays put on screen while the shadow moves). Measured on one synthetic frame at a 4 degree sun
  (OBSERVED, this machine, on the set before the ground plane), against a reference at 256 samples with 4 rays, on
  the soft edge only: pixel noise (each pixel against the median of its 3 by 3 neighbours) 0.035 mean and 0.151 at
  the 99th percentile at 8 samples; 0.013 and 0.068 at 32; 0.0055 and 0.037 at 64; 0.0029 and 0.024 at 32 with 4
  rays, the setting used (difference from the reference, root mean square, 0.059 at 8, 0.011 at 32 with 4 rays). On
  a still camera the factor is the same from frame to frame at every setting (0 apart): EEVEE's sampling does not
  change between frames, so the noise shows only when the camera moves.
- *The composite.* The plate (already brought to his white when asked) is multiplied in linear light by
  `1 - shadow x (1 - factor)`, before he is laid over it. The proof is taken as before and stays 0 with the shadow
  on (tested in `mask_in_comp_test.py`, in `mask_in_test.py` with Blender real, and in the worker's real run). At
  his soft edge and in the wrap band the shadowed plate is mixed with him, as above.
- *The number.* 0.72 was the look on the earlier c16 shot ("shadow at 0.28 of lit", with a sun 4 degrees wide,
  `docs/recipes/HIS_TAKE_IN_A_BUILT_PLATE.md`). It is that shot's number, not a rule, and not the default. That shot
  also had a thin contact line under him; this job does not draw one.
- *What the report says.* `shadow` gives the two numbers, the sun used and where it was read (`sun.from`), the
  ground plane's height and how it was found (`ground`), `set_in_pass: false`, the caster in words with its turn
  and pivot, on every frame how many pixels his shadow covers where it takes more than half the sun's light
  (`in_shadow.px`) and the most of the plate's light it takes (`in_shadow.darkest`), on how many frames it is in the
  picture and its count on the first, middle and last frame, and the pass's seconds. A line under "things to know"
  says the same with the six limits below. `edit-render-worker-api` reads the set's plan again at `complete` and
  refuses a report whose shadow account is not what the job asked: asked and not said, said and not asked, other
  numbers, another sun, no ground height, the set said to be in the pass, a turn of more than 90 degrees, no pivot,
  or a darkest share past the shadow asked.
- *Its cost* (OBSERVED, this machine, 32 samples and 4 rays). The synthetic job (6 frames at 720x1280): 3.9 s for
  the pass. At the real size, 1080x1920, a camera pushing in on a card 1.2 m high, sun at elevation 45 and azimuth
  264, 12 frames: 11.2 s of rendering, 0.93 s a frame for the two renders, 0.4 s to build. For 131 frames that is
  about 122 s, about 2 minutes. With the set built, the pass took 237.7 s for 131 frames on the palace set on B1
  (1.8 s a frame) and 1.28 s a frame on the terrace set here. The worker stops any one Blender step of a mask-in
  after 90 minutes (`maskInJob.mjs MASK_IN_TIMEOUT_MS`), and the job's row is kept alive by the worker's heartbeat
  every 30 seconds.
- *Its limits, said wherever it is offered.* (1) It falls on one flat ground plane at the height of his contact,
  seen through the guide's camera. It does not climb a wall, a step or anything else, and it does not know what the
  plate drew on its floor. The plate followed the guide's camera only approximately, so it can sit slightly off the
  plate's floor. (2) The caster is his front outline turned to face the sun, turned at most 90 degrees so that his
  left stays his left. (3) The plate's own light is whatever the generator drew and can disagree with the set
  plan's sun, so his shadow can point another way than the plate's own shadows: look at it. (4) The guide's set and
  its stand-in people are not in this pass: nothing of them receives his shadow or casts one. So under a roof or
  inside a hall, where the plan's sun would not reach, his shadow is still drawn: leave the shadow off for a shot
  there. (5) Nothing else of the plate casts onto him, and he takes no light from it. (6) It is a draft step: a test
  until the owner judges it.

**The plate's sky brought to a colour** (`sky_r`, `sky_g`, `sky_b`, `sky_amount`, `sky_reach`; built 11 Dec 2026; a
test, not judged by him). One plate of a scene can come back with another sky than the others: on Meditate scene 1
one plate has a deep blue sky (CIE Lab about lightness 50, green-to-red +2, blue-to-yellow -36; OBSERVED by the
agent that runs the build, measured outside this job) and the others a pale haze (about 80, -1, -6). These five
numbers bring one plate's sky toward a colour that is given. **It shifts colour. It does not draw clouds**, and it
does not change the shape of the sky or of anything in it.

- *The numbers.* `sky_r`, `sky_g`, `sky_b` are the colour the sky is brought to, sRGB 0 to 1: all three, or none
  (one or two is refused in words, at the SQL door and in the shared rules the worker, the edge function and the
  MCP tool run). `sky_amount`, 0 to 1,
  is how much of the shift is applied: with a colour given and no amount it is 1; an amount with no colour is
  refused. `sky_reach`, 8 to 60 (26 when left out), is how far from the plate's own sky colour the shift reaches,
  as a distance in CIE Lab. A stored finish always holds all five as numbers: with no sky asked they are 0, 0, 0,
  amount 0 and reach 26, and **amount 0 is "off"** (the colour 0, 0, 0 is then not black, it is "none given").
- *The measurement, once for the render.* Before the first frame the job reads up to five plate frames spread
  evenly through the shot (the first, the middle and the last among them; `maskIn.mjs maskInSkyFrames`, the plate
  frame each of those guide frames shows). On each it takes the top 30% of the frame and keeps the smooth part:
  where the lightness, blurred 2 px, changes by less than 0.5 of 100 from one pixel to the next (both as at 1080
  wide), taken in by 3 px. The plate's own sky colour is the middle value of those pixels, each of the three Lab
  numbers by itself. **If under 2% of the pixels looked at are smooth, the plate has no sky to read: nothing of the
  plate is changed for it, the job goes on, and the report and a "thing to know" say so.** It is not a failure.
- *The key, per frame.* For each plate pixel, d = sqrt(da^2 + db^2 + 0.25 x dL^2) from the measured sky colour. The
  weight is 1 within 0.4 x reach and falls smoothly (a smoothstep) to 0 at the reach; it is then blurred 1.5 px at
  1080 wide (scaled with the frame). It is a rule on colour alone, the same on every frame: it is not an outline
  found frame by frame. **The key does have an edge, in colour.** Where the plate's colour passes out of the reach
  (a sky grading toward a pale horizon, a cloud) the shift stops, and a band can show there. The steepest the
  falloff gets is 1.5 / (0.6 x reach) per unit of colour distance, so when 1.5 x shift / (0.6 x reach) is over 1
  (the shift measured in the key's own distance, the amount included) a colour a little further from the sky's
  middle colour ends up on the other side of one a little nearer: the tones reverse. OBSERVED on a synthetic sky
  grading from deep blue to near white, target haze, reach 26: lightness falls back by about 14 of 100 across the
  band (the reviewer of this change measured 15 on another synthetic sky). The report warns when that ratio is over 1; the
  warning does not stop the job. A smaller `sky_amount` makes it gentler; so does a wider reach, which takes in
  more of the plate.
- *The shift.* Each pixel the key reaches moves, in CIE Lab, by weight x amount x (target - measured sky colour).
  The same measured colour and the same target on every frame. A pixel the key does not reach is the very value
  that was decoded.
- *Where it runs.* On the plate only, first: before the scene gain, before his shadow and before he is laid over
  it. **With a scene gain on, the finished sky is the target times the gain (in linear light), not the target**:
  give the target as the sky should be before the gain, or look at the result. It reads nothing of him. The proof is taken as before with it on, and is 0 in the tests and on the kept run.
  What it does to him is what any plate number does (above): at his soft edge and in the wrap band the picture is
  a mix of him and the plate as finished.
- *Off is the picture as it was.* With no sky asked no step runs: the plate is the very array that was decoded, and
  the written frames are byte for byte those of `main` at 95eac165 (tested in Python against that commit's own
  `mask_in_comp.py` on the same synthetic job, on a noise plate and on a plate with a sky, with the finish off, at
  the chain's numbers and with a sky colour written down at amount 0).
- *Its limits, as the report says them.* (1) It shifts colour. It does not draw clouds, and it does not change the
  shape of the sky or of anything in it. (2) The sky is found by its colour, not by its shape: anything else in the
  plate whose colour is within the reach of the sky's own (water, a reflection, pale blue cloth or paint) is
  shifted with it, and a wider reach takes in more of the plate. With a pale or grey sky, pale stone, white cloth
  and cloud are within the reach and move with it. Look at the stills. (3) Parts of the sky further than the reach
  from its middle colour are not moved: a sky that grades from a deep colour to a pale horizon is shifted near its
  middle colour and left as it is beyond the reach. Where the sky grades out of the reach a band can show, and
  with a large shift its tones can reverse there. Look at the sky from top to horizon. (4) The plate's own sky
  colour is read once, from the smooth part of the top 30% of the plate on a few of its frames. A plate with no sky
  there but a smooth wall or ceiling would have that read as its sky: leave this off for a shot with no sky. (5)
  The same measured colour and the same target are used on every frame: a sky that changes through the shot is
  shifted as if it did not. (6) Only what the key reaches moves. The ground, the walls and the light on them stay
  as the plate has them, so the light on the place can disagree with the new sky: look at it. (7) It is a draft
  step: a test until the owner judges it.
- *A pale sky takes in neutral things.* The reach is a distance from the plate's own sky colour. A deep blue sky
  is far from grey, so stone and white cloth are outside a reach of 26. A pale haze sky (about 80, -1, -6) is
  nearly grey, and then they are inside it: the reviewer of this change measured a key of 0.76 on pale stone, 0.71
  on mid-grey stone and 1.00 on a white robe at reach 26 (OBSERVED, the reviewer's numbers; against a deep blue sky
  the same things key 0.00). On the plate layer that cannot reach him, but it does move the stone and any cloth in the
  plate. The report warns when the measured sky's colour is nearer grey than the reach (sqrt(a^2 + b^2) under
  `sky_reach`); the warning does not stop the job. Lower the reach, or expect the pale parts of the plate to move.
- *Why on the plate only.* A try on one frame outside this job (by the agent that runs the build; OBSERVED, not in
  the repo) left his robe and the stone untouched at reach 26 and began to touch teal cloth at 34. On the plate
  layer a key that wide still cannot reach him: he is laid over afterwards.
- *What the report says* (`sky`): whether a sky colour was asked and whether it was applied; the colour measured
  (`measured_lab`, and as sRGB), the share of the pixels looked at that were smooth, the frames it was read on; the
  target (`target_rgb`, `target_lab`), the amount, the reach and the shift; the key's rule and its blur in pixels;
  and on every guide frame the share of the plate's pixels the key touched (a weight of 0.01 or more) and the share
  it took fully, with the first, middle and last said in the "thing to know". `edit-render-worker-api` holds each
  of these to what the mask-in asked: the target worked out again from the numbers asked, the shift as the amount
  times the difference, the frames it must have been read on, and "found" against the 2% (the script decides
  "found" on the share as the report gives it, to five places, so the two cannot disagree at the line). The two
  warnings above (a large shift, a pale sky) are worked out from the report's own numbers on both sides.
- *Time.* OBSERVED on this machine on a synthetic noise frame: about 0.4 s a frame at 1080 by 1920 and 0.2 s at 720
  by 1280, so under a minute more for a 131-frame shot. Not measured on a real plate.
- *The smoothness numbers are not tuned on a real plate.* 0.5, 2 px and 3 px were chosen on synthetic pictures
  (a flat colour, a gradient, noise, test bars). A hazy or cloudy real sky may give a smaller smooth share than
  expected; the report gives the share, and under 2% the job says the plate has no sky.

**Bringing the sky numbers live.** The migration `20261211220000_mask_in_sky.sql` (through Lovable) is safe by
itself at any time: it only lets five more keys through the door, and until it is in the door refuses them. The
rest goes up in ONE window with no mask-in queued or running: `edit-render-worker-api` and `avt-mcp` (redeployed)
and the Studio worker (pulled and restarted). In between, every mask-in is refused, sky asked or not: a stored
finish is handed to the worker with every number filled in, so a worker from before these numbers refuses every
job the new edge function hands it (eighteen numbers where it knows thirteen), and an edge function from before
them refuses every report the new worker sends (eighteen settings and a `sky` record it did not ask for). The
front end is published for the panel's fields and words. Anything refused in that window cost $0 and is queued
again. Merging does none of these.

**Bringing the five plate numbers live.** As with the matte numbers: a worker from before them refuses a job whose
options name them, and `edit-render-worker-api` refuses a report whose finish has eight settings. The Studio worker
is pulled and restarted and the function is redeployed in one window with no mask-in queued or running; the
migration `20261211180000_mask_in_shadow.sql` goes in through Lovable in that window. (Done on 11 Dec 2026: see
`RISK_REGISTER.md` WORKER-MASKIN-1.)

**Bringing the ground plane live.** No migration: the SQL door and its five numbers do not change. The worker and
`edit-render-worker-api` change together and go up in one window with no mask-in that asks for a shadow queued or
running: an AVT from before hands the plan and no sun, and this worker refuses that claim in words; a worker from
before asks for the plan and refuses this AVT's claim; and this AVT refuses a report with no ground height.

The report also warns when his take is shown larger than its own size with `edge_colour` over 0: at that
enlargement the chain's edge colour lays one flat colour over the whole soft edge (the pale band of the first B1
run).

**What comes out**, in `project-exports` under `<user>/<project>/guides/<guide>/mask-ins/<job>/`:

| File | What |
|---|---|
| `mask_in.mp4` | The clip, silent, at the guide's size and frame count. |
| the song review copy | The same pictures with the song under them at the shot's song time, when the project has a song. |
| `still_first.png`, `still_middle.png`, `still_last.png` | Full size, after the outline finish, before the grain and before any encode. |
| `still_head_closest.png` | His head at the frame where his face is widest, cut from that frame and **not resized**: the outline check. Look at his ear and his cap edge here. |
| `still_head_closest_outline_touched.png` | That same crop with every pixel the outline step touched marked magenta. A check picture, not a frame of the clip. The report counts the marked pixels and how many of them are inside him and not at his outer edge (`head_still.outline_touched`). |
| `report.json` | The inputs by asset id and sha256 (and what each untagged file was decoded as), the plate's pairing, the camera on every frame, the card's four corners and his matte's box in pixels on every frame, his face's width in pixels on every frame (first, last and widest named), the matte's solid share, what the job did to his pixels (`his_pixels`), the card pass (`card_resample`), the proof and the erosion it used, what the finish changed in the plain core, the finish as run, and the warnings. |

Everything is filed as reference: a draft, not selected, not judged, not the final picture.

**Warnings change nothing.** The card seen from the side; frames where his matte is not fully solid inside him (the
plate shows through his body there: the matte was used as it came, or as firmed when the render asked); frames where no part of his matte is solid past
the reach of the outline finish, so the proof had nothing to check there; frames where his card is out of the picture; a take shorter than the guide
(the card holds its last take frame, as a guide's card does); a take paired by `take_frame_map`; the guide's
other people not drawn; a plate paired by `frame_map`; a plate or a take whose file does not say its colour
matrix, with what it was decoded as; what the finish changed inside the plain core (levels, pixel count, depth);
a take that looks cut to black outside a hard outline while its matte is soft (the count of soft-edge pixels that
are near black beside a body pixel that is not, and the consequence: with `edge_colour` at 0 a dark rim shows; the
default is not changed); pixels the outline step touched inside him in the head crop; and a take that is itself a
copy made from another asset ("The take on this card is already a placed copy of the original; this job resamples
it once more.").

**The screen** is "Mask him in" on a guide's row of the "Shot guides" card on Setup
(`src/components/setup/MaskInPanel.tsx`), on a guide that has his take on a card. Closed until pressed. It takes the
plate's asset id, the pairing for a plate that is not 24 fps, the pairing for a take that is not 24 fps and the
finish numbers, queues through `queue_mask_in`, follows the job, plays the clip (the song copy when there is one),
shows the head still and the marked still beside it, the proof in the words above, what the job did to his pixels
and at what scale he is shown, and what there is to know. Its limit line says once that no model touches him,
that his take is resampled once, and the measured numbers. It has been tested against a stand-in for the database
only.

### Contact shadow, relight and match to the scene (built 11 Dec 2026; each a test, not judged by him)

Three things a mask-in does only when a render asks. With none asked the job is the job as it was: the same frames,
byte for byte.

- **`finish.contact` (0 to 1, off at 0).** A soft dark band on the PLATE directly under the lower outline of his
  matte, so he does not float. In each column it takes the lowest pixel of his matte, where that pixel lies in the
  lowest 12% of his matte's height and not on the frame's last row; the band is strongest at the outline and gone
  within 6% of his shown width below it. An outline rule: it does not know the floor, and it works with `shadow` at 0.
- **`options.relight`.** His own pixels are multiplied by a smooth light ratio, in linear light, before the card
  pass (`mask_in_relight.py`, the maths in `relight_take.py`): the scene's light on his surface over his room's
  light on his surface. Nothing of him is generated and no model runs in the job. It reads two passes made from
  his take by a separate tool before the job (a normal pass and a base colour pass, video assets of the project,
  x264 4:4:4 at the crop's own size, one picture per take frame). Required: `normal_asset_id`,
  `base_colour_asset_id`, `crop_x`, `crop_y` (where the passes' crop sits in his take's picture) and
  `take_focal_px` (his take's lens in pixels of his take). Optional: `camera_frame` (1), `self_shade` (0 to 1, 1),
  `head_box`, and the look (`ratio`, `face_level`, `saturation`, `bounce`, `rim`, `rim_px`, `sky_colour`,
  `sun_colour`, `bounce_colour`, colours as red, green, blue). **The sun is never typed.** It is the sun of the
  guide's set plan (`sky.sun`), turned into the take camera's view with the guide's camera on `camera_frame`
  and the ray through the middle of the crop; the report gives it as numbers and in words ("from behind him, 45
  degrees up, a little to screen right"). That turn treats the guide's camera on `camera_frame` as the take's
  camera: the report's `relight.sun.camera` gives the angle between that camera and his card's front, its tilt
  and its roll, and warns over 5 degrees (the sun is then that far wrong around him; pick a `camera_frame` where
  the camera faces him). The room's light is fitted once per clip, and the white hold and the exposure are set
  once for the clip. The ratio itself still follows the passes on each frame: the report's `relight.frames` gives
  its mean on him for every take frame and the largest change from one frame to the next, and warns over 3%
  (the passes flicker, so his shading can boil). `relight.clipped` counts his solid pixels that reached full
  white only after the relight, and warns over 0.5%. A `saturation` other than 1 also scales his colour's
  strength, and the report says so where it says the relight (and then no longer lists "a grade of him" under
  what was not done). Each pass is probed before it is decoded: one whose frame count or frame rate is not his
  take's stops the job in words, the way a matte of another length does. The crop's corner is `crop_x`, `crop_y`;
  its size is the passes' own picture size (`relight.pass_size`), and a warning line says so, because passes made
  at another crop than the corner given cannot be told apart by this job. The passes are decoded as
  limited-range BT.709 whatever their own tags say. The proof: the written take frames read back
  equal what was computed (0 levels), and equal his take times the ratio worked out a second way (at most 1 of
  255). Limits, as the report says them: his own shade is an outline rule, not geometry (look at his lap, his
  hands, his shoulders); the scene's light is a model and does not read the plate; only his pixels inside the
  crop are relit. Too few usable pixels in his head box: the relight is not run, his take is laid as filmed, and
  the report says so.
- **The set's light record** (`set_light_get`, `set_light_save`; `built_sets.light_match`, not part of the plan).
  The scene's look numbers, all optional: the relight's look, `sky_rgb` and `sky_reach`, `scene_gain_r/g/b`,
  `shadow`, `shadow_soft`, `contact`, `note`. `sky_rgb` is the scene's sky **as it should read in the finished
  frame** (after the gain).
- **`options.match: true`.** Every look number the render does not give is taken from that record; a number given
  on the render wins; a set with no record refuses the render at the door. So with a record saved a shot needs
  `guide_id`, `plate_asset_id` and `{ match: true }`, plus `relight` with its two passes when his take is not yet
  lit for the scene. The match never relights by itself: a take that is already lit must not be lit twice.
  - *The sky.* The record's sky colour is applied only when the plate's measured sky is further than 12 from it
    (the sky key's measure) AND the measured sky's strength of colour is at least the reach. Otherwise the sky is
    left as the plate has it and the report says why (within 12; or pale, where a shift would also move pale
    stone and white cloth). A sky given on the render is always applied as asked. The sky numbers come as a
    set: with no sky colour on the render the sky is taken from the record whole, and a `sky_amount` on the
    render other than 0 is then not used (0 leaves the sky as it is; a `sky_reach` on the render is kept).
  - *The gain.* Not copied: worked out for each plate. One number on all three channels, the brightness (CIE Y,
    linear light) of the record's sky over the brightness of the plate's own sky after any sky shift, kept
    between 0.6 and 1 (a plate is never brightened). By the rule's arithmetic, not a run on footage (the tests
    use synthetic pictures only): with the record's sky at lightness 74.3, a plate whose sky reads 85.3 gets
    about 0.71 and one that reads 71 is left at 1. A plate with no sky to read uses the record's three gains, or
    none. A gain given on the render wins, and the three gains come as a set: one of them given counts as the
    gain given, nothing is worked out from the plate, and the other two come from the record (or 1). Order: sky
    shift, gain, shadow, contact.
  - *The report's `match`* lists each number, its value and where it came from (given on this render, the set's
    light record, measured on the plate, computed from the plate's sky and the scene's, the tool's default), the
    gain's working, the sun in words, and warnings in plain words. No warning stops the job.
  - *What it does not measure.* It reads the plate's sky colour and nothing else of the plate: which side a
    generated plate is lit from, and how hard its light is, are still checked by eye.
- *Held on complete.* AVT works the match out again from the set's light record as it is then. If the record was
  changed while the job rendered, the report is refused and the job is queued again ($0).

**Bringing relight and match live.** The migration `20261212000000_mask_in_relight_match.sql` (through Lovable)
is safe by itself at any time: it adds one nullable column and one door, and lets `contact`, `relight` and
`match` through `queue_mask_in`. The rest goes up in ONE window with no mask-in queued or running:
`edit-render-worker-api` and `avt-mcp` (redeployed) and the Studio worker (pulled and restarted). In between every
mask-in is refused, as with the sky numbers: the finish now has nineteen numbers. Then the front end is published
for the panel. Then `set_light_save` on the set. Merging does none of these.

Done on 11 Dec 2026. The migration as first merged would not create `queue_mask_in`: plpgsql reads an `IF`
condition up to the first `THEN`, so a bare `CASE ... THEN` inside it ends the condition early. The CASE is in
brackets now. The repo's SQL tests are not run on a Postgres in CI, so a function's text is first proven when it is
applied: apply it, read `pg_proc` back (one copy, the body's md5 against the file's), and fix the file in the same
hour if the database refuses it.

### His shadow carried up to his base (`finish.shadow_base`; built 12 Dec 2026; a test, not judged by him)

One more number of the finish, off at 0. With it at 0 the job is the job as it was: the six kept runs
(`__fixtures__/maskInBody*.json`) were run again with this code and every clip and still has the hash it had; the
report differs by the one new setting at 0.

- **Why.** The shadow pass lays his shadow on ONE flat plane at the lowest row of his matte. A wide seat seen in
  perspective is not level in his take: one end of it ends higher in the picture than the other. Under the higher
  part his flat card floats over the plane, and lit floor shows between that part of his base and his shadow
  ("When his shadow does not start at his base", above).
- **Why in the composite and not in the pass.** With the sun behind him, the camera's line of sight just under the
  raised part of his base passes under his card and meets the plane BEHIND it, on ground the sun reaches. No change
  to the caster or to the plane's height closes that: a caster stretched down to the plane would shadow the ground
  in front of him and leave that ground lit, and a plane raised to the higher end would detach his shadow from the
  lower end. The strip is a thing of the picture (his take's perspective on a flat card), and the picture is where
  his matte is known column by column. The pass, its report and its six limits are unchanged.
- **What it does** (`mask_in_comp.py base_fill`), on every frame by itself, on the shadow's factor before the plate
  is multiplied by it:
  1. *His base.* In each column, the lowest pixel of his matte (alpha 0.5 and up) is part of his base when it lies
     within the most rows of the lowest row of his whole matte, is not on the frame's last row, and his lower
     outline there is nearer level than upright (toward at least one side it changes by no more than one row a
     column). His upright sides are not his base.
  2. *Where his shadow starts.* Under that pixel, within the most rows: the first row where the factor takes half
     of the frame's darkest. If that is the very first row, his shadow already meets his base and the column is
     left alone. If there is none within the most rows (the sun in front of him, or a base further off the plane
     than the number allows), the column is left alone and counted (`beyond`). A shadow that stays weaker than
     half of the frame's darkest under a part of his base (the pale far end of a soft shadow) does not start
     there by this rule: that part is left alone and is NOT counted.
  3. *The carry.* The rows from his base down to where his shadow has reached its own level are lowered to that
     level: the darkest his shadow gets under his base before it next lightens (by 5% of the frame's darkest),
     looked for within twice the most rows and two more. So the first rows of his shadow itself, where they are
     lighter than that level, are darkened to it too, not only the lit floor above them. Nothing is made lighter,
     and nothing is made darker than his shadow gets there.
  4. *Its sides.* What is added is eased in from the ends of his base over a few columns, and, next to a column of
     his base whose shadow does not start under it, over as many columns as it was carried rows there (with the sun
     from the side his shadow covers only part of his base: no upright wall is left where it stops).
- **The number.** `shadow_base` is the most rows his shadow may be carried, as a share of his shown width on that
  frame: the width of his WHOLE matte's box, arms included. So the most rows move with his arms, and the number is
  sized for the frame on which his matte is least wide. Found in review, and now a test
  (`mask_in_comp_test.py`): a seat 200 columns wide that rises 40 rows, at 0.18, is allowed 36 rows with his arms
  in, which leaves its highest 18 columns lit, and 43 rows with an arm held out 40 px, which fills all of it. A
  part of his lower outline that ends more than the most rows above his lowest row is not taken for his base; it
  is counted where his shadow starts under it (`higher`), and so is an arm held out over his shadow, which the
  rule cannot tell from a seat. Nothing is baked: 0 is off, and the number is its own cap. Give it the height of
  the lit strip and no more, because the same is done under anything of his that hangs that near the floor. With the
  sun behind him the strip is TALLER than his base's own rise: the raised edge also throws its shadow forward on
  the plane. Measured on a synthetic base shaped as the one above at half size (`mask_in_test.py
  HisShadowIsCarriedUpToABaseThatIsNotLevel`, 1080 by 1920, the camera 1.386 m away, the sun 45 degrees up): the
  end that stands 33.5 take rows (0.07 of his width) above his lowest row shows 77 px of lit floor with the sun
  straight behind him (0.08 of his shown width, 964 px), so 0.1 closes it (96 rows allowed) and 0.07 leaves that
  end lit (67 rows allowed; 101 columns counted in `beyond`).
- **Measured** (the same test, Blender 5.3 EEVEE on this machine, synthetic media; VERIFIED by the test). Lit floor
  down the picture from his base to his shadow at the middle of each eighth of his base, before and after, with
  `shadow_base` 0.1. Sun straight behind him: 77, 58, 41, 29, 16, 6, 1 and 5 px before; under 1.5 px on all eight
  after. Sun 84 degrees off that: 45, 31, 19, 7, 0, 0 and 0 px before on the seven eighths his shadow comes under;
  under 1 px after. A level
  base: 0 or 1 px before and after, and under one row of full shadow added for each column of his base (the soft
  first row of his shadow, taken to its level). A figure with a hole between an arm and his body and an elbow held
  out: nothing at or above the highest point of his base is changed, and every changed pixel lies under the lowest
  pixel of his matte in its own column. Laid on a plate: the proof is 0, every pixel of the proof's core is the
  same with and without it, and the floor under the high end of his base goes from lit to his shadow's 0.28.
- **What it changes and what it does not, exactly.** The FACTOR is changed only in rows under the lowest pixel of
  his matte that is 0.5 or more in a column, and at no pixel that is 0.5 or more. Under the part of his soft edge
  that is below 0.5, at the bottom of his base, the plate is darkened. In the WRITTEN picture the plate is darker
  there, so his soft edge and, with the light wrap on, the band inside his outline that mixes in the plate show
  the darker plate (pixels where his card's alpha is 1 change by a few levels in that band), as with his shadow
  itself. The core of his matte, where the proof is taken, holds the card pass's pixels.
- **Its limits** (in the report, `shadow.base.limits`): it is a rule in the picture that does not know why his base
  is not level (a seat in perspective, or a thing that really is off the floor); the most rows are a share of his
  whole matte's width, arms included; a hand, sleeve or hem hanging within the most rows of his lowest row counts
  as his base; nothing above his base is changed, and a shadow weaker than half the frame's darkest is not a start;
  it follows his matte frame by frame, so a lower outline that flickers in the matte flickers what is added, and a
  solid patch of matte under him on a frame becomes his lowest row there and switches it off for that frame; a
  draft step.
- **The report.** `shadow.base`: `asked`, `applied`, `share`, the rule's numbers, on how many frames, the rows
  carried and the pixels changed on every frame, the most rows allowed (`rows_allowed`), and three accounts of what
  it left, each with a warning in a sentence: `beyond` (on how many frames, and in how many columns of his base,
  his shadow starts further under his base than the number allows), `higher` (on how many frames, and in how many
  columns, his lower outline ends more than the most rows above his lowest row with his shadow starting under it,
  and so was not taken for his base) and `gaps` (the frames on which nothing was carried, between frames on which
  it was: look at them; a stray patch of matte under him does that). `his_pixels.plate` names the carry only when
  it was carried on at least one frame. With `shadow_base` 0 there is no `base` record at all. Asked with `shadow`
  0 it does nothing and says so; it is not refused, since a matched render takes its shadow from the set's light
  record. `mask_in_get` gives the record without its per-frame lists unless `with_frames` is asked.
- **Not part of the set's light record.** It belongs to his take (how his seat sits in his picture), not to the
  scene's light: `set_light_save` does not take it and `match` does not fill it.
- **AVT holds it.** The edge function keeps the record only for a job that asked, with the share it asked for,
  with no more rows than that share of the frame's width, with both counts of columns on every frame, and writes
  its own sentences from the numbers (the skipped frames are read from the pixels counted, not from the worker's
  list). A report that says it for a job that did not ask is refused.

**Bringing shadow_base live.** The migration `20261212120000_mask_in_shadow_base.sql` (through Lovable's SQL
editor) is safe by itself at any time: it only lets one more key through `queue_mask_in`. The rest goes up in ONE
window with no mask-in queued or running: `edit-render-worker-api` and `avt-mcp` (redeployed) and the Studio worker
(pulled and restarted). In between every mask-in is refused: the finish now has twenty numbers. Then the front end
is published for the panel's input and its words. Merging does none of these. It is NOT live as of this writing,
and it has not run on his footage.

### An object of the plate in front of him (`options.occluder`; built 22 Dec 2026; a test, not judged by him)

Run on synthetic plates only. Asked for on Choose My Enemies Wisely, where his seated take is cut at the thighs by
his own camera's frame: a coffee table in the plate, in front of him, hides that line ("We can also add a coffee
table to obstruct my legs as well", 21 Dec 2026).

`options.occluder: { matte_asset_id, feather?, dilate? }`.

- `matte_asset_id`: a grey matte video asset of the guide's project, white where the plate's object stands in front of
  him. Make it with the take-matte job run on the **plate** asset (`queue_take_matte` already takes any video asset of
  the project: `reference_video`, `edited_clip` or `generated_clip`; its prompt names the object, e.g. "coffee table").
- `feather`: 0 to 8 pixels of the guide's frame (a Gaussian sigma), 1 when left out.
- `dilate`: 0 to 6 whole pixels, 0 when left out; the matte grows by it before the feather.

The worker fetches the matte (held to its sha256 as the plate is), counts it, and stops the job **before his take
is fetched** when its frame count or picture size is not the plate's, in words with both numbers. It is decoded with
the plate's own command: the same plate frames, the same resize to the guide's size. In `mask_in_comp.py`, after his
card is laid over the finished plate and the edge colour and the wrap are done, and before the frame is written, the
finished plate is laid back over the frame with alpha = the matte (dilated, then feathered); where that alpha is 0
the frame is untouched. The proof's deep core leaves out every pixel where the alpha is over 0, so it still reads 0
on the rest of him. The report's `occluder` says the asset, its frames, the two numbers, and how many pixels of the
plain core of his matte it covered on every frame (first, middle, last and the most), and carries the warning that
the matte is a model's matte of the plate. Where that matte is wrong, the plate covers a part of him that should
show, or he shows through the object: judge it in motion. SQL `20261222030000_mask_in_occluder.sql`. Tests:
`mask_in_comp_test.py` (`TheOccluder`), `maskIn.test.ts`, `maskInJob.test.ts`, `_shared/maskInJob.test.ts`.

### Tests, and what they do not cover

- `mask_in_comp_test.py` (plain `unittest`, numpy and OpenCV, no Blender): the composite, the proof taken on the
  written frames at 0, a written frame that differs in the deep core stopping the run with no report (the file on
  disk is changed for real, nothing is patched), the reach of the finish against what the finish really changes,
  each finish step, the edge tween changing no pixel, a frame depending on no other frame, the grain once and
  last, the head still cut and not resized, the marked still, the cut-to-black count, the report. The plate's sky:
  the Lab conversion against OpenCV's and back, the key's shape (1 inside 0.4 of the reach, 0 at the reach, a
  difference in lightness counting a quarter), a blue sky brought to the haze colour with the ground bit for bit
  as decoded, his core at proof 0 with the line printed, a plate with no smooth top left byte for byte with the job
  going on and saying so, the 2% line from both sides, one measurement for the whole shot, the amount and the
  reach, the sky before the gain, and, with no sky asked, the written frames byte for byte those of `main` at
  95eac165. `shadow_base` (`HisShadowCarriedUpToHisBase`): a level base given back as the very array, a slanted
  base closed in every column with nothing inside his matte, above his base or beside him changed and nothing made
  lighter, light between an arm and his body and under an elbow left lit, the share as its own cap with the columns
  it left counted (within the most rows and above them, and the most rows moving with an arm held out), a soft
  bottom edge darkened only under its part below 0.5, each frame filled by itself, a frame skipped between frames
  carried (a stray patch of matte under him) listed and warned of, his upright side not taken for his base, nothing done with the sun in front of him or with no
  shadow, a whole run with the proof at 0, the bounds, and, with `shadow_base` 0, the written frames and the report
  those of `main` at fc66b7a9. Synthetic frames. **Not in CI.**
- `mask_in_shapes_test.py` (numpy and OpenCV, ffmpeg when present, no Blender): a square on the pixel grid fills
  exactly its pixels, an edge half way through a pixel covers half of it, the feather reaches 2 x feather px and no
  further, a cut takes exactly the shape out and leaves every colour byte, an add never lowers the matte, the order
  matters, the frames range and the card's start frame are kept, a held last frame is said, a shape that changes
  nothing is said and not refused, out-of-bounds points and frames stop it in words, and a frame decoded by ffmpeg
  keeps every colour tag and colour byte. **Not in CI.**
- `mask_in_test.py`: Blender headless on a synthetic take and matte, and the stripe measurements of the card pass.
  With a band cut through his body by `mask_in_shapes.py` before the card pass: the card pass shows the cut, and
  the proof is 0 on the core it left; with his base cut, his shadow's contact row is the bottom of the cut.
  `shadow_base` on what the two passes really write (a base slanted as the one measured, a level base, a figure
  with a hole and an elbow, and one run laid on a plate): the numbers under "His shadow carried up to his base".
  The shadow pass: one 16-bit factor a frame, the shadow falling away from the plan's sun, nothing but his shadow in
  the factor and 1 above the horizon of a level camera, the ground plane's height read off his matte, the caster
  turned square to the sun by at most 90 degrees, no sun, a sun out of a plan's bounds and a sun wider than 12
  degrees refused, and the composite over a flat plate with the shadow on (proof 0; the lit plate only gained, the
  shadowed plate at 0.28 of its light in linear light). Seen straight down: a notch in his upper right lands on the
  right side of his shadow with the sun behind him and in front of him; an off-centre figure turned 85 degrees keeps
  its shadow at its base; a figure whose feet stand above the card's anchor has its shadow start at its base within
  2 pixels; no pixel at factor 1 is enclosed in any of his shadows; a sun 2 degrees up is said and still rendered.
  Through a guide's camera looking slightly down, at 1080 by 1920: a flat base on the contact row meets his shadow
  within 5 mm along the ground and down the picture (two camera distances, the sun behind him and 84 degrees off),
  and a base 37.5 mm above the shot's contact row on one frame leaves that much lit floor before his shadow on that
  frame (on a copy of the pass with the plane 20 mm lower both fail, and the two measures read 20.0 mm along the
  ground with the sun behind and 18 to 20 mm down the picture with the sun from the side; checked once by hand).
  The sun-behind case and the off-centre figure failed with their fix undone (checked once by hand in the first
  review); the attached base fails with the plane at 0 (25 pixels, checked once by hand). Skips where Blender is not
  installed; **not in CI**.
- `maskIn.test.ts`: the worker's and the edge's validator held to one text; the options; every case of the plate's
  pairing; the take's rate; the colour rule; the finish's reach held to the Python constants; the card filter and
  the measured numbers held to `mask_in.py`; the note counted the same way as the SQL door.
- `maskInJob.test.ts` (worker): the claim's inputs, the commands argument for argument, the plate refusals with
  ffprobe and ffmpeg real, and one whole job with Blender, ffmpeg and Python real on a synthetic take, matte and
  plate (6 frames at 720x1280), whose result the edge's `acceptMaskIn` accepts and whose tampered copies it refuses.
  That run's `complete` body is kept as `__fixtures__/maskInBody.json` (numbers and hashes; no picture), the firmed
  run's as `maskInBodyFirmed.json`, a run with the three gains and the shadow on, with the Meditate terrace
  plan's sun, as `maskInBodyShadow.json`, and a run with four hand-given shapes and the shadow on as
  `maskInBodyShapes.json` (an add of a 30 px square giving exactly 900 more pixels over alpha 0.5, a cut at his base
  moving the shadow's contact row to it, a shape that changes nothing warned), and a run with the plate's sky
  brought to a colour as `maskInBodySky.json` (a flat blue band over test bars: a pixel of the sky lands on the
  colour asked within 4 levels, proof 0), and a run with `shadow_base` 0.2 and his base cut on a slant by one shape
  as `maskInBodyShadowBase.json` (carried on 6 of 6 frames, 15 rows at the most, proof 0). Also: a
  30 fps take stopping before any decode, 23.976 passing, `take_frame_map` going on; a synthetic untagged 720p
  clip read wrong without the rule and within 2 levels with it; a failure sentence carrying no link, token or path.
- `_shared/maskInJob.test.ts`, `edit-render-worker-api/maskIn.handler.test.ts`, `avt-mcp/maskIn.mcp.test.ts`,
  `src/lib/storyboard/maskInJob.test.ts`, `src/components/setup/MaskInPanel.test.tsx`: the API's checks, the
  handler over tables in memory, the two MCP tools, and the screen. The SQL door is read as text and held to the
  same bounds.

Not covered: `supabase/tests/mask_ins_test.sql` has not been run (it is for a throwaway Postgres; the migration
itself was applied through Lovable on 11 Dec 2026). The first live jobs ran that day on Meditate B1 over a Seedance
plate (`e1d91fe2`, `77942cf6`, `98d88340`): what they showed, the close-framing band from edge colour 3 included, is
in [`../../docs/recipes/GUIDE_TO_SEEDANCE.md`](../../docs/recipes/GUIDE_TO_SEEDANCE.md#mask-in-first-run). The first
shadow run on his footage (job `5936221c`, on the set, before the ground plane) is recorded there under
[his shadow](../../docs/recipes/GUIDE_TO_SEEDANCE.md#mask-in-shadow). The ground plane has run on synthetic takes
only. No picture from this job has been judged by him.

### Not yet

- **What is live, and what is not.** The mask-in, its matte numbers and its five plate numbers went live on 11 Dec
  2026 (migrations `20261211000000_mask_ins.sql`, `20261211120000_mask_in_matte_edge.sql` and
  `20261211180000_mask_in_shadow.sql` applied through Lovable; the dates and read-backs are in `RISK_REGISTER.md`
  WORKER-MASKIN-1). The ground plane for his shadow is not live until the Studio worker is pulled and restarted and
  `edit-render-worker-api` and `avt-mcp` are redeployed, in one window (above). Merging does none of these. The
  worker needs `AVT_BLENDER_PYTHON` set (numpy, OpenCV).
- He is not graded to the plate, and he is relit only when a render asks (`options.relight`, off by default, a
  test until the owner judges it). The rule page reads "masked in" as the whole chain; this job is the placing,
  the outline and, when asked, the relight. A grade of his pixels to the plate is not in this job.
- Nothing of the plate can stand in front of him. A railing, a guard or smoke the plate shows in front of where he
  sits is covered by him.
- The card takes no light from the plate. His shadow is a test option (`shadow`, above): it falls on one flat
  ground plane at the height of his contact and climbs nothing, it is cast by his front outline turned to face the
  sun, the plate's own shadows can point another way, and nothing of the plate casts onto him. No contact line is
  drawn under him.
- The scene-to-his-white gains are typed by hand. Nothing here reads them off the plate.
- The sky's target colour is typed by hand too: nothing here reads it off another shot's plate. The sky step
  (`sky_r`, `sky_g`, `sky_b`, above) is not live until its migration is applied, the two functions are redeployed
  and the worker is restarted; it has run on synthetic pictures only, and it shifts colour: it does not draw
  clouds, change the light on the ground, or match the rest of the plate's colour to another shot.
- `edge_tween` applies nothing (above). If his outline flashes on a held take frame, that is a case for the
  PROBLEM_INDEX row, measured first, and not for this job to guess at.
- The matte is not made here. A matte that carries background round his ear (take 6547: the grey
  panel) shows it at a close framing; the head still is there to catch it before a post. `matte_floor` and
  `matte_ceiling` firm the soft edge of the whole matte when asked; they do not fix one place. `matte_shapes`
  change one place, but they are not tracked: a fixed polygon cannot follow his ear as he moves.
- Matte shapes are typed as numbers. Drawing them on a frame of his take in the app is not built yet, and nothing
  shows the polygon over the take before the job runs: the stills are the check.
- Nothing ties the mask-in's guide to the guide the plate was generated from, or the plate to the guide at all,
  beyond its shape and length: a plate from another move is laid without complaint.
- A mask-in whose job was cancelled or reaped keeps saying `queued` on its row; the screen and `mask_in_get` read
  the job's own status and say so.
- An untagged file is decoded by a rule (BT.709 at 720 high or more), not by knowledge of how it was written. A
  file under 720 high with no tag gets ffmpeg's own reading. Both are said; neither is checked against the picture.
- The proof needs a part of his matte deeper than the finish reaches. With the wrap at 0.15 and his take shown at
  1:1 that is 30 px from his outline: a take where he is small or thin in the matte stops with a sentence, and
  the way on is a smaller wrap (0 puts the proof at 3 px).
- If the `mask_ins` row is deleted in the moment between the first write to it and the last (while the clip and
  stills are being filed), the job is refused and the files already filed stay on the shot as reference; the
  refusal says how many. The API deletes no asset.
- The stills are before the grain; the clip is after it and after one encode.
