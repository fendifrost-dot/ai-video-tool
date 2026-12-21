# Recipes: which method, when

The run pages for the methods in [`../_shared/VERIFIED_METHODS.md`](../_shared/VERIFIED_METHODS.md). That registry
overrides this index and older handoffs when they name a different tool. Read the page before the first paid call.
Every paid call is quoted, dry-run first, and recorded in the ledger named on that video's record
([`../videos/_index.md`](../videos/_index.md)). Append a row. Do not load a ledger whole. The YSL ledger is only the
YSL record's ledger.

**The order of steps for a shot with him in a generated place, ticked in chat before any paid call: [`../PERFORMANCE_SHOT_ORDER.md`](../PERFORMANCE_SHOT_ORDER.md).**

**Start here for anything with his face: [`HIS_FACE_IN_ANY_SCENE.md`](HIS_FACE_IN_ANY_SCENE.md)** (the face-safe pipeline: shoot, change the clothes, put him in the place, check). The table below is the detail.

## Is he in the shot?

| The shot needs | Method | Page | Where it runs | Cost |
|---|---|---|---|---|
| Him rapping a line (a performance shot) | his REAL take, synced on the song; clothes changed with the face-preserving swap | [`FACE_PRESERVING_CLOTHING_SWAP.md`](FACE_PRESERVING_CLOTHING_SWAP.md) ("Run on a new take") | `dress-clip` in the tool + `scripts/edit/body_only_swap.py` offline | ~$0.68 per source second once, then $0 |
| Something in his real take must become something else (a dog into a hyena, a rope into a chain) while he raps | Genjutsu object swap on the take, the swap frame kept, only his face put back | [`CREATURE_OR_PROP_SWAP_ON_HIS_TAKE.md`](CREATURE_OR_PROP_SWAP_ON_HIS_TAKE.md) | `proxy-provider-call` in the tool + `scripts/edit/body_only_swap.py --base swap` offline | $0.68 per source second (4 s minimum), then $0 |
| Something happens around him in his real take while he raps (a fighter steps in, he blocks) | Seedance video edit of the take (a redraw of him that follows his performance); the draft conformed and scored; Fendi judges the face. Passed once, 26 and 27 Nov 2026 | [`ALTER_ACTION_ON_A_RAPPING_TAKE.md`](ALTER_ACTION_ON_A_RAPPING_TAKE.md) | `avt_alter_plan` + `avt_call` in the tool, `scripts/alter/run_draft.py` offline | list $0.14 per second at 480p, $0.79 at 1080p |
| Him in the scene, not rapping (b-roll with him) | recipe F: a silent window of his footage copied loosely, face exact, mouth at rest | [`BROLL_WITH_HIM_STILL_MOUTH.md`](BROLL_WITH_HIM_STILL_MOUTH.md) | `montage-shot` / `avt_montage` in the tool | $2.219 per 4 s |
| Him in the scene in a different outfit | recipe F on a window dressed first, or the swap put back over the render (c041 TENTH) | both pages above | tool + offline | both prices |
| His real take inside a generated scene | matte both, put the real him over the generated him | [`FACE_PRESERVING_CLOTHING_SWAP.md`](FACE_PRESERVING_CLOTHING_SWAP.md) ("Putting the dressed real him into a generated scene") | `scripts/edit/replace_him_in_clip.py` | cents (mattes) |
| His real take seated in a built, moving plate with a camera move, matched to it (size, shadow, his light and colour, the scene's sharpness, one grain) | read the plate, relight his own pixels to it, bring the scene to his sharpness, finish once. Locked once: Meditate shot 1, 3 Dec 2026 | [`HIS_TAKE_IN_A_BUILT_PLATE.md`](HIS_TAKE_IN_A_BUILT_PLATE.md) | offline scripts on the Mac Studio (not in the repo yet) + Blender | $0 after the plate, plus Beeble normal passes (about 1 credit per 3 frames) |
| A cut of generated clips is re-timed, re-graded or re-joined, with a locked shot inside it (colour drift, stalls, a prop's colour jump) | build from the raw renders, encode once, copy the locked shot's packets. Approved once: Meditate ending build 3, 4 Dec 2026 | [`RECUT_FROM_RAW_RENDERS.md`](RECUT_FROM_RAW_RENDERS.md) | ffmpeg + offline scripts on the Mac Studio (not in the repo yet) | $0 |
| The place and its people, without him | b-roll montage | [`MONTAGE_MUSIC_VIDEO_WORKFLOW.md`](MONTAGE_MUSIC_VIDEO_WORKFLOW.md) step 7 | `montage-shot` | $1.85 per 4 s |
| A shot built in the 3D scene first (camera path, blocking), then generated. **Untested: no result approved** | the scene's render is a guide clip. He is not in it: `montage-shot` with `guide`. He is in it: ALTER `new-location` on the guide clip (`performance: true` when he raps, `false` when his mouth is at rest) | [`GUIDE_TO_SEEDANCE.md`](GUIDE_TO_SEEDANCE.md) | `montage-shot` / `avt_alter_plan` in the tool | 6 s list: $3.328 at 720p ($1.480 at 480p); ALTER $0.832 draft, then $1.958 at 720p |
| A shot whose generated him moves his mouth | not usable as is: replace by one of the rows above, or hide the mouth in the edit (punch-in below the chin, cutaway) | [`../handoffs/HANDOFF_GROKBOT_FIRST_HALF_2026-11-05.md`](../handoffs/HANDOFF_GROKBOT_FIRST_HALF_2026-11-05.md) ("Mouth rule") | `scripts/edit/mouth_scan.py` finds them | $0 |

**Every shot with him passes [`../SHOT_RULES.md`](../SHOT_RULES.md) before it is posted.** **Never** run the lip-sync tool that failed (`lipsync-shot`) on Fendi; Scenario's lip sync and the face put-back on a generated performance shot are in use (his words of 10 Dec 2026, [`../_shared/HARD_RULES.md`](../_shared/HARD_RULES.md), likeness point 2). His mouth in a shot is either his real take's
or at rest.

## The skills

| Skill | Load it for |
|---|---|
| [`.claude/skills/avt-music-video-build/SKILL.md`](../../.claude/skills/avt-music-video-build/SKILL.md) | building the next video end to end: the YSL lessons, the motion budget for performance shots, Gemini-over-Grok stills, the cutter's handoff format, how a delivered cut is verified |
| [`.claude/skills/avt-clothing-swap/SKILL.md`](../../.claude/skills/avt-clothing-swap/SKILL.md) | the AVT tool set (every `avt_*` MCP tool, the paid functions, costs, filing) and the face-preserving swap |
| [`.claude/skills/avt-capability-scan/SKILL.md`](../../.claude/skills/avt-capability-scan/SKILL.md) | the weekly scan of the AI tool catalogs against [`../capability/GAPS.md`](../capability/GAPS.md) |

The pages below are the evidence and the detail behind them.

## The rest of the shelf

| Page | What |
|---|---|
| [`MONTAGE_MUSIC_VIDEO_WORKFLOW.md`](MONTAGE_MUSIC_VIDEO_WORKFLOW.md) | the song-to-board workflow: beat grid, scenes, plates, dress, montage per shot, review, ledger |
| [`MONTAGE_FROM_ROLLS.md`](MONTAGE_FROM_ROLLS.md) | the render methodology for a generated slot (Fendi, 13 Dec 2026): at least 2 rolls on one prompt before changing it, up to 5; every roll read every second frame; each roll's usable frames logged on its asset (`metadata_json.usable_ranges`); the slot cut from the best stretches of 2 or 3 rolls; neighbouring slots of one setup are one generation cut in two. With [`../rules/CHARACTER_CONTINUITY.md`](../rules/CHARACTER_CONTINUITY.md) |
| [`DRESS_AND_INSERT_WORKFLOW.md`](DRESS_AND_INSERT_WORKFLOW.md) | the storyboard's six steps (Dress this shot, Composite over plate) and what the tool automates |
| [`WARDROBE_SWAP_RECIPE.md`](WARDROBE_SWAP_RECIPE.md) | the tests that chose Genjutsu as the swap engine and the approved looks (superseded in part by the canonical swap) |
| [`PLATE_REALISM_PROMPT.md`](PLATE_REALISM_PROMPT.md) | the prompt rules for place stills and plates |
| [`MCP_UPLOAD_AND_FILE.md`](MCP_UPLOAD_AND_FILE.md) | `avt_upload_asset` and filing a result as the shot's primary (columns, assignment rows) |
| [`ASSET_STORE.md`](ASSET_STORE.md) | asset metadata, skill/effect catalog, licenses, locks, shot list / beat grid / rules |
| [`IN_APP_EDITOR.md`](IN_APP_EDITOR.md) | the in-app editor |
| [`EFFECTS_PREVIEW.md`](EFFECTS_PREVIEW.md) | post files a small copy of each built effect; AVT plays it in place over the song |
| [`LENS_LOOK.md`](LENS_LOOK.md) | shoot card for a target lens (distance, height, phone lens) and the lens look on a finished clip (real-unit background blur from one plane or a depth map, lens character); both 85 mm looks judged right by Fendi, 25 Nov 2026 |
| [`CINETIC_FINISHING.md`](CINETIC_FINISHING.md) | $0 kinetic titles, lyric layer, and pace review from vendored Cinetic Studio. Not a verified method. Not a garment swap. |
| [`../style/STYLE_LEARN.md`](../style/STYLE_LEARN.md) | learn a reference video's cut and grade, then draft that rhythm on his footage ($0, local) |

## Reference only (not an approved paid recipe)

Not proven on his footage. Do not spend credits until Fendi says go in his own words. This page is not
[`LENS_LOOK.md`](LENS_LOOK.md) and not [`ALTER_ACTION_ON_A_RAPPING_TAKE.md`](ALTER_ACTION_ON_A_RAPPING_TAKE.md).
A rap shot is still his real take. Never invent lip sync from a still plus the song. The page has the procedure.

| Page | What |
|---|---|
| [`AVT_METHOD_Seedance_V2V_lipsync_and_50mm_lens_match.md`](AVT_METHOD_Seedance_V2V_lipsync_and_50mm_lens_match.md) | two methods, kept separate. **METHOD A:** Seedance 2.5 video-to-video re-photograph of a finished take (lip-sync hold: same body, mouth, timing, and original audio; new camera only). **METHOD B:** 50mm soft-film lens match when a regenerated him looks iPhone-sharp against a softer film background (**B-1** prompt optics in that same generation; **B-2** post match on his real 4K pixels, preferred on rap shots). Reference `AVT-METHOD-SEEDANCE-V2V-001` v1.0. |

## Checks that run before a clip is posted ($0)

A symptom first? Its row in [`../PROBLEM_INDEX.md`](../PROBLEM_INDEX.md) names the proven fix.

| Check | Script | Reads |
|---|---|---|
| His face next to his real face | `scripts/edit/face_check.py` | lips, beard, glasses, face shape, row by row |
| Does his mouth move | `scripts/edit/mouth_scan.py` | lip gap / face width per sample; moving = mean > 0.08, spread > 0.03, confirmed on the sheet |
| Seam flicker on a put-back | `scripts/edit/ring_flicker.py` | mean change in a ring around his face, candidate vs original |
| Hat shape on a put-back | `scripts/edit/hat_geometry.py` | shape change per frame |
| A matte that holds still (him, a creature, a chain) | `scripts/edit/matte_stability.py` | dropouts and pop-ins per region (bottom included), added/removed alpha vs the delivered matte, repeated frames, frame-count match |
| The proof | `body_only_swap.py` printout | `max |out-original| on face/hair/skin: 0` |

## Known gap

The face-preserving swap runs only as an offline script; AVT's Dress and Region swap file the whole-frame redraw
(`FACE_PRESERVING_CLOTHING_SWAP.md`, "Integration gap"). An agent with no Python environment can dress in the tool but
cannot finish the put-back there.
