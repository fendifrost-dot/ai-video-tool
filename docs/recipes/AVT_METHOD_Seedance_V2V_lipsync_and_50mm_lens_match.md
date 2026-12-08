# AVT Method Reference: Seedance 2.5 Video-to-Video

> **Superseded for choosing a tool.** [`../_shared/VERIFIED_METHODS.md`](../_shared/VERIFIED_METHODS.md) overrides this page. METHOD A (re-photograph) is still a reference: do not spend. Generated lip-sync stays out. Scenario Swap mode is verified separately (wardrobe or scene on a performance take, 26 Nov). The action redraw that passed is Higgsfield `seedance-2.5-edit`. The lens look he accepted is [`LENS_LOOK.md`](LENS_LOOK.md).

**Document ID:** `AVT-METHOD-SEEDANCE-V2V-001`
**Version:** 1.0
**Written:** Monday 30 Nov 2026, ~1:35 AM CT (America/Chicago)
**Written for:** Fendi Frost, and every future AVT agent (Execution Manager, Claude, Director, Claudia, cloud agents)
**Status:** Reference. Not yet proven on Fendi's own footage. Do not spend credits until Fendi says go in his own words.
**Project:** Meditate (`295ebf3f-3d92-449c-be13-e2b0f8b3fbc3`). The methods apply to any AVT performance shot.
**Copies:** `/workspace/meditate/team_notes/AVT_METHOD_Seedance_V2V_lipsync_and_50mm_lens_match.md`, AVT `project-exports/3ca10935-8c3d-4479-9a0c-8bfe8050840c/295ebf3f-3d92-449c-be13-e2b0f8b3fbc3/camera_map/v2/` (same filename), and this repo at `docs/recipes/AVT_METHOD_Seedance_V2V_lipsync_and_50mm_lens_match.md`.

---

## 0. How to use this document (read this first)

There are **two related methods**. Agents have mixed them up. They are not the same job.

| Label | Short name | What it is for | What it is NOT for |
|---|---|---|---|
| **METHOD A** | **Re-photograph (lip-sync hold)** | New camera angles of a take Fendi already performed, while his existing mouth, body, timing, and original audio stay exactly as they were. | Inventing a performance from a still or a prompt plus the song. Swapping wardrobe or scene. Softening an iPhone look by itself. |
| **METHOD B** | **50mm soft-film lens match** | Making a regenerated or composited Fendi sit in a background that looks like it was shot on a soft 50mm film lens, instead of looking iPhone-sharp and pasted on. | Creating lip sync. Changing the performance. AI-upscaling him. |

**Decision rule (use this every time):**

1. If the shot needs **new angles of his real performance** and the **mouth must stay in sync** → **METHOD A**.
2. If Fendi looks **too sharp / iPhone / pasted on** against a **softer film background** → **METHOD B**.
3. If both are true (new angles AND he looks iPhone-sharp in the result) → run **METHOD A** with the **METHOD B-1 optics clause** added to the same prompt. Do not run two separate redraws of his face.
4. If he is **rapping in the shot** → prefer **METHOD B-2 (post match on his real 4K pixels)** over letting Seedance redraw him. See section 4 (standing rules).

**Do not confuse:**

- **Re-photograph (A)** means: same event, same body at the same instant, new camera only.
- **Regenerate / replace / swap** means: the model is drawing him or the world again. That is a higher identity and mouth risk.
- **Image-to-video or text-to-video** is not METHOD A. METHOD A requires the **finished video take with its original audio** as `@video1`.
- **Saying "50mm" in a prompt** is not METHOD B. METHOD B matches the *visible* lens character of the background (micro-contrast, focus falloff, haze, grain), not just the focal-length number.
- **"Working lip sync" in the 28 Nov 2026 X example** worked because the mouth already existed in the source take. Seedance copied it. It did not invent rap mouth shapes from the song.

---

## 1. METHOD A — Re-photograph a finished take from new angles (lip-sync hold)

### 1.1 Label and source

- **Official label for agents:** `METHOD A — Seedance 2.5 V2V Re-Photograph (lip-sync hold)`
- **Provenance:** X post by Yuzzy Itaba (@yuzzy_ai), 28 Nov 2026, 4:20 PM CT.
  - Post: https://x.com/yuzzy_ai/status/2126803495034478753 ("Seedance 2.5 can now re-shoot any video from infinite angles.")
  - Full prompt reply: https://x.com/yuzzy_ai/status/2126803784403992924 ("Prompt (seedance 2.5 video to video on @Scenario_gg)")
  - He also replied "@Scenario_gg The best platform!!"
- **Platform he used:** Scenario (`@Scenario_gg`), **Seedance 2.5, video-to-video**.
- **His source:** one finished locked-off wide, **19.53 s**, a young man at an outdoor cafe table **talking** to one camera, **with its original audio**.
- **His result (as posted):** one 19 s video cutting through 13 new camera positions of that same take. Audio appears continuous. This office has not independently frame-checked every mouth close-up. Treat the prompt as the method; verify on Fendi's footage before calling it proven for rap.
- **Why it held lip sync (mechanism):** Seedance never invented the mouth. The source take already had the real lip movement, locked to the original audio. The prompt forbade restaging, re-performing, or re-timing, required every output frame to show the same body at the same instant at the same speed, kept the source audio unchanged, and listed exact speaking vs silent windows so the model could not guess when the mouth should move.

