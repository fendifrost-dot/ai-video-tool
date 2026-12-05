# Re-cutting generated shots: one encode from the raw renders

**Proven on:** the Meditate ending, build 3 draft 2 (4 Dec 2026). Fendi: "It's perfect".
**Use it when:** a cut of generated clips is re-timed, re-graded or re-joined, and one of its shots is already locked.

The build scripts are on the Studio, not in this repo:
`/Users/workhard/avt_work/meditate_2026-11-26/ending_b3/` (`build_b3_frames.py`, `build_b3_grade.py`,
`build_b3_encode.py`, `check_b3.py`). Run notes: T7 `HANDOFF_SHOT1_BUILT_2026-11-27.md` §113.

## 1. Colours drift from shot to shot (reds toward orange, a teal robe toward blue)

**Cause, measured:** on the Studio, OpenCV reads untagged 720p MP4 as BT.709 and ffmpeg writes it as BT.601. Each
OpenCV-read then ffmpeg-encode pass shifts the colour. The old ending had three such passes on the fight and two on
the freeze, so his robe (hue 190 to 192 in the raw renders) sat at 198 to 202 beside the locked shot's 188.

**Fix:** build every shot from its raw render and encode ONCE. Decode and encode with ffmpeg, with
`-sws_flags accurate_rnd+full_chroma_int+bicubic` (without the flags each conversion darkens the picture by about 0.7
of a level). Check the colour offset of the result against the raw renders (build 3: 0.10 / 0.02 / 0.09).

**Never:** a second read-then-encode pass on a finished shot; grading the drift away.

## 2. A locked shot must stay exactly as it is inside the new cut

Copy its packets. The locked shot must start on a keyframe of its file. Join with the ffmpeg concat demuxer
(`inpoint` at that keyframe's time) and `-c copy`; copy the audio stream from the locked file too.

**Proof to print:** the decoded frames of the locked stretch differ by 0 from the locked file, and the audio packets'
md5 is equal.

**Never:** re-encoding it "at high quality".

## 3. Stalls or doubled frames after a retime

First use the render's own next frames: a stretch to fit the slot is what made the doubles. Made in-between frames
(ffmpeg `minterpolate`, the `swap_rate.py` setting) only on slow or near-still stretches. Count repeated frames on the
final file (build 3: 41 before, 0 after).

**Never:** frame repeats; in-between frames on fast action (tested on the fight: his arm smeared, the staff ghosted).

## 4. A prop's colour jumps between generated shots (the cushion)

After step 1, key only the prop: a strict colour key below a row where nothing else of that colour is, with the
outline checked on a sheet so it never touches him. Apply ONE fixed hue, chroma and lightness setting per shot,
matched to the locked neighbour (build 3: the seated wide's cushion equals the locked shot's, Lab hue 27.4, chroma
30.4). Print that zero pixels changed outside the key.

**Never:** matching per frame (a real moving shadow on the prop reads as a flash); a key that touches him.
