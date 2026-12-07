# Status: notebook-steps

Resume card: a new session resumes from this file and DECISIONS.md alone. Keep it under ~60 lines;
roll older log rows into the "Earlier" line.

- **Goal:** phone Notebook: no empty space under short steps, and long steps easy to read (owner's screenshots, 2026-12-06); headline plus one road per line, compared as live versions first.
- **Size:** large. Started 2026-12-06 from origin/main @ 037b2aa on branch `work/notebook-steps`.
- **Current task:** pull request
- **Criteria:** in PLAN.md, under the task.
- **Next step:** owner merges the pull request; then stop the dev server and run `node harness/end-work.mjs notebook-steps`.
- **Pull request:** https://github.com/lakbychance/graphisual/pull/63
- **Decisions:** all in DECISIONS.md, the one list (pending entries there are the open owner
  questions); this card keeps no copy.
- **Notes:** none

## Log (one line per row)
- Earlier: (none yet)

| Date | Task | Result | Commit | Note |
|---|---|---|---|---|
| 2026-12-07 | Step parts from the engine | inspection 1 PASS; gate green | (this commit) | rare: no-route answer headlines with 2–3 letter names run to 3 lines on a 360px phone. polish: rule check does not compare result numbers (golden files do); a comment says Prim's roads read "C – B" (they read "C → B") |
| 2026-12-07 | Three live versions in the lab | inspection 1 PASS; gate green; smoke 353/353 | (this commit) | rare: sideways phone, the lab's top bar pushes the side panel's timeline marks below the panel (lab only; recheck in Phase 2); a very long tally line is cut with "…". polish: desktop keeps 2 headline lines so one-line headlines leave a gap above B's tally; B reads the changed road twice to screen readers |
| 2026-12-07 | Phase 2: Tally in the app, no phone slider, standing rules | inspection 1 PASS; gate green; smoke 354/354 | (this commit) | rare: 375×557 at half on a 15-node graph some nodes sit under the bars (also on main); list open on a no-edge step then resize may refit as if closed. polish: run-on "total distance 14 1 → 13 → 15" can read as one number; two code comments still say "sentence" |
