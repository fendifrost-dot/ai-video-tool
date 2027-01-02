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

The installer looks for the AVT MCP credential in the environment, `cloud-render.env`, `~/.claude.json` (top-level `mcpServers` and each `projects.<path>.mcpServers`), `~/.claude/settings.json`, and `.mcp.json` under `~/Projects/*`. It reads the URL, `Authorization` / `x-api-key` / `x-batch-secret` headers, and the server env block, checks the candidate with `avt_whoami`, and writes it to `cloud-render.env` at mode 600. It never prints the secret.

If the installer cannot find a working credential, then:

1. Confirm Claude's AVT MCP config is present.
2. Open a new terminal so PATH picks up the shim.
3. Run the tiny test:

```bash
/Users/workhard/.local/bin/avt-cloud-render --test
```

That queues a 64×64 cube on `gcp-l4-blender`, waits, and writes a PNG under `./out`. It does not start the Mac's Blender.

## After this fix is on main

No SQL and no edge redeploy. The broken file is the Mac CLI.

```bash
cd /Users/workhard/Projects/ai-video-tool
git pull origin main
bash scripts/cloud-render/install-mac.sh
/Users/workhard/.local/bin/avt-cloud-render --test
```

Re-running the installer recopies the shim. Until that pull, a syntax error in the cloud CLI makes the shim fall back to the Mac's Blender with a loud warning.

Existing set-build, shot-guide, crane and mask-in jobs are unchanged. Pin them with `target_worker_id: gcp-l4-blender` as today.

## Escape hatch

```bash
AVT_BLENDER_LOCAL=1 blender -b scene.blend -f 1
```

Off unless that variable is set. Agents do not set it.
