#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
export STORAGE_ACCESS_KEY=ciuser STORAGE_SECRET_KEY=ciSecret123456789 STORAGE_BUCKET=dealdo-test WEED_ADMIN_PASSWORD=ciAdmin123456789
export BACK_IMAGE=example/backend:test FRONT_IMAGE=example/frontend:test BACK_PORT=18180 FRONT_PORT=14321
export DOMAIN=localhost PUBLIC_URL=https://dev.dealdo.site POSTGRES_PASSWORD=ci AUTH_SECRET=ci
dc=(docker compose -p dealdo-ci -f docker-compose.prod.yml -f deploy/release.yml -f deploy/dev-vps.yml -f deploy/storage.yml)
trap '"${dc[@]}" down -v; rm -rf "$tmp"' EXIT
cp deploy/DealDo.Caddyfile "$tmp/Caddyfile"
for mode in holding live; do
  cp deploy/"$mode".caddy "$tmp/production.caddy"
  docker run --rm -v "$tmp:/etc/caddy:ro" caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile
done
"${dc[@]}" config --format json | python3 -c '
import sys,json
c=json.load(sys.stdin)
assert c["networks"]["objects"]["internal"]
assert not c["services"]["objects"].get("ports")
assert c["services"]["backend"]["environment"]["MEDIA_STORE"]=="s3"
assert set(c["services"]["backend"]["networks"])=={"objects","auth","default"}'
"${dc[@]}" up -d --wait --wait-timeout 140 objects
ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$("${dc[@]}" ps -q objects)")
printf 'STORAGE_ACCESS_KEY=%s\nSTORAGE_SECRET_KEY=%s\n' "$STORAGE_ACCESS_KEY" "$STORAGE_SECRET_KEY" > "$tmp/env"
for pass in 1 2; do
  echo '["media/ci.webp","image/webp","Y2k="]' | python3 deploy/copy-media.py "http://$ip:8333" "$STORAGE_BUCKET" "$tmp/env"
done
(cd backend && DEALDO_TEST_S3="http://$ip:8333" go test -count=1 -run '^TestPrivateBucket$' ./internal/gateway/storage)
