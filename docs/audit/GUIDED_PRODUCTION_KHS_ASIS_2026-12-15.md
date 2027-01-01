# KHS Sports Academy Dubai — as-is audit (Guided Production draft)

**When:** 15 Dec 2026 · ~4:23–4:29 PM CT  
**Where:** Lovable draft `drft_01m9wcxf0hfqdbmvxmqqq94g83` (thread `thr_v068atnz2qvk`)  
**Code audited:** `c213c572` (fail-closed gap-closing pass half-finished; paused for this audit)  
**Audit commit (roadmap only):** `b5db0da9`  
**Constraints observed:** no spend, no publish/deploy, no Meditate, no fabricated approvals, no implementation fixes

Source request: owner message on the draft at 22:23 UTC asking for an independent end-to-end attempt of the KHS commercial **as is**.

Live AVT Cloud has **no** project titled KHS / Sports Academy / Dubai. The fixture exists only in this draft’s local Supabase.

---

## Verdict

The KHS commercial **cannot** be completed in this draft today. It stops earlier than the guide’s next-step card suggests.

**First blocker:** Storyboard / Review / Export show **0 shots**. The stored KHS shot is a plain `shots` row (beats in notes), not a board shot from a treatment, so the board does not list it. Only Guided Production and the shot’s own page see it.

Behind that: **0 sign-offs**, **0 pinned methods**, and **no published method** for a generated clip in this draft (26 method kinds all Blocked). Generation paths refuse with “no pinned method.”

---

## Stored KHS state (draft DB)

| Item | Count / note |
|---|---|
| Project | draft-only KHS Sports Academy Dubai |
| Shots | 1 (0–15 s; five beats as plain notes) |
| Reference files | 2 (incl. motion-reference mp4 + logo PDF) |
| Sign-offs | 0 |
| Pinned methods | 0 |
| Jobs / skill runs / selects / cuts | 0 |

---

## Workflow attempt (furthest safe stage)

1. **Treatment / Storyboard — first blocker.** Empty treatment; board counts 0 shots. Guide still shows next step “Storyboard sign-off” (button present; not pressed).
2. **Methods.** All 26 kinds Blocked. “Generated clip” has no approved method. Only an example clip-edit fixture exists (not a real approval).
3. **Server decisions** (RPC / dry-run only; no provider spend; refused job write left 0 rows):
   - Generated clip, storyboard still, logo still edit, moving plate → refused (no pinned method).
   - Unknown job kind → refused.
   - Real `provider_jobs` insert as the app would → refused by DB.
   - Treatment draft / storyboard review (prep) → would be admitted; not run (paid).
4. **Free plan-only:**
   - `world-still-proxy` dryRun → plan returned (~$0.07 estimate); nothing billed.
   - `montage-shot` dryRun on the KHS shot → refused (“no scene of this board covers 0 s”).
5. **Preview / export:** Review “no shots to play”; Timeline empty; Export offers project package only (0 shots, 2 refs) — not built. No preview rendered. Only clip in project is the reference reel.

---

## Missing features confirmed

| Need | Finding |
|---|---|
| Logo PDF → exact decal | No conversion step; logo remains PDF; no decal placement path |
| Structured beats | App supports timed events on **board** shots; KHS timings are notes only |
| Motion-reference-only | **Not protected.** Selects offers `KHS-motion-reference.mp4` as a cuttable clip |
| Verified commercial method | None in registry for this shot type |

---

## Tests run (draft)

| Check | Result |
|---|---|
| `node scripts/db/guided-production-boundary.mjs` | **53/53** passed |
| `node scripts/db/provider-dispatch-boundary.mjs` | **40/42** passed |
| `bunx vitest run --maxWorkers=2` | **4,530** passed, **1** failed, 47 skipped |
| `bun run build` | passed |
| Browser walk-through | no page errors; only free stills dry-run called |

- Two dispatch-boundary failures: fixtures use a job row that matches no method; unfinished fail-closed pass now refuses that row (checks outdated; not fixed in audit).
- Suite failure: `avt-mcp/contract.test.ts` (catalog out of date).

---

## Gap-closing pass status (paused)

From §1 before the audit interrupted it:

- Fail-closed SQL / `provider_job_tasks` landed in `c213c572`.
- Still unfinished: mocked refusal tests for the seven job tools, boundary-script updates, coverage audit doc refresh.

---

## Not deploy-ready

Do not publish or redeploy from this draft until: board shots exist for KHS (or creation UI writes them), methods are published/pinned with real sign-offs, reference-only protection works, logo pipeline exists, and the unfinished fail-closed tests/docs are finished. Owner creative/spend decisions remain separate.
