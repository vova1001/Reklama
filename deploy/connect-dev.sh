#!/usr/bin/env bash
# First installation on the existing Servury DEV instance. No global Docker changes.
set -euo pipefail
umask 077
[[ $EUID == 0 ]]
src=$(cd "$(dirname "$0")" && pwd)
git -C "$src" diff --quiet HEAD -- .
expected=$(git -C "$src" rev-parse 'HEAD^{tree}')
cd /opt/reklama/dev
exec 9>/opt/reklama/release.lock
flock -w 600 9
read -r tree BACK_IMAGE FRONT_IMAGE < current
[[ "$expected" == "$tree" ]] || { echo 'Wait for successful CD DEV and update checkout'; exit 1; }
export BACK_IMAGE FRONT_IMAGE BACK_PORT=18180 FRONT_PORT=14321
unset PUBLIC_URL DOMAIN STORAGE_BUCKET STORAGE_ACCESS_KEY STORAGE_SECRET_KEY WEED_ADMIN_PASSWORD
base=(docker compose -p reklama-dev -f docker-compose.prod.yml -f deploy/release.yml -f deploy/dev-vps.yml)
dc=("${base[@]}" -f deploy/storage.yml)
dir=/opt/reklama/edge
edge=(docker compose -p dealdo-edge -f "$dir/edge.yml")
check() {
  curl -fsS --resolve dev.dealdo.site:443:127.0.0.1 --max-time 12 --retry 20 --retry-all-errors --retry-delay 2 "https://dev.dealdo.site/$1" -o /dev/null
}
if [[ -f deploy/storage.yml ]]; then
  "${dc[@]}" ps
  check healthz
  check ''
  echo 'DEV already installed'
  exit
fi
for h in dev api.dev cdn.dev @ www admin admin.dev api s3 s3.dev cdn; do
  host=$h.dealdo.site
  [[ $h != @ ]] || host=dealdo.site
  [[ $(getent ahostsv4 "$host" | awk '{print $1}' | sort -u) == 68.164.180.64 ]] ||
    { echo "DNS not ready for $host"; exit 1; }
done
if ss -H -lntu '( sport = :80 or sport = :443 )' | grep .; then echo 'Ports in use, stopped'; exit 1; fi
[[ ! -e "$dir" && -s .env && -s deploy/release.sh && -s deploy/release.yml ]]
[[ $(grep -c '^PUBLIC_URL=' .env) == 1 ]]
if grep -qE '^(DATABASE_URL=|STORAGE_|WEED_|MEDIA_STORE=s3)' .env; then echo 'Existing object store settings, stopped'; exit 1; fi
sql() { "${base[@]}" exec -T db psql -X -qAt -v ON_ERROR_STOP=1 -U ohvat -d ohvat -c "$1"; }
bytes=$(sql 'select coalesce(sum(octet_length(data)),0) from media_blobs')
free=$(df -B1 --output=avail /opt/reklama | tail -1)
docker_free=$(df -B1 --output=avail "$(docker info --format '{{.DockerRootDir}}')" | tail -1)
(( docker_free > 3*bytes + 10737418240 )) || { echo "Insufficient Docker space"; exit 1; }
(( free > 3*bytes + 10737418240 )) || { echo 'Insufficient space'; exit 1; }
docker pull caddy:2-alpine
docker pull chrislusf/seaweedfs:4.28
docker pull redis:7-alpine
backup=$(mktemp -d /opt/reklama/before-edge.XXXXXXXX)
cp .env deploy/release.{sh,yml} "$backup/"
echo "Backup: $backup"
install -d -m 700 "$dir/routes"
install -m 600 "$src/edge.yml" "$dir/"
install -m 600 "$src/DealDo.Caddyfile" "$dir/routes/Caddyfile"
install -m 600 "$src/holding.caddy" "$dir/routes/production.caddy"
apply() {
  "$@" up --no-build -d --wait --wait-timeout 180 backend frontend gateway &&
    "$@" exec -T gateway nginx -s reload
}
paused=0
rollback() {
  trap - ERR INT TERM
  set +e
  echo "Restoring DEV from $backup"
  "${edge[@]}" down
  mv "$dir" "$backup/edge"
  "${dc[@]}" stop objects
  mv deploy/storage.yml "$backup/storage.yml"
  cp .env "$backup/attempt.env"
  cp "$backup/.env" .
  cp "$backup"/release.{sh,yml} deploy/
  if (( paused )); then apply "${base[@]}" || echo 'Check DEV logs'; fi
  exit 1
}
trap rollback ERR INT TERM
"${edge[@]}" run --rm --no-deps edge caddy validate --config /etc/caddy/Caddyfile
install -m 600 "$src"/{release.yml,release.sh,storage.yml} deploy/
sed -i 's|^PUBLIC_URL=.*|PUBLIC_URL=https://dev.dealdo.site|' .env
cat >>.env <<ENV

STORAGE_BUCKET=dealdo-dev
STORAGE_ACCESS_KEY=$(openssl rand -hex 12)
STORAGE_SECRET_KEY=$(openssl rand -hex 32)
WEED_ADMIN_PASSWORD=$(openssl rand -hex 32)
ENV
"${dc[@]}" config -q
"${dc[@]}" up -d --wait --wait-timeout 150 objects redis
ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$("${dc[@]}" ps -q objects)")
copy() { python3 "$src/copy-media.py" "http://$ip:8333" dealdo-dev .env; }
copy </dev/null
paused=1
"${dc[@]}" stop backend
"${dc[@]}" exec -T db pg_dump -U ohvat -d ohvat -Fc > "$backup/db.dump"
"${dc[@]}" exec -T db pg_restore -l < "$backup/db.dump" >/dev/null
sql "select json_build_array(key,content_type,encode(data,'base64')) from media_blobs" | copy
apply "${dc[@]}"
"${dc[@]}" exec -T redis redis-cli ping | grep -qx PONG
"${dc[@]}" exec -T backend printenv MEDIA_STORE | grep -qx s3
"${edge[@]}" up -d
check healthz
check ''
trap - ERR INT TERM
curl -fsS --max-time 15 https://dev.dealdo.site/healthz >/dev/null || { echo "Local HTTPS passed, public URL check failed. Preview unchanged."; exit 1; }
for name in reklama-dev-preview-tunnel reklama-dev-preview-auth; do
  if [[ $(docker inspect -f '{{index .Config.Labels "reklama.preview"}}' "$name" 2>/dev/null || true) == dev ]]; then
    docker update --restart=no "$name" >/dev/null
    docker stop "$name"
  fi
done
echo 'DEV OK https://dev.dealdo.site | Redis PONG | private S3 | production on hold'
