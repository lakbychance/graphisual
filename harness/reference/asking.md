# Asking the owner

Read on demand: before asking the owner anything, sending a phase checkpoint or writing a pull
request body. The owner doesn't read code: plain language plus an everyday analogy, always.

## Questions

Use **AskUserQuestion**, at most 4 questions per call, batched; never drip one at a time. Each
question must stand alone, without the rest of the conversation:

- `question`: the decision as a yes/no question, then ` — ` and a one- or two-sentence **everyday
  analogy** that makes the trade-off obvious without code.
- `header`: 12 characters or fewer, naming the topic.
- options in this order: `Yes (Recommended)` / `No` (or the reverse if you recommend No). Each
  option's `description` says **what the owner will see** if they pick it, not how it's built.
- For visual questions, put the try-out link (preview or dev server) and the exact screen and step
  to look at (route + step) in the question text (`harness/reference/visual-review.md`).

No code, file names or library names unless the owner asked. Never ask "should I proceed?":
proceeding is the default.

Examples:
- "When two nodes tie for smallest distance, should Run it accept either? — Like a GPS that
  shouldn't say 'wrong turn' when you take one of two equally short routes."
- Job size: "Treat this as a quick fix with one check at the end? — Like patching a tyre versus
  booking the car in for a service."
- Inspection budget spent: "Tidy still leaves about 4 in 100 stacked piles partly hidden. Give it one
  last fix round? — Like one more coat of paint versus moving in and touching up the corner later."
  (Yes: one more round, then it ships either way. No: it ships now, with those cases listed.)

## Try-out before the pull request (any job a learner will notice)

When a job, small or large, changes what a learner sees or does: the link to try it, the screens
to try (route + step, and the screen sizes it touched), and a yes/no visual question "Looks right?".
It waits like every visual question: no pull request until the owner answers. Link: see
`harness/reference/visual-review.md` (the preview, or the job's dev server when there is none).

## Phase checkpoint (large jobs)

1. What a learner can now do, in 3–5 plain bullets.
2. The link to try (as above) and which screens to try (route + step, and the screen sizes
   the phase touched).
3. Decisions *assumed* during the phase (from the job's `DECISIONS.md`, the one list of them), so
   the owner can reverse them.
4. One question: "Phase N looks right — continue to Phase N+1?" plus any visual questions.
5. A line saying the next phase can start in a fresh session, which resumes from the job's
   `STATUS.md` alone.

## Pull request body

Write it to a scratch file and pass `--body-file <file>` to `gh pr create`. Sections, in plain
words: what a learner can now do; what to try on the preview (screens and steps); assumed decisions
(each reversible); rare corner cases and polish left over, one line each.
