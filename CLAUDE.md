# Graphisual

An interactive graph editor and algorithm visualiser you learn with: draw a graph, then watch,
predict or run an algorithm yourself step by step, with a narrated Notebook. Prerendered landing
pages (`/algorithm/<id>`) teach each algorithm. React 19 + React Compiler, TypeScript, Vite,
Zustand, Tailwind v4, ui-sdk primitives (`src/components/ui-sdk/`), token-only themes
(`src/theme/tokens.css`). See `README.md` for the architecture.

## How to work here

**For any feature, removal or code change, use the `/work` skill
(`.claude/skills/work/SKILL.md`).** You are the site manager: each job gets its own git worktree
and branch (`harness/new-work.sh`), each task goes to the `builder` agent, a fresh `inspector` agent
checks it, and the job ends with a pull request that the owner merges on GitHub. How the pieces fit:
`harness/README.md`. Owner decisions: `harness/DECISIONS.md`. Taste and test rules:
`harness/PRINCIPLES.md`, `harness/TESTING.md`.

The owner reviews from a phone and doesn't read code. Anything you surface to them is plain
language with an everyday analogy: no code, file names or library names.

## Running it

Package commands are always `npx -y pnpm@10.18.1 <cmd>` (the global pnpm is the wrong major
version). In a job worktree:

- dev server: `bash harness/verify/serve.sh` (in the background; port from `harness/.port`)
- gate (lint, unit tests, typecheck + build): `bash harness/verify/gate.sh`
- browser smoke, all flows (needs the dev server): `node harness/verify/smoke.mjs`; the one
  allowed long check (about 13–17 min): run it in the background, or in halves with `--shard 1/2`
  and `--shard 2/2`
- screenshots: `node harness/verify/shots.mjs <label> [moments.json]` → `harness/shots/<label>/`

## Safety rules (enforced by `harness/guard.mjs`; self-check: `bash harness/guard-check.sh`)

- The checkout a session starts in is the owner's own copy on `main`, with their dev server on port
  3000. Never edit, commit, install or switch branches there. Work only in a job worktree, and
  start shell commands with `cd <worktree> &&`.
- Push only the job branch, with exactly `git push origin work/<slug>`. Never push to `main`, never
  force, delete or mirror. Never merge a pull request: the owner does that on GitHub.
- No `git reset --hard`, `git clean -f`, branch delete/rename, worktree remove/prune, or
  `git stash` (one stash list is shared by every worktree, the owner's included).
- Leave ports 3000, 5197 and 5198 alone. Keep probes under 10 minutes; no `pgrep -f` wait loops.
- No secrets or personal data (emails, home paths, session links) in committed files.
- If the guard blocks something, it says why: ask the owner rather than work around it.
