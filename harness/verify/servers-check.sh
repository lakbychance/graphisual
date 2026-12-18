#!/usr/bin/env bash
# Self-check for harness/verify/servers.mjs: starts dummy servers and a headless test browser in
# throwaway folders (never the real ones) and checks that list/stop/check find and stop exactly the
# right ones. Everything lives in a temp folder:
#   in/      a node server, a vite-preview-like tree (launcher → server → worker, the worker's own
#            folder elsewhere) and a headless browser started by a script: all must be stopped
#   out/     a node server outside the roots: never stopped
#   helped/  a server in this folder started by a stand-in Claude Code session's tool helper
#            (session → helper → server): never stopped
#   claude-501/s/1/scratchpad/agent/   a server in an agent's own subfolder of a (stand-in) session
#            scratchpad: stopped there; the scratchpad and the folders above it are refused
#   repo/    a checkout on main with a server (the owner's copy) and job worktrees in
#            repo/.claude/worktrees/{job,other,alias}: job has a dev server (its port file) and one
#            more server; other has a server; alias's port file names out/'s port
# Usage: bash harness/verify/servers-check.sh      Exit 0 only if every row passes.
set -uo pipefail
TOOL="$(cd "$(dirname "$0")" && pwd)/servers.mjs"
WT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
NODE="$(command -v node)"
T=$(mktemp -d "${TMPDIR:-/tmp}/servers-check.XXXXXX") && T=$(cd "$T" && pwd -P)
IN=$T/in OUT=$T/out BIN=$T/bin ELSE=$T/elsewhere REPO=$T/repo PAD=$T/claude-501/s/1/scratchpad HELPED=$T/helped
JOB=$REPO/.claude/worktrees/job OTHER=$REPO/.claude/worktrees/other ALIAS=$REPO/.claude/worktrees/alias
STARTED=()
cleanup() {
  for d in "$IN" "$OUT" "$JOB" "$OTHER" "$PAD/agent"; do [ -d "$d" ] && "$NODE" "$TOOL" stop --all "$d" >/dev/null 2>&1; done
  for p in "${STARTED[@]}" $(cat "$T/pids.helped" 2>/dev/null); do kill "$p" 2>/dev/null; done
  rm -rf "$T"
}
trap cleanup EXIT

