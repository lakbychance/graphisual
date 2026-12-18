#!/usr/bin/env bash
# Self-check for harness/guard.mjs: feeds it a table of tool calls and compares allow/block with
# what each row expects. Builds throwaway checkouts in a temp folder (never the real ones):
#   owner/                              a checkout on main (stands in for the owner's own copy)
#   owner/.claude/worktrees/selftest/   a job worktree on work/selftest, nested as new-work.sh makes it
#   owner/.claude/worktrees/{done,dirty,open,served}/ and branches work/{gone,unmerged}: jobs for the
#   end-work rows (done, served and gone are merged into origin/main; dirty is merged but has a
#   stray file; served has a dev server answering on its port)
#   dirty-copy/, diverged-copy/         clones on main that may not be fast-forwarded
#   synced-copy/, dirty-synced/         clones at origin/main, for the install rows
#   branch-owner/, detached-owner/      projects whose main checkout is off main (still the owner's)
#   broken/guard.mjs                    the guard beside an end-work.mjs that throws (fails closed)
# Usage: bash harness/guard-check.sh      Exit 0 only if every row matches.
set -uo pipefail
GUARD="$(cd "$(dirname "$0")" && pwd)/guard.mjs"
T=$(mktemp -d "${TMPDIR:-/tmp}/guard-check.XXXXXX")
SERVER=""
trap '[ -n "$SERVER" ] && kill "$SERVER" 2>/dev/null; rm -rf "$T"' EXIT
OWNER="$T/owner"; JOBS="$OWNER/.claude/worktrees"; JOB="$JOBS/selftest"; OUTSIDE="$T/outside"
G=(git -c user.name=guard-check -c user.email=guard-check@localhost -C "$OWNER")
# The pnpm this repo pins (package.json's packageManager); the test checkouts pin the same one.
SPEC=$(node "$(dirname "$GUARD")/pnpm.mjs") || { echo "guard-check: this repo's package.json pins no pnpm"; exit 1; }
PNPM="npx -y $SPEC"
setup() {
  git init -q "$OWNER" && "${G[@]}" symbolic-ref HEAD refs/heads/main || return 1
  echo ".claude/worktrees/" > "$OWNER/.gitignore" && printf '{ "packageManager": "%s" }\n' "$SPEC" > "$OWNER/package.json" || return 1
  "${G[@]}" add .gitignore package.json && "${G[@]}" commit -q -m init || return 1
  "${G[@]}" worktree add -q -b work/selftest "$JOB" 2>/dev/null || return 1
  for b in done dirty open served; do
    "${G[@]}" worktree add -q -b "work/$b" "$JOBS/$b" 2>/dev/null && "${G[@]}" -C "$JOBS/$b" commit -q --allow-empty -m "$b" || return 1
  done
  for b in gone unmerged; do "${G[@]}" update-ref "refs/heads/work/$b" "$("${G[@]}" commit-tree -p main -m "$b" 'main^{tree}')" || return 1; done
  # origin/main: a merge commit bringing in done, dirty, served and gone (as a pull request merge
  # would). The owner's copy stays clean and strictly behind it, so it may be fast-forwarded.
  "${G[@]}" update-ref refs/remotes/origin/main "$("${G[@]}" commit-tree -p main -p work/done \
    -p work/dirty -p work/served -p work/gone -m merge 'main^{tree}')" || return 1
  touch "$JOBS/dirty/stray.txt" && mkdir -p "$OUTSIDE" || return 1
  # Pull request bodies: one ending with a (made-up) session link, one with only Co-Authored-By.
  printf 'Body\n\nhttps://claude.ai/code/session_EXAMPLE\n' > "$OUTSIDE/pr-body.md"
  printf 'Body\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n' > "$OUTSIDE/pr-ok.md" || return 1
  # Copies on main that must not be fast-forwarded: one with a new file, one that diverged.
  for c in dirty-copy diverged-copy; do
    git clone -q "$OWNER" "$T/$c" && "${G[@]}" -C "$T/$c" update-ref refs/remotes/origin/main \
      "$("${G[@]}" -C "$T/$c" commit-tree -p HEAD -m upstream 'HEAD^{tree}')" || return 1
  done
  touch "$T/dirty-copy/new.txt" && "${G[@]}" -C "$T/diverged-copy" commit -q --allow-empty -m local || return 1
  # Copies exactly at origin/main (for the install rows): one clean, one with a new file.
  git clone -q "$OWNER" "$T/synced-copy" && git clone -q "$OWNER" "$T/dirty-synced" && touch "$T/dirty-synced/new.txt" || return 1
  # Projects whose main checkout is not on main: one on another branch (with a nested job), one detached.
  git clone -q "$OWNER" "$T/branch-owner" && "${G[@]}" -C "$T/branch-owner" checkout -q -b dev || return 1
  "${G[@]}" -C "$T/branch-owner" worktree add -q -b work/j "$T/branch-owner/.claude/worktrees/j" 2>/dev/null || return 1
  git clone -q "$OWNER" "$T/detached-owner" && "${G[@]}" -C "$T/detached-owner" checkout -q --detach || return 1
  # A dev server answering on the served job's port (stopped by the trap).
  local pf; pf="$("${G[@]}" -C "$JOBS/served" rev-parse --absolute-git-dir)/harness-port"
  node -e 'const s=require("http").createServer((q,r)=>r.end()).listen(0,()=>
    require("fs").writeFileSync(process.argv[1],String(s.address().port)))' "$pf" & SERVER=$! && disown "$SERVER"
  for _ in $(seq 50); do [ -s "$pf" ] && break; sleep 0.1; done
  [ -s "$pf" ] || return 1
  # The guard beside an end-work.mjs that throws on import.
  mkdir -p "$T/broken" && cp "$GUARD" "$T/broken/guard.mjs" || return 1
  echo 'throw new Error("simulated broken import");' > "$T/broken/end-work.mjs"
}
setup || { echo "guard-check: could not build the temp checkouts in $T"; exit 1; }

