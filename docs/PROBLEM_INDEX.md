# PROBLEM INDEX: symptom → the tool that already fixed it

**Every AVT session sees this file at start.** Fendi, 13 Nov 2026: "the agent
overlooked the notes each time, and then when I pointed it out, the agent found the notes and fixed the issue almost
immediately each time, but I still ended up wasting money in hours."

**The rule:**
1. Before you solve anything visible (flicker, edge, face, mouth, matte, timing, a model choice), find its row here.
2. A row matches → use its tool and setting first, unchanged. No alternatives first. No scratch script for
   something a repo script does.
3. A row's tool fails on this shot → tell Fendi which row, what you measured, and what you want to try, before trying it.
4. **Never** repeat anything in a row's "Never" column. Each one cost money once already.
5. One change per pass. Measure the whole picture, not only the spot you fix: every region, his legs and feet too.
   Look at the final file yourself before posting. A metric must not share thresholds with the fix it judges.
6. A new fix Fendi approves gets a row here in the same PR as the fix.

**Him in a generated place: `PERFORMANCE_SHOT_ORDER.md` first.**

Deep docs: `recipes/README.md`, `recipes/HIS_FACE_IN_ANY_SCENE.md`, `SHOT_RULES.md`, build skill
`avt-music-video-build`.

## Mattes and composites

| Symptom | Use (proven) | Proven on | Never |
|---|---|---|---|
| Him + a creature/prop + a chain or leash in one matte | `matte-video-proxy` (veed) on the put-back, **as delivered**; `composite_over_plate.py` | Hyenas verse (13 Nov); YSL c033 showroom `8a527bab` | RVM + a one-frame SAM mask carried by flow; SAM 2 tracker; "keep what the swap changed" rule (door-frame box, wall between arm and body, frayed chain) |
| A part of him or the creature fades for 1–2 frames | recipe Creature step 5: 1. measure: `matte_stability.py --fg`; 2. frame the failing part out (SHOT_RULES 7) or 3. a plate object in front of it: `composite_over_plate.py --occlude-y Y`; 4. a matte fix only as a test shown to Fendi, `--baseline` printing `added 0` outside its region | c009 v3 `b06b32f9` (occlusion line) | **Holding, freezing, dip-filling or flow-carrying the matte** (YSL c033 room 2: ghost trails; Hyenas v7: legs flickered); a per-frame colour gate; median, choke or re-key ("choking erased the chain") |
| A dark garment fades in and out or stays see-through | if the put-back picture behind it is light: `composite_over_plate.py --key-dark-box x0,y0,x1,y1` (`matte_repair.py`: per frame, adds only dark regions touching him); measure: `matte_stability.py` | Hyenas v6: leg flicker 9.84 → 5.28; Fendi: "Perfect" | a temporal fill; `--solidify-box` alone; cropping the creature out without asking |
| Black blob flashes at a creature's ground contact (floor shadow in the matte) | on Fendi's word: `matte_repair.py --drop-floor-shadow --box …` | Hyenas 35.7 | add-only dark key |
| His outline flashes on every new picture | cadence: `matte_stability.py --fg` prints repeated frames; compositing-only fix: `edge_tween_px 3`, `edge_colour_from_inside_px 1.5`, `edge_choke 0.15`, `wrap 0` (`comp_scene.py`) | c033 room 2 v2 `b2ad4ae6` | per-pixel matte hold, whole-frame hold, optical-flow-carried matte |
| A strip of the take's white wall inside his outline on fast moves | pair matte and picture **frame by frame**; frame counts must match (`matte_stability.py --fg`) | c044, 16 Oct (`pixels.ts pairingFor`) | pairing by clock with header lengths |
| Pale rim / halo round him on a dark plate | edge decontamination (unmix, feather stops at the raw matte), light wrap ≤ 0.15 or 0 | c033 v6 (`lens.wrap` 0.15), `pixels.ts cleanEdges` | wrap 0.5 (pale rim on cap, jaw, shoulders) |
| He looks pasted on a still; the scene is flat, nothing moves | FIRST the still made into VIDEO (`PERFORMANCE_SHOT_ORDER.md` step 3); THEN him over that moving plate | SHOT_RULES 3; c033 showroom | a still JPG plate with a 3 % push-in (Hyenas: "looks 2D … no smoke no glare no lights or tree movement"); a still cut into layers and moved in place of the video (Meditate: eight paid generations) |
| A swapped creature does not move like the animal it replaces | before any put-back: side by side, take vs swap, pose matched frame by frame; reference still in the animal's pose and size, placed where it is | Hyenas (failed) | judging the swap from stills; patching the matte of a swap that already fails this |
| Room motion looks AI-made | Blender: `room_layers.py`, `snow.py`, `room_motion.py`, `comp_scene.py` (5.3) | v9 `436ffebe`, NOT judged | — |

## His face, the put-back and the swap

