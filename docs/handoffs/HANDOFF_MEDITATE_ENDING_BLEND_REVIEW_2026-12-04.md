# HANDOFF: Meditate ending, can the last shot be blended to the generated shots' realism? For Grokbot's review (4 Dec 2026)

For: Grokbot. Fendi, 4 Dec 2026: "I want grok bot to look at it to see if the ending can be belended to match the
realism of the generated clip".

His words earlier the same day, on the joined ending: "theres a clear quality difference from the sitting to the
standing what's going on with that?" and "the standing shots look better though and more realistic". He then had the
freeze and the eyes-open shot generated ("Yes, generate them"; "have the ninjas in super slow mo instead of just fully
still because we don't want it to look like a picture").

What it is: the last 21 seconds of the video. Every shot in it is now generated through recipe F (`montage-shot`,
Seedance, 720p) **except the last one, Y2**, which is his real take IMG_6547 placed in a built plate
(`docs/recipes/HIS_TAKE_IN_A_BUILT_PLATE.md`, the method of the locked shot c16). Y2 is the shot under review. This
handoff asks for a judgment and a recommendation, not for new work.

The builder reads frames and cannot play video or hear the song. **Nobody has judged the ending in motion yet.**

Clocks: the clip starts at song 2:16.88 (song frame 3285 at 24 fps). `clip = song - 136.875 s`.

## 1. Where to look

**The clip to judge:** `ending_v2_generated_freeze_with_song_720p.mp4` (Fendi uploads it; 720x1280, 507 frames,
21.125 s, with the song; sha256 starts `91e4df95736f8401`).

| Clip (s) | Song | Clip frames | What is on screen | Made how |
|---|---|---|---|---|
| 0.00-2.17 | 2:16.88-2:19.04 | 1-52 | Z1, the freeze: he sits eyes closed, eight men attack in slow motion | generated (clip ZF re-roll 1) |
| 2.17-3.29 | 2:19.04-2:20.17 | 53-79 | Z2: close on him, his eyes open | generated (same clip, second scene) |
| 3.29-19.63 | 2:20.17-2:36.50 | 80-471 | X1-X7 and Y1: the fight and the walk back to the cushion | generated (seven hit clips and the walk back) |
| 19.63-21.13 | 2:36.50-2:38.00 | 472-507 | **Y2, the last "Meditate": his real take in the built plate** | composite, draft 1 |

| File (Fendi uploads) | What it is |
|---|---|
| `ending_v2_four_frames_A-D_720p.jpg` | Four frames side by side: A freeze, B eyes open, C the last generated frame before the cut (song frame 3755), D Y2 |
| `last_shot_Y2_d1_song_phone.mp4` | Y2 alone at 2160x3840, 36 frames, with the song |
| `last_shot_Y2_d1_frame19_native4k.jpg` | Y2 at native 4K, mouth closed |
| `last_shot_Y2_d1_frame07_mouth_open_native4k.jpg` | Y2 at native 4K while he says the word |
| `freeze_generated_ZF_reroll1_720p.mp4` | The generated freeze clip whole (4 s, no sound): the look to match |
| `walk_back_generated_HW_720p.mp4` | The generated walk back whole (4 s, no sound): him seated on the cushion among the men down, the frames right before Y2 |
| `grade_test_on_the_old_freeze_composite_A-D.jpg` | One-frame test from earlier today on the old composite freeze (same method as Y2): A as built, B the place brightened, C the place and him brightened, D a fight frame |

Also in AVT: project Meditate `295ebf3f-3d92-449c-be13-e2b0f8b3fbc3`, Review, section `ending_z1_to_y2` version 2
(asset `edf39b87`), `zf_freeze_eyes_open_generated` version 1 (asset `40e9cafc`), `y2_last_meditate` version 1 (asset
`9af0894e`). Everything is on the Mac Studio under
`/Users/workhard/avt_work/meditate_2026-11-26/review_ending_blend_2026-12-04/` (with `MANIFEST.txt`).

## 2. Why Y2 was not simply generated like the rest

**He says the last "Meditate" in Y2.** His lips are open on clip frames 474-485 (the first 0.6 s of the shot; lip gap
0.07 to 0.13 of his face width in the take), then closed with his eyes closed to the end (VERIFIED,
`y2/mouth_head2x_take.csv`). Recipe F makes him with his mouth at rest only: a generated mouth on a lyric is ruled out
(`docs/SHOT_RULES.md` rule 1). So Y2 as mapped needs his real mouth, which is why it is still a composite.

## 3. The questions, in order

**Q1. Can Y2 be blended to the generated shots with a grade and finish alone ($0)?** Judge at the cut at 19.63 s and on
frames C and D. Section 4 lists what was measured to differ. If yes: name the levers, in the order you would pull them
(one change per pass). If no: say what would still give it away after a grade.

**Q2. If a grade is not enough, which route?** These are the ones the builder knows; say which, or name another.

| Route | What it is | Cost | Known limit |
|---|---|---|---|
| A. Grade and finish Y2 | the place lifted and its sky made blue, his dimming and colour cut taken back, the grain and sharpness brought to the generated clips' | $0 | the camera stays a locked phone frame with everything sharp; the men down are a 1080p plate |
| B. Video edit of the finished Y2 | `seedance-2.5-edit` over the finished composite, as in `docs/recipes/ALTER_ACTION_ON_A_RAPPING_TAKE.md` | paid, one 4 s send | passed once only (4 s, 480p; Fendi: "the face redraw as generated looked clean. That's definitely a pass", "the timing of the wording in the lip sync was accurate"); Y2 is 1.5 s, so it needs a longer window around it; his face laid back onto a redraw failed ("The face was warping on clip 3") |
| C. Generate Y2 with his mouth at rest | recipe F like the freeze; the word is heard while he sits eyes closed, lips shut | 28 credits a send | changes the map: his mouth no longer says the last word. Fendi's call, not ours |
| D. Start Y2 after the word | the walk back (generated) runs 0.6 s longer and Y2 begins with his mouth already closed, or is dropped | $0 or one send | moves a cut point; Fendi's call |

**Q3. The cut into Y2 at 19.63 s (frame C to frame D).** C is a high, wide view of him seated among the men down; D is
the front camera at seated height. Does the cut read, with the look as it is now and with the look matched?

**Q4. Two joins earlier in the clip** (secondary; say pass or fail only):
- 3.29 s, Z2 into X1: Z2 is chest up; X1 opens on his whole body rising. And the cushion is decorated with gold in Z1
  and plain red in X1.
- 0.00-2.17 s, Z1: the wide scene came back three frames short of its slot, so four of its frames are shown twice
  (clip frames with render frames 6, 18, 29, 41). Does the slow motion stutter?

## 4. What was measured (so you do not have to)

On the 720p ending file, means over several frames per shot. All VERIFIED on frames; none is a judgment of how it looks.

| | A freeze (generated) | C walk back (generated) | D Y2 (composite) |
|---|---|---|---|
| Sunlit stone, linear B G R | 0.551 0.633 0.700 | 0.529 0.633 0.696 | 0.357 0.450 0.481 |
| Sunlit stone against the generated shots | | | 0.49 stops darker |
| Sky, 8-bit B G R | 231 211 196 | 235 213 193 | 185 176 159 |
| Sky, B minus R | 35 | 42 | 26 |
| His robe where lit: saturation (0-255) | 219 | 208 | 152 |
| Floor detail (Laplacian variance) | 228 | 280 | 541 |
| Grain in the sky (std after a 1 px high-pass) | 0.34 | 0.41 | 1.12 |

Read plainly: Y2 is half a stop darker, its sky is grey where the generated sky is blue, his robe has about 70 % of the
colour, the floor carries about twice the fine detail, and it carries about three times the grain.

How Y2 was built (so you know what can move): his take frames 4191-4226, matte and light passes from Beeble, relit
and graded to the plate as the locked shot (the relight dims him to 0.78 of his take and the grade cuts his colour to
0.8, for a man in shade); the plate is a still of the terrace with the men down (Gemini) with a Seedance video of it
registered on top for the dust; a static lens zoom of 1.015; lens blur at his camera's f/11; light wrap 0.15; one film
grain pass (1.7) last. The generated shots have no grade and no grain added, a moving camera, shallow focus and motion
blur, and the model lights him with the scene's sun.

OBSERVED on the one-frame test (`grade_test_on_the_old_freeze_composite_A-D.jpg`): brightening the place and him closes
most of the level gap; the locked wide framing with everything sharp still sets it apart from a fight frame.

Known faults of Y2 draft 1, already listed by the builder (no need to find them again): the men down are 1080p video,
softer than the stone; the centre man lies behind him, not at a frame edge; the wrong weapon-rack card is in its
distance pass; no hanko seal yet; the loop into the first shot of the video is unchecked.

## 5. Out of scope: do not flag, do not propose

- **The locked shots (shot 1 at c16, S05 at draft 2) are locked.** They carry the same seated look as Y2. Whether they
  are ever touched is Fendi's alone to raise.
- **The fight clips' content.** He has judged hit 1 ("H1 was solid") and given notes on the rest; that is a separate
  thread. Here they are the look to match, nothing else.
- **Do not grade the generated shots down to Y2.** He said the generated shots look more real.
- Binding on any fix: no generated lip sync; no Grok on anything that ships; no AI upscale of him or of the composite;
  a redraw of him is judged by the result (his exact pixels back, or the face sheet passing as his original does);
  never his original face laid back onto a redraw; the cut points and the song audio do not move unless he says so;
  grain is one global pass at the end; photoreal.

## 6. What to send back

Straight to Fendi, short:

1. Q1: **yes** or **no**, with the levers in order, or what would still give it away.
2. Q2: one route (A, B, C, D or your own), one line on why.
3. Q3 and Q4: **pass** or **fail** each, with the clip time to a tenth of a second and one line on what you saw.
4. Anything else you see in 19.63-21.13 s, with its clip time and where in the frame.

Route A is a re-render on the Mac Studio with no paid step. Routes B and C are paid sends; C and D change the map.

## 7. Start state

| | |
|---|---|
| Repo, branch | `fendifrost-dot/ai-video-tool`, `main` |
| Backend | Lovable-managed only, project ref `qoyxgnkvjukovkrvdaiq`; pre-flight in `docs/AGENT_BOOTSTRAP.md` |
| Credits today on this stretch | the generated freeze: two sends, 56 credits (re-roll 1 is the pick). Ledger: T7 `_avt_work/meditate_2026-11-26/LEDGER_MEDITATE_2026-11-26.md` |
| Run notes | T7 `_avt_work/meditate_2026-11-26/HANDOFF_SHOT1_BUILT_2026-11-27.md` sections 109 (Y2 draft 1), 110 (his words on seated against standing, the first measurements), 111 (the generated freeze) |
| Shot map | Studio `avt_work/meditate_2026-11-26/handoffs/meditate_shot_map_v4_2026-12-04.md` (rows Z1, Z2, X1-X7, Y1, Y2) |
| Not judged by Fendi | the generated freeze, the fight cut, Y2 draft 1, the joined ending |
