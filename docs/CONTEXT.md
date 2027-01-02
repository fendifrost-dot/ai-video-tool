# Docs map

Where to go is [`AGENTS.md`](../AGENTS.md). The files that must load every session are [`docs/_shared/HARD_RULES.md`](_shared/HARD_RULES.md) and [`docs/_shared/VERIFIED_METHODS.md`](_shared/VERIFIED_METHODS.md), pulled in by `CLAUDE.md`. This page is the map of `docs/`. It is not a second copy of the rules.

## One home for each fact

| Fact | Only copy |
|---|---|
| Forbidden list, repo, branch, AVT project ref, Lovable project id, Control Center | [`.deployment/manifest.yml`](../.deployment/manifest.yml) |
| What may ship, his likeness, wardrobe, the shot order pointer, show every output | [`docs/_shared/HARD_RULES.md`](_shared/HARD_RULES.md) |
| Which tool is verified for a shot type | [`docs/_shared/VERIFIED_METHODS.md`](_shared/VERIFIED_METHODS.md). It overrides older handoffs. |
| One of his standing rules on one page (lip sync, ...) | [`docs/rules/README.md`](rules/README.md). Also stored in AVT: the project's Approved methods page. |
| Where a Blender render runs | [`docs/rules/CLOUD_BLENDER.md`](rules/CLOUD_BLENDER.md). Mac install: [`docs/cloud-render/MAC_INSTALL.md`](cloud-render/MAC_INSTALL.md). |
| Checkout paths and iCloud / T7 | [`docs/_shared/DISK_RULES.md`](_shared/DISK_RULES.md) |
| Stack, commands, build constraints | [`docs/_shared/ENGINEERING.md`](_shared/ENGINEERING.md) |
| Grok billing and surfaces | [`docs/_shared/GROK_LANES.md`](_shared/GROK_LANES.md) |
| Other Lovable app ids (FanFuel, Modest Chic, Continuum, LAAAN) | the table in `HARD_RULES.md` (they are not in the manifest) |
| A video's current handoff list | [`docs/videos/`](videos/_index.md) |
| The derived spec for a cut, and the generation gate | [`docs/SHOT_SPEC.md`](SHOT_SPEC.md) |
| One ledger per video | the ledger linked from that video's record. Append a row. Do not load a ledger whole. |

## Shelves

| Shelf | What it is | Load it when |
|---|---|---|
| [`PROBLEM_INDEX.md`](PROBLEM_INDEX.md) | Symptom → the tool that already fixed it. The SessionStart hook prints it. | Before solving anything visible. |
| [`PERFORMANCE_SHOT_ORDER.md`](PERFORMANCE_SHOT_ORDER.md) | The order of steps for a shot with him in a generated place. | Before the first paid call on that shot. |
| [`_shared/VERIFIED_METHODS.md`](_shared/VERIFIED_METHODS.md) | Verified tool per shot type. Overrides older handoffs. | Before choosing a tool. `CLAUDE.md` loads it. The hook does not print it. |
| [`recipes/`](recipes/README.md) | The run page for one method. | The registry names the page. |
| [`SHOT_RULES.md`](SHOT_RULES.md) | What is acceptable in a shot with him. | Before posting. |
| [`videos/`](videos/_index.md) | One record per video. Links only. Handoffs stay in `docs/handoffs/`. | Catching up on a video. |
| [`handoffs/`](handoffs/) | Dated handoffs. Flat on purpose. New ones use [`_templates/HANDOFF_TEMPLATE.md`](_templates/HANDOFF_TEMPLATE.md). | The video record names the file. |
| Engineering specs at `docs/*.md` | Specs the code comments still cite (`VIDEO_SWAP_ARCHITECTURE.md`, the Architecture C locks, the lane docs, and the rest listed in the audit). | When changing that code. Not the production route where `HARD_RULES.md` has superseded it. |
| [`alter/`](alter/), [`capability/`](capability/GAPS.md), [`camera-moves/`](camera-moves/), [`style/`](style/), [`qa/`](qa/), [`design/`](design/) | Method detail. | The recipe or the skill names the page. |
| `research/`, `review/`, `reviews/`, `reconstruct/`, `temporal/`, `sleeve-panel/`, `treatments/`, `sync/`, `benchmark/`, `regression/`, `evidence/`, `security/`, `eval/` | Evidence, fixtures, and reviews. Many are read or written by tests and scripts. | Do not load a folder. Open the file a test, a ledger row, or a handoff names. |
| [`_archive/`](_archive/README.md) | Dead handoffs and specs. Not deleted. | Only when a live page links one. |
| [`plans/`](plans/), [`ux/`](ux/) | Plans and product specs. Some ux pages are cited from code. | The citing file names the page. |

