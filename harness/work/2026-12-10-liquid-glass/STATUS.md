# Status: liquid-glass

Resume card: a new session resumes from this file and DECISIONS.md alone. Keep it under ~60 lines;
roll older log rows into the "Earlier" line.

- **Goal:** An experimental "Liquid" theme with the real Liquid Glass feel (the glass kit's lens that bends what is behind it, swelling and spring motion), folded into our theming engine if possible, "while ensuring neither the app behaviour breaks nor the Liquid Glass fidelity".
- **Size:** large. Started 2026-12-10 from origin/main @ 272af24 on branch `work/liquid-glass`.
- **Current task:** Phase 2, Quick tempo (patch built and owner-approved in a scratch copy; to apply, inspect, commit).
- **Criteria:** in PLAN.md, under the task.
- **Next step:** apply the quick-tempo patch (scratch builder-lg8/tempo.patch) and inspect; then Glass ready before it shows, Glass in its own lane (fixes the ghost menu), Glass controls part B (frosted kinds), Phones and landing pages; then the Phase 2 checkpoint, the owner's one try-out of the whole theme.
- **Pull request:** none yet.
- **Decisions:** all in DECISIONS.md, the one list (pending entries there are the open owner
  questions); this card keeps no copy.
- **Notes:** a frosted-only mock (CSS tokens injected in a headless browser on the live site) was shown first; the owner rejected frosted-only as not the real glass experience.

## Log (one line per row)
- Earlier: (none yet)

| Date | Task | Result | Commit | Note |
|---|---|---|---|---|
| 2026-12-10 | Foundations | PASS (1st inspection) | 37d21d4 | rare: Tungsten playground draws a sub-pixel differently on some runs since the toolkit update (dev page only); polish: control library +5.5 KB gzip; kit styles excluded from app CSS until Liquid loads its own stylesheet; two lint rules relaxed for the kit folder only |
| 2026-12-10 | Glass lab | PASS (2nd inspection; 1st FAIL: menus inside glass bars clipped to ovals) | 470de38 | rare: kit demo side-by-side not capturable headless; polish: lab theme menu saves a theme but shows nothing; phone frosted fallback blur 8px vs 12px; labels show through clear glass; frosted colours to become tokens; graph-only link opens empty lab |
| 2026-12-10 | iPhone smoothness | PASS by owner (2nd inspection FAIL only on the 4 ms script target: p95 about 6 ms vs 11 at HEAD; owner tried it on the iPhone: smooth; 1st FAIL: lost glow between bars, kit fork records) | (this commit) | rare: neighbour bars painted over the shared picture, not in page order (matters only if something sits above a bar); shared picture skips the kit's pinned-element path (matters only for a scrolling page); first toolbar tap stalls ~60–200 ms while sounds set up (app-wide, not glass); polish: some forked lines lack the inline fork marker (file headers and kit README list them); ?fps readout covers part of the graph on a phone (dev only); app-wide: the board's fade-in leaves a zero blur that may cost iPhone Safari drawing work |
| 2026-12-11 | Liquid tokens | PASS (2nd inspection; 1st FAIL: white on blue Processing chip 3.66:1) | (this commit) | owner chose the cooler look and a soft click; polish: pseudocode line numbers 3.25:1 in Liquid (all themes share it, Tungsten 3.01); unused Liquid token block ships in production CSS (~3.5 KB gzip); /liquid-lab now clicks with Sound on; SVG vs canvas weight plates sized differently in every theme (own small task); app holds at most 40 nodes, so renderer checks used 40 |
| 2026-12-11 | Edge reflection like the kit | PASS (1st inspection); owner tried it: works well | (this commit) | rare: the edge keeps what was beside a bar when last pictured (page load, resize, mouse-over), so a node there at that moment leaves a faint glow until the next one, as in the kit (visible on /liquid-lab first load) |
| 2026-12-11 | Long-press and edge-menu selection (regression) | PASS (1st inspection) | (this commit) | causes: ui-sdk beta.13 selects a filled field on popup open (edge weight); unprefixed user-select ignored by WebKit on the dev server (main's dev server too); rare: caret moved before paint, not yet seen on a real iPhone (glance at the checkpoint); polish: playground edge-popup demo still selects; two landing rules lack the prefix (dev server only) |
| 2026-12-11 | Glass controls, part A (kit's own controls) | Saved by owner after 3 inspections + a focused 4th (FAILs: no disabled look, step bar, amber focus, Custom scroll; blank sliders, white press dot, bar lit by menu presses, iPhone menu pull; empty View menu) | (this commit) | known bug, owner: ghost menu words after clicking another toolbar key with View/Export open (mouse) -> fixed in Glass in its own lane; assumed: template pick stutter ~200 ms on iPhone-like test (p95 43-45 vs 35-40 ms); rare: glass settles ~4 s after Generate closes (kit's own bounce); Auto/Step lens ends ~1 px off the kit (font); polish: +3.7 KB gzip of unused glass branches in production; Liquid opens a second toolbar menu directly from View/Export; owner questions for the checkpoint: menu row size (ours 32 px/13 px vs kit 40 px/15 px), algorithm and Generate contents arrive whole, tab rows hug labels |
