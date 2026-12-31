# Shot specs

A shot spec is derived from what AVT already holds for that cut. It is not a separate hand-kept document. The Verse 1 sheet is seed and validation data only.

## Read it before any generation

1. `avt_shot_spec_get` with `project_id` and `cut_number` or `shot_id`.
2. The read rebuilds the spec if a source changed.
3. Keep `id` and `spec_hash` from the answer.
4. Pass `shot_spec_id` and `shot_spec_hash` on the generation, edit, extend, i2v, fire_sim or provider call.
5. For a generation outside AVT (Higgsfield MCP, Kling, Seedance, LTX, or a local Blender render), call `avt_shot_spec_preflight` first and keep the `preflight_id`.
6. An import, upload of a clip, attach to a shot, or timeline placement needs the current `shot_spec_id` and `shot_spec_hash`. Pass `preflight_id` too. A missing preflight is allowed and flagged. A missing or stale spec returns `SHOT_SPEC_REQUIRED`.
7. After the render, `avt_shot_spec_check` with every checklist item.
8. A take cannot be marked approved without a passing check.

A missing spec, a missing hash, or a stale hash is refused. The error text includes `SHOT_SPEC_REQUIRED` and names `avt_shot_spec_get`. Regenerations and retries are included. Dry runs are included.

AVT routes to Higgsfield, Kling and Seedance go through `proxy-provider-call`, `montage-shot`, `dress-clip` and `runway-video-edit-proxy`. Those calls are gated. There is no AVT route that submits LTX. A clip made in LTX or Blender enters only through the import gate.

## Tools

| Tool | What it does |
|---|---|
| `avt_shot_spec_get` | Current derived spec for one cut or shot. Pass `section` or `shot_list_asset_id` when the cut number is not unique. An ambiguous cut number returns the candidates. |
| `avt_shot_spec_list` | Specs for a project, section, or shot list. |
| `avt_shot_spec_correct` | Log an owner correction with who, when and why. Scope it with `section`, `shot_list_asset_id`, `slot`, or `shot_id`. `cut_number` 0 means every cut in that scope. Without a scope, pass `scope: "project"`. Later timestamps win. Marks only the scoped specs stale. |
| `avt_shot_spec_check` | Pass or fail per checklist item for one clip. |
| `avt_shot_spec_preflight` | Record that the current spec was read before an external generation. Returns `preflight_id`. |

## What the spec is built from

Shot list rows, continuity entities, built sets, shot guides, treatment, project rules, notes, skills, and the correction log. Each field keeps its source. When two sources disagree, both stay on `conflicts`. An owner correction with a timestamp wins over an older entry. A string correction on a structured field keeps the subfields and stores the text as a directive and an owner rule. Every winning correction is a checklist item, and a check cannot pass if that item is missing. Anything no source states is `UNSPECIFIED`.

## CMEW Verse 1

Project `8e30f156-1a5e-40a1-9600-43f0ba07e3a2`, shot list v22. Owner corrections of 29 Dec 2026 include: all five kids white; KID1 throws the one Molotov from the street; the other kids keep filming; room plates move; the interviewer pours and exits; the host enters after ignition; the cemetery is seen only through the window behind Fendi; fire is Kling, then Seedance, never Gemini.

The migrations `20261229220000_shot_specs.sql`, `20261229233000_shot_spec_preflight.sql`, `20261229234500_shot_spec_slot_unique.sql`, `20261230003000_shot_spec_correction_scope.sql`, and `20261231030000_file_asset_gate_and_marker_owner.sql` are applied in Lovable's SQL editor after merge, in that order. Then redeploy `avt-mcp`. The correction-scope migration is required: it stores the scope and limits correction `8180e550` to Verse 1. The filing migration compares `asset_type` as text so a shot asset insert is not refused for the assignment role `generated_image`, and it defaults `edit_markers.user_id` to `auth.uid()`.
