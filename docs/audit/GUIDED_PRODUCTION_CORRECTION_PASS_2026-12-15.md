# Guided Production correction pass — 15 Dec 2026 (CT)

Owner assessment after the KHS as-is audit asked Cursor to correct seven gaps. Work stays in Lovable draft `drft_01m9wcxf0hfqdbmvxmqqq94g83` only. No publish, no spend, no Meditate.

## Pass A — items 1, 5, 6 (draft `344f3dcf`, ~4:57 PM CT)

| Item | Result |
|---|---|
| 1 Unify shots | Shared board-shot universe; orphan promote path; KHS after promote: Guided/Storyboard/Review/Export all **1**. Empty board no longer offers storyboard sign-off. |
| 5 Reference-only | Motion-reference marked; Selects/assignment refuse cut-in with clear reason. |
| 6 Tests | guided-production-boundary **67/67**; provider-dispatch-boundary **50/50**; vitest **4567** pass / 0 fail / 47 skip; build passed. |

Also fixed: dispatch re-check when a saved job is sent after the guide was turned on.

### Still open after Pass A
- Mocked refusals only partial for 7 job tools
- Reference-only not inherited by trim/restyle derivatives
- Jobs can still target a plain shot when a board also exists
- Logo PDF → decal, published commercial method, paid KHS render — not started

## Pass B — items 3, 4 (+ inheritance / plain-shot job block)

Partial commit landed: `e5324d3c` (~5:13 PM CT). Lovable then paused `awaiting_input` **without** `event_id` (editor check-in / credit pause). Do **not** send another draft message until that pause is cleared in the Lovable editor — a new send supersedes the pending turn.

### Already in `e5324d3c` (unfinished turn — tests/KHS apply may be incomplete)
- Exact mark derive: browser PDF→SVG/PNG via pdf.js, shape/colour check, no generative redraw (`src/lib/marks/*`, `LogoMarkPanel`)
- Placement plans table + guards (`shot_mark_placements`, tracked_decal_composite)
- Beat windows from timed events → montage/plate plan text + guide card (`beatWindows.ts`, `BeatsCard`)
- Guided jobs refuse plain/non-board shots (`avt_is_board_shot` in job + dispatch gates)
- Reference-only inheritance for trim/restyle descendants

### Still needed to finish Pass B
- Clear Lovable editor pause and let the turn complete (boundary/vitest/build report + KHS logo apply verification)
- Preview rebuild may still be on `344f3dcf` until materialization catches up

## Constraints
Draft-only. Owner creative/spend decisions and Class C / deploy remain separate.
