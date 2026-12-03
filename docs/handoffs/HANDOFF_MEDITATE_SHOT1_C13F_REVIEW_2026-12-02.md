# HANDOFF: Meditate shot 1 on the terrace, version c13f, for review (2 Dec 2026)

For: AVT EM and the Grokbot team. Fendi, 2 Dec 2026: "i'm going to have AVT EM take a look with the grok bot team
please create a handoff so they know where to look for it to check it out".

What it is: Fendi's real take IMG_6547 (the verse intro, he sits cross-legged and raps) placed on the monastery
terrace plate with a crane move. Versions c12 and c13 were an integration pass he asked for on 1 Dec ("I still read
as pasted on ... We SHOULD adjust MY lighting and color to match the scene"). c13f is c13 carried through all
8 seconds. **Nothing here is approved.** This handoff asks for a review, not for new work.

Clocks: the clip's frame 1 is song 16.886 s; the clip runs song 16.886-24.886 s (clip 0.000-8.000 s, 192 frames at
24 fps). His take: IMG_6547 file 35.0-43.0 s. The cut plan uses the shot's first 5.894 s.

## 0. Start state

| | |
|---|---|
| Repo, branch | `fendifrost-dot/ai-video-tool`, `main` at `d05f3264`. This file is NOT committed (written to the working tree on the Mac Studio; Fendi decides on a PR). |
| Open PRs | fendifrost-dot/ai-video-tool#557 (docs: order of steps for a shot with him in a generated place), open, Fendi's to merge |
| Backend | Lovable-managed only, project ref `qoyxgnkvjukovkrvdaiq`; pre-flight in `docs/AGENT_BOOTSTRAP.md` |
| Money | ledger: T7 `_avt_work/meditate_2026-11-26/LEDGER_MEDITATE_2026-11-26.md`; last row = 12 Beeble credits on 2 Dec (525 -> 513), on Fendi's word "Yes, 24 credits" |
| Run notes | T7 `_avt_work/meditate_2026-11-26/HANDOFF_SHOT1_BUILT_2026-11-27.md` sections 75 (c12), 76 (c13), 77 (c13f) |

## 1. Where to look

**A. In AVT (no disk needed).** Project Meditate `295ebf3f-3d92-449c-be13-e2b0f8b3fbc3`, table `project_assets`,
asset **`2f162651-96e6-458f-b6f0-e281bf5b92c9`**: the 8 s clip with the song, 2160x3840. Bucket `project-exports`,
path `<owner>/<project>/shots/meditate_c004_shot1_terrace_c13f_6547_song16.886-24.886.mp4`. It hangs on board shot
c004 (`08f7f3f4-d34c-47b2-87cf-22bebc0c74a8`), `approval_status` pending, and is **not** the board's primary (filed
for review only; the primary on c004 was left as it was). Get it with `avt_signed_url` on your own credential.

**B. On the Mac Studio (everything).** `/Users/workhard/avt_work/meditate_2026-11-26/review_c13f_2026-12-02/`.
`MANIFEST.txt` there lists every file with its size, frame count and sha256.

