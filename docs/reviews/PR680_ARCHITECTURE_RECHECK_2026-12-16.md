# PR #680 — architecture re-check of A1–A3 · 16 December 2026

This re-check covers [PR #683](https://github.com/fendifrost-dot/ai-video-tool/pull/683), branch
`cursor/pr680-class-c-fixes-2384` at `8e2f228a`, diffed against `878ecaad` (the head of #680). Scope is blockers A1,
A2 and A3 from `PR680_ARCHITECTURE_2026-12-16.md`, plus a short look at A4 and A6. It was done by the same reviewer
agent, read-only. Nothing was deployed, no SQL was run, and no paid call was made. This is not a product or security
sign-off.

## Verdict

**APPROVE WITH CHANGES. Still blocking: A3.** A1 and A2 are closed.

| ID | Status |
|---|---|
| A1 | **CLOSED** |
| A2 | **CLOSED** for this pass (one non-blocking note) |
| A3 | **still blocking** |
| A4 | CLOSED (glance) |
| A6 | CLOSED as the interim fix (glance) |

## A1 — CLOSED

- VERIFIED (read): `classify` now returns `contentType` from the extension, and `BrandDeliveries` passes it to
  `storage.upload` along with `upsert:false`.
- VERIFIED (read): `avt_file_archived_media_v1` refuses to file an object whose stored `metadata->>'mimetype'` differs
  from the type its extension implies.
- VERIFIED (read): the client and SQL now use the same extension rule. `extensionOf` uses the regex
  `\.([a-zA-Z0-9]+)$`, which also closes the no-dot case from A5.
- The map is pinned by a test ("pins upload content types from the extension"). The `upload` call options are not
  pinned, but the server-side mimetype check now catches a regression at filing time.
- Note: an object already stored as `text/plain` at a brand path would now be refused permanently. None are expected,
  because no filing ran before this fix. Confirm with one live read before the first real filing.

## A2 — CLOSED for this pass

- DECISION (architecture, for this pass): archives stay in Postgres. The fix makes `archive_bytes` use
  `STORAGE EXTERNAL` and adds `CHECK (size_bytes > 0 and size_bytes <= 209715200)`, which matches
  `ARCHIVE_MAX_BYTES` in the client. The constraint name `avt_production_archives_size_bytes_check` is the default
  name of the original column check, so the old check is replaced, not duplicated.
- `authenticated` still has no `INSERT`. Ingest is named in `RISK_REGISTER.md` and `PR680_LIVE_SQL_DIFF_2026-12-16.md`:
  an operator writes rows through Lovable SQL or the service role. The one live row is documented: KHS,
  19,762,379 bytes, project `e176e110…`.
- Whether brand videos become an AVT lane is still the product reviewer's decision (original A14). The fix doc's line
  "architecture + product for this lane" is not a product sign-off.
- Note (VERIFIED from PostgreSQL semantics, not tested live): `ALTER COLUMN … SET STORAGE` sets the strategy for
  future writes only. It does not rewrite the existing KHS row. `attstorage = 'e'` therefore does not show that row is
  uncompressed. At 18.8 MiB the cost of a compressed row is small (about 50 chunk reads, each decompressing the whole
  value), so this is not blocking. RECOMMENDATION: run
  `select pg_column_compression(archive_bytes) from public.avt_production_archives`; a non-null result means the row
  is compressed. If it is, re-insert that row before archives get larger.

## A3 — still blocking

Three things remain.

1. **The fixture has not been run.** The dispositions doc says so: "Disposable two-user fixture run still
   outstanding".
2. **The `anon` assertions cannot fail** (VERIFIED by reading; there was no database to run it here). In both `anon`
   blocks, the statement meant to fail is followed by `raise exception 'anon archive read'` (and `'anon filing'`).
   That raise has SQLSTATE `P0001`, and the same block catches it with `when raise_exception then null` (and with
   `when others … if sqlstate in ('42501','P0001') then null`). If `anon` could read archive bytes, the test would
   still pass.
   - Fix: catch only `insufficient_privilege` (`42501`, which is what a revoked `EXECUTE` raises). Alternatively,
     raise the sentinel with a distinct SQLSTATE (`using errcode = 'P0099'`) and do not catch that code.
   - The cross-account blocks do not have this problem: they re-raise when `sqlerrm` differs from the expected
     message.
3. **The live "diff" is a list of objects that exist, not a comparison of their definitions.**
   `PR680_LIVE_SQL_DIFF_2026-12-16.md` records that each object is present, plus the archive storage mode and size
   cap. What A3 asked for, and what is still missing:
   - the live function bodies (`pg_get_functiondef` for all five functions) compared with the two migrations;
   - the views' `reloptions` (`security_invoker`);
   - the column and routine grants (`information_schema.column_privileges`, `role_routine_grants`);
   - `pg_policies` for both tables.

   The fix migration was also applied live before this re-check, so the comparison should be against both
   `20261216093000` and `20261216123000`.

The fixture now covers the right cases: an owner chunk read, a direct `archive_bytes` select, a cross-account archive
read, cross-account filing, and `anon`. It also refuses to run without two distinct users. Once the `anon` blocks are
fixed, the fixture has been run on a disposable database, and the definition comparison is attached, A3 closes.

## A4, A6 — glance

- **A4 CLOSED.** `restore` catches errors per entry and returns `{saved, skipped}`, and the UI lists the skipped
  names. A test covers it ("skips a bad entry and still files a later good one"). `media_to_file` in
  `avt_brand_run_status` now applies the same role and format table as the filer.
- **A6 CLOSED as the interim fix.** Every filed row gets `origin = 'edit'`, `requires_review: true` and
  `hash_verified_by: 'client'`. Sources still take the asset types `generated_clip` and `generated_still`. That
  naming is acceptable while `origin` is correct.
- Also fixed in passing: A15 (both views now revoke from `authenticated` and grant `SELECT` back) and part of A7.

## What was run

- VERIFIED: on a clean worktree of `8e2f228a`, `npx vitest run src/lib/brandDelivery.test.ts
  supabase/functions/avt-mcp/contract.test.ts` passed 32 tests in 2 files, and `npx tsc --noEmit -p tsconfig.json`
  exited 0.
- NOT run: the SQL fixture (no Postgres on this machine), anything against the live project, the UI.
