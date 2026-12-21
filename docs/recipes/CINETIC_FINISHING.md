# Cinetic finishing: kinetic titles and a pace review

$0. Local Python and FFmpeg. No paid API. Not photoreal generation. Does not replace Seedance, Flux, ControlNet, or the garment-swap core.

Vendored skill: [`../../vendor/cinetic-studio/`](../../vendor/cinetic-studio/) (Cinetic Studio v3.0.0, MIT). Notice: [`../../vendor/CINETIC_NOTICE.md`](../../vendor/CINETIC_NOTICE.md).

## What it is for

- A title or lyric layer on a vertical or landscape film.
- A finishing companion after the grade: type and a tempo review, not a new grade.
- The eight Cinetic compositing effects, as a library the film script can call.
- A pace / tempo QA gate before export. The report names quiet seconds. It does not recut.
- A short promo or launch film from a brief, when the picture is type and motion graphics.

## What it is not

- Not a clothing swap, face put-back, or Seedance send.
- Not Remotion. The Cinetic 2 kit is not in this repo.
- Not a license to use the Studio sound catalog. Those recordings keep their own terms. A published AVT cut uses the project's song, or the original bed this module generates.

## Run

Install the local deps once: `python3 -m pip install -r scripts/cinetic/requirements.txt`.

```bash
python3 scripts/cinetic/run.py titles --brief scripts/cinetic/examples/sample_brief.json --out /tmp/lyric.mp4
python3 scripts/cinetic/run.py pace --src /tmp/lyric.mp4 --out /tmp/pace.json
```

A fine edit is a change in the brief, then another render. There is no timeline UI in this module.

Through AVT, after the SQL in `supabase/migrations/20261221150000_cinetic_job_kind.sql` is applied in Lovable and the worker lists `cinetic`:

```json
{ "job_kind": "cinetic", "project_id": "<project>", "settings": { "mode": "titles", "seconds": 20, "width": 1080, "height": 1920, "fps": 30, "bpm": 100, "lines": [{ "t": 0, "text": "HOLD THE LINE", "title": true }] }, "dry_run": true }
```

```json
{ "job_kind": "cinetic", "project_id": "<project>", "input_asset_ids": ["<clip>"], "settings": { "mode": "pace" }, "dry_run": true }
```

`dry_run` defaults to true. A path in settings is refused. The worker is handed asset ids only.

## Checks

`python3 scripts/cinetic/test_cinetic.py`

The evaluation write-up is [`../research/results/2026-12-21-cinetic-studio/CINETIC_STUDIO_EVAL.md`](../research/results/2026-12-21-cinetic-studio/CINETIC_STUDIO_EVAL.md).
