#!/usr/bin/env bash
set -eu
curl() {
  [[ "$*" != *"--insecure"* ]] || return 1
  if [[ ! -f "$testdir/started" ]]; then touch "$testdir/started"; return 35; fi
  while [[ $1 != -o ]]; do shift; done
  case "${!#}" in
    */healthz) echo '{"status":"ok"}' > "$2";;
    *) echo '<html>' > "$2";;
  esac
  echo 200
}
export -f curl
export testdir=$(mktemp -d)
trap 'rm -rf "$testdir"' EXIT
bash deploy/check-dev-https.sh local
bash deploy/check-dev-https.sh public
curl() { echo 503; }
export -f curl
sed 's/>= 90/>= 0/' deploy/check-dev-https.sh > "$testdir/fail"
if bash "$testdir/fail"; then exit 1; fi
