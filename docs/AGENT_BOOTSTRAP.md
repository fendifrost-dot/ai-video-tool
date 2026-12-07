# Agent Bootstrap — pre-flight checklist

**Entry path:** [`AGENTS.md`](../AGENTS.md) routes the task. [`CLAUDE.md`](../CLAUDE.md) loads [`docs/_shared/HARD_RULES.md`](_shared/HARD_RULES.md). This file is the gate before code, SQL, or a deploy. It is not a third copy of the rules.

**If you cannot confidently answer every question below from evidence — not memory — you do NOT proceed.** Stop and resolve the gap (read the manifest, check `git remote`/`git status`, ask the user) before doing anything.

Machine-readable source of truth: [`.deployment/manifest.yml`](../.deployment/manifest.yml). Human policy: [`docs/_shared/HARD_RULES.md`](_shared/HARD_RULES.md).

---

## The six questions

| # | Question | Correct answer for AVT | How to verify |
|---|----------|------------------------|---------------|
| 1 | **Repository?** | The `canonical_repo` value in the manifest (the canonical repo — not an archived or duplicate clone) | `git remote -v` matches `canonical_repo` |
| 2 | **Deployment target?** | **Lovable** — frontend via Lovable **Publish**; edge functions via Lovable **Edge Functions → redeploy** (Publish ≠ edge redeploy) | `deployment.provider` in the manifest |
| 3 | **Database?** | **Lovable-managed Supabase** — SQL via **Lovable's SQL Editor** only. **Never** a standalone supabase.com dashboard or local `supabase` CLI. | `database.provider` in the manifest |
| 4 | **Project ref?** | The `database.project_ref` value in the manifest | read that key; do not trust a copy in another doc |
| 5 | **Canonical branch?** | The `canonical_branch` value in the manifest | confirm with `git status` |
| 6 | **Source of truth?** | This repo's canonical branch + `.deployment/manifest.yml`. If reality disagrees with the manifest, **STOP** — do not work around it. | — |

---

## Kill this assumption before you start

**Managed service ≠ operational access to the underlying platform.** AVT runs on Supabase
technology *underneath* Lovable, but the team has **no** "Supabase environment": no
dashboard, CLI, service-role key, or Admin API to operate. Lovable is the only control
plane; the underlying Supabase is an implementation detail, not an operational surface.
Never reason *"it's Supabase, so I'll use the Supabase dashboard/CLI/Admin API."* Everything
goes through Lovable or the authenticated app/browser. Full statement:
[`ENVIRONMENT.md`](../ENVIRONMENT.md) → "Principle: managed service ≠ operational access to
the underlying platform."

---

## Forbidden — doing any of these means STOP work immediately

The only list is [`.deployment/manifest.yml`](../.deployment/manifest.yml) → `forbidden`. Read that key. Do not keep a second list here. A supabase CLI 403 / "wrong account" is a FALSE WALL, not a blocker — do not open a dashboard or stall.

---

## If a check fails

1. **Do not proceed** with the task.
2. Re-read [`.deployment/manifest.yml`](../.deployment/manifest.yml) and [`docs/_shared/HARD_RULES.md`](_shared/HARD_RULES.md).
3. If the discrepancy is real (wrong remote, stale branch, ambiguous target), surface it to the user and get an explicit answer before continuing.

> A wrong answer here is how a deploy agent ends up in the wrong repo, or opening a standalone Supabase dashboard. The two minutes this checklist takes is cheaper than the cleanup.
