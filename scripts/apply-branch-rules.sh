#!/usr/bin/env bash
# Applies the branch rules from CONTRIBUTING.md / docs/RELEASING.md. Run once the repo is public (GitHub Free
# does not enforce rules on private repos), logged in with `gh auth login` as an account that owns the repo.
set -euo pipefail
REPO="${1:-Hasnain-Shabbir/fanout}"

protect() { # branch, required approvals, checks (JSON array), enforce for admins (true/false)
  gh api -X PUT "repos/$REPO/branches/$1/protection" --input - <<JSON
{
  "required_status_checks": { "strict": true, "contexts": $3 },
  "enforce_admins": $4,
  "required_pull_request_reviews": { "required_approving_review_count": $2, "dismiss_stale_reviews": true },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": true
}
JSON
}

# main: PR + green checks for everyone, owner included. staging: one approval for contributors; the sole owner can still
# merge their own PRs (GitHub never lets you approve your own, so enforcing admins there would lock you out).
protect main 0 '["check","secrets","pr-rules"]' true
protect staging 1 '["check","secrets","pr-rules"]' false
# Merge commits stay on so staging -> main does not make the branches diverge; squash is for contributor PRs into staging.
gh api -X PATCH "repos/$REPO" -F delete_branch_on_merge=true -F allow_merge_commit=true -F allow_squash_merge=true -F allow_rebase_merge=false >/dev/null
echo "Rules applied to main and staging on $REPO"
