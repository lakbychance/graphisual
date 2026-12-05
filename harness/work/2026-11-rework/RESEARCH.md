# Research summary (2026-11-24)

> **Archived job (2026-11 learning rework, branch `rework`).** Kept as history. Paths in here such
> as `verify/`, `plan/` and `shots/` refer to the old standalone harness folder; those pieces now
> live in `harness/` (`plan/DECISIONS.md` → `harness/work/2026-11-rework/DECISIONS.md`, `verify/` → `harness/verify/`).

Why the plan looks the way it does. Condensed from a survey of the leading visualizers and the
algorithm-visualization education literature.

## What the best tools do

| Tool | Teaches well | Taken into the plan |
|---|---|---|
| VisuAlgo | Pseudocode synced to each step; distances drawn under nodes and every relaxation shown; DFS edge colours (tree/back/forward/cross); named example graphs incl. failure cases; generated, auto-graded quizzes | Per-step pseudocode, state on the canvas, edge classification, scenario presets |
| TUM graph algorithms | Graded exercises: click nodes in priority-queue order; infer hidden weights from a trace | Run it yourself |
| Red Blob Games | Algorithms side by side on the same map; edit mid-run and results recompute; code grows one change at a time | Compare mode, live what-if editing |
| USFCA (Galles) | Switch the drawing between picture, adjacency list and adjacency matrix; Known/Cost/Path tables | Storage views |
| CS Academy, Graph Online | Typed edge list synced with the drawing | Text input |
| PathFinding.js | Operation counts and nodes expanded after each run | Cost counters |

Their weaknesses: VisuAlgo needs a ≥1366px screen and is dense; USFCA and PathFinding.js have fixed
canvases and dated looks; the grid tools can't step back; Graph Online shows results without process.

**Gaps no tool fills well:** DFS discovery/finish times; two algorithms running in one view on the
same graph; a link that restores a graph *at a specific step*; predict-the-next-step built into the
main visualizer.

## What the research says

1. How learners *use* a visualizer matters more than what it shows (Hundhausen, Douglas & Stasko
   2002: >40% of 24 experiments found no effect; the successful ones engaged learners actively).
2. Viewing alone ≈ no visualization (Naps et al. 2002 engagement taxonomy). Aim for responding /
   changing levels at least. Gains from higher levels are real but often modest (Laakso et al. 2009).
3. Prediction helps, at decisive moments (Byrne, Catrambone & Stasko 1999); prompting every step
   showed no gain (Jarc et al. 2000).
4. Strongest support: learner simulates the algorithm, auto-graded, fresh inputs each attempt
   (TRAKLA2, Malmi et al. 2004; OpenDSA proficiency exercises, Karavirta & Shaffer 2013).
   Dijkstra misconceptions mined from 712 student traces (Tilanterä et al., ICER 2024, ITiCSE 2025):
   confusing the spanning tree with the frontier, picking neighbours of the current node instead of
   the global minimum, visiting in alphabetical order.
5. Focused views and good example graphs beat busy views and learner-built inputs (Saraiya et al.
   2004). In that study pseudocode panels and step-back alone showed no measurable effect — keep them,
   keep them quiet, don't expect them to carry the learning.
6. Narration alongside the animation appears in most successful evaluations (Urquiza-Fuentes &
   Velázquez-Iturbide 2008).
7. Showing cost (operation counts) next to the run improved analysis scores (Farghally 2016).
8. Unstructured AI chat showed no learning gain (XAlgo 2020). If AI is ever added: ground it in the
   engine's real trace; ask before telling.
