# 06. Camera movement: the crane and the lens

The camera moves are built in Blender, in the set, on every performance shot. A rap shot is never a static frame and
never only a flat 2D zoom over a picture.

## His words on the crane (VERIFIED quotes, T7H unless named)

- 28 Nov (T7H:157-160): "There's also no crane camera movement around me, zooming into the different fight characters.
  There's no pull in, pull outs. It's just one static camera shot". "Crane Not just on me it has to move to the fight
  and come back to me I don't need to be in every second of every clip".
- 28 Nov (T7H:245-246): "Extremely dramatic camera crane movement on the invasion entrance".
- 28 Nov (T7H:549-550): "can get attention with camera crane movement during the performance shot".
- **29 Nov, his fullest description (T7H:1237-1239):** "no crane movement either which would likely create the depth
  ... We need crane movement ... in a dynamic motion, maybe around me, up and around me, or moving in closer to me,
  and panning around to the side."
- 30 Nov (T7H:1767): "Where's the crane camera movement?"
- 5 Dec (`docs/handoffs/HANDOFF_MEDITATE_SEQUENCE_REVISION_2026-12-05.md:14-18`): "The different angles should not
  only be used for alternating shots but they should allow unique camera crane movements with cuts to capture more of
  me in one shot. Should try zoomed in and push out and vice versa along with camera crane movement. And even through
  the camera angles change the lighting never changes". "Build the movement in blender first so we can create the
  most dynamic movement that builds off of the intensity of the fight. It's supposed to be chaos (fight) to calm
  (meditation) but the viewer should be anticipating the build up."
- 7 Dec: "Me tiny in every performance shot is abnormal." "From now on imagine yourself as Hype Williams, editing a
  cinematic video." "my face being soft shouldn't be an issue isn't that a normal cinematic look?" (memory notes
  `frame-him-like-the-generated-shots`, `edit-like-hype-williams`, `soft-close-ups-are-cinematic`).
- OBSERVED (Grok Bot's summary in the 7 Dec treatment, not his own words): meditation and performance scenes get
  "smooth, slow, dramatic push-ins and leans, with no punchy movement"; drop the "arrive, then settle" punch.

## How the set moves the camera

- One crane move from the still's camera: `--rise --push --side` (m), `--tilt` (deg), `--pan`, keyed at frame 1 and N
  with sine ease in-out (`terrace_set2.py:177-182`). `--ease linear` for a steady move.
- A lens zoom: `--zoom0/--zoom1` about `--zoom-row/--zoom-col`, no camera travel.
- Multi-key: `--keys` with per-segment ease e/o/i/l (`terrace_set2.py:228-262`), via `RAP/render_rap_keys.sh`.
- The **same move** goes to the scene pass, the depth pass and his card pass, or he slides against the floor.

## Moves on the approved shots (VERIFIED)

| Shot | Status | Move |
|---|---|---|
| C1 = shot 1 c16 | LOCKED 3 Dec | crane: rise 0.30, push 0.22, side 0.05, tilt -6, pan 0.6, sine ease, 192 frames, 4K (T7H:1782-1783, 2154) |
| B6 = S05 | LOCKED 3 Dec | lens zoom 1.12 to 1.07, sine ease, 60 frames, hard cut to c16 at 1.0 (T7H:2549) |
| B6 and C1 as one shot | preview: "I like it" 11 Dec, 7:40 PM CT; full-size file posted: "I said I like it" 11 Dec, 8:39 PM CT | the T1 move of 9 Dec stretched to 202 frames: push 1.3 m, lens zoom 1 to 2, rise peaking at 0.099 m, 65 keys, aim lock off, front-view relief `8bfd443f`; scene `terrace/layers_B6C1`, his frames `rap/B6C1/static_fg`; saved on shot `4b012985`; jobs `e0469a28` (preview), `6be49520` (full size). The two locked files above are kept; this replaces the cut between them ([`../../../rules/NEVER_SMALL_IN_FRAME.md`](../../../rules/NEVER_SMALL_IN_FRAME.md)) |
| Z1 (ending) | "It's perfect" 4 Dec | push 0.08, side 0.025, `--ease linear` (T7H:3056, 3141) |
| Z2 (ending) | locked ending | lens zoom 2.00 to 2.03 about plate row 1280, col 500, no travel; the drift version tore at 2x: "do not use it" (T7H:3063) |
| A1 d3 (A1s) | draft, not locked | even pull-out 6.0x to 2.6x, sine in-out, 38 keys (`RAP/A1s/log/keys.txt`) |
| 19 rap shots of 5 Dec | not approved | 6547 only, lens zoom 1.0-1.08, face 5.5 % of frame (T7H:3441): the "tiny" he rejected |

## Proven ranges (`HANDOFF_MEDITATE_SEQUENCE_REVISION_2026-12-05.md:117-129`)

- Lens zoom 1x-2.2x stays native at 720p delivery (plate stills are 1536 wide).
- Crane up to about rise/drop 0.3 m, push 0.22 m, side 0.05 m, tilt 6°. Bigger moves stretch the set; a bigger change
  of view is a **cut to another camera**.
- For a punch-in: lens zoom, no travel (a layered still tears at a 2x travel; memory `check-the-whole-figure-before-a-paid-pass`).

## Rules for every performance shot

1. **Crane plus lens.** Each rap shot carries a crane move (rise/push/side/tilt, within the ranges) together with a lens
   push-in or pull-out ("zoomed in and push out and vice versa along with camera crane movement"). The 5 Dec rap
   chain passed no crane flags: that is not the standard.
2. **Rotate the four cameras** (6547/6548/6549/6550); a slot may cut between cameras on a beat (a bar is 2.18 s = 52
   frames, half a bar 26). The light stays the same across cameras.
3. **Size follows the fight**: wide only at B, medium in early C, chest-up late C and D, chest and face in E, face in F;
   the tightest on "demons in that camera lens" (F17). Breath on C13: pull out on the exhale, push in on the inhale.
4. **Never tiny**: medium or closer; a zoom-out ends at medium. Soft close-ups are fine; never rule one out for softness.
5. **Hype Williams voice**: him larger than life, close, low, wide-lens, moves on the beat, designed frames.
6. **Smooth, never punchy on him**: sine ease or linear; no snap. Punchy moves belong to the fight b-roll.
7. **Previz first** when the move is new: a low-resolution previz in the set, cut against the fight clips, for Fendi
   to judge before a 4K render (SEQUENCE_REVISION:130; previz test 1 at T7H:3449-3450).
8. "Stabilise + one push-in" removes the crane's parallax: only on Fendi's word (`INT/RECIPE…:196-197`).
