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

## The shot list in AVT names the camera for every rap slot (read it before building)

**The rule.** Before a rap slot is built, its camera is read from the shot list stored in AVT (`avt_shot_list_get`
on the project). A slot is built from the camera or cameras the list names. The agent's own notes and a shot row's
`source` note are not the plan.

**His words** (VERIFIED, 12 Dec 2026, shortly after midnight CT, chat with Claude): "Also are you following groks
performance shot selection? I believe they placed it in AVT. I only see my performance from the front and none from
the other angles I shot". Then: "You should be working inside and from AVT".

**What had gone wrong** (OBSERVED, 12 Dec 2026). The agent planned scene 2 from its own notes. C3 and C6 were built
from camera 6547 alone. The shot list gives each of them two cameras:

| Slot | Song (s) | The shot list's `camera` | Built before his note |
|---|---|---|---|
| C3 | 25.58 to 29.96 | 6547 1.4x to 1.46x, medium, slow push-in / 6550 1.15x to 1.25x, medium, slow lean | 6547 only |
| C6 | 34.33 to 38.71 | 6550 1.25x to 1.32x, medium, slow push-in / 6547 1.55x to 1.45x, medium, slow lean | 6547 only |
| C11, C16 | see the list | 6549 | not built |
| C13 | see the list | 6547 and 6548 | not built |
| C15 | see the list | 6550 | not built |

The list calls its zoom numbers "not fixed". Camera 6549's song offset is still not known (find it before use).
Some shot rows carry a `source` note that disagrees with the list's `camera`; the list is what he pointed to.

The agent's reading, not his words: where the list gives a slot two cameras, the one named first comes first, each
takes about half the slot, and the change falls on a bar line (C3's middle bar line is song 27.77 s, frame 666). He
has not said where the change falls.

## A camera 6550 window, step by step (as run 12 Dec 2026; OBSERVED, no result judged by him)

Run for three windows: C3's 6550 part (song frames 666 to 719, take frames 969 to 1022, 54 frames), C6's 6550 part
(song frames 824 to 877, take frames 1127 to 1180, 54 frames) and C15 (take frames 1755 to 1781, 27 frames). Take
frame K = song frame + 303.

Steps 1 to 5 prepare the inputs by hand on the Studio. AVT has no tool for them yet; that is a gap to close, not a
method to copy onto a new camera without saying so.

1. **Cut the frames from the original** `IMG_6550.MOV` (HEVC, 3840 by 2160 stored with a -90 rotation, 24 fps,
   4,728 frames). A plain ffmpeg decode gives take frame K as frame n = K, counted from 0. VERIFIED: frames 603 and
   604 against the earlier B4/B5 extraction (`RAP/B45c50/take_raw/k_0603.png`, `k_0604.png`): largest difference 0;
   one frame off, 52 to 79 levels. This ffmpeg build has no `-vsync`: use `-fps_mode passthrough`.
2. **Decorate the cushion** with the 7 Dec script and picture (`RAP/A2c50/pillow/decorate_6550.py`,
   `pillow_decorated_reg_6550.png`). It must print "pixels changed outside the cushion's fixed outline: 0"; it did
   on all three windows. Look at one decorated frame per window.
3. **Beeble passes** in his Chrome on his Creator plan (page 02): the native-size crop 1536 by 2048 at x 460,
   y 700, encoded at crf 13 so it is under the upload limit. Run, "Review Required" (frame 1's alpha, free),
   "Generate all frames", then download Alpha, BaseColor and Normal as PNG. The zips are named `Alpha.zip`,
   `BaseColor.zip` and `Normal.zip` every time: move each window's three out of Downloads before the next download.
   The upload tool reads only a folder the session may read (page 10). 24 credits for the three windows (135
   frames).
4. **Build the matte** with `RAP/B45c50/build_matte_6550.py <shot folder> <Alpha folder> <frames>`: Beeble's alpha,
   blurred 1.2 px, joined with the cushion's fixed outline. Frame-to-frame mean change on the three windows: 0.013
   to 0.017 of 255 levels.
5. **One encode of each input**: the take as the whole frame with his room (libx264 crf 10, BT.709, limited range;
   the matte does the cut, so the take is not cut to black); the matte as a grey picture (full range, crf 6); the
   Normal and BaseColor crops (4:4:4, crf 10; B4/B5's were crf 6).
6. **Into AVT**: `avt_upload_asset` to `project-clips/<user>/<project>/guide_inputs/<shot>/`, finalize with the
   hash read back, then one `project_assets` row per file (take: `footage_role` performance, `guide_input` "take";
   matte: `guide_input` "matte"; the two passes: `relight_pass`, with the crop in the metadata). C3's and C6's
   eight files are filed (ledger, 12 Dec 00:45). C15's four are encoded and not uploaded.
7. **The mask-in carries the cushion cut.** A matte built this way runs past the cushion's bottom edge (a pale
   strip of floor, the fault he marked on A2 on 11 Dec: "The mask isn't correct"). The cut shape made for B4/B5
   goes in `matte_shapes` unchanged. Checked on C3 frames 1 and 54 and C15 frame 14: the strip is gone and a small
   sliver stays at the cushion's right end, as on B4/B5. Not checked on C6.
8. **The guide**: camera 6550's place on the palace is the one A2 and B4/B5 use (camera at 0.178, 1.197, 0.271;
   its own lens is 14.67 mm on the frame height; his take card at 0.1368, 0.4291, -0.6634, height 1.8876, heading
   176.93). The relight options name the crop (460, 700) and the take's focal in pixels, 1564.45.

**The plate.** No new plate was sent for these two parts. Both reuse the camera 6550 terrace plate made for B4/B5
(asset `c087adc4`, 97 frames): C6's part on plate frames 1 to 54, and C3's on frames 44 to 97, cut into their own
clip (asset `266f318a`) because a mask-in has no plate start offset (page 10). The guide's camera is keyed one key
a frame to that plate's measured floor (page 10). Guides `9d260904` (C6) and `2c4f645a` (C3); mask-ins `6b8774a2`
and `2dae7fa2` were run on 12 Dec: proof 0 and the cushion within 2 px of the plate's floor, but that plate's own
cushion showed beside his knee on C6, so both were run again on a new plate whose guide left the set's cushion out
(asset `5155cbfa`; C3's frames 44 to 97 cut into clip `7ef71dd0`). That plate pushes in further than the old one, so
the guides were re-keyed to its floor: keys every frame to frame 16 (the plate's own wobble, a strong measurement),
then from a floor fit averaged over 11 frames, because the measured point leaves the frame after about frame 26 and
its readings get noisy (a raw key there jumped 1.3 mm a frame). The C3 run on the old plate was posted to him as a
draft; nothing here has been judged by him.
