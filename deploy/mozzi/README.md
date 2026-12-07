# Deploy on a home server (Tailscale only)

This directory is a **template**: no personal address, hostname or credential lives in the
repository. Your own values go in two places — `deploy/mozzi/overrides.env` (git-ignored,
for deploys run from your laptop) and the `MOZZI_*` GitHub secrets (for Actions deploys).

Credit Warrior runs on a home server next to the media stack and is reachable
**only from devices on the tailnet**. The API has no authentication, so it must never be
published to the public internet (no port forwarding, no public tunnel).

```
phone / laptop (Tailscale)
   │ https://<host>.<tailnet>.ts.net           → Tailscale Serve :443  → 127.0.0.1:3100 (web)
   │ https://<host>.<tailnet>.ts.net:8443      → Tailscale Serve :8443 → 127.0.0.1:8100 (api)
server ── compose project "credit-warrior": db · migrate · api · web · backup
```

## Footprint and isolation

| Concern | How it is handled |
|---|---|
| Media stack | Own compose project/network/volume; loopback-only ports 3100/8100 |
| CPU / RAM | `cpus` and `mem_limit` per service (1.3 GB cap total, ~170 MB measured); `cpu_shares: 512` so media wins under contention |
| Disk | ~750 MB of images; only the current and previous tags are kept; logs capped at 30 MB per container |
| Watchtower | All services carry `com.centurylinklabs.watchtower.enable=false` |
| Builds | Done on the laptop; mozzi only loads finished images |

## One-time setup

1. **Enable HTTPS certificates** for the tailnet: Tailscale admin console → DNS →
   *HTTPS Certificates* → Enable (MagicDNS is already on).
2. **Let the `mozzi` user manage Tailscale Serve** (on mozzi, once, needs the sudo password):
   ```bash
   sudo tailscale set --operator=$USER
   ```
3. First deploy from the laptop (see below), then publish the two ports on the tailnet (persists
   across reboots):
   ```bash
   ssh your-server 'tailscale serve --bg --https=443 http://127.0.0.1:3100 &&
                 tailscale serve --bg --https=8443 http://127.0.0.1:8100 &&
                 tailscale serve status'
   ```
4. Install Tailscale on each phone/laptop that needs the app and sign in to the same tailnet
   (or share the server machine with another Tailscale account). Open
   `https://<host>.<tailnet>.ts.net` and "Add to Home screen" to install the PWA.
5. Daily off-server backup copy on the laptop: `deploy/mozzi/install-backup-timer.sh`.

## Everyday commands (from the laptop, repository root)

| Command | What it does |
|---|---|
| `deploy/mozzi/deploy.sh` | Build `HEAD`, ship the images, run migrations, restart, wait for health |
| `deploy/mozzi/deploy.sh --rollback` | Switch back to the previously deployed images |
| `deploy/mozzi/pull-backups.sh` | Copy dumps to `~/backups/credit-warrior` now |
| `ssh your-server 'cd credit-warrior && docker compose ps'` | Service status |
| `ssh your-server 'cd credit-warrior && docker compose logs -f api'` | Follow API logs |

`deploy.sh` refuses to run with uncommitted changes (`CW_ALLOW_DIRTY=1` overrides and tags the
images `<sha>-dirty`). The browser API URL is baked into the web image at build time, so a
change of hostname or port needs a new deploy (`CW_PUBLIC_HOST`, `CW_API_PUBLIC_PORT`).

Rollback restarts only `api` and `web` on the previous images; it does not run migrations and
does not revert them. If the newer deploy changed the schema in a way the old code cannot read,
restore the dump taken before that deploy (below). Rollback depth is one deploy.

## CI/CD (GitHub Actions)

Branch model: feature branches → `develop` (integration) → `main` (what runs on the server).
CI (`.github/workflows/ci.yml`) runs the API suite (ruff + mypy + pytest) and the web suite
(tsc + eslint + vitest + production build) on every push to `main`/`develop` and every PR.
CD (`.github/workflows/deploy.yml`) runs the same `deploy.sh` from a GitHub-hosted runner that
temporarily joins the tailnet — images are built on the runner, so the server still only loads
finished images.

