# Mac Studio: install cloud Blender rendering

For user `workhard` on the Mac Studio. This page does not run on the Mac from the cloud agent. Fendi or Claude on the Studio runs it.

No Anthropic API key. Claude Max is unchanged. The command uses the same AVT machine credential Claude already uses for AVT MCP.

## What gets installed

| Path | What |
|---|---|
| `/Users/workhard/.local/bin/avt-cloud-render` | The cloud render command |
| `/Users/workhard/.local/bin/cloud-blender` | Same command |
| `/Users/workhard/.avt/bin/blender` | PATH shim: `blender -b ...` goes to the cloud command |
| `/Users/workhard/.config/avt/cloud-render.env` | Worker id, real Blender path, machine credential |

PATH is updated in `~/.zprofile` so `~/.avt/bin` comes first.

## Commands

From the AVT checkout on the Studio (`/Users/workhard/Projects/ai-video-tool`), after this PR is on `main` and the SQL and edge deploys below are done:

```bash
cd /Users/workhard/Projects/ai-video-tool
git pull origin main
bash scripts/cloud-render/install-mac.sh
```

The installer copies the AVT MCP credential Claude already uses into `cloud-render.env` (mode 600) after checking it with `avt_whoami`. It never prints the secret. No Settings click is required when that MCP credential is already on the Mac.

If the installer cannot find a working credential, then:

1. Confirm Claude's AVT MCP config is present.
2. Open a new terminal so PATH picks up the shim.
3. Run the tiny test:

```bash
/Users/workhard/.local/bin/avt-cloud-render --test
```

That queues a 64×64 cube on `gcp-l4-blender`, waits, and writes a PNG under `./out`. It does not start the Mac's Blender.

## Deploy before the first live render

1. Merge the PR.
2. Lovable SQL editor on project `qoyxgnkvjukovkrvdaiq`: run `supabase/migrations/20270102040000_queue_headless_render.sql`. Not the Supabase CLI.
3. Lovable → Edge Functions → redeploy `avt-mcp` and `edit-render-worker-api`. Publish does not redeploy them.
4. On the L4 VM, pull this repo and restart the Blender worker (`AVT_WORKER_ID=gcp-l4-blender`). The zip fix lives in the worker.
5. Redeploy `edit-render-worker-api` so an empty zip is refused.
6. Then re-run the Mac install and `--test`.

Existing set-build, shot-guide, crane and mask-in jobs are unchanged. Pin them with `target_worker_id: gcp-l4-blender` as today.

## Escape hatch

```bash
AVT_BLENDER_LOCAL=1 blender -b scene.blend -f 1
```

Off unless that variable is set. Agents do not set it.