### 1.2 How it is different from what failed on Fendi's music-video lip sync

Fendi said (28 Nov 2026, ~10:48 PM CT) he had fed Seedance his original lip movement, and wondered if Claude did something else that threw it off. Likely failure points to check in any past or future job (do not assume which one happened until the exact prompt and settings are in hand):

1. **Mode.** Job may have been image-to-video, text-to-video, a wardrobe/scene Swap, or "omni reference" as motion guidance only, instead of **video-to-video with the performance clip as `@video1`**.
2. **Audio.** Original song/vocal may not have been attached and locked. METHOD A keeps `@video1` audio unchanged and in sync.
3. **Timing.** Clip may have been trimmed, sped up, or left at Seedance's typical **~5% fast** return without conform. METHOD A requires real time, 1:1 with the source, and duration equal to the source.
4. **Prompt.** May have told the model to re-perform, restyle, or "generate him rapping," instead of re-photographing the identical event. May have lacked measured speaking and silent windows.
5. **Difficulty.** The X example is calm talking. Rap is denser and faster. Side, profile, and extreme angles are where the mouth is most likely to slip. Always test a short window first.

### 1.3 Step-by-step procedure (do not skip a step)

**Step A0 — Confirm this is the right method.**
- Need: new camera angles of an existing performed take, same performance, lip sync must hold.
- If the need is only wardrobe/scene swap on a rap shot → that is Alter (Scenario) Swap, not METHOD A. See section 4.
- If the need is only "he looks too sharp vs the background" and the angle is already right → METHOD B, not METHOD A.

