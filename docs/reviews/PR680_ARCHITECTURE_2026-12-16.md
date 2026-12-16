# PR #680 — Class C architecture review · brand delivery reconciliation · 16 December 2026

[PR #680](https://github.com/fendifrost-dot/ai-video-tool/pull/680), branch `codex/brand-delivery-reconciliation` at
`878ecaad`, diffed against `origin/main` at `fd4f660d` (the merge base). Eight files, +372/−1: the migration
`supabase/migrations/20261216093000_brand_delivery.sql`, the fixture `scripts/db/brand-delivery-rls.sql`,
`src/lib/brandDelivery.ts` and its test, `src/components/assets/BrandDeliveries.tsx`, one line in
`src/pages/AssetLibraryPage.tsx`, one line in `supabase/functions/avt-mcp/contract.ts`, and a `RISK_REGISTER.md` entry.

This is the **architecture** review only, one of the three sign-offs `docs/ARCHITECTURE_REVIEW.md` requires. It was
run read-only by an independent reviewer agent, which had the code and the PR description but not the author's
reasoning. The reviewer is an agent. It is not the director, and this verdict is not his. No product or security
sign-off is asserted here. Nothing was deployed, no SQL was run against the live project, and no paid call was made.

Labels follow the repo taxonomy: VERIFIED / OBSERVED / HYPOTHESIS / DECISION / RECOMMENDATION.

## Verdict

| review | at `878ecaad` | blocking |
|---|---|---|
| Architecture | **APPROVE WITH CHANGES** | A1, A2, A3 |
| Security | not this document | |
| Product | the director's | |

Tenant isolation holds as written (see "Checked and found sound"), and nothing in the diff overwrites an existing
file, asset row or archive. The blockers concern what gets written permanently. Filed media is stored with the wrong
content type, and because the flow never overwrites, that cannot be fixed by re-running it (A1). The archive store is
a new blob store inside Postgres with no ingest path, size cap or lifecycle in the repo (A2). The RLS test that the
review doc requires has not been run and does not cover the two functions that move bytes, while the SQL is already
live (A3).

## Findings

- **A1 (blocking, VERIFIED) — every filed object is stored as `text/plain`, and it stays that way.**
  `BrandDeliveries.tsx` uploads `new Uint8Array(b)` with `{upsert:false}` and no `contentType`. In the pinned
  `@supabase/storage-js` 2.105.4 (`package-lock.json`), a non-Blob body takes `DEFAULT_FILE_OPTIONS.contentType`,
  which is `'text/plain;charset=UTF-8'`, and sends it as the `content-type` header (`StorageFileApi.ts`
  `uploadOrUpdate`, read from the published tarball). Every master, cutdown, logo, audio file and caption file filed
  by this path would be served from its signed link as `text/plain`.
  - HYPOTHESIS, not tested: Chrome usually sniffs media in `<video>` anyway. Safari, iOS especially, and provider
    fetchers that check the type are the likely failures. The PR already lists "signed-in playback" as unverified.
  - Why this blocks: the path is content-addressed and `upsert:false`, so a later corrected client meets
    "already exists", downloads the wrong-typed object, verifies its hash, and files it. Nothing in the flow can
    replace the object. Repair would need a separate delete-and-re-upload pass on rows already filed.
  - **Required:** pass `contentType` derived from the extension `classify` already returns (mp4, mov, webm, png,
    jpg/jpeg, webp, pdf, wav, mp3, m4a, srt, vtt). Have `avt_file_archived_media_v1` refuse an object whose
    `metadata->>'mimetype'` does not match the extension, the same way it already refuses a wrong size. Add a test
    that pins the upload options.

- **A2 (blocking, OBSERVED / DECISION) — `avt_production_archives` is a blob store inside Postgres with no write
  path, size cap or lifecycle in the repo.**
  - OBSERVED: the table holds the whole archive in `archive_bytes bytea`. No grant, RPC or edge function in the diff
    inserts into it; `authenticated` has column `SELECT` only. Rows can therefore come only from the service role or
    the Lovable SQL editor, a write path this review cannot see. The PR says the KHS recovery ran "locally against a
    simulated sink". Whether any live rows exist, who wrote them and what they contain is not stated.
  - OBSERVED: there is no server-side cap. The client refuses archives over 200 MB (`assemble`); the table accepts
    anything up to the 1 GB `bytea` limit. The `CHECK` recomputes SHA-256 over the full value on every insert or
    update. There is no delete or retention path short of deleting the project.
  - HYPOTHESIS: `archive_bytes` keeps the default `EXTENDED` storage. If a datum is stored compressed (an archive
    with stored, uncompressed `.wav`/`.srt` members can be), each `substring(... for p_length)` in
    `avt_read_production_archive` decompresses the whole value. A 200 MB archive read in 384 KiB chunks is about 534
    calls, which makes the read roughly quadratic and likely to hit the `authenticated` statement timeout.
    Incompressible zips are stored raw, and slice reads on those are cheap.
  - DECISION needed (architecture and product): bytes in the primary database, outside the storage policies, the
    delete guard, `asset_licenses`, `DISK_RULES` and the backup/size budget of a Lovable Cloud database, versus a
    private bucket keyed `<uid>/<projectId>/<sha256>.zip` under the existing own-folder policies.
  - **Required if the table stays:** `alter column archive_bytes set storage external`. A `CHECK (size_bytes <=
    209715200)` to match the client. The ingest path (a reviewed definer function or a documented operator runbook)
    named in the PR and in `RISK_REGISTER.md`. A statement of whether live rows exist and whose files they are.

- **A3 (blocking, OBSERVED) — the required RLS integration test has not been run, does not cover the byte paths,
  and the SQL went live before review.**
  - `docs/ARCHITECTURE_REVIEW.md` requires the RLS integration test to accompany an RLS/storage change.
    `scripts/db/brand-delivery-rls.sql` exists, but the PR lists "two-user fixture SQL" as not yet verified.
  - It tests only `avt_save_brand_run_v1` and the run-status view. It does not exercise:
    - `avt_read_production_archive`, the definer function that returns archive bytes and the most sensitive surface
      in the diff, cross-account;
    - a direct `select archive_bytes` as `authenticated`, which should be refused by the column grant;
    - `avt_file_archived_media_v1` cross-account or against another user's storage object;
    - `anon` against any of the four functions or two views.
  - It also picks its two users with `select … from auth.users order by id limit 1`. It has no guard against
    being pointed at the live project.
  - The migration was applied live through Lovable before any Class C sign-off. That is the normal tool
    (`ENGINEERING.md`), but merging would ratify a live state nobody has diffed against this file.
  - **Required before merge:** extend the fixture to the cases above and run it under `rollback` on a disposable
    database (or two disposable accounts). Diff the live definitions (`pg_get_functiondef` for the five functions,
    `pg_views` with `reloptions`, `information_schema.column_privileges`, `role_routine_grants`, `pg_policies` for
    both tables) against this migration, and attach the result to the PR.

- **A4 (OBSERVED, VERIFIED by scratch test) — one bad entry stops the whole recovery, permanently.** `restore` calls
  `classify(e)` and `extract(e)` inside the loop with no per-entry handling, so the first entry that throws ends the
  run. Unsupported extensions are one way that happens: `avt_register_brand_run` accepts any extension, `media_to_file`
  includes the role regardless of format, and the Save button appears. Every later entry is then never filed, and
  "Retry to resume" hits the same entry first each time. A scratch test with an `.mxf` master ahead of a valid logo
  saved nothing (not committed). RECOMMENDATION: skip-and-report per entry. Make the view's `media_to_file` apply
  the same role-and-format table as `classify` and `avt_file_archived_media_v1`; it is currently written three
  times, once in TypeScript and twice in SQL.

- **A5 (VERIFIED by scratch test, read) — orphaned objects and stuck entries.**
  - `classify` takes the extension with `split('.').pop()`, so a filename with no dot (`"mp4"`) passes as `mp4`. The
    SQL regex `[.]([a-zA-Z0-9]+)$` rejects the same name after the upload has already happened. The result is an
    orphaned object and a permanent failure on every retry.
  - Likewise, any object already at the content path with wrong bytes cannot be replaced (`upsert:false`) and fails
    verification on every retry. No path in the UI or the connector deletes it.
  - RECOMMENDATION: make the client's extension rule identical to the SQL rule. On a verification failure of an
    object this flow created, delete it, since the path is the caller's own folder.

- **A6 (OBSERVED) — provenance is written wrong for supplied sources.** `avt_file_archived_media_v1` files role
  `source` as `origin = 'generated'` and asset type `generated_clip`/`generated_still`. The planner's own shot sources
  include `supplied`, `composite` and `graphic`, and its first step is `review_reference_rights`. A supplied or stock
  clip filed as `generated` also skips `guard_element_license`, which requires a licence only for `element`/`stock`
  (`20261113120000_asset_store_extensions.sql`). RECOMMENDATION: carry the shot's source into the manifest and map it
  to `camera`, `stock`, `element` or `generated`. Until then, file sources as `edit` with `requires_review`. Do not
  file them as `generated`.

- **A7 (VERIFIED, read; already in the RISK entry) — the hash on the asset row is the manifest's claim, checked only
  by the client.** The server checks bucket, path, `owner_id` and size, then writes `sha256` from the manifest. The
  RISK entry says this. Downstream code reads `project_assets.sha256` as a trace (the `montage-shot` entry at the
  bottom of `RISK_REGISTER.md`). RECOMMENDATION: record `metadata_json.hash_verified_by = 'client'` so a later reader
  can tell. A server-side re-hash (a free edge function with the service role) would close it.

- **A8 (OBSERVED) — "records_matched" is a metadata match.** `avt_brand_file_status` marks a file matched when any
  `project_assets` row in the project has the same `sha256` and `size_bytes`. It does not check type, origin, or
  whether the object exists. Rows written through `avt_insert` count. The status also exposes `approval_status`. The
  comment and the RISK entry say not to read it as playback or approval. RECOMMENDATION: drop `approval_status` from
  the view. Name the state `metadata_matched` so an agent reading a receipt over `avt_rpc` cannot take it for
  delivered.

- **A9 (OBSERVED) — receipts are permanent and unbounded, and agents can now create them.**
  - `avt_brand_runs` has no update or delete grant. `brief` (spec plus plan) has no size limit, and only the count of
    `expected_files` is capped, not each entry's size.
  - With `avt_save_brand_run_v1` in `RPC_ALLOWED`, any connector session acting as the owner can add runs. Every run
    shows on every visit to the project's Assets page, and none can be retracted.
  - `avt_register_brand_run` is also granted to `authenticated` directly. That skips the deliverable-versus-manifest
    check in `avt_save_brand_run_v1`. The effect is limited to the caller's own projects.
  - RECOMMENDATION: revoke `execute` on `avt_register_brand_run` from `authenticated`, and make the save function the
    only door (definer, with the check inside). Cap `octet_length(brief::text)` and per-entry size. Add a
    `superseded_at` column the owner can set, and have the UI hide superseded runs.

- **A10 (HYPOTHESIS) — the browser carries the whole job.** Peak memory is roughly the archive (≤200 MB) plus
  JSZip's view of it, plus one extracted member (≤200 MB), plus the re-downloaded copy used for verification. Each
  file is uploaded and then fetched back in full. The PR names mobile as untested. RECOMMENDATION: verify by size
  and server metadata rather than re-download, which needs A7's server hash. Or lower the browser cap and send larger
  deliveries through a worker.

- **A11 (OBSERVED) — connector contract and docs.** `RPC_ALLOWED` gained two names, but:
  - `contract.test.ts` does not pin them;
  - `docs/MCP.md` and `docs/avt-toolset/AVT_TOOLS.md` still list only the old two;
  - the tool description gives no argument shape, so the database `COMMENT` is invisible to a connector client;
  - the new views are not in `catalog.generated.ts`, so `avt_select` cannot read `avt_brand_run_status`, and an
    agent's only read of a receipt is to replay the save.

  RECOMMENDATION: a `TABLE_NOTES`-style note with the parameter names, the docs rows, a test, and a catalogue
  refresh if agents should read status.

- **A12 (OBSERVED) — a spend field outside the ledger.** `avt_production_archives.provider_job_id` and
  `provider_credits` record provider work and credits beside, not in, `provider_jobs`. The PR says the record is never
  billing evidence. RECOMMENDATION: drop the columns, or keep them inside `manifest` and say they are informational.

- **A13 (OBSERVED) — the overlapping Lovable draft.** The PR says a separate Lovable draft has overlapping import
  work and must not be published over this change. A Lovable Publish ships whatever the project holds, so this is a
  deploy gate, not a code issue. RECOMMENDATION: reconcile or reject the draft before the frontend is published, and
  name the draft id in the PR.

- **A14 (DECISION, product) — a new lane.** This adds a brand-video planner (`brand-video/v1`) and third-party
  delivery records to a tool whose rules are written around the director's own footage. The plan is a checklist:
  `confirm_budget`, `generate_plate` and `director_signoff` are labels, and nothing here satisfies them. Whether AVT
  takes on this lane, and how its runs relate to `VERIFIED_METHODS.md`, is the product reviewer's call. The planner
  correctly lists `resolve_verified_method` as a step.

- **A15 (VERIFIED, read; hygiene) — view grants.** Both views `revoke all … from public, anon` but leave the default
  `INSERT/UPDATE/DELETE` for `authenticated`. They are inert, because neither view is auto-updatable (lateral join;
  `GROUP BY`). RECOMMENDATION: `revoke all … from authenticated; grant select …` to match the tables.

## Blocking

**A1, A2, A3.** A1 writes data that the design cannot correct afterwards. A2 is a new storage surface whose write
path and limits are outside the repo. A3 is the RLS test the review doc requires, plus a live-versus-migration diff,
since the SQL is already applied. A4 and A6 are not blocking, but should land before the first real delivery is
filed, because both produce permanent rows or objects.

## Checked and found sound

- **Isolation of archive bytes.** `archive_bytes` is excluded from the column grant. The only read is
  `avt_read_production_archive`, a definer function with `search_path=''` that joins `video_projects` on
  `user_id = auth.uid()`, refuses a null `auth.uid()`, and bounds offset and length. `anon` is revoked on every
  function and view.
- **Isolation of runs and status.** Both views are `security_invoker`, so RLS on `avt_brand_runs`,
  `avt_production_archives` and `project_assets` applies to the reader. `avt_register_brand_run` checks project
  ownership before it touches anything and checks that the archive belongs to the same project.
- **Filing.** `avt_file_archived_media_v1` is `security invoker` and builds the path server-side as
  `<auth.uid()>/<project>/brand/<sha256>.<ext>`, which matches the own-folder storage policies
  (`20260514210100_storage_buckets.sql`). It requires `storage.objects.owner_id` to be the caller, checks the size,
  and inserts `project_assets` with `user_id = auth.uid()` under that table's RLS. A path or bucket from the client
  is never trusted.
- **Nothing existing is overwritten.** `upsert:false` on a content-addressed path, insert-only filing, immutable
  archive and run rows. The advisory lock plus re-select makes concurrent filing of the same hash idempotent.
- **Archive member handling.** Names are checked in TypeScript and SQL (no leading `/`, no `.`/`..` segments, no
  backslash). Member bytes are bounded while streaming, and `unsafeOriginalName` must equal the manifest name. The
  stored path is derived from the hash, so zip-slip cannot reach storage.
- **Mapping choices.** Delivery audio is filed as `sfx`, not `audio`. VERIFIED by reading: `src/lib/queries/projects.ts`
  and `lipsync-shot` take the newest `audio` row as the project's song, so filing as `audio` would have replaced it.
  Client and SQL agree on role-to-type and type-to-bucket, matching `bucketForAssetType`. New rows default to
  `approval_status = 'pending'` and carry `requires_review: true`.
- **No side effects beyond the rows.** No provider call, no `provider_jobs` row, and no approval or
  `VERIFIED_METHODS` evidence anywhere in the diff. `avt_brand_plan_v1` is pure (`immutable`, no table reads).
- **Receipts replay.** Replays are idempotent on `(project_id, run_key)` with exact-equality checking, and the
  refusal message for changed data is clear.
- **Connector path.** `avt_rpc` runs as the owner's session (`ctx.user.rpc`, `avt-mcp/index.ts`). The two new
  functions are invoker-safe there. Neither moves bytes, and the byte-moving function is not exposed.

## What was run

- VERIFIED: `npx vitest run src/lib/brandDelivery.test.ts supabase/functions/avt-mcp/contract.test.ts` on a clean
  worktree of `878ecaad`: 2 files, 30 tests passed (3 unit tests new in this PR). `npx tsc --noEmit -p
  tsconfig.json`: exit 0.
- VERIFIED: two scratch unit tests, not committed. One shows that an unsupported master ahead of a valid logo files
  nothing (A4). The other shows that `classify` accepts a filename with no dot (A5).
- VERIFIED: `@supabase/storage-js@2.105.4` source, `DEFAULT_FILE_OPTIONS` and `uploadOrUpdate` (A1).
- NOT run: the SQL fixture, anything against the live project, the UI in a browser, phones, the connector after a
  redeploy.

## After merge (once A1–A3 are closed and the other two sign-offs given)

Order matters, because the SQL is already live. First, diff the live state against the migration (A3). Then publish
the frontend through Lovable, after the overlapping draft is reconciled (A13). Then redeploy `avt-mcp` from the merge
commit and name the commit. Then, in a disposable project, file one delivery end to end and play the master from its
signed link on Chrome and on an iPhone, reading the response `Content-Type`. No paid jobs.
