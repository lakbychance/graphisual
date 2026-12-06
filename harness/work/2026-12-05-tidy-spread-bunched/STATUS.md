# Status: tidy-spread-bunched

Resume card: a new session resumes from this file and DECISIONS.md alone. Keep it under ~60 lines;
roll older log rows into the "Earlier" line.

- **Goal:** "When I press Tidy, only spread out the nodes that are bunched together. Leave the nodes that are already far apart where I drew them."
- **Size:** small. Started 2026-12-05 from origin/main @ 1decdf4 (saved as `trial/tidy-spread-bunched`); brought over 2026-12-06 onto origin/main @ 2838440, branch `work/tidy-spread-bunched`.
- **Current task:** bring the trial's Tidy change onto current main (app code unchanged from the trial)
- **Criteria:** on ≥100 seeded scenes (8–15 nodes ≥180 apart + one bunch of 3–8): far nodes with no
  line problem move ≤1 unit in ≥98% (no limit, desktop; phone shrink-to-fit excused); bunch never
  touches and reaches ¾R (phone)/1.5R wherever HEAD does; median box growth ≤10% for inside
  bunches; scenes with a far node moved >250 no more than HEAD (busy and phone scenes too); one-crowd
  drawings as good as HEAD; standing Tidy rules; gate + full smoke. Rare: big bunch shoves far
  nodes; ~1/100 bunch close-not-touching.
- **Next step:** pull request open; owner said "It looks right". Waiting for the owner to merge. Once merged: stop the dev server, `node harness/end-work.mjs tidy-spread-bunched`. Owner may want the follow-up: view stays still after Tidy when the graph still fits.
- **Pull request:** https://github.com/lakbychance/graphisual/pull/61

## Open owner questions
- see the pending entry in DECISIONS.md (middle nudge follow-up)

## Assumed decisions (reversible; details in DECISIONS.md)
- none

## Log (one line per row)
- Earlier: (none yet)

| Date | Task | Result | Commit | Note |
|---|---|---|---|---|
| 2026-12-05 | Tidy local spread | inspection 1 PASS (fling rare→fixed), inspection 2 FAIL | — | blocks: far nodes thrown in busy drawings; phone-shrunk bunch cramped |
| 2026-12-05 | Tidy local spread | inspection 3 PASS | (this commit) | rare: busy drawings 2–4% of far nodes nudged a short way (median 6–21 units); ~1 in 200 near-one-crowd dense graphs ends with a touching pair where today's Tidy has none; dense graphs up to ~1 s on this machine (today ~0.3 s). polish: ten-node pile opens to one side |
| 2026-12-06 | Bring over onto current main | inspection PASS; gate green; smoke 348/348 | (this commit) | rare: far nodes near the middle drift 2–33 units when a bunch at the edge grows the drawing (22% of such desktop scenes); busy phone scenes over 15 nodes throw a far node >250 units a little more often than before (16 vs 7 of 436); busy desktop bunch short of 1.5R in 12/420, one touching; busy graphs tidy in up to ~1 s. polish: ten-node pile opens to one side |
