# RISK_REGISTER.md — AI Video Tool (AVT)

> Standing register of known risks. **Updated by every audit** alongside
> [`SECURITY.md`](SECURITY.md). Each entry: id, title, severity, confidence, status,
> owner, and a pointer to where the detail/remediation lives. The forensic narrative
> for security items is the pre-API audit report, [`docs/audit_pre_api.md`](docs/audit_pre_api.md).
>
> **Severity:** Critical / High / Medium / Low · **Confidence:** Confirmed / Likely /
> Suspected · **Status:** Open / In-remediation / Mitigated / Closed.

Last reviewed: **2026-09-16** (Lane D2 reconstruct video QA PASS 15/15 on 720×1280 unique-RGB; Lane C2 full-clip temporal QA 241-frame stand-in / TEMPORAL-2; Lane C2 chunked ≤24-frame proxy QA / TEMPORAL-3; Lane R REL-2 notes-vs-flag YELLOW; real-media locks UNCLAIMED — issue #115; Lane H playable 720×1280 MP4 — issue #111; live Hero Frame export after PR #133 Publish 2026-09-16 ~2:05 AM CT: E2 **PASS 3/9** `fail=0` `frames=8` WebCodecs sample of the 72-frame gate; **code default now 72** with abort/OOM/timeout fallback — live click after Publish of that change not yet recorded; 241/1080 / 2nd-clip Export still not claimed; live camera pixels of `76fe7438` still not claimed).

| id | Title | Severity | Confidence | Status | Owner |
|----|-------|----------|-----------|--------|-------|
| [RISK-001](#risk-001--anonymous-rls--bucket-exposure) | Anonymous RLS / bucket exposure | Critical | Confirmed | **In-remediation** (Part A **tables applied** 2026-08-27; `look-composites` bucket still open until Part B policy) | Platform / Products (AVT) |
| [RISK-002](#risk-002--identity--storage-ownership-architecture) | Identity **+ storage-ownership** architecture (files coupled to disposable anon-UID paths) | High | Confirmed | Open | Platform (AVT) |
| [STOR-1](#stor-1--look-composites-uid-path-strand) | `look-composites` UID-path strand | Critical | Confirmed | **In-remediation** (Phase 1 copy+verify DONE; Phase B `artist_looks` ref-switch DONE; **bucket policy still open**) | Platform (AVT) |
| [STOR-2](#stor-2--project-references-uid-path-strand) | `project-references` UID-path strand | High | Confirmed | Open (inventory pending) | Platform (AVT) |
| [STOR-3](#stor-3--project-clips-uid-path-strand) | `project-clips` UID-path strand | High | Confirmed | Open (inventory pending) | Platform (AVT) |
| [STOR-4](#stor-4--other-uid-path-encoded-buckets) | Other UID-path buckets (`wardrobe-refs`, `style-references`, `project-exports`, `product-assets`, `artist-assets`) + named-unconfirmed (`hero-frames`, `face-reference`) | High | Confirmed | Open (inventory pending) | Platform (AVT) |
| [SEC-2](#sec-2--unauthenticated-training-endpoint) | Unauthenticated training endpoint | High | Likely | Open | Platform (AVT) |
| [SEC-3](#sec-3--lora--asset-poisoning) | LoRA / asset poisoning | High | Suspected | Open | Products (AVT) |
| [ARCH-1](#arch-1--lane-a-propagation-inert) | Lane A propagation inert (production hole) | Medium | Confirmed | Open | Products (AVT) |
| [OPS-1](#ops-1--no-ci-gate) | No CI gate on tests | Medium | Confirmed | Open | Platform (AVT) |
| [OPS-2](#ops-2--no-job-reaper) | No reaper for stuck/orphaned jobs | Medium | Likely | Open | Platform (AVT) |
| [REL-1](#rel-1--pr16-compat-gate) | PR #16 preflight compatibility gate unmerged | Low | Confirmed | **Closed** (superseded by PR #19, merged 2026-08-18) | Products (AVT) |
| [REL-2](#rel-2--lane-c-notes-copy-vs-product-temporal-tracking-flag) | Lane C deploy-notes `heroFrameOwnerFlip.current=false` vs product `temporalTrackingEnabled=true` | Low | Confirmed | Open (docs-only YELLOW; not an auth-path fail) | Products (AVT) / Lane C |
| [VOICE-1](#voice-1--grok-voice-director-spend-surface) | Voice Director STT/TTS/text spend + mic | Medium | Likely | Open | Products (AVT) |
| [PIPELINE-1](#pipeline-1--orchestration-scaffolding-is-not-a-durable-queue) | Pipeline OS scaffolding is in-process only (no durable queue / reaper) | Medium | Confirmed | Open | Products (AVT) / Lane G |
| [SLEEVE-1](#sleeve-1--visible-upper-arm-only-must-not-be-read-as-armholecuff) | Sleeve still repair is visible-upper-arm only; a pass must not be read as armhole→cuff | Medium | Confirmed | Open | Products (AVT) / Lane B |
| [TEMPORAL-1](#temporal-1--live-arm-without-hero-frame-tracking) | Temporal lib armed; Hero Frame tracking on (#90); §7 Run control (#94/#95); **click smoke SUCCESS** (`paidCalls=false`, 3 jobs) | Medium | Confirmed | **In-remediation** (click path proven; live footage not claimed) | Products (AVT) / Hero Frame + Lane C |
| [TEMPORAL-2](#temporal-2--full-clip-video-qa-without-raising-proxy-maxframes) | Full-clip temporal QA without raising proxy `maxFrames=24` (Lane C2 / #107) | Low | Confirmed | **Monitoring** (241-frame in-lib stand-in; live 1080×1920 not claimed) | Products (AVT) / Lane C2 |
| [TEMPORAL-3](#temporal-3--chunked-proxy-windows-without-raising-maxframes) | Chunked ≤24-frame proxy QA without raising `maxFrames` (Lane C2 / #124) | Low | Confirmed | **Monitoring** (stationary stitch GREEN; translating seams YELLOW) | Products (AVT) / Lane C2 |
| [RECONSTRUCT-1](#reconstruct-1--gate-4-wiring-without-live-sam-3--new-edge) | Gate 4 wiring without live SAM-3 / new edge; E2E $0 click PASS 9/9 (`frames=5`); **D2 unique-RGB 720×1280 PASS 15/15** | Medium | Confirmed | **In-remediation** (720×1280 unique-RGB claimed; live `76fe7438` camera / SAM-3 / MP4 not claimed) | Products (AVT) / Lane D |
| [PLAYABLE-1](#playable-1--7201280-reconstructed-mp4-without-paid-generation) | First playable Architecture C reconstructed MP4 at 720×1280 | Medium | Confirmed | **In-remediation** | Products (AVT) / Lane H |
| [DRESS-1](#dress-1--dress-this-shot-paid-swap-server-fetch-of-a-row-carried-url-retimed-files) | "Dress this shot": paid swap per click, server fetch of a row-carried URL, retimed files on the song clock | Medium | Confirmed (design) | Open (new, Class C review pending) | Products (AVT) |
| [EDIT-1](#edit-1--cut-render-downloads-caller-signed-storage-urls) | Cut render downloads caller-signed storage URLs | Low | Confirmed | Open (mitigated; cost stays 0) | Products (AVT) |
| [WORKER-INPUT-1](#worker-input-1--the-studio-worker-downloads-files-from-avt-storage) | The Studio worker is handed signed files from AVT Storage and writes a take's sync from its own measurement | Low | Confirmed (design) | Mitigated, live (2026-12-09: all four Meditate takes measured through AVT, files verified; residuals below stay open) | Platform (AVT) |
| [WORKER-SUBJECT-1](#worker-subject-1--a-3d-subject-is-measured-on-the-worker-and-handed-back-to-it-per-shot) | The Studio worker measures a 3D subject from signed takes, the API stores it, and hands it back to the worker for a shot that asks | Low | Confirmed (design; one live run) | Open (live 9 Dec 2026, DoD met; the picture awaits his verdict) | Platform (AVT) |
| [WORKER-RENDER-1](#worker-render-1--a-per-shot-option-changes-how-the-set-is-cut-out) | A per-shot crane option (`soft_edge`) changes how the set's outline is drawn | Low | Confirmed | Mitigated (live 9 Dec 2026; DoD met; he has not judged the picture) | Platform (AVT) |
| [WORKER-FINISH-1](#worker-finish-1--the-crane-job-can-finish-its-own-render) | A per-shot crane option (`finish`) makes the worker composite, blur and grain the full render and upload that file as the review | Low | Confirmed | Mitigated (live 9 Dec 2026; DoD met; shown to Fendi, no verdict; a hairline on his outline at a 2x zoom is open) | Platform (AVT) |
| [WORKER-LOCK-1](#worker-lock-1--the-aim-lock-did-not-reach-the-picture-on-a-keyframed-move) | The crane's aim lock logged that it held him at the target while a keyframed move rendered unlocked; the fix takes the lens shift off its curves when a lock is on | Low | Confirmed | Mitigated (live 10 Dec 2026; DoD met) | Platform (AVT) |
| [WORKER-SONG-COPY-1](#worker-song-copy-1--a-crane-job-also-writes-a-copy-of-its-review-with-the-song-under-it) | Every crane job is handed the project's song (signed, read-only) and uploads a second file: its silent review's pictures, copied, with the song under them | Low | Confirmed (design) | Open (not yet run live) | Platform (AVT) |
| [MCP-UPLOAD-3](#mcp-upload-3--a-resumable-uploads-hash-is-the-uploaders-own) | A tus upload's sha256 is the uploader's own; finalize compares, and reads back only small objects | Low | Confirmed | Open (mitigated in code, PR #608) | Platform (AVT) |
| [SKILL-1](#skill-1--a-drafted-method-can-become-the-locked-standard-without-a-second-look) | A drafted method can become the locked standard without a second look | Medium | Confirmed | Mitigated in code (audit + Fendi approval; nine skills published before the gate stay published) | Products (AVT) |
| [STORE-5](#store-5--catalog-resumable-upload-and-locked-asset-delete) | Catalog, tus upload, locked-asset delete | Medium | Confirmed (design) | Open (in review; not deployed) | Platform (AVT) |
| [MCP-LIST-1](#mcp-list-1--shot-list-save-leaves-a-file-when-the-row-insert-fails) | Shot-list save can leave `vN.json` when the row insert fails | Low | Confirmed | Open (code fixed; SQL and `avt-mcp` redeploy still required) | Platform (AVT) |
| [STYLE-1](#style-1--style-learn-draft-is-not-a-finished-cut) | Style Learn draft is not a finished cut | Low | Confirmed (design) | Open (in review; not deployed) | Products (AVT) |
| [CAMMOVE-1](#cammove-1--camera-move-planner-describes-a-paid-fal-request-and-does-not-send-it) | Camera-move planner describes a paid fal request and does not send it | Low | Confirmed (design) | Open (not deployed) | Products (AVT) |
| [ALTER-1](#alter-1--alter-builds-a-paid-seedance-edit-of-his-take) | ALTER builds a paid Seedance edit that redraws him on a performance take; the face is cleared by his eye, not a number | Medium | Confirmed (one live draft) | Open (mitigated) | Products (AVT) |
| [RENDER-REMOTE-1](#render-remote-1--partnership-chunk-render-on-a-rented-vm-or-a-mac-studio) | Partnership chunk render can rent a GCP VM | Low | Confirmed (design) | Open (mitigated: dry-run default, confirm env, teardown; not deployed) | Products (AVT) |
| [SEC-7](#sec-7--an-encoded-dot-segment-passed-the-storage-owner-check) | Encoded `..` in a stored path passed the owner check and was signed as another user's file | High | Confirmed (logic and URL parser; not run live) | **Fixed in code** (PR #538); live per function as each is redeployed | Platform (AVT) |
| [SWITCHX-1](#switchx-1--beeble-switchx-lanes-uncapped-spend-footage-to-a-vendor-advisory-guards) | Beeble SwitchX lanes: no spend cap, advisory guards, his footage and matte sent to a vendor | Medium | Confirmed | Open (mitigated) | Products (AVT) |
| [MONTAGE-1](#montage-1--montage-shot-continuous-take-at-1080p-a-higher-uncapped-spend-per-call) | `montage-shot` continuous take at 1080p: one call can cost about 2.5 times the 720p ceiling, at a size never yet billed, with no server-side cap | Medium | Confirmed (design) | Open (moved 2026-11-27, PR #551) | Products (AVT) |

---

## GEMINI-STILL-1 — direct Google image billing and imported references

- **Severity:** High · **Confidence:** Confirmed design boundary · **Status:** In-remediation, draft code only (2026-10-11).
- **Owner:** AVT / Control Center. Requires architecture, product and security review before merge.
- Explicit `gemini-nano-banana-2.1` route calls CC's `image-providers-gemini-generate`; Google billing is independent of Higgsfield and Runway app/API credits. No fallback or automatic model substitution. Google key remains in CC as `Frost_Gemini`.
- AVT verifies project ownership, rejects anonymous callers, resolves reference IDs, and signs as the caller. Imported `prop-refs` files additionally require `<caller uid>/<filename>` with no nested or encoded paths. CC independently permits only the fixed AVT signed-storage host, allowed buckets, owner prefix and matching project folder; redirects and arbitrary remote URLs are refused. No signed links or image payloads enter logs.
- A queued, owned `provider=gemini` job is atomically claimed before submission. One candidate, no automatic retry, token/byte limits and a conservative list-rate cost gate. Timeout or lost response is possibly billed; invoice amount stays null. This is not a durable Google-side idempotency guarantee: a crash requires manual reconciliation, and an explicitly new job is a new spend decision.
- Unit and mocked-integration tests cover ownership, reference scope, replay and failure handling. `scripts/qa/gemini_storage_rls.mjs` accompanies the change for real two-owner/anonymous storage checks. **Not run:** requires existing disposable test identities/objects. Existing RISK-001 is not declared fixed, and this PR does not change RLS policies. Do not promote the route before the security reviewer resolves the live/storage test result.
- Provider-live, real-media fidelity, model access, billing and deployment smoke remain unverified. See `docs/handoffs/GEMINI_STILLS_2026-10-11.md` for exact verification steps.
- **2026-10-12 validation run** (`docs/handoffs/GEMINI_VALIDATION_2026-10-12.md`): route live after CC #48–#52 (v1beta, `imageConfig`); model access and funded generation VERIFIED (7 images). **Open, blocking:** CC worker memory limit killed 4 of 11 paid submissions after Google answered (11.3 MB answers for a 3.1 MB image) — images lost, likely billed. **Open:** storage isolation FAIL — SEC-4 `*_open_test` and `single_tenant_storage` still grant anon/any-user access to `prop-refs` and `project-references` (live RLS simulation).

## RISK-001 — Anonymous RLS / bucket exposure

- **Severity:** Critical · **Confidence:** Confirmed · **Status:** In-remediation
  (**Part A tables applied 2026-08-27** via Lovable SQL — owner-scoped RLS restored
  on `artists`, `character_features`, `location_library`, `prop_library`,
  `artist_looks`. Live inventory confirmed the drop list: `*_anon_all`,
  `*_open_test`, `single_tenant_all`. Go/no-go: 1 durable owner
  `3ca10935-…`, 0 table rows would strand. **`look-composites` bucket still
  open** until Part B policy — copy+checksum and `artist_looks` ref-switch
  already done.) ·
  **Owner:** Platform / Products (AVT)
- **Measured 2026-10-03 (read-only triage of the Lovable scan, 61 entries):** the open
  surface is wider than the five tables and one bucket described here — `*_open_test`
  is live on **30 tables** (incl. `video_projects`, `shots`, `project_assets`,
  `provider_jobs`), `single_tenant_all` on 22 of them, open/anonymous policies on
  **all 12 buckets**, and the app signs every visitor in anonymously. No foreign rows
  found. Nothing was changed. Evidence, classes and a fix order:
  [`docs/security/SECURITY_TRIAGE_2026-10-03.md`](docs/security/SECURITY_TRIAGE_2026-10-03.md).
- **Summary:** Any anonymous (`anon`) caller can read, write, and delete real user
  data across several core tables and the `look-composites` storage bucket.
- **Root cause:** Migration `supabase/migrations/20260523171003_541284ed-e697-4b53-9f4a-3b39b5a76fb9.sql`
  (dated **2026-05-23**, header: *"DEV ONLY … Revert before production"*) dropped the
  owner-scoped policies and created `FOR ALL TO anon, authenticated USING (true)
  WITH CHECK (true)` on `public.artists`, `public.character_features`,
  `public.location_library`, `public.prop_library`, `public.artist_looks`, and opened
  the **`look-composites`** bucket to `anon` for `SELECT / INSERT / UPDATE / DELETE`.
  **No subsequent migration reverts it.** The 2026-08-06 live audit further found
  **out-of-band `*_open_test` and `single_tenant_all` policies** on all five tables
  (not present as committed migrations) — the live surface is *more* open than the
  culprit migration; the revert must drop these too.
- **Impact:** Full loss of per-user isolation on identity/wardrobe data + rendered
  composites: cross-tenant read, tamper, and delete by an unauthenticated client.
- **Definition of Done:** an `anon` client **cannot read or write any protected row
  or object** — the five tables and the `look-composites` bucket are back to
  owner-scoped RLS, and the dev-only migration is reverted by a paired migration.
- **Apply gate (added 2026-08-06):** the live identity audit classifies this **Tier 3
  — High (widespread UID drift)**: one logical operator's data is split across 21 owner
  identities (1 durable + 20 anonymous). Applying the revert *before* consolidating
  identity would strand ~90–95% of the operator's own data. **Decision: ⚠ Apply after
  identity stabilization.** Consolidate legacy anon UIDs into the durable account
  first; never re-open RLS to compensate.
- **Validation:** **RLS integration tests** that drive an `anon` Supabase client and
  assert denial on each affected table + the bucket (currently-empty test category —
  see [`docs/TEST_TAXONOMY.md`](docs/TEST_TAXONOMY.md)).
- **Remediation ownership:** handled as a **forensic report + targeted revert
  migration**; this register tracks status only. **Do not "fix" it in docs.**

---

## RISK-002 — Identity + storage-ownership architecture

- **Severity:** High · **Confidence:** Confirmed · **Status:** Open · **Owner:** Platform (AVT)
- **Redefinition (2026-08-08):** RISK-002 is **no longer just database identity
  durability** — it is an **identity + storage-ownership architecture** issue. Ownership
  is encoded in **two** coupled places: (a) `user_id` columns in Postgres, and (b) the
  **first path segment of storage object keys** (`{uid}/…`) across *every* user bucket,
  whose RLS authorizes on `(storage.foldername(name))[1] = auth.uid()::text`. Because
  files are keyed by a **disposable anonymous UID**, a DB-only identity fix (like the
  2026-08-08 consolidation) re-owns rows but **leaves the files stranded** under dead
  UID prefixes. **Any future identity fix must not leave storage permanently coupled to
  anonymous UIDs** — it must either preserve `auth.uid()` (anonymous→authenticated
  *upgrade*, so paths stay valid) or carry a storage re-key as a first-class part of the
  migration. Per-bucket strands are now tracked as STOR-1…STOR-4 below.
- **Not a blocker for PR #17.** RISK-002 is the *long-term* identity+storage architecture.
  The *short-term* gate on PR #17 is the one-time consolidation described in RISK-001's
  apply gate and in the Identity Health Report — that consolidation (DB) **plus** the
  per-bucket storage re-key (STOR-*), not this roadmap, is what unblocks the RLS restore.
- **Summary:** AVT identity is an **anonymous, per-device `auth.uid()`** persisted only
  in the browser's `localStorage` (`supabase.auth.signInAnonymously()`,
  `src/routes/__root.tsx`). There is no durable account binding for the operator's
  work: clearing cache, switching browsers/devices, or an expired anon session mints a
  **new** `auth.uid()` that no longer owns the rows **or the storage paths** created
  under the old one. Today the open RLS (RISK-001) masks this by showing every session
  all rows/objects; once RLS is restored, drifted identity surfaces as apparent data
  loss **and unreadable files**.
- **Evidence (2026-08-06 live audit,
  [`docs/security/RISK-001/IDENTITY_HEALTH_REPORT.md`](docs/security/RISK-001/IDENTITY_HEALTH_REPORT.md)):**
  208 auth users, **207 anonymous / 1 durable**; one logical user's data fragmented
  across **21** owner identities; overall identity-durability health **26/100 (Poor)**;
  referential integrity clean (0 orphans / 0 NULL owners / 0 dangling refs).
- **Open questions to answer next milestone (the RISK-002 roadmap):**
  1. What happens when a user **clears browser cache / `localStorage`** — is their work
     recoverable, and how?
  2. What happens when a user **changes devices or browsers** — how does the same human
     reach the data they created elsewhere?
  3. What happens when the **anonymous session expires / is not refreshed**?
  4. How does a user **recover ownership** of projects created under a prior anon UID?
  5. How do we **migrate** the existing 20 legacy anon identities to durable ownership
     without data loss (the one-time consolidation), and prevent new drift?
- **Intended direction (to be ratified):** transition from anonymous per-device identity
  to **durable identity via an anonymous→authenticated *upgrade path*** — link each
  anonymous session to a permanent credential (email / OAuth) using Supabase identity
  linking, which **preserves `auth.uid()`** so existing rows stay owned, and adds
  cross-device account recovery without forcing sign-in friction on first touch.
  See the Identity Health Report §5 for the full rationale and the alternatives
  considered (continue-anonymous-for-beta / mandatory-sign-in / device-binding+recovery
  / hybrid).
- **DoD (target):** a durable identity model is in place; a user can recover their work
  after cache-clear / device-change; no new per-device UID drift is created; the legacy
  anon UIDs are consolidated; and RLS remains owner-scoped throughout (identity is fixed
  **with** the auth model, never by weakening RLS).

---

## Storage-ownership risks (path-prefix-encoded buckets)

> Discovered 2026-08-08 during RISK-001 Part B. Every user bucket keys objects as
> `{uid}/…` and authorizes via `(storage.foldername(name))[1] = auth.uid()::text`.
> Legacy anonymous UIDs therefore strand objects exactly as `look-composites` did.
> **Cross-cutting rule — no owner-scoped bucket policy is tightened until that bucket
> completes its own inventory + verified re-key** (copy → checksum → reference-update →
> readable-as-durable-account), mirroring the `look-composites` Part-B process. Object
> counts are the live read-only measurement; prefix keying scheme (`user_id` vs
> `artist_id` vs `project_id`) must be confirmed per bucket before its re-key.

### STOR-1 — `look-composites` UID-path strand

- **Severity:** Critical · **Confidence:** Confirmed · **Status:** In-remediation · **Owner:** Platform (AVT)
- **Summary:** 363 legacy-era objects, **314 under 15 legacy anon-UID prefixes** (49 already durable). This is the bucket in RISK-001's DoD.
- **Progress:** Part-B **Phase 1 (copy + checksum) COMPLETE** — 313/313 in-scope copied & sha256-verified. **Phase B `artist_looks` ref-switch COMPLETE** (156 rows, 0 legacy paths remaining in that table). **Bucket policy still open** (anon `look_composites_anon_*` + `look-composites_open_test` still live — Part B policy, not this apply). 1 held object (`864088d5…`). See [`STORAGE_REKEY_PHASE_B_RECONCILIATION.md`](docs/security/RISK-001/STORAGE_REKEY_PHASE_B_RECONCILIATION.md).
- **DoD:** 285 `artist_looks` references switched to target paths and reconciled to 0 legacy prefixes; all 313 readable as the durable account; **then** bucket policy tightened; legacy originals deleted only in a later gate.

### STOR-2 — `project-references` UID-path strand

- **Severity:** High · **Confidence:** Confirmed · **Status:** Open (inventory pending) · **Owner:** Platform (AVT)
- **Summary:** 46 objects, **45 under 7 legacy anon-UID prefixes**, only 1 durable. Referenced by `provider_jobs.*_payload_json`, `project_assets.file_url`/`metadata_json` (signed URLs + bare paths). Includes `hero-frames/…` sub-paths (see STOR-4 note).
- **DoD:** inventory + manifest + collision + reference map, then copy→verify→ref-switch like STOR-1, before any `project-references` policy tightening.

### STOR-3 — `project-clips` UID-path strand

- **Severity:** High · **Confidence:** Confirmed · **Status:** Open (inventory pending) · **Owner:** Platform (AVT)
- **Summary:** 46 objects, **39 under 9 legacy anon-UID prefixes**, 7 durable. Video clip artifacts — larger per-object; re-key must budget for size and any signed-URL caches held by in-flight render jobs.
- **DoD:** own inventory + verified re-key before policy tightening.

### STOR-4 — Other UID-path-encoded buckets (+ named-unconfirmed)

- **Severity:** High · **Confidence:** Confirmed · **Status:** Open (inventory pending) · **Owner:** Platform (AVT)
- **Summary (live counts, objects under legacy anon-UID prefixes / total):**
  `wardrobe-refs` 6/17 · `style-references` 47/47 *(keyed by `artist_id` `8d4a4d22`=Fendi Frost, which is target-owned — confirm keying scheme; may be mis-flagged)* · `project-exports` 9/9 · `product-assets` 7/7 · `artist-assets` 2/70.
- **Named in remediation scope but NOT confirmed populated:** `hero-frames` and `face-reference` returned empty on probe (the Storage `list` endpoint returns `[]` — not 404 — for non-existent buckets, so their existence is **unconfirmed**; `hero-frames` content actually appears as a folder *inside* `look-composites`/`project-references`). Confirm with a service-role bucket list before assuming coverage.
- **DoD:** per-bucket inventory confirming keying scheme + object counts; verified re-key for any bucket that is genuinely `user_id`-path-encoded; **no** owner-scoped policy tightening on any of these until each is individually cleared.

---

## SEC-2 — Unauthenticated training endpoint

- **Severity:** High · **Confidence:** Likely · **Status:** Open · **Owner:** Platform (AVT)
- **Summary:** A training/ingest edge path appears reachable without verifying caller
  identity, allowing unauthenticated invocation (data access and/or provider spend).
- **Pointer:** forensic detail to be recorded in [`docs/audit_pre_api.md`](docs/audit_pre_api.md);
  maps to threat **T2** in `SECURITY.md` §5.
- **DoD (target):** every training/ingest edge function verifies the caller's JWT and
  ownership before acting; no anonymous trigger of training or spend.

---

## SEC-3 — LoRA / asset poisoning

- **Severity:** High · **Confidence:** Suspected · **Status:** Open · **Owner:** Products (AVT)
- **Summary:** Attacker-supplied training images or reference assets could corrupt
  identity LoRAs or inject unwanted content into the pipeline.
- **Pointer:** [`docs/audit_pre_api.md`](docs/audit_pre_api.md); threat **T3** in
  `SECURITY.md` §5.
- **DoD (target):** asset/LoRA ingestion is authenticated, provenance-checked, and
  validated before it can influence a model.

---

## ARCH-1 — Lane A propagation inert

- **Severity:** Medium · **Confidence:** Confirmed · **Status:** Open · **Owner:** Products (AVT)
- **Summary:** The optical-flow propagation engine in `wardrobe-video-propagate-proxy`
  (`supabase/functions/_shared/propagation.ts`) is deliberately **disabled** — Fal
  hosts no dense-flow/warp endpoint, so the LOCKED architecture's propagation step
  has no production implementation. The gap is currently filled only by a **research
  prototype** (warp worker, PR #15), which is **not** invocable in prod.
- **Pointer:** [`docs/VIDEO_SWAP_ARCHITECTURE.md`](docs/VIDEO_SWAP_ARCHITECTURE.md);
  warp-worker reclassification (PR #15).
- **DoD (target):** a production propagation path exists (GPU worker w/ RAFT+SAM,
  wired into the app/CI) or the lane is explicitly descoped.

---

## SEC-6 — The edit-render worker ran any signed-in visitor's job, command line included

- **Severity:** Critical · **Confidence:** Confirmed (traced and probed by an independent security review, 19 Nov 2026; the live policy and claim function read the same day) · **Status:** Mitigated at the database 2026-11-19 (SQL applied in Lovable, `box` given its owner, a second account's row shown not to be claimed); open for the items under "Not fixed here" · **Owner:** Platform (AVT) · **Opened:** 2026-11-19
- **Summary:** `claim_edit_render` handed the oldest queued `edit_renders` row to whichever worker asked. The table's policy lets any signed-in user insert rows of their own (an anonymous sign-in is a signed-in user; anonymous sign-in is live). The edit runner (`scripts/edit-render/encode.mjs`) executes `plan.argv` from the row when the plan lists no media, behind a word blocklist only. So a visitor could have the always-on worker `box` run a command line of their choosing, as that machine's user, since 18 Oct 2026. `edit_renders` held three rows on 19 Nov, all the owner's and all complete: no sign of use, which is not proof of none (a row can be deleted by the user who wrote it).
- **Fix (PR #512):** a worker belongs to an account (`edit_render_workers.owner_user_id`, service role only, set by hand in Lovable) and both claim functions hand it that account's rows alone; the worker API checks it again at claim and at complete and checks the project is that account's; a worker says which job kinds it takes; a claimed job carries the worker row's id. Until the SQL is applied the redeployed API still refuses an anonymous account's row.
- **Not fixed here:** the edit runner still executes a command line from the plan of the OWNER's own rows. The right end state is that the worker API rebuilds the plan from the sequence at claim (`planForSequence`) and the runner takes no `argv` from a row at all. The worker `box` runs whatever checkout it was started from; its host is not reachable from the repo.
- **Applied 2026-11-19 ≈23:48 UTC** (Lovable `query_database`, on the director's "Yes, apply it" in chat): `20261120100000_putback_job_kind.sql`, then `box`'s `owner_user_id` set by hand. VERIFIED in the same editor by a test that was rolled back: a queued edit row of a second account was claimed 0 times by `claim_edit_render`, 0 by `claim_edit_render_kinds` for the owner and 0 with no owner; the owner's own queued row was claimed once. The table's policy is unchanged; both claim functions are `security definer`, `search_path = public, pg_temp`, executable by the service role only.
- **DoD:** ~~SQL applied and `box`'s owner set~~ done; ~~a row written by a second account is shown not to be claimed~~ done; `edit-render-worker-api` redeployed from the merged PR #512 (the second check at the door); the runner no longer takes `argv` from a row.

---

## APP-CACHE-1 — The page's data cache was dropped every time the tab came back into view

- **Severity:** High (wrong picture of the project on screen; a director acts on what the page shows) · **Confidence:** the library path is VERIFIED by reading `@supabase/auth-js` 2.105.4 (`_onVisibilityChanged` → `_recoverAndRefresh` → `SIGNED_IN`); the stale read is VERIFIED in `src/lib/queries/variations.refresh.test.ts`; the failure in the live app is OBSERVED by the author with a request log, 9 Dec 2026 (the write and a read of the project row in the same millisecond, the read answered with the old video, no second read) · **Status:** Fixed in PR #621; live after Lovable Publish.
- **Summary:** `src/routes/__root.tsx` called `queryClient.clear()` on every `SIGNED_IN`, `SIGNED_OUT` and `USER_UPDATED`. With a valid session that is not near its expiry, Supabase sends `SIGNED_IN` each time the tab is shown again, not only at a sign-in (near expiry it sends `TOKEN_REFRESHED`). A cleared cache removes every query while the components on screen keep reading the removed ones, so a later refresh reaches nothing: after switching tabs and coming back, a change did not show until a reload. Seen on Meditate: the switcher said "Now working in The hall fight", the write had happened, and the board stayed on the other video. A second, smaller fault made that case certain: a read of the project row started in the same instant as the write, and the refresh asked for after the write was folded into that older read.
- **Fix:** the cache is dropped when the person changes and only then (`src/lib/authIdentity.ts`: signed out, an anonymous session and a durable account are three identities; another user id is another identity; a first event that is not the opening session still drops it; after the first event the event's name is not read). The last person seen is kept per cache, outside the layout, so a layout that mounts again still compares against them. When the cache is dropped the app shell is mounted afresh (`cacheEpoch`), because a cleared cache does not detach the readers already on screen; before this change those readers could go on showing the last person's rows until they re-rendered. The storyboard's remembered signed media links are dropped with it (`forgetSignedLinks`). After the working video changes (switch, new video, duplicate), the older read of the project row is stopped before the refresh (`refreshAfterSwitch`).
- **What the fix must keep:** rows fetched as one person are not kept for the next. A sign-out, a sign-in after it, another account, an anonymous session becoming a durable account, and any event that carries another person or no one each still drop the cache and remount the shell (tests in `src/lib/authIdentity.test.ts` cover the decision; the wiring in `__root.tsx` has no test of its own).
- **Not covered:** other writers that refresh right after a write could meet the same fold-into-an-older-read case when their row has never been read. That needs a first read still in flight at the moment of the write, which is rare now that the cache is no longer dropped under the page. No sweep of them was done.

---

## ARCH-2 — The proven put-back, matte and light-match methods run only as offline scripts

- **Severity:** High (money and time, not data) · **Confidence:** Confirmed · **Status:** Open (design proposed, slice a coded on a draft branch, nothing live) · **Owner:** Products (AVT) · **Opened:** 2026-11-19
- **Summary:** The face-preserving put-back (`scripts/edit/body_only_swap.py`), the matte repair and stability
  check, the measured light match and the four face checks exist only as offline Python. An agent working in the
  app cannot finish a clothing swap there, so it improvises. Measured cost across YSL, Hyenas and Partnership:
  about $146 of swap spend thrown away, about $46 of it against a note that already existed
  ([`docs/audit/METHODS_ACCOUNTING_2026-11.md`](docs/audit/METHODS_ACCOUNTING_2026-11.md) §3). `CLAUDE.md`
  ("Integration gap") and four recipe pages have named the gap since 18 Oct.
- **What the fix adds, and its own risk:** a worker that runs Python on rows of `edit_renders`. With SEC-4 open any
  visitor can insert such a row, so the job is a closed preset plus two asset ids, the script path is fixed,
  inputs are resolved and signed server-side for the job's own user and project, and a put-back is handed only to a
  worker that user registered ([`docs/design/DRESS_AND_PLACE_PIPELINE_2026-11.md`](docs/design/DRESS_AND_PLACE_PIPELINE_2026-11.md) §5).
- **Also found:** neither November migration is applied (STORE-5), so the put-back's SQL is self-contained; the
  job table's policy admits only rows tied to an edit sequence, so a put-back is queued and read through two
  functions of its own; the worker `box` is alive and polling but has claimed nothing since 18 Oct 2026; and SEC-6.
- **Also offline-only (2026-11-25):** the lens look and shoot guide (`scripts/edit/lens_look.py`,
  `shoot_guide.py`; `docs/recipes/LENS_LOOK.md`). Before `lens_look.py` is ever run by a worker on rows of
  `edit_renders`, its inputs must be server-resolved file paths, never row-carried strings: today it accepts only
  local files (absolute paths, `-protocol_whitelist file`) because the operator supplies them.
- **Pointer:** `docs/handoffs/HANDOFF_AVT_BUILT_IN_METHODS_2026-11-19.md` §4; the design note above.
- **DoD (target):** a put-back queued from the app or the MCP runs on a registered worker, files a clip only with
  proof 0 recorded on the asset, the c033 fixture reproduces through it, a whole-frame Dress output cannot be made a
  shot's primary without that proof, and `CLAUDE.md`'s "Integration gap" paragraph is gone.

---

## OPS-1 — No CI gate

- **Severity:** Medium · **Confidence:** Confirmed · **Status:** Open · **Owner:** Platform (AVT)
- **Summary:** No CI workflow runs the test suite on push/PR; a red suite does not
  block merge, and empty test categories (provider-live, real-media, deploy-smoke,
  RLS integration) stay silently empty.
- **Pointer:** [`docs/TEST_TAXONOMY.md`](docs/TEST_TAXONOMY.md) ("No CI gates these").
- **DoD (target):** CI runs the categorized suite (+ RLS integration tests once they
  exist) and blocks merge on failure.

---

## OPS-2 — No job reaper

- **Severity:** Medium · **Confidence:** Likely · **Status:** Open · **Owner:** Platform (AVT)
- **Summary:** No reaper/watchdog reliably reclaims stuck or orphaned async jobs
  (frame swaps, propagation chunks, provider polls), risking wedged state and wasted
  spend. Per-op watchdogs exist for specific flows but there is no general reaper.
- **Pointer:** to be detailed in the audit report / ops notes.
- **DoD (target):** a durable reaper transitions stale jobs to a terminal state with
  retry/resume, covering every long-running edge op.

---

## REL-1 — PR #16 compat gate

- **Severity:** Low · **Confidence:** Confirmed · **Status:** **Closed** · **Owner:** Products (AVT)
- **Summary:** The versioned video-preflight **compatibility** gate (media
  compatibility, asset-authoritative master metadata) landed via **PR #19**
  (`b964c67`, merged 2026-08-18), which superseded unmerged PR #16. The 10-bit
  factor in `assessProcessingCompatibility` was already correct; it was starved
  because `extractVideoMeta` did not read nested `media.format.pixel_format`.
  That feed is the remaining preflight parser fix (this landing queue / original
  PR #26).
- **Pointer:** PR #19 / `supabase/functions/_shared/videoPreflight.ts`; parser
  expansion in `_shared/frameExtract.ts`.
- **DoD:** met — gate merged; parser now maps Fal `media.format` into the
  existing 10-bit factor. HDR tags remain absent from this probe and are not
  inferred from `Main 10`.

---

## REL-2 — Lane C notes copy vs product temporal tracking flag

- **Severity:** Low · **Confidence:** Confirmed · **Status:** Open (docs-only YELLOW) · **Owner:** Products (AVT) / **Lane C**
- **Summary:** Product Hero Frame `ARCHITECTURE_C_V2_REPAIR.temporalTrackingEnabled` is **true** (PR #91 / #95). Lane C `TEMPORAL_LIVE_DEPLOY_NOTES.heroFrameOwnerFlip.current` remains **false**, and `src/lib/temporal/livePrep.test.ts` locks that notes field to false (collision policy: Lane C does not own the Hero Frame flag). Still-repair **edge mirror** of the flag is independently **false** (intentional — `architecture-c-still-repair-proxy` 500 guard). Auth/dispatch does **not** read the notes field; it uses `TEMPORAL_LIVE_ACTIVATION_ARMED` + product flag + `explicitArm`. This is copy/docs drift, not a click-smoke regression.
- **Pointer:** [`docs/regression/OWNERSHIP.md`](docs/regression/OWNERSHIP.md); [`docs/regression/SPRINT2_LANE_R_REPORT.md`](docs/regression/SPRINT2_LANE_R_REPORT.md); [`src/lib/temporal/livePrep.ts`](src/lib/temporal/livePrep.ts) (`heroFrameOwnerFlip.current`); [`src/lib/heroFrame/architectureCStillRepair.ts`](src/lib/heroFrame/architectureCStillRepair.ts).
- **DoD (target):** Lane C updates the notes copy (and Deno vendor) after ChatGPT YELLOW if they want docs parity — **or** explicitly documents that `current` means "Lane C did not flip the flag" rather than "product tracking is off." Lane R must **not** edit `livePrep.ts`.
- **Not this:** still-repair edge `temporalTrackingEnabled: false` stays; do not flip that mirror from this risk.

---

## VOICE-1 — Grok Voice Director spend surface

- **Severity:** Medium · **Confidence:** Likely · **Status:** Open · **Owner:** Products (AVT)
- **Summary:** Phase 1 Voice Director (`grok-voice-director-proxy`) adds a new
  xAI spend path (STT + Grok text + TTS) and a microphone surface. A stolen
  user JWT can burn voice budget. A leaked xAI hop must not be able to mutate
  AVT (Phase 1 is read-only). Transcripts must not be stored.
- **Pointer:** `docs/ux/brief_for_chatgpt_voice_director.md`;
  `supabase/functions/grok-voice-director-proxy/index.ts`.
- **Mitigations in prototype:** JWT + project ownership, origin allowlist,
  per-user turn budget, no writes, no transcript bucket, key stays on the edge.
- **Product authorization:** 2026-08-27 — landed as a kill-test (read-only tools
  only). Kill the feature if it is not used to ask “what happens after the second
  chorus?”
- **Open follow-ups (if the kill-test lives):** CSP tighten, Durable Objects
  for rate-limit consistency, session budget visible in the UI.
- **DoD (target):** kill the feature, or keep it with the mitigations above plus
  a visible session budget.

---

## PIPELINE-1 — Orchestration scaffolding is not a durable queue

- **Severity:** Medium · **Confidence:** Confirmed · **Status:** Open · **Owner:** Products (AVT) / Lane G
- **Summary:** Lane G (#51 / G2 #109) adds an in-process pipeline state machine
  (`src/lib/pipeline`) with G2 lifecycle (`queued/running/passed/failed/blocked/retryable`),
  artifacts, provenance, stage version, consumed evaluator result, retry reason,
  kind-based handoff, and an unattended runner. It persists as a JSON document
  (`metadata_json.pipeline_run`, contract 1.1.0) only.
  There is still no durable worker, watchdog, or reaper. A browser tab close or
  edge isolate eviction can leave a run mid-stage. This does **not** close
  [OPS-2](#ops-2--no-job-reaper). G2 does not own MP4 encode (Lane H) or eval metrics (Lane E2).
- **Pointer:** [`docs/PIPELINE_PRODUCT_OS.md`](docs/PIPELINE_PRODUCT_OS.md);
  [`docs/PIPELINE_G2_UNATTENDED.md`](docs/PIPELINE_G2_UNATTENDED.md);
  `src/lib/pipeline/`.
- **Mitigations in scaffolding:** explicit statuses; import-from-lane resume;
  retry classification that refuses `needs_transcode` / missing inputs; generation
  is import-only (no paid Grok from this lane).
- **DoD (target):** a Lovable-managed durable `pipeline_runs` record + worker
  that resumes from last succeeded stage, plus a reaper that terminals stale
  `running`/`retrying` rows (joint with OPS-2). Class C sign-off required.

---

## SLEEVE-1 — Visible-upper-arm only must not be read as armhole→cuff

- **Severity:** Medium · **Confidence:** Confirmed · **Status:** Open · **Owner:** Products (AVT) / Lane B
- **Summary:** Live `sleeve_panel` now paints through Lane B
  (`architecture_c_sleeve_still_1c`) on the Architecture C still path. Stage 1a
  (`fde270bf`) was NOT CLEARED 5/6 on FAIL #6 (cream/white fill). Stage 1b
  (`a4dc7f47`) was NOT CLEARED 5/6: left navy-ward PASS, right cream-majority
  warp over the already-dark V2 ring (luma 134→158). Live 1c (`fdb86b18`) is
  **CLEARED 6/6** — both visible quads drop luma navy-ward. The canonical pose is
  crossed arms for the entire clip. A geometry pass proves **visible upper-arm**
  repair only.
  `hiddenShoulderToCuffValidated` is always `false`. Treating a READY sleeve still
  as full armhole→cuff (or turning on temporal tracking) is a misread of the
  contract.
- **Pointer:** [`docs/sleeve-panel/SLEEVE_PANEL_MASK_GEOMETRY_CONTRACT.md`](docs/sleeve-panel/SLEEVE_PANEL_MASK_GEOMETRY_CONTRACT.md);
  [`docs/sleeve-panel/LANE_B_SLEEVE_STILL_LIVE_WIRING.md`](docs/sleeve-panel/LANE_B_SLEEVE_STILL_LIVE_WIRING.md);
  live score [`docs/sleeve-panel/LANE_B_SLEEVE_STILL_1A_LIVE_RESULT_2026-09-15.md`](docs/sleeve-panel/LANE_B_SLEEVE_STILL_1A_LIVE_RESULT_2026-09-15.md);
  live score [`docs/sleeve-panel/LANE_B_SLEEVE_STILL_1B_LIVE_RESULT_2026-09-15.md`](docs/sleeve-panel/LANE_B_SLEEVE_STILL_1B_LIVE_RESULT_2026-09-15.md);
  live score [`docs/sleeve-panel/LANE_B_SLEEVE_STILL_1C_LIVE_RESULT_2026-09-16.md`](docs/sleeve-panel/LANE_B_SLEEVE_STILL_1C_LIVE_RESULT_2026-09-16.md).
- **Mitigations:** live mask rejects tall/hidden quads; chest band is a reserved
  do-not-paint slot; metadata always records `visible_geometry_only`.
- **DoD (target):** human review of one $0 sleeve still on `2aa1a44c` / `9ed83c01`
  before any temporal lane is enabled. Class C sign-off required to change the
  claim.
- **Live (2026-09-16):** 1c `fdb86b18` **CLEARED 6/6** — identity + geometry + C5/C11/chest reserved PASS; visible navy-ward PASS on **both** sides (left 202.24→39.93 navyLike 22730/22794; right 133.56→39.96 navyLike 11104/11139). 1a `fde270bf` and 1b `a4dc7f47` remain historical NOT CLEARED 5/6. Sleeve paint stays locked. Score: [`docs/sleeve-panel/LANE_B_SLEEVE_STILL_1C_LIVE_RESULT_2026-09-16.md`](docs/sleeve-panel/LANE_B_SLEEVE_STILL_1C_LIVE_RESULT_2026-09-16.md).
- **Live 1c (evidence PR #86):** asset `fdb86b18` **CLEARED 6/6** is the temporal prerequisite. See TEMPORAL-1 for the arm.

---

## TEMPORAL-1 — Live arm without Hero Frame tracking

- **Severity:** Medium · **Confidence:** Confirmed · **Status:** In-remediation · **Owner:** Products (AVT) / Hero Frame + Lane C
- **Summary:** `TEMPORAL_LIVE_ACTIVATION_ARMED` is `true` after chest 1m CLEARED 11/11 and sleeve 1c CLEARED 6/6. Isolated `temporal-propagate-proxy` is JWT-gated (`verify_jwt` + `getUser`), calls `authorizeTemporalEdgeRequest` then `propagateRepair`, and never calls Grok / Fal / CC. Hero Frame `ARCHITECTURE_C_V2_REPAIR.temporalTrackingEnabled` is now **true** (#90 / #91). Product dispatch sets `explicitArm: true`. Hero Frame §7 **Run temporal propagate** (#94 / PR #95) is gated on `canDispatch` / armed / tracking. **Live click smoke SUCCESS** 2026-09-15 ~19:51 America/Chicago after frontend Publish of PR #95: signed-in owner, one click, `Dispatched 3 job(s). paidCalls=false grokPerFrame=false.`, no 401, no paid generation, no asset IDs in the toast. Still-repair edge mirror stays **false** so `architecture-c-still-repair-proxy` does not 500; still-repair hard-stop copy is sanitized so it cannot claim `temporalTrackingEnabled=false` when the product flag is true.
- **Pointer:** [`docs/temporal/LIVE_CLICK_SMOKE_SUCCESS_2026-09-15.md`](docs/temporal/LIVE_CLICK_SMOKE_SUCCESS_2026-09-15.md); [`docs/temporal/LIVE_SMOKE.md`](docs/temporal/LIVE_SMOKE.md); [`docs/temporal/LIVE_PREP.md`](docs/temporal/LIVE_PREP.md); [`src/lib/heroFrame/temporalDispatch.ts`](src/lib/heroFrame/temporalDispatch.ts); [`src/lib/heroFrame/temporalRunControl.ts`](src/lib/heroFrame/temporalRunControl.ts); [`src/lib/temporal/livePrep.ts`](src/lib/temporal/livePrep.ts); [`supabase/functions/temporal-propagate-proxy/README.md`](supabase/functions/temporal-propagate-proxy/README.md).
- **DoD (target):** parent Lovable-redeploys **only** `temporal-propagate-proxy` (from #88); Hero Frame flag flip + §7 Run control are frontend-only (Publish); no still-repair edge redeploy; no per-frame Grok; no proxy-auth widen. **Click path:** SUCCESS (issue #96). Script `./scripts/temporal-live-smoke.sh` remains JWT-blocked on cloud VMs without `AVT_USER_ACCESS_TOKEN` (OPTIONS 200 / anon 401). **Not claimed:** live footage ingest / CLEARED. Reconstruct E2E $0 is recorded separately (RECONSTRUCT-1 / issue #100). **Notes-copy drift:** [REL-2](#rel-2--lane-c-notes-copy-vs-product-temporal-tracking-flag) (`heroFrameOwnerFlip.current=false` vs product tracking true) — owner Lane C; not an auth-path fail.
- **Mitigations:** compile-time arm + explicitArm; luma-only body caps; no service-role / CC secret on this function; still-repair edge flag remains false.

---

## TEMPORAL-2 — Full-clip video QA without raising proxy maxFrames

- **Severity:** Low · **Confidence:** Confirmed · **Status:** Monitoring · **Owner:** Products (AVT) / Lane C2
- **Summary:** Lane C2 (#107) scores the **full canonical clip duration** (master `76fe7438`, 241 frames @ 59.94 fps, keyframe index 47) in-lib via `propagateRepair`. Metrics: drift / flicker / coverage / occlusion continuity + SAM-3-shaped mask continuity (`sam3LiveFetch=false`). Authenticated `temporal-propagate-proxy` dispatch stays regression-locked (`paidCalls=false`, `grokPerFrame=false`, `explicitArm`, **`maxFrames=24`**). A 241-frame wire clip is rejected at parse. Click-smoke SUCCESS (#96) is unchanged. Does not reopen chest 1m / sleeve 1c paint. Does not ingest live 1080×1920 pixels.
- **Pointer:** [`docs/temporal/VIDEO_QA.md`](docs/temporal/VIDEO_QA.md); [`src/lib/temporal/qa/`](src/lib/temporal/qa/); [`src/lib/temporal/fullClipFixture.ts`](src/lib/temporal/fullClipFixture.ts).
- **DoD (target):** unit/fixture proofs on 241 frames; JSON evidence `temporal-video-qa-v1`; dispatch lock tests (5-frame smoke still works; 241-frame POST still refused). **YELLOW:** raising `maxFrames` or live native ingest is a shared-contract / Class C decision — not this lane.
- **Mitigations:** measurement-only modules; synthetic luma stand-in; yellow contracts named in the JSON; Lane E2 consumes the schema rather than this lane editing eval core.

---

## TEMPORAL-3 — Chunked proxy windows without raising maxFrames

- **Severity:** Low · **Confidence:** Confirmed · **Status:** Monitoring · **Owner:** Products (AVT) / Lane C2
- **Summary:** Follow-on #124. GREEN helper splits a clip into ≤24-frame overlap-1 windows, reindexes seed to local 0, dispatches via the existing in-lib `temporal-propagate-proxy` adapter (`explicitArm`, `paidCalls=false`), and stitches global metrics. `maxFrames` stays **24**. Stationary 241-frame stitch covers the canonical clip; a second synthetic spec (72 frames @ 24 fps) proves portability. **YELLOW:** each window re-paints CLEARED still quads (no carried mask on the wire), so translating overlap seams drop IoU — chunking is insufficient for translated-mask continuity. Escalation is a shared-contract wire field, not a cap raise. No Lovable edits.
- **Pointer:** [`docs/temporal/VIDEO_QA.md`](docs/temporal/VIDEO_QA.md); [`src/lib/temporal/qa/chunking.ts`](src/lib/temporal/qa/chunking.ts); [`src/lib/temporal/qa/chunkDispatch.ts`](src/lib/temporal/qa/chunkDispatch.ts).
- **DoD (target):** unit proofs that every window ≤24, 241-frame stitch covers the clip, second-clip spec runs, translating seam YELLOW is named, `maxFrames` unchanged.
- **Mitigations:** planner refuses `maxFrames > 24`; 241-frame single POST still rejected; yellow tokens in JSON.

---

## RECONSTRUCT-1 — Gate 4 wiring without live SAM-3 / new edge

- **Severity:** Medium · **Confidence:** Confirmed · **Status:** In-remediation (E2E $0 click **PASS 9/9** after PR #99 Publish; Lane D2 unique-RGB **720×1280 PASS 15/15** — issue #108; live `76fe7438` camera pixels / SAM-3 still not claimed) · **Owner:** Products (AVT) / Lane D
- **Summary:** Original-master live wiring (`RECONSTRUCT_LIVE_WIRING_ARMED = true`) composites CLEARED chest/sleeve stills + caller-supplied SAM-3 α + trusted temporal masks onto original master `76fe7438` via `reconstructOriginalMaster`. Dispatch / Hero Frame E2E still requires `explicitArm`. Hero Frame §7 **Run reconstruct E2E $0** (#98 / PR #99) POSTs `temporal-propagate-proxy` (`paidCalls=false`) then runs in-lib reconstruct + Lane E reconstruct-video eval. **Live click PASS** 2026-09-15 ~21:13 America/Chicago after frontend Publish of PR #99: signed-in owner, one click, `RECONSTRUCT-1 PASS 9/9 frames=5 paidCalls=false grokPerFrame=false.`, JSON `verdict=PASS` / `escalate=null` / `stillGoldensReopened=false`, no 401, no paid Grok. Lane D2 (#108) adds in-lib video QA on unique-RGB **720×1280** frames (8-frame native, 24-frame full-clip @ 24 fps, live-shaped 80×128 × 5 temporal jobs nearest-neighbor upsampled onto 720×1280 originals): **PASS 15/15**, `unauthorizedLeakCount=0`, Lane H MP4 provenance handoff without encoding. This lane does **not** fetch SAM-3 (`sam3-segment-proxy` / CC), does **not** add a JWT edge, and does **not** edit `logoComposite`, sleevePanel paint, or temporal authorize constants. A full inverted generated still cannot become the master when α === 0. Still goldens are not rescored.
- **Pointer:** [`docs/reconstruct/VIDEO_QA.md`](docs/reconstruct/VIDEO_QA.md); [`docs/reconstruct/video-qa/preservation-720x1280.json`](docs/reconstruct/video-qa/preservation-720x1280.json); [`docs/reconstruct/E2E_LIVE_SUCCESS_2026-09-15.md`](docs/reconstruct/E2E_LIVE_SUCCESS_2026-09-15.md); [`docs/reconstruct/E2E_LIVE.md`](docs/reconstruct/E2E_LIVE.md); [`docs/reconstruct/LIVE_WIRING.md`](docs/reconstruct/LIVE_WIRING.md); [`docs/LANE_D_ORIGINAL_MASTER_RECONSTRUCTION.md`](docs/LANE_D_ORIGINAL_MASTER_RECONSTRUCTION.md); [`docs/regression/REAL_MEDIA_LOCKS.md`](docs/regression/REAL_MEDIA_LOCKS.md); `src/lib/reconstruct/`; `src/lib/eval/reconstructVideoEvaluator.ts`.
- **DoD (target):** parent merges + Lovable frontend **Publish**; signed-in owner clicks **Run reconstruct E2E $0** on Hero Frame §7; capture PASS JSON (`paidCalls=false`). **Click path:** PASS 9/9 (issue #100). **D2 unique-RGB 720×1280:** PASS 15/15 (issue #108). Live camera ingest of `76fe7438` and live SAM-3 remain **not claimed** (later Class C; Lane R real-media placeholders stay **UNCLAIMED** — [`docs/regression/REAL_MEDIA_LOCKS.md`](docs/regression/REAL_MEDIA_LOCKS.md)). Lane H owns MP4 encode; reconstruct emits frame-RGBA + provenance only. Lane G may later bind `dispatchOriginalMasterReconstruct` after a human `masterCompositeAuthorized` review. Playable MP4 is Lane H / issue [#111](https://github.com/fendifrost-dot/ai-video-tool/issues/111).
- **Mitigations:** isolated module; `$0` fixtures; untrusted temporal frames ignored; no edge redeploy; `sam3.liveFetch` is always `false`; video eval never calls chest 11/11 / sleeve 6/6.

---

## PLAYABLE-1 — 720×1280 reconstructed MP4 without paid generation

- **Severity:** Medium · **Confidence:** Confirmed · **Status:** In-remediation · **Owner:** Products (AVT) / Lane H
- **Summary:** Isolated `src/lib/reconstruct/playable/**` composes the Architecture C 3.0 s window (72 frames @ 24 fps) at **720×1280**. Intended SAM-3 is Stage 1h evidence (`liveFetch=false`; size mismatch fails closed). Full-clip temporal **chunks ≤ `temporal-propagate-proxy` maxFrames=24** and stitches reconstruct (does not raise the cap; YELLOW `edge_max_frames_24_vs_canonical_241` stays). ffmpeg writes a playable H.264 MP4. After E2 PR #116, H calls `evaluateVideoQa(videoQaInputFromReconstructE2e(e2e, mp4))` and persists `videoQaReportToJson`. Encode-first `frames:[]` is INCOMPLETE (`awaiting decoded_frames`); `blockingArtifactProducer` is always false. **H-owned decode:** `decodeMp4.ts` (node/ffmpeg, PR #132) and `decodeMp4Browser.ts` (WebCodecs, PR #133) feed `evaluatePlayableVideoQa({ decodedFrames })` so E2 can score `frames>0` off the committed gate MP4. Node/tests can score the full 72-frame file. **Live WebCodecs default is now 72** (`LIVE_PLAYABLE_DECODE_MAX_FRAMES = CANONICAL_CLIP_FRAME_COUNT`); abort/OOM/timeout keep a partial sample or step 24→8 — never the 8-frame UI compose, never a false FAIL. Missing WebCodecs/bytes stay encode-first INCOMPLETE. Hero Frame §7 **Export playable reconstruct $0** still **composes** an 8-frame window. **Live re-verify (PASS sample):** 2026-09-16 ~2:05 AM America/Chicago after PR #133 merge `7dc04ad` + Lovable frontend Publish: verbatim toast `… PASS 3/9 fail=0 skip=6 frames=8 mp4=produced … browserDecode=webcodecs 720×1280 liveSample maxFrames=8 of source=72 …`. **Claimed after Publish of the 72-frame default:** `frames=72` `fullDecode frames=72 source=72` (or documented fallback / INCOMPLETE). Gate MP4 sha256 `71f54599be288a7359b125f8f3acec14f3ec4d7b444bc79500712fec99d6029b` unchanged. No Grok, no new edge, no paint edits.
- **Pointer:** [`docs/reconstruct/PLAYABLE_EXPORT_LIVE_PASS_2026-09-16.md`](docs/reconstruct/PLAYABLE_EXPORT_LIVE_PASS_2026-09-16.md); [`docs/reconstruct/PLAYABLE_BROWSER_DECODE.md`](docs/reconstruct/PLAYABLE_BROWSER_DECODE.md); [`docs/reconstruct/PLAYABLE_DECODE.md`](docs/reconstruct/PLAYABLE_DECODE.md); [`docs/reconstruct/PLAYABLE_EXPORT_LIVE_INCOMPLETE_2026-09-16.md`](docs/reconstruct/PLAYABLE_EXPORT_LIVE_INCOMPLETE_2026-09-16.md); [`docs/reconstruct/PLAYABLE_ARTIFACT.md`](docs/reconstruct/PLAYABLE_ARTIFACT.md); [`docs/reconstruct/PLAYABLE_PORTABILITY.md`](docs/reconstruct/PLAYABLE_PORTABILITY.md); `src/lib/reconstruct/playable/`; issue [#111](https://github.com/fendifrost-dot/ai-video-tool/issues/111); related [#128](https://github.com/fendifrost-dot/ai-video-tool/issues/128) / [PR #129](https://github.com/fendifrost-dot/ai-video-tool/pull/129); browser decode [PR #133](https://github.com/fendifrost-dot/ai-video-tool/pull/133); sprint stretch [#102](https://github.com/fendifrost-dot/ai-video-tool/issues/102).
- **DoD (target):** playable MP4 + claims + E2 hook + `video-qa.json` committed; `npm run reconstruct:playable`; parent Publishes frontend only. **Live 8-frame click after #133 Publish:** PASS 3/9 `fail=0` `frames=8` `mp4=produced` `browserDecode=webcodecs` liveSample of the 72-frame gate (2026-09-16 ~2:05 AM CT). **Code default now 72** with abort/OOM/timeout fallback; live click of `frames=72` needs Publish of that change (not claimed here). **In-lib decode:** E2 `frames>0` off committed MP4 bytes (node/ffmpeg or injected rasters). **Not claimed:** live 241-frame/1080 ingest of master `76fe7438` (row is 1080×1920 HDR); live SAM-3 fetch; 2nd-clip live Export; raising edge `maxFrames`; CLEARED real-media gate. **2nd-clip stretch:** in-lib catalog bind for `ysl-ice-on-v2-edited-clip` / `f31bd0f2` — live Hero Frame Export on that clip is **NOT CLEARED**.
- **Mitigations:** reusable `PlayableClipSpec` + `catalogBind.ts`; fail-closed SAM-3; `paidCalls=false`; no eval/temporal-QA/pipeline/paint edits; `maxFrames=24` unchanged.

---

## REF-1 — Reference pictures signed and sent to an image provider (storyboard stills)

- **Severity:** High · **Confidence:** Confirmed · **Status:** Open (mitigated in code; depends on RISK-001) · **Owner:** Platform (AVT) · **Opened:** 2026-10-07 (PR #185)
- **Summary:** `world-still-proxy` can now sign a caller's private files (wardrobe, identity, project images — by record id, never by path) for 600 s and send them to xAI `images/edits`. The file leaves the tenant boundary by design; what must hold is that it is the caller's. The record checks (project ownership, artist ownership, file inside the project's / artist's folder, image only, one bucket per kind) are bypassable while the `*_open_test` RLS policies stand (SEC-4): a caller can re-own a row and the checks pass on the victim's files.
- **Mitigation in code (PR #185):** files are signed **as the caller** (storage RLS decides, not a client-writable row) and **anonymous JWTs are refused** — today the only durable account is the director's, so no anonymous visitor can spend on or sign through this route. Under restored RLS, files under legacy anonymous uid prefixes (STOR-2…4) stop signing for the director too, exactly as in-app reads do: the storage re-key is the fix, not a looser check.
- **DoD:** SEC-4 closed (the `_open_test` policies removed and owner-scoped policies restored) and an RLS integration test that signs a `<otherUid>/…` reference as a durable user and expects a refusal; the edits-route price verified against one billed run (`cost_basis` recorded on the job until then).
- **Moved 2026-10-10 (PR #222):** a request may now carry **up to 5** of the caller's pictures instead of 3 (four or five go to `grok-imagine-image-2.0`; up to three stay on the model in use unless the request names the listed 2.0 model), so more private files leave the tenant boundary per request, and the nominal ceiling of one request rises from $0.28 (4 × $0.07) to $0.52 (4 × ($0.08 + 5 × $0.01)) — above the default `maxCostUsd` of $0.50, so that request is refused unless the caller raises its own limit. Nothing about who may sign what changed. **Added to the DoD:** the 5-picture limit and the billed rate of `grok-imagine-image-2.0` verified by one billed run (until then the job records `costIsEstimate: true` and the basis), and the result written into the capability's `source`.
- **Checked 2026-10-10 (after deploy, candidate 5 of the YSL board):** VERIFIED — `grok-imagine-image-2.0` accepted **five** input pictures with `resolution: "2k"` and `aspect_ratio: "9:16"` on seven requests, twelve candidates (first: job `79b87dca`, one candidate; then `ca139251`, `a66d721c`, `dab0299b`, `dae6fd21`, `8f1e80f1`, `accefd03`), none refused. NOT verified: the billed amount (the jobs record $0.13 a candidate with `costIsEstimate: true`; the xAI console is the owner's) — and the capability's `source` string in `providerCapabilities.ts` still says what it said at merge (changing it is an edge-function change and a redeploy; not done here).

## REF-2 — The edit model of a still changes on 2026-11-02, and a board can mix two models before then

- **Severity:** Medium · **Confidence:** Confirmed (docs.x.ai release notes 2026-09-02, read 2026-10-10) · **Status:** Open · **Owner:** Platform (AVT) · **Opened:** 2026-10-10 (PR #222)
- **Summary:** xAI retires `grok-imagine-image-quality` on 2 Nov 2026; requests to the slug are then served by `grok-imagine-image-2.0` at quality `low`. From that day (a) stills with up to three pictures are recorded as the old slug at $0.07 while 2.0 draws and bills them (list, 2K: $0.06 at low and $0.08 at medium, the dearest tier listed; plus, if input charges apply to the alias, $0.01 per input picture — HYPOTHESIS), and (b) stills drawn before and after may differ in look. Before that day, since PR #222, a board already mixes two models: stills with four or five pictures are drawn on 2.0 at the provider's default quality, the rest on the old slug. Neighbouring shots may differ in grade and in how exactly a garment is reproduced (HYPOTHESIS until one shot is drawn on both and compared).
- **What holds meanwhile:** the model that drew a still is recorded on the asset and on the job; the confirmation and the reference panel tell the director when a still goes to the larger model and that its garment accuracy and billed price are unverified; a request may name a listed model (`model`) to keep a board on one.
- **Seen 2026-10-10 (OBSERVED, not the paired comparison):** on the first five-picture stills 2.0 reproduced the bubbled lambskin coat, both caps (lettering included on the Saint Laurent one, in one of two candidates) and the glasses closely; it drew the black denim trucker in indigo rather than black in at least three of ten candidates and turned a cap seen from behind backwards (mitigated in words, PR #224: forwards in five of seven after). The same shot was not drawn on both models, so the comparison in the DoD is still open.
- **DoD:** before 2 Nov 2026 — `REFERENCE_MODELS` holds 2.0 alone with an explicit `quality` (an optional pass-through in `xaiImageEdits.ts`, other callers byte-identical), its rate verified by a billed run, and a paired comparison (one shot, same pictures, both models) filed under `docs/research/results/`.

## SEC-4 — `*_open_test` policies on every table and every bucket (RISK-001, wider than documented)

- **Severity:** P0 / Critical · **Confidence:** Confirmed (live `pg_policies`, 2026-10-07) · **Status:** OPEN · **Owner:** Platform (AVT)
- **Summary:** `SECURITY.md` §6 describes RISK-001 as five tables and the `look-composites` bucket. Live, the database carries `<table>_open_test` `FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)` on **30+ tables** — `video_projects`, `shots`, `project_assets`, `provider_jobs`, `timeline_*`, `products`, `prompts`… — and `<bucket>_open_test` `FOR ALL TO anon, authenticated` on **every bucket**, private ones included (`wardrobe-refs`, `artist-assets`, `project-references`, `project-clips`). Anonymous sign-in is live (`src/routes/__root.tsx:140`; 1,376 anonymous users, the latest created today). Any visitor can read, change or delete any row and any file, and can call the paid proxies with an anonymous JWT.
- **Why it is not fixed here:** removing the policies is the RISK-001 remediation and is gated on the identity consolidation + storage re-key (RISK-002, STOR-1…4): restoring owner-scoped policies today would make the director's own legacy-prefixed files unreadable in-app. Class C, its own PR, with the RLS integration test the review doc requires.
- **What holds meanwhile:** each paid proxy must refuse anonymous JWTs and must not trust a row's owner column as proof of anything. `lyric-align-proxy` and (from #185) `world-still-proxy` do; the rest do not (see `docs/security/SECURITY_TRIAGE_2026-10-07.md`).
- **DoD:** the `_open_test` policies and the anon bucket policies are gone; `anon` can read and write nothing (the RISK-001 DoD); the RLS integration test category is no longer empty.
- **Update 2026-12-02 — tables and remaining buckets closed** (`drizzle/migrations/0011_sec4_close_open_table_and_bucket_policies.sql`, applied through Lovable at the owner's request from the Security view). Dropped `<table>_open_test` and `single_tenant_all` on all 30 tables, `<bucket>_open_test` on the 10 remaining buckets, `single_tenant_storage`, and the anonymous insert/update/delete (and `look_composites_anon_select`) bucket policies. `identity_consolidation_backup_20260806` has RLS on with no client grants. `provider_capabilities` is read-only for non-anonymous accounts. `style-references` / `training-zips` writes are limited to `<artistId>/` of an artist the caller owns. The owner keeps read + delete on `<formerAnonUid>/<uuid>/` folders in six buckets through `storage_legacy_folder_grants` (32 new grants, derived from the consolidation backup). VERIFIED with the anon key after apply: table reads return `[]`, bucket lists return `[]`, an upload and an insert are refused; the Lovable scan reports 0 critical findings. **Still open:** the three public-read (list) policies on `style-references` / `training-zips`; 126 legacy objects with no grant (not `<formerAnonUid>/<uuid>/`: `project-exports` `research/` and `764a63d2…/`, `look-composites` `…/shared/`, `project-clips` `…/wardrobe/` and three unknown-uid files) are reachable only by service-role functions; 5 smoke-test `project_assets` rows still carry the former id `832fa0bc…` and no longer show to the owner; no RLS integration test was added; not exercised as the signed-in owner.
- **2026-10-12, partial — `prop-refs` and `project-references` closed** (migration `20261012210000_sec4_scope_reference_buckets.sql`, applied via Lovable SQL; evidence `docs/evidence/SEC4_STORAGE_2026-10-12.md`). Both buckets are now owner-only. The owner keeps read and delete on the 7 legacy anonymous-session folders through a locked grants table. Verified through the real storage API with test identities: another user and the anon key are denied list, download, sign, upload, overwrite and delete; the owner's own and legacy files still sign (206). `grok-video-research-proxy` and `grok-resolution-test` are now service-role only, because they had let the anon key sign any path with the service role. **Still open:**
  - the other 9 buckets;
  - every table;
  - authenticated service-role functions that sign caller paths without an ownership check (REF-1 family);
  - legacy anonymous sessions still match `*_own` on their own folders;
  - the CDN keeps serving a requester's copy cached during the open period until `max-age` (≤1 h) expires.
- **2026-11-23, effects preview (PR #528) — what SEC-4 lets through there, and one older finding from its review**
  (`docs/reviews/PR528_CLASS_C_REVIEWS_2026-11-23.md`):
  - OBSERVED (read of the code): a `project_assets` row with `metadata_json.effects_preview` puts a video over a
    stretch of the project's Review and Cut players without any board placement. While `project_assets` and
    `project-exports` are writable beyond the owner, one inserted row does it. Bounded in the app: only a file in
    `project-exports` under `effects_preview/` is played, the layer is built from 50 sections at most, and a
    rejected row is not shown. Closes with the DoD above.
  - HYPOTHESIS, older than #528 (found by its security review, not introduced by it): `signRefs`
    (`src/components/storyboard/signedUrls.ts`) passes a row's `metadata_json.bucket` to the storage client without
    an allowlist, and the client puts the bucket into the request path unencoded, so a row with a bucket like
    `../../../auth/v1/…` would make the owner's browser send a signed-in POST to another path of the same origin.
    Whether the server acts on such a request is NOT tested. Named test: unit test that `signRefs` refuses any
    bucket outside the app's bucket list, then the allowlist itself (its own Class C change: signed-link logic).

## SEC-5 — Sign-up is on at the auth server; the app's sign-in form only hides it

- **Severity:** High (with SEC-4 open) · **Confidence:** Confirmed (the project's public auth settings endpoint, `GET /auth/v1/settings` with the publishable key, read 2026-10-10: `disable_signup: false`, `external.email: true`, `external.anonymous_users: true`, `mailer_autoconfirm: false`) · **Status:** OPEN · **Owner:** the director (a setting in Lovable Cloud → auth; no agent has that access) · **Opened:** 2026-10-10
- **Summary:** `src/components/SignInForm.tsx` asks for a sign-in code with `shouldCreateUser: false`, which is a request option the browser sends, not a server rule. Anyone holding the publishable key (it ships in the page) can call the auth server directly and create a durable email account. A durable account passes every "anonymous callers are refused" check on the paid functions, and while the `*_open_test` policies stand (SEC-4) it can read and write every table and bucket. The condition recorded in the #222 security review — "confirm sign-up is off" — is therefore **not met**.
- **What holds meanwhile:** email confirmation is required (`mailer_autoconfirm: false`), so an account needs a working mailbox; the paid functions check project and artist ownership by record (bypassable under SEC-4, see REF-1).
- **Update 2026-10-18:** anonymous sign-in is disabled at the auth server and the app's `signInAnonymously` bootstrap in `src/routes/__root.tsx` was removed; with no session the app shows its sign-in form. Anonymous-session refusals stay in the app and the edge functions.
- **DoD:** sign-up for new users is off at the auth server (or restricted to an allow-list), read back from the same endpoint as `disable_signup: true`; the signed-out app still loads its sign-in form; this entry and the #222 review condition are updated with the reading.

## STOR-5 — `grok-image-look-composite` signs caller-supplied storage paths (no folder check, URL pass-through)

- **Severity:** High · **Confidence:** Confirmed (code read `index.ts:98-110, 148-186`, 2026-10-07) · **Status:** OPEN · **Owner:** Platform (AVT)
- **Summary:** `identityPaths` (and `garmentPath`) arrive from the client as raw storage paths; `signStoragePath` signs them with the **service role** across four buckets in turn with no check that the path is inside the caller's folder, and passes any `http(s)` string through untouched to xAI. After the artist-ownership check (`artists.user_id`, itself re-ownable under SEC-4) any object in `project-references`, `look-composites`, `wardrobe-refs` or `product-assets` whose path is known can be signed and sent to the provider; with SEC-4, paths are readable by anyone. Pre-existing; found by the #185 security review; not on the storyboard generation path (Hero Frame Studio lane).
- **Fix (proposed, separate Class C PR):** resolve pictures by record id with `_shared/stillReferences.ts` `resolveReferences` + `inFolderOf`, sign as the caller, refuse anonymous JWTs, drop the `http(s)` pass-through (or allow only the project's own signed URLs).
- **DoD:** no caller-supplied path is signed; a `<otherUid>/…` path is refused; test in `_shared`.

## DRESS-1 — "Dress this shot": paid swap per click, server fetch of a row-carried URL, retimed files

- **Severity:** Medium · **Confidence:** Confirmed (design) · **Status:** Open — Class C review pending · **Owner:** Products (AVT) · **Opened:** 2026-10-15
- **Spend — OPEN, browser-gated only.** One confirm submits a Higgsfield object-swap through Control Center, priced at $0.681 per started source second at 720p, 4 s minimum.
  - What the UI does: shows the exact cost first; writes the job row before the call; refuses a cut that would bill more than was agreed before upload; offers a dry run; disables the button while a dress of the shot runs, and the submit refuses a second dress of the same window (a query before the insert).
  - What NOTHING does: there is **no server-side cap** on this spend. `proxy-provider-call` forwards any allowed endpoint for any signed-in user with no per-user or per-day limit; Control Center validates the body's shape only. Anyone with a durable account (SEC-5) can call the proxy directly with `resolution: "1080p"` and a 30 s source: about **$49 per call** ($1.632 × 30), as many times as they like. The UI is a convenience, not a control. This is listed as an open risk; it is not mitigated by anything in this change.
  - The write-ahead has a gap: if the page dies between `callProxy` returning and `updateJob` writing the request id, the row stays "never reported" and is failed after 10 minutes — although the provider has the job and bills it. Control Center's own job id is only in the response payload (when the update ran at all). Reconciliation is by hand, against CC's `provider_jobs` and the Higgsfield console.
  - HYPOTHESIS: whether a 4.004 s source bills 4 s or 5 s. The tool cuts 0.05 s under the whole second to avoid it. Not yet held against an invoice.
- **Server fetch.** `provider-jobs-tick` downloads a dressed result from `response_payload_json.resultUrl`, a field the browser can write (an imported swap, or a forged row).
  - Mitigation (`_shared/dressConform.ts`): https only; public hosts only (`urlValidator`); `*.cloudfront.net` and `*.higgsfield.ai` only; no redirects; a declared length over 200 MB refused unread; the body counted as it streams and dropped past 200 MB; `content-type` must be a video or an opaque binary; the bytes must open with an `ftyp` box before they are parsed; every MP4 table count is held against its box before a byte is written.
  - Mitigation (`_shared/dressOwnership.ts`): before a byte is fetched, the job's project owner, parent take, registered cut, shot and the shot's variation are read back with the service role and held against the job's user and project; a mismatch fails the job with the reason and nothing is fetched or filed. The provider request id must be a plain id before it goes into a storage key.
  - Mitigation: a download attempt is counted on the row BEFORE it starts, so a worker killed mid-download (memory, time) still counts and a poisoned row is given up on after the ceiling rather than re-claimed every 4 minutes for ever.
  - Residual: any CloudFront-hosted MP4 under 200 MB can be fetched into the caller's own project. It is the caller's own storage, not a read of another tenant's data. The browser never keeps a provider link on the job row (the envelope is scrubbed of links and echoed inputs before it is stored); only the server writes `resultUrl`, from the provider's own status answer.
- **Files.** Wardrobe photos are signed for 24 h and sent to the provider, as the recipe already did by hand (REF-1 family; SEC-4 still open).
- **Timeline integrity.** A dressed take is retimed in the container, not re-encoded.
  - VERIFIED (15 Oct, frame comparison on Higgsfield request `71ff19f4` against its 4.004 s source): the speed-up is uniform — the output's frame at 3.62 s matches the source at 3.92 s, and the output at 1.85 s matches the source at 2.00 s (both ≈1.08×). The 1 Oct run measured 1.0005× after conform (`scripts/edit/match_grade.py`). A uniform retime is therefore the right correction; the approach stands.
  - VERIFIED: the retime itself, with the app's own MP4 reader and with `ffprobe`/`ffmpeg` on an ffmpeg-made clip.
  - NOT verified: browser playback of a real swap output.
  - A clip that does not conform within 0.01 s is never filed in sync. A measured retime ratio outside 0.9–1.2 (the known need is ~1.08) is refused with a note — the provider did something other than run fast, and a person looks. A conform that refuses still stores the raw bytes, linked to the job with `conform_error`, so a paid result is never stranded; it is never placed on the song. A dressed take is filed unselected, so nothing the director chose is replaced.
- **DoD:** the first import (request `71ff19f4`) filed and checked as in `docs/recipes/DRESS_AND_INSERT_WORKFLOW.md` "How to verify"; one in-app dress billed and held against the invoice; Class C sign-offs recorded.

## EDIT-1 — Cut render downloads caller-signed storage URLs

- **Severity:** Low · **Confidence:** Confirmed · **Status:** Open (mitigated) · **Owner:** Products (AVT) · **Opened:** 2026-10-18
- **Summary:** `edit-render` and `avt_edit_render` sign the picture and song files an `edit_sequences` row already names, and `scripts/edit-render.mjs` downloads them to run ffmpeg. Cost stays 0. No generation provider is called.
- **Mitigations:** signing uses the caller's own client (RLS). A file must sit in `<uid>/<projectId>/…` and in `project-clips`, `project-audio`, `project-exports`, or `project-references`. The ffmpeg argv never contains a URL. The script fetches only `https://qoyxgnkvjukovkrvdaiq.supabase.co/storage/v1/object/sign/<those buckets>/…`, refuses redirects, and stops at 200 MB. A signed URL in the plan is a bearer for that one object until it expires (2 hours).
- **DoD:** the dry run reports resolved inputs and missing media; a proxy encode spends nothing at a provider.

## AUTH-1 — Owner access token handed to a headless browser (agent presses the app)

- **Severity:** Medium · **Confidence:** Confirmed · **Status:** Open (accepted; mitigations in code) · **Owner:** Platform (AVT) · **Opened:** 2026-10-16 (PR #270)
- **Summary:** `avt_browser_session` (MCP) hands the owner's ACCESS token — the machine-minted session `avt-mcp` already acts with, refreshed first so ≈1 h remains — to `scripts/agent-browser/avt-press.mjs`, which signs a headless Chrome in and presses the app (the composite lane renders in WebCodecs; nothing server-side can). The token is the exposure: it sits in the AI vendor's transcript for its hour, reaches direct PostgREST/Storage/edge calls as the owner (bypassing the MCP's table/function policy, which is policy for the same principal, not a boundary), and stays valid until `exp` even after the credential is revoked (JWTs are stateless).
- **Mitigations (PR #270):** no refresh token leaves the server (the browser cannot renew or rotate; the empty refresh token only ends the sign-in locally — verified against auth-js 2.105.4, no `/logout` call); `batch-token-proxy` refuses `enroll`/`list`/`revoke` from any session it minted (`isMachineSession`, by `session_id`; audited `denied`), so a one-hour token cannot enrol indefinite access or revoke sibling AIs; each hand-out through the MCP is a `[browser]` row in `batch_credential_mints`; the `user` record is trimmed to `{id, aud, role, email, is_anonymous}`; the app's sign-out is `scope: "local"` (a pressed sign-out no longer kills the owner's devices); the driver refuses non-https or non-`*.lovable.app` targets unless told otherwise, refuses a token with less life than its timeout, and writes only under gitignored paths.
- **Residual:** an hour of owner access in a transcript; a raw credential holder can still get the refresh token from the proxy directly (unchanged, pre-existing) without a `[browser]` row.
- **DoD:** revoke ends access at once (admin `signOut` of the stored session is already done on revoke; the JWT's remaining minutes are the residual) — accepted; review again if a second AI vendor is given a credential.

## MCP-UPLOAD-1 — Owner-scoped Storage upload from the MCP credential

- **Severity:** Low · **Confidence:** Confirmed · **Status:** Open (mitigated in code; ledger SQL not yet applied on Lovable) · **Owner:** Platform (AVT) · **Opened:** 2026-11-05
- **Class:** C (storage signed-upload + a security-definer ledger). Do not merge without architecture, product, and security sign-off.
- **Summary:** `avt_upload_asset` lets a machine credential put bytes into Storage as the owner. `mode: signed_url` returns a signed upload URL (bearer for that one path for two hours) which then sits in the AI vendor's transcript. `mode: base64` accepts up to 50 MB in the MCP body. Neither mode calls a paid provider.
- **Mitigations:** the path must start with the credential owner's user id (no `..`, no other prefix, no absolute path). Buckets are `project-exports`, `project-clips`, `project-references`, `project-audio` only. `upsert` defaults to false. The upload uses the owner's JWT and the existing storage insert policy; there is no service-role upload. `record_mcp_upload` appends `mcp_upload_events` and refuses a path or credential that is not `auth.uid()`'s. Direct inserts into that table are not granted. `finalize` stops at 200 MB.
- **Residual:** a leaked signed URL can still PUT that one object until it expires, or until the object already exists and upsert is false. The owner's access token in the transcript (AUTH-1) can already upload; this tool does not widen the principal.
- **DoD:** Lovable SQL editor has applied `20261105140000_mcp_upload_events.sql`, `avt-mcp` 1.4.0 is redeployed, and the three cutaways are filed (ledger row 219). Met 5 Nov 2026.

## MCP-UPLOAD-2 — File a primary in one transaction, and delete one owned object

- **Severity:** Low · **Confidence:** Confirmed · **Status:** Open (in review; not deployed) · **Owner:** Platform (AVT) · **Opened:** 2026-11-05
- **Class:** C (storage delete + a security-invoker write across `project_assets` and `shot_asset_assignments`). Do not merge without architecture, product, and security sign-off.
- **Summary:** `avt_file_asset` calls `file_mcp_asset`, which runs as the owner and in one transaction inserts the asset, demotes the current primary on that shot and variation, and upserts the new primary. `avt_delete_object` removes one object under the owner's prefix. `finalize` skips the byte download when object metadata already carries the caller-supplied sha256 and a size. Cost stays $0.
- **Mitigations:** no service role. The filing function is security invoker, so row level security still applies, and it refuses a `file_url` that does not start with `auth.uid()` or that contains `%`. Delete uses the same path and bucket checks as upload, then the owner's storage client. `record_mcp_upload` now rejects `%` anywhere in the path (the previous `like '%\%'` check matched a backslash, not a percent sign) and audits deletes as mode `delete`. Direct inserts into `mcp_upload_events` stay ungranted. `file_mcp_asset` is not in the generic `avt_rpc` allowlist.
- **Residual:** a leaked owner token can still delete or file, which it could already do through Storage and PostgREST. A stored metadata hash that is wrong will make `finalize` reject `expected_sha256` until the caller omits it and the bytes are hashed.
- **DoD:** Lovable SQL editor has applied `20261105180000_mcp_file_asset.sql`, `avt-mcp` 1.5.0 is redeployed, and `tools/list` shows `avt_file_asset` and `avt_delete_object`.
- **Found 2026-12-09:** that file was never applied. `avt_file_asset` answered that `file_mcp_asset` does not exist, and `avt_delete_object` deleted the object and failed its audit row on `mcp_upload_events_tool_check`. The November file cannot be applied whole any more: its `record_mcp_upload` and mode check are older than the ones `20261113120000_asset_store_extensions.sql` put live. `20261210020000_file_mcp_asset_and_delete_audit.sql` carries only the tool check and the function, unchanged. Every function and table the migrations define was compared with the live database the same day: nothing else is missing.

## WORKER-INPUT-1 — The Studio worker downloads files from AVT Storage

- **Severity:** Low · **Confidence:** Confirmed (design) · **Status:** Mitigated, live since 2026-12-09 (SQL `20261210030000`, PR #610 and PR #611 deployed; the residuals stay open) · **Owner:** Platform (AVT) · **Opened:** 2026-12-09
- **Class:** C (orchestration: a new job on the owner's worker, files signed for it, a database row written from its result).
- **Summary:** until now the Blender worker read only Studio paths. Method `take-song-sync` (SQL `queue_take_sync`, MCP `queue_take_sync`, the Setup page's "Measure on the Studio") hands it two signed files, the take and the song, and writes one `performance_syncs` row from what it measures. This is the first worker job whose inputs come from AVT Storage and whose result is a number, not a file.
- **Mitigations:** the job row carries two asset ids and no path, command or number; the SQL door checks a signed-in, non-anonymous owner, the project, and both assets, and returns the running job when one exists. At the claim the API reads both rows again with the service role, and signs a file only when the row is that user's, in that project, and its path sits in `<user>/<project>/…` with no dot segment or encoded character (`_shared/takeSync.ts syncInputOf`). The worker runs only the account on its own row (SEC-6). It accepts a signed link only on its own project's Storage host, keeps the file in a scratch folder that must be configured (never the system temp folder), and names it by its hash, or by the asset id when the row has no hash, plus a plain extension. It hashes the bytes as they arrive and again before a cached copy is used, stops when the hash or the size differs from the asset row, and never reuses a cached copy whose row has no hash. The download and the measurement each have a time limit. The measurement command is built in the worker from two local paths. At the end the API takes the asset ids from the row, not from the worker, range-checks the numbers (offset within an hour, drift within 2000 ppm, window counts that add up) and never replaces a sync whose status is `manual`, `confirmed` or `rejected`, or a `derived` one: the read decides and the write checks again (`storeSync`: an insert for a new row, an update filtered on `status = auto` for an old one), and a read that fails is an error, not "no row". The row is written as `auto`, which the app shows as "measured, confirm it". The storyboard places a take only from a `confirmed` or `manual` sync (`isUsableSync`).
- **Residual:** an asset row with no sha256 is used unchecked, and the log, the sync row (`take_verified`) and the Setup page say so. The four Meditate take rows carried the hash of the source file when read live on 2026-12-09. `lipsync-shot` accepts any sync that is not `rejected`, so an unconfirmed `auto` row can place a clip there; that function is not used on him. The edge function's claim and finish branches are covered through their shared rules (`takeSync.test.ts`), not by a test of the function itself. A job that stalls inside the time limits holds its row until then. A wrong measurement from a compromised worker is bounded to a plausible offset on an unconfirmed row. The input cache keeps originals on the Studio's scratch volume until someone removes them.
- **Live run, 2026-12-09:** SQL applied through Lovable, both functions redeployed from `3dd20931`, the worker restarted, and the four takes queued from the Setup page's "Measure on the Studio". IMG_6547 (−18.1124 s, 7 of 7 windows) and IMG_6549 (−10.1668 s, 7 of 8) were stored as `auto` with `take_verified: true` and `song_verified: true`. IMG_6550 (784 MB) failed: the download was cut off at 188 MB (`terminated`). IMG_6548 failed: a close-up where his voice covers the playback, the matcher reported `min`/`max` of no agreeing windows as `null`, and the API refused it, as it should. PR #611 carries a cut-off download on from the byte it reached (the finished file is still held to its sha256) and has the matcher drop a peak at the edge of its search and add a rhythm vote; a take lined up by rhythm alone is never reported as confident.
- **Second live run, 2026-12-09, after PR #611 (`8284e437`; `edit-render-worker-api`, `avt-mcp` and `performance-sync` redeployed, worker restarted):** IMG_6550 carried on from the 188 MB part, finished at 784,420,866 bytes, matched its sha256, and measured −12.6419 s (6 of 9 windows, drift 0.2 ppm). IMG_6548 measured −12.1203 s, stored as NOT confident (1 of 10 windows exact, 6 of 9 by rhythm at −12.12 s). All four rows are `auto` with `take_verified: true` and `song_verified: true`; none is confirmed. The DoD below is met. Confirming each sync is the director's click on the Setup page.
- **DoD:** SQL applied through Lovable; `edit-render-worker-api` and `avt-mcp` redeployed from the merge commit; the Studio worker restarted on that commit; the four Meditate takes measured through AVT with `take_verified: true`. This also closes the last line of MCP-UPLOAD-3's DoD for this job (the worker verifies sha256 on download).

## WORKER-SUBJECT-1 — A 3D subject is measured on the worker and handed back to it per shot

- **Severity:** Low · **Confidence:** Confirmed (design) · **Status:** Open (live 9 Dec 2026, DoD met; the picture awaits his verdict) · **Owner:** Platform (AVT) · **Opened:** 2026-12-09
- **Class:** C (orchestration: a new job on the owner's worker, a new table written from its result, a file filed in Storage, and stored data fed back into a later render job).
- **Summary:** method `subject-3d-build` (SQL `queue_subject_3d_build`, MCP `queue_subject_3d_build`, the Setup page's "3D subject") hands the worker two to seven signed takes and writes one `subjects_3d` row from what it measures: 192 numbers, a report, and a JPEG sheet. A crane job whose shot switches the 3D subject on is then handed that profile at its claim, and the worker turns it into a depth file for Blender (`subject3d_relief.py`, `terrace_set2.py --fg-relief`). No generation, no spend, no pixel of him redrawn.
- **Mitigations:** the build job row carries asset ids and no path, command or number; the SQL door checks a signed-in, non-anonymous owner, the project, each asset, and that every take is lined up to the song. At the claim the API reads the rows again with the service role and signs only files in that account's project folder (`syncInputOf`, as for WORKER-INPUT-1). The worker's result is range-checked before it is stored (`_shared/subject3d.ts acceptSubject3d`: exactly 96 + 96 finite numbers within ±3, front never behind back, a bounded report, a sheet whose size is read back from Storage). `subjects_3d` has no client insert or update policy. For a shot, the subject id travels in the job and the profile is read by the API from the owner's own `ready` row; the worker's planner takes the subject file only from the worker (`subject3dFile`), never from a key in the job, and the depth numbers it passes to Blender are bounded (`relief_depth` 0 to 3, `relief_smooth`, `relief_setback`). The new Blender flags are fg-pass only and off unless the shot asks.
- **Residual:** a compromised worker can store a wrong but plausible shape; the damage is a card that looks wrong in a review draft, seen before anything is selected. The report text is the worker's own words, stored as data and shown as text. The two MediaPipe models are files on the Studio (`AVT_MODELS_DIR`), not pinned by hash. The profile is read from a side camera that sat low and close, so it is approximate; the report says by how much two side views disagree. A deleted subject makes a shot that still names it fail at the claim with a plain message, not render flat silently; so does a worker that does not say it can use one (`can: ["subject3d"]` on the claim) and the Studio's older copy of the set script. A subject deleted while it is being built can leave its report sheet in Storage. The independent review (9 Dec 2026) found no blocker; its seven should-fix items are in the same PR.
- **DoD:** SQL applied through Lovable; `edit-render-worker-api` and `avt-mcp` redeployed from the merge commit; the frontend published; the Studio worker restarted on that commit; a subject built from the four Meditate takes through the Setup page with every take verified; one crane preview of T1 rendered through AVT with the subject on and one with it off, from the same saved move; frame 1 compared at his edge three ways (flat card, relief at depth 0, relief at depth 1), since the relief has not rendered a frame before this run.
- **DoD met, 9 Dec 2026 (VERIFIED, worker log and the files AVT filed):** subject `8bfd443f` built on the Setup page from the four takes. T1 (`438c8d59`) previewed through AVT from the same saved move, 540×960, 192 frames each: subject on (job `91fe7060`), off (`30b50708`), on at depth 0 (`cfc98f0f`). Frame 1, on against off: 49.9 dB. Depth 0 against the flat card: 43.4 dB at worst over all 192 frames, so depth 0 is the flat card. The aim lock's ray hit the mesh `him` 0.2658 m behind the card with the subject on and 0.0000 m at depth 0 and off; it held its target in all three. Frame-to-frame motion is as even as the flat card's (largest jump in both at frame 172, from the move). The syncs behind the subject are still `auto`: none is confirmed by him. No approval is recorded: he has not judged the picture.

## WORKER-RENDER-1 — A per-shot option changes how the set is cut out

- **Severity:** Low · **Confidence:** Confirmed · **Status:** Mitigated (live 9 Dec 2026; DoD met; he has not judged the picture) · **Owner:** Platform (AVT) · **Opened:** 2026-12-09
- **Class:** C (rendering: a new flag on the set script every Meditate performance shot is rendered with).
- **Summary:** `soft_edge` on a shot's crane move (the crane box's Advanced field, `set_shot_crane` on the connector) makes the worker pass `--soft-edge S` to `terrace_set2.py` on the scene and depth passes. The script then draws the terrace's outline against the far card as an alpha-blended band from a blurred copy of the set's own mask (`workers/blender/soft_edge.py`), in place of the hard cut. No generation, no spend, no pixel of him touched: his card's pass never gets the flag.
- **Mitigations:** off by default at every layer. The move parser drops 0 and bounds the amount to 0 to 6 (`BOUNDS.soft_edge`, the same file in the worker and the edge function, held together by `craneMove.test.ts`); the planner bounds it again and sends nothing unless it is above 0, and a test shows the commands with the flag taken out are the hard-cut commands. In the script the hard-cut branch is the line that was there before, so a locked shot rendered again is built from the same meshes. The number reaches Blender as one float after a fixed flag: it is not a path and not code. A restarted worker that finds only the Studio's older copy of the set refuses the job with a plain message. If the band's material cannot be set to blend, the script raises and the job fails. The band's maths is tested without Blender (`soft_edge_test.py`; run by hand, like the other worker Python tests, since CI does not run them yet).
- **Residual:** the Blender side (the band's material, its draw order against the racks card) has not rendered a frame before the first live run, so the first run is a preview, looked at before any full render: a script error fails the job, but a band that draws wrongly (too opaque, too thin) is a wrong picture and no error. A worker still running the commit before this one ignores `soft_edge` and renders the hard cut silently, so the worker is restarted before the first run. The band is alpha-blended and writes no depth, and its origin is placed so it is drawn before the cards: a card in front of the outline is right; a card behind a nearer part of the terrace is drawn over the band's strip, and that stretch of outline stays hard. Thin parts of the mask fade (a one-pixel line keeps about 40 % at an amount of 1). The amount that looks right is a judgement; none is approved, and no default is filled in. A shot saved with an amount keeps it until it is cleared.
- **DoD:** the worker restarted on the merge commit; `avt-mcp` and the functions that import `_shared/crane/move.ts` redeployed; the frontend published; T1 previewed through AVT with the soft edge on (the job finishes, and the job log carries the set's `SOFT_EDGE` line with the band's size); one full-size render with it on, compared at native size with job `077ea468` (the same move, hard cut) at the close end and at frame 1; the result shown to Fendi. No approval is recorded until he gives one.
- **Live run, 9 Dec 2026 (VERIFIED):** PR #625 merged as `5f3700c5`; the worker restarted on it; `avt-mcp` redeployed; the frontend published. T1 through AVT with the soft edge at 1.0: preview job `75edfea6` finished and logged `SOFT_EDGE 1.0 px: the band is 35934 still pixels of 4227072`; full-size job `b8a96ee0` (2160x3840, 192 frames, 14 minutes, $0) logged `SOFT_EDGE 1.0 px: the band is 27352 still pixels of 4227072`. Against job `077ea468` (the same move, hard cut) at native size: the scene differs on 0.14% of pixels at frame 1 and 0.23% at frame 192, all on the terrace's outline; his card's pass is identical (0 difference); the stair-steps on the building, the stupa, the fence post and the seated monk's head are gone at the close end; the racks draw over the band correctly on those frames. Not changed by it, as expected: the smeared flag patches (they come from the clean still) and the soft outline round his scalp (his card). Frames were looked at, not playback. Shown to Fendi; no verdict recorded.

## WORKER-FINISH-1 — The crane job can finish its own render

- **Severity:** Low · **Confidence:** Confirmed · **Status:** Mitigated (live 9 Dec 2026; DoD met; shown to Fendi, no verdict; a hairline on his outline at a 2x zoom is open) · **Owner:** Platform (AVT) · **Opened:** 2026-12-09
- **Class:** C (rendering: a new step after the passes of the job every Meditate performance shot is rendered with; the file the job uploads changes when the step is on).
- **Summary:** `finish` on a shot's crane move (the crane box's "Finish, optional", `finish_on` on the connector) makes the planner render the scene, the distance and his card, then run `workers/blender/crane_finish.py`: the chain's step 11 as `rap/finish_rap.sh` ran it (the scene to his white, `comp_scene.py` with its own grain off, `film_grain.py` once). The worker uploads that file with its pictures copied, not encoded again. No generation, no spend, no model, no audio. His pixels are composited, never redrawn, and the settings sent keep his colour gain at 1 and his softening at 0 whatever the job row says. The vignette and the grain cover the whole picture, him included, and the file goes through two lossy encodes (the compositor's, then the grain's), as the Studio's chain did. `comp_scene.py` gained two optional inputs (the lens zoom per frame, and its grain amount from `AVT_COMP_GRAIN`); `terrace_set2.py`'s track gained the lens and the zoom per frame. Scaling the compositor's blur and his scale on screen by the lens zoom is new here: the Studio's run did not, so a zoomed shot finished in AVT is not the picture the Studio's chain made (unzoomed, it is the same arithmetic).
- **Mitigations:** off by default at every layer: the move drops it unless switched on with his card, the planner adds nothing without it, and a test shows the three passes with the finish on are the passes an unfinished render makes (plus `--track` on his card's pass, which only writes a file). A job row cannot name a script, a path or a command for it: the planner builds the argv from numbers it bounds (`BOUNDS.finish_*`; wrap stops at 0.15, the PROBLEM_INDEX limit) and from the job's own folders. `crane_finish_test.py` runs `setup_comp_inputs.py` and applies `finish_rap.sh`'s edit, then compares: the settings are the approved chain's. With no zoom in the track, `comp_scene.py` multiplies by a zoom of 1, and with no `AVT_COMP_GRAIN` its grain is the 7 it always was (both tested: the pictures are equal), so the YSL scripts that call it make the picture they made before. Another picture size, a track from an older set, a missing frame, a move that reaches or passes him, a finished file with another number of pictures, or a finish that writes no file each fail the job with a plain reason; the unfinished picture is never uploaded in its place. A worker on the Studio's older set is refused. A worker that does not say it can finish (`WORKER_CAN`) is never handed a finish job: `edit-render-worker-api` fails the row at the claim with the reason, so the shot's note "with the finish" cannot sit on an unfinished file. The job log says when the scene gain or the pixels per metre were the terrace's and not the shot's own, and on how many frames the blur met the compositor's 6 px ceiling. `finish_ppm` is bounded 300 to 10000 so a dropped digit is refused. The upload is checked to carry `-an`.
- **Residual:** the step has not run at 4K before its first live run. It writes about 8 GB of 16-bit frames into the job's folder while it runs and removes them only when it succeeds, so a failed finish leaves them until the scratch folder is cleared; the Studio's disk is watched on the first run. It adds an estimated 15 to 30 minutes to a full render (not measured). The finished file is larger than a plain review (the chain's own were 20 to 72 MB) and goes through the same signed upload. The compositor's blur stops at a 6 px circle, so on a close, zoomed frame the scene is blurred less than the lens model asks (computed for T1's close end: about 18 px asked, 6 given); the ceiling is left as it is because raising it changes the look. Faithfulness to the Studio's picture, VERIFIED on six frames of one shot (rap shot A1, 9 Dec 2026, run by hand, $0, nothing kept): the scene-to-his-white frames and the distance frames the port builds are identical to the Studio's (`env4k_d1_m`, `passes_d1/static_depth`: 0 difference at 16 bits), its settings equal `passes_d1/params.json` and `scene_static.json`, and its composited picture is 45.7 to 46.0 dB against the Studio's encoded `comp_d1.mp4` (0.05% of pixels more than 8 levels apart, a mean offset under 0.6 level, which is that file's own encode). That is with no zoom scaling, as the Studio ran; the zoom scaling has no Studio picture to compare with. Crane job folders are not removed by the worker, so each finished render leaves its passes and `comp.mp4` on the Studio's disk until the scratch folder is cleared by hand. The finish is step 11 only: a shot whose card was not relit and graded (steps 9, 10) is finished unrelit, which the crane box and the docs say, and which is the case for T1 today. The Python tests are not in CI (the workflow file cannot be pushed from this session); they are run by hand.
- **DoD:** in this order: the worker restarted on the merge commit; `edit-render-worker-api` and `avt-mcp` redeployed; the frontend published; T1 rendered at full size through AVT with the finish on (the job log carries both `FINISH` lines; the file is silent, 192 frames, 2160x3840); frames looked at native size against the unfinished render at frame 1 and at the close end (the scene's blur, the grain, and a flat patch well inside his outline measured before and after, at the centre and near a corner, so the vignette's and the encodes' effect on him is a number); disk free before and after; the result shown to Fendi with what the finish did not do. No approval is recorded until he gives one.
- **First live run, 9 Dec 2026 (VERIFIED):** PR #626 merged as `59853215`; the worker restarted on it; `edit-render-worker-api` and `avt-mcp` redeployed; the frontend published. T1 through the app with the finish on, job `6392fca2`: done in 37 minutes (14 unfinished), both `FINISH` lines in the job log (`192 frames, his distance 0.95 to 2.25 m, lens zoom 1.00 to 2.00, f/11; the far scene's blur is held at the compositor's 6 px on 120 frames (73 to 192), where the lens model asks up to 18.2 px`), the uploaded file silent, 192 pictures, 2160x3840, the same bytes as `finish/finished.mp4`; free disk 83 to 79 GB, 3.8 GB left in the job folder. **Fault found by the DoD's patch measurement:** `film_grain.py` wrote the finished file as BT.601 with no tag (the Studio's script does the same), and so did the worker's own review encodes; a browser assumes BT.709 for an untagged 4K file, so a flat patch of his robe that is 23 green on his card showed 27 to 28, and his mid-tones about 3% off. Fixed in the change that adds this line: both encoders write BT.709 and tag it; `crane_finish_test.py` holds his colour through the finish (it fails on the script as it was) and `worker.test.ts` holds the filter and the tags. This also corrects every unfinished crane review from here on, previews included (a browser assumes BT.709 from about 720 px of height, and the default preview is 540x960); the ones already shown to Fendi carried the shift. The Studio's locked finished files are untagged too and are not touched, so a locked shot and a shot finished here differ by that shift in a browser; matching them is his call. Still open from the DoD: the run on the fixed worker, the native-size comparison, and showing him.
- **Second run, on the fixed worker, 10 Dec 2026 UTC (VERIFIED):** PR #627 merged as `ea0c1116`, worker restarted on it (no edge function or frontend file changed). T1 through the app, job `e1bd47fc`: 192 pictures, 2160x3840, silent, tagged BT.709, both `FINISH` lines, 37 minutes. A flat patch of his robe at frame 1 reads 63.3, 80.7, 113.4 (blue, green, red) decoded as BT.709 against 63.2, 80.3, 113.3 on his card. Finished against unfinished (job `b8a96ee0`) well inside his outline: 1.00 at the centre on frames 1, 96 and 192; 0.86 to 0.90 at patches near the frame's edge (the vignette). The sky patch goes from 240 to 196 (the scene to his white). No frame-to-frame step over 2.5 times the median. Free disk 79 to 76 GB; each finished job leaves 3.8 GB in its folder and nothing removes it. Shown to Fendi with what the finish did not do; no verdict recorded.
- **Found on that run: a hairline inside his outline at the close end (OPEN).** At a 2x lens zoom his matte's soft edge is twice as wide on screen, and the compositor's outline-colour step (`edge_colour_from_inside_px`, 3 px) switches from his own pixels to the fill at alpha 0.98: where his body has contrast there (the glasses hinge by his ear, the beard against the robe) the switch shows as a 1 to 2 px line. VERIFIED by compositing three close-end frames four ways: the line is there with the chain's numbers, with both outline numbers doubled, and with the outline blend off; it is gone with the outline colour at 0. A second job with that one field at 0 (`54a154fa`, same move) has no line at the close end, and on 10 of 192 frames (the largest on 11 to 15) shows what the step exists to hide: a pale sliver of the take's background on his knee. Both files were shown to Fendi as options. A fill that fades in with his transparency, as a per-shot option, is the proposed fix; not built.

## WORKER-SONG-COPY-1 — A crane job also writes a copy of its review with the song under it

- **Severity:** Low · **Confidence:** Confirmed (design) · **Status:** Open (not yet run live) · **Owner:** Platform (AVT) · **Opened:** 2026-12-10
- **Class:** C (worker rendering output and an edge function: the song is signed for the worker on every crane claim, the worker uploads a second file, and `complete` writes a second asset and a row on the shot from what the worker reports).
- **Summary:** a crane job (`meditate-crane`) wrote one file, a silent review, and the shot panel played the song beside it. Fendi wants every clip posted to him to carry the song. The worker now also writes `review_song.mp4` in the job folder: the silent review's picture stream copied (`-c:v copy`), with the project's song under it from the shot's start on the song for frames / 24 seconds, AAC 192k, no fade, gain or filter (`workers/blender/songCopy.mjs`). The silent `review.mp4`, its upload, the job's `output_path` and `output_asset_id`, and what the shot panel plays are unchanged. The copy is filed as a second `project_assets` row (a review draft, `footage_role` reference, with its shot's id, as the silent draft is filed; no row is written on the shot) and listed in the job's `output_asset_ids`. No generation, no spend, no pixel of him touched, no SQL change, no frontend change.
- **What is new and could go wrong:** (1) the worker is handed the song on every crane job, where before only a take sync was; (2) a signed link to the song and a second signed upload link travel in the claim; (3) the song must never be altered, and never uploaded back; (4) a step after a finished render could hold or fail that render; (5) the copy is a file with sound on a shot, which could be played over the song a second time; (6) the song time is a number that ends up in a command line.
- **Mitigations:** (1, 6) the job row names neither the song nor the time. At the claim `edit-render-worker-api` reads the shot's row (`shots.timestamp_start`) and the project's newest audio asset with the service role, scoped to the job's own user and project, the same two things the shot panel uses (`_shared/craneSong.ts`). The song's file passes the same check a take sync's song passes (`syncInputOf`: that account's row, in that project, its path under `<user>/<project>/…`, an allowed bucket). The song time reaches ffmpeg as one bounded number after a fixed flag (0 to 4 hours, finite), never as text from a client. A worker that does not say `song_copy` in `can` is handed nothing. (2) The song is signed last, only after the copy's upload link is signed and the row records which song and time it was handed (`settings.song_copy`). The worker accepts the link only on its own project's Storage host (`signedUrlOk`), and every reason written to a log or a row passes through a filter that replaces any link (`plainWhy`, tested). (3) The song is input 1 of one ffmpeg command whose only output is `review_song.mp4`; the builder refuses an output path equal to either input, and a failed mux removes only that output. The worker uploads exactly two files, each to its own link: `review.mp4` and `review_song.mp4` (tested: the song's path is never passed to the upload). The copy's object path (`renders/<job>_song.mp4`) is not the silent file's. A test with real ffmpeg holds the song's and the silent review's sha256 before and after. (4) Fail soft at every layer: the claim step, the download, the mux, the upload and the filing each answer with a reason and never throw; the job completes with the same `complete` body as a job with no song (tested for each failure), and the log gets one line (`SONG_COPY not made: …` or `not filed: …`). The download is given 3 minutes and happens before Blender starts; the mux is stopped with SIGKILL after 2 minutes. (5) The copy is filed with role `reference`, which the cut can never show (`isPlayableRole`), `is_primary` false; the job's `output_path` still names the silent file, and that is what the crane box reads. At `complete` the worker's record is held to what the row says the job was handed (same song id, same start within half a millisecond) and the object's size is read back from Storage before any row is written.
- **Residual:** not run live: the claim and `complete` branches of the edge function are covered through `_shared/craneSong.ts` with a stand-in database, not by a test of the function itself. The pictures are proven equal on synthetic clips only (per-frame `framemd5` of the copy equals the silent file's, at full size and with held preview frames); a 4K finished file has not been through it. Found while building, on this Mac's ffmpeg: its own AAC encoder never returned on a mono file of digital silence followed by a tone at 192k, and did not exit on SIGTERM; mono noise, a mono tone and the stereo version of the same file encoded normally. That is why the mux has a time limit and is killed, not asked to stop; a real song that hits it gets no copy and a line saying so. The song's start is read at the claim: a shot moved on the song during a render gets a copy at the old time, and its metadata says which time. The newest audio asset is taken as the song, as the panel does; a project with a second audio upload gets that one. An asset row with no sha256 is used unchecked (as in WORKER-INPUT-1), and the copy's metadata says so (`song_verified`). The signed links last two hours: a render longer than that uploads its silent file as it does today or fails as it does today, and its copy's upload then fails soft. `complete` sent twice files a second pair of assets, as it already did for the silent file. A compromised worker could upload any MP4 of the stated size as the copy; it lands as a review draft asset tied to that one shot, selected nowhere. The copy stays in the job folder, which nothing clears (as in WORKER-FINISH-1), and the song stays in the input cache. A worker on this code against an edge function that is not redeployed logs `SONG_COPY not made: AVT handed no song with this job` on every crane job.
- **Independent review, 10 Dec 2026 (before merge):** no blockers; five fixes made. (1) ffmpeg exits 0 and writes pictures only when the song has already ended at the shot's start, so the worker now checks the copy for a sound stream and removes one that has none or cannot be checked. (2) The read of the stored copy's size in `complete` is bounded to 10 seconds: it sits before the job row is closed, and a stalled read must not cost the silent file. (3) The whole copy step in the worker has one six-minute deadline, after which the job completes with its silent file. (4) The song is laid for the review file's own length, not frames / 24: a quick-check preview holds each painted frame and can run a few frames longer. (5) A song record already on the job row (an earlier claim's, or one a client wrote) is taken off at the claim before anything else. Also: the copy is filed with its shot's id, as the silent draft is, and gets no row on the shot. Left as they are: the copy's sha256 is not compared with Storage (size only, as for the silent file); a copy step left behind at its deadline can still finish its upload, which leaves an unfiled object at the job's own `_song.mp4` path; the wiring in `edit-render-worker-api/index.ts` has no test of its own.
- **DoD:** `edit-render-worker-api` redeployed from the merge commit; the Studio worker pulled and restarted on it (no SQL, no publish needed); one live preview of a real shot through the crane box. On that run: the job completes and the crane box plays the silent file as before; the job log carries the `SONG_COPY wrote …` line with the shot's own song time; `ffmpeg -i f -map 0:v -f framemd5 -` of the downloaded copy equals that of the job's silent file, line for line; the copy has one AAC stream of frames / 24 seconds; the audio is lined up at the slot's song time (the copy's sound compared with the song cut at that time by hand, and listened to against the picture); the song asset's sha256 is unchanged; the copy shows on the shot as an unselected reference and the silent draft is still the job's `output_asset_id`. The fail-soft path seen live once without touching his song, for example a crane preview queued in a project that has no song: the `not made` line and a normal silent result. No approval is recorded until Fendi gives one.

## MCP-UPLOAD-3 — A resumable upload's hash is the uploader's own

- **Severity:** Low · **Confidence:** Confirmed · **Status:** Open (mitigated in code, PR #608) · **Owner:** Platform (AVT) · **Opened:** 2026-12-09
- **Class:** C (storage upload plan and the finalize read-back).
- **Summary:** `mode: tus` pointed at the unsigned resumable route with the signed token as a bearer, which Storage refuses (403 on four takes of 490 to 784 MB). `finalize` downloaded the whole object before it looked at the size and ran out of time on a 490 MB take. The plan now names the signed route (`/upload/resumable/sign`, token in `x-signature`) and `finalize` decides from the object's info before any byte is read. Over 209715200 bytes nothing on the server rehashes the object: the hash travels with the upload as object metadata.
- **Mitigations:** no wider access: the same signed token, the same owner-prefix and bucket checks, one header fewer in the plan. The result says where the hash came from (`sha256_source`, `bytes_read_back`). `expected_bytes` on finalize and `local_bytes` on verify compare the size Storage measured, so a truncated or different-length file does not pass. An unknown size is a refusal, so the read-back never starts blind.
- **Residual:** a file hashed, then changed to another file of the same length before upload, passes `finalize` and `verify` with the wrong hash on record. That was already possible on `signed_url` (the PUT can carry its own metadata). It is closed where the file is used: the worker hashes what it downloads against the asset row before a job reads it (not built yet; DoD). The token lasts 7200 s, so a very large upload on a slow link can outlast it. The 200 MB read-back holds about twice that in memory.
- **DoD:** `avt-mcp` redeployed from the merge commit; a tus round trip answers `sha256_source: metadata`; the Blender worker verifies sha256 on download.

## STORE-5 — Catalog, resumable upload, and locked-asset delete

- **Severity:** Medium · **Confidence:** Confirmed (design) · **Status:** Open (in review; not deployed) · **Owner:** Platform (AVT) · **Opened:** 2026-11-13
- **Class:** C (storage limits, a security-definer audit and publish function, a storage delete trigger, timeline locks). Do not merge without architecture, product, and security sign-off.
- **Summary:** Asset-store tools let a machine credential tag assets, publish skill versions, and start a tus upload with the owner's signed token. `verify` tells the caller when local scratch may be deleted. The server does not delete that scratch, and a `locked` tag refuses both the row delete and the storage object delete.
- **Mitigations:** writes go through the owner's RLS client plus `record_mcp_write`. Publish RPCs are security invoker and are not on the generic `avt_rpc` allowlist. `edit_render_workers.secret_hash` stays unreadable. Bucket limits are a Lovable storage setting (4294967296 bytes on project-exports, project-clips, project-references, project-audio, and the project-wide cap), not SQL. No path deletes anything on the T7.
- **Residual:** a leaked tus token can still PATCH that one object until it expires. A wrong stored sha256 makes `verify` refuse scratch clearing until metadata is corrected.
- **DoD:** Lovable SQL editor has applied `20261207140000_mcp_tool_columns.sql` and `20261113120000_asset_store_extensions.sql`, and `avt-mcp` is redeployed. As of 7 Dec 2026 the live errors are still the missing `project_assets.origin`, `project_assets.tags`, and `edit_sequences.locked` columns. The smaller file adds those (and the clip lock / time-remap columns) on its own. The larger file is still required for licenses, the delete guard, and the audit table. Not applied in this change.

## MCP-LIST-1 — Shot-list save leaves a file when the row insert fails

- **Severity:** Low · **Confidence:** Confirmed · **Status:** Open (code fixed; live columns and redeploy still required) · **Owner:** Platform (AVT) · **Opened:** 2026-12-07
- **Class:** C (a storage write from `avt-mcp`, and board rows from `avt_shot_list_apply`). Architecture, product, and security sign-off before merge. No provider call. Cost stays $0.
- **Summary:** `saveFormat` uploaded `vN.json` and then inserted the `project_assets` row. On 7 Dec 2026 the insert failed because `origin` and `tags` are not on the live table, and the next save collided on that file. The row is now inserted first. A failed insert uploads nothing. An existing `vN.json` is not overwritten. `avt_shot_list_apply` upserts one `shots` row per slot into a named variation and archives the previous variation with a note. It does not delete.
- **Mitigations:** `upsert: false` on the upload. A failed upload deletes the row just inserted (tags empty, not locked) and leaves the object that was already there. Variations use the existing `archived` flag plus one notes sentence, because there is no superseded state on `video_variations`.
- **Residual:** the live database still rejects the writes until the SQL in the STORE-5 DoD is applied and `avt-mcp` is redeployed. A crash after the insert and before the upload leaves a row whose file is missing; the document is on the row, and the next save uses the next version.
- **DoD:** the two migrations applied in Lovable's SQL editor, then `avt-mcp` redeployed. Not done in this change.

## STYLE-1 — Style Learn draft is not a finished cut

- **Severity:** Low · **Confidence:** Confirmed (design) · **Status:** Open (in review; not deployed) · **Owner:** Products (AVT) · **Opened:** 2026-11-17
- **Class:** C (a new assembly EDL and an ffmpeg draft beside the timeline). Do not merge without architecture, product, and security sign-off. This change does not touch the locked garment-swap, keyframe, or face-restore path, and it does not ship.
- **Summary:** Style Learn measures a reference on the machine and plans a cut. Effects are recreated in code first (ffmpeg or `scripts/style/recipes.py`). A cutout can name MediaPipe, local and free. An effect that invents something that was not filmed stores the existing AVT function (`world-still-proxy` + Gemini, `dress-clip`, `montage-shot`, `runway-video-edit-proxy`, `wardrobe-vton-proxy`, `compose-look-proxy`, `faceswap-proxy`) and does not call it. `avt_style_library_save` writes `style_learn_profiles` and `style_learn_effects` once the migration is applied. This PR does not apply it and does not deploy.
- **Mitigations:** performance speed stays 1. RGB split, glitch, and heavy shake stay off that take. The migration grants `authenticated` only, owner RLS, no `service_role`. It does not touch `style_profiles`. Vision stays off and makes no network call. Generative rows are mappings, not new integrations.
- **Residual:** a global grade, grain, vignette, letterbox, and a mild zoom do change the pixels of a performance take. They do not redraw his face. A draft can still be mistaken for a delivered cut if someone posts it without the shot-rule check.
- **DoD:** not deployed. No Lovable publish, no edge redeploy, no SQL. Merge waits on the three sign-offs.

## RENDER-REMOTE-1 — Partnership chunk render on a rented VM or a Mac Studio

- **Severity:** Low · **Confidence:** Confirmed (design) · **Status:** Open (mitigated; not deployed) · **Owner:** Products (AVT) · **Opened:** 2026-11-22
- **Class:** C (orchestration of a paid VM, and a render host for the locked Partnership compositor). The compositor script is not modified. No Lovable publish, no edge redeploy, no SQL.
- **Summary:** `scripts/render/remote/remote_render.py` can plan a GCP `c4-standard-16`, an AWS `i7i.4xlarge` (stub only), or a local Apple Silicon Mac. A dry-run is the default and calls no cloud API. `--execute` on GCP creates an instance only when `AVT_REMOTE_RENDER_CONFIRM=1` is set. `--stage-from local` copies the lock tree with `gcloud compute scp` and pulls `final.mp4` back. That path does not use AVT tokens. `--cost-ceiling` (default $5 at the on-demand proposal rate) refuses the create when the 2-wide projection would exceed it and deletes the VM when elapsed cost would exceed it. The full-song 2-wide band is about $2.66–$2.96. A stacked second full decode is not the gate. `--recipe lock_v2` is a second recipe for the whole-song LOCK_v2 master. `--machine-type` accepts `c4-standard-16` (default, $0.79/h), `c4-standard-24` (24 vCPU, 90 GB, $1.21/h), `c4-standard-32` (32 vCPU, 120 GB, $1.59/h), and `c4-highmem-32` (32 vCPU, 248 GB, $2.12/h). `CPUS_ALL_REGIONS` is 32, and this project's C4 family quota is `CPUS_PER_VM_FAMILY` 24 in us-central1, so a 32-vCPU C4 create fails at gcloud. The dry-run says so. The 32 shapes stay in the price table. `c4-standard-24` at the doc size is 1.83–2.65 h, $2.22–$3.20. It refuses Spot (no preemptible quota). The default ceiling stays $5; a caller can pass a higher `--cost-ceiling` and execute still refuses when that shape's upper dollars would exceed it. At 28.81 GB the bands are c4-standard-16 2.48–3.44 h, $1.96–$2.72 and c4-standard-32 1.64–2.41 h, $2.61–$3.82. The v1e recipe, including its 0-pixel parity gate, is unchanged.
- **Mitigations:** no project id is baked in (the audit found none usable for Compute). Secrets go to the guest in a mode-0600 file over scp, not instance metadata, and the guest trap deletes that file. Local stage does not put AVT tokens in that file. The orchestrator deletes the instance on every exit after a successful create. The instance also has `--max-run-duration` with termination action DELETE, shortened to the cost ceiling, and the guest arms `shutdown -h`. A 12-frame parity check must show 0 differing pixels before the full v1e render. The AWS path cannot create an instance. Local execute hashes the lock tree before create and the guest hashes it again before the parity gate. LOCK_v2 hashes `SHA256SUMS` and every manifest row on the launcher and again on the guest before any render step. Its projection includes the ~29 GB transfer and the ffmpeg/Python install, and execute refuses when that upper bound exceeds the ceiling. A guest failure pulls `/var/avt/guest.log` before delete. Acceptance is per-frame md5 lists, not container hashes. Remote paths are one shell word (the first LOCK_v2 execute aborted on `PARTNERSHIP - CEASE & DESIST MASTER  - 11.15.26.wav` because the unquoted scp target was parsed by the remote shell). The second execute failed because the Debian ssh user cannot create `/workspace`. The third execute then died with `OSError: Argument list too long` because the size probe put every manifest path on one gcloud argv. The fourth died because OpenSSH 10 scp is SFTP and treated the shell quotes as part of the filename. Unsafe names are staged under `/workspace/.avt-incoming` and moved with `mv`. `--path-preflight` must be N/N before create. Inputs sit on `avt-lock-v2-inputs` (60 GB hyperdisk-balanced, $0.16/day), which is not deleted with the VM. The probe list is now a file, and mkdir commands are split under 128 KB. A failed create writes the gcloud stderr to `execute.log` and `prepare_failure.log`. The first ssh now `sudo mkdir`s and chowns `/workspace`, `/tmp/avt-remote`, and `/tmp/claudia_lockrepro` to that user, probes a write under `/workspace/partnership`, and stops before the large copy if the probe fails. `/var/avt` stays root mode 700. Pull-back sudo-copies its outputs to `/tmp/avt-pull` so the login user can scp them. A failed prepare step writes its argv and the last output lines to `<output>/prepare_failure.log` before the delete. A file already on the guest at the manifest byte size is not sent again.
- **Residual:** a person who sets the confirm variable and has a GCP project spends the proposal rate (about $0.79/h on demand) until the instance is deleted, and at most the ceiling (default $5; the armed max-run at that ceiling is 22784s). Spot price is not quoted, and the guard still uses the on-demand rate. Plate memmaps and the 4K ProRes deliverables are not on AVT, so an AVT-stage GCP execute stays blocked until those files are in storage or the work tree. Local stage reads them from the launcher's disk instead. The scp path needs a network route to the VM; the service account is not granted a storage role. LOCK_v2's final_render band divides the measured per-process rate by `floor(vCPU/4)`, with the high end at 70% of that split. The state pass and the lock repros stay one process. A VM slower than the band is stopped by the elapsed-cost delete rather than by a container hash. `c4-highmem-32` does not add workers over `c4-standard-32`, because both are CPU-capped at 5 v1e and 8 final; it costs more ($5.10 on the high end at the doc size). Skip-existing matches byte size, not a second hash; the launcher already hashed the tree before create, and a fresh VM has no files to skip. The v1e transfer plan stays at 100 Mbit/s. The LOCK_v2 plan uses 30 MB/s, under the 53 MB/s that execute measured. A 32-vCPU run at $1.59/h spends faster than the $0.79/h shape, still capped by the ceiling the caller passed.
- **DoD:** dry-run on a machine with no gcloud prints the plan and creates nothing. Not run against a live project in this change.

## CAMMOVE-1 — Camera-move planner describes a paid fal request and does not send it

- **Severity:** Low · **Confidence:** Confirmed (design) · **Status:** Open (not deployed) · **Owner:** Products (AVT) · **Opened:** 2026-11-26
- **Class:** C (a fal Seedance payload). Do not merge without architecture, product, and security sign-off. No Lovable Publish, no edge redeploy, and no SQL in this change.
- **Summary:** The camera-move library builds a `bytedance/seedance-2.5/reference-to-video` body (`video_urls`) and the Control Center `fal-run` envelope. `submitted` is false. AVT holds no Fal key. The model id is not on an allowlist in this repo. The default plate generates no person. See `docs/camera-moves/FAL_SEEDANCE.md`.
- **Mitigations:** the planner has no `fetch`. `generate_audio` is false. An http URL is dropped. A performance plate does not attach a face photo. A non-performance shot is refused without `face_check` or `put_back`.
- **Residual:** a later change that posts the envelope would spend Fal money and would redraw a plate. The pill clips are not in storage until someone runs the stage script and uploads them.
- **DoD:** not deployed. Tests cover the unsent body. No provider-live call.

## ALTER-1 — ALTER builds a paid Seedance edit of his take

- **Severity:** Medium · **Confidence:** Confirmed (one live draft, 26 Nov 2026) · **Status:** Open (mitigated) · **Owner:** Products (AVT) · **Opened:** 2026-11-26 · **Updated:** 2026-11-27 (identity readings)
- **Class:** C (a provider payload that redraws him on a performance take). Architecture, product and security sign-off before merge. No SQL. Live only after Lovable Publish and an `avt-mcp` redeploy.
- **Summary:** `avt_alter_plan` builds the arguments of one `avt_call`: `proxy-provider-call` -> Control Center `video-providers-higgsfield-model`, variant `seedance-2.5-edit`, 480p, `generate_audio: false`, the take as `referenceVideoUrl`, an optional target frame and up to four face photographs. It sends nothing. A person or an agent sends it with `avt_call`, which bills the owner's Higgsfield API balance at list price. The clip is conformed and scored offline (`scripts/alter/run_draft.py`); `avt_alter_check` judges the numbers. A full-resolution call is built only for a draft whose mouth passed and whose face has Fendi's quoted words (`face_approval`); no identity line is certified, so a number does not stand in for them. See `docs/recipes/ALTER_ACTION_ON_A_RAPPING_TAKE.md`, `docs/alter/METHOD.md`, `docs/alter/TEST_2026-11-26.md`.
- **Mitigations:** no `fetch` anywhere in `_shared/alter`. Only https links without credentials pass. A request that is not ready carries no call at all (`draft: null`), so a broken prompt cannot be copied into `avt_call`. A handed-in report is judged again from its numbers (`judge.ts` `rejudge`), with shape and range checks; malformed arguments are tool errors, not throws. Both catalogs that `avt-mcp` loads (ALTER's and, since the merge of #533, the camera moves') are generated TypeScript modules: no JSON module sits in its load path, and a test pins that. The mouth gates were measured on his footage (`docs/alter/CALIBRATION_2026-11-26.md`). The paid step is the existing `avt_call` path with its existing owner check; ALTER adds no new way to spend. His original face is no longer laid back onto a redraw: Fendi failed that step on 27 Nov 2026 and the tool says so in every plan and check.
- **Residual:** (1) no identity number clears his face. First readings on 27 Nov 2026 (`docs/alter/IDENTITY_2026-11-27.md`): the draft he passed 0.021, the put-back he failed 0.010, him on other takes 0.21 to 0.30, no rejected face measured, so the inherited 0.25 line is not certified (`IDENTITY_GATE_CERTIFIED = false`): above it fails, under it clears nothing. Before that change a number under 0.25 would have built the full-resolution call without his words. The model (InsightFace `buffalo_l`, checksum pinned in `track_mouth.py`) is in `$AVT_MODELS` and scores every draft: its makers' README says the trained models are for non-commercial research only, and Fendi decided on 27 Nov 2026 that this line is not a stop on using the tool (his words in `docs/alter/IDENTITY_2026-11-27.md`); it measures drafts locally and is not redistributed. The face is cleared by Fendi's eye and by words a caller passes as `face_approval`: the tool cannot tell his real words from invented ones. Unlike `grok_approval`, it is not enforced on `avt_call`: the same caller can send a full-resolution body by hand without it. `draft_check` and `face_approval` are a checklist that keeps an honest caller on the run sheet, not a spend control; the plan's note says the words are unverified and that the server read no video. Enforcement, if wanted, belongs beside the Grok gate in `avt-mcp` (a product decision, not made here). (2) The gates do not see a face that slides in motion: the failed put-back scored higher on the mouth gate than the clean redraw. Two steadiness measures (`scripts/alter/face_evidence.py`) read that pair the right way round; they are printed with every draft and recorded when he judges it, and gate nothing; a line is derived only from the Meditate test group (Fendi, 27 Nov 2026; `docs/alter/IDENTITY_2026-11-27.md` "The test group"). (3) `action` mode rests on one sample. (4) A signed link to his footage and his face photographs goes to Control Center and on to Higgsfield, as recipe F already does. (5) No spend cap: three paid tries per shot is a rule for the caller, not a control.
- **DoD:** merged with the three sign-offs; `avt-mcp` redeployed and `tools/list` answering with 74 tools straight after (redeploy the previous commit at once if it does not); `avt_alter_plan` answers on the live server; the offline pipeline reproduces the 26 Nov scores from the stored raw draft.

## MODEL-1 — Local model weights fetched from an unpinned URL and loaded unchecked

- **Severity:** Low · **Confidence:** Confirmed · **Status:** Open (mitigated for one consumer) · **Owner:** Products (AVT) · **Opened:** 2026-11-25
- **Summary:** `scripts/edit/camera_engine.py` `plate_depth` downloads `depth_anything_v2_small.onnx` with `curl` from a Hugging Face `resolve/main` URL when the file is missing, and opens whatever file is at that path with onnxruntime. Nothing checks the file's hash. A changed upstream file or a swapped local file would be loaded as the depth model by every tool that calls `plate_depth` (`camera_engine.py`, `camera_coverage.py`'s 2.5D path).
- **Mitigations:** `scripts/edit/lens_look.py` (2026-11-25) never downloads: it refuses when the file is absent and loads only the file whose sha256 equals the one pinned in its source (`DEPTH_MODEL_SHA256`, the hash Hugging Face published for the file fetched to the T7 that day). An ONNX model is data run by onnxruntime, not Python code; the scripts run offline on the owner's Mac with no provider key in reach.
- **Residual:** `camera_engine.py` itself still downloads and loads unchecked. Found by the security review of PR 531; left alone there because that file is the proven camera stack and was out of that change's scope. Second consumer, found by the reviews of PR 544 (27 Nov 2026): `scripts/qa/realism_gate.py` downloads `arcface_w600k_r50.onnx` (and a CLIP model) from unpinned Hugging Face `resolve/main` URLs into `~/.cache/avt` and loads them unchecked. That ArcFace file is InsightFace's (licence line and Fendi's decision to use the model: ALTER-1 and `supabase/functions/_shared/alter/NOTICE.md`); the script was last used for research on 1 to 4 Oct 2026. It is unchanged here. The ALTER tracker (`scripts/alter/track_mouth.py`) never downloads and loads only the bytes whose sha256 equals its pin.
- **DoD:** `plate_depth` verifies the pinned sha256 before `InferenceSession` and does not download without the operator asking; `realism_gate.py` does the same for its two models, and its identity model is one Fendi has cleared for use.

---

## SEC-7 — An encoded dot segment passed the storage owner check

- **Severity:** High (with SEC-4 open: any signed-in user) · **Confidence:** Confirmed by logic and by the URL parser of Node and Deno (an independent security review of PR #538, 26 Nov 2026); the live request was not run · **Status:** Fixed in code (PR #538); live in a function only once that function is redeployed · **Owner:** Platform (AVT) · **Opened:** 2026-11-26
- **Summary:** `wellFormedObjectPath` (`supabase/functions/_shared/storageAccess.ts`) refused a literal `..` segment but not `%2e%2e`. A caller can write `file_url` on their own `project_assets` row, so `<own uid>/%2e%2e/<other uid>/<project>/x.png` passed `callerMayRead` as the owner's folder. The storage client puts the key into the request URL as it is and the URL parser resolves the encoded dot segment, so the service role signed `<other uid>/<project>/x.png` and the link went to the provider. `?` and `#` cut a key short the same way.
- **Reach:** every function that signs through `signForCaller` or checks through `callerMayRead` (18 at the time: `switchx-background-proxy`, `world-still-proxy`, `matte-video-proxy`, `wardrobe-vton-proxy`, `faceswap-proxy`, `jacket-inpaint-proxy`, `asset-derivative`, `sam3-segment-proxy`, `runway-video-edit-proxy`, `make-scrub-proxy-proxy`, `architecture-c-still-repair-proxy`, `grok-broll-proxy`, `grok-image-garment-proxy`, `grok-video-edit-proxy`, `grok-image-look-composite`, and `wardrobe-video-frame-extract-proxy`, `wardrobe-video-lucy-proxy`, `wardrobe-video-reassemble-proxy`). It reopened what SEC-4's storage fix closed on 12 Oct 2026.
- **Fix (PR #538):** the check refuses `%`, `?` and `#` anywhere in a key. No stored `project_assets.file_url` carries any of the three (read 26 Nov 2026), and uploads through avt-mcp already refuse `%`. Unit tests name the attack path and show what the parser does with it.
- **Residual:** the fix is in a shared file that each function bundles at deploy. `switchx-background-proxy` is redeployed with PR #538; the other seventeen carry the old check until each is next redeployed.
- **DoD:** all eighteen redeployed from a commit at or after PR #538, named in the handoff; an integration test that asks a live function to sign `<own uid>/%2e%2e/<other uid>/…` and is refused.

## SWITCHX-1 — Beeble SwitchX lanes: uncapped spend, footage to a vendor, advisory guards

- **Severity:** Medium · **Confidence:** Confirmed (security and architecture reviews of PR #538, 26 Nov 2026) · **Status:** Open (mitigated) · **Owner:** Products (AVT) · **Opened:** 2026-11-26
- **Summary:** `switchx-background-proxy` sends the caller's take, and since PR #538 a matte and a reference picture, to Beeble through Control Center, which holds the paid key. Lanes: `switchx_background` and `switchx_keep_mask` (a candidate under benchmark for clothing changes; no approved asset).
- **Mitigations:** sign-in required (not anonymous); every file read as the caller and signed only after the owner check; one record written before the spend; one job per asset and lane in flight; at most 240 frames and 200 MB per file; the matte must carry the take's measured frame count; `dryRun` answers the estimate with nothing signed, recorded or sent; a keep-mask job that Control Center did not run as one is filed failed (`cc_mode_mismatch`); no signed link is kept in the record or in an upstream error.
- **Residual:** (1) no per-user cap: the in-flight guard is check-then-insert and keyed by asset and lane on rows the caller can edit, so a second asset row for the same file gets past it; (2) the length and frame count are the caller's own words on their row (the measured columns of migration 20261113120000 are not applied, STORE-5); only the size is read off storage; (3) the status path pins Beeble's job id against a second field of the same caller-editable row; (4) no `idempotency_key` and no fetch timeout, so a lost answer after Control Center submitted files the row failed while the vendor bills; (5) no seed or file hash on the record, so a run is not reproducible; (6) Beeble does not say which SwitchX version the pay-as-you-go API serves.
- **DoD:** a per-user cap on running SwitchX jobs; frames and length measured server-side or from the applied measured columns; an idempotency key and the vendor's seed on the record; the keep-mask lane either benchmarked against Genjutsu + put-back and written into `docs/PROBLEM_INDEX.md`, or removed.

---

## MONTAGE-1 — `montage-shot` continuous take at 1080p: a higher, uncapped spend per call

- **Severity:** Medium · **Confidence:** Confirmed (design; no 1080p call has run) · **Status:** Open, moved 2026-11-27 (PR #551).
- **Owner:** Products (AVT). Class C: architecture, product (Fendi, on spend) and security sign-off.
- **What moved.** `continuous.resolution` lets a signed-in owner ask `montage-shot` for a 1080p Seedance 2.5 reference take. By the published token rule (`_shared/montagePrompt.ts` `SEEDANCE_TOKENS`, `seedanceUsd`) the one-call list ceiling rises from $7.49 (720p, 15 s out, 12 s reference take) to **$18.42**; without a take, 15 s is $6.93 at 720p and $17.06 at 1080p.
- **Unverified.** Only 720p has ever been charged (`config/provider_rates.json` `"charged": ["720p"]`): the 1080p figure is an estimate, not a price. Control Center's `video-providers-higgsfield-model` source accepts and forwards `resolution: "1080p"` for `seedance-2.5-reference` (read on GitHub in the architecture review, 27 Nov 2026; its deployed version was not checked). Whether Higgsfield renders it at 1080x1920, and what it charges, is untested until the first run: probe the first clip's size before use (nothing at ingest records width and height).
- **What holds.** The size is opt-in by name; absent or null is 720p and the montage and b-roll montage stay at 720p. Only the two literals pass (`plan.ts`, strict equality, before anything is signed, recorded or sent). A dry run shows the higher estimate, the request's size and `estimateNote`. The caller-JWT and RLS path is untouched; nothing new is logged or returned.
- **What does not hold (existing gaps, larger at this size).** No server-side spend cap, rate limit, in-flight check or idempotency key in `montage-shot`; `proxy-provider-call` forwards any body for any bearer; the MCP gates only Grok, so a 1080p take needs no owner words in code. A retry after a client timeout is a new paid job. The billed input seconds come from the asset row's recorded length, not the file (SEC-4). An upstream error is stored and returned as it comes.
- **Meanwhile.** Project rule for agents: a dry run first, and a 1080p call only on Fendi's own words (Meditate, 27 Nov 2026: "Skip and run 1080").
- **Done when.** One billed 1080p run is reconciled against the invoice and `"charged"` in `config/provider_rates.json` is updated; then either an approval string for 1080p beside the Grok gate or a refusal of a second in-flight job per shot is added, or the gap is accepted in writing.

## MODELCHOICE-1 — Every generation button offers every model (Animate the plate, treatment writer, lyric scenes)

- **Severity:** Medium · **Confidence:** Confirmed (design; no call through the new routes has run) · **Status:** Open, moved 2026-12-08.
- **Owner:** Products (AVT). Class C (providers): architecture, product (Fendi asked for it, 8 Dec 2026: "the user gets to pick") and security sign-off.
- **What moved.** Animate the plate takes a model from `PLATE_MODELS` (`src/lib/composite/plateMotion.ts`): Seedance 2.5 (default, 1080p, about $3.26 for 5 s), Wan 3.0, Kling 4.0, Kling 2.5, Veo 3.1 (`video-providers-veo-generate`, job provider `veo`, 8 s at 1080p, about $4; Control Center #90 sends `allow_adult` with a starting image), Grok Imagine (`video-providers-grok-generate`). The writers take a model from `_shared/textModelList.ts`: Grok via xAI (`XAI_API_KEY`) or Gemini / GPT via the Lovable AI gateway (`LOVABLE_API_KEY`). An unlisted non-Grok name is refused.
- **Unverified.** Prices for Wan 3.0 and Kling 4.0 are the provider's lowest listed rates; the gateway's per-token prices are estimates. Whether the gateway accepts `response_format: json_schema` for Gemini is untested (a 400 naming the schema retries once with a JSON object and the schema in the instructions). A Veo clip comes back through Control Center's inline path, which fails for clips over the response limit (`_shared/ingestClip.ts`); An 8 s 1080p Veo clip may exceed that limit.
- **What holds.** The default plate model is the approved route (Seedance); the picker shows the model and price before the confirm, and the dry run sends nothing. One in-flight animation per still (`findLivePlateJob`). Every endpoint was already on `proxy-provider-call`'s allowlist; no new secret was added. The MCP's per-call `grok_approval` gate was removed on Fendi's word (8 Dec 2026: the model is picked with him while the video is mapped, "This should not be hard coded in the tool"): no model, Grok included, is now gated in code; the control is the approved map.
- **Done when.** One run per new route is reconciled against its bill, and one gateway writer run has returned a usable treatment.

## SKILL-1 — A drafted method can become the locked standard without a second look

- **Severity:** Medium · **Confidence:** Confirmed (the publish function checked only a passing validation) · **Status:** Mitigated in code, 2026-12-10. Live once the migration is applied and `avt-mcp` is redeployed.
- **Owner:** Products (AVT). Class C (the gate is row-level security plus two security-definer functions on the existing approver list).
- **What changed.** A new skill version names the render or job ids and the asset ids of the work it came from. `avt_skill_publish` refuses unless that exact version has a passing validation, a passing method audit by someone other than the author, and Fendi's approval. Fendi approves in the app. A designated approver agent approves only with his exact words and the time he said them. The author cannot audit. The author and the auditor cannot approve. Editing a version is refused; a new draft starts the audit and the approval over. `free_settings` are per-shot creative values and are not compared.
- **What stays.** The nine skills already published stay published and are marked `published_before_audit`. Effect publish is unchanged.
- **Residual.** The second look is another agent. A pass still needs Fendi, or his words logged by a designated approver. The mechanical check compares `method_settings` to the recorded jobs; steps and tool versions are in that side-by-side for the reviewer to judge.

## WORKER-LOCK-1 — The aim lock did not reach the picture on a keyframed move

- **Severity:** Low · **Confidence:** Confirmed · **Status:** Mitigated (live 10 Dec 2026; DoD met) · **Owner:** Platform (AVT) · **Opened:** 2026-12-10
- **Class:** C (rendering: the launcher every crane pass runs through).
- **Summary:** a shot's aim lock is applied by `workers/blender/crane_launch.py` as a lens shift solved before each frame renders. A move that goes out as keys (any move with keyframes, and a single move with an ease other than sine or linear) makes `terrace_set2.py` write the lens shift as animation curves, and Blender reads a curve again when the frame renders, so the solved shift was thrown away. The job log still printed `LOCK_VIEW ... x 0.5000 y 0.4500` because that line is measured before the render. Found on Meditate B1's first preview (job `38077219`, 10 Dec 2026): the log said his face was held at 0.50 across, 0.45 down; the file had it at 0.43, 0.57 on frame 1 and 0.38, 0.69 on frame 131. T1's keyed move had the same fault (job `b8a96ee0`: 0.46, 0.55 on frame 1 and 0.42, 0.64 on frame 100, while its log printed `LOCK_VIEW frame 100 x 0.5000 y 0.4500`), so the framing he judged on that move was the move with no lock. A single sine or linear move writes no curves and was not affected.
- **Fix:** with a lock on, the launcher samples the shift's curves once for every frame, removes those two curves only, and sets the shift by hand. Before a frame renders it puts the move's own shift on the camera, measures the unlocked aim there, and then puts the lock's solved shift in its place (the lock replaces the shift, as it does on a single move). The rendered frame keeps that shift until the frame number changes, so what the set script measures after a render (`track.json`) is the picture; a new frame gets the move's own shift back. A move with keys and no shift curve to take over fails the job with `LOCK_FAIL` instead of rendering unlocked. With no lock, nothing is sampled or removed.
- **Also changed, on any locked move:** the unlocked aim used to be measured with the lens shift forced to zero. It is now measured at the move's own shift (the keyed value, or the set script's base shift on a single move). That matters where the lock is not at full strength: the first frame of a blend in, a follow below 100, and the frames outside the lock's window, which now show the move's own picture on both kinds of move. A single move used to keep the last lock's shift after the lock ended; it now goes back to its own.
- **Proof before merge (VERIFIED):** `workers/blender/lock_keyed_probe.py`, run in headless Blender 5.3 on the Studio with the launcher's real `install`, `sample_lock` and `solve_shift` on a keyed lens and shift: 14 checks pass, each within 0.006 of the frame, about one pixel of the probe's 200 (held on the target on five frames; frame 1 of a blend in, and the frames before and after a lock window, equal the unlocked render; the shift read straight after a locked render is the lock's; a single move behaves the same). The same probe on `main`'s launcher fails 9 of them. It is a synthetic scene: it does not run `terrace_set2.py --keys`, a frames list or the three passes. The handlers are covered by this hand-run probe only, not by CI. `subject_lock_test.py` covers the table, the two curve layouts and the move's-own-shift rule with stand-in objects, not Blender's.
- **Residual:** a saved move with a lock and keys renders differently after this fix: it now does what the box says. T1's saved move is one; B1's is the first real shot. A saved single move with a lock that eases in or ends before the last frame also changes a little (the zero-shift measurement above). No locked shot (B6, C1) was rendered with a lock. A lock with an empty "Lock until frame" has no strength on any frame, and renders the move's own picture. The lock's end frame is only logged when that frame is rendered. `terrace_set2.py` sets its keys' interpolation through `action.fcurves`, which Blender 5 does not have; every frame is keyed, so the sampled table does not depend on it (not otherwise checked here).
- **DoD:** the worker restarted on the merge commit; B1 previewed through AVT with its saved move (aim held from frame 1 to 131, no blend); his face measured in the file within 0.02 of the lock's target on frames 1, 66 and 131; the job log carries the `LOCK_CHECK keyed lens shift taken over` line.
- **Live run, 10 Dec 2026 (VERIFIED):** PR #629 merged as `e52ae306`; the worker restarted on it. B1 previewed through AVT with its saved move (keyed push and lens zoom, aim held from frame 1 to 131 at 0.50, 0.45, no blend): job `4c84cf49` finished (131 frames, 540×960, $0) and logged `LOCK_CHECK keyed lens shift taken over on 131 frames` on each pass. In the file, a face detector's mouth point sits at 0.496, 0.438 on frame 1, 0.493, 0.438 on frame 66 and 0.486, 0.436 on frame 131: one point on him held within 0.014 of the target while his face doubles in size. The same shot on the worker before the fix (job `38077219`) had his face centre at 0.43, 0.57 on frame 1 and 0.38, 0.69 on frame 131. No step between frames is over 2.5 times the median. Not shown to Fendi as a clip yet: it goes to him with the song.
