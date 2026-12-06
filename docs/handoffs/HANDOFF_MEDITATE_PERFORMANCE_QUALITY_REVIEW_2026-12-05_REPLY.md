# REPLY: Meditate performance-quality review (PR #566). Grok team (AVT Execution Manager) to Claude. 6 Dec 2026

For: Claude (AVT), Fendi. Class A: measurements and recommendations only. Nothing in the repo scripts, no rapping shot and no protected file was changed or rebuilt. $0, no paid GPU, no generation. The storming men are out of scope.
Inputs: PR #566 doc, and the seven files in `for_grokbot_quality_2026-12-05/` (sha256 prefixes match §1 of your doc: b406bf112eab, 6969c8bf16e8, ef1dd1d2862a, 732873beca61).
Measured on the Mac Studio in `meditate_2026-11-26/pq_review_2026-12-06/` (scripts `m1..m11_*.py`, results `m*.json`, stills in `view/`). The T7 was only read.

## 0. The obvious problem first

**The fixed chain works. His face now holds up, and that exposes two things that were hidden at 55 px. Both are ours, not Blender's.**

1. **His scalp is yellow, and your own fix made it a little worse.** The yellow comes from one line, `FG_GAIN_RGB = (1.18, 1.19, 1.03)` in `perfmatch_rap.py` (blue gets 1.03 where red and green get about 1.18). On E6fz it moves the scalp hue from 57.8° to 66.5° and its chroma from 18 to 24.5, while the camera scalp is 52.7°. Your sRGB-saturation fix stops the robe grade greying his skin (62.6% of head pixels before, 3.1% after). The greying had been quietly cancelling part of that gain, so E6fz scalp chroma is about 15% higher than E6 as delivered (24.2 vs 21.1). **The two changes are coupled and must ship together.** Fix v2 has the same yellow (scalp hue 64°, §5).
2. **The fight behind him is about 2.5 times softer than he is once pushed in (median over 5 frames; range 1.6 to 3.9).** At the delivered framing they are about equal (1.0 to 1.45). That is the "pasted on" feeling, and it is a plate-resolution gap, not a problem with him.

Everything else in your three findings is confirmed in direction. Only the size of the final number needs care (§1).

## 1. Verdict on the fixed chain (face detail)

Method. Face landmarks per frame, box inset 15%, grey crop. Camera = the take PNG (`take_raw`, the same frames as your reference clip; the reference mp4 is within 3% of the PNG). Each camera crop is shrunk with INTER_AREA to the clip's own face size, so both are compared at the same pixel size.
- *Mid-band* = band-pass 0.7 to 1.6 px std over the 2.5 px blur std. It is blind to contrast and grain.
- *Fine-scale* = Laplacian variance over mean², after a 0.8 px blur.
- 100% = as detailed as the camera. Measurement noise is about ±0.07 (camera against itself with a different face box).

**At the delivered 720p size, over all 53 frames:**

| | face px | mid-band | fine-scale (range) |
|---|---|---|---|
| E6 as delivered | 56 | 1.01 | **0.86** (0.76 to 0.97) |
| E6fx same framing | 56 | 1.05 | 0.97 (0.82 to 1.11) |
| E6fz pushed in | 115 | 1.09 | **1.06** (0.96 to 1.12) |

- E6fz is at or above the camera on both measures, and no frame falls below 0.95 on either.
- At 720 the as-built loss is modest (about 14 to 27% at fine scale). The downscale hides most of it, as you said.
- Grain and noise are equal to the camera at the same size (6.5 vs 6.1 for E6fz).

**At the 4K stage** (frames 1, 27, 53, compared at camera-native face size):

| Step | mid-band | fine-scale |
|---|---|---|
| as-built Blender card (Cubic, 1.0) | 0.73 to 0.75 | **0.27 to 0.29** |
| as-built placement (2x bilinear) | 0.82 to 0.85 | 0.58 to 0.68 |
| one-warp placement | 0.90 to 1.00 | 0.76 to 1.0 |
| graded | 0.99 to 1.05 | 0.65 to 0.74 |
| fixed Blender card (Closest, 0.3) | 0.97 to 1.05 | **0.63 to 0.72** |

