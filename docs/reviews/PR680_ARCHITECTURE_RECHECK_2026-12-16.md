# PR #680 — architecture re-check of A1–A3 · 16 December 2026

This re-check covers [PR #683](https://github.com/fendifrost-dot/ai-video-tool/pull/683), branch
`cursor/pr680-class-c-fixes-2384` at `8e2f228a`, diffed against `878ecaad` (the head of #680). Scope is blockers A1,
A2 and A3 from `PR680_ARCHITECTURE_2026-12-16.md`, plus a short look at A4 and A6. It was done by the same reviewer
agent, read-only. Nothing was deployed, no SQL was run, and no paid call was made. This is not a product or security
sign-off.

## Verdict

> **Superseded by the addenda at the end.** Current state, at `2f6c17d6` (addendum 3): **A3 CLOSED. Architecture
> verdict: APPROVE.** No architecture findings block.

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

## Addendum — A3 re-check at `18a950f6`

This covers commit `18a950f6` on `cursor/pr680-class-c-fixes-2384`, diffed against `8e2f228a`. Scope is A3 only. It
was done read-only: no SQL was run here and nothing was deployed.

**A3: CLOSED.** **Architecture verdict on #680 with #683: APPROVE.** No architecture finding blocks any more. Product
and security sign-offs are still separate and still required.

1. **The fixture traps are sound** (VERIFIED by reading, PL/pgSQL semantics).
   - Every failure sentinel now raises with `errcode = 'P0099'`. The `raise_exception` condition matches only
     `P0001`, so no handler swallows a sentinel, and each block re-raises it explicitly.
   - The `anon` blocks catch only `insufficient_privilege` (`42501`). The test therefore asserts that `EXECUTE` is
     revoked. An `anon` call that reached the function body and failed its own check with `P0001` would now fail
     the fixture, which is the right strictness.
   - The cross-account blocks accept only the expected `sqlerrm`, and any other error propagates. A third `anon`
     case (`avt_save_brand_run_v1`) was added, and the swallow-everything `avt_brand_plan_v1` block was removed.
2. **The live comparison now covers what isolation depends on** (OBSERVED; author-reported reads through Lovable
   `query_database`):
   - `pg_policies`: one `SELECT` ownership policy per table, and no write policies.
   - Column grants: `archive_bytes` is granted to no role.
   - Routine grants: `authenticated` only, none for `anon` or `public`.
   - Both views have `security_invoker=true`.
   - The filing function carries the fix markers (mimetype check, `origin='edit'`, `hash_verified_by`).
   - `pg_column_compression` on the KHS row is null, which settles the note under A2: no re-insert is needed.
3. **The fixture was run** (OBSERVED; author-reported). It exited 0 on a disposable local Postgres 16 database
   (`brand_rls_fixture`) with both migrations applied. No transcript is attached.

Non-blocking recommendations, best done before the frontend and `avt-mcp` deploy:

- For the four functions recorded as "unchanged" (plan, save, read, register), the live record gives `md5` and
  length only. Nothing shows a comparison with the migration text. Run `md5(pg_get_functiondef(...))` on the fixture
  database and put those values next to the live ones; equal hashes prove the bodies are identical. This matters most
  for `avt_read_production_archive`, the definer function that returns bytes.
- The fixture's bootstrap is not in the repo: the `auth.users` stub, `auth.uid()`, the stub `video_projects`,
  `project_assets` and `storage.objects`, and their grants. So no one else can reproduce the run. Commit it under
  `scripts/db/`, marked disposable-only, or attach the run's transcript to #683.

## Addendum 2 — A3 at head `591b1a62`

This covers commit `591b1a62` on `cursor/pr680-class-c-fixes-2384`, diffed against `18a950f6`. Scope is A3 only. It
was done read-only: no SQL was run here and nothing was deployed.

**A3: still blocking, on one narrow item.** The evidence accepted in the first addendum still stands for what it
covered. Since then, `591b1a62` (the security fixes S1–S3) adds a third migration,
`20261216130000_brand_delivery_plan_caps.sql`. It replaces two of the five functions, `avt_brand_plan_v1` and
`avt_register_brand_run`, with size and count caps.

- VERIFIED (read): `PR680_LIVE_SQL_DIFF_2026-12-16.md` was not changed in `591b1a62` and does not mention
  `20261216130000`. Its live `md5` and length rows for plan and register describe the pre-caps bodies.
- OBSERVED: neither the commit nor the dispositions say whether `20261216130000` has been applied live. The fixture
  run reported in the first addendum used two migrations.
- VERIFIED (read): the new bodies keep the isolation shape. `avt_register_brand_run` is still `security definer`
  with `search_path=''` and checks `auth.uid()` and project ownership before anything else. Grants are unchanged:
  `anon` and `public` revoked, `authenticated` granted. The fixture's single shot and single deliverable are within
  the new caps, so I expect it to still pass. That is a reading, not a run.

**To close A3 at this head:**

1. State in `PR680_LIVE_SQL_DIFF_2026-12-16.md` whether `20261216130000` is applied live.
   - If it is applied: re-read the `md5` and length of `avt_brand_plan_v1` and `avt_register_brand_run`, and confirm
     the two routine grants.
   - If it is not applied: record that it is to be applied after merge, together with the frontend and `avt-mcp`
     deploy.
2. Re-run `scripts/db/brand-delivery-rls.sql` on the disposable database with all three migrations applied, and
   record the result.

The two earlier non-blocking recommendations still apply: compare function-body hashes between the fixture database
and the live database, and commit the fixture bootstrap or a transcript.

A1 and A2 stay CLOSED (not re-opened by `591b1a62`, which does not touch the filing function, the archive storage
settings or the upload path).

## Addendum 3 — A3 at `2f6c17d6`

This covers commits `681d4729` and `2f6c17d6` on `cursor/pr680-class-c-fixes-2384`, diffed against `591b1a62`. Both
change only docs and scripts. Scope is A3 only. It was done read-only: no SQL was run here and nothing was deployed.

**A3: CLOSED.** **Architecture verdict on #680 with #683: APPROVE.** No architecture finding blocks any more. Product
and security sign-offs are separate and still required.

Both steps from addendum 2 are done:

1. **The live state of the third migration is recorded** (OBSERVED; author-reported reads through Lovable
   `query_database`).
   - `PR680_LIVE_SQL_DIFF_2026-12-16.md` now states that `20261216130000` is applied live.
   - It gives a full `md5` and length for all five functions: plan `84024a87…`/4557, register `6b907508…`/2538,
     save `b8263a37…`/918, read `353fc05f…`/949, filing `b2c639d8…`/3629.
   - It lists the `EXECUTE` grantees as `authenticated`, `service_role` and `postgres`; `anon` and `public` have none.
   - It quotes the cap messages found in the live `avt_brand_plan_v1`.
2. **The fixture was re-run with all three migrations** (OBSERVED; author-reported). It exited 0 on a disposable
   Postgres 16 database. The fixture database's `md5(pg_get_functiondef)` and length match live for all five
   functions. That proves the live bodies are the migration text that was reviewed and tested. It also settles the
   earlier recommendation about the hashes, including for `avt_read_production_archive`.
3. **The run can be reproduced** (VERIFIED by reading).
   - `scripts/db/brand-delivery-fixture-bootstrap.sql` sources the existing `scripts/db/stubs.sql`. That file
     provides `auth.users`, an `auth.uid()` reading `request.jwt.claim.sub` (the same setting the fixture writes),
     the three roles and a stub `storage.objects`.
     The bootstrap then adds an owner-scoped `video_projects` and `project_assets`.
   - The bootstrap's broad `grant execute on all functions … to authenticated` runs before the migrations, so it
     does not mask their own `revoke … from public, anon`.
   - The stub `storage.objects` has no RLS. That doesn't matter here, because the fixture does not test a successful
     filing; that path is in the BRAND-1 DoD as the real storage round trip.

A1 and A2 stay CLOSED.
