# Standing rules

Owner decisions that bind all future work, one line each with its decision number. Read at every job
start; never break one silently (ask the owner, then replace the line). Full history, grep only:
`work/2026-11-rework/DECISIONS.md` (D1–D127). New decisions: the job's own `DECISIONS.md`.

## Always
- Owner decisions are never changed silently (a builder once undid D36 and it had to be put back).
- Tests are only the seven kinds in `TESTING.md` (oracle, rule, scrub, steering, link, editor-integrity, golden narration) (D3).
- The full smoke suite passes before every pull request; a flow is removed or weakened only with the owner's yes (D121).
- The 11 landing pages (`/algorithm/<id>`) keep their approved design and must not regress; copy matches the engine (D27, D110–D114).
- Not in the app unless the owner reopens it: compare mode, example-graph presets, 3D, gesture mode, two-finger undo (D62, D63, D75, D77).
- Algorithms not added: Tarjan SCC, bridges and articulation points, Floyd–Warshall (D7).

## Small screens
- Limit or hide a feature on small screens rather than build layout workarounds (D69, D71).
- "Phone" is one shared check: phones upright or sideways, and any window 500px tall or less (D71, D85).
- Extras (graph-facts footer, State-tab edge and in-degree tables) show only on roomy screens, ≥1024 wide and ≥700 tall (D69, D73).
- Phones hold at most 15 nodes (the Generate maximum); a 16th is refused with a note; bigger linked graphs open but runs are refused (D71).
- No Edge list on phones: no button, no panel; graphs are edited on the canvas only (D89).
- Run it is off on phones: Watch only (D82).
- Phones: no Storage tab, timeline keeps only the found/answer marks, no speed control (Auto/Step stay) (D79).
- Phone State tab shows the key lines only, scrolling as one page with a bottom fade; the sentence above stays whole (D72, D73).
- Phone sheet has two heights (fixed peek during a run; timeline and Copy link only at half); toolbar and settings hide during a Step run (D32, D42, D84).
- Sideways phones: full-height side Notebook clear of every bar (D36); "Generate graph" pinned (D105); graph below the "Select a node" hint (D106).
- Small sideways phones may zoom below 50% so the step's change is never under the Notebook (D37).

## Runs and narration (app and landing pages share one engine)
- One step per state change, plus a Start step and an answer step; checks that change nothing are named in their step's sentence (D14, D24, D25).
- Narration: calm, present tense, one sentence per step, no full stops, plain words ("final", "unreached"); steps show their sums (D11, D12).
- Pathfinding stops at the destination (D13); the answer lights all at once (D20); the answer step shows only the answer (D40).
- Depth-first search is textbook: a waiting node moves to the top of the stack, no duplicate pushes (D16, D23).
- The graph shows distance badges (∞ until reached), waiting rings and the state colours as built; no edge-class words, d/f times or place numbers (D34, D35, D45, D46, D52).
- Bellman-Ford: one step per improvement labelled with its round; only each node's current best incoming edge stays lit (D21, D24).
- Bellman-Ford: a reachable negative cycle stops the run and names the loop; start = destination still runs; no-route is its own message (D19, D74).
- Prim's keeps one cost per node; on a graph in pieces it builds the start's piece and names the rest (D17, D18).
- Unreached nodes are listed in name order (D66). Parallel-edge sentences use plain counts, never "both" or "all" (D31).
- Cycle detection: backtracking, restarts and the loop-closing road (cycle colour) are steps; mixed-graph loops read the right way round (D22, D24, D61).
- Kruskal (a forest) dashes a skipped road with its loop lit; topological sort (Kahn's) and Kruskal start on pick; A*'s guess is whole numbers (D78, D80, D86).
- Notebook: sentence, then Code or State (Storage on bigger screens), plus the scrubber; Step mode only; opens on the Start step (D33, D39, D42).
- Timeline: ruler-like round labels ("R3"); the answer and found marks are always kept (D43, D44).

## Run it
- Two modes, Watch and Run it; no Predict tab; runs start in Watch; asks at every choice with more than one waiting node (D51, D58).
- Hints: a clue after the second wrong try, a valid node named after the third (D49). BFS is strict: front of the queue or its batch (D50).
- Run it works on every graph, mixed cycle-detection graphs included (D56); topological sort's Run it hides the ready rings (D81).
- Bellman-Ford's Run it asks Yes/No "does this road lower the distance?" at decisive moments; the reply clears once the run moves on (D58, D60, D67).
- Fresh practice graphs always offer a tempting wrong choice; about a third of cycle-detection ones have no loop (D53, D54).

## Links and views
- Step links stay readable (`?algorithm=&graph=&from=&to=&step=`) and every shipped link keeps working (D10, D90).
- Random-default algorithms ignore from/to/step without `graph`; an unreadable `graph` ignores them too (D28).
- No two nodes may show the same name, so every graph can be shared (D68).
- Links keep the sharer's spacing for big graphs; small ones still scale up to the frame (D90).
- Shared graphs open whole (normal sizes not below 50% upright, big ones down to 20%) and stay whole through Done until edited (D104, D108, D109, D115).
- "Open in app" from route pages opens the whole graph with the page's run started (D113).
- Generate fits the whole new graph to the free canvas, up to 100% (D88). No 3D view; the view menu offers SVG and Canvas (D75).

## Tidy
- Gentle; moves nodes for real; one Undo; glides (reduced motion jumps); not during a run; every screen; T key; silent when nothing moves (D87, D96, D101).
- Each axis grows at most 2×, only in the crowded direction; tight piles and flat rows may spread further (D93, D97, D100).
- Never worse on touching nodes, lines over nodes or label overlaps; crossings may rise ~10% to clear lines (no limit while separating piles) (D92, D94, D95).
- Keeps about 95% of left/right and up/down pair orders and never moves a node across the middle; phone rims may be ¾ radius apart (D91, D98).

## Harness
- `BACKLOG.md` holds no items; it is a template, and an item starts only when the owner asks (D124).
- Harness docs say nothing about how the owner reviews; plain language plus an everyday analogy stays (D125).
- Lean context: this digest, job-local decisions, resume cards, capped reports, fresh agents after two fix rounds, inspection budget (D126).
- The repo holds only check-in files (plus essential ignored ones: job worktrees in `.claude/worktrees/`); harness output goes to the OS temp folder (D127).
- No manual steps for the owner beyond trusting the folder once (Claude Code asks; without it the guard doesn't load), signing in to GitHub and merging pull requests: the harness sets up, falls back and cleans up by itself (D128).
- The harness fast-forwards the owner's copy to `origin/main` at each job start and after tidying a finished job, only when it is on `main`, clean and strictly behind, never over ignored local files; otherwise it leaves it untouched and says why once. Then it reinstalls packages if the lockfile changed. A narrow exception to D122 (D130, D132).
- `main` is protected on GitHub (pull requests only, no approvals needed, admins included, no force pushes or deletion): the backstop behind the guard; `new-work.sh` warns if it is off (D131).
