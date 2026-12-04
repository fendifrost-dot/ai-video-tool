# HANDOFF: Meditate shot 1 on the terrace, version c16, for the Grokbot team's review (3 Dec 2026)

For: the Grokbot team. Fendi, 3 Dec 2026: "Write a handoff for grok bot team to review but from my eye this is ready."

What it is: Fendi's real take IMG_6547 (the verse intro, he sits cross-legged and raps) on the monastery terrace
plate with a crane move. c16 is the version you reviewed on 2 Dec (c13f) with the scene's people and props brought up
to his sharpness. **Nothing was done to him between c13f and c16.** Fendi has watched c16 and calls it ready by eye; it
is **not locked** until your report is back. This handoff asks for a review, not for new work.

Clocks: the clip's frame 1 is song 16.886 s; the clip runs song 16.886-24.886 s (clip 0.000-8.000 s, 192 frames at
24 fps). His take: IMG_6547 file 35.0-43.0 s. The cut plan uses the shot's first 5.894 s.

## 0. Start state

| | |
|---|---|
| Repo, branch | `fendifrost-dot/ai-video-tool`. `origin/main` at `a39e1af9`; the Mac Studio checkout is at `d05f3264` (2 commits behind, neither touches this shot). This file is NOT committed (working tree on the Mac Studio; Fendi decides on a PR). |
| Open PRs | fendifrost-dot/ai-video-tool#557 (docs: order of steps for a shot with him in a generated place), open, Fendi's to merge |
| Backend | Lovable-managed only, project ref `qoyxgnkvjukovkrvdaiq`; pre-flight in `docs/AGENT_BOOTSTRAP.md` |
| Money | ledger: T7 `_avt_work/meditate_2026-11-26/LEDGER_MEDITATE_2026-11-26.md`. c14, c15 and c16 cost $0. Last paid row: 12 Beeble credits on 2 Dec (525 -> 513), on Fendi's word "Yes, 24 credits" |
| Run notes | T7 `_avt_work/meditate_2026-11-26/HANDOFF_SHOT1_BUILT_2026-11-27.md` sections 79 (c14), 80 (his words on the scene's people, the diagnosis), 81 (c15, c16), 82 (this handoff) |
| Earlier handoff | `docs/handoffs/HANDOFF_MEDITATE_SHOT1_C13F_REVIEW_2026-12-02.md` (the c13f review; its sections on him, the relight and the shadow still hold) |

## 1. Where to look

**A. In AVT (no disk needed).** Project Meditate `295ebf3f-3d92-449c-be13-e2b0f8b3fbc3`, table `project_assets`,
asset **`51480f42-a8ec-4f5b-8f7e-d1b253e75a7e`**: the 8 s clip with the song, 2160x3840. Bucket `project-exports`,
path `<owner>/<project>/shots/meditate_c004_shot1_terrace_c16_6547_song16.886-24.886.mp4`. Its `parent_asset_id` is
the c13f asset `2f162651-96e6-458f-b6f0-e281bf5b92c9`. It hangs on board shot c004
(`08f7f3f4-d34c-47b2-87cf-22bebc0c74a8`), `approval_status` pending, and is **not** the board's primary (filed for
review only; the primary on c004 was left as it was). Get it with `avt_signed_url` on your own credential.

**B. On the Mac Studio (everything).** `/Users/workhard/avt_work/meditate_2026-11-26/review_c16_2026-12-03/`.
`MANIFEST.txt` there lists every file with its size, frame count and sha256.

