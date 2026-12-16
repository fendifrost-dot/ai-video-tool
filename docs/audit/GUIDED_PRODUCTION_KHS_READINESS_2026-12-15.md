# KHS Sports Academy Dubai — dry readiness report (15 Dec 2026 CT)

**Draft:** `drft_01m9wcxf0hfqdbmvxmqqq94g83` · latest commit **`863fd170`**  
**Preview:** https://id-preview-1--bd21b544-c7b8-4780-bdde-391ac9d4bfa8.lovable.app  
**Constraints held:** no publish, no spend, no Meditate, no fabricated approvals.

## Verdict

**Not ready to declare commercial success.** The draft now *prevents wrong production* and *shows the real next gates* in editor language, but it cannot complete a KHS advertisement until you sign off the storyboard/style, publish and pin the commercial method, attach logo usage evidence, and authorize spend.

Owner line from the audit still stands in spirit: enforcement is ahead of completion — now with a clear candidate path instead of a silent dead end. Layout (16 Dec 2026 CT) is editor-first: spot strip, one Next card, rundown + brand + method, folded JSON/tools.

## Owner correction list

| # | Ask | Status in draft `863fd170` |
|---|---|---|
| 1 | Unify shot data across screens | **Done** — board-shot universe; promote orphan → board; Guided/Storyboard/Review/Export align |
| 2 | Verified commercial-generation workflow | **Scaffolded** — candidate “Commercial with an exact logo” (v1 draft, not published); guide names gates; pin refuses unpublished |
| 3 | Exact logo extract / preserve / place | **Done for plan** — PDF→exact SVG/PNG (0.00% shape diff); planned decal + end card; no model redraw; render method still missing |
| 4 | Structured beats → generation | **Done for plans** — five windows drive guide/Selects/montage/plate prefill; paid generation still blocked |
| 5 | Reference-only out of finished cuts | **Done** — Selects/assignment/export refuse; inheritance on trim/restyle |
| 6 | Remaining test failures | **Done** — see table below |
| 7 | End-to-end KHS before success | **Dry only** — this report; no paid render |

## KHS state now (draft DB)

| | Count / note |
|---|---|
| Board shots (all screens) | 1 (after promote) |
| Timed beats | 5 (0–4.5 … 13–15 s) |
| Exact logo mark | 1 (from filed PDF) |
| Placement plans | 2 (decal 0–13 s, end card 13–15 s) — planned only |
| Sign-offs | 0 |
| Pinned methods | 0 |
| Jobs / renders | 0 |
| Licence / usage record on logo | none (not invented) |

Guide blocker (editor surface): “The commercial method for this shot is not published yet… Still open: Storyboard sign-off · Style sign-off · Method published · Method pinned · Usage record for the logo.” Shot chip reads **Blocked** while the method is unpublished (even when next step is storyboard sign-off).

## Tests at `863fd170`

| Command | Result |
|---|---|
| guided-production-boundary | **115/115** |
| provider-dispatch-boundary | **55/55** |
| vitest | **4618** pass / 0 fail / 47 skip |
| bun build | passed |
| KHS desktop + phone walk-through | no sideways page scroll at 390 px; strip snaps; 0 function calls; 0 page errors |

## What works without spend

- Shared board-shot list + promote path  
- Reference-only refusal (UI + DB)  
- Exact mark derive + placement plans  
- Beat windows → plan text / guide active beat  
- Commercial candidate visible as unpublished; $0 plan body returns and is refused (no pin)  
- Fail-closed job/dispatch gates for guided projects  

## Still blocked (owner / next engineering)

1. Your storyboard + style sign-offs  
2. Publish commercial method after real evidence + your words (agents must not self-approve)  
3. Pin published version on the project  
4. Logo usage / licence evidence  
5. A tool that executes placement plans into a clip (candidate plan shape is proposal-only today)  
6. Accept draft + redeploy touched functions before anything is live  
7. Paid KHS generation only after the above  

## Commits (Lovable draft, not this GitHub PR)

| SHA | What |
|---|---|
| `344f3dcf` | Pass A — unify shots, reference-only, test greens |
| `e5324d3c` / `0aca520b` | Pass B — marks, beats, board-only jobs, inheritance |
| `b03d12fb` | Item 2 — commercial candidate scaffolding |
| `863fd170` | Editor layout — spot strip, Next, rundown/brand/method, folded Advanced |

GitHub PR #679 tracks the handoff/audit/readiness docs only until draft code is accepted into the repo.
