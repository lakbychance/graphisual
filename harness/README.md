# Graphisual harness

How Claude works on Graphisual: every change, big or small, is a **job**. Claude acts as a site
manager. It hands each task to a builder, has a separate inspector check it, runs the checks, and
only asks you the decisions that are yours, as yes/no questions with an everyday analogy. Nothing in
this folder ships with the app.

## Your part (the owner)

1. **Say what you want**, in your own words, in a Claude Code session opened in the repo: "Add …",
   "Remove the … button", "Fix …". You don't need to mention any of the machinery; `CLAUDE.md` sends
   the session to the `/work` skill.
2. **Answer questions** when they arrive. Each is a yes/no with an analogy, and says what you'll see
   with each answer. Questions about anything you'd *see* always wait for you. Questions you'd never
   see (naming, internals) get Claude's recommendation if you don't answer, logged as *assumed* in
   the job's `DECISIONS.md` and listed in the pull request so you can reverse them.
3. **Try the preview** link Claude sends (a Vercel preview of the job's branch) on the screens it
   names.
4. **Merge the pull request** on GitHub when you're happy. Claude opens it and sends you the link;
   it can't merge it. After merging, you can remove the job's folder:
   `git worktree remove ../graphisual-work-<slug>` (agents aren't allowed to). Now and then, run
   `git pull` in your own checkout: sessions read `CLAUDE.md` and the harness from it, and agents
   never pull there.

## How it fits together

```
graphisual/                    your checkout on main (dev server :3000): sessions start here, read only
graphisual-work-<slug>/        one git worktree per job, branch work/<slug>, its own dev-server port
```

- **`CLAUDE.md`** (repo root): the short brief every session reads.
- **`.claude/skills/work/SKILL.md`**: the loop. Size the job → make its worktree → for each task:
  builder → gate → fresh inspector → commit and push `work/<slug>` → record → ask you only what's
  yours → pull request.
- **`.claude/agents/`**: `builder` (builds one task, never commits) and `inspector` (read-only;
  judges the change itself, never the builder's account of it; grades findings (a) common or
  visible, which fail the task, (b) rare corner cases and (c) polish, which are listed for you).
- **`.claude/settings.json`** + **`harness/guard.mjs`**: permissions and the guard that runs before
  every command and file edit. It blocks pushes other than `git push origin work/<slug>`, merging
  pull requests and destructive git commands, and treats **any checkout on `main` as your own
  copy**: no edits, commits, installs or file-changing commands there (D122). Details, its limits
  and known rough edges: `harness/reference/guard.md`. `bash harness/guard-check.sh` proves it
  against a table of allowed and blocked calls.
- **`harness/new-work.sh <slug> [small|large]`**: starts a job. Fetches `origin/main`, creates
  `../graphisual-work-<slug>` on branch `work/<slug>`, installs dependencies, picks a free port (never
  3000, 3100, 5197 or 5198; saved as `harness-port` in the worktree's own git directory, not in its
  files) and, for large jobs, scaffolds the records with `harness/job-records.sh`. Nothing the
  harness writes per run (screenshots, scratch, logs) lands in the repo: it goes to the OS temp
  folder, `${TMPDIR:-/tmp}/graphisual-harness/<worktree-name>/` (D127).
- **`harness/verify/`**: the checks, run from inside a job worktree: `gate.sh` (lint, unit tests,
  typecheck + build), `serve.sh` (dev server), `smoke.mjs` (every flow in headless Chrome, 348 page
  loads, about 13–17 minutes; **every job keeps all of it passing, D121**), `shots.mjs`
  (screenshots in 3 themes × desktop and phone), `test-report.mjs` (tests added or removed) and
  `preview-url.sh` (the Vercel preview). Usage: `harness/reference/verify.md`.
- **`harness/reference/`**: detail the skill reads only when needed: asking you questions and
  checkpoints (`asking.md`), git and pull requests (`git.md`), the checks (`verify.md`), previews and
  lab routes (`visual-review.md`), the guard (`guard.md`).
- **Records**:
  - `STANDING.md`: the rules from your past decisions that still bind all work, one line each with
    its decision number. Sessions read this instead of the full history (D126).
  - `PRINCIPLES.md`: what Graphisual is for and the taste to keep. `TESTING.md`: the only kinds of
    tests allowed.
  - `BACKLOG.md`: follow-ups you agreed to leave for later; empty until you add one (D124).
  - `work/<date>-<slug>/`: one folder per large job (a small job gets one only if it spans
    sessions): `STATUS.md` (a short resume card a new session continues from), `DECISIONS.md` (that
    job's decisions, numbered on from the last D-number) and `PLAN.md`. At the end of a job, decisions that outlive it move into
    `STANDING.md`.
  - `work/2026-11-rework/`: the first job, the learning rework, kept as history, including the full
    decision log D1–D127 (`DECISIONS.md`). Sessions search it only when a question touches it.

## Two job sizes (D120)

- **Small** (a bug fix, wording, removing a button): one builder, the gate and full smoke, one
  inspector, commit, pull request. Questions only for visual choices. No plan document.
- **Large** (new features, several tasks): a plan with phases and acceptance criteria that you
  approve, a checkpoint with a preview link after each phase, decisions logged as they come.

If it's unclear which, Claude asks you.

## One-time setup on a computer

- Google Chrome installed (the browser checks drive it).
- The first session in the repo asks you to trust the folder: accept it, or the permissions and the
  guard are ignored.
- Job folders sit beside the repo. So that sessions can open them without asking each time, copy
  `harness/settings.local.example.json` to `.claude/settings.local.json` (gitignored) yourself (the
  guard keeps Claude out of your own copy). It adds the repo's parent folder as a working
  directory. To allow only specific jobs instead, list their folders there, or run
  `/add-dir ../graphisual-work-<slug>` in the session when Claude asks.
- **Recommended: protect `main` on GitHub** (Settings → Branches → a branch protection rule or
  ruleset for `main`: require a pull request, block force pushes and deletion). The guard only
  stops agents on this computer; branch protection is the real backstop, for everyone.
- To switch the guard off on your own machine (not recommended), set `"disableAllHooks": true` in
  `.claude/settings.local.json`.

## Limits of the guard

It is a seatbelt that reads each command before it runs, not a sandbox: it can't see inside
scripts, aliases or commands built from variables. What it can't see, and its known rough edges,
are listed in `harness/reference/guard.md`. Branch protection on GitHub (above) covers the rest.

## Compatibility notes

- The guard also allows `git push origin rework`, the branch of the 2026-11 rework, so that job can
  finish from its own worktree (`graphisual-rework/`, dev server 3100, which is why 3100 is the
  default port for a worktree without a port file).
