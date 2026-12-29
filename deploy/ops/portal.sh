#!/usr/bin/env bash
set -euo pipefail
grep -Fq 's3.dev.dealdo.site, admin.dev.dealdo.site, s3.dealdo.site, admin.dealdo.site {' "$1"
sed 's/s3.dev.dealdo.site, admin.dev.dealdo.site, s3.dealdo.site/s3.dev.dealdo.site, s3.dealdo.site/' "$1" > "$2"
cat portal.caddy >> "$2"
