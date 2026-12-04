# The checks (`harness/verify/`)

Read on demand: when running or changing a check. Run everything from inside a job worktree, as
`cd <worktree> && …` or with absolute worktree paths.

- `gate.sh`: lint, unit tests, typecheck + production build. Refuses to run on `main`.
- `serve.sh [port]`: the worktree's dev server, run in the background (default: the job's port
  file, `harness-port` in the worktree's git directory; else `$PORT`; else 3100). It discovers landing pages only when it starts: restart it after adding one.
- `smoke.mjs [flows.json] [--shard k/n]`: every flow in `flows.json` (348 page loads) in headless
  Chrome; fails on console errors or missing elements. Every job keeps all of it passing (D121).
  The full run takes about 13–17 minutes, the one allowed long check: run it in the background and
  read it when it finishes, or as `--shard 1/2` then `--shard 2/2`. If it fails only on page-load
  timeouts, re-run just those flows and list them; any other failure is real. A job may add flows
  for what it builds; removing or weakening one needs the owner's yes.
- `shots.mjs <label> [moments.json]`: screenshots in 3 themes × desktop and phone, into
  `${TMPDIR:-/tmp}/graphisual-harness/<worktree-name>/shots/<label>/` (printed at start and end).
- `test-report.mjs`: every test added or removed since the branch left `origin/main`, for the
  inspector to judge against `TESTING.md`.
- `preview-url.sh`: the Vercel preview for the worktree's pushed commit.

The browser checks drive Google Chrome through `playwright-core` (a dev dependency); without
Chrome they download Playwright's headless Chromium once into its cache in the home folder.
They test `$BASE` if set; else the worktree's own port file, which wins over a stray
exported `$PORT` so a check never tests another job's server; else `$PORT`; else 3100.

No check writes into the worktree (D127): `gate.sh` logs to `mktemp`, `guard-check.sh` builds its
test repos in the temp folder, and the rest only read. Build output and `node_modules` are the
app's own. Keep scratch and logs out of the repo too.

Habits: keep each probe under 10 minutes, one page at a time; never wait with a `pgrep -f` loop
(when a background command finishes, read its output).
