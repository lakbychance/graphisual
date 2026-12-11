# Plan: liquid-glass

The owner wants a "Liquid" theme with the real Liquid Glass feel of the glass kit
(github.com/bilalgursen/liquid-glass, MIT): controls that are lenses bending the graph behind them,
swelling under the pointer and moving on springs. The kit may be changed to fit our theming engine,
as long as neither app behaviour nor glass fidelity breaks. At the end a learner can pick Liquid in
Settings and use the whole app in it.

Research (2026-12-10, notes in the session scratchpad, summarised here):
- Moving our control toolkit (`@ui-sdk/*`) from 0.1.0-beta.1 to 0.1.0-beta.13, the version the kit
  is built on, is safe: no source changes, typecheck, 355 unit tests, build and the full smoke
  suite (398/398) green, app and theme playground pixel-identical.
- The kit draws all its glass through one shared WebGL2 engine (no browser context limits), keeps
  roles and keyboard behaviour from ui-sdk, honours reduced motion and falls back to its CSS look
  without WebGL2. Glass colour and tint are already read from CSS; springs, light and the controls'
  palette are hard-coded (light/dark only).
- Used as is, the glass would show a stale picture of the board: its page snapshot caches inline SVG
  by size, and our graph moves, zooms and pans without changing size. It only re-captures when
  a glass redraws, or every frame in `live` mode (a full page walk per glass per frame).
- Cost: about 60 to 100 KB gzip, loaded only when Liquid is used.

Route: keep our control wrappers and their behaviour. When the theme is Liquid they put the kit's
glass inside them; every other theme renders exactly as today. The kit is forked in three places:
the board is painted into the glass backdrop by our own graph renderer (always current, cheap);
the glass wakes on graph changes and run steps instead of polling; springs and the controls'
palette come from `--glass-*` tokens. Our key press physics and caps step aside in Liquid through
tokens.

## Phase 1: Real glass over the live graph, in a lab

- **Foundations.** Toolkit to 0.1.0-beta.13 (exact). The kit's files (only the parts we use) in
  their own folder, with the MIT notice, file headers and credits kept, loaded as a separate chunk.
  - *Acceptance:* gate green; full smoke passes; screenshots of the app and `/theme-playground` in
    Paper, Tungsten and Blueprint (desktop and phone) match main except sub-pixel popup text; the
    glass chunk is not downloaded on `/` or any landing page (network check).
- **Glass lab.** A dev-only route `/liquid-lab` (shown on previews, like `/rework-lab`) with the
  real main toolbar, zoom and undo bars over a live, editable graph, drawn in the kit's glass with
  the backdrop fork and wake-on-change.
  - *Acceptance:* each toolbar is one body of glass that bends the graph under it; dragging a node
    under a bar, zooming, panning and a run step all show in the glass within 2 frames; with no
    pointer movement and no run, no glass redraws for 5 s; dragging a node on a 15-node graph under
    the toolbar keeps p95 frame time at or under 20 ms on desktop 1440×900 and at or under 33 ms
    on the phone device with 4× CPU slowdown; reduced motion stops springs and pull; without WebGL2
    the bars still work with a frosted look. Side-by-side capture of a lab bar and the kit's own
    demo bar for fidelity.

- **iPhone smoothness** (added 2026-12-10 after the owner found the lab laggy on an iPhone, even as
  an optimised build: "pressing the bars" and "everything"). Find and remove what makes the glass
  slow on iOS Safari without changing its optics.
  - *Acceptance:* see the builder brief of 2026-12-10; the owner confirms on the iPhone.

Checkpoint: the owner tries `/liquid-lab` on the preview link: "Does this feel like the real
glass?"

## Phase 2: Liquid as a theme in the app

- **Liquid tokens.** A Liquid token set, dark only (owner, 2026-12-10), for
  everything the glass does not draw: canvas, nodes, edges, run states, Notebook, text, focus.
  Glass springs and palette from `--glass-*` tokens. Liquid joins the Settings theme menu.
  - *Acceptance:* every node and edge state readable (text contrast at least 4.5:1); SVG and canvas
    renderers and export match; switching themes at runtime needs no reload and leaves no glass
    behind in other themes.
- **Edge reflection like the kit** (added 2026-12-11, owner). The glass edge's reflection of its
  surroundings is retaken only when the unmodified kit would retake it (its normal setting); our
  board hook keeps refreshing only the refraction. The neighbour-bar glow while a bar is pressed
  (kit behaviour, kept in iPhone smoothness) stays.
  - *Acceptance:* dragging a node under, holding, and moving away from a toolbar (desktop and phone,
    touch and mouse): the rim band's brightness over time has no step the unmodified kit page
    doesn't have (same probe as the diagnosis of 2026-12-11); refraction still follows the node
    every frame; pressed-bar neighbour glow and /liquid-lab fidelity shots unchanged otherwise;
    frame budgets hold; gate green and smoke passing.
- **Glass controls.** In Liquid our wrappers render glass: toolbars (one body each), buttons, the
  Auto/Step and tab lenses, menus, popovers, select, switch, checkbox, slider. Kinds the kit lacks
  (tooltips, number stepper, multi-choice toggle groups, wells, template cards) get a matching
  frosted look from tokens.
  - *Acceptance:* every control kind in the app has a Liquid look; keyboard use, focus rings and
    accessible names unchanged (smoke); full smoke passes with Liquid on (desktop, phone,
    landscape); a Run it session and a Step run on Dijkstra work end to end; the phase 1 frame
    budgets hold in the app; other themes still match main.
  - *Kit fidelity (owner, 2026-12-11):* each control borrowed from the kit looks and behaves exactly
    as on the kit's own demo. Proof per control: the kit's demo run locally from its source as the
    reference, beside our wrapped control in Liquid, same size and backdrop; shots at rest, hover,
    pressed, mid-drag (slider thumb, tab lens, switch) and after release differ by ≤0.5% of pixels
    by more than 8 levels; the motion sampled every frame (position, scale, lens shape) tracks the
    kit within 1 px and 1 frame; the same states exist (hover swell, press, drag stretch, spring
    back, disabled). Any difference is listed for the owner, never shipped silently.
- **Phones and landing pages.** Phones get the same glass (touch: press and pull, no hover swell);
  landing pages keep their approved look under Liquid (owner, 2026-12-10).
  - *Acceptance:* phone flows pass; landing pages unchanged in every theme, Liquid included.

Checkpoint: the owner uses the whole app in Liquid on the preview link: "Looks right?" Then the
owner decides whether Liquid ships to everyone, is marked experimental, or stays on previews.
