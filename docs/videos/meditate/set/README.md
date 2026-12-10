# The Meditate palace, as a built-set plan

`meditate_palace_plan.json` is the plan AVT builds the Meditate palace from (plan format version 1,
`workers/blender/README.md`, "A built set"). It is stored in AVT as the set "Meditate palace"; this file is the
copy of record, and the stored plan is saved from it.

`palace_plan.py` writes it. It starts from the measured terrace in
`workers/blender/__fixtures__/meditate_terrace_plan.json`, keeps what was measured there, and adds the rest of the
palace. Run from the repo root:

```bash
python3 docs/videos/meditate/set/palace_plan.py workers/blender/__fixtures__/meditate_terrace_plan.json docs/videos/meditate/set/meditate_palace_plan.json
```

The layout is the agent's DECISION, on Fendi's word of 10 Dec 2026 that the palace is made up and its details are
the agent's as long as they hold from shot to shot (`docs/videos/meditate/CONTEXT.md`). The terrace is as
measured. Nothing here is an approved result: no build of this plan has been judged by him.

Change the palace by changing `palace_plan.py`, running it, and saving the new plan to the set in AVT. Do not edit
the JSON by hand.
