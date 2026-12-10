# 01. The approved chain, step by step

This is the chain that made the locked shots (C1 = shot 1 c16, B6 = S05, both locked 3 Dec 2026) and the 6547 rap
shots (E4x, A1 drafts). Every performance shot of him on the terrace goes through all of it, on any camera.
Fendi, 27 Nov 2026: "we can not skip steps or innovate unless we are testing a new solution" (LEDGER:35).

## The checklist (copy into the chat, tick with evidence)

```
SHOT ___  camera IMG_65__  song __.___-__.___ s  take frames K0 ____ - K1 ____  (offset: K = song frame + ___)
[ ] 0  Ported for this camera? every 6547-only input replaced (page 11 list), or stopped and told Fendi
[ ] 1  Take frames cut from the 4K MOV (2160x3840, 24 fps), never a 1080 copy
[ ] 2  Cushion decorated in place (decorate_rap): 0 px changed outside the fixed outline
[ ] 3  Beeble native crop (no shrink), parts < 9.5 MB, passes downloaded and merged
[ ] 4  Matte built (build_matte_rap): Alpha 1.2 px, earring patch, pillow outline, foot lock; stability printed
[ ] 5  prep_performer (roll 0, scale 1, 2160x3840) + level_and_place with the camera's solved json, locked frame first
[ ] 6  relight_plate to the plate's sun (Beeble normals, fold, H); log shows ratio and roll
[ ] 7  apply_grade_placed (--sat 0.8 --pillow-soft 2.0 --pillow-sat 0.85)
[ ] 8  Moving plate: Seedance video of the place registered to the set's grid + sharp still carried on (never a still with drift)
[ ] 9  terrace_set2.py with this camera's F/H/tilt/prow: scene pass, depth pass, racks card/bake, crane + lens move, --pct 200
[ ] 10 His card pass (--pass fg) with --fg-scale 0.9 about the cushion's floor point, same camera move
[ ] 11 finish_rap: scene to his white, f/11 (scaled by crop zoom; in AVT's Finish the tool scales it, so send 11), edge tween 6, edge colour 3.0, wrap 0.15, grain once 1.7
[ ] 12 perfmatch_rap at 720 with PERFMATCH_NO_FACE_LIFT=1 (close-ups)
[ ] 13 Song muxed from MEDITATE_cut_0-158.00.wav at the slot's song time
[ ] 14 Checks: mouth lag 0 >= 0.95, watched in motion at real size, native 4K still of him, SHOT_RULES 1-7
[ ] 15 Preview filed in AVT Review; post lists steps run vs this list, differences named
```

## The steps, with the commands as run on 6547 (E4x, `RAP/chain_NM2.sh`)

| # | Step | Command as run (6547) | Source |
|---|---|---|---|
| 1-3 | Take frames, decorated cushion, Beeble crops | `RAP/stage_a.sh E4x 2629 2724` (K0, K1 = MOV frames) | `RAP/stage_a.sh` |
| 3 | Beeble in his Chrome, Creator plan: Run, Review Required, Generate All Frames, All Passes ZIP; then `merge_passes.py beeble/passes <parts…>` | browser | `RAP/merge_passes.py:1-16`; T7H:3186-3190 |
| 4-7 | Matte, prep, place (locked frame first), relight, grade into `static_fg_d1` | `RAP/stage_b.sh E4x 96` | `RAP/stage_b.sh:9-25` |
| 13 | Song cut and take reference | `RAP/refs.sh E4x 2629 96` (song from (K0-435)/24 s) | `RAP/refs.sh:4-6` |
| 8-11 | Card, scene, depth, finish | `PLATE_LAYERS=…/layers_6547_t4 PLATE_N=361 RACKS=<racks> RAP/render_rap.sh E4x 96 1.0 1.0 62 1 0.3,1.5,2.7,3.8` | `RAP/render_rap.sh:3-17` |
| 12 | Grade to the fight b-roll look at 720 | `RAP/perfmatch_rap.py $PWD/E4x d1 96 1` | `RAP/perfmatch_rap.py` |
| 14 | Checks | `RAP/checks_rap.sh E4x 96 0.3,1.5,2.7,3.8` | `RAP/checks_rap.sh` |
| 13 | 720 draft with song | `ffmpeg … graded_d1/f_%04d.png + song.wav -crf 14 -> E4x_graded_d1_song_720.mp4` | `RAP/chain_T1.sh:8` |
| 15 | Strip, crop, frame-step stats, preview | `RAP/post_prep.sh <TAG> <song f0> <f1> <plate> "<label>"` | `RAP/post_prep.sh:4-22` |

`render_rap_keys.sh` is `render_rap.sh` with `$EXTRA` (for example `--keys`) on both camera option sets
(`RAP/render_rap_keys.sh:2,10-11`). Use it for multi-key moves (A1s).

VERIFIED: the rap chain as run passes **no crane flags**, only `--zoom0/--zoom1` and a plate frame window
(`RAP/render_rap.sh:3,10-16`). The locked C1 used the crane. Rap shots from now on carry a crane move too: page 6.

## Never (each one cost a round)

- **A 2D blend in place of the set** (A2, B4/B5 on 8 Dec: plate upscaled 1080 to 4K by `cv2.resize`, him through a
  colour table, linear blend with the Beeble alpha, zoom by `warpAffine`). No relight, no set, no finish. Rejected.
- **A still with a drift in place of the moving plate** (SHOT_RULES 3; eight paid generations on 28-30 Nov).
- **Him from a 1080 copy, or him resampled up.** His take is 4K; drafts go down to 720 at the very end only.
- **A face sheet on his real take** (page 9).
- **Posting without listing the steps run** against this page.
