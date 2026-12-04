# HANDOFF: Meditate S05 on the terrace, draft 2, for Grokbot's review (3 Dec 2026)

For: Grokbot. Fendi, 3 Dec 2026: "I think that looks really good honestly. I'll get groks opinion."

What it is: the 2.5 seconds **before** the locked shot (shot 1, version c16). Fendi's real take IMG_6547, the 60 frames
straight before the locked shot's first frame, on the same terrace plate, built on the locked shot's recipe
(`docs/recipes/HIS_TAKE_IN_A_BUILT_PLATE.md`). The camera is the camera map's slow zoom out, then a hard cut on the
beat into the locked shot. It is a **draft**: not locked until Fendi says so in his own words. This handoff asks for a
review of what is on screen, not for new work.

The builder reads frames and cannot play video. **How it moves at speed is the part nobody has judged with numbers:
that is what this review is for.**

Clocks: S05 is song 14.386-16.886 s (take frames 780-839 of the MOV at 24 fps, 60 frames). The locked shot starts at
song 16.886 s.

## 1. Where to look

**The clip to judge:** `s05_d2_into_locked_shot_song_phone.mp4` (Fendi uploads it; 1080x1920, 201 frames, 8.394 s,
with the song 14.386-22.78 s; sha256 starts `b9e88c86485ccbb4`). It plays S05 draft 2, then the cut, then the locked
shot's first 5.894 s.

| Clip time | Frames | What is on screen |
|---|---|---|
| 0.00-2.50 s | 1-60 | **S05 draft 2** (the new work). Slow zoom out |
| 2.50 s | 60 → 61 | **The cut** into the locked shot |
| 2.50-8.39 s | 61-201 | The locked shot c16. **Locked: not under review**, here only so the cut can be judged |

It is a phone-size viewing copy. Fine detail, edges and how he sits in the scene are judged on the native 4K stills
below, not on this clip.

| Still (Fendi uploads) | What it is |
|---|---|
| `s05_d2_frames_then_locked_f1.jpg` | S05 frames across the 2.5 s, then the locked shot's frame 1 |
| `s05_d2_f30_him_and_monks_native_crop.jpg` | Him and the monks at native 4K pixels, S05 frame 30 (monks at the bottom of the bow) |
| `s05_d2_f60_native4k.jpg` | The whole last frame of S05 at 2160x3840 (the frame before the cut) |
| `face_sheet_d2.jpg` | `face_check.py` sheet: the clip, his take, his face photographs |

Also in AVT: project Meditate `295ebf3f-3d92-449c-be13-e2b0f8b3fbc3`, Review, section `s05_terrace` version 2
(asset `836f96f3-e810-40d2-aab9-9b28867fa737`, 540x960 preview copy over song 14.386-16.886). Everything else is on
the Mac Studio under `/Users/workhard/avt_work/meditate_2026-11-26/s05/` (full-size `s05_terrace_d2.mp4`, 2160x3840,
60 frames, sha256 starts `79f5796b27749585`; checks in `chk/`).

## 2. The four questions, in order

**Q1. The cut at 2.50 s.** S05 ends at a crop of 1.07 and the locked shot starts at 1.0: a 7 % size jump on a
continuous take, as the camera map writes it (S05: `CAM18-SlowZoomOut, base 1.12, push -0.05`, "settle to still, hard
cut on the beat"). Does it read as a cut on the beat, or as a glitch (a jump cut on the same framing)?
The alternative, if it reads wrong: end the zoom at 1.0 so the join is invisible.

**Q2. The monks, 0.00-3.50 s.** To keep the scene alive and have the monks' pose meet the locked shot's first frame,
S05 plays the locked plate's frames 61 → 2 **in reverse**. So the monks bow down and up once inside S05 (deepest at
about 1.2 s, upright from about 2.2 s), then bow again in the locked shot at about 2.9-3.5 s. Two things to judge:
does the second bow so soon read as a repeat, and does anything give the reverse away (robes, prayer flags, cloth
moving the wrong way)?

**Q3. His mouth, 0.00-2.50 s.** He raps through S05. The mouth is his real take, never generated. Does the lip sync
hold at speed?

**Q4. Does he sit in the scene, 0.00-2.50 s,** the same as in the locked shot: light on him, colour, edges of his
head and the cushion, his shadow on the stone, his size against the monks? Judge on the native stills as well.

## 3. What was measured (so you do not have to)