| File | What it is |
|---|---|
| `shot1_terrace_c16_song_phone.mp4` | **The clip to judge.** 192 frames, 2160x3840, 24 fps, with the song. Same bytes as the AVT asset. This is the file Fendi watched |
| `shot1_terrace_c16.mp4` | The same picture without sound, higher bitrate (106 MB): use this one for frame checks |
| `c16_scene_band_top_reviewed_bottom_c16_native.mp4` | The band of the frame with the monks and racks at native 4K pixels (rows 1500-2700), all 192 frames, with the song. **Top = c13f (what you reviewed), bottom = c16** |
| `shot1_terrace_c13f_song_phone.mp4`, `shot1_terrace_c13f.mp4` | The version you reviewed on 2 Dec, for A/B |
| `c16_frames_1_60_96_120_192.jpg` | Five whole frames side by side |
| `c16_him_native_f096.jpg` | Him at native 4K pixels, frame 96 |
| `c16_back_monks_reviewed_vs_c16_f096_native.jpg` | The three back monks, c13f above c16, native pixels |
| `c16_left_monk_reviewed_vs_c16_f096_native.jpg` | The left monk, c13f beside c16, native pixels |
| `c16_bow_reviewed_vs_c16_f044_native.jpg` | Frame 44, two monks mid-bow, c13f above c16 |
| `c16_monk_rising_from_bow_f52-74_native.jpg` | The middle monk rising, every second frame 52-74 |
| `c16_open_defect_right_edge_monks_f096_native.jpg` | Known open defect 1 (section 5) |
| `c16_open_defect_floor_patches_f096_native.jpg` | Known open defect 2 (section 5) |
| `face_sheet_c16.jpg` | `face_check.py` sheet: the clip, his take, his face photographs |
| `checks_c16.log` | The printed checks behind section 3 |

**C. The layers, if you want to look under the finish** (Mac Studio, `/Users/workhard/avt_work/meditate_2026-11-26/`;
all 192 frames, 2160x3840, frame N of one is frame N of the others):

| Path | What it is |
|---|---|
| `him/reg_h2/f_%04d.png` | The plate frames with the monks' detail carried from the still (new in c16). Before: T7 `_avt_work/meditate_2026-11-26/him/room_T1b/reg_h1/` |
| `terrace/layers_6547_c16/` | The scene's masks (near, stand, front) with the near/far cut redrawn (new in c16) |
| `him/env4k_c16/f_%04d.png` | The scene through the move, without him, with his sun shadow and the drifting clouds |
| `him/fg4k_c13f/f_%04d.png` + `track.json` | Him through the move (RGBA). **The same frames as in c13f.** His pixels multiplied by a smooth light ratio; nothing redrawn |
| `him/comp_c16.mp4` | The composite before the one grain pass |
| `him/passes_c16/` | The compositor's inputs and `params.json` |
| `integrate/carry_still.py`, `integrate/refine_near.py` | The two new scripts; each one's header says why and what |

The per-shot recipe is a DRAFT at
`/Users/workhard/avt_work/meditate_2026-11-26/integrate/RECIPE_INTEGRATE_HIM_INTO_A_PLATE_DRAFT_2026-12-01.md`
(sections 0-13; 13 is c16). It goes to `docs/recipes/` after your report, on Fendi's word.

## 2. What changed since your review, and who has judged what

| Version | What changed | Judged |
|---|---|---|
| c13f (8 s) | The version you reviewed on 2 Dec | Fendi, 2 Dec, on a 60 inch screen: "I look pretty good as far as resolution but the monks actually look like animated figures ... a blend of real and water color painted images"; "the stone and pillow look real but ... the characters in scene with me and even the weapons and racks don't look like the same resolution ... it doesn't look like regular film blur either" |
| c14 (8 s) | The "final fix pass" brief on c12: darker shadow following the stone, his front down 0.57 stop and cooler, cushion edge broken up | Fendi, 2 Dec: "the reviewed looks better to me honestly". **Dropped. c14 is not the base of anything** |
| c15 | c13f with (a) the monks' fine detail from the approved Gemini still, carried by the video's motion, (b) lens blur f/11 instead of f/4 | Not posted on its own |
| **c16 (8 s)** | c15 plus the near/far cut redrawn along the monks' outlines, single prayer-flag islands returned to the far card, relief mesh at 1 px steps | **Fendi, 3 Dec: "from my eye this is ready."** Your review is the last step before he locks it |

Why the scene looked painted (VERIFIED by measurement, run notes section 80):

1. The scene's sources are smaller than his take. He is a 4K take at 0.9x. The still is 1536 px wide, enlarged 1.41x.
   The monks were a 1080p Seedance clip enlarged 2x, in five boxes of the plate.
2. The depth of field was a look number. f/4 in `comp_scene.py`'s model blurs things at 7 m by 6.2 px; his phone
   (about f/9 in the same model) would blur them by 2.8 px.
3. The blur is a Gaussian, not a lens shape, so at 6 px it read as a smear.

What c16 does about it (both on the scene only):

