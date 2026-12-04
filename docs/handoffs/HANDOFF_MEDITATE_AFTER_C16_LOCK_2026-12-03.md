# HANDOFF: Meditate after shot 1 c16 is locked, for Claude (3 Dec 2026)

For: Claude. Fendi, 3 Dec 2026, 9:33 AM CT, his own words: "we won't touch the ears of the monk let's move forward please draft a handoff to claude."

What it is: Meditate shot 1 on the terrace (board c004 / camera-map S06) is **LOCKED as is** at version c16. No further passes on this file: no paint-out of the middle monk's ear specks, and no front-right cushion contact strip, unless Fendi asks in his own words. This handoff is the next step for the video, not a rebuild of the locked shot.

Clocks: the locked clip's frame 1 is song 16.886 s; the clip runs song 16.886–24.886 s (clip 0.000–8.000 s, 192 frames at 24 fps). The cut plan uses only the shot's first 5.894 s (song 16.886–22.780 s, camera-map S06). His take: IMG_6547 file 35.0–43.0 s (the cut uses 35.0–40.894 s). Do not move the cut or the song.

## 0. Start state

| | |
|---|---|
| Repo, branch | `fendifrost-dot/ai-video-tool`. As of the c16 handoff (3 Dec): `origin/main` at `a39e1af9`; the Mac Studio checkout is at `d05f3264` (2 commits behind, neither touches this shot). Recheck before you commit. |
| Open PRs | #557 (docs: order of steps for a shot with him in a generated place), open, Fendi's to merge. The locked-shot recipe belongs next to that, in `docs/recipes/`. |
| Backend | Lovable-managed only, project ref `qoyxgnkvjukovkrvdaiq`; pre-flight in `docs/AGENT_BOOTSTRAP.md`. **No edits through Lovable chat.** |
| Money | ledger: T7 `_avt_work/meditate_2026-11-26/LEDGER_MEDITATE_2026-11-26.md`. c14, c15 and c16 cost $0. Last paid row on record: 12 Beeble credits on 2 Dec (525 → 513), on Fendi's word "Yes, 24 credits". Recheck the ledger. $0 unless Fendi approves in his own words. |
| Run notes | T7 `_avt_work/meditate_2026-11-26/HANDOFF_SHOT1_BUILT_2026-11-27.md` sections 79–82 (c14–c16 and the review handoff). Add a lock row after you file it. |
| Recipe draft | Mac `/Users/workhard/avt_work/meditate_2026-11-26/integrate/RECIPE_INTEGRATE_HIM_INTO_A_PLATE_DRAFT_2026-12-01.md` (sections 0–13; 13 is c16). Fendi asked for a write-up of what made this shot right, once the reviews were back. The draft was to go to `docs/recipes/` on his word after that. The reports are back and he has said to move forward. |
| Earlier handoffs | `docs/handoffs/HANDOFF_MEDITATE_SHOT1_C16_REVIEW_2026-12-03.md`; `docs/handoffs/HANDOFF_MEDITATE_SHOT1_C13F_REVIEW_2026-12-02.md`; box `/workspace/look_review/handoffs/claude_meditate_integration_2026-12-01.md`. Camera map v2: box `/workspace/meditate/blender_camera_map/v2/meditate_camera_map_v2.json` (also in AVT `camera_map/v2/`). Lean plate plan (27 Nov, plan only): `/workspace/meditate/team_notes/lean_plate_plan.md`. |

## 1. The lock record

c16 is locked as is. Do not change the picture.

