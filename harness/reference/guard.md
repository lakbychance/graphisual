# The guard

Read on demand: when the guard blocks something, or when changing `harness/guard.mjs`.

`harness/guard.mjs` runs before every Bash command and file edit (hook in `.claude/settings.json`).
It blocks pushes to `main`; force, delete and mirror pushes; any push other than
`git push origin work/<slug>` (and `git push origin rework`, the 2026-11 job's branch); merging pull
requests; `reset --hard`, `clean -f`, branch delete/rename, worktree removal (also `rm`/`mv` of a
whole worktree) and `git stash`, except that a finished job (`reference/git.md`, "Finished jobs")
may be removed with `git worktree remove` and `git branch -d|-D work/<slug>`.
Job worktrees nested in the owner's copy (`.claude/worktrees/<slug>`) are judged by their own branch. It
treats **any checkout on `main` as the owner's own copy**: no edits, commits, installs or branch
switches there, and no obvious file-changing shell commands aimed at it (`>` into a file, rm, mv,
cp, touch, mkdir, ln, `sed -i`, `perl -i`, tee, `--fix`, `--write`, snapshot updates; D122).
Read-only commands (`git status`, `log`, `diff`, `fetch`, `worktree add`, reading files) pass.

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
Branch protection on GitHub for `main` (require a pull request, block force pushes and deletion) is
the real backstop, for everyone; the guard only stops agents on this computer.

Known rough edges (found in the H.2 inspection, all rare):
- `--fix` / `-u` aimed at a job by a path operand (e.g. `npx eslint --fix <job>/src`) while the
  shell is still in the owner's copy are wrongly blocked (`cd <job> &&` or `pnpm --dir <job>` work).
- A quoted `>` (e.g. `grep ">" README.md`) in the owner's copy is read as a redirect and blocked.
- A `<<` inside double quotes or `$((…))` can hide the rest of a multi-line command from the guard.
- Not caught in the owner's copy: `echo x>file` (no space), `/usr/bin/env git …`,
  `git -C <dir> --work-tree=. …`, `>|`, `unlink`, `truncate`, `dd of=`, `install`, `rsync`.
- `cd "$VAR" && …` with an unexpanded variable is wrongly blocked (literal paths work).
