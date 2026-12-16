# PR #680 — live SQL vs migration diff · 16 Dec 2026 CT

Required by architecture finding **A3**. Read via Lovable `query_database` on project `bd21b544-c7b8-4780-bdde-391ac9d4bfa8`. Compared against `20261216093000_brand_delivery.sql` + `20261216123000_brand_delivery_class_c_fixes.sql`. No paid call.

## Objects present live

| Object | Live |
|---|---|
| `public.avt_production_archives` | yes |
| `public.avt_brand_runs` | yes |
| `public.avt_brand_file_status` | yes |
| `public.avt_brand_run_status` | yes |
| five brand functions | yes |

## Archive storage (A2)

| Check | Live | Match |
|---|---|---|
| `archive_bytes` attstorage | **external** | yes (was extended; fixed) |
| size cap | `size_bytes > 0 and <= 209715200` | yes |
| `pg_column_compression(archive_bytes)` on KHS row | **null** (not compressed) | good — no re-insert needed |
| Live rows | **1** | documented |

Live row:

| Field | Value |
|---|---|
| id | `a0e3ce76-3601-4845-a291-fc9c7a3238fa` |
| project_id | `e176e110-86cd-4dc7-ac7b-77eac648e6d2` (KHS Sports Academy Dubai) |
| filename | `KHS-Production-Archive.zip` |
| size_bytes | 19,762,379 |
| sha256 prefix | `9fb509824a8dabdb…` |
| verified_at | 2026-12-16 06:21:39 UTC |

**Decision:** keep Postgres for this pass. Authenticated has no INSERT. Operator ingest = Lovable SQL / service-role.

## Policies (`pg_policies`)

| Table | Policy | Command | Using | Match |
|---|---|---|---|---|
| `avt_production_archives` | `owner_reads_archive` | SELECT | `EXISTS (video_projects p WHERE p.id = project_id AND p.user_id = auth.uid())` | yes |
| `avt_brand_runs` | `read_own_runs` | SELECT | same ownership join | yes |

No INSERT/UPDATE/DELETE policies (tables are select-only for authenticated).

## Column grants (`avt_production_archives`)

`authenticated` has SELECT on: `id, project_id, filename, sha256, size_bytes, manifest, provider_job_id, provider_credits, verified_at`.

**`archive_bytes` is not granted** to authenticated, anon, or public. Match.

`anon` / `public`: no column privileges.

## Routine grants

| Function | authenticated EXECUTE | anon / public |
|---|---|---|
| `avt_brand_plan_v1` | yes | none |
| `avt_save_brand_run_v1` | yes | none |
| `avt_read_production_archive` | yes | none |
| `avt_file_archived_media_v1` | yes | none |
| `avt_register_brand_run` | yes | none |

Match (anon revoked).

## View reloptions

| View | reloptions | Match |
|---|---|---|
| `avt_brand_file_status` | `security_invoker=true` | yes |
| `avt_brand_run_status` | `security_invoker=true` | yes |

Both views: revoke all from public/anon/authenticated; grant SELECT to authenticated (fix migration).

## Function bodies vs migrations (markers)

Live `avt_file_archived_media_v1` (`md5` `b2c639d85e533a591c50ab81c681c470`, len 3629) contains the Class C fix markers:

- `expected_mime` / `actual_mime`
- refuses `'Stored media has the wrong content type'`
- `origin` hardcoded `'edit'`
- `hash_verified_by`, `'client'`
- `requires_review`, true

### `20261216130000` is applied live (S2)

Confirmed via Lovable `query_database` on `bd21b544…` (16 Dec 2026 CT): live `avt_brand_plan_v1` contains the cap markers, and live md5/length match the three-migration fixture below.

Live lengths / md5 after Class C + S2 plan caps (`20261216130000`):

| Function | def_len | def_md5 | EXECUTE grantees |
|---|---|---|---|
| `avt_brand_plan_v1` | 4557 | `84024a875779ef265ba97e6e57f32760` | authenticated, service_role, postgres (**not** anon/public) |
| `avt_register_brand_run` | 2538 | `6b90750835d76efcb11801097f61e173` | authenticated, service_role, postgres (**not** anon/public) |
| `avt_save_brand_run_v1` | 918 | `b8263a3769e7e9babf91472e60e21aa0` | authenticated, service_role, postgres (**not** anon/public) |
| `avt_read_production_archive` | 949 | `353fc05f7812c49f4a3e5131734e9306` | authenticated, service_role, postgres (**not** anon/public) |
| `avt_file_archived_media_v1` | 3629 | `b2c639d85e533a591c50ab81c681c470` | authenticated, service_role, postgres (**not** anon/public) |

`avt_brand_plan_v1` live markers (S2): `Shot count must be between 1 and 500`, `Deliverable count must be between 1 and 50`, `Spec too large` (`pg_column_size > 262144`).

## Fixture run (A3.1)

Re-ran on disposable local Postgres 16 DB `brand_rls_fixture` with **all three** migrations applied:

1. `scripts/db/brand-delivery-fixture-bootstrap.sql` (stubs + minimal `video_projects` / `project_assets`)
2. two `auth.users` rows
3. `20261216093000_brand_delivery.sql`
4. `20261216123000_brand_delivery_class_c_fixes.sql`
5. `20261216130000_brand_delivery_plan_caps.sql`
6. `scripts/db/brand-delivery-rls.sql`

Result: **BEGIN / DO / ROLLBACK — exit 0** (16 Dec 2026 CT, after S2). Anon traps catch only `42501`; sentinel uses `errcode = 'P0099'` and is re-raised.

Fixture `md5(pg_get_functiondef)` / length for all five functions **match live exactly** (including plan `84024a87…` / 4557 and register `6b907508…` / 2538).

## Applied live

`20261216123000_brand_delivery_class_c_fixes.sql` and `20261216130000_brand_delivery_plan_caps.sql` were run through Lovable `query_database`. Note: Lovable Cloud also tracks `drizzle/migrations`. This lane’s SQL lives under `supabase/migrations` (same as #680). If a later drizzle migrate fails because an object already exists, contact Lovable support — do not drop the live KHS archive.

## Conflict note

Guided Production Lovable draft `drft_01m9wcxf0hfqdbmvxmqqq94g83` also edits Assets + `avt-mcp` contract. Do not accept/publish that draft over #680.