| File | What it is |
|---|---|
| `shot1_terrace_c13f_song_phone.mp4` | **The clip to judge.** 192 frames, 2160x3840, 24 fps, with the song (25 Mb/s). Same bytes as the AVT asset. |
| `shot1_terrace_c13f.mp4` | The same picture without sound, higher bitrate (106 MB): use this one for frame checks |
| `c13f_before_after.mp4` | c11 (before the integration pass) beside c13f, each half 1080x1920, with the song |
| `shot1_terrace_c11.mp4` | The "before": same take, plate, move and sun; him as shot at full size, frozen clouds, no sound |
| `shot1_terrace_c13_song_phone.mp4` | c13, the 5 s version (120 frames) posted to Fendi on 2 Dec before c13f |
| `c13f_frames_1_96_121_156_192.jpg` | Five whole frames side by side |
| `c13f_native_f156_f192.jpg` | Him at native 4K pixels, frames 156 and 192 |
| `face_sheet_c13f.jpg` | `face_check.py` sheet: the clip, his take, his face photographs |
| `c13f_mouth_as_shot_vs_relit.jpg` | His lower face, as shot (dimmed to match) beside the relit one, frames 83, 84, 137, 143 |
| `c13_shadow_depths_frame1.jpg` | The shadow at four depths (c12's 0.16 hard, then 0.22 / 0.28 / 0.35 soft with the contact line); c13 and c13f use 0.28 |
| `c13_vs_c12_contact_2x.jpg` | The cushion's contact with the stone at 2x, c12 against c13 |

**C. The layers, if you want to look under the finish** (Mac Studio, `/Users/workhard/avt_work/meditate_2026-11-26/him/`;
all 192 frames, 2160x3840, frame N of one is frame N of the others):

| Path | What it is |
|---|---|
| `env4k_c13/f_%04d.png` | The scene through the move, without him, with his sun shadow baked on the stone and the clouds drifting |
| `fg4k_c13f/f_%04d.png` + `track.json` | Him through the move (RGBA): 0.9x, relit and graded, cushion edge feathered. His pixels multiplied by a smooth light ratio; nothing redrawn |
| `static_fg_c13f/f_%04d.png` | Him relit and graded, placed, before the move (16-bit RGBA) |
| T7 `_avt_work/meditate_2026-11-26/him/placed4k/static_fg/` | Him placed, **as shot** (the untouched pixels the relight multiplies) |
| `comp_c13f.mp4` | The composite before the one grain pass |
| `passes_c13f/` | The compositor's inputs and `params.json` (f/4, wrap 0.15, softening 0, edge settings) |

The per-shot recipe is a DRAFT at
`/Users/workhard/avt_work/meditate_2026-11-26/integrate/RECIPE_INTEGRATE_HIM_INTO_A_PLATE_DRAFT_2026-12-01.md`
(sections 0-11). It goes to `docs/recipes/` only when Fendi approves the result.

## 2. What was done, and who has judged what

| Version | What changed | Judged |
|---|---|---|
| c11, c11r | Take 6547 on plate T1, crane move, the scene's sun set to "Sun B" (Fendi: "Let's do Sun B."). c11 = him as shot (8 s); c11r = a first, mild relight test on its first 5 s | Fendi, 1 Dec, relaying Director and Claudia on the 5 s clip (c11r): "I still read as pasted on" |
| c12 (5 s) | Him at 0.9x; his own pixels relit to the plate's light (sun behind-right 6.7x the sky, read off the plate) and his saturated colours cut 20 %; a sun shadow from him and the cushion; cloud drift; one grain pass last | DECISION quoted by Fendi, 1 Dec (Director's pass): "calls this a lock candidate. The grade landed: your robe is calmer, your blacks match the scene, and your edges are clean." Three fixes asked |
| c13 (5 s) | The three fixes: shadow lighter (0.28 of lit) and softer with a contact line at the cushion; a thin warm edge light on his head, shoulders and frame-right side; cushion edge feathered, its red 15 % calmer | Posted 2 Dec. Not judged |
| **c13f (8 s)** | c13 through all 192 frames (a second Beeble pass run for frames 97-192, joined to the first over frames 97-120) | Posted 2 Dec. **Not judged.** Claudia's notes and Fendi's own frame check were still to come when this was written |

Fendi's rules for this pass, 1 Dec, in force: "my identity, real mouth and performance stay intact (mouth sync matches
the take and my face is clearly me), don't move cuts or the song audio, keep it photoreal, and grain is one global
pass at the end."

## 3. Expected values

