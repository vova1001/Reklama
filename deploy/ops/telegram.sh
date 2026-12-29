#!/usr/bin/env bash
# Token stays out of argv and repository. Only run at the operator's terminal.
set -euo pipefail
umask 077
[[ $EUID -eq 0 && -t 0 ]] || exit 2
cd /opt/reklama/ops
read -rsp 'Telegram bot token: ' token
echo
read -rp 'Telegram numeric chat id: ' chat
[[ $token =~ ^[0-9]+:[A-Za-z0-9_-]+$ && $chat =~ ^-?[0-9]+$ ]]
read -rp "Send test to $chat and enable alerts there? [y/N] " consent
[[ $consent == y || $consent == Y ]] || exit 0
printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$token" |
  curl -q --proto '=https' -fs --max-time 12 --config - --data-urlencode "chat_id=$chat" --data-urlencode 'text=DealDo DEV + PROD: alert test' |
  python3 -c 'import json,sys; sys.exit(json.load(sys.stdin).get("ok") is not True)' || { echo 'Telegram test failed. Previous settings unchanged.'; exit 1; }
exec 9>/opt/reklama/release.lock
flock -w 600 9
tmp=$(mktemp -d .notify.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
if [[ -s telegram.token ]]; then cp telegram.token telegram.chat "$tmp/"; fi
rollback() {
  trap - ERR INT TERM
  if [[ -s $tmp/telegram.token ]]; then cp "$tmp"/telegram.{token,chat} .; else rm -f telegram.token telegram.chat alerts/token; fi
  bash configure.sh
  docker compose restart alertmanager
  echo 'Alertmanager setup failed, restored previous settings'
  exit 1
}
trap rollback ERR INT TERM
printf '%s\n' "$token" > telegram.token
unset token
printf '%s\n' "$chat" > telegram.chat
bash configure.sh
docker compose exec -T alertmanager amtool check-config /etc/alertmanager/alertmanager.yml
docker compose restart alertmanager
for i in {1..20}; do
  if docker compose exec -T prometheus wget -qO- http://alertmanager:9093/-/ready >/dev/null; then
    trap - ERR INT TERM
    echo 'Telegram test delivered, Alertmanager ready'
    exit 0
  fi
  sleep 2
done
rollback
