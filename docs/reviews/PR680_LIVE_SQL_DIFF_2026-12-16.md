# PR #680 — live SQL vs migration diff · 16 Dec 2026 CT

Required by architecture finding **A3**. Read via Lovable `query_database` on project `bd21b544-c7b8-4780-bdde-391ac9d4bfa8`. No paid call.

## Objects present live

| Object | Live |
|---|---|
| `public.avt_production_archives` | yes |
| `public.avt_brand_runs` | yes |
| `public.avt_brand_file_status` | yes |
| `public.avt_brand_run_status` | yes |
| `avt_brand_plan_v1` | yes (callable in DB; not yet in live `avt-mcp` allowlist) |
| `avt_save_brand_run_v1` | yes |
| `avt_read_production_archive` | yes |
| `avt_file_archived_media_v1` | yes |
| `avt_register_brand_run` | yes |

## Archive storage (A2)

| Check | Live before fix migration | Required |
|---|---|---|
| `archive_bytes` attstorage | was **extended**; **now external** (applied 16 Dec CT) | **external** |
| size cap | was `size_bytes > 0` only; **now ≤ 209715200** | `size_bytes <= 209715200` |
| Live rows | **1** | documented |

Live row (verified 16 Dec 2026):

| Field | Value |
|---|---|
| id | `a0e3ce76-3601-4845-a291-fc9c7a3238fa` |
| project_id | `e176e110-86cd-4dc7-ac7b-77eac648e6d2` (KHS Sports Academy Dubai) |
| filename | `KHS-Production-Archive.zip` |
| size_bytes | 19,762,379 (~18.8 MiB) |
| sha256 prefix | `9fb509824a8dabdb…` |
| verified_at | 2026-12-16 06:21:39 UTC |

**Decision (architecture + product for this lane):** keep `archive_bytes` in Postgres for this Class C pass because the KHS archive is already live there. Apply `STORAGE EXTERNAL` + 200 MiB CHECK via `20261216123000_brand_delivery_class_c_fixes.sql`. Future large deliveries (>200 MiB) stay on the direct storage upload path named by the client error. Operator ingest remains Lovable SQL / service-role insert of a verified `(sha256, size_bytes, archive_bytes)` row for the project owner — no authenticated INSERT grant.

## Applied live (16 Dec CT)

`20261216123000_brand_delivery_class_c_fixes.sql` was run through Lovable `query_database` (same connector path as the original brand tables). Confirmed `archive_bytes` storage = `external`. Filing function now checks mimetype; `media_to_file` filtered; origins file as `edit`.

**Note:** Lovable Cloud also tracks `drizzle/migrations`. This lane’s SQL lives under `supabase/migrations` (same as #680). If a later Lovable drizzle migrate fails because an object already exists, contact Lovable support — do not drop the live KHS archive.

Still required: run `scripts/db/brand-delivery-rls.sql` on a **disposable** two-user database (not this live project).

## Conflict note

Guided Production Lovable draft `drft_01m9wcxf0hfqdbmvxmqqq94g83` also edits Assets + `avt-mcp` contract. Do not accept/publish that draft over #680.
