# The checks (`harness/verify/`)

Read on demand: when running or changing a check. Run everything from inside a job worktree, as
`cd <worktree> && …` or with absolute worktree paths.

- `gate.sh`: the self-checks of the guard (`guard-check.sh`) and of `servers.mjs`
  (`servers-check.sh`), only when `harness/` or `.claude/` differs from `origin/main` (a broken
  guard would lock every session out), own dependencies, lint, unit
  tests, typecheck + production build. Refuses to run on `main`. `own-deps.mjs` fails if the
  worktree has no `node_modules` of its own or the code imports a package missing from it: a job
  nested in the owner's copy could otherwise pick it up from the owner's `node_modules` and pass
  here, then fail on Vercel.
- `serve.sh [port]`: the worktree's dev server, run in the background (default: the job's port
  file, `harness-port` in the worktree's git directory, a free port `new-work.sh` picked; else
  `$PORT`; with neither it stops and asks for one). It discovers landing pages only when it
  starts: restart it after adding one.
- `smoke.mjs [flows.json] [--changed] [--shard k/n] [--no-skip] [--theme <name>]`: every flow in `flows.json` (the
  full smoke suite) in headless Chrome; fails on console errors or missing elements. It first runs
  `site-check.mjs`: when the built website is identical to main's (and the suite's own files,
  `flows.json`, `smoke.mjs`, `browser.mjs`, `site-check.mjs` and `areas.mjs`, are unchanged too), it prints "built site identical to main: smoke skipped"
  and passes; `--no-skip` runs anyway. `--changed` (build rounds) runs only the flows `areas.mjs`
  maps this branch's changed files to, plus a core (app loads, one landing page, one app run) and
  any flow added or changed in `flows.json`, and prints which and why; a file the map doesn't
  cover runs everything. The inspection before each pull request runs the full suite. The full
  run takes many minutes, the one allowed long check: run it in the background and read it when
  it finishes, or as `--shard 1/2` then `--shard 2/2`. If it fails only on page-load timeouts,
  re-run just those flows and list them; any other failure is real. A job may add flows for what
  it builds; removing or weakening one needs the owner's yes.
  `--theme <name>` (a theme's stored value: `light`, `dark`, `blueprint`, `system`, or any theme
  the app's theme list has) runs every flow with that theme saved, in a Chrome with WebGPU on
  (`GPU_ARGS` in `browser.mjs`; a theme may need it, `src/theme/needs.ts`). It first opens the app
  once with the theme saved and waits up to 15 s for the app to show it (`data-theme` on the page,
  and the theme has colours of its own); if it never does (this browser can't show it, or no theme
  has that name) the run stops at once and fails, no flow run. Each page then opens as a returning
  visitor's: seeded with what the app kept in storage on that first visit. Every flow fails whose
  app page ends in another theme ("theme not applied"). Without `--theme`: Paper, as always, with
  none of this. A flow may carry `"inTheme": { "<theme>": { …fields } }`: with that `--theme`, the
  fields given (`path`, `actions`, `expect`, `expectText`) replace the flow's own. Only for a theme
  whose own layout legitimately puts things elsewhere (its bars' heights move a fit by a pixel, its
  menus sit closer to their button); each states that theme's exact numbers, as strict as the
  flow's own, which stay Paper's (and every theme's without an entry).
- `site-check.mjs`: is the built website byte-for-byte identical to `origin/main`'s? Builds both
  (`vite build` as a Vercel production and a preview deploy) in the OS temp folder, main from
  `git archive` with this worktree's packages, and compares a hash of every built file; a change
  to hosting or package files (`vercel.json`, `package.json`, the lockfile) counts as changed
  without building. About 20 s the first time, instant when cached. Exit 0 identical, 1 changed.
- `areas.mjs`: the map from source folders and files to flow groups (a flow's name before ":")
  for `--changed`. Add an entry when a part of the app has its own flows.
- `shots.mjs <label> [moments.json]`: screenshots in 3 themes × desktop and phone, into
  `<OS temp folder>/graphisual-harness/<worktree-name>/shots/<label>/` (printed at start and end).
- `test-report.mjs`: every test added or removed since the branch left `origin/main` (or `main`
  when there is no `origin/main`), for the inspector to judge against `TESTING.md`.
- `servers.mjs <list|stop|check> [--all] [folder …]`: servers (anything listening on a TCP port)
  and test browsers (headless or automation-flagged) run from the given folders (default: this
  worktree). `list` shows each with pid, port, age and folder, marking the job's dev server (the
  port file); `stop` stops their process trees (TERM, then KILL after 3 s) and waits, keeping the
  dev server unless `--all`; `check` exits 1 if anything but the dev server is left. A process
  belongs to a folder by its working directory, or by descending from a process that does; never
  by port or name alone. Never stopped: the owner's copy's processes, other jobs', Claude Code
  sessions, anything in a terminal window. Folders must be a job worktree or an agent's own scratch
  subfolder in the OS temp folder: `/`, home, the OS temp folder itself, a session's shared
  scratchpad and Claude's temp folders above it, and the owner's copy are refused (exit 2), stopping
  nothing; without `ps` and `lsof` it says so (exit 3). Self-check: `servers-check.sh`.
- `preview-url.sh`: the Vercel preview for the worktree's pushed commit; with none, "none" and the
  job's dev-server links (this computer, and another device on the same network).

The browser checks drive Google Chrome through `playwright-core` (a dev dependency), wherever
Playwright finds it installed; without Chrome they download Playwright's headless Chromium once
into its cache in the home folder. They test `$BASE` if set; else the worktree's own port file,
which wins over a stray exported `$PORT` so a check never tests another job's server; else
`$PORT`; with none of these they stop and say so.

No check writes into the worktree: `gate.sh` logs to `mktemp`, `guard-check.sh` builds its
test repos in the temp folder, `site-check.mjs` builds and caches there, and the rest only read.
Build output and `node_modules` are the app's own. Keep scratch and logs out of the repo too.

Habits: keep each probe under 10 minutes, one page at a time; never wait with a `pgrep -f` loop
(when a background command finishes, read its output); stop what you start when its check ends
(`servers.mjs stop <your own scratch subfolder>`, never the scratchpad itself), never by name or
port.
