# Liquid Glass (vendored)

From [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass) at commit `bd3f621`,
MIT (see `LICENSE` in this folder). Only the parts Graphisual uses: the engine and its page
snapshot, the glass layer, button, button group, lens and tabs, popup, menu, dropdown menu,
popover, select, card (the menu's surface) and the canvas controls (switch, checkbox, range slider)
with their own glass runtime (its drawing in `controls/glass/gl.ts`). Every file's header and its credits to the projects it ports from
are kept.

Changes from upstream (each forked file says so in its header, under the MIT line; the optics,
springs, light and cohesion constants are untouched):

- `dom-snapshot.ts`: an element can be painted by its owner instead (`setElementPainter`). Our
  graph's SVG is drawn by our own renderer as it is on screen, not as an image cached by its size.
- `glass-layer.tsx`:
  - Clear glass can be told that what lies behind it changed (`backdropChanged`), so it takes a new
    picture on its next frame instead of polling (`live`). What its rim mirrors of its
    surroundings is not taken again for it: only when the unmodified kit would (on mount, a new
    size, a re-read of sizes and colours), as the kit does without `live`.
  - Clear glass can read one picture of the page kept for all of it (`setPagePicture`, kept by
    `src/liquid/page-picture.ts`) instead of taking its own on every frame it moves. Other glass in
    its picture that it has not melted into is drawn on a copy of that picture, as its own picture
    held it (`withGlass`). `forgetPicture` lets go of a picture the owner no longer uses.
    `pageReader` (used by the layer and by the popup's two canvases) keeps that copy between
    frames: it is made again only when the shared picture is new (on the frame after the one
    that pictured the page again, not on top of it), what the glass reads has moved out of the
    copy, or other glass there has moved or been drawn differently (`glassIn`'s `changed`), and
    for the last of these at most one copy a frame across all glass. A glass whose box moves a
    little reads the copy it has from another place (`refraction.picture` is told which part of
    its canvas the glass bends and blurs the picture in, `partOf`; a popup's panel, which reads
    all of its box, has a copy that grows to hold the few px it sways over): nothing is copied or
    handed to the worker for it.
    A popup reads the shared picture too (its own group of pictures, `group`), where it took one
    of its own on every frame of its opening.
  - `glass-lens.tsx`: the lens's painter says whether what it painted differs from its last
    painting (the options' texts, colours and icons, written down as it paints); the engine
    keeps the lens's textures when it does not, so a switch hands the worker no new picture.
  - `lane/tally.ts` (new): counters for the tests, on with `?glassdebug` (`window.__glassTally`):
    pictures taken, copies made and why, pictures handed to the worker.
  - Changes existing code paths, not only adds hooks: the host is measured once a frame through
    the engine (`engine.rectOf`) in the lens and both painters, instead of
    `getBoundingClientRect` after the engine has written to the page; and its border
    (`clientLeft`, `clientTop`) is read with its size on a refresh, not on every frame.
- `engine.ts`:
  - `refraction.picture` (`SharedPicture`): a picture of the page shared by many glass, uploaded
    once per version; the shader's backdrop reads the glass's part of it (`uBackBox`, one changed
    line in the fragment shader). `forget` deletes a shared picture's texture.
  - Changes existing code paths: every visible host (and its canvas) is measured once a frame
    before the engine writes to the page (`snap`), and read from there (`rectOf`, `glassIn`); the
    pull (`restOf`, `stepPull`) uses that measurement instead of reading the host. The window's
    size is read only for a radial bend (`uRadial`).
  - `dispose` (through `disposeGlassEngine`): shuts the engine down when a page stops using glass
    (the Liquid theme switched off): its frame, every listener it added (one abort signal; this
    changes their options, `capture: true` where they took `true`), its two theme watchers and its
    WebGL context. The next glass makes a new engine.
  - Changes an existing code path (`under`): a press inside a popup's surface written inside a
    glass's host (`data-glass-popup`, `data-glass-card`: a menu opened from a key of a bar) is not
    a press on that glass, as the kit's own popup, which lies outside its group, never is
    (`pressIn`): the pointer light, a button's flash and the pull ask it instead of `contains`.
  - `late` (called by `backdropChanged(true)`): while what lies behind the glass changes frame
    after frame (a node dragged under a bar), each frame is worked out at the end of the page's
    script for that frame (a ResizeObserver on a hidden element of the engine's own), not in the
    engine's animation frame callback, which can run before the page's own and show the board a
    frame old. Changes an existing code path: `frame` hands over to that observer while the
    backdrop moves, and takes the callback back one frame after it stops.
  - `pageReader`: while the board moves (`SharedPicture.live`), a copy for other glass is made on
    the same frame, not the next (the copy never caught up, and the glass stood still until the
    board rested); and glass whose only neighbours are at rest, 4 px or more away (`GlassIn.shows`,
    `WITH_GLASS_APART`), reads the shared picture itself for those frames.
  - `claim`: the host of glass that is pulled carries `data-glass-pull` (`touch-action: none`,
    one rule in GLASS_CSS), so a finger's drag on it is the pull's and not a scroll of the page.
    The pull's own code is untouched.
- `glass-popup.tsx`: the same for the popup's anchor (`pressIn`): a press in a surface written
  inside the anchor does not press it, and the pointer on that surface has left it.
- Tempo: `quick` also times the motions the kit's own `QUICK` leaves at their made-with time
  (`QUICK_PACE`, `pace`, `paced` in `engine.ts`): the press and hover swell, a press's light and a
  button's flash, and the spring back after a pull run twice as fast; a lens's slide and lift, a
  switch's knob and a checkbox's fill 2.5 times (in place by 250 ms); a slider thumb's press as the
  swell. Damping is unchanged: the same path in less time. At `default` every one is as it was. A
  finger's drag (the lens's, the switch's, the slider's value, a pull while held) follows as it did.
  At `quick` a stretching surface (a select, a menu out of a toolbar) also starts back in the moment
  it closes and is gone by 200 ms (`QUICK_CLOSE_BY` in `glass-popup.tsx`; owner's decision,
  2026-12-11): its rewind skips only the opening's end within half a pixel of open (the kit also
  waits out the neck's last softness and every item's turn, a still pause of about 250 ms), and is
  played faster where it would take longer. This departs from the kit's own quick close on purpose.
  This changes existing code paths: those springs are read through `paced`/`pace` (in
  `glass-layer.tsx`, `glass-lens.tsx`, `glass-popup.tsx`, the canvas controls and their
  `runtime.ts`), and `glass-popup.tsx` is forked.
- The page's first glass (so that the Liquid theme can show all at once, `src/liquid/ready.ts`):
  - `lane/lane.ts` takes over a worker the page's head has already started (`window.__glassWorker`,
    see `plugins/vite-plugins/liquid-head.ts`) instead of starting its own, and
    `lane/glass.worker.ts` answers a second `init` without setting up twice.
  - A glass takes itself to be in view from its own box as it mounts (`inView` in `engine.ts`, used
    by `glass-layer.tsx` and the anchor in `glass-popup.tsx`) until its IntersectionObserver first
    answers: its first frame is drawn a frame sooner.
  - While the page is kept from view (`setGlassUnseen`), glass that has yet to draw is left out of
    what a rim mirrors (`undrawn`), so no rim shows a neighbour's CSS look.
  - A frame the lane drew for a glass that has since left its host no longer marks the host
    `data-glass-ready` (`glass-layer.tsx`, `glass-popup.tsx`).
  - `lane/lane.ts` no longer empties a canvas that is already off the page: the worker emptied it
    a frame before the page was seen without it (leaving Liquid showed a frame without glass).
  - The lane says when what it has drawn is on the screen (`glassOnScreen` in `lane/lane.ts`; the
    `shown` message of `lane/protocol.ts`, which `lane/glass.worker.ts` answers two of its own
    frames later): a worker's canvas reaches the screen after the page hears of the drawing.
  - A worker that never answers its first frame is given up after `MUTE` (600 ms; `lane/lane.ts`):
    the page draws the glass itself, and no host is marked `data-glass-ready` for a frame nobody
    drew. `noGlassLane` ends the lane, and a worker started early, where there is no WebGL2.
  - `glass-lens.tsx`: a selection that changes without a slide (the lens unseen, or by key) has
    its colour read again once it has arrived, as after a slide (`recolour`). Read on its way, the
    lens kept the unselected colour, and repainted its labels on every later switch.
- The glass's lane (`gl-backend.ts`, `lane/`, and the draw seam in `engine.ts`): the drawing can
  run in a worker, off the page's thread. The kit's motion is untouched and stays on the page (its
  springs, swell, lens, pull, light, and every uniform).
  - `gl-backend.ts` (new): everything `engine.ts` asked of the GPU (textures and their uploads,
    mipmaps, the frost's pass, the draw, the copy onto the glass's canvas), cut out of `engine.ts`
    word for word, with no page in it.
  - `engine.ts`: changes an existing code path. `draw` ends by handing a packet (the uniforms as
    numbers, the scissor, which pictures are new) to a drawer (`GlassDrawer`) instead of calling
    the GPU itself: `localDrawer` runs `gl-backend.ts` on the page, as the kit did; the lane's
    sends it to the worker. A frame begins only when the last one is drawn (`drawer.begin`), and
    `drawn` is called when it shows. `glassSurface` gives a view its canvas's context (in the
    lane: a stand-in, the canvas itself being handed to the worker once). `VERTEX` and
    `FRAGMENT` are exported for the worker; the shaders are unchanged.
  - `glass-layer.tsx`, `glass-lens.tsx`, `glass-popup.tsx`: one line each (two in the popup):
    the canvas's context comes from `glassSurface(canvas)` instead of `canvas.getContext('2d')`.
  - `lane/` (new): `lane.ts` (the page's side: packets and pictures out, where each handed-over
    canvas lies), `glass.worker.ts` (the worker: `gl-backend.ts` on those canvases),
    `protocol.ts` (what they say to each other), `hold.ts` (words wait for their glass: what a
    frame writes on a host, a list, a droplet or a label goes on the page when the worker has
    drawn that frame; the kit's code is not changed for it: the elements it writes on answer
    with a stand-in for their `style` and `dataset`, and a host hands out its list and droplets
    with one too. Nothing page-wide is wrapped, and no style is worked out for it).
  - `engine.ts`, `laneEngine`: a lane whose worker can no longer draw (its context is lost, or it
    fails) gives the glass back to the page: `lane.ts` puts a canvas of the page's beside each
    handed-over one (`revive`), and an engine that draws on the page takes the views over.
    The handed-over canvas leaves the page then; the kit and React still hold it, so it answers
    for the page's canvas (its parent, its box, its size), and its host takes the page's canvas
    off when React takes the handed-over one off. When the kit's engine is shut down
    (`disposeGlassEngine`), `leaveGlassLane` gives every element its own `style`, `dataset`,
    `querySelector`, `children`, `removeChild` and `insertBefore` back. A worker that lost its
    drawing once is started again when the glass next comes to the page; one that loses it a
    second time draws on the page until the next load.
  - Which way: the lane where the browser can draw in a worker, else the page; `?glasslane=main`
    or `?glasslane=worker` in the address forces one for that load. `?glassdebug` adds counters
    and `window.__glassLane` (`pending()`, `worker()`, `lose()`), `?glassdebug=stamp` frame numbers
    on each canvas and the page, for the tests. The switches are read from the address the page
    was opened with and kept nowhere.
  - When words go on the page: when the worker answers that the frame is drawn. That answer
    comes between two showings of the page (a browser runs a frame's script and shows the page
    in one turn), so script outside the kit that reads the page on the next frame (a popup
    placed by script after its swaying anchor) reads the whole frame before any of it shows, and
    words, popup and glass mostly show together or the glass a frame first. Not always: a
    browser shows a canvas drawn in a worker when it sees fit. Measured on the frames Chrome put
    on the screen (2026-12-12, share of changing frames whose words were ahead of their glass,
    by one or two frames; the commit before the picture cache alongside): a desktop page 0 in
    every run of both; a phone-sized page 0 for a press, a pull, the lens and the notebook's tabs
    in both, 0 to 6 in 100 for the Generate and Algorithm menus in both, and for the Export menu,
    over 24 runs each, 2 to 7 in 100 (mean 5.2) in 21 runs against 4 to 7 (mean 5.4) in all 24
    before. In the other 3 runs (1 of the first 3 measured before) Chrome held the glass's frames
    back by one for the whole run: words and glass then showed on the same frame in about 85 of
    100 changing frames, where otherwise the glass shows a frame first in about 85, and words
    were ahead in 13 to 16. The frames with words ahead come in the few frames after the menu's
    new canvas joins the page, on one canvas (the bar the key is on). WebKit (read just before
    each paint, 8 runs, the commit before the picture cache in brackets): a desktop page 0 for a
    pull, but 16 in 100 for the Generate menu (20), 3 for the Algorithm menu (3.5), under 1 for
    Export (2.6), mostly the bar the key is on; a phone-sized page 1.3 to 1.6 in 100 (0.5 to
    2.7). A run of back-to-back screenshots reads higher on both (desktop 7 to 11, phone 2 to 7)
    and so did the commit before. Waiting one more frame
    of the page, or for the worker's own next frame, did not lower Chrome's figure (and the
    second halved the glass's frame rate), so neither is done. A test that steps the page's
    frames by hand pictures the page before that next frame: it must call what is not the glass's own once more after
    each step, as the browser will.
- `glass-lens.tsx`: the options the lens travels between can be named (`options`, a selector;
  default the kit's own `[role="radio"], [role="tab"]`), so a toggle group of one choice
  (`[aria-pressed]`) takes the lens too.
- `glass-card.tsx`: `GlassCardGlass`, the card's own glass (its optics, tint and shadow, exactly as
  `GlassCard` merges them) without its box, for a surface whose box is someone else's (a popover
  of the app's, beside the control that opens it).
- `controls/Switch.tsx`, `controls/Checkbox.tsx`: `controlProps`, attributes for the control
  element itself (its accessible name, `id`, the app's handlers), spread after the kit's own.
- `controls/RangeSlider.tsx`: `thumbLabel`, the accessible name of the thumb's input when the
  field has no label of its own; `disabled` (no drag, no keys, faded by the kit's own 40% as its
  disabled switch and checkbox are).
- `controls/shared.ts` and the three controls: `onChange` also hears what caused the change
  (`ChangeCause`): UI SDK's change details when its control made it, else the kit's gesture
  (`press`, `track-press`, `drag`) and its DOM event.
- `controls/glass/runtime.ts`: a control's palette can be named around it (`data-glass-palette`),
  so it needs no `data-theme` of its own (which would bring a page theme's styles in with it). A
  view let go of while another view of the same canvas lives has that view draw again (making a
  view sizes its canvas, which wipes it).
- The canvas controls in the glass's lane (`controls/glass/`): only their drawing leaves the page,
  as the clear glass's did. This changes existing code paths in `runtime.ts`.
  - `gl.ts` (new): everything `runtime.ts` asked of the GPU (the shader, the two layers' textures
    and uploads, the draw, the copy onto the control's canvas), cut out of it word for word, with
    no page in it. A view's uniforms go to it as one row of numbers (`packUniforms`).
  - `runtime.ts` keeps the kit's motion and reads: each control's `step`, its lens, the cursor
    light and the press light, the theme and surface reads, the loop that sleeps at rest. Where
    the glass has a lane it sends each frame to the worker as those numbers and a tape of what
    the control painted on its two layers (`tape.ts`, new: the control's own `draw` runs against
    a stand-in context that writes its Canvas2D calls down; a layer taped as it was last painted
    is not sent again). `lane-worker.ts` (new, run by `lane/glass.worker.ts`) plays the tapes on
    its own layers, uploads them, draws with `gl.ts` and copies onto the control's canvas. So in
    the lane the page holds no WebGL context for the controls, and paints, uploads and copies
    nothing for them.
  - The worker's canvas is one `runtime.ts` makes itself, laid directly after the control's own
    canvas with the same class and style (read again when the control re-renders) and handed
    over; the control's own canvas stays empty in the lane. So an effect mounted twice hands
    over two canvases in turn, never one twice, and a worker that can no longer draw (its
    context lost, the lane's worker gone: `LaneGuest.gone`, `controls-lost`) just takes its
    canvas along: the control's own canvas is then drawn on the page by the same `gl.ts`, as
    with `?glasslane=main` or where a worker cannot draw.
  - Words wait for their glass here too: the one thing a control's frame writes on the page
    (the worker's canvas's box, when the control's own was moved or resized) goes on the page
    when the worker answers that frame. The worker answers from a later task than the one it
    drew in, so the picture reaches the page before the answer or with it (nothing on the page
    moves with a control's glass, so its glass may show a frame early, unlike the clear
    glass's). Measured on displayed frames (2026-12-12; a switch toggled 10 times, a slider
    dragged 2 s): 0 changing frames in which the page was ahead of a control's glass, in Chrome
    (screencast, phone-sized and desktop, also at 4x CPU) and WebKit (read before each paint,
    and back-to-back screenshots). What is not held: the control's glass itself shows one frame
    (1/60 s) after the frame that worked it out, where the page drew it in that same frame, and
    the app's own words beside a control (a slider's number) are not the kit's to hold.
  - A worker that is eight frames behind is sent no more until it answers (`BEHIND`); the
    controls' motion goes on, and they are drawn as they then stand.
  - `stop` (through `onLeaveGlass` in `lane/lane.ts`, when the kit's engine is shut down): the
    runtime's listeners (one abort signal; `capture: true` where they took `true`), its
    watchers, its frame and the page's own WebGL context for the controls (if it made one) are
    taken away, where the kit kept them for the life of the page. The next control starts it again.
  - `lane/lane.ts`: `join` (another drawing in the lane's worker: it hears the worker's messages
    that are not the engine's, and when the worker is gone) and `onLeaveGlass`; `lane/protocol.ts`
    and `lane/glass.worker.ts` pass the controls' messages on. `?glassdebug=stamp` also numbers
    the controls' frames (each control canvas's corner, and a second square on the page).
- `controls/glass/useGlassCanvas.ts`: no view is made for a canvas whose effect was already
  cleaned up (an effect mounted twice): that view would wipe what the live one drew, and the
  control stayed blank until the pointer passed over it.

Lint relaxes two style rules here only (`eslint.config.js`). Only `src/liquid/` imports this folder,
as its own lazy chunk with its own stylesheet (the glass lab and the Liquid theme).
