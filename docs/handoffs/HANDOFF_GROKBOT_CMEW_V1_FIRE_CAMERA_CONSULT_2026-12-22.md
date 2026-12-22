# Handoff to the Grokbot team: CMEW V1-01/V1-02, camera move consult (22 Dec 2026)

Fendi asked for this consult, 22 Dec 2026: "Let's adjust AVT before we generate videos and consult with grokbot team for
camera movement". This page asks you for a camera move proposal. Nothing has been generated for the new staging, and
nothing on this page is approved.

## What changed (his words)

"This changes the kids scene and the activity 100%. It appears the room is elevated from the street so Have the kids as
streamers in the street not in the room as if they are showcasing what's going on in the trenches. Simultaneously you
have Dj vlad depiction pouring gasoline down, One lights a Molotov cocktail and throws it in the room and starts the
fire. Maybe this might take 10-15 seconds total. And that's when I catch on fire a little bit."

## Where it lives in AVT

| | |
|---|---|
| Project | `8e30f156-1a5e-40a1-9600-43f0ba07e3a2`, variation `2c0bb9b6` |
| Shots | V1-01 `e5420c04` (song 51.42-61.42), V1-02 `954bae30` (song 61.42-72.96). Both were restaged on 22 Dec; read `spec_json.purpose` and `notes`. |
| Place | continuity `WARZONE_FLAT` `9b1b27fc`. The look picture is asset `70ba74a8`, approved: "Add more head stones and this is a winner". |
| Cast | KID1-KID5 (continuity entities). All five stream from the street, and KID1 throws the Molotov. THE INTERVIEWER (the "Vlad depiction") pours the gas. His likeness is still open with Fendi, so do not stage a real person's face. |
| His take | C021 frames 1163-1642 (20 s), seated on his stool. The take card is `d45c484c`; the stool matte is `3ecb0777`. |

## The sequence, 10-15 s

1. On his C021 framing, he raps, seated. Through the break on the left of the back wall, the street is below: the kids
   are streaming on their phones, with the burned police car, the cemetery and the smoking skyline behind them.
2. At the same time, THE INTERVIEWER comes in by the doorway at right, pours a ring of gas around the stool, and leaves.
3. Down in the street, KID1 lights a Molotov and throws it up through the break.
4. The bottle smashes on the floor, the ring catches, and he catches on fire a little (a shoe, a hem) while he keeps
   rapping. This lands at the head of V1-02, around song 61.4-65.

## Fixed limits (his standing rules)

- His camera matches his take: about 1.03 m high, about 2.5 m from the stool, 48 mm equivalent (36 mm frame height in
  the guide). He sits on the plate; he is not keyed to the camera.
- The camera goes at most 10-12° off his front, because he is one front take masked in, not a 3D figure.
- He is never small in frame: medium or closer. A wide is only a short start that a slow, visible push-in leaves.
- The face warp is the main effect of the video, so the closest frames land where the warp lands.
- The kids are only in the street. Nobody stands where he sits.

## What we ask you for

1. **One move, or a move per beat**, that shows the street below and the gas ring around his stool without breaking
   the limits above. Suggested options for you to weigh: a rack focus from the break to him; a slight rise and tilt
   down to reveal the ring, then a push-in; or keeping him locked and letting the street play through the break.
2. Whether the 2x slow motion on the plate (his take at real speed) still fits now that the action is 10-15 s.
3. **Write it into AVT**: use `set_shot_crane` (or the camera-move tools that you added) on V1-01 and V1-02, in
   metres and degrees. A $0 preview through `queue_crane_preview` is welcome. No paid send.
4. Report the move, its numbers, and where you saved it. Do not mark anything approved.
