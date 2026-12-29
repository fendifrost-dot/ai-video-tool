# AVT MCP server — connect Claude, ChatGPT and Grok to AVT

`supabase/functions/avt-mcp` makes AVT an MCP server (streamable HTTP, JSON responses). An AI connected to it acts as
you: it reads and edits your projects, boards, cast and continuity, and generates pictures and video through AVT's own
edge functions. There are no budgets, caps or ledger in the server (your decision, 8 Oct 2026): generation is billed
straight to your provider accounts, which is where spend is controlled.

URL: `https://qoyxgnkvjukovkrvdaiq.supabase.co/functions/v1/avt-mcp`

## 1. Give each AI its own credential
AVT → **Settings → Machine credentials** → create one per AI, labelled `Claude`, `ChatGPT`, `Grok`. The secret is shown
**once**, with a ready **MCP URL** (`…/avt-mcp/<secret>`). One per AI means you can revoke one without the others, and
the spend ledger (`mcp_spend.credential_id`) says which AI made each call.

## 2. Add the server to each app
The secret can go in a header (better: it stays out of URLs) or at the end of the URL (for apps that only take a URL).

| App | How |
|---|---|
| Claude Code | `claude mcp add --transport http avt https://qoyxgnkvjukovkrvdaiq.supabase.co/functions/v1/avt-mcp --header "Authorization: Bearer <secret>"` |
| Claude (claude.ai / desktop) | Settings → Connectors → add a custom connector → paste the **MCP URL with the secret**; no OAuth |
| ChatGPT | Developer mode → add a connector / app with the **MCP URL with the secret**; authentication: none |
| Grok (xAI API, remote MCP tool) | server URL = the MCP URL; send the secret as the `Authorization: Bearer` value if the client takes one, else use the URL with the secret |

App menus move; if a step above does not match, the app needs: an MCP server URL, HTTP transport, no OAuth.

