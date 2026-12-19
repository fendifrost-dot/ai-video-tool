# Offline methods: meditate_ending

Meditate compositing and ending build 3. Helpers: b3_interp.py, b3_colour.py, b3_cushion.py (from ending_b3/work), b3_load.py (load() of rsheet.py).

Run: `python <script>.py --shot <shot.json> [--work <root>]` (Blender scripts: `blender -b --factory-startup -P <script>.py -- --shot ...`).
Locked numbers are in `method_settings/`, per-shot values in the shot file; `examples/` shows one each. Some example file names are placeholders (the note in the file says so).
Small kernel sizes and measurement constants that no shot changed stay in the code. Outputs are never overwritten.
Python needs opencv and numpy (the Studio `~/.avt-venv`).

| Script | Original (sha256, 12) | What it does | Check against the original | Superseded / notes |
|---|---|---|---|---|
| `alpha_over.py` | `meditate_t7/meditate_2026-11-26/tools/alpha_over.py` `7631625ed139` | His original pixels over a plate with matte edge and contact shadow | VERIFIED IDENTICAL: decoded frames identical on a synthetic 12-frame clip (with dx and scale) | Mask-in in the AVT worker (workers/blender/mask_in_comp.py) |
| `film_finish.py` | `meditate_t7/meditate_2026-11-26/tools/film_finish.py` `f62bab7fe490` | Whole-frame 1970s 35 mm print look | VERIFIED IDENTICAL: decoded frames identical on a synthetic 12-frame clip with audio | Not superseded for this look; workers/blender/film_grain.py is grain only |
| `build_b3_frames.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/ending_b3/build_b3_frames.py` `3d15ee3cf9d0` | Ending build 3 stage 1: frames 1-471 from the raw renders | VERIFIED IDENTICAL: all 471 frames and the source list identical to the arrays the Studio run left (ending_b3/work) | none |
| `build_b3_grade.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/ending_b3/build_b3_grade.py` `a070a55c50fd` | Stage 2: cushion colour matched across shots | VERIFIED IDENTICAL: all 471 graded frames and the report identical to the Studio run | none |
| `build_b3_encode.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/ending_b3/build_b3_encode.py` `b1f2b59e2f8e` | Stage 3: one encode, joined to the locked last shot without re-encoding | VERIFIED IDENTICAL: decoded frames identical to the Studio ending_b3_d2.mp4 (file bytes identical: True) | none |
| `check_b3.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/ending_b3/check_b3.py` `359dc363c348` | Checks the finished file against locked v4 and the raw renders | VERIFIED IDENTICAL: report identical to the Studio ending_b3_d2_checks.json (9 keys, file path aside) | none |

Checks were run on 12 Dec 2026 at $0: a path-remapped copy of each original and the port on the same inputs (or, for the build 3 stages, the port against the files the Studio run left).