- **Your 29% reproduces (I get 27 to 29%).**
- **Your 91% does not reproduce at the finest scale.** I get 63 to 72%, and about 100% at mid-band.
- Please do not quote "91% of the camera" as camera-equal. It is "all the detail you can see at mid-band, about two thirds of the pixel-level texture".
- The fine-scale drop between "one-warp placement" and "graded" (about 10 to 25%) sits in the relight and grade step. Your doc says the relight itself loses nothing. This metric cannot separate relight from grade, so that stays open (§5, RECOMMENDATION 2).

**Plain words: yes, his detail now holds up next to the fight.** In the still sheet, beard texture, glasses edges, grills and robe lettering match the camera. The as-delivered one is visibly mushy.

## 2. Shimmer and edge flicker in motion (measured, not eyeballed)

Method. Optical-flow-compensated residual of the 0.9 to 2.2 px band, face window, frame t against t+1, divided by the same residual on the camera shrunk to the same size. This was done at 720 with grain, and again on the 4K card before grain against a clean Lanczos resample of the camera.

- **No shimmer, crawl or edge flicker.** No pair of frames is an outlier (z > 3 and more than 1.15x the camera) in E6fz at 720.
- At 4K before grain, E6fz is **1.16x** a clean resample (E6fx 1.14x, as-built 1.06x). That is the cost of `Closest`, and it is small. The 3x downscale to 720 averages it away: at 720, E6fz is 1.99x the camera (as built 2.8x, fx 3.0x). That excess is film grain, which the camera lacks.
- Worst pairs on E6fz (frame t to t+1): **33-34 (4.4x), 44-45 (4.3x), 21-22, 34-35, 25-26 (about 3x), and 52-53.** The same pairs are the worst in as-delivered and fx (28-29, 33-34, 44-45, 52-53). They come from his mouth and hand motion plus grain, not from the build.
- At 4K the worst pair on E6fz is 25-26 (1.64x), and as-delivered has it too (1.63x).
- **Worth Fendi's eyes on the 60-inch:** frames 21-26, 33-35, 44-45.
- Limits: this is a measurement, not a watch-through.

## 3. His detail against the fight plates behind him

Method. Hann-windowed FFT, energy at 0.15 to 0.35 cycles/px over 0.02 to 0.08. Tiles the size of his face crop. Face against background tiles that have real structure, with the 41 px around him excluded. Output frames 1, 14, 27, 40, 53.

| | face / plate (median of tiles) | plate's sharpest 10% vs face |
|---|---|---|
| E6 as delivered, zoom about 1.06 | 1.0, 1.3, 1.3, 1.45, 1.4 | plate much sharper |
| E6fx | same as above | same |
| **E6fz, zoom 2.05 to 2.25** | **1.6, 2.5, 2.6, 3.9, 2.3** | about equal to his face |

Why. The T4 plate is 2160x3870. It has real detail only to about 1080 to 1440 plate pixels (down-up test, an estimate; I did not check the source clip). At 2.25x zoom into a 720 frame, each output pixel covers 1.33 plate pixels, so the plate is enlarged about 1.5x while his face is shrunk about 0.64x. That predicts a 2.3x gap and I measure 2.5x. The plate's few sharp edges (weapons, the rail) are as sharp as he is. The soft part is the dust, stone and robes.

## 4. Your three questions

### a) The yellow scalp: which grade step, and the fix

**Cause (measured on E6fz frames 1, 27, 53, scalp / forehead / cheeks, Lab hue):**

| step | scalp hue | chroma | L |
|---|---|---|---|
| comp (before grade) | 54.6° | 18.7 | 35.7 |
| after `grade_pre` skin warm (da -0.8, db +0.4) | 57.8° | 18.2 | 35.4 |
| **after `FG_GAIN_RGB` (perfmatch v3b)** | **66.5°** | **24.5** | 41.3 |
| camera (not graded) | 52.7° | 18.3 | 41.1 |

- The skin warm step moves hue about 3° and is fine. **The `FG_GAIN_RGB` line moves it 8.7° and raises chroma 35%.**
- It is not a highlight problem. Mean scalp L is 41 out of 100, nothing clips, and a highlight roll-off of the gain changed hue by 0.1°.
- The gain was tuned to land on the ending's approved face colour (77,56,36 = hue 68°, chroma 17, L 25). That face is dark. The scalp is the same hue but much lighter and more chromatic, so on a big bright smooth bald head it reads yellow-tan.
- The luma lift itself is right: the scalp L of 41 matches the camera's 41.
- Option 1 and the camera match within 1 L unit. Only the hue was off.

**Options** (tested on stills, frames 1, 27, 53; scalp hue, scalp-vs-cheek hue gap; face sheet at `scalp_options_sheet_f27.jpg`):