## Tools
| tool | what |
|---|---|
| `avt_whoami` | who it acts as and the credential — start here |
| `avt_tables`, `avt_select` | read any of your tables (row-level security holds) |
| `avt_insert`, `avt_update`, `avt_delete` | write; updates/deletes name rows by id; delete needs `confirm: true` |
| `avt_rpc` | `duplicate_variation`, `lyric_lines_in_window` |
| `avt_functions` | every AVT edge function: callable / blocked, its notes and request type (generated from the code) |
| `avt_call` | call one as you |
| `avt_montage` | the storyboard's Montage button as a server call (`montage-shot`): a performance shot's DRESSED take re-shot as a fast-cut montage in its scene's plate, one Seedance call, filed on the shot unselected; his shoes (the outfit's footwear picture) go as @Image2 so the model never invents a pair (the dry run's `shoes` names them); `lines` = the scenes one per line, `dry_run` first |
| `avt_call dress-clip` | swap pieces of his wardrobe on a clip already on a shot (a montage, a take) with Higgsfield's clothing swap (Genjutsu object swap), the footage otherwise untouched: `{projectId, assetId, pieceIds?, dryRun?}` — no `pieceIds` = the shoes he wears in the shot; filed on the shot unselected, a montage still named Montage. ~$3.41 for a 4 s clip |
| `avt_signed_url`, `avt_list_files` | look at stored files |
| `avt_upload_asset` | `signed_url`, `tus` (resumable, up to 4 GB), `base64`, `finalize`, `verify` (sha256 compare; never deletes) |
| `avt_asset_list`, `avt_asset_tag`, `avt_asset_supersede`, `avt_asset_describe` | list, tag, demote onto a new version, set media metadata |
| `avt_asset_attach_license`, `avt_asset_get_license`, `avt_asset_delete_guard` | license a stock/element asset; report the lock. The guard does not delete |
| `avt_skill_list`, `avt_skill_get`, `avt_skill_draft`, `avt_skill_audit_read`, `avt_skill_audit_record`, `avt_skill_approve`, `avt_skill_publish`, `avt_skill_pin`, `avt_skill_pin_get` | skill catalog. A new draft names the real jobs and assets. Publish needs a passing validation, a passing audit by a different agent, and Fendi's approval. A stored skill does not run |
| `avt_effect_list`, `avt_effect_get`, `avt_effect_draft`, `avt_effect_publish` | effect versions: code ref, params schema, preview |
| `avt_validation_record`, `avt_validation_list`, `avt_validation_get` | pass/fail of a skill or effect on a named worker |
| `avt_shot_list_get`, `avt_shot_list_save`, `avt_shot_list_apply`, `avt_beat_grid_get`, `avt_beat_grid_save`, `avt_project_rules_get`, `avt_project_rules_save` | versioned documents stored as assets. `avt_shot_list_apply` upserts one board shot per slot into a named variation and archives the previous variation (rows kept). $0 |
| `avt_shot_spec_get`, `avt_shot_spec_list`, `avt_shot_spec_correct`, `avt_shot_spec_check`, `avt_shot_spec_preflight` | derived per-cut shot spec. Get rebuilds from AVT sources. Generation and clip import must pass `shot_spec_id` and `shot_spec_hash`. Preflight records an external generation and returns `preflight_id`. Check records pass/fail. A take cannot be approved without a passing check. See [`SHOT_SPEC.md`](SHOT_SPEC.md). $0 |
| `avt_edit_lock` | read or set the lock on a cut. `avt_edit_render` takes `unlock: true` to render a locked cut |
| `avt_job_submit` | queue an edit, VFX, QC, Blender, or beat-cut job. `dry_run` defaults to true. Cost is $0 |
| `avt_job_status`, `avt_job_logs`, `avt_job_outputs`, `avt_job_cancel`, `avt_job_list` | progress, logs, outputs, cancel, list. Cancel does not delete assets |
| `avt_worker_register`, `avt_worker_list`, `avt_worker_check` | capability manifest. The secret is hashed and not returned. Check compares tool versions to a skill |
| `avt_cache_report` | cache usage and cap. Disposable copies may be dropped locally. Protected files are not |
| `avt_browser_session` | a one-hour sign-in (access token only) for a headless browser that presses the app itself — `scripts/agent-browser/README.md`; for an older tool list, `avt_functions {name: "avt_browser_session"}` performs it (a declared argument, which every client forwards; `avt_whoami {browser_session: true}` works only where the client forwards undeclared ones) |

## Limits, by design
- No budget, cap or ledger: a call runs as you and is billed to your provider accounts at list price. Each AI has its
  own credential, so `batch_credential_mints` says which AI was active when; revoke one in Settings to cut it off.
- Not reachable: credentials (`batch_credentials*`), `batch-token-proxy`, server callbacks, research harnesses.
- The minted session leaves the function in exactly one way: `avt_browser_session` hands the ACCESS token (never the
  refresh token) to a headless browser so the AI can press what only runs in a browser (the composite lane's
  WebCodecs render). It is the same owner session this server acts with, refreshed first so a full hour remains, and
  each hand-out through the MCP is a `[browser]` row in `batch_credential_mints`. Revoking the credential ends the
  stored session, but an access token already handed out stays valid until its `exp` (an hour at most) — that hour is
  the exposure, and it sits in the AI vendor's transcript. A machine-minted session cannot enrol, list or revoke
  credentials (`batch-token-proxy` refuses it, audited), so a one-hour hand-out cannot make itself permanent or cut
  off a sibling AI. Sessions are minted through `batch-token-proxy` (all audited); a busy AI may briefly see `429` —
  wait and retry.
- What it cannot do that the app does: most of the storyboard's browser-side request building (continuity words,
  which pictures to send, the blocking checks) is not on the server. Through `avt_call` an AI writes the request
  itself — read `avt_functions` for the shape and prefer `dryRun` first. The montage is the exception: `avt_montage`
  builds the storyboard's own request on the server (16 Oct 2026, Fendi: "whatever you need the browser for, build it
  into the MCP"); the other presses (dress, animate the plate, composite) still need the browser driver.
