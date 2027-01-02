#!/usr/bin/env bash
set -euo pipefail
[[ "$GITHUB_EVENT_NAME" == push && "$GITHUB_REF" == "refs/heads/$1" ]]
: "${HOST:?}" "${USERNAME:?}" "${HOST_KEYS:?}" "${DEPLOY_KEY:?}"
[[ $HOST =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ && $USERNAME =~ ^[a-z_][a-z0-9_-]*$ ]]
head=$(git ls-remote "https://github.com/$GITHUB_REPOSITORY.git" "$GITHUB_REF" | cut -f1)
[[ $head == "$GITHUB_SHA" && $(git rev-parse HEAD) == "$GITHUB_SHA" ]] || exit 3
tree=$(git rev-parse HEAD^{tree})
umask 077
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
printf '%s\n' "$HOST_KEYS" > "$dir/hosts"
printf '%s\n' "$DEPLOY_KEY" > "$dir/key"
unset DEPLOY_KEY HOST_KEYS
if [[ $1 == dev ]]; then
  printf '%s\n' "$GITHUB_ACTOR" "${READ_TOKEN:?}"
fi | ssh -o BatchMode=yes -o ConnectTimeout=20 -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile="$dir/hosts" -i "$dir/key" "$USERNAME@$HOST" "release $tree $GITHUB_SHA"
