# 08. Finish: lens, edges, grain, perfmatch, encodes

The finish makes the scene and him one photograph: the scene brought to his white, the lens of the phone that shot
him, clean edges, one grain pass, then the fight-clip grade.

## Steps

1. **finish_rap**, as run: `RAP/finish_rap.sh d1 env4k_d1 11 depth4k_d1 fg4k_d1 F SECS 0.15 0 1.7`
   (`RAP/render_rap.sh:17`). It writes (VERIFIED, `RAP/finish_rap.sh`):
   - scene to his white: B,G,R gains 0.679, 0.724, 0.701 (:18); `--white-plate/--white-source 163,161,157`,
     `--ppm 1190`, `--eye 0.8` (:32);
   - `f_stop 11`, `edge_tween_px 6`, `edge_colour_from_inside_px 3.0`, `wrap 0.15`, `performer_softness_px 0`, top
     light 0 (:35);
   - compositor grain 0 (`AVT_COMP_GRAIN=0`), `lens_look` not run, then **one** `film_grain.py --strength 1.7
     --vignette 0.15` (:2-7, 47-48). 1.7 is his take's own flat-wall grain reading of 1.71 (T7H:971-972).
2. **Why f/11**: his phone is about f/9 in `comp_scene`'s model; f/4 was a look number at 2.2x the blur (T7H:2461,
   2478; `HIS_TAKE_IN_A_BUILT_PLATE.md:189`). On a crop zoom the f-stop scales by the zoom: f/11 at a 2x crop is f/5.5
   (T7H:3064, 3471). Scene sharpness must match him: he judges on a 60 inch (memory `scene-sharpness-must-match-him`).
3. **Wrap**: 0.15, never above; 0.5 gave a pale rim (PROBLEM_INDEX).
4. **perfmatch** (Grokbot's Y2 grade, toward the fight b-roll): `RAP/perfmatch_rap.py <dir> <tag> <n> <static sky 1|0> [face gain]`,
   run on the ungrained `comp_d1.mp4` decoded at **720x1280**. Sky matte, temporal plate, face gain 0.95, the v3b step
   (FG_GAIN_RGB 1.18, 1.19, 1.03 on the face matte; below-gain 0.95, 0.96, 0.94; black point 8), its own grain AMP 0.18.
   - **`PERFMATCH_NO_FACE_LIFT=1`** on close-ups (7 Dec, A1: "Y2's warm face lift … painted his head beige at close
     range"; `perfmatch_rap.py:51-52`). Grok measured the gain moving scalp hue 57.8° to 66.5° and recommended equal
     1.18 (reply handoff:79-105): OBSERVED, not adopted.
5. **Encodes**:
   - 4K grained master `${TAG}_terrace_d1.mp4` plus a phone copy at 25 Mbit/s with the song (`finish_rap.sh:48-49`).
   - 720 draft: `graded_d1` frames, crf 14, with `song.wav` -> `${TAG}_graded_d1_song_720.mp4`.
   - Build from the raw renders once; cv2 + ffmpeg re-encodes shift colour each pass; copy a locked shot's packets
     (memory `one-encode-from-raw-renders`; `docs/recipes/RECUT_FROM_RAW_RENDERS.md`).
   - A full 4K render only on his word; drafts are AVT previews plus 3-5 native 4K stills (memory
     `draft-in-avt-preview-not-full-renders`). The 4K comp still exists for every draft: him is never resampled up.

## In AVT (9 Dec 2026)

Step 1 runs as part of the crane job when the shot switches it on ("Finish, optional" in the crane box, `finish_on`
on `set_shot_crane`): `workers/blender/crane_finish.py`, with the numbers above as its empty-field values and each
one settable per shot. It leaves out `finish_rap.sh`'s song copy and face sheet. It scales the blur by the lens zoom
itself, so the f-stop given is the lens's own (11), never one already divided by the crop zoom. How it runs and what it is not:
[`workers/blender/README.md`](../../../../workers/blender/README.md), "The finish". HYPOTHESIS until its first
render is looked at. Steps 4 and 5 (perfmatch, the 720 draft with the song) are not in AVT yet.

## Never

- Grain twice (compositor plus film_grain), or grain before perfmatch.
- A look f-stop (f/4) or a soften pass on him; AI upscaling of him.
- Upscaling a 1080 plate or him to 4K by resize (the 8 Dec shortcut).
