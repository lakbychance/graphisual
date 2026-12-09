#!/usr/bin/env bash
# Starts a job: a git worktree inside the main checkout at .claude/worktrees/<slug> (gitignored, so
# the session needs no extra folders), on a new branch work/<slug> taken from origin/main, with its
# own dependencies and dev-server port. First harness/end-work.mjs removes finished jobs and
# fast-forwards the owner's copy when it is clean and behind origin/main (else it says why not).
#
# Usage: bash harness/new-work.sh <slug>     slug: lowercase letters, digits and hyphens
#
# Creates:
#   <main checkout>/.claude/worktrees/<slug>/            the worktree, branch work/<slug>, not pushed
#   <the worktree's own git directory>/harness-port     its dev-server port (outside the working tree)
# Records (harness/work/<date>-<slug>/) come later, from the worktree: harness/job-records.sh.
# Nothing tracked changes in the checkout it is run from, and no temporary files land in any tree.
set -euo pipefail
slug=${1:-}
[[ "$slug" =~ ^[a-z0-9][a-z0-9-]*$ ]] || { echo "usage: bash harness/new-work.sh <slug>   (slug: lowercase letters, digits, hyphens)"; exit 1; }

REPO=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
# The first worktree listed is the main checkout (the owner's own copy); jobs go inside it.
MAIN_WT=$(git -C "$REPO" worktree list --porcelain | awk '/^worktree /{print substr($0, 10); exit}')
DEST="$MAIN_WT/.claude/worktrees/$slug"
BRANCH="work/$slug"

node "$REPO/harness/end-work.mjs" || true
git -C "$REPO" show-ref --verify --quiet "refs/heads/$BRANCH" && { echo "new-work: branch $BRANCH already exists (pick another slug, or continue that job in its worktree)"; exit 1; }
[ -e "$DEST" ] && { echo "new-work: $DEST already exists"; exit 1; }

echo "Fetching origin/main…"
git -C "$REPO" fetch -q origin main
git -C "$REPO" worktree add -q -b "$BRANCH" --no-track "$DEST" origin/main
base=$(git -C "$DEST" rev-parse --short HEAD)

echo "Installing dependencies…"
spec=$(node "$REPO/harness/pnpm.mjs" "$DEST")   # the pnpm the new worktree's package.json pins
(cd "$DEST" && npx -y "$spec" install --frozen-lockfile >/dev/null)

# A free port, chosen by the OS (so never one a server, the owner's or another tool's, is using),
# that no other job worktree has claimed in its port file (its server may be stopped right now).
taken=" "
while IFS= read -r wt; do
  pf="$(git -C "$wt" rev-parse --absolute-git-dir 2>/dev/null)/harness-port"
  [ -f "$pf" ] && taken="$taken$(cat "$pf") "
done < <(git -C "$REPO" worktree list --porcelain | awk '/^worktree /{print substr($0, 10)}')
free_port() { node -e 'const s=require("net").createServer().listen(0,()=>{console.log(s.address().port);s.close()})'; }
port=$(free_port)
while [[ "$taken" == *" $port "* ]]; do port=$(free_port); done
echo "$port" > "$(git -C "$DEST" rev-parse --absolute-git-dir)/harness-port"

github="signed in"
gh auth status >/dev/null 2>&1 || github="NOT signed in: the one step only the owner can do is to sign in to GitHub once (gh auth login). Until then everything works except pushing, the pull request and preview links."
# main's protection on GitHub is the backstop. One cheap look; silent if GitHub can't be asked.
if [ "$github" = "signed in" ]; then
  prot=$(cd "$REPO" && gh api 'repos/{owner}/{repo}/branches/main/protection' --jq \
    '[.required_pull_request_reviews != null, .enforce_admins.enabled, .allow_force_pushes.enabled, .allow_deletions.enabled] | @tsv' 2>&1) || true
  case "$prot" in
    $'true\ttrue\tfalse\tfalse') ;;
    *"not protected"*|true*|false*) github="$github; WARNING: main's protection on GitHub is off or weakened (it should allow pull requests only, for admins too, with no force pushes or deletion). Tell the owner once." ;;
  esac
fi

cat <<EOF

Job ready.
  worktree  $DEST
  branch    $BRANCH (from origin/main @ $base, not pushed yet)
  port      $port
  github    $github

Next: read and follow this worktree's own CLAUDE.md and .claude/skills/work/SKILL.md (fresh from
origin/main; the checkout you started in may be older). Start every shell command with: cd $DEST &&
  - Dev server (in the background): bash harness/verify/serve.sh
  - Gate:  bash harness/verify/gate.sh      Smoke: node harness/verify/smoke.mjs --changed (build
    rounds: the flows for the parts touched); the full suite, without --changed, before the PR
  - Records, for a large job or one that spans sessions: bash harness/job-records.sh $slug <small|large>
EOF
