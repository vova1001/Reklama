#!/usr/bin/env bash
set -euo pipefail
# Forced SSH command. Only the server chooses the environment.
case "${1:-}" in
  dev) export BACK_PORT=18180 FRONT_PORT=14321 ;;
  prod) export BACK_PORT=28180 FRONT_PORT=24321 ;;
  *) exit 2 ;;
esac
if [[ $1 == dev && -z ${SSH_ORIGINAL_COMMAND:-} ]]; then read -r SSH_ORIGINAL_COMMAND; fi
[[ ${SSH_ORIGINAL_COMMAND:-} =~ ^release\ ([a-f0-9]{40})\ ([a-f0-9]{40})$ ]] || exit 2
tree=${BASH_REMATCH[1]}
sha=${BASH_REMATCH[2]}
cd "/opt/reklama/$1"
exec 9>/opt/reklama/release.lock
flock -w 600 9
compose=(docker compose -p "reklama-$1" -f docker-compose.prod.yml -f deploy/release.yml)
services=(db backend frontend)
if [[ $1 == dev ]]; then
  compose+=(-f deploy/dev-vps.yml)
  services+=(gateway)
  read -r actor
  read -r token
  export DOCKER_CONFIG
  DOCKER_CONFIG=$(mktemp -d)
  trap 'rm -rf -- "$DOCKER_CONFIG"' EXIT
  printf '%s\n' "$token" | docker login ghcr.io -u "$actor" --password-stdin
  unset token
  images=()
  for part in backend frontend; do
    repo="ghcr.io/vova1001/reklama-$part"
    docker pull "$repo:sha-$sha"
    images+=("$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$repo:sha-$sha" | grep -F "$repo@" | head -1)")
  done
  back=${images[0]}
  front=${images[1]}
else
  read -r accepted back front < ../dev/current
  [[ $tree == "$accepted" ]] || { echo 'Tree has not passed DEV'; exit 3; }
  bash deploy/preflight-backup.sh
fi
[[ $back =~ ^ghcr.io/vova1001/reklama-backend@sha256:[a-f0-9]{64}$ ]]
[[ $front =~ ^ghcr.io/vova1001/reklama-frontend@sha256:[a-f0-9]{64}$ ]]
if [[ -f deploy/storage.yml ]]; then compose+=(-f deploy/storage.yml); fi
apply_pair() {
  export BACK_IMAGE="$1" FRONT_IMAGE="$2"
  "${compose[@]}" up --no-build -d --wait --wait-timeout 150 "${services[@]}" &&
    curl --max-time 10 -fsS "http://127.0.0.1:$BACK_PORT/healthz" &&
    curl --max-time 10 -fsS "http://127.0.0.1:$FRONT_PORT/robots.txt" || return 1
  if [[ $BACK_PORT == 18180 ]]; then
    "${compose[@]}" exec -T gateway nginx -s reload &&
      curl --retry 8 --retry-all-errors --retry-delay 2 --retry-max-time 40 --max-time 10 -fsS http://127.0.0.1:18080/healthz &&
      curl --retry 8 --retry-all-errors --retry-delay 2 --retry-max-time 40 --max-time 15 -fsS http://127.0.0.1:18080/ -o /dev/null
  fi
}
if ! apply_pair "$back" "$front"; then
  if [[ -s current ]]; then
    read -r old prev_back prev_front < current
    # SSH forwards this status to CD. Even a verified image rollback fails the release.
    if apply_pair "$prev_back" "$prev_front"; then
      exit 42
    fi
    exit 43
  fi
  exit 1
fi
if [[ -s current ]]; then cp current previous; fi
echo "$tree $back $front" > current.tmp
mv current.tmp current
