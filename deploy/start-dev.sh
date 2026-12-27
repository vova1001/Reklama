#!/usr/bin/env bash
# Run from a clean checkout after the operator has checked the host load.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
[[ $EUID == 0 ]] || { echo 'Run with sudo'; exit 1; }
for command in docker curl openssl git ss flock; do command -v "$command" >/dev/null; done
docker compose version
docker buildx version
root=/opt/reklama
dir=$root/dev
mkdir -p "$root"
exec 9>"$root/release.lock"
flock -n 9 || exit 1
[[ ! -e $dir && ! -L $dir ]] || { echo 'Existing DEV directory, refusing to overwrite'; exit 1; }
for kind in container volume network; do
  existing=$(docker "$kind" ls -q --filter label=com.docker.compose.project=reklama-dev)
  [[ -z "$existing" ]] || { echo "Existing DEV $kind"; exit 1; }
done
ports=$(ss -H -ltn; docker ps --format '{{.Ports}}')
if grep -Eq ':(18080|18180|14321)([[:space:]]|->|$)' <<< "$ports"; then echo 'DEV port occupied'; exit 1; fi
free_kb=$(df -Pk "$(docker info --format '{{.DockerRootDir}}')" | awk 'END {print $4}')
avail=$(awk '/MemAvailable/ {print $2}' /proc/meminfo)
if (( free_kb < 15728640 || avail < 5242880 )); then echo 'Need 15 GiB disk and 5 GiB available memory for initial build'; exit 1; fi
bash deploy/verify-compose.sh
sha=$(git -c safe.directory="$PWD" rev-parse HEAD)
export BACK_IMAGE="reklama-local/backend:$sha" FRONT_IMAGE="reklama-local/frontend:$sha"
export FRONT_PORT=14321 BACK_PORT=18180
builder="reklama-dev-$$"
docker buildx create --name "$builder" --driver docker-container --driver-opt cpu-period=100000,cpu-quota=150000,memory=4g
trap 'docker buildx rm "$builder" >/dev/null || true' EXIT
docker buildx build --builder "$builder" --load -t "$BACK_IMAGE" backend
docker buildx build --builder "$builder" --load -t "$FRONT_IMAGE" frontend
mkdir -m 700 "$dir"
cp -r deploy docker-compose.prod.yml "$dir/"
cd "$dir"
cat > .env <<ENV
DOMAIN=localhost
APP_ENV=development
PUBLIC_URL=http://localhost:18080
POSTGRES_PASSWORD=$(openssl rand -hex 32)
AUTH_SECRET=$(openssl rand -hex 48)
TOKEN_ENC_KEY=$(openssl rand -base64 32)
BACK_IMAGE=$BACK_IMAGE
FRONT_IMAGE=$FRONT_IMAGE
BACK_PORT=18180
FRONT_PORT=14321
ENV
cat > compose-dev <<'SH'
#!/usr/bin/env bash
set -eu
cd /opt/reklama/dev
exec docker compose -p reklama-dev -f docker-compose.prod.yml -f deploy/release.yml -f deploy/dev-vps.yml "$@"
SH
chmod 700 compose-dev
./compose-dev up -d --wait --wait-timeout 180 --no-build db backend frontend gateway
curl -fsS --retry 5 --retry-connrefused http://127.0.0.1:18080/healthz
curl -fsS http://127.0.0.1:18080/ -o /dev/null
./compose-dev ps
echo 'DEV ready via SSH tunnel to port 18080. No production or SSH changes.'
