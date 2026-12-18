#!/usr/bin/env bash
# The gate: the self-checks of the guard and servers.mjs (when harness/ or .claude/ changed), own
# dependencies, lint, unit tests, typecheck + production build, in the job worktree this script lives in.
# Prints one line per check; on failure, the tail of that check's output. Exit 0 only if all pass.
# Usage: bash harness/verify/gate.sh   (from a job worktree, or with the worktree's path to the script)
set -uo pipefail
APP="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)" || { echo "gate: not inside a git checkout"; exit 1; }
cd "$APP"
spec=$(node "$APP/harness/pnpm.mjs" "$APP") || exit 1   # package.json's packageManager
PNPM="npx -y $spec"
branch=$(git branch --show-current)
case "$branch" in
  main|master) echo "gate: $APP is on '$branch' (the owner's own copy). Run the gate in a job worktree (harness/new-work.sh)."; exit 1 ;;
esac

fail=0
run() {
  local name=$1; shift
  local log; log=$(mktemp)
  local start=$SECONDS
  if "$@" >"$log" 2>&1; then
    echo "✓ $name ($((SECONDS - start))s)"
  else
    echo "✗ $name ($((SECONDS - start))s)"; tail -n 40 "$log" | sed 's/^/    /'; fail=1
  fi
  rm -f "$log"
}
echo "gate: $APP on $branch"
# A broken guard locks every session out, so a change to the harness or .claude/ proves it (and the
# server clean-up tool) first.
base=origin/main; git rev-parse -q --verify origin/main >/dev/null || base=main
if ! git diff --quiet "$base" -- harness .claude || [ -n "$(git ls-files --others --exclude-standard -- harness .claude)" ]; then
  run guard bash "$APP/harness/guard-check.sh"
  run servers bash "$APP/harness/verify/servers-check.sh"
fi
run deps node "$APP/harness/verify/own-deps.mjs"   # packages resolve from this worktree, not a parent
run lint  $PNPM lint
run tests $PNPM test:run
run build $PNPM build   # tsc -b && vite build (includes prerendered landing pages)
exit $fail
