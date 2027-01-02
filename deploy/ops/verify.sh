#!/usr/bin/env bash
set -euo pipefail
cd /opt/reklama/ops
[[ $EUID == 0 ]]
bash check.sh
CHECK_GRAFANA=true python3 -B external/check.py --env dev
[[ $(curl -sS --max-time 12 -o /dev/null -w '%{http_code}' https://grafana.dealdo.site/metrics) == 404 ]]
systemctl is-active --quiet dealdo-live.timer
systemctl is-active --quiet dealdo-sample.timer
systemctl is-active --quiet dealdo-watch.timer
systemctl start dealdo-live.service dealdo-sample.service
python3 -B verify_data.py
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
python3 -B watch.py --check
for env in dev prod; do
  if [[ ! -s /opt/reklama/$env/current ]]; then echo "$env: awaiting release"; continue; fi
  if [[ -s /opt/reklama/$env/.sentry-dsn ]]; then echo "$env Sentry DSN: installed"; else echo "$env Sentry: OFF"; fi
  if [[ -s data/risk/$env.binding ]]; then
    systemctl is-active --quiet "dealdo-risk@$env.timer" &&
      ! systemctl is-failed --quiet "dealdo-risk@$env.service" &&
      test -s "data/risk/$env.json" &&
      (( $(date +%s) - $(stat -c %Y "data/risk/$env.json") < 300 )) ||
      { echo "$env Security: check dealdo-risk@$env"; exit 1; }
    echo "$env Security: active"
  else
    echo "$env Security: ID checks OFF"
  fi
  if systemctl is-active --quiet "dealdo-activity@$env.timer"; then
    echo "$env activity export timer: active"
    python3 -B - "$env" <<'PYTHON'
import sys
sys.path.insert(0, "activity")
import export
import forum_files
stage = sys.argv[1]
try:
    config = export.load_config(export.DATA / stage)
    if "forum" in config:
        bound = config["forum"]
        current, token = forum_files.settings(stage, "reports", config["recipient"])
        forum_files.require(current == bound)
        forum_files.check_chat(current, token)
        print(f"{stage} activity destination: Reports (encrypted)")
    else:
        print(f"{stage} activity destination:", "private" if config["telegram"] else "local")
except Exception:
    sys.exit(f"{stage} activity destination check failed. Verify the configured group, bot and topic.")
PYTHON
    if systemctl is-failed --quiet "dealdo-activity@$env.service"; then echo "$env last export failed"; exit 1; fi
  else
    echo "$env activity export timer: OFF"
  fi
  if systemctl is-active --quiet "dealdo-backup@$env.timer"; then echo "$env backup timer: active"; else echo "$env backup: OFF"; fi
done
if [[ -s telegram.topics ]]; then
  python3 -B -c 'from telegram_send import checked_topics; import json; print("Telegram topics:", len(checked_topics(json.load(open("telegram.topics")))))'
  systemctl is-active --quiet dealdo-report.timer
  systemctl is-active --quiet dealdo-issues.timer
  docker compose exec -T alertmanager amtool check-config /etc/alertmanager/alertmanager.yml
  for env in dev prod; do
    if [[ -s data/sentry-issues/$env.json ]]; then echo "$env Sentry issue polling configured"; fi
  done
fi
echo 'DEV admin (role + 2FA): https://dev.dealdo.site/admin'
docker exec reklama-dev-backend-1 sh -c '
case "$MAIL_PROVIDER" in
  log) echo "DEV mail: log only, no email sent" ;;
  smtp|resend) echo "DEV mail provider configured, delivery not tested" ;;
  *) echo "DEV mail: check provider configuration" ;;
esac'
docker exec reklama-dev-backend-1 sh -c 'if [ -n "$ADMIN_EMAILS" ]; then echo "ADMIN_EMAILS: set"; else echo "ADMIN_EMAILS: unset"; fi'
docker exec reklama-dev-db-1 psql -XAtw -U ohvat -d ohvat -c "SELECT 'DEV admin accounts: ' || count(*) FROM users WHERE staff_role='admin' AND blocked_at IS NULL;"
