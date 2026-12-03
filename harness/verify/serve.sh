#!/usr/bin/env bash
# Starts this worktree's dev server (run it in the background). Exits at once if something already
# answers on the port.
# Usage: bash harness/verify/serve.sh [port]
# Port: the argument, else $PORT, else the job's port (harness/.port, written by new-work.sh), else 3100.
APP="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)" || exit 1
PORT="${1:-${PORT:-$(cat "$APP/harness/.port" 2>/dev/null || echo 3100)}}"
case "$(git -C "$APP" branch --show-current)" in
  main|master) echo "serve: $APP is the owner's own copy on main (their dev server is theirs). Use a job worktree."; exit 1 ;;
esac
if curl -s -o /dev/null "http://localhost:$PORT/"; then echo "dev server already up on $PORT"; exit 0; fi
echo "serving $APP on http://localhost:$PORT/"
cd "$APP" && exec npx -y pnpm@10.18.1 exec vite --host --port "$PORT" --strictPort
