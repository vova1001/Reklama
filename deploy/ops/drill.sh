#!/usr/bin/env bash
# Explicit manual test. Does not deploy the site, re-pair Telegram or change PROD.
set -euo pipefail
umask 077
[[ $EUID == 0 && $# == 0 ]] || { echo 'Запусти от root без аргументов.'; exit 2; }
cd /opt/reklama/ops
exec 8>data/drill.lock
flock -n 8 || { echo 'Проверка уже запущена.'; exit 1; }
bash verify.sh
for unit in dealdo-activity@dev dealdo-risk@dev dealdo-backup@dev dealdo-report dealdo-issues; do
  systemctl is-active --quiet "$unit.timer" || { echo "$unit.timer не активен"; exit 1; }
done
[[ -s data/sentry-issues/dev.json && -s telegram.topics ]] || { echo 'Нужны Sentry DEV и Telegram.'; exit 1; }
# Use the actual mounted file and the matching binary, not a local copy of the rules.
docker compose exec -T prometheus sh -ec '
  file=$(mktemp)
  trap '\''rm -f "$file"'\'' EXIT
  cat > "$file"
  promtool test rules "$file"
' < test-rules.yml
for item in 'dev env=dev severity=critical' 'critical env=prod severity=critical' 'warning env=prod severity=warning' \
            'critical alertname=VPSOutOfMemory severity=critical' 'warning alertname=CPUHigh severity=warning' \
            'backup env=dev channel=backup' 'sentry env=dev channel=sentry' 'security env=prod channel=security'; do
  read -ra labels <<< "$item"
  docker compose exec -T alertmanager amtool config routes test --config.file=/etc/alertmanager/alertmanager.yml \
    --verify.receivers="${labels[0]}" "${labels[@]:1}" >/dev/null
done
echo 'Правила, маршруты и таймеры проверены. Отправляем учебные сообщения в восемь тем.'
exec python3 -uB drill.py
