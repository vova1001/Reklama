#!/usr/bin/env bash
# No secrets in command history. Skips are allowed and visible in verify.sh.
set -euo pipefail
umask 077
cd /opt/reklama/ops
[[ $EUID == 0 && -t 0 ]] || { echo 'Use an interactive root SSH session.'; exit 2; }
ask() {
  local choice
  read -rp "$1 [y/N] " choice
  [[ $choice == y || $choice == Y ]]
}
failures=0
if ask 'Подключить Telegram для оповещений с VPS?'; then
  bash telegram.sh || { echo 'Ошибка настройки Telegram'; failures=1; }
fi
if ask 'Подключить Sentry SaaS для DEV? Бэкенд DEV кратко перезапустится.'; then
  bash sentry.sh dev || { echo 'Ошибка настройки Sentry'; failures=1; }
fi
if ask 'Включить ежедневные зашифрованные бэкапы DEV во внешний S3 с полным чтением обратно? Поставщик может взимать плату за трафик и хранение.'; then
  (
    if ! command -v restic >/dev/null || ! command -v rclone >/dev/null; then
      apt-get update && apt-get install -y --no-install-recommends restic rclone || exit 1
    fi
    bash backup/setup.sh dev
  ) || { echo 'Ошибка настройки резервных копий'; failures=1; }
fi
bash verify.sh
exit "$failures"
