# 09. Checks and posting

$0 checks before every post, then the post in a fixed shape. Fendi judges; an agent never writes "pass" for him.

## Checks

1. **Mouth**: `RAP/checks_rap.sh <TAG> <n> <times>` crops a 2x head from the comp (760x800 at 700,1900) and the take
   (760x800 at 780,1760; 6547 numbers), runs `mouth_scan.py` on both, and correlates lips at lag -1/0/+1. Pass: >= 0.95
   with the peak at lag 0 (`INT/RECIPE…:127`; E4x gave 0.977). Under about 96 px of face the number is not valid; his
   eye judges the lip sync (memory `mouth-score-needs-calibrated-face-size`).
2. **No face sheet on his real take.** Fendi, 7 Dec: "Why are you checking for my face this is my actual footage".
   `finish_rap.sh:51` and `checks_rap.sh:19` still make one: do not post it. Write one line instead: "face and mouth
   are his real take, no lip-sync". Face sheets are only for generated or redrawn faces.
3. **Watch the final file in motion** at its real size, start to end (memory `watch-motion-before-posting`). Never
   judge from stills, strips or numbers alone.
4. **Native 4K still of him** from the 4K comp, plus the scene source sizes beside him (memories
   `show-him-at-native-4k`, `scene-sharpness-must-match-him`).
5. **SHOT_RULES 1-7** said in the post (`docs/SHOT_RULES.md`).
6. **Matte in motion**: no edge flash, earring present, feet still (page 2, 3).
7. **Continuity**: robe, glasses, earring, cushion, racks full, daylight, monks moving (page 7).

## The post (fixed shape)

```
SHOT <slot>  camera IMG_65__  song a.aaa-b.bbb s (file …)  draft N
Steps run vs the approved chain (01_THE_CHAIN.md):
  1 take 4K frames ……… ✓ (MOV frames K0-K1)
  2 cushion ……………… ✓ 0 px outside
  …
  15 preview filed …… ✓ asset ……
  Differences from the approved chain: <none | each one named, with why>
Camera move: crane rise/push/side/tilt …, lens zoom … to …, ease …
Measured: mouth lag-0 …, feet row …, scale …, sun …
SHOT_RULES 1-7: …
Face and mouth are his real take, no lip-sync.
Cost: $0 | Beeble N credits | Seedance $… (ledger row …)
[inline clip] [native 4K still of him]
```

## Filing

- `RAP/post_prep.sh <TAG> <song f0> <f1> <plate> "<label>"`: strip, dense crop, frame-step stats, then
  `make_preview.py … --section rap_<tag> --version N --song-frames a-b --built-from take=IMG_65__ … size=preview`.
- Upload: `avt_upload_asset` signed url, PUT, finalize with `expected_sha256`; `avt_insert` project_assets. Never print
  a signed URL. Post the clip inline with `SendUserFile` (Fendi, 14 Oct: show every output).
- A shot becomes primary/approved only on his words, quoted in the note.
