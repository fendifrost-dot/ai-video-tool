# Cinetic Studio v3.0.0 — evaluation for AVT (21 Dec 2026)

Request: Fendi via Enki on the Muse board, note `33b11374`, 19 Dec 2026.
Repo under test: [Leonxlnx/cinetic](https://github.com/Leonxlnx/cinetic) tag `v3.0.0`, commit `ba59853731b5c1a8053fcdc979120f62921ce040`.
License: MIT.

This page is the evaluation. It does not mark a method approved.

## Verdict

**FORK / INTEGRATE Studio. SKIP the Remotion kit.**

Vendor `skills/cinetic-studio` intact, wrap it as a $0 AVT finishing module (`scripts/cinetic/`, job kind `cinetic`), keep the garment-swap core untouched.

Effort already spent in this change: vendor + wrappers + native job + tests + docs. Remaining to go live: Lovable SQL for `20261221150000_cinetic_job_kind.sql`, Lovable edge redeploy of `avt-mcp` and `edit-render-worker-api`, worker restart with `cinetic` in `AVT_WORKER_KINDS` and the Studio Python deps. No frontend Publish is required for the job door.

## Enki facts, checked

| Claim | Result | Label |
|---|---|---|
| Skill for coding agents | `skills/cinetic-studio/SKILL.md` | VERIFIED |
| Python 3.10+ and FFmpeg | Studio scripts; this VM used Python 3.12.3 and FFmpeg 6.1.1 | VERIFIED |
| ~7,000 lines | Studio skill folder is 9,518 lines of `.py`/`.md`/`.json` (scripts alone 7,002) | VERIFIED |
| 8 compositing tools, fx preview, pace/tempo reviewer, kinetic lettering, sound comparison, export review | `fx.py` cases coarse/front/split/bands/transfer/rack/stamp/spill; `fx_preview.py`; `tempo.py`; `kinetic.py` + `lettering.py`; `listen.py`; `review.py` | VERIFIED |
| Not photoreal AI generation | Local raster + FFmpeg. No provider call | VERIFIED |
| Does not replace Seedance / Flux / ControlNet / garment-swap | Different job. This change does not edit swap code | VERIFIED |
| GitHub language TypeScript | The repo language is TypeScript because of the Cinetic 2 Remotion kit. Studio itself is Python | VERIFIED |

## Security (read before run)

Studio scripts were read before any render.

- No credentials, API keys, or telemetry endpoints in the Studio Python.
- `subprocess` is FFmpeg / ffprobe. `listen.py` sets `-protocol_whitelist file,pipe`.
- `sound.py` indexes local files and catalog URLs. It does not download.
- HTML review pages play local files. They do not phone home.
- `evals/studio.py` uses `compile(..., "exec")` as a syntax check, not to run untrusted film code.
- Remotion kit (not vendored): first render downloads Chromium; `sfx.mjs` / music shortlist fetch third-party files. That is why the kit stays out.
- Catalog recordings are not in the skill package. Each source page has its own terms. Several are CC BY and need credit. AVT does not download them.

Hardening in the AVT wrappers: refuse `http(s)` inputs, refuse a font path, allowlist Inter / DejaVu Sans / Liberation Sans, no catalog download, no Remotion.

## Sample-first

Original test copy. No PII. No Fendi footage in the sample film. Music is an original bed generated on this VM, not a catalog track.

| Item | Measurement | Label |
|---|---|---|
| Sample film | 20.000 s, 1080×1920, 30 fps, 600 frames, H.264 + AAC 48 kHz stereo, BT.709 | VERIFIED (`ffprobe`, `review.py --web`) |
| Render time | picture 40.08 s, finish 2.57 s, total 42.65 s on this VM | VERIFIED |
| Loudness | −14.5 LUFS integrated, true peak −1.7 dBTP | VERIFIED (`review.py`) |
| Fine edit | Changed `HOLD THE LINE` to `HOLD THE FRAME` in code; 3 s proof rendered in 6.67 s | VERIFIED |
| Pace on the sample | median changed area 0.3%; quiet 0.0–9.6 s and 10.4–18.9 s; strongest 9.4–10.8 s (the matte handoff) | VERIFIED (`tempo.py`) |
| Pace on AVT export `public/reconstruct/playable-76fe7438.mp4` | 3.00 s, 720×1280, 24 fps. Frame delta max 5; tempo median changed area 0.0%. The reconstruct clip is effectively a hold | VERIFIED |
| Pace on AVT source take `docs/handoffs/round_2026-10-02/S12b_side_tight_src.mp4` | 3.96 s. median changed area 27.7%; no quiet run | VERIFIED |
| Eight fx | `fx_preview.py --sheet --movie --width 544` wrote the contact sheet and movie | VERIFIED |

Quality, observed on stills: Inter Regular titles are readable, centered, and arrive word by word. The sample ground is sparse, so `tempo.py` correctly flags long holds. That is a brief problem, not a renderer failure. The advancing-matte handoff is visible. Export review reported no cadence errors, no local flashes, Rec.709 tags present.

Fine edits are code-only. There is no Cinetic timeline UI.

## Fit

| Need | Fit | Notes |
|---|---|---|
| Title / lyric layer | Yes | Kinetic lettering with measured type. AVT had no deterministic lyric-layer renderer |
| Finishing companion to the grade | Partial | Type and pace sit after the grade. Cinetic is not a grade. `lens_look` / `grade_to_bank` stay the grade path |
| Eight fx | Yes, as a library | AVT already has `scripts/vfx/library.py`. Cinetic fx are a second, motion-graphics set |
| Tempo QA gate before export | Yes, as a report | Does not recut. Quiet is a note, same spirit as QC framing drift |
| Promo films from a brief | Yes, for type-led films | Not a substitute for a performance cut |

## Guardrails kept

- $0. No paid API.
- MIT notice in `vendor/CINETIC_NOTICE.md`.
- Remotion not vendored.
- Sound catalog not downloaded.
- Garment-swap files not edited.
- No PII in the sample.

## Live gap

CODED on this branch. Not LIVE. The job kind needs the Lovable SQL, then edge redeploy of `avt-mcp` and `edit-render-worker-api`. A worker without Skia will not claim `cinetic`.