| | |
|---|---|
| File | `shot1_terrace_c16_song_phone.mp4` (8 s, 2160×3840, 24 fps, with the song). Same bytes as the AVT asset. |
| sha256 | `be1196b409d395ab53169a400fab4a3b339ad6bebaeb03c49edd56e617319e63` |
| AVT | Project Meditate `295ebf3f-3d92-449c-be13-e2b0f8b3fbc3`. Asset **`51480f42-a8ec-4f5b-8f7e-d1b253e75a7e`**. Bucket `project-exports`, path `<owner>/<project>/shots/meditate_c004_shot1_terrace_c16_6547_song16.886-24.886.mp4`. Parent is c13f `2f162651-96e6-458f-b6f0-e281bf5b92c9`. Board shot c004 `08f7f3f4-d34c-47b2-87cf-22bebc0c74a8` (camera-map S06). |
| Board state as of 3 Dec ~9:36 AM CT (America/Chicago), before this handoff | Asset still `approval_status` **pending**, filed for review only, **not** the board's primary. Shot row still `status: planned`, `locked: false`. **You** should set c16 as primary/approved on c004 without replacing the file. Do not leave the lock only in a notes file. |
| Fendi | 3 Dec, on c16: "from my eye this is ready." Then 9:33 AM CT: "we won't touch the ears of the monk let's move forward." |
| Team verdicts, all **lock as is** (the lock is now Fendi's) | **Director** (at speed and on stills): it reads as one photograph; leftover flaws only show on zoomed stills; optional $0 pass she did not need in order to lock was a front-right cushion contact strip, 8–12 px, mostly frames 1–100. **Claudia:** the sharper stone behind his head at frames 121–192 reads as natural depth, not as wrong; leftover known items are static, off-centre and small; the only optional follow-up she named was the ear-speck paint-out, only if he spotted them. **Measured review** (`/workspace/look_review/c16/REVIEW_c16.md`): monks/racks/weapons detail about 1.9–2.3× vs c13f; he is unchanged from c13f (head/robe luma diff 0.000; mouth-tile contrast corr 1.0000 at lag 0); audio md5 identical to c13f; joins 96→97 and 120→121 show no step; optional $0 pass was the same ear-speck paint-out. |
| Declined passes | Ear-speck paint-out on the bowing middle monk, frames 16–26: Fendi said we will not touch it. Front-right cushion contact strip: skipped unless he asks. No other pass on this file. |

## 2. Where to look

**A. In AVT (the locked file).** Asset `51480f42-a8ec-4f5b-8f7e-d1b253e75a7e`, as in section 1. Get it with `avt_signed_url` on your own credential if you need to check the bytes. Do not re-upload it. No signed URL, token or key in any message, commit or PR.

**B. On the Mac Studio.** `/Users/workhard/avt_work/meditate_2026-11-26/`. The clip Fendi watched is `review_c16_2026-12-03/shot1_terrace_c16_song_phone.mp4` (same sha as the AVT asset). Layers, scripts and the recipe draft live under that same tree (`him/`, `terrace/`, `integrate/`). New working files go here. The T7 is read-only for agents except the notes and the ledger.

**C. On the box, the three reviews and stills.** `/workspace/look_review/c16/REVIEW_c16.md`, `sheets/`, `crops/`; Director sheets in `dir_frames/`; Claudia crops in `claudia/`.

**D. The cut.** Camera map v2, 50 shots, song 0:00–2:38. Locked piece = **S06 only**. Opening S01–S05 (song 0.000–16.886) and everything after 22.780 s are not built as locked comps.

## 3. OBVIOUS PROBLEM FIRST

The locked file is only one slot in a 2:38 cut: camera-map S06 / board c004, song 16.886–22.780 s (the 8 s file is longer; assembly uses the first 5.894 s). It is not the start of the video, and it is not yet primary or approved on the board. The very next cut, **S07** (song 22.780–26.773 s, CAM36-TwoShotTruck, a fight-only side insert), needs a **new paid generation** — quote first, do not spend. The recipe that made c16 work is for putting his real 4K take onto the **terrace plate (T1)** with the crane; do not assume every remaining "him" shot uses that same plate (S01–S02 are described as the hall; confirm the plate and the take window before you apply it). And the per-shot recipe is still a draft on the Mac, not yet in `docs/recipes/`.

### Proposed solutions (do these in order, $0 unless a later step is a quote)

1. **File the lock, $0, no picture change.** Promote the existing asset `51480f42-...` to primary and approved (and tag it locked if that is the house convention) on board shot c004. Tag older review versions superseded if that is the pattern. Do **not** use a tool that re-inserts or replaces the file; if the only tool would create a new row or rewrite the object, stop and say so. Update the shot row so it is no longer `planned` / unlocked, if you can do that without touching the media. Record the lock (sha, asset id, Fendi's 9:33 AM CT words, the three verdicts, the declined passes) in the T7 run notes and ledger. Copy the locked media and the review pack to T7 `_avt_work/meditate_2026-11-26/` with sha256 verified; never delete anything on the T7; never overwrite Hyenas full_v3/v4, the P&L locked files, or Partnership LOCK_v2c.
2. **Finish the recipe write-up, $0.** This is the write-up Fendi asked for once the reviews were back. Take the Mac draft, check it against the three reviews' "what made this version work" lists (sharpness match of the scene to him; still-detail carried by the video's motion, no pop on the bows; nothing done to his pixels; relight/grade him to the plate, which is allowed; sun shadow and contact; 0.9×; the crane; one grain pass last; f/11 instead of the smear at f/4). Put the finished recipe in `docs/recipes/` as a **docs-only** PR. No media of him or the song in the repo. No Lovable. Recheck how far the Mac checkout is behind `origin/main` first. PR #557 is the related open docs PR; do not collide with it.
3. **Plan the next shot, $0; do not generate anything paid.** Come back with a short plan before you build:
   - Next in the cut is **S07** (22.780–26.773 s, fight-only insert). Quote Higgsfield/Seedance (and any stills it needs) and wait for Fendi's own words. Stretch any Alter or Seedance clip to the source length (~5% fast is the usual miss) before audio or a render.
   - Next $0 "him on a plate" shot after the lock is **S08** (26.773–34.435 s, CAM04-PullOutReveal, take window 44.887–52.549 s): a pull-back with a monk walking across in front of him. The opening **S01, S02, S05** (song 0.000–16.886, also "$0 comp on his real take") still sit in front of the locked slot. Confirm which plate each one uses (terrace T1 vs the hall) and which take window, then recommend the first $0 recipe apply — likely S08 and/or the opening, not S07. One build, then one review pass, then show Fendi.

Do not start a paid job, a Beeble run (513 left on last check), or a plate regen in this pass.

## 4. Known leftovers — do not "fix" them

All of these stay on the locked file. They were known before the lock (the sharper lens exposed some of them). Do not reopen them, and do not "clean them up" while applying the recipe to other shots unless Fendi asks.

1. **Right-edge monks:** a pale patch on the rear monk's forehead and a pale line along the front monk's lap (clearest around frame 96, song 20.844 s). Three $0 fixes were already tried and each was worse.
2. **Pale see-through rectangles on the floor by the left rack's foot** (clearest around frames 44 and 96, song 18.68 / 20.84 s; they run about frames 20–96). They are in the approved Gemini still. Director called this the most newly visible plate tell; it is faint at phone size and she judged it invisible at speed.
3. **Two white specks at the bowing middle monk's ears, frames 16–26** (song 17.511–17.928 s). In the Seedance video. Fendi: we will not touch them.
4. **Prayer flags** are soft; the flapping ones are the video's.
5. **A diagonal seam** in the floor texture left of the right-edge monks (around frame 96).
6. Still true from c13f: the bird in the sky at frames 117–125 is the plate's; the back-left monk turns orange and bows (the plate's content); a thin sliver of shadow left of the cushion; the warm edge light is a look Fendi's Director asked for; 0.9× is Fendi's number.
7. **Front-right cushion hover / contact**, mostly frames 1–100: Director's optional 8–12 px contact strip. Skipped unless Fendi asks.
8. Slightly hard/bright teeth at frames 156, 170 and 192: his pixels, same as c13f. Do not soften him or the teeth.

