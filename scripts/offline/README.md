# Offline methods

Scripts that made results on Meditate, Partnership, P&L and Hyenas but only existed on the Mac Studio, the T7 or in
AVT storage. Collected 12 Dec 2026 ($0). Nothing here is wired into an AVT worker yet, and porting a script does not
make it a verified method: `docs/_shared/VERIFIED_METHODS.md` still decides what may be used.

## Layout

| Path | What |
|---|---|
| `originals/` | Verbatim copies, read only. They hold hardcoded paths and some write over finished files: do not run them as they are. |
| `INVENTORY.csv` | Every script found in the video work folders, its sha256 and where its copy is. |
| `HYENAS_ELEMENT_SCRIPTS_IN_AVT.txt` | 85 Hyenas element scripts that stay in AVT storage (`project-exports/.../grokbot_box_archive_2026-11-20/`). |
| `<group>/` | Parameterized ports. Each group's `README.md` says, script by script, what was compared and what was not. |
| `<group>/method_settings/` | LOCKED numbers, sha256 pinned in `LOCKS.json`. |
| `<group>/examples/` | Per-shot `free_settings`. Some file names are placeholders; the file's `note` says so. |
| `settings.py` | Loader. A shot cannot override a locked setting; an existing output is never overwritten. |

Run a port: `python scripts/offline/<group>/<script>.py --shot <shot.json> [--work <dir>]`.
After a reviewed change to a locked file: `python scripts/offline/settings.py`.

"Verified identical" means identical to a path-remapped copy of the original on a small sample (often 1 to 4 frames,
sometimes synthetic clips). It is not a full-shot re-render and not a re-approval.

## Not found (12 Dec 2026)

Probably on Grok Bot's machine; not on the Studio, the T7 or in the AVT folders searched.

- Partnership: the locked chunked compositor `render_verse_v9look_v1e_p.py` (lock `70cf2a794f78`; the copy in AVT storage
  is another revision, `22bcf19cd0b2`), `repro_lock_frames_v1.py`, `final_render.py`, `board_v1.py`, `grade_v1.py`,
  `transitions_v1.py`, the scripts for war cry v9c, spins T1/T2T3/T4 v1c, VHS v5b, pixel sort salad v1b, reverse montage
  v3b, frame echo, verse silhouette, and the c024/c028 wall patches.
- P&L: the head composite (`PL_Ledger_head_full_v4`, front-center) and the framing-fix head alignment.
- Hyenas: `lift_comp_clean.py`; `v4lib.py` and `shots_cfg.json`, so the full_v4 close-up cannot run yet.

## Methods with no script

Gemini and Grok generation in his browser on his plan; Beeble passes from the web app; Grok Bot's After Effects work
(no `.jsx` found).
