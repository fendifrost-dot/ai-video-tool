# Offline methods: meditate_plate

Meditate plate, layer and set scripts.

Run: `python <script>.py --shot <shot.json> [--work <root>]` (Blender scripts: `blender -b --factory-startup -P <script>.py -- --shot ...`).
Locked numbers are in `method_settings/`, per-shot values in the shot file; `examples/` shows one each. Some example file names are placeholders (the note in the file says so).
Small kernel sizes and measurement constants that no shot changed stay in the code. Outputs are never overwritten.
Python needs opencv and numpy (the Studio `~/.avt-venv`); carry_still and layers_from_plate also need mediapipe.

| Script | Original (sha256, 12) | What it does | Check against the original | Superseded / notes |
|---|---|---|---|---|
| `foot_lock.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/integrate/foot_lock.py` `00d0fbf40aba` | Measures the cushion's slide on the stone through a crane move (matte foot and stone texture) | VERIFIED IDENTICAL: printed report identical on frames 1 and 12 | none |
| `stone_follow.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/integrate/stone_follow.py` `a56dd0a08852` | Measures whether the plate's stone follows the set's camera move | VERIFIED IDENTICAL: printed report identical on frames 24 and 48 (shifted copies of the 6547 still) | none |
| `relight_plate.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/integrate/relight_plate.py` `87f1ffeb55b9` | Per-pixel light ratio that relights his take to the plate (Beeble normals, fold, sun) | VERIFIED IDENTICAL: 5 files identical, same printout (frames 1-2, default light) | Mask-in renders in the AVT worker use workers/blender/mask_in_relight.py and relight_take.py, a different method; this stays the record of the c16-chain relight |
| `apply_grade_placed.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/integrate/apply_grade_placed.py` `4122f18416a3` | Applies the light ratio and colour cut to his placed frames (chain step 7) | VERIFIED IDENTICAL: 2 files identical, same printout (chain step 7 flags plus pillow dust) | none |
| `carry_still.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/integrate/carry_still.py` `81fc1a1d4240` | Carries the sharp still's detail on the monks onto the video's motion | VERIFIED IDENTICAL: 4 files identical (3 frames) | none |
| `cloud_drift.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/integrate/cloud_drift.py` `92b4e3ed39f0` | Slides the far card's sky above one row | VERIFIED IDENTICAL: 3 files identical | none |
| `prep_room.py` | `meditate_t7/meditate_2026-11-26/lane/prep_room.py` `bf4fc8f3946d` | Registers a generated clip to its plate and balances its light | VERIFIED IDENTICAL: 4 files identical (3 frames) | none |
| `layers_from_plate.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/him/layers_from_plate.py` `ba1f1851739a` | Video plate into the Blender set's per-frame plate/far pictures (95-line Studio version; the 82-line him/ copy is older) | VERIFIED IDENTICAL: 8 files identical (2 frames, free-left-monk and drift on) | none |
| `tpeople_build.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/terrace/tpeople_build.py` `b4c7602ee767` | Locked sharp plate plus only the moving people of a video, per-frame racks card | VERIFIED IDENTICAL: layersP/plate: 4 files identical; layersP/far: 4 files identical; racks_seq: 4 files identical; people_alpha: 4 files identical (frames 1-4 of the fight video as a stand-in plate) | Differs from the original: does not re-point the Studio link layers_6547_<tag> |
| `rack_shadow.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/terrace/rack_shadow.py` `fc0f85152feb` | The racks' cast and contact shadow on the plate floor | VERIFIED IDENTICAL: 2 files identical; mult: True | none |
| `rack_from_video.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/terrace/rack_from_video.py` `eae26838cb14` | Racks card colour taken from the fight video | VERIFIED IDENTICAL: 3 files identical (2 frames) | none |
| `terrace_set.py` | `meditate_t7/meditate_2026-11-26/terrace/terrace_set.py` `a14fa9480c70` | First Blender terrace set from one still (camera 6547 only) | VERIFIED IDENTICAL: 1 files identical (EEVEE frame 1 at 25 %, synthetic depth) | Superseded by workers/blender/terrace_set2.py (build book 05: terrace_set2 --H 1.0 --tilt-cam 0 --prow 926 reproduces it) |
| `terrace_layout2.py` | `meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/terrace/terrace_layout2.py` `8703c219ee46` | Terrace layout in metres for any of his four cameras (Cycles CPU) | VERIFIED IDENTICAL: built scene (objects, meshes, materials, camera, lights) and layout json identical for cameras 6547, 6549; not rendered (Cycles) | Its previz was rejected 29 Nov (build book 05); the AVT worker set_build.py builds sets from a plan |

Checks were run on 12 Dec 2026 at $0: a path-remapped copy of each original and the port on the same inputs (or, for the build 3 stages, the port against the files the Studio run left).