- `carry_still.py`: per frame and per monk, optical flow from the plate frame to the still; the still's pixels are
  fetched through the flow where they explain the frame, and only detail finer than 5 px is taken (coarse colour and
  light stay the video's). Where the pose leaves the still, the video's own pixels stay. Share of the monks' area
  carried: min 47 %, median 73 %, max 85 % over the 192 frames.
- Lens blur at f/11.

Fendi's rules, in force: "my identity, real mouth and performance stay intact (mouth sync matches the take and my face
is clearly me), don't move cuts or the song audio, keep it photoreal, and grain is one global pass at the end."

## 3. Expected values

| Check | Expected | Label, where measured |
|---|---|---|
| Frames, size, rate of `shot1_terrace_c16_song_phone.mp4` | `2160,3840,24/1,192` | VERIFIED, `ffprobe -count_frames`, 2 Dec |
| Its audio | aac, 8.000000 s (the song 16.886-24.886 s) | VERIFIED, `ffprobe` |
| Its sha256 | `be1196b409d395ab53169a400fab4a3b339ad6bebaeb03c49edd56e617319e63` | VERIFIED: local file, and the stored object read back by `avt_upload_asset` finalize (bytes) |
| sha256 of `shot1_terrace_c16.mp4` | `69a60a5e8fb88cd0d873eb1f90a5c96af97160caec57ee74fa3ffd2d11bb95c0` | VERIFIED, `shasum` |
| Lips: correlation of the mouth opening with his take, 2x head crop, 24 fps | 0.957 over 192 frames, peak at zero offset (-1 frame 0.728, +1 frame 0.729); frames 1-120 0.968; frames 121-192 0.948; face found on 192 of 192 | VERIFIED, `integrate/checks_full.sh` (c13f read 0.955 / 0.970 / 0.941) |
| Flicker of his head, placed frames, frame to frame | relit median 0.379 levels, as shot 0.363; joins 96->97 and 120->121 no extra step (-0.016, +0.037) | VERIFIED, same as c13f: his frames are the same |
| Stone at the cushion's foot against the move | within 2.8 px at 4K | VERIFIED, `checks_c16.log` |
| Clouds against the frozen-sky clip | +12 to +13 px at frame 120, +14 to +20 px at frame 192; the ridge 0 px | VERIFIED, `checks_c16.log` |
| Fine detail at frame 96, mean of abs(gray - gray blurred 1.5 px), c13f -> c16 | back monks 1.45 -> 2.82; left monk 1.61 -> 3.18; left rack blades 1.40 -> 2.21; stone floor 2.76 -> 2.77; his robe 2.03 -> 2.33 | VERIFIED on the finished frames, boxes in run notes section 81. His robe is not reprocessed: its box takes in sharper scene at its edge |

OBSERVED, not proven: in 2-frame steps across the bows (frames 10-24 and 52-74) no jump of a monk's face or outline
was found. Whether it holds at speed is yours and Fendi's to judge.

NOT DONE: the agent that made c16 reads frames and cannot play video. Fendi watched it at speed.

## 4. Cheap commands that tell the outcomes apart ($0)

```bash
# Is this the file the handoff describes?
shasum -a 256 shot1_terrace_c16_song_phone.mp4
# be1196b4...9e63 -> yes; 860427b4...9715 -> you have c13f, the version already reviewed
```

```bash
# Frame count, size, rate
ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames,width,height,r_frame_rate -of csv=p=0 shot1_terrace_c16.mp4
# 2160,3840,24/1,192 -> right
```

```bash
# Where c16 differs from c13f, frame by frame
ffmpeg -i shot1_terrace_c16.mp4 -i shot1_terrace_c13f.mp4 -lavfi "[0:v][1:v]psnr=stats_file=psnr_c16_vs_c13f.txt" -f null -
# every frame differs (the whole scene behind him is sharper, the grain is a fresh pass): expected, not a finding
```

```bash
# His mouth against his take (needs the repo's venv and AVT_MODELS; a face under about 96 px is not a valid reading)
ffmpeg -y -v error -i shot1_terrace_c16.mp4 -vf "crop=760:800:700:1900,scale=1520:1600:flags=lanczos" -c:v libx264 -crf 12 -pix_fmt yuv420p head2x.mp4
python scripts/edit/mouth_scan.py head2x.mp4 mouth_head2x_24.csv 24
# correlate column `gap` with T7 him/mouth_take4k_24.csv at lags -1, 0, +1: the peak must be at 0
```

## 5. What to check, and what is already known

