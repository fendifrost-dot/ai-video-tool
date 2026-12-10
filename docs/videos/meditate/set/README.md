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
the `dry_ground_rocks` scan under a pale tint (third pass, below); haze from 200 m, `full` 30 km, `strength` 0.5, colour [0.66, 0.74, 0.84]; glow
`size` 14, `strength` 1.4. The haze and glow numbers are the reviewer's, after the first ones (haze 0.85 in the
sky's own colour, glow 18 and 4) burnt the sky out and hid the range. OBSERVED by the agent on one half-size render
of camera 6547 made through the test harness with plain materials in place of the scans, beside the approved
picture: the sky is not burnt out, the range shows through the haze, and the floor reads as hand-laid coursed
paving with earth joints. Not seen: any render with the scans, any full-size render, any other camera. None has
been judged by Fendi. Without `--textures` the script writes the plan it wrote before, byte for byte.
**Stopped, 10 Dec 2026, about 1:20 PM CT.** Fendi: the 3D scene with its movements is the guide and Seedance on
Higgsfield generates the picture from it; a photoreal CGI set with him placed in it "was never the workflow"
([`../../../rules/BLENDER_SCENE_THEN_SEEDANCE.md`](../../../rules/BLENDER_SCENE_THEN_SEEDANCE.md)). No further look pass is made on this
set. The set is used as the layout: geometry, positions, cameras. The notes below are the record of what was tried.

**Third pass, on the live tool (10 Dec 2026).** The three options went live with commit `722eab1f` and the plan was
built through AVT on the stills-only set (`69330a25`, half-size stills), five times: revision 12 as written (job
`877fe898`), then 13 to 16. Kept (revision 16, job `93f0f710`): the whitewash a warmer white; the racks and the
railing in the worked-out wood in a warm brown, because both wood scans read grey or near black and a tint can only
darken; the joint's earth from the `dry_ground_rocks` scan under a pale tint; the film curve at medium contrast.
Not kept: a sun at bearing 240 (the terrace falls in the monastery's shadow, job `b1b3a4a9`) and at 300 (it lights
the monastery wall and throws the rack shadows to frame right, as the approved picture of camera 6547 shows them,
job `80a56ec1`; but the build book records the sun behind him and to frame right, and his locked shot was lit to
that, so the side of the sun is Fendi's call). OBSERVED by the agent on the four cameras beside the four approved
pictures: the floor reads hand-laid, the wood tone is closer, the sky is not burnt out. Still different: the sky
is flat with no cloud, the range is low-poly and pale with no snow line or valley, the stones' edges are clean
where the pictures' are chipped and their joints are wider, the wood is plain, the wall in shade reads blue-grey,
and cameras 6548, 6549 and 6550 frame the railing and wall differently from their pictures (the four pictures were
generated one by one and do not share one geometry; the set is one geometry fitted to camera 6547). Not seen: a
full-size render, an orbit. None has been judged by Fendi. The main set (`8b8a5dd0`) still holds revision 4.

Change the palace by changing `palace_plan.py`, running it, and saving the new plan to the set in AVT. Do not edit
the JSON by hand.