| Check | Expected | Label, where measured |
|---|---|---|
| Frames, size, rate of `shot1_terrace_c13f_song_phone.mp4` | `2160,3840,24/1,192` | VERIFIED, `ffprobe -count_frames`, 2 Dec |
| Its audio | aac, 8.000000 s (the song 16.886-24.886 s, from `shot1b/song_16.886-24.886.wav`) | VERIFIED, `ffprobe` |
| Its sha256 | `860427b4b3af06ce46f55ae7f44ae38442af3c91055bab1608a9f901267e9715` | VERIFIED: local file, and the stored object read back by `avt_upload_asset` finalize |
| sha256 of `shot1_terrace_c13f.mp4` | `b16d6c260208c55ba0f78eb71f738c251fdf44010a46c87379853f00b90fbd17` | VERIFIED, `shasum` |
| Lips: correlation of the mouth opening with his take, 2x head crop, 24 fps | 0.955 over 192 frames, peak at zero offset (-1 frame 0.717, +1 frame 0.743); face found on 192 of 192; frames 1-120 0.970; frames 121-192 0.941 | VERIFIED, `mouth_scan.py` against T7 `him/mouth_take4k_24.csv` |
| The same reading on c11 (him untouched) | 0.967 (1-120), 0.963 (121-192) | VERIFIED, same crop method |
| The same reading on the placed frames, before the move | as shot 0.986 / 0.975; relit 0.969 / 0.965 | VERIFIED. The relight lowers the READING by 0.01-0.02 everywhere |
| Flicker of his head, placed frames, frame to frame | relit median 0.379 levels, as shot 0.363; at the joins 96->97 and 120->121 no extra step (-0.016, +0.037; the 99 % point over all frames is 0.056) | VERIFIED, `integrate/checks_full.sh` |
| Cushion on its stone | foot within 2.4 px of the move at 4K; the stone's own track within 2.8 px | VERIFIED, `integrate/foot_lock.py`, `integrate/stone_follow.py` |
| Clouds against c11's frozen sky | +12 px at frame 120, +14 to +21 px at frame 192; the ridge 0 px at every frame | VERIFIED, template match on high-passed frames |
| Shadow under the cushion | about 0.31 of the open stone (c12: 0.17) | VERIFIED on c13; the same bake in c13f |

OBSERVED, not proven: on the mouth close-up the lips and teeth are the same shapes as shot and only the shading differs
(upper lip and under the nose darker, lower lip lighter). Whether the sync reads right at speed is Fendi's to judge.

NOT DONE: the clip has not been watched at speed by the agent that made it (it reads frames, not playback).

## 4. Cheap commands that tell the outcomes apart ($0)

```bash
# Is this the file the handoff describes?
shasum -a 256 shot1_terrace_c13f_song_phone.mp4
# 860427b4...9715 -> yes; anything else -> a different render, stop and say so
```

```bash
# Frame count, size, rate
ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames,width,height,r_frame_rate -of csv=p=0 shot1_terrace_c13f.mp4
# 2160,3840,24/1,192 -> right; 120 frames -> you have c13 (5 s), not c13f
```

```bash
# Which frames differ from the "before" (c11), and by how much
ffmpeg -i shot1_terrace_c13f.mp4 -i shot1_terrace_c11.mp4 -lavfi "[0:v][1:v]psnr=stats_file=psnr_c13f_vs_c11.txt" -f null -
# every frame differs (he is smaller, relit, shadowed; clouds move): that is expected, not a finding
```

```bash
# His mouth against his take (needs the repo's venv and AVT_MODELS; face under about 96 px is not a valid reading)
ffmpeg -y -v error -i shot1_terrace_c13f.mp4 -vf "crop=760:800:700:1900,scale=1520:1600:flags=lanczos" -c:v libx264 -crf 12 -pix_fmt yuv420p head2x.mp4
python scripts/edit/mouth_scan.py head2x.mp4 mouth_head2x_24.csv 24
# correlate column `gap` with T7 him/mouth_take4k_24.csv at lags -1, 0, +1: the peak must be at 0
```

## 5. What to check, and what is already known

Please look for, in this order:

