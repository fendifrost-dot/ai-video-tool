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

The Mac has no stored AVT MCP secret. Provisioning is a pairing code, not a login:

1. An agent that already has AVT MCP calls `create_machine_pairing_code`. The answer is a 10-minute, single-use code, not a long-lived secret.
2. On the Mac:

```bash
bash scripts/cloud-render/install-mac.sh --pair CODE
```

The installer exchanges the code, writes `AVT_BATCH_SECRET` to `cloud-render.env` at mode 600, and runs a self-check. It never prints the secret. The minted credential is labelled `mac-studio-cloud-render` and can only use the headless-render path.

If the installer cannot find a working credential, then:

1. Confirm Claude's AVT MCP config is present.
2. Open a new terminal so PATH picks up the shim.
3. Run the tiny test:

```bash
/Users/workhard/.local/bin/avt-cloud-render --test
```

That queues a 64×64 cube on `gcp-l4-blender`, waits, and writes a PNG under `./out`. It does not start the Mac's Blender.

## L4 VM

`avt-cloud-render` reads `cmew-blender-l4` with the Mac's existing `gcloud` launcher identity and starts it when it is stopped. A zone stockout creates one fallback L4 from machine image `cmew-blender-l4-image` in another zone, and idle fallbacks are deleted. The wake check uses only a `gcp-l4-blender` job heartbeat plus the Compute instance status, not the shared `box` worker. If no L4 starts within about 10 minutes, the queued job is cancelled and the render runs on the Mac's Blender after a loud warning. `VERTEX_SERVICE_ACCOUNT_JSON` is reused only when that key is already the `avt-render-launcher` account. No new secret is required on the Mac.

## Deploy

1. Lovable SQL editor on project `qoyxgnkvjukovkrvdaiq`: run `supabase/migrations/20270102050000_machine_pairing_codes.sql`.
2. Lovable → Edge Functions → redeploy `avt-mcp` and deploy `cloud-render-pair`. Publish does not redeploy them.
3. Then the Mac pairing commands above.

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