**Step A1 — Choose and prepare the source take (`@video1`).**
- Use **one finished take**, not a still, not a prompt-only description, not a previously AI-redrawn face if a real 4K take exists.
- Prefer Fendi's **original 4K performance footage**. Do not AI-upscale him to "prepare" the source.
- Keep the **original audio on the clip** (the vocal / song as it exists on that take's timeline). Do not strip it, replace it, or re-time it before the Seedance call.
- Do not cut, speed-ramp, or conform the source into something shorter or longer than the performance you want re-photographed. The output must run the **full source duration** at **1:1 speed**.
- Source length: the X example was 19.53 s. Seedance 2.5 generations are typically 4–30 s per run (Jeremiah Daws field guide, updated 13 Nov 2026). If a window is under 4 s and the platform requires ≥4 s duration-match, pad by freeze-framing the last frame out to 4 s, then cut the pad off after, and still lock speaking windows to the real audio (OSideMedia Seedance 2.5 VFX-PIPELINE field note). Confirm the current Scenario/Higgsfield minimum before running.
- Record exact duration to 0.01 s (example: 19.53 s).

**Step A2 — Measure speech windows from the audio of `@video1`.**
- Listen/measure the vocal. Write two lists in seconds to 0.01 s:
  - **SPEAKING:** every span where his mouth should be moving with the vocal.
  - **SILENT:** every span where the mouth should be closed, still, or doing a non-speech action already in the take (breath, chew, drink, etc.).
- Rule to write into the prompt: whenever the mouth is visible in a SPEAKING window it moves in lip-sync with the audio of `@video1`. Never add speech to a silent window. Never mute a speaking one.
- Note any special case, e.g. "head down is not silent" if he is rapping while looking down.
- For rap, expect many short windows. Do not round them into one long "he is rapping the whole time" span if there are real rests. Rests are how the model is stopped from chewing or mumbling.

**Step A3 — Lock the eyeline / A-camera.**
- Name the camera he actually performed to (the A-camera): position, height, and that he looked at that spot.
- Rule: his eyeline stays on that A-camera spot in every new angle, except glances that already exist in `@video1`. He never looks for or turns toward a new camera.
- Describe what each angle should therefore *read as*: from above, cap/brow; from the side, three-quarter or profile; from behind, back of the head. Only a shot that sits on the A-camera axis may have him look into the lens.
- This stops the model from "performing for" the new lens and breaking the original mouth/head timing.

**Step A4 — Lock tempo. Ban time changes.**
- Real time, 1:1 with `@video1`.
- No speed ramps, added slow motion, freeze frames, or time remaps inside the model.
- If the source already has a baked-in slow or hold, reproduce it at the speed it already has, no slower, no longer. Write the exact times.
- Write any action timings that must not stretch (example from the source prompt: pastry leaves fingers at 12.43, caught at 13.60).

**Step A5 — Write the camera plan, shot by shot.**
- List every new camera as a time range on the **same continuous timeline** as `@video1` (not a restaged scene).
- For each beat give: start–end time, camera position and height, shot size (ECU/CU/MCU/wide/etc.), lens *feel* (e.g. 24mm / 35mm / 50mm / 85mm), depth of field (shallow / moderate / deep), move (locked, push-in, dolly out, orbit, tilt), what is in the foreground, and whether he is in a SPEAKING or SILENT window in that beat.
- State that **the only variable is camera position and lens**.
- If METHOD B is also required, name the lens and the *visible* optics of the background here (see B-1). Do not only write "50mm".

**Step A6 — Write the DO NOT CHANGE list.**
Include at least: performance, body, hands and what they hold, head angle, eyeline, **lip movement**, blink timing, movement speed, action start and end times, lighting, exposure, white balance, colour grade, wardrobe, props, set. Plus anything project-specific (no red on him, no blood in the generation, photoreal never CGI, etc.).

**Step A7 — Write set and subject continuity.**
Describe wardrobe, body, set, props, light direction and softness, and grade so every new angle shows the same world. State what must not appear (the X example banned skyscrapers, birds, lens flare, etc. on empty sky).

**Step A8 — Run Seedance 2.5 video-to-video.**
- Attach the prepared take as **`@video1`** (or the platform's equivalent video input).
- Use **video-to-video / re-photograph / edit-from-video**, not text-to-video and not image-to-video.
- Keep original audio. Do not ask the model to generate new speech, a new vocal, or new lip animation.
- Set duration to the source duration where the platform allows it. If the platform locks duration to the source in edit mode, still write "Output runs the full [duration] s" in the prompt.
- Platform split standing as of 27 Nov 2026: **Higgsfield for new Seedance generations and Genjutsu** (cheaper per clip; Genjutsu is Higgsfield-only). **Alter (Scenario) Swap** for wardrobe/scene swaps on performance shots. The X example ran this re-photograph **on Scenario**. If running METHOD A on Scenario vs Higgsfield, quote the credit cost and get Fendi's own-words go first. Do not assume Scenario Swap mode equals METHOD A. Swap is a different mode.
- Draft short (about 8 s of the robe/performance, or one verse phrase) before any long run. Draft resolution per current cost rules; do not burn a full 2:38.

**Step A9 — Conform the file that comes back.**
- Seedance/Alter clips have been coming back **about 5% fast** (example on record: 137 frames for a 144-frame clip). **Stretch every draft evenly back to the exact source clip length** before original audio is laid on and before any 1080p or 4K render.
- The stretch never touches original footage, cuts, or song audio.
- Re-check duration against `@video1` to 0.01 s / exact frame count.

**Step A10 — QC before anyone calls it a success.**
- **Mouth-sync check** against the original vocal, especially in SPEAKING windows, rests, and any side/profile/low/overhead angle where the mouth is visible.
- **100% identity check** on his face in every new angle. METHOD A still redraws pixels from a new viewpoint.
- Eyeline still on the A-camera, not the new lens (except an on-axis shot).
- No restaged performance, no speed change, no invented gestures.
- Photoreal, not CGI. No red on him. No blood in the generation (blood, if wanted, is post-FX, masked off him).
- If METHOD B was in the prompt: he must not look iPhone-crisp against the background (see B QC).
- Show Fendi the file in chat the moment it is done, with plain-words notes. He makes the edit calls. No internal reject rounds. Cap at one build plus one review pass per piece, then lock.

**Step A11 — File and report.**
- Save lasting files to AVT and the T7. Never delete anything on the T7. No `out/`, `dist/`, or `build/` folders. Remove a box copy only after the AVT or T7 copy is verified.
- Record: platform, mode, exact prompt, `@video1` asset id and duration, speech-window list, credit cost, output duration before and after conform, QC pass/fail on mouth and identity.

### 1.4 Full source prompt (verbatim, do not paraphrase when implementing)

This is the complete prompt @yuzzy_ai posted on 28 Nov 2026 as the METHOD A example. Keep it as the template. Replace his cafe/talking specifics with Fendi's take, times, and camera plan. Do not drop the lock language.

```
Prompt (seedance 2.5 video to video on @Scenario_gg ):

ONE FINISHED TAKE, RE-PHOTOGRAPHED

@video1 is one finished take: a single locked-off wide, 19.53 s, with its original audio, a young man at an outdoor cafe table talking to one camera. Do not restage, re-perform, re-time or reinterpret it. Re-photograph the identical event from thirteen new camera positions, as if thirteen extra cameras had been rolling around him in the same moment. Every output frame shows the same body at the same instant of @video1 at the same speed. Output runs the full 19.53 s. Keep the audio of @video1 unchanged and in sync.

DO NOT CHANGE
Performance, body, hands and what they hold, head angle, eyeline, lip movement, blink timing, movement speed, action start and end times, lighting, exposure, white balance, colour grade, wardrobe, props, set. The only variable is camera position and lens.

SPEECH WINDOWS (measured from the audio of @video1)
SPEAKING: 0.00-1.65, 2.05-4.80, 5.95-6.90, 9.65-11.75, 12.20-12.85, 13.35-13.80, 16.70-16.90, 17.60-18.90.
SILENT, mouth closed and still or chewing: 1.65-2.05, 4.80-5.95, 6.90-9.65 (drinking), 11.75-12.20, 12.85-13.35, 13.80-16.70 (chewing), 16.90-17.60, 18.90-19.55.
Whenever his mouth is visible in a SPEAKING window it moves in lip-sync with the audio of @video1. He talks while looking down: from 2.05 to 4.80 his head is down at the laptop and he is speaking. Head down is not silent. Never add speech to a silent window, never mute a speaking one.

EYELINE RULE
He performed to ONE camera, the A-camera: the original locked-off wide, directly in front of him at seated eye level. His eyeline stays on that spot in every shot, apart from the glances down at keyboard, mug and pastry already in @video1. He never looks for or turns toward a new camera. From above he reads cap and brow; from the sides, three-quarter or profile; from behind, the back of his head. Single exception: the on-axis shot at 00:01-00:02 sits where the A-camera was, so there alone he looks into the lens.

TEMPO RULE
Real time, 1:1 with @video1. No speed ramps, added slow motion, freeze frames or time remaps. Exactly one slowed passage exists, already baked into the source: the pastry at the top of its arc, 12.5-13.55. Reproduce it at the speed it already has, no slower, no longer.

TOSS TIMING
The pastry leaves his fingers at 12.43 and is caught at 13.60: airborne about one second only. Do not stretch, loop or hang the flight. Before 12.43 and after 13.60 it is in his hand.

EMPTY SKY
On every low or upward-tilting shot the sky is plain pale overcast and empty. No skyscrapers, glass towers, solar panels, cranes, birds, aircraft, sun disc, structured clouds, lens flare or signage. Above his head only cream wall, white pillars and flat pale sky.

CAMERA PLAN

[00:00-00:01] High-angle MCU from above and to his right, about 40 degrees down, chest up, slow push-in, 35mm feel, moderate depth of field, cap brim and open gesturing palms, marble edge in the lower foreground. Speaking, reading three-quarter, not to this lens.

[00:01-00:02] ON THE A-CAMERA AXIS. ECU of his face, dead front, seated eye level, 85mm feel, shallow focus, pillars soft cream behind. The one shot where he looks into the lens. Hands drop below frame onto the keyboard; mouth closes at 1.65.

[00:02-00:05] Macro along the MacBook keyboard to his typing fingers, lens centimetres above the keys, razor-thin focus, keycaps sharp, his face soft far behind, head down. Speaking 2.05-4.80: where his mouth shows in the blur it moves with the audio. Fingers lift at 5.0.

[00:05-00:06] Top-down bird's eye straight down over the table, 24mm feel, deep focus, locked off. Marble disc fills frame: open laptop, white mug, financier, his cap at the bottom edge. Right hand crosses to the mug handle.

[00:06-00:07] Lens resting on the marble at table height, 50mm feel. White mug large and sharp in the left foreground; his hand enters from the right, grips the handle, lifts the mug up out of frame. Torso soft behind. Speaking 5.95-6.90.

[00:07-00:09] First-person POV from his seat, ultra-wide 18mm feel, gentle handheld breathing. The mug rim rises into the bottom of frame and tips toward the lens; laptop screen and marble beyond in deep focus. No face; framing dips to the mug, never up. Silent.

[00:09-00:10] Extreme wide, slow dolly out, 24mm feel, deep focus. He is small at his table mid-terrace: cream wall, pillars, concentric-circle mural, taped boxes behind, slatted bench visible. He sets the mug on the marble 9.4-10.0; speech resumes 9.65.

[00:10-00:12] Low and to his left, lens just above the marble, 50mm feel, shallow focus, table edge and mug soft in the near foreground. Right hand reaches out at 10.5 and lifts the golden financier into sharp focus before his left profile. Talking to the A-camera: full profile here.

[00:12-00:14] Low beside him, 35mm feel, slight Dutch. Opens on the pastry in his fingers; at 12.43 it leaves his hand and the camera tilts UP, following it against plain pale overcast sky and the top of a white pillar through the baked-in slow apex 12.5-13.55, then tilts DOWN for the catch at 13.60 into cupped hands, head tipped back, mouth open, then head coming forward.

[00:14-00:15] Behind him, over his right shoulder, 50mm feel, moderate focus. Back of the black Yankees cap and long dark hair fill frame-left; laptop glow and marble past his shoulder. Head settles level, hands bring the pastry toward his mouth. No face. Silent.

[00:15-00:16] ECU on his mouth and jaw, 100mm macro feel, very shallow focus, soft open-sky light. The financier enters from below, he bites, crumbs, the jaw chews. Chewing, not speaking. Nothing above the nose in frame.

[00:16-00:18] Slow orbit from his left toward front, 35mm feel, moderate focus, mural and pillars parallaxing behind, table crossing the foreground. He chews, speaks 16.70-16.90 and from 17.60, open palms, a small shrug. As the orbit nears front his gaze lands near, not into, this moving lens.

[00:18-00:20] Top-down bird's eye straight down over the table, 24mm feel, deep focus, locked off. Hands come down beside the laptop and settle, cap centred, speech ends 18.90, then still. Hold to 19.53.

SET AND SUBJECT CONTINUITY (identical in every shot)
Young man, long dark hair, black short-sleeve button-up shirt with a small chest logo, black New York Yankees baseball cap, grey trousers. Light wood slatted bench, round white marble table, outdoor cafe terrace. On the table: open dark grey MacBook, white mug with a circular graphic, one small golden financier. Behind him: cream wall, white cylindrical pillars, large black-and-white concentric-circle mural, taped cardboard boxes. Soft overcast open-shade daylight, no hard shadows, constant direction and softness. Warm bright grade: cream walls, golden wood, neutral white marble, warm skin, deep neutral blacks. He is alone; no passers-by, no staff.

No on-screen text, captions, subtitles, watermarks or logos beyond the small chest logo and cap emblem already in @video1.
```

Note: the post's SPEAKING/SILENT lists and the 00:18–00:20 hold to 19.53 s are slightly past a strict 19.53 end (silent to 19.55). When adapting, make the last window end exactly at the source duration.

### 1.5 What METHOD A does not do

- It does not invent lip sync from a still + song.
- It does not, by itself, fix an iPhone-sharp person against a film background. His source was already one cinematic cafe take, so person and background shared one lens. See METHOD B.
- Naming "50mm feel" on some of his shots was camera language for those angles. It was not a "match the plate's 50mm softness" procedure.
- Depth maps: Jeremiah Daws's Seedance 2.5 field guide found that on a **re-shoot**, a depth map was ignored and the source video won (framing stayed identical, 3/10). Depth maps worked on **fresh** shots. Do not rely on a depth map to force a new angle or DoF on a METHOD A re-shoot.
- A picture of the new angle was the only reference that moved the camera in that re-shoot test (6/10, not a full side view). If METHOD A will not change angle from words alone, a still of the desired angle may help. That is untested on Fendi's footage.

---

## 2. METHOD B — 50mm soft-film lens match (iPhone-sharp person vs film background)

### 2.1 Label, problem, and what was asked

- **Official label for agents:** `METHOD B — 50mm Soft-Film Lens Match`
- **Fendi's words (30 Nov 2026, 1:26 AM CT):** "Since seedance is regenerating me I want it to regenerate the footage using the same 50 mm lens that it appears the background scene was shot with giving me the soft film appearance as opposed to the sharp iPhone lens."
- **The problem, in plain terms:** when Seedance redraws Fendi, he can come out with phone-like crunch (high micro-contrast, everything on him equally sharp, little focus falloff). The background looks like softer film (50mm-class falloff, lower crunch, haze, grain). Color-matching him into that background is not enough. He still looks pasted on.
- **Was this in METHOD A?** Only partly. METHOD A allows lens as the one variable and uses phrases like "50mm feel" and "85mm feel, shallow focus." It does **not** describe matching a regenerated person to a separate background plate's lens. Do not tell agents "Yuzzy already solved the 50mm match."

### 2.2 What the dig found (and did not find)

**Not found:** a public post of this exact case (regenerated rapper looks iPhone-sharp against a 50mm film plate) with a proven before/after on 30 Nov 2026.

**Found, and usable as the recipe:**

1. **OSideMedia `higgsfield-seedance-vfx` skill** (footage transformation / V2V; parent of the 2.5 VFX-PIPELINE). Lighting integration section, quoted in substance:
   - Color matching alone is **not enough**. It is the most common "looks pasted in" failure.
   - Beyond color, match:
     - **Light:** same key direction (name screen-left or screen-right), same softness, same shadow density and direction.
     - **Environmental bounce:** world light spilling onto the subject.
     - **Optics and atmosphere:** match **lens character and micro-contrast**; add a touch of the scene's **atmospheric haze and aerial perspective** over the subject so they are not **unnaturally crisp against a hazy background**; match **depth of field, focus falloff and film grain** to the rest of the frame.
     - **Edges and grounding:** no hard cut-out edges, halos, or mismatched rims.
2. **OSideMedia Seedance 2.5 `VFX-PIPELINE.md`** (omni_reference V2V lane, field notes dated 2026-08-08):
   - Declare the source: `@video1 — source footage: master for camera, framing, focus, motion, expression timing, background, lighting, grain and duration.`
   - After a frame-by-frame performance inheritance clause, add a **STYLE** clause whose job is integration, not a new look: *"grain, motion blur, focus falloff, compression character and color match @video1 so the replaced man is indistinguishable from originally shot footage."*
   - "Say it, or the model composites cleanly and the shot reads pasted-in."
   - Duration should equal the source. Source ≥ 4 s on that Higgsfield path; pad short clips by freeze-framing the last frame. (Confirm current platform minimums.)
   - If the same defect shows up across four batches, the fault is the prompt or the source. More batches waste credits.
3. **fal Seedance 2.5 guide:** aperture, focal length, and shutter values can be included, but **the intended visible result is usually clearer than a numeric value alone.** Example of visible DoF language: keep the subject's eyes/face as the focus while the background becomes soft bokeh, or the reverse. So write what "50mm soft film vs iPhone" should *look like*, not only "50mm lens."
4. **fal / BytePlus edit-mode pattern:** lock the master video; change only a named scope; preserve identity, expression, body movement, background, camera, lighting, and original sound. A "change only the lens treatment" edit is the right *shape* if the angle is already correct and only optics should change. Still lock face, mouth, timing, and audio in writing.
5. **Traditional VFX / comp** (e.g. Tan Zi Jian, Jun 2026, Kling+comp over an original plate): when the AI is right on the subject but wrong on the plate, isolate the subject, keep the original plate, and match in comp. Slight softness can read as lens/motion blur and help the integrate. This is the same idea as METHOD B-2.
6. **X, @Shiyawk (10 Nov 2026):** "AI video is too clean. Too sharp. Camera too steady." His listed counter-moves included skipping the upscaler because it makes footage cleaner and faker. Aligns with the standing rule: never AI-upscale Fendi or the final composite.
7. **Jeremiah Daws field guide:** on a re-shoot the source video tends to win. Asking for a lens change while also locking "do not change the take" can cause the model to keep the source's iPhone optics. If METHOD A+B is used, the prompt must say the **only** allowed change besides camera position is the **visible optics**, and describe those optics. "Do not change lighting, grade, performance" can stay. "Do not change the way he is focused/sharpened" would block METHOD B.

### 2.3 Two lanes (do not mix the labels)

| Lane | Label | When to use | What changes | Identity risk |
|---|---|---|---|---|
| **B-1** | **Prompt optics match (inside Seedance)** | Seedance is already regenerating him, or METHOD A is already running, and he comes out iPhone-crisp vs the background. | Optics/integration only, in the same prompt. Not a second redraw "for look." | Higher. Face, mouth, timing must be locked in writing and QC'd. |
| **B-2** | **Post lens match on real pixels** | He is rapping, or his real 4K (or a Swap that already passed mouth-sync and 100% identity) should be kept. Angle is already the one we want. | Nothing about performance. Softness, falloff, micro-contrast, haze, grain matched in the composite. | Lowest. Preferred under the face rule. |

Fendi's standing preference: the right creative route first; cheap is fine only when it is also the right route. B-2 is not "the cheap route." It is the route that does not redraw his rapping face. B-1 is for when regeneration is already the job.

### 2.4 METHOD B-1 — Step-by-step (prompt optics match)

**Step B1-0 — Confirm regeneration is already happening or required.**
- If he is rapping and the real take can be used → stop and use B-2.
- If METHOD A is the job → add the B-1 clause to the METHOD A prompt (one generation, not two).

**Step B1-1 — Study the background, not a generic "50mm."**
Look at the actual background plate or generated hall and write down what is visible:
- How soft is the background vs midground vs anything near the camera?
- Where is the focus plane (his face, the platform, the fighters)?
- How quickly does focus fall off in front of and behind that plane?
- How crunchy is fine detail (fabric weave, skin pores, stone texture)? iPhone-like = everything equally crunchy. Film 50mm = gentler detail, softer contrast in the texture.
- Is there haze, air, or light bloom in the hall?
- What is the grain structure (or is grain supposed to be the one global pass at the end? If so, do not bake a second grain look into him that will not match the final pass).
- Key light direction and softness in the scene.

**Step B1-2 — Write the master lock.**
Example shape (adapt names):

```
@video1 — source footage: master for performance, body, head angle, eyeline, lip movement, blink timing, motion, expression timing, duration, and original audio.
The background / scene in [@video1 or @imageN / the plate] is master for lighting direction, haze, depth of field, focus falloff, lens character, micro-contrast, and grain.
```

If the background is a separate plate and he is being placed into it, say so. If the whole frame is one re-photograph, say the scene in `@video1` (or the scene reference) defines the optics and he must inherit them.

**Step B1-3 — Write the change as visible optics, not only "50mm."**
Include both the number *and* the look. Template:

```
LENS / OPTICS (the only look change)
Treat the whole frame, including him, as photographed on the same 50mm film lens as the background scene. Do not render him as an iPhone or phone-sharp cutout.

Visible result that must match the background:
- Same lens character and micro-contrast as the background. Lower the phone-style crunch on his skin, robe, and hair. Do not over-sharpen him. Do not AI-upscale him.
- Same depth of field and focus falloff as the background. His focus plane matches where the scene's focus plane is. Detail in front of and behind that plane softens at the same rate as the rest of the frame. He must not be uniformly sharp from nose to robe edge to platform if the scene is not.
- A touch of the scene's atmospheric haze / air on him so he is not unnaturally crisp against a softer, hazier background.
- Motion blur, compression character, and color match the scene so he is indistinguishable from originally shot footage.
- Do not change his face structure, identity, lip movement, or performance to achieve softness. Softness is optics, not a different person and not smooth/waxy skin.
```

**Step B1-4 — Write what must NOT change while optics match.**
- Identity, facial structure, his real face, lip movement and mouth shapes, blinks, body performance, timing, original audio.
- Wardrobe content (unless this job is also a Swap, which is a different method).
- No waxy/beauty-filter skin. Soft film ≠ plastic skin.
- No CGI look.
- No red on him. No blood in the generation.
- Do not add a second grain that fights the one global grain pass at the end. If grain is supposed to be global at finish, say "match the scene's *detail softness and falloff* now; do not add a separate heavy grain on him only."

**Step B1-5 — Run one short test.**
- Same credit rules: Fendi's own-words go. Quote cost first.
- Short window (about 8 s). Prefer a moment with both his face and clearly soft background in frame, so the mismatch is easy to see.
- Do not batch four expensive retries of the same failed prompt. If he is still iPhone-crisp after the first serious attempt, the prompt or the source is the fault. Switch to B-2 or rewrite the optics clause. Do not keep redrawing his face.

**Step B1-6 — Conform and QC.**
- Stretch ~5% fast returns back to exact source length before audio and before 1080p/4K render.
- Mouth-sync check. 100% identity check.
- Optics QC: compare him to the background at 100% and at phone size. He should not look like a sharp sticker. Skin should not look waxy. Focus falloff should match the scene. Edges should not halo.
- Show Fendi the file in chat immediately, plain-words notes. He decides.

### 2.5 METHOD B-2 — Step-by-step (post match on real pixels)

**Step B2-0 — Confirm this is the right lane.**
- Rap / performance shot, or any shot where his original 4K (or a passed Alter Swap) should be kept.
- Camera angle is already correct, or camera moves are being built in Blender on the real composite (Meditate standing plan), not by Seedance redrawing him.

**Step B2-1 — Keep his real pixels.**
- Prefer original 4K footage. Do not AI-upscale him or the final composite.
- If an Alter Swap is used for wardrobe/scene: mouth-sync must pass and face must pass 100% identity. Then stretch the ~5% fast Swap back to exact source length before audio and before 1080p/4K.
- Cut him out at full resolution from the 4K, not from a downscale, when building the matte (Meditate v6/v7 path).

**Step B2-2 — Measure the background's optics.**
Same list as B1-1. Optionally sample:
- How sharp the background is at the focus plane vs behind him (blur radius in px at the working resolution).
- Whether the background has haze.
- Micro-contrast of background textures vs his iPhone/4K texture.

**Step B2-3 — Match in the composite, in this order.**
1. **Focus / lens blur falloff on him** to match the scene. If the scene is a 50mm-class shallow-to-moderate field, he should not be equally sharp on every plane. Use a real lens blur / defocus (Blender camera, or the comp's lens blur), not a generic Gaussian smear on the whole body that looks like a soft filter. Falloff should follow depth (front of robe vs face vs anything closer to camera) the way the background's does.
2. **Lower phone micro-contrast / oversharpening on him** so texture crunch matches the background. This is a gentle detail match, not a blur that destroys the face. Meditate v7 already measured sharpness at 1.07x after the film look and the next step on record was to bring it toward about 1.0x. Do not overshoot into mush.
3. **Haze / air:** a light amount of the scene's atmosphere over him so he is not unnaturally crisp. Keep it even with the hall, not a fog layer only on him.
4. **Light wrap, contact shadow, color match** as already specified for the shot (Meditate: soft platform shadow, no red bounce, face warmth not above his take, etc.). Optics match does not replace those.
5. **Edges:** no halo, no hard cut-out, no mismatched rim that looks like a phone key.
6. **Grain, glow, period colour, one global pass at the very end only.** Do not grain him separately from the rest of the frame.

**Step B2-4 — QC.**
- His face and mouth are still his real performance. Mouth-sync unchanged (post softness must not be a redraw).
- At phone size and at 100%: he sits in the hall, not on top of it. Not iPhone-sticker. Not waxy. Not softer than the focus plane of the scene (do not blur his face into looking out of focus if the scene has the subject sharp).
- No red on him. Photoreal. Show Fendi the file in chat. He decides.

**Step B2-5 — File.**
AVT + T7. Verify before deleting any box copy. Never delete T7.

### 2.6 METHOD B what not to do

- Do not only write "50mm lens" and consider the problem solved.
- Do not AI-upscale him to "match quality," then try to soften. Upscale makes the iPhone/AI crunch worse or fake-clean.
- Do not run Real-ESRGAN or similar on him. (On Meditate, Real-ESRGAN was downloaded to the T7 and blocked from running; the decision was to skip it.)
- Do not soften by redrawing his face on a rapping shot.
- Do not add smoothness / beauty skin / wax as a substitute for lens falloff.
- Do not apply a second grain pass on him only.
- Do not treat Claude's earlier "50mm feel" camera-map language (e.g. CAM11 tracking, 28→50 mm crop) as this method. That was shot size / camera language, not an iPhone-vs-film optics match.

---

## 3. Combined use (A + B in one prompt)

When Fendi wants new angles **and** the 50mm soft-film match in one Seedance call:

1. Build the full METHOD A prompt (source take, audio lock, speech windows, eyeline, tempo, camera plan, do-not-change, continuity).
2. In DO NOT CHANGE, keep performance, lip movement, identity, audio, timing. Do **not** lock "sharpness / iPhone detail / focus character" if those are what must change.
3. Set "The only variables are camera position, lens, and the visible optics needed to match the scene's 50mm film lens character."
4. Paste the METHOD B-1 LENS / OPTICS block, filled in from the actual background.
5. Still conform ~5% fast, still mouth-sync QC, still 100% identity QC, still show Fendi.

If he is rapping and identity/mouth fail: stop redrawing. Keep real pixels, use Blender/comp for camera as already planned on Meditate, and apply B-2.

---

## 4. Standing AVT rules that always apply to both methods

These override any prompt template, including the X example.

- **Face / mouth (updated 27 Nov 2026):** On rapping performance shots, his real face and mouth stay. Alter (Scenario) Swap is allowed for wardrobe/scene swaps only when mouth-sync and a 100% identity check pass. Other AI redrawing of him is allowed only in non-rapping shots, and only with a 100% identity check or his original face pixels composited back. Prefer original 4K. Never AI-upscale him or the final composite.
- **Generation split (27 Nov 2026):** Alter Swap for wardrobe/scene swaps on performance shots, with original audio and mouth-sync checks. Higgsfield for new Seedance generations and Genjutsu.
- **Timing (27 Nov 2026):** Alter/Seedance clips come back about 5% fast. Stretch evenly to exact source length before original audio and before 1080p or 4K. Stretch never touches original footage, cuts, or song audio. Re-check mouth sync after.
- **Edit:** Do not move cuts or the song audio. No red on him. No blood on him (blood, if used, is post-FX, masked off him, none in act 1 of Meditate unless the locked plan says otherwise). Photoreal, never CGI. Grain is one global pass at the end. No white Challenger. Never use take 81.
- **Money:** $0 unless Fendi approves in his own words. An agent's approval never counts. Quote credits before a run.
- **Review:** Show every render in chat the moment it is done, with Director's top notes in plain words. Fendi makes the edit calls. No internal reject rounds. Cap Director and Claudia at one build plus one review per piece, then lock and render.
- **Delegation:** Consult the relevant team at the start of a video project. Claude does heavy lifting on Meditate camera in Blender on the Mac Studio when that is the plan. Execution Manager directs and reviews.
- **Quality vs cost:** Right creative route first. Cheap only if it is also the right route.
- **Storage:** Lasting files to AVT and the T7. Never delete T7. No `out/` `dist/` `build/`. Remove box copy only after verified backup. `/workspace` has been critically full; do not download large extras without a plan.
- **Hardware:** When the Mac Studio is awake, AVT renders and video work can run there. T7 is plugged into the Mac Studio as of 27 Nov 2026.

---

## 5. Evidence log (do not upgrade these to "proven on Fendi")

| Date (CT) | Item | Status |
|---|---|---|
| 28 Nov 2026, 4:20 PM | @yuzzy_ai Seedance 2.5 V2V re-photograph on Scenario, talking cafe take, 19.53 s, 13 angles, audio kept, speech windows in prompt | Public example of METHOD A. Not yet tested on Fendi rap footage by this office. |
| 28 Nov 2026, evening | Fendi: he fed Seedance his original lip movement; music-video lip sync still failed; possible Claude setup issue | Unverified cause. Check mode, audio, timing, prompt, speech windows (section 1.2). |
| 30 Nov 2026, 1:26 AM | Fendi asks for 50mm soft-film match vs iPhone-sharp regeneration | METHOD B written from research. No Fendi test render yet. |
| 30 Nov 2026 | Research: no exact public before/after of iPhone-person vs 50mm-background music video found | Recipes in 2.2 are the closest documented practice, not a guarantee. |

When a test is run, add a row: date, method label (A / B-1 / B-2 / A+B), asset ids, prompt location, cost, conformed duration, mouth QC, identity QC, optics QC, Fendi's call.

---

## 6. Related files (do not treat these as this method)

- Meditate camera map v2: AVT `camera_map/v2/meditate_camera_map_v2.json` (and `.blend`, scripts, preview). "50mm" there is camera language.
- Lean plate plan: `lean_plate_plan.md` (same folder). Fight plates, not lip-sync re-photograph.
- Claude handoffs v2–v4: movement, trailer arc, crane tests, shadow, sharpness toward 1.0x. v4 asked Claude for Blender camera tests on v7. That is the Blender camera path, not METHOD A.
- Shot 1 drafts: v6 / v6b / v7 on the box under `/workspace/meditate/`. v7 is the integration base on record. Still locked-off as of the v4 handoff.

---

## 7. Changelog

- **v1.0 (30 Nov 2026, ~1:35 AM CT):** First full labeled reference. METHOD A from the Yuzzy prompt (verbatim) plus the mechanism and the step-by-step adapted for AVT. METHOD B from Fendi's 50mm vs iPhone ask plus the 30 Nov dig (OSideMedia V2V integration, fal visible-optics guidance, Daws re-shoot limits, post-comp lane). Written so agents do not mix the two methods.
