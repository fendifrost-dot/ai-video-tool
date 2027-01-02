# Hard rules — AI Video Tool (AVT)

Single copy of the rules that used to live in `CLAUDE.md`. `CLAUDE.md` loads this file. Do not keep a second copy.

Repo, branch, Supabase ref, Lovable project id, and the forbidden list live only in [`.deployment/manifest.yml`](../../.deployment/manifest.yml). Checkouts live only in [`DISK_RULES.md`](DISK_RULES.md). Live app: `aivideotool.lovable.app`.

## ⛔ ALWAYS CHECK THE SKILLS (Fendi, 12 Dec 2026)

"PLEASE!! ALWAYS CHECK THE SKILLS. This is non negotiable they are there for a reason". Before any step on a shot
(guide, send, mask-in, post), read every AVT skill that matches it (`avt_skill_list`, `avt_skill_get`) and the recipe
it names; tick its steps and checks in the chat; run its checks on the finished file before posting. One page:
[`docs/rules/ALWAYS_CHECK_THE_SKILLS.md`](../rules/ALWAYS_CHECK_THE_SKILLS.md).

## ⛔ BUILD THROUGH AVT, NOT AROUND IT (Fendi, 9 Dec 2026)

"Please use AVT app to build going forward and do not create on your own outside of AVT this is prohibited unless we
determine otherwise like pulling footage from Google or grok plan and not api." His reason: "rules will continue to break
if they aren't stored with the action."

