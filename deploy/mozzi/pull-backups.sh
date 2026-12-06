#!/usr/bin/env bash
# Copy mozzi's database dumps to this laptop (off-server copy).
# Append-only: dumps pruned on mozzi stay here; local copies older than
# CW_LOCAL_RETENTION_DAYS (default 180) are removed.
set -euo pipefail

REMOTE="${CW_REMOTE:-mozzilab}"
REMOTE_DIR="${CW_REMOTE_DIR:-credit-warrior}/backups/"
DEST="${CW_BACKUP_DEST:-$HOME/backups/credit-warrior}"
RETENTION_DAYS="${CW_LOCAL_RETENTION_DAYS:-180}"

mkdir -p "$DEST"
rsync -a --exclude '*.partial' -e 'ssh -o BatchMode=yes -o ConnectTimeout=10' \
  "$REMOTE:$REMOTE_DIR" "$DEST/"

find "$DEST" -maxdepth 1 -name 'credit_warrior-*.dump' -mtime "+$RETENTION_DAYS" -print -delete

latest="$(find "$DEST" -maxdepth 1 -name 'credit_warrior-*.dump' -printf '%f\n' | sort | tail -1)"
[ -n "$latest" ] || { echo "error: no dumps found in $DEST" >&2; exit 1; }
echo "ok: $(find "$DEST" -maxdepth 1 -name 'credit_warrior-*.dump' | wc -l) dumps, latest $latest"
