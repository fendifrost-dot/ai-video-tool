# PR #680 — security dispositions · 16 Dec 2026 CT

Responds to security review [#685](https://github.com/fendifrost-dot/ai-video-tool/pull/685) on branch `cursor/pr680-class-c-fixes-2384`.

| ID | Disposition |
|---|---|
| **S1** | **CLOSED** — fixture covers archive bytes, filing, direct `archive_bytes` select, cross-account, anon (non-vacuous). Ran exit 0 on disposable Postgres. Live parity in `PR680_LIVE_SQL_DIFF_2026-12-16.md`. |
| **S2** | **CLOSED** — `avt_brand_plan_v1` caps: ≤500 shots, ≤50 deliverables, ≤256 KiB spec. Register caps brief ≤512 KiB and name length ≤512. Migration `20261216130000_brand_delivery_plan_caps.sql`. |
| **S3** | **CLOSED** — `BRAND-1` entry with ID, severity, status, owner, mitigations, residual (S4–S11 themes), DoD checklist. |
| S4–S12 | Residuals recorded under BRAND-1. S9/S10 already fixed by architecture A1/A2. S6: brand tables added to `READ_ONLY_TABLES`. |

Architecture A1–A3 dispositions are separate (`PR680_ARCHITECTURE_DISPOSITIONS_2026-12-16.md`).
