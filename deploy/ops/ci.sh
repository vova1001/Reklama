#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 - <<'PY'
from sample import event
import json
assert event('{"msg":"OTP 1234","email":"a@b.c"}','backend') is None
assert event('{"msg":"http","path":"/api/me/token?key=secret","ms":9,"status":401}','backend') == dict(service="backend",group="/api/me",ms=9,status=401)
assert 'secret' not in str(event('{"level":"ERROR","err":"secret"}','backend'))
assert len(json.load(open('dashboards/dealdo.json'))['panels']) == 20
PY
tmp=$(mktemp -d)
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
docker compose exec -T prometheus promtool check config /etc/prometheus/prom.yml
docker compose exec -T alertmanager amtool check-config /etc/alertmanager/alertmanager.yml
python3 sample.py
for i in {1..15}; do
  if docker compose exec -T prometheus promtool query instant http://localhost:9090 'count(up == 1)' | grep -q '=> 5 ' &&
     docker compose exec -T prometheus promtool query instant http://localhost:9090 dealdo_sample_seconds | grep -q '=>'; then
    echo "All five targets ready"
    exit 0
  fi
  sleep 5
done
docker compose logs --tail 8
exit 1
