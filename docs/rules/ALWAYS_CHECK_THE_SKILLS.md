# Always check the skills

**Answer:** before any step on a shot (guide, send, mask-in, post), read every AVT skill that matches the step and the
recipe each one names. Copy its steps and required checks into the chat and tick each one with its evidence. Run the
checks it names on the finished file before posting. Where no skill covers the step, say so.

| | |
|---|---|
| Out | A step on a shot taken without reading its AVT skill and the recipe it names. Posting before the skill's checks are run on the finished file |
| In use | `avt_skill_list` and `avt_skill_get` (AVT connector) before every step. The recipe each skill names, ticked in the chat. The skill's checks on the finished file |
| His words | "PLEASE!! ALWAYS CHECK THE SKILLS. This is non negotiable they are there for a reason" |
| When and where | 12 Dec 2026, CT, chat with Claude, after C6 came back twice with him riding with the camera |
| Stored in AVT as | standing rule `always-check-the-skills` on project `295ebf3f-3d92-449c-be13-e2b0f8b3fbc3` (project rules v9) |

## What was missed

The skill `his-take-in-built-plate` says every target is read off the plate. Its recipe,
[`../recipes/HIS_TAKE_IN_A_BUILT_PLATE.md`](../recipes/HIS_TAKE_IN_A_BUILT_PLATE.md), has a floor-lock check on the
finished file (step B2 and the B8 table: `foot_lock.py` and `stone_follow.py`, within 2 px at 4K) and folds his card
as he sits. C6 run 2 was posted without that check, and its guide's camera was not the slot's
([`STATIONARY_ON_THE_PLATE.md`](STATIONARY_ON_THE_PLATE.md)).

## The skills to check for a rap slot on Meditate

| Step | Skill (slug) | Recipe |
|---|---|---|
| His take placed in a scene | `his-take-in-built-plate` | `docs/recipes/HIS_TAKE_IN_A_BUILT_PLATE.md` |
| The camera move | `crane-and-lens` | `docs/videos/meditate/build/06_CAMERA_MOVES.md` |
| A plate made from a still or a guide | `animate-a-still` | `docs/videos/meditate/build/10_GENERATED_SHOTS_AND_SENDS.md`. The skill names the tool. The model is not locked: confirm it with him first ([`ASK_WHICH_MODEL.md`](ASK_WHICH_MODEL.md)) |
| Joining renders into the cut | `recut-from-raw` | `docs/recipes/RECUT_FROM_RAW_RENDERS.md` |
