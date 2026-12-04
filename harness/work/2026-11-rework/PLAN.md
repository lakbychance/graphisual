# Rework plan

> **Archived job (2026-11 learning rework, branch `rework`).** Kept as history. Paths in here such
> as `verify/`, `plan/` and `shots/` refer to the old standalone harness folder; those pieces now
> live in `harness/` (`plan/DECISIONS.md` → `harness/work/2026-11-rework/DECISIONS.md`, `verify/` → `harness/verify/`).

Each task has acceptance criteria written as things a learner (or the owner) can observe. A task is
done only when the gate passes, the inspector passes it, and every criterion is met.

Status of each task lives in `STATUS.md`, not here. Change this file only when a decision changes
the plan, and log that decision in `DECISIONS.md`.

Legend: **[visual]** needs the owner's eyes before it is final (screenshots + preview link).
**[needs Dn]** blocked until decision n in `DECISIONS.md` is answered.

---

## Phase −1 — Prove the harness

- **H.1 Setup works.** `setup.sh` has created the `rework` worktree; `verify/gate.sh` passes on the
  untouched branch; `verify/smoke.mjs` passes against the worktree dev server; `verify/shots.mjs`
  captures the current app in 3 themes × desktop/phone.
- **H.2 Ask the owner D5–D9** (product decisions + plan approval) in one batch. Proceed with Phase 0
  meanwhile; Phase 0 depends only on D5.

## Phase 0 — One event engine  [needs D5]

The core rewrite. Adapters stop yielding highlight instructions and report what the algorithm did
(enqueue, examine edge, relax with old→new distance, skip with reason, settle, classify edge,
decide among options, answer), each tagged with its pseudocode line and iteration group. One pure
reducer turns events into frames. Narration comes from event templates.

- **0.1 Engine + Dijkstra pilot.** Event types, reducer `frameAt(events, i)` with cached checkpoints,
  narration templates, Dijkstra ported. Oracle, rule checks and golden narration for Dijkstra
  (see `TESTING.md`).
  - The app's Dijkstra run plays exactly as before (same highlights, same trace panel content).
  - Golden narration reads correctly to a human, in one consistent voice.
  - **Calibration checkpoint:** after 0.1, show the owner an excerpt of the golden narration (both
    detail levels) and ask whether the voice and granularity are right. This also calibrates the
    decision format for the rest of the rework.
