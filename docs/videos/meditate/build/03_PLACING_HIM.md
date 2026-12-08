# 03. Placing him in the scene

He goes into the set as a card at his measured distance, seated on the decorated cushion, at the size his distance
says, with his feet locked to the floor. Measurements come from his footage, never from asking him or placing by eye
(memory `derive-measurements-from-his-footage`).

## The cushion (before placement)

- Fendi, 27 Nov: "That's fine if we keep it but can we decorate it" (T7H:18-20). 28 Nov: "it should have the same exact
  dimensions and just decorated for visual aesthetic, that's the only difference" (T7H:550-552). VERIFIED.
- Method: his real white pillow decorated in place (crimson silk, gold piping, gold lotus, no tassels); 0 pixels
  changed outside the pillow (T7H:569-571, 836-841).
- `RAP/decorate_rap.py`: feeds the locked shot's first frame plus its matte to the Decorator first (output discarded),
  checks MOV frames 840/851/863 against `him/take_pillow`, counts pixels changed outside the fixed outline: must be 0
  (`decorate_rap.py:1-20`). MOV frame 840 is the locked shot's frame 1 (T7H:2549).
- Never tilt or regenerate the cushion: "its top has no pixels in the take" (`HIS_TAKE_IN_A_BUILT_PLATE.md:233`).

## Steps

1. **prep_performer** `<fg> <alpha> <out> --roll 0 --scale 1 --size 2160x3840`: erodes 1 px, feathers sigma 1, zeroes
   below 0.08, removes the take's background colour from the edge (sigma 8), writes 16-bit straight RGBA. "Geometry
   and matte only: no grade" (`REPO/scripts/edit/blender/prep_performer.py:1-16`; `RAP/stage_b.sh:9`). VERIFIED.
2. **level_and_place** with the camera's solved file:
   `level_and_place.py perf4k_ref <W>/shot1b/cam/vps_6547_solved.json placed4k --plate 2160,3840,3128.9,1080,1852 --depth 2.2461 --x 1010 --lens-height 1.0 --src 2160x3840`
   (`RAP/stage_b.sh:11`).
   - **Trap**: scale and seat are fixed from the first frame fed (`level_and_place.py:49-52`). Fed S05's own frame 1
     it gave scale 0.9986 and 2 px off (T7H:2555). Fix as run: the locked frame is linked as `perf4k_ref/p_0001`,
     then dropped; `static_fg` renumbered, `placement.json` trimmed (`RAP/stage_b.sh:10,12-16`).
   - Check printed: scale vs the locked scale and "max difference … of 65535" (:18-19). E4x/A1: scale 1.0000264 =
     locked, feet row 3245.04 every frame, max difference 0 (`RAP/A1/log/stage_b.out:4-5`). VERIFIED.
3. **The 0.9 scale in the card pass**: `--fg-scale 0.9,-0.0402,-1.0,-2.5414` = scale, then one floor point under the
   cushion's centre; he and the cushion shrink together (`RAP/render_rap.sh:11`; `INT/RECIPE…:52-54`). Why: the monks'
   crowns sit at 0.72 of the horizon height, his at 0.92, so he read 10-15 % big (`INT/RECIPE…:45`). DECISION: "0.9 is
   his number" (`HIS_TAKE_IN_A_BUILT_PLATE.md:50`).
4. **Card flags as run (6547)**: `--fg-s 2.2461 --fg-fold 2.53,1572,1455 --fg-foot him/pillow_foot.npy --track "…"
   --layers layers_6547_h1s2 --H 1.0 --tilt-cam 0 --prow 926 --pct 200 --interp Cubic` (`RAP/render_rap.sh:10-11`).
   The fold makes him shade himself and cast his shadow (page 4).
5. **Feet and floor**: locked by construction (one 3D render); measured with `INT/foot_lock.py` and `stone_follow.py`,
   pass = within 2 px at 4K (`INT/RECIPE…:57-61`). Shot 1: foot within 2.4 px, stone within 2.8 px
   (`HIS_TAKE_IN_A_BUILT_PLATE.md:32-34`). OBSERVED: `foot_lock.py` is not in the rap chain scripts; run it on any
   new camera.

## Known open defects (5 Dec quality review; change only after telling Fendi, one per pass)

- `level_and_place.py` resamples him twice with bilinear (lines 45 and 53); face detail drops to 71 %. A one-warp
  Lanczos copy gave 105 % (`docs/handoffs/HANDOFF_MEDITATE_PERFORMANCE_QUALITY_REVIEW_2026-12-05.md:52`). VERIFIED.
- The card renders with `terrace_set2.py` defaults `--fg-interp Cubic --filter 1.0` (`render_rap.sh` does not pass
  them): 29 % of face detail kept; `Closest --filter 0.3` gives 91 % (review:55; reply:43-47). VERIFIED.

## Framing rule

Never tiny. Every rap slot is medium or closer; a zoom-out ends at medium (Fendi, 7 Dec: "Me tiny in every performance
shot is abnormal"; 5 Dec: "the camera wasn't even 10 ft away from me so why is the default to have me cropped down in
size"). Page 6.
