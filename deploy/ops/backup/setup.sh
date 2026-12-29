#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /opt/reklama/ops/backup
[[ $EUID == 0 && ${1:-} =~ ^(dev|prod)$ ]] || { echo 'Run setup.sh dev or setup.sh prod as root'; exit 2; }
for cmd in restic rclone docker python3; do
  command -v "$cmd" >/dev/null || { echo 'Install restic and rclone first'; exit 1; }
done
test -s "/opt/reklama/$1/current" || { echo 'No accepted release'; exit 1; }
if [[ ! -e "../data/backup-config/$1.json" ]]; then python3 -B backup.py configure "$1"; fi
install -m 644 dealdo-backup@.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl start "dealdo-backup@$1.service"
systemctl enable --now "dealdo-backup@$1.timer"
echo "Verified initial backup and enabled daily timer for $1."
