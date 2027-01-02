#!/usr/bin/env bash
# Explicit SSH activation only. Never invoked by an application deploy.
set -euo pipefail
umask 077
stage=${1:-}
[[ $EUID -eq 0 && -t 0 && -t 1 && $# == 1 && $stage =~ ^(dev|prod)$ ]] ||
  { echo 'Запусти bash deploy/ops/connect.sh dev или prod в личном SSH от root.'; exit 2; }
src=$(cd "$(dirname "$0")" && pwd)
root=/opt/reklama
ops=$root/ops
cd "$ops"
[[ -s $root/$stage/current && ! -L $root/$stage/current ]] ||
  { echo "Для $stage ещё нет принятого релиза. Окружение не изменено."; exit 1; }
[[ -s telegram.topics && -s telegram.token && -s telegram.chat ]] ||
  { echo 'Сначала привяжите закрытую группу DealDo.'; exit 1; }
exec 6>data/connect.lock
flock -n 6 || { echo 'Установка оповещений уже идёт.'; exit 1; }
exec 7>data/auto-dev.lock
flock -n 7 || { echo 'Дождитесь завершения мастера DEV.'; exit 1; }
if [[ $src != "$ops" ]]; then
  git -C "$src" diff --quiet HEAD -- .
  tree=$(git -C "$src" rev-parse 'HEAD^{tree}')
  read -r accepted _ < "$root/dev/current"
  [[ $tree == "$accepted" ]] || { echo 'Дождитесь CD DEV для этой версии и проверьте ветку dev.'; exit 1; }
  if [[ ! -s installed-tree || $(<installed-tree) != "$tree" ]]; then
    bash "$src/install.sh"
  fi
fi
read -r accepted _ < "$root/dev/current"
[[ $(<installed-tree) == "$accepted" ]] ||
  { echo 'Обновите мониторинг из репозитория после завершения CD DEV.'; exit 1; }
[[ -s risk.sql && -f dealdo-risk@.timer && -f dealdo-risk@.service ]]
docker compose exec -T prometheus promtool check ready --url=http://alertmanager:9093
echo "$stage · Security получит ID и причины срабатывания. В Reports идёт зашифрованный журнал."
if ! systemctl is-active --quiet "dealdo-activity@$stage.timer"; then
  echo 'Включение журнала на 30 дней с кратким перезапуском backend.'
  if [[ $stage == dev ]]; then python3 -B activity/setup.py key-vps; fi
  bash activity/setup.sh "$stage" forum-vps
fi
python3 -B risk.py connect "$stage"
install -m 644 dealdo-risk@.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl start "dealdo-risk@$stage.service"
systemctl enable --now "dealdo-risk@$stage.timer"
echo "Security $stage · проверка по ID активна."
if [[ ! -s $root/$stage/.sentry-dsn ]]; then
  echo "Для $stage нужен отдельный DSN. Подключение кратко перезапустит backend."
  bash sentry.sh "$stage"
fi
systemctl enable --now dealdo-issues.timer
python3 -B sentry_issues.py connect "$stage"
bash verify.sh
echo "DealDo $stage · Security и Sentry проверены."
