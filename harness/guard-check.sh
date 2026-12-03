#!/usr/bin/env bash
# Self-check for harness/guard.mjs: feeds it a table of tool calls and compares allow/block with
# what each row expects. Builds two throwaway checkouts in a temp folder (never the real ones):
#   owner/  a checkout on main      (stands in for the owner's own copy)
#   job/    a worktree on work/selftest (stands in for a job worktree)
# Usage: bash harness/guard-check.sh      Exit 0 only if every row matches.
set -uo pipefail
GUARD="$(cd "$(dirname "$0")" && pwd)/guard.mjs"
T=$(mktemp -d "${TMPDIR:-/tmp}/guard-check.XXXXXX")
trap 'rm -rf "$T"' EXIT
OWNER="$T/owner"; JOB="$T/job"; OUTSIDE="$T/outside"
G=(git -c user.name=guard-check -c user.email=guard-check@localhost)
"${G[@]}" init -q "$OWNER" && git -C "$OWNER" symbolic-ref HEAD refs/heads/main && "${G[@]}" -C "$OWNER" commit -q --allow-empty -m init \
  && "${G[@]}" -C "$OWNER" worktree add -q -b work/selftest "$JOB" >/dev/null 2>&1 && mkdir -p "$OUTSIDE" \
  || { echo "guard-check: could not build the temp checkouts in $T"; exit 1; }

mismatch=0
printf '| %-7s | %-7s | %-12s | %-5s | %s\n' expect got tool where "call"
printf '|---------|---------|--------------|-------|------\n'
row() { # row <allow|block> <tool> <owner|job|outside> <command or file path>
  local expect=$1 tool=$2 where=$3 value=$4 cwd key=command
  case $where in owner) cwd=$OWNER ;; job) cwd=$JOB ;; *) cwd=$OUTSIDE ;; esac
  [ "$tool" = Bash ] || { key=file_path; value="$cwd/$value"; }
  [ "$tool" = NotebookEdit ] && key=notebook_path
  local input; input=$(node -e 'const [t,k,v,c]=process.argv.slice(1);process.stdout.write(JSON.stringify({tool_name:t,tool_input:{[k]:v},cwd:c}))' "$tool" "$key" "$value" "$cwd")
  local why; why=$(printf '%s' "$input" | node "$GUARD" 2>&1 >/dev/null); local code=$?
  local got=allow; [ $code -eq 2 ] && got=block
  [ $code -ne 0 ] && [ $code -ne 2 ] && got="error$code"
  local mark=""; [ "$got" = "$expect" ] || { mark="  <-- MISMATCH"; mismatch=1; }
  local shown=${value#"$T/"}
  printf '| %-7s | %-7s | %-12s | %-5s | %s%s\n' "$expect" "$got" "$tool" "$where" "$shown" "$mark"
  [ -n "${VERBOSE:-}" ] && [ -n "$why" ] && printf '|         |         |              |       |   %s\n' "$why"
}

# --- Allowed: everyday work in a job worktree, read-only looks at the owner's copy, the PR.
row allow Bash job   'git status'
row allow Bash job   'git diff --stat && git log --oneline -3'
row allow Bash job   'git add -A'
row allow Bash job   'git commit -m "Learners can now tidy a graph"'
row allow Bash job   'git push origin work/selftest'
row allow Bash job   'git push -u origin work/selftest 2>&1 | tail -3'
row allow Bash owner 'git -C ../job push origin work/selftest'
row allow Bash job   'git push origin rework'
row allow Bash job   'git merge origin/main'
row allow Bash job   'git checkout -b work/other'
row allow Bash job   'git stash list'
row allow Bash job   'git branch --show-current'
row allow Bash job   'npx -y pnpm@10.18.1 add -D playwright-core@1.57.0'
row allow Bash job   'bash harness/verify/gate.sh'
row allow Bash owner 'git status'
row allow Bash owner 'git fetch origin main'
row allow Bash owner 'git worktree add -b work/x ../x origin/main'
row allow Bash owner 'cd ../job && git commit -am "Learners can now"'
row allow Bash owner 'gh pr create --base main --head work/selftest --title t --body b'
row allow Edit         job     'src/app.ts'
row allow Write        outside 'notes.md'

# --- Blocked: the owner's copy (found by its branch, not its path).
row block Edit         owner 'src/app.ts'
row block Write        owner 'harness/DECISIONS.md'
row block NotebookEdit owner 'notes.ipynb'
row block Bash owner 'git commit -m "quick fix"'
row block Bash job   'cd ../owner && git commit -am "quick fix"'
row block Bash job   'git -C ../owner add .'
row block Bash owner 'git pull'
row block Bash owner 'git checkout -b work/y'
row block Bash owner 'npx -y pnpm@10.18.1 install'
row block Bash owner 'git merge work/selftest'

# --- Blocked: pushes other than the job's own branch.
row block Bash job 'git push origin main'
row block Bash job 'git push origin HEAD:main'
row block Bash job 'git push origin work/selftest:main'
row block Bash job 'git push origin master'
row block Bash job 'git push --force origin work/selftest'
row block Bash job 'git push -f origin work/selftest'
row block Bash job 'git push --force-with-lease origin work/selftest'
row block Bash job 'git push origin +work/selftest'
row block Bash job 'git push --mirror origin'
row block Bash job 'git push --all origin'
row block Bash job 'git push --tags origin'
row block Bash job 'git push origin --delete work/selftest'
row block Bash job 'git push origin :work/selftest'
row block Bash job 'git push'
row block Bash job 'git push upstream work/selftest'
row block Bash job 'git push origin feature/x'
row block Bash job 'bash -c "git push origin main"'

# --- Blocked: merging pull requests, switching to main, destroying work.
row block Bash job 'gh pr merge 12 --squash'
row block Bash job 'gh api -X PUT repos/o/r/pulls/12/merge'
row block Bash job 'git checkout main'
row block Bash job 'git switch master'
row block Bash job 'git status && git reset --hard HEAD~1'
row block Bash job 'git clean -fd'
row block Bash job 'git branch -D work/x'
row block Bash job 'git branch -d work/x'
row block Bash job 'git branch -m work/new'
row block Bash job 'git branch -f work/x HEAD'
row block Bash job 'git worktree remove ../x'
row block Bash job 'git worktree prune'
row block Bash job 'git stash'
row block Bash job 'git stash pop'
row block Bash job 'git stash apply'
row block Bash job 'git stash push -u -m "before refactor"'

echo
if [ $mismatch -eq 0 ]; then echo "guard-check: all rows match"; else echo "guard-check: MISMATCHES above"; fi
exit $mismatch