Also do not re-propose, on this shot or as a default on the next one, the items already rejected: c14's darker shadow / darker-cooler front / broken cushion edge (Fendi preferred the reviewed look); putting the f/4 blur back; lifting his blacks or haze, softening him 0.5–0.8 px, a separate contrast step, a planar re-track of the floor, or regenerating the plate at 1 m eye height, unless you have **new numbers** and Fendi's word.

## 5. Standing rules (carry all of these)

- **Do not move the cut or the song audio.** Slot boundaries and the 16.886–24.886 s window (cut 16.886–22.780 s) are fixed. Snap any new cut to the waveform and the map, not to unverified Whisper labels.
- **His identity, real mouth and performance stay intact.** Mouth sync must match the take; his face must be clearly him. No generated lip-sync, no face pass, no AI upscaling of him or the final composite, no relight model that redraws him.
- **Relighting and grading him to match the scene is allowed** (Fendi, 1 Dec). Hold identity and mouth-sync checks. Make it part of the repeatable per-shot recipe.
- **Grain is one global pass, last.** It is already on the locked c16 file. No second grain or lens pass over that file. If a look pass over a larger cut is wanted, start from the pre-grain comp (`him/comp_c16.mp4`) and say so.
- **Photoreal, never CGI.** No red or blood on him. No white Challenger. Never use take 81.
- **Stretch Alter and Seedance clips** evenly to the source length before the audio goes on and before any render, then re-check mouth sync. They come back about 5% fast.
- **$0 unless Fendi approves in his own words.** An agent's approval never counts. Quote credits first. No paid GPU or production deploys without him. Beeble has 513 left on last check; do not use it.
- **Storage:** lasting files go to AVT and the T7. Never delete anything on the T7. No `out/`, `dist/` or `build/` folders for keepers. Nothing on iCloud paths. New files go on the Mac Studio. No media of him or the song in the repo.
- **Protected files:** never overwrite Hyenas full_v3/v4, the P&L locked files, or Partnership LOCK_v2c.
- **No edits through Lovable chat.**
- **Team:** only Director, Claudia, 3D Animation Bot and Animator. Never include any Continuum agent in AVT conversations, reviews or handoffs. Send results straight to Fendi.
- **Review:** show every render immediately, with plain-words notes, and let Fendi decide. Cap Director and Claudia at one build plus one review pass, then lock.
- **Generation split:** Alter Swap for swaps; Higgsfield for new Seedance generations and Genjutsu.

