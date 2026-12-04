# Decisions (archive)

> **Archive: never read at job start; search it with grep only when a question touches that area.**
> The rules from here that still bind future work are distilled in `harness/STANDING.md` (D124–D127
> live there too). Closed: new decisions go in each job's own `DECISIONS.md` (D126).

Every decision the owner made or that was assumed on their behalf, D1–D123. Later entries supersede
earlier ones on the same point. Status values: **answered** (owner said), **assumed** (owner didn't
answer a non-visual decision in time; the recommendation was taken and can be reversed), **pending**.

D1–D121 come from the 2026-11 learning rework (branch `rework`, archived in
`work/2026-11-rework/`); "the rework", "phases" and task ids in them refer to that job.

---

## D1 — Work on a `rework` branch — answered 2026-11-24
**Yes.** All work happens on `rework` (in a separate worktree). Pushing `rework` for Vercel previews
is fine. **Merge to `main` only once everything is done, after the owner's go-ahead from testing
the app themselves.** No per-phase merges.

## D2 — Where the harness runs — answered 2026-11-24
**Remote Control from the owner's Mac**, driven from their phone. The Mac must stay on.

## D3 — Replace step-by-step tests with oracle and rule checks — answered 2026-11-24
**Yes, on the condition** that the result tests only the critical flows and improves testing
overall. See `TESTING.md`.

## D4 — Unanswered non-visual decisions — answered 2026-11-24
**Yes:** if the owner hasn't answered a decision they'd never see (no visual or behavioural change),
go with the recommendation and log it here as *assumed*, reversible. Visual decisions always wait.

## D5 — Rewrite the engine (all 8 adapters + landing engine) — answered 2026-11-24
**Yes.**
Asked in H.2. Everything from Phase 0 on depends on it.
*Analogy:* replacing the wiring of a house before adding smart lights — the walls stay, but every
room gets touched once.
**Recommend Yes.**

## D6 — "Run it yourself" as the flagship — answered 2026-11-24
**Yes.** Watch / Predict / Run it switch; feedback names the misconception.
Asked in H.2.
*Analogy:* a driving lesson where you hold the wheel and the instructor only speaks when you're
about to go wrong, instead of watching dashcam footage.
**Recommend Yes.**

