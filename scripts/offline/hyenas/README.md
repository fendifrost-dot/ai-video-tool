# Hyenas offline methods

Run: `python3 <script> --shot <file from examples/> --work <root of the relative paths>`. Python needs numpy, cv2 (and scipy for some). Outputs are never overwritten. Method settings load only once their sha256 is pinned in `../LOCKS.json`.

Checks were run on 12 Dec 2026 on the Mac Studio at $0: a path-remapped copy of each original and the port, on the same real inputs, compared by decoded-frame md5 or pixels. They prove port = original on this machine, not that either reproduces the delivered master (the box used other library versions).

| Port | Original (sha256, 12) | What it does | Verification | Missing |
|---|---|---|---|---|
| `closeup_split_full.py` | `.../full_v4_2026-11-16/work/build_full.py` (ede6ce6b2296) | full_v4 composite: split screen (top / him / bottom) in the close-up slots over the preview timeline, grade, lasers, carousel, smoke seams, ProRes | **NOT VERIFIED as a full run.** Pure functions IDENTICAL on a real v35.72 frame and matte: grade, curve, stats, face smoothing, zoom, shake, motion plan, mid matrix, lasers, render_win, carousel, frame maps | `v4lib.py` (smoke texture, face mask, seam list) is not on the Studio or the T7; neither are `windows_v4_v4.json`, the `cache/*.npy`, `yunet.onnx`, the v6c preview or `slot_S*` source selection in one tree. The box outputs may be inside the T7 `grokbot_box_archive_2026-11-20` tars; their manifests list no `v4lib` |
| `common.py` | full_v3 `work/common.py` (1bf861995fb6) | frame maps and easing; the slot tables moved to the shot file | IDENTICAL (function outputs) | - |
| `motion.py` | full_v3 `work/motion.py` (593114557156) | face-following push for the middle panel | IDENTICAL (shake; three plan lengths) | - |
| `lasers.py` | full_v3 `work/lasers.py` (42e454de2475) | laser rig behind him, matte-protected | IDENTICAL (one real frame) | - |
| `mux_phone.py` | `mux_and_phone.sh` (a2e15118a383) | copy the locked audio, check its PCM sha256, phone H.264 | IDENTICAL (master and phone frames, synthetic clips) | - |
| `lightpass_v3.py` | `grokbot_finish_v3_2026-11-14/lightpass_v3.py` (cee6effac8f3) | grade and light pass per shot | IDENTICAL in compare mode (v35.72 frame 20: PNG and measurements JSON), with placeholder flare centres fed to both | `shots_cfg.json` (flare centres) is not on the T7: `flares_px` in the example is a placeholder. The full render mode was not run |
| `grain_35mm.py` | `grokbot_finish_2026-11-13/grain_35mm.py` (64239875a763) | one seeded grain pass at the very end | IDENTICAL (3 frames, h264) | prores output not compared |
| `lift_comp.py` | `perf_handoff/lift_comp.py` (1c30c00f3790) | the c033 lift matte clean and motion test | IDENTICAL (3 outputs, 96 frames), with `lift_fill_720.mp4` and `lift_matte_720.mp4` standing in as inputs | `lift_alpha_720.mp4` itself; `lift_comp_clean.py` was not found anywhere |

`closeup_split_full.py` changes only paths, the shot tables and locked numbers. Numbers not listed in `method_settings` stay in the code, unchanged.

Not ported: `lightpass_v1.py`, `lightpass_v2full.py`, `relight_subject.py`, `comp_backlit.py`, `comp_frontlit.py`, `put_signed_v3.py`, `run_all.sh`, and the check scripts (`facecheck_full`, `motstats`, `diff*`, `hycheck`, `contact_full`). They remain under `../originals/hyenas/`.

`lift_comp.py` takes a temporal median of the matte, which current rules do not allow as a matte fix. It is kept as the record, not as a recommended method.
