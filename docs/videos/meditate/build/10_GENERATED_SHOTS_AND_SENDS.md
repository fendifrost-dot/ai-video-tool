# 10. Generated shots and paid sends

## Routes (his words win over older pages)

| Need | Route | His words |
|---|---|---|
| Any still (place, cast, reference) | **Gemini in his Chrome, on his plan** ("+", Create image, upload, prompt, download 1530x2720) | 5 Dec: "You should be using higgsfield api and all image generations get built in browser using my Gemini subscription" |
| Animating a still, any generated clip, every fight | **Seedance**: `avt_call montage-shot` -> Control Center -> Higgsfield API | same; the connector's balance is never the gate (memory `higgsfield-api-not-the-connector`) |
| Gemini video | allowed for non-fight shots | 6 Dec: "it can be used for both but just not in fighting it seems" |
| Grok | not for Meditate's realism; the tool for fantasy, VR or surreal looks | 8 Dec: "I never said no Grok. That's not a rule. But for realism, Grok is not the tool to use." |
| Him moving his mouth | his real take only | no lip-sync, ever |

Stills that must match a camera: edit a literal layout alone; placeholders for objects; white-paint mattes; "figure
removed" for what is behind (memory `gemini-camera-exact-stills`).

## montage-shot (Seedance) mechanics (VERIFIED in use, 7-8 Dec)

- Plate lookup: the newest `variation_scenes` row on variation `b8a2b84e-7a12-4760-b0d1-cae17f91ca2f` covering the
  shot start, then the newest `world_still` asset whose metadata `scene_title` equals that scene's name. Insert the
  scene row and the still asset first (B2n: scene `41a2be64`, still `b69ad9a3`).
- **The dusk line**: `continuous` mode appends YSL's "a cold blue winter dusk … snow in the air"
  (`supabase/functions/_shared/continuousPrompt.ts:47-48`) unless the shot row names a lighting entity (PR #564:
  `spec_json.continuity.lighting` = the Meditate entity `TERRACE_DAYLIGHT`, continuity_entities `e86e9dfd`). Montage
  mode still says "muted warm night colours" (`_shared/montagePrompt.ts:14`). **Every Meditate send writes the light
  in full in the action text**: "bright hard morning sun … no dusk, no snow falling, no frost, no lamps". On a crane
  scene "same daylight" came back as night (T7H:2994).
- Results: `provider_jobs.response_payload_json->>resultUrl` (`avt_job_status` does not read provider_jobs). Save the
  raw to the T7 (`T7/gate/<slot>/<slot>_<job>_raw.mp4`) with its sha256.

## Prompt rules

- **A verb per figure**, staggered starts, own speeds; never a column in step (memory `no-lockstep-crowds`).
- **Slow motion**: "a high-speed camera so the action plays in extreme slow motion", "keep moving the whole time", one
  continuing verb per man, "Never a freeze frame". "barely moving / hangs" comes back frozen (T7H:3082-3100).
- **Fights**: handheld close camera, a named stance, attacker A answered and still standing, attacker B "At once",
  "HARD CUT" with the light restated; never blood, gore or wounds; a staff is "a plain wooden staff … no blade"; under
  1,200 characters (T7H:2990-2996). Everyone active; angle changes with crane and handheld shake; never him standing
  on the cushion.
- **The rush**: men in black climbing rock on grapples and ropes, guards on watch dropped by arrows, every intruder
  his own action and timing (page 7).
- Keep good frames: log clean stretches of every clip for montage use (Fendi, 3 Dec).

## The send ritual (every paid send)

1. `PERFORMANCE_SHOT_ORDER.md` steps ticked in the chat with evidence.
2. Dry run; read it to its last word (prompt, references, model, cost).
3. Send without asking on the approved Meditate map (Fendi, 4 Dec: "please don't keep asking me to spend credits …").
   The map names each shot's model, picked with him while mapping (8 Dec: "Not each generation but before during the
   mapping process"). A shot whose model is not on the map, a ruled-out route, lip-sync, top-ups or deletes: his word first.
4. Ledger row the same hour: `| time CT | what | why | est | actual |` in `LEDGER` (and the repo copy
   `docs/LEDGER_MEDITATE_2026-11-26.md` when committing).
5. Post the result inline with the check-off; at most two re-rolls per clip before telling him.
6. Free work ($0, Beeble credits) needs no permission: do it and post it.
