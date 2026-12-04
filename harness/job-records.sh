#!/usr/bin/env bash
# Scaffolds a job's records, in the job worktree this script lives in:
#   harness/work/<date>-<slug>/STATUS.md     the resume card a new session continues from
#   harness/work/<date>-<slug>/DECISIONS.md  the job's own decisions
#   harness/work/<date>-<slug>/PLAN.md       large jobs only
# These are real, committed files. new-work.sh runs this for large jobs; a small job runs it only
# once it will span more than one session.
# Usage: bash <worktree>/harness/job-records.sh <slug> [small|large]
set -euo pipefail
slug=${1:-}; size=${2:-small}
[[ "$slug" =~ ^[a-z0-9][a-z0-9-]*$ ]] || { echo "usage: bash <worktree>/harness/job-records.sh <slug> [small|large]"; exit 1; }
case "$size" in small|large) ;; *) echo "job-records: size must be 'small' or 'large'"; exit 1 ;; esac

APP=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
BRANCH=$(git -C "$APP" branch --show-current)
case "$BRANCH" in main|master) echo "job-records: $APP is on '$BRANCH' (the owner's own copy). Run it in a job worktree."; exit 1 ;; esac
existing=$(ls -d "$APP"/harness/work/*-"$slug" 2>/dev/null | head -1 || true)
[ -n "$existing" ] && { echo "job-records: $existing already exists"; exit 1; }

base=$(git -C "$APP" merge-base origin/main HEAD 2>/dev/null || git -C "$APP" rev-parse HEAD)
base=$(git -C "$APP" rev-parse --short "$base")
port=$(cat "$(git -C "$APP" rev-parse --absolute-git-dir)/harness-port" 2>/dev/null || echo 3100)
date=$(date +%Y-%m-%d)
JOB="harness/work/$date-$slug"
mkdir -p "$APP/$JOB"

if [ "$size" = small ]; then
  criteria='- **Criteria** (measurable: numbers, screen sizes, the check that proves each, what counts as a
  rare corner case):'
else
  criteria='- **Criteria:** in PLAN.md, under the task.'
fi
cat > "$APP/$JOB/STATUS.md" <<EOF
# Status: $slug

Resume card: a new session resumes from this file and DECISIONS.md alone. Keep it under ~60 lines;
roll older log rows into the "Earlier" line.

- **Goal:** (one or two plain sentences, in the owner's words where possible)
- **Size:** $size. Started $date from origin/main @ $base. Branch \`$BRANCH\`, worktree
  \`../$(basename "$APP")\`, dev server port $port.
- **Current task:** (id and name)
$criteria
- **Next step:** (the very next action, e.g. "spawn a fresh inspector for 1.2")
- **Pull request:** (link, once opened)

## Open owner questions
- none

## Assumed decisions (reversible; details in DECISIONS.md)
- none

## Log (one line per row)
- Earlier: (none yet)

| Date | Task | Result | Commit | Note |
|---|---|---|---|---|
EOF
cat > "$APP/$JOB/DECISIONS.md" <<EOF
# Decisions: $slug

This job's owner decisions, continuing the global D-numbers: next after the highest in
\`harness/STANDING.md\` and every \`harness/work/*/DECISIONS.md\` (grep in \`harness/reference/git.md\`).
Status: answered, assumed (reversible) or pending. At job close, promote decisions that outlive the
job into STANDING.md (one line each) and prune the lines they supersede.

Entry format: \`### D<n> — <short title> (<status> <date>)\`, then 1–3 plain lines: the question,
the answer, what a learner sees.
EOF
if [ "$size" = large ]; then
  cat > "$APP/$JOB/PLAN.md" <<EOF
# Plan: $slug

What the owner asked for, in plain words, and what a learner will be able to do at the end.
Changing this plan (adding, dropping or reordering tasks) is the owner's decision.

## Phase 1: (name)

- **1.1 (task name).** What to build, in a sentence or two.
  - *Acceptance:* measurable checks (what a learner sees or can do, with numbers and conditions:
    graph sizes, screen sizes, counts, limits; which smoke flows, screenshots or tests of the
    allowed kinds prove it; what counts as a rare corner case).

Checkpoint: what the owner tries on the preview link at the end of this phase.
EOF
fi
echo "records   $JOB/STATUS.md, DECISIONS.md$([ "$size" = large ] && echo " and PLAN.md")"
