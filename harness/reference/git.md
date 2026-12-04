# Worktrees, commits, pushes and pull requests

Read on demand: when starting or resuming a job, committing, pushing or opening the pull request.

## Starting a job

`bash harness/new-work.sh <slug>` makes the job's worktree `.claude/worktrees/<slug>` (gitignored,
inside the starting checkout, so the session needs no extra folders) on `work/<slug>` from
`origin/main`, with dependencies and its own port; it prints what it made and what's next. Records
come once the job is sized: `bash <worktree>/harness/job-records.sh <slug> <small|large>` scaffolds
`harness/work/<date>-<slug>/` (`STATUS.md`, `DECISIONS.md`, and `PLAN.md` for large).

- Shells (yours and your agents') start in the starting checkout and reset between commands, so
  `.claude/worktrees/<slug>/…` and absolute paths both work. Start every command with
  `cd <worktree> &&`, or use absolute worktree paths.
- Resuming: `git worktree list`; each `work/<slug>` worktree has its own
  `harness/work/<date>-<slug>/STATUS.md` (a small job without one: read its branch's commits and
  the PR, if any). Every worktree also holds other jobs' finished folders and
  the archive: history, not to be resumed.

## Committing and pushing (after a PASS)

- `git -C <worktree> add -A`, then `git -C <worktree> commit` with a message whose first line says
  what a learner can now do, then a blank line and why, ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Push with exactly `git push origin work/<slug>` (after `cd <worktree>`, or as
  `git -C <worktree> push origin work/<slug>`), as its own command, not chained with `&&`.
- Never `git stash` (one stash list is shared by every worktree, the owner's included), never
  `reset --hard`, `clean -f`, or delete branches or worktrees. The guard blocks them.

## Job decisions

Number on from the highest D-number in `harness/STANDING.md` and every job's `DECISIONS.md`:
`grep -rhoE 'D[0-9]+' harness/STANDING.md harness/work/*/DECISIONS.md | sort -k1.2n | tail -1`.
If another job merged the same numbers first, renumber yours before the pull request.

## The pull request

`gh pr create --base main --head work/<slug> --title "<what a learner can now do>" --body-file <scratch file>`
(body: `harness/reference/asking.md`). The owner merges it on GitHub; agents can't.

## Finished jobs

`node harness/end-work.mjs [slug]` removes a job's worktree and local branch once the worktree is
clean (no changed or untracked files) and the job is merged into `origin/main`: by a merge commit,
or by a squash or rebase merge of its pull request at the branch's last commit (checked with `gh`).
It keeps a job whose dev server still answers. With no slug it tidies every finished job;
`new-work.sh` runs it that way. The guard allows the same `git worktree remove <worktree>` and
`git branch -D work/<slug>` by hand only in that case.
