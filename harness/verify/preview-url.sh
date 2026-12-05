#!/usr/bin/env bash
# Prints the Vercel preview URL for a worktree's current commit (after it has been pushed).
# Prints "pending" while Vercel is still building. With no preview (no deployment for the commit, or
# no GitHub), prints "none" and then the fallback to send instead: the job's dev server on this
# computer, and at its network address for another device on the same network (exit 0). Exits 1
# when there is no usable link: no port, or the dev server isn't running.
# Usage: bash <worktree>/harness/verify/preview-url.sh   (the worktree this script lives in)
APP="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)" || exit 1

fallback() {
  echo "none${1:+ ($1)}: send the job's dev server instead"
  echo "  (branch just pushed? the preview may still be building: wait a minute and rerun this)"
  # Same port order as serve.sh: the job's port file, else $PORT.
  local port; port=$(cat "$(git -C "$APP" rev-parse --absolute-git-dir)/harness-port" 2>/dev/null || echo "${PORT:-}")
  [ -n "$port" ] || { echo "  no port for this worktree: start harness/verify/serve.sh <port>, then PORT=<port> rerun this"; exit 1; }
  # This computer's address on the local network (private IPv4, not loopback or link-local).
  local lan; lan=$(node -e '
    const all = Object.values(require("os").networkInterfaces()).flat()
      .filter((a) => a && !a.internal && (a.family === "IPv4" || a.family === 4)).map((a) => a.address)
      .filter((ip) => !ip.startsWith("169.254."));
    const priv = all.find((ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip));
    console.log(priv || all[0] || "")' 2>/dev/null)
  echo "  this computer        http://localhost:$port/"
  if [ -n "$lan" ]; then echo "  same network         http://$lan:$port/"; else echo "  same network: this computer has no network address right now"; fi
  curl -s -o /dev/null --max-time 3 "http://localhost:$port/" ||
    { echo "  (not running: start bash harness/verify/serve.sh in the background, then rerun this)"; exit 1; }
  exit 0
}

REPO=$(cd "$APP" && gh repo view --json nameWithOwner -q .nameWithOwner 2>/dev/null) || fallback "no GitHub repository reachable"
sha=$(git -C "$APP" rev-parse HEAD)
id=$(gh api "repos/$REPO/deployments?sha=$sha" --jq '.[0].id // empty' 2>/dev/null)
[ -z "$id" ] && fallback
read -r state url < <(gh api "repos/$REPO/deployments/$id/statuses" --jq '.[0] | "\(.state) \(.environment_url // "")"')
if [ "$state" = success ] && [ -n "$url" ]; then echo "$url"; else echo "pending ($state)"; exit 1; fi
