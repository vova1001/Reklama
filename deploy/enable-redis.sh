#!/usr/bin/env bash
# Run once as root from a clean DEV checkout after CD DEV succeeds.
set -euo pipefail
umask 077
src=$(cd "$(dirname "$0")" && pwd)
git -C "$src" diff --quiet HEAD -- release.yml
expected=$(git -C "$src" rev-parse 'HEAD^{tree}')
cd /opt/reklama/dev
[[ ! -f deploy/storage.yml ]] || { echo "Managed by DealDo edge"; exit 1; }
exec 9>/opt/reklama/release.lock
flock -w 600 9
[[ -s current && -s .env && -s deploy/release.yml ]]
read -r tree BACK_IMAGE FRONT_IMAGE < current
[[ "$expected" == "$tree" ]] || { echo 'Wait for CD DEV or update checkout. No changes.'; exit 1; }
export BACK_IMAGE FRONT_IMAGE BACK_PORT=18180 FRONT_PORT=14321
unset PUBLIC_URL
compose=(docker compose -p reklama-dev -f docker-compose.prod.yml -f deploy/release.yml -f deploy/dev-vps.yml)
apply() {
  "${compose[@]}" up -d --wait --wait-timeout 160 --no-build backend frontend gateway || return 1
  "${compose[@]}" exec -T gateway nginx -s reload || return 1
  for path in healthz ''; do
    curl -fsS --retry 8 --retry-all-errors --retry-delay 2 --max-time 10 "http://127.0.0.1:18080/$path" -o /dev/null || return 1
  done
}
backup=$(mktemp deploy/release.yml.backup.XXXXXXXX)
cp deploy/release.yml "$backup"
echo "Saved $backup"
install -m 600 "$src/release.yml" deploy/release.yml.new
mv deploy/release.yml.new deploy/release.yml
if "${compose[@]}" config -q &&
   "${compose[@]}" up -d --wait --wait-timeout 90 redis &&
   "${compose[@]}" exec -T redis redis-cli ping | grep -qx PONG &&
   apply &&
   "${compose[@]}" exec -T backend printenv REDIS_URL | grep -qx 'redis://redis:6379/0'; then
  echo 'DEV OK: Redis PONG, backend connected, gateway healthy'
else
  echo 'Redis activation failed. Restoring previous manifest.'
  cp "$backup" deploy/release.yml
  apply || echo 'Rollback health check failed. Inspect DEV logs.'
  exit 1
fi
