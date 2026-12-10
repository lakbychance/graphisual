# Testing policy

The owner's rule: test only critical flows, and make testing better overall. Fewer tests that each
matter, not more tests.

## The critical flows (the only things unit-tested)

1. **Answers are correct.** Each algorithm's answer matches a deliberately simple reference
   implementation (the *oracle*) on ~200 seeded random graphs. One test per algorithm.
   Oracles: brute-force shortest paths for distances, plain Kruskal for MST weight, reachability
   sets for traversals, a simple DFS colouring for cycle existence.
2. **The event stream obeys the algorithm's rules.** One shared rule library, run on the same random
   graphs. Examples:
   - a relaxation only ever lowers a distance;
   - Dijkstra settles each node once, in non-decreasing distance order;
   - DFS discovery/finish times nest properly (parenthesis theorem);
   - every event points at a real pseudocode line;
   - BFS settles nodes in non-decreasing depth.
3. **Scrubbing is consistent.** `frameAt(i)` from cached checkpoints equals replaying from step 0,
   for every i, on the random suite.
4. **Steered runs stay correct.** Every valid tied choice still produces a correct
   answer; every invalid choice is rejected with the right misconception.
5. **Links round-trip.** Graph links and step links encode → decode to the same state, and malformed
   input is rejected (they are untrusted input).
6. **Editor integrity.** Add/delete/undo/redo keep the graph consistent (keep the valuable parts of
   `graphStore.test.ts`; drop the rest).

Plus one **golden narration file per algorithm**: the plain-English transcript of a run on its
standard graph, at both detail levels. Its diff shows behaviour change in words, and it's what gets
quoted to the owner instead of code.

## Not unit-tested

Component render trees, styling, animation timing, narration wording beyond the golden files,
implementation details (private helpers, exact event counts).

Visuals are checked by screenshots (`harness/verify/shots.mjs`), reviewed by the inspector; the
owner looks at the live preview. Nothing pixel-based goes into the test suite.

## End-to-end smoke (harness side, not in the app's test suite)

`harness/verify/smoke.mjs` loads the app and the landing pages in headless Chrome and fails on
console errors or missing key elements. It also opens step links and checks the run is at the right
step. Flows are listed in `harness/verify/flows.json` (the full smoke suite). **The full smoke run
is the permanent safety net: the inspection before each pull request runs all of it, skipped only
when the built website is byte-for-byte identical to main's;** build rounds run just the flows for
the parts touched (`--changed`). A job may add flows for what it builds; it removes or weakens a
flow only with the owner's yes. When a run fails only on page-load timeouts, re-run just those flows
and list them in the report; any other failure is real.

## The budget rule (enforced by the inspector)

Every test added must be one of: oracle check, rule check, scrub check, steering check, link check,
editor-integrity check, or a golden file. Anything else is rejected, however reasonable it looks.
`harness/verify/test-report.mjs` lists every test added or removed on the job's branch (since it
left `origin/main`) so the inspector can judge each one.
