#!/usr/bin/env bash
# Explicitly configure one accepted release. Never read or edit app credentials.
set -euo pipefail
umask 077
stage=${1:-dev}
mode=${2:-enable}
[[ $EUID == 0 && $stage =~ ^(dev|prod)$ && $mode =~ ^(enable|disable)$ && -t 0 ]] || exit 2
ops=/opt/reklama/ops
cd "/opt/reklama/$stage"
[[ -s current && -f deploy/release.yml && -s .env && ! -L .sentry-dsn ]]
if [[ $mode == enable ]]; then
  read -rsp "Sentry SaaS DSN for $stage: " dsn
  echo
  [[ $dsn =~ ^https://[a-f0-9]{32}@o[0-9]{1,24}\.ingest(\.[a-z]{2})?\.sentry\.io/[0-9]{1,24}$ ]] || { echo 'Invalid Sentry SaaS DSN'; exit 2; }
fi
exec 9>/opt/reklama/release.lock
flock -w 600 9
read -r tree BACK_IMAGE FRONT_IMAGE <current
[[ $tree =~ ^[0-9a-f]{40}$ ]]
if [[ $stage == dev && $(cat "$ops/installed-tree") != "$tree" ]]; then echo 'Update ops installer before changing Sentry'; exit 1; fi
export BACK_IMAGE FRONT_IMAGE
dc=(docker compose -p "reklama-$stage" -f docker-compose.prod.yml -f deploy/release.yml)
if [[ $stage == dev ]]; then
  export BACK_PORT=18180 FRONT_PORT=14321
  dc+=(-f deploy/dev-vps.yml)
else
  export BACK_PORT=28180 FRONT_PORT=24321
fi
if [[ -f deploy/storage.yml ]]; then dc+=(-f deploy/storage.yml); fi
tmp=$(mktemp -d .sentry.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
cp -p deploy/release.yml "$tmp/original"
if [[ -f .sentry-dsn ]]; then cp -p .sentry-dsn "$tmp/original-dsn"; fi
python3 -B "$ops/sentry-mount.py" "$tmp/original" "$tmp/next" "$mode"
refresh() {
  "${dc[@]}" config -q &&
    "${dc[@]}" up -d --wait --wait-timeout 120 --no-build --no-deps --force-recreate backend &&
    curl --noproxy '*' -fsS --max-time 8 "http://127.0.0.1:$BACK_PORT/healthz" >/dev/null || return 1
  if [[ $stage == dev ]]; then "${dc[@]}" exec -T gateway nginx -s reload || return 1; fi
}
rollback() {
  trap - ERR INT TERM
  cp -p "$tmp/original" deploy/release.yml
  if [[ -f $tmp/original-dsn ]]; then cp -p "$tmp/original-dsn" .sentry-dsn; else rm -f .sentry-dsn; fi
  echo 'Restoring previous backend configuration'
  refresh || echo 'Manual recovery required. Check the backend service.'
  exit 1
}
trap rollback ERR INT TERM
if [[ $mode == enable ]]; then
  printf '%s\n' "$dsn" >"$tmp/key"
  unset dsn
  install -m 400 -o 10001 "$tmp/key" .sentry-dsn
fi
mv "$tmp/next" deploy/release.yml
refresh
if [[ $mode == enable ]]; then
  docker logs --tail 2000 "reklama-$stage-backend-1" 2>&1 | grep -F '"msg":"Sentry enabled"' | grep -F "\"environment\":\"$stage\"" >/dev/null
else
  rm -f .sentry-dsn
fi
trap - ERR INT TERM
echo "Sentry $mode OK ($stage). No test incident sent."
