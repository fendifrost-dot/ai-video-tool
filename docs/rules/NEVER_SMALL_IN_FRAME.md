# Framing: he is never small in the frame for most of a shot

**Answer:** on every shot he is in, he is medium or closer for most of the shot. A wide is allowed only as a short
start that a slow, clearly visible crane push-in leaves. Wide is never the default framing, and two cuts of the same
wide are one shot with a crane move, not a cut.

| | |
|---|---|
| Out | A shot that holds him small for most of its length. A wide with no visible camera move. A cut from one wide to the same wide. The wide front take as the default for a rap slot. |
| In use | Medium or closer. A wide start with a slow crane push-in to a close-up (the move he approved on 9 Dec 2026, [`subject-3d-on-crane`](../_shared/VERIFIED_METHODS.md#subject-3d-on-crane): "That crane close up looks amazing"). His four cameras and their close angles. |
| His words | "If there's any wide out shots, there should be some crane movement that zooms in, not quickly, but I don't see any camera crane movement. So there should be no time where we have extended amounts of wide shots. It doesn't look good. It doesn't match the other shots. And it's not what I asked for. It should not be the default shot." Then: "I do not want to be small in the frame for majority of any shot." Then: "there shouldn't be two cuts for the same wide shot. It looks funny because it's a jump, but they're essentially the same wide. Make it just one shot and use the camera crane to create the movement, as opposed to chopping from one the same exact shot to the same exact shot." |
| When and where | 11 Dec 2026, evening CT (the clock time was not recorded), chat with Claude, on the scene 1 cut (A1 to C1) |
| Stored in AVT as | standing rule `never-small-in-frame` in the project rules document, shown on the project's Approved methods page. Check with `avt_project_rules_get`. First project: Meditate (`295ebf3f-3d92-449c-be13-e2b0f8b3fbc3`). |

## Evidence

- **11 Dec 2026, the scene 1 cut** (cut sequence `02a2d769`, song 0 to 22.79 s). The two wide slots were the shots
  locked on 3 Dec: B6 (S05, lens zoom 1.12 to 1.07) and C1 (c16, rise 0.30, push 0.22). Measured on the cut: his robe
  was 14 to 16% of the frame height on all 202 frames of the two slots (8.4 s), the picture changed size by 0.956 and
  1.035 over each slot, and the cut between them joined the same wide to the same wide.
- **7 Dec 2026**, the first scene 1 drafts (A1, B1 and B3 at the full wide): "Me tiny in every performance shot is
  abnormal."
- **5 Dec 2026**, assembly v5: the cut from the fight clips to his performance shots "makes me look extremely poor
  quality against the generated scenes even when my quality is at 4k", and "I didn't perform the shot at a distance
  the camera wasn't even 10 ft away from me so why is the default to have me cropped down in size". Measured then:
  his face 67 to 76 px of 1280 on camera 6547 at zoom 1.0.
- **The move he approved.** 9 Dec 2026, shot T1: push 1.3 m with a lens zoom 1 to 2 and a small rise, on his front
  take ([`subject-3d-on-crane`](../_shared/VERIFIED_METHODS.md#subject-3d-on-crane)).

## How it is checked

- Before a shot or a cut is posted, count the share of frames on which he is small, and say the number in the post.
  On a push-in from the wide, his size on a frame is `distance / (distance - push) * lens zoom` times his size at the
  wide.
- A shot he approved or locked earlier is not excused. It is rebuilt as a new draft with a move; the locked file is
  kept as it is.
- A soft close-up is fine ([`../videos/meditate/build/06_CAMERA_MOVES.md`](../videos/meditate/build/06_CAMERA_MOVES.md)).
  Softness is never a reason to stay wide.

## The agent's reading (not his words)

- "Small" is read as his seated figure under about half of the frame height, which on camera 6547 is under about
  1.85 times the full wide. He has not given a number.
- The rule is about framing. It does not fix a move, a zoom or a distance for any shot
  ([`no-baked-crane-rules`](../_shared/VERIFIED_METHODS.md#no-baked-crane-rules)).

## Earlier wording this replaces

The same rule was given on 5 and 7 Dec 2026 and lived only in the agent's notes and in the build book's camera page.
This page is its one home.
