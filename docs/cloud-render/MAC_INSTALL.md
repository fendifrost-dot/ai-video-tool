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

`avt-cloud-render` reads and starts `cmew-blender-l4` through the Compute Engine REST API over IPv4. It does not shell out to `gcloud` for VM status, start, create, or delete, because `gcloud` runs Python with `-S` and those calls hang on IPv6. The access token is minted once per run by a JWT over IPv4 from the launcher service-account key, including `~/.config/gcloud/legacy_credentials/*/adc.json`. The command never calls `gcloud` for the token. Any cloud-path failure before a job is queued renders on the Mac's Blender after a loud warning. One aggregated instance list has no name filter. The client keeps `cmew-blender-l4` and names matching `^gcp-l4-fb-`. A fallback VM is labeled `avt-fallback=true`, has a 4-hour max run duration with termination action DELETE, and shuts itself down after 30 minutes with no job and no heartbeat activity. The next Mac run deletes any TERMINATED `gcp-l4-fb-*` VM and its disk. A missing primary is an error, and the command does not queue a job to a worker that was never started. If the primary is stopped, it is started first. A stockout or `GPUS_ALL_REGIONS` quota error then reuses a running fallback or creates one from machine image `cmew-blender-l4-image`. The 10-minute budget is a wall clock across the whole wake. At 10 minutes the command cancels the wake, deletes any fallback VM it created, and renders on the Mac's Blender after a loud warning. The installer test stops after about 12 minutes. No new secret is required on the Mac.

## Deploy

This Compute API wake change is Mac-side only. No SQL and no edge redeploy.

1. On the Mac, pull `main` and re-run `bash scripts/cloud-render/install-mac.sh`. The installer test is capped at about 12 minutes.
2. If an older installer is still polling a canceled job, stop that process. The new command treats a canceled job as finished.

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