1. **Does he still read as pasted on?** The cast shadow and the contact line under the cushion; his light against the
   sun behind-right; his size against the seated monks.
2. **His face and mouth through all 8 s**, above all frames 121-156 (clip 5.0-6.5 s), where the lip reading is lowest.
3. **The joins** at frames 96-97 and 120-121 (clip 4.00 s and 5.00 s): the light on him comes from two Beeble runs,
   cross-faded over frames 97-120. Measured: no step. Look anyway.
4. **Frames 121-192** as a whole: this stretch has been seen by nobody but the agent that made it.

Already known, so you need not rediscover it (all OBSERVED on the frames):

- A dark speck in the sky at frames 117-125 is a **bird in the plate's own video**. It flaps. Not an artifact.
- The back-left monk turns orange and bows during the shot: the plate's own content.
- Stair-stepped outlines on some monks and pale patches under the weapon racks: the plate's, open.
- A thin sliver of shadow left of the cushion (his knee overhangs it); a small red point at the cushion's right corner.
- The shape of his self-shade (lap and hands in his own shadow) is a model built from the set's folded card, not a
  measured surface.
- The warm colour of the edge light is a LOOK Fendi's Director asked for; the plate's own sun measures near white.
- 0.9x is Fendi's number ("try me at 0.9x"); the monks' heights against the horizon suggest 0.85-0.90.

## 6. Do not

- **Do not change the files or the board.** This is a review. The asset is pending and not primary on purpose.
- **Nothing paid without Fendi's go in his own words.** No generation, no Beeble credits (513 left), no Seedance.
- **His face and mouth stay as filmed.** No generated lip-sync, no face pass, no AI upscaling of him, no relight
  *model* that redraws him (`docs/PROBLEM_INDEX.md`; CLAUDE.md "MODELS AND HIS LIKENESS"). The relight here multiplies
  his own pixels by a smooth ratio and redraws nothing.
- **Do not move the cut or the song audio.** Slot boundaries and the 16.886-24.886 s window are fixed.
- **No second grain or lens pass over this file.** Fendi, 1 Dec: "grain is one global pass at the end"; it is already
  on. If a look pass over the whole cut is wanted, start from `comp_c13f.mp4` (no grain) and say so.
- **Measured and left out, do not re-propose without new numbers** (recipe draft, section on pushback): lifting his
  blacks or adding haze over him (the plate's near blacks are deeper than his: 2 against 5 levels at the 1 % point);
  softening him 0.5-0.8 px (the plate's edges are as sharp as his: 0.69 against 0.74 px); a separate contrast step;
  a planar re-track of the floor (the cushion already stays about 1 px from its stone); regenerating the plate at
  1 m eye height (the size was the tell, and 0.9x answered it).
- **Never use Beeble's depth pass for his shape** (13 cm deep, head nearer than lap) or Beeble's matte in the shot
  (it drops his earring): run notes sections 42-44.
- **Media rules:** nothing on iCloud paths; the T7 is read-only for agents apart from the notes and ledger; new files
  go on the Mac Studio (Fendi, 1 Dec). No media of him or the song in the repo. No signed URL, token or key in any
  message, commit or PR.
- Decisions that are Fendi's and not a reviewer's: whether the face is him, whether the sync reads, the shadow depth
  (0.22 / 0.28 / 0.35 on the still), the warm edge, the size, and whether c13f locks.

## 7. Report back

To Fendi, as a review (build skill section 6), nothing marked approved:

- The file you judged, by sha256, and whether you watched it at speed and on what screen.
- Each finding with a frame number (1-192) and the clip time, and where in the frame (4K pixel box if you can).
  Both clocks on any time: `song 21.886 s (clip 5.000 s, frame 121)`.
- For each finding: seen at speed, seen only on a still, or measured (with the command).
- Which of the known items in section 5 bother you at speed and which do not.
- Anything you would change, as a RECOMMENDATION with its price in credits or $0, one change per pass.
