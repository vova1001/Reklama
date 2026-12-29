#!/usr/bin/env bash
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ! -e /opt/reklama/ops ]] || exit 1
export COMPOSE_PROJECT_NAME=dealdo-ops-ci
cd "$(dirname "$0")"
python3 test_env.py
python3 test_live.py
RUN_RESOURCE_DOCKER_TEST=1 python3 test_resources.py
python3 build.py
git diff --exit-code -- dashboards
tmp=$(mktemp -d)
git -C ../.. archive HEAD:deploy/ops | tar -x -C "$tmp"
cmp install.sh "$tmp/install.sh"
trap 'docker compose down -v; rm -rf "$tmp"' EXIT
bash configure.sh
bash portal.sh ../DealDo.Caddyfile "$tmp/Caddyfile"
cp ../holding.caddy "$tmp/production.caddy"
docker run --rm -v "$tmp:/etc/caddy:ro" caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile
docker compose config --format json | python3 -c '
import sys,json
s=json.load(sys.stdin)["services"]
assert all(not v.get("ports") for k,v in s.items() if k!="grafana")
assert s["grafana"]["ports"][0]["host_ip"]=="127.0.0.1"'
docker compose up -d
bash check.sh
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
cp "$tmp/alerts/test.yml" alerts/alertmanager.yml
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
    echo "All five targets ready, HTTP histogram and support ID verified"
    exit 0
  fi
  sleep 5
done
docker compose logs --tail 8
exit 1
