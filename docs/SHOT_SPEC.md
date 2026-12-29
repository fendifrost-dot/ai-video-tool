# Shot specs

A shot spec is derived from what AVT already holds for that cut. It is not a separate hand-kept document. The Verse 1 sheet is seed and validation data only.

## Read it before any generation

1. `avt_shot_spec_get` with `project_id` and `cut_number` or `shot_id`.
2. The read rebuilds the spec if a source changed.
3. Keep `id` and `spec_hash` from the answer.
4. Pass `shot_spec_id` and `shot_spec_hash` on the generation, edit, extend, i2v, fire_sim or provider call.
5. After the render, `avt_shot_spec_check` with every checklist item.
6. A take cannot be marked approved without a passing check.

A missing spec, a missing hash, or a stale hash is refused. The error names `avt_shot_spec_get`. Regenerations and retries are included. Dry runs are included.

## Tools

| Tool | What it does |
|---|---|
| `avt_shot_spec_get` | Current derived spec for one cut or shot. Returns id, revision, hash, conflicts and field sources. |
| `avt_shot_spec_list` | Specs for a project or section. |
| `avt_shot_spec_correct` | Log an owner correction with who, when and why. Later timestamps win. Marks the spec stale. |
| `avt_shot_spec_check` | Pass or fail per checklist item for one clip. |

## What the spec is built from

Shot list rows, continuity entities, built sets, shot guides, treatment, project rules, notes, skills, and the correction log. Each field keeps its source. When two sources disagree, both stay on `conflicts`. An owner correction with a timestamp wins over an older entry. Anything no source states is `UNSPECIFIED`.

## CMEW Verse 1

Project `8e30f156-1a5e-40a1-9600-43f0ba07e3a2`, shot list v22. Owner corrections of 29 Dec 2026 include: all five kids white; KID1 throws the one Molotov from the street; the other kids keep filming; room plates move; the interviewer pours and exits; the host enters after ignition; the cemetery is seen only through the window behind Fendi; fire is Kling, then Seedance, never Gemini.

The migration `20261229220000_shot_specs.sql` is applied in Lovable's SQL editor after merge. Then redeploy `avt-mcp` and the generation functions named in the PR.