- Footage, photos and stills go **into the AVT project** (`avt_upload_asset` / `avt_file_asset`, or the app's upload).
  A step does not read his media straight off the T7 or a scratch folder.
- Renders and processing run as **AVT jobs on the registered worker** (`queue_crane_preview`, `queue_crane_render`,
  `avt_job_submit`, the shot screen). An agent does not launch Blender, ffmpeg or a scratch script on the Studio
  itself to make a picture.
- **All Blender rendering goes to the Google Cloud L4 worker `gcp-l4-blender`.** On the Mac Studio the command is
  `avt-cloud-render` (also `cloud-blender`). A headless `blender -b ...` call is the same path when the shim is first
  on PATH. AVT set builds, shot guides, crane jobs and mask-ins are queued with `target_worker_id` `gcp-l4-blender`.
  Never run the Mac's Blender for a render. There is no silent local fallback. True local use is only
  `AVT_BLENDER_LOCAL=1`, off by default. If `avt-cloud-render` cannot start (a syntax or startup error), the
  PATH shim may run the Mac's Blender only after a loud warning. If the cloud path fails before a job is queued, or no L4 worker starts within
  about 10 minutes, the cloud command runs that render on the Mac's
  Blender after a loud warning. A finished cloud render failure does not fall back.
  One page: [`docs/rules/CLOUD_BLENDER.md`](../rules/CLOUD_BLENDER.md).
- A tool AVT lacks is **built into AVT**: a PR on `main`, merge, Lovable Publish and edge redeploy, Studio pull and
  worker restart. Then it is used through AVT. Code in this repo is how AVT grows; a one-off outside it is not.
- Exceptions only in his words. Standing ones: stills and video made on his Gemini or Grok **subscription in the
  browser** (not the API), and footage pulled from Google, then filed into AVT.

## ⛔ FULL 3D MEANS FULL 3D (Fendi, 10 Dec 2026)

"I never asked for just a front view with depth I asked for 3D and was told we had 3D." "No more shortcuts or halfway
renders." And: "the regular practice for blender builds is building the entire set out in actual 3D with character and
camera motion and then Generating what needs to be generated if anything". The tool built on 9 Dec 2026 and named the
"3D subject" is his front take laid on a measured depth. On Meditate B1 it held to about 12° of sideways travel and his
robe smeared from about 17° (job `1399e6ea`). His full words are in
[`VERIFIED_METHODS.md`](VERIFIED_METHODS.md#full-3d-set-and-performer).

- **A thing is named for what it is.** One view laid on depth is a front-view relief. It is never called "3D". Its
  limit is said wherever it is offered: in the app, in a tool description, in a doc and in a post.
- **The standard for a Blender build** is the whole set as real geometry that is usable from any camera position, the
  performer in the scene in 3D, camera motion and character motion in the scene, and then the generation (next
  point; the earlier wording here, "generation only for what still needs it", was the agent's reading and is amended).
- **The 3D scene is the guide; Seedance makes the picture** (Fendi, 10 Dec 2026, about 1:20 PM CT: "we were supposed
  to build thr 3D scene out with the movements and then generate it inside higgsfield seedance to get precise
  movements, character and scene continuity"; a "full virtual reality cgi set" with him placed in it "was never the
  workflow"). The build is judged on layout, position and motion. It is not polished toward a photograph, and its
  render is not the final picture. One page: [`docs/rules/BLENDER_SCENE_THEN_SEEDANCE.md`](../rules/BLENDER_SCENE_THEN_SEEDANCE.md).
- **His filmed performance is masked in, never redrawn** (Fendi, 10 Dec 2026, evening CT: "I should be masked into the
  shot, not redrawn ... This is not the verified method"; "my front side stays my exact performance shot"). The guide
  and Seedance make the place and its people without him; his take goes in over it. His side and back come from his
  other takes, redrawn only if the camera goes there. One page: [`docs/rules/MASK_HIM_IN.md`](../rules/MASK_HIM_IN.md).
- **He stays put on the plate** (Fendi, 12 Dec 2026: "C6 has me moving with the camera when I should be stationary.
  A step inside AVT had to be missed"; on the second try, "I should be keyed to the floor not the camera"). The guide's
  camera is the slot's camera in the shot list. Before every mask-in the plate's own camera is solved and put on the
  mask-in guide; the floor-lock check of the skill `his-take-in-built-plate` runs on the finished clip and its numbers
  go in the post. One page:
  [`docs/rules/STATIONARY_ON_THE_PLATE.md`](../rules/STATIONARY_ON_THE_PLATE.md).
- **The place and its props are the same in every shot** (Fendi, 13 Dec 2026: "What's the purpose of building a scene if
  we weren't going to make sure scene continuity wasn't respected"). Each recurring place or prop is a continuity entity
  with one anchor picture; `montage-shot` sends it with every shot that points at it; a plate is compared with it before
  posting. One page: [`docs/rules/SCENE_CONTINUITY.md`](../rules/SCENE_CONTINUITY.md).
- **The same people in every shot, said exactly** (Fendi, 13 Dec 2026: "You can't say you are using character
  continuation and not using it"). Each recurring character is a continuity entity with one anchor picture and a written
  description; `montage-shot` sends it with every shot that lists it in `continuity.characters`; a plate whose character
  differs is re-rolled. A slot is rolled at least 2 times on one prompt before it is changed, up to 5, and cut from the
  good stretches of 2 or 3 rolls. One page each: [`docs/rules/CHARACTER_CONTINUITY.md`](../rules/CHARACTER_CONTINUITY.md),
  [`docs/recipes/MONTAGE_FROM_ROLLS.md`](../recipes/MONTAGE_FROM_ROLLS.md).
- **A timed spec per generated shot; Blender after 3 to 5 failed rolls** (Fendi, 23 Dec 2026: "tighten prompt being
  super specific on camera angles time stamps of camera movement and camera positioning, body movement etc. if that
  doesn't work after 3-5 generations we need to rebuild scene in blender"). Key props are in the start frame. One page:
  [`docs/rules/TIMED_PROMPT_SPEC.md`](../rules/TIMED_PROMPT_SPEC.md).
- **A failing shot cuts to a new angle; a public place is full of people** (Fendi, 25 Dec 2026: "at 3 seconds you montage
  a clip to continue the scene from the same camera angle and the frame jumps and kills the cinematic effect"; "it needs
  to look like a real scene and not just one man alone in a world"). Keep a roll's good stretch, then cut to a new
  angle built in Blender and generated as the continuation; speed ramps put the cut on a clean break. Pages:
  [`docs/rules/CUT_TO_A_NEW_ANGLE.md`](../rules/CUT_TO_A_NEW_ANGLE.md),
  [`docs/rules/POPULATED_REAL_SCENES.md`](../rules/POPULATED_REAL_SCENES.md).
- **He is never small in the frame for most of a shot** (Fendi, 11 Dec 2026: "I do not want to be small in the frame for
  majority of any shot"; a wide "should not be the default shot"). Medium or closer; a wide is a short start that a slow,
  visible crane push-in leaves; two cuts of the same wide are one shot with a crane move. A shot locked earlier is not
  excused. One page: [`docs/rules/NEVER_SMALL_IN_FRAME.md`](../rules/NEVER_SMALL_IN_FRAME.md).
- **What the full build needs from him is said up front**, before he plans on it: a scan, a shoot, a paid generation.
- **Until a full 3D result is approved** the workflow is an approved direction in
  [`VERIFIED_METHODS.md`](VERIFIED_METHODS.md#full-3d-set-and-performer) (`full-3d-set-and-performer`) and a gap in
  [`docs/capability/GAPS.md`](../capability/GAPS.md) (G8). When he approves one, it is recorded as the standard
  workflow in `VERIFIED_METHODS.md` and in the build skill (`.claude/skills/avt-music-video-build/SKILL.md`).

## ⛔ LOOK UP THE SYMPTOM BEFORE YOU SOLVE IT (Fendi, 13 Nov 2026)

**[`docs/PROBLEM_INDEX.md`](../PROBLEM_INDEX.md) maps every problem we have already solved (flicker, edges, mattes,
face, mouth, models, timing) to the tool and setting that fixed it, and lists what failed.** The SessionStart hook
prints it into every session. Find the symptom's row first and use its tool unchanged; never repeat its "Never" column;
deviate only after telling Fendi which row failed and what you measured. One change per pass, measured on the whole
picture (his legs too), and watch the final file before posting. "When I pointed it out, the agent found the notes
and fixed the issue almost immediately each time, but I still ended up wasting money in hours."

## ⛔ TICK THE ORDER OF STEPS BEFORE ANY PAID CALL (Fendi, 30 Nov 2026)

**[`docs/PERFORMANCE_SHOT_ORDER.md`](../PERFORMANCE_SHOT_ORDER.md) is the order of steps for a shot with him in a generated
place: read his clip, the place as a still, the place as VIDEO, clothes, put him in, light, checks, his verdict.** The
SessionStart hook points to it after the problem index. Copy its steps into the chat and tick each one with its evidence
before the first paid call on a shot. A step is met on its substance, never on a file type. A step you cannot tick: stop
and tell Fendi; never write your own order in its place. "We can't keep missing steps it costs me money."

## ⛔ PROJECT POLICY — violating ANY item requires STOPPING work

**Before doing anything, pass the pre-flight in [`docs/AGENT_BOOTSTRAP.md`](../AGENT_BOOTSTRAP.md). Machine-readable source of truth: [`.deployment/manifest.yml`](../../.deployment/manifest.yml). If you cannot answer the pre-flight from evidence, you do NOT proceed.**

**Lovable-managed backend ONLY — no standalone Supabase dashboard/CLI/service-role/admin-API/external project. All auth, database, migration, and edge work goes through Lovable or the authenticated app/browser. See [`ENVIRONMENT.md`](../../ENVIRONMENT.md).**

- **Database and deploy are LOVABLE-MANAGED.** There is NO standalone Supabase to log into. All SQL runs in **Lovable's SQL Editor**; all edge redeploys via **Lovable → Edge Functions → redeploy** (Publish ≠ edge redeploy).
- **Classify every change before you touch it.** [`docs/ARCHITECTURE_REVIEW.md`](../ARCHITECTURE_REVIEW.md) sorts changes into Class A (docs/tests/UI → no review), B (features/endpoints/queries → one reviewer), and C (storage/providers/auth/rendering/timelines/benchmarks/security/orchestration → **architecture + product + security sign-off before merge**). Security posture and known risks live in [`SECURITY.md`](../../SECURITY.md) + [`RISK_REGISTER.md`](../../RISK_REGISTER.md); test health is **always** reported by category per [`docs/TEST_TAXONOMY.md`](../TEST_TAXONOMY.md).

**The forbidden list is only the `forbidden:` key in [`.deployment/manifest.yml`](../../.deployment/manifest.yml).** Stop if you are about to do any id there. Do not keep a second list in this file. A supabase CLI 403 / "wrong account" is a FALSE WALL, not a blocker — do not open a dashboard or stall over it.

Do **not** ask Fendi to paste/run SQL, and do **not** hunt for a separate "Supabase project" outside Lovable Cloud. If in doubt: everything goes through **Lovable**, never a direct Supabase login.

### Chain of command

**There is NO standalone Supabase.** These apps are **Lovable-managed**. The ids and the forbidden list are in the manifest. Do not:

- Run the `supabase` CLI (403 / wrong account = a **FALSE wall**, not a blocker)
- Open supabase.com dashboard for ANY reason — SQL, migrations, or inspection — **unless Lovable links you into it**
- Ask Fendi to paste/run SQL
- Hunt for a separate "Supabase project" outside Lovable Cloud
- Treat "I can't find Supabase" as a reason to stall

| Action | Where |
|--------|--------|
| Code + edge function source | GitHub `main` (this repo) |
| SQL / migrations | **Lovable SQL editor** on the linked Lovable project |
| Frontend live | Lovable **Publish** (from `main`) |
| Edge functions live | Lovable **Edge Functions → redeploy** each touched function |
| Secrets | Lovable Cloud / edge secrets — **never** ask for keys in chat |
| Repo, branch, project ref, Lovable project id, Control Center | [`.deployment/manifest.yml`](../../.deployment/manifest.yml) |
| Local checkouts | [`DISK_RULES.md`](DISK_RULES.md) |

**Publish ≠ edge redeploy.** Always name which functions you redeployed.

Agents run authorized SQL / publish / redeploy themselves via Lovable — do not hand work back asking "where does Supabase live?"

AVT reaches Fal via Control Center `switchx-restyle` (`fal-run`) + `fal-queue-poll`. Grok image uses `XAI_API_KEY` on **AVT** (pick the model by the look, see below). Do not edit Control Center while thinking you are in AVT.

### Other Lovable apps (do not mix IDs)

These four ids are not in the manifest. This table is their only copy.

| App | Supabase id |
|-----|-------------|
| FanFuel / Artist Growth Hub | `vsemrziqxrrfcquxfnwd` |
| Modest Chic Builder | `lkbapymfjcfrnskcdrmv` |
| Continuum Capital Chicago OS | `mdmetmylcfkehugcpbjg` |
| LAAAN Logistics | `vtkvwvahtftpbcvnwbic` |

## ⛔ MODELS AND HIS LIKENESS — decisions by Fendi, binding on every agent (9 and 12 Nov 2026)

**1. Pick the model by the look; every tool stays available.** Fendi, 8 Dec 2026: "I never said no Grok. That's not a rule. But for realism, Grok is not the tool to use. But if we shoot a video where we want virtual reality, fantasy, something of that nature, Grok will be the perfect tool." Earlier wording here ("no Grok on anything that ships", from "We need to demote grok image creator and replace with gemini", 9 Nov, and "Gemini is preferred", 12 Nov) read a preference for realism as a ban; it is withdrawn. Also 8 Dec: every generation button offers every model AVT has (Seedance, Wan 3, Kling, Gemini/Veo, Grok) and the user picks.

| The look | Reach for | Why |
|---|---|---|
| Photoreal still (plate, scene, cutaway, reference) | **Gemini** (`gemini-nano-banana-2.1` via `world-still-proxy`, `model` named) is a strong route. Grok image stays available when he chooses it | his realism choice (9 and 12 Nov). It is not the only still model |
| Photoreal motion from a still, any realistic generated clip | **Seedance** (`montage-shot`, Animate the plate) and **Veo 3.1** on Vertex (`veo-image-to-video`, `video-providers-veo-generate`; the caller names `veo-3.1-generate-001` or `veo-3.1-fast-generate-001`) are both first-class. Google **Gemini Omni 1.2 Flash** (`omni-video`, the caller names `gemini-omni-1.2-flash`, through Control Center's `Frost_Gemini`) is offered beside them (Fendi, 17 Dec 2026, about 6:04 PM CT: "Yes", to adding it on his Gemini API key); it is a separate route, never a fallback for Veo or the other way round. **Genjutsu** (`dress-clip`) dresses real footage. Wan and Kling stay available | Fendi, 16 Dec 2026, 11:28 AM CT: Seedance is not the only approved route; Gemini animations are particularly good for this kind of shot too |
| Fantasy, virtual reality, surreal, stylised | **Grok** (Imagine image and video) is a strong route | his words, 8 Dec. Not a ban on using it when he asks for it |
| A video clip with him in it | his real footage where it exists; otherwise recipe F (point 2 below) | never a model given only stills of him |

**The model is chosen with him per client and per job before work starts** (Fendi, 16 Dec 2026, 11:29 AM CT: "We should not be pigeon holed on models because each client will want something different so have cursor update that and that the approved model should be requested and consulted with me before any work starts so all agents can remember to ask instead of just executing"). One page: [`docs/rules/ASK_WHICH_MODEL.md`](../rules/ASK_WHICH_MODEL.md).

Before a paid generation, `avt_model_choice_get`. If that project or shot has no confirmed model, ask him which model to use and record his words and the time with `avt_model_choice_record`. He can also confirm in the app (the shot screen, Confirm model). A paid call is refused until the call uses a model he confirmed. A dry run and a $0 call are not refused. Sends on a confirmed model then go without asking again for that same model. A different model goes back to him first.

No tool names a winning model. The confirmation is a row, not a rule written into the tool. Seedance, Veo 3.1, Wan, Kling, Gemini, Grok and Genjutsu all stay available. A skill may name a tool (`animate-a-still` names `montage-shot`). It does not lock the model. The 8 Dec line that this was only a mapping step and not a gate is amended by the 16 Dec instruction: agents were executing without asking. The old per-call `grok_approval` gate, which singled out Grok, stays removed. Billing and surfaces for the three Grok products: [`GROK_LANES.md`](GROK_LANES.md).

His 8 Dec words still hold for when to ask: "An agent needs my words before sending any job we should be consulting and picking the best model for the video we are doing. Each job is unique", then "Not each generation but before during the mapping process" and "This should not be hard coded in the tool".

**2. Him in generated b-roll: generate it, with his face built from HIS sources** (Fendi, 12 Nov: "the face redraw isn't an issue").

- **Generating him doing things he never filmed is allowed and expected.** Approved, all "PERFECT!" (6 Nov): c026 seated on the carousel rail (`081a4ddf`), c033 leaning at the kitchen island (`20b8c185`), c039 at the platform pillar (`d90d6f29`). He filmed none of those actions. Missing footage of an action is **never** a reason to refuse a shot.
- **The route is recipe F** (`montage-shot`, `docs/recipes/BROLL_WITH_HIM_STILL_MOUTH.md`): the action comes from the lines; his face comes from **his face photographs in the tool** (the `character_features` face set, sent by default) plus `@Video1` = a stretch of **his real footage** in the outfit where he is not rapping. Bigger is better: cut the window from the 4K original, cropped waist-up. There is no minimum face size; the result is judged, not the input.
- **The face put-back keeps the face of the clip it runs on.** On his real take that is his real pixels; on a generated render it is the render's face. It does not paste his real face onto a pose he never filmed. So: real footage of the action exists → use it (his pixels, `place_him_over_plate.py`); it does not → recipe F (his likeness from his photos), then the clothing swap + put-back if the outfit changes.
- **Never the source of his face:** a generated still of him (Gemini, Grok or any) fed to a video model, or text-to-video of him. That is what failed on Hyenas ("the person was clearly not me in the face").
- **A redraw of him is judged by the result, not banned outright** (Fendi, 25 Nov 2026: "redraw of me is fine if we can redraw my exact pixels back onto my face or the face passes the same rating as a redraw or original pixels"). A route that redraws him is open when his exact pixels are put back on his face (the put-back, proof 0) or the face passes the same `face_check.py` sheet his original pixels pass. Say which of the two the route relies on and post the sheet. Never rule an option out only because it redraws him.
- **A redraw of his rapping take passed once** (Fendi, 26 and 27 Nov 2026, Meditate, 4 s at 480p, an action added to his take with the Seedance video edit: "the face redraw as generated looked clean. That's definitely a pass", "the timing of the wording in the lip sync was accurate"). His face laid back onto that redraw failed ("The face was warping on clip 3"). His limit: "This is a short clip"; a longer or different draft is judged again. Run sheet: [`docs/recipes/ALTER_ACTION_ON_A_RAPPING_TAKE.md`](../recipes/ALTER_ACTION_ON_A_RAPPING_TAKE.md).
- **The lip rule names the tool that failed; it is not a ban on every lip sync** (one page: [`docs/rules/LIP_SYNC.md`](../rules/LIP_SYNC.md); Fendi, 10 Dec 2026, about 7:30 AM CT): "My lip rule should be specifically to lip sync tool that doesn't work not a vague rule. We use scenario lip sync which works and face put back on generated performance shots already". The tool that failed is `lipsync-shot` (`fal-ai/sync-lipsync/v2`, a mouth repainted from the song's audio), rejected 17 Oct 2026: "a lot of the lip sync footage alters my face and looks crazy" (all 21 clips marked unusable; [`docs/handoffs/HANDOFF_CHICAGO_SCENES_2026-10-16.md`](../handoffs/HANDOFF_CHICAGO_SCENES_2026-10-16.md)). That tool stays out. Scenario's lip sync ([`scenario-alter-swap`](VERIFIED_METHODS.md#scenario-alter-swap), which keeps a mouth-sync check) and the face put-back on a generated performance shot are in use. The agent's reading, not his words: any other lip-sync tool is untested, not banned, and is judged on a draft he sees, as any redraw of him is.
- **Judge the output:** `scripts/edit/face_check.py` sheet against his face pictures + `scripts/edit/mouth_scan.py` (mouth at rest) on every render, posted with the clip. Fendi decides whether the face is him. A rejected face is re-rolled (different window, different staging), not argued.

**The exact technique (clothes, face put-back, placing him in any scene): [`docs/recipes/HIS_FACE_IN_ANY_SCENE.md`](../recipes/HIS_FACE_IN_ANY_SCENE.md).** Full run-book: `.claude/skills/avt-music-video-build/SKILL.md` §3–§4.

## Engineering principles (read every session)

**Benchmarks are DERIVED FROM EVIDENCE, never RECALLED FROM MEMORY.** Never certify a benchmark, golden set, or reference fixture by approving items "because they seem right" — derive them via a documented, versioned selection algorithm, present the evidence (scores, margins, review artifact) for human approval, then freeze read-only with full provenance. Canonical spec: [`docs/REPRODUCIBLE_BENCHMARK_SYSTEM.md`](../REPRODUCIBLE_BENCHMARK_SYSTEM.md) — read it before creating, certifying, or modifying any benchmark.

**Evidence taxonomy:** every claim in any audit, benchmark, or report is labeled exactly one of **VERIFIED** (proven — cite it) / **OBSERVED** (seen, not proven) / **HYPOTHESIS** (needs a named test) / **DECISION** (intentional + rationale) / **RECOMMENDATION** (proposed). Never let a HYPOTHESIS read as VERIFIED.

## Disk (never violate)

**Failure mode (2026-07-20):** Opening iCloud `FENDI FILES/VIDEO/MODEST Member Only shots` hydrated huge media onto the Mac SSD and nearly filled the disk. iCloud paths are placeholders — any read / recursive `find` / `grep` under a parent **downloads** files.

The checkout paths, the T7 rule, and the forbidden iCloud paths are only in [`DISK_RULES.md`](DISK_RULES.md). Read it before any filesystem search. Never fall back to iCloud. If T7 is missing, stop and ask.

**Show every output (Fendi, 14 Oct 2026):** post each generated clip and still into the chat as soon as it exists (inline file), not just a path or asset id.

## Building a video

Choosing a tool or method: [`VERIFIED_METHODS.md`](VERIFIED_METHODS.md) overrides older handoffs. `.claude/skills/avt-music-video-build/SKILL.md` is the run-book for any new video, any cutter handoff and any review of a delivered cut (the YSL lessons, 9 Nov 2026). Performance shots obey its motion budget (§3); photoreal stills go to Gemini (§4); the tool gaps we are looking to close are in `docs/capability/GAPS.md`. Current state of a video: [`docs/videos/_index.md`](../videos/_index.md).

**Meditate: [`docs/videos/meditate/build/README.md`](../videos/meditate/build/README.md) is read before any step on a shot** (Fendi, 8 Dec 2026: "A folder with Md files that you have to reference before executing that breaks down step by step our verified process so we quit wasting time and money"). Every performance shot, any camera, goes through the built Blender set (today's "built Blender set" is one still on a depth mesh, `terrace_set2.py`, not the full 3D set that "Full 3D means full 3D" asks for) and the full approved chain; a step that does not run on a camera is ported, never skipped; every post lists the steps run against the chain. **Every video: [`docs/avt-toolset/README.md`](../avt-toolset/README.md)** lists every AVT tool; check it before building anything by hand.

## Hard product rules (wardrobe)

1. Asset processing runs through AVT / its edge functions — no ad-hoc local image pipelines in the agent sandbox.
2. No AI-regeneration of garment imagery; pixel preservation is mandatory.
3. Fix the tool, not workarounds. Minimize scope.

## CANONICAL: clothing swaps on Fendi's real footage keep his real face (approved 18 Oct 2026)

**Read [`docs/recipes/FACE_PRESERVING_CLOTHING_SWAP.md`](../recipes/FACE_PRESERVING_CLOTHING_SWAP.md) before any wardrobe change on a performance take.** The loadable run-book, with the AVT tool set, is the skill [`.claude/skills/avt-clothing-swap/SKILL.md`](../../.claude/skills/avt-clothing-swap/SKILL.md).
- Genjutsu dresses the whole frame, which redraws his face.
- The canonical method then composites only the garment and cap back over the original frames. The face from the brows down, beard, hands and mouth stay the take's own pixels (proof printed: 0 difference).
- Approved by Fendi on c033 (final asset `5482b35b`).

**Before posting any shot with him, check it against [`docs/SHOT_RULES.md`](../SHOT_RULES.md) (locked, 5 Nov 2026) and say so in the post.** Every method with him in a shot, and which applies when: [`docs/recipes/README.md`](../recipes/README.md). AI b-roll with him in it (mouth at rest) is [`docs/recipes/BROLL_WITH_HIM_STILL_MOUTH.md`](../recipes/BROLL_WITH_HIM_STILL_MOUTH.md); the swap page's "Run on a new take" is the run-book for a new shot.

**Integration gap:** AVT's Dress and Region swap do **not** run this yet. It is the offline script `scripts/edit/body_only_swap.py`. Until it is in the app, a whole-frame Dress output is an intermediate, never the final picture.

Never use the lip-sync tool that failed (`lipsync-shot`, `fal-ai/sync-lipsync/v2`) on Fendi. (Amended 25 Nov 2026: a redraw is judged by the result. Amended 10 Dec 2026: the lip rule names that tool; Scenario's lip sync and the face put-back on a generated performance shot are in use. See "MODELS AND HIS LIKENESS" point 2.)

## LOCKED: Video garment-swap architecture — keyframe + propagation (do not drift)

**Canonical doc:** [`docs/VIDEO_SWAP_ARCHITECTURE.md`](../VIDEO_SWAP_ARCHITECTURE.md) — read it before touching any video-swap code. This section is the short form; the doc is authoritative.

**For Fendi's real performance takes (18 Oct 2026):** the swap engine is Genjutsu object-swap, and the final picture is the face-preserving put-back in [`docs/recipes/FACE_PRESERVING_CLOTHING_SWAP.md`](../recipes/FACE_PRESERVING_CLOTHING_SWAP.md). On real footage that canonical method takes precedence over the keyframe/propagation lane below.

**Provenance:** Confirmed **unanimously** by Grok + Gemini + ChatGPT (2026-07-27). Matches the repo's own earlier pivot handoff [`CURSOR_HANDOFF_video_clothing_swap_pivot.md`](../../CURSOR_HANDOFF_video_clothing_swap_pivot.md) (**2026-06-21**, commit `228226f`) — the decision Phase 2b drifted from. This re-lock exists so that drift does not recur.

**Amended by Fendi, 9 and 12 Nov 2026: keyframes are made in Gemini, never Grok** (see "MODELS AND HIS LIKENESS" above). Where this section says Grok, read Gemini.

**PRODUCTION PATH = Gemini keyframe generation + temporal propagation.** Do **NOT** scale independent per-frame VTON / `switchx-restyle` to full-length videos.

**WHY:** Single-image engines (`switchx-restyle`, `vton-frame`) have **no temporal state** → independent per-frame sampling produces **"boiling"/flicker**. "Reference-lock" fixes only the *target garment*, **not** temporal consistency. Masked-lock (**Phase 2c**) is **ORIGINAL-FOOTAGE PRESERVATION** (pins face/scene/body), **NOT** garment-region stabilization.

**THE LANE:** approve a few product-accurate Gemini **hero keyframes** (every ~12–24 frames + at pose changes / scene cuts) → **propagate** the approved garment across intermediate frames via optical flow (RAFT / EbSynth-style) **or** a video-native VTON / video-to-video model → **re-anchor** a new Gemini keyframe when flow confidence breaks (large rotations / occlusions) → **composite onto the ORIGINAL footage** + keep the deterministic brand/logo composite for stripe/logo + **face-restore** as safety net.

**Phase 2b (independent per-frame swap) = BASELINE / DIAGNOSTIC ONLY.** Keep its reusable infra (frame extract, ordered storage, Fal routing, bounded concurrency, status tracking, reassembly); **never** make it the full-length production path.

**BENCHMARK before building full** (pick the winner on a short clip):
- **(a)** Gemini keyframe + optical-flow / EbSynth propagation, vs
- **(b)** video-native VTON (`fal-ai/kling/v1-5/kolors-virtual-try-on`, `fal-ai/fashn/v1.5`, Wan2.1 / Kling video-to-video with pose control).

**ENGINEERING PREREQS before any full-length run:**
- Replace fail-fast (one bad frame kills the job) with **per-frame/per-chunk persisted status + retries + resume + skip-completed**.
- Replace `EdgeRuntime.waitUntil` with a **durable chunk job queue**.
- Normalize output filename/format (code names everything `.jpg`).
- Record reproducibility metadata: model, version, prompt, reference-asset hash/version, mask version, seed, transfer mode.

**KILL CRITERION (short 2–4s test):** if it cannot hold Fendi's identity + exact jacket construction + stripe/logo placement + natural occlusion **without visible flicker/morphing**, **STOP and redesign before scaling.**
