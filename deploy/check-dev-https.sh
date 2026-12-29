#!/usr/bin/env bash
# No credentials, redirects or TLS exceptions. Run on the VPS or a CI runner.
set -euo pipefail
mode=${1:-public}
args=()
case "$mode" in
  local) args=(--resolve dev.dealdo.site:443:127.0.0.1 --noproxy '*') ;;
  public) ;;
  *) exit 2 ;;
esac
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
probe() {
  local path=$1 code
  if ! code=$(curl -sS --connect-timeout 4 --max-time 10 "${args[@]}" -o "$tmp/body" -w '%{http_code}' "https://dev.dealdo.site$path"); then
    echo "$path: HTTPS connection failed" >&2
    return 1
  fi
  if [[ $code != 200 ]]; then
    echo "$path: HTTP $code" >&2
    return 1
  fi
  if [[ $path == /healthz ]]; then
    python3 -c 'import json,sys; sys.exit(json.load(sys.stdin).get("status") != "ok")' < "$tmp/body" ||
      { echo 'Invalid /healthz response' >&2; return 1; }
  else
    grep -qi '<html' "$tmp/body" || { echo "$path: expected HTML" >&2; return 1; }
  fi
}
echo "Waiting for DEV HTTPS ($mode)"
start=$SECONDS
attempt=0
while true; do
  attempt=$((attempt+1))
  if { probe /healthz && probe / && probe /login; } 2>"$tmp/error"; then
    echo "DEV HTTPS OK ($mode), /healthz / /login HTTP 200, attempts=$attempt elapsed=$((SECONDS-start))s"
    exit 0
  fi
  if (( SECONDS-start >= 90 )); then
    echo "DEV HTTPS failed ($mode) after $attempt attempts" >&2
    cat "$tmp/error" >&2
    exit 1
  fi
  if (( attempt == 1 || attempt % 5 == 0 )); then
    echo "DEV not ready ($mode), attempt $attempt: $(tail -1 "$tmp/error")"
  fi
  sleep 3
done
