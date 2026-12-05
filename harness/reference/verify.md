# The checks (`harness/verify/`)

Read on demand: when running or changing a check. Run everything from inside a job worktree, as
`cd <worktree> && …` or with absolute worktree paths.

- `gate.sh`: the guard's self-check (`guard-check.sh`, only when `harness/` or `.claude/` differs
  from `origin/main`: a broken guard would lock every session out), own dependencies, lint, unit
  tests, typecheck + production build. Refuses to run on `main`. `own-deps.mjs` fails if the
  worktree has no `node_modules` of its own or the code imports a package missing from it: a job
  nested in the owner's copy could otherwise pick it up from the owner's `node_modules` and pass
  here, then fail on Vercel.
- `serve.sh [port]`: the worktree's dev server, run in the background (default: the job's port
  file, `harness-port` in the worktree's git directory, a free port `new-work.sh` picked; else
  `$PORT`; with neither it stops and asks for one). It discovers landing pages only when it
  starts: restart it after adding one.
- `smoke.mjs [flows.json] [--shard k/n]`: every flow in `flows.json` (the full smoke suite) in
  headless Chrome; fails on console errors or missing elements. Every job keeps all of it passing.
  The full run takes many minutes, the one allowed long check: run it in the background and
  read it when it finishes, or as `--shard 1/2` then `--shard 2/2`. If it fails only on page-load
  timeouts, re-run just those flows and list them; any other failure is real. A job may add flows
  for what it builds; removing or weakening one needs the owner's yes.
- `shots.mjs <label> [moments.json]`: screenshots in 3 themes × desktop and phone, into
  `<OS temp folder>/graphisual-harness/<worktree-name>/shots/<label>/` (printed at start and end).
- `test-report.mjs`: every test added or removed since the branch left `origin/main` (or `main`
  when there is no `origin/main`), for the inspector to judge against `TESTING.md`.
- `preview-url.sh`: the Vercel preview for the worktree's pushed commit; with none, "none" and the
  job's dev-server links (this computer, and another device on the same network).

The browser checks drive Google Chrome through `playwright-core` (a dev dependency), wherever
Playwright finds it installed; without Chrome they download Playwright's headless Chromium once
into its cache in the home folder. They test `$BASE` if set; else the worktree's own port file,
which wins over a stray exported `$PORT` so a check never tests another job's server; else
`$PORT`; with none of these they stop and say so.

No check writes into the worktree: `gate.sh` logs to `mktemp`, `guard-check.sh` builds its
test repos in the temp folder, and the rest only read. Build output and `node_modules` are the
app's own. Keep scratch and logs out of the repo too.

Habits: keep each probe under 10 minutes, one page at a time; never wait with a `pgrep -f` loop
(when a background command finishes, read its output).
