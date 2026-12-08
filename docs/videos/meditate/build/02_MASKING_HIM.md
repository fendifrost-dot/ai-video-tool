# 02. Masking him

His matte comes from Beeble's Alpha pass on a native-size crop of his 4K take, cleaned by fixed steps only. Nothing
temporal, nothing per-frame-colour.

## Steps

1. **Crop, never shrink.** Beeble shrinks anything over 2048 px; a whole-frame job "would shrink him to about half
   size" (T7H:1003, 1079-1080). 6547 crop: 1152x2048 at x 436, y 1400 of the decorated-cushion frames, x264 slow
   crf 13 bt709 (`RAP/stage_a.sh:13`). VERIFIED. Other cameras: a crop of the same size around him (page 11).
2. **Size limit.** Parts of 84 frames, a tail under 12 folded into the last part, "each under 9.5 MB"
   (`RAP/stage_a.sh:2,10-11`). The upload limit is 10 MB; crf 12 came out at 11.2 MB (T7H:1073-1074). VERIFIED.
3. **Run in his Chrome**, Creator plan: Run, "Review Required" (frame 1, free), "Generate All Frames", download
   (All Passes ZIP, or the Alpha option when only the matte is needed). 3 credits per second; Fendi, 7 Dec: "Beeble
   credits don't need approval" (state the credits in the post). Memory `beeble-web-passes-via-browser`.
4. **Join parts** with continuous numbering: `RAP/merge_passes.py` (symlinks). Zips are kept on the T7
   (`T7/rap_beeble_zips/`).
5. **Passes used:** Alpha (matte, `RAP/build_matte_rap.py:17`), Normal plus Alpha (relight, `INT/relight_plate.py:62,72`).
   Base colour not used. Depth "not usable for his shape (about 13 cm deep)" (`recipes/HIS_TAKE_IN_A_BUILT_PLATE.md:109`).
6. **Build the matte** (`RAP/build_matte_rap.py`):
   - Alpha blurred 1.2 px, pasted into the full 2160x3840 frame (:17). Why 1.2: closest to the locked matte's edge
     band; overlap with the locked matte 0.9975 (T7H:2554).
   - **Earring patch**: Beeble "DROPS HIS EARRING" (T7H:1090). `s05/earring_add.png` is put back by max where the
     template score is >= 0.9; 52 px template at (1173, 2160) on locked frame 1; search 140 px on frame 1, then 14 px
     (:8,11,13,16,19).
   - **Cushion outline**: joined (max) with the fixed `him/pillow_static.png` (:9,20). Fixed because a per-frame colour
     mask flipped 3,074 px and flickered (`T7/him/decorate_and_matte.py:1-24`).
   - **Foot lock**: below row 3060 the matte blends to the locked shot's frame-1 matte over 20 px (:10,20).
   - The locked frame 1 is linked as frame n+1 for placement (:24-25; page 3).
7. **Print stability**: earring-track min/median score, x/y range, largest step (:23). A1: min 0.961, median 0.976,
   largest step 1 px (`RAP/A1/log/stage_b.out:1`). Watch the matte in motion before using it.

## Never (`docs/PROBLEM_INDEX.md`)

- Holding, freezing, dip-filling or flow-carrying the matte; a per-frame colour gate; median, choke or re-key;
  per-pixel or whole-frame holds (PROBLEM_INDEX:27,30).
- A foot read from the lowest red pixel; read it from the matte (`INT/RECIPE_INTEGRATE_HIM_INTO_A_PLATE_DRAFT_2026-12-01.md:60-61`).
- A Beeble job on the whole frame (shrinks him).
