# His real take in a built plate: what made Meditate shot 1 right, and the steps for the next shot

**Status: proven on ONE shot.** Meditate shot 1 (board c004, camera-map S06), his take IMG_6547 on the monastery
terrace with a crane move, version c16. Locked as is by Fendi on 3 Dec 2026 (AVT asset `51480f42`, 8 s, 2160x3840,
song 16.886 to 24.886 s). A second shot on a different plate has not been run; treat every number below as that
shot's value, and re-read the plate (step 1) for a new one.

Fendi's words on it: 3 Dec, "from my eye this is ready"; then "we won't touch the ears of the monk let's move
forward." His team's three reviews (Director, Claudia, a measured review) all said lock as is.

The rule this recipe runs under (Fendi, 1 Dec 2026): "We SHOULD adjust MY lighting and color to match the scene,
not just the scene's light." Still protected: "my identity, real mouth and performance stay intact (mouth sync
matches the take and my face is clearly me), don't move cuts or the song audio, keep it photoreal, and grain is one
global pass at the end."

Where this sits: it is step E2 of the order of steps for a shot with him in a generated place (his take in a 3D
build with the moving plate as its room), taken to a finished shot. That order is `docs/PERFORMANCE_SHOT_ORDER.md`,
which arrives with PR #557 (open on 3 Dec 2026). Scene rules: `docs/SHOT_RULES.md`. Problems already solved:
`docs/PROBLEM_INDEX.md`.

---

## A. What made the shot right

Ten things, in the order they mattered. Labels: VERIFIED = measured on the files, DECISION = Fendi's or his
Director's call, OBSERVED = a reviewer's eye. The reviewers' findings are as summarised in the team's handoff of
3 Dec (`docs/handoffs/HANDOFF_MEDITATE_AFTER_C16_LOCK_2026-12-03.md`); the review files themselves are on the
team's box and were not read for this page.

1. **The scene was built to his clip, not the other way round.** His take fixed the camera: height, lens, distance,
   light direction. The plate was made to that camera, split into layers, and he and the floor are rendered by the
   same 3D camera, so the crane move gives real parallax and he cannot slide. VERIFIED: his cushion's foot stays
   within 2.4 px of the move and the stone under it within 2.8 px, same sign per frame (about 1 px between them at
   4K, 192 frames).

2. **Every target was read off the plate, not chosen.** Sun direction, shadow density, shadow edge, sky and bounce
   colour, black level, sharpness, human scale: each was measured on the plate's own people and shadows before any
   change to him (step 1). Where a proposed fix measured the wrong way it was left out (section D). This is why
   the list of things NOT done is as long as the list of things done.

3. **His own pixels were relit to the plate's light. Nothing was redrawn.** Each pixel is multiplied by (the
   plate's light on that surface / his room's light on it), one smooth number per pixel and channel, in linear
   light, using Beeble normals for his shape. The sun is behind him, so his lap, hands and forearms fall out of the
   sun and a thin warm edge sits on his head and shoulders. VERIFIED: lips against the take 0.957 at zero offset
   over 192 frames (0.685 to 0.760 one frame either side), face found on 192 of 192, head flicker 0.379 relit
   against 0.363 as shot.

4. **He is the size the plate's people say he should be: 0.9 x.** VERIFIED: the monks' crown height was 0.72 of
   the horizon's height above the floor and his was 0.92, so he read 10 to 15 % big. He and the cushion shrink
   together about one floor point under the cushion. 0.9 is his number (DECISION).

5. **His shadow is cast by his own shape and baked into the floor.** The caster is his folded card (cushion
   upright, legs sloping, body upright) plus the cushion box, lit by the plate's sun direction; the result is
   multiplied into the plate's stone so it travels with the stone. A darker contact line runs along the cushion's
   foot. The density and softness that locked are his Director's look (DECISION: sun 4 degrees wide, shadow at
   0.28 of lit), not the plate's own harder reading (0.12 to 0.17).