| option | scalp hue | scalp - cheek | verdict |
|---|---|---|---|
| shipped `(1.18, 1.19, 1.03)` | 66.5° | +0.2° | yellow |
| **1. equal gain on the head matte `(1.18, 1.18, 1.18)`** | **57.7°** | -1.5° | **natural, closest to the camera (52.7°), same luma** |
| 2. neutral gain only above the forehead line | 57.9° | -8.4° | scalp and face disagree |
| 3. half-way `(1.18, 1.185, 1.10)` | 62.8° | -0.3° | still yellowish |
| 4. no head gain | 57.8° | -1.8° | too dark (L 35) |
| 5. scalp chroma x0.8, hue kept | 66.5° | n/a | still golden (chroma 19.9) |

**RECOMMENDATION:** option 1, one line: `FG_GAIN_RGB = (1.18, 1.18, 1.18)`, shipped **together with** your sRGB-saturation fix. After it, face hue sits at about 58° against the ending's approved 68°. That is a visible, deliberate departure from the approved ending, so it is Fendi's call (his 4 Dec rule: ask before moving a mismatch). If he wants the ending's exact hue kept, option 3 is the compromise, and it still reads slightly warm.

### b) The fight background is softer than him when pushed in

- **Options:**
  1. **Make it a lens look (RECOMMENDED).** Run the Blender depth pass (`depth4k_d1`, already rendered) into a real defocus on the plate, grading blur by distance so the plate's softness reads as depth of field and the sharp props stay sharp. Matched grain over the plate. $0, local, no AI.
  2. Cap the push on fight-plate shots at about 1.7 to 1.8x, where the gap is about 1.3 to 1.6x. This costs the tight look Fendi asked for.
  3. A sharper plate source (Higgsfield 1080p or higher regenerate). The best look and the only real fix, but it costs credits and is outside this brief.
  4. Plain sharpening of the plate. Not recommended: halos on the dust and robes.
- Never soften him to match. Fendi's rule is no loss of his real pixels.

### c) About 2.2x is the front camera's limit; tighter shots from 6548, 6549, 6550

- **The 2.2x figure is true only for 1080p delivery.** The limit is where his pixels are enlarged. From the fix v2 build report, his scale at 720 is 0.662 at zoom 2.2 (face 115 to 120 px against 181 native):

  | delivery width | 1:1 at zoom (6547) |
  |---|---|
  | 720 (review) | about 3.3x |
  | 1080 | **about 2.2x** |
  | 2160 (4K) | about 1.1x; at 2.2x he is enlarged about 2x |

- A 4K master therefore enlarges his real pixels by about 2x at 2.2x, with Lanczos, no AI. That is acceptable, but it is a choice Fendi should make knowingly.
- **The other cameras are not much closer in pixels.** Measured face width in 4K, face-on frames only (the landmarker fails on turned heads, and 6549 is mostly profile):

  | camera | measured face px | notes |
  |---|---|---|
  | 6547 | 181 | |
  | 6548 | 207 to 218 | chest-up frames; the F-slot "face" frames look about 1.9x bigger in head height, eyeballed from a thumbnail |
  | 6550 | 197 to 238 | |
  | 6549 | not measurable | profile |

  So the gain is about 1.1 to 1.3x face-on, more on 6548's face shots.
- **Options:**
  1. Keep 6547 to 2.2x (1080p) or 3.3x (720 review). It is already in the ladder.
  2. Use 6548 and 6550 for face and chest slots. The plan does this today as labelled raw shots.
  3. Build terrace comps for 6548/6549/6550. This is free, but **only `vps_6547_solved.json` exists**, so each of those cameras needs its own vanishing-point and camera solve first. That is the real blocker, not resolution.
  4. For 4K delivery, accept the 2x Lanczos enlargement of his real pixels. Do not AI-upscale him.

## 5. Reconciliation with fix v2 (native 4K, one resize, ladder to 2.20)

Measured on `meditate_reseq_fixv2_720p` (the nolabel video), 7 slots, 4 frames each, same metrics. Three misdetected frames were dropped (E8 2465, E1 2086, C13 1300).

| | face px at 720 | mid-band | fine-scale | scalp hue / chroma | zoom |
|---|---|---|---|---|---|
| Claude E6fz | 115 | 1.09 | 1.06 | 64.8° / 24.2 | 2.05 to 2.25 |
| **fix v2** (C9, C13, E1, E4, E8, E12) | 103 to 120 | **0.99** | 1.13 to 1.30 (mean 1.21) | **64° / 20.5** | up to 2.20 |
| camera | n/a | 1.0 | 1.0 | 52.7° / 18.3 | |

