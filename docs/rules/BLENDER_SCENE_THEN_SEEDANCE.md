# The Blender scene is the guide; Seedance makes the picture

**Answer:** a Blender build lays out the scene in 3D with the movements: the set, where everyone is, the camera path.
That render is a guide. The picture he sees is generated from it in Seedance on Higgsfield, so the move, the
character and the place stay the same from shot to shot. A Blender render is not the final picture, and the set is
not polished toward a photograph.

| | |
|---|---|
| Out | A photoreal CGI world built in Blender with him placed in it as the final picture. Look passes on the built set (scanned surfaces, sky photographs, haze, stone detail) made to stand in for the generated picture. A carved or sculpted 3D performer built so a Blender render can be the final. |
| In use | The built set (`set-build`) as one consistent layout. A guide render per shot with its camera move and the people in place. Seedance on Higgsfield (`montage-shot` to Control Center to the Higgsfield API) for the picture. |
| His words | "Before we commit to the workflow you have been building to my knowledge we were supposed to build thr 3D scene out with the movements and then generate it inside higgsfield seedance to get precise movements, character and scene continuity. It looks like you are building a full virtual reality cgi set and placing me in that world when that was never the workflow or requested workflow." |
| When and where | 10 Dec 2026, about 1:20 PM CT (the clock is approximate), chat with Claude |
| Stored in AVT as | standing rule `scene-then-seedance` in the project rules document. First project: Meditate (`295ebf3f-3d92-449c-be13-e2b0f8b3fbc3`). Check with `avt_project_rules_get`. |

## Evidence

- **What he was looking at.** The built palace beside his four approved terrace pictures (stills-only set
  `69330a25`, job `93f0f710`, 10 Dec 2026), posted with a list of further photoreal passes (a sky photograph, a
  mountain range with relief, chipped stones) and a carved performer build. He stopped that list with the words
  above.
- **What had been built toward the wrong reading, all at $0:** scanned surfaces
  ([PR #639](https://github.com/fendifrost-dot/ai-video-tool/pull/639)), irregular paving, haze and sun glow
  ([PR #642](https://github.com/fendifrost-dot/ai-video-tool/pull/642)), three look passes on the palace
  ([PR #643](https://github.com/fendifrost-dot/ai-video-tool/pull/643)). The options stay in the tool, off by
  default. They are not the direction, and no more of them is built for this purpose.
- **One draft exists, and no result is approved.** OBSERVED, 11 Dec 2026: the Meditate B1 plate guide went to
  Seedance (job `b051cfbd`, asset `a5b700b6`) and his real take was masked in over it (job `77942cf6`). Both were
  posted to him as drafts; his verdict is not in.

## What still holds

- "Full 3D means full 3D" ([`../_shared/HARD_RULES.md`](../_shared/HARD_RULES.md)): the set is real geometry that
  holds from any camera position, and a front view on depth is never called 3D. What changes is what the 3D is
  for: it is judged on layout, position and motion, not on whether it looks like a photograph.
- A Seedance send is paid: dry run, the list cost, and his word, or the approved map of the video. The model is
  picked with him while the video is mapped.
- His likeness rules ("Models and his likeness", point 2) and [`LIP_SYNC.md`](LIP_SYNC.md). He judges the face and
  the mouth on a draft.
- Build through AVT: the guide render is an AVT job on the registered worker, and the send goes through AVT.

## How he appears: masked in, not redrawn

**Corrected 10 Dec 2026, evening CT.** This section used to say the proven method was the ALTER pass with the guide
clip as its source. That was the agent's reading of "We have a proven method that should be inside AVT for how I
appear" and it was wrong. His words the same evening: "I should be masked into the shot, not redrawn ... This is not
the verified method." One page: [`MASK_HIM_IN.md`](MASK_HIM_IN.md).

- **The method.** His real take in a moving plate
  ([`VERIFIED_METHODS.md`](../_shared/VERIFIED_METHODS.md#him-in-a-scene), shot 1 c16;
  [`../PERFORMANCE_SHOT_ORDER.md`](../PERFORMANCE_SHOT_ORDER.md) steps 3 and 5). His pixels are relit and graded, never
  redrawn.
- **With a guide.** The guide for a shot he performs in is rendered **without him**: the place, the camera move and
  the other people. Seedance makes that picture (`montage-shot` with `guide`). His take is then masked in with the
  same camera move.
- **His side and back.** His front stays his exact take. When the camera goes to his side or behind him, his other
  takes supply those views, redrawn only where needed. No joined result is approved yet.
- **Live since 11 Dec 2026:** the AVT step that lays his take over a plate with the guide's camera move is the job
  `mask-in` (`queue_mask_in`; [`../recipes/GUIDE_TO_SEEDANCE.md`](../recipes/GUIDE_TO_SEEDANCE.md#mask-him-in)). It
  places him on one flat card and finishes his outline. It does not relight or grade him. It was first run on his footage on Meditate B1
  (11 Dec 2026, three jobs), and he has not judged that result.

## The agent's reading (not his words)

- "Precise movements, character and scene continuity" is read as: the camera path and the blocking come from the
  guide, and every shot is rendered from the same set so the place matches shot to shot.
- A flat card of his take reads only while the camera stays near the card's front. A move that goes round him uses
  his side and back takes ([`MASK_HIM_IN.md`](MASK_HIM_IN.md)); no joined result is approved yet, and that is said to
  him before he plans on it.

## Earlier wording this replaces

The agent read his sentence of about 2:45 AM CT the same day ("building the entire set out in actual 3D with
character and camera motion and then Generating what needs to be generated if anything") as: the Blender render is
the final picture and generation is an optional leftover. `HARD_RULES.md` ("generation only for what still needs
it"), the `full-3d-set-and-performer` record in `VERIFIED_METHODS.md`, gap G8 and the standing rule
`full-3d-means-full-3d` in AVT carried that reading. They are amended with this page.
