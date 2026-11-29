# Deep dive: making Fendi's real footage sit in a built scene (28 Nov 2026)

Asked by Fendi, 28 Nov 2026: "There has to be a way that we can place me into a blender created scene adjusting my
lighting to fit seamlessly without looking pasted in while keeping the quality consistent ... This has to be a skill
issue not an AI constraint"; "The crispness on the iPhone 4k resolution is also contrasting with the soft cinematic
look"; "disregard the redrawing of me now that we have a proven method that redraws me perfectly"; "I think we may
just need to redraw performance shots using the new capabilities to get the same consistency of whatever scene have,
just a theory not proven yet but worth a test"; "Let's test whatever you find".

Three read-only searches fed this page: the repo's own records (what was tried), the two repos' source (what AVT can
reach), and the web (what exists). Labels: VERIFIED (in a cited record or source), OBSERVED, HYPOTHESIS, DECISION,
RECOMMENDATION. Nothing was generated or spent for this page.

## 1. The finding in five lines

1. VERIFIED: we have never lit him with the scene's lamps by his surface shape. Every pass so far matched overall
   brightness and colour on a flat card (`comp_scene.py`, `place_him_over_plate.py`, set lamps on a card). The tool
   creators use for this, Beeble's pass generator plus its Blender add-on, is not wired into AVT and was never tried.
2. VERIFIED: we have never softened his footage to the scene's sharpness. The records hold no run of it.
3. VERIFIED: `lens_look.py` and one shared grain have never been run over a finished frame of him AND the scene. The
   lens look was approved only on a raw take.
4. VERIFIED: the Seedance video edit (the ALTER route, the one redraw of him that passed) has never been run on a
   finished composite. Fendi's theory is untested, and it is reachable today.
5. VERIFIED: the scene itself decides half of it. Scenes that read as AI or as a 3D render were rejected whatever was
   done to him (storm v4 "fantasy land", Meditate shot 1 "look AI generated").

## 2. What was tried (short form; sources in the records named)

| Area | Passed | Failed |
|---|---|---|
| Light on him | scene lit to his white (church, Meditate hall v2); set lamps on his card as a base (Hyenas); c033 v6 measured match ("That one is solid") | regrading him to the room (silhouette: "if my lighting changes it will most likely distort the clarity"); raising his exposure ("It's like I'm floating"); Gemini blend over a paste-up; SwitchX relight four times (face or wardrobe redrawn, flicker) |
| Sharpness and look | 85 mm f/1.8 lens look on a raw take ("yes", "The depth looks right"); thin-lens focus plus grain on the c033 frame | scratch `film_finish.py` (mistake #1). No record of softening him to the scene |
| Edges and matte | veed matte untouched; wrap at or under 0.15; frame-by-frame pairing; Beeble's matte as fallback | every hold, fill, choke, flow-carry or colour gate on the matte; scratch compositors |
| Shadow, contact, air | ground shadows, smoke drifting in front, an occluder over his lower body (Hyenas "Shot is perfect"; bear wall "Love it you can add it") | a card with no contact shadow ("floating") |
| The scene | full Blender set textured from a Gemini still (Hyenas "The scene looks good"); Blender layout, then a Gemini still, then Seedance for scenes without him (storm S04 "perfect") | still plate with a push ("looks 2D"); Blender geometry only ("fantasy land"); Gemini restyle plus alpha-over (Meditate shot 1) |
| Redraw of him | Seedance 2.5 edit on his rapping take, 480p, 4 s, three face photos ("That's definitely a pass", timing accurate); recipe F for b-roll ("PERFECT!") | his face laid back on the redraw ("The face was warping"); Runway Gemini Omni edit; SwitchX; generated stills as the face source |
| Camera | slow push inside a true 3D set; plate's own drift | camera turn by homography ("I should be stationary"); push on a still |

Silent in the records (never judged by Fendi): c033 v9 and room 2, Grokbot's Hyenas light pass and 4K rebuild, the
church composite itself.

## 3. Combinations never run (VERIFIED by absence, confidence in brackets)

1. Lens look plus ONE grain over the finished frame, him and scene together (high).
2. His footage softened to the scene's measured sharpness before the comp (medium-high).
3. The whole chain on one shot: scene lit to his white card, shadow pass, `comp_scene.py` edge settings, lens look,
   shared grain (high; it is the Meditate shot 1 rebuild, not yet run).
4. The Seedance edit on a finished composite, as a pass that unifies light and look (high).
5. Scene lamps lighting him by surface shape, his own pixels kept (medium-high).
6. `scripts/vfx/library.py` (light_wrap, contact_shadow, ambient_occlusion, fog_haze, grain_match,
   black_level_match): built, zero uses on record (high).
7. A rim light on him from the scene's back light (high).
8. The 23 Oct capture standard followed in full, then the Blender lane (medium).

## 4. Reachable from AVT today and never used on a shot

| Tool | Route | Limits | Status |
|---|---|---|---|
| `seedance-2.5-edit` at 720p / 1080p, over 4 s, on a composite | `avt_alter_plan`, then `proxy-provider-call` → Higgsfield route | source 4-30 s, up to 1080p, 0-30 image refs | passed once at 480p, 4 s; higher tiers untested |
| `genjutsu-motion-transfer` (keeps motion, camera, timing; rebuilds the rest from references) | same Higgsfield route | 4-30 s, up to 1080p | never run; face risk unknown |
| Runway `aleph2` with a graded keyframe | `runway-video-edit-proxy` | 30 s in, 720p out, refuses 59.94 fps | Sept test only |
| `scripts/vfx/library.py` effects | `avt_job_submit` / local | per frame | never used |
| `grade_to_bank.py` (grain and grade to a reference) | local | | Oct test only |
| Any Fal model id through `video-providers-fal-generate` | `proxy-provider-call` | unknown | HYPOTHESIS: whether job status can poll it is unconfirmed; check with a free call first |

Not reachable: Beeble's surface passes (the API exposes SwitchX only; the passes are in Beeble's web app and desktop
app), Kling video edit, any upscaler or frame-rate enhancer as an AVT route. Control Center's local checkout is 187
commits behind; its `origin/main` was read instead.