## D7 — Which new algorithms (Phase 4) — answered 2026-11-24
**Topological sort, Kruskal, A\*** (the three recommended). Not now: Tarjan SCC, bridges/articulation
points, Floyd–Warshall. **No landing pages for them yet** — the owner decides per algorithm after
trying them in the app.
Asked in H.2, as yes/no per algorithm: topological sort (Kahn's + DFS finish order), Kruskal with
union-find, A* with heuristic toggle, strongly connected components (Tarjan's), bridges and
articulation points, Floyd–Warshall. Also: does each new one get a landing page?
**Recommend** topological sort, Kruskal, A* (each teaches one new idea); the rest later.

## D8 — Full phone parity — answered 2026-11-24
**No.** Phones get a view-only version of the new learning features first (stepping, scrubbing,
reading the canvas must still work and not break); full phone support (notebook as a bottom
sheet, Run it by tapping) comes after desktop is finished, as Phase 5 in `PLAN.md`. The existing
phone layout and the landing pages on phones must not regress.
Asked in H.2. Notebook as a bottom sheet, Run it by tapping, on phones from day one?
*Analogy:* building the ramp at the same time as the stairs, instead of retrofitting it later.
**Recommend Yes** (the owner reviews from a phone).

## D9 — Approve the plan's acceptance criteria — answered 2026-11-24
**Yes.** Phases 0–4 approved as summarised to the owner.
Asked in H.2: the per-phase summary of what a learner will be able to do (`PLAN.md`).

## D10 — Step-link URL format — answered 2026-11-25
**Human-readable**, extending today's graph links: `?algorithm=<id>&graph=<existing graph code>&from=<label>&to=<label>&step=<n>`
(exact parameter names can be settled in 0.6 as long as they stay readable). Public contract: once
shipped, old links must keep working.

## D11 — Narration voice (0.1 calibration) — answered 2026-11-24
**Yes.** Calm, present tense, one sentence per step, no full stops, plain words ("final" not
"settled", ∞ introduced as "unreached"). Template for all algorithms. Sample: "C is the closest
node in the queue, at 2, so its distance is final; checking its edges improves B to 3 and E to 11".

## D12 — Every-edge detail shows the sum — answered 2026-11-24
**Yes.** Each check shows its arithmetic and the outcome or the reason nothing changed: "C → B costs
1: 2 + 1 = 3 beats 4, so B's distance drops to 3"; "C → A: A's distance is already final, so skip it".

## D13 — Stop at the destination — answered 2026-11-24
**Yes.** When a pathfinding run reaches its destination it stops; the destination's neighbours are
not updated on that step. Today's app quirk (neighbours updated on "Found destination") goes away
when the app consumes frames (0.4). Applies to every pathfinding algorithm with an early stop.

## D14 — Overview bookend steps — answered 2026-11-24
**Yes.** Overview gets a "Start" step that sets the scene and a final "read the answer" step (e.g.
route and total). Runs are two steps longer than today once the app consumes frames (0.4).

## D15 — Bellman-Ford when start = destination — assumed 2026-11-24
**Answer at once** ("the route is just A, total distance 0") without running, as the app does today,
even if a negative cycle passes through A. Rare edge case, no change from today. Reversible: make
it run first and possibly end with "negative cycle".

## D16 — Make DFS a textbook depth-first search — answered 2026-11-24
**Yes**, applied in 0.4 (DFS and DFS pathfinding; golden files and the DFS nesting rule change with it).
Today's DFS and DFS pathfinding mark a node as seen when it is pushed, so a node already waiting on
the stack is never reached from a deeper node (golden: "E → C: C is already on the stack, so skip
it"). The landing pseudocode and task 1.3 (d/f times, tree/back/forward/cross edges) assume the
textbook version. **Recommend Yes**, applied in 0.4.

## D17 — Prim's shown as one shrinking cost per node — answered 2026-11-24
**Yes.** Keep node costs; the landing pseudocode is reworded to match in 0.5 (shown to the owner then).
The engine (and today's app) keeps one cheapest cost per node; the landing pseudocode describes a
queue of edges with stale ones skipped. **Recommend node costs**, and reword the pseudocode in 0.5.

## D18 — Prim's on a graph in pieces shows the partial tree — answered 2026-11-24
**Yes.** In the app, Prim's builds the tree over the start's piece and the last step names the nodes
it can't reach (as the landing page and narration already do), instead of the "Graph is not
connected" error. Applied in 0.4.

## D19 — Bellman-Ford: separate messages for no route vs negative cycle — answered 2026-11-24
**Yes.** e.g. "No route from A to F" vs "A negative cycle can lower the cost forever, so there's no
shortest route". Wording follows D11. Applied in 0.4.

## D20 — The answer lights in one step — answered 2026-11-24
**Yes.** The final step lights the whole route or cycle at once and the panel spells it out; no
edge-by-edge walk at the end.

## D21 — Bellman-Ford: one step per round, current best roads only — answered 2026-11-24
**Yes.** Overview steps are whole rounds; the canvas keeps only each node's current best incoming
edge lit (beaten ones go grey). Per-improvement detail is the "Every edge" level (1.5).

## D22 — Cycle detection shows backtracking — answered 2026-11-24
**Yes.** "Backtracking from node X" and "Starting again at node X" are steps in Overview.

## D23 — Textbook DFS moves a waiting node to the top of the stack — answered 2026-11-24
**Yes.** No duplicate pushes / "already visited, skip" pops. Pseudocode should describe this (0.5).

## D24 — One view: one step per change the algorithm makes — answered 2026-11-24
**Yes** (owner, after trying the 0.4 preview: Bellman-Ford collapsed to one step on the generated
graph; cycle detection found the loop with no visible backtrack or way-back moment). There is a
single step granularity for app and landing pages: one step per state change — a node taken off
the queue/stack, a distance/cost improving, a node joining the waiting list, backing up out of a
dead end, a loop found — plus the Start and answer steps. Checks that change nothing get no step
of their own but are named in the narration of the step they belong to.
- **Supersedes D21's per-round stepping**: Bellman-Ford shows one step per improvement, labelled
  with its round; a round that improves nothing is one "nothing improved, so stop" step. D21's
  "only current best edges stay lit" still stands.
- Cycle detection: "found the way back" (back edge) is its own step, drawn so it stands out.
  The app's generated cycle-detection graph gets a dead-end branch so backing up is visible.
- **Plan change:** the Overview / Every-edge detail switch in 1.5 is dropped; D12's sums still
  appear in the narration of the steps that change something.
- Order agreed: inspect + commit 0.5 as built, then task 0.5b applies the single view once (app
  and landing share the step grouping), then one preview for the owner covering both, then 0.6.

## D28 — Step links without a graph, for random-default algorithms — assumed 2026-11-25
BFS, DFS, BFS/DFS pathfinding and Prim's generate a random graph on each load, so a step link
without `graph` would land on a different moment each time. For those, a link without `graph`
ignores `from`/`to`/`step` and opens as today (algorithm selected, waiting for a tap). Dijkstra,
Bellman-Ford and cycle detection have fixed default graphs, so links without `graph` work for them.
Links whose `graph` can't be read also ignore `from`/`to`/`step`. Not shipped yet, so no existing
link changes. Reversible.

## D25 — One-change-per-step pacing confirmed on the preview — answered 2026-11-25
**Yes.** The owner tried Bellman-Ford and cycle detection on the 0.5b preview; keep this pacing
everywhere (app and landing pages).

## D26 — Reworded pseudocode accepted — answered 2026-11-25
**Yes.** Keep the 0.5/0.5b wording (DFS "last to first", "u is done once all it pushed are done";
Dijkstra/Prim's "v joins or moves up the queue"; the other rewordings listed in 0.5).

## D27 — Two small landing-page touches — answered 2026-11-25
**Yes.** (1) Reword the "how it works" lists on `/algorithm/prims` (one cost per node, D17) and
`/algorithm/dfs-pathfinding` (stack + parent walk, not recursion) to match their code. (2) On
`/algorithm/cycle-detection`, the loop-closing edge is drawn in the cycle colour on its own step,
as in the app. Nothing else on the landing pages changes.

## D29 — Phase 0 accepted; continue to Phase 1 — answered 2026-11-25
**Yes.** Owner saw the Phase 0 checkpoint (step links to key moments, landing pages) and approved
moving on. Assumed items reported at the checkpoint and not reversed: D15, D28, missing/0 step
opens the Start step, a refused run from a link keeps the algorithm selected.

## D30 — DFS-pathfinding FAQ and description say "stack" — answered 2026-11-25
**Yes.** Third small landing touch (after D27): the FAQ answer and the page's search-engine
description on `/algorithm/dfs-pathfinding` use the stack wording instead of "recursively explores".
Nothing else on the page changes.

## D31 — Parallel-edge sentences use plain counts — answered 2026-11-25
**Yes.** After 0.7 failed inspection twice on "both"/"all N" being inexact (Bellman-Ford, then
cycle detection, which stops part-way), merged parallel-edge sentences always use plain counts
("Two A → B edges …", "3 B → A edges …") and never "both"/"all". These sentences are unreachable
from the editor today. Settles the 0.7 repeat-failure stop.

## D32 — Settings button hidden during a run below 450px — assumed 2026-11-25
On phones under 450px wide the step controls span the top and already covered the settings button
during a run; it is now hidden until Done (wider screens keep it). Flagged twice as an owner
question by inspectors; recommendation taken (nothing usable is lost). Reversible.

## D33 — Run design: Notebook — answered 2026-11-25
**Notebook** (lab `?v=notebook`): a side panel on desktop with the step's sentence, then **one** of
Code (the step's line lit) or State (distance table with old value struck through, or the queue /
stack view), plus the scrubber. On phones: the lab's bottom card, view-only (D8; the full bottom
sheet with interaction stays Phase 5). Owner chose this over the recommended Caption-based mix.

## D34 — All helpers on the graph — answered 2026-11-25
**Yes.** With the Notebook, the graph still shows Caption's fuller set: a distance badge on every
node from the start (∞ until reached), a queue/stack position number on waiting nodes, and word
labels on back / forward / cross edges in depth-first search.

## D35 — New state colours kept — answered 2026-11-25
**Yes.** Keep the lab's node/edge state colours in all three themes; nudge Blueprint's cross-edge
colour away from the "just changed" yellow during productionising.

## D36 — Sideways phones get the full-height side Notebook — answered 2026-11-25
**Yes.** Short windows (phones held sideways, e.g. 844×390 and 667×375) get the full-height side
panel with the step keys in its head; the graph keeps clear of every bar. Settles the 1.4
repeat-failure stop on landscape layout.

## D37 — Zoom below 50% when needed to keep the step's change clear — answered 2026-11-25
**Yes.** On small sideways phones, big graphs may zoom out further than 50% so the step's change
is never under the Notebook; the change is kept clear first. Upright phones and desktop unchanged.

## D38 — 3D slides aside for the Notebook — answered 2026-11-25
**Yes.** In 3D during a Step run the graph shifts left so nothing hides behind the Notebook.

## D39 — Notebook accepted in the app — answered 2026-11-25
**Yes.** Owner tried the 1.4 preview (desktop, phone upright and sideways) and accepted it as built.

## D40 — Answer step shows only the answer — answered 2026-11-25
**Yes.** On a run's answer step, waiting rings and queue/stack place numbers disappear; the route or
tree, final distances and finished nodes remain. Built in 1.5.

## D41 — Narration does not name DFS edge classes — answered 2026-11-25
**No change.** Sentences stay as they are; the graph's word labels carry back/forward/cross.

## D42 — Small look details kept as built — answered 2026-11-25
All twelve kept: darker Tungsten finished fill; chevrons on all final parent links incl. the route;
Bellman-Ford negative-cycle parent links shown looping; badges clear on Done (route stays); edge
words on the edge; thick current branch; phone bottom toolbar and settings hidden during a Step run
(pinch to zoom); run-start zoom-out on phones with the true % shown; no close button on the desktop
Notebook; Notebook only in Step mode; long sentences scroll after four lines on small phones;
reduced motion makes all zooms jump. (Also kept as built, flagged earlier: runs open on the Start
step, incl. Auto; forward edges shown when the deeper node is visited; generated graphs fit small
on phones; pinch after a <50% fit snaps to 50%; sideways small phones lose the zoom buttons.)

## D43 — Phase 1 accepted; continue to Phase 2 — answered 2026-11-26
**Yes.** Assumed items reported at the checkpoint and not reversed: Bellman-Ford marks only the
first negative-edge lowering; DFS marks only its first back edge; round markers thin out on long
runs and give way to the negative-edge marker on the same step.

## D44 — Timeline markers as built — answered 2026-11-26
**Yes.** "R3"-style round labels (full words on hover/screen readers and in the sentence), ruler-like
thinning, answer and found always kept.

## D45 — Drop DFS edge labels (back / forward / cross) — answered 2026-11-26
**Drop them.** Supersedes D34's word labels and 1.3's tree/back/forward/cross colours and dashes in
the app (owner found them confusing). Depth-first search shows only the roads it travels, the
current branch and finished nodes. Cycle detection still lights the loop-closing road in the cycle
colour on its own step and keeps its "loop" timeline marker; DFS's "back edge" timeline marker goes.
The engine may keep reporting classes internally (rule checks rely on them).

## D46 — Drop DFS discovery/finish times on nodes — answered 2026-11-26
**Drop them.** Nodes no longer show "d/f". Supersedes 1.3's d/f labels. Engine times may stay
internal for rule checks.

## D47 — Fix cycle detection on mixed directed/undirected graphs — assumed 2026-11-26
Bug found by 2.1's steering: in mixed graphs, whether a loop is found depends on edge order (the
undirected edge back to the parent is skipped even when the cycle uses a directed edge in). Fix as
its own task before 2.2 enables Run it for cycle detection, with an order-independent oracle.

## D48 — Run it accepted — answered 2026-11-26
**Yes.** Owner tried Dijkstra, BFS and cycle detection in Run it on the 2.2 preview.

## D49 — Hint: a clue first, the answer on the third try — answered 2026-11-26
**Clue first.** After the second wrong try, the hint restates the rule for that algorithm (e.g.
"the closest waiting node wins"); after a third wrong try it names a valid node. Built in 2.3.

## D50 — BFS stays strict — answered 2026-11-26
**Strict.** Only the queue's front or nodes that joined with it are accepted; a same-depth node from
a different parent is a named misconception.

## D51 — Run it details kept — answered 2026-11-26
Asks at every choice with more than one waiting node; quiet "Yes, D" (+ tie note); no queue numbers
in Run it; Predict hidden until 2.4; Bellman-Ford Run it disabled with reason; runs start in Watch;
switching mid-run continues; Watch afterwards shows the learner's run; keyboard picking not advertised.

## D52 — Drop queue/stack place numbers from the graph — answered 2026-11-26
**Drop them.** Supersedes D34's queue/stack position numbers on waiting nodes (built in 1.2). The
waiting ring stays; the State tab still shows the queue/stack in order. Applies in Watch (Run it
already hid them, D51). Done as task 2.3b after 2.3.

## D53 — Cycle-detection fresh graphs mix it up — answered 2026-11-26
**Mix it up.** About one practice graph in three has no loop; when there is one it isn't always behind
a dead end and a restart. Avoids teaching the pattern "there's always a loop, over there".

## D54 — Drop Prim's "closest to the start" misconception — answered 2026-11-26
**Drop it** (owner: "if we are making things more complex unnecessarily, drop it"). After two
inspection failures where the message could be false, the "closest-to-start" catalogue entry is
removed from Prim's; wrong picks get the remaining Prim's entries. Fresh Prim's graphs keep the
"every run has a tempting wrong choice" guarantee using those remaining entries.

## D55 — No Run it for cycle detection on mixed graphs — answered 2026-11-26 — SUPERSEDED by D56
Owner's suggestion ("constrain the graphs that show Run it"). Cycle detection's Run it is disabled,
with a short reason (like Bellman-Ford), on graphs that mix one-way and two-way edges; Watch still
works there. Removes the only case where the cycle clue / "finished" feedback could be false (the
mixed-graph climb). Fresh practice graphs never mix, so New graph is unaffected. Settles the 2.3
third-failure stop; one narrow extra round allowed.

## D56 — Run it works on every graph; reword instead of restricting — answered 2026-11-26
**Supersedes D55.** Cycle detection's Run it stays available on mixed graphs. The cycle-detection clue
and the "finished" feedback are reworded so they are true when a finished node closes a loop via
two-way edges (the mixed-graph climb). One narrow extra round, then a final check.

## D57 — Drop Bellman-Ford's "does round N lower any distance?" question — answered 2026-11-26
**Drop it** (the step counter gave the answer away; owner chose dropping over hiding the total).

## D58 — One learning mode: Predict merges into Run it — answered 2026-11-26
Owner: "I don't think we need both predict and run as separate tabs. Where applicable run becomes
predict and vice versa." The switch is **Watch / Run it**. Algorithms with choices: Run it as built
(learner picks the next node, misconception feedback, clue-first hints, New graph). Bellman-Ford
(nothing to pick): Run it asks a few Yes / No "does this road lower the distance?" questions at
decisive moments, explains why, plays on; the asked-about road always shows its weight. No separate
Predict tab, no round question, no Predict extra questions for the other algorithms. Rewinding
behaves like Run it (answers replayed; Start over to retry). Plan 2.4 changes accordingly.

## D59 — Phase 2 accepted; continue to Phase 3 — answered 2026-11-26
**Yes.** Assumed items reported at the checkpoint and not reversed: mixed-graph cycle fix; Bellman-Ford
edge order fixed and questions only when a road's start has a new distance; no New graph for
Bellman-Ford; no-loop cycle graphs play to "no cycle" in Step mode.

## D60 — Bellman-Ford Run it reply clears once the run moves on — answered 2026-11-26
**Yes.** The reply shows on the step that reveals the answer, then gives way to the run's sentences.

## D61 — Mixed-graph loops read the right way round — answered 2026-11-26
**Yes.** On cycle-detection graphs mixing one-way and two-way edges, the answer's arrows follow the
loop in the direction it is read, and the walk-back edges are briefly highlighted on the step where
the loop closes by walking back.

## D62 — Drop compare mode — answered 2026-11-26
Owner: "I think we can skip compare mode altogether. I don't see the value proposition." Task 3.1 is
removed from scope. The uncommitted 3.1 work was discarded (backup patch kept in the session
scratchpad: `compare-3.1-backup/`), and its smoke flows and shot moments removed. No `&compare=` link
parameter exists. The landing pages' own Experiment is unaffected.

## D63 — Drop scenario presets (example graphs) — answered 2026-11-26
Owner: "Yes drop the example graphs as well." Task 3.2 removed from scope; its builder was stopped
before it changed any file. Principle 8 (curated examples) is satisfied for now by fresh practice
graphs in Run it and the landing pages' experiments.

## D64 — Remaining scope confirmed — answered 2026-11-26
Owner keeps all remaining items: 3.3 share-a-moment button; 4.1 edge-list text input; 4.2 storage
views + 4.3 property flags; 4.4 the three new algorithms (topological sort, Kruskal, A*). Phase 5
(phone parity) stays planned.

## D65 — Phase 3 accepted; continue to Phase 4 — answered 2026-11-26
**Yes.** Phase 3 = share-a-moment only (compare D62 and scenarios D63 dropped).

## D66 — "Cannot be reached" lists read in name order — answered 2026-11-26
**Name order.** BFS/DFS/Prim's list unreached nodes in the order of their names on the canvas
(e.g. "1, 2, 3, 5, 6, 7, 9 and 10"), which also keeps shared links exact. Built with 4.1.

## D67 — Bellman-Ford reply pause kept — assumed 2026-11-26
Owner asked what happens now; told: while playing, the reply holds ~2.5 s then plays on; stepping
by hand shows it only on its step. Kept as built unless the owner asks for "wait until Play".

## D68 — No two nodes may show the same name — answered 2026-11-27
**Yes, refuse.** Renaming a node on the canvas to a name another node already shows (including
clearing a label back to a number another node shows) is refused with a short note (e.g. "C is
already taken"). Together with the edge list's own checks, duplicate visible names become
impossible; the edge list never locks over them and every graph can be shared. Settles 4.1's
repeat failure on duplicate names. Also (orchestrator): the 40-node edge-list message states the
truth ("the edge list holds at most 40 nodes; this graph has 45"), and the panel stays editable.

### D69 — Extras only on roomy screens (answered 2026-11-27)
Graph facts (4.3) kept crowding the Edge list on in-between screen sizes (three inspection FAILs).
Owner: "we can choose to ignore certain features in smaller screen sizes if they don't add value on a
smaller screen. Identify and make sure those only appear on bigger screens where the user doesn't
feel overwhelmed by the noise."
**Decision:** the facts footer shows only on roomy screens (≥ 1024 wide and ≥ 700 tall, one shared
check); smaller screens get the Edge list exactly as before 4.3. Refusals (naming and lighting the
edge) stay on every screen. Other small-screen extras are audited and put to the owner as a batch.

### D70 — Facts' "why" puts the reason first; long walks shortened (assumed 2026-11-27)
A long cycle or odd-loop walk pushed the explanation out of the fixed 3-line "why" box. Assumed:
each why states the conclusion first and shortens long walks ("A – B – … – K – A, 11 edges"); the
canvas lights the whole loop. Also assumed (inspector-recommended, easy to reverse): Prim's
one-way refusal is now the same amber pre-run warning as Dijkstra's (was a red error + buzz); Esc
closes the Edge list from any control in it except the text box. Owner can reverse at the Phase 4
checkpoint.

### D71 — Phones hold up to 15 nodes (answered 2026-11-27)
4.4a's State tab ran out of room on phones with 25–40-node graphs. Asked whether to scroll the whole
tab; owner answered No and proposed instead: "Maybe we can limit the number of nodes in mobile in
zoomed out view for better experience? We then don't need to think of such workarounds."
**Decision:** on phones (upright or sideways) a graph holds at most 15 nodes, the Generate maximum.
Assumed details (easy to reverse): adding a 16th node by tap or by the edge list is refused with a
short note; a link or graph with more than 15 nodes still opens on a phone, but runs are refused with
"open it on a bigger screen". Phone layouts only need to work up to 15 nodes. New task 4.3b.
Owner's general preference (with D69): limit features on small screens rather than build layout
workarounds.

### D72 — Phone State tab shows only the key lines for Kruskal and topological sort (answered 2026-11-27)
Two inspection FAILs on squeezing pinned lines plus a table into the phone State tab. Owner: Yes —
on phones (the D71 phone check) the State tab shows only the key lines in full (Kruskal: groups and
tree total; topological sort: order and ready list); the edge-list and in-degree tables appear only on
bigger screens. The current edge/node is already named in the sentence and lit on the canvas.

### D73 — Small-screen State tab scrolls as one page with a fade; tables only on roomy screens (2026-11-28)
Third FAIL on fitting Kruskal/topological sort State lines into small panels (15 nodes, 5-letter
names, small sideways phones; short laptop windows cut the lit row).
- **Answered (owner, Yes):** when the key lines don't fit, the State tab scrolls like any phone page,
  with a soft fade at the bottom showing there's more. The sentence above always stays whole.
- **Decided under D69 (extras only on roomy screens):** the edge / in-degree tables show only on
  roomy screens (≥ 1024 × 700); everywhere else the State tab shows only the key lines (extends D72
  beyond phones to short/narrow windows).

### D74 — Accuracy audit fixes (assumed 2026-11-29)
Owner asked for an algorithm accuracy audit. Result: no algorithm designed wrong; a few false
statements. Assumed, easy to reverse:
- Bellman-Ford keeps textbook behaviour (any negative cycle reachable from the start stops the run),
  but its message no longer claims "no shortest route" for the chosen destination: it names the
  loop and says the distances can't be trusted. A single two-way negative edge is explained as a loop
  for routes ("you can go back and forth along it"), so it no longer contradicts the facts panel.
- Bellman-Ford with start = destination still runs its rounds, so a negative cycle through the start
  is caught (was "distance 0").
- Cycle detection's pseudocode gains the line for the mixed-graph "walk back along two-way edges"
  check it already does, and that step lights it.
- Landing-page prose fixed to match the pseudocode and app (DFS steps, Bellman-Ford early stop,
  Prim's "must be connected", "exactly once" FAQs, DFS-pathfinding memory).
- Tests strengthened: independent valid-pick rules, Bellman-Ford oracle covers start = end and the
  refusal claim, labelled nodes in the random suite.

### D75 — Drop the 3D view; keep the view menu (answered 2026-11-29)
Owner asked whether 3D should be dropped or made useful. A read-only review found it shows less
than the flat views (no distances, rings or changed edge; Kruskal's groups invisible), clashes with
the calm token-only look (glossy hard-coded colours), and its ~1.1 MB chunk is precached for every
visitor including phones. Owner: **Yes, remove 3D**; **No** to hiding the view menu — it stays,
offering the two flat views (SVG / Canvas). A stored "3D" choice opens the normal view. The "rising
water" Dijkstra idea is noted for possible later lab work, not planned.

### D76 — Later objective: a "tidy the graph" button (owner request 2026-11-29)
Owner: "Add another objective for later which is a clean up or beautify kind of button which ensures
that the graphs on the screen look good to distinguish via nodes and edges. This can mean zooming
out a bit and spacing nodes and edges etc." Added to the plan as a later item; details (moves nodes
for good vs view only, undo, animation, phones) to be put to the owner when it's scheduled.

### D77 — No gesture mode; no two-finger undo (answered 2026-11-29)
Owner asked for research on a finger-gesture mode (webcam hand tracking with an on-screen pointer)
to decide whether to plan it. Research (plan/research/gesture-mode.md): feasible on-device, but
less accurate and more tiring than mouse/touch and mainly a novelty. Owner: **No** to a lab
prototype; **No** to a two-finger-tap undo on touchscreens.

### D78 — Phase 4 accepted (answered 2026-11-30)
Owner: Phase 4 looks right — continue to Phase 5. Assumed decisions listed in the checkpoint stand
(D70, D73's roomy-table rule, D74, Kahn's, Kruskal forest, A* guess in text and whole numbers,
counted long sentences, uncapped sentence, Prim's amber refusal, Esc closes the Edge list).

### D79 — Phones skip four extras (answered 2026-11-30)
From the D69 small-screen audit, owner picked all four: on phones (D71 phone check) (1) the
Notebook has no Storage tab during a run; (2) the timeline keeps only the found/answer marks;
(3) the speed control is hidden (Auto/Step stays); (4) the Edge list is read-only — List/Matrix to
read, no Text typing; typing happens on bigger screens.

### D80 — No-start algorithms start on pick (answered 2026-11-30)
Topological sort and Kruskal start their run as soon as they're picked; no "Select any node to
start" tap.

### D81 — Topological sort's Run it hides the ready rings (answered 2026-11-30)
In Run it, ready nodes look like the rest; the learner finds a node at 0 from the counts. Watch keeps
the rings.

### D82 — Run it stays off phones (answered 2026-11-30)
Owner, on task 5.2: "Run it doesn't need to be on phones. Keep it excluded." Task 5.2 dropped;
phones (D71 check, incl. short windows) Watch only. The stopped builder had changed nothing.

### D83 — Phase 5 accepted; next the Tidy button (answered 2026-11-30)
Owner: Phase 5 looks right — continue to L.1 Tidy button, then final acceptance.

### D84 — Phone sheet kept as built (answered 2026-11-30)
Two heights, fixed peek height for the run, timeline and Copy link only at half.

### D85 — Short windows count as phones (answered 2026-11-30)
Windows 500px tall or less get the phone view (no Run it, no Storage, no speed, read-only edge
list, 15-node limit).

### D86 — Kruskal's skipped road is dashed (answered 2026-11-30)
When Kruskal skips a road that would close a loop, that road is drawn dashed (with its lit loop), so
a skip never looks like an add.

### D87 — Tidy button details (answered 2026-11-30)
- Gentle: keeps the layout roughly as drawn; pushes crowded nodes apart and reduces crossings.
- Moves the nodes for real (shared links show the tidied graph); one Undo restores everything.
- Nodes glide to their new places; reduced motion jumps.
- Not available during a run; only while building/editing.
Assumed (easy to reverse): the button is in the toolbar on every screen size, phones included.

### D88 — Generate always shows the whole new graph (owner request 2026-11-30)
Owner: "when a person clicks on Generate, the graph created is always totally visible in the view.
This is easy to bigger screens but on smaller screens the generated graph nodes are outside the
current view. This is just ensuring the zoom level is appropriate to ensure graph is fully into the
view of the user." → After Generate, the view fits the whole new graph to the free canvas (clear of
bars and panels), at the largest zoom up to 100%.

### D89 — No Edge list on phones (answered 2026-12-01)
Task 5.4 failed its third inspection only on two rare paths with the Edge list open on a phone
during Generate. Asked whether Generate should close the list on phones; owner: "Remove the edge
list thing altogether in phones." → On phones (D71 check, including short windows per D85) the Edge
list button and panel are gone; the graph is edited on the canvas only. Laptops and bigger keep it.
Supersedes D79's read-only phone Edge list.

### D90 — Shared links keep the spacing (answered 2026-12-01)
L.1's inspector found that a tidied graph opened from a link was crowded again, because every link
squeezed the graph into one 640×420 frame. Asked whether links should keep the spacing the sharer
saw; owner: Yes. → Links stop shrinking big graphs: a graph bigger than the frame keeps its real
spacing (centred, rounded); smaller graphs still scale up to the frame as before. Old links open
exactly as before. The opened graph is fitted to the receiver's screen.

### D91 — Tidy may space nodes closer on phones (answered 2026-12-01)
Owner: Yes. → On phones Tidy may leave rims as close as ¾ of a node radius (1.5 radii on bigger
screens), so the whole tidied graph fits on one phone screen. Tidy never stretches a graph beyond
2× its drawn size.

### D92 — Busy phone graphs: as tidy as possible, never worse (answered 2026-12-01)
Owner: Yes. → On dense graphs (e.g. 15 nodes at the default 0.4 density on a phone) Tidy aims for
as few lines touching nodes as possible, never more than before, rather than zero. A graph Tidy
can't improve stays put (no undo step).

### D93 — Tidy grows a graph at most 2× (answered 2026-12-01)
L.1 failed inspection twice on the same point: busy graphs were spread 3–5× their drawn size and the
view dropped to its 50% floor. Owner: Yes to "stop at twice the size you drew". → Each axis of the
tidied graph is at most 2× the drawing's, across repeated presses. Exception: a tight pile of nodes
(too small to separate within 2×) may spread just as far as it needs to separate. Busy graphs keep
a few lines over nodes, never more than before (D92).

### D94 — A few extra crossings to clear lines off nodes (answered 2026-12-01)
Owner: Yes. → Tidy may add up to about 10% more crossings when that reduces lines running through
nodes they don't belong to. Otherwise every count (touching nodes, lines over nodes, label overlaps,
crossings) must be no worse than the drawing's.

### D95 — Stacked piles always spread (assumed 2026-12-01, follows D93)
Under D94's strict crossing rule, nodes stacked exactly on top of each other could not be separated
(their overlapping edges count as zero crossings, so any separation "adds" crossings), contradicting
D93's "a pile … would still spread as far as it needs". → When the drawing has touching nodes and
Tidy reduces them, the crossing limit is not applied; every other count must still be no worse.

### D96 — No "Already tidy" note (answered 2026-12-01)
Asked whether pressing Tidy on a graph it can't improve should briefly show "Already tidy"; owner:
No. → Tidy stays silent when nothing moves (the view still fits).

### D97 — Flat rows may grow taller than 2× (answered 2026-12-01)
Owner: Yes. → D93's tight-pile allowance applies per axis: a long flat row of nodes may spread up
and down beyond 2× its height (up to a √n grid's extent plus one row) so lines stop passing through
nodes; it keeps its left-to-right order.

### D98 — "Gentle" is strict (answered 2026-12-02)
L.1's fourth inspection found busy graphs coming out rearranged (as low as 73% of node pairs keeping
their left/right and up/down order; nodes crossing to the other half). Owner: Yes to "keep almost
every node on the same side as drawn, even if a few more crossings remain". → Order is measured
against the learner's drawing; Tidy keeps about 95% or more of pair orders and never moves a node
across the graph's middle.

### D99 — Big shared graphs open whole on phones (answered 2026-12-02)
Owner: Yes. → When a link opens a graph too big for an upright phone at 50%, the phone may zoom out
further (for that opened graph) so the whole graph shows; spacing and the run stay as shared.

### D100 — Tidy stretches only the tight direction (answered 2026-12-02)
Owner: Yes. → When only one direction is crowded (e.g. a tree's bottom row), Tidy grows that
direction, not both, so laptops stay closer to full size.

### D101 — T shortcut for Tidy (assumed 2026-12-02, easy to reverse)
Pressing T tidies (ignored while typing, in menus or during a run); listed in the shortcuts panel.
Applied (assumed, follows D98): in a dense hand-drawn clump, keeping the drawing's order wins over
clearing every line; a few clumps (about 3 in 120) keep 1–4 lines over nodes, with nothing touching.
D99 note: the lower zoom floor (20%) applies only to the fit when a big linked graph opens.

### D102 — Tidy: one last fix round, then the owner tries it (answered 2026-12-03)
After 7 inspections (the 7th failing a second time on "graphs left unchanged that could clearly be
improved"), asked how to proceed. Owner: Yes to one last fix round (dense graphs left unchanged;
exact stacks staying partly stacked); if the next inspection finds only rare corner cases, commit
and hand Tidy to the owner with the leftovers listed.

### D103 — Spread only the crowded cluster: later (answered 2026-12-03)
Owner: "Yes, later". → Follow-up after this release (L.2): Tidy spreads only a crowded cluster and
leaves far-off nodes where drawn. For now the whole drawing grows evenly up to 2× (D93).

### D104 — Big shared graphs open whole on every screen (answered 2026-12-03)
Owner: Yes. → D99's lower zoom floor for an opened big link applies on every screen size, not only
upright phones.

### D105 — Pin "Generate graph" on short screens (answered 2026-12-03)
Owner: Yes. → On short screens (sideways phones) the Custom tab's "Generate graph" button stays
pinned at the bottom of the Generate pop-up; the options scroll above it.

### D106 — "Select a node" hint keeps clear of the graph on sideways phones (answered 2026-12-03)
Owner: Yes. → On sideways phones the graph fits below the hint, so the hint never covers a node.

### D107 — Tidy keeps the paintbrush icon (answered 2026-12-03)
Owner: Yes. Tooltip "Tidy layout".

### D108 — The view stays whole after Done on a big shared graph (answered 2026-12-03)
Owner: Yes. → When a big shared graph opened whole (zoomed out past the usual floor, D99/D104) and
the learner presses Done, the view stays showing the whole graph instead of returning to normal size.

### D109 — A big opened graph stays whole through resizes (assumed 2026-12-03, follows D99/D108)
The lower zoom floor for a big opened link lasts while that graph is unedited (any edit, Tidy,
Generate or new link clears it), so an address-bar change or rotation during the run, and Done
afterwards, still show the whole graph.

### D110 — Landing pages for the three new algorithms (answered 2026-12-03)
Asked which remaining items to build before the merge; owner: "Landing pages sound good". → Task
5.7: topological sort, Kruskal and A* each get a landing page like the existing 8 (same template,
live graph, pseudocode, FAQ, search/share metadata, sitemap and llms.txt entries), with copy that
matches the engine exactly. Existing landing pages must not change. L.2 and the rare Tidy/pop-up
corner cases stay out of this release.

### D111 — Topological sort page keeps its stuck-run experiment (answered 2026-12-03)
Owner: Yes. → The experiment shows Kahn's running dry with B, D, F waiting after "F → B"; the FAQ
says the app checks for a loop before running.

### D112 — A* page keeps its 7-node graph (answered 2026-12-03)
Owner: Yes.

### D113 — "Open in app" from route pages opens whole and starts the run (answered 2026-12-03)
Owner: Yes, before release. → From every landing page whose algorithm needs a start and destination
(A*, Dijkstra's and the like), "Open in app" opens with the whole graph visible on any screen and the
page's run already started with the same start and destination.

### D114 — Kruskal experiment titled "Cut it yourself" (answered 2026-12-03)
Owner: Yes.

### D115 — Shared graphs open whole on phones (answered 2026-12-03)
Owner: Yes. → Any normal-size shared graph that would be cut off at 100% opens zoomed out to fit
(not below 50% upright) and stays whole after Done, whether it came from a landing page or a learner.

### D116 — Later: start-only landing pages auto-start (answered 2026-12-03)
Owner: "No, later". BFS, DFS, Prim's and cycle detection pages' "Open in app" keep waiting for a
start tap in this release; auto-starting from the page's start node is follow-up L.3.

### D117 — Later: algorithm-own-graph links fit on upright phones (answered 2026-12-03)
Owner: "No, later". `/?algorithm=<name>` links keep opening at 100% upright in this release;
fitting them is follow-up L.4.

### D118 — Merge the rework into main (answered 2026-12-03)
Owner: "Yes" to merging `rework` into the live app's main version, after the final preview
(the Vercel preview of commit f6beaac). Done through a
GitHub pull request so the owner's own checkout is never touched.

### D119 — The harness moves into the graphisual repo (answered 2026-12-03)
Owner asked to generalise the harness for any future feature, removal or code work so every new
session picks it up. Owner: Yes to living inside the repo. → CLAUDE.md (short), a `/work` skill
with the loop, builder/inspector agents, the guard and settings, the verify scripts and checks,
PRINCIPLES/TESTING/DECISIONS in `harness/`, one folder per job, this rework archived.

### D120 — Two job sizes (answered 2026-12-03)
Owner: Yes. → Small jobs (bug fix, wording, removing a button): one builder, the gate + smoke, one
inspector, commit, PR; owner questions only for visual choices. Large jobs: plan with phases,
checkpoints and decision logging, as in the rework.

### D121 — The browser checks are the permanent safety net (answered 2026-12-03)
Owner: Yes. → Every job keeps the full smoke suite (348 flows) passing before its pull request.

### D122 — Guard refuses file-changing shell commands in a main checkout (assumed 2026-12-03)
Sessions now start in the owner's checkout, so the guard also refuses shell writes there (redirects,
rm/mv/cp/touch, sed -i, --fix/--write, -u snapshot updates), on top of edits, commits and installs.
Easy to reverse.

### D123 — Open follow-ups live in harness/BACKLOG.md (assumed 2026-12-03)
L.2 (D103), L.3 (D116), L.4 (D117) and the listed rare corner cases move from the archived rework
status to a backlog file the /work skill reads, so new sessions see them. Each still starts only
when the owner asks.

### D124 — No backlog items for now (answered 2026-12-04)
Owner: no backlog items in the harness for now, but keep a provision. → BACKLOG.md becomes an empty
template that explains how to add an item; the rework follow-ups and corner cases are dropped from it
(they remain in the archived decision log).

### D125 — No mention of how the owner reviews (answered 2026-12-04)
Owner: don't mention things like the owner using a phone. → Harness docs drop "reviews from a phone",
Remote Control and "stand alone on a phone screen"; they keep "the owner doesn't read code: plain
language plus an analogy". App-level phone testing (devices, layouts) stays.

### D126 — Harness redesigned for lean context (answered 2026-12-04)
Owner: avoid long bloated sessions and agents derailing from reading every past decision; reshape the
harness from this experience. → Full decision log archived (searched only when needed); a short
standing-rules digest is read instead; job-local decisions and a short resume card per job; capped
agent reports; fresh agents after two fix rounds; an inspection budget with measurable criteria;
phase-sized sessions with handoff; rarely needed detail moved to on-demand reference files.

### D127 — The harness writes no temporary files into the repo (answered 2026-12-04)
Owner: the repo holds only files that can be checked in, or gitignored ones that are truly
essential. → Screenshots, scratch, logs and per-run output go outside the worktree (OS temp folder);
per-worktree machine state (the job's port) lives in the worktree's git directory, not the working
tree. Gitignore entries for harness temp paths are removed once nothing writes there.
