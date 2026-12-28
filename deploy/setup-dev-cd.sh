#!/usr/bin/env bash
# Run once as root from a reviewed dev checkout. The GitHub CLI session is temporary.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
[[ $EUID == 0 ]]
host=${1:?public IPv4 required}
[[ $host =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]
repo=vova1001/Reklama
root=/opt/reklama
dir=$root/dev
user=reklama-dev
for cmd in gh docker ssh-keygen sudo visudo openssl curl git; do command -v "$cmd" >/dev/null; done
[[ -s /etc/ssh/ssh_host_ed25519_key.pub ]]
bash deploy/verify-compose.sh
if [[ -e $dir && ! -f $dir/.cd-installed ]]; then echo 'Existing DEV directory: stop for review'; exit 1; fi
if [[ ! -f $dir/.cd-installed ]]; then
  if id "$user" >/dev/null 2>&1 || [[ -e /etc/sudoers.d/reklama-dev ]]; then echo 'Account already exists'; exit 1; fi
  ports=$(ss -H -ltn; docker ps --format '{{.Ports}}')
  if grep -Eq ':(18080|18180|14321)([[:space:]]|->|$)' <<< "$ports"; then echo 'DEV port occupied'; exit 1; fi
  for kind in container volume network; do
    existing=$(docker "$kind" ls -q --filter label=com.docker.compose.project=reklama-dev)
    [[ -z "$existing" ]] || { echo "Existing DEV $kind"; exit 1; }
  done
fi
tmp=$(mktemp -d /run/reklama.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
export GH_CONFIG_DIR="$tmp/gh" GH_HOST=github.com
unset GH_TOKEN GITHUB_TOKEN
gh auth login --hostname github.com --web --git-protocol https --insecure-storage
[[ $(gh api "repos/$repo" --jq .permissions.admin) == true ]]
[[ $(gh api "repos/$repo/branches/dev" --jq .commit.sha) == "$(git rev-parse HEAD)" ]]
git diff --quiet HEAD -- deploy docker-compose.prod.yml
bash deploy/protect-branches.sh
prodapi="repos/$repo/environments/production"
if ! gh api "$prodapi" --silent 2>/dev/null; then
  owner=$(gh api users/vova1001 --jq .id)
  printf '{"reviewers":[{"type":"User","id":%s}],"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}' "$owner" | gh api -X PUT "$prodapi" --input - --silent
fi
[[ $(gh api "$prodapi" --jq .deployment_branch_policy.custom_branch_policies) == true ]]
[[ $(gh api "$prodapi" --jq '.protection_rules[] | select(.type=="required_reviewers") | .type') == required_reviewers ]]
if [[ $(gh api "$prodapi/deployment-branch-policies" --jq .total_count) == 0 ]]; then
  gh api -X POST "$prodapi/deployment-branch-policies" -f name=main -f type=branch --silent
fi
[[ $(gh api "$prodapi/deployment-branch-policies" --jq '.branch_policies[] | [.type,.name] | join(":")') == branch:main ]]
envapi="repos/$repo/environments/development"
if ! gh api "$envapi" --silent 2>/dev/null; then
  echo '{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}' | gh api -X PUT "$envapi" --input - --silent
fi
[[ $(gh api "$envapi" --jq .deployment_branch_policy.custom_branch_policies) == true ]]
policies=$(gh api "$envapi/deployment-branch-policies" --jq '.branch_policies[] | .name')
if [[ -z "$policies" ]]; then
  gh api -X POST "$envapi/deployment-branch-policies" -f name=dev -f type=branch --silent
fi
[[ $(gh api "$envapi/deployment-branch-policies" --jq '.branch_policies[] | [.type,.name] | join(":")') == branch:dev ]]
if [[ ! -f $dir/.cd-installed ]]; then
  install -d -m 700 "$root" "$dir" "$dir/deploy"
  install -m 600 docker-compose.prod.yml "$dir/"
  install -m 600 deploy/{release.sh,release.yml,nginx.conf,dev-vps.yml} "$dir/deploy/"
  cat > "$dir/.env" <<ENV
DOMAIN=localhost
APP_ENV=development
PUBLIC_URL=http://localhost:18080
POSTGRES_PASSWORD=$(openssl rand -hex 32)
AUTH_SECRET=$(openssl rand -hex 48)
TOKEN_ENC_KEY=$(openssl rand -base64 32)
ENV
  useradd --system --no-create-home --home-dir /var/lib/reklama-dev --shell /bin/bash "$user"
  install -d -o root -g root -m 755 /var/lib/reklama-dev /var/lib/reklama-dev/.ssh
  printf '%s\n' 'reklama-dev ALL=(root) NOPASSWD: /bin/bash /opt/reklama/dev/deploy/release.sh dev' > "$tmp/sudo"
  visudo -cf "$tmp/sudo"
  install -m 440 "$tmp/sudo" /etc/sudoers.d/reklama-dev
  touch "$dir/.cd-installed"
fi
ssh-keygen -q -t ed25519 -N '' -f "$tmp/dev"
cat > "$tmp/forced" <<'SCRIPT'
#!/bin/bash
set -eu
{ printf '%s\n' "$SSH_ORIGINAL_COMMAND"; cat; } | sudo -n /bin/bash /opt/reklama/dev/deploy/release.sh dev
SCRIPT
install -m 755 "$tmp/forced" /var/lib/reklama-dev/forced
printf 'restrict,command="/var/lib/reklama-dev/forced" %s\n' "$(cat "$tmp/dev.pub")" > "$tmp/authorized_keys"
gh variable set DEPLOY_HOST -R "$repo" --env development --body "$host"
gh variable set DEPLOY_USER -R "$repo" --env development --body "$user"
awk -v h="$host" '{print h,$1,$2}' /etc/ssh/ssh_host_ed25519_key.pub | gh secret set KNOWN_HOSTS -R "$repo" --env development
gh secret set DEPLOY_KEY -R "$repo" --env development < "$tmp/dev"
install -m 644 "$tmp/authorized_keys" /var/lib/reklama-dev/.ssh/authorized_keys
gh variable set VPS_ENABLED -R "$repo" --body true
echo 'DEV configured. PROD activation unchanged.'
run=$(gh api "repos/$repo/actions/runs?branch=dev&event=push&head_sha=$(git rev-parse HEAD)" --jq '.workflow_runs[] | select(.path==".github/workflows/cd-dev.yml" and .conclusion=="success") | .id' | head -1)
if [[ -n "$run" ]]; then
  gh api -X POST "repos/$repo/actions/runs/$run/rerun" --silent
  echo "https://github.com/$repo/actions/runs/$run"
else
  echo 'No successful dev push yet. Wait for CI before rerunning.'
fi
