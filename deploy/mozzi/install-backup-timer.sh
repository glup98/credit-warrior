#!/usr/bin/env bash
# Install the daily systemd *user* timer that runs pull-backups.sh on this laptop.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"

mkdir -p "$UNIT_DIR"
sed "s|^ExecStart=.*|ExecStart=$HERE/pull-backups.sh|" \
  "$HERE/systemd/credit-warrior-backup-pull.service" > "$UNIT_DIR/credit-warrior-backup-pull.service"
cp "$HERE/systemd/credit-warrior-backup-pull.timer" "$UNIT_DIR/"
systemctl --user daemon-reload
systemctl --user enable --now credit-warrior-backup-pull.timer
systemctl --user list-timers credit-warrior-backup-pull.timer --no-pager
