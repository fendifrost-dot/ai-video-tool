# Cursor handoff | AVT Guided Production and KHS Dubai

**Source (authoritative):** Fendi Control Center Muse workboard ASSIGNMENT `4f3df67b-a198-4dac-81ba-3d4715c652bc`  
**Actor:** chatgpt → **addressed_agent:** cursor-mac · **role:** coding  
**Posted:** 2026-12-15 12:23 PM CT (`2026-12-15 18:23:06 UTC`)  
**Evidence ref:** https://chatgpt.com/library?file_id=libfile_fde3_f-6b7cc9eaa9f4819186a365cd8976db9b_d7f41c43f90c8191b4be76c8a140c0a0&account_id=personal  
**Domain:** `ai_technical_systems`

This file archives the workboard body so agents can recover the brief without the ChatGPT library login wall. Prefer the live workboard row if it is later amended.

---

[CURSOR HANDOFF] AVT Guided Production + KHS Dubai | Continue the Lovable draft. KHS only. Leave Meditate untouched. No paid generation or deployment.

# Cursor handoff | AVT Guided Production and KHS Dubai
15 December 2026 · Owner Fendi Frost · Implementation brief

## Assignment

Finish the existing Lovable draft in AVT. Make a proven production method repeatable across videos and agents. An operator should open a shot, see the next required action, run the approved version, inspect the result and resume later without reconstructing a prompt or searching old conversations. Deliver working frontend controls, server enforcement and evidence for each path.

**Leave Meditate completely untouched.** It is finished. Never open, query, render, migrate individually or use it as a fixture. Use isolated KHS draft data and synthetic fixtures only. No paid generation, live changes, publication or invented approvals during the build. Keep original media private and out of Git.

## Recover the work before editing