One-time setup (repository admin, in the GitHub web UI):

1. **Tailscale auth key** → repo secret `TS_AUTH_KEY`. In the Tailscale admin console
   (Settings → Keys → Generate auth key): **Reusable**, **Ephemeral**, **Pre-approved**, with
   **tag `ci`**. Paste the `tskey-auth-...` value into
   Settings → Secrets and variables → Actions → New repository secret.
2. **SSH key for the server** → repo secret `MOZZI_SSH_KEY`. Generate a dedicated pair
   (`ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_mozzi_ci -N ""`), append the `.pub` half to the
   server's `~/.ssh/authorized_keys`, and paste the **content of the private key file** into the
   secret: `cat ~/.ssh/id_ed25519_mozzi_ci` (copy everything, including `BEGIN/END` lines).
   It never goes into the repository.
3. **Server address** → repo secret `MOZZI_HOST`, in the form
   `user@<magicdns-name>` (e.g. `you@your-host.your-tailnet.ts.net`). The workflow uses it
   for SSH, for the connectivity wait, and as the public host baked into the web bundle —
   so it must be the MagicDNS name, never an IP (the browser talks to that URL). This is
   the only place the server's identity lives for Actions — never in the repository.
4. **Laptop deploys**: `cp deploy/mozzi/overrides.env.example deploy/mozzi/overrides.env`
   and fill in your SSH alias and tailnet hostname. The file is git-ignored.
5. Until the secrets exist, the Deploy workflow fails with the instructions above — that is
   expected. After setting them, re-run it once from the Actions tab (the workflow also has a
   manual *Run workflow* button); it re-ships the current `main` tag and is the end-to-end
   acceptance test of the pipeline.

Notes:

- The runner reaches the server through the tailnet using the `MOZZI_HOST` secret
  (`user@<magicdns-name>`). With the default tailnet ACL this just works; if you tighten ACLs,
  keep a rule allowing `tag:ci` → the server's port 22.
- Every push to `main` deploys. Fix a broken deploy with
  `ssh your-server 'cd credit-warrior && docker compose ...'` or `deploy.sh --rollback` from
  the laptop, then revert/fix on `main` and push again.
- CI builds the production bundle on every PR, so a Next.js build regression is caught before
  it can reach the deploy step.

## Configuration on mozzi

`~/credit-warrior/.env` (mode 600) is created by the first deploy with a random database
password generated on the server; it never leaves mozzi. It holds `POSTGRES_PASSWORD`,
`CW_TAG`, `CW_PREV_TAG`, `PUBLIC_ORIGIN`, and `BACKUP_UID_GID`. Do not delete it: the database
volume was initialised with that password.

## Backups

- The `backup` service writes `~/credit-warrior/backups/credit_warrior-<UTC>.dump`
  (`pg_dump` custom format) at start-up and every 24 h, keeping 30 days on mozzi.
- Dumps and their directories are owner-only (600/700) on mozzi and on the laptop.
- The laptop timer copies them daily (or at the next boot after a missed run) to
  `~/backups/credit-warrior`, keeping 180 days. It needs the laptop on the home LAN
  (`ssh your-server` resolves to the LAN address). The run fails when the newest dump is older
  than 3 days, so a stuck backup service shows up in
  `systemctl --user status credit-warrior-backup-pull`.

### Restore

```bash
# On mozzi; pick the dump to restore.
cd ~/credit-warrior
docker compose stop web api
docker compose exec -T db sh -c 'pg_restore --clean --if-exists --no-owner \
  -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backups/credit_warrior-YYYYMMDDTHHMMSSZ.dump
docker compose start api web
```

From a laptop copy, first `scp ~/backups/credit-warrior/<file> your-server:credit-warrior/backups/`.

## Known risk: shared, nearly full disk

The server's single partition may be shared with the media library. If downloads fill it, PostgreSQL
can no longer write. Keep a free-space floor in qBittorrent/SABnzbd and rely on the laptop
copies until the 2 TB disk arrives.
