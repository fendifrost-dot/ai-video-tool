# Cloud Blender: every render runs on gcp-l4-blender

**Answer:** All Blender rendering goes through `avt-cloud-render` or the AVT queue with `target_worker_id` `gcp-l4-blender`. Never run the Mac Studio's Blender for a render.

| | |
|---|---|
| Out | The Mac's own Blender for any render, including a quick test or guide. A silent fallback to local Blender when the cloud job fails. |
| In use | `avt-cloud-render` on the Mac. MCP `queue_headless_render` for a `.blend` or Python script. Existing AVT jobs (`queue_set_build`, `queue_shot_guide`, crane, mask-in) with `target_worker_id` `gcp-l4-blender`. |
| His words | The launch request for this change: Claude Code on the Mac Studio must render all Blender work on the Google Cloud NVIDIA L4 worker instead of the Mac's own Blender, and cloud rendering must be the path of least resistance. |
| When and where | 2 Jan 2027, Cursor cloud agent, from Grok Bot. |
| Stored in AVT as | not a project standing rule until he saves one |

## How to run a render

```bash
avt-cloud-render -- blender -b scene.blend -o //out/frame_ -F PNG -f 1
avt-cloud-render -- blender -b -P script.py -- --out out
avt-cloud-render avt set-build --project <project_id> --set <set_id>
avt-cloud-render --test
```

The command uploads the files, queues the job on `gcp-l4-blender`, waits, and writes the outputs into the same local folder a local render would have used. If the cloud path fails before a job is queued, it runs the Mac's Blender after a loud warning. A failure after the job is queued does not start the Mac's Blender.

When the shim is first on PATH, `blender -b ...` is that same command. `AVT_BLENDER_LOCAL=1` reaches the Mac's Blender on purpose, and it is off by default. If the cloud CLI cannot start because of a syntax or startup error, the shim runs the Mac's Blender only after a loud warning. A render failure does not fall back.

## Install on the Mac Studio

[`docs/cloud-render/MAC_INSTALL.md`](../cloud-render/MAC_INSTALL.md). Paths are under `/Users/workhard`. No Anthropic API key. Claude Max is unchanged.

## Other repos

[`docs/cloud-render/OTHER_REPO_SNIPPET.md`](../cloud-render/OTHER_REPO_SNIPPET.md).