`RISK_REGISTER.md` at the repo root is large. Do not load it whole. Security posture for a change is [`SECURITY.md`](../SECURITY.md) plus the rows the task names.

Ledgers at `docs/LEDGER_*.md` are append-only. Read the last rows, not the file.

## Deliberate breaks

1. **`CLAUDE.md` still loads the rules and the registry.** It is a pointer (`@docs/_shared/HARD_RULES.md`, `@docs/_shared/VERIFIED_METHODS.md`, and `@AGENTS.md`) because agents skipped notes one level down and it cost money (Fendi, 30 Nov 2026). Those files are not optional reading.
2. **The SessionStart hook prints `PROBLEM_INDEX.md`.** Same reason. The file stays short enough for the hook (`scripts/edit/tests/test_problem_index.py`, under 9,500 characters of hook output). The registry is not printed there. The index's first lines point at it.
3. **Scripts stay in `scripts/`.** There is no `_tools/` tree. No `links.py` shipped with the repo; the phase-1 link check was a one-off over markdown links.
4. **Engineering specs stay at `docs/` top level.** Code comments cite those paths. Moving them would be a code change. This phase did not move them.
5. **Handoffs stay flat in `docs/handoffs/`.** Records link to them. A test fixture and other readers use paths under `docs/handoffs/`. Nesting the files would break those paths.
6. **Evidence shelves stay where tests and scripts read and write them.** The audit's runtime list (ledgers opened by name, `docs/research/`, `docs/treatments/`, `docs/temporal/`, and the rest) was not moved.
7. **`docs/videos/_index.md` is written by hand** from each record's `Status:` line. A generator script was not added.

## Known dangling paths this phase did not edit

These targets are not in the tree, and the place that names them is code, a migration, or a historical sentence whose replacement is not a file we have:

- `docs/prompt-anatomy.md` in `supabase/functions/_shared/cameraMoves/NOTICE.md` (says "in that repository").
- `docs/capability/scans/2026-11-16.md` and `2026-11-16_higgsfield.json` in `scripts/capability_scan/scan_report.py` (example output paths).
- `docs/security/RISK-001/IMPACT_REPORT.md`, `VERIFICATION_PLAN.md`, and `evidence/RLS_FORENSIC_P0_2026-08-05.md` named from migrations and a security note. Migrations were not edited.
- `docs/handoffs/INTEGRATION_SUBSCRIPTION_2026-10-03.md`, named from the 4 Oct testing handoff. No file by that name exists.
- `src/lib/temporal/CONTRACT.md` links `../../docs/temporal/LIVE_PREP.md` and `VIDEO_QA.md`. The pages exist at `docs/temporal/`; the relative prefix from `src/` is short. That file is under `src/` and was not edited.
- Historical names that were never in this repo (`cursor_handoff_avt_product_catalog_migration.md`, `claude_code_handoff_avt_deploy_investigation.md`, `claude_code_handoff_avt_brand_fidelity_v2_test.md`, `claude_code_handoff_avt_logo_composite_fix.md`) survive inside archived handoffs.

## Off-repo

Clips, cuts, and his footage are not in this repo. A record can name an asset id or a T7 path. It cannot hold the picture. T7 rules: [`DISK_RULES.md`](_shared/DISK_RULES.md).
