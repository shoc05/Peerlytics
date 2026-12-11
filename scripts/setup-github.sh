#!/usr/bin/env bash
# GitHub settings for Peerlytics (branch protection and release tags), from the command line.
#
# Needs: gh (logged in as an admin of the repo), jq, git.
# Run it from inside the cloned repo:   bash scripts/setup-github.sh
# Safe to run again: existing things are skipped or overwritten with the same values.
set -euo pipefail

# ---- edit these if needed -------------------------------------------------
# Check names must match the job names shown on a PR's Checks list exactly.
CHECKS=("Website (lint, test, build)" "backend (lint, test)" "Firestore rules tests" "Jira key in PR title")
# ---------------------------------------------------------------------------

need() { command -v "$1" >/dev/null 2>&1 || { echo "Missing tool: $1"; exit 1; }; }
need gh; need jq; need git
gh auth status >/dev/null 2>&1 || { echo "Run 'gh auth login' first."; exit 1; }

REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner)
ME=$(gh api user -q .login)
echo "Repo: $REPO | you: $ME"

gh api "repos/$REPO/branches/main" >/dev/null 2>&1 \
  || { echo "No 'main' branch found. Push main first (or rename in this script)."; exit 1; }

# ---- 1. CODEOWNERS on main (before protection is switched on) --------------
if ! gh api "repos/$REPO/contents/.github/CODEOWNERS?ref=main" >/dev/null 2>&1; then
  CONTENT=$(printf '* @%s\n' "$ME" | base64 | tr -d '\n')
  gh api -X PUT "repos/$REPO/contents/.github/CODEOWNERS" \
    -f message="PEER-1 Add CODEOWNERS" -f content="$CONTENT" -f branch=main >/dev/null
  echo "Added .github/CODEOWNERS on main"
fi

# ---- 2. develop branch ------------------------------------------------------
if ! gh api "repos/$REPO/branches/develop" >/dev/null 2>&1; then
  SHA=$(gh api "repos/$REPO/git/ref/heads/main" -q .object.sha)
  gh api "repos/$REPO/git/refs" -f ref=refs/heads/develop -f sha="$SHA" >/dev/null
  echo "Created develop from main"
fi

# ---- 3. branch protection ---------------------------------------------------
CHECKS_JSON=$(printf '%s\n' "${CHECKS[@]}" | jq -R . | jq -s .)

protect() { # branch, require-code-owners (true|false)
  jq -n --argjson checks "$CHECKS_JSON" --argjson owners "$2" '{
    required_status_checks: {strict: true, contexts: $checks},
    enforce_admins: false,
    required_pull_request_reviews: {
      required_approving_review_count: 1,
      dismiss_stale_reviews: true,
      require_code_owner_reviews: $owners
    },
    restrictions: null,
    allow_force_pushes: false,
    allow_deletions: false
  }' | gh api -X PUT "repos/$REPO/branches/$1/protection" --input - >/dev/null
  echo "Protected $1"
}
protect develop false
protect main true

# ---- 4. only the admin creates v* tags --------------------------------------
if gh api "repos/$REPO/rulesets" -q '.[].name' | grep -qx release-tags; then
  echo "Tag ruleset release-tags already exists"
else
  jq -n '{
    name: "release-tags", target: "tag", enforcement: "active",
    conditions: {ref_name: {include: ["refs/tags/v*"], exclude: []}},
    rules: [{type: "creation"}, {type: "update"}, {type: "deletion"}],
    bypass_actors: [{actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always"}]
  }' | gh api -X POST "repos/$REPO/rulesets" --input - >/dev/null \
    && echo "Created tag ruleset release-tags" \
    || echo "WARNING: could not create the tag ruleset (needs a public repo or a paid plan)."
fi

# ---- 5. show the result -----------------------------------------------------
echo; echo "== main protection =="
gh api "repos/$REPO/branches/main/protection" \
  -q '{checks: .required_status_checks.contexts, approvals: .required_pull_request_reviews.required_approving_review_count, code_owners: .required_pull_request_reviews.require_code_owner_reviews}'
