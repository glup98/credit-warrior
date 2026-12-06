#!/usr/bin/env bash
# Build Credit Warrior on this machine and run it on mozzi.
#
#   deploy/mozzi/deploy.sh             build HEAD, ship the images, restart the stack
#   deploy/mozzi/deploy.sh --rollback  switch back to the previously deployed images
#
# Images are built here (not on mozzi) so npm/Next builds never compete with the media stack.
# Only the current and the previous image tags are kept on mozzi.
set -euo pipefail

REMOTE="${CW_REMOTE:-mozzilab}"                       # ssh alias of the server
REMOTE_DIR="${CW_REMOTE_DIR:-credit-warrior}"         # relative to the remote home
PUBLIC_HOST="${CW_PUBLIC_HOST:-mozzilab.taila19796.ts.net}"
API_PUBLIC_PORT="${CW_API_PUBLIC_PORT:-8443}"         # Tailscale Serve HTTPS port for the API

PUBLIC_ORIGIN="https://${PUBLIC_HOST}"
PUBLIC_API_URL="https://${PUBLIC_HOST}:${API_PUBLIC_PORT}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(git -C "$HERE" rev-parse --show-toplevel)"

log() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31merror:\033[0m %s\n' "$*" >&2; exit 1; }

remote() { ssh -o BatchMode=yes "$REMOTE" "$@"; }

# Starts the stack with the tag in .env, waits for health, keeps only CW_TAG and CW_PREV_TAG.
remote_up() {
  remote bash -s -- "$REMOTE_DIR" <<'EOF'
set -euo pipefail
cd "$HOME/$1"
docker compose up -d --remove-orphans
for svc in api web; do
  for _ in $(seq 1 60); do
    state=$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q "$svc")" 2>/dev/null || echo starting)
    [ "$state" = healthy ] && break
    sleep 2
  done
  [ "$state" = healthy ] || { docker compose logs --tail 50 "$svc"; echo "error: $svc is $state" >&2; exit 1; }
  echo "$svc healthy"
done
. ./.env
for repo in credit-warrior-api credit-warrior-web; do
  docker image ls "$repo" --format '{{.Tag}}' | while read -r tag; do
    if [ "$tag" != "$CW_TAG" ] && [ "$tag" != "${CW_PREV_TAG:-}" ]; then
      docker image rm "$repo:$tag" >/dev/null && echo "removed $repo:$tag"
    fi
  done
done
docker compose ps --format 'table {{.Service}}\t{{.Status}}'
EOF
}

rollback() {
  log "Rolling back on $REMOTE"
  remote bash -s -- "$REMOTE_DIR" <<'EOF'
set -euo pipefail
cd "$HOME/$1"
. ./.env
[ -n "${CW_PREV_TAG:-}" ] || { echo "error: no previous deployment recorded" >&2; exit 1; }
sed -i -e "s/^CW_TAG=.*/CW_TAG=$CW_PREV_TAG/" -e "s/^CW_PREV_TAG=.*/CW_PREV_TAG=$CW_TAG/" .env
echo "CW_TAG now $CW_PREV_TAG"
EOF
  remote_up
}

deploy() {
  cd "$ROOT"
  local tag
  tag="$(git rev-parse --short=12 HEAD)"
  if [ -n "$(git status --porcelain)" ]; then
    [ "${CW_ALLOW_DIRTY:-0}" = 1 ] || die "working tree has uncommitted changes (commit them, or CW_ALLOW_DIRTY=1)"
    tag="${tag}-dirty"
  fi

  log "Building images $tag (API URL baked into the web bundle: $PUBLIC_API_URL)"
  docker build -t "credit-warrior-api:$tag" api-credit-warrior
  docker build --build-arg "NEXT_PUBLIC_API_URL=$PUBLIC_API_URL" \
    -t "credit-warrior-web:$tag" web-credit-warrior

  log "Copying compose files to $REMOTE:~/$REMOTE_DIR"
  remote mkdir -p "$REMOTE_DIR/backups"
  rsync -a "$HERE/compose.yaml" "$HERE/backup-loop.sh" "$REMOTE:$REMOTE_DIR/"

  log "Shipping images (compressed) to $REMOTE"
  docker save "credit-warrior-api:$tag" "credit-warrior-web:$tag" | gzip -1 | remote 'gunzip | docker load'

  log "Updating $REMOTE:~/$REMOTE_DIR/.env"
  remote bash -s -- "$REMOTE_DIR" "$tag" "$PUBLIC_ORIGIN" <<'EOF'
set -euo pipefail
cd "$HOME/$1"
umask 077
if [ ! -f .env ]; then
  # Generated on the server, never printed or copied back.
  pw=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
  printf 'POSTGRES_PASSWORD=%s\nCW_TAG=\nCW_PREV_TAG=\nPUBLIC_ORIGIN=\nBACKUP_UID_GID=%s:%s\n' \
    "$pw" "$(id -u)" "$(id -g)" > .env
  echo "created .env with a new database password"
fi
. ./.env
prev="${CW_TAG:-}"
[ "$prev" = "$2" ] && prev="${CW_PREV_TAG:-}"
sed -i -e "s|^CW_TAG=.*|CW_TAG=$2|" -e "s|^CW_PREV_TAG=.*|CW_PREV_TAG=$prev|" \
  -e "s|^PUBLIC_ORIGIN=.*|PUBLIC_ORIGIN=$3|" .env
chmod 600 .env
echo "CW_TAG=$2 CW_PREV_TAG=${prev:-none}"
EOF

  log "Starting the stack"
  remote_up
  log "Done. Open $PUBLIC_ORIGIN from a device on the tailnet."
}

case "${1:-}" in
  "") deploy ;;
  --rollback) rollback ;;
  -h|--help) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//' ;;
  *) die "unknown argument: $1 (use --rollback or --help)" ;;
esac
