#!/usr/bin/env bash
set -euo pipefail
cd /opt/reklama/ops
[[ $EUID == 0 ]]
bash check.sh
CHECK_GRAFANA=true python3 -B external/check.py --env dev
[[ $(curl -sS --max-time 12 -o /dev/null -w '%{http_code}' https://grafana.dealdo.site/metrics) == 404 ]]
systemctl is-active --quiet dealdo-live.timer
systemctl is-active --quiet dealdo-sample.timer
systemctl start dealdo-live.service dealdo-sample.service
python3 - <<'PY'
from pathlib import Path
import time, re
for group in ("sample","live"):
    body = Path("data/metrics/"+group+".prom").read_text()
    for env in ["dev", "prod"]:
        if env == "prod" and not Path("/opt/reklama/prod/current").is_file():
            continue
        stamp = re.search(r'dealdo_' + group + '_seconds\{env="' + env + r'"\} ([.0-9]+)', body)
        if not stamp or not 0 <= time.time()-float(stamp[1]) < 120:
            raise SystemExit("Stale data: " + group + " " + env)
        for line in body.splitlines():
            if line.startswith(("dealdo_up{", "dealdo_live_up{")) and 'env="'+env+'"' in line and float(line.split()[-1]) != 1:
                raise SystemExit("Failed: " + line)
print("Local app, storage and resource checks passed")
PY
for attempt in {1..12}; do
  if docker compose exec -T prometheus promtool query instant http://localhost:9090 'count(up == 1)' | grep '=> 5 ' >/dev/null &&
     docker compose exec -T prometheus promtool query instant http://localhost:9090 'dealdo_live_up{env="dev",service="http-metrics"}' | grep '=> 1 ' >/dev/null; then
    echo 'Prometheus targets and DEV API metrics OK'
    break
  fi
  if [[ $attempt == 12 ]]; then echo 'Missing monitoring targets'; exit 1; fi
  sleep 4
done
if [[ -s telegram.token && -s alerts/token ]]; then echo 'Telegram: configured'; else echo 'Telegram: OFF'; fi
for env in dev prod; do
  if [[ ! -s /opt/reklama/$env/current ]]; then echo "$env: awaiting release"; continue; fi
  if [[ -s /opt/reklama/$env/.sentry-dsn ]]; then echo "$env Sentry DSN: installed"; else echo "$env Sentry: OFF"; fi
  if systemctl is-active --quiet "dealdo-backup@$env.timer"; then echo "$env backup timer: active"; else echo "$env backup: OFF"; fi
done
