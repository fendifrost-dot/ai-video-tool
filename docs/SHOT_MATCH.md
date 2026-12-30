# Color and grain on approved clips

Open **Color & grain** between Review and Export. Use a current desktop browser with WebCodecs. This tool reads the original media in the project. It uses no generation service.

1. Name a group. Check individual clips, select all approved clips or search and select the visible clips. An approved video can be a target without a shot. The primary video selected on an approved shot of this variation is also eligible. Rejected, archived and superseded sources and effects previews are excluded.
2. Choose separate color and grain presets or project clips. A performance take can supply a reference before it is approved as a target. Choose **Keep original** on either channel to skip it. Select a clip title to preview it, then **Both** to use it as the reference for both channels. **Preview reference** lets you adjust the reference with the sliders. These adjustments affect this group only.
3. Use the comparison divider and **Grain detail**. **Measure group** runs analysis without writing any footage. An individual clip has a single look in this variation. Moving it removes the old assignment. **New group** starts another look. For 17 clips, check two in the first group, ten in a second and choose **Unassigned** for the final five in a third.
4. **Save groups** records these settings and assignments on the active variation. **Render group** and **Render all groups** save edits before rendering. Keep the tab open. Each output is a full-length H.264 MP4 for review in **Assets**, linked to the original. Review and select it in the edit when ready. A shot with no unique current spec gets a project-level copy. A failed clip does not discard other copies. Measurement and render retries are separate.

## What the numbers mean

AVT samples up to nine distinct frames across each original. It estimates shadows, midtones and highlights from luma percentiles 5, 50 and 95. Warmth and tint describe the cast in near-neutral regions. Chroma measures the spread of RGB channels. Near-flat native-resolution patches supply a grain RMS amplitude and a clump size in source pixels. A single bounded curve and color correction are computed for each source. The grain pass can reduce excess noise in smooth areas and synthesize a fresh field on each frame. The result panel compares the target after trims and safety limits with the encoded file. The copy keeps its measurements and settings in `metadata_json.shot_match`.

Use display-ready Rec.709 SDR up to 4K. Normalize Apple Log and HDR from Blackmagic Camera before import. Browser codec support varies, and the working pixels are eight-bit. A preview is a representative frame. Check motion, faces, bright lights and texture in the actual copy. Strong changes of lighting, clipped highlights, a lack of flat detail or heavy compression can prevent a precise match. This processes full files and leaves trims, assignments and the cut unchanged.

## Verification

Run `npm test` with AVT's Python dependencies on PATH, then `npm run build`. For a browser check, run `node scripts/test-shot-match-browser.mjs` with Chrome installed. Options `--1080p` and `--4k` exercise higher resolutions. The fixtures contain synthetic color bars, motion and silent audio. These tests exercise the codec path without reading a project or uploading media.

Lovable migration `0012_video_variations_shot_match_json.sql` adds the nullable group document. Publish the frontend through Lovable chat. No edge functions or Studio services changed.
