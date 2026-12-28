#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /opt/reklama/ops
read -rsp 'Telegram bot token: ' token
echo
read -rp 'Telegram numeric chat id: ' chat
[[ $token =~ ^[0-9]+:[A-Za-z0-9_-]+$ && $chat =~ ^-?[0-9]+$ ]]
printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$token" |
  curl -fsS --max-time 12 --config - --data-urlencode "chat_id=$chat" --data-urlencode 'text=DealDo DEV + PROD: alert test' >/dev/null
printf '%s\n' "$token" > telegram.token
printf '%s\n' "$chat" > telegram.chat
bash configure.sh
docker compose exec -T alertmanager amtool check-config /etc/alertmanager/alertmanager.yml
docker compose restart alertmanager