6. **The scene was brought up to his sharpness.** This was the last change and the one he caught himself, on a
   60 inch screen: "the monks actually look like animated figures ... a blend of real and water color painted
   images", and the racks "don't look like the same resolution". VERIFIED causes: the scene's sources were smaller
   than his 4K take (still 1536 px wide enlarged 1.41 x, generated video 1080p enlarged 2 x), and the lens blur was
   a look number (f/4, about 2.2 x the blur his phone gives at that distance). Two fixes, nothing done to him:
   - the lens blur set from the camera that shot him (f/11 in `comp_scene.py`'s model; his phone is about f/9);
   - the moving people's fine detail taken from the sharpest still and carried by the video's own motion, with the
     video's pixels kept wherever the pose leaves the still (a bow).
   VERIFIED at frame 96, fine detail before to after: back monks 1.45 to 2.82, left monk 1.61 to 3.18, rack blades
   1.40 to 2.21, stone 2.76 to 2.77, his robe 2.03 to 2.33. The team's measured review: 1.9 to 2.3 x on monks,
   racks and weapons, him unchanged.

7. **The plate is alive.** A Seedance video of the approved still (monks breathe, bow, flags move), plus a sky
   that drifts: VERIFIED clouds move 12 to 13 px by frame 120 and 14 to 20 px by frame 192 while the ridge stays
   at 0. A still plate with only him moving is SHOT_RULES 3.

8. **One finish, once.** Composite, depth of field, edge treatment, light wrap 0.15, then ONE moving film grain
   over the whole frame at his take's own grain reading, then the encode. The compositor's own grain is off and no
   lens-look pass runs after it. Stacked finishes were what made earlier versions read as processed.

9. **Colour: only what the plate asked for.** Saturation cut 20 % on his loudest pixels only (robe, cushion), not
   skin; the cushion's edge feathered 2 px and its red a further 15 % down (DECISION, Director).

10. **He judged it at the size it will be watched.** Phone-size previews hid item 6 for five versions. The check
    that found it was his eye on a large screen and a native 4K crop of the scene's people beside him.

What the reviewers said made it work (OBSERVED): it reads as one photograph at speed; leftover flaws only show on
zoomed stills; the sharper stone behind his head in the last three seconds reads as natural depth.

---

## B. The steps for a new shot

Paths on the Mac Studio: `N=/Users/workhard/avt_work/meditate_2026-11-26`, `PY=~/.avt-venv/bin/python -I`,
Blender 5.3 `-b --factory-startup -P`. **The scripts named here are in `$N/integrate`, `$N/him` and `$N/terrace` on
the Studio, not in this repo yet**, and several carry this shot's sizes (2160x3840, the monks' five boxes). Moving
them into `scripts/edit/` with the sizes as parameters is open work.

Everything is $0 except the Beeble passes in step 0. Tick each step in chat with its evidence; a paid step waits
for Fendi's word.

### 0. What must exist first