setup() {
  mkdir -p "$IN" "$OUT" "$BIN" "$ELSE" "$PAD/agent" "$PAD/other-agent" "$HELPED" || return 1
  # serve.js <port file> [port]: listens, then writes its port.
  cat > "$BIN/serve.js" <<'EOF'
const s = require("http").createServer((q, r) => r.end("ok"));
s.listen(Number(process.argv[3] ?? 0), "127.0.0.1", () => require("fs").writeFileSync(process.argv[2], String(s.address().port)));
EOF
  # tree.js <port file> <pids file> <elsewhere>: a launcher that runs a server, which runs a worker
  # in another folder (like npx → vite → esbuild); the pids file gets all three.
  cat > "$BIN/tree.js" <<'EOF'
const { spawn } = require("child_process"), fs = require("fs");
const [portFile, pidsFile, elsewhere, role] = process.argv.slice(2);
fs.appendFileSync(pidsFile, process.pid + "\n");
if (role === "server") {
  spawn(process.execPath, ["-e", `require("fs").appendFileSync(${JSON.stringify(pidsFile)}, process.pid + "\\n"); setInterval(() => {}, 1e9)`], { cwd: elsewhere, stdio: "ignore" });
  const s = require("http").createServer((q, r) => r.end("ok"));
  s.listen(0, "127.0.0.1", () => setTimeout(() => fs.writeFileSync(portFile, String(s.address().port)), 300));
} else {
  spawn(process.execPath, [__filename, portFile, pidsFile, elsewhere, "server"], { stdio: "ignore" });
  setInterval(() => {}, 1e9);
}
EOF
  # browser.mjs <worktree> <ready file>: a test browser launched the way the browser checks do.
  cat > "$BIN/browser.mjs" <<'EOF'
const [wt, ready] = process.argv.slice(2);
const { launch } = await import(wt + "/harness/verify/browser.mjs");
await launch();
(await import("node:fs")).writeFileSync(ready, "1");
setInterval(() => {}, 1e9);
EOF
  # session.js <role> …: run as "claude" (a stand-in session), it starts a helper (not a shell),
  # which starts a server in helped/; the pids file gets helper and server.
  cat > "$BIN/session.js" <<'EOF'
const { spawn } = require("child_process"), fs = require("fs");
const [role, portFile, pidsFile, dir] = process.argv.slice(2);
if (role === "session") spawn(process.execPath, [__filename, "helper", portFile, pidsFile, dir], { stdio: "ignore" });
if (role === "helper") {
  fs.appendFileSync(pidsFile, process.pid + "\n");
  const c = spawn(process.execPath, [__dirname + "/serve.js", portFile], { cwd: dir, stdio: "ignore" });
  fs.appendFileSync(pidsFile, c.pid + "\n");
}
setInterval(() => {}, 1e9);
EOF
  ln -s "$NODE" "$BIN/claude" || return 1
  local G=(git -c user.name=servers-check -c user.email=servers-check@localhost -C "$REPO")
  git init -q "$REPO" && "${G[@]}" symbolic-ref HEAD refs/heads/main && echo ".claude/worktrees/" > "$REPO/.gitignore" || return 1
  "${G[@]}" add .gitignore && "${G[@]}" commit -q -m init || return 1
  for w in job other alias; do "${G[@]}" worktree add -q -b "work/$w" "$REPO/.claude/worktrees/$w" 2>/dev/null || return 1; done
  start() { (cd "$1" && exec "$NODE" "${@:2}") & STARTED+=($!); disown $!; }
  start "$IN" "$BIN/serve.js" "$T/port.in"
  start "$IN" "$BIN/tree.js" "$T/port.tree" "$T/pids.tree" "$ELSE"
  start "$IN" "$BIN/browser.mjs" "$WT" "$T/ready.browser"; BROWSER_SCRIPT=$!
  start "$OUT" "$BIN/serve.js" "$T/port.out"
  start "$JOB" "$BIN/serve.js" "$T/port.dev"
  start "$JOB" "$BIN/serve.js" "$T/port.jobx"
  start "$OTHER" "$BIN/serve.js" "$T/port.other"
  start "$REPO" "$BIN/serve.js" "$T/port.owner"
  start "$PAD/agent" "$BIN/serve.js" "$T/port.agent"
  (cd "$T" && exec "$BIN/claude" "$BIN/session.js" session "$T/port.helped" "$T/pids.helped" "$HELPED") & STARTED+=($!); disown $!
  start "$PAD/other-agent" "$BIN/serve.js" "$T/port.otheragent"
  for _ in $(seq 300); do
    local ready=1
    for f in port.in port.tree port.out port.dev port.jobx port.other port.owner port.agent port.otheragent port.helped ready.browser; do [ -s "$T/$f" ] || ready=0; done
    [ $ready = 1 ] && break; sleep 0.1
  done
  [ $ready = 1 ] || return 1
  cp "$T/port.dev" "$("${G[@]}" -C "$JOB" rev-parse --absolute-git-dir)/harness-port"
  cp "$T/port.out" "$("${G[@]}" -C "$ALIAS" rev-parse --absolute-git-dir)/harness-port"
}
setup || { echo "servers-check: could not start the dummy servers in $T"; exit 1; }

pid_on() { lsof -n -P -t -iTCP:"$(cat "$T/port.$1")" -sTCP:LISTEN 2>/dev/null | head -1; }
descendants() { local p; for p in $(ps -A -o pid=,ppid= | awk -v pp="$1" '$2 == pp { print $1 }'); do echo "$p"; descendants "$p"; done; }
up() { [ -n "$1" ] && ps -o stat= -p "$1" 2>/dev/null | grep -qv '^Z'; }
all_down() { local p; for p in "$@"; do up "$p" && return 1; done; return 0; }
OUT_PID=$(pid_on out) DEV_PID=$(pid_on dev) JOBX_PID=$(pid_on jobx) OTHER_PID=$(pid_on other) OWNER_PID=$(pid_on owner)
AGENT_PID=$(pid_on agent) OTHERAGENT_PID=$(pid_on otheragent) HELPED_PID=$(pid_on helped)
IN_PIDS=("$(pid_on in)" $(cat "$T/pids.tree") "$BROWSER_SCRIPT" $(descendants "$BROWSER_SCRIPT"))

