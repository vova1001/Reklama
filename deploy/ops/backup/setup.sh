#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /opt/reklama/ops/backup
backend=${2-s3}
[[ $EUID == 0 && $# -le 2 && ${1:-} =~ ^(dev|prod)$ && $backend =~ ^(s3|local)$ ]] ||
  { echo 'Run setup.sh {dev|prod} [s3|local] as root'; exit 2; }
for cmd in restic rclone docker python3; do
  command -v "$cmd" >/dev/null || { echo 'Install restic and rclone first'; exit 1; }
done
test -s "/opt/reklama/$1/current" || { echo 'No accepted release'; exit 1; }
python3 -B backup.py configure "$1" --backend "$backend"
install -m 644 dealdo-backup@.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl start "dealdo-backup@$1.service"
systemctl enable --now "dealdo-backup@$1.timer"
echo "Verified initial $backend backup and enabled daily timer for $1."
