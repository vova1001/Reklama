#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $EUID == 0 && ! -t 0 && $# == 1 && $1 =~ ^[0-9a-f]{32}$ ]] || exit 2
cd /opt/reklama/ops
exec 7>data/auto-dev.lock
flock -n 7 || { echo 'Установка DEV уже идёт.'; exit 1; }
bash activity/setup.sh dev forum-finish "$1"
bash verify.sh </dev/null
echo 'DealDo DEV · журнал подключён. Первый архив придёт в Reports после завершения суток UTC.'
