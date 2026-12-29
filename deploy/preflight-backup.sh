#!/usr/bin/env bash
# Only for the built-in production PostgreSQL instance and media in PostgreSQL.
set -euo pipefail
umask 077
cd /opt/reklama/prod
dest=/mnt/reklama-backups
[[ ! -f deploy/storage.yml ]] || { echo "Object storage requires separate verified backups"; exit 1; }
mountpoint -q "$dest" || { echo "Backup mount unavailable"; exit 1; }
[[ -f .env ]] || exit 1
if grep -Eq '^[[:space:]]*(export[[:space:]]+)?(DATABASE_URL|MEDIA_STORE)[[:space:]]*=' .env; then
  echo 'Custom database/storage needs its own backup policy'; exit 1
fi
[[ -z ${DATABASE_URL:-} && -z ${MEDIA_STORE:-} ]] || exit 1
db=(docker compose -p reklama-prod -f docker-compose.prod.yml exec -T db)
tmp=$(mktemp "$dest/reklama.partial.XXXXXX")
trap 'rm -f -- "$tmp"' EXIT
"${db[@]}" pg_dump -U ohvat -d ohvat -Fc > "$tmp"
test -s "$tmp"
"${db[@]}" pg_restore --file=/dev/null < "$tmp"
mv "$tmp" "$dest/reklama-$(date -u +%Y%m%dT%H%M%SZ)-$$.dump"
