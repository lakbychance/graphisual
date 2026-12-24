# Standing rules

Owner decisions that bind all future work, one line each (new ones dated). Read at every job
start; never break one silently (ask the owner, then replace the line). Only the owner's rules for
future work in this repo (product behaviour and how work is done); never facts about one computer,
copy, session or passing situation: those go in the job's `STATUS.md`. Background for older rules:
`work/2026-11-rework/DECISIONS.md` (search by keyword). New decisions: the job's own `DECISIONS.md`.

## Always
- Owner decisions are never changed silently (a builder once undid one and it had to be put back).
- Tests are only the seven kinds in `TESTING.md` (oracle, rule, scrub, steering, link, editor-integrity, golden narration).
- (2026-12-09) Before every pull request the independent check runs the full smoke suite, skipped only when the built website is byte-for-byte identical to main's; build rounds run just the flows for the parts touched. A flow is removed or weakened only with the owner's yes.
- The 11 landing pages (`/algorithm/<id>`) keep their approved design and must not regress; copy matches the engine.
- Not in the app unless the owner reopens it: compare mode, example-graph presets, 3D, gesture mode, two-finger undo.
- Algorithms not added: Tarjan SCC, bridges and articulation points, Floyd–Warshall.
- (2026-12-08) The algorithm menu has three tabs: Traversal (BFS, DFS, cycle detection, topological sort), Pathfinding (BFS path, DFS path, Dijkstra's, A*, Bellman-Ford), Spanning tree (Prim's, Kruskal's).
- (2026-12-08) Menus with tabs (algorithm, Generate) fit each tab's contents; their tab row sits on the side nearest their button (bottom when they open upward on phones), so it never moves; the algorithm menu opens on the current algorithm's tab.
- (2026-12-09) Analytics is in Vercel production builds only, decided at build time (no runtime address checks); it loads after the page, and a shared link visit records the full link it opened.

## Small screens
- Limit or hide a feature on small screens rather than build layout workarounds.
- "Phone" is one shared check: phones upright or sideways, and any window 500px tall or less.
- Extras (graph-facts footer, State-tab edge and in-degree tables) show only on roomy screens, ≥1024 wide and ≥700 tall.
- Phones hold at most 15 nodes (the Generate maximum); a 16th is refused with a note; bigger linked graphs open but runs are refused.
- No Edge list on phones: no button, no panel; graphs are edited on the canvas only.
- Run it is off on phones: Watch only.
- (2026-12-07) Phones: no Storage tab, no timeline slider (the step bar steps, jumps and counts), no speed control (Auto/Step stay).
- (2026-12-07) Phone State tab shows the key lines only, scrolling as one page with a bottom fade; the headline above stays whole.
- (2026-12-07) Phone sheet has two heights (fixed peek during a run, as tall as the run's longest headline and tally line, or its longest list while that is open; Code/State and Copy link only at half); toolbar and settings hide during a Step run.
- Sideways phones: full-height side Notebook clear of every bar; "Generate graph" pinned; graph below the "Select a node" hint.
- Small sideways phones may zoom below 50% so the step's change is never under the Notebook.

## Runs and narration (app and landing pages share one engine)
- (2026-12-07) One step per state change, plus a Start step and an answer step; checks that change nothing are counted in their step's tally line and listed in its list of edges.
- (2026-12-07) Narration: calm, present tense, each step a short headline (a second line for the route, order or tree) and one line per edge checked, no full stops, plain words ("final", "unreached"); steps show their sums, lined up in columns; the tally says "edges", with "none shorter / none cheaper / none new".
- Pathfinding stops at the destination; the answer lights all at once; the answer step shows only the answer.
- Depth-first search is textbook: a waiting node moves to the top of the stack, no duplicate pushes.
- The graph shows distance badges (∞ until reached), waiting rings and the state colours as built; no edge-class words, d/f times or place numbers.
- Bellman-Ford: one step per improvement labelled with its round; only each node's current best incoming edge stays lit.
- Bellman-Ford: a reachable negative cycle stops the run and names the loop; start = destination still runs; no-route is its own message.
- Prim's keeps one cost per node; on a graph in pieces it builds the start's piece and names the rest.
- Unreached nodes are listed in name order. Parallel-edge sentences use plain counts, never "both" or "all".
- Cycle detection: backtracking, restarts and the loop-closing road (cycle colour) are steps; mixed-graph loops read the right way round.
- Kruskal (a forest) dashes a skipped road with its loop lit; topological sort (Kahn's) and Kruskal start on pick; A*'s guess is whole numbers.
- (2026-12-07) Notebook: headline, then a tally line that opens the list of edges checked (it stays open from step to step until closed), then Code or State (Storage on bigger screens), plus the scrubber on bigger screens; Step mode only; opens on the Start step.
- Timeline: ruler-like round labels ("R3"); the answer and found marks are always kept.

## Run it
- Two modes, Watch and Run it; no Predict tab; runs start in Watch; asks at every choice with more than one waiting node.
- Hints: a clue after the second wrong try, a valid node named after the third.
- (2026-12-09) BFS and DFS are strict in Run it: only the front of the queue or the top of the stack, as shown; real ties stay accepted in the other algorithms.
- (2026-12-09) Run it for BFS and DFS opens the Notebook on State, where the queue or stack is; a tab the learner picks holds for that run.
- Run it works on every graph, mixed cycle-detection graphs included; topological sort's Run it hides the ready rings.
- Bellman-Ford's Run it asks Yes/No "does this road lower the distance?" at decisive moments; the reply clears once the run moves on.
- Fresh practice graphs always offer a tempting wrong choice; about a third of cycle-detection ones have no loop.

## Links and views
- Step links stay readable (`?algorithm=&graph=&from=&to=&step=`) and every shipped link keeps working.
- Random-default algorithms ignore from/to/step without `graph`; an unreadable `graph` ignores them too.
- No two nodes may show the same name, so every graph can be shared.
- Links keep the sharer's spacing for big graphs; small ones still scale up to the frame.
- Shared graphs open whole (normal sizes not below 50% upright, big ones down to 20%) and stay whole through Done until edited.
- "Open in app" from route pages opens the whole graph with the page's run started.
- Generate fits the whole new graph to the free canvas, up to 100%. No 3D view; the view menu offers SVG and Canvas.

## Tidy
- Gentle; moves nodes for real; one Undo; glides (reduced motion jumps); not during a run; every screen; T key; silent when nothing moves.
- (2026-12-05) Spreads only bunched nodes, around where they are; nodes with room stay where drawn (a short nudge, about one node-room, only to clear a line); a drawing that is one crowd grows as before, each axis at most 2×, only in the crowded direction; tight piles and flat rows may spread further.
- Never worse on touching nodes, lines over nodes or label overlaps; crossings may rise ~10% to clear lines (no limit while separating piles).
- Keeps about 95% of left/right and up/down pair orders (2026-12-05: pairs drawn 3 node widths or more apart the other way never count as a swap) and never moves a node across the middle; phone rims may be ¾ radius apart.

## Themes and Liquid
- (2026-12-24) Liquid is a dark-only theme drawn as real glass (bending, swelling, springs) by the newer graphics system (WebGPU) alone; it is offered in Settings only on devices where that works, with no frosted fallback.
- (2026-12-24) The theme engine stays generic: a theme declares what it needs and the engine meets it; outside Liquid's own folders nothing in the app names Liquid or its graphics system.
- (2026-12-24) Landing pages never follow Liquid and never download the glass.
- (2026-12-24) Liquid's look: clear glass on dark graphite bars with an even outline; glass-bead nodes, a soft glow for selection and focus, a liquid edge while drawing; the ruled grid on a neutral dark board with a point of light at the main crossings (no blue, no dots-only board); restraint over heavy depth.
- (2026-12-24) Liquid's sound is all water (drops for buttons and menus, round bubbles for tabs, switches and steps); every theme may have its own sound set.
- (2026-12-24) No lag on an iPhone comes before any glass effect: an effect that skips frames is dropped (the lens on a dragged node was).
- (2026-12-24) The full run of everyday actions can be done in any named theme and must pass in Liquid as well as the default before a pull request that touches themes or controls; each theme keeps its own exact measurements, never looser ones.

## Harness
- (2026-12-25) How much checking a change needs, by what it does to the built website: identical (records, comments, tooling): the gate only. Reveals or hides something already checked without changing how it works (a build switch): the gate plus one full run of the everyday actions on the affected kind of build, in the default theme and any theme it touches; no separate inspection. Changes how the app looks or behaves: the full build-and-inspect loop. A feature is not called live until it has been seen on a build made the way the live site is made.
- (2026-12-18) Whatever a check starts (servers, previews, test browsers) is closed as soon as that check ends; while a job is open only its one dev server stays up, and tidying the job closes it. The harness never stops anything it didn't start.
- `BACKLOG.md` holds no items; it is a template, and an item starts only when the owner asks.
- Harness docs say nothing about how the owner reviews; plain language plus an everyday analogy stays.
- Lean context: this digest, job-local decisions, resume cards, capped reports, fresh agents after two fix rounds, inspection budget.
- The repo holds only check-in files (plus essential ignored ones: job worktrees in `.claude/worktrees/`); harness output goes to the OS temp folder.
- No manual steps for the owner beyond trusting the folder once (Claude Code asks; without it the guard doesn't load), signing in to GitHub and merging pull requests: the harness sets up, falls back and cleans up by itself.
- The harness fast-forwards the owner's copy to `origin/main` at each job start and after tidying a finished job, only when it is on `main`, clean and strictly behind, never over ignored local files; otherwise it leaves it untouched and says why once. Then it reinstalls packages if the lockfile changed. A narrow exception to the rule that agents never change the owner's copy.
- (2026-12-06) No Claude Code session links in commit messages or pull requests: keep the other attribution lines, drop the session link (the guard refuses it).
- `main` is protected on GitHub (pull requests only, no approvals needed, admins included, no force pushes or deletion): the backstop behind the guard; `new-work.sh` warns if it is off.
