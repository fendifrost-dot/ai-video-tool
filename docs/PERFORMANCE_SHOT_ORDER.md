# ORDER OF STEPS: a shot with him in a generated place

**Every AVT session sees this file at start, after the problem index.** Fendi, 30 Nov 2026: "We can't keep missing
steps it costs me money." "How do rules get overlooked every new session? Are they not clearly visible or labeled?"

The steps below were already written, one level down, in `recipes/HIS_FACE_IN_ANY_SCENE.md`, `SHOT_RULES.md` and the
build skill. On Meditate (28 to 30 Nov 2026) step 3 was skipped and eight paid generations were built on a still.
This page is the order only; the detail and the commands stay on those pages.

**How to use it:**
1. Before the first paid call on a shot, copy steps 1 to 8 into the chat and tick each one **with its evidence** (the
   file, the asset id, the measurement). A step is met on its substance, never on a file type or a technicality.
2. A step you cannot tick: stop and tell Fendi which one. Do not write your own order in its place.
3. A paid call goes out only after the ticks, a dry run where the tool has one, and Fendi's go in his own words.

| # | Step | Met when | Not this | Source |
|---|---|---|---|---|
| 1 | **Read his clip first.** Where the camera stood, its height, lens and distance, whether it moves, where his light comes from and how hard it is | the numbers are written down from his footage | a place designed first and his clip bent to fit it | `SHOT_RULES.md` rule of thumb (24 Nov) |
| 2 | **The place as a still.** Gemini (`world-still-proxy`, `model` named), built to step 1, nobody where he will be | the still is inspected and Fendi has seen it | Grok; a still with people where he stands | recipe B1.1; `recipes/PLATE_REALISM_PROMPT.md` |
| 3 | **The place as VIDEO.** The approved still animated calm, without him: Seedance, camera locked off or slow, only the place's own life, nothing crossing where he will be, no light sweeping across him | a generated clip of the place exists, it holds the still's layout (offset measured), it was watched in motion, and Fendi has judged it | **a still cut into layers with a drift, a flag wave or a slid sky; a camera move over a still** (Meditate terrace: "sky and mountains look like a picture") | recipe B1.2; `SHOT_RULES.md` rule 3; build skill §3 and §4 |
| 4 | **Clothes, only if the outfit changes.** Genjutsu swap, then the face put-back | proof printed: `max \|out-original\| on face/hair/skin: 0` | the whole-frame Dress output as the picture | recipe step A; `recipes/FACE_PRESERVING_CLOTHING_SWAP.md` |
| 5 | **Put him in, over the video of step 3.** E1 (`place_him_over_plate.py`) by default; E2 (Blender placement) when he must stand behind real objects, with the video of step 3 as the room | his matte as delivered, measured with `matte_stability.py`; his size is what his distance says | him over the still; E2 with the still as the room (on c033 the room was the animated plate) | recipe B2; `PROBLEM_INDEX.md` |
| 6 | **He belongs to the room.** Light direction, colour and grain match. The scene is lit and exposed to him; he is not regraded (Fendi, on Hyenas: "Whenever we try to change the lighting on me, it degrades my likeness"; 28 Nov 2026: "You're not supposed to change my lighting"; later than the recipe's gain and contrast on him) | measured on him and on the scene, both numbers in the post | a relight or a soften pass on him to hide a mismatch. If the match cannot be made, the shot is a cutaway without him | `SHOT_RULES.md` rule 5 |
| 7 | **Check before posting, $0.** `face_check.py` sheet, `mouth_scan.py`, `SHOT_RULES.md` 1 to 7 said in the post | **the final file watched in motion**, at its real size | judging from stills, frame sheets or numbers alone | recipe step C; `PROBLEM_INDEX.md` rule 5 |
| 8 | **Post it inline; Fendi judges.** His words are recorded with the clip; it is filed on his word | his verdict is in the notes and the evidence file | "pass" written by an agent | recipe step C |

**A redraw of him** (the Seedance video edit of a rapping take, or the re-photograph reference page) starts only
from a finished take that came out of steps 1 to 5. "One finished take, not a still" covers the place inside the
take as well as the file. Each redraw method has its own run sheet, ticked the same way:
`recipes/ALTER_ACTION_ON_A_RAPPING_TAKE.md`; `recipes/AVT_METHOD_Seedance_V2V_lipsync_and_50mm_lens_match.md`
(reference only, not proven on his footage).

**Tool gaps on step 3, read on 30 Nov 2026 (so nobody pretends):**
- The storyboard's `Animate the plate` sends `kling-2.5-turbo-pro-i2v` (`src/lib/composite/plateMotion.ts`). Kling is
  not a production route since 12 Nov 2026. It made the YSL plates and is the only wired mode that starts exactly on
  the still. Using it is Fendi's call.
- `montage-shot` with `continuous: { withHim: false }` is Seedance, but its prompt writes YSL's hour ("a cold blue
  winter dusk ... snow in the air", `_shared/continuousPrompt.ts`) into every take. On another video that line fights
  the still (Meditate leg I came back in blue dusk).
- Until one of them is fixed: Seedance reference mode through `proxy-provider-call`, the still as `@Image1`, the
  prompt from `plateMotion.ts`'s locked-off base. That lane has no dry run and takes the still as the place, not as
  the first frame, so the layout check in step 3 is required.
