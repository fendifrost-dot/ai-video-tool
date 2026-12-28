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
| Cast | KID1-KID5 (continuity entities). All five stream from the street, and KID1 throws the Molotov. THE INTERVIEWER pours the gas and THE STREAM HOST brings the blow torch. Neither face is ever shown. |
| His take | C021 frames 1163-1642 (20 s), seated on his stool. The take card is `d45c484c`; the stool matte is `3ecb0777`. |

## The sequence, 10-15 s (corrected by Fendi, 22 Dec 2026)

His words: "The order is, we have a Vlad TV-like figure pouring the gasoline, and it's not around the chair, it's
around the room. So that's a big distinction, because if you do it around the chair, it's going to look crazy. It needs
to be around the room. And he leaves. He's not in the room still. As he leaves, like the moment he leaves, is when the
Molotov cocktail gets thrown into the room. And that starts the fire. The fire goes on, and then the academics-like
figure comes in with the blowtorch and accelerates the fire and leaves."

Two real people are depicted, and **neither face is ever shown**. Each figure is built only from the person's build and
style of dress. A face that shows is blurred in post. There is no logo, and no real name goes in any prompt. In AVT they
are the continuity entities `INTERVIEWER` and `STREAMER_HOST`.

1. **The whole time:** he raps, seated, on his C021 framing. Through the break, the kids stream on their phones down in
   the street.
2. **V1-01:** THE INTERVIEWER comes in by the doorway at right and pours gas around the **room**, along the walls and the
   edges of the floor. He never pours around the stool. Then he leaves.
3. **The moment he is out:** KID1 throws a lit Molotov up through the break. It smashes and the fire starts. This is the
   end of V1-01, around song 60-61.4.
4. **The head of V1-02:** the fire spreads around the room and catches him a little (a shoe, a hem). This is a VFX layer
   over his real take, never a redraw.
5. **Next:** THE STREAM HOST comes in with a blow torch, sprays it to make the fire grow, and leaves. After that the
   room burns around him.

## Fixed limits (his standing rules)

- His camera matches his take: about 1.03 m high, about 2.5 m from the stool, 48 mm equivalent (36 mm frame height in
  the guide). He sits on the plate; he is not keyed to the camera.
- The camera goes at most 10-12° off his front, because he is one front take masked in, not a 3D figure.
- He is never small in frame: medium or closer. A wide is only a short start that a slow, visible push-in leaves.
- The face warp is the main effect of the video, so the closest frames land where the warp lands.
- The kids are only in the street. Nobody stands where he sits.

## What we ask you for

1. **One move, or a move per beat**, that shows the street below, the pour around the room, the throw, and the torch entrance without breaking
   the limits above. Suggested options for you to weigh: a rack focus from the break to him; a slight rise and tilt
   down to reveal the ring, then a push-in; or keeping him locked and letting the street play through the break.
2. Whether the 2x slow motion on the plate (his take at real speed) still fits now that the action is 10-15 s.
3. **Write it into AVT**: use `set_shot_crane` (or the camera-move tools that you added) on V1-01 and V1-02, in
   metres and degrees. A $0 preview through `queue_crane_preview` is welcome. No paid send.
4. Report the move, its numbers, and where you saved it. Do not mark anything approved.
