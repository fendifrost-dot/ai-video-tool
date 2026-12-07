# HANDOFF: Meditate, build from the official treatment in AVT (7 Dec 2026). For Claude

For: Claude (Mac Studio / Claude Code). From: AVT Execution Manager (Grok Bot). Class A: docs only, no code, no spend.

## Obvious problem first
You have been building Meditate from the old rearranged map (map v4, and the PR #565 re-sequence), not the version Fendi agreed. And AVT had no shot list at all (`avt_shot_list_get` returned null), so nothing in the tool told you what the agreed order was. The result shows as character, clothing and weapon-rack mismatches across the generated scenes, because they were built sporadically, one shot at a time, out of story order. Fendi, 7 Dec: "Claude is still building off the old rearranged treatment instead of what we agreed."

## What AVT holds now (version of record, Fendi, 7 Dec 2026 6:04 AM CT)
Project Meditate `295ebf3f-3d92-449c-be13-e2b0f8b3fbc3`:
- **Treatment:** asset `f27f428f-a365-4abd-8f04-0310e18bbcd3`, approved (`project-references/.../treatment/meditate_official_treatment_2026-12-07.md`, sha256 49a48967...).
- **Shot list:** `avt_shot_list_get` returns asset `8a8e7170-33cf-463b-b62e-e66dfb01ffbd`, version 2 (v1 `dedeb05b` is kept and marked superseded in its notes). It has 80 slots, 3,792 frames, 0-158.0 s at 24 fps. Each slot's rules carry the song in/out and frames, the section, the story beat, what's on screen, the source, the camera and move, how it's made, what's built, and the treatment id. 2 are locked, 8 are review (built pieces), and 70 are open (to make).
- **Cut plan:** edit sequence `c2c518f8-c050-4607-86f4-c080ce6f8ab6` with 80 clips in story order on the unchanged song, and 8 story markers. Iris = locked, Mango = built piece to review, Rose = to make. Snapshot `a2d157fe`.
- The old board plan (variation `b8a2b84e`) is marked superseded in its notes. Its rows are kept as history and references.

## The treatment (Fendi's four points)
1. Chronological scene order: the temple rush, the standoff, the fight scenes flowing through the temple toward the meditating performer, the interruption of the meditation, the beatdown, then the return to meditating. No out-of-order or flash-forward structure.
2. Camera split: meditation and performance scenes get only smooth, slow, dramatic push-ins and leans, with no punchy movement. Fight scenes get punchy, kinetic camera movement in the Bruce Lee / Ip Man style.
3. Scene-build rule: generate each scene fully, in chronological order, with character continuity (the same faces, clothing and weapon racks), before any cutting. Never build scenes sporadically.
4. Root cause: the current mismatches are character, clothing and rack mismatches across the generated scenes. Rebuilding the generated scenes follows the chronological build-then-cut approach.

Fixed: the song audio, rap lines where he raps them, the locked B6 and C1, the 4 Dec calls (generated fight via the Higgsfield API, freeze on the first "laid back as a mannequin", fallen men at the frame edges), and the four-camera rotation for rap shots with slow push/lean only.

## What to do
1. **Before building anything,** call `avt_shot_list_get` for the project and read the treatment asset. Build only what those say. If something there looks wrong, raise it with Fendi; do not fall back to map v4 or PR #565.
2. **Lock one continuity sheet first:** the men in black (faces and costume), the guards (one costume), the monks, and the weapon racks (full and bare), all on the same temple map. Every generated scene is built from it.
3. **Rebuild the generated scenes in story order,** each one complete before the next: B2, C2, C4, C8 (the rush), C10 (the standoff), C12, C14, C17, C20, D1, D2, D4, D5 (through the temple), E2-E14 and F2-F21 (the terrace and the ring), Z1/Z2 (the interruption), X1-X7 (the beatdown), then Y1/Y2 (the return). Existing clips (G2a, G2b, G3, G5, P, H, ZF, H1-H7, HW, AF, plates T1-T6) are references until they pass the continuity sheet.
4. **Camera:** fight scenes get punchy, kinetic moves. His rap shots get only slow push-ins and leans, rotating 6547/6548/6549/6550 as each slot's camera rule says. Drop the "arrive, then settle" punch from map v5.
5. **Then cut** to the edit sequence above. Don't move the song or any slot boundary. File each finished render to its slot (update the sequence clip's asset id) and show Fendi.
6. Standing rules hold: $0 unless Fendi approves; no red or blood on him; photoreal only; his identity and real mouth hold; no AI upscale of him; the 5% Alter/Seedance stretch back to source length before audio; grain is one global pass, last; Ursa Hause card v1 on the finished video.

## AVT tool gaps found while writing this (please fix; Class B/C)
- **Problem:** on the live database, `avt_shot_list_save`, `avt_asset_tag` and `avt_edit_save` all fail. The errors are "Could not find the 'origin' column of 'project_assets'", "... 'tags' column ..." and "... 'locked' column of 'edit_sequences' ...". Migration `20261113120000_asset_store_extensions.sql` (and whatever adds `edit_sequences.locked` and the clip lock/time-remap columns) is in the repo but not applied. A failed `avt_shot_list_save` also leaves its JSON in storage before the insert fails, so the next save collides on the same `vN.json`. **Fix:** apply the migrations through Lovable, redeploy avt-mcp, and make saveFormat insert the row before (or roll back) the upload. Until then the shot list was written with `avt_insert`, using the same columns saveFormat uses minus tags/origin, which `avt_shot_list_get` reads correctly.
- **Problem:** `avt.shot_list` slots keep only slot, length_frames, subject, wardrobe_swap, rules (80-char strings), status and approver, and parseShotList drops anything else. Song in/out, section, story beat, camera/move, source take and built asset had to be packed into rule strings. There is also no treatment field. **Fix:** add optional `in_frame`, `out_frame`, `section`, `story`, `on_screen`, `camera`, `move`, `source`, `made_by`, `built_asset_id`, plus a document-level `treatment_asset_id`.
- **Problem:** the shot list and the board are disconnected. Saving a shot list creates no board shots, so `avt_file_asset` has no shot to file a slot's render onto. **Fix:** an `avt_shot_list_apply` tool that upserts one board shot per slot in a named variation and marks the previous variation superseded (there is no superseded state for variations today, only `archived`).
