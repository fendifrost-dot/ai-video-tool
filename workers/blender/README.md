# Blender worker (Mac Studio)

The website does not run Blender. This process on the Studio claims `job_kind = blender` rows and runs only the allowlist in `allowlist.mjs`. Cost is $0. The review file is encoded with `-an`, so the song is not muxed. `finish_rap.sh` and `perfmatch_rap.py` are not called. A job row cannot carry a shell command.

The Meditate scripts are not in this repo. They have to already be on the drive. If a script or an input path is missing, the job fails and names the path. Nothing else is substituted.

The file that comes back is a silent review draft (`footage_role = reference`). It is not selected as the performance take. Cuts, the song, and his face pixels are not inputs to these two methods.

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

if [ -n "${AVT_BLENDER:-}" ]; then "$AVT_BLENDER" --version; else echo "AVT_BLENDER unset; the worker picks the highest Blender*.app"; fi
"$AVT_BLENDER_PYTHON" -c 'import numpy, cv2; print("python ok")'
"$AVT_FFMPEG" -version | head -n 1

test -f "$AVT_MEDITATE_ROOT/INT/relight_plate.py" -o -f "$AVT_MEDITATE_ROOT/integrate/relight_plate.py" && echo "relight present" || echo "relight NOT on this path"
test -f "$AVT_MEDITATE_ROOT/INT/apply_grade_placed.py" -o -f "$AVT_MEDITATE_ROOT/integrate/apply_grade_placed.py" && echo "grade present" || echo "grade NOT on this path"
test -f "$AVT_MEDITATE_ROOT/STUDIO/terrace/terrace_set2.py" -o -f "$AVT_MEDITATE_ROOT/terrace/terrace_set2.py" && echo "terrace set present" || echo "terrace set NOT on this path"
```

If a line says NOT, a job for that method fails with the path it looked for.

Before the first queue, two things that this PR does not do itself:

1. Apply `supabase/migrations/20261209010000_queue_blender_job.sql` in Lovable's SQL editor on project `qoyxgnkvjukovkrvdaiq`, then `supabase/migrations/20261209140000_queue_blender_job_crane_plates.sql` so a crane job's plate and clean plate are checked the same way as the layers path. Not with the Supabase CLI.
2. Redeploy the edge function `edit-render-worker-api`. Until that deploy, a claim asking for `blender` is ignored and the worker stays idle. Publishing the site is a separate step and does not redeploy the function.

The worker row also needs `owner_user_id` set, the same way the put-back worker does. A worker with no owner is handed nothing.

## Each session

After a git pull that changes this folder, stop the running worker and start it again. An old process keeps the old allowlist, including the old c16 fallback.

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
| `meditate-crane` | `terrace_set2.py` under `STUDIO/terrace/` or `terrace/` | This shot's own move, saved on `shots.crane_json`. It starts empty. There is no preset and the c16 numbers are not filled in. Plate, clean plate, and layers are relative paths under `AVT_MEDITATE_ROOT`, or the same relative path staged in the scratch dir. They are the three positionals: `<plate> <clean> <out_dir>`, and `out_dir` is `<scratch>/<pass>`. A full render passes `--step 1`. A preview forces `--pct 50` and `--step 4`, then the worker renumbers the sparse frames into one clip. Zoom is `--zoom0` / `--zoom1` when the shot set them. Two or more keyframes replace the single rise/push/side/tilt/pan flags with `--keys`. Sine and linear stay `--ease`. Ease-in, ease-out, cubic, and snap go out as keyframe letters `i`, `o`, `c`, and `n`. Passes `env` and `depth`. | His card pass, unless the job includes `fg` with an `fg_dir`. A reusable preset library. |

Both fail closed when the layers folder or the relight paths are empty. The checklist on the shot screen names that and still lets the queue happen.

Showroom, Hyenas, and storm scripts in `scripts/edit/blender/` are not on this allowlist. The registry does not call them a verified production method.

The whole approved chain is longer than these two jobs. Placement, the sharp 4K scene, `finish_rap`, and perfmatch stay on the Studio, run by hand, until each one has the same kind of allowlist. This worker does not pretend to run them.
