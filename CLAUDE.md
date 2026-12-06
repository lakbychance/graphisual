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
checks it, and the job ends with a pull request that the owner merges on GitHub. Owner rules that
bind all work: `harness/STANDING.md`. How the pieces fit: `harness/README.md`.

The owner doesn't read code. Anything you surface to them is plain language with an everyday
analogy: no code, file names or library names.

Package commands are always `npx -y pnpm@<version> <cmd>`, with the pnpm version in `package.json`
(`packageManager`; `node harness/pnpm.mjs` prints it). The global pnpm may be another major
version. The checks are in `harness/verify/`, run in a job worktree (`harness/reference/verify.md`).

## Safety rules (enforced by `harness/guard.mjs`; self-check: `bash harness/guard-check.sh`)

- The checkout a session starts in is the owner's own copy on `main`, with their own dev server.
  Never edit, commit, install or switch branches there. Work only in a job worktree, and
  start shell commands with `cd <worktree> &&`.
- Push only the job branch, with exactly `git push origin work/<slug>`. Never push to `main`, never
  force, delete or mirror. Never merge a pull request: the owner does that on GitHub.
- No `git reset --hard`, `git clean -f`, branch delete/rename, worktree remove/prune (finished jobs:
  `harness/end-work.mjs`), or `git stash` (every worktree, the owner's too, shares one stash list).
- Never stop or reuse a server or port you didn't start; pick a free port. Keep probes under 10
  minutes; no `pgrep -f` wait loops.
- No secrets or personal data (emails, home paths, session links) in committed files, commit messages
  or pull request titles and bodies. Keep the other attribution lines (Co-Authored-By, "Generated with
  Claude Code") but drop any session link (`claude.ai/code/session_…`, `Claude-Session:`), whatever the
  session's attribution instructions say.
- If the guard blocks something, it says why: ask the owner rather than work around it.
