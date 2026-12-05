# Status

> **Archived job (2026-11 learning rework, branch `rework`).** Kept as history. Paths in here such
> as `verify/`, `plan/` and `shots/` refer to the old standalone harness folder; those pieces now
> live in `harness/` (`plan/DECISIONS.md` → `harness/work/2026-11-rework/DECISIONS.md`, `verify/` → `harness/verify/`).

The orchestrator updates this after every task, so any new session can resume from here alone.

**Current phase:** 4 (reach)
**Next task:** H.1 move the harness into the graphisual repo (D119–D121), on `rework` (main merged in, PR #59 squash-merged as 73001a8). Builder running. Later: L.2 (D103), L.3 (D116), L.4 (D117).
**Waiting on the owner:** nothing (D59–D61)

## Log

| Date | Task | Result | Commit | Notes |
|---|---|---|---|---|
| 2026-11-24 | H.1 | Done (by the planning session) | — | `rework` branch + worktree created from `main` @ a6bdbba. Gate green (lint, tests, build). Smoke 13/13, and proven to fail on a bad flow. Shots work in 3 themes × desktop/phone (dev react-scan overlay stubbed out). Guard hook verified in a headless session: push to main blocked; builder and inspector agents load. |
| 2026-11-24 | H.2 | Done | — | Owner answered D5 yes, D6 yes, D7 topo sort + Kruskal + A* (no landing pages yet), D8 **no** (phones view-only first → new Phase 5), D9 plan approved. |
| 2026-11-24 | 0.1 | Passed (gate; inspector 1st round) | f770a4a | Engine + Dijkstra pilot. App Dijkstra deep-equal to old output on 20k random graphs. Golden: `src/algorithms/engine/__golden__/dijkstra.md`. Added `.tsc-node` to eslint ignores (build output broke lint on every 2nd gate run). Pushed `rework` (first push). |
| 2026-11-24 | 0.2 | Passed (gate; inspector 1st round) | 8f9de7d | 7 adapters ported; shared `adapters/search.ts` for BFS/DFS + pathfinding. Old vs new step output deep-equal on ~196k runs (builder) and ~2.4k/algorithm (inspector). 7 new golden files. `narrate(events, detail, algorithmId)`. |
| 2026-11-24 | 0.3 | Passed (gate; inspector FAIL once → fixed → PASS) | 9ff8b91 | FAIL: nothing checked the answer the app/landing actually show (`execute()`/`runAlgorithm`); fixed with two TEMPORARY oracle checks (delete in 0.4 / 0.5). Test code 2,939 → 1,029 lines, 195 → 81 tests, 17 → 7 files. Past bug fixes re-checked by mutation. |
| 2026-11-24 | 0.4 | Passed (gate; inspector 1st round) | bf989ec | App plays from frames, one step per Overview group; `buildTrace` + coarse step model gone; new `runView.ts`, `adapters/refusals.ts`. D13/D14/D16/D18/D19 visible. Landing keeps old steps in TEMPORARY `src/landing/legacySteps.ts` until 0.5. Smoke 26 flows. |
| 2026-11-24 | 0.5 | Passed (gate; inspector FAIL once → fixed → PASS) | df39cf3 | Landing pages play the shared engine (`src/landing/run.ts` thin adapter; `walkedAt`/`lineAt`/`traceAt` in `runView.ts`); one pseudocode copy per adapter, reworded to match what runs. FAIL: lit line was often a skip. Smoke 50 flows. |
| 2026-11-24 | 0.5b | Passed (gate; inspector FAIL once → fixed → PASS) | 69a93ff | One view (D24): `stepEnds(events)` one change per step, app + landing; `oneChangePerStep` rule. BF generated graph 23 steps over 2 improving rounds (depends on node list order in `generateWeighted`); cycle graph = ring + dead end below node 4 (fits 390px). FAIL: cycle graph overflowed phone. |
| 2026-11-25 | 0.5c | Passed (gate; inspector FAIL once → fixed → PASS) | 02dbc47 | D27 landing touches (Prim's + DFS-pathfinding how-it-works lists; cycle page loop edge in cycle ink); BF true minus + improved chip always visible; parallel-edge pairs named once in all narration. FAIL: improving edge's twin still named separately. |
| 2026-11-25 | 0.6 | Passed (gate; inspector FAIL once → fixed → PASS) | ff1441f | Step links `?algorithm&graph&from&to&step` (D10); `stepLink.ts` encode (null if not exact) / decode; `buildRun.ts` shared with tapping; D28 random-default graphs need `graph`. FAIL: unreadable graph still applied from/to/step. Smoke 67 flows. Builder hit the 5-hour usage limit once; resumed. |
| 2026-11-25 | 0.7 | Passed (gate; inspector FAIL ×2 on 'both/all' wording → owner D31 plain counts → PASS) | 3780c41 | DFS-pathfinding FAQ + description say stack (D30); settings hidden during a run <450px (D32); parallel-edge narration plain counts, capitalised steps. Open: cycle detection skips every parallel undirected edge back to the parent (algorithm logic, later). |
| 2026-11-25 | 1.0 | Passed (gate; inspector 1st round) | ecc53d0 | `/rework-lab` (preview-only via `__REWORK_LAB__` from VERCEL_ENV): Caption / Notebook / Score variants, `?v=`, step links work. 12 new tokens ×3 themes. For 1.1–1.5: marker pins colour-only; Tungsten done-vs-open contrast weak; DFS d/f + edge classes computed in `src/lab/model.ts` → move into engine (1.3); Score grid has no keyboard; '← Lab' button should read 'App'; theme-playground has an old console error (svg height auto). |
| 2026-11-25 | 1.1 | Passed (gate; inspector 1st round) | 0d0418f | Waiting/current/done rings & fill in SVG + Canvas (`rolesAt` → `runState`); Tungsten done fill #202522; rule `doneStaysDone`. Owner Qs for Notebook preview: hide waiting rings on the answer step (inspector recommends hide); keep darker Tungsten done (recommend keep). |
| 2026-11-25 | 1.2 | Passed (gate; inspector 1st round) | 82a3765 | Value badges (∞ until reached), old→new + accent edge, parent links/chevrons, queue/stack place numbers; `runMarksAt` shared, `RunMarks.tsx`/`runMarkShapes.ts`/`runRenderer.ts`; rule `parentLinksFormTree`. Perf nit: canvas marks rebuilt each render (memoise). Changed badge can cover a nearby edge weight. |
| 2026-11-25 | 1.3 | Passed (gate; inspector 1st round) | 2167ac0 | d/f times + tree/back/forward/cross (colour+dash+word) from the engine; lab derivation deleted; rules `dfsTimesNest` (reported times) + `edgeClassesMatchTimes`; Blueprint cross #f7a1dc. Owner Qs for preview: word pills sit on the edge; thick current-branch look; forward shown when deeper node is visited. Narration naming the class → decide in 1.4. |
| 2026-11-25 | 1.3b | Passed (gate; inspector FAIL once → fixed → PASS) | d9d8d1a | One classify event + explicit `loop` mark (landing reader updated, identical); loop badge outline fixed; run-fit `useRunFit.ts` (phones, avoids bars, min 50%), reduced motion jumps all viewport moves. FAIL: fit skipped <390px phones + ignored reduced motion. |
| 2026-11-25 | 1.4 | Passed (gate; inspector FAIL ×2 → owner D36–D38 → PASS round 3) | 6929d9f | Notebook replaces trace panel (`Notebook.tsx`, `notebook.css`): narration + Code/State, step keys + plain scrubber; bottom card on upright phones; side panel on desktop + short windows; run opens on Start step; run-fit avoids all bars/panel, <50% on short windows; 3D slides aside. Verified 0 hidden at every step × 10 sizes. Nit: scrubber thumb 1px past panel edge (fix in 1.5). |
| 2026-11-26 | 1.5 | Passed (gate; inspector FAIL once → fixed → PASS) | 5fa8c9f | Timeline marks via shared `keyMoments` (rounds, first negative-edge lowering, found, first back edge/loop, answer); `place()/fit()` thinning, never outside the row; D40 answer step clears waiting marks; rule `keyMomentsMatchEvents` both directions. Notes: thumb covers bottom of current mark (dark); loop mark colour vs back-edge colour mismatch in Blueprint; 20-node stress ring at 375×667 hits the fit floor. |
| 2026-11-26 | 2.1 | Passed (gate; inspector FAIL once → fixed → PASS) | 39b30af | `decide` events + `choices.ts` (`firstOption`, `decide()`, `steer`); valid sets verified exact by independent brute force (7 algorithms, 0 mismatches); steering checks + `decisionsAreHonest`; default runs identical to before. FAIL: cycle detection didn't offer in-progress (loop) picks. Always use `steer` in 2.2 (direct invalid policy throws). |
| 2026-11-26 | 2.1b | Passed (gate; inspector 1st round) | 69afcc0 | DFS class pills/colours/dashes + d/f badges removed (D45/D46), app + lab; loop road in cycle colour on its step; DFS back-edge marker gone; `--color-edge-back/forward/cross` tokens removed. Owner Q later: in Paper the loop colour ≈ the 'changed' colour (recommend leave). Lab Key could add a loop entry. |
| 2026-11-26 | 2.1c | Passed (gate; inspector 1st round) | cdad7f0 | Mixed-graph cycle detection: parent-edge skip by specific edge + climb from a done node; order-free oracle (simple cycles, proven equivalent); steering covers mixed graphs. Verified 280k shuffled runs. Owner Qs (visual, batch with 2.2 preview): mixed cycle answer arrows follow the search not the cycle (recommend fix); show the walk-back on the climb step (recommend); pseudocode stays. Narration nit: tighter climb wording. |
| 2026-11-26 | 2.2 | Passed (gate; inspector FAIL once → fixed → PASS) | 149445f | Run it (desktop/wide, not 3D): waits at decisions, click/ring/keyboard picks via `steer`; misconception catalogue `turns.ts` (Dijkstra, Prim's, BFS, DFS, cycle detection); hint after 2 tries; no place numbers in Run it; BF disabled with reason. FAIL: numbers leaked before a turn, arrow keys flipped mode, Run it in 3D, pacing test. |
| 2026-11-26 | 2.3 | Passed after 3 FAILs + owner-allowed narrow round (D54, D56) | d749bf1 | `freshGraph.ts` generator (tie + honest lure on every run, D53 cycle mix, weights 2–9); New graph + Bring it back (undo-safe); D49 clue→named hint; Prim's closest-to-start dropped (D54); cycle clue/'finished' true on mixed graphs (D56); no-loop cycle runs play in Step mode. Verified ~230k wrong picks true; 117 smoke runs. Notes: Dijkstra 'one short edge' diagnosis on tied routes; Bring it back after leaving the algorithm and editing a fresh graph undoes that edit (Redo restores). |
| 2026-11-26 | 2.3b | Passed (gate; inspector 1st round) | 1a953e6 | Place-number discs removed everywhere (D52); State tab order verified after steered ties. Note: phone run-fit ignores the run ring (ring ~2–3px from the edge) — polish in 2.4. |
| 2026-11-26 | 2.4 | Passed after FAIL → owner redesign D57/D58 → FAIL → fixed → PASS | ef442db | Predict merged into Run it: Watch / Run it only; Bellman-Ford Run it asks Yes/No road questions (`questions.ts`; decisive, never stale/repeated, ≤5, spaced), weight chip incl. 1, 'Nothing to ask on this graph — watch it play'. Phone run-fit counts the ring. 6,816 questions verified true. |
| 2026-11-26 | 2.5 | Passed (gate; inspector 1st round) | 6678f5b | D60 BF reply only on its step (+2.5 s hold while playing — owner Q at next preview); D61 mixed-graph cycle arrows follow the loop + walk-back lit on the climb step (new 'cycle' mark kind). Optional later: arrow on a two-way closing edge; rule check for cycle-mark direction. |
| 2026-11-26 | 3.3 | Passed (gate; inspector FAIL once → fixed → PASS) | 75753e6 | Copy link in the Notebook (`linkToStep` self-checks by decoding + rebuilding); named refusals; clipboard fallback; Run it opens the step to watch / refuses after diverging picks. Unreached lists now in scan order (`scanOrder.ts`) — only visible on the Weighted template. Phase 3 done (3.1, 3.2 dropped). |
| 2026-11-27 | 4.1 | Passed after 3 FAILs + owner-allowed narrow round (D68) | db2c0d6 | Edge-list panel (`edgeList.ts`, `TextPanel.tsx`): `A B 4` two-way, `A -> B` one-way; 0.5 s sync; shared undo; true errors; `freeId` numbering; canvas refuses taken names (D68); D66 name-order unreached lists (`nameOrder.ts`). Owner Qs pending: refuse names the panel/links can't carry (space # > → , ; |); `A -5` hint; panel placement/0.5 s/phone corner buttons; old links with duplicate labels open as linked. |
| 2026-11-27 | 4.2 | Passed after 2 FAILs (round 3) | 865f1a5 | Storage tab (List/Matrix) in the Notebook + Text/List/Matrix in the Edge list panel (`storage.ts`, `StorageView.tsx`, `storageAt`); `usePanelFit` keeps the graph clear of the panel outside a run. Owner Qs pending: close-after-typing a big graph jumps back off-screen (inspector: change → fix in 4.3), drag-under-panel slide, list order / used-edge-only / blanks / phone hint hidden. |
| 2026-11-27 | 4.3 | Passed after 6 inspections (3 FAILs on crowding → owner D69; then hover flicker, close-fit, long whys, test budget) | ac1f999 | `facts.ts` (one source; oracle-checked), Facts footer in the Edge list on roomy screens only (≥1024×700, `useIsRoomyScreen`), refusals name + light the edge on every screen, close-after-typing fits the free canvas. D69 answered, D70 assumed. |
| 2026-11-27 | 4.4a | Passed on criteria re-scoped by D71 (2 FAILs on phone State tab; the 2nd only for 25–40-node graphs) | a86827f | Topological sort (Kahn's): `topologicalSort.ts`, `count` event + `sort` answer, dag/twoWay facts, Run it catalogue, Order/Ready pinned above a table-only scroller, `landing?: false`. |
| 2026-11-27 | 4.3b | Passed first inspection | 594d29d | `PHONE_SCREEN` + `PHONE_NODE_LIMIT = 15` + `phoneNodeLimit()` in `useMediaQuery.ts`; canvas add / edge list refuse a 16th node on phones; big links open whole, runs refused (`tooBigToRun`). Owner Qs: what counts as a phone (iPad mini upright, short desktop windows); toast styles; deselect after a refused link run (inspector recommends); undo unlimited; edge list can swap nodes on big graphs. Small follow-ups: `useCallback` for `useNodeActions.addNode`; flaky prims steering test timeout. |
| 2026-11-28 | 4.4b | Passed after 6 inspections (phone State tab → owner D72, D73; dark fade) | 8c1f6d0 | Kruskal's MST: `kruskal.ts`, groups/forest answer, skip lights the loop, edge-pick Run it, counted long sentences; State tab key lines only off roomy screens with a mask fade; sentence uncapped; `--panel-bg-solid` header; steering timeout 20 s. |
| 2026-11-29 | 4.4c | Passed after 1 FAIL (greedy message on tied guesses) | a274196 | A* search: scaled straight-line guess (admissible + consistent, whole numbers, link positions), early stop, truthful "Dijkstra would settle", g/h/f State table on roomy screens, Run it catalogue with strict greedy rule. Builder was paused once by the weekly usage limit. |
| 2026-11-29 | 4.5 | Passed after 1 FAIL (landing copy) | a5432a4 | Audit fixes: BF start=end runs rounds; BF refusal names the loop (no false "no route"); two-way negative edge wording; cycle-detection climb pseudocode lines; landing copy truthful (complexity, memory, Prim's piece); per-frame lit steps on 6 landing pages; independent valid-pick rules, BF oracle, labelled suite. |
| 2026-11-29 | 4.6 | Passed after 1 FAIL (test budget, my brief) | 5eb2b8b | 3D removed: view menu Standard/Performance only, stored '3d' → svg (merge in settingsStore), three/r3f/drei/react-error-boundary gone; JS 2.30 → 1.21 MB raw, precache 3337 → 2225 KiB; public copy updated. |
| 2026-11-29 | 4.7 | Passed first inspection | 9996f5b | Fade only when ≥ half a line hidden; BF refusal lights its named loop (edges + nodes); Prim's counts trees > 5 edges; stable addNode; unused theme fields gone. |
| 2026-11-30 | 5.0 | Passed after 1 FAIL (D81 giveaways) + 2 pre-inspection rounds | 67aa95f | D79 phone extras (no Storage, found/answer marks only, no speed, read-only Edge list); D80 topo/Kruskal start on pick, refusals put the algorithm down, links omit `from`; D81 topo Run it turn shows nothing that points at a pick. Small polish later: "look for a count of 0" repeats once the clue shows. |
| 2026-11-30 | 5.1 | Passed after 1 FAIL (rotation refit) | b7e4fb0 | Upright phones: Notebook bottom sheet (peek sentence / half tabs+timeline+Copy link; drag, tap, keys; inert at peek); sideways keeps D36 side panel; run fit waits 2 frames after resize and ignores leaving bars; harness act() gained {resize}. Owner Qs: two heights, fixed peek, timeline at half, Copy link at half, learner view kept on turn. |
| 2026-11-30 | 5.3 | Passed first inspection | 76cca5f | Kruskal's skipped road dashed (cycle colour, 10/7, over its plain line); rest of loop solid; rule check extended. 5.2 dropped (D82). |
| 2026-12-01 | 5.4 | Passed after 3 FAILs + owner D89 extra round | 52952dd | Generate fits the new graph to the free canvas (settings key as obstacle, rotation refit incl. after runs); `fitFree` adds only overlapped bars; D89: no Edge list on phones (button, panel, phone code, 2 tests, 6 flows removed). |
| 2026-12-01 | 5.5 | Passed first inspection | 697d57e | Generate dialog scrolls within short screens (tabs fixed); narrowing to a phone with the Edge list open fits the graph; topo "count of 0" not repeated with the clue; stale comment gone. Owner Q: pin the Custom "Generate graph" button on short screens (inspector recommends). |
| 2026-12-03 | L.1 | Passed (8 inspections, 10 builder rounds; owner decisions D90–D104) | 241375b | Tidy button (toolbar + T): gentle relaxation (≥95% order, ≤2× growth, D91 gap floor, no count worse, ≤10% crossings to clear lines off nodes), unstack piles, nudge + even-growth fallbacks, phone fit, glide + one Undo, silent when nothing moves. Links keep real spacing for big graphs (D90) and open whole on any screen with or without a run (D99/D104). Zero-length edge NaN fixed. Owner-listed corner cases: ~4% of piles keep a node hidden when other nodes sit close by; small sideways phones (640×360) leave some piles touching. |
| 2026-12-03 | 5.6 | Passed (3 inspections) | cdf2216 | D105 pinned "Generate graph" on short screens; D106 sideways hint clear of nodes (generated graphs, algorithm links, upright→sideways); D108/D109 big shared graph stays whole through run, resizes and Done (floor lasts while unedited); Generate tab flash fixed. Polish noted: 640×360 Weighted boxes below the fold. |
| 2026-12-03 | 5.7 | Passed first inspection | 1bb0068 | Landing pages /algorithm/topological-sort, /kruskal, /astar (live graph, pseudocode, experiment, comparison, FAQ, metadata, sitemap, llms.txt, menu Learn more, More-algorithms cards). Existing 8 pages differ only by the 3 new cards. Polish queued: A* FAQ repeats Bellman-Ford; topo FAQ 'visualizer checks' vs page experiment; Kruskal experiment title; unused `landing?: false`. Owner Qs: topo cycle experiment, A* 7-node graph, Open in app on phones (cropped, no pre-selected start/destination), Kruskal title. |
| 2026-12-03 | 5.8 | Passed first inspection | f6beaac | Route landing pages' Open in app start the page's run (from/to) and open whole on any screen; other landing graphs open whole on phones; any normal-size shared graph that 100% would cut off opens whole (≥50%) and stays whole after Done; Kruskal 'Cut it yourself'; A*/topo FAQ fixes; `landing?: false` removed. Full smoke 348/348 (builder). |

## Notes for the orchestrator

- The phone layout crops the generated graph at 390px wide (seen in `shots/harness-check/`). It's
  existing app behaviour, not a rework regression; it may matter for D8.
- Running a step-mode run in a screenshot is fiddly until task 0.6 (step links). Before then, drive
  it with keyboard actions in `verify/moments.json` ("Skip to graph" focuses a node, arrows move,
  Enter selects). 0.1 added desktop-only moments `app-dijkstra-step1/4/9/end`.
- **Tell every builder/inspector: no bare `git stash`** — the stash list is shared with the owner's
  checkout (owner has 24 entries). For a "before" view use `git archive HEAD | tar -x` into the
  scratchpad. (0.4's builder used stash/pop carefully; verified nothing was left or lost.)
- 0.4 visual questions answered (D20–D23). Start/answer trace-panel wording not asked: the trace
  panel is replaced by the notebook in 1.4; align the bookend inconsistencies (Bellman-Ford's first
  step shows A=0; start=dest takes 2 steps; Start message has a full stop) then.
- **5.4 inspection round 3: FAIL** — two rare Edge-list-on-phone paths (DAG under the key after
  closing; double move after turn+close). Owner D89: remove the Edge list on phones → extra round.
- **5.4 inspection round 2: FAIL** — Generate → run → turn → Done (and Edge list open → turn →
  close) restores the old upright view cut off (size recorded before standing aside). Round 3 of 3.
  Owner Q later: should the "Select a node" hint keep clear of the top node on sideways phones?
- **5.4 inspection round 1: FAIL** — DAG under the phone settings key at 360/375 wide (key not an
  obstacle off-run); rotating right after Generate leaves the graph under the toolbar (no refit
  outside runs). Sent back. Assumed: sideways Generate may go to 49% (D37 floor).
- **5.1 inspection round 1: FAIL** — rotating mid-run left the graph under the sheet / off screen
  (fit measured before the layout switched; partly pre-existing at HEAD). Also: builder had replaced
  the owner's D36 sideways layout with a short card that frees no space → reverted: sheet is
  upright-only, sideways keeps D36. Owner Qs: two heights (no full); fixed peek height; timeline only
  at half; Copy link only at half upright.
- **5.0 inspection round 1: FAIL** — three D81 giveaways left at topo Run it turns: earlier "works
  too" yes lingers into the next turn, Storage lights the changed edge, first wrong-pick message
  ends "— A has none". Sent back (+ empty-graph pick note). Owner Qs for later: refused pick puts the
  algorithm down; bare link starts the run; links omit `from`; phone Edge list opens on List;
  short windows (≤500 tall) count as phones and lose Storage/speed/typing/Run it.
- **5.0 build:** done per D79–D81; full smoke took ~5 h with 9 load timeouts (each passed alone).
  Machine load ~18: macOS BTLEServer pinned at 100% CPU (owner's system, not ours). Sent back to
  close D81's word giveaways in topo Run it (turn sentence, highlighted row, clue wording).
- **4.6 inspection: FAIL only on the test budget** — `settingsStore.test.ts` (my brief invited a
  "migration test") isn't an allowed kind; smoke covers the migration. Builder deleting it. Note to
  self: don't invite unit tests outside TESTING.md's seven kinds in briefs.
- **4.5 inspection round 1: FAIL** on landing copy only — cycle-detection FAQ O(V+E)/"at most once"
  (false on mixed graphs; climb can be quadratic), DFS-pathfinding "stack holds the branch", DFS
  landing never lights steps 3–4. Algorithms verified true (BF 6k graphs, all audits re-run, A*).
  Sent back: reword (algorithm unchanged), plus spec cards and DFS memory copy. Later item: light
  the Bellman-Ford refusal's loop on the canvas (inspector suggestion).
- **4.4c inspection round 1: FAIL** — Run it's "greedy" message fired on tied guesses (e.g. all 0
  with a zero-weight edge), naming a mistake the learner didn't make. Truth otherwise verified on
  24k runs (shortest path, admissible/consistent h after rounding; integer weights only, which the
  app enforces). Sent back: strict "lower guess" test + steering checks.
- **Algorithm accuracy audit** (owner request 2026-11-29) DONE: no algorithm designed wrong (10
  algorithms, ~30k graphs, ~690k steps, ~460k wrong picks; planted bugs all caught). Findings → task
  4.5 (D74): BF start=end on a negative cycle answers 0; BF refusal claims no route to unaffected
  destinations; BF calls a two-way negative edge a cycle vs the facts panel; cycle detection lacks a
  pseudocode line for the mixed-graph climb; landing prose (DFS steps, BF early stop, Prim's
  connected, FAQs); tests lean on the code (valid picks, BF oracle, no labels). Scripts in
  scratchpad/audit/. Run after 4.4c commits (same files).
- **4.4c A\* builder** stopped early on 2026-11-28 by the account's weekly usage limit (resets
  Dec 2, 9:30 IST); it had only read files. Resumed on 2026-11-29 at the owner's "continue". If the
  limit still applies, wait for the reset and resume the same builder.
- **4.4b fade re-inspection: FAIL** — dark fade ended on a darker slab (solid token vs textured
  panel). Sent back: mask the content instead of an overlay; steering-check timeout raised (load
  flakes, also the Kruskal one).
- **4.4b D73 inspection: FAIL only on the dark-theme fade** (`--panel-bg` is a gradient in dark).
  Layout probe 0 issues at 8 sizes; counted sentences true. Sent back for a solid panel token.
  Owner Qs: sentence always whole for every algorithm on phones (recommend Yes; costs a sliver of
  page at 15 long-named nodes on sideways phones); Prim's final sentence could count edges like
  Kruskal's (later, optional).
- **4.4b D73 build round:** builder's own layout probe ran 3h+ (round ~5h). Told it to kill it
  (by pid), narrow to 5 sizes × 2 graphs with one page per size, and report.
- **4.4b inspection round 3: FAIL** — key lines still cut in worst cases (15 nodes, 5-letter names,
  667×375 / 375×667 / wide names at 844×390); short laptop windows (900×520, 1280×600, 800×600)
  cut the lit row. Owner D73: State tab scrolls with a bottom fade; tables only on roomy screens.
- **4.4b inspection round 2: FAIL** — the guard kept the row visible but sliced the pinned
  Groups/Tree lines mid-line on phones (and topo's Ready line in landscape). Owner D72: phones show
  only the key lines; tables on bigger screens only. Builder on it. Later small fix: Blueprint sticky
  table header is translucent (`--panel-bg`) so rows show through — use a solid surface for `th`.
- **4.4b inspection round 1: FAIL** — phone State tab: long Groups line squeezed the edge table to
  ~0px at 15 nodes. Sent back: Groups line lists only multi-node groups + "N on their own"; shared
  guard keeps header + one row for Kruskal and topo sort. Owner Qs for the checkpoint: forest vs
  refuse; pick-edge Run it; no per-group colours; ask at every add; no early stop; skip vs add look
  alike in Paper (dash the skipped edge?); names/words; no two-way weighted Generate template
  (Kruskal and Prim's refuse "Weighted"); weight-label click picks the edge.
- **4.4a inspection round 2: FAIL** — on phones with 25–40-node graphs the State table shrank to
  nothing. Owner said No to a scroll workaround and proposed a phone node limit (D71, 15 nodes) →
  criterion 3 holds up to 15 nodes (inspector measured OK), so 4.4a committed; 4.3b builds the limit.
- **4.4a inspection round 1: FAIL** — phone State tab scrolled the Order/Ready lists out of view.
  Sent back. Restarted 3100 with a cleared Vite cache (3D was broken for every algorithm). Owner Qs
  for the checkpoint: hide ready rings in Run it (recommend); start without a node tap or reword
  "Select any node to start"; Kahn's only; no new Generate tile; no-longer-counting edges in walked
  green; order not drawn on the canvas; "Learn more" hidden; drop "— B has none" so only the 3rd try
  names a node (D49 strict); Traversal tab.
- **4.3 long-why round inspection: FAIL only on the test budget** — the why-length test (my brief
  asked for it) isn't an allowed kind; inspector: deleting it makes this a PASS. Builder deleting it.
  Owner Q (recommend No): zoom below the usual floor so a big typed graph shows whole on close.
  Separate small task later: raise the time limit of "steering check: fresh graphs > prims" (flaky
  under heavy machine load, also on HEAD).
- **4.3 bug-fix round inspection: FAIL** — flicker and close-fit fixed; long whys cut off in the
  fixed box (reason last). Sent back: reason first, shorten long walks (D70 assumed); remove stray
  screenshots from the worktree root.
- **4.3 D69 round inspection: FAIL** on two new bugs — 3-line why moves the chips under the mouse
  (hover flicker), and closing the panel after typing fits to the thin strip on short screens (24%
  zoom at 667×375). Small screens = HEAD verified. Sent back as bug fixes. Owner Qs: full-sentence
  whys; facts on tablets; DAG chip only on all-directed graphs.
- **4.3 STOPPED after round 3: FAIL** (third time on footer crowding — size-by-size thresholds keep
  leaving gaps: desktop windows 501–600px tall now crush the text box to 0 lines / spill). Facts
  themselves true on 80k graphs every round. Uncommitted diff kept in the worktree. Owner (D69): extras only on
  roomy screens — facts footer ≥1024×700 only, small screens exactly HEAD. Extra round 4 running.
  Facts still fail small upright phones by ~2 lines vs HEAD (owner Q).
- **4.3 inspection round 2: FAIL** — landscape phone (844×390): desktop-style facts footer crushed
  the Edge list views to 0 lines/rows. Builder on round 3 of 3. Extra owner Qs: tapping a fact on a
  phone shrinks the view above while its why shows; one sideways-scrolling chip row on phones.
- **4.3 inspection round 1: FAIL** — facts footer crowded the phone card (matrix 8.5→4.5 rows, text
  8→3 lines); mixed-graph "No cycle" reason omitted "along the arrows". Sent back. Owner Qs for the
  4.3 preview: Prim's refusal now amber (was red + buzz); facts only in the Edge list panel; "Connected"
  = weakly connected with the why; evidence colours (unreachable in the cycle red); copy of refusals;
  after closing the panel the graph stays framed off-centre.
- **4.2 inspection round 2: FAIL** — panel-fit didn't refit when Generate/typing changed the graph
  with the panel open (nodes under the panel at 1024). Builder on round 3 of 3. Extra owner Qs:
  wide weights (−12, 100+) can make a 12-node panel matrix scroll a few px; List/Matrix choice shared
  between Notebook and panel, panel reopens on Text.
- **4.2 inspection round 1: FAIL** — panel matrix cut off column L of a 12-node graph at 1024/1440.
  Sent back + refit the graph when the Edge list panel opens (was covering large graphs at 1024 and
  on phones; also 4.1). Owner Qs for the 4.2/4.3 preview: list entries in the algorithm's edge
  order; only the used edge lit; one-way graphs light a different row than the entry; blank = no
  edge; lit cell in the canvas change colour; phone hint hidden while the panel is open; phone matrix
  ~3 rows.
- **4.1 inspection round 3: FAIL** (narrow: "99999" name → next canvas node "100000"; size message
  named 45 not 40 on an oversized canvas) → owner allowed one extra narrow round (2026-11-27).
  Owner Qs for the 4.1 preview: refuse `, ; |` in text names (inspector recommends yes); hint for
  `A -5` read as a node named "-5"; panel placement / 0.5 s redraw / phone corner buttons hidden.
- **4.1 inspection round 2: FAIL** (repeat: duplicate visible names via text + clearing a canvas
  label; untrue 40-node message) → owner D68 (canvas refuses taken names). Builder on round 3 of 3.
- **4.1 inspection round 1: FAIL** — undo in the text box desynced; `A -> ->` made a node named "->";
  untrue arrow errors; typed number names clashed with canvas numbering. Sent back with touches
  (A-B hint, "canvas edits rewrite this text", phone one-line key, renamed nodes keep place). Owner
  Qs at the 4.1 preview: `A B` = two-way (canvas default is one-way); panel placement (right on
  desktop, top card on phones, editable); 0.5 s redraw; canvas edits rewrite text.
- **3.3 inspection round 1: FAIL** — a link could open a moment with unreached nodes listed in a
  different order (node-list vs edge-list order; Weighted template, BFS/DFS from node 4); no reason
  for A→B + B→A graphs. Sent back. Owner Qs at the checkpoint: Copy link in Run it opens the step to
  watch (refuses once picks diverge); phone placement at the end of the Code/State row; toast covers
  the phone card ~4 s.
- **3.1 compare mode: built, inspected (FAIL: keyboard couldn't start it; 'Done at step N' read as
  faster; Prim's showed a destination; Prim's offered on directed graphs), then dropped by the owner
  (D62) before rework. Not committed; backup in scratchpad `compare-3.1-backup/`.
- Harness: `verify/browser.mjs` gained an opt-in `laptop` device (1024×768); `shots.mjs` defaults to
  desktop + phone only.
- **2.4 (merged) inspection round 2: FAIL** — BF asked the same road question twice (17/3,579).
  Sent back: ask only when the road's start distance changed since last checked (removes ~10% stale
  "no" questions too); explicit line when a BF graph has nothing to ask. BF New graph stays hidden
  (orchestrator call). Owner-visible notes for the checkpoint: wrong and skip replies read the same;
  weight chip in dark "current" ink; previous reply hidden when the next question waits; once the
  answer step shows, the weight-1 label goes blank again.
- **2.4 inspection round 1: FAIL** — tie-only node questions not decisive (BFS/DFS/cycle); step
  counter gave away BF round questions; edge questions about unlabelled weight-1 edges. Owner then
  decided D57 (drop round question) and D58 (merge Predict into Run it: Watch / Run it; BF asks Yes/No
  road questions). Builder reworking 2.4 per D58.
- **2.3 inspection round 3: FAIL** (cycle clue + "finished" sentence false on mixed graphs via the
  climb) → owner D55 (restrict), then D56 supersedes: keep Run it on every graph, reword the two sentences; one narrow extra round (first extra-round builder was stopped by the owner before changing anything).
  Also fix: stale Bring it back after manual undo + edit (`ownGraphAt` not cleared). Owner Qs later:
  Bring it back returns the edited practice graph vs the original drawing (inspector recommends
  original); a lasting "Back to my graph" button vs the toast; Dijkstra edge-weight diagnosis on
  tied routes (note).
- **2.3 inspection round 2: FAIL** (repeat on Prim's closest-to-start → owner D54: drop it) +
  Bring it back silently broken after a no-op edit + golden still says "No cycle found" for Step mode.
  Builder on round 3 of 3. Owner Qs for the 2.3 preview: no-loop cycle graphs play to their answer
  in Step mode, Auto still shows the toast (pathfinding no-route still refuses); "going straight back"
  counts as cycle detection's lure (only lure in ~42% of runs); an edited fresh graph counts as
  yours; no-loop practice graphs are always one-way.
- **2.3 inspection round 1: FAIL** — Prim's "closest-to-start" feedback could be false on ties
  (classifier used cheapest joining edge, not shortest tree route); weight-1 edges unlabelled; second
  New graph press hid the way back. Owner D53: cycle fresh graphs mix (some no loop). Sent back.
  Owner Qs for the 2.3 preview: Bring it back drops into editing (not Run it); toast wording/place;
  predictable fresh-graph shape (start A left, destination last column).
- **2.2 inspection round 1: FAIL** — place numbers revealed the answer a step before a turn;
  arrow keys flipped Watch/Run it after a click; Run it offered in 3D; a pacing test outside the
  budget. Principle 7 and all feedback sentences verified. Sent back. Owner Qs for the 2.2 preview:
  how often Run it stops (every multi-option step vs only ties); hint nudge-first then name; switch
  at the end of a run auto-restarts?; Watch keeps the learner's version; BFS strict; queue numbers
  hidden in Run it; hint in words not rings; Predict hidden until 2.4; BF Run it greyed with reason;
  runs start in Watch; new copy lines (turns.ts). Plus 2.1c mixed-graph visuals.
- **2.1 inspection round 1: FAIL** — cycle detection offered only unvisited neighbours; a valid
  "close the loop" pick could be rejected (principle 7). Sent back: in-progress nodes are options
  too. Other algorithms verified exact by brute force. Mixed-graph bug confirmed pre-existing (2.1c).
  Owner question for 2.2: BFS strict (siblings only) vs lenient (any node at the same depth) —
  built strict; ask when 2.2's feedback is shown.
- **2.1 builder notes for 2.2:** `steer(run, picks)` → {events, followed, rejected}; `frameAt(events, event)`
  gives the learner-visible state at a rejected pick. Valid sets: Dijkstra/Prim's = all tied minimum;
  BFS/DFS = siblings of the front/top; cycle detection next = any unvisited neighbour, restart = any
  unvisited node; Bellman-Ford edge order fixed (assumed). In steered Dijkstra/Prim's, queue badges
  still rank ties in scan order — fix when 2.2 shows steered runs.
- **1.5 inspection round 1: FAIL** — BF negative-edge markers not sparse; chips spill off the
  Notebook on phones. Sent back: mark only the first negative-edge lowering (orchestrator call per
  plan text — tell the owner at the Phase 1 checkpoint), thin chips when they don't fit, reverse
  rule check. For the checkpoint: DFS marks only its first back edge; R1 marker included; "found"
  and "answer" chips side by side; answer step's State table says "may improve" for nodes still
  queued; lab Score view labels overlap at the end (lab only).
- **1.4 inspection round 2: FAIL** (repeat on landscape layout → stopped, owner asked) — lit line
  slid out when stepping on phones; 844×390 short panel + graph under desktop bottom bars; 667×375
  change badges under the panel at the 50% floor; 3D under the panel. Owner answered D36 (full-height
  side panel when short), D37 (zoom below 50% to keep the change clear), D38 (3D slides aside).
  Builder on round 3 of 3 — if it fails again, stop the task and tell the owner.
- **1.4 inspection round 1: FAIL** — desktop Notebook covers the graph (run-fit ignored the panel
  ≥768px); phone landscape 844×390 broke the panel; State table didn't scroll the changed row
  into view; 375×667 card too cramped on long sentences. Narration verified word-for-word on all
  8 algorithms. Sent back. Owner Qs for the preview: phone bottom toolbar hidden in Step runs
  (pinch only); no close button on the desktop Notebook; Notebook only in Step mode, not Auto.
- The harness folder itself is not committed anywhere (git repo with no commits) — inspectors can't
  diff flows.json history. Not a CLAUDE.md requirement; mention to the owner at a checkpoint.
- **Tell builders/inspectors:** a wait loop like `until ! pgrep -f "shots.mjs X"` matches its own
  command line and never exits — four such loops from 1.2 ran ~3h until killed. Use a pid wait or a
  file marker instead.
- Auto run ending on a phone restores the pre-run zoom, which can cut the finished result off — fix in 1.4 (keep the fit until the learner clears the result or moves the view).
- 1.3b round 2 owner Qs for the preview: generated graphs on phones now also fit (12-node Dijkstra
  opens at 50%, whole but small); reduced motion now makes every zoom jump (incl. the learner's own
  zoom buttons).
- **1.3b inspection round 1: FAIL** — run-fit skipped phones <390px wide (default view already
  overflows) and ignored reduced motion. Event model, loop badge and landing parts passed (dump of
  2,038 runs identical except the bug fix). Sent back. Owner Qs for the preview: run-fit zooms out
  slightly on phones and restores on Done (recommend keep); zoom readout shows e.g. "91%".
- **(Resolved by D39–D42)** Owner questions for the Notebook preview (batch): (1) on the answer step, hide waiting rings
  and place numbers (recommend hide); (2) keep green chevrons on all final parent links incl. the
  gold route (recommend keep); (3) Bellman-Ford negative cycle shows looping parent links
  (recommend keep); (4) badges vanish after Done while the route stays (recommend keep); (5) keep
  darker Tungsten done fill (recommend keep).
- **Phase 1 notes (from 1.1 builder):** queue/stack position numbers on waiting nodes (D34) go into
  1.2 next to distance badges; accent colour for "this step's change" (edge + badges) comes with
  1.2/1.3; Blueprint cross-edge nudge (D35) goes with 1.3. Visual items to show the owner at the
  Notebook preview: waiting rings stay on the answer step; the start node never turns "done";
  Bellman-Ford shows only a current ring; Dijkstra/Prim's/BFS finished nodes stay "visited" green.
- **0.6 inspection round 1: FAIL** — unreadable `graph` still applied from/to/step to the
  fallback graph (encoder can produce such links: labels with `,;|`, >40 nodes/200 edges, label
  "2" vs unlabelled id 2). Sent back + D28 (assumed): random-default algorithms ignore
  from/to/step without `graph`. For the checkpoint (owner may want to reverse): missing/0 step opens
  "1 / N"; a refused run from a link keeps the algorithm selected (tapping deselects it). Older
  phone nit: a faint button shows through behind the step controls at top left (blueprint).
- **Narration nits, unreachable today (app can't create parallel edges; links reject them):**
  merged identical-skip sentences have verb disagreement ("both A → B edges costs 3"); BF golden
  "Parallel edges, one of them improves" says "the other two" where "two more" is exact. Don't
  quote parallel-edge golden sections to the owner. Fix in passing.
- Owner may see on the next preview: BF chips put the improved node in the last visible slot even
  if out of node order (inspector recommends keep).
- **0.5c inspection round 1: FAIL** — a parallel edge's twin still named next to the improving
  edge ("A → B is no better; A → B costs 5 …"). Sent back + Prim's list step 2 to introduce the
  queue. Owner questions for the Phase 0 checkpoint: DFS-pathfinding FAQ + meta description still
  say "recursively explores" (recommend stack wording, beyond D27); true minus on canvas edge
  weights and landing chips (recommend leave for now); DFS-pathfinding list lights Pop + Push
  together (recommend keep). Loop-closing edge is cycle-coloured in all three parts of the cycle
  page (recommend keep).
- **Minor cleanups (carry into 0.6 or Phase 1):** Bellman-Ford skip list names parallel edges
  twice ("1 → 0 and 1 → 0"); BF panel writes negatives with a hyphen ("-2") vs narration's "−2";
  the just-improved node can hide behind "+N more" in the BF distance chips.
- **For Phase 1 (1.1 node states):** finished / backed-out nodes look like in-progress ones on the
  canvas, so on phones backing up is invisible. Show it in the 1.0 lab variants.
- **0.5b inspection round 1: FAIL** — new cycle-detection generated graph (~620px) runs off a
  390px phone. Sent back with: fit ~360px; also reorder the generated Bellman-Ford graph's edges so
  round 2 improves something (orchestrator call, D24's spirit). Owner questions for the preview:
  finished/backed-out nodes look the same as in-progress ones on the canvas (recommend a quieter
  look, maybe with 1.3); Bellman-Ford skipped checks named without sums (recommend keep);
  back-edge drawn in cycle colour one step before the loop; pseudocode wording (DFS "last to
  first", "u is done once all it pushed are done", Dijkstra "v joins or moves up the queue");
  landing how-it-works copy for Prim's and DFS pathfinding.
- **0.5 inspection round 1: FAIL** — lit line was the step's last event, often a `skip` (DFS push
  line dark while the stack grows). Sent back: light the last state-changing event's line (rule in
  `runView`), `run.ts` to reuse `highlightsAt`, and recommended pseudocode rewording (DFS "last
  first" / "finish" lines, Prim's "queue.insert"). Owner questions to batch at the 0.5b preview:
  (1) Bellman-Ford "Found destination!" mid-round (likely moot after 0.5b); (2) reword the Prim's
  and DFS-pathfinding how-it-works lists on the landing pages to match the new code (recommend yes,
  small follow-up); (3) the pseudocode rewording itself (all 8, before/after from the builder).
- **Owner concern (after 0.4 preview), resolved by D24:** Bellman-Ford on the generated graph finishes in one
  real step (round 1 fixes everything; 16 relaxations in one sentence, all nodes lit at once), and
  cycle detection on the generated plain ring finds the loop with no backtracking and no distinct
  back-edge moment (one line inside node 6's step; road 6→1 looks like the others). Proposed:
  BF one step per improvement labelled with its round (supersede D21's per-round part); back edge
  as its own step, drawn distinctly; generated cycle graph gets a dead-end branch. Owner declined
  the question dialog — discussing in chat. **0.5 is built (gate green) but held before inspection**,
  because the same pacing (D20/D21) changes the landing pages (e.g. Dijkstra experiment 9 → 4 steps,
  BF one step per round). 0.5 flags for the owner: lit line = last thing in the step; bookkeeping
  lines in the same step stay dark; landing captions use the app's short trace text, not narration;
  Prim's page copy still describes an edge queue (reword to D17).
- Owner feedback (0.4 preview): couldn't find the trace panel at first — it only shows ≥768px wide,
  in Step mode, and only from step 1 (a run opens at "0 / N" with no panel; the D14 Start step is
  at 1). For 1.4/1.5: consider opening a run directly on the Start step so the explanation is
  visible immediately, and make the panel discoverable. The Vercel preview needs a Vercel login, so
  headless checks of it fail; reproduce locally from `git archive <sha>` on another port.
- The guard hook scans the whole Bash command text: keep the push as its own command in exactly
  the allowed form (no flags), and don't put push-like text inside heredocs.
- **Carry into 0.2:** (a) narration writes a hyphen for negative weights but a true minus in sums —
  use `num(weight)` in `relaxSentence`/`skipSentence`; (b) add one larger seeded graph so the scrub
  check builds a second checkpoint from the first; (c) `classify` event type exists unused — adjust
  for DFS as needed. Dijkstra has no separate `decide` event (tie info rides on settle); 2.1 turns
  it into one. Edge checks are one event (relax or skip), not examine + update.
- **Carry into 0.4:** today's "Found destination" step shows the destination's neighbours updated
  in the queue (quirk kept by `legacySteps`); the new engine stops at the destination.
- **Carry into 0.5 (visual question for the owner then):** Dijkstra pseudocode (copied from the
  landing page) never sets `prev[v]` or initialises ∞; the destination step points at `extractMin`,
  not the "stop" line; lines 0, 4, 8 are never lit. Fixing it changes the landing code panel text.
  0.2 found the same for every algorithm (never-lit lines; DFS pathfinding pseudocode is recursive
  but code uses a stack; Prim's pseudocode is a lazy edge queue but code keeps node costs (→ D17);
  Bellman-Ford's early exit isn't in the pseudocode; cycle detection's "skip the edge you came in
  on" has no line). Batch all pseudocode wording into one visual question at 0.5.
- **Carry into 0.4 (from 0.3):** app step/scrub behaviour is untested until the app uses `frameAt`
  — 0.4 must ensure switching algorithm after a finished run clears the old highlights, that
  jumping/stepping clamps at the ends, and undirected edges highlight both ways; check with shots.
  Golden "The app says: …" lines come from `adapter.execute()` — move them to wherever the toast
  text comes from. Delete the temporary execute/landing answer checks with `legacySteps`.
  Possible small bug: a refused store action (blocked reverse) still records an undo step.
- **Carry into 0.5:** `engine.test.ts` imports landing configs + `LabGraph` from `@/landing/engine`.
  Delete `src/landing/engine.test.ts` (temporary). Add a BFS-pathfinding golden section built from
  `experiment(landing.bfsPathfinding, true)` and pin the "same graph, two orders" experiment's runs
  (both unpinned since `configs.test.ts` went).
- Owner questions to batch before 0.4: Prim's on a graph in two pieces (app errors "Graph is not
  connected" vs landing/narration showing the partial tree — recommend partial tree); Bellman-Ford
  uses one message for "no route" and "negative cycle" (recommend separate messages).
- `dfsTimesNest` rule is weak for DFS / DFS pathfinding (no finish events). Strengthen it once D16
  is answered.
- At the Phase 0 checkpoint, quote one Overview excerpt per algorithm to the owner (some steps chain
  three clauses with semicolons, e.g. cycle detection's backtracking — may want splitting).
- Edge-case semantics kept from today: Prim's spans only the start's component; cycle detection
  treats two parallel undirected edges as no cycle; in mixed graphs a cycle's detection can depend
  on the start node.

## Small-screen audit (D69) — to put to the owner at the Phase 4 checkpoint
From the 4.3 builder (report only, nothing changed). Recommendations:
1. Notebook Storage tab during a run → roomy screens only; phones keep Code and State.
2. Notebook Code tab on phones → keep; maybe open on State on phones.
3. Timeline marks on phones → keep only answer/found marks.
4. Copy link on phones → keep.
5. Edge list on phones → consider List/Matrix only, typing on roomy screens (D8 view-only).
6. Edge list Matrix on phones → drop if typing stays; List is enough.
7. Refusal highlights → keep; move the hint bubble aside while lit (landscape phone covers the edge).
8. Algorithm hint bubble on short windows → shrink to a toolbar line.
9. Speed control on phones → hide; keep Auto/Step.
10. Run it / BF questions → already wide-only; no change.
11. 3D toggle on phones → roomy screens only.
Also: desktops under 700 tall (1280×600, 1366×650) get no facts under D69's rule.

## Closed

The rework is merged into `main` (pull request #59, squash-merged as 73001a8). H.1 moved the harness
into the repo. The open follow-ups (L.2 D103, L.3 D116, L.4 D117) and the corner cases listed for
the owner remain in this archive (follow-ups in its decision log `DECISIONS.md`, corner cases in the
log above); none is scheduled (D124).
This file is history; new jobs keep their own STATUS.
