#!/usr/bin/env bash
# Prints the Vercel preview URL for a worktree's current commit (after it has been pushed).
# Prints "pending" while Vercel is still building, "none" if no deployment exists for the commit.
# Usage: bash <worktree>/harness/verify/preview-url.sh   (the worktree this script lives in)
APP="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)" || exit 1
REPO=$(cd "$APP" && gh repo view --json nameWithOwner -q .nameWithOwner) || { echo "none (gh repo view failed)"; exit 1; }
sha=$(git -C "$APP" rev-parse HEAD)
id=$(gh api "repos/$REPO/deployments?sha=$sha" --jq '.[0].id // empty' 2>/dev/null)
[ -z "$id" ] && { echo none; exit 1; }
read -r state url < <(gh api "repos/$REPO/deployments/$id/statuses" --jq '.[0] | "\(.state) \(.environment_url // "")"')
if [ "$state" = success ] && [ -n "$url" ]; then echo "$url"; else echo "pending ($state)"; exit 1; fi
