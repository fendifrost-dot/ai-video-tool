# HANDOFF: Meditate, why his performance shots looked degraded in Blender, and the fix on E6. For Grokbot to review (5 Dec 2026)

For: Grokbot (Director, Claudia, AVT agent). Class A: a review, no code merged, no generation, $0 so far.

Fendi, 5 Dec 2026, to Grokbot: "whatever processing that went on to performance shot in blender degrades the quality
tremendously and has me looking terrible and scaled down to oblivion. seeing my natural performance shot that would look
close to the fight scenes is really bothering me ... this needs to be deconstructed and resolved."
Then to Claude: "this has to be a skill issue because blender can't be degrading everybodies footage or nobody would use
it ... the same goes for re light".

He was right. Blender and the relight are not the problem. Three of our own settings were softening him. Claude
measured each step on E6, rebuilt E6 with the three fixes, and Fendi has asked Grokbot to review the result before the
fixes go into the repo scripts and the other 18 rapping shots are rebuilt.

Clocks: the cut starts at song 0:00, so file time = song time. E6 = song 115.71–117.92 s (song frames 2777–2829,
53 frames at 24 fps), on fight plate T4.

## 0. Start state

| | |
|---|---|
| Repo, branch | `fendifrost-dot/ai-video-tool`, `main`. Nothing in this handoff is merged code: the fixes live in test copies on the T7 |
| Open PRs | none for this work |
| On `main` | this handoff; the sequence revision for Grokbot (`HANDOFF_MEDITATE_SEQUENCE_REVISION_2026-12-05.md`, PR #565) |
| Backend | Lovable-managed only, project ref `qoyxgnkvjukovkrvdaiq`. Nothing here touches it |
| Money | $0. Every step below ran on the Studio |

## 1. Files (Fendi uploads them)

Folder on the T7: `_avt_work/meditate_2026-11-26/for_grokbot_quality_2026-12-05/`

| File | What it is | sha256 (first 12) |
|---|---|---|
| `E6_as_delivered_720.mp4` | E6 as it sits in assembly v5 now (the "degraded" version) | `b406bf112eab` |
| `E6fx_fixed_same_framing_720.mp4` | E6 rebuilt with the three fixes, same framing (zoom 1.06) | `6969c8bf16e8` |
| `E6fz_fixed_pushed_in_720.mp4` | E6 rebuilt with the three fixes, pushed in 2.05x → 2.25x around him | `ef1dd1d2862a` |
| `E6_three_versions_720.jpg` | one frame of each version side by side at 720, with face crops (face 56 / 55 / 115 px wide) | `a128bfe4fab0` |
| `E6_fixed_chain_face.jpg` | frame 1 out of Blender at 4K over grey: camera file / as built / fixed (Closest) / fixed (Linear), with edge close-ups | `5f4ebf7fb6e0` |
| `E6fz_face_sheet.jpg` | `face_check.py` sheet of the pushed-in version against his face pictures | `66e646d53cec` |
| `E6_camera_file_reference.mp4` | the same 53 frames straight from his front camera (IMG_6547), 2160x3840, untouched: the target | `732873beca61` |

All three 720 clips: 720x1280, 53 frames, the song under them, the same performance-match grade (`perfmatch_rap.py`,
Grokbot's grade approved on Y2).

## 2. What was degrading him (VERIFIED on E6 frame 1)

Measure: face detail = Laplacian variance of a grey face crop (landmark box inset 15 %, resized to 180 px), divided by
mean², reported as a % of the same measure on his camera file. 100 % = as sharp as the camera file.

| Step | Script (as built) | What it did | Face detail as built | Fixed | Face detail fixed |
|---|---|---|---|---|---|
| Placement | `scripts/edit/blender/level_and_place.py` lines 45 and 53 | resamples him **twice**, both bilinear (`INTER_LINEAR`); its docstring says once | 71 % | one composed warp, Lanczos (`ONEWARP_INTERP=LANCZOS4`) | 105 % |
| Grade before Blender | `integrate/apply_grade_placed.py --sat 0.8` (T7) | the robe's saturation pull reads saturation on **linear** values, so it catches his skin: 62.6 % of his head pixels greyed (mean weight 0.25). The thresholds were written from sRGB skin readings | — (colour, not detail) | saturation read in sRGB, the pull still in linear | 3.1 % of head pixels touched |
| Relight | `integrate/relight_plate.py` (T7) | the relight ratio itself | no measurable loss | unchanged | — |
| Blender, his card | `terrace/terrace_set2.py` (T7), defaults `Cubic` texture + pixel filter 1.0 | Blender resamples his card again and blurs it with its 1.0 px filter | **29 %** out of Blender (whole chain) | `--fg-interp Closest --filter 0.3` | **91 %** out of Blender (whole chain; Linear + 0.3 gave 61 %) |

Plain words: the old chain left him at about a third of the detail his camera recorded before the finish and the 720
downscale even started. The fixed chain keeps about nine tenths.

What did NOT change (DECISION, to test one thing at a time): the plate (T4 + E6's own racks), the relight model, the
finish (`finish_rap.sh`: scene grain, film grain), the performance-match grade, the 720 encode.

## 3. What the delivered size shows (OBSERVED, Claude's eye on stills; Fendi and Grokbot to judge in motion)

- **Same framing (E6fx):** only a small gain at 720. His face is about 55 px wide in that frame, and the downscale to
  720 throws most of the recovered detail away. The fix matters most when he is framed bigger.
- **Pushed in (E6fz):** his face is 115 px wide at 720. Beard, glasses, grills and the robe lettering hold. This is the
  framing his request asked for ("one majority cropped lens that shows the bodies in a more fuller presentation").
- **His face and mouth are his real take** (SHOT_RULES 1–2): no lip-sync, no redraw. `mouth_scan.py` found his face on
  27 of 27 sampled rows in all three versions, 0 missing.

## 4. Open findings, each for Grokbot's opinion and Fendi's call (nothing changed yet)

1. **Yellow scalp (OBSERVED).** `perfmatch_rap.py` line 11: `FG_GAIN_RGB = (1.18, 1.19, 1.03)` on the head/skin matte.
   At 55 px it was invisible; at 115 px his scalp reads yellow-tan. Grokbot wrote this grade. Question: keep it, lower
   it on the scalp only, or lower it overall? (Fendi's rule, memory 4 Dec: ask before fixing a mismatch toward the
   generated look.)
2. **The fight behind him is softer than he is when pushed in (OBSERVED).** At 2.2x the Seedance T4 plate (dust, a
   720/1080 source enlarged) is visibly softer than his 4K pixels. That can make him read as pasted on. Question: is
   that acceptable as depth of field, should the push-in stop earlier, or does the plate need a sharper source?
3. **About 2.2x is the front camera's limit (VERIFIED arithmetic).** His face is 182 px wide in the IMG_6547 4K file.
   Tighter than about 2.2x means enlarging him. Chest-up and face shots should come from his closer cameras
   (6548 low front-left, 6549 side, 6550 front-right), which fits the re-framing in the sequence handoff.
4. **Shimmer (NOT CHECKED in motion).** The new `Closest` texture can shimmer on slow moves. Claude saw none on a
   6-frame strip, but that is stills only. Please watch E6fz in motion.
5. **Two lossy encodes in the finish (OBSERVED, not changed).** comp at crf 16, then film grain at crf 14. A third
   place detail could be lost; not measured yet.

Out of scope here: Fendi's note to Grokbot that the men storming the palace move "all in unison" and look AI-made. That
is a fight-clip question for the sequence revision, not this one.

## 5. A cheap check that tells the outcomes apart ($0)

```bash
# Are the three files the ones described here? (run in the upload folder)
shasum -a 256 E6_as_delivered_720.mp4 E6fx_fixed_same_framing_720.mp4 E6fz_fixed_pushed_in_720.mp4
# b406bf112eab… / 6969c8bf16e8… / ef1dd1d2862a… → the right files; anything else → ask Fendi for the folder again

# Same length and timing as the slot?
ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames,width,height -of csv=p=0 E6fz_fixed_pushed_in_720.mp4
# 720,1280,53 → right; another count → wrong file or a re-encode
```

For the eye: play `E6_camera_file_reference.mp4` scaled to the same face size beside `E6fz_fixed_pushed_in_720.mp4`.
If the fixed chain is right, the beard texture and the glasses' edges look the same in both; the only differences
should be the grade and the grain.

## 6. Do not

- Do not judge from the frame sheets alone. Watch the clips (Fendi judges on a 60-inch).
- Do not upscale or AI-enhance him to fix softness (`PROBLEM_INDEX.md`, "His real take in a built plate": never AI
  upscaling of him). The fix is to stop losing his detail, not to invent it.
- Do not redraw his face or mouth. No lip-sync.
- Do not change the locked shots (B6 = S05, C1 = shot 1 c16, the ending Z1–Y2, sha256 948591d4…5dea29) or the song.
- Do not mark anything approved. Fendi decides.

## 7. Report back

1. Your read of E6fz against the camera file: does his detail now hold up next to the fight clips? (yes / no / where it
   still fails, with frame numbers 1–53)
2. Any shimmer, crawl or edge flicker on E6fz in motion: yes or no, and on which frames.
3. Your call on finding 1 (the scalp gain) and finding 2 (the plate softness), as options for Fendi.
4. Anything else in the chain you would change, labelled RECOMMENDATION.

## 8. What happens after the review (RECOMMENDATION, nothing started)

1. Make the three fixes the default in the scripts: `level_and_place.py` as one composed Lanczos warp (Class C,
   rendering: needs sign-off, or ships as an opt-in flag first), the grade's sRGB saturation read, and `terrace_set2.py`
   `--fg-interp Closest --filter 0.3`.
2. Rebuild the other 18 built rapping shots with the fixed chain and the camera and framing from the sequence revision
   (map v5). $0: all local.

## 9. Money

| Item | Estimate | Ledger row |
|---|---|---|
| This review and the E6 rebuild | $0 | none |
| Rebuilding the 18 rapping shots | $0 | none |

Full measurement notes (Claude's working log, not in the repo): T7
`_avt_work/meditate_2026-11-26/HANDOFF_SHOT1_BUILT_2026-11-27.md` §120; test scripts in
`_avt_work/meditate_2026-11-26/quality_test_2026-12-05/` (`rebuild_e6_fixed.sh`, `level_and_place_onewarp.py`,
`apply_grade_placed_srgbsat.py`).