| Check | Result | Label |
|---|---|---|
| Lips against the take (2x head crop) | 0.992 at zero offset; 0.898 and 0.892 at one frame early and late; face found on 60 of 60 frames | VERIFIED |
| Flicker on his head | 0.291 relit against 0.262 as shot | VERIFIED |
| Levels across the cut (S05 frame 60 scaled back by 1.07, against the locked shot's frame 1) | stone 165.4 / 165.3, sky 186.7 / 186.7, monks 74.7 / 74.4, robe 54.1 / 53.9, face 56.3 / 56.0, left monk 69.1 / 71.0 | VERIFIED |
| His placement | scale and seat row identical to the locked shot; on the frames both shots share, 0 pixel difference | VERIFIED |
| Scene alive (shot rule 3) | monks move 2-3 px per 10 frames with the zoom taken out | VERIFIED |
| Motion at speed | not watched: the builder reads frames | OBSERVED in frames only |

Checked against `docs/SHOT_RULES.md`: his mouth and face are his real take (rules 1, 2); the scene moves (3); his
light and colour are matched to the plate (5); his size comes from the scene (6, 7).

## 4. How it differs from the locked shot's method

| | Locked shot c16 | S05 draft 2 |
|---|---|---|
| His matte | the paid matte | Beeble's alpha (overlap with the locked matte 0.9975 on shared frames), edge softened 1.2 px to match, his earring put back, the cushion's bottom edge taken from the locked matte |
| The plate | frames forwards | the same plate's frames 61 → 2, backwards |
| Camera | crane move | lens zoom 1.12 → 1.07, sine ease |
| His shadow on the stone | rendered from his poses | the locked frames' shadow (not re-rendered from these 60 poses) |
| Relight join | n/a | a new Beeble run; about a 1 % step in the light ratio at the cut, under the hard cut |

Same in both: scale and seat, relight model and settings, colour cut, cushion treatment, lens blur f/11, light wrap
0.15, no softening of him, one grain pass last.

## 5. Out of scope: do not flag, do not propose

Decided by Fendi; each is closed unless he reopens it in his own words.

- **The locked shot (2.50 s onwards) is locked.** No notes on it.
- **The white specks at the middle monk's ears.** They are in the plate and fall at about 1.5-1.9 s of S05. Fendi,
  3 Dec: "we won't touch the ears of the monk". Likewise the front-right cushion contact strip.
- Rejected before, not to be re-proposed without new numbers and his word: a darker shadow or a cooler front on him,
  f/4 blur, lifted blacks or haze, softening him, a separate contrast step, a planar re-track, regenerating the plate.
- Binding on any fix: no generated lip sync, no redraw or AI upscale of him or of the composite, no Grok on anything
  that ships, the cut points and the song audio do not move, grain is one global pass at the end.

## 6. What to send back

Straight to Fendi, short:

1. Q1-Q4, each: **pass** or **fail**, with the clip time (to a tenth of a second) and one line on what you saw.
2. Anything else you see in 0.00-2.50 s, with its clip time and where in the frame.
3. One line: lock as it is, or one change (name the single change; one change per pass).

Both likely changes (ending the zoom at 1.0, a different stretch of the plate) are re-renders on the Mac Studio with
no paid step. Any paid step waits for Fendi's word.

## 7. Start state

| | |
|---|---|
| Repo, branch | `fendifrost-dot/ai-video-tool`. `origin/main` at `a39e1af9`. This file is NOT committed (working tree on the Mac Studio, branch `docs/his-take-in-a-built-plate`; Fendi decides) |
| Open PRs | fendifrost-dot/ai-video-tool#558 (docs: the recipe from the locked shot) and #557, both Fendi's to merge |
| Backend | Lovable-managed only, project ref `qoyxgnkvjukovkrvdaiq`; pre-flight in `docs/AGENT_BOOTSTRAP.md` |
| Credits | Beeble: 12 spent on this shot on Fendi's word "Yes, 28 credits" (513 → 501). Nothing further is approved. Ledger: T7 `_avt_work/meditate_2026-11-26/LEDGER_MEDITATE_2026-11-26.md` |
| Run notes | T7 `_avt_work/meditate_2026-11-26/HANDOFF_SHOT1_BUILT_2026-11-27.md` section 88 (the whole S05 build) |
| Board | no S05 shot on the board yet (it holds the older 30-shot plan); the draft is filed as a preview copy only |
| Draft 1 | never shown: its scene was one held plate frame, which breaks shot rule 3. Its preview copy is taken down |
