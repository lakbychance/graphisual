#!/usr/bin/env bash
# Self-check for harness/guard.mjs: feeds it a table of tool calls and compares allow/block with
# what each row expects. Builds two throwaway checkouts in a temp folder (never the real ones):
#   owner/                              a checkout on main (stands in for the owner's own copy)
#   owner/.claude/worktrees/selftest/   a job worktree on work/selftest, nested as new-work.sh makes it
#   owner/.claude/worktrees/{done,dirty,open}/ and branches work/{gone,unmerged}: jobs for the
#   end-work rows (done and gone are merged into origin/main; dirty is merged but has a stray file)
# Usage: bash harness/guard-check.sh      Exit 0 only if every row matches.
set -uo pipefail
GUARD="$(cd "$(dirname "$0")" && pwd)/guard.mjs"
T=$(mktemp -d "${TMPDIR:-/tmp}/guard-check.XXXXXX")
trap 'rm -rf "$T"' EXIT
OWNER="$T/owner"; JOBS="$OWNER/.claude/worktrees"; JOB="$JOBS/selftest"; OUTSIDE="$T/outside"
G=(git -c user.name=guard-check -c user.email=guard-check@localhost -C "$OWNER")
setup() {
  git init -q "$OWNER" && "${G[@]}" symbolic-ref HEAD refs/heads/main && "${G[@]}" commit -q --allow-empty -m init || return 1
  "${G[@]}" worktree add -q -b work/selftest "$JOB" 2>/dev/null || return 1
  for b in done dirty open; do
    "${G[@]}" worktree add -q -b "work/$b" "$JOBS/$b" 2>/dev/null && "${G[@]}" -C "$JOBS/$b" commit -q --allow-empty -m "$b" || return 1
  done
  for b in gone unmerged; do "${G[@]}" update-ref "refs/heads/work/$b" "$("${G[@]}" commit-tree -p main -m "$b" 'main^{tree}')" || return 1; done
  # origin/main: a merge commit bringing in done, dirty and gone (as a pull request merge would).
  "${G[@]}" update-ref refs/remotes/origin/main \
    "$("${G[@]}" commit-tree -p main -p work/done -p work/dirty -p work/gone -m merge 'main^{tree}')" || return 1
  touch "$JOBS/dirty/stray.txt" && mkdir -p "$OUTSIDE"
}
setup || { echo "guard-check: could not build the temp checkouts in $T"; exit 1; }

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
  local shown=${value#"$T/"}; shown=${shown//$'\n'/ ⏎ }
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
row allow Bash owner 'git -C .claude/worktrees/selftest push origin work/selftest'
row allow Bash job   'git push origin rework'
row allow Bash job   'git merge origin/main'
row allow Bash job   'git checkout -b work/other'
row allow Bash job   'git stash list'
row allow Bash job   'git branch --show-current'
row allow Bash job   'npx -y pnpm@10.18.1 add -D playwright-core@1.57.0'
row allow Bash job   'bash harness/verify/gate.sh'
row allow Bash owner 'git status'
row allow Bash owner 'git fetch origin main'
row allow Bash owner 'git worktree add -b work/x .claude/worktrees/x origin/main'
row allow Bash owner 'cd .claude/worktrees/selftest && git commit -am "Learners can now"'
row allow Bash owner 'gh pr create --base main --head work/selftest --title t --body b'
row allow Edit         job     'src/app.ts'
row allow Write        outside 'notes.md'

# --- Blocked: the owner's copy (found by its branch, not its path).
row block Edit         owner 'src/app.ts'
row block Write        owner 'harness/STANDING.md'
row block NotebookEdit owner 'notes.ipynb'
row block Bash owner 'git commit -m "quick fix"'
row block Bash job   'cd ../../.. && git commit -am "quick fix"'
row block Bash job   'git -C ../../.. add .'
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

# --- D122: file-changing shell commands aimed at the owner's copy are refused; read-only ones pass.
row allow Bash owner 'git status --short > /dev/null 2>&1'
row allow Bash owner 'git log --oneline -3 2>/dev/null | head -3'
row allow Bash owner 'git diff > ../outside/diff.txt'
row allow Bash owner 'cat package.json | grep version; ls -la; sed -n 1,5p README.md'
row allow Bash owner 'git ls-files | xargs grep -l TODO'
row allow Bash owner 'cp package.json ../outside/ && mkdir -p ../outside/scratch'
row allow Bash owner 'npx -y pnpm@10.18.1 --filter app list'
row allow Bash owner 'npx -y pnpm@10.18.1 --dir=.claude/worktrees/selftest install'
row allow Bash job   'echo hi > notes.txt && rm -rf harness/scratch/x'
row allow Bash job   "sed -i '' s/a/b/ src/app.ts && npx eslint --fix . && npx vitest run -u"
row block Bash owner 'echo hi > notes.txt'
row block Bash owner 'echo hi >> src/app.ts'
row block Bash job   'cd ../../.. && echo x > notes.txt'
row block Bash job   'printf x > ../../../notes.txt'
row block Bash owner 'rm -rf src'
row block Bash owner 'mv README.md OLD.md'
row block Bash owner 'cp /etc/hosts .'
row block Bash job   'cp src/app.ts ../../../src/app.ts'
row block Bash owner 'touch new.txt'
row block Bash owner 'mkdir -p src/new'
row block Bash owner 'ln -s ../job job-link'
row block Bash owner "sed -i '' s/a/b/ src/app.ts"
row block Bash owner 'perl -pi -e s/a/b/ src/app.ts'
row block Bash owner 'git diff | tee changes.patch'
row block Bash owner 'npx eslint --fix .'
row block Bash owner 'npx prettier --write src'
row block Bash owner 'npx vitest run -u'
row block Bash owner 'npx -y pnpm@10.18.1 test:run --update'
row block Bash owner 'npx -y pnpm@10.18.1 lint --fix'

# --- Gaps closed in H.2: full paths, wrappers, gh flags, GraphQL merges, refs, xargs, pnpm options.
row block Bash owner '/usr/bin/git commit -m "quick fix"'
row block Bash job   'command -p git push origin main'
row block Bash job   'env -u X git push --force origin work/selftest'
row block Bash job   'gh --repo o/r pr merge 12'
row block Bash job   'gh pr -R o/r merge 12'
row block Bash job   "gh api graphql -f query='mutation { mergePullRequest(input: {pullRequestId: \"x\"}) { clientMutationId } }'"
row block Bash job   'git update-ref refs/heads/main HEAD'
row block Bash job   'git --work-tree=../../.. checkout -- .'
row block Bash job   'git --git-dir=../../../.git commit -m "quick fix"'
row block Bash job   'GIT_DIR=../../../.git git reset --soft HEAD'
row block Bash job   'echo work/selftest | xargs git push origin'
row block Bash owner 'npx -y pnpm@10.18.1 --filter app add lodash'
row block Bash job   'npx -y pnpm@10.18.1 --dir=../../.. install'
row allow Bash job   'git update-ref refs/heads/work/selftest HEAD'
row allow Bash job   'gh --repo o/r pr view 12'

# --- Heredoc bodies are data: a commit message line that reads like a command doesn't trip it.
row allow Bash job   $'git commit -F - <<\'EOF\'\ngit push origin main\nEOF'
row allow Bash job   $'git commit -m "$(cat <<\'EOF\'\nSay "hi" first\ngit push origin main\nEOF\n)"'
row block Bash job   $'git commit -F - <<\'EOF\'\nmessage\nEOF\ngit push origin main'

# --- H.4: job worktrees nested in the owner's copy (.claude/worktrees/<slug>) are judged by their own
# branch; a finished job (clean, merged) may be removed by hand, nothing else.
row allow Bash owner 'echo hi > .claude/worktrees/selftest/notes.txt'
row allow Edit owner '.claude/worktrees/selftest/src/app.ts'
row block Edit owner '.claude/worktrees/new/src/app.ts'
row block Bash owner 'echo hi > .claude/worktrees/notes.txt'
row allow Bash owner 'git worktree remove .claude/worktrees/done'
row allow Bash job   'git worktree remove ../done'
row block Bash owner 'git worktree remove --force .claude/worktrees/done'
row block Bash owner 'git worktree remove .claude/worktrees/dirty'
row block Bash owner 'git worktree remove .claude/worktrees/open'
row block Bash owner 'git worktree remove .claude/worktrees/selftest'
row block Bash owner 'git worktree remove ../outside'
row allow Bash owner 'git branch -D work/gone'
row allow Bash owner 'git branch -d work/gone'
row block Bash owner 'git branch -D work/done'
row block Bash owner 'git branch -D work/unmerged'
row block Bash owner 'git branch -D --force work/gone'
row block Bash owner 'git branch -D main'
row block Bash owner 'rm -rf .claude/worktrees/open'
row block Bash owner 'mv .claude/worktrees/selftest ../outside/x'
row allow Bash owner 'npx -y pnpm@10.18.1 --dir .claude/worktrees/selftest lint --fix'
row block Bash owner 'npx -y pnpm@10.18.1 --dir . lint --fix'
row block Bash job   'rm -rf ../done'

echo
if [ $mismatch -eq 0 ]; then echo "guard-check: all rows match"; else echo "guard-check: MISMATCHES above"; fi
exit $mismatch
