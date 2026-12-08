# Format Remake

A named mode. It takes the structure of a short reel and rewrites Fendi's idea into that structure as a shot list. It is its own screen, at `/projects/$id/format-remake`, labeled **Format Remake** on the project sidebar. The module is `src/lib/formatRemake/`. It is not a prompt buried in Treatment or the storyboard.

Class B. No new table, no edge function, no provider call. Publishing the frontend (Lovable **Publish**) is what puts the screen on `aivideotool.lovable.app`. Nothing here needs an edge redeploy.

## How to use it

1. Open a project and choose **Format Remake**.
2. Paste a link to the reference reel, or choose a file. A link is stored as text. A file's duration is read in the browser. Neither is uploaded and neither is fetched from this mode.
3. Write the idea in one line, or name the track. One of the two is enough.
4. Give the structure. Any of these works, and the first one that is present wins:
   - Paste four timings: `0-2 hook`, `2-6 build` (or `climbing number`), `6-8 turn`, `8-10 ending`.
   - Leave the timings blank and tick **Use the stored song analysis**. If that row's sections are already named intro / verse / chorus / outro (or hook / build / turn / ending), those windows are the four beats. Otherwise the stored beat map snaps the four boundaries. That row is written by the song card on the project overview (`src/components/projects/SongAnalysisCard.tsx`), which runs `src/lib/songAnalysis/analyzer.ts` in the browser. The offline twin is `scripts/asset-store/beat_grid.py`. Format Remake only reads the row. It does not decode audio again.
   - If there is a duration and no usable analysis, the reel is split into four equal parts. That split is labeled on the screen.
5. Read the format map. Each beat has a start, an end, and a line of his idea. The build carries a climbing number (`1–3` when no musical beats fall inside it).
6. Leave the Scenario toggles off. Every beat then stays on his own performance footage. Copy the `avt_shot_list_apply` payload when the shot list looks right.

The payload is an `avt.shot_list` document (`format_version` 1), the same shape `parseShotList` and `avt_shot_list_apply` already accept (PR #569). `make_active` is false, so the tool would not move the project's active variation. Running the tool still archives the previous variation. This screen does not call the tool, so opening it writes nothing.

## What it calls

| Step | Call | Cost |
|---|---|---|
| Pasted timings | None. The link is not fetched. | $0 |
| Stored sections or beat map | Read `song_analyses` for this project, the row the song card already wrote. | $0 |
| File duration | The browser media element reads metadata. The file is not uploaded. | $0 |
| Equal quarters | Arithmetic on the duration. | $0 |
| Shot list | Built in the browser. Copying it does not call `avt-mcp`. | $0 |
| Scenario image, clip, or sound | Not called. The toggles only change the estimate and the shot-list flags. | $0 until a later lane, and only after confirm |

Beat detection for a new track stays on the song card (Web Audio, documented in `docs/song_intelligence.md`). This mode does not add a detector and does not call a paid analysis API.

## Scenario CU, and the confirm

Starter is 1,500 CU a month (`scenario.com/pricing`). The numbers on the screen are estimates, not a dry run:

- Clip: the published 10-second, no-reference table. 480p 206, 720p 464, 1080p 1,138, scaled by the beat's length. The table is the one in `docs/alter/TEST_2026-11-26.md`. The linear scale is an estimate.
- Image: 5 CU, the published Flux example. One still when that beat's image toggle is on.
- Sound: Seed Audio, 0.625 CU per second, rounded up, minimum 1, maximum 75 (a 10-second beat is 7 CU). `help.scenario.com`, Seed Audio essentials.

Default is every toggle off, so the total is 0. A clip toggle marks that beat `no_fendi` with `NO_LIKENESS`: a cutaway, not a generated picture of him. Image and sound toggles keep his performance as the picture.

`commitScenarioSpend` is the only function that may invoke a caller. It invokes one only when the total is above 0 and the confirm's CU equals that total. The screen never passes a caller, so confirming still sends nothing. AVT has no Scenario generation lane on this mode. Adding one is a provider change (Class C) and is not in this work.

## Tests

`src/lib/formatRemake/formatRemake.test.ts` covers outline parsing, the four-beat validation, the shot-list conversion through `parseShotList` and `planShotListApply`, the own-footage default, the CU arithmetic, and the confirm gate. `src/pages/FormatRemakePage.test.tsx` renders the screen.

## Not in this change

- No migration. The shot list uses the document #569 already stores.
- No production SQL, no edge redeploy, no Scenario, Fal, or Grok call.
- The live site shows the screen only after a Lovable Publish. Until then the route exists on `main` and not on the published app.
- Whether the screen should grow a button that runs `avt_shot_list_apply` itself. That tool archives the previous variation, so it stays a copied payload until he asks for the button.
- A Scenario dry run, which would replace these estimates with the price the account would actually pay. That needs a generation lane and his confirm on the spend, not just this estimate.
