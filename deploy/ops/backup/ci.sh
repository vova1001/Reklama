#!/usr/bin/env bash
# Disposable CI-only exercise with actual PostgreSQL, private SeaweedFS and a local restic repository.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
python3 -B test_backup.py
bash -n setup.sh
[[ ${GITHUB_ACTIONS:-} == true && ! -e /opt/reklama ]] || exit 1
sudo apt-get update -qq
sudo apt-get install -y --no-install-recommends restic rclone
tmp=$(mktemp -d)
prefix="dealdo-test-$RANDOM-$$"
db="$prefix-dev-db-1"
prod="$prefix-prod-db-1"
objects="$prefix-dev-objects-1"
trap 'docker rm -fv "$db" "$objects" "$prod" >/dev/null 2>&1 || true; docker network rm "$prefix" >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
docker network create --internal "$prefix" >/dev/null
docker run --rm -d --name "$db" --network none -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=ohvat postgres:16-alpine
docker run --rm -d --name "$objects" --network "$prefix" -e AWS_ACCESS_KEY_ID=testkey -e AWS_SECRET_ACCESS_KEY=testSecret1234567 -e S3_BUCKET=dealdo-dev -e WEED_ADMIN_PASSWORD=testAdmin123456 chrislusf/seaweedfs:4.28 mini -dir=/data -ip.bind=0.0.0.0
mkdir -p "$tmp/prod" "$tmp/dev/deploy" "$tmp/ops/data"
touch "$tmp/prod/.env" "$tmp/release.lock" "$tmp/dev/deploy/storage.yml"
printf '%040d\n' 0 > "$tmp/dev/current"
cp "$tmp/dev/current" "$tmp/prod/current"
printf '%s\n' STORAGE_BUCKET=dealdo-dev STORAGE_ACCESS_KEY=testkey STORAGE_SECRET_KEY=testSecret1234567 > "$tmp/dev/.env"
for i in {1..60}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U ohvat; then break; fi
  sleep 1
done
id=abcdefghijklmnopqrstuv
docker exec "$db" psql -v ON_ERROR_STOP=1 -U ohvat -c "create table media(id text,purpose text,bytes bigint); insert into media values ('$id','task_video',2)"
ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$objects")
echo "[\"media/$id/video\",\"video/mp4\",\"Y2k=\"]" | python3 ../../copy-media.py "http://$ip:8333" dealdo-dev "$tmp/dev/.env"
python3 -B - "$tmp" "$prefix" <<'PY'
import secrets
import sys
import backup
from datetime import datetime, timedelta, timezone
from pathlib import Path

backup.ROOT = Path(sys.argv[1])
backup.DATA = backup.ROOT / "ops/data"
backup.CONFIG = backup.DATA / "backup-config"
backup.RESERVE = 0  # disposable GitHub runner
prefix = sys.argv[2]
# CI only: in addition to the temporary local PROD repository, test restic's
# S3 driver against a separate prefix in the disposable private S3 fixture.
ip = backup.run("docker","inspect","-f","{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
                prefix+"-dev-objects-1")
remote = dict(backup.BASE_ENV, RESTIC_REPOSITORY=f"s3:http://{ip}:8333/dealdo-dev/ci-backups",
              AWS_ACCESS_KEY_ID="testkey", AWS_SECRET_ACCESS_KEY="testSecret1234567",
              AWS_DEFAULT_REGION="us-east-1", RESTIC_PASSWORD=secrets.token_hex(32))
backup.run("restic", "--no-cache", "init", env=remote)
backup.backup("dev", remote, prefix)
assert (backup.DATA / "backup-ok").read_text().strip()
assert not (backup.DATA / "prod-backup-ok").exists()
assert not list(backup.DATA.glob("backup-*/*"))
snapshot = (backup.DATA / "backup-ok").read_text().strip()
backup.inspect_or_restore("dev", remote, snapshot)
restored = next(backup.DATA.glob("recovered-dev-*"))
assert (restored / "media/abcdefghijklmnopqrstuv/video").read_bytes() == b"ci"
assert not (restored / ".env").exists()

# Exercise the exact local setup, rotation and recovery path with real restic.
backup.CONFIG.mkdir(mode=0o700)
config = backup.CONFIG / "dev.json"
local = backup.open_repository("dev", config, "local")
assert backup.open_repository("dev", config, "local") == local
seed = backup.ROOT / "seed"
seed.mkdir()
(seed / "placeholder").write_text("CI")
for days in range(1, 8):
    day = datetime.now(timezone.utc) - timedelta(days=days)
    backup.run("restic", "--no-cache", "backup", "--tag", backup.snapshot_tag("dev", local),
               "--time", day.strftime("%Y-%m-%d 03:00:00"), ".", env=local, cwd=seed)
backup.backup("dev", local, prefix)
snapshot = (backup.DATA / "backup-ok").read_text().strip()
assert len(backup.local_snapshots("dev", local)) == 7
backup.inspect_or_restore("dev", local, snapshot)
restored, = backup.DATA.glob(f"recovered-dev-{snapshot}*")
assert (restored / "media/abcdefghijklmnopqrstuv/video").read_bytes() == b"ci"
assert {f.name for f in restored.iterdir()} == {"release.txt", "media", "database.dump"}

# Exercise PG-only storage and confirm a broken backup cannot advance the marker.
db = prefix + "-dev-db-1"
prod = prefix + "-prod-db-1"
backup.run("docker", "rename", db, prod)
backup.sql(prod, "create table media_blobs(key text,data bytea)")
prod_remote = backup.open_repository("prod", backup.CONFIG / "prod.json", "local")
assert prod_remote["RESTIC_PASSWORD"] != local["RESTIC_PASSWORD"]
assert prod_remote["RESTIC_REPOSITORY"] != local["RESTIC_REPOSITORY"]
try:
    backup.backup("prod", prod_remote, prefix)
except RuntimeError as err:
    assert "Media missing" in str(err)
else:
    raise AssertionError("Missing video accepted")
assert not (backup.DATA / "prod-backup-ok").exists()
backup.sql(prod, "insert into media_blobs values ('media/abcdefghijklmnopqrstuv/video', 'ci')")
backup.backup("prod", prod_remote, prefix)
assert (backup.DATA / "prod-backup-ok").read_text().strip()
assert (backup.DATA / "backup-ok").read_text().strip() == snapshot
PY
