# Meditate build book: read before executing

Status: binding for every Meditate shot from 8 Dec 2026. Written from the files, scripts and his words; every line
carries its source and a label (VERIFIED / OBSERVED / HYPOTHESIS / DECISION).

Why this folder exists, in Fendi's words (8 Dec 2026): "So you don't forget this any more we need detailed Md files
and folders created for performance shot placements of me in the scene, character continuity rules, blender scene
rules, lighting me, masking me, camera movement and anything else pertinent for this build. A folder with Md files
that you have to reference before executing that breaks down step by step our verified process so we quit wasting
time and money. It's been over 2 weeks".

The failure that triggered it (8 Dec 2026): A2 and B4/B5 on camera 6550 were built as a 2D blend over a 1080p Seedance
plate stretched to 4K, with a colour table in place of the relight, and the post did not say so. His words: "You
didn't describe what steps you took opposed to what steps we approved", "We created an entire scene in blender why
was that not used like it was for the other How can we get a consistent scene if we don't use the scene we built".

## How to use it

1. **Before any step on a shot, free or paid:** open [`01_THE_CHAIN.md`](01_THE_CHAIN.md), copy its checklist into
   the chat, and tick each step with its evidence (file, asset id, measurement) as you go.
2. **A step that does not run on this camera is ported, never skipped.** If it cannot be ported, say so to Fendi
   before building anything ([`11_CAMERAS_AND_PORTING.md`](11_CAMERAS_AND_PORTING.md)).
3. **Every post of a shot lists the steps actually run against the approved chain**, any difference named, plus a
   native 4K still of him ([`09_CHECKS_AND_POSTING.md`](09_CHECKS_AND_POSTING.md)).
4. **One change per pass.** A known defect in the chain (listed in each page) is changed only after telling Fendi what
   was measured (`docs/PROBLEM_INDEX.md` rule 3).
5. Where a page here and an older page disagree, the newer dated words of Fendi win; the stale lines are listed at
   the bottom of this page.

## The pages

| # | Page | Read it for |
|---|---|---|
| 01 | [`01_THE_CHAIN.md`](01_THE_CHAIN.md) | the approved chain, step by step, with the commands as run; the checklist to tick |
| 02 | [`02_MASKING_HIM.md`](02_MASKING_HIM.md) | Beeble crop and passes, his matte, the earring, the cushion outline |
| 03 | [`03_PLACING_HIM.md`](03_PLACING_HIM.md) | prep, level and place, the 0.9 scale, feet and floor lock, the cushion |
| 04 | [`04_LIGHTING_HIM.md`](04_LIGHTING_HIM.md) | relight to the plate's sun, grade, shadow, what stays protected |
| 05 | [`05_BLENDER_SET.md`](05_BLENDER_SET.md) | the terrace set (`terrace_set2.py`), the moving plate inside it, racks, passes |
| 06 | [`06_CAMERA_MOVES.md`](06_CAMERA_MOVES.md) | the crane, his words on it, proven ranges, lens zooms, framing |
| 07 | [`07_CONTINUITY.md`](07_CONTINUITY.md) | him, the set, the cast, the light: what never changes between shots |
| 08 | [`08_FINISH.md`](08_FINISH.md) | lens (f/11), edges, wrap, grain once, perfmatch, encodes |
| 09 | [`09_CHECKS_AND_POSTING.md`](09_CHECKS_AND_POSTING.md) | the checks, the post template, filing the preview |
| 10 | [`10_GENERATED_SHOTS_AND_SENDS.md`](10_GENERATED_SHOTS_AND_SENDS.md) | Gemini stills, Seedance sends, prompts, the dusk line, ledger; the scene 2 sends, his words on them and the lessons |
| 11 | [`11_CAMERAS_AND_PORTING.md`](11_CAMERAS_AND_PORTING.md) | what exists per camera (6547-6550) and what must be ported; the shot list's camera for each rap slot; a camera 6550 window step by step |
| 12 | [`12_SCENE1_STATUS.md`](12_SCENE1_STATUS.md) | scene 1 slots A1 to C1, what is locked, what must be rebuilt |

Every stage: check [`docs/avt-toolset/`](../../../avt-toolset/README.md) for an AVT tool before building anything by hand.

Still binding beside this folder: [`docs/PERFORMANCE_SHOT_ORDER.md`](../../../PERFORMANCE_SHOT_ORDER.md) (the 8 steps;
this folder is its Meditate detail), [`docs/SHOT_RULES.md`](../../../SHOT_RULES.md),
[`docs/PROBLEM_INDEX.md`](../../../PROBLEM_INDEX.md),
[`docs/recipes/HIS_TAKE_IN_A_BUILT_PLATE.md`](../../../recipes/HIS_TAKE_IN_A_BUILT_PLATE.md) (the why behind steps
B1-B7), the Meditate [`CONTEXT.md`](../CONTEXT.md) (open decisions).

## Path keys used in every page

| Key | Path |
|---|---|
| `STUDIO` | `/Users/workhard/avt_work/meditate_2026-11-26` (working folder on the Mac Studio) |
| `RAP` | `STUDIO/rap` (the rap chain scripts and per-shot folders) |
| `INT` | `STUDIO/integrate` (relight, grade, carry, foot lock) |
| `T7` | `/Volumes/T7/_avt_work/meditate_2026-11-26` (media; never delete or overwrite there) |
| `T7H` | `T7/HANDOFF_SHOT1_BUILT_2026-11-27.md` (the long build log, §1-§123; grep it, do not load it whole) |
| `LEDGER` | `T7/LEDGER_MEDITATE_2026-11-26.md` (append a row per paid send) |
| `REPO` | this repository |

VERIFIED (`ls -la`, 8 Dec): `STUDIO/terrace` is a symlink to `T7/internal_moved_2026-12-05/terrace`, a different
folder from `T7/terrace`. `T7/terrace` holds `cam_cfg.json`, `cams_solved.json` and `layers_6548/6549/6550`; the
6547 shot layers (`layers_6547_*`, `layers_rap_*`) are under `STUDIO/terrace`. Name the full path in every command.

## Stale lines elsewhere (OBSERVED 8 Dec; newer words win)

- `.claude/skills/avt-music-video-build/SKILL.md` §4 says Gemini video is "not a production route", and
  `HARD_RULES.md` / `PROBLEM_INDEX.md` name `world-still-proxy` (paid API) for stills. Fendi, 5 Dec: "You should be
  using higgsfield api and all image generations get built in browser using my Gemini subscription"; 6 Dec, on Gemini
  video: "it can be used for both but just not in fighting it seems". See page 10.
- `PERFORMANCE_SHOT_ORDER.md` step 7 asks for the `face_check.py` sheet. On his real take that is withdrawn (Fendi,
  7 Dec: "Why are you checking for my face this is my actual footage"). `RAP/finish_rap.sh:51` and
  `RAP/checks_rap.sh:19` still make the sheet: do not post it. See page 9.
- `INT/relight_plate.py` docstring says `--face (0.80)`; the code default and the run value are 0.85. See page 4.
- `T7/terrace/cam_cfg.json` still holds the unhalved 6550 move; the rendered move was halved. See page 5.
