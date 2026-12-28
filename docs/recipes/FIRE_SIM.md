# Fire, smoke and explosions as a real simulation (`fire_sim`)

**Status: built 21 Dec 2026, not judged.** No result made with it has been shown to Fendi or approved. It is not in
[`VERIFIED_METHODS.md`](../_shared/VERIFIED_METHODS.md) as a method; it is listed there under Needs confirmation.

## Why

Fendi, 21 Dec 2026: Grok Bot's code-made VFX "get about 80% there". The code effects in `scripts/vfx/library.py`
(`smoke_ember_burst`, `fog_haze`, ...) are drawn per frame. They have no physics, no camera, and no light on the
scene. `fire_sim` puts a real gas solver behind the effect. Blender's Mantaflow simulates the fire and smoke, so
they rise, curl, roll and burn out. Cycles renders them through the shot's camera. A floor at the plate's floor
takes the smoke's shadow and the fire's own light. Then the plate is put under it in linear light. He chose to try
the free route first: Blender only, no Houdini, no paid library (21 Dec 2026).

## What it is in AVT

A **native `vfx` job** with `effect: "fire_sim"`, the same job kind Grok Bot already sends for code effects. It
costs $0 and calls no provider. It runs on the edit-render worker, which needs Blender (`AVT_BLENDER`, else
`/workspace/tools/blender/current/blender`, else the highest `/Applications/Blender*.app`).

| Step | File | What it does |
|---|---|---|
| plan | `supabase/functions/_shared/nativeJobs.ts` | `fire_sim` needs `params.camera` and `params.emitters`. Roles: `clip`, plus `matte` when `params.matte` is `true` |
| run | `scripts/jobs/native_dispatch.py` → `scripts/vfx/fire_sim_job.py` | Reads the clip's size, rate and length. Checks the params (`workers/blender/vfx_spec.py`). Runs the two Blender scripts. Copies the clip's audio on, ended with the picture |
| sim + render | `workers/blender/vfx_fire.py` | Gas domain, emitters, bake (OpenVDB cache), Cycles on the CPU. Three passes per frame in one EXR: the effect (premultiplied), the smoke's shadow (shadow catcher), and the fire's light alone on a white floor (light group `fire`, the volume's own emission) |
| comp | `workers/blender/vfx_comp.py` | `under = plate × shadow × (1 + 3·strength·light)`, `out = rolloff(effect) + under × (1 − α)`, then his matte over it. Grain is measured from the clip and added to the effect only |

The worker gives a `fire_sim` job 3 hours and sends a heartbeat every 30 s (`workers/edit-render/native.mjs`), so
the stale reaper does not take a long bake away.

## Queue one (Grok Bot or any agent)

```json
{
  "job_kind": "vfx",
  "project_id": "<project>",
  "input_asset_ids": ["<the clip>"],
  "settings": {
    "effect": "fire_sim",
    "params": {
      "camera": { "kind": "static", "location": [0, -6, 1.6], "rotation_deg": [85, 0, 0], "lens_mm": 30 },
      "emitters": [{ "kind": "fire_smoke", "at_px": [360, 1050], "radius": 0.3 }],
      "quality": "preview"
    }
  },
  "dry_run": true
}
```

`avt_job_submit` with `dry_run: true` checks it. `false` queues it.

| Param | Meaning |
|---|---|
| `camera` | `static` (`location` m, `rotation_deg` Blender XYZ Euler, `lens_mm`, optional `sensor_mm` 36 and `sensor_fit` VERTICAL) or `keys` (one `{location, rotation_deg, lens_mm?}` per frame). For a plate made from a shot guide, use the guide's own camera: a guide's focal is on the frame height (36 mm sensor, vertical fit) |
| `emitters` | 1 to 4. `kind` is one of `fire`, `smoke`, `fire_smoke` or `burst`. Give exactly one of `at` (metres on the floor) or `at_px` (a pixel of the plate's floor, cast through the camera on the emitter's `start` frame). Optional: `radius` (0.3 m), `start`/`end` frames (a burst feeds for 6 frames), `strength` 0.1 to 5, `colour_k` 800 to 4000 (1800) |
| `quality` | `preview`: grid 64, 24 samples, half size. `full`: grid 160 with noise, 96 samples, full size. Nothing else can be set |
| `frames` | defaults to the clip's length. At most the clip's length |
| `wind` | [x, y, z], −5 to 5 |
| `light` | `{ strength }` 0 to 10. Scales the fire's light on the floor (0 = none) |
| `matte` | `true`: a second input, a grey clip that is white where something on the plate (him) stays in front of the fire. Where it is white, the output is the plate's own pixel |
| `grain` | `auto` (measured from the clip) or 0 to 1 |

Measured on the Studio (M1 Max, CPU, 21 Dec 2026) at `preview`, 720×1280: 48 frames of fire took 12 s to bake and
196 s to render. 36 frames of a burst with its light layer took 170 s. `full` is about 16× the render. Run `preview`
first.

## Checks before posting (the effect is a generated picture: [watch it in motion](../PROBLEM_INDEX.md))

1. Watch the clip with the song at its slot. Do not judge it from the strip alone.
2. `result.fire_sim.effect_in_frame` is true, and the emitter's `placed_from_px` is where you meant it.
3. The slide check: with a static camera the base does not move. On a moving plate the camera must be the plate's
   camera (a guide's keys). With no solve of the plate, the effect is only as locked as the camera given to it
   (`slide_tracked: false` says so).
4. With a matte, `matte.solid_pixels_are_the_plate` is true: his pixels were not touched.
5. Post the clip, the strip, and the numbers. Say "not judged" until he judges it.

## What it does not do yet (said in every report as `not_done`)

- **The fire's light does not fall on him** or on anything that is not the floor. That needs a relight of his
  pixels. Beeble Studio does not run on a Mac (Windows or Linux with NVIDIA only). Its web app has no API. The open
  video relighters found on 21 Dec 2026 are non-commercial (RelightVid) or unproven.
- **No camera solve of a handheld plate.** The camera is the one given.
- **Mantaflow's limits.** It has no active developer. It has known glitched-frame and crash reports on high-res
  bakes. Detail at `preview` is soft. Houdini Pyro or EmberGen are better, and neither is free for commercial work
  (Houdini Apprentice forbids it).
- Free CC0 VDB fire and explosion sims exist (JangaFX, the OpenVDB samples) and could be rendered through the same
  passes. That is not built.
