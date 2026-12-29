#!/usr/bin/env bash
set -euo pipefail
umask 077
mkdir -p alerts data/{metrics,events}
chmod 755 alerts data/{metrics,events}
touch data/events/{dev,prod}.log
chmod 644 data/events/{dev,prod}.log
if [[ ! -s .env ]]; then
  printf 'OPS_PASSWORD=%s\nOPS_SECRET=%s\n' "$(openssl rand -hex 20)" "$(openssl rand -hex 32)" > .env
fi
# Compose receives only read-only paths. Keep generated values out of container metadata.
chmod 600 .env
mkdir -p data/keyfiles
chmod 700 data/keyfiles
admin=$(sed -n 's/^OPS_PASSWORD=//p' .env)
signing=$(sed -n 's/^OPS_SECRET=//p' .env)
[[ $admin =~ ^[0-9a-f]{40}$ && $signing =~ ^[0-9a-f]{64}$ ]] || { echo 'Unexpected credential format, original .env retained'; exit 1; }
for name in admin signing; do
  tmp=$(mktemp data/keyfiles/.key.XXXXXXXX)
  printf '%s' "${!name}" > "$tmp"
  if [[ $EUID -eq 0 ]]; then
    chown 472 "$tmp"
    chmod 400 "$tmp"
  else
    [[ ${GITHUB_ACTIONS:-} == true ]]
    chmod 444 "$tmp"
  fi
  mv "$tmp" "data/keyfiles/$name"
done
unset admin signing
if [[ -f telegram.token || -f telegram.chat ]]; then
  [[ -s telegram.token && -s telegram.chat ]] || exit 1
  chmod 600 telegram.token telegram.chat
fi
cp alertmanager.yml alerts/alertmanager.yml
if [[ -f telegram.token && -f telegram.chat ]]; then
  grep -Eq '^[0-9]+:[A-Za-z0-9_-]+$' telegram.token
  chat=$(cat telegram.chat)
  [[ $chat =~ ^-?[0-9]+$ ]]
  install -m 400 -o 65534 telegram.token alerts/token
  cat >>alerts/alertmanager.yml <<CFG
    telegram_configs:
      - bot_token_file: /etc/alertmanager/token
        chat_id: $chat
        send_resolved: true
        parse_mode: HTML
        message: 'DealDo {{ .CommonLabels.env }} {{ .Status }} — {{ .CommonLabels.alertname }} {{ .CommonLabels.service }} {{ .CommonLabels.method }} {{ .CommonLabels.route }} https://grafana.dealdo.site/d/dealdo-dev?var-env={{ or .CommonLabels.env "dev" }}'
CFG
fi
chmod 644 alerts/alertmanager.yml
