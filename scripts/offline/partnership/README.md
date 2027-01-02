# Partnership offline methods

Run: `python3 <script> --shot <file from examples/> --work <root of the relative paths>`. Python needs numpy, cv2 (and scipy for some). Outputs are never overwritten. Method settings load only once their sha256 is pinned in `../LOCKS.json`.

Checks were run on 12 Dec 2026 on the Mac Studio at $0: a path-remapped copy of each original and the port, on the same real inputs, compared by decoded-frame md5 or pixels. They prove port = original on this machine, not that either reproduces the delivered master (the box used other library versions).

| File | Original (sha256, 12) | What it does | Verification | Missing |
|---|---|---|---|---|
| `render_verse_v1e.py` (wrapper only) | `lock_v1e_small_inputs/.../render_verse_v9look_v1e.py` (c1576c5c6133, matches the lock) | runs the locked verse compositor unedited; only its `ROOT` line is replaced in memory | **NOT VERIFIED** (no render). Checked: hash guard passes and it gets as far as the first input under the given root (`matte_real/verse/register.json`) | the input tree: plates, mattes, `src_verse`, storm sources, slots and framing files, audio. Some are on the T7 (`work/lock_v1e_box_inputs_2026-11-22`) and in AVT storage. The lock's toolchain is ffmpeg 7.1.5, numpy 2.5.5, cv2 5.1.0, scipy 1.18.1; the Studio has ffmpeg 9.1, numpy 2.0.2, scipy 1.17.1, so bit-identity is not expected here |
| `warcry_overlay.py` | `build_warcry_overlay.py` (9f758b7ca904) | his take over the background, then the storm bursts out of his head | IDENTICAL (12 frames, burst at 6, test inputs from the T7 `warcry/` folder) | which background, storm and start frame made the delivered first pass |

The compositor writes framing and lock caches inside its tree: point the wrapper at a copy.

## LOCK_v1e.json against the recovered scripts

Every script the lock lists was recovered. **21 match** its sha256: `render_verse_v9look_v1e.py`, `..._v1e_lm.py`, `render_verse_v9look_p.py`, `render_verse_parallel.py`, `plate_prep.py`, `s07fix/trench_matte_full.py`, `v1e_proof/` (`sbs.py`, `run_proof.sh`, `right_face_landmarks.py`), `v1e_work/` (`pipeline_v1e.sh`, `pipeline_v1e_lm.sh`, `verify_v1e.py`, `sheets_verse_v1e.py`), `ptest_v1e/` (`prove.sh`, `memsamp.py`, `cmp.py`), `matte_real/encode.sh`, `matte_real/verse/` (`rvm_verse.py`, `rvm_verse_lib.py`, `register.py`, `degreen_verse.py`).

**1 does not match:** `claudia_dx/v1/render_verse_v9look_v1e_p.py` (chunked runner) is `22bcf19cd0b2` in the bundle, `70cf2a794f78` in the lock. It is a different revision; do not treat it as locked.

**3 have no lock row:** `ptest_v1e/prove2.sh`, `ptest_v1e/cmp_v1e_stills.py`, `lock_v1e/make_lock.py`.

Not ported: the box-only scripts that are not in the repo (`final_render.py`, `board_v1.py`, `grade_v1.py`, `transitions_v1.py`, `repro_lock_frames_v1.py` and the recipe scripts), and `cut/build_sequence.py` (it takes its spec and output as arguments already).
