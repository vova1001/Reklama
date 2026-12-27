#!/usr/bin/env bash
# Restore a custom-format archive into a disposable isolated PostgreSQL instance.
set -euo pipefail
[[ -s ${1:-} ]] || { echo 'Expected a non-empty PostgreSQL archive'; exit 2; }
id=$(docker run --rm -d --network none --cpus=0.5 --memory=768m -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=ohvat postgres:16-alpine)
trap 'docker rm -fv "$id" >/dev/null' EXIT
for i in {1..60}; do
  if docker exec "$id" pg_isready -h 127.0.0.1 -U ohvat -d ohvat >/dev/null; then break; fi
  sleep 1
done
docker exec -i "$id" pg_restore --exit-on-error --no-owner --no-acl -U ohvat -d ohvat < "$1"
docker exec "$id" psql -U ohvat -d ohvat -Atqc "select count(*) from pg_tables where schemaname='public'" | grep -Ex '[1-9][0-9]*'