- **0.2 Port the other seven adapters** (BFS, DFS, cycle detection, BFS/DFS pathfinding,
  Bellman-Ford, Prim's), each with oracle, rule checks and golden narration.
  - Every algorithm's answer matches its oracle on the random graph suite.
- **0.3 Replace the old step-by-step adapter tests** with the critical-flow tests in `TESTING.md`.
  Report the before/after line count to the owner as information, not a question.
- **0.4 The app consumes frames.** `buildTrace` and the coarse step model are gone from the app;
  stepping in the app uses the *Overview* detail level.
  - No visible change in the app (shots before/after match in substance).
- **0.5 The landing pages use the shared engine.** `src/landing/engine.ts` is replaced.
  - The landing pages look the same, and their pseudocode now lights the exact line of each step
    instead of a whole phase. **[visual]**
- **0.5b One view (D24).** Replace the Overview grouping with one step per change the algorithm
  makes, in the app and on the landing pages. Bellman-Ford: one step per improvement, labelled
  with its round. Cycle detection: the way-back edge is its own step and stands out; its generated
  graph gets a dead-end branch.
  - Bellman-Ford on the app's generated graph no longer finishes in one step; cycle detection
    visibly backs up before finding the loop. **[visual]**

- **0.5c Polish (D27 + cleanups).** Landing "how it works" lists for Prim's and DFS pathfinding
  match their code; the cycle page draws the loop-closing edge in the cycle colour; Bellman-Ford
  narration no longer names parallel edges twice, its panel writes negatives with a true minus,
  and the just-improved node is never hidden behind "+N more".

- **0.6 Step link.** A URL restores a graph, algorithm, endpoints and step.
  - Opening the link on a phone lands on that exact moment of the run.
  - The URL format is a public contract — ask the owner before fixing it (D10).
  - Smoke and shots use step links from here on.

- **0.7 Tidy-up.** DFS-pathfinding FAQ + description use the stack wording (D30); the faint panel
  edge showing under the phone step controls is gone; narration grammar for merged parallel-edge
  sentences ("both A → B edges cost…", "two more" instead of "the other two" where inexact).

## Phase 1 — Show the state  [visual]

- **1.0 Lab.** Two or three genuinely different live variants of the run UI (on-canvas state +
  notebook + timeline) at a dev-only route `/rework-lab`, using real components, themes and the new
  engine. The owner picks one (or a mix). Tasks 1.1–1.5 then productionise the pick.
- **1.1 Node states on the graph**: frontier, current and settled look different, in SVG and Canvas
  renderers, in all three themes.
- **1.2 Distances on the graph**: badges on nodes; a relaxation shows old → new; parent arrows form
  the shortest-path tree.
- **1.3 DFS on the graph**: edges coloured tree/back/forward/cross; nodes labelled with
  discovery/finish times `d/f`. (Display later removed by D45/D46 in 2.1b.)
- **1.3b Tidy (orchestrator, non-visual + bug fixes).** One `classify` event for every edge class
  with the loop marked explicitly (landing reader updated, landing look unchanged); the loop step no
  longer outlines an unchanged time badge; the view fit accounts for badges so they aren't cut off
  at the screen edge on phones.
- **1.4 Notebook**: replaces the trace panel. Narration line + pseudocode with the step's exact line
  lit; a State tab (queue/stack/table). One surface at a time.
  - On phones: view-only for now (D8 = No); the bottom sheet comes in Phase 5.
- **1.5 Timeline**: a scrubber with markers at key events (found, negative edge, back edge). Also D40:
  the answer step drops waiting rings and place numbers. (The
  Overview / Every-edge detail switch was dropped by D24: one view, one step per change.)

## Phase 2 — Learn by doing  [needs D6]

- **2.1 Steerable runs.** `decide` events plus a tie-break policy, so a run can follow any valid
  choice. Every steered run still matches the oracle.
- **2.1b Simplify DFS display (D45, D46).** Remove back/forward/cross labels, colours and dashes and
  the d/f times from the app (both renderers, lab, Notebook state if any); keep the cycle-detection
  loop road and marker; drop DFS's back-edge timeline marker.
- **2.1c Cycle detection on mixed graphs (D47).** Finds a loop regardless of edge order; oracle
  independent of order; steering check covers mixed graphs.
- **2.2 Run it yourself.** A Watch / Run it switch (Predict merged in by D58) in the step controls. In Run it, the
  learner picks the next node or edge on the canvas.
  - Tied choices are all accepted and the run follows the learner's pick.
  - Wrong picks get feedback that names the misconception (catalogue per algorithm, starting with
    the Dijkstra misconceptions in `RESEARCH.md`).
- **2.3 Fresh graph per attempt.** A generator that makes small graphs with interesting decisions
  (some ties, at least one tempting wrong choice). Also D49: Run it's hint gives a clue first and
  names the answer on the third wrong try.
- **2.3b Drop place numbers (D52).** Remove queue/stack place numbers from nodes everywhere (app,
  lab, both renderers); waiting rings and the State tab stay.
- **2.4 Predict.** Pauses only at decisive moments: "which node settles next?", "will this edge
  relax?". Never every step. (D58: merged into Run it — Watch / Run it only; Bellman-Ford's Run it
  asks Yes / No road questions.)

- **2.5 Polish (D60, D61).** Bellman-Ford's Run it reply clears once the run moves past the answer;
  mixed-graph cycle answers' arrows follow the loop, and the walk-back edges light up on the climb step.

## Phase 3 — Compare and scenarios

- ~~**3.1 Compare mode.**~~ Dropped by the owner (D62).
- ~~**3.2 Scenario presets.**~~ Dropped by the owner (D63).
- **3.3 Share this moment.** A copy-link control that produces the step link from 0.6.

