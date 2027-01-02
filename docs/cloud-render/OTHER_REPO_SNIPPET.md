# Snippet for other repos Claude works in on the Mac

Drop this into `CLAUDE.md` or `AGENTS.md` in another repo (for example `fendi-control-center`).

```markdown
## Blender renders

All Blender rendering runs on the Google Cloud NVIDIA L4 worker `gcp-l4-blender`.
On this Mac the command is `avt-cloud-render` (also `cloud-blender`).
A headless `blender -b ...` call is the same path when `/Users/workhard/.avt/bin` is first on PATH.

Never run the Mac's Blender for a render, including a quick test or guide.
There is no silent local fallback. If the cloud command fails, stop and report the error.

True local use is only `AVT_BLENDER_LOCAL=1`, and it is off by default. Do not set it.

Examples:

    avt-cloud-render -- blender -b scene.blend -o //out/frame_ -F PNG -f 1
    avt-cloud-render -- blender -b -P script.py -- --out out
```
