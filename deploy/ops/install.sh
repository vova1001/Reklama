#!/usr/bin/env bash
# Install as root on the existing DEV VPS after CD. Never replaces the running application.
set -euo pipefail
umask 077
[[ $EUID == 0 ]]
if [[ ${1:-} == --alerts-auto ]]; then
  [[ $# == 3 && -t 0 && $2 =~ ^age1[a-z0-9]{58}$ && $3 =~ ^[0-9a-f]{32}$ ]] ||
    { echo 'Запусти DealDo-DEV.ps1 с компьютера.'; exit 2; }
elif [[ ${1:-} == --alerts-vps ]]; then
  [[ $# == 1 && -t 0 ]] || { echo 'Запусти bash deploy/ops/install.sh --alerts-vps в SSH.'; exit 2; }
fi
src=$(cd "$(dirname "$0")" && pwd)
git -C "$src" diff --quiet HEAD -- .
code=$(git -C "$src" rev-parse 'HEAD^{tree}')
cd /opt/reklama
exec 9>release.lock
flock -w 600 9
read -r deployed _ < dev/current
[[ $code == "$deployed" ]] || { echo 'Wait for CD DEV or update checkout'; exit 1; }
routes=/opt/reklama/edge/routes
dir=/opt/reklama/ops
edge=(docker compose -p dealdo-edge -f /opt/reklama/edge/edge.yml)
[[ -f $routes/Caddyfile && -f dev/deploy/storage.yml ]]
[[ $(getent ahostsv4 grafana.dealdo.site | awk '{print $1}' | sort -u) == 68.164.180.64 ]] || { echo "DNS required: grafana.dealdo.site A 68.164.180.64"; exit 1; }
if [[ ! -e $dir/.env ]]; then
  if ss -H -ltn 'sport = :13000' | grep .; then echo 'Port in use'; exit 1; fi
fi
(( $(awk '/MemAvailable/ {print $2}' /proc/meminfo) > 2500000 ))
(( $(df -B1 --output=avail "$(docker info --format '{{.DockerRootDir}}')" | tail -1) > 10737418240 ))
install -d -m 700 "$dir"
cd "$dir"
# Only tracked files, excluding any local credentials or generated data.
git -C "$src/../.." archive HEAD:deploy/ops | tar -x --no-same-owner --no-same-permissions
chmod 755 provisioning provisioning/* dashboards
chmod 644 *.yml config.alloy provisioning/*/*.yml dashboards/*.json
bash configure.sh
docker compose config -q
docker compose pull
docker compose up -d --force-recreate
bash check.sh
install -m 644 dealdo-{sample,live,report,issues,watch}.{service,timer} /etc/systemd/system/
install -m 644 activity/dealdo-activity@.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now dealdo-{sample,live,report,issues,watch}.timer
systemctl start dealdo-{sample,live}.service
test -s data/metrics/sample.prom
grep -Fxq 'dealdo_live_up{env="dev",service="http-metrics"} 1.0' data/metrics/live.prom || { echo "DEV backend metrics unavailable. Check deployed image and dealdo-live.service"; exit 1; }
grep -Eq '^dealdo_sample_seconds\{env="dev"\} [1-9]' data/metrics/sample.prom
bash portal.sh "$routes/Caddyfile" "$routes/next.Caddyfile"
if ! cmp -s "$routes/Caddyfile" "$routes/next.Caddyfile"; then
  cp "$routes/Caddyfile" Caddyfile.before
  "${edge[@]}" run --rm --no-deps edge caddy validate --config /etc/caddy/next.Caddyfile --adapter caddyfile
  mv "$routes/next.Caddyfile" "$routes/Caddyfile"
  if ! "${edge[@]}" restart edge ||
     ! curl -fsS --retry 12 --retry-all-errors --retry-delay 2 --max-time 10 https://dev.dealdo.site/healthz >/dev/null ||
     ! curl -fsS --retry 10 --retry-all-errors --retry-delay 2 --max-time 10 https://grafana.dealdo.site/login >/dev/null; then
    cp Caddyfile.before "$routes/Caddyfile"
    "${edge[@]}" restart edge
    echo 'Previous routes restored'
    exit 1
  fi
else
  rm -f "$routes/next.Caddyfile"
fi
curl -fsS --max-time 12 https://grafana.dealdo.site/api/health | grep -q '"ok"'
[[ $(curl -sS --max-time 12 -o /dev/null -w '%{http_code}' https://grafana.dealdo.site/api/user) == 401 ]]
[[ $(curl -sS --max-time 12 -o /dev/null -w '%{http_code}' https://grafana.dealdo.site/metrics) == 404 ]]
printf '%s\n' "$code" >installed-tree
flock -u 9
exec 9>&-
echo 'OK https://grafana.dealdo.site | login techlead | private password in /opt/reklama/ops/.env'

if [[ ${1:-} == --setup ]]; then bash setup.sh; fi
if [[ ${1:-} == --alerts || ${1:-} == --alerts-auto || ${1:-} == --alerts-vps ]]; then
  (cd "$src/../.." && bash deploy/ops/external/update-release.sh) || {
    echo 'Не обновлён обработчик отката. Проверь deploy/release.sh вручную. Базовые оповещения доступны.'
  }
  if [[ $1 == --alerts-auto ]]; then
    exec bash auto-dev.sh "$2" "$3"
  elif [[ $1 == --alerts-vps ]]; then
    exec bash auto-dev.sh --vps
  fi
  bash alerts-setup.sh
fi
