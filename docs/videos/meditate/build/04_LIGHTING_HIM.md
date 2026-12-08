# 04. Lighting him

His own pixels are relit and graded to the plate's light. Nothing of him is redrawn.

## His words (binding)

- Fendi, 1 Dec 2026: "I'm dropping my old 'never touch me in the shot' rule. We SHOULD adjust MY lighting and color
  to match the scene". Still held: "my identity, real mouth and performance stay intact (mouth sync matches the take
  and my face is clearly me), don't move cuts or the song audio, keep it photoreal, and grain is one global pass at
  the end." (`PERFORMANCE_SHOT_ORDER.md` step 6; memory `never-change-his-light`).
- 5 Dec: "even through the camera angles change the lighting never changes"
  (`docs/handoffs/HANDOFF_MEDITATE_SEQUENCE_REVISION_2026-12-05.md:14-16`). One sun for every camera.
- 1 Dec: "Let's do Sun B" (T7H:2212). The sun measured 40° up, behind the scene, 10° to frame right (T7H:3559-3564).
  Light of the set: "bright daylight veiled by thin high cloud, sun high behind the camera" (T7H:584).

## Steps

1. **Relight** (`INT/relight_plate.py`), as run:
   `relight_plate.py <W>/beeble_test/relight/model.npz <passes> <take_pillow> <placed static_fg> relight_sunB/take_to_placed_H.npy integrate/fold_dump.npy 1 n rel --rim-dir 0.5,0.77 --sun-colour 0.85,1.0,1.14`
   (`RAP/stage_b.sh:23`).
   - What it does: his pixels times (the plate's light / his room's light), per pixel and channel, in linear light;
     he shades himself through the folded card; edge light along the outline; exposure set on his shaded face. "No
     lip, eye or outline pixel is redrawn" (`relight_plate.py:1-26`). VERIFIED.
   - Defaults: sun direction 0.166, 0.766, -0.621; ratio 6.7; bounce 0.20; face 0.85; bulge 0.20; bulge-top 1230;
     rim 1.0; rim-px 5; sky BGR 1.10, 1.00, 0.95; plate sun 0.985, 1.00, 1.007; bounce colour 0.81, 1.00, 1.10
     (`relight_plate.py:42-47`).
   - Face exposure: the docstring says 0.80; the code default and the run value are **0.85** (A1 log "ratio there
     0.85"). 0.80 was tried and dropped ("dull body", T7H:2320). VERIFIED.
   - Inputs that belong to the camera: `model.npz` (his room's light, made once per take), `take_to_placed_H.npy`,
     `fold_dump.npy`, focal 3128.9, centre 1080/1852 (page 11). Log must show take roll (6547: -3.49°).
2. **Grade** (`INT/apply_grade_placed.py`), as run:
   `apply_grade_placed.py rel static_fg relight_sunB/take_to_placed_H.npy static_fg_d1 1 n --sat 0.8 --pillow-soft 2.0 --pillow-sat 0.85`
   (`RAP/stage_b.sh:25`). `--sat` pulls saturation where S > 0.55; `--pillow-soft` feathers the cushion edge inward;
   `--pillow-sat` cuts the cushion's red 15 %. No black lift, no haze, no softening (`apply_grade_placed.py:1-15`).
3. **Scene to his white** happens in the finish (page 8): B,G,R gains 0.679, 0.724, 0.701 (`RAP/finish_rap.sh:18`).
4. **Shadow**: his folded card plus the cushion box casts it, baked into the floor of the plate layers. Locked look:
   sun 4° wide, k 2.41 (0.28 of lit), contact line about 10 px (`HIS_TAKE_IN_A_BUILT_PLATE.md:141-147`). Rap shots
   inherit it through the layers (`layers_6547_c16` and others). A new camera needs its own shadow pass (page 11).
5. **Plate grade to the fight b-roll** (6 Dec): grade the Blender plate down to the fight clip (saturation, exposure,
   colour); "No sharpen, no AI upscale, no relight, no re-grade of him in this pass"
   (`docs/handoffs/HANDOFF_MEDITATE_PLATE_GRADE_TO_FIGHT_BROLL_2026-12-06.md:10-17`). He prefers the generated look:
   "the standing shots look better though and more realistic" (4 Dec).

## Known open defect

- `apply_grade_placed.py --sat` reads saturation on linear values (line 37): 62.6 % of his head pixels get greyed.
  An sRGB-read test copy exists, not in the chain (quality review 2026-12-05:53). Tell Fendi before switching.

## Never

- A relight model that redraws him; AI upscaling of him; a soften pass to hide a mismatch (`PERFORMANCE_SHOT_ORDER.md` step 6).
- A colour table (LUT) in place of the relight (the 8 Dec A2/B4/B5 shortcut).
- Light that changes between cameras of the same moment.
