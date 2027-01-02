#!/usr/bin/env bash
set -euo pipefail
for i in {1..50}; do
  if curl -fs --max-time 3 http://127.0.0.1:13000/api/health | grep -q '"ok"' &&
     [[ $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:13000/api/user) == 401 ]]; then
    echo 'Grafana healthy, anonymous API denied'
    exit 0
  fi
  sleep 2
done
docker compose ps
exit 1