- [Canonical repository](https://github.com/fendifrost-dot/ai-video-tool) · main
- [Lovable draft](https://lovable.dev/projects/bd21b544-c7b8-4780-bdde-391ac9d4bfa8?thread=thr_v068atnz2qvk) · drft_01m9wcxf0hfqdbmvxmqqq94g83
- [Draft preview](https://id-preview-1--bd21b544-c7b8-4780-bdde-391ac9d4bfa8.lovable.app)
- Base add321ef3e1e4a5e9e3e5e126185a5f2c630cf99
- Draft and preview 966b25d468530dfd5698c1b23655e2cf1a043ba0 at handoff. Ready for inspection, unpublished.

Read AGENTS.md, CLAUDE.md, .deployment/manifest.yml, docs/AGENT_BOOTSTRAP.md, docs/_shared/{HARD_RULES,VERIFIED_METHODS,ENGINEERING}.md and docs/ARCHITECTURE_REVIEW.md. Verify remote, branch, clean worktree, current main and draft heads. Compare both with the base. Do not assume Lovable commits exist on GitHub. If missing, retrieve the complete Lovable draft diff including new files, pagination and migrations through authorized access, or work in that draft. If inaccessible, report exactly what is missing before implementing overlapping changes. Preserve concurrent work. Do not accept the draft to obtain code.

Start with docs/audit/GUIDED_PRODUCTION_COVERAGE_2026-12-15.md and docs/reviews/GUIDED_PRODUCTION_CLASS_C_2026-12-15.md in the draft. Reconcile any earlier Cursor audit you can locate. Use Lovable-managed infrastructure only. Reconcile Drizzle 0012–0015 with corresponding Supabase migrations. Never apply both sets blindly.

## Existing implementation map

| Area | Inspect first |
| --- | --- |
| Entry points | src/routes/projects.$id.guided.tsx, src/pages/GuidedProductionPage.tsx, ProjectSidebar.tsx, ShotDetailPage.tsx |
| Controls | src/components/guided/{GuidedProductionPanel,MethodsPanel,SelectsPanel}.tsx and toolMap.ts |
| Data and editing | src/lib/queries/guidedProduction.ts, src/lib/production/{montagePlan,coverage}.ts |
| Enforcement | supabase/functions/_shared/{guidedProduction,dispatchGuard}.ts, corresponding SQL functions and job triggers, avt-mcp contract and generated catalog |
| Tests | scripts/db/guided-production-boundary.mjs, scripts/db/provider-dispatch-boundary.mjs, dispatchGuard.handlers.test.ts and adjacent suites |

Lovable reported 53 job checks, 42 direct-call checks, 8 picker browser checks, 357 test files passing and one skipped. Provider tests used stubs. Reproduce these on the integrated branch. No photoreal output or end-to-end production render was verified. Draft fixtures do not transfer when accepted.

## 1 · Close the execution gaps first

Build a coverage table from actual executable routes. Map each operation to its UI action, MCP/API entry, job or direct provider call, method/version, required evidence, cost boundary and test. Make CI flag newly unclassified operations or missing UI access. Classify preparation, generation, review and export separately. Keep safe preparation available before storyboard approval.

- Trace unmapped job writes for face swap, lip sync, matte, Runway edit, background swap, storyboard stills and montage sends beyond silent B-roll. Reconcile the initial 23 suspected direct paths against 21 guarded handlers. Check artist-only look images and style training, jacket-inpaint continuation, nonstandard file paths and grok-video-edit-proxy. Test an actual refusal with mocked outbound calls for each.
- Derive ownership and scope from persisted records. Require the same server decision for browser, MCP, direct API, job insert, retry and worker execution. Recheck before spending. Unknown guided operations, mixed ownership, ambiguous scope, stale proof and database failure must block with an actionable reason. Avoid double charging on replay. Preserve explicitly classified legacy behavior without letting a caller omit the project to bypass a gate.
- Check whether storyboard batches, plate animation and clothing swap incorrectly require a second generic generated-clip pin. Model real dependencies explicitly. Existing projects opt in without losing approvals. New projects start guided. Agents cannot disable enforcement, approve their own work or grant rights.
- Persist ordered evidence scoped to project, shot, method version, relevant input hashes and output. Reject empty, failed, skipped or out-of-order evidence. Invalidate dependent steps on material changes. Test that unrelated metadata edits retain valid evidence. Show who did what, when and against which artifact.

## 2 · Make the frontend the production workflow

Keep one project sidebar entry and the same guide on shot detail. Show the current shot, thumbnail, progress, one clear next action and the exact reason when blocked. Put methods, history and advanced controls behind expandable sections. Test phone and desktop. Avoid duplicate menus and developer terminology.

Wire actions to the actual scoped tool with shot, assets, pinned version and settings prefilled. Return job status, preview, errors, evidence and next step to the guide. A generic link to Setup or Timeline alone is insufficient. Persist across refresh, new sign-in and agent handoff. Distinguish an empty registry from an unavailable service. Show which prerequisites are missing and how to resolve them.

Read every matching AVT skill and its recipe before execution. Reuse the existing registry. For gaps, create versioned candidate recipes with inputs, exact settings, dependencies, checkpoints, QA criteria, failure recovery and example evidence. Keep experimental runs isolated from production. A controlled test may validate a candidate without promoting it. Only publish as verified after evidence, review and authentic owner approval under repository rules. Never fabricate sign-offs to unblock a test.

## 3 · Complete salvage, montage and independent review

- Preserve original takes including rejected ones. Propose good ranges around timestamped defects, let the editor adjust in/out points and preview handles. Keep source ID, exact timebase, QA reason, rights, reuse approval and usage history. Rejection of a take never automatically clears its segments.
- Enforce motion-reference-only status in search, selects, API, timeline and export. This failed in the KHS dry run. Never reuse the supplied reel as finished footage. Require explicit cross-project clearance and respect revocation.
- Store beats as structured frame ranges and events. Bind approved selects to beats or lyric cues, match movement and continuity, avoid repeated footage and show gaps before requesting generation. Produce a playable AVT edit-render preview and editable decision list. Offer alternatives only when suitable footage exists.
- Independently review the assembled output with motion and audio, inspect cut boundaries frame by frame, flag timestamps and severity, and return affected ranges for repair. Protect source resolution. Limit automated revision rounds to three and report unresolved issues. Require human final approval. Never equate a successful render with visual acceptance.

## 4 · KHS Sports Academy Dubai acceptance case

Locate the private draft project KHS Sports Academy Dubai, shot 001. Recreate only in an isolated test workspace if necessary. Original references are ScreenRecording_12-15-2026 03-06-45_1.mp4 and KHS LOGO FINAL_RED (1).pdf. The recording includes social UI, pauses and repeated playback. Use it to study motion only. The PDF is an owner-supplied reference, without a recorded brand licence. Resolve usage evidence before production use. Do not infer a licence.

**Proposed creative direction, awaiting storyboard and style approval.** Vertical 9:16, 15 seconds, one low locked wide shot at golden hour. Use Dubai’s Coca-Cola Arena exterior as architectural inspiration for a fictional stop. Avoid venue sponsorship claims and unrelated marks. Preserve visible space for the train, doorway and foreground bounce. White train, exact red KHS Sports Academy artwork. No invented dates, offers or registration copy.

| Seconds | Required action |
| --- | --- |
| 0–4.5 | Train enters from right, travels left and brakes smoothly. Keep the decal visible left of the doors. |
| 4.5–5.2 | Fully stationary. Doors remain shut. No basketballs yet. |
| 5.2–6 | Doors separate while the train stays fixed. |
| 6–13 | Basketballs spill from inside, collide, bounce with diminishing height and roll toward camera. One passes close to lens. |
| 13–15 | Cut to the exact supplied logo on a clean background. |

Implement PDF import as a reusable AVT asset derivative. Preserve original, vector geometry, transparency and red color. Verify the rendered mark against source. Use a tracked decal or 3D surface composite with perspective, reflections and occlusion. Do not ask a model to redraw lettering. Prefer a controlled AVT simulation for ball collisions if generation fails. Check wheel drift, door clearance, scale, shadows, intersections, logo stability and synchronized braking, doors, impacts and rolling sound. Save structured timing and three style directions with representative stills for selection before animation.

The previous dry run correctly stopped at storyboard sign-off, 0/5 steps. All 19 method categories showed blocked. No verified exact-decal commercial method existed. An end-card recipe alone cannot qualify. The dry run created no jobs, approvals or method runs. Verify positive paths with fixtures as well as refusals. Test a fresh project through the actual creation UI, which the earlier test did not cover.

## Definition of done and release report

1. Demonstrate a blocked attempt with zero provider calls, then an authorized mocked path with exactly one call. Include wrong owner, missing shot, stale checks, concurrent retry, revocation and second-session resume.
2. Demonstrate an approved synthetic take with a defective middle segment. Salvage both good ends, exclude the reference reel, preview a beat-aligned edit, then reopen it on a phone. Show the database evidence and visible result.
3. Supply desktop and phone captures, route-to-skill coverage, test commands and categorized counts, skipped tests, migration order, rollback plan and exact commits. Distinguish simulated, real-media and live verification. Report any unresolved operations explicitly.
4. Follow Class C architecture, product and security review before merge. No self-signing. After authorization, verify Lovable received the integrated commit, publish the frontend and separately redeploy the changed edge functions including avt-mcp according to the manifest. Verify the actual deployed routes and refusal behavior. GitHub merge alone does not establish delivery.
5. Return a concise owner report with preview link, what works, what remains blocked and the next genuine creative or spend decision. Keep the KHS commercial pending until the appropriate approvals and budget are in place.