## 5. What exists online (sources at the foot)

- **Beeble passes plus the Blender add-on** is the workflow behind most "I put myself in a Blender scene" videos:
  film on a plain wall, generate alpha, normal, base colour, roughness, specular and depth, import with the add-on,
  light him with the scene's own lights. The desktop app does not run on a Mac (Windows or Linux with an NVIDIA
  card). On the Mac Studio the route is the cloud pass generator (up to 2K, 30 or 60 s by plan) plus the add-on
  (Blender 4.2+, tested on macOS). No independent report on face quality was found.
- **Relight-only video models** on Fal (MiniMax H3 Max Relight: light taken from a lit-sphere picture, 15 s, keeps
  motion). They redraw the face; no face evidence found.
- **Video edit models, one independent test** (Everypixel, Sep 2026, one clip, mouth timing not tested): Seedance 2.5
  was the only model of six to pass every edit, relight included, while holding the performance. Runway Aleph 2
  relights reliably and loses the person on a full restyle. Kling held the camera best and failed the relight.
  Gemini Omni and Veo regenerate the character. No source measures mouth timing; ours on IMG_6550 is the only one.
- **Compositing order of importance**, by working compositors: light match, black and white point per channel,
  edges no sharper than the plate, contact shadow, light wrap, lens match, then ONE grain over the frame, last.
- **iPhone sharpness.** Apple Log, which turns the phone's sharpening off, needs a 15 Pro or later. On the iPhone 14
  the Blackmagic Camera app offers sharpening and noise-reduction switches "based on model" (UNCONFIRMED on a 14),
  24 fps, a 180-degree shutter with an ND filter, HDR off, top bitrate. In post, colourists soften the digital
  picture first, add highlight glow (halation), and put grain on last. A mist filter on the lens would bloom the
  white wall into his outline and hurt the cut-out, so diffusion belongs after the cut-out.
- **Long takes** on a video model: chunks with overlap and a fixed identity reference; colour and identity drift at
  the joins is the known fault. Upscalers change faces; any upscale is re-checked like a redraw.

## 6. The tests (RECOMMENDATION; all on Meditate shot 1, 8 s, IMG_6547, scored side by side on one sheet)

Each is a declared test of a new solution. The proven lane stays the base. Checks on every output: `face_check.py`
sheet, `mouth_scan.py` and the ALTER timing gates where he is redrawn, `matte_stability.py`, the file watched whole.
These need the T7 (footage, models), so they run on the Mac Studio.

| # | Test | New thing in it | Needs |
|---|---|---|---|
| T0 | The approved full-body lane, complete, as written in the shot 1 rebuild handoff | nothing (the base to beat) | nothing |
| T1 | T0 plus: him softened to the hall's measured sharpness, `scripts/vfx` black level, contact shadow and wrap, then `lens_look.py` and ONE grain over the whole frame | combinations 1, 2, 6 | nothing; free |
| T2 | Fendi's theory: the T1 frame through `seedance-2.5-edit` as a unifying pass (same action, same framing, light and film look of the hall), 720p, the face judged as generated, never laid back | combination 4 | the Higgsfield route; first at 4 s 480p (the proven tier), then 8 s 720p |
| T3 | Scene lamps on his surface: Beeble cloud passes, the official add-on, Blender lights him | combination 5 | a Beeble web plan (Creator or Professional): Fendi's purchase |
| T4 | Relight-only model on the T1 frame (MiniMax H3 relight through the Fal passthrough) | a relight without a restyle | a free polling check first |
| T5 | Held in reserve: `genjutsu-motion-transfer`; `aleph2` with one graded keyframe | | only if T2 fails |

**Finish once, never twice (Fendi, 28 Nov 2026: "if the scene already has its own finish different from mine and
then we overlay another finish on top seems like we would be degrading the image as opposed to enhancing or
blending").** DECISION for T1: measure the scene layer first (sharpness and grain). If it is clean (a Blender
render, or a fight clip prompted clean), bring him to the same clean softness and put ONE finish over the whole
frame. If the scene already carries a finish (a generated clip with its own softness and grain), the scene is left
alone: only he is matched to its measured softness and grain, and no second finish goes over the frame. Prefer the
clean route: prompt generated layers without grain or film look, so the look is applied once, last.