Please look for, in this order, **on the largest screen you have** (Fendi judges on a 60 inch; a phone-sized preview
hid all of this in c13f):

1. **Do the monks, racks and weapons now read as the same photograph as him?** That was his one complaint.
2. **The bows, clip 0.4-2.5 s (frames 10-60).** The back-left and middle monks are the video's own softer pixels
   while bowed, and the still's detail comes back as they sit up (frames 60-70). Look for a face that changes, a
   pop, or texture that swims.
3. **His face and mouth through all 8 s.** Unchanged from c13f, but the background behind his head is now sharp.
4. **Anything the sharper lens exposed** that is not on the list below.

Already known, so you need not rediscover it (all OBSERVED on the frames; none is new in c16, the f/4 blur hid them):

1. **Right-edge monks:** a pale patch on the rear monk's forehead and a pale line along the front monk's lap
   (`c16_open_defect_right_edge_monks_f096_native.jpg`). Three $0 fixes were tried and each was worse (run notes
   section 81): widening his sheet (tan band round the head), one sheet at one distance (larger tan band), baking him
   on the wall (a block of wood texture over his lap).
2. **Pale see-through rectangles on the floor by the left rack's foot**
   (`c16_open_defect_floor_patches_f096_native.jpg`). They are in the approved Gemini still itself.
3. Two white specks at the bowing middle monk's ears, frames 16-24: in the Seedance video itself.
4. Prayer flags are soft and the flapping ones are the video's.
5. A diagonal seam in the floor texture left of the right-edge monks.
6. From the c13f handoff, still true: the bird in the sky at frames 117-125 is the plate's; the back-left monk turns
   orange and bows (the plate's content); a thin sliver of shadow left of the cushion; the warm edge light is a look
   Fendi's Director asked for; 0.9x is Fendi's number.

For each known item, the useful answer is whether it is visible **at speed** on a large screen, yes or no.

## 6. Do not

- **Do not change the files or the board.** This is a review. The asset is pending and not primary on purpose.
- **Nothing paid without Fendi's go in his own words.** No generation, no Beeble credits (513 left), no Seedance.
- **His face and mouth stay as filmed.** No generated lip-sync, no face pass, no AI upscaling of him, no relight
  model that redraws him (`docs/PROBLEM_INDEX.md`; CLAUDE.md "MODELS AND HIS LIKENESS").
- **Do not move the cut or the song audio.** Slot boundaries and the 16.886-24.886 s window are fixed.
- **No second grain or lens pass over this file.** Fendi, 1 Dec: "grain is one global pass at the end"; it is already
  on. If a look pass over the whole cut is wanted, start from `him/comp_c16.mp4` (no grain) and say so.
- **Do not re-propose c14's changes** (darker shadow, his front darker and cooler, the broken cushion edge): Fendi saw
  them and prefers the reviewed look.
- **Do not put the f/4 blur back to hide a defect.** The blur was the complaint.
- **Do not re-propose without new numbers** (c13f handoff section 6, recipe draft section 8): lifting his blacks or
  haze over him, softening him, a separate contrast step, a planar re-track of the floor, regenerating the plate at
  1 m eye height.
- **Media rules:** nothing on iCloud paths; the T7 is read-only for agents apart from the notes and ledger; new files
  go on the Mac Studio (Fendi, 1 Dec). No media of him or the song in the repo. No signed URL, token or key in any
  message, commit or PR.
- Decisions that are Fendi's and not a reviewer's: whether the face is him, whether the sync reads, and whether c16
  locks.

## 7. Report back

To Fendi, as a review (build skill section 6), nothing marked approved:

- The file you judged, by sha256, whether you watched it at speed, and on what screen size.
- One line first: **lock as is**, or **lock after these fixes**, or **do not lock**, with the reason.
- Each finding with a frame number (1-192) and the clip time, and where in the frame (4K pixel box if you can).
  Both clocks on any time: `song 21.886 s (clip 5.000 s, frame 121)`.
- For each finding: seen at speed, seen only on a still, or measured (with the command).
- Which of the known items in section 5 show at speed and which do not.
- Anything you would change, as a RECOMMENDATION with its price in credits or $0, one change per pass.
- **What you think made this version work.** Fendi has asked for a write-up of what made this shot right, to the
  detail, once your report is back. Name what you see that reads as real (his light, the shadow, the size, the
  sharpness match, the move) so the write-up can check its own list against an outside eye.
