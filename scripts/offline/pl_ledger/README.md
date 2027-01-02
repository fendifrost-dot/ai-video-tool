# P&L Ledger offline methods

Run: `python3 <script> --shot <file from examples/> --work <root of the relative paths>`. Python needs numpy, cv2 (and scipy for some). Outputs are never overwritten. Method settings load only once their sha256 is pinned in `../LOCKS.json`.

Checks were run on 12 Dec 2026 on the Mac Studio at $0: a path-remapped copy of each original and the port, on the same real inputs, compared by decoded-frame md5 or pixels. They prove port = original on this machine, not that either reproduces the delivered master (the box used other library versions).

| Port | Original (sha256, 12) | What it does | Verification | Missing |
|---|---|---|---|---|
| `assemble.py` | `pl_ledger/assemble.py` (852a8a74da88; `COMPOSITOR_HANDOFF/assemble.py` is the same file) | split-frame cut on the song's beats, reverse-clip fill for a half with no second image, full-frame shots, song | IDENTICAL on c001, c029, c031, c034: every segment and the 1653-frame final, and `cut_plan.json` | The other 30 shots were not rebuilt. The reverse-clip step did not run (the `_b2` clips exist in the tars). `song.wav` was decoded from the T7 MP3 |

Changes: the two-clip full shot (`c031`) is named in the shot file; a missing `_b2` clip is made in the work folder, not inside `anim/`; segments and `cut_plan.json` go to `work_dir`.

Inputs: `/Volumes/T7/P&L AVT edit/COMPOSITOR_HANDOFF/*.tar` (extract into an empty folder) and the song.
