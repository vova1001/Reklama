#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $EUID -eq 0 && -t 0 ]] || exit 2
cd /opt/reklama/ops
exec 8>data/telegram.lock
flock -n 8 || { echo 'Другая настройка уже запущена'; exit 1; }
tmp=$(mktemp -d .notify.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
mkdir "$tmp/prev"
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
for file in telegram.{token,chat,topics}; do
  if [[ -s $file ]]; then cp "$file" "$tmp/prev/"; fi
done
apply_settings() {
  local file
  for file in telegram.token telegram.chat telegram.topics; do
    if [[ -s $1/$file ]]; then mv "$1/$file" "$file"; else rm -f "$file"; fi
  done
  bash configure.sh
  docker compose exec -T alertmanager amtool check-config /etc/alertmanager/alertmanager.yml
  docker compose restart alertmanager
}
rollback() {
  trap - ERR INT TERM HUP
  apply_settings "$tmp/prev"
  echo 'Alertmanager setup failed, restored previous settings'
  exit 1
}
set -E
trap rollback ERR INT TERM HUP
apply_settings "$tmp"
for i in {1..20}; do
  if docker compose exec -T prometheus wget -qO- http://alertmanager:9093/-/ready >/dev/null; then
    trap - ERR INT TERM HUP
    echo 'Telegram test delivered, Alertmanager ready'
    exit 0
  fi
  sleep 2
done
rollback
