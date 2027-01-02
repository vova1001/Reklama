#!/usr/bin/env bash
# Upgrade only the known DEV forced command, from the exact accepted Git tree.
set -euo pipefail
umask 077
[[ $EUID == 0 ]] || { echo 'Run as root from the checked-out repo'; exit 1; }
git diff --quiet HEAD -- deploy/release.sh deploy/ops/external/update-release.sh
repo=$(git rev-parse --show-toplevel)
tree=$(git rev-parse 'HEAD^{tree}')
cd /opt/reklama
exec 9>release.lock
flock -w 600 9
read -r deployed _ < dev/current
[[ $tree == "$deployed" ]] || { echo 'Wait for successful CD DEV and update checkout'; exit 1; }

target=dev/deploy/release.sh
[[ -f $target && ! -L $target && $(stat -c '%u:%g:%a' "$target") == 0:0:600 ]] ||
  { echo 'Unexpected owner or permissions for DEV release.sh. Review before changing'; exit 1; }
tmp=$(mktemp dev/deploy/.release.XXXXXXXX)
trap 'rm -f -- "$tmp"' EXIT
git -C "$repo" show "$tree:deploy/release.sh" > "$tmp"
bash -n "$tmp"
if cmp -s "$tmp" "$target"; then echo 'DEV release.sh already current'; exit 0; fi
# Refuse to overwrite local changes and older layouts missing the storage overlay.
previous=fec7792fd5a5fc72061771f0de98735687297feb50d763d9eb6fdb3754ddc0ae
[[ $(sha256sum "$target" | cut -d' ' -f1) == "$previous" ]] ||
  { echo 'Unrecognized DEV release.sh. Review local changes first'; exit 1; }
chown root:root "$tmp"
chmod 600 "$tmp"
mv -fT -- "$tmp" "$target"
echo 'DEV release.sh updated. No containers restarted'
