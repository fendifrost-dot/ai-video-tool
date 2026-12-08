# 07. Continuity: him, the set, the cast, the light

One continuity sheet for the whole video. Every shot starts from the previous scene's end state. Fendi, 7 Dec: "We
need to start from the beginning of the song and go scene for scene so we can lock in quality and character
continuity". Current sheets (images only): `STUDIO/continuity_2026-12-07/continuity_sheet_v1.jpg`, `_v2.jpg`,
`inventory_all_slots_current_cut.jpg`, `cams/four_cams_song13s.jpg`.

## Him (never changes)

- Wardrobe: teal patterned robe with yellow-gold trim, gold-trimmed belt and cuffs, black trousers, glasses (black top
  bar, gold) (`HANDOFF_MEDITATE_2026-11-26.md:44`; T7H:2992). His earring stays (Beeble drops it: page 2). Beard,
  grills and the robe's lettering hold up beside the fight clips.
- Pose in performance: seated cross-legged on the decorated cushion, hands together.
- Cushion: crimson silk, gold piping, gold lotus, no tassels; exactly the size of his real white pillow (page 3).
- His mouth, identity and performance are his real take: no lip-sync, no face-altering pass, no AI upscale
  (`SHOT_RULES.md:15-17`; `HARD_RULES.md`). No face sheet on his real footage (Fendi, 7 Dec).
- In fights: "H4 & H5 look crazy the way I'm standing on the pillow" (4 Dec): remove the cushion from the cast still
  and drop the word from the prompt; wording alone failed (T7H:2988).
- Framing: medium or closer, never tiny (page 6).

## The set

- The terrace of page 5. Light: bright daylight veiled by thin high cloud, Sun B (40° up, behind, 10° to frame right).
  B1 "The calm morning", C2 "morning haze" (treatment `f27f428f`). Never dusk, never snow falling, never lamps.
- **Racks behind him stay full all video**; weapons are taken from elsewhere in the temple (Fendi, 7 Dec). Slot text
  that says otherwise (C19, C20, C21, D3) is reference.
- The prayer flags move; the monks move, each with his own action.
- The Blender plate is graded to the fight b-roll (6 Dec handoff); his footage is not touched in that pass.

## The cast

- **Guards wear white/cream** (Fendi, 7 Dec: "The guards are in white the attackers in black"; "C20 and D1 are solid
  just change the grey outfits to white"). C20, D1, D2, D4 and any later grey-blue guard: the $0 masked recolor (Mask
  R-CNN + SAM 2.1 tracking, Lab recolor, dust kept out), not a regeneration
  (`HANDOFF_BLENDER_MCP_LIVE_AND_MEDITATE_WHITE_GUARDS_2026-12-07.md`). Guard reference `6a077c44`.
- **Attackers: men in black, hooded, masked** (reference `ea648ed2`). The rush is a ninja infiltration (Fendi, 7 Dec:
  "The storming of the capital needs to be more ninja like. Scaling rocks with grapples and ropes assinating guards on
  on watch with arrows. And not all intruders moving in the same cadence. That looks crazy."). No blood: the guard
  drops, the camera moves on.
- **Monks**: maroon robes; they leave in C7/C9.
- **Every figure has his own cadence**: own verb, staggered start, own speed; a column moving in step is a reject
  (memory `no-lockstep-crowds`).
- Fights must be believable (4 Dec): "while I'm fighting one the others need to be in fight pose or attacking as well",
  "the attacks need to come back to back and not just one hit knock outs for everybody", "I need a cooler kung fu
  stance and technique". Fight shots go to Seedance, not Gemini video.

## Process continuity

- Scene by scene in song order; lock each scene before the next; no patching across scenes.
- Slot text and existing clips are references "until we get the quality and the details fully appropriate".
- Write every time on both clocks: song and file/clip.
