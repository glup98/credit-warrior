#!/usr/bin/env bash
# Copy mozzi's database dumps to this laptop (off-server copy).
# Append-only: dumps pruned on mozzi stay here; local copies older than
# CW_LOCAL_RETENTION_DAYS (default 180) are removed.
set -euo pipefail

REMOTE="${CW_REMOTE:-mozzilab}"
REMOTE_DIR="${CW_REMOTE_DIR:-credit-warrior}/backups"
DEST="${CW_BACKUP_DEST:-$HOME/backups/credit-warrior}"
RETENTION_DAYS="${CW_LOCAL_RETENTION_DAYS:-180}"
MAX_AGE_DAYS="${CW_BACKUP_MAX_AGE_DAYS:-3}"   # newest dump older than this = backups stopped

umask 077
mkdir -p "$DEST"
chmod 700 "$DEST"
# tar over ssh (mozzi has no rsync). Only finished dumps; tar keeps their mtimes, which the
# staleness check below relies on. The whole set is a few MB, so it is copied every run.
# Extract into a staging dir and move only after the whole stream arrived, so a dropped
# connection never leaves a truncated dump (with a fresh mtime) among the good ones.
staging="$(mktemp -d "$DEST/.incoming.XXXXXX")"
trap 'rm -rf "$staging"' EXIT
ssh -o BatchMode=yes -o ConnectTimeout=10 "$REMOTE" \
  "cd '$REMOTE_DIR' && find . -maxdepth 1 -name 'credit_warrior-*.dump' -print0 | tar --null -T - -cf -" \
  | tar -xf - -C "$staging" --no-same-owner
find "$staging" -maxdepth 1 -name 'credit_warrior-*.dump' -exec chmod 600 {} +
find "$staging" -maxdepth 1 -name 'credit_warrior-*.dump' -exec mv -f -t "$DEST" {} +

find "$DEST" -maxdepth 1 -name 'credit_warrior-*.dump' -mtime "+$RETENTION_DAYS" -print -delete

latest="$(find "$DEST" -maxdepth 1 -name 'credit_warrior-*.dump' -printf '%f\n' | sort | tail -1)"
[ -n "$latest" ] || { echo "error: no dumps found in $DEST" >&2; exit 1; }
if [ -z "$(find "$DEST" -maxdepth 1 -name "$latest" -mtime "-$MAX_AGE_DAYS")" ]; then
  echo "error: newest dump $latest is older than $MAX_AGE_DAYS days; check the backup service on $REMOTE" >&2
  exit 1
fi
echo "ok: $(find "$DEST" -maxdepth 1 -name 'credit_warrior-*.dump' | wc -l) dumps, latest $latest"
