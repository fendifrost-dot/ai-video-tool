# Meditate rap-shot chain (cameras 6547 and 6550)

His take, cushion decorated, Beeble matte, placed on the built terrace, relit, finished, graded. All $0 except the
Beeble run between stage A and stage B (done by hand in Beeble's web app).

## Settings

- Locked: `method_settings/rap_6547.json`, `method_settings/rap_6550.json` (the numbers the made shots used).
  They must be pinned in `../LOCKS.json` before any script here will run.
- Per shot: one JSON file (`examples/rap_6547_E4x.json`, `examples/rap_6550_A2.json`), given with `--shot`.
  Paths are relative to `--work` / `$AVT_WORK` / the shot file's folder, or absolute. No script holds a shot path.
- Outputs are refused if they exist. Nothing is deleted (the old scripts ran `rm -rf` on their own outputs and on
  large intermediates). One exception inside a single run: `stage_b` renames the placed frames it has just written.

## Order

    chain.py --shot S          stage_a, (merge_passes,) stage_b, refs, render_rap (-> finish_rap), perfmatch_rap, checks_rap
    post_prep.py --shot S      strip, dense crop, preview copy, asset row (files nothing)

6550: register_pillow_6550, decorate_6550, build_matte_6550, register_plate, fit_look_lut, comp_6550,
perfmatch_rap, build_cards, title_over.

## Scripts

Verification: on 12 Dec 2026, $0. A copy of the original with its paths moved into a scratch folder and the port were
run on the same existing inputs, and the outputs compared (pixels, or file bytes).

Originals are under `originals/meditate_t7/meditate_2026-11-26/internal_moved_2026-12-05/rap/` unless a path says
otherwise; the number is the first 12 of the original's sha256.

| Port | Original (sha256) | Does | Verified | Superseded in AVT by |
|---|---|---|---|---|
| stage_a.py | stage_a.sh `ce18f816ca14` | take frames, cushion, Beeble upload files | IDENTICAL, 6 frames: frames, upload mp4 md5 | none |
| decorate_rap.py | decorate_rap.py `1b83834a9e66` | cushion on k0..k1 | IDENTICAL, inside stage_a | none |
| decorate_and_matte.py | him/decorate_and_matte.py `4e75e32c66f8` | the cushion Decorator and its video CLI | IDENTICAL, 192 frames, pictures and mattes | none |
| stage_b.py | stage_b.sh `fdb33026dc1a` | matte, prep, place, relight, grade | IDENTICAL, 6 frames: matte, prep, placed, relit, graded, placement.json | `queue_mask_in` places and relights him for AVT shots, by a different method |
| build_matte_rap.py | build_matte_rap.py `7868aecb91c4` | 6547 matte | IDENTICAL, inside stage_b (and the earring track) | as above |
| merge_passes.py | merge_passes.py `9d6257f56b5f`; the link loop in chain_NM2.sh | join Beeble pass parts | IDENTICAL, link lists, both | none |
| refs.py | refs.sh `6c269d1d814b` | song slice, take reference | IDENTICAL, both files' bytes | `queue_take_sync` finds offsets; it does not cut these |
| render_rap.py | render_rap.sh `b6c8a3b138ac`, render_rap_keys.sh `12e83743d093` | plate window, card, scene, distance passes | IDENTICAL Blender arguments (with and without extra camera args) and plate links (same target files). The repo `workers/blender/terrace_set2.py` it calls gave identical card (6 frames) and scene (2 frames) pixels to the T7 copy; `track.json` has extra keys, the shared ones are equal | `queue_crane_preview` / `queue_crane_render` |
| finish_rap.py | finish_rap.sh `bb557ef50ee5` | scene exposure, comp, grain, song, checks | IDENTICAL up to the composite, 3 frames: scene, distance, placement, comp_d1.mp4 bytes. DIFFERS ON PURPOSE after it: the repo `film_grain.py` writes tagged BT.709, the Studio copy wrote untagged BT.601, so the grained file, mouth csv and face sheet are not byte-equal. `params.json` differs in its `_meditate` note only | `workers/blender/crane_finish.py` for crane jobs |
| perfmatch_rap.py, perfgrade.py | perfmatch_rap.py `d6d39932bcf2`; renders_perfmatch_2026-12-04/_v2_cont/pgrade2.py `dbc071635f40`, pgrade.py `0977b584bda9` | performance-match grade at 720 | IDENTICAL, E4 52 frames and report; A2 27 frames equal the made graded frames | none |
| checks_rap.py | checks_rap.sh `13f29c5db885` | 2x head crops, lips, face sheet | IDENTICAL, E4: crops, mouth csvs, sheet, LIPS line | none |
| post_prep.py | post_prep.sh `1172958d7210` | strip, dense crop, preview, row | IDENTICAL, pictures and preview sha256 | none |
| chain.py | chain_NM2.sh `d1345a02e4cd`, chain_T1.sh `3aca69997602` | stage order | NOT VERIFIED: dry run only. Its stages are verified one by one; its final 720 encode was not run | none |
| build_matte_6550.py | A2c50 and B45c50 build_matte_6550.py `e0b8611ef269` | 6550 matte | IDENTICAL, 6 frames, equal to the made mattes too | `queue_mask_in` |
| register_pillow_6550.py | A2c50/pillow/register_pillow.py `50b5ac2022bc` | register the cushion edit | IDENTICAL, equals the made file | none |
| decorate_6550.py | A2c50/pillow/decorate_6550.py `f648385576fc` | 6550 cushion | IDENTICAL, 6 frames and outline, equal to the made ones | none |
| register_plate.py | A2c50/register_plate.py `c29a4b66ce6b` | plate onto the set grid | IDENTICAL, 6 frames | none |
| fit_look_lut.py | A2c50/look/fit_look_lut.py `ed51298fbaa3` | the 6547 look as a 3D table | IDENTICAL, equals the made table | none |
| comp_6550.py | A2c50/comp_a2.py `05c5c5d2e9cc`, B45c50/comp_b45.py `37463bd3fd6f` | 2D composite with a lens push | IDENTICAL, 6 frames and mp4 | REJECTED METHOD (8 Dec): not for new work |
| title_over.py | A2c50/title_over.py `d7a925f8d536` | title card over graded frames | IDENTICAL, 6 frames | none |
| build_cards.py | A2c50/cards/build_cards.py `06c489d1d8d9` | brushed kanji cards | IDENTICAL, 27 frames and json, equal to the made title | none |

Not ported: `build_cards_din_v1.py` (an earlier copy of the cards script).

## Things to know

- `stage_b` runs the ported `../meditate_plate/relight_plate.py` and `apply_grade_placed.py`, writing each one's shot
  file into the shot's `log/` folder. The light, geometry and crop it passes are locked in `method_settings/rap_6547.json`.
  Relight and grade were compared with the originals on two frames of real inputs; the whole of `stage_b` was not re-run.
- Face sheets: the old finish and checks always ran `face_check.py`. The ports run it only when `face_refs` is
  given; the 7 Dec rule is that no face sheet is posted for his real footage.
- The 6547 crops, earring spot, cushion and card numbers are camera 6547's. Another camera needs its own method file
  (`docs/videos/meditate/build/11_CAMERAS_AND_PORTING.md`).
- The made A2 had no face lift (`face_lift: false`) and a moving sky (`static_sky: false`). The zoom and push centre
  in the 6550 example are placeholders; the values of the made comp were not found.
- The E4x example's racks window is linked from `racks_seq`, as `chain_NM2.sh` did.
