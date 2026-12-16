# PR #680 — architecture dispositions · 16 Dec 2026 CT

Responds to architecture review [#682](https://github.com/fendifrost-dot/ai-video-tool/pull/682) / `docs/reviews/PR680_ARCHITECTURE_2026-12-16.md` on branch `cursor/pr680-class-c-fixes-2384`.

| ID | Disposition |
|---|---|
| **A1** | **CLOSED** — `classify` returns `contentType`; `BrandDeliveries` passes it to `storage.upload`; `avt_file_archived_media_v1` refuses a mismatched `metadata.mimetype`. Vitest pins the map. |
| **A2** | **CLOSED for this pass** — keep Postgres (live KHS row). Migration sets `STORAGE EXTERNAL` + `size_bytes <= 209715200`. Ingest path + live row documented in `PR680_LIVE_SQL_DIFF_2026-12-16.md` and `RISK_REGISTER.md`. |
| **A3** | **CLOSED (pending architecture re-ack)** — anon traps fixed (`42501` only + `P0099` sentinel); live policies/grants/reloptions/function markers compared in `PR680_LIVE_SQL_DIFF_2026-12-16.md`; fixture ran exit 0 on disposable local Postgres `brand_rls_fixture`. KHS `pg_column_compression(archive_bytes)` is null. |
| **A4** | **CLOSED** — `restore` skip-and-reports; run-status `media_to_file` filtered to supported role+ext. |
| **A6** | **CLOSED** — filing origin is always `edit` with `requires_review` (no longer `generated` for sources). |
| A5, A7–A15 | Noted; A7 partially addressed (`hash_verified_by=client`). Not treated as merge blockers by the architecture verdict. |

Security review still pending at the time of this note.
