#!/usr/bin/env bash
# One temporary team link, independent of production and any other tunnels.
set -euo pipefail
umask 077
src=$(cd "$(dirname "$0")" && pwd)
cd /opt/reklama/dev
exec 9>/opt/reklama/release.lock
flock -w 600 9
gate=reklama-dev-preview-auth
tunnel=reklama-dev-preview-tunnel
tag=reklama.preview=dev
dir=$PWD/preview
localurl=http://localhost:18080
mode=${1:-status}
[[ ! -f deploy/storage.yml || $mode == status ]] || { echo "Managed by DealDo edge"; exit 1; }
url() {
  docker logs "$tunnel" 2>&1 | grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1
}
remove_preview() {
  for n in "$tunnel" "$gate"; do
    if docker inspect "$n" >/dev/null 2>&1; then
      [[ $(docker inspect -f '{{index .Config.Labels "reklama.preview"}}' "$n") == dev ]] || return 1
      docker rm -f "$n" >/dev/null || return 1
    fi
  done
}
case "$mode" in
  status)
    docker inspect -f '{{.Name}} {{.State.Status}}' "$gate" "$tunnel"
    url
    exit ;;
  on|public|off) ;;
  *) echo 'Usage: preview.sh on|public|status|off'; exit 2 ;;
esac
[[ -s current && -s .env ]] || { echo 'No accepted DEV deployment'; exit 1; }
read -r tree BACK_IMAGE FRONT_IMAGE < current
export BACK_IMAGE FRONT_IMAGE BACK_PORT=18180 FRONT_PORT=14321
unset PUBLIC_URL
compose=(docker compose -p reklama-dev -f docker-compose.prod.yml -f deploy/release.yml -f deploy/dev-vps.yml)
if [[ -f deploy/storage.yml ]]; then compose+=(-f deploy/storage.yml); fi
apply_url() {
  sed -i "s|^PUBLIC_URL=.*|PUBLIC_URL=$1|" .env || return 1
  grep -Fxq "PUBLIC_URL=$1" .env || return 1
  "${compose[@]}" up -d --wait --wait-timeout 160 --no-build backend frontend gateway || return 1
  "${compose[@]}" exec -T gateway nginx -s reload || return 1
  for path in healthz ''; do
    curl -fsS --retry 8 --retry-all-errors --retry-delay 2 --max-time 12 "http://127.0.0.1:18080/$path" -o /dev/null || return 1
  done
}
if [[ $mode == off ]]; then
  remove_preview
  apply_url "$localurl"
  rm -f "$dir/password" "$dir/htpasswd"
  echo "$localurl"
  exit
fi
if [[ $mode == public ]] && docker inspect "$tunnel" >/dev/null 2>&1; then
  for n in "$gate" "$tunnel"; do
    [[ $(docker inspect -f '{{index .Config.Labels "reklama.preview"}}:{{.State.Running}}' "$n") == dev:true ]]
  done
  address=$(url)
  grep -Fxq "PUBLIC_URL=$address" .env
  # The running container bind-mounts this file. Keep its inode.
  cp "$dir/preview.conf" "$dir/preview.previous"
  trap 'cat "$dir/preview.previous" > "$dir/preview.conf"; docker exec "$gate" nginx -s reload' EXIT
  cat "$src/preview-public.conf" > "$dir/preview.conf"
  docker exec "$gate" nginx -t
  docker exec "$gate" nginx -s reload
  for path in healthz ''; do
    curl -fsS --retry 5 --retry-all-errors --retry-delay 1 --max-time 10 "$address/$path" -o /dev/null
  done
  trap - EXIT
  echo "$address"
  exit
fi
if docker inspect "$tunnel" >/dev/null 2>&1 || docker inspect "$gate" >/dev/null 2>&1; then
  echo 'Preview already exists. Use status or off before creating another URL.'
  exit 1
fi
grep -Fxq "PUBLIC_URL=$localurl" .env || { echo 'Unexpected PUBLIC_URL, review before changing'; exit 1; }
install -d -m 700 "$dir"
conf=preview.conf
expected=401
if [[ $mode == public ]]; then
  conf=preview-public.conf
  expected=200
fi
install -m 644 "$src/$conf" "$dir/preview.conf"
# Accept only the original local override or the exact updated one.
if ! cmp -s deploy/dev-vps.yml "$src/dev-vps.yml"; then
  sed 's|PUBLIC_URL: http://localhost:18080|PUBLIC_URL: ${PUBLIC_URL:-http://localhost:18080}|g' deploy/dev-vps.yml | cmp - "$src/dev-vps.yml"
  install -m 600 "$src/dev-vps.yml" deploy/dev-vps.yml
fi
"${compose[@]}" config -q
network=$(docker network ls -q --filter label=com.docker.compose.project=reklama-dev --filter label=com.docker.compose.network=default)
[[ "$network" =~ ^[0-9a-f]+$ ]]
auth=()
if [[ $mode == on ]]; then
openssl rand -hex 16 >"$dir/password"
printf 'team:%s\n' "$(openssl passwd -apr1 -stdin < "$dir/password")" >"$dir/htpasswd"
chmod 644 "$dir/htpasswd"
auth=(-v "$dir/htpasswd:/etc/nginx/preview.htpasswd:ro")
fi
changed=0
cleanup() {
  trap - EXIT
  remove_preview || true
  if [[ $changed == 1 ]]; then apply_url "$localurl" || echo 'Check DEV manually'; fi
}
trap cleanup EXIT
docker run -d --name "$gate" --label "$tag" --network "$network" --cpus=0.15 --memory=128m --log-driver local \
  -v "$dir/preview.conf:/etc/nginx/conf.d/default.conf:ro" "${auth[@]}" nginx:stable-alpine >/dev/null
docker run -d --name "$tunnel" --label "$tag" --network "container:$gate" --cpus=0.25 --memory=192m --log-driver local \
  cloudflare/cloudflared:latest tunnel --no-autoupdate --url http://127.0.0.1:8181 >/dev/null
for i in {1..45}; do
  address=$(url || true)
  [[ -n "$address" ]] && break
  sleep 1
done
[[ "$address" =~ ^https://[a-z0-9-]+\.trycloudflare\.com$ ]]
for i in {1..30}; do
  code=$(curl -s -o /dev/null --max-time 5 -w '%{http_code}' "$address/healthz" || true)
  [[ "$code" == "$expected" ]] && break
  sleep 2
done
[[ "$code" == "$expected" ]] || { echo 'Unexpected preview response'; exit 1; }
changed=1
apply_url "$address"
for path in healthz ''; do
  if [[ $mode == public ]]; then
    code=$(curl -sS --max-time 25 -o /dev/null -w '%{http_code}' "$address/$path")
  else
    code=$(printf 'user = "team:%s"\n' "$(cat "$dir/password")" | curl -sS -K - --max-time 25 -o /dev/null -w '%{http_code}' "$address/$path")
  fi
  [[ "$code" == 200 ]] || { echo "HTTP $code"; exit 1; }
done
trap - EXIT
echo "$address"
[[ $mode == public ]] || echo 'Login: team. Password: /opt/reklama/dev/preview/password'
