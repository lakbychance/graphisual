#!/usr/bin/env bash
# Starts a job: a git worktree beside the repo on a new branch work/<slug> taken from origin/main,
# with its own dependencies and its own dev-server port.
#
# Usage: bash harness/new-work.sh <slug> [small|large]
#   slug  lowercase letters, digits and hyphens, e.g. fix-edge-label
#   size  small (default): no record files (run harness/job-records.sh later only if the job will
#         span sessions).  large: records via job-records.sh (STATUS.md, DECISIONS.md, PLAN.md).
#
# Creates (for a repo checked out at .../graphisual):
#   .../graphisual-work-<slug>/                       the worktree, branch work/<slug>, not pushed
#   <the worktree's own git directory>/harness-port   its dev-server port (outside the working tree)
#   .../graphisual-work-<slug>/harness/work/<date>-<slug>/  large jobs only (committed records)
# It never changes the checkout it is run from, and writes no temporary files into any working tree.
set -euo pipefail
slug=${1:-}; size=${2:-small}
if ! [[ "$slug" =~ ^[a-z0-9][a-z0-9-]*$ ]]; then
  echo "usage: bash harness/new-work.sh <slug> [small|large]   (slug: lowercase letters, digits, hyphens)"; exit 1
fi
case "$size" in small|large) ;; *) echo "new-work: size must be 'small' or 'large'"; exit 1 ;; esac

REPO=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
# The first worktree listed is the main checkout (the owner's own copy); jobs go beside it.
MAIN_WT=$(git -C "$REPO" worktree list --porcelain | awk '/^worktree /{print substr($0, 10); exit}')
DEST="$(dirname "$MAIN_WT")/$(basename "$MAIN_WT")-work-$slug"
BRANCH="work/$slug"
PNPM="npx -y pnpm@10.18.1"

git -C "$REPO" show-ref --verify --quiet "refs/heads/$BRANCH" && { echo "new-work: branch $BRANCH already exists (pick another slug, or continue that job in its worktree)"; exit 1; }
[ -e "$DEST" ] && { echo "new-work: $DEST already exists"; exit 1; }

echo "Fetching origin/main…"
git -C "$REPO" fetch -q origin main
git -C "$REPO" branch -q --no-track "$BRANCH" origin/main
git -C "$REPO" worktree add -q "$DEST" "$BRANCH"
base=$(git -C "$DEST" rev-parse --short HEAD)

echo "Installing dependencies…"
(cd "$DEST" && $PNPM install --frozen-lockfile >/dev/null)

# A free port: not the owner's (3000), not 5197/5198 (other tools), not 3100 (the default for a
# worktree with no port file), not one another job worktree has claimed, and not answering right now.
taken=" 3000 3100 5197 5198 "
while IFS= read -r wt; do
  pf="$(git -C "$wt" rev-parse --absolute-git-dir 2>/dev/null)/harness-port"
  [ -f "$pf" ] && taken="$taken$(cat "$pf") "
done < <(git -C "$REPO" worktree list --porcelain | awk '/^worktree /{print substr($0, 10)}')
busy() { curl -s -o /dev/null --max-time 1 "http://localhost:$1/"; [ $? -ne 7 ]; }
port=3101
while [[ "$taken" == *" $port "* ]] || busy "$port"; do port=$((port + 1)); done
echo "$port" > "$(git -C "$DEST" rev-parse --absolute-git-dir)/harness-port"

records="none (small job: run 'bash $DEST/harness/job-records.sh $slug small' only if it will span sessions)"
[ "$size" = large ] && records=$(bash "$DEST/harness/job-records.sh" "$slug" large | sed 's/^records *//')

cat <<EOF

Job ready.
  worktree  $DEST
  branch    $BRANCH (from origin/main @ $base, not pushed yet)
  port      $port
  records   $records

Next:
  - Dev server (in the background): bash $DEST/harness/verify/serve.sh
  - Gate:  bash $DEST/harness/verify/gate.sh
  - Smoke: node $DEST/harness/verify/smoke.mjs
  - If the session can't open files there, ask the owner to run: /add-dir $DEST
  - Start every shell command with: cd $DEST &&
EOF
