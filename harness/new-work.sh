#!/usr/bin/env bash
# Starts a job: a git worktree beside the repo on a new branch work/<slug> taken from origin/main,
# with its own dependencies, its own dev-server port and the job's records folder.
#
# Usage: bash harness/new-work.sh <slug> [small|large]
#   slug  lowercase letters, digits and hyphens, e.g. fix-edge-label
#   size  small (default): STATUS.md only.  large: STATUS.md + PLAN.md with phases.
#
# Creates (for a repo checked out at .../graphisual):
#   .../graphisual-work-<slug>/                      the worktree, branch work/<slug>, not pushed
#   .../graphisual-work-<slug>/harness/.port         its dev-server port (gitignored)
#   .../graphisual-work-<slug>/harness/work/<date>-<slug>/STATUS.md (+ PLAN.md)
# It never changes the checkout it is run from.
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
# worktree with no .port), not one another job worktree has claimed, and not answering right now.
taken=" 3000 3100 5197 5198 "
while IFS= read -r wt; do
  [ -f "$wt/harness/.port" ] && taken="$taken$(cat "$wt/harness/.port") "
done < <(git -C "$REPO" worktree list --porcelain | awk '/^worktree /{print substr($0, 10)}')
busy() { curl -s -o /dev/null --max-time 1 "http://localhost:$1/"; [ $? -ne 7 ]; }
port=3101
while [[ "$taken" == *" $port "* ]] || busy "$port"; do port=$((port + 1)); done
mkdir -p "$DEST/harness"
echo "$port" > "$DEST/harness/.port"

date=$(date +%Y-%m-%d)
JOB="harness/work/$date-$slug"
mkdir -p "$DEST/$JOB"
cat > "$DEST/$JOB/STATUS.md" <<EOF
# Status: $slug

The orchestrator updates this after every task, so a new session can resume from here alone.

**Job:** $slug ($size). Started $date from origin/main @ $base.
**Branch:** \`$BRANCH\` in the worktree \`../$(basename "$DEST")\` (dev server port $port).
**What the owner asked for:** (one or two plain sentences, in the owner's words where possible)
**Next task:** (the next task, or "open the pull request")
**Waiting on the owner:** nothing
**Pull request:** (link, once opened)

## Log

| Date | Task | Result | Commit | Notes |
|---|---|---|---|---|
EOF
if [ "$size" = large ]; then
  cat > "$DEST/$JOB/PLAN.md" <<EOF
# Plan: $slug

What the owner asked for, in plain words, and what a learner will be able to do at the end.
Changing this plan (adding, dropping or reordering tasks) is the owner's decision.

## Phase 1: (name)

- **1.1 (task name).** What to build, in a sentence or two.
  - *Acceptance:* observable checks (what a learner sees or can do; which smoke flows or screenshots
    prove it; which tests of the allowed kinds, if any).

Checkpoint: what the owner tries on the preview link at the end of this phase.
EOF
fi

cat <<EOF

Job ready.
  worktree  $DEST
  branch    $BRANCH (from origin/main @ $base, not pushed yet)
  port      $port
  records   $JOB/STATUS.md$([ "$size" = large ] && echo " and PLAN.md")

Next:
  - Dev server (in the background): bash $DEST/harness/verify/serve.sh
  - Gate:  bash $DEST/harness/verify/gate.sh
  - Smoke: node $DEST/harness/verify/smoke.mjs
  - If the session can't open files there, ask the owner to run: /add-dir $DEST
  - Start every shell command with: cd $DEST &&
EOF
