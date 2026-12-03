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
   `DECISIONS.md` so you can reverse them.
3. **Try the preview** link Claude sends (a Vercel preview of the job's branch) on the screens it
   names.
4. **Merge the pull request** on GitHub when you're happy. Claude opens it and sends you the link;
   it can't merge it. After merging, you can remove the job's folder:
   `git worktree remove ../graphisual-work-<slug>` (agents aren't allowed to). Now and then, run
   `git pull` in your own checkout: sessions read `CLAUDE.md` and the harness from it, and agents
   never pull there.

Phone: start the session with Remote Control (`claude --permission-mode auto --remote-control "Graphisual"`), open it in
the Claude app under Code, and turn on **Push when actions required** in `/config`, so questions reach
you as notifications. The computer has to stay on with the session running.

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
  every command and file edit. It blocks pushes to `main`, force/delete/mirror pushes, any push other
  than `git push origin work/<slug>`, merging pull requests, `reset --hard`, `clean -f`, branch
  delete/rename, worktree removal and `git stash`; and it treats **any checkout on `main` as your own
  copy**: no edits, commits, installs or branch switches there, and no obvious file-changing shell
  commands aimed at it (`>` into a file, rm, mv, cp, touch, mkdir, ln, `sed -i`, `perl -i`, tee,
  `--fix`, `--write`, snapshot updates; D122). Read-only commands (`git status`, `log`, `diff`,
  `fetch`, `worktree add`, reading files) still pass. `bash harness/guard-check.sh` proves it
  against a table of allowed and blocked calls. Its limits are below.
- **`harness/new-work.sh <slug> [small|large]`**: starts a job. Fetches `origin/main`, creates
  `../graphisual-work-<slug>` on branch `work/<slug>`, installs dependencies, picks a free port (never
  3000, 3100, 5197 or 5198; saved in `harness/.port`) and scaffolds `harness/work/<date>-<slug>/`.
- **`harness/verify/`**: the checks, run from inside a job worktree.
  - `gate.sh`: lint, unit tests, typecheck + production build. Refuses to run on `main`.
  - `serve.sh [port]`: the worktree's dev server (default: its `harness/.port`, else 3100).
  - `smoke.mjs [flows.json] [--shard k/n]`: every flow in `flows.json` (348 page loads) in headless
    Chrome; fails on console errors or missing elements. **Every job keeps all of it passing
    (D121).** The full run takes about 13–17 minutes, the one allowed long check: run it in the
    background, or as `--shard 1/2` and `--shard 2/2` (each half of the flows).
  - `shots.mjs <label> [moments.json]`: screenshots in 3 themes × desktop and phone, into
    `harness/shots/<label>/` (gitignored).
  - `test-report.mjs`: every test added or removed since the branch left `origin/main`, for the
    inspector to judge against `TESTING.md`.
  - `preview-url.sh [worktree]`: the Vercel preview for the worktree's pushed commit.
  - The browser checks use the installed Google Chrome through `playwright-core` (a dev dependency).
    They test `$BASE` if set; else the worktree's own port (`harness/.port`), which wins over a
    stray exported `$PORT` so a check never tests another job's server; else `$PORT`; else 3100.
- **Records**:
  - `DECISIONS.md`: every decision you made or that was assumed, numbered D1, D2, … across all jobs.
  - `PRINCIPLES.md`: what Graphisual is for and the taste to keep. `TESTING.md`: the only kinds of
    tests allowed.
  - `BACKLOG.md`: follow-ups you agreed to leave for later, and the rare corner cases and polish
    inspectors listed for you (D123). Any of them can become a job.
  - `work/<date>-<slug>/`: one folder per job (`STATUS.md`, and `PLAN.md` for large jobs).
    `work/2026-11-rework/` is the first job, the learning rework, kept as history.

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

It is a seatbelt that reads each command before it runs, not a sandbox. It can't see:
- inside scripts (`bash some-script.sh` runs whatever the script says);
- shell aliases and functions, or commands built from variables (`$cmd`, `"$GIT" push …`);
- file changes made by programs it doesn't know (a `node -e` that writes files, an editor's own
  save, a build tool writing into the folder it runs in);
- the inside of `$( … )` written inside double quotes.

Heredoc bodies (like a commit message written with `<<'EOF'`) are treated as text, not commands.
Agents are told never to look for a way around a block; branch protection on GitHub (above) covers
what the guard can't.

## Compatibility notes

- The guard also allows `git push origin rework`, the branch of the 2026-11 rework, so that job can
  finish from its own worktree (`graphisual-rework/`, dev server 3100, which is why 3100 is the
  default port for a worktree without `harness/.port`).
