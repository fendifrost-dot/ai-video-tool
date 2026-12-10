# 05. The Blender terrace set

One set, built in Blender from the approved photoreal still, for all four of his cameras. It is what keeps the scene
the same across shots. Fendi, 8 Dec: "We created an entire scene in blender why was that not used like it was for the
other How can we get a consistent scene if we don't use the scene we built".

## What the set is

- `STUDIO/terrace/terrace_set2.py`: "The terrace SET in Blender from one photoreal still, for ANY of his cameras". The
  still becomes a relief mesh: floor pixels at d = H/(y cos t + sin t); standing things upright at the distance of the
  floor under their traced foot line; front monks each at their own nearest foot; a clean floor plane under the
  relief; the clean still as a far card 300 m away (`terrace_set2.py:1-15,172-175`). VERIFIED.
- **It is one still on a depth mesh, not a full 3D set** (10 Dec 2026). A camera can move a little inside it and
  cannot go round it. On shot B1 (AVT job `1399e6ea`, a $0 preview) the set ended at about 25° of sideways travel: grey
  from 0.55 to 0.60 m of side travel with the aim lock on. The standard Fendi set on 10 Dec 2026 is the whole palace
  and terrace as real geometry, usable from any camera position. That build does not exist yet:
  `docs/_shared/HARD_RULES.md` ("Full 3D means full 3D"), `docs/capability/GAPS.md` (G8).
- The older `terrace_set.py` is 6547 only; `terrace_set2.py --H 1.0 --tilt-cam 0 --prow 926` reproduces it.
- Options: `--F --H --tilt-cam --prow --cards pic:s --frames --rise --push --side --tilt --pan --pct --interp
  --zoom0/--zoom1 --zoom-row/--zoom-col --ease --t0/--t1 --keys --mblur --samples --pass env|fg|depth|previz --fg-dir
  --fg-s --fg-fold --fg-foot --fg-scale --fg-interp --filter --track --step --only --soft-edge` (`terrace_set2.py:99-270`).
- `--soft-edge S` (9 Dec 2026, HYPOTHESIS until its first render is looked at; not judged by him): the set's outline against the far card drawn soft, S in
  pixels of the still; absent or 0 is the hard cut every locked shot was rendered with. For a close lens zoom, where
  the hard cut is a 3 px staircase in 4K. Per shot, in the crane box. [`workers/blender/README.md`](../../../../workers/blender/README.md).
- Render: EEVEE, 1080x1920 at `--pct` (**200 = 4K** for every shot that ships), 16 TAA samples, Standard view,
  `--interp Cubic` (`terrace_set2.py:184-190`; `RAP/render_rap.sh:10`).
- Depth pass: View Z / 50, 16-bit grey, Raw; he is not in it (`terrace_set2.py:199-213`). The finish uses it for lens blur.
- **Limit**: `--fg-fold` asserts a level still camera (`assert abs(sT) < 1e-9`, line 113). 6548 (1.689°), 6549
  (13.905°) and 6550 (-0.681°) are tilted: the fold must be ported before his card can render on them (page 11).

## The place (continuity)

Himalayan monastery terrace: stone flags, carved wooden railing, prayer flags, stupas, whitewashed buildings on the
right, snow mountains, monks in maroon, bright sun (T7H:544-586). Fendi, 28 Nov, on the small room before it: "too
small and too boring". Weapons: "there should be weapons added for the fight scene here as well", "Add some ninja
stars" (T7H:661-667); positions in `terrace/weapon_racks.json`.

## Steps for a shot

1. **The moving plate first** (`PERFORMANCE_SHOT_ORDER.md` step 3). A Seedance video of the place without him, camera
   locked, monks each with their own action. It must hold the still's layout (offset measured) and be watched in motion.
2. **Register it** onto the set's grid (`lane/prep_room.py`; T1b: affine 1.0344/0.9969, ECC 0.9853, T7H:1813).
3. **Carry the sharp still's detail onto the video's motion**: `INT/carry_still.py` (detail from the 1536-px still,
   moved per monk box by DIS flow; carried share median 73 %; T7H:2476). Later 6547 plates use
   `terrace/tpeople_build.py` (the locked sharp plate plus only the video's moving people, per-frame racks card).
   Both are hard-wired to 6547 (`carry_still.py:16,20`; `tpeople_build.py:1-17`): port them for another camera.
4. **Cloud drift only on the frozen sky of a video plate**: `cloud_drift.py <far> <out> <N> 20 1220` = 20 px per 192
   frames above row 1220 (6547 grid) (`INT/RECIPE…:110-112`). Never as the only motion (SHOT_RULES 3).
5. **Layers**: `him/layers_from_plate.py` puts the registered frames into the set's per-frame plate/far pictures; still
   pixels only at the borders, behind the racks card and behind the near layer, tone-matched (hard-wired to
   `layers_6547_him`, `weapons_6547c`).
6. **Racks**:
   - **Always full** (Fendi, 7 Dec: "The weapon rack behind me needs to stay full and the weapons need to be grabbed
     from elsewhere in the temple"). The bare card `t3/racks_bare_rgba.png` is retired (T7H:3584-3595).
   - 6547: an upright card at **6.03 m** (`weapons_6547c/racks_rgba.png`, or a per-frame folder `racks_card_seq/`)
     (`RAP/render_rap.sh:14`; T7H:858).
   - 6548-6550: baked into the still in `cam_cfg.json` "bake" zones: 6548 sees rack_L at 4.7 m, 6550 sees rack_R,
     6549 rack_S (T7H:780-801).
   - Shadow and colour fix: `rack_shadow.py` plus `rack_from_video.py` (T7H:3555-3583). Fendi, 7 Dec: "The racks look
     generic and AI created as opposed to the racks in some of the b roll generated shots".
7. **Render** the scene pass (`--pass env`), the depth pass and his card (`--pass fg`, page 3) with **the same camera
   move** in all three (page 6).

## Layer folders (VERIFIED by ls, 8 Dec)

- `T7/terrace/layers_6547|6548|6549|6550`: 192 plate + 192 far frames each, 1536x2752; near, stand, front, foot_row,
  front_labels, flag, plate_weapons, clean_registered, sheet; 6548 and 6550 also behind.png and plate_behind.jpg.
  These are built from the **still** (frozen; 6550 mean change 0.14): they are the set, not the moving plate.
- `STUDIO/terrace/layers_6547_c12…c17, _t2…_t6, _sunB, layers_s05, layers_rap_*, layers_z1, layers_z2`: per-shot
  6547 layers with the registered video in them.

## Never

- A shot of him on the terrace without the set (the 8 Dec 2D shortcut).
- A camera arc wider than the relief holds: a 30° arc goes outside it (about ±0.8 m at his seat); arcs need
  `terrace_layout2.py`, whose 29 Nov previz Fendi rejected (T7H:1279-1282, 1331-1336). A bigger view change is a cut
  to another camera.
