# Worktrees, commits, pushes and pull requests

Read on demand: when starting or resuming a job, committing, pushing or opening the pull request.

## Starting a job

`bash harness/new-work.sh <slug>` makes the job's worktree `.claude/worktrees/<slug>` (gitignored,
inside the starting checkout, so the session needs no extra folders) on `work/<slug>` from
`origin/main`, with dependencies and its own port; it prints what it made and what's next. First
it tidies finished jobs and brings the owner's copy up to date (below). Records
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
  what a learner can now do, then a blank line and why, ending with the attribution lines the
  session gives you (Claude Code supplies them; pull request bodies likewise), except any session
  link (`claude.ai/code/session_…` or a `Claude-Session:` line): drop it. The guard refuses it.
- Push with exactly `git push origin work/<slug>` (after `cd <worktree>`, or as
  `git -C <worktree> push origin work/<slug>`), as its own command, not chained with `&&`.
- Never `git stash` (one stash list is shared by every worktree, the owner's included), never
  `reset --hard`, `clean -f`, or delete branches or worktrees. The guard blocks them.

## Job decisions

Decisions carry no numbers. Record each as a dated one-line entry with a short title in the job's
`DECISIONS.md` (e.g. `- <date> · Ties accept either node: answered`), and, when it binds future
work, as one dated line in `harness/STANDING.md` at the pull request.

## The pull request

`gh pr create --base main --head work/<slug> --title "<what a learner can now do>" --body-file <scratch file>`
(body: `harness/reference/asking.md`; keep its attribution lines, but no session link in the title or
body). The owner merges it on GitHub; agents can't.

If it can't be opened (GitHub not signed in, or the remote isn't on GitHub): push the branch, tell
the owner plainly that it is pushed with no pull request, and note it in the job's `STATUS.md`
(`job-records.sh` makes one if needed), never in `STANDING.md`. If the push itself fails, tell the
owner that in plain words and stop there.

## Finished jobs

`node harness/end-work.mjs [slug]` removes a job's worktree and local branch once the worktree is
clean (no changed or untracked files) and the job is merged into `origin/main`: by a merge commit,
or by a squash or rebase merge of its pull request at the branch's last commit (checked with `gh`).
It first stops every server and test browser still running from a finished job's worktree
(`verify/servers.mjs stop --all`), and keeps the job if its dev server still answers. With no slug it tidies every finished job;
`new-work.sh` runs it that way. The guard allows the same `git worktree remove <worktree>` and
`git branch -D work/<slug>` by hand only in that case.

## The owner's copy

Every `end-work.mjs` run (so every job start, and every tidy-up) ends by fetching and then
fast-forwarding the owner's copy with `git merge --ff-only --no-overwrite-ignore origin/main`, only
when the fetch worked and the copy is on `main`, has no staged, unstaged or untracked files
(ignored ones don't count) and is strictly behind `origin/main`. Otherwise (local changes, ahead,
diverged, another branch, no network, or an ignored local file that GitHub's main now tracks) it
leaves the copy untouched and prints one plain line saying why: pass that on to the owner once.
If the fast-forward changed `package.json` or `pnpm-lock.yaml`, it then runs
`npx -y pnpm@<version> install --frozen-lockfile` there (the version its `package.json` pins) so
the owner's dev server keeps working.
The guard allows those two commands by hand in exactly those cases, nothing else.
