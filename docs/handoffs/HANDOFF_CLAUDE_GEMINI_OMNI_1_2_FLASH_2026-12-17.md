# Handoff → Claude Code: add Gemini Omni 1.2 Flash video route to AVT (2026-12-17)

**From:** AVT Execution Manager (Grok Bot) · **For:** Claude Code on Fendi's Mac
**Asked by:** Fendi, 17 Dec 2026, about 6:04 PM CT: "Yes" (to wiring Gemini Omni 1.2 Flash into AVT on his existing Gemini API key). Then 17 Dec 2026, 6:15 PM CT: "Place a handoff in the repo I'll have Claude take a look".
**Written against:** `main` at `341435e3b81cb898ac907b06be8882989a799e58` (PR #687 merge, 17 Dec 2026, 6:07 PM CT).

Labels used below follow `docs/_templates/HANDOFF_TEMPLATE.md`: **VERIFIED** (read or run by the author, with the source), **OBSERVED**, **HYPOTHESIS** (with its test), **DECISION** (whose words, when), **RECOMMENDATION**.

## Why this exists

- **DECISION (Fendi, 17 Dec 2026, 2:34 AM CT):** "Use the api" and "Should be plugged into AVT". Generations go through AVT's own provider routes so the jobs are logged in the project.
- **DECISION (Fendi, 17 Dec 2026, about 6:02 PM CT):** "have grok build fix AVT's Veo route on google cloud." That became PR #687.
- **DECISION (Fendi, 17 Dec 2026, about 6:04 PM CT):** "Yes", to adding Gemini Omni 1.2 Flash to AVT on his existing Gemini API key instead of setting up Vertex AI now.
- **VERIFIED** (https://aistudio.google.com/docs/video, read 17 Dec 2026): "Veo 3.1 Preview (`veo-3.1-generate-preview`, `veo-3.1-fast-generate-preview`, and `veo-3.1-lite-generate-preview`) in the Gemini API was shut down on October 22, 2026; migrate to Gemini Omni Flash (`gemini-omni-1.2-flash`) or the GA models available through the Gemini Enterprise Agent Platform".
- PR #687 moved AVT's Veo route to Vertex AI (`veo-3.1-generate-001` / `veo-3.1-fast-generate-001`). **OBSERVED** (from the earlier rollout report, not re-checked by this author): the Vertex secrets are not set and Vertex AI is not enabled on the Google Cloud project, so the Vertex route cannot make a paid call today. Omni 1.2 Flash on the Gemini API key is the route that can run without Vertex.

## 0. Start state

| | |
|---|---|
| Repo, branch | `fendifrost-dot/ai-video-tool`, `main` = `341435e` |
| Open PRs | none for this work |
| What is already on `main` | PR #687 Vertex Veo route (CODED and merged; edge redeploy and Vertex secrets still outstanding per the rollout report). PR #686 model-confirmation gate (`generation_model_choices`). |
| Backend | Lovable-managed only. Project ref is `database.project_ref` in `.deployment/manifest.yml`. Pre-flight: `docs/AGENT_BOOTSTRAP.md` |
| Omni in AVT today | **VERIFIED**: no Google Omni route exists. `_shared/modelChoice.ts` line 33 lists `gemini_omni_flash_1.1`, labelled "Runway Gemini Omni Flash 1.1", route `runway-video-edit-proxy`. That is a Runway video-edit model, not Google's `gemini-omni-1.2-flash`. Do not reuse or rename it. |
| Money so far | $0 on Omni. No Omni call has been made from AVT. |

## 1. Objective

Add a Google **Gemini Omni 1.2 Flash** (`gemini-omni-1.2-flash`) video generation route to AVT that:

1. calls the Gemini API Interactions API with Fendi's existing paid Gemini API key;
2. logs every job in `provider_jobs` and files the finished clip into the project's assets through the existing server-side tick/ingest path;
3. is reachable from the AVT UI model pickers and from `avt-mcp` (`avt_call`);
4. obeys the per-shot model confirmation gate;
5. supports continuation (last-frame start, and Omni's own extension) for continuing sequences;
6. leaves PR #687's Vertex Veo 3.1 route intact as an optional route that works when the Vertex secrets are configured. **No silent cross-family fallback** in either direction.

## 2. Files to inspect and touch (paths read on `main` 341435e, VERIFIED)

Edge functions and shared modules:

| Path | What it does now | Likely change |
|---|---|---|
| `supabase/functions/_shared/vertexVeo.ts` (+ `vertexVeo.test.ts`) | Vertex Veo request/plan/model checks. Line 17: does not substitute another family "(Seedance, Grok, Gemini Omni, Veo 2, Veo 3.0, Lite)". | Do not change its behaviour. Read it as the pattern for a new `_shared/geminiOmni.ts` (pure plan + model check + env read) and `_shared/geminiOmniClient.ts` (HTTP). |
| `supabase/functions/_shared/vertexVeoClient.ts` (+ test) | Vertex submit, poll, download. | Pattern only. |
| `supabase/functions/veo-image-to-video/index.ts`, `plan.ts`, `plan.test.ts` | Dedicated Veo image-to-video function: user JWT, project ownership, start image from `project_assets`, dry run that reports `vertexConfigured` / `vertexMissing` and `modelChoice`, `blockUnconfirmedModel` on paid calls, write-ahead `provider_jobs` insert (`provider: "veo"`), then submit and store the operation name in `external_job_id`. | Pattern for a new `supabase/functions/omni-video/` (name is a recommendation) **or** extend this function with an Omni branch. Prefer a separate function so the Vertex route stays untouched. |
| `supabase/functions/proxy-provider-call/index.ts` | Lines 119–128: `video-providers-veo-generate`, and Veo status/result whose id is a Vertex operation, run on Vertex inside this function. Everything else is forwarded to Control Center with `AVT_PROXY_KEY`. | Only if the composer sends Omni through `proxy-provider-call`. Whether Omni goes through Control Center or straight from AVT is the key-location decision in §4. |
| `supabase/functions/provider-jobs-tick/index.ts` | Line 90: a `provider === "veo"` job whose `external_job_id` is a Vertex operation is polled on Vertex. Others ask Control Center. | Add the Omni branch: poll the stored interaction / file, then hand to ingest. |
| `supabase/functions/ingest-provider-job/index.ts`, `supabase/functions/_shared/ingestClip.ts` | `ingestClip.ts` line 89: Vertex Veo clips download from Cloud Storage with the service account. Lines 129–140: older generativelanguage Veo URLs need the Gemini key, which "stays on" Control Center. Shared by the tick and `ingest-provider-job`. | Add Omni download: inline base64 from the interaction, or the Files API URI with the Gemini key header. Save to `project-clips`, insert `project_assets`, set `result_asset_id`. |
| `supabase/functions/_shared/jobProgress.ts` | Lines 93–98: reads Vertex status envelopes. | Teach it the Omni status values if the envelope differs. |
| `supabase/functions/_shared/modelChoice.ts` (+ `modelChoice.test.ts`) | `OFFERED_GENERATION_MODELS` (lines 11–36), `PAID_GENERATION_ENDPOINTS` (lines 39–53), `blockUnconfirmedModel`. Dry runs and $0 calls are not gated. | Add `gemini-omni-1.2-flash` to the offered list (a list, not an approval). Add the new function name to `PAID_GENERATION_ENDPOINTS` if it is its own function. |
| `supabase/functions/avt-mcp/catalog.generated.ts`, `contract.ts` | `avt_call` / `avt_functions` expose edge functions; the catalog is "GENERATED by scripts/mcp/build-catalog.mjs — do not edit. Re-run it after adding a table or a function." `veo-image-to-video` is listed (catalog line 210). | Regenerate the catalog after adding the Omni function so MCP clients see it. |
| `supabase/config.toml` | `[functions.veo-image-to-video] verify_jwt = true` | Add the new function with `verify_jwt = true`. |
| `config/provider_rates.json` (and `src/lib/worldBatch/rates.ts`, which a test keeps in step) | Pre-call list rates. | Add Omni rates from §3 if estimates are computed from this file. |

Frontend / registry:

| Path | Note |
|---|---|
| `src/lib/providers/veo.ts`, `src/lib/providers/registry.ts` | Provider registry. `gemini` is already a provider id. |
| `src/lib/providerJobs/api.ts` | Lines 42–43 map `veo` and `gemini` to `video-providers-veo-generate`. Lines 274–277 refuse a veo/gemini call with no `modelVariant`. |
| `src/components/video/VideoComposer.tsx` | Veo model select (lines ~395–404) offers `veo-3.1-generate-001` and `veo-3.1-fast-generate-001`; duration snaps to 4/6/8 for Veo. |
| `src/components/prompts/GenerateButton.tsx` | Defaults veo/gemini to `VEO_STANDARD_MODEL`. |
| `src/lib/composite/plateMotion.ts` (+ test) | `PLATE_MODELS` picker (Fendi, 8 Dec 2026: every button offers every model and the user picks). |
| `src/lib/worldBatch/runner.ts` | Storyboard submit. |

Docs to update in the same PR: `docs/_shared/HARD_RULES.md` and `docs/rules/ASK_WHICH_MODEL.md` (both name the Veo route), `RISK_REGISTER.md` (Class C entry), `docs/PROVIDER_JOB_LIFECYCLE.md` if the lifecycle changes.

Database: **VERIFIED** `provider_name` enum includes `'gemini'` (`supabase/migrations/20260514210000_initial_schema.sql` lines 27–29), and `generation_model_choices` exists. **RECOMMENDATION:** record Omni jobs as `provider: "gemini"` with `modelVariant: "gemini-omni-1.2-flash"`, so **no SQL migration** is needed. If you find a reason a migration is required, it runs in the Lovable SQL editor only (see §6).

## 3. Gemini Omni 1.2 Flash: API facts from Google's docs

Sources read 17 Dec 2026: https://aistudio.google.com/docs/omni, https://aistudio.google.com/docs/video, https://ai.google.dev/api/interactions-api, https://ai.google.dev/gemini-api/docs/interactions, https://ai.google.dev/gemini-api/docs/pricing.

**VERIFIED:**
- Model id: `gemini-omni-1.2-flash`. `gemini-omni-1.1-flash` is deprecated; requests to it "route to `gemini-omni-1.2-flash`". Do not send the 1.1 id.
- Endpoint: `POST https://generativelanguage.googleapis.com/v1beta/interactions`. Read back: `GET /v1beta/interactions/{id}`. Also `POST /v1beta/interactions/{id}/cancel`, `DELETE /v1beta/interactions/{id}`.
- Auth: header `x-goog-api-key: $GEMINI_API_KEY` (Interactions API reference curl examples). Some Omni guide curl examples use `?key=$API_KEY`. Use the header, never a key in a URL.
- Request fields seen: `model`, `input` (a string, or a list of `{"type":"text","text"}`, `{"type":"image","data","mime_type"}`, `{"type":"video","uri"}`), `response_format`, `generation_config.video_config.task`, `previous_interaction_id`, `background`, `store`, `stream`.
- `response_format` for video (`VideoResponseFormat`): `type: "video"`; `aspect_ratio`: `"16:9"` (default) or `"9:16"`; `duration`: whole seconds `"3s"` to `"15s"`, default `"10s"`, over 15 s returns an invalid-argument error; `resolution`: `360p`, `720p` (default), `1080p` (upscaled), `4k` (upscaled); `delivery`: `"inline"` or `"uri"`.
- `generation_config.video_config.task`: `text_to_video`, `image_to_video`, `reference_to_video`, `edit`, `extend`. The docs say to try natural-language prompting without `task` first and use `task` only as a fallback. The `<FIRST_FRAME>`, `<IMAGE_REF_0>` style tags are deprecated.
- Image-to-video: put the image in `input` with the text. With `task: "image_to_video"`, "the first image defines the starting frame, and the optional second image defines the ending frame."
- First + last frame interpolation: two images in `input`; 3 to 10 seconds only.
- Reference images: up to 6 per request (up to 3 per character for up to 2 characters).
- Reference videos: 3–10 s outputs take up to 3 reference videos; 11–15 s outputs take 1 (each up to 3 s). Not usable when editing or extending.
- Extension: appends 3 to 10 s per turn (default 10 s) to the end of a clip, up to 30 s total. Uses the final 10 s of the input as context. Works on model-generated videos via `previous_interaction_id`, or on uploaded videos via the Files API. End-of-clip only.
- Multi-turn edit: `previous_interaction_id` continues from an earlier generated video. Needs the earlier interaction stored: `store=false` means it "won't be editable in subsequent turns using the `previous_interaction_id`". The Interactions guide: stored by default; `store=false` is incompatible with background execution.
- Output: REST returns the video in `steps[]` entries with `type: "model_output"`, `content[]` items `{"type":"video","mime_type":"video/mp4","data": <base64>}` or, with `delivery: "uri"`, `"uri": "https://generativelanguage.googleapis.com/v1beta/files/...:download?alt=media"`. The interaction has `id`, `status`, `model`. `interaction.output_video` is SDK-only. URI delivery is recommended for videos over 4 MB; poll the file until `ACTIVE`. `GET /v1beta/interactions/{id}` currently returns inline base64 even if created with `delivery: "uri"`.
- Status values on an interaction: `in_progress`, `requires_action`, `completed`, `failed`, `cancelled`, `incomplete`, `requires_continuation`.
- Not supported: system instructions, temperature, top_p, stop sequences, negative prompts (put negatives in the prompt), audio inputs, provisioned throughput. Output carries a SynthID watermark. By default Omni may make several shots; prompt "single continuous shot / no scene cuts" for one shot. Audio is generated by default; ask for none in the prompt if unwanted.
- Price (pricing page, paid tier): video output $12.00 per 1M tokens, "5,792 tokens per second of 720p video" ≈ $0.07/s at 720p (~$0.70 for 10 s); 360p ≈ $0.023/s; 1080p ≈ $0.104/s; 4K ≈ $0.209/s. Input $1.50 per 1M tokens.

**NOT verified, check before coding:**
- Whether `background: true` is supported for `gemini-omni-1.2-flash` (the background-execution page lists other models, not Omni). This decides whether submit returns at once and the tick polls, or whether the call is synchronous and may outlive an edge-function time limit. **HYPOTHESIS:** use `background: true` + `store: true`, store the interaction id in `provider_jobs.external_job_id`, and poll `GET /v1beta/interactions/{id}` from the tick. Test with one dry-run-free short paid call only after Fendi confirms the model.
- Whether the Files API download URI needs the `x-goog-api-key` header.
- Exact behaviour when an image input's aspect ratio differs from `response_format.aspect_ratio`.
- Omni output frame rate. The SickCity plan is 24 fps; check the returned file with `ffprobe`.

## 4. Where the Gemini API key lives (read this before choosing a design)

- **VERIFIED** (`docs/REMOTE_RENDER.md` audit table): "Gemini API key name `Frost_Gemini` | Control Center `image-providers-gemini-generate`, `video-providers-veo-generate` ... Calls `generativelanguage.googleapis.com`."
- **VERIFIED** (`docs/control_center_provider_proxy.md`): "AI Video Tool (AVT) never calls a video-generation provider directly. All provider traffic is brokered by `fendi-control-center` (CC). CC owns the secrets". PR #687 is the first exception: it calls Vertex from AVT with AVT-side secrets.
- **VERIFIED**: code search of this repo found no `GEMINI_API_KEY` secret read in AVT edge functions.
- So "Fendi's existing paid Gemini API key" is, as far as the repo shows, `Frost_Gemini` on **Control Center**, not an AVT edge secret. Pick one and write down why in the PR:
  - **A (RECOMMENDATION, keeps keys in one place):** add an Omni endpoint on Control Center that uses `Frost_Gemini`, and have AVT call it through `proxy-provider-call` / server-to-server, the way Gemini stills work (`world-still-proxy` → CC `image-providers-gemini-generate`). This touches the `fendifrost-dot/fendi-control-center` repo too.
  - **B:** set the same Gemini key as an AVT edge secret (for example `GEMINI_API_KEY`) in Lovable Cloud secrets and call Google from the AVT function, like PR #687 does for Vertex. Never ask for the key in chat and never commit it.
- Either way the dry run must report whether the key is configured (yes/no only), like `vertexConfigured` / `credentialsConfigured`.
- **OBSERVED** (from the conversation record, not checked in the repo by this author): an "Added API key form" change was made in AVT on 17 Dec 2026 at 3:44 PM CT. Check whether it stores a Gemini key, and where, before choosing B.

## 5. AVT requirements and guardrails

- **No silent model fallback.** If the key is missing, return a clear error naming the missing secret and "Nothing was sent." If the caller names an unknown or retired model (`veo-3.1-generate-preview`, `gemini-omni-1.1-flash`, or anything else), refuse it; do not rewrite it to Omni, Veo, Seedance or anything else. An Omni failure must not fall over to Vertex Veo, and a Vertex failure must not fall over to Omni.
- **Full job logging.** Write-ahead `provider_jobs` row before the paid call, provider id on the row, status moved by `provider-jobs-tick` through `_shared/jobProgress.ts`, clip saved and filed by `_shared/ingestClip.ts` into `project-clips` + `project_assets` with `result_asset_id`, and attached to its shot. Keep the request payload (prompt, model, duration, aspect, resolution, start asset, continuation source) on the row.
- **MCP exposure.** New function callable through `avt_call`; regenerate `catalog.generated.ts` with `scripts/mcp/build-catalog.mjs`.
- **Dry run / health check.** `dryRun: true` validates inputs, returns the exact request plan and price estimate, reports key configured (yes/no) and the model-choice state, and sends nothing paid.
- **Per-shot model confirmation (DECISION, Fendi, 16 Dec 2026, 11:29 AM CT:** "the approved model should be requested and consulted with me before any work starts so all agents can remember to ask instead of just executing"**).** A paid Omni call is refused with `MODEL_NOT_CONFIRMED` until `generation_model_choices` holds a confirmation for `gemini-omni-1.2-flash` for that project or shot. A Veo confirmation does not authorize Omni. Record his words and time with `avt_model_choice_record`; an agent never confirms on its own.
- **Continuation (DECISION, Fendi, 17 Dec 2026, 1:48 AM CT:** continuing sequences are generated as continuations of the previous clip**).** Support (a) image-to-video starting from the previous clip's last frame (AVT already has frame extraction, `_shared/frameExtract.ts`), and (b) Omni extension via `previous_interaction_id` or an uploaded previous clip. Store the continuation source on the job.
- **Photorealism (DECISION, Fendi, 17 Dec 2026, 2:05 AM CT):** SickCity shots must be photorealistic.
- **Hard rule (Fendi, 17 Dec 2026, 5:56–6:00 PM CT):** never use Lovable chat to build or edit code. Lovable is strictly for redeploys and publish. All code goes through a GitHub branch and PR. Any SQL runs directly in the Lovable SQL editor (aim for zero migrations).
- **Merge (DECISION, Fendi, 17 Dec 2026, 6:07 PM CT):** never hold a green AVT PR for his OK, including Class C. Merge once checks are green, then roll out end to end: Lovable Publish, redeploy each touched edge function, SQL if any, post-deploy checks.
- Class C: this is a provider change. Report it as Class C in the PR and `RISK_REGISTER.md`.
- Never print, log or commit a key. No signed URLs in docs.

## 6. Acceptance criteria and verification

Coded (before merge):
1. `npx tsc --noEmit`, `npm run build`, `npm run test`, `npm run lint` pass. Report test health by category per `docs/TEST_TAXONOMY.md`.
2. Unit tests (mocked fetch, no paid call): request building for text-to-video, image-to-video, first+last frame, references, continuation; duration/aspect/resolution validation (reject >15 s, reject first+last with >10 s); refusal of unknown/retired model ids; missing-key error; `MODEL_NOT_CONFIRMED` refusal on a paid call without an Omni confirmation; dry run sends nothing; output parsing for inline base64 and URI delivery; failed/cancelled status mapping.
3. Existing Vertex Veo tests (`vertexVeo*.test.ts`, `veo-image-to-video/plan.test.ts`) still pass unchanged in behaviour.
4. `catalog.generated.ts` regenerated and lists the Omni function.

Deployed (after merge):
5. Lovable Publish; redeploy each touched edge function (new Omni function, `provider-jobs-tick`, `ingest-provider-job`, `avt-mcp`, and `proxy-provider-call` if touched; plus the Control Center function if design A). Set the key secret if design B.
6. `avt_functions` on the live MCP lists the Omni function.

Checked live:
7. Dry run of the Omni route for the SickCity ice-drop test shot returns the plan, `billed: false`, key configured yes, and the model-choice state.
8. Live smoke test, **only after Fendi confirms `gemini-omni-1.2-flash` for that shot**: SickCity Society Event Ad (project `92a16eea-2042-4fe9-80cd-394ef31ca221`), shot `ecb4f589-8607-49a6-8cb3-145f2e286df6` (shot 2, `spec_json.title` "TEST B: engraved ice drop, Veo 3.1"; the SickCity plan is 9:16). **VERIFIED** by `avt_select` on 17 Dec 2026: the shot exists; `generation_model_choices` has **no rows** for this project, so a paid call is refused until he confirms a model. The shot was planned for Veo 3.1, so switching this test to Omni needs his confirmation of Omni specifically. Start from the ice-drop start still already built for Test B. Suggested first call: 9:16, 720p, a short duration within 3–15 s (estimate ≈ $0.07/s at 720p). Then confirm the `provider_jobs` row, the filed `project_assets` clip, QC (engraving legible at 200%, no hands or people, photoreal), and export the last frame for chaining.

## 7. Do not

- Do not remove or weaken the Vertex Veo route from PR #687.
- Do not treat Runway's `gemini_omni_flash_1.1` as Google Omni 1.2 Flash.
- Do not use Lovable chat for code or SQL.
- Do not run a paid Omni call before Fendi confirms the model for that project or shot.
- Model choice for any shot stays Fendi's call.

## 8. Report back

PR number and merge commit; files changed; which key design (A or B) and why; whether `background: true` works for Omni; CODED / DEPLOYED (which functions, when) / CHECKED LIVE (job id, asset id) per item; dry-run output fields; test results by category; SQL migrations (expected: none); spend and ledger row; Fendi's open decisions.

## 9. Money

| Item | Estimate | Ledger row when spent |
|---|---|---|
| Dry runs and unit tests | $0 | none |
| One 720p smoke clip | ≈ $0.07 per second of 720p (published) | add when spent |
