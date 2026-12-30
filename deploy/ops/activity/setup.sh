#!/usr/bin/env bash
# Run from the installed ops tree. Never source the application .env or display Compose config.
set -euo pipefail
umask 077
stage=${1:-}
[[ $EUID == 0 && $stage =~ ^(dev|prod)$ ]] || exit 2
if [[ ${2:-} == forum-finish ]]; then
  [[ $stage == dev && $# == 3 && $3 =~ ^[0-9a-f]{32}$ && ! -t 0 ]] || exit 2
elif [[ ${2:-} == forum-vps ]]; then
  [[ $stage == dev && $# == 2 && -t 0 && -t 1 ]] || exit 2
elif [[ $# != 1 && ! ( $# == 2 && $2 =~ ^(disable|forum)$ ) ]]; then
  echo 'Run as root: bash /opt/reklama/ops/activity/setup.sh {dev|prod} [forum|disable]'
  exit 2
fi
mode=enable
if [[ ${2:-} == disable ]]; then mode=disable; fi
root=/opt/reklama
units=/etc/systemd/system
here="$root/ops/activity"
[[ $(realpath "$0") == "$here/setup.sh" ]]
cd "$root/$stage"
timer="dealdo-activity@$stage.timer"
service="dealdo-activity@$stage.service"
backend="reklama-$stage-backend-1"
# Serialize pairing sessions without holding the shared deployment lock during prompts.
exec 8<"$here/setup.sh"
flock -n 8 || { echo 'Another activity setup is in progress.'; exit 1; }
[[ -s current && ! -L current && -s .env && -f deploy/release.yml && ! -L deploy/release.yml ]] ||
  { echo "An accepted $stage release is required."; exit 1; }
accepted=$(<current)
read -r tree BACK_IMAGE FRONT_IMAGE <<<"$accepted"
[[ $tree =~ ^[0-9a-f]{40}$ && $BACK_IMAGE =~ ^ghcr.io/vova1001/reklama-backend@sha256:[a-f0-9]{64}$ &&
   $FRONT_IMAGE =~ ^ghcr.io/vova1001/reklama-frontend@sha256:[a-f0-9]{64}$ ]] ||
  { echo 'Unrecognized release digests.'; exit 1; }
export BACK_IMAGE FRONT_IMAGE
systemctl list-units --no-pager --no-legend >/dev/null
require_stopped() {
  if systemctl is-active --quiet "$timer" "$service" || systemctl is-enabled --quiet "$timer" 2>/dev/null ||
     grep -q 'DEALDO_ACTIVITY_ENABLED' deploy/release.yml; then
    echo "Disable activity for $stage before re-pairing."
    exit 1
  fi
}
check_release() {
  [[ $(<current) == "$accepted" && $(docker inspect -f '{{.Config.Image}}' "$backend" 2>/dev/null) == "$BACK_IMAGE" ]] ||
    { echo "Check the running $stage release and retry."; exit 1; }
  if [[ $mode == enable ]]; then
    if [[ $stage == dev && $(<"$root/ops/installed-tree") != "$tree" ]]; then
      echo 'Update ops from the accepted DEV release first.'
      exit 1
    fi
    require_stopped
    timeout 20 docker exec -i "reklama-$stage-db-1" psql -X -qAtw -U ohvat -d ohvat -v ON_ERROR_STOP=1 \
      >/dev/null 2>&1 <<'SQL' || { echo 'Deploy the activity migration first.'; exit 1; }
BEGIN READ ONLY;
SET LOCAL statement_timeout = '10s';
SELECT id, occurred_at, user_id, source, action, object_type, object_id, status, support_id
FROM public.user_activity LIMIT 0;
COMMIT;
SQL
  fi
}
if [[ $mode == enable ]]; then
  command -v age >/dev/null || { echo 'Install age first: apt-get install -y age'; exit 1; }
  check_release
  python3 -B "$here/setup.py" "$@"
fi

exec 9>"$root/release.lock"
flock -w 600 9
check_release
dc=(docker compose -p "reklama-$stage" -f docker-compose.prod.yml)
extra=()
if [[ $stage == dev ]]; then
  export BACK_PORT=18180 FRONT_PORT=14321
  extra+=(-f deploy/dev-vps.yml)
else
  export BACK_PORT=28180 FRONT_PORT=24321
fi
if [[ -f deploy/storage.yml ]]; then extra+=(-f deploy/storage.yml); fi
tmp=$(mktemp -d deploy/.activity.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
cp -p deploy/release.yml "$tmp/original"
cp -p deploy/release.yml "$tmp/next"
python3 -B "$here/manifest.py" "$mode" "$tmp/original" "$tmp/next"
"${dc[@]}" -f "$tmp/next" "${extra[@]}" config --format json 2>/dev/null | python3 -B "$here/manifest.py" "$mode"
dc+=(-f deploy/release.yml "${extra[@]}")
refresh() {
  "${dc[@]}" config -q >/dev/null 2>&1 &&
    "${dc[@]}" up -d --wait --wait-timeout 120 --no-build --no-deps --force-recreate backend >/dev/null 2>&1 &&
    curl --noproxy '*' -fs --max-time 8 "http://127.0.0.1:$BACK_PORT/healthz" >/dev/null || return 1
  if [[ $stage == dev ]]; then
    "${dc[@]}" exec -T gateway nginx -s reload >/dev/null 2>&1 &&
      curl --noproxy '*' -fs --retry 5 --retry-all-errors --retry-delay 2 --max-time 8 \
        http://127.0.0.1:18080/healthz >/dev/null || return 1
  fi
}
stop_exports() {
  systemctl disable --now "$timer" >/dev/null 2>&1 || return 1
  systemctl stop "$service" || return 1
}
rollback() {
  trap - ERR INT TERM
  if [[ $mode == enable && -e $units/dealdo-activity@.timer ]]; then
    stop_exports || echo "Check $timer and $service manually."
  fi
  mv "$tmp/original" deploy/release.yml
  echo 'Activity change failed. Restoring previous backend configuration.'
  refresh || echo 'Manual recovery required. Check the backend service.'
  exit 1
}
if [[ $mode == disable && -e $units/dealdo-activity@.timer ]]; then stop_exports; fi
trap rollback ERR INT TERM
mv "$tmp/next" deploy/release.yml
refresh
if [[ $mode == enable ]]; then
  docker logs --tail 2000 "$backend" 2>&1 | grep -F '"msg":"Activity journal enabled"' >/dev/null
  install -m 644 "$here"/dealdo-activity@.{service,timer} "$units/"
  systemctl daemon-reload
  systemctl enable --now "$timer"
fi
trap - ERR INT TERM
echo "Activity $mode OK ($stage)."
