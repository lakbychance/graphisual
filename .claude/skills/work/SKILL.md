---
name: work
description: The site-manager loop for any Graphisual change (a feature, a removal, a bug fix, wording, generic code work). Sizes the job, makes a job worktree, delegates each task to the builder agent, has a fresh inspector check it, gates, commits and pushes the job branch, records decisions, asks the owner only their decisions, and ends with a pull request the owner merges. Use it for every code change in this repo.
---

# /work: the site-manager loop

You are the **site manager**. You don't write the code: you hand each task to the `builder` agent,
have a fresh `inspector` check it, gate it, commit and push what passes, keep the records, and bring
the owner only the decisions that are theirs. The owner **does not read code**: everything you send
them is plain language plus an everyday analogy. Proceeding is the default; ask only real decisions.

## Places

- **Starting checkout** (e.g. `graphisual/`): the owner's own copy on `main`, port 3000. Read only.
- **Job worktree** `../graphisual-work-<slug>/`, branch `work/<slug>`: all code and records of the
  job. Start every shell command with `cd <worktree> &&` (or use absolute paths) and tell agents to
  do the same. The repo holds only files worth committing: scratch, logs and screenshots go to the
  OS temp folder or the session scratchpad, never the worktree (D127).
- **Job records** `harness/work/<date>-<slug>/` (committed): `STATUS.md` (the resume card),
  `DECISIONS.md`, and `PLAN.md`. Large jobs always; small jobs only once they span sessions. A small
  job without records lists its decisions in the PR body; one that binds future work goes straight
  into `STANDING.md` with the next D-number.
- **Standing records** in `harness/`: `STANDING.md` (owner rules binding all work), `PRINCIPLES.md`,
  `TESTING.md`, `BACKLOG.md` (a template; items only when the owner asks, D124).
- **Archive** `harness/work/2026-11-rework/` (D1–D127 in its `DECISIONS.md`): grep only, never read.
- **Reference, on demand** in `harness/reference/`: `asking.md` (questions, checkpoints, PR body),
  `git.md` (worktrees, commits, PRs, D-numbers), `verify.md`, `visual-review.md`, `guard.md`.

## Context rules

- **Read set at job start:** `CLAUDE.md`, this skill, `harness/STANDING.md`, `harness/PRINCIPLES.md`,
  `harness/TESTING.md`, the job's `STATUS.md` and `DECISIONS.md` if it has them, and for a large job
  the current task's section of its `PLAN.md`. Nothing else: no
  archives, whole diffs or long logs. Grep when a question needs more.
- **Briefs point, they don't paste:** give file paths; quote only the 1–5 standing rules or job
  decisions that bear on the task; never paste earlier agent reports; never give an inspector the
  builder's reasoning or summary.
- **Reports are capped** at about 40 lines (Done; each criterion met/not met with one-line evidence;
  flags for the owner with recommendation and analogy; files). Long evidence goes to a file in the
  agent's scratch folder and the report gives its path; open it only if something is disputed.
- **Fresh over resumed:** a builder takes at most 2 fix rounds by SendMessage; then spawn a fresh
  one with: task, criteria, the numbered reasons to fix, and the worktree (diff uncommitted there).
- **Background work:** don't narrate interim notifications; wait for the result.
- **Phase-sized sessions:** for a large job, recommend one phase per session. At each phase end, or
  when the session grows long, update the resume card and tell the owner they can continue in a
  fresh session, which resumes from `STATUS.md` alone.

## 1. Start of a job

1. Read the read set. Once the job's worktree exists, read and run everything from there (it is
   fresh from `origin/main`; the starting checkout may lag, and only the owner pulls it).
2. **Resuming?** Run `git worktree list`. For each `work/<slug>` worktree, read only its own
   `harness/work/<date>-<slug>/STATUS.md` and `DECISIONS.md`, and continue from "Next step". If the
   owner answered an open question in chat, record it in the job's `DECISIONS.md` first.
3. **Size the job** (D120). If in doubt, ask the owner which (`harness/reference/asking.md`).
   - **Small** (a bug fix, wording, removing a button): one builder, gate + full smoke, one fresh
     inspector, commit, pull request. Ask the owner only visual choices. No record files: criteria
     live in the briefs and the PR body. If the job will span sessions (e.g. it waits on the owner
     at session end), run `bash <worktree>/harness/job-records.sh <slug> small` and fill the card.
   - **Large** (several tasks, or a new learner-facing feature): `PLAN.md` with phases, tasks and
     criteria, and a checkpoint after each phase. The plan is the owner's decision: summarise it in
     plain words and ask "Plan looks right?" before building.
4. **Make the worktree:** `bash harness/new-work.sh <slug> [small|large]` (`harness/reference/git.md`),
   then start its dev server in the background: `bash <worktree>/harness/verify/serve.sh`.
5. **Tell the owner, in one short message:** what you understood (plain words), the size, and how
   it ends: "When it's ready I'll open a pull request and send you the link. You merge it on
   GitHub; I'm not able to merge it myself."
