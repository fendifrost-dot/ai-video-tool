# AI Video Tool (AVT)

Film production app for artists, looks, wardrobe, timelines, and provider jobs.

Who and where (repo, branch, project ids, the forbidden list): [`.deployment/manifest.yml`](.deployment/manifest.yml).
Checkouts and media: [`docs/_shared/DISK_RULES.md`](docs/_shared/DISK_RULES.md).
Docs map: [`docs/CONTEXT.md`](docs/CONTEXT.md).

Hard rules and the verified-methods registry load with `CLAUDE.md` (`@docs/_shared/HARD_RULES.md`, `@docs/_shared/VERIFIED_METHODS.md`). They stay on the entry path because agents skipped notes one level down and it cost money (Fendi, 30 Nov 2026).

Pre-flight before code, SQL, or a deploy: [`docs/AGENT_BOOTSTRAP.md`](docs/AGENT_BOOTSTRAP.md).

## Where to go

| Task | Open |
|---|---|
| Choosing a tool or method for a shot | [`docs/_shared/VERIFIED_METHODS.md`](docs/_shared/VERIFIED_METHODS.md) first. It overrides older handoffs. |
| Recording an approval | Append one record to [`docs/_shared/VERIFIED_METHODS.md`](docs/_shared/VERIFIED_METHODS.md), using the format at the top of that file. His exact words, the time in CT, where he said them, and the asset ids. Do not mark a result approved without those. |
| A shot with him | [`docs/PERFORMANCE_SHOT_ORDER.md`](docs/PERFORMANCE_SHOT_ORDER.md), then [`docs/recipes/README.md`](docs/recipes/README.md) |
| A symptom (flicker, edge, matte, face, mouth, model, timing) | [`docs/PROBLEM_INDEX.md`](docs/PROBLEM_INDEX.md) (the SessionStart hook prints it) |
| A video's current state | [`docs/videos/_index.md`](docs/videos/_index.md) |
| A code change | [`docs/_shared/ENGINEERING.md`](docs/_shared/ENGINEERING.md), then [`docs/ARCHITECTURE_REVIEW.md`](docs/ARCHITECTURE_REVIEW.md) |
| A shot spec before generation | [`docs/SHOT_SPEC.md`](docs/SHOT_SPEC.md). `avt_shot_spec_get`, then pass the id and hash. An outside generation also calls `avt_shot_spec_preflight`. |
| Format Remake (a reel's structure, his idea, his footage) | [`docs/FORMAT_REMAKE.md`](docs/FORMAT_REMAKE.md) |
| Deploy or SQL | [`docs/AGENT_BOOTSTRAP.md`](docs/AGENT_BOOTSTRAP.md) and [`.deployment/manifest.yml`](.deployment/manifest.yml) |
| A handoff | [`docs/_templates/HANDOFF_TEMPLATE.md`](docs/_templates/HANDOFF_TEMPLATE.md) |
| Disk, machines, media | [`docs/_shared/DISK_RULES.md`](docs/_shared/DISK_RULES.md) |
| A Blender render | [`docs/rules/CLOUD_BLENDER.md`](docs/rules/CLOUD_BLENDER.md). `avt-cloud-render` / `queue_headless_render`, worker `gcp-l4-blender`. Never the Mac's Blender. |
| Grok lanes (billing and surfaces) | [`docs/_shared/GROK_LANES.md`](docs/_shared/GROK_LANES.md) |
| What may ship, his likeness, wardrobe | [`docs/_shared/HARD_RULES.md`](docs/_shared/HARD_RULES.md) |
| One of his standing rules, on one page (lip sync, ...) | [`docs/rules/README.md`](docs/rules/README.md). A project saved with them shows them in AVT: its Approved methods page, `avt_project_rules_get`. |

<!-- LOVABLE:BEGIN -->
- Google sign-in uses the generated Lovable managed-auth helper with a public same-origin callback to support preview session delivery.
<!-- LOVABLE:END -->
