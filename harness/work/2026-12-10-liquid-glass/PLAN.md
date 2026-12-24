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
- **Quick tempo** (added 2026-12-11, owner: "the speed of each liquid transition is too slow").
  Liquid turns on the kit's `quick` tempo; motions it doesn't cover (press and hover swell, tab and
  segmented lens slide, switch, checkbox, slider, pull spring-back, toolbar menus growing out,
  disabled fades) are retimed by the same Emil Kowalski rules, shape unchanged.
  - *Acceptance:* every Liquid motion settles (within 2%) inside its budget: menus and lists open
    ≤250 ms and close ≤200 ms; popovers and disclosures ≤300 ms; label or icon changes ≤250 ms;
    hover and press responses ≤150 ms to peak; lens, switch and slider slides ≤250 ms; spring-backs
    after a pull ≤400 ms; keyboard-initiated changes no slower than pointer ones. Covered motions
    match the kit run at `quick` frame for frame (≤0.5% pixels by >8 levels; 1 px, 1 frame);
    uncovered ones keep their path and shape (same frames, fewer of them). Reduced motion still
    respected. Frame budgets hold; other themes and landing pages unchanged.
- **Glass ready before it shows** (added 2026-12-11, owner: "loading it first time shows flat UI
  over which the glassy surface comes in"). When Liquid is the saved theme, the glass loads with the
  app, and controls appear only once their glass is drawn.
  - *Acceptance:* cold load with Liquid saved (WebKit iPhone profile, 4× CPU, fast-4G network; and
    desktop): no frame shows a flat (non-glass) Liquid control; Liquid's first paint of the app is at
    most 300 ms later than Tungsten's on the same profile; switching to Liquid in Settings shows no
    flat frame either; other themes download nothing extra and load as fast as on main.
- **Glass in its own lane** (added 2026-12-11, owner: "fastly switching components leave a laggy
  feeling"). The glass draws off the app's main thread, straight onto each surface, and keeps the
  picture behind each control between switches; the page is re-pictured only when it changed.
  - *Acceptance:* WebKit iPhone profile at 4× CPU, rapid switching (Auto/Step and the Notebook tabs
    back and forth 10 times in 2 s; open and close each toolbar menu 5 times in 3 s; press-and-pull):
    frame p95 ≤16.7 ms and no frame over 33 ms; glass work on the main thread ≤2 ms per frame p95;
    0 page re-pictures for a switch when the page didn't change; idle 0 draws; kit fidelity
    unchanged (≤0.5% pixels by >8 levels, motion within 1 px and 1 frame); a browser without
    off-thread drawing falls back to today's path with no visible difference. If drawing off the
    main thread proves infeasible for part of the kit, stop and report options before building more.
    Also fixes the ghost menu (owner, 2026-12-11): clicking another toolbar key while a toolbar
    menu is open closes that menu as in every other theme, and no menu's words or surface remain
    after any switch (every ordered pair of toolbar menus, mouse, touch, keyboard).
- **Lighten the Generate menu** (added 2026-12-11, owner). Opening Generate stutters from the app's
  own layout and render work (~27 ms a frame at 4x CPU with no glass).
  - *Acceptance:* opening, switching tabs in and closing Generate at 4x CPU (Chrome) and in WebKit's
    iPhone profile: no frame over 33 ms and p95 within the 60 Hz budget, in every theme; the menu
    looks and behaves the same; landing pages unchanged.
- **Every component in Liquid** (added 2026-12-12, owner: "every component, whatever is shown on
  the Graphisual app, any component that we interact with which opens later ... should have an
  equivalent semantics and fidelity of the kit, and nothing should be left out"). Widens Glass
  controls part B to the whole app, after the engine rebuild. Inventory (53 surfaces) in scratch
  inventory/inventory.md. Owner choices: Notebook panel (desktop, phone on its side) frosted glass
  like the kit's cards; phone Notebook sheet frosted, dragged as today, settling with the glass's
  spring and stretching a little past its ends; tooltips a small frosted label with no swell;
  notifications the kit's own (frosted, stacking, swipe away) with the page kept still; the
  algorithm hint pill frosted with its blue pulse kept; number boxes and the edge list's text box
  frosted glass fields; chips, graph facts, timeline marks and cards inside menus stay flat like
  the kit's menu contents; edge-weight and rename pop-ups grow out of the tapped spot like the kit's
  menus. Also: Run it answer keys share one glass strip (the earlier "Notebook keys in one glass
  strip" decision). A dialog, if one is ever added, uses the kit's dialog.
  - *Acceptance:* every row of the inventory has its Liquid treatment, checked one by one on desktop
    and phone (shots per row, before/after); kit-borrowed parts meet the kit-fidelity proof above;
    frosted parts match the kit's frosted card material (≤0.5% pixels by >8 levels against a kit
    card of the same size over the same backdrop); the glass keys inside the Notebook look like
    glass on the frosted panel; the phone sheet drags at the finger with 0 frames over 33 ms on the
    WebKit iPhone profile; keyboard use, focus and accessible names unchanged (smoke); the engine
    rebuild's frame budgets still hold with the Notebook open; other themes match main.
- **Phones and landing pages.** Phones get the same glass (touch: press and pull, no hover swell);
  landing pages keep their approved look under Liquid (owner, 2026-12-10).
  - *Acceptance:* phone flows pass; landing pages unchanged in every theme, Liquid included.

Checkpoint: the owner uses the whole app in Liquid on the preview link: "Looks right?" Then the
owner decides whether Liquid ships to everyone, is marked experimental, or stays on previews.
