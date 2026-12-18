# The guard

Read on demand: when the guard blocks something, or when changing `harness/guard.mjs`.

`harness/guard.mjs` runs before every Bash command and file edit (hook in `.claude/settings.json`).
It blocks pushes to `main`; force, delete and mirror pushes; any push other than
`git push origin work/<slug>`; merging pull
requests; `reset --hard`, `clean -f`, branch delete/rename, worktree removal (also `rm`/`mv` of a
whole worktree) and `git stash`, except that a finished job (`reference/git.md`, "Finished jobs")
may be removed with `git worktree remove` and `git branch -d|-D work/<slug>` (clean, merged, and
its dev server stopped). It refuses a commit message or pull request title/body (inline, heredoc or
message/body file) holding a Claude Code session link; files being committed aren't checked. It
refuses stopping processes by name or port (`pkill`, `killall`, `kill` of what `pgrep`, `pidof`,
`fuser` or `lsof -t` find) and `kill -1` / `kill 0`: `kill <pid>` of what you started, or
`harness/verify/servers.mjs stop <folder>`, is the way. Job worktrees nested in the owner's copy (`.claude/worktrees/<slug>`) are
judged by their own branch. It treats **any checkout on `main`, and the session's main checkout
(first in `git worktree list`) on whatever branch or none, as the owner's own copy**: no edits,
commits, installs or branch switches there, and no obvious file-changing shell commands aimed at it
(`>` into a file, rm, mv, cp, touch, mkdir, ln, `sed -i`, `perl -i`, tee, `--fix`, `--write`,
snapshot updates). Read-only commands (`git status`, `log`, `diff`, `fetch`, `worktree add`,
reading files) pass. Two writes are allowed there, exactly as the harness runs them:
- `git merge --ff-only --no-overwrite-ignore origin/main` (options in any order) when the copy is
  on `main`, clean (no staged, unstaged or untracked files) and strictly behind `origin/main`;
  it never overwrites ignored local files: git refuses, and the copy stays as it was;
- `npx -y pnpm@<version> install --frozen-lockfile` (optionally with `--dir`), with the pnpm
  version in that copy's `package.json` (`packageManager`), when the copy is on `main`, clean and
  exactly at `origin/main`.
`git pull`, a plain `git merge`, `git reset`, other installs and the rest stay blocked.

If the guard itself breaks (a crash, a failed import of `end-work.mjs`), it fails closed: it blocks
every call it checks until repaired, and its message says to report the error to the owner and
gives the one-line repair a person can run in a terminal (`git -C <owner's copy> checkout HEAD --
harness .claude/settings.json`). The hook turns a crash of `node` itself into the same kind of
block. Checks that merely fail, such as `gh` being unreachable, only refuse the risky call that
needed them; reads and job-worktree edits never depend on them. So that a broken guard can't be
merged, `gate.sh` runs the self-check whenever `harness/` or `.claude/` differs from `origin/main`.

Self-check: `bash harness/guard-check.sh` feeds it a table of allowed and blocked calls in two
throwaway checkouts and exits 0 only if every row matches (`VERBOSE=1` prints each reason).

When it blocks you: read its reason. It acts on the owner's behalf; ask them rather than work
around it.

## Limits of the guard

It is a seatbelt that reads each command before it runs, not a sandbox. It can't see:
- inside scripts (`bash some-script.sh` runs whatever the script says);
- shell aliases and functions, or commands built from variables (`$cmd`, `"$GIT" push …`);
- file changes made by programs it doesn't know (a `node -e` that writes files, an editor's own
  save, a build tool writing into the folder it runs in);
- the inside of `$( … )` written inside double quotes.

Heredoc bodies (like a commit message written with `<<'EOF'`) are treated as text, not commands.
Branch protection on GitHub for `main` is on: a pull request is required (no approvals),
enforced for admins, with no force pushes or deletion. It is the real backstop, for everyone; the
guard only stops agents on this computer. `new-work.sh` warns if it is ever off.

Known rough edges (found in an inspection of the guard, all rare):
- `--fix` / `-u` aimed at a job by a path operand (e.g. `npx eslint --fix <job>/src`) while the
  shell is still in the owner's copy are wrongly blocked (`cd <job> &&` or `pnpm --dir <job>` work).
- A quoted `>` (e.g. `grep ">" README.md`) in the owner's copy is read as a redirect and blocked.
- A `<<` inside double quotes or `$((…))` can hide the rest of a multi-line command from the guard.
- Not caught in the owner's copy: `echo x>file` (no space), `/usr/bin/env git …`,
  `git -C <dir> --work-tree=. …`, `>|`, `unlink`, `truncate`, `dd of=`, `install`, `rsync`.
- `cd "$VAR" && …` with an unexpanded variable is wrongly blocked (literal paths work).
- The owner-copy fast-forward trusts the local `origin/main` ref. A job that moves that ref by hand
  (`update-ref` / a fetch refspec into `refs/remotes/origin/main`) could make a hand-typed
  fast-forward pull unmerged work into the owner's copy. `end-work.mjs` always fetches first, so its
  own update is safe; `git -c <option> merge …` is also not refused by the fast-forward allowance.
- The repair line restores the guard from the owner's last commit; it can't fix a broken guard that
  is already on `main` or a missing `node` (install Node first).
