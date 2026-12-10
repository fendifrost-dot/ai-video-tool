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

The file of record is written with `--textures` added to that command: scanned surfaces in place of the worked-out
ones. Since 10 Dec 2026 that switch also asks for three plan options (`workers/blender/README.md`, "Irregular
paving", "Haze by distance", "The sun's glow"): the two terrace floors (`terrace_floor_back`, `terrace_floor_front`)
are irregular paving, the sky has haze by distance, and the sun has a glow. Their numbers (10 Dec 2026, second
pass): flags 0.26 to 0.6 m, `joint` 18 mm, `irregular` 1, `bevel` 4 mm, the joint's earth 6 mm under the stones in
one plain pale grey-tan (no scan); haze from 200 m, `full` 30 km, `strength` 0.5, colour [0.66, 0.74, 0.84]; glow
`size` 14, `strength` 1.4. The haze and glow numbers are the reviewer's, after the first ones (haze 0.85 in the
sky's own colour, glow 18 and 4) burnt the sky out and hid the range. OBSERVED by the agent on one half-size render
of camera 6547 made through the test harness with plain materials in place of the scans, beside the approved
picture: the sky is not burnt out, the range shows through the haze, and the floor reads as hand-laid coursed
paving with earth joints. Not seen: any render with the scans, any full-size render, any other camera. None has
been judged by Fendi. Without `--textures` the script writes the plan it wrote before, byte for byte.
The plan stored in AVT does not have these three yet: `set_plan_save` refuses the new fields until the frontend is published, `avt-mcp` and
`edit-render-worker-api` are redeployed and the Studio worker is restarted on the commit that adds them.

Change the palace by changing `palace_plan.py`, running it, and saving the new plan to the set in AVT. Do not edit
the JSON by hand.