| Symptom | Use (proven) | Proven on | Never |
|---|---|---|---|
| Face found on few frames | `AVT_HEAD_ZOOM=4` (3 on full body) on `body_only_swap.py` | c033; Hyenas 96/96 | — |
| Doubled cap edge, white line by the ear | `--base swap` re-times by itself (`--retime auto`) | Hyenas 12 Nov | pairing take and swap by the clock alone |
| The old prop still shows (two ropes) | `body_only_swap.py --base swap`: the swap frame is the base | Hyenas 12 Nov | compositing the original him over the swap; cutting the creature out and laying it on the take |
| Cap pulses every ~12 frames | no mp4v intermediate (its GOP pulsed the cap) | c044 v9 `c0619701` | calling it mask jitter |
| Clothes update slower than he moves | `swap_rate.py` interpolates the swap to the source's rate | 24 Oct rule, c033 / c044 | per-frame swaps of the full take |
| Brim or seam flickers | `ring_flicker.py` and `hat_geometry.py` against the original's own numbers | c041 v2 | `AVT_HEAD_FIT=1` (jitter); judging from stills |
| Proof of the put-back | `max \|out-original\| on face/hair/skin: 0` printed; `face_check.py` sheet posted with the clip | every approved swap | posting without the printed 0 |
| A swap window refused | Genjutsu needs ≥ 4 s; cut the window once, the 720p copy and the working copy from the same frames | Hyenas 12 Nov | two separate cuts |
| A light, a train or a fan on his coat smears the swap | keep it out of his frame (build skill §3); gap G1 in `capability/GAPS.md` | YSL headlights, train | promising a fix no tool has |

## His real take in a built plate: `recipes/HIS_TAKE_IN_A_BUILT_PLATE.md` (Meditate shot 1 c16 `51480f42`)

| Symptom | Use (proven) | Never |
|---|---|---|
| The scene looks painted or low-res beside him | step B5 | a look f-stop (f/4); AI upscaling of him |
| He sits like a cut-out (light, size, shadow, slide, finish) | steps B1 to B7; full rows: G | a redraw of his face; a full 4K render per draft |

## Him in generated shots, models

| Symptom | Use (proven) | Proven on | Never |
|---|---|---|---|
| Generated b-roll of him, face not his | recipe F: `montage-shot` with his `character_features` face set + `@Video1` = his real non-rapping footage; re-roll on rejection | c026, c033, c039 ("PERFECT!") | a generated still of him as the face source; text-to-video of him; refusing because he never filmed the action |
| His mouth moves in b-roll | `montage-shot` `mouth: "still"`; check: `mouth_scan.py` | c041–c046 re-renders | generated lip-sync; any face-altering pass |
| A bystander who looks like him talks | `mouth_scan.py`; a talking lookalike is a reject | c013 | posting it "for the record" |
| A still that must look like a photograph | Gemini `gemini-nano-banana-2.1` via `world-still-proxy`, `model` named on every request | YSL plates | Grok (the tool's default is still Grok) |
| Animating a still / clothing on real footage | Seedance (`montage-shot`) / Genjutsu (`dress-clip`) | YSL | `grok-broll-proxy`, any `grok-imagine-video*` |
| Allen's likeness | his photo: clothes-only Gemini edit + `still_face_putback.py`; in a scene: whole head, `AVT_FACE_EXACT` | `34bd95ac`, `077a3515` | the default face mode |
| Generated clip: wrong trousers/shoes | animate a full-figure still; crop after | storm s04 `ca645fd0` | a knees-up still as source |
| He raps while an action is added to his take (a block) | `seedance-2.5-edit`, draft conformed: `recipes/ALTER_ACTION_ON_A_RAPPING_TAKE.md` | IMG_6550, 480p, 4 s ("definitely a pass") | edit wording on `seedance-2.5-reference`; his face laid back on the redraw (warps) |
| Grok is the right tool | Fendi makes it in Grok Imagine, or his words go in `grok_approval` on `avt_call` | 12 Nov | a Grok generation without his words |
| A real photograph of people must come to life (memory photos, him included) | on his word for that job: Grok Imagine by hand in Chrome on his subscription, image-to-video, 1:1, 6 s, 720p. Prompt = "this photograph comes to life as real home video", ONE line of what they naturally do (laugh, nod, lean in, raise a cup), then the feeling ("a celebration of life ... remembered with a smile"), "natural movement, photorealistic real footage, the same people". A face sheet per clip (T7 Partnership `work/tools/allen_clip_qa.py`); tell him which clips show a part the photo hides | Partnership, the 20 Allen photos, 21 Nov: "They work" (prompts and notes: `Grok Ops/AVT/video-directives/partnership/allen_imagine/PROMPTS_USED.md`) | asking for subtle or held poses to protect the faces ("so subtle that it's hard to even notice"); a list of don'ts in the prompt; an action that uncovers a hidden or cropped face without flagging it; a scripted click on the download button; Grok through the AVT proxy |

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
| Treatment reads like a plain rap video | per line ONE impossible event, deadpan, cued to its words (lesson 19) | a literal picture per line; the AI writer's text |
| Colours drift from shot to shot in a cut (reds toward orange, a teal robe toward blue) | build every shot from its raw render and encode ONCE, ffmpeg in and out, `-sws_flags accurate_rnd+full_chroma_int+bicubic`; check the colour offset against the raw renders (Meditate ending build 3, 4 Dec 2026: "It's perfect") | a second OpenCV-read then ffmpeg-encode pass: on the Studio OpenCV reads untagged 720p as BT.709 and ffmpeg writes BT.601, so each pass shifts the colour; grading the drift away |
| A locked shot must stay exactly as it is inside a new cut | copy its packets: cut on its keyframe with the concat demuxer (`inpoint`) and `-c copy`, audio copied too; prove it: decoded frames differ by 0 and the audio md5 is equal | re-encoding it "at high quality" |
| Stalls or doubled frames after a retime | the render's own next frames first; made in-between frames (the `swap_rate.py` setting) only on slow or near-still stretches; count repeats on the final file (41 → 0) | frame repeats; in-between frames on fast action (smeared his arm, ghosted the staff) |
| A prop's colour jumps between generated shots (the cushion) | after the one-encode build, key only the prop, outlines checked off him, ONE fixed hue, chroma and lightness setting per shot, matched to the locked neighbour | per-frame matching (a moving shadow reads as a flash); a key that touches him |
