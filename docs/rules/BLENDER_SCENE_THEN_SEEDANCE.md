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
- **No result of this workflow exists yet.** No guide has been sent to Seedance from the built set. The first one is
  a draft he judges.

## What still holds

- "Full 3D means full 3D" ([`../_shared/HARD_RULES.md`](../_shared/HARD_RULES.md)): the set is real geometry that
  holds from any camera position, and a front view on depth is never called 3D. What changes is what the 3D is
  for: it is judged on layout, position and motion, not on whether it looks like a photograph.
- A Seedance send is paid: dry run, the list cost, and his word, or the approved map of the video. The model is
  picked with him while the video is mapped.
- His likeness rules ("Models and his likeness", point 2) and [`LIP_SYNC.md`](LIP_SYNC.md). He judges the face and
  the mouth on a draft.
- Build through AVT: the guide render is an AVT job on the registered worker, and the send goes through AVT.

## How he appears: the proven method, not a new one

Fendi, 10 Dec 2026, about 2:00 PM CT (approximate), chat with Claude, after the agent offered its own reading of how
he would appear: "We have a proven method that should be inside AVT for how I appear". It is, and it is used
unchanged:

- **The method.** A Seedance 2.5 video edit of a clip that has his real take in it: the ALTER pass
  ([`../alter/METHOD.md`](../alter/METHOD.md); run sheet
  [`../recipes/ALTER_ACTION_ON_A_RAPPING_TAKE.md`](../recipes/ALTER_ACTION_ON_A_RAPPING_TAKE.md)). In AVT:
  `avt_alter_presets`, `avt_alter_plan`, `avt_alter_check`, sent with `avt_call` on the Higgsfield route. A 480p
  draft, conformed to the take's length, the mouth timing checked, his eye on the face, then a full-resolution
  render. Registry: [`scenario-alter-swap`](../_shared/VERIFIED_METHODS.md#scenario-alter-swap) (26 Nov 2026, "Yes"
  and "100%") and [`alter-action`](../_shared/VERIFIED_METHODS.md#alter-action) (26 and 27 Nov 2026, "the face redraw
  as generated looked clean. That's definitely a pass").
- **With a guide.** For a performance shot the guide carries his real take on a card in the 3D set with the camera
  move. That guide clip is the source of the ALTER pass (preset `new-location`: his performance and the camera are
  kept, the place is redrawn). A shot he does not perform in sends the guide to Seedance through `montage-shot`.
- **What is not proven yet.** The `new-location` preset has not been run on his footage, and no guide has been
  through an ALTER pass. The first one is a draft he judges, as any redraw of him is. The mouth score is valid only
  when his face is about 96 pixels wide or more in the draft. His face laid back onto the 27 Nov action redraw
  failed on that draft; his words of 10 Dec say the face put-back on a generated performance shot is in use
  ([`LIP_SYNC.md`](LIP_SYNC.md)), so it is tried and shown, never assumed.
- **Not built:** his face from photographs plus a second reference clip on a performance shot, and a 3D stand-in
  for him. Those were the agent's ideas and are withdrawn. A stand-in figure is for other people in the scene.

## The agent's reading (not his words)

- "Precise movements, character and scene continuity" is read as: the camera path and the blocking come from the
  guide, and every shot is rendered from the same set so the place matches shot to shot.
- A flat card of his take reads only while the camera stays near the card's front. A move that goes round him has
  no proven method yet; it is said to him before he plans on it.

## Earlier wording this replaces

The agent read his sentence of about 2:45 AM CT the same day ("building the entire set out in actual 3D with
character and camera motion and then Generating what needs to be generated if anything") as: the Blender render is
the final picture and generation is an optional leftover. `HARD_RULES.md` ("generation only for what still needs
it"), the `full-3d-set-and-performer` record in `VERIFIED_METHODS.md`, gap G8 and the standing rule
`full-3d-means-full-3d` in AVT carried that reading. They are amended with this page.