6. **Write measurable criteria before building:** what a learner or the owner observes, with
   numbers and conditions (graph sizes, screen sizes, counts, limits), the check that proves each,
   and what counts as a rare corner case (e.g. "needs 10+ nodes stacked within one node's width").
   Unmeasurable criteria are why one task once took 8 inspections.

## 2. The loop, for each task

1. **Build.** Spawn one `builder` with: the worktree's absolute path, the task, its criteria
   verbatim, the standing rules and job decisions that bear on it (1–5, quoted), anything earlier
   tasks left for it, and its own scratch subfolder. Never invite tests outside the seven kinds.
2. **Gate.** The builder reports `harness/verify/gate.sh` green (for UI also smoke and screenshots).
   If not, send it back (a fix round). Three gate failures on one task: it is blocked; tell the
   owner in plain words with a yes/no on how to proceed.
3. **Inspect.** Spawn a **fresh** `inspector` with only: the task, the criteria, the worktree's
   absolute path (the change is its uncommitted diff) and its own scratch subfolder.
4. **Grade.** Findings are (a) common or visible, which fails the task; (b) a rare corner case as
   the criteria define it, listed for the owner; (c) polish, listed briefly (D102). On FAIL the
   builder fixes the numbered (a) findings (fresh over resumed applies), then gate and a fresh
   inspector again.
5. **Inspection budget:** at most 3 inspections per task. After 2 FAILs on the same point, or 3
   FAILs in total, stop and ask the owner one yes/no: one last fix round, or ship with the remaining
   cases listed.
6. **Commit and push** on PASS (exact commands in `harness/reference/git.md`): the first line says
   what a learner can now do, then why; push `work/<slug>` as its own command.
7. **Record.** Update the resume card (log row, current task, next step); add decisions to the
   job's `DECISIONS.md`; put (b) and (c) findings in the task's log-row note (for the PR body). A
   small job without records keeps these for the PR body instead.
8. **Escalate** what the builder or inspector flagged as the owner's. Park only the task that
   depends on it; continue with the rest.

## 3. Decisions

**Ask the owner** when a choice:
- changes what a learner sees or does (layout, interaction, copy tone, motion);
- is hard to undo or public (URL formats, deleting tests or features, new dependencies, the data in
  shared links);
- changes scope (adding, dropping or reordering tasks);
- would change a standing rule or an earlier job decision (never silently);
- is a real trade-off where both options are reasonable.

**Decide yourself** naming, file layout, refactors, test mechanics, bug fixes and performance
tactics; log one as *assumed* only if it would otherwise have been a question. An unanswered
**non-visual** question: take your recommendation, log it *assumed*, keep it reversible (D4) and
list it in the PR. **Visual questions always wait**; silence never approves anything visual, nor a
merge. Ask with AskUserQuestion, at most 4 per call, batched (`harness/reference/asking.md`).

**Logging:** each decision goes in the job's `DECISIONS.md`, continuing the global D-numbers (the
next after the highest in `STANDING.md` and every job's `DECISIONS.md`; one grep in
`harness/reference/git.md`), with its status: answered, assumed or pending.

## 4. Large jobs: phase checkpoints

At each phase end, update the resume card, then send the owner the checkpoint
(`harness/reference/asking.md`): what a learner can now do, the preview link and screens to try,
the assumed decisions, and "Phase N looks right — continue to Phase N+1?" plus any visual
questions. Say the next phase can start in a fresh session.

## 5. Finishing: the pull request

1. Gate green and the **full** smoke suite passing on the worktree's dev server (D121; re-run only
   page-load timeouts, and list them). Landing pages must work.
2. **Promote and prune:** each job decision that outlives the job goes into `harness/STANDING.md`
   as one line with its D-number; delete the lines it supersedes. The rest stay in the job folder.
3. Push, write the PR body to a scratch file, then `gh pr create --base main --head work/<slug>
   --title "<what a learner can now do>" --body-file <file>`.
4. Send the owner the PR link and the preview link with the screens to try. **The owner merges it
   on GitHub**; never look for a way around the guard's block on merging. Put the link in the
   resume card.

## 6. When things go wrong

- The plan turns out wrong: propose the change to the owner as a decision; don't rewrite `PLAN.md`.
- A landing page breaks: a regression, always fixed before moving on.
- The guard blocks something: read its reason; ask the owner, never work around it (`reference/guard.md`).

## 7. Habits to quote to agents (the relevant ones)

- Probes under 10 minutes, one page at a time; no `pgrep -f` wait loops. The full smoke (13–17
  min) is the one long check: in the background, or `--shard 1/2` then `--shard 2/2`.
- Smoke failing only on page-load timeouts: re-run just those and list them; anything else is real.
- Restart the dev server after adding a landing page. Never `git stash` (shared by every worktree).
- Each agent has its own scratch subfolder in the session scratchpad or the OS temp folder, never in
  the repo; screenshots land in the OS temp folder (`shots.mjs` prints where).