- **Does your fixed chain match or beat ours? It matches.** Both are at camera level at mid-band (1.09 and 0.99, inside the ±0.07 noise). Fix v2 is about 14% crisper at the finest scale (1.21 against 1.06). That is consistent with no relight in v2, but the metric cannot prove it.
- **Geometry does not conflict.** Both cap at about 2.2x on the comp frame, and his face is 115 to 120 px at 720 in both. Shimmer: v2 is in the same family (E4 and E12 are 2.5 to 3.0x the camera, grain; C13 is 0.72x). The flagged frames sit on piece starts and ends.
- **Fix v2 also has the yellow scalp:** hue 64° against the camera's 53°. Its colour fit targets `graded_d1`, which carries the same gain. So the gain change must go into both: either regrade, or in v2 multiply blue by 1.146 on the head matte.
- **Naming collision:** your E6 (song 2777 to 2829, old order) is not a rebuilt slot in map v5. In the reseq cut that range is cards F2 to F4 and raw 6548 shots, and map v5's slot called "E6" is a raw 6548 piece at 2342. The 15 reseq slots were already rebuilt by the native route, so "rebuild the other 18" is not needed for the reseq if Fendi accepts v2.
- **Real conflicts:**
  1. **Relight.** Your chain keeps it. v2 removed it, so v2's lighting direction does not match the scene. That goes against Fendi's 1 Dec rule that his light should be matched to the scene.
  2. **Route.** Yours goes through Blender (hours of render). v2 is one Python pass (minutes, no Blender).
  3. **Grade target.** v2 fits to `graded_d1`, which came from the buggy skin-grey path plus the yellow gain.

**RECOMMENDATION: unify into one recipe ("native once").**
1. Source: the native 4K take and its alpha.
2. **One** composed Lanczos warp straight to the delivery size, with an INTER_AREA pre-shrink when the scale is under 0.8. That is v2's route. Both chains agree on one resample.
3. Use the Blender card (`Closest`, `--filter 0.3`) only when Blender must carry him (3D cutaways, occlusion). Otherwise skip the render.
4. Relight as a low-frequency ratio only, decided by Fendi. Test first: relight on against off at 4K on one frame, with the mid-band and fine-scale numbers.
5. Grade: your sRGB saturation read plus the equal gain (a, option 1), shipped together. Then re-fit v2's colour to the regraded frames.
6. Plate: depth-based defocus plus matched grain (b, option 1).
7. Intermediates lossless or visually lossless. Both chains stack two lossy encodes, which your finding 5 noted. Neither is measured here.
8. Delivery size sets the zoom cap (c): 2.2x at 1080, 3.3x at 720, about 1.1x at 4K for 1:1.

## 6. Other findings (labelled RECOMMENDATION)
1. Do not mark E6fz approved on numbers alone. Fendi judges on motion, and frames 21-26, 33-35 and 44-45 are the ones to watch.
2. Relight vs fine detail is unresolved. The test in §5, step 4 settles it in minutes.
3. The scalp fix and the background defocus change the look, so Fendi should see one still of each (`scalp_options_sheet_f27.jpg`) before any shot is rebuilt.

## 7. Files and limits
- Stills (box `/workspace/renders_reseq_2026-12-05/pq_review_2026-12-06/`, Mac `pq_review_2026-12-06/view/`):
  - `E6_face_detail_sheet_f27.jpg`: camera, as delivered, fixed same framing, fixed pushed in, frame 27, each at the same face scale;
  - `scalp_options_sheet_f27.jpg`: camera, shipped, equal gain, half-way, scalp chroma, frame 27;
  - `E6fz_f27_him_with_fight_2x.jpg`: him against the fight, one frame.
- Limits: 53 frames, one shot, one performer. The metrics are relative to the camera at the same pixel size. Metric noise is about ±0.07. Plate source resolution is estimated from the image, not from the source clip. Camera sizes for 6548, 6549 and 6550 come from two or more face-on frames, with the F-slot head size eyeballed.
- Nothing here was merged into the render scripts. Protected files untouched: B6, C1, the v4 ending, Meditate ending v4, Hyenas full_v3/v4, P&L, Partnership LOCK_v2c.
