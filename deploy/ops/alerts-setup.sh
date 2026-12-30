#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /opt/reklama/ops
[[ $EUID == 0 && -t 0 ]] || exit 2
ask() {
  local answer
  read -rp "$1 [y/N] " answer
  [[ $answer == y || $answer == Y ]]
}
failures=0
if ask 'Настроить 8 тем в закрытой группе с ботом мониторинга DealDo?'; then
  bash telegram.sh --forum || { echo 'Настройка остановлена. Повтори bash /opt/reklama/ops/alerts-setup.sh'; exit 1; }
fi
if [[ -s telegram.topics ]]; then
  if ask 'Проверить тестовое предупреждение и его снятие через Alertmanager в теме DEV?'; then
    bash test-alert.sh || { echo 'Предупреждение не создано. Проверь Alertmanager.'; failures=1; }
  fi
  if ask 'Связать Telegram с GitHub Actions для внешних проверок и выкладок?'; then
    bash github-alerts.sh || { echo 'Повторить через bash github-alerts.sh'; failures=1; }
  fi
  if ask 'Настроить детальные уведомления из Sentry для DEV с отдельным токеном event:read? Уже установленный DSN останется.'; then
    python3 -B sentry_issues.py setup dev || { echo 'Подробные уведомления Sentry не настроены'; failures=1; }
  fi
fi
if ! systemctl is-active --quiet dealdo-backup@dev.timer &&
   ask 'Включить локальную зашифрованную копию DEV на этом VPS с проверкой и хранением за 7 дней? Потребуются место на диске и установка restic и rclone.'; then
  (
    if ! command -v restic >/dev/null || ! command -v rclone >/dev/null; then
      apt-get update && apt-get install -y --no-install-recommends restic rclone || exit 1
    fi
    bash backup/setup.sh dev local
  ) || { echo 'Не удалось настроить локальные копии'; failures=1; }
fi
if [[ -s telegram.topics ]] && ! systemctl is-active --quiet dealdo-activity@dev.timer &&
   ask 'Включить журнал действий DEV на 30 дней и ежедневный зашифрованный файл в Reports? Нужен открытый ключ age1 с ПК.'; then
  bash activity/setup.sh dev forum || {
    echo 'Журнал не включён или проверка не прошла. Проверь таймер и повтори bash /opt/reklama/ops/activity/setup.sh dev forum'
    failures=1
  }
fi
bash verify.sh
python3 -B report.py --preview
if [[ -s telegram.topics ]] && ask 'Отправить пробную сводку в Reports?'; then
  systemctl start dealdo-report.service || { echo 'Сводка не доставлена'; failures=1; }
fi
exit "$failures"