fails=0
row() { # row <description> <command…>: passes when the command succeeds
  local what=$1; shift
  if "$@" >/dev/null 2>&1; then printf '| pass | %s\n' "$what"; else printf '| FAIL | %s\n' "$what"; fails=1; fi
}
has() { grep -q -- "$2" <<<"$1"; }
lacks() { ! grep -q -- "$2" <<<"$1"; }
refused() { [ "$1" -eq 2 ] && up "$OUT_PID"; }
uninspectable() { [ "$1" -eq 3 ] && has "$2" "cannot inspect" && up "$OUT_PID"; }
run() { "$NODE" "$TOOL" "$@" 2>&1; }

printf '| row  | check\n|------|------\n'
L=$(run list "$IN")
row "list in/: the node server's port"                         has "$L" "port $(cat "$T/port.in")"
row "list in/: the tree's server port"                         has "$L" "port $(cat "$T/port.tree")"
row "list in/: the test browser"                               has "$L" "test browser"
row "list in/: nothing from out/"                              lacks "$L" "port $(cat "$T/port.out")"
row "list out/: its server is visible to the tool"             has "$(run list "$OUT")" "port $(cat "$T/port.out")"
row "the browser has helper processes to stop as well"         test "${#IN_PIDS[@]}" -ge 7
start=$SECONDS; run stop "$IN" >/dev/null; code=$?; took=$((SECONDS - start))
row "stop in/: exit 0"                                         test "$code" -eq 0
row "stop in/: done within 10 s (took ${took}s)"               test "$took" -le 10
row "stop in/: every process gone (${#IN_PIDS[@]}, children and the worker elsewhere included)" all_down "${IN_PIDS[@]}"
row "stop in/: out/'s server still running"                    up "$OUT_PID"
row "check in/: exit 0 afterwards"                             run check "$IN"
row "stop in/ again: nothing to stop"                          has "$(run stop "$IN")" "nothing to stop"
row "list job: marks the dev server"                           has "$(run list "$JOB")" "port $(cat "$T/port.dev").*the job's dev server"
run stop "$JOB" >/dev/null
row "stop job: its other server gone"                          all_down "$JOBX_PID"
row "stop job: its dev server kept (no --all)"                 up "$DEV_PID"
row "check job: exit 0 with only the dev server left"          run check "$JOB"
run stop --all "$ALIAS" >/dev/null
row "stop --all alias (port file = out/'s port): out/ kept"    up "$OUT_PID"
run stop --all "$JOB" >/dev/null
row "stop --all job: its dev server gone"                      all_down "$DEV_PID"
row "stop --all job: the other job's server kept"              up "$OTHER_PID"
row "stop --all job: the owner's copy's server kept"           up "$OWNER_PID"
run stop --all "$HELPED" >/dev/null
row "stop --all helped/: a Claude session helper's server kept" up "$HELPED_PID"
# Refusals are checked with `check`, which validates roots exactly as `stop` does but never stops
# anything; `stop` itself is tried only on a refused throwaway root.
for bad in / "$HOME" "$("$NODE" -p 'require("os").tmpdir()')" /tmp "$REPO/.claude/worktrees" "$T" "$T/claude-501" "$T/claude-501/s/1" "$PAD"; do
  run check "$OUT" "$bad" >/dev/null; code=$?
  row "refuses root $bad (exit 2)"                             test "$code" -eq 2
done
run stop "$OUT" "$REPO" >/dev/null; code=$?
row "stop with a refused root (the owner's copy) stops nothing" refused "$code"
row "check scratchpad/agent: its own server is seen (exit 1)"  bash -c "'$NODE' '$TOOL' check '$PAD/agent' >/dev/null; [ \$? -eq 1 ]"
run stop "$PAD/agent" >/dev/null
row "stop scratchpad/agent: its server gone"                   all_down "$AGENT_PID"
row "stop scratchpad/agent: the other agent's server kept"     up "$OTHERAGENT_PID"
o=$(PATH=/nonexistent "$NODE" "$TOOL" stop "$OUT" 2>&1); code=$?
row "no ps/lsof: says so, exit 3, stops nothing"               uninspectable "$code" "$o"

echo
if [ $fails -eq 0 ]; then echo "servers-check: all rows pass"; else echo "servers-check: FAILURES above ($T)"; fi
exit $fails
