#!/usr/bin/env bash
# Run only from trusted root SSH. The gh login is isolated under tmpfs, not root's home.
set -euo pipefail
umask 077
[[ $# == 0 || ( $# == 1 && ${1:-} == --dev-auto ) ]] || {
  echo 'Usage: bash github-alerts.sh [--dev-auto]' >&2
  exit 2
}
mode=${1:-interactive}
cd /opt/reklama/ops
[[ $EUID == 0 && -t 0 && -s telegram.topics && -s telegram.chat && -s telegram.token ]]
command -v gh >/dev/null || { echo 'Install gh first'; exit 1; }
repo=vova1001/Reklama
unset GH_TOKEN GITHUB_TOKEN GH_ENTERPRISE_TOKEN GITHUB_ENTERPRISE_TOKEN GH_DEBUG DEBUG GH_FORCE_TTY GH_REPO
tmp=$(mktemp -d /run/dealdo-gh.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
export GH_CONFIG_DIR="$tmp" HOME="$tmp" GH_HOST=github.com GH_NO_UPDATE_NOTIFIER=1 GH_PAGER=cat
login=(gh auth login --hostname github.com --web --git-protocol https --insecure-storage)
if [[ $mode == --dev-auto ]]; then
  echo "Войди на https://github.com/login/device с кодом из терминала. В $repo обновятся секреты, темы Telegram и проверка Grafana. GitHub отправит тест в DEV."
  # With --web, non-TTY stdin still prints the device code and URL. It skips
  # credential-helper setup and browser launch on the headless VPS.
  "${login[@]}" </dev/null
else
  echo 'Войди на github.com/login/device, если браузер не открылся. Сохранять Git credentials на сервере не нужно.'
  "${login[@]}"
fi
[[ $(gh api "repos/$repo" --jq .permissions.admin) == true ]] || { echo "Требуются права администратора $repo"; exit 1; }
default=$(gh api "repos/$repo" --jq .default_branch)
if [[ $mode == interactive ]]; then
  read -rp "Установить или заменить в $repo секреты UPTIME_BOT_TOKEN, UPTIME_CHAT_ID, номера тем и включить внешнюю проверку Grafana? [y/N] " choice
  [[ $choice =~ ^[Yy]$ ]] || exit 0
fi
for name in dev critical deploy; do
  value=$(python3 -B -c 'import json,sys; from telegram_send import checked_topics; print(checked_topics(json.load(open("telegram.topics")))[sys.argv[1]])' "$name")
  gh variable set "TG_TOPIC_${name^^}" -R "$repo" --body "$value"
done
gh secret set UPTIME_CHAT_ID -R "$repo" < telegram.chat
gh secret set UPTIME_BOT_TOKEN -R "$repo" < telegram.token
gh variable set UPTIME_GRAFANA -R "$repo" --body true
echo "Секреты и переменные сохранены. PROD_ENABLED не изменён."
if [[ $mode == interactive ]]; then
  read -rp 'Запустить внешние проверки и тестовое сообщение от GitHub Actions в тему DEV? [y/N] ' choice
fi
if [[ $mode == --dev-auto || ${choice:-} =~ ^[Yy]$ ]]; then
  gh workflow run availability.yml -R "$repo" --ref "$default" -f test_notifications=true
  echo 'https://github.com/vova1001/Reklama/actions/workflows/availability.yml'
fi
