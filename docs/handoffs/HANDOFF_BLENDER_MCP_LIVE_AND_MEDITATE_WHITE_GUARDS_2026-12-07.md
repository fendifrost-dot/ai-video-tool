# HANDOFF: Blender MCP is live on the Mac Studio, and Meditate guards are now white (7 Dec 2026). For Claude

For: Claude (Mac Studio / Claude Code). From: AVT Execution Manager (Grok Bot). Class A: docs only, no code, no spend.

## The point first
Two updates from today, 7 Dec 2026:
1. **The Blender connector works.** Rust Blender MCP v0.5.0 is installed on the Mac Studio and passed its test today at about 3:14 PM CT. AVT can now drive Blender from Claude Code on the Studio for free, headless, and it rendered in about 2 seconds.
2. **Meditate guards are now white.** Fendi's rule: the guards wear white and the attackers wear black. Two grey-guard Higgsfield clips that Fendi loved were recolored to cream-white at $0, and today's v2 fixes a dust-mask leak. Fendi has **not** given final sign-off on them yet, so they are tagged review and are not primary.

## 1. Blender MCP is live on the Mac Studio
- **What:** Rust Blender MCP **v0.5.0**, registered in Claude Code as MCP server **`blender`**. Mac user `workhard`. Blender 5.3 does not need to be open; the session tool launches it headless with `session action=launch headless=true`.
- **How to run Claude Code on the Studio:** use `claude -p` on the Max plan, with no API key variables set (`ANTHROPIC_API_KEY` and similar must be unset).
- **Test result: PASSED**, all 7 steps on the first try, $0:
  1. `session` action=launch headless=true
  2. `object` action=delete objects=["Cube"] (delete the default cube, or it renders black over new objects)
  3. `object` action=create kind=cube name=TestCube
  4. `material` action=set name=Gold base_color=[1.0,0.72,0.2] metallic=1 roughness=0.25 objects=["TestCube"]
  5. `stage` targets=["TestCube"] camera="iso" lighting="studio" ground="plane" engine="CYCLES" samples=32 resolution=[640,360]
  6. `render` action=run output="/Users/workhard/blender-mcp-test/avt_test.png" file_format="png" (about 1.9 s)
  7. `file` action=save_as path="/Users/workhard/blender-mcp-test/avt_test.blend"

  avt_test.png shows a gold cube on a lit grey floor.
- **Cleanup:** a leftover headless Blender process (pid 23536) may still be running on the Studio. Check with `ps -p 23536` and stop it if it's idle. Close Blender sessions you launch when you're done.

### Proposed AVT uses for Blender
- **3D cutaways, props and temple set pieces:** render with transparent film or a shadow-catcher ground, plus Z / mist / cryptomatte passes, so they composite cleanly over Fendi's footage.
- **Camera-matched backgrounds:** match the lens and camera position of the real shot, and light with an HDRI, so the 3D set sits at the same angle and light as his footage.
- **3D title and logo elements:** for example a metal Ursa Hause wordmark, as a still or a short animation.
- **Keyframed camera moves:** build moves in Blender and export GLB/FBX for reuse.
- **Local batch rendering:** render 3D plates on the Studio instead of spending cloud credits.
- **Meditate source of truth:** Blender work for Meditate keeps using the AVT project `295ebf3f-3d92-449c-be13-e2b0f8b3fbc3` as the working source of truth. File each Blender render to its shot in AVT (board shot assignment / shot list slot), not only on the Mac or the box.

## 2. Meditate: the guards are now white
Meditate project `295ebf3f-3d92-449c-be13-e2b0f8b3fbc3`.
- **Rule (Fendi, 7 Dec 8:07 AM CT):** "The guards are in white the attackers in black." Guard reference `6a077c44`, attacker reference `ea648ed2`. Guard count doesn't matter; guards are spread throughout the palace.
- **Quality benchmark:** Fendi, 8:08 AM CT: the grey guards had the quality he wanted, but the outfits were off. The grey/white clips below are the quality benchmark for the guard shots. Match their realism and motion, with white outfits.
- **What was done:** two Higgsfield clips with grey guards that Fendi loved were recolored to cream-white with a masked recolor (Mask R-CNN + SAM 2.1 tracking, Lab recolor), $0, no regeneration. Motion, timing, framing and his face are untouched.
- **Dust-mask fix (v2, today):** Fendi flagged a masking issue that turned out to be the dust. On the terrace shot, the dust-covered fallen man in black by the railing on the left had been caught in the guard mask and painted cream, and the hazy background guards had stayed grey. On the hall shot, dust over the fallen guard's hand turned cream for about half a second. Both are fixed in v2.

### Use these v2 assets (new, not primary, tagged review)
| Shot | v2 asset | Made from | Board shot |
|---|---|---|---|
| Terrace behind the cushion | `a47a83cf-bc4e-42e7-8c60-557919145993` | parent `134e82e8` | `08f7f3f4` |
| Hall crane | `3ca8153c-5c6e-42dd-9f1b-6847bb649f14` | parent `ceb2051f` | `eb52edd7` |

- **T7 copies:** `/Volumes/T7/MEDITATE AVT /_avt_work/` (note the trailing space in `MEDITATE AVT `).

## What to do
1. **Use v2 in place of v1 or v1b** for the terrace-behind-the-cushion and hall crane guard shots. Do not regenerate these clips.
2. **Do not set the v2 clips as primary** until Fendi signs off. They stay tagged review. If he asks for a brighter white, that's a tint change on the same mask, not a new generation.
3. **Guards white, attackers black** in every guard/attacker scene you build, using guard ref `6a077c44` and attacker ref `ea648ed2`. Check dust and debris: it must not be recolored with the clothing.
4. **Blender:** you can use the `blender` MCP on the Studio for 3D pieces. Remember to delete the default Cube, run via `claude -p` on the Max plan with no API key variables, and close headless sessions after.
5. **Keep AVT current:** file every Blender or recolor render to its shot in AVT project `295ebf3f`.
6. Standing rules hold: $0 unless Fendi approves; no red or blood on him; photoreal only; his identity and real mouth hold; no AI upscale of him; don't move the cuts or the song audio; grain is one global pass, last; Ursa Hause card v1 at the end.
