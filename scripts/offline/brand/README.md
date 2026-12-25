# Offline methods: brand

Brand assets.

Run: `python <script>.py --shot <shot.json> [--work <root>]` (Blender scripts: `blender -b --factory-startup -P <script>.py -- --shot ...`).
Locked numbers are in `method_settings/`, per-shot values in the shot file; `examples/` shows one each. Some example file names are placeholders (the note in the file says so).
Small kernel sizes and measurement constants that no shot changed stay in the code. Outputs are never overwritten.
Python needs opencv and numpy (the Studio `~/.avt-venv`).

| Script | Original (sha256, 12) | What it does | Check against the original | Superseded / notes |
|---|---|---|---|---|
| `render_ursa_card.py` | `brand_studio/ursa_hause/animated_v1/render_ursa_card.py` `e033ecb5268c` | Ursa Hause animated logo card v1 (six mp4, posters, strips, audio) | VERIFIED IDENTICAL: preview 24 files identical; check printout identical; full run of port and original: 6 mp4 decoded frames, wav and levels identical. Against the delivered v1 files on the Studio: 0 of 6 mp4 decode identical, wav identical: True | none |

Checks were run on 12 Dec 2026 at $0: a path-remapped copy of each original and the port on the same inputs (or, for the build 3 stages, the port against the files the Studio run left).