## Phase 4 — Reach  [needs D7]

- **4.1 Edge-list text input** that stays in sync with the canvas (`u v w` per line).
- **4.2 Storage views**: adjacency list and adjacency matrix, rows lit during a run. **[visual]**
- **4.3 Property flags**: DAG, bipartite, connected, has negative edges — and they explain why an
  algorithm refuses a graph.
- **4.3b Phone node limit (D71).** Phones hold up to 15 nodes: adding more by tap or edge list is
  refused with a short note; bigger graphs from links still open, but runs on them are refused on
  phones with "open it on a bigger screen".
- **4.4 New algorithms** chosen in D7 (topological sort, Kruskal, A*), each on the event engine with oracle, rules and golden
  narration. No landing pages for them yet; the owner decides per algorithm later (D7).

- **4.5 Accuracy fixes (owner-requested audit, D74).** Bellman-Ford start = destination and its
  negative-cycle wording; cycle detection's mixed-graph pseudocode line; landing-page prose that
  disagrees with the pseudocode; independent checks where the tests leaned on the code they test.

- **4.6 Remove the 3D view (D75).** 3D leaves the view menu (which stays, with the two flat
  views); a stored 3D choice opens the normal view; the 3D code, its libraries and its precache
  weight go.

- **4.7 Tidy (orchestrator).** The bottom fade appears only when at least half a line is hidden;
  the Bellman-Ford refusal lights the loop it names on the canvas; Prim's long answer counts its
  edges like Kruskal's; small code cleanups (stable add-node handler, unused theme fields).

## Phase 5 — Phone parity  [D8 = No: after desktop is finished]

- **5.0 Phase 4 follow-ups (D79–D81).** Phones skip the Storage tab, most timeline marks, the
  speed control and Edge-list typing; topological sort and Kruskal start on pick; topological
  sort's Run it hides the ready rings.
- **5.1 Notebook as a bottom sheet** on phones.
- ~~**5.2 Run it and Predict by tapping** on phones.~~ Dropped by the owner (D82): Run it stays off phones.

- **5.3 Kruskal's skipped road dashed (D86).**
- **5.4 Generate fits the new graph in view (D88)** on every screen size.
- **5.5 Small fixes.** The Generate dialog is reachable on short screens (its Custom button sat below a
  sideways phone's screen); a window narrowing to a phone with the Edge list open fits the graph;
  the topological-sort "look for a count of 0" isn't repeated once the clue shows; a stale comment.

## Later — owner-requested

- **L.1 Tidy button (D76).** One button that makes the graph on screen easy to read: spaces nodes
  apart, untangles crossing or overlapping edges and labels, and zooms to fit, so every node and edge
  is clearly distinguishable. Undoable. Details settled in D87: gentle, moves nodes, glides, not
  during a run.
- **5.6 Final polish (owner acceptance, D105, D106, D108).** Pin "Generate graph" on short screens; the sideways "Select a node" hint keeps clear of the graph; a big shared graph stays whole after Done.
- **5.7 Landing pages for topological sort, Kruskal and A* (D110).** Same template as the existing 8; copy true to the engine; existing pages unchanged.
- **5.8 Landing follow-ups (D111–D114).** "Open in app" from route pages opens whole with the run started; Kruskal experiment "Cut it yourself"; A* and topological sort FAQ wording fixes; unused `landing?: false` removed.
- **L.2 Tidy spreads only a crowded cluster (D103, later).** Leave far-off nodes where drawn; only the crowded part spreads, so the view stays near full size.
- **L.3 Start-only landing pages auto-start (D116, later).** BFS, DFS, Prim's and cycle detection "Open in app" start the run from the page's start node.
- **L.4 Algorithm-own-graph links fit on upright phones (D117, later).**

## Final — Owner acceptance

The owner tests the app themselves on the preview. **Merge `rework` into `main` only after their
explicit go-ahead.** Never before, never partially.
