#!/usr/bin/env bash
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ! -e /opt/reklama/ops ]] || exit 1
export COMPOSE_PROJECT_NAME=dealdo-ops-ci
cd "$(dirname "$0")"
for file in *.sh backup/*.sh activity/*.sh; do bash -n "$file"; done
python3 -m unittest discover -s external
python3 test_env.py
python3 test_live.py
python3 -B -m unittest test_telegram test_telegram_apply test_report test_sentry_issues test_forum_files test_github_alerts test_auto_dev test_risk test_watch test_drill
pwsh -NoLogo -NoProfile -File ./test-launcher.ps1
RUN_RESOURCE_DOCKER_TEST=1 python3 test_resources.py
python3 build.py
git diff --exit-code -- dashboards
tmp=$(mktemp -d)
git -C ../.. archive HEAD:deploy/ops | tar -x -C "$tmp"
cmp install.sh "$tmp/install.sh"
trap 'docker compose down -v; rm -rf "$tmp"' EXIT
bash configure.sh
bash portal.sh ../DealDo.Caddyfile "$tmp/Caddyfile"
bash portal.sh "$tmp/Caddyfile" "$tmp/reapplied"
cmp "$tmp/Caddyfile" "$tmp/reapplied"
python3 sentry-mount.py ../release.yml "$tmp/with-sentry.yml" enable
python3 sentry-mount.py "$tmp/with-sentry.yml" "$tmp/repeat.yml" enable
cmp "$tmp/repeat.yml" "$tmp/with-sentry.yml"
python3 sentry-mount.py "$tmp/with-sentry.yml" "$tmp/no-sentry.yml" disable
cmp "$tmp/no-sentry.yml" ../release.yml
(
  unset COMPOSE_PROJECT_NAME
  export BACK_IMAGE=example/backend:test FRONT_IMAGE=example/frontend:test BACK_PORT=18180 FRONT_PORT=14321
  export DOMAIN=localhost PUBLIC_URL=https://dev.dealdo.site POSTGRES_PASSWORD=ci AUTH_SECRET=ci
  python3 -B activity/manifest.py enable "$tmp/with-sentry.yml" "$tmp/with-activity.yml"
  docker compose -p dealdo-test -f ../../docker-compose.prod.yml -f "$tmp/with-activity.yml" -f ../dev-vps.yml config --format json |
    python3 -B activity/manifest.py enable
  docker compose -p dealdo-test -f ../../docker-compose.prod.yml -f "$tmp/with-sentry.yml" -f ../dev-vps.yml config --format json |
  python3 -c '
import json,sys
services=json.load(sys.stdin)["services"]
mounts=[(n,v) for n,s in services.items() for v in s.get("volumes",[]) if v["target"]=="/run/secrets/dealdo-sentry-dsn"]
assert len(mounts)==1 and mounts[0][0]=="backend" and mounts[0][1]["read_only"]
assert mounts[0][1]["bind"]["create_host_path"] is False'
)
cp ../holding.caddy "$tmp/production.caddy"
docker run --rm -v "$tmp:/etc/caddy:ro" caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile
docker compose config --format json | python3 -c '
import sys,json
s=json.load(sys.stdin)["services"]
assert all(not v.get("ports") for k,v in s.items() if k!="grafana")
assert not any(k in s["grafana"]["environment"] for k in ("GF_SECURITY_ADMIN_PASSWORD","GF_SECURITY_SECRET_KEY"))
assert s["grafana"]["ports"][0]["host_ip"]=="127.0.0.1"'
docker compose up -d
bash check.sh
# Real binaries, disposable storage, fake Telegram on loopback. No public receivers.
mkdir -p "$tmp/bin"
docker compose cp prometheus:/bin/prometheus "$tmp/bin/prometheus"
docker compose cp alertmanager:/bin/alertmanager "$tmp/bin/alertmanager"
chmod +x "$tmp/bin/"{prometheus,alertmanager}
PATH="$tmp/bin:$PATH" python3 -B -m unittest -v test_pipeline
password=$(sed -n "s/^OPS_PASSWORD=//p" .env)
printf 'user = "techlead:%s"\n' "$password" | curl -fsS --config - http://127.0.0.1:13000/api/dashboards/uid/dealdo-dev | grep "DealDo" >/dev/null
printf 'user = "techlead:%s"\n' "$password" | curl -fsS --config - http://127.0.0.1:13000/api/dashboards/uid/dealdo-http | grep "dealdo_http_requests_total" >/dev/null
python3 check_queries.py | docker compose exec -T prometheus sh -c 'cat >/tmp/dash.yml && promtool check rules /tmp/dash.yml'
docker compose exec -T prometheus promtool check config /etc/prometheus/prom.yml
docker compose exec -T alertmanager amtool check-config /etc/alertmanager/alertmanager.yml
mkdir -p "$tmp/alerts"
cp alertmanager.yml "$tmp/alerts/test.yml"
# Check the optional Telegram receiver without sending any messages.
printf "123456:example\n" > telegram.token
printf "123456\n" > telegram.chat
sed "s/install -m 400 -o 65534/install -m 644/" configure.sh | bash
docker compose exec -T alertmanager amtool check-config /etc/alertmanager/alertmanager.yml
printf '%s' -10012345 > telegram.chat
python3 -B -c "from test_telegram import IDS; import json; print(json.dumps(IDS))" > telegram.topics
sed "s/install -m 400 -o 65534/install -m 644/" configure.sh | bash
docker compose exec -T alertmanager amtool check-config /etc/alertmanager/alertmanager.yml
for item in "dev env=dev severity=critical" "critical env=prod severity=critical" "warning env=prod severity=warning" "security env=dev channel=security" "sentry env=prod channel=sentry" "backup env=dev channel=backup"; do
  read -ra labels <<< "$item"
  docker compose exec -T alertmanager amtool config routes test --config.file=/etc/alertmanager/alertmanager.yml --verify.receivers="${labels[0]}" "${labels[@]:1}"
done
# Exercise the exact image and both network paths. Route every fake Telegram
# receiver to an unused loopback port and restore the empty route before the alert.
sed -i '/^      - bot_token_file:/a\        api_url: http://127.0.0.1:1' alerts/alertmanager.yml
test "$(grep -c 'api_url: http://127.0.0.1:1$' alerts/alertmanager.yml)" = 6
reload_fixture() {
  docker compose exec -T alertmanager wget -T 10 -qO- --post-data='' http://127.0.0.1:9093/-/reload >/dev/null
  docker compose exec -T prometheus promtool check ready --url=http://alertmanager:9093
  docker compose exec -T alertmanager amtool --alertmanager.url=http://127.0.0.1:9093 config show | grep -F "name: $1" >/dev/null
}
docker compose exec -T alertmanager sh -ec 'test -r /etc/alertmanager/token && test -s /etc/alertmanager/token'
reload_fixture dev
cp "$tmp/alerts/test.yml" alerts/alertmanager.yml
reload_fixture team
# Reproduce the VPS resolver settings in a disposable client on the same
# internal network. Never modify the runner's or running services' resolv.conf.
printf '%s\n' 'nameserver 127.0.0.11' 'search .' 'options edns0 trust-ad ndots:0' > "$tmp/test-resolv.conf"
docker compose run --rm --no-deps -T --entrypoint sh \
  -v "$tmp/test-resolv.conf:/etc/resolv.conf:ro" prometheus -ec '
  grep -Fxq "search ." /etc/resolv.conf
  if wget -T 4 -qO- http://alertmanager:9093/-/ready >/dev/null; then
    echo "BusyBox resolved the short service name"
  else
    echo "BusyBox could not reach Alertmanager. Checking with promtool."
  fi
  promtool check ready --url=http://alertmanager:9093
  if promtool check ready --url=http://alertmanager:9093/absent; then exit 1; fi'
bash test-alert.sh 2>&1 | tee "$tmp/test-alert.log"
if grep -Fq 'classic matchers parser' "$tmp/test-alert.log"; then
  echo 'The test alert must parse without the legacy amtool fallback.' >&2
  exit 1
fi
docker compose exec -T prometheus sh -c 'cat > /tmp/test-rules.yml && promtool test rules /tmp/test-rules.yml' < test-rules.yml
python3 sample.py
python3 live.py
# CI-only fixture verifies actual textfile -> Prometheus ingestion independently of Go tests.
python3 - <<'PY'
from pathlib import Path
from test_live import ROW
from live import HEADERS, render_http
path = Path("data/metrics/live.prom")
assert 'dealdo_live_seconds{env="dev"}' in path.read_text()
path.write_text("\n".join([*HEADERS, *render_http([ROW], "dev")]) + "\n")
PY
support_query=$(python3 - <<'PY'
import json
from urllib.parse import quote
from test_live import ROW
from live import event
ref = "a"*32
data = dict(msg="http", route=ROW["route"], method="GET", status=503, ms=50, support_id=ref)
with open("data/events/dev.log", "a") as out:
    print(json.dumps(event(json.dumps(data), "backend")), file=out)
panels = json.load(open("dashboards/api.json"))["panels"]
expr = next(p["targets"][0]["expr"] for p in panels if p["type"]=="logs")
print(quote(expr.replace("$support",ref).replace("$env","dev").replace("$route",".*").replace("$method",".*"),safe=""))
PY
)
grep -Fxq 'dealdo_enabled{env="prod"} 0' data/metrics/sample.prom
grep -Eq '^dealdo_sample_seconds\{env="dev"\} [1-9]' data/metrics/sample.prom
for i in {1..15}; do
  if docker compose exec -T prometheus promtool query instant http://localhost:9090 'count(up == 1)' | grep -q '=> 5 ' &&
     docker compose exec -T prometheus promtool query instant http://localhost:9090 dealdo_sample_seconds | grep -q '=>' &&
     docker compose exec -T prometheus promtool query instant http://localhost:9090 'dealdo_http_requests_total{env="dev",status="503"}' | grep -q '=> 1 ' &&
     docker compose exec -T prometheus promtool query instant http://localhost:9090 'dealdo_http_duration_seconds_count{env="dev"}' | grep -q '=> 10 '; then
    docker compose exec -T prometheus wget -qO- "http://loki:3100/loki/api/v1/query_range?query=%7Bjob%3D%22dealdo%22%7D" | grep -q collector || { sleep 4; continue; }
    docker compose exec -T prometheus wget -qO- "http://loki:3100/loki/api/v1/query_range?query=$support_query" | grep support_id >/dev/null || { sleep 4; continue; }
    python3 -B watch.py --check
    docker compose exec -T prometheus promtool query instant http://localhost:9090 node_vmstat_oom_kill | grep '=>' >/dev/null
    echo "All five targets ready, HTTP histogram and support ID verified"
    exit 0
  fi
  sleep 5
done
docker compose logs --tail 8
exit 1
