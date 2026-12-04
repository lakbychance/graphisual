# Worktrees, commits, pushes and pull requests

Read on demand: when starting or resuming a job, committing, pushing or opening the pull request.

## Starting a job

`bash harness/new-work.sh <slug> [small|large]` fetches `origin/main`, creates
`../graphisual-work-<slug>` on a new branch `work/<slug>`, installs dependencies, picks a free
dev-server port (never 3000, 3100, 5197 or 5198; saved as `harness-port` in the worktree's own git
directory, not its files) and, for large jobs, runs `harness/job-records.sh` to scaffold
`harness/work/<date>-<slug>/` (`STATUS.md`, `DECISIONS.md`, `PLAN.md`). A small job gets records
only if it will span sessions: `bash <worktree>/harness/job-records.sh <slug> small`. It never
changes the checkout it is run from.

- Shells (yours and your agents') start in the starting checkout and reset between commands, so
  `../graphisual-work-<slug>/…` and absolute paths both work. Start every command with
  `cd <worktree> &&`, or use absolute worktree paths.
- If the session can't open files in the worktree, ask the owner to run `/add-dir <path>`, or to
  set up the local settings once (`harness/README.md`, "One-time setup").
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
(body: `harness/reference/asking.md`). The owner merges it on GitHub; agents can't. After the
merge the owner removes the worktree (`git worktree remove ../graphisual-work-<slug>`) when they
like; agents can't remove worktrees.
