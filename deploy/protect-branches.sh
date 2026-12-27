#!/usr/bin/env bash
# Run from a trusted admin workstation with GitHub CLI after the first successful CI.
set -euo pipefail
repo=vova1001/Reklama
gh auth status --hostname github.com
[[ $(gh api "repos/$repo" --jq .permissions.admin) == true ]]
existing=$(gh api --paginate "repos/$repo/rulesets" --jq '.[] | select(.name=="Reklama release branches") | .id')
if [[ -n "$existing" ]]; then echo "Already exists: $existing"; exit 0; fi
gh api -X POST "repos/$repo/rulesets" --input - <<'JSON'
{
  "name":"Reklama release branches",
  "target":"branch",
  "enforcement":"active",
  "conditions":{"ref_name":{"include":["refs/heads/main","refs/heads/dev"],"exclude":[]}},
  "rules":[
    {"type":"deletion"},
    {"type":"non_fast_forward"},
    {"type":"pull_request","parameters":{
      "required_approving_review_count":0,
      "dismiss_stale_reviews_on_push":true,
      "require_code_owner_review":false,
      "require_last_push_approval":false,
      "required_review_thread_resolution":true
    }},
    {"type":"required_status_checks","parameters":{
      "strict_required_status_checks_policy":true,
      "required_status_checks":[{"context":"route"},{"context":"backend"},{"context":"frontend"},{"context":"e2e"}]
    }}
  ]
}
JSON