mismatch=0
printf '| %-7s | %-7s | %-12s | %-5s | %s\n' expect got tool where "call"
printf '|---------|---------|--------------|-------|------\n'
row() { # row <allow|block> <tool> <owner|job|outside|other folder in $T> <command or file path>
  # The session's project is the owner's copy unless ROW_PROJECT names another folder in $T.
  local expect=$1 tool=$2 where=$3 value=$4 cwd key=command
  case $where in owner) cwd=$OWNER ;; job) cwd=$JOB ;; outside) cwd=$OUTSIDE ;; *) cwd=$T/$where ;; esac
  [ "$tool" = Bash ] || { key=file_path; value="$cwd/$value"; }
  [ "$tool" = NotebookEdit ] && key=notebook_path
  local input; input=$(node -e 'const [t,k,v,c]=process.argv.slice(1);process.stdout.write(JSON.stringify({tool_name:t,tool_input:{[k]:v},cwd:c}))' "$tool" "$key" "$value" "$cwd")
  local project=$OWNER; [ -n "${ROW_PROJECT:-}" ] && project=$T/$ROW_PROJECT
  local why; why=$(printf '%s' "$input" | CLAUDE_PROJECT_DIR=$project node "${ROW_GUARD:-$GUARD}" 2>&1 >/dev/null); local code=$?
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
row allow Bash job   'git merge origin/main'
row allow Bash job   'git checkout -b work/other'
row allow Bash job   'git stash list'
row allow Bash job   'git branch --show-current'
row allow Bash job   "$PNPM add -D some-package"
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
row block Bash owner "$PNPM install"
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
row block Bash job 'git push origin hotfix'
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

# --- File-changing shell commands aimed at the owner's copy are refused; read-only ones pass.
row allow Bash owner 'git status --short > /dev/null 2>&1'
row allow Bash owner 'git log --oneline -3 2>/dev/null | head -3'
row allow Bash owner 'git diff > ../outside/diff.txt'
row allow Bash owner 'cat package.json | grep version; ls -la; sed -n 1,5p README.md'
row allow Bash owner 'git ls-files | xargs grep -l TODO'
row allow Bash owner 'cp package.json ../outside/ && mkdir -p ../outside/scratch'
row allow Bash owner "$PNPM --filter app list"
row allow Bash owner "$PNPM --dir=.claude/worktrees/selftest install"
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
row block Bash owner "$PNPM test:run --update"
row block Bash owner "$PNPM lint --fix"

# --- More gaps closed: full paths, wrappers, gh flags, GraphQL merges, refs, xargs, pnpm options.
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
row block Bash owner "$PNPM --filter app add lodash"
row block Bash job   "$PNPM --dir=../../.. install"
row allow Bash job   'git update-ref refs/heads/work/selftest HEAD'
row allow Bash job   'gh --repo o/r pr view 12'

# --- Heredoc bodies are data: a commit message line that reads like a command doesn't trip it.
row allow Bash job   $'git commit -F - <<\'EOF\'\ngit push origin main\nEOF'
row allow Bash job   $'git commit -m "$(cat <<\'EOF\'\nSay "hi" first\ngit push origin main\nEOF\n)"'
row block Bash job   $'git commit -F - <<\'EOF\'\nmessage\nEOF\ngit push origin main'