**Correction, same day (Fendi: "I don't know if the scene is 'clean' the scene comes from a generated image in
Gemini first. With its own grain and finish").** He is right: the Blender sets are textured from Gemini stills, so
the render is NOT clean. It carries Gemini's softness, and its grain is frozen onto the surfaces (it does not move
frame to frame, where real film grain does). Treat every scene as already finished unless measured otherwise.
DECISION for T1: (1) measure the scene render's sharpness and grain; (2) match him to it, him only; (3) no look pass
over the frame. The only thing allowed over the whole frame is a light moving grain, sized to the scene's measured
grain, and only if the scene's frozen grain shows as static next to him. For new scenes, ask Gemini for the picture
without grain (or degrain the still before it becomes a texture), so the finish can be applied once, last.

**T1c, the clean rebuild (Fendi, 28 Nov 2026: "we can have Claude rebuild one scene without geminis grain now
instead of trying to do a quick fix this will let us know if it's worth rebuilding the right way").** DECISION: one
scene, the Meditate hall from IMG_6547's camera, is rebuilt with grain-free textures: the Gemini pictures in
`hall/tex` regenerated with the same layout and no grain, no film look, sharp and evenly exposed ("real footage, not
a render" stays in the prompt), `gemini-nano-banana-2.1` named on the request. Measure each new texture's grain
against the old one before building. Then him brought to the same clean level, and ONE finish (lens look, moving
grain) over the whole frame, last. Sent side by side with T1 (him matched to the old, grained scene). This answers
whether rebuilding scenes clean is worth it for the rest of the video.

**Beeble, what is viable (28 Nov).** Viable on the Mac Studio: the web app's pass generator plus the official
Blender add-on. The free tier allows clips up to 5 s; read his credit balance in the web app before asking him for a
plan, a 4-5 s window of shot 1 may run free (HYPOTHESIS until the balance is read). Creator plan: 30 s clips, enough
for every Meditate shot. Not viable: the desktop app (no Mac version), the paid API account (SwitchX only, no
passes). SwitchX itself: four tests on record, none usable; behind Seedance for a redraw.

Order: T0 and T1 first (free, and T2 to T4 start from their frame), then T2, then T3 if the plan is bought. Kill
line for any test: his face fails the sheet, his mouth timing fails the gates, or flicker exceeds the take's own.

Why T2 has a fair chance (OBSERVED): the cut plan's shots run about 5 s, inside the proven 4 s tier's reach with one
step up; the old-film look is soft, so 720p is less of a handicap than on a clean modern look; and one model then
draws him, the fighters, the dust and the light together, which is the consistency he is asking for.

## 7. Next shoot (RECOMMENDATION)

Blackmagic Camera app: sharpening off if the phone offers it, noise reduction off, HDR off, 24 fps, 180-degree
shutter with a phone ND filter, top bitrate, stabilisation off, white balance locked. No mist filter in front of a
white wall. Light him from the side the scene's light comes from, when the scene is known before the shoot.

## Sources

Beeble: docs.beeble.ai/beeble/vfx-pass-generator · docs.beeble.ai/beeble-studio/setup-requirements ·
docs.beeble.ai/integration/blender-plugin.md · developer.beeble.ai/docs/api-reference/switchx/start-generation ·
beeble.ai/showcase/thies-relight-blender-workflow · beeble.ai/showcase/nuke-compositing-academy ·
cgchannel.com/2025/11/beeble-launches-switchlight-3-0/
Models: journal.everypixel.com/6-video-editing-models · fal.ai/models/minimax/h3-max/relight ·
runway.com/news/introducing-aleph-2-and-edit-studio · fal.ai/models/bytedance/seedance-2.0/reference-to-video ·
arxiv.org/html/2601.23167v1 · topazlabs.com/best-video-upscalers · wavespeed.ai/blog/posts/seedvr2-vs-topaz
Compositing and film look: oreilly.com/library/view/digital-visual-effects/9780133812664/ch05.html ·
foundry.com/insights/film-tv/what-skills-do-you-need-junior-compositor ·
noamkroll.com/how-to-make-your-digital-footage-look-like-film-in-post-production/ ·
arri.com/en/learn-help/learn-help-camera-system/tools/arri-film-lab
iPhone: blackmagicdesign.com/products/blackmagiccamera/techspecs/W-APP-01 ·
forum.blackmagicdesign.com/viewtopic.php?p=886372 · theappwhisperer.com/2026/07/blackmagic-camera-app-settings-explained-2026/
Repo records: docs/PROBLEM_INDEX.md, docs/SHOT_RULES.md, docs/recipes/ (LENS_LOOK, ALTER_ACTION_ON_A_RAPPING_TAKE,
HIS_FACE_IN_ANY_SCENE), docs/audit/METHODS_ACCOUNTING_2026-11.md, docs/capability/GAPS.md, the YSL, Hyenas,
Partnership and Meditate ledgers and handoffs.
