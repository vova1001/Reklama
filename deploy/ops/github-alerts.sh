#!/usr/bin/env bash
# Run only from trusted root SSH. The gh login is isolated under tmpfs, not root's home.
set -euo pipefail
umask 077
cd /opt/reklama/ops
[[ $EUID == 0 && -t 0 && -s telegram.topics && -s telegram.chat && -s telegram.token ]]
command -v gh >/dev/null || { echo 'Install gh first'; exit 1; }
repo=vova1001/Reklama
unset GH_TOKEN GITHUB_TOKEN GH_ENTERPRISE_TOKEN GITHUB_ENTERPRISE_TOKEN GH_DEBUG
tmp=$(mktemp -d /run/dealdo-gh.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
export GH_CONFIG_DIR="$tmp" HOME="$tmp" GH_HOST=github.com GH_NO_UPDATE_NOTIFIER=1
echo 'Войди на github.com/login/device, если браузер не открылся. Сохранять Git credentials на сервере не нужно.'
gh auth login --hostname github.com --web --git-protocol https --insecure-storage
[[ $(gh api "repos/$repo" --jq .permissions.admin) == true ]] || { echo "Требуются права администратора $repo"; exit 1; }
default=$(gh api "repos/$repo" --jq .default_branch)
read -rp "Установить или заменить в $repo секреты UPTIME_BOT_TOKEN, UPTIME_CHAT_ID, номера тем и включить внешнюю проверку Grafana? [y/N] " choice
[[ $choice =~ ^[Yy]$ ]] || exit 0
for name in dev critical deploy; do
  value=$(python3 -B -c 'import json,sys; from telegram_send import checked_topics; print(checked_topics(json.load(open("telegram.topics")))[sys.argv[1]])' "$name")
  gh variable set "TG_TOPIC_${name^^}" -R "$repo" --body "$value"
done
gh secret set UPTIME_CHAT_ID -R "$repo" < telegram.chat
gh secret set UPTIME_BOT_TOKEN -R "$repo" < telegram.token
gh variable set UPTIME_GRAFANA -R "$repo" --body true
echo "Секреты и переменные сохранены. PROD_ENABLED не изменён."
read -rp 'Запустить внешние проверки и тестовое сообщение от GitHub Actions в тему DEV? [y/N] ' choice
if [[ $choice =~ ^[Yy]$ ]]; then
  gh workflow run availability.yml -R "$repo" --ref "$default" -f test_notifications=true
  echo 'https://github.com/vova1001/Reklama/actions/workflows/availability.yml'
fi
