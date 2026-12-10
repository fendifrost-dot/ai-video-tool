# Lip sync: the rule names the tool that failed

**Answer:** only one lip-sync tool is out: `lipsync-shot` (`fal-ai/sync-lipsync/v2`), which repaints his mouth from
the song's audio. Scenario's lip sync and the face put-back on a generated performance shot are in use. "No lip
sync" is not a rule and is never a reason to rule a route out.

| | |
|---|---|
| Out | `lipsync-shot` (edge function), model `fal-ai/sync-lipsync/v2` (`supabase/functions/_shared/lipsync.ts`) |
| In use | Scenario's lip sync ([`scenario-alter-swap`](../_shared/VERIFIED_METHODS.md#scenario-alter-swap), with its mouth-sync check). The face put-back on a generated performance shot. |
| His words | "My lip rule should be specifically to lip sync tool that doesn't work not a vague rule. We use scenario lip sync which works and face put back on generated performance shots already" |
| When and where | 10 Dec 2026, about 7:30 AM CT, chat with Claude |
| Stored in AVT as | standing rule `lip-sync` in the project rules document, shown on the project's Approved methods page. Check with `avt_project_rules_get`; a project whose document does not list it has not been saved with it yet. First project: Meditate (`295ebf3f-3d92-449c-be13-e2b0f8b3fbc3`). |

## Evidence

- **The tool that failed.** 17 Oct 2026, YSL: "a lot of the lip sync footage alters my face and looks crazy". All 21
  lip-synced clips were marked unusable
  ([`../handoffs/HANDOFF_CHICAGO_SCENES_2026-10-16.md`](../handoffs/HANDOFF_CHICAGO_SCENES_2026-10-16.md), "Lip-sync
  lane REJECTED"). [`../SHOT_RULES.md`](../SHOT_RULES.md) lists the c009 pass `ed893e0b`: "alters his face and does
  not match".
- **Scenario's lip sync.** 26 Nov 2026, the sweater test: mouth-sync 0.90 against a 0.60 pass mark; his "Yes" and
  "100%" ([`scenario-alter-swap`](../_shared/VERIFIED_METHODS.md#scenario-alter-swap)).
- **A redraw of his rapping take.** 26 and 27 Nov 2026, 4 s at 480p: "the face redraw as generated looked clean.
  That's definitely a pass", "the timing of the wording in the lip sync was accurate"
  ([`alter-action`](../_shared/VERIFIED_METHODS.md#alter-action)). On that one draft, laying his face back failed
  ("The face was warping on clip 3"). That is a result on one draft, not a rule against the put-back.

## What still holds

- B-roll of him keeps his mouth at rest (recipe F,
  [`../recipes/BROLL_WITH_HIM_STILL_MOUTH.md`](../recipes/BROLL_WITH_HIM_STILL_MOUTH.md)); `mouth_scan.py` checks it.
- Where his real take of a line exists, it is the first choice for that line.
- A paid send follows the approved map of the video. This rule decides what may be tried, not what is paid for.
- He judges the face and the mouth on a draft. An agent never marks one passed.

## The agent's reading (not his words)

Any other lip-sync tool is untested, not banned. It is shown to him on a draft before it is used on a shot.

## Earlier wording this replaces

"Never use generated lip-sync or a face-altering pass on Fendi", "a mouth generated from audio (lip-sync) stays out"
and "No lip-sync" in `HARD_RULES.md`, `VERIFIED_METHODS.md`, the build skill, the recipes index and `SHOT_RULES.md`
rule 1. Those lines were amended on 10 Dec 2026 ([PR #637](https://github.com/fendifrost-dot/ai-video-tool/pull/637)).
The first project rules document in AVT (9 Dec 2026) said `mouth: no_alteration` and
`likeness: no_generated_likeness`. The format now also takes `failed_lip_sync_tool_out` and
`his_sources_judged_by_him`, and a project is saved in that wording with this rule beside it.
