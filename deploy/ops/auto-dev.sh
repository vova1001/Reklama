#!/usr/bin/env bash
# Explicit DEV profile. No generic "yes" input, no PROD, no external backup or Sentry credentials.
set -euo pipefail
umask 077
cd /opt/reklama/ops
[[ $EUID == 0 && -t 0 ]] || exit 2
if [[ $# == 1 && $1 == --vps ]]; then
  mode=vps
else
  [[ $# == 2 && $1 =~ ^age1[a-z0-9]{58}$ && $2 =~ ^[0-9a-f]{32}$ ]] || exit 2
  mode=client
  recipient=$1
  request=$2
fi
exec 7>data/auto-dev.lock
flock -n 7 || { echo 'Установка DEV уже идёт.'; exit 1; }
echo 'DealDo DEV · 8 тем, проверка Telegram и GitHub, локальная копия, сводка и журнал в Reports.'
echo 'В GitHub обновятся UPTIME_BOT_TOKEN, UPTIME_CHAT_ID и переменные оповещений.'
echo 'После проверки ключа сбор действий включится на DEV с кратким перезапуском backend.'
missing=()
for package in gh age restic rclone; do
  if ! command -v "$package" >/dev/null; then
    missing+=("$package")
  elif [[ $package == age && $mode == vps ]] && ! command -v age-keygen >/dev/null; then
    missing+=(age)
  fi
done
if (( ${#missing[@]} )); then
  DEBIAN_FRONTEND=noninteractive apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "${missing[@]}"
fi
if [[ $mode == vps ]]; then
  command -v age-keygen >/dev/null || { echo 'В пакете age отсутствует age-keygen.'; exit 1; }
  echo 'Журнал DEV хранит 30 дней действий пользователей с ID. Уведомите их о сборе.'
  python3 -B activity/setup.py key-vps
else
  age -r "$recipient" </dev/null >/dev/null
fi
bash telegram.sh --forum-auto
if [[ $mode == vps ]]; then
  python3 -B activity/setup.py check-vps
else
  python3 -B activity/setup.py check-dev "$recipient"
fi
bash test-alert.sh
bash github-alerts.sh --dev-auto
if ! systemctl is-active --quiet dealdo-backup@dev.timer; then
  bash backup/setup.sh dev local
else
  echo 'Сохраняю работающий таймер резервного копирования DEV.'
fi
bash verify.sh
systemctl start dealdo-report.service
if systemctl is-active --quiet dealdo-activity@dev.timer; then
  echo 'DEV · таймер журнала уже работает. Существующая привязка Reports проверена.'
  exit 0
fi
if [[ $mode == vps ]]; then
  bash activity/setup.sh dev forum-vps
  bash verify.sh
  echo 'DealDo DEV · журнал подключён на VPS. Первый архив придёт в Reports после завершения суток UTC.'
  exit 0
fi
python3 -B activity/setup.py prepare-dev "$recipient" "$request"
# A different SSH connection provides the decrypted one-time code over stdin.
exit 78
