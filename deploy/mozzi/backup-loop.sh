#!/bin/sh
# Daily pg_dump loop, run by the `backup` service in compose.yaml.
# Writes custom-format dumps atomically and prunes those older than the retention window.
set -u
# Dumps hold the full financial history: owner-only, like the .env with the password.
umask 077

: "${BACKUP_DIR:?}"
: "${BACKUP_RETENTION_DAYS:=30}"
: "${BACKUP_INTERVAL_SECONDS:=86400}"

log() { echo "[backup] $(date -u +%Y-%m-%dT%H:%M:%SZ) $*"; }

backup_once() {
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  final="$BACKUP_DIR/credit_warrior-$stamp.dump"
  tmp="$final.partial"
  pg_dump --format=custom --no-owner --file="$tmp"
  rc=$?
  if [ "$rc" -ne 0 ]; then
    rm -f "$tmp"
    log "FAILED pg_dump (exit $rc)"
    return 1
  fi
  mv "$tmp" "$final"
  log "ok $(basename "$final") ($(wc -c <"$final") bytes)"
  find "$BACKUP_DIR" -maxdepth 1 -name 'credit_warrior-*.dump' \
    -mtime "+$BACKUP_RETENTION_DAYS" -print -delete | sed 's/^/[backup] pruned /'
  # Leftovers of a dump killed mid-run (restart, OOM) would otherwise pile up on the shared disk.
  find "$BACKUP_DIR" -maxdepth 1 -name 'credit_warrior-*.dump.partial' -mmin +60 -print -delete \
    | sed 's/^/[backup] removed stale /'
}

# Never dump before migrations have created the schema: that yields an empty backup.
until psql -Atqc 'SELECT 1 FROM alembic_version LIMIT 1' >/dev/null 2>&1; do
  log "waiting for the migrated schema"
  sleep 10
done

while true; do
  backup_once || true
  sleep "$BACKUP_INTERVAL_SECONDS"
done
