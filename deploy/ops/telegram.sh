#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $EUID -eq 0 && -t 0 ]] || exit 2
cd /opt/reklama/ops
exec 8>data/telegram.lock
flock -n 8 || { echo 'Другая настройка уже запущена'; exit 1; }
# Probe /-/ready with the Go resolver used by Prometheus. BusyBox wget may fail
# on short service names even when the scrape and Docker DNS are both healthy.
check_delivery_path() {
  local attempt
  for attempt in 1 2 3 4; do
    if docker compose exec -T prometheus promtool check ready --url=http://alertmanager:9093 >"$tmp/probe" 2>&1; then
      return 0
    fi
    if [[ $attempt != 4 ]]; then sleep 2; fi
  done
  echo 'Alertmanager не прошёл проверку готовности из Prometheus. Номера созданных тем сохранены отдельно.' >&2
  cat "$tmp/probe" >&2
  return 1
}
tmp=$(mktemp -d .notify.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp/prev"
check_delivery_path
if [[ $# == 1 && ( $1 == --forum || $1 == --forum-auto ) ]]; then
  python3 -B telegram_setup.py "$tmp" "$1"
  if [[ ! -s $tmp/telegram.topics ]]; then
    [[ $1 == --forum ]] && exit 0
    exit 1
  fi
elif [[ $# == 0 ]]; then
  read -rsp 'Telegram bot token: ' token
  echo
  read -rp 'Telegram numeric chat id: ' chat
  [[ $token =~ ^[0-9]+:[A-Za-z0-9_-]+$ && $chat =~ ^-?[0-9]+$ ]]
  read -rp "Send test to $chat and enable single-chat alerts there? [y/N] " consent
  [[ $consent == y || $consent == Y ]] || exit 0
  printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$token" |
    curl -q --proto '=https' -fs --max-time 12 --config - --data-urlencode "chat_id=$chat" --data-urlencode 'text=DealDo DEV + PROD: alert test' |
    python3 -c 'import json,sys; sys.exit(json.load(sys.stdin).get("ok") is not True)' || { echo 'Telegram test failed. Previous settings unchanged.'; exit 1; }
  printf '%s' "$token" > "$tmp/telegram.token"
  unset token
  printf '%s' "$chat" > "$tmp/telegram.chat"
else
  echo 'Usage: telegram.sh [--forum|--forum-auto]' >&2
  exit 2
fi
exec 9>/opt/reklama/release.lock
flock -w 600 9
check_delivery_path
for file in telegram.{token,chat,topics}; do
  if [[ -s $file ]]; then cp "$file" "$tmp/prev/"; fi
done
write_settings() {
  local file
  for file in telegram.token telegram.chat telegram.topics; do
    if [[ -s $1/$file ]]; then
      cp "$1/$file" "$tmp/.applying" && mv "$tmp/.applying" "$file" || return 1
    else
      rm -f "$file" || return 1
    fi
  done
  bash configure.sh
}
reload_settings() {
  docker compose exec -T alertmanager amtool check-config /etc/alertmanager/alertmanager.yml || return 1
  if [[ -s telegram.token ]]; then
    docker compose exec -T alertmanager sh -ec 'test -r /etc/alertmanager/token && test -s /etc/alertmanager/token' || return 1
  fi
  # Loopback reload returns an error on rejection and keeps the existing network endpoints.
  docker compose exec -T alertmanager wget -T 10 -qO- --post-data='' http://127.0.0.1:9093/-/reload >/dev/null
}
rollback() {
  trap - ERR INT TERM HUP
  if ! write_settings "$tmp/prev"; then
    trap - EXIT
    echo "Ошибка восстановления файлов. Копия для root сохранена в $tmp/prev." >&2
  elif ! reload_settings; then
    echo 'Файлы восстановлены. Применение старой конфигурации Alertmanager не подтверждено.' >&2
  elif ! check_delivery_path; then
    echo 'Прежняя конфигурация загружена. Связь с Prometheus не восстановлена.' >&2
  else
    echo 'Alertmanager setup failed, restored previous settings' >&2
  fi
  exit 1
}
trap rollback ERR INT TERM HUP
write_settings "$tmp" || rollback
reload_settings || rollback
check_delivery_path || rollback
trap - ERR INT TERM HUP
echo 'Telegram test delivered, Alertmanager ready'
