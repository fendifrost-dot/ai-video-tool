# PROBLEM INDEX: symptom → the tool that already fixed it

**Every AVT session sees this file at start.** Fendi, 13 Nov 2026: "the agent
overlooked the notes each time, and then when I pointed it out, the agent found the notes and fixed the issue almost
immediately each time, but I still ended up wasting money in hours."

**The rule:**
1. Before you solve anything visible (flicker, edge, face, mouth, matte, timing, a model choice), find its row here.
2. A row matches → use its tool and setting first, unchanged. Do not test alternatives first. Do not write a scratch
   script for something a repo script does.
3. A row's tool fails on this shot → tell Fendi which row, what you measured, and what you want to try, before trying it.
4. **Never** repeat anything in a row's "Never" column. Each one cost money once already.
5. One change per pass. Measure the whole picture, not only the spot you are fixing: every region, his legs and feet too.
   Look at the final file yourself before posting it. A metric must not share thresholds with the fix it judges.
6. A new fix Fendi approves gets a row here in the same PR as the fix.

Deep docs: `recipes/README.md`, `recipes/HIS_FACE_IN_ANY_SCENE.md`, `SHOT_RULES.md`, build skill
`.claude/skills/avt-music-video-build/SKILL.md`.

## Mattes and composites

| Symptom | Use (proven) | Proven on | Never |
|---|---|---|---|
| Him + a creature/prop + a chain or leash in one matte | `matte-video-proxy` (veed) on the put-back, **as delivered**; `composite_over_plate.py` | Hyenas verse 0.9–4.9 (13 Nov); YSL c033 showroom `8a527bab` | RVM + a one-frame SAM mask carried by flow; SAM 2 tracker; "keep what the swap changed" rule (door-frame box, wall between arm and body, frayed chain) |
| A part of him or the creature fades for 1–2 frames (legs behind the hyena) | 1. measure: `matte_stability.py alpha.mp4 --fg fg.mp4`; 2. frame the failing part out (SHOT_RULES 7; Hyenas knees-up window `296ffe6c`) or 3. put a plate object in front of it: `composite_over_plate.py --occlude-y Y`; 4. a matte fix only as a test shown to Fendi, `matte_stability.py --baseline` printing `added 0` outside its region | c009 v3 `b06b32f9` (occlusion line); recipe Creature step 5 | **Holding, freezing, dip-filling or flow-carrying the matte** (YSL c033 room 2: ghost trails; Hyenas v7: legs flickered); a per-frame colour gate on the matte; median, choke or re-key ("choking erased the chain") |
| A dark garment fades in and out or stays see-through (his black jeans at the hyena's back) | check the put-back picture behind it; if the wall is light: `composite_over_plate.py --key-dark-box x0,y0,x1,y1` (`matte_repair.py`: per frame, adds only dark regions touching him); measure with `matte_stability.py` | Hyenas v6: leg flicker 9.84 → 5.28; Fendi: "Perfect" | a temporal fill; `--solidify-box` alone; cropping the creature out without asking |
| Black blob flashes at a creature's ground contact (floor shadow in the matte) | on Fendi's word: `matte_repair.py --drop-floor-shadow --box …` | Hyenas 35.7 | add-only dark key |
| His outline flashes on every new picture | cadence: `matte_stability.py --fg` prints repeated frames (24p content in a 59.94 file); compositing-only fix: `edge_tween_px 3`, `edge_colour_from_inside_px 1.5`, `edge_choke 0.15`, `wrap 0` (`scripts/edit/blender/comp_scene.py`) | c033 room 2 v2 `b2ad4ae6` (outline 3.7× → 1.1×) | per-pixel matte hold, whole-frame hold, optical-flow-carried matte |
| A strip of the take's white wall inside his outline on fast moves | pair matte and picture **frame by frame**; frame counts must match (`matte_stability.py --fg`) | c044, 16 Oct (`pixels.ts pairingFor`) | pairing by clock with header lengths |
| Pale rim / halo round him on a dark plate | edge decontamination (unmix, feather stops at the raw matte), light wrap ≤ 0.15 or 0 | c033 v6 (`lens.wrap` 0.15), `pixels.ts cleanEdges` | wrap 0.5 (pale rim on cap, jaw, shoulders) |
| He looks pasted on a still; the scene is flat, nothing moves (smoke, glare, lights, trees) | a BUILT scene: the still split into layers moved in Blender (smoke, light flicker, tree sway, camera parallax), his light following the scene's; `scripts/edit/blender/` | SHOT_RULES 3; c033 showroom | a still JPG plate with a 3 % push-in (Hyenas: "looks 2D … no smoke no glare no lights or tree movement") |
| A swapped creature does not move like the animal it replaces (dog lying, hyena standing) | before any put-back: side by side, take vs swap, pose matched frame by frame; reference still in the animal's pose and size, placed where it is | Hyenas (failed) | judging the swap from stills; patching the matte of a swap that already fails this |
| Room motion looks AI-made | Blender: `room_layers.py`, `snow.py`, `room_motion.py`, `comp_scene.py` (5.3) | v9 `436ffebe`, NOT judged | — |

## His face, the put-back and the swap

| Symptom | Use (proven) | Proven on | Never |
|---|---|---|---|
| Face found on few frames | `AVT_HEAD_ZOOM=4` (3 on full body) on `body_only_swap.py` | c033; Hyenas 96/96 (2/96 without) | — |
| Doubled cap edge, white line by the ear (swap-base put-back) | `--base swap` re-times by itself (`--retime auto`) | Hyenas 12 Nov | pairing take and swap by the clock alone |
| The old prop still shows (two ropes) | `body_only_swap.py --base swap`: the swap frame is the base | Hyenas 12 Nov | compositing the original him over the swap; cutting the creature out and laying it on the take |
| Cap pulses every ~12 frames | no mp4v intermediate (its GOP pulsed the cap) | c044 v9 `c0619701` | calling it mask jitter |
| Clothes update slower than he moves | `swap_rate.py` interpolates the swap to the source's rate (inside the put-back) | 24 Oct rule, c033 / c044 | per-frame swaps of the full take |
| Brim or seam flickers | `ring_flicker.py` and `hat_geometry.py` against the original's own numbers | c041 v2 | `AVT_HEAD_FIT=1` (2–6 px jitter); judging from stills |
| Proof of the put-back | `max \|out-original\| on face/hair/skin: 0` printed; `face_check.py` sheet posted with the clip | every approved swap | posting without the printed 0 |
| A swap window refused | Genjutsu needs ≥ 4 s; cut the window once, the 720p copy and the working copy from the same frames | Hyenas 12 Nov | two separate cuts (frames drift) |
| A light, a train or a fan on his coat smears the swap | keep it out of his frame (build skill §3); gap G1 in `capability/GAPS.md` | YSL headlights, train | promising a fix no tool has |

## His real take in a built plate (his light and colour ARE matched to the plate: Fendi, 1 Dec 2026)

Page: `recipes/HIS_TAKE_IN_A_BUILT_PLATE.md`. Proven on one shot: Meditate shot 1 c16 `51480f42`, locked 3 Dec 2026.

| Symptom | Use (proven) | Proven on | Never |
|---|---|---|---|
| The scene's people and props look painted, or a different resolution from him, on a large screen ("a blend of real and water color painted images") | 1. lens blur from the camera that shot him (f/11 for his phone in `comp_scene.py`'s model); 2. list every scene source's pixel size against 4K; 3. moving people: detail from the sharpest still carried by the video's motion (`carry_still.py`); 4. near/far cut redrawn on their outlines (`refine_near.py`, relief `--step 1`); 5. native 4K crops of scene and him side by side before posting | Meditate c16: back monks 1.45 → 2.82, rack blades 1.40 → 2.21, him unchanged; "from my eye this is ready" | a depth-of-field number chosen as a look (f/4); judging at phone size; AI upscaling of him or the composite |
| He sits on the plate like a cut-out: his light, shade or size do not belong | read the plate first (sun direction, shadow density, colours, black level, sharpness, human scale); relight HIS OWN pixels by plate light / room light with Beeble normals (`relight_plate.py`), exposure set on his face; size from the plate's people (0.9 × here); lips ≥ 0.95 at zero offset and the face sheet after | Meditate c13f / c16: lips 0.957, face 192/192, no flicker added | lifting his blacks or adding haze unmeasured; softening him; relighting to a scene light built to equal his room; a redraw of his face; a darker, cooler front than the reviewed look without his word (c14, dropped) |
| His shadow reads as not touching, or hooked | caster = his folded card + the cushion box, sun and sky rendered apart, baked into the plate's floor (`layers_from_plate.py --shadow-dir`), a contact line along the foot (`shadow_finish.py`) | Meditate c13 → c16 | one flat card at one distance; one even grey with no contact line; hand-painted shadow |
| He seems to slide on the floor during a camera move | measure before re-tracking: `foot_lock.py` (his matte's foot) + `stone_follow.py` (stone pre-warped by the floor plane), proof picture `lock_proof.py` | Meditate: about 1 px between them at 4K | reading a raw patch track as slide (it is the floor's perspective stretch); "stabilise + one push-in" (removes the parallax) |
| The finish looks processed | ONE finish: composite, depth of field, wrap ≤ 0.15, then one film grain at his take's reading; keep the pre-grain composite for any later look pass | Meditate c12 → c16 | compositor grain plus `lens_look.py` plus a grain pass; a second grain over a grained file |
| A draft needs his eye | a small copy in AVT Review (`recipes/EFFECTS_PREVIEW.md`) + three to five native 4K stills; one full 4K render on his word | Fendi, 3 Dec: "we need to find a better way to create viewable clips without rendering so much" | a full 4K render per draft (seven of them filled the Studio's disk) |

## Him in generated shots, models

| Symptom | Use (proven) | Proven on | Never |
|---|---|---|---|
| Generated b-roll of him, face not his | recipe F: `montage-shot` with his `character_features` face set + `@Video1` = his real non-rapping footage; re-roll on rejection | c026 `081a4ddf`, c033 `20b8c185`, c039 `d90d6f29` ("PERFECT!") | a generated still of him as the face source; text-to-video of him; refusing because he never filmed the action |
| His mouth moves in b-roll | `montage-shot` `mouth: "still"`; check with `mouth_scan.py` | c041–c046 re-renders | generated lip-sync; any face-altering pass |
| A bystander who looks like him talks | `mouth_scan.py`; a talking lookalike is a reject | c013 | posting it "for the record" |
| A still that must look like a photograph | Gemini `gemini-nano-banana-2.1` via `world-still-proxy`, `model` named on every request | YSL plates | Grok (the tool's default is still Grok) |
| Animating a still / clothing on real footage | Seedance (`montage-shot`) / Genjutsu (`dress-clip`) | YSL | `grok-broll-proxy`, any `grok-imagine-video*` |
| Allen's likeness | his photo: clothes-only Gemini edit + `still_face_putback.py`; in a scene: whole head, `AVT_FACE_EXACT` | `34bd95ac`, `077a3515` | the default face mode |
| Generated clip: wrong trousers/shoes | animate a full-figure still; crop after | storm s04 `ca645fd0` | a knees-up still as source |
| He raps while an action is added to his take (a block) | `seedance-2.5-edit`, draft conformed (7 % fast): `recipes/ALTER_ACTION_ON_A_RAPPING_TAKE.md` | IMG_6550, 480p, 4 s ("definitely a pass") | edit wording on `seedance-2.5-reference`; his face laid back on the redraw (warps) |
| Grok is the right tool | Fendi makes it in Grok Imagine, or his words go in `grok_approval` on `avt_call` | 12 Nov | a Grok generation without his words |

## The build

| Symptom | Use (proven) | Never |
|---|---|---|
| Unwanted people or props in a shot | one clean plate per scene, the cast only in cutaways (lesson 4) | re-rolling the prompt |
| Shots in one outfit look the same | vary lens, distance, side, action at storyboard time (lesson 5) | more rolls |
| Times disagree between people | write both clocks, song and file (lesson 3) | one unlabeled time |
| A beat Fendi loved never reached the screen | a slot holds one beat; name the beat per slot (lesson 2) | a 4 s render in a short slot |
| A scrapped stretch came back | demote its primaries the same hour (lesson 1) | listing it again |
| A delivered cut is "done" | verify the file (skill §6): frames, audio, PSNR, mouth scan | trusting the cutter's claims |
| A decision lives in an open PR | merge it (lesson 15) | starting from `main` without it |
| Treatment reads like a plain rap video | per line ONE impossible event, deadpan, cued to its words (`research/references/THUGGPAPI_*.md`, lesson 19) | a literal picture per line; the AI writer's text |
