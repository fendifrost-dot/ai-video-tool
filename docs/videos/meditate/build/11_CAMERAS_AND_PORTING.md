# 11. His four cameras: what exists, what must be ported

All four takes are 2160x3840, 24 fps. Song sync: frame K of the MOV = song frame + offset.

**The four cameras are four run-throughs, not one performance seen from four sides** (VERIFIED, 10 Dec 2026, the
recording times inside the files on the T7, one iPhone 14): 6547 at 5:36:21 PM CT, 6548 at 5:40:49, 6549 at 5:45:13,
6550 at 5:49:33, all 26 Nov 2026, 183 to 215 s each. His mouth is on the song in every one; his head, hands and body
at a given song time differ from take to take. No moment of the song exists from two angles at once. A camera move
that stays near one take's angle uses that take; a move that crosses from one take's angle to another's changes
run-through on the way (a cut on the beat, or a generated in-between he judges).

| Camera | Offset | Solved (`T7/terrace/cams_solved.json`) | Set numbers used (T7H:791-795) | Move in `cam_cfg.json` (rise/push/side/tilt) | Status |
|---|---|---|---|---|---|
| 6547 | +435 | height 0.999, tilt 1.215, rms 0.30; `shot1b/cam/vps_6547_solved.json` | F 1564.45, H 1.0, tilt-cam 0, prow 926 | (c16: 0.30/0.22/0.05/-6) | **full chain, locked shots C1, B6** |
| 6548 | +291 | height 0.222, tilt 1.689, rms 2.52 | F 1564.45, H 0.2216, tilt 1.689 | 0.12/0.18/0.06/-1.0 | set + still layers only |
| 6549 | ? (find before use) | height 0.682, tilt 13.905, rms 1.69 | F 1564.45, H 0.6818, tilt 13.905 | 0.10/0.14/0.08/-1.0 | set + still layers only |
| 6550 | +303 | height 0.271, tilt -0.681, focal 1564.45, rms 8.92; pos_hall (0.494, 0.975, 0.271), heading -29.47, roll -4.08 | F 782.225, H 0.2713, tilt -0.681 | 0.10/0.14/-0.06/-1.0 in cam_cfg; **rendered halved 0.06/0.08/-0.04/-0.6** (far railing drawn 42 px low) | set + still layers + Seedance plate T6550 |

6550 extras (VERIFIED): still `plates/terrace/terrace_6550_real_gemini_plan.jpg`; racks baked (rack_R); rendered set
`set_6550_v1`; key light from frame-right; Seedance plate T6550 (job `52603dc2`, 121 frames 1080x1920, camera locked,
registered residual 0.74 px; `T7/terrace/plate_video/T6550_try1_raw.mp4`); a Beeble Alpha for take frames 603-648
(`T7/rap_beeble_zips/take_6550dec_k0603_0648_native_crop_crf13_Alpha.zip`); the cushion decorated on 27 frames
(LEDGER:178).

## What is hard-wired to 6547 (port each one; never skip it)

| Step | 6547-only input | Where |
|---|---|---|
| Beeble crop | 1152x2048 at 436,1400 | `stage_a.sh:13`, `build_matte_rap.py:8`, `relight_plate.py:39`, `apply_grade_placed.py:17` |
| Take | MOV path, name `take_6547` | `stage_a.sh:5,12` |
| Cushion | Decorator reference, GATE box, `pillow_static.png`, check frames 840/851/863 | `decorate_rap.py:9-15`, `decorate_and_matte.py:21-24` |
| Matte | earring template at (1173, 2160); foot lock below row 3060 from `him/alpha_pillow` | `build_matte_rap.py:10-11` |
| Placement | `vps_6547_solved.json`, `--plate 2160,3840,3128.9,1080,1852 --depth 2.2461 --x 1010 --lens-height 1.0`, the locked reference frame | `stage_b.sh:11,17-19` |
| Relight | `model.npz` (his room light, once per take), `take_to_placed_H.npy`, `fold_dump.npy`, focal 3128.9, centre 1080/1852, ZT 2.53, RJ 1455 | `relight_plate.py:39`; `INT/RECIPE…:90` |
| Card | `--fg-s --fg-fold --fg-foot --fg-scale --track --prow 926`, `layers_6547_h1s2`, `weapons_6547c` | `render_rap.sh:10-11` |
| Fold | `assert abs(sT) < 1e-9`: level camera only | `terrace_set2.py:113` |
| Plate | `carry_still.py` boxes and `plate_weapons.jpg`; `tpeople_build.py`; `layers_from_plate.py` | each script's header |
| Shadow | baked from the 6547 fold and sun | plate layers |
| Cloud | row 1220 on the 6547 grid | `cloud_drift.py` call |
| Finish | whites 163,161,157, gains, `--ppm 1190` | `finish_rap.sh:18,32` |
| Checks | head-crop coordinates | `checks_rap.sh:6-7` |
| Sync | offset 435 | `refs.sh:4` |
| Filing | `take=IMG_6547` | `post_prep.sh:19` |

## The port, in order (for any non-6547 camera)

1. A placement file for the camera in `level_and_place`'s format (size, focal_px, tilt_down_deg, roll_deg) from
   `cams_solved.json`. HYPOTHESIS until one frame is placed and the feet row checked (Grok Bot's reply calls the
   missing file "the real blocker", reply handoff:140).
2. The fold for a tilted camera (remove the level assert by rotating the fold into the camera frame); test: his card
   shades and casts on one frame, feet within 2 px.
3. His room light model for that take (`model.npz`), the take-to-placed H, the Beeble crop around him, the earring
   template and the cushion outline/foot row for that take.
4. The moving plate: Seedance video of that camera's still, registered to `layers_65xx`, still detail carried
   (`carry_still` boxes for that still), cloud line for that grid.
5. His shadow from that camera's fold and the one sun (Sun B).
6. Scene white and gains measured on that take's own wall.
7. Then the whole of `01_THE_CHAIN.md`, posted with the differences named.

Each port step is $0. Post the first placed frame (4K) before rendering a move.
