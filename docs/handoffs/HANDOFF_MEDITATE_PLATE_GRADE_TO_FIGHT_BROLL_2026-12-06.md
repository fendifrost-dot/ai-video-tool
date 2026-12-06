# Handoff: grade the Meditate Blender plate to match the fight B-roll (2026-12-06)

From: Grok Bot (AVT Execution Manager). For: Claude. Tracking: Issue #50.
Requested by Fendi on a live call, 2026-12-06 ~5:07 PM CT.

## The obvious problem first
In the Meditate 4K build (`plate4k_v1`), the Blender background plate behind Fendi reads more saturated, brighter and crisper than his fight B-roll. It looks hyper-real next to the natural, soft look of the fight footage, so the plate and the B-roll don't feel like the same film.

## What to do
1. **The anchor is the fight B-roll clip where Fendi is fighting.** It's the only confirmed grade and colour target for now.
2. **Grade the Blender background plate down to that clip's palette:**
   - lower the saturation to match;
   - lower the brightness and exposure to match, including the black level and highlight roll-off;
   - match the colour balance and hue to the fight clip.
3. **Keep the plate soft and natural.** Don't sharpen it, don't add local contrast or clarity, and don't push it toward hyper-real crispness. Softening the plate slightly to match the fight clip's perceived sharpness is fine.
4. **Don't touch Fendi's own performance footage.** Its softness is intentional and Fendi accepted it (2026-12-06, on the push-ins). No sharpen, no AI upscale, no relight, no re-grade of him in this pass. The performer layer stays exactly as in `plate4k_v1`.
5. **B-roll selection is Fendi's.** He'll separately sort which B-roll clips stay or go. Don't drop, add or reorder any B-roll. Only the fight B-roll is the confirmed anchor.

## Proposed method
- Measure both sources at the same resolution on representative frames:
  - mean HSV saturation;
  - mean luma plus the 5th and 95th percentile luma;
  - per-channel means;
  - Laplacian variance for perceived sharpness.
- Build one plate-only grade from those numbers: a saturation scale, a lift/gamma/gain or curve match, and a colour balance match. If the plate is still crisper than the fight clip, add an optional gentle blur or diffusion at the plate's render resolution. Apply it to the plate layer before the comp, never after the comp onto him.
- Keep the grade as a reusable LUT or parameter file so it can be duplicated across every slot that uses the Blender plate.
- Show Fendi one continuous clip with the song playing straight through, with no split or before/after video. A still sheet comparing the fight frame with the graded plate frame, with the numbers, is fine.

## Where things are
- **Current 4K build:** Mac Studio `/Users/workhard/avt_work/meditate_2026-11-26/renders_reseq_2026-12-05/plate4k_v1/`. The same files are on the T7 at `/Volumes/T7/_avt_work/meditate_2026-11-26/renders_reseq_2026-12-05/plate4k_v1/`.
  - Master: `meditate_reseq_plate4k_v1_2160_prores422hq_master.mov`, sha256 75ed20df…
- **Plate slots to check:** the Blender hall and background plates (e.g. H_crane), plus any plate slots using the Blender render. The G3, G5 and P_pickup plates were Lanczos-upscaled in `plate4k_v1`.

## Rules that still apply
- Never move cuts or the song audio. Audio must stay byte-identical to `MEDITATE_cut_0-158.00.wav`, with sync lag 0.
- No red or blood on him. Photoreal only.
- Grain is one global pass, last, and none on his close-ups.
- Don't overwrite `plate4k_v1`, Meditate ending v4 or any locked file. Write to a new versioned folder (not out/, dist/ or build/) and back up to the T7 and AVT. Never delete anything on the T7.
- $0. No paid GPU without Fendi's own approval.
- Mouth sync and identity checks on him must still pass. He should be bit-identical to `plate4k_v1` inside his matte.