## 6. Report back

To Fendi, as a status (nothing marked approved until he says so):

- Confirm the lock filing: asset id, sha256 of the primary, what you changed on the board (and what you did not), and where the T7 copy lives with its verified sha.
- The finished recipe: path, and whether a docs PR is open (number if so).
- The next-shot plan: which shot you recommend building first and why, which plate and take window it uses, and any credit quote (do not spend). One recommended next build only.
- Any blocker (Mac offline, T7 not mounted, a tool that would have rewritten the locked file, checkout behind main).
- Each finding on any new work, with a frame number, both clocks (`song 21.886 s (clip 5.000 s, frame 121)`), where in the frame, and whether it was seen at speed, only on a still, or measured.

## 7. Paste command for Claude

Shot 1 on the terrace (board c004 / camera-map S06, asset 51480f42-a8ec-4f5b-8f7e-d1b253e75a7e, sha256 be1196b409d395ab53169a400fab4a3b339ad6bebaeb03c49edd56e617319e63) is locked as is at c16 — Fendi, 3 Dec 9:33 AM CT: "we won't touch the ears of the monk let's move forward"; Director, Claudia and the measured review all said lock as is; do not paint out the ear specks or add the cushion contact strip unless he asks, and leave the other known leftovers (right-edge monk patches, floor rectangles, floor seam, soft flags, plate bird, orange bowing monk, shadow sliver, warm edge, 0.9×, hard teeth) alone. First, $0, file that lock on the board: make the existing c16 asset primary and approved on c004 without re-uploading or replacing the file, copy it to the T7 with a verified sha (never delete on the T7, never overwrite protected files), and record the lock in the run notes; then finish the per-shot recipe write-up from the Mac draft plus the three reviews and open a docs-only PR to docs/recipes/ (no media of him, no Lovable); then come back with a next-shot plan before you build — S07 is the next cut but it is a paid fight-only insert, so quote and wait; the next $0 "him on a plate" work is S08 and/or the still-unbuilt opening S01/S02/S05, after you confirm each shot's plate and take window. Do not move the cut or the song; keep his identity, mouth and sync; relighting him to the scene is allowed; grain is one global pass, last; no AI upscale of him or the final; stretch Alter/Seedance clips to source length; $0 unless Fendi approves in his own words.
