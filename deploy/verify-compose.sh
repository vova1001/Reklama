#!/usr/bin/env bash
# Validate resolved manifests without printing secrets or touching running services.
set -euo pipefail
export DOMAIN=localhost PUBLIC_URL=http://localhost:18080 POSTGRES_PASSWORD=ci-only
export AUTH_SECRET=ci-only-not-used-for-any-real-system
export BACK_IMAGE=example/backend:test FRONT_IMAGE=example/frontend:test
for stage in dev prod; do
  files=(-f docker-compose.prod.yml -f deploy/release.yml)
  if [[ $stage == dev ]]; then
    export BACK_PORT=18180 FRONT_PORT=14321
    files+=(-f deploy/dev-vps.yml)
  else
    export BACK_PORT=28180 FRONT_PORT=24321 PUBLIC_URL=https://prod.example.org
  fi
  docker compose -p "reklama-$stage" "${files[@]}" config --format json | python3 -c '
import json,sys
conf=json.load(sys.stdin)
stage=sys.argv[1]
assert conf["name"]=="reklama-"+stage
services=conf["services"]
expected={"backend","frontend","db","redis"}
assert not services["redis"].get("ports")
assert conf["networks"]["auth"]["internal"]
assert {n for n,s in services.items() if "auth" in s["networks"]}=={"backend","redis"}
assert services["backend"]["environment"]["REDIS_URL"]=="redis://redis:6379/0"
assert services["backend"]["depends_on"]["redis"]["condition"]=="service_healthy"
if stage=="dev": expected.add("gateway")
assert set(services)==expected
for name,item in services.items():
    assert float(item["cpus"])>0 and int(item["mem_limit"])>0
    assert all(port["host_ip"]=="127.0.0.1" for port in item.get("ports",[]))
if stage=="dev":
    assert not services["backend"]["environment"]["TELEGRAM_BOT_TOKEN"]
    assert services["backend"]["environment"]["APP_ENV"]=="development"
else:
    assert services["backend"]["environment"]["APP_ENV"]=="production"
' "$stage"
done
