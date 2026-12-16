# Handoff — brand delivery fully operational (no conflicts) · 16 Dec 2026 CT

## Goal

Make the reusable brand-delivery tool live for KHS without colliding with Guided Production.

## Facts (verified)

| Fact | Evidence |
|---|---|
| PR | [#680](https://github.com/fendifrost-dot/ai-video-tool/pull/680) · `codex/brand-delivery-reconciliation` · Class C · CI green · mergeable · **0 reviews** at start |
| Live SQL | `avt_brand_runs`, `avt_brand_file_status`, `avt_brand_run_status`, `avt_production_archives` exist |
| KHS run | project `e176e110-86cd-4dc7-ac7b-77eac648e6d2` · run `d2a260d2-7d2a-45d2-9f55-2690002bb414` · archive `a0e3ce76-3601-4845-a291-fc9c7a3238fa` · **18 expected, 0 missing, 5 awaiting filing** |
| Pending files | `inputs/KHS LOGO FINAL_RED (1).pdf`, `KHS-Sports-Academy-Dubai.mp4`, `plate.mp4`, `replay/mark.png`, `replay/sfx.wav` |
| Live frontend | `BrandDeliveries` **absent** on Lovable HEAD (grep empty) |
| Conflict | Guided draft `drft_01m9wcxf0hfqdbmvxmqqq94g83` @ `936a4466` also edits `AssetLibraryPage` (`ImportsPanel` / `SaveToAvtPanel`) and `avt-mcp/contract.ts`. PR #680 body: reconcile before accept; **do not publish that draft over this change** |

## Order of operations (no shortcuts)

1. Class C reviews: architecture + security (independent agents) + product (this lane, Fendi’s words in `docs/reviews/PR680_PRODUCT_2026-12-16.md`).
2. Fix any blocking findings on `codex/brand-delivery-reconciliation` (or a follow-up commit on that PR).
3. Merge #680 to `main` (GitHub). Do **not** accept Guided draft.
4. Lovable: sync/publish **frontend** from the merged main code path; **Edge Functions → redeploy `avt-mcp`** separately.
5. Signed-in owner: Assets → Production deliveries → **Save to AVT** for the KHS run; confirm 5 files filed, hashes match, playback works.
6. Only after #680 is live: rebase/reconcile Guided draft import/save UI onto BrandDeliveries (or keep them as separate panels with no contract/RPC clash), then decide accept separately.

## Freeze

Do not `accept_draft` / Publish the Guided Production draft until step 6 is done. Guided remains draft-only for editor/commercial scaffolding.

## Constraints

No paid generation. No fabricated method publish/pin. No Meditate. Class C sign-offs are reviews, not Fendi creative approval of pictures.
