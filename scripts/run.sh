#!/usr/bin/env bash
# Run the API and the web app side by side with labeled logs.
# Usage: scripts/run.sh dev|start
set -euo pipefail

mode="${1:-dev}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

case "$mode" in
  dev)
    api_target=dev
    web_script=dev
    ;;
  start)
    api_target=start
    web_script=start
    ;;
  *)
    echo "Usage: $0 dev|start" >&2
    exit 2
    ;;
esac

# Job control gives each background job its own process group, so a single
# signal can stop make -> npm -> next / uvicorn as a whole tree.
set -m

pids=()

prefix() {
  # Prefix each line while keeping the application's own ANSI colors intact.
  sed -u "s/^/[$1] /"
}

cleanup() {
  trap - EXIT INT TERM
  set +m

  for pid in "${pids[@]}"; do
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
  done

  # Next.js can keep an orphaned next-server alive after its CLI is gone.
  # Give the apps a moment, then force-kill whatever still holds the group.
  for _ in 1 2 3 4 5; do
    alive=0
    for pid in "${pids[@]}"; do
      kill -0 -- "-$pid" 2>/dev/null && alive=1
    done
    [ "$alive" -eq 0 ] && break
    sleep 1
  done
  for pid in "${pids[@]}"; do
    kill -KILL -- "-$pid" 2>/dev/null || true
  done

  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "[credit-warrior] mode: $mode"
echo "[credit-warrior] api: http://127.0.0.1:8000/health"
echo "[credit-warrior] web: http://127.0.0.1:3000"
echo "[credit-warrior] press Ctrl+C to stop both"

make --no-print-directory -C "$root/api-credit-warrior" "$api_target" \
  > >(prefix api) 2> >(prefix api >&2) &
pids+=("$!")

npm --prefix "$root/web-credit-warrior" run "$web_script" \
  > >(prefix web) 2> >(prefix web >&2) &
pids+=("$!")

status=0
wait -n || status=$?

case "$status" in
  130 | 143)
    echo "[credit-warrior] stopped"
    exit 0
    ;;
  *)
    echo "[credit-warrior] one process exited (status $status), stopping the other"
    exit "$status"
    ;;
esac
