# Video record — stamp

Copy this file to `docs/videos/<slug>/CONTEXT.md`. A record links to handoffs and the ledger. It does not move them and it does not restate the shot.

```
# <video name>

Status: open | closed | archived
Updated: YYYY-MM-DD

One screen: where the work stands, in the latest handoff's own words. Quote Fendi with the date. Do not mark a result approved.

## Read these

- Latest handoff: `docs/handoffs/...`
- Ledger: `docs/LEDGER_....md` (one ledger per video; append a row, do not load the file whole)
- Order of steps: `docs/PERFORMANCE_SHOT_ORDER.md`
- Method: `docs/recipes/README.md`
- Handoff to write next: `docs/_templates/HANDOFF_TEMPLATE.md`

## Handoffs, in order

| Date | File | One line from its title |
|---|---|---|

## Open decisions

Fendi's words, with the date, or "none recorded in the latest handoff."

## Not a video assignment

If the files do not say which video this is, do not invent a slug. List the files under `docs/videos/unassigned/CONTEXT.md`.
```

YAML frontmatter on handoffs is not part of this stamp. `CLAUDE_LATEST.md` and `CURSOR_LATEST.md` are in `docs/_archive/handoffs/`. Do not treat them as current. Methods: `docs/_shared/VERIFIED_METHODS.md`.
