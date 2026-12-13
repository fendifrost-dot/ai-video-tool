# Generated clips: checked for realism before he sees them

**Answer:** every generated clip or plate is read figure by figure on a dense strip of frames before it is posted. A
move that looks fake (a figure sliding with no steps, a held pose travelling across the floor) is re-rolled with the
real movement written into the action text. It is never posted with the fault listed as a note.

| | |
|---|---|
| Out | Posting a generated clip or plate that has a figure gliding, sliding or holding one pose while it travels. Posting it "with a note". Judging a generated clip from three or four stills. |
| In use | A dense strip per moving figure before any post (every second to fourth frame over the stretch where that figure moves, each figure cut out large enough to see its legs). Real movement said in the action text: strides, knees, arms, feet, each man at his own speed. A fake move is re-rolled: at least 2 rolls on one prompt before it is changed, up to 5 per slot, then he is told ([`../recipes/MONTAGE_FROM_ROLLS.md`](../recipes/MONTAGE_FROM_ROLLS.md), his words of 13 Dec 2026). |
| His words | "That last clip needs to be redone the sliding looks fake". Then: "Make sure you're checking the generations for realism". |
| When and where | 11 Dec 2026, late evening CT, chat with Claude, on Meditate C4 roll 1. The first sentence came between that roll's result (11:26 PM) and its re-roll (11:29 PM); the second a minute or two later. The clock time of each sentence was not recorded. |
| Stored in AVT as | `standing_rules` entry `check-generations-for-realism` in the project rules document of Meditate (`295ebf3f-3d92-449c-be13-e2b0f8b3fbc3`), version 7 (read back 12 Dec 2026). Read it with `avt_project_rules_get`. |

## Evidence

- **VERIFIED (his words), Meditate C4 roll 1**, 11 Dec 2026: Seedance job `802fb1c1`, asset `1370de70`, 97 frames.
  One man holds a crouch and glides along the gallery floor on about frames 37 to 57. The agent had seen it on the
  frame sheet and posted the clip with a note. He rejected it with the first sentence above. The asset is marked
  rejected with his words. Frames 61 to 97 (the third man drops in, lands and runs) have real leg movement and are
  logged as a kept stretch.
- **VERIFIED (his words), C4 roll 2**, job `d97f4049`, asset `5db2de57`: the same guide and still, with the movement
  written out. Every second frame was read before posting: man 1 runs the left rail with alternating strides on
  frames 1 to 55, man 2 passes at the right on 25 to 57, man 3 drops in at 57, lands on hands and feet on 65 to 75
  and runs on 77 to 97. Fendi, 12 Dec 2026, about 12:00 AM CT: "C4 roll 2 is solid".
- **OBSERVED, why a guided clip glides.** A guide's stand-ins are plain figures that slide along their paths; their
  limbs do not animate. Roll 1's action text also gave that man a held pose ("crouched, one hand out for
  balance"), and Seedance drew the slide. The wording that removed it, as sent on roll 2: "The
  stand-ins of @Video1 glide without moving their legs; in the result nobody glides or slides: every man sprints
  with real running strides, knees driving, arms pumping, feet striking and pushing off the stones, his body rising
  and falling with each step."
- **OBSERVED, the same wording on later sends** (12 Dec 2026, neither judged by him): C8, job `b58d2361`, and the
  C2 archer reveal, job `f2daa0b9`. On C8 a man who seems to drift toward the lens is standing while the camera
  pushes in: the steps behind him move with the push. A strip has to tell a camera move from a glide before a clip
  is called fake or clean.
- His earlier words on the same shots, 7 Dec 2026: "C2 & C4 are terrible shots and need to be regenerated. The
  storming of the capital needs to be more ninja like. Scaling rocks with grapples and ropes, assassinating guards on
  watch with arrows, and not all intruders moving in the same cadence."

## How it is checked

1. Cut the clip to frames. For each figure that moves, make a strip of that figure alone over the frames where it
   moves, every second to fourth frame, large enough to read its legs and feet.
2. Read each strip for: legs that alternate, feet that land and leave, a body that rises and falls with the steps,
   a pose that changes while the figure travels. A figure whose place changes while its pose does not is a glide.
   Also: a figure frozen in place, limbs that bend or merge wrongly, extra or missing hands and feet, a face that
   changes, objects that pass through each other, a surface that is not its material (the rope-like stone arch on
   C2 roll 2), weight and contact with the ground.
3. Check the ground behind a figure that seems to drift: if the ground moves with it, the camera is moving, not him.
4. Also read for the faults already on record: a wound or red on cloth where someone is struck, a rope or object
   hanging from nothing, figures in step. In the action text, a figure that travels is never given a held pose.
5. A fault found: re-roll with the movement written out, or cut the slot from a clean stretch. Log the clean
   stretches of every roll on its asset (`metadata_json.usable_ranges`). Up to 5 rolls per slot, at least 2 on one
   prompt before it is changed; then tell him ([`../recipes/MONTAGE_FROM_ROLLS.md`](../recipes/MONTAGE_FROM_ROLLS.md)).
6. The post says what was read (which frames, which figures) and that it was read on strips, not watched in motion,
   when that is the case.

## The agent's reading (not his words)

- "Realism" is read here as how the figures move and what the picture shows that could not happen. He has not
  listed what it covers.
- The density of the strip (every second to fourth frame) and the list of what is read on it are the agent's
  practice on C4, C2 and C8. He gave no number and no list.
- The earlier limit of two re-rolls (replaced 13 Dec 2026 by his "at least 2x ... up to 5x") was the Meditate send ritual's
  ([`../videos/meditate/build/10_GENERATED_SHOTS_AND_SENDS.md`](../videos/meditate/build/10_GENERATED_SHOTS_AND_SENDS.md)),
  not part of these two sentences.

## Earlier wording this replaces

None. The prompt rules "a verb per figure" and "no lockstep" (build book page 10) are about what is asked for. This
page is about what is checked before he sees the result.
