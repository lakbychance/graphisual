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
3. **Try the preview** link Claude sends (a Vercel preview of the job's branch, or the job's own
   dev server when there is none) on the screens it names, whenever a change is something you'd
   see, and answer "Looks right?". The pull request waits for that answer.
4. **Merge the pull request** on GitHub when you're happy. Claude opens it and sends you the link;
   it can't merge it. Claude tidies the job's folder away afterwards.

That's all: there is nothing to install, copy or set up by hand. Two things only you can do, once
per computer: say yes when Claude Code first asks whether you trust the folder (without it, the
safety guard doesn't load), and sign in to GitHub (`gh auth login`; Claude tells you if it's needed).

## How it fits together

```
<your checkout>/                          on main, with your own dev server: sessions start
                                          here; agents only fast-forward it when clean and behind
<your checkout>/.claude/worktrees/<slug>/ one git worktree per job (gitignored), branch work/<slug>, its own port
```

- **`CLAUDE.md`** (repo root): the short brief every session reads.
- **`.claude/skills/work/SKILL.md`**: the loop. Size the job → make its worktree → for each task:
  builder → gate → fresh inspector → commit and push `work/<slug>` → record → ask you only what's
  yours → pull request.
- **`.claude/agents/`**: `builder` (builds one task, never commits) and `inspector` (read-only;
  judges the change itself, never the builder's account of it; grades findings as blocks (common
  or visible), which fail the task, rare (corner cases) and polish, which are listed for you).
- **`.claude/settings.json`** + **`harness/guard.mjs`**: permissions and the guard that runs before
  every command and file edit. It blocks pushes other than `git push origin work/<slug>`, merging
  pull requests and destructive git commands, and treats **any checkout on `main` as your own
  copy**: no edits, commits, installs or file-changing commands there. If it breaks, it
  blocks rather than switching off, and says how to repair it; the gate re-checks it whenever it
  changes. GitHub's protection of `main` is the backstop. Details,
  its limits and known rough edges: `harness/reference/guard.md`. `bash harness/guard-check.sh`
  proves it against a table of allowed and blocked calls.
- **`harness/new-work.sh <slug>`** starts a job: its worktree, branch, dependencies and port.
  Sessions then follow the worktree's own copy of the skill, fresh from `origin/main`, even if your
  checkout is older. **`harness/end-work.mjs`** removes a finished job (clean and merged); both
  then fast-forward your checkout if it has no changes of its own and is simply behind (never
  over your ignored files, and reinstalling packages if they changed), and otherwise leave it
  alone and tell you why. `harness/job-records.sh` scaffolds a job's
  records. Details: `harness/reference/git.md`. Nothing the harness writes per run (screenshots,
  scratch, logs) lands in the repo: it goes to the OS temp folder,
  `<OS temp folder>/graphisual-harness/<worktree-name>/`.
- **`harness/verify/`**: the checks, run from inside a job worktree: `gate.sh` (guard self-check
  when the harness changed, own dependencies, lint, unit tests, typecheck + build), `serve.sh` (dev
  server), `smoke.mjs` (every flow in headless Chrome, the full smoke suite, the slowest
  check; **the inspection before each pull request runs all of it**, unless the built website is
  identical to main's; build rounds run only the flows for the parts touched), `site-check.mjs`
  (is the built website identical to main's?), `areas.mjs` (which flows each part of the app
  needs), `shots.mjs` (screenshots in 3 themes × desktop and phone), `test-report.mjs` (tests added
  or removed), `servers.mjs` (lists and stops the servers and test browsers a check left running)
  and `preview-url.sh` (the Vercel preview). Usage: `harness/reference/verify.md`.
- **`harness/reference/`**: detail the skill reads only when needed: asking you questions and
  checkpoints (`asking.md`), git and pull requests (`git.md`), the checks (`verify.md`), previews and
  lab routes (`visual-review.md`), the guard (`guard.md`).
- **Records**:
  - `STANDING.md`: the rules from your past decisions that still bind all work, one line each (new
    ones dated); never facts about one computer or one job. Sessions read this instead of the full
    history.
  - `PRINCIPLES.md`: what Graphisual is for and the taste to keep. `TESTING.md`: the only kinds of
    tests allowed.
  - `BACKLOG.md`: follow-ups you agreed to leave for later; empty until you add one.
  - `work/<date>-<slug>/`: one folder per large job (a small job gets one only if it spans
    sessions): `STATUS.md` (a short resume card a new session continues from), `DECISIONS.md` (that
    job's decisions, as dated one-line entries) and `PLAN.md`. At the end of a job, decisions that outlive it move into
    `STANDING.md`.
  - `work/2026-11-rework/`: the first job, the learning rework, kept as history, including the full
    decision log (`DECISIONS.md`). Sessions search it only when a question touches it.

## Two job sizes

- **Small** (a bug fix that restores intended behaviour, wording, removing one control, fixes you
  wouldn't see): one builder (the gate and the smoke flows for what it touched), one inspector
  (full smoke), commit, your try-out if you'd notice the change, pull request. Questions only
  for visual choices, that "Looks right?" included. No plan document.
- **Large** (a new feature, or a change to how one behaves for learners, such as how Tidy arranges
  nodes; several tasks): a plan with phases and acceptance criteria that you approve, a checkpoint
  with a try-out link (preview or dev server) after each phase, decisions logged as they come.

If it's unclear which, Claude asks you.
