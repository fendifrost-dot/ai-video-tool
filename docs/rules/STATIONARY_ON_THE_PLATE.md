# Mask-in: he stays put on the plate. Key the camera to the plate, then measure the slide

**Answer:** the guide's camera is the shot list's camera for that slot, never an arc round him that the slot does not
name. Before every mask-in, solve the Seedance plate's own camera (position, aim and lens) from its floor and put it on
the mask-in guide. After the render, run the floor-lock check of the skill `his-take-in-built-plate` on the finished
clip and put its numbers in the post. A mask-in that skips any of this is not posted.

| | |
|---|---|
| Out | A mask-in laid through the guide's own camera keys without measuring the plate. Posting a mask-in without the slide numbers |
| In use | Floor points beside his base tracked through the plate, the guide's lens and aim re-keyed to them (B4/B5, C3, C6). With no floor in frame, the zoom of the scene right behind him matched (C11). The slide check on the finished clip |
| His words | "C6 has me moving with the camera when I should be stationary. A step inside AVT had to be missed". On run 2: "C6 is the exact same I'm moving with the camera. I should be keyed to the floor not the camera. Are you following the skill inside AVT" |
| When and where | 12 Dec 2026, early morning CT, chat with Claude, on C6's camera 6547 part (mask-in job `82726f4a`) |
| Stored in AVT as | standing rule `stationary-on-the-plate` on project `295ebf3f-3d92-449c-be13-e2b0f8b3fbc3` (project rules v8; amended in v9 the same day) |

## Why it happens

A guided Seedance plate follows the guide's camera path only roughly: it can push, zoom, tilt or drift more or less
than the guide asked. His take card is drawn through the guide's keys. Laid in through them unchanged, he follows the
guide's move while the place follows the plate's, so he rides with the camera.

## Evidence

All measured at 1080 by 1920 against the plate's own first frame. OBSERVED unless marked.

| Shot | Plate | What the plate did against its guide | After the re-key |
|---|---|---|---|
| B4/B5 (camera 6550, lens push) | `5155cbfa` | zoom and tilt ran short of the guide's | his cushion within 3 px of the plate's floor, width within 0.8% (job `4395e1fd`) |
| C6, 6547 part (sideways drift, 105 frames) | `82081be8` | floor points beside his seat drifted 25 to 35 px less than the guide by frame 105 | the two fitted floor points within 2.3 px; three held-back floor points within 5.6, 7.8 and 18.4 px. Mask-in job `c2524629` |
| C11 (camera 6549, chest-up, no floor in frame) | `12fe0951` | far mountains grew 4.9%, the railing behind him 7.3%, the near floor 8.1% by frame 53; the guide's lens 3.5% | lens keyed to the scene behind his chest (6.2% by frame 53). Mask-in job `7c8f44c4` |

C6 and C11 were posted on 12 Dec 2026 without the step. He caught C6.

**C6 run 2 (job `c2524629`) was the same, and the re-key was not the cause.** VERIFIED on plate `82081be8`: the
plate's own camera, solved from about 500 tracked floor corners per frame (median error 0.5 to 1.5 px), followed the
guide's within about 1 cm of position, 1 degree of aim and 0.3 mm of lens for all 105 frames. The fault was the move:
the guide circled him about 19 degrees (from about 9 degrees on his right to about 9 on his left), aimed at his chest
the whole time. The shot list's camera for that slot is "6547 1.55x->1.45x medium slow lean". His take is one front
view on a flat, upright card: on an arc that wide he cannot turn with the place, so he reads as fixed to the lens
while the terrace swings round him. The same skill's recipe folds his card as he sits (`--fg-fold`, `--fg-foot`,
recipe step B2); AVT's mask-in card does not fold yet (a tool gap). C5 and C9 had been built from 10 and 12 degrees to
his side, which their slots do not name either; all three were rebuilt to their slots' front cameras.

## How it is done today (scratch scripts, not yet in AVT)

0. Read the slot's `camera` in AVT's shot list and build the guide to it: camera 6547 is the front, and a "push-in" or
   "lean" is a lens move or a straight push, not an arc round him.
1. Floor in frame: solve the plate's camera from its floor (`solve_plate_cam.py`: floor corners from plate frame 1
   placed on the floor through the guide's frame-1 camera, tracked frame to frame, position, aim and lens solved per
   frame with a robust loss). Compare it with the guide's; put it on the mask-in guide when they differ. The older way,
   lens and aim only with the guide's position kept, cannot follow a plate that travels differently.
2. Camera fixed, lens push only: an affine fit of the plate's floor at his contact (across and down scales apart).
3. No floor in frame: fit the scene right behind him (a point on him and its scale). On a push, far scenery grows less
   than near, so match the nearest scene behind him.
4. Save the guide as a new revision, queue the mask-in, run the skill's floor-lock check (`foot_lock.py` and
   `stone_follow.py`, ported to the guide's camera) on the finished clip, state the numbers.

## The agent's reading (not his words)

"A step inside AVT" is read as this measuring step: it is not yet a step of the mask-in job, so it was skippable.
The fix that closes it is to build the measuring and the re-key into the mask-in (a tool gap), so the job does it or
refuses without it.