| Thing | From |
|---|---|
| His take cut to the shot on the song (both clocks written), matte, placed 4K frames with straight alpha | the shot's earlier steps (`level_and_place.py`) |
| The plate: an approved photoreal still made to his camera, then the still made into video without him | the order of steps (PR #557), steps 1 to 3 |
| The scene as layers with a camera match, the video plate registered to it, and a box model of its light | `terrace_set2.py`, `terrace_layout2.py` |
| Beeble "VFX Passes", Normal + Alpha, for every frame of the shot | app.beeble.ai on his plan, a native-size crop of the take. Credits: about 1 per 3 frames at this crop. Quote first |
| Take to placed mapping, a homography fitted on his own pixels (SIFT + RANSAC, 0.1 px) | `take_to_placed_H.npy` |

Beeble's depth pass is not usable for his shape (about 13 cm deep for all of him). His shape is the folded card.
To extend a shot that already has passes for its first seconds, run only the missing frames plus 24 shared frames
with the same crop and encode, then cross-fade the two runs' ratios over the shared frames (`join_ratio.py`); two
runs of the same frames differed by about 1.5 % here, enough to show as a step.

### 1. Read the plate (once per plate, about 20 minutes)

One scene frame at his exposure, in linear light. Write every number in the shot's notes.

| What | How | Meditate terrace |
|---|---|---|
| Sun direction | a standing thing's shadow on the floor: direction, and length / height | 15 degrees right of straight behind, 50 degrees up |
| Shadow density | stone in shadow / lit stone beside it | 0.12 to 0.17 of lit (sun = 6.7 x the sky) |
| Shadow edge | width in px | 1 to 3 px: hard sun |
| Sky, sun, bounce colour | shadow / lit per channel = sky; lit - shadow = sun; lit stone = bounce | sky B,G,R 1.10, 1.00, 0.95 |
| Shade on people | a plate person's sunlit crown / shaded face | 6.5 x, bounce strength 0.20 |
| Black level near him | 1 % point of the scene at his depth against his (`measure_plate.py`) | scene 2 levels, him 5: no black lift, no haze |
| Sharpness | edge width on a no-grain lay-over (`edge_width.py`) | scene 0.69 px, him 0.74 px: no softening of him |
| Colourfulness | saturation of his loudest garment against the plate's | robe 0.95 against 0.85 to 0.90: cut 20 % on saturated pixels |
| Human scale | a plate person's crown height / horizon height above the floor, against his | 0.72 against 0.92: 0.9 x |
| Is the sky moving | phase correlation of a sky crop, first against last frame | 0.00 px: add drift |
| **Scene source sizes** | every source's pixel size against 4K | still x 1.41, video x 2: both need step 5 |

### 2. Size and seat

`terrace_set2.py --fg-scale "0.9,<one floor point under the cushion's centre>"` with the card folded as measured
(`--fg-fold`, `--fg-foot`). He and the cushion scale together about that floor point. Then measure, do not assume:
`foot_lock.py` (the cushion's foot from his MATTE against the move) and `stone_follow.py` (the stone's own texture,
pre-warped by the floor plane). Pass: the two agree within 2 px at 4K. A raw, un-warped patch track reads 4 to 9 px
of "slide" that is only the floor's perspective stretch as the crane rises; `lock_proof.py` makes the picture that
settles it.

### 3. His shadow

Light model with sky and sun rendered apart (`render_parts2.sh` / `render_sun4.sh`), caster = his folded card plus
the cushion box at the same 0.9 scale. `shadow_ratio_parts.py --k` sets the density; `shadow_finish.py` adds the
contact line along the cushion's foot; `layers_from_plate.py --shadow-dir` bakes it into the plate's floor.
Locked values on this shot: sun 4 degrees wide, `--k 2.41` (0.28 of lit), contact line about 10 px at 4K.
Start a new shot from the plate's own reading and soften only on his or his Director's word.

### 4. Relight and grade him

```
relight_plate.py <room light model> <Beeble passes> <take frames> <placed frames> take_to_placed_H.npy fold_dump.npy <first> <last> <out>
      --sun <plate's> --ratio 6.7 --bounce 0.20 --face 0.85 --rim 1.0 --rim-px 5 --rim-dir 0.5,0.77 --sun-colour 0.85,1.0,1.14
apply_grade_placed.py <out> <placed frames> take_to_placed_H.npy <new placed dir> <first> <last> --sat 0.8 --pillow-soft 2.0 --pillow-sat 0.85
```

- The exposure is set on his face: the ratio's median on his shaded face is `--face`.
- He shades himself: a pixel is in shade when the ray to the sun passes through his upright body.
- The ratio rolls off softly (0.40 to 2.6), never cut flat. `--sat` touches only pixels above 0.55 saturation.
- Read `stats.csv`: the face ratio constant, the largest frame-to-frame step of the median under 0.01.
- The matte is untouched and no pixel of his face is redrawn.

### 5. Bring the scene to his sharpness

Two causes, two fixes. The scene's sources are smaller than his 4K take: read in step 1, fixed here. The lens blur
was a look number: it is set from the camera that shot him in step 7 (argument 3). Nothing here is done to him, and
nothing is an AI upscale, of him or of the composite. Judge it on native 4K crops of the scene's people beside him,
never at phone size.

1. For people who move in the plate: `carry_still.py <registered plate in> <out> 1 N --smooth 2`. It fetches the
   sharp still's pixels through optical flow (frame to still) where the fetch explains the frame, keeps the frame's
   own coarse colour (the video's light on a moving person), and leaves the video's pixels elsewhere. It prints the
   carried share per frame. Only inside the people's outlines; stone, railing and sky stay byte for byte.
2. `refine_near.py <layers in> <layers out>`: the cut between near things and the far card redrawn along the
   people's own outlines, and small "near" islands (a single flag) sent back to the far card. Render the relief
   with `--step 1`. A sharper lens shows every cut error the old blur hid.
3. Look at 2-frame strips across each pose change (a bow) for a pop.

### 6. Scene pass and sky

`cloud_drift.py` on the far card (about 20 px per 192 frames above a line in clear sky), then
`terrace_set2.py --layers <layers>` for the scene with his baked shadow. Check on the far frames that a CLOUD patch
moved and the ridge did not.

### 7. Finish once

`finish_integrate.sh <tag> <scene dir> 11 <depth dir> <his pass dir> <N> <face sheet seconds> 0.15 0 1.7`

Argument 3 is the f-stop: **the camera that shot him, never a look number** (11 for his phone). Edge settings from
PROBLEM_INDEX (`edge_tween_px 6`, `edge_colour_from_inside_px 3.0` at 4K), light wrap 0.15 and never above, his
softening 0, compositor grain 0, no `lens_look.py`, then one film grain (`film_grain.py --strength 1.7
--vignette 0.15`; 1.7 is his take's own grain reading). Keep the pre-grain composite (`comp_<tag>.mp4`): a look
pass over a longer cut starts from it, never from the grained file.

### 8. Checks on the finished file, before posting

`checks_full.sh <tag> <N> <reference clip> <placed frames> <scene dir>` runs the measured ones.

| Check | Tool | Pass |
|---|---|---|
| Face is him | `face_check.py` sheet, on a 2x head crop when his face is under about 96 px | Fendi's eye |
| Lips | `mouth_scan.py` on the 2x head crop, correlation with the take's | at least 0.95, peak at zero offset |
| No flicker added | frame-to-frame change of his head, relit against as shot, no grain | not higher |
| Floor lock | `foot_lock.py` + `stone_follow.py` | within 2 px of each other at 4K |
| Sky | a cloud patch, first against last frame | moved; ridge did not |
| Joins | brightness step at each join of two pass sets | no step |
| Scene sharpness | fine detail (mean abs of gray minus its 1.5 px blur) of scene people and props beside him, native 4K crops | in his range; named in the post |
| Whole frame at native size | frames 1, middle, last; his legs and the cushion's edge too | looked at, said so; defects named |
| SHOT_RULES | `docs/SHOT_RULES.md` | each rule named in the post |

The agent reads frames and cannot play video: say so in the post.

### 9. Show him without a full render per draft

Seven full 4K versions of this shot were rendered and posted as files (about 40 minutes and 14 GB each). Do not
repeat that. Per draft: a small copy filed in AVT (`docs/recipes/EFFECTS_PREVIEW.md`), which he watches in Review
over the song, plus three to five native 4K stills for sharpness and for how he sits in the scene. One full 4K
render when he says the draft is right. Clear a version's intermediate frames after its checks pass; keep its
settings files. The small-size mode of this chain is not built yet.

---

## C. Left out on purpose (measured)

| Proposed | Measured | Decision |
|---|---|---|
| Lift his blacks, 3 to 5 % haze over him | the plate's blacks at his distance are deeper than his (2 against 5 levels) | not done |
| Soften him 0.5 to 0.8 px | scene edges 0.69 px, his 0.74 px | not done |
| A separate contrast step | after the relight his range follows the plate's sun and shade | not done |
| Remove the softbox in his glasses | at 3x a faint pale veil, no softbox shape | left as shot: any change sits on his eyes |
| Planar-track the floor and parent him | he and the floor are one 3D render; slide about 1 px | not needed |
| Regenerate the plate at 1 m eye height | the horizon matches; what was off was the people's size | fixed by 0.9 x |
| Tilt the cushion | its top has no pixels in the take | not done: that is generating a prop he sits on |

## D. Tried and dropped

| Tried | Result |
|---|---|
| c14: shadow at 0.54 of lit, his front 0.57 stop darker and cooler, dust on the cushion's edge | Fendi, 2 Dec: "the reviewed looks better to me honestly". Dropped |
| f/4 depth of field as a look | the scene read as painted beside him on a large screen. Use his camera's f-stop |
| The plate's own hard shadow (sun 1.5 degrees, 0.16 of lit, no contact line) | read as "not touching": one even grey, and the cushion box's dark floor showed as a slab |
| Relighting him to a scene light that was built to equal his room | under 10 % change, for nothing |
| "Hold his mean brightness" as the exposure rule; bounce 0.35 to 0.45 | dull body, the face the brightest thing |
| One flat card at one distance as the shadow caster | a gap of light between card and cushion: a hooked shadow |
| Three $0 attempts at the right-edge monks' pale patch (the first: his sheet widened to everywhere he is in the clip) | each was worse; the patch stays |
| His original face laid back on a redraw; a mouth generated from audio | never (CLAUDE.md) |

## E. Known leftovers on the locked file (do not fix without his word)

Right-edge monks' pale forehead patch and lap line (about frame 96); pale see-through rectangles on the floor by
the left rack's foot (frames 20 to 96, in the approved still); two white specks at the bowing monk's ears (frames
16 to 26, in the generated video; Fendi: "we won't touch the ears of the monk"); soft prayer flags; a diagonal seam
in the floor texture left of the right-edge monks; the cushion's front-right contact (frames 1 to 100); slightly
hard teeth at frames 156, 170 and 192 (his pixels). The bows (frames about 16 to 60) stay the video's softer
pixels by design.

## F. Records

- Locked file: AVT asset `51480f42-a8ec-4f5b-8f7e-d1b253e75a7e`, sha256 `be1196b409d395ab53169a400fab4a3b339ad6bebaeb03c49edd56e617319e63`.
- Review handoffs: `docs/handoffs/HANDOFF_MEDITATE_SHOT1_C13F_REVIEW_2026-12-02.md`, `docs/handoffs/HANDOFF_MEDITATE_SHOT1_C16_REVIEW_2026-12-03.md`, `docs/handoffs/HANDOFF_MEDITATE_AFTER_C16_LOCK_2026-12-03.md`.
- Run notes and ledger (not in the repo): T7 `_avt_work/meditate_2026-11-26/HANDOFF_SHOT1_BUILT_2026-11-27.md` sections 69 to 86, and `LEDGER_MEDITATE_2026-11-26.md`.
- No media of him or the song is in this repo.

## G. Symptom to fix: the problem index rows in full

`docs/PROBLEM_INDEX.md` is printed whole at every session start and has a hard size limit (hook output under 9,500
characters), so it carries two short rows for this page. These are the six rows as first written on 3 Dec 2026, with
every "Never". The index cites this page's steps as B1 to B9: section B, steps 1 to 9. The scripts named here that
are not in the repo yet are on the Mac Studio (see the top of section B).

His light and colour ARE matched to the plate (Fendi, 1 Dec 2026; his words are at the top of this page). Proven on
one shot: Meditate shot 1 c16 `51480f42`, locked 3 Dec 2026.

| Symptom | Use (proven) | Proven on | Never |
|---|---|---|---|
| The scene's people and props look painted, or a different resolution from him, on a large screen ("a blend of real and water color painted images") | 1. lens blur from the camera that shot him (f/11 for his phone in `comp_scene.py`'s model); 2. list every scene source's pixel size against 4K; 3. moving people: detail from the sharpest still carried by the video's motion (`carry_still.py`); 4. near/far cut redrawn on their outlines (`refine_near.py`, relief `--step 1`); 5. native 4K crops of scene and him side by side before posting | Meditate c16: back monks 1.45 → 2.82, rack blades 1.40 → 2.21, him unchanged; "from my eye this is ready" | a depth-of-field number chosen as a look (f/4); judging at phone size; AI upscaling of him or the composite |
| He sits on the plate like a cut-out: his light, shade or size do not belong | read the plate first (sun direction, shadow density, colours, black level, sharpness, human scale); relight HIS OWN pixels by plate light / room light with Beeble normals (`relight_plate.py`), exposure set on his face; size from the plate's people (0.9 × here); lips ≥ 0.95 at zero offset and the face sheet after | Meditate c13f / c16: lips 0.957, face 192/192, no flicker added | lifting his blacks or adding haze unmeasured; softening him; relighting to a scene light built to equal his room; a redraw of his face; a darker, cooler front than the reviewed look without his word (c14, dropped) |
| His shadow reads as not touching, or hooked | caster = his folded card + the cushion box, sun and sky rendered apart, baked into the plate's floor (`layers_from_plate.py --shadow-dir`), a contact line along the foot (`shadow_finish.py`) | Meditate c13 → c16 | one flat card at one distance; one even grey with no contact line; hand-painted shadow |
| He seems to slide on the floor during a camera move | measure before re-tracking: `foot_lock.py` (his matte's foot) + `stone_follow.py` (stone pre-warped by the floor plane), proof picture `lock_proof.py` | Meditate: about 1 px between them at 4K | reading a raw patch track as slide (it is the floor's perspective stretch); "stabilise + one push-in" (removes the parallax) |
| The finish looks processed | ONE finish: composite, depth of field, wrap ≤ 0.15, then one film grain at his take's reading; keep the pre-grain composite for any later look pass | Meditate c12 → c16 | compositor grain plus `lens_look.py` plus a grain pass; a second grain over a grained file |
| A draft needs his eye | a small copy in AVT Review (`recipes/EFFECTS_PREVIEW.md`) + three to five native 4K stills; one full 4K render on his word | Fendi, 3 Dec: "we need to find a better way to create viewable clips without rendering so much" | a full 4K render per draft (seven of them filled the Studio's disk) |