# --- No session links in commit messages or pull requests; other attribution lines pass.
row allow Bash job   $'git commit -m "$(cat <<\'EOF\'\nLearners can now tidy\n\nCo-Authored-By: Claude <noreply@anthropic.com>\nEOF\n)"'
row block Bash job   $'git commit -m "$(cat <<\'EOF\'\nLearners can now tidy\n\nClaude-Session: https://claude.ai/code/session_EXAMPLE\nEOF\n)"'
row block Bash job   'git commit -am "Tidy https://claude.ai/code/session_EXAMPLE"'
row block Bash job   'gh pr create --base main --head work/selftest --title t --body-file ../../../../outside/pr-body.md'
row allow Bash job   'gh pr create --base main --head work/selftest --title t --body-file ../../../../outside/pr-ok.md'
row block Bash job   $'gh pr edit 12 --body-file - <<\'EOF\'\nBody\nhttps://claude.ai/code/session_EXAMPLE\nEOF'
row allow Bash job   "grep -rn 'claude.ai/code/session' CLAUDE.md && git commit -m 'Rule: no session links'"

# --- Processes are stopped by the pid you started (or servers.mjs), never by name or port.
row allow Bash job   'kill 12345'
row allow Bash job   'kill -TERM 12345 12346 2>/dev/null; sleep 1'
row allow Bash job   'node harness/verify/servers.mjs stop /tmp/scratch/me'
row allow Bash job   'lsof -nP -iTCP -sTCP:LISTEN; lsof -ti:5173; pgrep -l node'
row allow Bash job   'kill -l'
row block Bash job   'pkill -f vite'
row block Bash job   'killall node'
row block Bash job   'kill -9 -1'
row block Bash job   'kill -- -1'
row block Bash job   'kill 0'
row block Bash job   'kill $(lsof -ti:5173)'
row block Bash job   'lsof -ti tcp:5173 | xargs kill -9'
row block Bash job   'kill $(pgrep -f vite)'
row block Bash job   'pgrep -f "Google Chrome" | xargs kill'
row block Bash job   'bash -c "pkill node"'

# --- Job worktrees nested in the owner's copy (.claude/worktrees/<slug>) are judged by their own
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
row allow Bash owner "$PNPM --dir .claude/worktrees/selftest lint --fix"
row block Bash owner "$PNPM --dir . lint --fix"
row block Bash job   'rm -rf ../done'
row block Bash owner 'git worktree remove .claude/worktrees/served'

# --- The owner's copy may be fast-forwarded to origin/main, only when clean and behind.
row allow Bash owner 'git merge --ff-only --no-overwrite-ignore origin/main'
row allow Bash job   'git -C ../../.. merge --no-overwrite-ignore --ff-only origin/main'
row block Bash outside 'git -C ../dirty-copy merge --ff-only --no-overwrite-ignore origin/main'
row block Bash outside 'git -C ../diverged-copy merge --ff-only --no-overwrite-ignore origin/main'
row block Bash owner 'git merge --ff-only origin/main'
row block Bash owner 'git merge origin/main'
row block Bash owner 'git merge --ff-only work/selftest'
row block Bash owner 'git merge --ff-only --no-verify origin/main'
row block Bash owner 'git pull --ff-only'
row block Bash owner 'git reset origin/main'
row block Bash owner 'git reset --hard origin/main'

# --- After the fast-forward, one frozen-lockfile install in a clean copy exactly at origin/main.
row allow Bash synced-copy "$PNPM install --frozen-lockfile"
row allow Bash outside "$PNPM --dir ../synced-copy install --frozen-lockfile"
row block Bash dirty-synced "$PNPM install --frozen-lockfile"
row block Bash owner "$PNPM install --frozen-lockfile"
row block Bash synced-copy "$PNPM install"
row block Bash synced-copy "$PNPM install --frozen-lockfile --force"
row block Bash synced-copy 'npx -y pnpm@other install --frozen-lockfile'
row block Bash synced-copy "$PNPM add lodash"
row block Bash synced-copy 'npm install --frozen-lockfile'

# --- The project's main checkout is the owner's copy even on another branch or detached.
ROW_PROJECT=branch-owner row block Edit branch-owner 'src/app.ts'
ROW_PROJECT=branch-owner row block Bash branch-owner 'git commit -am "quick fix"'
ROW_PROJECT=branch-owner row block Bash branch-owner 'echo hi > notes.txt'
ROW_PROJECT=branch-owner row allow Bash branch-owner 'git status && git log --oneline -1'
ROW_PROJECT=branch-owner row allow Edit branch-owner '.claude/worktrees/j/src/app.ts'
ROW_PROJECT=branch-owner row allow Bash branch-owner 'cd .claude/worktrees/j && git commit -am "Learners can now"'
ROW_PROJECT=detached-owner row block Write detached-owner 'README.md'
ROW_PROJECT=detached-owner row block Bash detached-owner "$PNPM install"

# --- A broken guard fails closed: with an end-work.mjs that throws, even harmless calls block.
ROW_GUARD="$T/broken/guard.mjs" row block Bash job 'git status'
ROW_GUARD="$T/broken/guard.mjs" row block Edit job 'src/app.ts'

echo
if [ $mismatch -eq 0 ]; then echo "guard-check: all rows match"; else echo "guard-check: MISMATCHES above"; fi
exit $mismatch
