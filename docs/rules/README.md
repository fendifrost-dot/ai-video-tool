# His standing rules, one page each

A rule Fendi gave in his own words gets one page here: the answer first, then what is out, what is in use, his
sentence, the day, and the proof. One rule, one page, so it can be found and read in under a minute.

[`../_shared/HARD_RULES.md`](../_shared/HARD_RULES.md) stays the list every agent loads. A page here is the detail
behind one of its lines, and the same rule is stored inside AVT as a standing rule on the project (the Approved
methods page; `avt_project_rules_get`).

| Question | Page | Short answer |
|---|---|---|
| What is the Blender build for? Is its render the final picture? | [`BLENDER_SCENE_THEN_SEEDANCE.md`](BLENDER_SCENE_THEN_SEEDANCE.md) | The 3D scene with its movements is the guide. Seedance on Higgsfield generates the picture from it. Never a photoreal CGI world with him placed in it. |
| He has filmed the performance. Is he redrawn or masked in? | [`MASK_HIM_IN.md`](MASK_HIM_IN.md) | Masked in: his exact take over the generated place. His side and back come from his other takes, redrawn only if the camera goes there. Never a redraw of his performance. |
| May a shot use lip sync? Which tool is banned? | [`LIP_SYNC.md`](LIP_SYNC.md) | Only `lipsync-shot` is out. Scenario's lip sync and the face put-back on a generated performance shot are in use. |
| May a shot hold him small or wide? | [`NEVER_SMALL_IN_FRAME.md`](NEVER_SMALL_IN_FRAME.md) | No. Medium or closer for most of every shot. A wide is a short start that a slow, visible crane push-in leaves. Never two cuts of the same wide. |
| Is a generated clip checked before he sees it? | [`CHECK_GENERATIONS_FOR_REALISM.md`](CHECK_GENERATIONS_FOR_REALISM.md) | Yes. Each moving figure is read on a dense strip of frames before any post. A figure that glides or slides is re-rolled with real strides written into the action text, never posted as a note. |
| Are the AVT skills read before a step? | [`ALWAYS_CHECK_THE_SKILLS.md`](ALWAYS_CHECK_THE_SKILLS.md) | Always. Every matching skill and its recipe are read, their steps and checks ticked in the chat, and their checks run on the finished file before posting. Non-negotiable. |
| Which generation model is approved? | [`ASK_WHICH_MODEL.md`](ASK_WHICH_MODEL.md) | None, until he confirms one for this client and this job. Ask him before paid work. Veo 3.1 and Seedance are both first-class for photoreal motion. |
| Is a mask-in laid through the guide's own camera? | [`STATIONARY_ON_THE_PLATE.md`](STATIONARY_ON_THE_PLATE.md) | No. The guide follows the slot's camera; the plate's own camera is solved and put on the mask-in guide; the skill's floor-lock check runs on the result and its numbers go in the post. |
| Do the place and its props stay the same from shot to shot? | [`SCENE_CONTINUITY.md`](SCENE_CONTINUITY.md) | Yes. Each recurring place or prop has one anchor picture in AVT; every Seedance send carries it; a plate is compared with it before posting, and the shots that break the majority look are re-rendered. |
| Do the same people look the same in every shot? When may a shot claim character continuity? | [`CHARACTER_CONTINUITY.md`](CHARACTER_CONTINUITY.md) | Yes. Each recurring character has one entity with one anchor picture and a written description (build, skin tone, hair, clothes, weapon); `montage-shot` sends it with every shot that lists it; a plate whose character differs is re-rolled. Only a shot whose dry run sent the picture claims it. |
| How specific is a generation prompt? When do we stop rolling? | [`TIMED_PROMPT_SPEC.md`](TIMED_PROMPT_SPEC.md) | A timed spec: lens, camera position, each move and body beat with its seconds, every key prop in frame from the first frame. After 3 to 5 failed rolls, build the scene in Blender as the guide. |
| A generated shot fails partway. Do we keep rolling one continuous shot, or join a same-angle continuation? | [`CUT_TO_A_NEW_ANGLE.md`](CUT_TO_A_NEW_ANGLE.md) | Neither. Keep the good stretch, cut to a new camera angle built in Blender and generated as the continuation; speed ramps move the cut to a clean break point. |
| Can a generated public place be empty around the lead? | [`POPULATED_REAL_SCENES.md`](POPULATED_REAL_SCENES.md) | No. Fill it with the people really there, each with their own action. CMEW cold open: a nervous white student among Black commuters, homeless people, a mentally ill rider, elders, health care and blue-collar workers. |
| Where does a Blender render run? | [`CLOUD_BLENDER.md`](CLOUD_BLENDER.md) | On the Google Cloud L4 worker `gcp-l4-blender`, through `avt-cloud-render` or the AVT queue. Never the Mac's Blender. |

## Adding a rule

1. Write the page from [`_TEMPLATE.md`](_TEMPLATE.md). His exact sentence, the day, where he said it.
2. Add its row to the table above.
3. Add or amend the line in `HARD_RULES.md` and link the page.
4. Save it inside AVT: `avt_project_rules_get`, add the rule to `standing_rules`, `avt_project_rules_save` with the
   whole document. The Approved methods page then shows it.
5. An agent's reading of his words is labelled as the agent's reading. It is never written as his sentence.
